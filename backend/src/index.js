require('dotenv').config();
const express = require('express');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');
const connectDB = require('./config/database');
const auth = require('./middleware/auth');

// Único origen permitido: el frontend
const origin = 'http://localhost:3000';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: {
        origin,
        methods: ["GET", "POST"]
    }
});
// Lo usa roomController para sacar de la sala a quien la deja
app.set('io', io);
const port = process.env.PORT || 3001;

// Conectar a MongoDB
connectDB();

// Middleware
app.use(cors({ origin }));
app.use(express.json());

// Rutas
app.use('/api/auth', require('./routes/auth'));
app.use('/api/rooms', require('./routes/room'));
app.use('/api/messages', require('./routes/message'));

// Ruta protegida de ejemplo
app.get('/api/protegido', auth, (req, res) => {
    res.json({ message: `Acceso concedido. Tu ID de usuario es: ${req.user.id}` });
});

// Ruta de prueba
app.get('/', (req, res) => {
    res.json({ message: 'Backend funcionando correctamente' });
});

// Configuracion para poder usar Socket.IO
require('./sockets/chat')(io);

// Iniciar el servidor
server.listen(port, () => {
    console.log(`Servidor corriendo en http://localhost:${port}`);
}); 