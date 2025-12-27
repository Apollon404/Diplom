import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from "react";
import { api } from "../api/client";
export const ControlPanel = ({ rundownId, token, stories = [], media = [] }) => {
    const [selectedStoryId, setSelectedStoryId] = useState(stories[0]?.id);
    const [selectedMediaId, setSelectedMediaId] = useState(media[0]?.id);
    const sendCommand = async (command, payload = {}) => {
        if (!rundownId)
            return;
        try {
            await api.post(`/output/${rundownId}/control`, { command, payload });
        }
        catch (e) {
            console.error("Failed to send command", e);
        }
    };
    const handleSendStory = async () => {
        const story = stories.find((s) => s.id === selectedStoryId);
        if (!story)
            return;
        await sendCommand("prompter_set", { text: story.summary || story.title || "" });
    };
    const handleLoadVideo = async () => {
        if (!selectedMediaId)
            return;
        try {
            const { data } = await api.get(`/media/${selectedMediaId}/stream-url`);
            const url = data?.url || data;
            await sendCommand("player_load", { url });
        }
        catch (e) {
            console.error(e);
        }
    };
    return (_jsxs("div", { style: { display: "flex", flexDirection: "column", gap: "0.5rem" }, children: [_jsx("strong", { children: "Control Panel" }), _jsxs("div", { children: [_jsx("label", { children: "Stories" }), _jsx("select", { value: selectedStoryId, onChange: (e) => setSelectedStoryId(Number(e.target.value)), children: stories.map((s) => (_jsx("option", { value: s.id, children: s.title }, s.id))) }), _jsxs("div", { style: { marginTop: "0.25rem" }, children: [_jsx("button", { onClick: handleSendStory, children: "Send to Prompter" }), _jsx("button", { onClick: () => sendCommand("prompter_start"), style: { marginLeft: 8 }, children: "Start Prompter" }), _jsx("button", { onClick: () => sendCommand("prompter_stop"), style: { marginLeft: 8 }, children: "Stop Prompter" })] })] }), _jsxs("div", { children: [_jsx("label", { children: "Media" }), _jsx("select", { value: selectedMediaId, onChange: (e) => setSelectedMediaId(Number(e.target.value)), children: media.map((m) => (_jsx("option", { value: m.id, children: m.filename }, m.id))) }), _jsxs("div", { style: { marginTop: "0.25rem" }, children: [_jsx("button", { onClick: handleLoadVideo, children: "Load Video" }), _jsx("button", { onClick: () => sendCommand("player_play"), style: { marginLeft: 8 }, children: "Play" }), _jsx("button", { onClick: () => sendCommand("player_pause"), style: { marginLeft: 8 }, children: "Pause" }), _jsx("button", { onClick: () => sendCommand("player_seek", { position: 0 }), style: { marginLeft: 8 }, children: "Seek 0" })] })] })] }));
};
export default ControlPanel;
