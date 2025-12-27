import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormEvent, useState } from "react";

import { api } from "../api/client";
import type { User, UserRole, Story } from "../types";

async function fetchStories(): Promise<Story[]> {
  const { data } = await api.get<Story[]>("/stories");
  return data;
}

const roleOptions: UserRole[] = ["administrator", "redactor", "journalist"];

async function fetchUsers(): Promise<User[]> {
  const { data } = await api.get<User[]>("/auth/users");
  return data;
}

export function AdminPanel() {
  const queryClient = useQueryClient();
  const usersQuery = useQuery({ queryKey: ["users"], queryFn: fetchUsers });

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("journalist");

  const createUser = useMutation({
    mutationFn: (payload: {
      full_name: string;
      email: string;
      password: string;
      role: UserRole;
    }) => api.post("/auth/users", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      setFullName("");
      setEmail("");
      setPassword("");
      setRole("journalist");
    }
  });

  const storiesQuery = useQuery({ queryKey: ["stories"], queryFn: fetchStories });

  const unlockStory = useMutation({
    mutationFn: (storyId: number) => api.delete(`/stories/${storyId}/lock`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["stories"] });
    }
  });

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    createUser.mutate({
      full_name: fullName,
      email,
      password,
      role
    });
  };

  return (
    <section className="card">
      <h3>Admin panel – user management</h3>
      <form className="media-form" onSubmit={handleSubmit}>
        <label>
          Full name
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        </label>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <label>
          Role
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={createUser.isPending}>
          {createUser.isPending ? "Creating..." : "Create user"}
        </button>
      </form>

      <h4>Existing users</h4>
      <ul className="media-list">
        {usersQuery.data?.map((u) => (
          <li key={u.id}>
            <div>
              <strong>{u.full_name}</strong>
              <small>{u.email}</small>
            </div>
            <span>{u.role}</span>
          </li>
        )) ?? <p>No users yet.</p>}
      </ul>

      <h4>Locked stories</h4>
      {storiesQuery.isLoading ? (
        <p>Loading...</p>
      ) : null}
      <ul className="media-list">
        {storiesQuery.data?.filter((s) => s.locked_by).length ? (
          storiesQuery.data!.filter((s) => s.locked_by).map((s) => (
            <li key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong>{s.title}</strong>
                <div style={{ fontSize: 12, color: "#666" }}>{s.locked_by} • {s.locked_at ? new Date(s.locked_at).toLocaleString() : ""}</div>
              </div>
              <div>
                <button onClick={() => unlockStory.mutate(s.id)} disabled={unlockStory.isPending}>{unlockStory.isPending ? "Unlocking..." : "Unlock"}</button>
              </div>
            </li>
          ))
        ) : (
          <p>No locked stories.</p>
        )}
      </ul>
    </section>
  );
}


