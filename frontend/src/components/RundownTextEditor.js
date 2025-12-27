import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
export default function RundownTextEditor(props) {
    const { rundowns, stories, onCreateStory, isCreatingStory, userRole, currentUserEmail, showModal } = props;
    const queryClient = useQueryClient();
    const [selectedRundownId, setSelectedRundownId] = useState(rundowns.length ? rundowns[0].id : null);
    const [selectedStoryId, setSelectedStoryId] = useState(null);
    const [storiesOrder, setStoriesOrder] = useState(stories.map((s) => s.id));
    const [rundownStoryIds, setRundownStoryIds] = useState(null);
    const [showCreateStory, setShowCreateStory] = useState(false);
    const [showCreateRundown, setShowCreateRundown] = useState(false);
    const [creatingRundown, setCreatingRundown] = useState(false);
    const [storyForm, setStoryForm] = useState({ title: "", summary: "", status: "draft" });
    const [rundownForm, setRundownForm] = useState({ name: "" });
    const [editingRundownId, setEditingRundownId] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [editForm, setEditForm] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    useEffect(() => setStoriesOrder(stories.map((s) => s.id)), [stories]);
    // When the selected rundown changes, fetch its items to show only linked stories
    useEffect(() => {
        let cancelled = false;
        async function fetchRundownItems() {
            if (!selectedRundownId) {
                setRundownStoryIds(null);
                return;
            }
            try {
                const { data } = await api.get(`/rundowns/${selectedRundownId}`);
                // data.items is expected to be an array of objects with story_id
                const ids = (data.items || []).map((it) => it.story_id).filter(Boolean);
                if (!cancelled)
                    setRundownStoryIds(ids);
            }
            catch (err) {
                console.error("Failed to fetch rundown items", err);
                if (!cancelled)
                    setRundownStoryIds(null);
            }
        }
        fetchRundownItems();
        return () => { cancelled = true; };
    }, [selectedRundownId]);
    const onDragStart = (e, id) => e.dataTransfer.setData("text/plain", String(id));
    const onDropOnStory = (e, targetId) => {
        e.preventDefault();
        const dragged = Number(e.dataTransfer.getData("text/plain"));
        if (!dragged || dragged === targetId)
            return;
        const without = storiesOrder.filter((id) => id !== dragged);
        const idx = without.indexOf(targetId);
        without.splice(idx, 0, dragged);
        setStoriesOrder(without);
    };
    const selectedStory = stories.find((s) => s.id === selectedStoryId) ?? null;
    const startEdit = async (story) => {
        // try to acquire lock
        try {
            await api.post(`/stories/${story.id}/lock`);
        }
        catch (err) {
            // ignore - server may return error if locked by someone else
        }
        // open the editor for this story and set selectedStoryId so the right panel shows it
        setSelectedStoryId(story.id);
        setIsEditing(true);
        setEditForm({ ...story });
    };
    const cancelEdit = async (storyId) => {
        if (storyId) {
            try {
                await api.delete(`/stories/${storyId}/lock`);
            }
            catch (err) {
                // ignore
            }
        }
        setIsEditing(false);
        setEditForm({});
    };
    const saveEdit = async (storyId) => {
        setIsSaving(true);
        try {
            const payload = {
                title: String(editForm.title ?? ""),
                summary: editForm.summary ?? undefined,
                status: editForm.status ?? undefined,
            };
            await api.put(`/stories/${storyId}`, payload);
            await api.delete(`/stories/${storyId}/lock`);
            queryClient.invalidateQueries({ queryKey: ["stories"] });
            setIsEditing(false);
            setEditForm({});
            return true;
        }
        catch (err) {
            console.error("Failed to save story", err);
            return false;
        }
        finally {
            setIsSaving(false);
        }
    };
    const changeStatus = async (storyId, newStatus) => {
        const statusToSet = newStatus ?? editForm.status ?? selectedStory?.status;
        if (!statusToSet)
            return;
        try {
            await api.put(`/stories/${storyId}`, { status: statusToSet });
            queryClient.invalidateQueries({ queryKey: ["stories"] });
            queryClient.invalidateQueries({ queryKey: ["rundowns"] });
            setEditForm({ ...editForm, status: statusToSet });
        }
        catch (err) {
            console.error("Failed to change status", err);
            await showModal({ title: "Status change failed", message: "Failed to change story status.", confirmText: "OK" });
        }
    };
    const handleCreateStory = async (e) => {
        if (e)
            e.preventDefault();
        try {
            const res = await onCreateStory(storyForm);
            const created = res && res.data ? res.data : res;
            // If a rundown is selected, add the created story to it
            if (selectedRundownId && created && created.id) {
                try {
                    await api.post(`/rundowns/${selectedRundownId}/items`, { story_id: created.id, position: 999 });
                    queryClient.invalidateQueries({ queryKey: ["rundowns"] });
                }
                catch (err) {
                    console.error("Failed to attach story to rundown", err);
                }
            }
            setStoryForm({ title: "", summary: "", status: "draft" });
            setShowCreateStory(false);
            queryClient.invalidateQueries({ queryKey: ["stories"] });
        }
        catch (err) {
            console.error("Failed to create story", err);
        }
    };
    const handleCreateRundown = async (e) => {
        e.preventDefault();
        setCreatingRundown(true);
        try {
            if (editingRundownId) {
                // update existing rundown
                await api.put(`/rundowns/${editingRundownId}`, { name: rundownForm.name, description: rundownForm.description });
            }
            else {
                await api.post(`/rundowns`, { name: rundownForm.name, description: rundownForm.description });
            }
            setRundownForm({ name: "" });
            setEditingRundownId(null);
            setShowCreateRundown(false);
            queryClient.invalidateQueries({ queryKey: ["rundowns"] });
        }
        catch (err) {
            console.error("Failed to create rundown", err);
        }
        finally {
            setCreatingRundown(false);
        }
    };
    const hasUnsavedChanges = (story) => {
        if (!isEditing || !story)
            return false;
        const titleChanged = (editForm.title ?? "") !== (story.title ?? "");
        const summaryChanged = (editForm.summary ?? "") !== (story.summary ?? "");
        const statusChanged = (editForm.status ?? "") !== (story.status ?? "");
        return titleChanged || summaryChanged || statusChanged;
    };
    const trySelectStory = async (story) => {
        // if currently editing another story and there are unsaved changes, prompt
        const current = stories.find((s) => s.id === selectedStoryId) ?? null;
        if (isEditing && current && hasUnsavedChanges(current) && current.id !== story.id) {
            const save = await showModal({ title: "Unsaved changes", message: "You have not saved your previous story. Do you want to save it?", confirmText: "Yes", cancelText: "No" });
            if (save) {
                const ok = await saveEdit(current.id);
                if (!ok)
                    return; // abort selection on save failure
            }
            else {
                await cancelEdit(current.id);
            }
        }
        setSelectedStoryId(story.id);
    };
    const tryOpenEditor = async (story) => {
        const current = stories.find((s) => s.id === selectedStoryId) ?? null;
        if (isEditing && current && hasUnsavedChanges(current) && current.id !== story.id) {
            const save = await showModal({ title: "Unsaved changes", message: "You have not saved your previous story. Do you want to save it?", confirmText: "Yes", cancelText: "No" });
            if (save) {
                const ok = await saveEdit(current.id);
                if (!ok)
                    return; // abort
            }
            else {
                await cancelEdit(current.id);
            }
        }
        // check lock before opening
        const lockedByOther = !!(story.locked_by && story.locked_by !== currentUserEmail);
        if (lockedByOther) {
            await showModal({ title: "Locked", message: `Story is locked by ${story.locked_by}`, confirmText: "OK" });
            return;
        }
        await startEdit(story);
    };
    const handleDeleteStory = async (storyId) => {
        const ok = await showModal({ title: "Delete story", message: "Are you sure you want to delete this story?", confirmText: "Delete", cancelText: "Cancel" });
        if (!ok)
            return;
        try {
            await api.delete(`/stories/${storyId}`);
            if (selectedStoryId === storyId)
                setSelectedStoryId(null);
            queryClient.invalidateQueries({ queryKey: ["stories"] });
            queryClient.invalidateQueries({ queryKey: ["rundowns"] });
        }
        catch (err) {
            console.error("Failed to delete story", err);
            await showModal({ title: "Delete failed", message: "Failed to delete story.", confirmText: "OK" });
        }
    };
    const handleDeleteRundown = async (rundownId) => {
        const ok = await showModal({ title: "Delete rundown", message: "Are you sure you want to delete this rundown? This will not delete the stories.", confirmText: "Delete", cancelText: "Cancel" });
        if (!ok)
            return;
        try {
            await api.delete(`/rundowns/${rundownId}`);
            if (selectedRundownId === rundownId) {
                setSelectedRundownId(rundowns.length ? (rundowns.find((r) => r.id !== rundownId)?.id ?? null) : null);
                setRundownStoryIds(null);
            }
            queryClient.invalidateQueries({ queryKey: ["rundowns"] });
            queryClient.invalidateQueries({ queryKey: ["stories"] });
        }
        catch (err) {
            console.error("Failed to delete rundown", err);
            await showModal({ title: "Delete failed", message: "Failed to delete rundown.", confirmText: "OK" });
        }
    };
    return (_jsxs("div", { style: { display: "flex", gap: "1rem", height: "100%" }, children: [_jsxs("div", { style: { width: 260, borderRight: "1px solid #eee", padding: "1rem", overflowY: "auto" }, children: [_jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [_jsx("h3", { style: { marginTop: 0 }, children: "Rundowns" }), (userRole === "administrator" || userRole === "redactor") && (_jsx("button", { onClick: () => setShowCreateRundown((s) => !s), style: { fontSize: "0.85rem" }, children: showCreateRundown ? "Cancel" : "+ New" }))] }), showCreateRundown && (_jsxs("form", { onSubmit: handleCreateRundown, style: { marginBottom: 8 }, children: [_jsx("input", { required: true, placeholder: "Rundown name", value: rundownForm.name, onChange: (e) => setRundownForm({ ...rundownForm, name: e.target.value }), style: { width: "100%", marginBottom: 6 } }), _jsx("textarea", { placeholder: "Description", value: rundownForm.description || "", onChange: (e) => setRundownForm({ ...rundownForm, description: e.target.value }), style: { width: "100%", marginBottom: 6 } }), _jsxs("div", { style: { display: "flex", gap: 8 }, children: [_jsx("button", { type: "submit", disabled: creatingRundown, children: creatingRundown ? "Saving..." : (editingRundownId ? "Save" : "Create Rundown") }), _jsx("button", { type: "button", onClick: () => { setShowCreateRundown(false); setEditingRundownId(null); setRundownForm({ name: "" }); }, children: "Cancel" })] })] })), _jsx("ul", { style: { listStyle: "none", padding: 0 }, children: rundowns.map((r) => (_jsxs("li", { style: { marginBottom: 8, display: "flex", gap: 8, alignItems: "center" }, children: [_jsxs("button", { onClick: () => setSelectedRundownId(r.id), onDragOver: (e) => e.preventDefault(), onDrop: (e) => {
                                        e.preventDefault();
                                        const sid = Number(e.dataTransfer.getData("text/plain"));
                                        if (!sid)
                                            return;
                                        api.post(`/rundowns/${r.id}/items`, { story_id: sid, position: 999 }).then(() => queryClient.invalidateQueries({ queryKey: ["rundowns"] }));
                                    }, style: { flex: 1, textAlign: "left", background: selectedRundownId === r.id ? "#eef" : undefined }, children: [_jsx("strong", { children: r.name }), r.broadcast_at && _jsx("div", { style: { fontSize: 12, color: "#666" }, children: new Date(r.broadcast_at).toLocaleString() })] }), (userRole === "administrator" || userRole === "redactor") && (_jsxs("div", { style: { display: "flex", gap: 6 }, children: [_jsx("button", { onClick: () => {
                                                // open form for editing this rundown
                                                setEditingRundownId(r.id);
                                                setRundownForm({ name: r.name, description: r.description || "" });
                                                setSelectedRundownId(r.id);
                                                setShowCreateRundown(true);
                                            }, children: "Edit" }), _jsx("button", { onClick: () => handleDeleteRundown(r.id), style: { color: "#b91c1c" }, children: "Delete" })] }))] }, r.id))) })] }), _jsxs("div", { style: { width: 380, padding: "1rem", borderRight: "1px solid #eee" }, children: [_jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" }, children: [_jsx("h3", { style: { margin: 0 }, children: "Story Queue" }), (userRole === "administrator" || userRole === "redactor") && _jsx("button", { onClick: () => setShowCreateStory((s) => !s), style: { fontSize: "0.85rem" }, children: showCreateStory ? "Cancel" : "+ New" })] }), showCreateStory && (_jsxs("form", { onSubmit: handleCreateStory, style: { marginTop: 8 }, children: [_jsx("input", { required: true, placeholder: "Title", value: storyForm.title, onChange: (e) => setStoryForm({ ...storyForm, title: e.target.value }), style: { width: "100%", marginBottom: 6 } }), _jsx("textarea", { placeholder: "Summary", value: storyForm.summary || "", onChange: (e) => setStoryForm({ ...storyForm, summary: e.target.value }), style: { width: "100%", marginBottom: 6 } }), _jsx("select", { value: storyForm.status, onChange: (e) => setStoryForm({ ...storyForm, status: e.target.value }), style: { width: "100%", marginBottom: 6 }, children: ["draft", "ready", "approved", "on_air", "archived"].map((s) => _jsx("option", { value: s, children: s }, s)) }), _jsx("button", { type: "submit", disabled: isCreatingStory, children: "Create Story" })] })), _jsx("div", { style: { marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }, children: 
                        // If `rundownStoryIds` is non-null it means a rundown is selected.
                        // If it's an empty array, show no stories. If it's null, show all stories.
                        (rundownStoryIds !== null
                            ? rundownStoryIds.map((sid) => stories.find((s) => s.id === sid)).filter(Boolean)
                            : storiesOrder.map((sid) => stories.find((s) => s.id === sid)).filter(Boolean)).map((story) => {
                            if (!story)
                                return null;
                            return (_jsxs("div", { draggable: true, onDragStart: (e) => onDragStart(e, story.id), onDragOver: (e) => e.preventDefault(), onDrop: (e) => onDropOnStory(e, story.id), style: { padding: 10, background: selectedStoryId === story.id ? "#eef" : "#f7f7f7", borderRadius: 6, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }, onClick: () => trySelectStory(story), onDoubleClick: (e) => {
                                    e.stopPropagation();
                                    tryOpenEditor(story);
                                }, children: [_jsxs("div", { style: { flex: 1 }, children: [_jsxs("div", { style: { fontWeight: 600 }, children: ["#", story.id, " \u2014 ", story.title] }), _jsx("div", { style: { fontSize: 12, color: "#666" }, children: story.summary })] }), _jsxs("div", { style: { marginLeft: 8, display: "flex", gap: 8, alignItems: "center" }, children: [story.locked_by ? _jsx("div", { title: `Locked by ${story.locked_by}`, children: "\uD83D\uDD12" }) : null, (userRole === "administrator" || userRole === "redactor") && _jsx("button", { onClick: (e) => { e.stopPropagation(); tryOpenEditor(story); }, children: "Edit" }), (userRole === "administrator" || userRole === "redactor") && _jsx("button", { onClick: (e) => { e.stopPropagation(); handleDeleteStory(story.id); }, style: { color: "#b91c1c" }, children: "Delete" })] })] }, story.id));
                        }) })] }), _jsx("div", { style: { flex: 1, padding: "1rem", overflowY: "auto" }, children: selectedStory ? (_jsx("div", { children: isEditing && selectedStoryId === selectedStory.id ? (_jsxs("div", { children: [_jsx("input", { value: String(editForm.title || ""), onChange: (e) => setEditForm({ ...editForm, title: e.target.value }), style: { width: "100%", marginBottom: 8 } }), _jsx("textarea", { rows: 18, value: String(editForm.summary || ""), onChange: (e) => setEditForm({ ...editForm, summary: e.target.value }), style: { width: "100%", marginBottom: 8, minHeight: 300 } }), _jsxs("div", { style: { display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }, children: [_jsx("button", { onClick: () => saveEdit(selectedStory.id), disabled: isSaving, children: isSaving ? "Saving..." : "Save" }), _jsx("button", { onClick: () => cancelEdit(selectedStory.id), children: "Cancel" })] }), _jsx("div", { style: { display: "flex", gap: 8, alignItems: "center" }, children: userRole === "journalist" ? (
                                // Journalists may only move draft -> ready
                                selectedStory.status === "draft" ? (_jsx("button", { onClick: () => changeStatus(selectedStory.id, "ready"), children: "Mark Ready" })) : (_jsx("div", { style: { color: "#666" }, children: "Status change not permitted" }))) : (
                                // Redactor/Admin can pick any status
                                _jsxs(_Fragment, { children: [_jsx("select", { value: editForm.status ?? selectedStory.status, onChange: (e) => setEditForm({ ...editForm, status: e.target.value }), children: ["draft", "ready", "approved", "on_air", "archived"].map((s) => (_jsx("option", { value: s, children: s }, s))) }), _jsx("button", { onClick: () => changeStatus(selectedStory.id), style: { fontSize: "0.9rem" }, children: "Change status" })] })) })] })) : (_jsxs("div", { children: [_jsx("h2", { style: { marginTop: 0 }, children: selectedStory.title }), _jsxs("p", { children: [_jsx("strong", { children: "Status:" }), " ", selectedStory.status] }), _jsx("p", { children: selectedStory.summary }), _jsxs("p", { style: { color: "#666", fontSize: 13 }, children: [_jsx("strong", { children: "Last edited by:" }), " ", selectedStory.last_edited_by ?? "—"] }), selectedStory.locked_by && _jsxs("p", { style: { color: "#b91c1c" }, children: ["Locked by: ", selectedStory.locked_by] }), (userRole === "administrator" || userRole === "redactor") && _jsx("div", { style: { marginTop: 8 }, children: _jsx("button", { onClick: () => startEdit(selectedStory), children: "Edit story" }) })] })) })) : (_jsx("div", { style: { color: "#666" }, children: "Select a story to view details" })) })] }));
}
