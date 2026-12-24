import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import io from 'socket.io-client';
import App from './App';

jest.mock('socket.io-client');

const respuesta = (data) => Promise.resolve({ ok: true, status: 200, json: async () => data });

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = jest.fn();
});

test('sin sesión muestra el formulario de login', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: 'Iniciar Sesión' })).toBeInTheDocument();
  expect(screen.getByLabelText('Contraseña:')).toBeInTheDocument();
});

test('con sesión lista las salas y al entrar carga el historial', async () => {
  localStorage.setItem('token', 'token-de-prueba');
  localStorage.setItem('user', JSON.stringify({ id: 'u1', username: 'ana' }));

  const socket = {
    connected: true,
    on: jest.fn(),
    off: jest.fn(),
    close: jest.fn(),
    emit: jest.fn((evento, datos, responder) => responder?.({ ok: true })),
  };
  io.mockReturnValue(socket);
  global.fetch = jest.fn((url) =>
    url.endsWith('/api/rooms')
      ? respuesta({ rooms: [{ _id: 's1', name: 'General', isPrivate: false, members: ['u1'] }] })
      : respuesta({
          messages: [
            { _id: 'm1', content: 'hola guardado', sender: { _id: 'u2', username: 'beto' }, createdAt: '2026-01-01T10:00:00Z' },
          ],
        })
  );

  render(<App />);
  expect(await screen.findByText('General')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(await screen.findByText('hola guardado')).toBeInTheDocument();
  expect(io).toHaveBeenCalledWith('http://localhost:3001', { auth: { token: 'token-de-prueba' } });
  expect(socket.emit).toHaveBeenCalledWith('join_room', 's1', expect.any(Function));
});
