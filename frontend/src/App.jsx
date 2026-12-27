import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const WS_BASE = (import.meta.env.VITE_WS_URL || "ws://127.0.0.1:8000").replace(/\/$/, "");
const makeRoom = () => Math.random().toString(36).slice(2, 9);

export default function App() {
  const [name, setName] = useState(() => localStorage.getItem("syncspace-name") || "Guest");
  const [roomInput, setRoomInput] = useState(() => new URLSearchParams(location.search).get("room") || "design-room");
  const [roomId, setRoomId] = useState("");
  const [document, setDocument] = useState("");
  const [members, setMembers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [connection, setConnection] = useState("disconnected");
  const [notice, setNotice] = useState("");
  const socketRef = useRef(null);
  const typingTimer = useRef(null);
  const selfId = useRef(null);
  const messageEndRef = useRef(null);

  const send = useCallback((payload) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  }, []);

  const connect = useCallback((targetRoom) => {
    const cleanRoom = targetRoom.trim();
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(cleanRoom)) {
      setNotice("Room ID must be 3–64 characters using letters, numbers, hyphens, or underscores.");
      return;
    }
    if (socketRef.current) socketRef.current.close();
    setNotice("");
    setRoomId(cleanRoom);
    setRoomInput(cleanRoom);
    setMessages([]);
    setMembers([]);
    setConnection("connecting");
    localStorage.setItem("syncspace-name", name.trim() || "Guest");
    const socket = new WebSocket(`${WS_BASE}/ws/${encodeURIComponent(cleanRoom)}?name=${encodeURIComponent(name.trim() || "Guest")}`);
    socketRef.current = socket;

    socket.onopen = () => setConnection("connected");
    socket.onmessage = (event) => {
      let data;
      try { data = JSON.parse(event.data); } catch { return; }
      if (data.type === "hello") {
        selfId.current = data.self_id;
        setDocument(data.document || "");
        setMembers(data.members || []);
      } else if (data.type === "presence") {
        setMembers(data.members || []);
      } else if (data.type === "document") {
        setDocument(data.document || "");
      } else if (data.type === "chat") {
        setMessages((old) => [...old.slice(-99), { ...data, local: false }]);
      } else if (data.type === "error") {
        setNotice(data.message || "The server returned an error.");
      }
    };
    socket.onerror = () => setNotice("WebSocket connection failed. Check the backend and try again.");
    socket.onclose = () => setConnection((current) => current === "connecting" ? "disconnected" : "disconnected");
  }, [name]);

  useEffect(() => {
    connect(roomInput);
    return () => {
      clearTimeout(typingTimer.current);
      socketRef.current?.close();
    };
    // Connect once on initial mount. Room changes use the explicit Join action.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    messageEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function updateDocument(value) {
    setDocument(value);
    send({ type: "edit", document: value });
    send({ type: "typing", active: true });
    clearTimeout(typingTimer.current);
    typingTimer.current = setTimeout(() => send({ type: "typing", active: false }), 900);
  }

  function submitChat(event) {
    event.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    if (socketRef.current?.readyState !== WebSocket.OPEN) {
      setNotice("Connect to a room before sending a message.");
      return;
    }
    const message = { type: "chat", text };
    send(message);
    setMessages((old) => [...old.slice(-99), {
      ...message, id: selfId.current, name: name.trim() || "Guest",
      local: true, key: `${Date.now()}-${Math.random()}`,
    }]);
    setChatInput("");
  }

  const onlineLabel = useMemo(() => `${members.length} online`, [members.length]);
  const shareUrl = roomId ? `${location.origin}?room=${encodeURIComponent(roomId)}` : "";

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setNotice("Room invite link copied.");
    } catch {
      setNotice(shareUrl);
    }
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="/"><span className="brand-symbol">S</span>syncspace</a>
        <div className="top-center"><span className={`connection-dot ${connection}`} />{connection}</div>
        <div className="profile"><span className="avatar">{(name.trim()[0] || "G").toUpperCase()}</span><span>{name || "Guest"}</span></div>
      </header>

      <main className="main">
        <aside className="sidebar">
          <div className="workspace-label">WORKSPACE</div>
          <div className="workspace-card"><span className="workspace-icon">✳</span><div><strong>Shared space</strong><small>Personal workspace</small></div><span className="chevron">⌄</span></div>
          <div className="side-heading">ROOMS <button onClick={() => { const next = makeRoom(); setRoomInput(next); connect(next); }}>＋</button></div>
          <button className={`room-link ${roomId === roomInput ? "active" : ""}`} onClick={() => connect(roomInput)}><span className="room-hash">#</span>{roomId || "Join a room"}</button>
          <div className="sidebar-bottom"><div className="online-label"><span className="connection-dot connected" /> TEAM PRESENCE</div>{members.slice(0, 7).map((member) => <div className="member-mini" key={member.id}><span className="avatar small">{member.name[0]?.toUpperCase() || "?"}</span>{member.name}{member.id === selfId.current && <small>you</small>}</div>)}</div>
        </aside>

        <section className="content">
          <div className="content-head">
            <div><div className="breadcrumb">Shared space <span>/</span> <b># {roomId || "room"}</b></div><h1>Team document</h1><p>Work together, wherever you are.</p></div>
            <button className="invite-button" onClick={copyInvite}>↗ <span>Share room</span></button>
          </div>

          <section className="room-controls">
            <div className="field-group"><label htmlFor="display-name">YOUR NAME</label><input id="display-name" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} onBlur={() => localStorage.setItem("syncspace-name", name)} /></div>
            <div className="field-group room-field"><label htmlFor="room-id">ROOM ID</label><input id="room-id" value={roomInput} maxLength={64} onChange={(e) => setRoomInput(e.target.value)} /></div>
            <button className="join-button" onClick={() => connect(roomInput)}>Join room</button>
            <div className="online-count"><span className="connection-dot connected" />{onlineLabel}</div>
          </section>

          {notice && <div className="notice" role="status"><span>{notice}</span><button onClick={() => setNotice("")}>×</button></div>}

          <div className="collab-grid">
            <section className="document-card">
              <div className="card-head"><div><span className="doc-icon">▤</span><div><h2>Shared notes</h2><p>Everyone in this room can edit</p></div></div><span className="sync-tag"><i /> LIVE SYNC</span></div>
              <div className="document-toolbar"><span>TEXT DOCUMENT</span><span>{document.length.toLocaleString()} characters</span></div>
              <textarea className="document-editor" aria-label="Shared document" value={document} onChange={(e) => updateDocument(e.target.value)} maxLength={50000} placeholder="Start writing something together..." />
              <div className="document-foot"><span>Changes sync while connected</span><span>{connection === "connected" ? "● Connected" : "○ Offline"}</span></div>
            </section>

            <aside className="chat-card">
              <div className="card-head"><div><span className="chat-icon">↗</span><div><h2>Room chat</h2><p>Talk with your team</p></div></div><span className="chat-live">LIVE</span></div>
              <div className="messages">
                {messages.length === 0 && <div className="chat-empty"><span>✧</span><b>No messages yet</b><p>Start the conversation.</p></div>}
                {messages.map((message, index) => <div className={`message ${message.local ? "mine" : ""}`} key={message.key || `${message.id}-${index}`}><span className="avatar small">{message.name?.[0]?.toUpperCase() || "?"}</span><div><div className="message-meta"><b>{message.name || "Guest"}</b>{message.local && <small>you</small>}</div><p>{message.text}</p></div></div>)}
                <div ref={messageEndRef} />
              </div>
              <form className="chat-form" onSubmit={submitChat}><input value={chatInput} maxLength={2000} onChange={(e) => setChatInput(e.target.value)} placeholder="Message your team..." aria-label="Chat message" /><button disabled={!chatInput.trim() || connection !== "connected"} aria-label="Send message">↑</button></form>
            </aside>
          </div>

          <section className="people-card"><div className="people-title"><div><h2>People in this room</h2><p>Who's working with you right now</p></div><span>{onlineLabel}</span></div><div className="people-list">{members.map((member) => <div className="person" key={member.id}><span className="avatar">{member.name[0]?.toUpperCase() || "?"}</span><div><b>{member.name}</b><small>{member.id === selfId.current ? "You · Active now" : "Active now"}</small></div><span className="person-status">●</span></div>)}</div></section>
        </section>
      </main>
      <footer><span>SYNCSPACE <b>© 2026</b></span><span>MADE FOR BETTER TEAMWORK</span></footer>
    </div>
  );
}
