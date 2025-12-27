import { FormEvent, useState } from "react";
import type { AxiosError } from "axios";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";

interface Props {
  storyId?: number;
  showModal?: (opts: { title?: string; message?: any; confirmText?: string; cancelText?: string }) => Promise<boolean>;
}

export function VideoUpload({ storyId, showModal }: Props) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0); // Key to force re-render and clear input
  const [uploadStoryId, setUploadStoryId] = useState<number | undefined>(storyId);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const uploadVideo = useMutation({
    mutationFn: async ({ file, storyId }: { file: File; storyId?: number }) => {
      const formData = new FormData();
      formData.append("file", file);
      if (storyId) formData.append("story_id", storyId.toString());
      const response = await api.post("/media/upload/video", formData, {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 300000 // 5 minutes for video uploads with transcoding
      });
      return response.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["media"] });
      queryClient.invalidateQueries({ queryKey: ["lowres-videos"] });
      queryClient.invalidateQueries({ queryKey: ["duplicate-alerts"] });
      // Clear file input by resetting the key
      setFile(null);
      setFileInputKey(prev => prev + 1);
      if (data.is_duplicate) {
        setError(`Duplicate detected! This video matches existing asset #${data.duplicate_asset_id}. Check the Videos tab for alerts.`);
        setSuccess(null);
      } else {
        setSuccess(`Video uploaded successfully! Original and low-res copies created. Video ID: #${data.id}`);
        setError(null);
        // Clear success message after 5 seconds
        setTimeout(() => setSuccess(null), 5000);
      }
    },
    onError: (err: unknown) => {
      const e = err as AxiosError | undefined;
      console.error("Upload error:", e);
      // Check if it's a timeout error
      const isTimeout = (e && e.code === 'ECONNABORTED') || (typeof e?.message === 'string' && e!.message.includes('timeout'));
      if (isTimeout) {
        setError("Upload is taking longer than expected. The video may still be processing. Please check the Videos tab in a few moments.");
      } else {
        const errorMsg = typeof e?.message === 'string' ? e.message : "Upload failed. Please try again.";
        setError(errorMsg);
      }
      setSuccess(null);
    }
  });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return;
    setError(null);
    setSuccess(null);
    await uploadVideo.mutateAsync({ file, storyId: uploadStoryId });
  };

  return (
    <div className="card">
      <h3>Video upload</h3>
      <p style={{ fontSize: "0.875rem", color: "#666", marginBottom: "1rem" }}>
        Upload videos here. Original and low-res copies will be created automatically.
      </p>
      {error && (
        <div style={{ padding: "0.75rem", backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: "0.375rem", marginBottom: "1rem" }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: "0.75rem", backgroundColor: "#d1fae5", color: "#065f46", borderRadius: "0.375rem", marginBottom: "1rem" }}>
          {success}
        </div>
      )}
      <form className="media-form" onSubmit={handleSubmit}>
        <label>
          Video file
          <input
            key={fileInputKey}
            type="file"
            accept="video/*"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setError(null);
              setSuccess(null);
            }}
            required
          />
        </label>
        <label>
          Story ID (optional)
          <input
            type="number"
            value={uploadStoryId ?? ""}
            onChange={(e) => setUploadStoryId(e.target.value ? Number(e.target.value) : undefined)}
            placeholder="Link video to a story"
          />
        </label>
        <button type="submit" disabled={!file || uploadVideo.isPending}>
          {uploadVideo.isPending ? "Uploading & transcoding..." : "Upload video"}
        </button>
        {uploadVideo.isPending && file && (
          <div style={{ marginTop: "0.5rem", fontSize: "0.875rem", color: "#666" }}>
            <p>Processing: {file.name}</p>
            <p style={{ fontSize: "0.75rem", color: "#999" }}>
              This may take a few minutes for large videos...
            </p>
          </div>
        )}
      </form>
    </div>
  );
}
