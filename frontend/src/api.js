export const API_URL = 'http://localhost:3001';

// Petición a la API con el token guardado al iniciar sesión
export const api = async (path, method = 'GET', body) => {
    const response = await fetch(`${API_URL}/api${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: body && JSON.stringify(body),
    });
    const data = await response.json();

    if (!response.ok) {
        const error = new Error(data.message);
        error.status = response.status;
        throw error;
    }
    return data;
};
