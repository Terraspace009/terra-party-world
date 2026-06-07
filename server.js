const express = require("express");
const http = require("http");
const path = require("path");
const { Server } = require("socket.io");

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" },
});

app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/three", express.static(path.join(__dirname, "node_modules", "three", "build")));

app.get("/health", (req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

const rooms = new Map();

function defaultControls() {
  return {
    bpm: 128,
    energy: 65,
    color: "#00f5ff",
    strobe: false,
    fog: true,
  };
}

function getRoom(code) {
  const roomCode = String(code || "main").trim().toUpperCase() || "MAIN";
  if (!rooms.has(roomCode)) {
    rooms.set(roomCode, {
      code: roomCode,
      players: new Map(),
      chat: [],
      reactions: [],
      crystals: createCrystals(),
      streamSources: { audio: null, visual: null },
      controls: defaultControls(),
    });
  }
  return rooms.get(roomCode);
}

function publicPlayer(player) {
  return {
    id: player.id,
    name: player.name,
    role: player.role,
    color: player.color,
    position: player.position,
    rotation: player.rotation,
    energy: player.energy || 0,
    emote: player.emote || "idle",
    score: player.score || 0,
  };
}

function roomSnapshot(room) {
  return {
    code: room.code,
    players: [...room.players.values()].map(publicPlayer),
    chat: room.chat.slice(-50),
    controls: room.controls,
    streamSources: room.streamSources,
    crystals: room.crystals,
  };
}

function emitPlayerList(room) {
  io.to(room.code).emit("players:update", [...room.players.values()].map(publicPlayer));
}

io.on("connection", (socket) => {
  socket.data.roomCode = null;

  socket.on("room:join", ({ name, roomCode, role }) => {
    const room = getRoom(roomCode);
    const safeName = String(name || "Neon Guest").trim().slice(0, 24) || "Neon Guest";
    const safeRole = ["dj", "visual"].includes(role) ? role : "guest";
    const angle = Math.random() * Math.PI * 2;
    const radius = 5 + Math.random() * 5;

    socket.join(room.code);
    socket.data.roomCode = room.code;

    room.players.set(socket.id, {
      id: socket.id,
      name: safeName,
      role: safeRole,
      color: roleColor(safeRole),
      position: { x: Math.cos(angle) * radius, y: 0, z: Math.sin(angle) * radius },
      rotation: 0,
      energy: 0,
      emote: "idle",
      score: 0,
    });

    socket.emit("room:joined", {
      selfId: socket.id,
      ...roomSnapshot(room),
    });
    socket.to(room.code).emit("player:joined", publicPlayer(room.players.get(socket.id)));
    emitPlayerList(room);
  });

  socket.on("player:move", ({ position, rotation, energy }) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!room || !player || !position) return;

    player.position = {
      x: clamp(Number(position.x), -42, 42),
      y: 0,
      z: clamp(Number(position.z), -42, 42),
    };
    player.rotation = Number(rotation) || 0;
    player.energy = clamp(Number(energy) || 0, 0, 100);
    socket.to(room.code).emit("player:moved", publicPlayer(player));
  });

  socket.on("player:emote", (emote) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    const safeEmote = ["idle", "bounce", "spin", "wiggle", "float", "sit"].includes(emote) ? emote : "idle";
    if (!room || !player) return;
    player.emote = safeEmote;
    io.to(room.code).emit("player:emote", { id: socket.id, emote: safeEmote });
  });

  socket.on("chat:send", (message) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!room || !player) return;

    const entry = {
      id: `${Date.now()}-${socket.id}`,
      name: player.name,
      role: player.role,
      message: String(message || "").trim().slice(0, 240),
      at: Date.now(),
    };
    if (!entry.message) return;
    room.chat.push(entry);
    room.chat = room.chat.slice(-80);
    io.to(room.code).emit("chat:new", entry);
  });

  socket.on("reaction:send", (reaction) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!room || !player) return;

    const entry = {
      id: `${Date.now()}-${socket.id}`,
      from: socket.id,
      name: player.name,
      reaction: String(reaction || "fire").slice(0, 16),
      position: player.position,
      at: Date.now(),
    };
    io.to(room.code).emit("reaction:new", entry);
  });

  socket.on("crystal:collect", (crystalId) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    const crystal = room?.crystals.find((item) => item.id === crystalId);
    if (!room || !player || !crystal || !crystal.active) return;

    const dx = player.position.x - crystal.position.x;
    const dz = player.position.z - crystal.position.z;
    if (Math.hypot(dx, dz) > 1.35) return;

    crystal.active = false;
    player.score = (player.score || 0) + 1;
    io.to(room.code).emit("crystal:collected", { crystalId, playerId: socket.id, score: player.score });
    emitPlayerList(room);

    setTimeout(() => {
      if (!rooms.has(room.code)) return;
      crystal.position = randomCrystalPosition();
      crystal.active = true;
      io.to(room.code).emit("crystal:respawn", crystal);
    }, 5500);
  });

  socket.on("dj:controls", (controls) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!room || !player || !["dj", "visual"].includes(player.role)) return;

    room.controls = {
      bpm: clamp(Number(controls.bpm) || room.controls.bpm, 60, 190),
      energy: clamp(Number(controls.energy) || room.controls.energy, 0, 100),
      color: /^#[0-9a-f]{6}$/i.test(controls.color) ? controls.color : room.controls.color,
      strobe: Boolean(controls.strobe),
      fog: Boolean(controls.fog),
    };
    io.to(room.code).emit("dj:controls", room.controls);
  });

  socket.on("dj:event", (eventName) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    const safeEvent = ["bassDrop", "meteorShower", "portalOpen", "alienArrival"].includes(eventName) ? eventName : null;
    if (!room || !player || player.role !== "dj" || !safeEvent) return;
    io.to(room.code).emit("dj:event", { eventName: safeEvent, at: Date.now() });
  });

  socket.on("webrtc:offer", ({ target, description, mediaType }) => {
    io.to(target).emit("webrtc:offer", { from: socket.id, description, mediaType });
  });

  socket.on("webrtc:answer", ({ target, description, mediaType }) => {
    io.to(target).emit("webrtc:answer", { from: socket.id, description, mediaType });
  });

  socket.on("webrtc:ice-candidate", ({ target, candidate, mediaType }) => {
    io.to(target).emit("webrtc:ice-candidate", { from: socket.id, candidate, mediaType });
  });

  socket.on("webrtc:source-ready", ({ mediaType }) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!room || !player || !["audio", "visual"].includes(mediaType)) return;
    if (mediaType === "audio" && player.role !== "dj") return;
    if (mediaType === "visual" && player.role !== "visual") return;
    room.streamSources[mediaType] = socket.id;
    socket.to(room.code).emit("webrtc:source-ready", { sourceSocketId: socket.id, mediaType });
  });

  socket.on("webrtc:viewer-ready", ({ sourceSocketId, mediaType }) => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.id);
    if (!room || !player || !["audio", "visual"].includes(mediaType)) return;
    if (sourceSocketId !== room.streamSources[mediaType]) return;
    io.to(sourceSocketId).emit("webrtc:viewer-ready", { viewerSocketId: socket.id, mediaType });
  });

  socket.on("disconnect", () => {
    const room = rooms.get(socket.data.roomCode);
    if (!room) return;
    const player = room.players.get(socket.id);
    room.players.delete(socket.id);
    for (const mediaType of ["audio", "visual"]) {
      if (room.streamSources[mediaType] === socket.id) {
        room.streamSources[mediaType] = null;
        io.to(room.code).emit("webrtc:source-left", { mediaType });
      }
    }
    socket.to(room.code).emit("player:left", socket.id);
    emitPlayerList(room);
    if (room.players.size === 0) rooms.delete(room.code);
    else if (player) io.to(room.code).emit("system:notice", `${player.name} left the room.`);
  });
});

function randomNeon() {
  return ["#00f5ff", "#5cff7a", "#ffd166", "#b15cff", "#ff4d6d", "#57a6ff"][Math.floor(Math.random() * 6)];
}

function createCrystals() {
  return Array.from({ length: 18 }, (_, index) => ({
    id: `crystal-${index}`,
    active: true,
    position: randomCrystalPosition(),
  }));
}

function randomCrystalPosition() {
  const angle = Math.random() * Math.PI * 2;
  const radius = 6 + Math.random() * 30;
  return { x: Math.cos(angle) * radius, y: 0.45, z: Math.sin(angle) * radius };
}

function roleColor(role) {
  if (role === "dj") return "#ff2bd6";
  if (role === "visual") return "#57a6ff";
  return randomNeon();
}

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

// Fallback route for frontend
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

server.listen(PORT, HOST, () => {
  console.log(`Neon party room running at http://${HOST}:${PORT}`);
});
