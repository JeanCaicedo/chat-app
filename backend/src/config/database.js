const mongoose = require('mongoose');

const connectDB = async () => {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error('Falta la variable de entorno MONGO_URI. Copia .env.example a .env y configúrala.');
        }
        const conn = await mongoose.connect(process.env.MONGO_URI);
        console.log(`MongoDB conectado: ${conn.connection.host}`);
        console.log('Base de datos:', conn.connection.name);
        console.log('Estado de la conexión:', mongoose.connection.readyState);
    } catch (error) {
        console.error('Error de conexión a MongoDB:', error.message);
        console.error('Detalles del error:', error);
        process.exit(1);
    }
};

mongoose.connection.on('connected', () => {
    console.log('Mongoose conectado a MongoDB');
});

mongoose.connection.on('error', (err) => {
    console.error('Error en la conexión de Mongoose:', err);
});

mongoose.connection.on('disconnected', () => {
    console.log('Mongoose desconectado');
});

module.exports = connectDB; 