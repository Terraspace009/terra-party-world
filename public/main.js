import { PartyWorld } from "/world.js";
import { initUI } from "/ui.js";
import { WebRTCManager } from "/webrtc.js";

const socket = io();
const world = new PartyWorld(document.querySelector("#world"));
const stageVideo = document.querySelector("#stageVideo");
const djAudio = document.querySelector("#djAudio");

let selfId = null;
let joined = false;
let currentUser = null;
let players = [];

const ui = initUI({
  onJoin(payload) {
    currentUser = {
      name: String(payload.name || "Neon Guest").trim() || "Neon Guest",
      roomCode: String(payload.roomCode || "MAIN").trim().toUpperCase() || "MAIN",
      role: ["dj", "visual"].includes(payload.role) ? payload.role : "guest",
    };
    socket.emit("room:join", currentUser);
  },
  onChat(message) {
    socket.emit("chat:send", message);
  },
  onReaction(reaction) {
    socket.emit("reaction:send", reaction);
  },
  onDJControls(controls) {
    socket.emit("dj:controls", controls);
  },
  async onStartAudio(deviceId) {
    try {
      await rtc.startAudioBroadcast(deviceId);
      await refreshAudioDevices();
    } catch (error) {
      ui.setConnection(`Audio input blocked: ${error.message}`);
    }
  },
  async onRefreshAudioDevices() {
    await refreshAudioDevices();
  },
  async onStreamAudioFile(file) {
    try {
      await rtc.startAudioFileBroadcast(file);
    } catch (error) {
      ui.setConnection(`Audio file blocked: ${error.message}`);
    }
  },
  onOpenSoundCloud(url) {
    try {
      rtc.openSoundCloud(url);
    } catch (error) {
      ui.setConnection(error.message);
    }
  },
  async onShareTabAudio() {
    try {
      await rtc.startTabAudioBroadcast();
    } catch (error) {
      ui.setConnection(`Tab audio blocked: ${error.message}`);
    }
  },
  async onShareScreen() {
    try {
      await rtc.startVisualBroadcast();
    } catch (error) {
      ui.setConnection(`Screen blocked: ${error.message}`);
    }
  },
  async onStreamVideoFile(file) {
    try {
      await rtc.startVisualFileBroadcast(file);
    } catch (error) {
      ui.setConnection(`Video file blocked: ${error.message}`);
    }
  },
  onDJEvent(eventName) {
    socket.emit("dj:event", eventName);
  },
  onEmote(emote) {
    setEmote(emote);
  },
  onSit() {
    trySit();
  },
});

const demoParams = new URLSearchParams(window.location.search);
if (demoParams.get("demo") === "1") {
  currentUser = {
    name: demoParams.get("name") || "Demo Guest",
    roomCode: (demoParams.get("room") || "AFTERGLOW").trim().toUpperCase(),
    role: ["dj", "visual", "guest"].includes(demoParams.get("role")) ? demoParams.get("role") : "guest",
  };
  socket.emit("room:join", currentUser);
}

const rtc = new WebRTCManager({
  socket,
  getPlayers: () => players,
  getSelfId: () => selfId,
  onAudioStream(stream) {
    djAudio.srcObject = stream;
    djAudio.play().catch(() => ui.setConnection("Tap audio controls to unmute"));
  },
  onVisualStream(stream) {
    stageVideo.srcObject = stream;
    stageVideo.muted = true;
    stageVideo.play().then(() => world.setStageVideo(stageVideo)).catch(() => world.setStageVideo(stageVideo));
  },
  onStatus: (status) => ui.setConnection(status),
});

socket.on("connect", () => ui.setConnection("Connected"));
socket.on("disconnect", () => ui.setConnection("Disconnected"));

socket.on("room:joined", (snapshot) => {
  selfId = snapshot.selfId;
  players = snapshot.players;
  joined = true;
  world.setSelf(selfId);
  world.setPlayers(players);
  world.setControls(snapshot.controls);
  world.setCrystals(snapshot.crystals || []);
  ui.setControls(snapshot.controls);
  ui.setScore(players.find((player) => player.id === selfId)?.score || 0);
  ui.showRoom(currentUser);
  if (currentUser.role === "dj") refreshAudioDevices();
  snapshot.chat.forEach((entry) => ui.addChat(entry));
  if (currentUser.role !== "dj" && snapshot.streamSources?.audio) {
    rtc.requestStream(snapshot.streamSources.audio, "audio");
  }
  if (currentUser.role !== "visual" && snapshot.streamSources?.visual) {
    rtc.requestStream(snapshot.streamSources.visual, "visual");
  }
  if (!world.started) {
    world.started = true;
    world.start();
  }
});

socket.on("players:update", (nextPlayers) => {
  players = nextPlayers;
  world.setPlayers(players);
  ui.setScore(players.find((player) => player.id === selfId)?.score || 0);
  const crowdEnergy = players.reduce((sum, player) => sum + (player.energy || 0), 0) / Math.max(players.length, 1);
  ui.setCrowdEnergy(crowdEnergy);
});

socket.on("player:joined", (player) => {
  world.upsertPlayer(player);
});

socket.on("player:moved", (player) => {
  world.upsertPlayer(player);
});

socket.on("player:emote", ({ id, emote }) => {
  world.setPlayerEmote(id, emote);
});

socket.on("player:left", (id) => {
  world.removePlayer(id);
});

socket.on("chat:new", (entry) => ui.addChat(entry));

socket.on("reaction:new", (entry) => {
  ui.showReaction(entry);
  world.addReaction(entry);
});

socket.on("crystal:collected", ({ crystalId, playerId, score }) => {
  world.collectCrystal(crystalId, playerId);
  if (playerId === selfId) ui.setScore(score);
});

socket.on("crystal:respawn", (crystal) => {
  world.upsertCrystal(crystal);
});

socket.on("dj:event", (event) => {
  world.addGlobalEvent(event.eventName);
  ui.setConnection(`DJ event: ${event.eventName}`);
});

socket.on("dj:controls", (controls) => {
  ui.setControls(controls);
  world.setControls(controls);
});

socket.on("system:notice", (text) => ui.setConnection(text));

window.setInterval(() => {
  if (!joined || !selfId) return;
  socket.emit("player:move", world.getSelfState());
  world.getTouchedCrystalIds().forEach((crystalId) => socket.emit("crystal:collect", crystalId));
}, 50);

window.addEventListener("keydown", (event) => {
  if (!joined || event.repeat) return;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
  const emotes = { "1": "bounce", "2": "spin", "3": "wiggle", "4": "float" };
  if (emotes[event.key]) setEmote(emotes[event.key]);
  if (event.key.toLowerCase() === "e") trySit();
});

async function refreshAudioDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const devices = await navigator.mediaDevices.enumerateDevices();
  ui.setAudioDevices(devices.filter((device) => device.kind === "audioinput"));
}

function setEmote(emote) {
  socket.emit("player:emote", emote);
  world.setPlayerEmote(selfId, emote);
}

function trySit() {
  const sat = world.trySit();
  if (!sat) {
    ui.setConnection("Move closer to the lounge couch to sit.");
    return;
  }
  setEmote("sit");
}
