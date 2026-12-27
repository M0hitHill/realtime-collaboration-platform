import json
import os
import re

from dotenv import load_dotenv
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError

from app.manager import RoomManager
from app.schemas import ChatMessage, DocumentEdit, TypingEvent

load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

origins = [
    value.strip()
    for value in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173").split(",")
    if value.strip()
]
MAX_MEMBERS = int(os.getenv("MAX_ROOM_MEMBERS", "50"))
MAX_CHAT = int(os.getenv("MAX_CHAT_LENGTH", "2000"))
MAX_DOCUMENT = int(os.getenv("MAX_DOCUMENT_LENGTH", "50000"))

app = FastAPI(
    title="Real-Time Collaboration Platform API",
    description="Rooms, live document sync, presence, and chat over WebSockets.",
    version="0.1.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["Content-Type"],
)
manager = RoomManager(max_members=MAX_MEMBERS)
ROOM_PATTERN = re.compile(r"^[a-zA-Z0-9_-]{3,64}$")


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/rooms/{room_id}")
async def room_info(room_id: str) -> dict[str, int | str]:
    if not ROOM_PATTERN.fullmatch(room_id):
        return {"room_id": room_id, "online": 0, "error": "Invalid room ID"}
    room = manager.rooms.get(room_id)
    count = len(room.members) if room else 0
    return {"room_id": room_id, "online": count}


@app.websocket("/ws/{room_id}")
async def room_socket(websocket: WebSocket, room_id: str, name: str = "Guest") -> None:
    if not ROOM_PATTERN.fullmatch(room_id):
        await websocket.close(code=1008, reason="Invalid room ID")
        return

    safe_name = " ".join(name.strip().split())[:32] or "Guest"
    await websocket.accept()
    try:
        room, connection_id = await manager.connect(room_id, safe_name, websocket)
    except ValueError as exc:
        await websocket.send_json({"type": "error", "message": str(exc)})
        await websocket.close(code=1008)
        return

    try:
        snapshot = await manager.snapshot(room)
        await websocket.send_json({
            "type": "hello",
            "self_id": connection_id,
            "document": snapshot["document"],
            "members": snapshot["members"],
        })
        await manager.broadcast(room, {"type": "presence", "members": snapshot["members"]})

        while True:
            raw = await websocket.receive_text()
            if len(raw) > MAX_DOCUMENT + MAX_CHAT + 2048:
                await websocket.send_json({"type": "error", "message": "Message is too large."})
                continue
            try:
                payload = json.loads(raw)
                event_type = payload.get("type") if isinstance(payload, dict) else None

                if event_type == "edit":
                    event = DocumentEdit.model_validate(payload)
                    if len(event.document) > MAX_DOCUMENT:
                        raise ValueError("Document is too large.")
                    await manager.set_document(room, event.document)
                    await manager.broadcast(room, {
                        "type": "document",
                        "document": event.document,
                        "updated_by": connection_id,
                    }, exclude=connection_id)

                elif event_type == "chat":
                    event = ChatMessage.model_validate(payload)
                    message = {
                        "type": "chat",
                        "id": connection_id,
                        "name": safe_name,
                        "text": event.text.strip(),
                    }
                    if not message["text"]:
                        raise ValueError("Message cannot be blank.")
                    await manager.broadcast(room, message)

                elif event_type == "typing":
                    event = TypingEvent.model_validate(payload)
                    await manager.broadcast(room, {
                        "type": "typing",
                        "id": connection_id,
                        "name": safe_name,
                        "active": event.active,
                    }, exclude=connection_id)

                elif event_type == "ping":
                    await websocket.send_json({"type": "pong"})

                else:
                    await websocket.send_json({"type": "error", "message": "Unknown message type."})

            except (json.JSONDecodeError, ValidationError, ValueError) as exc:
                await websocket.send_json({"type": "error", "message": str(exc)[:300]})

    except WebSocketDisconnect:
        pass
    finally:
        remaining_room = await manager.disconnect(room_id, connection_id)
        if remaining_room is not None:
            snapshot = await manager.snapshot(remaining_room)
            await manager.broadcast(remaining_room, {
                "type": "presence",
                "members": snapshot["members"],
            })
