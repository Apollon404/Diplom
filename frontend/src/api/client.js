import axios from "axios";
// Determine API base URL dynamically based on current host
const getAPIBaseURL = () => {
    // Check if environment variable is set (for Docker)
    if (import.meta.env.VITE_API_BASE_URL) {
        const configured = String(import.meta.env.VITE_API_BASE_URL);
        // If running in a browser and the configured host is the Docker service name
        // (e.g. "backend"), replace it with the actual page hostname so the
        // client can reach the API from the user's browser.
        if (typeof window !== "undefined") {
            try {
                const url = new URL(configured);
                if (url.hostname === "backend") {
                    url.hostname = window.location.hostname;
                    return url.toString().replace(/\/$/, "");
                }
            }
            catch (e) {
                // fallthrough to return configured value
            }
        }
        return configured;
    }
    // Fallback: use current host for API calls
    if (typeof window !== "undefined") {
        // Replace frontend port with backend port
        const currentHost = window.location.hostname;
        const backendPort = 8000;
        const protocol = window.location.protocol;
        return `${protocol}//${currentHost}:${backendPort}/api`;
    }
    return "http://localhost:8000/api";
};
export const api = axios.create({
    baseURL: getAPIBaseURL(),
    timeout: 300000 // 5 minutes for video uploads with transcoding
});
api.interceptors.request.use((config) => {
    if (typeof window !== "undefined") {
        const token = localStorage.getItem("auth_token");
        if (token) {
            config.headers = config.headers ?? {};
            config.headers.Authorization = `Bearer ${token}`;
        }
    }
    return config;
});
