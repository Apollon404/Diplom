import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
async function fetchStories() {
    const { data } = await api.get("/stories");
    return data;
}
const roleOptions = ["administrator", "redactor", "journalist"];
async function fetchUsers() {
    const { data } = await api.get("/auth/users");
    return data;
}
export function AdminPanel() {
    const queryClient = useQueryClient();
    const usersQuery = useQuery({ queryKey: ["users"], queryFn: fetchUsers });
    const [fullName, setFullName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [role, setRole] = useState("journalist");
    const createUser = useMutation({
        mutationFn: (payload) => api.post("/auth/users", payload),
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
        mutationFn: (storyId) => api.delete(`/stories/${storyId}/lock`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["stories"] });
        }
    });
    const handleSubmit = (event) => {
        event.preventDefault();
        createUser.mutate({
            full_name: fullName,
            email,
            password,
            role
        });
    };
    return (_jsxs("section", { className: "card", children: [_jsx("h3", { children: "Admin panel \u2013 user management" }), _jsxs("form", { className: "media-form", onSubmit: handleSubmit, children: [_jsxs("label", { children: ["Full name", _jsx("input", { value: fullName, onChange: (e) => setFullName(e.target.value), required: true })] }), _jsxs("label", { children: ["Email", _jsx("input", { type: "email", value: email, onChange: (e) => setEmail(e.target.value), required: true })] }), _jsxs("label", { children: ["Password", _jsx("input", { type: "password", value: password, onChange: (e) => setPassword(e.target.value), required: true })] }), _jsxs("label", { children: ["Role", _jsx("select", { value: role, onChange: (e) => setRole(e.target.value), children: roleOptions.map((r) => (_jsx("option", { value: r, children: r }, r))) })] }), _jsx("button", { type: "submit", disabled: createUser.isPending, children: createUser.isPending ? "Creating..." : "Create user" })] }), _jsx("h4", { children: "Existing users" }), _jsx("ul", { className: "media-list", children: usersQuery.data?.map((u) => (_jsxs("li", { children: [_jsxs("div", { children: [_jsx("strong", { children: u.full_name }), _jsx("small", { children: u.email })] }), _jsx("span", { children: u.role })] }, u.id))) ?? _jsx("p", { children: "No users yet." }) }), _jsx("h4", { children: "Locked stories" }), storiesQuery.isLoading ? (_jsx("p", { children: "Loading..." })) : null, _jsx("ul", { className: "media-list", children: storiesQuery.data?.filter((s) => s.locked_by).length ? (storiesQuery.data.filter((s) => s.locked_by).map((s) => (_jsxs("li", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [_jsxs("div", { children: [_jsx("strong", { children: s.title }), _jsxs("div", { style: { fontSize: 12, color: "#666" }, children: [s.locked_by, " \u2022 ", s.locked_at ? new Date(s.locked_at).toLocaleString() : ""] })] }), _jsx("div", { children: _jsx("button", { onClick: () => unlockStory.mutate(s.id), disabled: unlockStory.isPending, children: unlockStory.isPending ? "Unlocking..." : "Unlock" }) })] }, s.id)))) : (_jsx("p", { children: "No locked stories." })) })] }));
}
