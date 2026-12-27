# Real-Time Collaboration Platform

A collaborative workspace starter built with **React**, **FastAPI**, **WebSockets**, and **PostgreSQL**. Users can join shared rooms, edit a common document, see who is online, and exchange messages in real time.

The initial version uses an in-memory room store so it can run locally with no database setup. A PostgreSQL schema and migration path are included for the next production-hardening step.

## Features

- Create or join a room using a room ID.
- Shared text document synchronized over WebSockets.
- Live room presence indicators.
- Real-time room chat.
- Connection/reconnection status in the UI.
- FastAPI health check and HTTP room metadata endpoint.
- Optional PostgreSQL schema for durable rooms, members, messages, and document snapshots.
- Basic backend tests and CI workflow.

## Architecture

```text
realtime-collaboration-platform/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── manager.py
│   │   └── schemas.py
│   ├── tests/
│   │   └── test_manager.py
│   ├── requirements.txt
│   └── .env.example
├── database/
│   └── schema.sql
├── frontend/
│   ├── src/
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── index.html
│   └── package.json
├── .github/workflows/ci.yml
└── README.md
```

## Requirements

- Python 3.10+
- Node.js 20+
- PostgreSQL 15+ only when you wire in durable persistence

## Run locally

### Backend

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
cp backend/.env.example backend/.env
uvicorn app.main:app --app-dir backend --reload
```

API docs: http://127.0.0.1:8000/docs  
Health: http://127.0.0.1:8000/health

### Frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the Vite URL, normally http://localhost:5173.

Set `VITE_WS_URL=ws://127.0.0.1:8000` when using a non-default backend address.

## WebSocket protocol

Connect to:

```text
ws://127.0.0.1:8000/ws/{room_id}?name={display_name}
```

The server sends a `hello` event with the current document and online members. Client messages:

```json
{"type":"edit","document":"Shared document text"}
{"type":"chat","text":"Hello room"}
{"type":"typing","active":true}
{"type":"ping"}
```

The server broadcasts `document`, `chat`, `presence`, `typing`, and `pong` events. Message payloads are validated and bounded. The server treats all user-provided content as plain text.

## Persistence and scaling

The current runtime manager stores state in process memory. This means a restart clears rooms and running multiple API workers will split room state. The included `database/schema.sql` describes durable storage, but PostgreSQL persistence and cross-instance pub/sub are not connected yet. Before production, add database transactions, Redis pub/sub (or an equivalent broker), authentication, authorization, rate limiting, origin restrictions, and operational monitoring.

## Tests

```bash
cd backend
pytest -q
```

## Security and privacy

- Do not use this starter for confidential collaboration without authentication and access controls.
- Room IDs are identifiers, not security credentials.
- Use HTTPS/WSS in deployment.
- Configure allowed frontend origins explicitly.
- Avoid storing passwords, API keys, or other secrets in shared documents.
- Define retention and deletion policies before collecting real user content.

## Roadmap

- PostgreSQL repository layer and migrations.
- Redis pub/sub for multi-instance WebSocket fan-out.
- Authentication and invite-based room access.
- Operational transformation or CRDT editing for concurrent text changes.
- Cursor and selection presence.
- File uploads and workspace permissions.

## License

MIT
