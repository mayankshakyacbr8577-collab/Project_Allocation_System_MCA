
import axios from "axios";

const API_URL = "http://localhost:5000/api";

const api = axios.create({
    baseURL: API_URL,
    withCredentials: true
});

// Keep CSRF token in memory
let csrfToken = null;

// Automatically attach CSRF token to state-changing requests
api.interceptors.request.use((config) => {
    const method = config.method?.toLowerCase();

    const protectedMethods = [
        "post",
        "put",
        "patch",
        "delete"
    ];

    if (protectedMethods.includes(method) && csrfToken) {
        config.headers["X-CSRF-Token"] = csrfToken;
    }

    return config;
});

// Fetch a new CSRF token
export const getCsrfToken = async () => {
    const response = await api.get("/protected/csrf-token");

    csrfToken = response.data.csrfToken;

    return csrfToken;
};

// Login
export const loginUser = async (identifier, password) => {
    const response = await api.post("/auth/login", {
        identifier,
        password
    });

    // Obtain CSRF token after login
    await getCsrfToken();

    return response.data;
};

// Logout
export const logoutUser = async () => {
    const response = await api.post("/auth/logout");

    csrfToken = null;

    return response.data;
};

// Restore logged-in user
export const getCurrentUser = async () => {
    const response = await api.get("/protected/me");

    if (response.data?.csrfToken) {
        csrfToken = response.data.csrfToken;
    } else {
        await getCsrfToken();
    }

    return response.data;
};

export default api;
