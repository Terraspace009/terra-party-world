export class WebRTCManager {
  constructor({ socket, getPlayers, getSelfId, onAudioStream, onVisualStream, onStatus }) {
    this.socket = socket;
    this.getPlayers = getPlayers;
    this.getSelfId = getSelfId;
    this.onAudioStream = onAudioStream;
    this.onVisualStream = onVisualStream;
    this.onStatus = onStatus;
    this.localStreams = new Map();
    this.peers = new Map();
    this.mediaTypes = ["audio", "visual"];
    this.localAudioElement = null;
    this.localVisualVideo = null;

    socket.on("webrtc:offer", (payload) => this.handleOffer(payload));
    socket.on("webrtc:answer", (payload) => this.handleAnswer(payload));
    socket.on("webrtc:ice-candidate", (payload) => this.handleCandidate(payload));
    socket.on("webrtc:source-ready", ({ sourceSocketId, mediaType }) => this.connectToSource(sourceSocketId, mediaType));
    socket.on("webrtc:viewer-ready", ({ viewerSocketId, mediaType }) => this.createOffer(viewerSocketId, mediaType));
    socket.on("webrtc:source-left", ({ mediaType }) => this.closeByMediaType(mediaType));
  }

  async startAudioBroadcast(deviceId) {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
      video: false,
    });
    this.localStreams.set("audio", stream);
    this.socket.emit("webrtc:source-ready", { mediaType: "audio" });
    await this.offerToGuests("audio");
    this.onStatus("Line-in audio live");
  }

  async startVisualBroadcast() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 },
      audio: false,
    });
    this.localStreams.set("visual", stream);
    this.socket.emit("webrtc:source-ready", { mediaType: "visual" });
    await this.offerToGuests("visual");
    this.onVisualStream(stream);
    this.onStatus("Visual live");
  }

  async startAudioFileBroadcast(file) {
    if (!file) throw new Error("Choose an MP3 or WAV file first.");
    const audio = document.createElement("audio");
    audio.src = URL.createObjectURL(file);
    audio.loop = true;
    audio.controls = true;
    audio.autoplay = true;
    await audio.play();
    const stream = audio.captureStream?.() || audio.mozCaptureStream?.();
    if (!stream) throw new Error("This browser cannot stream audio elements.");
    this.localAudioElement = audio;
    this.localStreams.set("audio", stream);
    this.socket.emit("webrtc:source-ready", { mediaType: "audio" });
    await this.offerToGuests("audio");
    this.onStatus("Audio file live");
  }

  async startTabAudioBroadcast() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("Choose a browser tab and enable tab audio sharing.");
    }
    stream.getVideoTracks().forEach((track) => track.stop());
    const audioOnly = new MediaStream(audioTracks);
    this.localStreams.set("audio", audioOnly);
    this.socket.emit("webrtc:source-ready", { mediaType: "audio" });
    await this.offerToGuests("audio");
    this.onStatus("Tab audio live");
  }

  openSoundCloud(url) {
    const safeUrl = String(url || "").trim();
    if (!/^https:\/\/(www\.)?soundcloud\.com\//i.test(safeUrl)) {
      throw new Error("Paste a valid SoundCloud track or playlist URL.");
    }
    window.open(safeUrl, "_blank", "noopener,noreferrer");
    this.onStatus("Open the SoundCloud tab, then use Share Tab Audio.");
  }

  async startVisualFileBroadcast(file) {
    if (!file) throw new Error("Choose an MP4 or MOV file first.");
    const video = document.createElement("video");
    video.src = URL.createObjectURL(file);
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    await video.play();
    this.localVisualVideo = video;
    const stream = video.captureStream?.() || video.mozCaptureStream?.();
    if (!stream) throw new Error("This browser cannot stream video elements.");
    this.localStreams.set("visual", stream);
    this.socket.emit("webrtc:source-ready", { mediaType: "visual" });
    await this.offerToGuests("visual");
    this.onVisualStream(stream);
    this.onStatus("Video file live");
  }

  async offerToGuests(mediaType) {
    const viewers = this.getPlayers().filter((player) => player.id !== this.getSelfId());
    await Promise.all(viewers.map((viewer) => this.createOffer(viewer.id, mediaType)));
  }

  async connectToSource(sourceSocketId, mediaType) {
    if (sourceSocketId === this.getSelfId()) return;
    this.requestStream(sourceSocketId, mediaType);
    this.onStatus(`Connecting ${mediaType}`);
  }

  requestStream(sourceSocketId, mediaType) {
    if (!sourceSocketId || sourceSocketId === this.getSelfId()) return;
    this.getPeer(sourceSocketId, mediaType);
    this.socket.emit("webrtc:viewer-ready", { sourceSocketId, mediaType });
  }

  async createOffer(target, mediaType) {
    const stream = this.localStreams.get(mediaType);
    if (!stream) return;
    const pc = this.getPeer(target, mediaType);
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.socket.emit("webrtc:offer", { target, mediaType, description: pc.localDescription });
  }

  async handleOffer({ from, description, mediaType }) {
    const pc = this.getPeer(from, mediaType);
    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (mediaType === "audio") this.onAudioStream(stream);
      if (mediaType === "visual") this.onVisualStream(stream);
    };
    await pc.setRemoteDescription(description);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.socket.emit("webrtc:answer", { target: from, mediaType, description: pc.localDescription });
  }

  async handleAnswer({ from, description, mediaType }) {
    const pc = this.getPeer(from, mediaType);
    if (pc.signalingState !== "stable") {
      await pc.setRemoteDescription(description);
    }
  }

  async handleCandidate({ from, candidate, mediaType }) {
    const pc = this.getPeer(from, mediaType);
    if (candidate) await pc.addIceCandidate(candidate);
  }

  getPeer(target, mediaType) {
    const key = `${target}:${mediaType}`;
    if (this.peers.has(key)) return this.peers.get(key);

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.socket.emit("webrtc:ice-candidate", { target, mediaType, candidate: event.candidate });
      }
    };
    pc.onconnectionstatechange = () => this.onStatus(`${mediaType}: ${pc.connectionState}`);
    this.peers.set(key, pc);
    return pc;
  }

  closeAll() {
    this.peers.forEach((pc) => pc.close());
    this.peers.clear();
    this.onStatus("Streams offline");
  }

  closeByMediaType(mediaType) {
    [...this.peers.entries()].forEach(([key, pc]) => {
      if (key.endsWith(`:${mediaType}`)) {
        pc.close();
        this.peers.delete(key);
      }
    });
    this.onStatus(`${mediaType} offline`);
  }
}
