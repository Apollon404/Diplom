import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../api/client";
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
async function fetchStories() {
    const { data } = await api.get("/stories");
    return data;
}
async function fetchRundowns() {
    const { data } = await api.get("/rundowns");
    return data;
}
async function fetchMedia() {
    const { data } = await api.get("/media");
    return data;
}
export default function App() {
    const queryClient = useQueryClient();
    const [currentUser, setCurrentUser] = useState(null);
    const modal = useModal();
    const [activeTab, setActiveTab] = useState("dashboard");
    useEffect(() => {
        const token = localStorage.getItem("auth_token");
        if (!token)
            return;
        api
            .get("/auth/me")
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
        mutationFn: (payload) => api.post("/stories", payload),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stories"] })
    });
    const updateStoryStatus = useMutation({
        mutationFn: ({ storyId, status }) => api.put(`/stories/${storyId}`, { status }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ["stories"] })
    });
    const rundown = rundownsQuery.data?.[0];
    const rundownDetailQuery = useQuery({
        queryKey: ["rundowns", rundown?.id],
        queryFn: async () => {
            if (!rundown?.id)
                return undefined;
            const { data } = await api.get(`/rundowns/${rundown.id}`);
            return data;
        },
        enabled: Boolean(currentUser && rundown?.id)
    });
    if (!currentUser) {
        return _jsx(Login, { onLoggedIn: ({ user }) => setCurrentUser(user) });
    }
    return (_jsxs("div", { className: "layout", children: [_jsxs("header", { className: "hero", children: [_jsxs("div", { children: [_jsx("h1", { children: "ChronicleHub" }), _jsx("p", { children: "Plan rundowns, manage scripts, and keep media organized." })] }), _jsxs("section", { className: "metrics", children: [_jsxs("article", { children: [_jsx("span", { children: "Stories" }), _jsx("strong", { children: storiesQuery.data?.length ?? 0 })] }), _jsxs("article", { children: [_jsx("span", { children: "Media Assets" }), _jsx("strong", { children: mediaQuery.data?.length ?? 0 })] }), _jsxs("article", { children: [_jsx("span", { children: "Signed in as" }), _jsxs("strong", { children: [currentUser.full_name, " (", currentUser.role, ")"] })] }), _jsx("button", { onClick: () => {
                                    localStorage.removeItem("auth_token");
                                    setCurrentUser(null);
                                }, style: {
                                    padding: "0.5rem 1rem",
                                    backgroundColor: "#ef4444",
                                    color: "#fff",
                                    border: "none",
                                    borderRadius: "0.375rem",
                                    cursor: "pointer",
                                    fontSize: "0.875rem",
                                    fontWeight: "600"
                                }, children: "Logout" })] })] }), _jsxs("nav", { style: { display: "flex", gap: "1rem", padding: "1rem", borderBottom: "1px solid #e5e7eb" }, children: [_jsx("button", { onClick: () => setActiveTab("dashboard"), style: {
                            padding: "0.5rem 1rem",
                            border: "none",
                            backgroundColor: activeTab === "dashboard" ? "#4f46e5" : "#f3f4f6",
                            color: activeTab === "dashboard" ? "#fff" : "#374151",
                            borderRadius: "0.375rem",
                            cursor: "pointer",
                            fontWeight: activeTab === "dashboard" ? "600" : "400"
                        }, children: "Dashboard" }), _jsx("button", { onClick: () => setActiveTab("text-editor"), style: {
                            padding: "0.5rem 1rem",
                            border: "none",
                            backgroundColor: activeTab === "text-editor" ? "#4f46e5" : "#f3f4f6",
                            color: activeTab === "text-editor" ? "#fff" : "#374151",
                            borderRadius: "0.375rem",
                            cursor: "pointer",
                            fontWeight: activeTab === "text-editor" ? "600" : "400"
                        }, children: "Text Editor" }), _jsx("button", { onClick: () => setActiveTab("videos"), style: {
                            padding: "0.5rem 1rem",
                            border: "none",
                            backgroundColor: activeTab === "videos" ? "#4f46e5" : "#f3f4f6",
                            color: activeTab === "videos" ? "#fff" : "#374151",
                            borderRadius: "0.375rem",
                            cursor: "pointer",
                            fontWeight: activeTab === "videos" ? "600" : "400"
                        }, children: "Videos" }), _jsx("button", { onClick: () => setActiveTab("output"), style: {
                            padding: "0.5rem 1rem",
                            border: "none",
                            backgroundColor: activeTab === "output" ? "#4f46e5" : "#f3f4f6",
                            color: activeTab === "output" ? "#fff" : "#374151",
                            borderRadius: "0.375rem",
                            cursor: "pointer",
                            fontWeight: activeTab === "output" ? "600" : "400"
                        }, children: "Output" })] }), activeTab === "dashboard" && (_jsxs("main", { className: "grid", children: [_jsx(RundownBoard, { rundown: rundownDetailQuery.data ?? rundown, stories: storiesQuery.data ?? [] }), _jsx(VideoUpload, { showModal: modal.show }), currentUser.role === "administrator" && _jsx(AdminPanel, {})] })), activeTab === "videos" && (_jsx("main", { style: { padding: "1rem" }, children: _jsx(VideoPlayer, { showModal: modal.show }) })), activeTab === "output" && (_jsx("main", { style: { padding: "1rem" }, children: _jsxs("div", { style: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }, children: [_jsx("div", { children: _jsx(ControlPanel, { rundownId: rundown?.id, token: localStorage.getItem("auth_token"), stories: storiesQuery.data ?? [], media: mediaQuery.data ?? [] }) }), _jsxs("div", { style: { display: "flex", flexDirection: "column", gap: "1rem" }, children: [_jsx(PlayerOutput, { rundownId: rundown?.id, token: localStorage.getItem("auth_token") }), _jsx(Prompter, { rundownId: rundown?.id, token: localStorage.getItem("auth_token") })] })] }) })), activeTab === "text-editor" && (_jsx("main", { style: { padding: "1rem", height: "calc(100vh - 200px)" }, children: _jsx(RundownTextEditor, { rundowns: rundownsQuery.data ?? [], stories: storiesQuery.data ?? [], onStatusChange: (storyId, status) => updateStoryStatus.mutate({ storyId, status }), onCreateStory: (payload) => createStory.mutateAsync(payload), isCreatingStory: createStory.isPending, userRole: currentUser.role, token: localStorage.getItem("auth_token") || undefined, currentUserEmail: currentUser.email, showModal: modal.show }) })), modal.visible && (_jsx(Modal, { title: modal.options.title, message: modal.options.message, confirmText: modal.options.confirmText, cancelText: modal.options.cancelText, onConfirm: modal.confirm, onCancel: modal.cancel }))] }));
}
