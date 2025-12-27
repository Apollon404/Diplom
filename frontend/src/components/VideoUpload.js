import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client";
export function VideoUpload({ storyId, showModal }) {
    const queryClient = useQueryClient();
    const [file, setFile] = useState(null);
    const [fileInputKey, setFileInputKey] = useState(0); // Key to force re-render and clear input
    const [uploadStoryId, setUploadStoryId] = useState(storyId);
    const [error, setError] = useState(null);
    const [success, setSuccess] = useState(null);
    const uploadVideo = useMutation({
        mutationFn: async ({ file, storyId }) => {
            const formData = new FormData();
            formData.append("file", file);
            if (storyId)
                formData.append("story_id", storyId.toString());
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
            }
            else {
                setSuccess(`Video uploaded successfully! Original and low-res copies created. Video ID: #${data.id}`);
                setError(null);
                // Clear success message after 5 seconds
                setTimeout(() => setSuccess(null), 5000);
            }
        },
        onError: (err) => {
            const e = err;
            console.error("Upload error:", e);
            // Check if it's a timeout error
            const isTimeout = (e && e.code === 'ECONNABORTED') || (typeof e?.message === 'string' && e.message.includes('timeout'));
            if (isTimeout) {
                setError("Upload is taking longer than expected. The video may still be processing. Please check the Videos tab in a few moments.");
            }
            else {
                const errorMsg = typeof e?.message === 'string' ? e.message : "Upload failed. Please try again.";
                setError(errorMsg);
            }
            setSuccess(null);
        }
    });
    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!file)
            return;
        setError(null);
        setSuccess(null);
        await uploadVideo.mutateAsync({ file, storyId: uploadStoryId });
    };
    return (_jsxs("div", { className: "card", children: [_jsx("h3", { children: "Video upload" }), _jsx("p", { style: { fontSize: "0.875rem", color: "#666", marginBottom: "1rem" }, children: "Upload videos here. Original and low-res copies will be created automatically." }), error && (_jsx("div", { style: { padding: "0.75rem", backgroundColor: "#fee2e2", color: "#991b1b", borderRadius: "0.375rem", marginBottom: "1rem" }, children: error })), success && (_jsx("div", { style: { padding: "0.75rem", backgroundColor: "#d1fae5", color: "#065f46", borderRadius: "0.375rem", marginBottom: "1rem" }, children: success })), _jsxs("form", { className: "media-form", onSubmit: handleSubmit, children: [_jsxs("label", { children: ["Video file", _jsx("input", { type: "file", accept: "video/*", onChange: (e) => {
                                    setFile(e.target.files?.[0] ?? null);
                                    setError(null);
                                    setSuccess(null);
                                }, required: true }, fileInputKey)] }), _jsxs("label", { children: ["Story ID (optional)", _jsx("input", { type: "number", value: uploadStoryId ?? "", onChange: (e) => setUploadStoryId(e.target.value ? Number(e.target.value) : undefined), placeholder: "Link video to a story" })] }), _jsx("button", { type: "submit", disabled: !file || uploadVideo.isPending, children: uploadVideo.isPending ? "Uploading & transcoding..." : "Upload video" }), uploadVideo.isPending && file && (_jsxs("div", { style: { marginTop: "0.5rem", fontSize: "0.875rem", color: "#666" }, children: [_jsxs("p", { children: ["Processing: ", file.name] }), _jsx("p", { style: { fontSize: "0.75rem", color: "#999" }, children: "This may take a few minutes for large videos..." })] }))] })] }));
}
