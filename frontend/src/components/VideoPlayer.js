import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api/client";
async function fetchVideos() {
    const { data } = await api.get("/media");
    return data;
}
async function fetchDuplicateAlerts() {
    const { data } = await api.get("/media/duplicates");
    return data;
}
export function VideoPlayer(props) {
    const { showModal } = props;
    const queryClient = useQueryClient();
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [streamUrl, setStreamUrl] = useState(null); // preview (low-res)
    const [hiResUrl, setHiResUrl] = useState(null);
    const [newFilename, setNewFilename] = useState({});
    const [deleteError, setDeleteError] = useState(null);
    const [deleteSuccess, setDeleteSuccess] = useState(null);
    const videosQuery = useQuery({
        queryKey: ["videos"],
        queryFn: fetchVideos
    });
    const alertsQuery = useQuery({
        queryKey: ["duplicate-alerts"],
        queryFn: fetchDuplicateAlerts,
        refetchInterval: 5000 // Poll every 5 seconds
    });
    const resolveDuplicate = useMutation({
        mutationFn: async ({ alertId, action, filename }) => {
            await api.post(`/media/duplicates/${alertId}/resolve`, { action, new_filename: filename });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["duplicate-alerts"] });
            queryClient.invalidateQueries({ queryKey: ["lowres-videos"] });
            queryClient.invalidateQueries({ queryKey: ["media"] });
        }
    });
    const deleteVideo = useMutation({
        mutationFn: (videoId) => api.delete(`/media/${videoId}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["lowres-videos"] });
            queryClient.invalidateQueries({ queryKey: ["media"] });
            setDeleteSuccess("Video deleted successfully!");
            setSelectedVideo(null);
            setStreamUrl(null);
            setTimeout(() => setDeleteSuccess(null), 3000);
        },
        onError: (err) => {
            const e = err;
            const maybeData = e?.response?.data;
            const detail = maybeData?.detail ?? maybeData ?? "Failed to delete video";
            setDeleteError(typeof detail === "string" ? detail : String(detail));
            setTimeout(() => setDeleteError(null), 5000);
        }
    });
    const handleSelectVideo = async (video) => {
        setSelectedVideo(video);
        try {
            // Fetch both low-res preview URL and hi-res URL (if available)
            const [lowresResp, hiresResp] = await Promise.allSettled([
                api.get(`/media/${video.id}/stream-url/lowres`),
                api.get(`/media/${video.id}/stream-url`),
            ]);
            if (lowresResp.status === "fulfilled") {
                setStreamUrl(lowresResp.value.data.url);
            }
            else {
                // Fallback to hi-res if low-res isn't available
                if (hiresResp.status === "fulfilled")
                    setStreamUrl(hiresResp.value.data.url);
                else
                    setStreamUrl(null);
            }
            if (hiresResp.status === "fulfilled") {
                setHiResUrl(hiresResp.value.data.url);
            }
            else {
                setHiResUrl(null);
            }
        }
        catch (error) {
            console.error("Failed to get stream URLs:", error);
            setStreamUrl(null);
            setHiResUrl(null);
        }
    };
    const handleResolve = async (alert, action) => {
        const filename = action === "upload_new" ? newFilename[alert.id] : undefined;
        await resolveDuplicate.mutateAsync({ alertId: alert.id, action, filename });
    };
    const videos = videosQuery.data ?? [];
    const alerts = alertsQuery.data ?? [];
    return (_jsxs("div", { style: { display: "flex", flexDirection: "column", gap: "1rem", height: "100%" }, children: [alerts.length > 0 && (_jsxs("div", { style: { backgroundColor: "#fef3c7", border: "2px solid #f59e0b", borderRadius: "0.5rem", padding: "1rem" }, children: [_jsx("h3", { style: { marginTop: 0, color: "#92400e" }, children: "\u26A0\uFE0F Duplicate Video Alerts" }), alertsQuery.isLoading && _jsx("p", { style: { color: "#666" }, children: "Loading alerts..." }), alertsQuery.isError && _jsx("p", { style: { color: "#b91c1c" }, children: "Failed to load alerts" }), alerts.length > 0 && alerts.map((alert) => (_jsxs("div", { style: { marginBottom: "1rem", padding: "0.75rem", backgroundColor: "#fff", borderRadius: "0.375rem" }, children: [_jsxs("p", { children: [_jsx("strong", { children: alert.new_filename }), " matches existing video #", alert.existing_asset_id] }), _jsxs("div", { style: { display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }, children: [_jsx("button", { onClick: () => handleResolve(alert, "update"), disabled: resolveDuplicate.isPending, style: {
                                            padding: "0.5rem 1rem",
                                            backgroundColor: "#4f46e5",
                                            color: "#fff",
                                            border: "none",
                                            borderRadius: "0.375rem",
                                            cursor: "pointer"
                                        }, children: "Update existing" }), _jsxs("div", { style: { display: "flex", gap: "0.5rem", alignItems: "center" }, children: [_jsx("input", { type: "text", placeholder: "New filename", value: newFilename[alert.id] || "", onChange: (e) => setNewFilename({ ...newFilename, [alert.id]: e.target.value }), style: { padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "0.375rem" } }), _jsx("button", { onClick: () => handleResolve(alert, "upload_new"), disabled: resolveDuplicate.isPending || !newFilename[alert.id], style: {
                                                    padding: "0.5rem 1rem",
                                                    backgroundColor: "#10b981",
                                                    color: "#fff",
                                                    border: "none",
                                                    borderRadius: "0.375rem",
                                                    cursor: "pointer"
                                                }, children: "Upload with new name" })] })] })] }, alert.id)))] })), _jsxs("div", { style: { display: "flex", gap: "1rem", flex: 1, minHeight: 0 }, children: [_jsxs("div", { style: { flex: "0 0 300px", overflowY: "auto" }, children: [_jsx("h3", { children: "Available videos" }), videosQuery.isLoading && _jsx("p", { children: "Loading videos..." }), videosQuery.isError && _jsx("p", { style: { color: "#b91c1c" }, children: "Failed to load videos" }), videos.length === 0 && !videosQuery.isLoading && (_jsx("p", { style: { color: "#666" }, children: "No videos available" })), _jsx("ul", { style: { listStyle: "none", padding: 0, margin: 0 }, children: videos.map((video) => (_jsxs("li", { onClick: () => handleSelectVideo(video), style: {
                                        padding: "0.75rem",
                                        marginBottom: "0.5rem",
                                        backgroundColor: selectedVideo?.id === video.id ? "#e0e7ff" : "#f3f4f6",
                                        borderRadius: "0.375rem",
                                        cursor: "pointer",
                                        border: selectedVideo?.id === video.id ? "2px solid #4f46e5" : "2px solid transparent"
                                    }, children: [_jsxs("strong", { style: { display: "block", marginBottom: "0.25rem" }, children: ["#", video.id, " \u2013 ", video.filename] }), _jsx("small", { style: { color: "#666" }, children: video.duration_seconds ? `${Math.floor(video.duration_seconds / 60)}:${String(video.duration_seconds % 60).padStart(2, "0")}` : "Unknown duration" }), video.story_id && (_jsxs("small", { style: { display: "block", color: "#666" }, children: ["Story #", video.story_id] }))] }, video.id))) })] }), _jsx("div", { style: { flex: 1, display: "flex", flexDirection: "column" }, children: selectedVideo && streamUrl ? (_jsxs(_Fragment, { children: [_jsxs("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }, children: [_jsx("h3", { style: { margin: 0 }, children: selectedVideo.filename }), _jsxs("div", { style: { display: "flex", gap: "0.5rem", alignItems: "center" }, children: [_jsx("button", { onClick: async () => {
                                                        const confirmed = await showModal({ title: "Delete video", message: `Are you sure you want to delete "${selectedVideo.filename}"?`, confirmText: "Delete", cancelText: "Cancel" });
                                                        if (confirmed)
                                                            deleteVideo.mutate(selectedVideo.id);
                                                    }, disabled: deleteVideo.isPending, style: {
                                                        padding: "0.5rem 1rem",
                                                        backgroundColor: "#ef4444",
                                                        color: "#fff",
                                                        border: "none",
                                                        borderRadius: "0.375rem",
                                                        cursor: deleteVideo.isPending ? "not-allowed" : "pointer",
                                                        opacity: deleteVideo.isPending ? 0.6 : 1,
                                                        fontSize: "0.875rem"
                                                    }, children: deleteVideo.isPending ? "Deleting..." : "Delete" }), _jsx("button", { onClick: () => {
                                                        // Trigger backend download endpoint for hi-res to force attachment
                                                        const base = api.defaults.baseURL ?? "";
                                                        const url = `${base}/media/${selectedVideo.id}/download`;
                                                        const a = document.createElement("a");
                                                        a.href = url;
                                                        a.download = selectedVideo.filename;
                                                        document.body.appendChild(a);
                                                        a.click();
                                                        a.remove();
                                                    }, style: {
                                                        padding: "0.5rem 1rem",
                                                        backgroundColor: "#1f2937",
                                                        color: "#fff",
                                                        border: "none",
                                                        borderRadius: "0.375rem",
                                                        cursor: "pointer",
                                                        fontSize: "0.875rem"
                                                    }, children: "Download (Hi-Res)" }), _jsx("button", { onClick: () => {
                                                        // Trigger backend download endpoint for low-res to force attachment
                                                        const base = api.defaults.baseURL ?? "";
                                                        const url = `${base}/media/${selectedVideo.id}/download/lowres`;
                                                        const a = document.createElement("a");
                                                        a.href = url;
                                                        a.download = `lowres_${selectedVideo.filename}`;
                                                        document.body.appendChild(a);
                                                        a.click();
                                                        a.remove();
                                                    }, style: {
                                                        padding: "0.5rem 1rem",
                                                        backgroundColor: "#047857",
                                                        color: "#fff",
                                                        border: "none",
                                                        borderRadius: "0.375rem",
                                                        cursor: "pointer",
                                                        fontSize: "0.875rem"
                                                    }, children: "Download (Low-Res)" })] })] }), deleteError && (_jsx("div", { style: { padding: "0.75rem", backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: "0.375rem", marginBottom: "0.5rem" }, children: deleteError })), deleteSuccess && (_jsx("div", { style: { padding: "0.75rem", backgroundColor: "#d1fae5", color: "#065f46", borderRadius: "0.375rem", marginBottom: "0.5rem" }, children: deleteSuccess })), _jsx("div", { style: { flex: 1, backgroundColor: "#000", borderRadius: "0.5rem", overflow: "hidden" }, children: _jsx("video", { controls: true, style: { width: "100%", height: "100%", maxHeight: "70vh" }, src: streamUrl, children: "Your browser does not support the video tag." }) })] })) : (_jsx("div", { style: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#666" }, children: selectedVideo ? "Loading stream..." : "Select a video to play" })) })] })] }));
}
