import { useEffect, useRef, useCallback } from "react";
export interface RundownUpdate {
  type: "story_update" | "story_created" | "rundown_reordered";
  rundown_id: number;
  story_id?: number;
  title?: string;
  summary?: string;
  status?: string;
  updated_at?: string;
  last_edited_by?: string;
  items?: Array<{ id: number; story_id: number; position: number }>;
}

export function useRundownWebSocket(
  rundownId: number | null,
  token: string | null,
  onUpdate: (update: RundownUpdate) => void
) {
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(() => {
    if (!rundownId || !token) return;

    // Use the same host as the frontend
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = window.location.host;
    const url = `${protocol}//${host}/api/ws/rundown/${rundownId}?token=${encodeURIComponent(token)}`;

    try {
      const socket = new WebSocket(url);

      socket.onopen = () => {
        console.log(`WebSocket connected for rundown ${rundownId}`);
      };

      socket.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          onUpdate(data);
        } catch (error) {
          console.error("Failed to parse WebSocket message:", error);
        }
      };

      socket.onerror = (error) => {
        console.error("WebSocket error:", error);
      };

      socket.onclose = () => {
        console.log("WebSocket disconnected, attempting to reconnect in 5 seconds...");
        // Attempt to reconnect after 5 seconds
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 5000);
      };

      socketRef.current = socket;
    } catch (error) {
      console.error("Failed to create WebSocket:", error);
    }
  }, [rundownId, token, onUpdate]);

  useEffect(() => {
    connect();

    return () => {
      if (socketRef.current) {
        socketRef.current.close();
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
    };
  }, [connect]);

  return socketRef.current;
}
