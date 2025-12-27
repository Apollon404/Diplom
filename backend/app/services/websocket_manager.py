"""WebSocket manager for real-time rundown updates."""
from typing import Set, Dict, List


class ConnectionManager:
    """Manages WebSocket connections and broadcasts messages to subscribers."""

    def __init__(self):
        # Store active connections: {rundown_id: set of websockets}
        self.active_connections: Dict[int, Set] = {}
        # Store user info: {websocket: user_email}
        self.user_connections: Dict = {}
        # Store lightweight prompter state per rundown so new clients can be hydrated
        # Example state: { 'text': '...', 'playing': True/False, 'speed': '40', 'fontsize': '32' }
        self.prompter_state: Dict[int, Dict] = {}

    async def connect(self, websocket, rundown_id: int, user_email: str):
        """Register a new WebSocket connection."""
        await websocket.accept()
        
        if rundown_id not in self.active_connections:
            self.active_connections[rundown_id] = set()
        
        self.active_connections[rundown_id].add(websocket)
        self.user_connections[websocket] = user_email
        try:
            count = len(self.active_connections.get(rundown_id, []))
        except Exception:
            count = 0
        print(f"WebSocket connected: {user_email} to rundown {rundown_id} (connections={count})")

    def disconnect(self, websocket, rundown_id: int):
        """Unregister a WebSocket connection."""
        if rundown_id in self.active_connections:
            self.active_connections[rundown_id].discard(websocket)
            if not self.active_connections[rundown_id]:
                del self.active_connections[rundown_id]
        
        self.user_connections.pop(websocket, None)
        try:
            count = len(self.active_connections.get(rundown_id, []))
        except Exception:
            count = 0
        print(f"WebSocket disconnected from rundown {rundown_id} (connections={count})")

    async def broadcast_rundown_update(self, rundown_id: int, data: dict):
        """Broadcast rundown update to all connected clients for this rundown."""
        if rundown_id not in self.active_connections:
            return

        disconnected = set()
        for connection in self.active_connections[rundown_id]:
            try:
                await connection.send_json(data)
            except Exception:
                disconnected.add(connection)

        # Clean up disconnected clients
        for connection in disconnected:
            self.disconnect(connection, rundown_id)
        print(f"Broadcast to rundown {rundown_id}: {data.get('command') if isinstance(data, dict) else ''} (delivered={len(self.active_connections.get(rundown_id, []))})")

    def set_prompter_state(self, rundown_id: int, state_update: Dict):
        """Merge a prompter state update for a rundown."""
        if rundown_id not in self.prompter_state:
            self.prompter_state[rundown_id] = {}
        # Only copy known keys to avoid accidental injection
        for k, v in state_update.items():
            if v is None:
                continue
            self.prompter_state[rundown_id][k] = v

    def get_prompter_state(self, rundown_id: int) -> Dict:
        """Return the latest prompter state for a rundown, or empty dict."""
        return self.prompter_state.get(rundown_id, {}).copy()

    def prompter_state_update_from_command(self, command: str, payload: Dict) -> Dict:
        """Return a prompter state update dict given a command and its payload.

        Centralizes mapping logic so callers don't duplicate code.
        """
        state_update: Dict = {}
        pl = payload or {}
        if command == 'prompter_set':
            state_update['text'] = pl.get('text')
        elif command == 'prompter_start':
            state_update['playing'] = True
        elif command == 'prompter_stop':
            state_update['playing'] = False
        elif command == 'prompter_set_speed':
            state_update['speed'] = pl.get('speed')
        elif command == 'prompter_set_font':
            state_update['fontsize'] = pl.get('fontsize')
        return state_update

    async def broadcast_story_update(self, rundown_id: int, story_id: int, data: dict):
        """Broadcast story update to all connected clients for this rundown."""
        message = {
            "type": "story_update",
            "rundown_id": rundown_id,
            "story_id": story_id,
            **data
        }
        await self.broadcast_rundown_update(rundown_id, message)

    async def broadcast_story_created(self, rundown_id: int, story_data: dict):
        """Broadcast new story creation."""
        message = {
            "type": "story_created",
            "rundown_id": rundown_id,
            **story_data
        }
        await self.broadcast_rundown_update(rundown_id, message)

    async def broadcast_rundown_reordered(self, rundown_id: int, items: List[dict]):
        """Broadcast rundown reordering."""
        message = {
            "type": "rundown_reordered",
            "rundown_id": rundown_id,
            "items": items
        }
        await self.broadcast_rundown_update(rundown_id, message)


# Global connection manager instance
manager = ConnectionManager()
