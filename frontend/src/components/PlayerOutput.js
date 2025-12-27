import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
export const PlayerOutput = ({ rundownId, token }) => {
    const videoRef = useRef(null);
    const [src, setSrc] = useState(null);
    useEffect(() => {
        if (!rundownId || !token)
            return;
        const apiBase = api.defaults.baseURL || "";
        const wsBase = apiBase.replace(/^http/, "ws");
        const wsUrl = `${wsBase}/ws/rundown/${rundownId}?token=${token}`;
        const ws = new WebSocket(wsUrl);
        ws.onmessage = (ev) => {
            try {
                const data = JSON.parse(ev.data);
                if (data.type === "output_control") {
                    const cmd = data.command;
                    const payload = data.payload || {};
                    if (cmd === "player_load") {
                        setSrc(payload.url || null);
                    }
                    else if (cmd === "player_play") {
                        const v = videoRef.current;
                        if (!v)
                            return;
                        v.play().catch(async (err) => {
                            try {
                                // Some browsers block autoplay with sound; try muting and retry.
                                v.muted = true;
                                await v.play();
                            }
                            catch (e) {
                                // ignore
                            }
                        });
                    }
                    else if (cmd === "player_pause") {
                        videoRef.current?.pause();
                    }
                    else if (cmd === "player_seek") {
                        const pos = Number(payload.position) || 0;
                        if (videoRef.current)
                            videoRef.current.currentTime = pos;
                    }
                }
            }
            catch (e) { }
        };
        return () => ws.close();
    }, [rundownId, token]);
    return (_jsxs("div", { style: { display: "flex", flexDirection: "column", gap: "0.5rem" }, children: [_jsx("strong", { children: "Player Output" }), _jsx("div", { children: _jsx("video", { ref: videoRef, src: src ?? undefined, controls: true, style: { width: "100%", maxHeight: "480px", background: "#000" } }) })] }));
};
export default PlayerOutput;
