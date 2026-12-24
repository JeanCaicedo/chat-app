// Arranca el servidor real contra un MongoDB en memoria
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io } = require('socket.io-client');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const sockets = [];
let mongo;
let servidor;

before(async () => {
    mongo = await MongoMemoryServer.create();
    servidor = spawn(process.execPath, [path.join(__dirname, '../src/index.js')], {
        env: { ...process.env, PORT, MONGO_URI: mongo.getUri('chat'), JWT_SECRET: 'secreto-solo-para-pruebas' },
        stdio: ['ignore', 'ignore', 'inherit']
    });
    for (let i = 0; i < 100; i++) {
        if (await fetch(URL).then(() => true, () => false)) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('El servidor no arrancó');
});

after(async () => {
    sockets.forEach((socket) => socket.close());
    servidor.kill();
    await mongo.stop();
});

const pedir = async (method, ruta, { token, body } = {}) => {
    const res = await fetch(`${URL}/api${ruta}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: body && JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() };
};

const registrar = async (username) => {
    const { body } = await pedir('POST', '/auth/register', {
        body: { username, email: `${username}@ejemplo.com`, password: 'clave-de-prueba' }
    });
    return { ...body.user, token: body.token };
};

const conectar = (token) => new Promise((resolve, reject) => {
    const socket = io(URL, { auth: { token }, reconnection: false, forceNew: true });
    sockets.push(socket);
    socket.recibidos = [];
    socket.on('receive_message', (mensaje) => socket.recibidos.push(mensaje));
    socket.on('connect', () => resolve(socket));
    socket.on('connect_error', reject);
});

const crearSala = async (token, isPrivate) => {
    const { body } = await pedir('POST', '/rooms', { token, body: { name: 'Sala', isPrivate } });
    return body.room._id;
};

test('el socket rechaza conexiones sin token válido', async () => {
    await assert.rejects(conectar(undefined));
    await assert.rejects(conectar('inventado'));
});

test('solo los miembros leen y escriben, y el autor sale del token', async () => {
    const ana = await registrar('ana');
    const beto = await registrar('beto');
    const intruso = await registrar('intruso');
    const sala = await crearSala(ana.token, false);
    await pedir('POST', `/rooms/${sala}/join`, { token: beto.token });

    const [socketAna, socketBeto, socketIntruso] = await Promise.all(
        [ana, beto, intruso].map(({ token }) => conectar(token))
    );
    assert.deepStrictEqual(await socketAna.emitWithAck('join_room', sala), { ok: true });
    assert.deepStrictEqual(await socketBeto.emitWithAck('join_room', sala), { ok: true });
    assert.ok((await socketIntruso.emitWithAck('join_room', sala)).error);
    assert.ok((await socketIntruso.emitWithAck('send_message', { roomId: sala, content: 'hola' })).error);
    assert.ok((await socketAna.emitWithAck('join_room', { $ne: null })).error);

    await socketBeto.emitWithAck('send_message', { roomId: sala, content: 'soy beto', author: 'ana', sender: ana.id });
    await socketAna.emitWithAck('send_message', { roomId: sala, content: 'soy ana' });
    assert.deepStrictEqual(
        socketAna.recibidos.map((m) => [m.sender.username, m.content]),
        [['beto', 'soy beto'], ['ana', 'soy ana']]
    );
    assert.strictEqual(socketIntruso.recibidos.length, 0);

    // El historial queda guardado y no incluye correos
    const { body } = await pedir('GET', `/messages/${sala}`, { token: ana.token });
    assert.deepStrictEqual(body.messages.map((m) => m.content), ['soy ana', 'soy beto']);
    assert.deepStrictEqual(body.messages[1].sender, { _id: beto.id, username: 'beto' });

    // Al salir de la sala deja de recibir mensajes en la conexión abierta
    await pedir('POST', `/rooms/${sala}/leave`, { token: beto.token });
    await socketAna.emitWithAck('send_message', { roomId: sala, content: 'sin beto' });
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.ok(!socketBeto.recibidos.some((m) => m.content === 'sin beto'));
});

test('a una sala privada solo se entra si el creador agrega al usuario', async () => {
    const creador = await registrar('creador');
    const invitado = await registrar('invitado');
    const sala = await crearSala(creador.token, true);

    assert.strictEqual((await pedir('POST', `/rooms/${sala}/join`, { token: invitado.token })).status, 403);
    const agregar = (token, email) => pedir('POST', `/rooms/${sala}/members`, { token, body: { email } });
    assert.strictEqual((await agregar(invitado.token, invitado.email)).status, 403);
    assert.strictEqual((await agregar(creador.token, { $ne: null })).status, 400);
    assert.strictEqual((await agregar(creador.token, 'nadie@ejemplo.com')).status, 404);
    assert.strictEqual((await agregar(creador.token, 'Invitado@Ejemplo.com')).status, 200);

    const { body } = await pedir('GET', '/rooms', { token: invitado.token });
    const listada = body.rooms.find((room) => room._id === sala);
    assert.deepStrictEqual(listada.createdBy, { _id: creador.id, username: 'creador' });
    const socket = await conectar(invitado.token);
    assert.deepStrictEqual(await socket.emitWithAck('join_room', sala), { ok: true });
});

test('login y registro rechazan filtros de MongoDB y contraseñas cortas', async () => {
    const login = await pedir('POST', '/auth/login', { body: { email: { $ne: null }, password: 'clave-de-prueba' } });
    assert.strictEqual(login.status, 400);
    assert.strictEqual(login.body.message, 'Todos los campos son obligatorios.');
    const corta = await pedir('POST', '/auth/register', {
        body: { username: 'x', email: 'x@ejemplo.com', password: '1234567' }
    });
    assert.strictEqual(corta.status, 400);
});
