import React, { useState } from "react";
import { api } from "../api/client";
import type { MediaAsset, Story } from "../types";

type Props = {
  rundownId?: number;
  token?: string | null;
  stories?: Story[];
  media?: MediaAsset[];
};

export const ControlPanel: React.FC<Props> = ({ rundownId, token, stories = [], media = [] }) => {
  const [selectedStoryId, setSelectedStoryId] = useState<number | undefined>(stories[0]?.id);
  const [selectedMediaId, setSelectedMediaId] = useState<number | undefined>(media[0]?.id);

  const sendCommand = async (command: string, payload: any = {}) => {
    if (!rundownId) return;
    try {
      await api.post(`/output/${rundownId}/control`, { command, payload });
    } catch (e) {
      console.error("Failed to send command", e);
    }
  };

  const handleSendStory = async () => {
    const story = stories.find((s) => s.id === selectedStoryId);
    if (!story) return;
    await sendCommand("prompter_set", { text: story.summary || story.title || "" });
  };

  const handleLoadVideo = async () => {
    if (!selectedMediaId) return;
    try {
      const { data } = await api.get(`/media/${selectedMediaId}/stream-url`);
      const url = data?.url || data;
      await sendCommand("player_load", { url });
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
      <strong>Control Panel</strong>

      <div>
        <label>Stories</label>
        <select value={selectedStoryId} onChange={(e) => setSelectedStoryId(Number(e.target.value))}>
          {stories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
        <div style={{ marginTop: "0.25rem" }}>
          <button onClick={handleSendStory}>Send to Prompter</button>
          <button onClick={() => sendCommand("prompter_start")} style={{ marginLeft: 8 }}>
            Start Prompter
          </button>
          <button onClick={() => sendCommand("prompter_stop")} style={{ marginLeft: 8 }}>
            Stop Prompter
          </button>
        </div>
      </div>

      <div>
        <label>Media</label>
        <select value={selectedMediaId} onChange={(e) => setSelectedMediaId(Number(e.target.value))}>
          {media.map((m) => (
            <option key={m.id} value={m.id}>
              {m.filename}
            </option>
          ))}
        </select>
        <div style={{ marginTop: "0.25rem" }}>
          <button onClick={handleLoadVideo}>Load Video</button>
          <button onClick={() => sendCommand("player_play")} style={{ marginLeft: 8 }}>
            Play
          </button>
          <button onClick={() => sendCommand("player_pause")} style={{ marginLeft: 8 }}>
            Pause
          </button>
          <button onClick={() => sendCommand("player_seek", { position: 0 })} style={{ marginLeft: 8 }}>
            Seek 0
          </button>
        </div>
      </div>
    </div>
  );
};

export default ControlPanel;
