import React, { createContext, useContext, useEffect, useState } from 'react';
import io from 'socket.io-client';
import { API_URL } from '../api';
import { useAuth } from './AuthContext';

const SocketContext = createContext();

export const useSocket = () => {
    return useContext(SocketContext);
};

export const SocketProvider = ({ children }) => {
    const [socket, setSocket] = useState(null);
    const { logout } = useAuth();

    useEffect(() => {
        // Conectar al servidor de Socket.IO con el token de la sesión
        const newSocket = io(API_URL, { auth: { token: localStorage.getItem('token') } });
        let reintento;

        newSocket.on('connect_error', (error) => {
            if (error.data?.code === 'TOKEN_INVALIDO') {
                // El token guardado ya no sirve: hay que iniciar sesión otra vez
                logout();
            } else if (!newSocket.active) {
                // Si el servidor rechaza la conexión, Socket.IO no la reintenta solo
                clearTimeout(reintento);
                reintento = setTimeout(() => newSocket.connect(), 5000);
            }
        });
        setSocket(newSocket);

        // Limpiar la conexión al desmontar
        return () => {
            clearTimeout(reintento);
            newSocket.close();
        };
        // Una sola conexión por sesión
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return (
        <SocketContext.Provider value={socket}>
            {children}
        </SocketContext.Provider>
    );
}; 