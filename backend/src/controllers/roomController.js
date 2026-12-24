const Room = require('../models/Room');
const User = require('../models/User');

// Agrega el miembro en una sola operación, para que varias peticiones a la vez no lo dupliquen
// ni superen el límite. Devuelve null si la sala está llena
const agregarMiembro = (room, userId) => Room.findOneAndUpdate(
    {
        _id: room.id,
        $or: [
            { members: userId },
            { $expr: { $lt: [{ $size: '$members' }, room.maxMembers] } }
        ]
    },
    { $addToSet: { members: userId } },
    { new: true }
);

// Crear una sala
exports.createRoom = async (req, res) => {
    try {
        const { name, description, isPrivate, maxMembers } = req.body;
        const userId = req.user.id;

        if (!name) {
            return res.status(400).json({ message: 'El nombre de la sala es obligatorio.' });
        }

        const room = new Room({
            name,
            description,
            isPrivate: isPrivate || false,
            createdBy: userId,
            members: [userId],
            maxMembers: maxMembers || 50
        });

        await room.save();
        res.status(201).json({ message: 'Sala creada correctamente', room });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error al crear la sala' });
    }
};

// Listar salas (públicas y privadas del usuario)
exports.getRooms = async (req, res) => {
    try {
        const userId = req.user.id;
        // Salas públicas o privadas donde el usuario es miembro
        const rooms = await Room.find({
            $or: [
                { isPrivate: false },
                { members: userId }
            ]
        }).populate('createdBy', 'username');
        res.json({ rooms });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error al obtener las salas' });
    }
};

// Unirse a una sala
exports.joinRoom = async (req, res) => {
    try {
        const userId = req.user.id;
        const roomId = req.params.id;

        const room = await Room.findById(roomId);
        if (!room) {
            return res.status(404).json({ message: 'Sala no encontrada.' });
        }

        // Verificar si ya es miembro
        if (room.members.includes(userId)) {
            return res.status(400).json({ message: 'Ya eres miembro de esta sala.' });
        }

        // A una sala privada solo se entra si el creador agrega al usuario
        if (room.isPrivate) {
            return res.status(403).json({ message: 'La sala es privada. Pide a su creador que te agregue.' });
        }

        const actualizada = await agregarMiembro(room, userId);
        if (!actualizada) {
            return res.status(400).json({ message: 'La sala está llena.' });
        }

        res.json({ message: 'Te has unido a la sala correctamente.', room: actualizada });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error al unirse a la sala' });
    }
};

// Agregar un miembro por su correo (solo el creador)
exports.addMember = async (req, res) => {
    try {
        const { email } = req.body;
        if (typeof email !== 'string' || !email.trim()) {
            return res.status(400).json({ message: 'El correo es obligatorio.' });
        }

        const room = await Room.findById(req.params.id);
        if (!room) {
            return res.status(404).json({ message: 'Sala no encontrada.' });
        }

        // Verificar si el usuario es el creador
        if (room.createdBy.toString() !== req.user.id) {
            return res.status(403).json({ message: 'Solo el creador puede agregar miembros.' });
        }

        const user = await User.findOne({ email });
        if (!user) {
            return res.status(404).json({ message: 'No hay un usuario con ese correo.' });
        }
        if (room.members.includes(user.id)) {
            return res.status(400).json({ message: 'Ya es miembro de esta sala.' });
        }

        const actualizada = await agregarMiembro(room, user.id);
        if (!actualizada) {
            return res.status(400).json({ message: 'La sala está llena.' });
        }

        res.json({ message: `${user.username} ya es miembro de la sala.`, room: actualizada });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error al agregar el miembro' });
    }
};

// Salir de una sala
exports.leaveRoom = async (req, res) => {
    try {
        const userId = req.user.id;
        const roomId = req.params.id;

        // Se quita en una sola operación para no perder a quien se una al mismo tiempo
        const room = await Room.findOneAndUpdate(
            { _id: roomId, members: userId },
            { $pull: { members: userId } },
            { new: true }
        );
        if (!room) {
            return await Room.exists({ _id: roomId })
                ? res.status(400).json({ message: 'No eres miembro de esta sala.' })
                : res.status(404).json({ message: 'Sala no encontrada.' });
        }
        req.app.get('io').in(`user:${userId}`).socketsLeave(room.id);

        res.json({ message: 'Has salido de la sala correctamente.', room });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error al salir de la sala' });
    }
};

// Eliminar una sala (solo el creador)
exports.deleteRoom = async (req, res) => {
    try {
        const userId = req.user.id;
        const roomId = req.params.id;

        const room = await Room.findById(roomId);
        if (!room) {
            return res.status(404).json({ message: 'Sala no encontrada.' });
        }

        // Verificar si el usuario es el creador
        if (room.createdBy.toString() !== userId) {
            return res.status(403).json({ message: 'No tienes permisos para eliminar esta sala.' });
        }

        await room.deleteOne();
        req.app.get('io').in(room.id).socketsLeave(room.id);
        res.json({ message: 'Sala eliminada correctamente.' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ message: 'Error al eliminar la sala' });
    }
}; 