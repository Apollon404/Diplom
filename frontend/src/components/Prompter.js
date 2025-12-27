import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { api } from "../api/client";
export const Prompter = ({ rundownId, token }) => {
    const [text, setText] = useState("Waiting for prompter text...");
    const [scrolling, setScrolling] = useState(false);
    const containerRef = useRef(null);
    const intervalRef = useRef(null);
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
                    if (cmd === "prompter_set") {
                        setText(payload.text || "");
                    }
                    else if (cmd === "prompter_start") {
                        setScrolling(true);
                    }
                    else if (cmd === "prompter_stop") {
                        setScrolling(false);
                    }
                }
            }
            catch (e) {
                // ignore
            }
        };
        return () => {
            ws.close();
        };
    }, [rundownId, token]);
    useEffect(() => {
        if (scrolling) {
            if (intervalRef.current)
                window.clearInterval(intervalRef.current);
            intervalRef.current = window.setInterval(() => {
                if (!containerRef.current)
                    return;
                containerRef.current.scrollBy({ top: 1, behavior: "smooth" });
            }, 50);
        }
        else {
            if (intervalRef.current) {
                window.clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        }
        return () => {
            if (intervalRef.current) {
                window.clearInterval(intervalRef.current);
                intervalRef.current = null;
            }
        };
    }, [scrolling]);
    return (_jsxs("div", { style: { display: "flex", flexDirection: "column", height: "100%" }, children: [_jsx("div", { style: { padding: "0.5rem" }, children: _jsx("strong", { children: "Prompter" }) }), _jsx("div", { ref: containerRef, style: {
                    flex: 1,
                    overflow: "auto",
                    padding: "2rem",
                    fontSize: "1.5rem",
                    lineHeight: 1.6,
                    background: "#000",
                    color: "#fff",
                }, children: _jsx("div", { dangerouslySetInnerHTML: { __html: text.replace(/\n/g, "<br/>") } }) })] }));
};
export default Prompter;
