import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../api';

const Rooms = ({ onOpen }) => {
    const [rooms, setRooms] = useState([]);
    const [name, setName] = useState('');
    const [isPrivate, setIsPrivate] = useState(false);
    const [error, setError] = useState('');
    const { user, logout } = useAuth();

    useEffect(() => {
        api('/rooms')
            .then((data) => setRooms(data.rooms))
            .catch((err) => {
                // El token guardado ya no sirve: hay que iniciar sesión otra vez
                if (err.status === 401) logout();
                else setError(err.message);
            });
        // Solo al abrir la pantalla
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleCreate = async (e) => {
        e.preventDefault();
        setError('');
        try {
            const { room } = await api('/rooms', 'POST', { name, isPrivate });
            onOpen({ ...room, createdBy: { _id: user.id, username: user.username } });
        } catch (err) {
            setError(err.message);
        }
    };

    const handleJoin = async (room) => {
        setError('');
        try {
            await api(`/rooms/${room._id}/join`, 'POST');
            onOpen(room);
        } catch (err) {
            setError(err.message);
        }
    };

    return (
        <div className="chat-container">
            <div className="chat-header">
                <h2>Salas</h2>
                <button onClick={logout} className="logout-button">
                    Cerrar Sesión
                </button>
            </div>
            <div className="messages-container">
                {error && <p role="alert" className="chat-error">{error}</p>}
                {rooms.length === 0 && <p>No hay salas todavía. Crea la primera.</p>}
                <ul className="room-list">
                    {rooms.map((room) => (
                        <li key={room._id}>
                            <span>{room.name}{room.isPrivate && ' (privada)'}</span>
                            {room.members.includes(user.id) ? (
                                <button onClick={() => onOpen(room)}>Entrar</button>
                            ) : (
                                <button onClick={() => handleJoin(room)}>Unirse</button>
                            )}
                        </li>
                    ))}
                </ul>
            </div>
            <form onSubmit={handleCreate} className="message-form">
                <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nombre de la nueva sala"
                    aria-label="Nombre de la nueva sala"
                    required
                />
                <label className="private-option">
                    <input
                        type="checkbox"
                        checked={isPrivate}
                        onChange={(e) => setIsPrivate(e.target.checked)}
                    />
                    Privada
                </label>
                <button type="submit">Crear</button>
            </form>
        </div>
    );
};

export default Rooms;
