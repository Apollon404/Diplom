import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { MediaAsset, Rundown, Story, StoryPayload, User } from "../types";
import { RundownBoard } from "../components/RundownBoard";
import RundownTextEditor from "../components/RundownTextEditor";
import Modal from "../components/Modal";
import { useModal } from "../hooks/useModal";
import { VideoUpload } from "../components/VideoUpload";
import { VideoPlayer } from "../components/VideoPlayer";
import { AdminPanel } from "../components/AdminPanel";
import ControlPanel from "../components/ControlPanel";
import Prompter from "../components/Prompter";
import PlayerOutput from "../components/PlayerOutput";
import { Login } from "./Login";

async function fetchStories(): Promise<Story[]> {
  const { data } = await api.get<Story[]>("/stories");
  return data;
}

async function fetchRundowns(): Promise<Rundown[]> {
  const { data } = await api.get<Rundown[]>("/rundowns");
  return data;
}

async function fetchMedia(): Promise<MediaAsset[]> {
  const { data } = await api.get<MediaAsset[]>("/media");
  return data;
}

export default function App() {
  const queryClient = useQueryClient();

  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const modal = useModal();
  const [activeTab, setActiveTab] = useState<"dashboard" | "videos" | "text-editor" | "output">("dashboard");

  useEffect(() => {
    const token = localStorage.getItem("auth_token");
    if (!token) return;
    api
      .get<User>("/auth/me")
      .then((res) => setCurrentUser(res.data))
      .catch(() => {
        localStorage.removeItem("auth_token");
      });
  }, []);
  const storiesQuery = useQuery({
    queryKey: ["stories"],
    queryFn: fetchStories,
    enabled: Boolean(currentUser)
  });
  const rundownsQuery = useQuery({
    queryKey: ["rundowns"],
    queryFn: fetchRundowns,
    enabled: Boolean(currentUser)
  });
  const mediaQuery = useQuery({
    queryKey: ["media"],
    queryFn: fetchMedia,
    enabled: Boolean(currentUser)
  });

  const createStory = useMutation({
    mutationFn: (payload: StoryPayload) => api.post("/stories", payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stories"] })
  });

  const updateStoryStatus = useMutation({
    mutationFn: ({ storyId, status }: { storyId: number; status: Story["status"] }) =>
      api.put(`/stories/${storyId}`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stories"] })
  });

  const rundown = rundownsQuery.data?.[0];
  const rundownDetailQuery = useQuery({
    queryKey: ["rundowns", rundown?.id],
    queryFn: async () => {
      if (!rundown?.id) return undefined;
      const { data } = await api.get<Rundown>(`/rundowns/${rundown.id}`);
      return data;
    },
    enabled: Boolean(currentUser && rundown?.id)
  });

  if (!currentUser) {
    return <Login onLoggedIn={({ user }) => setCurrentUser(user)} />;
  }

  return (
    <div className="layout">
      <header className="hero">
        <div>
          <h1>ChronicleHub</h1>
          <p>Plan rundowns, manage scripts, and keep media organized.</p>
        </div>
        <section className="metrics">
          <article>
            <span>Stories</span>
            <strong>{storiesQuery.data?.length ?? 0}</strong>
          </article>
          <article>
            <span>Media Assets</span>
            <strong>{mediaQuery.data?.length ?? 0}</strong>
          </article>
          <article>
            <span>Signed in as</span>
            <strong>{currentUser.full_name} ({currentUser.role})</strong>
          </article>
          <button
            onClick={() => {
              localStorage.removeItem("auth_token");
              setCurrentUser(null);
            }}
            style={{
              padding: "0.5rem 1rem",
              backgroundColor: "#ef4444",
              color: "#fff",
              border: "none",
              borderRadius: "0.375rem",
              cursor: "pointer",
              fontSize: "0.875rem",
              fontWeight: "600"
            }}
          >
            Logout
          </button>
        </section>
      </header>

      <nav style={{ display: "flex", gap: "1rem", padding: "1rem", borderBottom: "1px solid #e5e7eb" }}>
        <button
          onClick={() => setActiveTab("dashboard")}
          style={{
            padding: "0.5rem 1rem",
            border: "none",
            backgroundColor: activeTab === "dashboard" ? "#4f46e5" : "#f3f4f6",
            color: activeTab === "dashboard" ? "#fff" : "#374151",
            borderRadius: "0.375rem",
            cursor: "pointer",
            fontWeight: activeTab === "dashboard" ? "600" : "400"
          }}
        >
          Dashboard
        </button>
        <button
          onClick={() => setActiveTab("text-editor")}
          style={{
            padding: "0.5rem 1rem",
            border: "none",
            backgroundColor: activeTab === "text-editor" ? "#4f46e5" : "#f3f4f6",
            color: activeTab === "text-editor" ? "#fff" : "#374151",
            borderRadius: "0.375rem",
            cursor: "pointer",
            fontWeight: activeTab === "text-editor" ? "600" : "400"
          }}
        >
          Text Editor
        </button>
        <button
          onClick={() => setActiveTab("videos")}
          style={{
            padding: "0.5rem 1rem",
            border: "none",
            backgroundColor: activeTab === "videos" ? "#4f46e5" : "#f3f4f6",
            color: activeTab === "videos" ? "#fff" : "#374151",
            borderRadius: "0.375rem",
            cursor: "pointer",
            fontWeight: activeTab === "videos" ? "600" : "400"
          }}
        >
          Videos
        </button>
        <button
          onClick={() => setActiveTab("output")}
          style={{
            padding: "0.5rem 1rem",
            border: "none",
            backgroundColor: activeTab === "output" ? "#4f46e5" : "#f3f4f6",
            color: activeTab === "output" ? "#fff" : "#374151",
            borderRadius: "0.375rem",
            cursor: "pointer",
            fontWeight: activeTab === "output" ? "600" : "400"
          }}
        >
          Output
        </button>
      </nav>

      {activeTab === "dashboard" && (
        <main className="grid">
          <RundownBoard
            rundown={rundownDetailQuery.data ?? rundown}
            stories={storiesQuery.data ?? []}
          />

          <VideoUpload showModal={modal.show} />

          {currentUser.role === "administrator" && <AdminPanel />}
        </main>
      )}

      {activeTab === "videos" && (
        <main style={{ padding: "1rem" }}>
          <VideoPlayer showModal={modal.show} />
        </main>
      )}

      {activeTab === "output" && (
        <main style={{ padding: "1rem" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
            <div>
              <ControlPanel
                rundownId={rundown?.id}
                token={localStorage.getItem("auth_token")}
                stories={storiesQuery.data ?? []}
                media={mediaQuery.data ?? []}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <PlayerOutput rundownId={rundown?.id} token={localStorage.getItem("auth_token")} />
              <Prompter rundownId={rundown?.id} token={localStorage.getItem("auth_token")} />
            </div>
          </div>
        </main>
      )}

      {activeTab === "text-editor" && (
        <main style={{ padding: "1rem", height: "calc(100vh - 200px)" }}>
          <RundownTextEditor
            rundowns={rundownsQuery.data ?? []}
            stories={storiesQuery.data ?? []}
            onStatusChange={(storyId: number, status: Story["status"]) => updateStoryStatus.mutate({ storyId, status })}
            onCreateStory={(payload: StoryPayload) => createStory.mutateAsync(payload)}
            isCreatingStory={createStory.isPending}
            userRole={currentUser.role}
            token={localStorage.getItem("auth_token") || undefined}
            currentUserEmail={currentUser.email}
            showModal={modal.show}
          />
        </main>
      )}
      {modal.visible && (
        <Modal
          title={modal.options.title}
          message={modal.options.message}
          confirmText={modal.options.confirmText}
          cancelText={modal.options.cancelText}
          onConfirm={modal.confirm}
          onCancel={modal.cancel}
        />
      )}
    </div>
  );
}
