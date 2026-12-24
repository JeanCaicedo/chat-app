# Chat App

Chat en tiempo real con salas públicas y privadas, hecho con React, Express, Socket.IO y MongoDB. Proyecto de aprendizaje.

## Funciona hoy

- Registro e inicio de sesión con JWT. Las contraseñas se guardan con bcrypt.
- Crear salas públicas o privadas y ver la lista de las disponibles.
- Unirse a una sala pública. A una privada solo se entra si su creador agrega el correo del usuario.
- Mensajes en tiempo real con Socket.IO. El servidor pide el token al conectar, comprueba que el usuario sea miembro de la sala y toma el autor de la sesión.
- Los mensajes se guardan en MongoDB. Al entrar a una sala se cargan los últimos 20.

Salir de una sala, eliminarla y borrar un mensaje propio existen en la API, pero todavía no en la pantalla.

## Pendiente

- Indicador de "usuario está escribiendo…"
- Lista de usuarios conectados
- Notificaciones del navegador
- Cargar en pantalla los mensajes anteriores a los últimos 20
- Despliegue: las direcciones `localhost:3000` y `localhost:3001` están fijas en el código

## Tecnologías

- **Backend:** Node.js, Express, Socket.IO, MongoDB con Mongoose, JSON Web Tokens y bcryptjs
- **Frontend:** React (Create React App) y Socket.IO Client
- **Desarrollo:** nodemon y concurrently

## Cómo arrancarlo

Necesitas Node.js 20.19 o superior y una base de datos MongoDB (local o en Atlas).

```bash
# Instalar dependencias
npm install
npm install --prefix backend
npm install --prefix frontend

# Crear la configuración del backend y completar los valores
cp backend/.env.example backend/.env

# Arrancar backend (puerto 3001) y frontend (puerto 3000)
npm start
```

Variables de `backend/.env`:

| Variable     | Descripción                           |
| ------------ | ------------------------------------- |
| `PORT`       | Puerto del backend. Debe ser `3001`   |
| `MONGO_URI`  | Cadena de conexión a MongoDB          |
| `JWT_SECRET` | Texto largo y aleatorio para el token |

## Pruebas

```bash
npm test --prefix backend
npm test --prefix frontend
```

Las del backend usan un MongoDB en memoria, no el del `.env`. La primera vez se descarga su binario.

## API

Todas las rutas, menos las de `/api/auth`, piden el header `Authorization: Bearer <token>`.

| Método | Ruta                     | Descripción                                          |
| ------ | ------------------------ | ---------------------------------------------------- |
| POST   | `/api/auth/register`     | Registrar usuario (contraseña de 8 caracteres o más) |
| POST   | `/api/auth/login`        | Iniciar sesión                                       |
| GET    | `/api/rooms`             | Salas públicas y privadas del usuario                |
| POST   | `/api/rooms`             | Crear una sala                                       |
| POST   | `/api/rooms/:id/join`    | Unirse a una sala pública                            |
| POST   | `/api/rooms/:id/members` | Agregar un miembro por correo (solo el creador)      |
| POST   | `/api/rooms/:id/leave`   | Salir de una sala                                    |
| DELETE | `/api/rooms/:id`         | Eliminar una sala (solo el creador)                  |
| GET    | `/api/messages/:roomId`  | Mensajes de una sala (`page` y `limit`)              |
| POST   | `/api/messages/:roomId`  | Guardar un mensaje sin usar el socket                |
| DELETE | `/api/messages/:id`      | Eliminar un mensaje propio                           |

Eventos de Socket.IO:

- `join_room` (id de la sala): empezar a recibir sus mensajes
- `leave_room` (id de la sala): dejar de recibirlos
- `send_message` (`{ roomId, content }`): guardar y enviar un mensaje
- `receive_message`: mensaje nuevo en la sala

## Estructura de carpetas

```
chat-app/
├── backend/
│   ├── src/
│   │   ├── config/        # Conexión a MongoDB
│   │   ├── controllers/
│   │   ├── middleware/    # Validación del token en la API
│   │   ├── models/
│   │   ├── routes/
│   │   ├── sockets/       # Eventos de Socket.IO
│   │   └── index.js
│   └── test/
└── frontend/
    ├── public/
    └── src/
        ├── components/    # Auth, Rooms y Chat
        ├── contexts/      # Sesión y conexión de Socket.IO
        ├── api.js         # Peticiones a la API
        └── App.js
```
