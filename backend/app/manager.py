import asyncio
import uuid
from dataclasses import dataclass, field
from typing import Any


@dataclass
class Member:
    connection_id: str
    name: str
    websocket: Any


@dataclass
class Room:
    document: str = ""
    members: dict[str, Member] = field(default_factory=dict)
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class RoomManager:
    """Single-process room manager. Replace with shared storage/pub-sub to scale."""

    def __init__(self, max_members: int = 50) -> None:
        self.rooms: dict[str, Room] = {}
        self.max_members = max_members
        self._rooms_lock = asyncio.Lock()

    async def get_or_create(self, room_id: str) -> Room:
        async with self._rooms_lock:
            return self.rooms.setdefault(room_id, Room())

    async def connect(self, room_id: str, name: str, websocket: Any) -> tuple[Room, str]:
        room = await self.get_or_create(room_id)
        async with room.lock:
            if len(room.members) >= self.max_members:
                raise ValueError("This room has reached its member limit.")
            connection_id = str(uuid.uuid4())
            room.members[connection_id] = Member(connection_id, name, websocket)
            return room, connection_id

    async def disconnect(self, room_id: str, connection_id: str) -> Room | None:
        room = self.rooms.get(room_id)
        if room is None:
            return None
        async with room.lock:
            room.members.pop(connection_id, None)
            empty = not room.members
        if empty:
            async with self._rooms_lock:
                if self.rooms.get(room_id) is room and not room.members:
                    self.rooms.pop(room_id, None)
            return None
        return room

    async def snapshot(self, room: Room) -> dict[str, Any]:
        async with room.lock:
            members = [
                {"id": member.connection_id, "name": member.name}
                for member in room.members.values()
            ]
            return {"document": room.document, "members": members}

    async def set_document(self, room: Room, document: str) -> None:
        async with room.lock:
            room.document = document

    async def broadcast(self, room: Room, message: dict[str, Any], exclude: str | None = None) -> None:
        async with room.lock:
            recipients = [
                member for key, member in room.members.items() if key != exclude
            ]
        failed: list[str] = []
        for member in recipients:
            try:
                await member.websocket.send_json(message)
            except Exception:
                failed.append(member.connection_id)
        for connection_id in failed:
            async with room.lock:
                room.members.pop(connection_id, None)
