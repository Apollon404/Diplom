import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { api } from "../api/client";
export function Login({ onLoggedIn }) {
    const [email, setEmail] = useState("admin@example.com");
    const [password, setPassword] = useState("admin123");
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const handleSubmit = async (event) => {
        event.preventDefault();
        setError(null);
        setLoading(true);
        try {
            const form = new URLSearchParams();
            form.append("username", email);
            form.append("password", password);
            const tokenRes = await api.post("/auth/login", form, {
                headers: { "Content-Type": "application/x-www-form-urlencoded" }
            });
            const token = tokenRes.data.access_token;
            localStorage.setItem("auth_token", token);
            const meRes = await api.get("/auth/me", {
                headers: { Authorization: `Bearer ${token}` }
            });
            onLoggedIn({ user: meRes.data, token });
        }
        catch (e) {
            setError("Invalid credentials or server error");
        }
        finally {
            setLoading(false);
        }
    };
    return (_jsx("div", { className: "layout", children: _jsxs("main", { className: "card", style: { maxWidth: 420, margin: "5rem auto" }, children: [_jsx("h1", { children: "ChronicleHub" }), _jsx("p", { children: "Sign in to manage stories and rundowns." }), _jsxs("form", { onSubmit: handleSubmit, style: { display: "flex", flexDirection: "column", gap: "0.75rem" }, children: [_jsxs("label", { children: ["Email", _jsx("input", { type: "email", required: true, value: email, onChange: (e) => setEmail(e.target.value) })] }), _jsxs("label", { children: ["Password", _jsx("input", { type: "password", required: true, value: password, onChange: (e) => setPassword(e.target.value) })] }), error && _jsx("p", { style: { color: "#b91c1c" }, children: error }), _jsx("button", { type: "submit", disabled: loading, children: loading ? "Signing in..." : "Sign in" }), _jsx("small", { children: "Tip: first create an administrator via `/api/auth/seed-admin` in Swagger." })] })] }) }));
}
