import React, { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
import type { Rundown, Story, StoryPayload, UserRole } from "../types";

export default function RundownTextEditor(props: {
  rundowns: Rundown[];
  stories: Story[];
  onStatusChange: (storyId: number, status: Story["status"]) => void;
  onCreateStory: (payload: StoryPayload) => Promise<any>;
  isCreatingStory: boolean;
  userRole: UserRole;
  token?: string;
  currentUserEmail?: string;
  showModal: (opts: { title?: string; message?: React.ReactNode; confirmText?: string; cancelText?: string }) => Promise<boolean>;
}) {
  const { rundowns, stories, onCreateStory, isCreatingStory, userRole, currentUserEmail, showModal } = props;
  const queryClient = useQueryClient();

  const [selectedRundownId, setSelectedRundownId] = useState<number | null>(rundowns.length ? rundowns[0].id : null);
  const [selectedStoryId, setSelectedStoryId] = useState<number | null>(null);
  const [storiesOrder, setStoriesOrder] = useState<number[]>(stories.map((s) => s.id));
  const [rundownStoryIds, setRundownStoryIds] = useState<number[] | null>(null);
  const [showCreateStory, setShowCreateStory] = useState(false);
  const [showCreateRundown, setShowCreateRundown] = useState(false);
  const [creatingRundown, setCreatingRundown] = useState(false);
  const [storyForm, setStoryForm] = useState<StoryPayload>({ title: "", summary: "", status: "draft" });
  const [rundownForm, setRundownForm] = useState<{ name: string; description?: string }>({ name: "" });
  const [editingRundownId, setEditingRundownId] = useState<number | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState<Partial<Story>>({});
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
        const ids = (data.items || []).map((it: any) => it.story_id).filter(Boolean as any) as number[];
        if (!cancelled) setRundownStoryIds(ids);
      } catch (err) {
        console.error("Failed to fetch rundown items", err);
        if (!cancelled) setRundownStoryIds(null);
      }
    }
    fetchRundownItems();
    return () => { cancelled = true; };
  }, [selectedRundownId]);

  const onDragStart = (e: React.DragEvent, id: number) => e.dataTransfer.setData("text/plain", String(id));
  const onDropOnStory = (e: React.DragEvent, targetId: number) => {
    e.preventDefault();
    const dragged = Number(e.dataTransfer.getData("text/plain"));
    if (!dragged || dragged === targetId) return;
    const without = storiesOrder.filter((id) => id !== dragged);
    const idx = without.indexOf(targetId);
    without.splice(idx, 0, dragged);
    setStoriesOrder(without);
  };

  const selectedStory = stories.find((s) => s.id === selectedStoryId) ?? null;

  const startEdit = async (story: Story) => {
    // try to acquire lock
    try {
      await api.post(`/stories/${story.id}/lock`);
    } catch (err) {
      // ignore - server may return error if locked by someone else
    }
    // open the editor for this story and set selectedStoryId so the right panel shows it
    setSelectedStoryId(story.id);
    setIsEditing(true);
    setEditForm({ ...story });
  };

  const cancelEdit = async (storyId?: number) => {
    if (storyId) {
      try {
        await api.delete(`/stories/${storyId}/lock`);
      } catch (err) {
        // ignore
      }
    }
    setIsEditing(false);
    setEditForm({});
  };

  const saveEdit = async (storyId: number): Promise<boolean> => {
    setIsSaving(true);
    try {
      const payload: StoryPayload = {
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
    } catch (err) {
      console.error("Failed to save story", err);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const changeStatus = async (storyId: number, newStatus?: Story["status"]) => {
    const statusToSet = newStatus ?? (editForm.status as Story["status"]) ?? selectedStory?.status;
    if (!statusToSet) return;
    try {
      await api.put(`/stories/${storyId}`, { status: statusToSet });
      queryClient.invalidateQueries({ queryKey: ["stories"] });
      queryClient.invalidateQueries({ queryKey: ["rundowns"] });
      setEditForm({ ...editForm, status: statusToSet });
    } catch (err) {
      console.error("Failed to change status", err);
      await showModal({ title: "Status change failed", message: "Failed to change story status.", confirmText: "OK" });
    }
  };

  const handleCreateStory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      const res = await onCreateStory(storyForm);
      const created = res && res.data ? res.data : res;
      // If a rundown is selected, add the created story to it
      if (selectedRundownId && created && created.id) {
        try {
          await api.post(`/rundowns/${selectedRundownId}/items`, { story_id: created.id, position: 999 });
          queryClient.invalidateQueries({ queryKey: ["rundowns"] });
        } catch (err) {
          console.error("Failed to attach story to rundown", err);
        }
      }
      setStoryForm({ title: "", summary: "", status: "draft" });
      setShowCreateStory(false);
      queryClient.invalidateQueries({ queryKey: ["stories"] });
    } catch (err) {
      console.error("Failed to create story", err);
    }
  };

  const handleCreateRundown = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingRundown(true);
    try {
      if (editingRundownId) {
        // update existing rundown
        await api.put(`/rundowns/${editingRundownId}`, { name: rundownForm.name, description: rundownForm.description });
      } else {
        await api.post(`/rundowns`, { name: rundownForm.name, description: rundownForm.description });
      }
      setRundownForm({ name: "" });
      setEditingRundownId(null);
      setShowCreateRundown(false);
      queryClient.invalidateQueries({ queryKey: ["rundowns"] });
    } catch (err) {
      console.error("Failed to create rundown", err);
    } finally {
      setCreatingRundown(false);
    }
  };

  const hasUnsavedChanges = (story?: Story | null) => {
    if (!isEditing || !story) return false;
    const titleChanged = (editForm.title ?? "") !== (story.title ?? "");
    const summaryChanged = (editForm.summary ?? "") !== (story.summary ?? "");
    const statusChanged = (editForm.status ?? "") !== (story.status ?? "");
    return titleChanged || summaryChanged || statusChanged;
  };

  const trySelectStory = async (story: Story) => {
    // if currently editing another story and there are unsaved changes, prompt
    const current = stories.find((s) => s.id === selectedStoryId) ?? null;
    if (isEditing && current && hasUnsavedChanges(current) && current.id !== story.id) {
      const save = await showModal({ title: "Unsaved changes", message: "You have not saved your previous story. Do you want to save it?", confirmText: "Yes", cancelText: "No" });
      if (save) {
        const ok = await saveEdit(current.id);
        if (!ok) return; // abort selection on save failure
      } else {
        await cancelEdit(current.id);
      }
    }
    setSelectedStoryId(story.id);
  };

  const tryOpenEditor = async (story: Story) => {
    const current = stories.find((s) => s.id === selectedStoryId) ?? null;
    if (isEditing && current && hasUnsavedChanges(current) && current.id !== story.id) {
      const save = await showModal({ title: "Unsaved changes", message: "You have not saved your previous story. Do you want to save it?", confirmText: "Yes", cancelText: "No" });
      if (save) {
        const ok = await saveEdit(current.id);
        if (!ok) return; // abort
      } else {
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

  const handleDeleteStory = async (storyId: number) => {
    const ok = await showModal({ title: "Delete story", message: "Are you sure you want to delete this story?", confirmText: "Delete", cancelText: "Cancel" });
    if (!ok) return;
    try {
      await api.delete(`/stories/${storyId}`);
      if (selectedStoryId === storyId) setSelectedStoryId(null);
      queryClient.invalidateQueries({ queryKey: ["stories"] });
      queryClient.invalidateQueries({ queryKey: ["rundowns"] });
    } catch (err) {
      console.error("Failed to delete story", err);
      await showModal({ title: "Delete failed", message: "Failed to delete story.", confirmText: "OK" });
    }
  };

  const handleDeleteRundown = async (rundownId: number) => {
    const ok = await showModal({ title: "Delete rundown", message: "Are you sure you want to delete this rundown? This will not delete the stories.", confirmText: "Delete", cancelText: "Cancel" });
    if (!ok) return;
    try {
      await api.delete(`/rundowns/${rundownId}`);
      if (selectedRundownId === rundownId) {
        setSelectedRundownId(rundowns.length ? (rundowns.find((r) => r.id !== rundownId)?.id ?? null) : null);
        setRundownStoryIds(null);
      }
      queryClient.invalidateQueries({ queryKey: ["rundowns"] });
      queryClient.invalidateQueries({ queryKey: ["stories"] });
    } catch (err) {
      console.error("Failed to delete rundown", err);
      await showModal({ title: "Delete failed", message: "Failed to delete rundown.", confirmText: "OK" });
    }
  };

  return (
    <div style={{ display: "flex", gap: "1rem", height: "100%" }}>
      <div style={{ width: 260, borderRight: "1px solid #eee", padding: "1rem", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ marginTop: 0 }}>Rundowns</h3>
          {(userRole === "administrator" || userRole === "redactor") && (
            <button onClick={() => setShowCreateRundown((s) => !s)} style={{ fontSize: "0.85rem" }}>{showCreateRundown ? "Cancel" : "+ New"}</button>
          )}
        </div>

        {showCreateRundown && (
          <form onSubmit={handleCreateRundown} style={{ marginBottom: 8 }}>
            <input required placeholder="Rundown name" value={rundownForm.name} onChange={(e) => setRundownForm({ ...rundownForm, name: e.target.value })} style={{ width: "100%", marginBottom: 6 }} />
            <textarea placeholder="Description" value={rundownForm.description || ""} onChange={(e) => setRundownForm({ ...rundownForm, description: e.target.value })} style={{ width: "100%", marginBottom: 6 }} />
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" disabled={creatingRundown}>{creatingRundown ? "Saving..." : (editingRundownId ? "Save" : "Create Rundown")}</button>
              <button type="button" onClick={() => { setShowCreateRundown(false); setEditingRundownId(null); setRundownForm({ name: "" }); }}>Cancel</button>
            </div>
          </form>
        )}

        <ul style={{ listStyle: "none", padding: 0 }}>
          {rundowns.map((r) => (
            <li key={r.id} style={{ marginBottom: 8, display: "flex", gap: 8, alignItems: "center" }}>
              <button
                onClick={() => setSelectedRundownId(r.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const sid = Number(e.dataTransfer.getData("text/plain"));
                  if (!sid) return;
                  api.post(`/rundowns/${r.id}/items`, { story_id: sid, position: 999 }).then(() => queryClient.invalidateQueries({ queryKey: ["rundowns"] }));
                }}
                style={{ flex: 1, textAlign: "left", background: selectedRundownId === r.id ? "#eef" : undefined }}
              >
                <strong>{r.name}</strong>
                {r.broadcast_at && <div style={{ fontSize: 12, color: "#666" }}>{new Date(r.broadcast_at).toLocaleString()}</div>}
              </button>
              {(userRole === "administrator" || userRole === "redactor") && (
                <div style={{ display: "flex", gap: 6 }}>
                  <button onClick={() => {
                    // open form for editing this rundown
                    setEditingRundownId(r.id);
                    setRundownForm({ name: r.name, description: r.description || "" });
                    setSelectedRundownId(r.id);
                    setShowCreateRundown(true);
                  }}>Edit</button>
                  <button onClick={() => handleDeleteRundown(r.id)} style={{ color: "#b91c1c" }}>Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div style={{ width: 380, padding: "1rem", borderRight: "1px solid #eee" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 style={{ margin: 0 }}>Story Queue</h3>
          {(userRole === "administrator" || userRole === "redactor") && <button onClick={() => setShowCreateStory((s) => !s)} style={{ fontSize: "0.85rem" }}>{showCreateStory ? "Cancel" : "+ New"}</button>}
        </div>

        {showCreateStory && (
          <form onSubmit={handleCreateStory} style={{ marginTop: 8 }}>
            <input required placeholder="Title" value={storyForm.title} onChange={(e) => setStoryForm({ ...storyForm, title: e.target.value })} style={{ width: "100%", marginBottom: 6 }} />
            <textarea placeholder="Summary" value={storyForm.summary || ""} onChange={(e) => setStoryForm({ ...storyForm, summary: e.target.value })} style={{ width: "100%", marginBottom: 6 }} />
            <select value={storyForm.status} onChange={(e) => setStoryForm({ ...storyForm, status: e.target.value as Story["status"] })} style={{ width: "100%", marginBottom: 6 }}>
              {(["draft", "ready", "approved", "on_air", "archived"] as Story["status"][]).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="submit" disabled={isCreatingStory}>Create Story</button>
          </form>
        )}

        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          {
            // If `rundownStoryIds` is non-null it means a rundown is selected.
            // If it's an empty array, show no stories. If it's null, show all stories.
            (rundownStoryIds !== null
              ? rundownStoryIds.map((sid) => stories.find((s) => s.id === sid)).filter(Boolean as any)
              : storiesOrder.map((sid) => stories.find((s) => s.id === sid)).filter(Boolean as any)
            ).map((story) => {
            if (!story) return null;
            return (
              <div
                key={story.id}
                draggable
                onDragStart={(e) => onDragStart(e, story.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => onDropOnStory(e, story.id)}
                style={{ padding: 10, background: selectedStoryId === story.id ? "#eef" : "#f7f7f7", borderRadius: 6, cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                onClick={() => trySelectStory(story)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  tryOpenEditor(story);
                }}
              >
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>#{story.id} — {story.title}</div>
                  <div style={{ fontSize: 12, color: "#666" }}>{story.summary}</div>
                </div>
                <div style={{ marginLeft: 8, display: "flex", gap: 8, alignItems: "center" }}>
                  {story.locked_by ? <div title={`Locked by ${story.locked_by}`}>🔒</div> : null}
                  {(userRole === "administrator" || userRole === "redactor") && <button onClick={(e) => { e.stopPropagation(); tryOpenEditor(story); }}>Edit</button>}
                  {(userRole === "administrator" || userRole === "redactor") && <button onClick={(e) => { e.stopPropagation(); handleDeleteStory(story.id); }} style={{ color: "#b91c1c" }}>Delete</button>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ flex: 1, padding: "1rem", overflowY: "auto" }}>
        {selectedStory ? (
          <div>
                {isEditing && selectedStoryId === selectedStory.id ? (
              <div>
                <input value={String(editForm.title || "")} onChange={(e) => setEditForm({ ...editForm, title: e.target.value })} style={{ width: "100%", marginBottom: 8 }} />
                <textarea rows={18} value={String(editForm.summary || "")} onChange={(e) => setEditForm({ ...editForm, summary: e.target.value })} style={{ width: "100%", marginBottom: 8, minHeight: 300 }} />
                <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
                  <button onClick={() => saveEdit(selectedStory.id)} disabled={isSaving}>{isSaving ? "Saving..." : "Save"}</button>
                  <button onClick={() => cancelEdit(selectedStory.id)}>Cancel</button>
                </div>

                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {/* Role-aware status controls */}
                  {userRole === "journalist" ? (
                    // Journalists may only move draft -> ready
                    selectedStory.status === "draft" ? (
                      <button onClick={() => changeStatus(selectedStory.id, "ready")}>Mark Ready</button>
                    ) : (
                      <div style={{ color: "#666" }}>Status change not permitted</div>
                    )
                  ) : (
                    // Redactor/Admin can pick any status
                    <>
                      <select value={(editForm.status as Story["status"]) ?? selectedStory.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as Story["status"] })}>
                        {(["draft", "ready", "approved", "on_air", "archived"] as Story["status"][]).map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <button onClick={() => changeStatus(selectedStory.id)} style={{ fontSize: "0.9rem" }}>Change status</button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <h2 style={{ marginTop: 0 }}>{selectedStory.title}</h2>
                <p><strong>Status:</strong> {selectedStory.status}</p>
                <p>{selectedStory.summary}</p>
                <p style={{ color: "#666", fontSize: 13 }}><strong>Last edited by:</strong> {selectedStory.last_edited_by ?? "—"}</p>
                {selectedStory.locked_by && <p style={{ color: "#b91c1c" }}>Locked by: {selectedStory.locked_by}</p>}
                {(userRole === "administrator" || userRole === "redactor") && <div style={{ marginTop: 8 }}><button onClick={() => startEdit(selectedStory)}>Edit story</button></div>}
              </div>
            )}
          </div>
        ) : (
          <div style={{ color: "#666" }}>Select a story to view details</div>
        )}
      </div>
    </div>
  );
}
