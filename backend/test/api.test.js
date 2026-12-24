// Arranca el servidor real contra un MongoDB en memoria
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io } = require('socket.io-client');
const jwt = require('jsonwebtoken');
const User = require('../src/models/User');

const PORT = 3999;
const URL = `http://localhost:${PORT}`;
const JWT_SECRET = 'secreto-solo-para-pruebas';
const sockets = [];
let mongo;
let servidor;

before(async () => {
    mongo = await MongoMemoryServer.create();
    servidor = spawn(process.execPath, [path.join(__dirname, '../src/index.js')], {
        env: { ...process.env, PORT, MONGO_URI: mongo.getUri('chat'), JWT_SECRET },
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

const crearSala = async (token, isPrivate, maxMembers) => {
    const { body } = await pedir('POST', '/rooms', { token, body: { name: 'Sala', isPrivate, maxMembers } });
    return body.room._id;
};

test('el socket rechaza conexiones sin token válido', async () => {
    await assert.rejects(conectar(undefined));
    await assert.rejects(conectar('inventado'));
});

test('el socket distingue un token que no vale de un fallo de la base de datos', async (t) => {
    const codigo = { code: 'TOKEN_INVALIDO' };
    const rechazo = (token) => conectar(token).then(() => assert.fail('No debía conectar'), (error) => error.data);
    const id = '0123456789abcdef01234567';
    assert.deepStrictEqual(await rechazo('inventado'), codigo);
    assert.deepStrictEqual(await rechazo(jwt.sign({ id }, JWT_SECRET, { expiresIn: -1 })), codigo);
    assert.deepStrictEqual(await rechazo(jwt.sign({ id }, JWT_SECRET)), codigo, 'usuario que ya no existe');

    // Con la base caída, un token vigente no se da por inválido
    t.mock.method(console, 'error', () => {});
    t.mock.method(User, 'findById', async () => { throw new Error('sin conexión'); });
    process.env.JWT_SECRET = JWT_SECRET;
    let comprobar;
    require('../src/sockets/chat')({ use: (fn) => { comprobar = fn; }, on: () => {} });
    const socket = { handshake: { auth: { token: jwt.sign({ id }, JWT_SECRET) } }, data: {} };
    const error = await new Promise((resolve) => comprobar(socket, resolve));
    assert.strictEqual(error.message, 'Error en el servidor');
    assert.strictEqual(error.data, undefined);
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

test('las peticiones simultáneas no superan el límite ni repiten miembros', async () => {
    const duena = await registrar('duena');
    const otros = await Promise.all(['uno', 'dos', 'tres', 'cuatro', 'cinco'].map(registrar));
    const miembros = async (sala) => {
        const { body } = await pedir('GET', '/rooms', { token: duena.token });
        return body.rooms.find((room) => room._id === sala).members;
    };
    const aLaVez = async (peticiones) => (await Promise.all(peticiones)).map(({ status }) => status);

    // Un solo cupo libre para cinco personas
    const llena = await crearSala(duena.token, false, 2);
    const unirse = await aLaVez(otros.map(({ token }) => pedir('POST', `/rooms/${llena}/join`, { token })));
    assert.strictEqual(unirse.filter((status) => status === 200).length, 1);
    assert.strictEqual(unirse.filter((status) => status === 400).length, 4);
    assert.strictEqual((await miembros(llena)).length, 2);

    // La misma persona agregada varias veces
    const privada = await crearSala(duena.token, true);
    await aLaVez(otros.map(() => pedir('POST', `/rooms/${privada}/members`, {
        token: duena.token, body: { email: otros[0].email }
    })));
    assert.deepStrictEqual(await miembros(privada), [duena.id, otros[0].id]);

    // Uno sale mientras los demás entran: nadie se pierde
    const abierta = await crearSala(duena.token, false);
    const [sale, ...entran] = otros;
    await pedir('POST', `/rooms/${abierta}/join`, { token: sale.token });
    const estados = await aLaVez([
        pedir('POST', `/rooms/${abierta}/leave`, { token: sale.token }),
        ...entran.map(({ token }) => pedir('POST', `/rooms/${abierta}/join`, { token }))
    ]);
    assert.deepStrictEqual(estados, [200, 200, 200, 200, 200]);
    assert.deepStrictEqual((await miembros(abierta)).sort(), [duena.id, ...entran.map(({ id }) => id)].sort());

    const salir = (sala) => pedir('POST', `/rooms/${sala}/leave`, { token: sale.token });
    assert.strictEqual((await salir(abierta)).status, 400);
    assert.strictEqual((await salir('0123456789abcdef01234567')).status, 404);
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
