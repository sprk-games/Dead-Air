import { Peer } from "peerjs";
import { validatePeerMessage } from "./world-logic.js";

const ROOM_PREFIX = "dead-air-884-";

export function generateRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

/**
 * Dual-transport Vanilla JS multiplayer client (zero server required on GitHub Pages):
 *  1) PeerJS WebRTC DataChannels for internet/cross-device co-op on static hosting.
 *  2) BroadcastChannel on the same room code for instant zero-latency local multi-tab co-op & testing.
 */
export function createMultiplayerClient({
  onPeerState,
  onPeerDisconnect,
  onMissionSync,
  onPing,
  onStatusChange,
}) {
  const localId = `op-${Math.random().toString(36).slice(2, 8)}`;
  let roomCode = null;
  let role = "solo"; // "solo" | "host" | "client"
  let peer = null;
  let channel = null;
  const connections = new Map(); // peerId -> DataConnection
  const knownPeers = new Map(); // id -> lastSeenMs
  let heartbeatTimer = null;

  const emitStatus = (status, detail = "") => {
    onStatusChange?.({
      role,
      roomCode,
      peerCount: knownPeers.size,
      status,
      detail,
    });
  };

  const handleMessage = (raw, fromConn = null) => {
    const msg = validatePeerMessage(raw);
    if (!msg) return;

    if (msg.type === "player_state") {
      if (msg.id === localId) return;
      const isNewPeer = !knownPeers.has(msg.id);
      knownPeers.set(msg.id, Date.now());
      onPeerState?.(msg);
      if (isNewPeer) emitStatus("connected", `${knownPeers.size} operative(s) linked`);
      if (role === "host" && fromConn) {
        // Relay to other connected WebRTC peers
        for (const [cid, conn] of connections.entries()) {
          if (cid !== fromConn.peer && conn.open) {
            conn.send(msg);
          }
        }
      }
      return;
    }

    if (msg.type === "mission_sync") {
      onMissionSync?.(msg.mission);
      if (role === "host" && fromConn) {
        for (const [cid, conn] of connections.entries()) {
          if (cid !== fromConn.peer && conn.open) conn.send(msg);
        }
      }
      return;
    }

    if (msg.type === "ping") {
      if (msg.id === localId) return;
      onPing?.(msg);
      if (role === "host" && fromConn) {
        for (const [cid, conn] of connections.entries()) {
          if (cid !== fromConn.peer && conn.open) conn.send(msg);
        }
      }
    }
  };

  const wireDataConnection = (conn) => {
    connections.set(conn.peer, conn);
    conn.on("data", (data) => handleMessage(data, conn));
    conn.on("close", () => {
      connections.delete(conn.peer);
      knownPeers.delete(conn.peer);
      onPeerDisconnect?.(conn.peer);
      emitStatus("connected", `${knownPeers.size} operative(s) linked`);
    });
    conn.on("open", () => {
      emitStatus("connected", `Linked to ${roomCode}`);
    });
  };

  const disconnect = () => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    if (channel) {
      try {
        channel.postMessage({ type: "peer_leave", id: localId });
        channel.close();
      } catch {}
      channel = null;
    }
    for (const conn of connections.values()) {
      try { conn.close(); } catch {}
    }
    connections.clear();
    if (peer) {
      try { peer.destroy(); } catch {}
      peer = null;
    }
    for (const id of knownPeers.keys()) onPeerDisconnect?.(id);
    knownPeers.clear();
    role = "solo";
    roomCode = null;
    emitStatus("solo", "Offline — Solo shift");
  };

  const startLocalChannel = (code) => {
    if (typeof BroadcastChannel === "undefined") return;
    channel = new BroadcastChannel(`${ROOM_PREFIX}${code}`);
    channel.onmessage = (event) => {
      const data = event.data;
      if (data?.type === "peer_leave" && data.id) {
        knownPeers.delete(data.id);
        onPeerDisconnect?.(data.id);
        emitStatus("connected", `${knownPeers.size} operative(s) linked`);
        return;
      }
      handleMessage(data, null);
    };
  };

  const startHeartbeat = () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
      const cutoff = Date.now() - 8000;
      let removed = false;
      for (const [pid, ts] of knownPeers.entries()) {
        if (ts < cutoff) {
          knownPeers.delete(pid);
          onPeerDisconnect?.(pid);
          removed = true;
        }
      }
      if (removed) emitStatus("connected", `${knownPeers.size} operative(s) linked`);
    }, 2500);
  };

  const hostRoom = (customCode = null) => {
    disconnect();
    roomCode = (customCode || generateRoomCode()).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6) || generateRoomCode();
    role = "host";
    startLocalChannel(roomCode);
    startHeartbeat();
    emitStatus("hosting", `Room ${roomCode} open (P2P + Local Tab)`);

    if (typeof Peer === "function") {
      try {
        peer = new Peer(`${ROOM_PREFIX}${roomCode}`, { debug: 0 });
        peer.on("open", () => {
          emitStatus("hosting", `Room ${roomCode} live on WebRTC`);
        });
        peer.on("connection", (conn) => {
          wireDataConnection(conn);
        });
        peer.on("error", () => {
          // BroadcastChannel remains active as zero-dependency fallback
          emitStatus("hosting", `Room ${roomCode} ready (Local Tab sync)`);
        });
      } catch {
        emitStatus("hosting", `Room ${roomCode} ready (Local Tab sync)`);
      }
    }
    return roomCode;
  };

  const joinRoom = (codeInput) => {
    const clean = String(codeInput || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (!clean) return false;
    disconnect();
    roomCode = clean;
    role = "client";
    startLocalChannel(roomCode);
    startHeartbeat();
    emitStatus("joining", `Tuning into ${roomCode}…`);

    if (typeof Peer === "function") {
      try {
        peer = new Peer(undefined, { debug: 0 });
        peer.on("open", () => {
          const conn = peer.connect(`${ROOM_PREFIX}${roomCode}`, { reliable: false });
          wireDataConnection(conn);
        });
        peer.on("error", () => {
          emitStatus("connected", `Room ${roomCode} tuned (Local Tab sync)`);
        });
      } catch {
        emitStatus("connected", `Room ${roomCode} tuned (Local Tab sync)`);
      }
    }
    return true;
  };

  const broadcast = (payload) => {
    if (role === "solo" || !roomCode) return;
    if (channel) {
      try {
        channel.postMessage(payload);
      } catch {}
    }
    for (const conn of connections.values()) {
      if (conn.open) {
        try {
          conn.send(payload);
        } catch {}
      }
    }
  };

  return {
    localId,
    getState: () => ({ role, roomCode, peerCount: knownPeers.size }),
    hostRoom,
    joinRoom,
    disconnect,
    sendPlayerState(state) {
      broadcast({
        type: "player_state",
        id: localId,
        ...state,
      });
    },
    sendMissionSync(mission) {
      broadcast({
        type: "mission_sync",
        mission,
      });
    },
    sendPing(ping) {
      broadcast({
        type: "ping",
        id: localId,
        ...ping,
      });
    },
  };
}
