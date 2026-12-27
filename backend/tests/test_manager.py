import asyncio

from app.manager import RoomManager


class FakeSocket:
    def __init__(self):
        self.messages = []

    async def send_json(self, message):
        self.messages.append(message)


def test_room_connect_snapshot_and_disconnect():
    async def scenario():
        manager = RoomManager(max_members=2)
        socket = FakeSocket()
        room, connection_id = await manager.connect("demo-room", "Ada", socket)
        snapshot = await manager.snapshot(room)
        assert len(snapshot["members"]) == 1
        assert snapshot["members"][0]["name"] == "Ada"
        assert await manager.disconnect("demo-room", connection_id) is None
        assert "demo-room" not in manager.rooms

    asyncio.run(scenario())


def test_room_member_limit():
    async def scenario():
        manager = RoomManager(max_members=1)
        await manager.connect("demo-room", "Ada", FakeSocket())
        try:
            await manager.connect("demo-room", "Lin", FakeSocket())
        except ValueError as exc:
            assert "member limit" in str(exc)
        else:
            raise AssertionError("Expected room member limit to be enforced")

    asyncio.run(scenario())


def test_broadcast_sends_to_room_members():
    async def scenario():
        manager = RoomManager()
        first, second = FakeSocket(), FakeSocket()
        room, first_id = await manager.connect("demo-room", "Ada", first)
        await manager.connect("demo-room", "Lin", second)
        await manager.broadcast(room, {"type": "notice"}, exclude=first_id)
        assert first.messages == []
        assert second.messages == [{"type": "notice"}]

    asyncio.run(scenario())
