import React, { useState, useEffect, useRef } from 'react';
import { useSocket } from '../contexts/SocketContext';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api';
import Rooms from './Rooms';
import './Chat.css';

const Chat = () => {
    const [room, setRoom] = useState(null);

    if (!room) {
        return <Rooms onOpen={setRoom} />;
    }
    return <Room room={room} onLeave={() => setRoom(null)} />;
};

const Room = ({ room, onLeave }) => {
    const [message, setMessage] = useState('');
    const [messages, setMessages] = useState([]);
    const [error, setError] = useState('');
    const messagesEndRef = useRef(null);
    const socket = useSocket();
    const { user, logout } = useAuth();

    const scrollToBottom = () => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    };

    useEffect(() => {
        scrollToBottom();
    }, [messages]);

    useEffect(() => {
        if (!socket) return undefined;
        let activa = true;

        const handleMessage = (data) => {
            if (data.room !== room._id) return;
            // Puede haber llegado ya con el historial
            setMessages((prev) => (prev.some((msg) => msg._id === data._id) ? prev : [...prev, data]));
        };

        // Entrar a la sala y cargar los últimos mensajes. Se repite al reconectar
        const entrar = () => {
            socket.emit('join_room', room._id, async (respuesta) => {
                if (!activa) return;
                if (respuesta.error) {
                    setError(respuesta.error);
                    return;
                }
                try {
                    const { messages: ultimos } = await api(`/messages/${room._id}`);
                    if (!activa) return;
                    const historial = ultimos.reverse();
                    const ids = historial.map((msg) => msg._id);
                    // Conservar lo que llegó por el socket mientras se cargaba el historial
                    setMessages((prev) => [
                        ...historial,
                        ...prev.filter((msg) => !ids.includes(msg._id) && msg.createdAt > (historial.at(-1)?.createdAt ?? '')),
                    ]);
                    setError('');
                } catch (err) {
                    if (activa) setError(err.message);
                }
            });
        };

        const handleDisconnect = () => setError('Sin conexión con el servidor. Reintentando...');

        socket.on('receive_message', handleMessage);
        socket.on('connect', entrar);
        socket.on('disconnect', handleDisconnect);
        if (socket.connected) entrar();

        return () => {
            activa = false;
            socket.off('receive_message', handleMessage);
            socket.off('connect', entrar);
            socket.off('disconnect', handleDisconnect);
            if (socket.connected) socket.emit('leave_room', room._id);
        };
    }, [socket, room._id]);

    const handleSendMessage = (e) => {
        e.preventDefault();
        if (!message.trim() || !socket?.connected) return;

        // El servidor guarda el mensaje y lo reenvía a toda la sala, también a quien lo escribió
        socket.emit('send_message', { roomId: room._id, content: message }, (respuesta) => {
            setError(respuesta.error || '');
        });
        setMessage('');
    };

    return (
        <div className="chat-container">
            <div className="chat-header">
                <button onClick={onLeave} className="logout-button">
                    Volver a las salas
                </button>
                <h2>Sala: {room.name}</h2>
                <button onClick={logout} className="logout-button">
                    Cerrar Sesión
                </button>
            </div>
            {room.isPrivate && room.createdBy?._id === user.id && <AddMember roomId={room._id} />}
            <div className="messages-container">
                {messages.map((msg) => (
                    <div
                        key={msg._id}
                        className={`message ${msg.sender?._id === user.id ? 'own-message' : ''}`}
                    >
                        <div className="message-header">
                            <span className="author">{msg.sender?.username}</span>
                            <span className="time">{new Date(msg.createdAt).toLocaleTimeString()}</span>
                        </div>
                        <div className="message-content">{msg.content}</div>
                    </div>
                ))}
                <div ref={messagesEndRef} />
            </div>
            {error && <p role="alert" className="chat-error">{error}</p>}
            <form onSubmit={handleSendMessage} className="message-form">
                <input
                    type="text"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Escribe un mensaje..."
                    aria-label="Mensaje"
                />
                <button type="submit">Enviar</button>
            </form>
        </div>
    );
};

// Formulario para que el creador agregue miembros a su sala privada
const AddMember = ({ roomId }) => {
    const [email, setEmail] = useState('');
    const [aviso, setAviso] = useState('');

    const handleSubmit = async (e) => {
        e.preventDefault();
        try {
            const data = await api(`/rooms/${roomId}/members`, 'POST', { email });
            setAviso(data.message);
            setEmail('');
        } catch (err) {
            setAviso(err.message);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="message-form">
            <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Correo de quien quieres agregar"
                aria-label="Correo de quien quieres agregar"
                required
            />
            <button type="submit">Agregar</button>
            {aviso && <span role="status">{aviso}</span>}
        </form>
    );
};

export default Chat;
