const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const Message = require('../models/Message');
const Room = require('../models/Room');
const User = require('../models/User');

// Devuelve la sala solo si existe y el usuario es miembro
const buscarSala = async (roomId, userId) => {
    if (typeof roomId !== 'string' || !mongoose.isValidObjectId(roomId)) return null;
    return Room.findOne({ _id: roomId, members: userId });
};

module.exports = (io) => {
    // Solo se conectan usuarios con un token válido
    io.use(async (socket, next) => {
        try {
            const { id } = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
            const user = await User.findById(id);
            if (!user) throw new Error('Usuario no encontrado');
            socket.data.user = { id: user.id, username: user.username };
            next();
        } catch (error) {
            next(new Error('Token inválido o expirado.'));
        }
    });

    io.on('connection', (socket) => {
        const { id: userId, username } = socket.data.user;
        console.log('Usuario conectado:', socket.id);

        // Permite sacar de una sala todas las conexiones de un usuario (ver leaveRoom)
        socket.join(`user:${userId}`);

        // Unirse a una sala
        socket.on('join_room', async (roomId, responder) => {
            const responde = typeof responder === 'function' ? responder : () => {};
            try {
                const room = await buscarSala(roomId, userId);
                if (!room) {
                    return responde({ error: 'No eres miembro de esta sala.' });
                }
                socket.join(room.id);
                responde({ ok: true });
            } catch (error) {
                console.error(error);
                responde({ error: 'Error al entrar a la sala' });
            }
        });

        // Dejar de recibir los mensajes de una sala (sin dejar de ser miembro)
        socket.on('leave_room', (roomId) => {
            if (mongoose.isValidObjectId(roomId)) socket.leave(roomId);
        });

        // Enviar mensaje: el autor y la hora los pone el servidor
        socket.on('send_message', async (data, responder) => {
            const responde = typeof responder === 'function' ? responder : () => {};
            try {
                const { roomId, content } = data || {};
                if (typeof content !== 'string' || !content.trim()) {
                    return responde({ error: 'El contenido del mensaje es obligatorio.' });
                }
                const room = await buscarSala(roomId, userId);
                if (!room) {
                    return responde({ error: 'No eres miembro de esta sala.' });
                }

                const message = await Message.create({
                    content,
                    room: room.id,
                    sender: userId,
                    readBy: [userId]
                });

                io.to(room.id).emit('receive_message', {
                    _id: message.id,
                    room: room.id,
                    content: message.content,
                    sender: { _id: userId, username },
                    createdAt: message.createdAt
                });
                responde({ ok: true });
            } catch (error) {
                console.error(error);
                responde({ error: 'Error al enviar el mensaje' });
            }
        });

        // Desconexión
        socket.on('disconnect', () => {
            console.log('Usuario desconectado:', socket.id);
        });
    });
};
