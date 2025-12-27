import { FormEvent, useState } from "react";
import { api } from "../api/client";
import type { User } from "../types";

interface Props {
  onLoggedIn: (args: { user: User; token: string }) => void;
}

export function Login({ onLoggedIn }: Props) {
  const [email, setEmail] = useState("admin@example.com");
  const [password, setPassword] = useState("admin123");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const form = new URLSearchParams();
      form.append("username", email);
      form.append("password", password);

      const tokenRes = await api.post<{ access_token: string }>(
        "/auth/login",
        form,
        {
          headers: { "Content-Type": "application/x-www-form-urlencoded" }
        }
      );

      const token = tokenRes.data.access_token;
      localStorage.setItem("auth_token", token);

      const meRes = await api.get<User>("/auth/me", {
        headers: { Authorization: `Bearer ${token}` }
      });

      onLoggedIn({ user: meRes.data, token });
    } catch (e) {
      setError("Invalid credentials or server error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="layout">
      <main className="card" style={{ maxWidth: 420, margin: "5rem auto" }}>
        <h1>ChronicleHub</h1>
        <p>Sign in to manage stories and rundowns.</p>
        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Password
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {error && <p style={{ color: "#b91c1c" }}>{error}</p>}
          <button type="submit" disabled={loading}>
            {loading ? "Signing in..." : "Sign in"}
          </button>
          <small>
            Tip: first create an administrator via `/api/auth/seed-admin` in Swagger.
          </small>
        </form>
      </main>
    </div>
  );
}


