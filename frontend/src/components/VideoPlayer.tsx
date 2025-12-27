import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { AxiosError } from "axios";
import { api } from "../api/client";
import type { MediaAsset, DuplicateAlert } from "../types";

async function fetchVideos(): Promise<MediaAsset[]> {
  const { data } = await api.get<MediaAsset[]>("/media");
  return data;
}

async function fetchDuplicateAlerts(): Promise<DuplicateAlert[]> {
  const { data } = await api.get<DuplicateAlert[]>("/media/duplicates");
  return data;
}

export function VideoPlayer(props: { showModal: (opts: { title?: string; message?: any; confirmText?: string; cancelText?: string }) => Promise<boolean> }) {
  const { showModal } = props;
  const queryClient = useQueryClient();
  const [selectedVideo, setSelectedVideo] = useState<MediaAsset | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null); // preview (low-res)
  const [hiResUrl, setHiResUrl] = useState<string | null>(null);
  const [newFilename, setNewFilename] = useState<Record<number, string>>({});
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);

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
    mutationFn: async ({ alertId, action, filename }: { alertId: number; action: string; filename?: string }) => {
      await api.post(`/media/duplicates/${alertId}/resolve`, { action, new_filename: filename });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["duplicate-alerts"] });
      queryClient.invalidateQueries({ queryKey: ["lowres-videos"] });
      queryClient.invalidateQueries({ queryKey: ["media"] });
    }
  });

  const deleteVideo = useMutation({
    mutationFn: (videoId: number) => api.delete(`/media/${videoId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["lowres-videos"] });
      queryClient.invalidateQueries({ queryKey: ["media"] });
      setDeleteSuccess("Video deleted successfully!");
      setSelectedVideo(null);
      setStreamUrl(null);
      setTimeout(() => setDeleteSuccess(null), 3000);
    },
    onError: (err: unknown) => {
      const e = err as AxiosError | undefined;
      const maybeData = (e as any)?.response?.data;
      const detail = maybeData?.detail ?? maybeData ?? "Failed to delete video";
      setDeleteError(typeof detail === "string" ? detail : String(detail));
      setTimeout(() => setDeleteError(null), 5000);
    }
  });

  const handleSelectVideo = async (video: MediaAsset) => {
    setSelectedVideo(video);
    try {
      // Fetch both low-res preview URL and hi-res URL (if available)
      const [lowresResp, hiresResp] = await Promise.allSettled([
        api.get<{ url: string }>(`/media/${video.id}/stream-url/lowres`),
        api.get<{ url: string }>(`/media/${video.id}/stream-url`),
      ]);

      if (lowresResp.status === "fulfilled") {
        setStreamUrl(lowresResp.value.data.url);
      } else {
        // Fallback to hi-res if low-res isn't available
        if (hiresResp.status === "fulfilled") setStreamUrl(hiresResp.value.data.url);
        else setStreamUrl(null);
      }

      if (hiresResp.status === "fulfilled") {
        setHiResUrl(hiresResp.value.data.url);
      } else {
        setHiResUrl(null);
      }
    } catch (error) {
      console.error("Failed to get stream URLs:", error);
      setStreamUrl(null);
      setHiResUrl(null);
    }
  };

  const handleResolve = async (alert: DuplicateAlert, action: "update" | "upload_new") => {
    const filename = action === "upload_new" ? newFilename[alert.id] : undefined;
    await resolveDuplicate.mutateAsync({ alertId: alert.id, action, filename });
  };

  const videos = videosQuery.data ?? [];
  const alerts = alertsQuery.data ?? [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem", height: "100%" }}>
      {alerts.length > 0 && (
        <div style={{ backgroundColor: "#fef3c7", border: "2px solid #f59e0b", borderRadius: "0.5rem", padding: "1rem" }}>
          <h3 style={{ marginTop: 0, color: "#92400e" }}>⚠️ Duplicate Video Alerts</h3>
          {alertsQuery.isLoading && <p style={{ color: "#666" }}>Loading alerts...</p>}
          {alertsQuery.isError && <p style={{ color: "#b91c1c" }}>Failed to load alerts</p>}
          {alerts.length > 0 && alerts.map((alert) => (
            <div key={alert.id} style={{ marginBottom: "1rem", padding: "0.75rem", backgroundColor: "#fff", borderRadius: "0.375rem" }}>
              <p><strong>{alert.new_filename}</strong> matches existing video #{alert.existing_asset_id}</p>
              <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                <button
                  onClick={() => handleResolve(alert, "update")}
                  disabled={resolveDuplicate.isPending}
                  style={{
                    padding: "0.5rem 1rem",
                    backgroundColor: "#4f46e5",
                    color: "#fff",
                    border: "none",
                    borderRadius: "0.375rem",
                    cursor: "pointer"
                  }}
                >
                  Update existing
                </button>
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                  <input
                    type="text"
                    placeholder="New filename"
                    value={newFilename[alert.id] || ""}
                    onChange={(e) => setNewFilename({ ...newFilename, [alert.id]: e.target.value })}
                    style={{ padding: "0.5rem", border: "1px solid #d1d5db", borderRadius: "0.375rem" }}
                  />
                  <button
                    onClick={() => handleResolve(alert, "upload_new")}
                    disabled={resolveDuplicate.isPending || !newFilename[alert.id]}
                    style={{
                      padding: "0.5rem 1rem",
                      backgroundColor: "#10b981",
                      color: "#fff",
                      border: "none",
                      borderRadius: "0.375rem",
                      cursor: "pointer"
                    }}
                  >
                    Upload with new name
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: "1rem", flex: 1, minHeight: 0 }}>
        <div style={{ flex: "0 0 300px", overflowY: "auto" }}>
          <h3>Available videos</h3>
          {videosQuery.isLoading && <p>Loading videos...</p>}
          {videosQuery.isError && <p style={{ color: "#b91c1c" }}>Failed to load videos</p>}
          {videos.length === 0 && !videosQuery.isLoading && (
            <p style={{ color: "#666" }}>No videos available</p>
          )}
          <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
            {videos.map((video) => (
              <li
                key={video.id}
                onClick={() => handleSelectVideo(video)}
                style={{
                  padding: "0.75rem",
                  marginBottom: "0.5rem",
                  backgroundColor: selectedVideo?.id === video.id ? "#e0e7ff" : "#f3f4f6",
                  borderRadius: "0.375rem",
                  cursor: "pointer",
                  border: selectedVideo?.id === video.id ? "2px solid #4f46e5" : "2px solid transparent"
                }}
              >
                <strong style={{ display: "block", marginBottom: "0.25rem" }}>#{video.id} – {video.filename}</strong>
                <small style={{ color: "#666" }}>
                  {video.duration_seconds ? `${Math.floor(video.duration_seconds / 60)}:${String(video.duration_seconds % 60).padStart(2, "0")}` : "Unknown duration"}
                </small>
                {video.story_id && (
                  <small style={{ display: "block", color: "#666" }}>Story #{video.story_id}</small>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          {selectedVideo && streamUrl ? (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                <h3 style={{ margin: 0 }}>{selectedVideo.filename}</h3>
                <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                  <button
                    onClick={async () => {
                      const confirmed = await showModal({ title: "Delete video", message: `Are you sure you want to delete "${selectedVideo.filename}"?`, confirmText: "Delete", cancelText: "Cancel" });
                      if (confirmed) deleteVideo.mutate(selectedVideo.id);
                    }}
                    disabled={deleteVideo.isPending}
                    style={{
                      padding: "0.5rem 1rem",
                      backgroundColor: "#ef4444",
                      color: "#fff",
                      border: "none",
                      borderRadius: "0.375rem",
                      cursor: deleteVideo.isPending ? "not-allowed" : "pointer",
                      opacity: deleteVideo.isPending ? 0.6 : 1,
                      fontSize: "0.875rem"
                    }}
                  >
                    {deleteVideo.isPending ? "Deleting..." : "Delete"}
                  </button>

                  <button
                    onClick={() => {
                      // Trigger backend download endpoint for hi-res to force attachment
                      const base = api.defaults.baseURL ?? "";
                      const url = `${base}/media/${selectedVideo.id}/download`;
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = selectedVideo.filename;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                    }}
                    style={{
                      padding: "0.5rem 1rem",
                      backgroundColor: "#1f2937",
                      color: "#fff",
                      border: "none",
                      borderRadius: "0.375rem",
                      cursor: "pointer",
                      fontSize: "0.875rem"
                    }}
                  >
                    Download (Hi-Res)
                  </button>

                  <button
                    onClick={() => {
                      // Trigger backend download endpoint for low-res to force attachment
                      const base = api.defaults.baseURL ?? "";
                      const url = `${base}/media/${selectedVideo.id}/download/lowres`;
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `lowres_${selectedVideo.filename}`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                    }}
                    style={{
                      padding: "0.5rem 1rem",
                      backgroundColor: "#047857",
                      color: "#fff",
                      border: "none",
                      borderRadius: "0.375rem",
                      cursor: "pointer",
                      fontSize: "0.875rem"
                    }}
                  >
                    Download (Low-Res)
                  </button>
                </div>
              </div>
              {deleteError && (
                <div style={{ padding: "0.75rem", backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: "0.375rem", marginBottom: "0.5rem" }}>
                  {deleteError}
                </div>
              )}
              {deleteSuccess && (
                <div style={{ padding: "0.75rem", backgroundColor: "#d1fae5", color: "#065f46", borderRadius: "0.375rem", marginBottom: "0.5rem" }}>
                  {deleteSuccess}
                </div>
              )}
              <div style={{ flex: 1, backgroundColor: "#000", borderRadius: "0.5rem", overflow: "hidden" }}>
                <video
                  controls
                  style={{ width: "100%", height: "100%", maxHeight: "70vh" }}
                  src={streamUrl}
                >
                  Your browser does not support the video tag.
                </video>
              </div>
            </>
          ) : (
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#666" }}>
              {selectedVideo ? "Loading stream..." : "Select a video to play"}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
