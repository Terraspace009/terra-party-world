# Neon Vector Party

Self-hosted browser multiplayer 3D party room prototype with Socket.io, Three.js, and WebRTC. The visual theme is a bright Frutiger Aero alien vacation resort with pearl glass architecture, aqua/mint lighting, floating platforms, portals, bubbles, friendly space creatures, and a translucent audio-reactive floor.

## Run Locally

```powershell
npm install
npm start
```

Open `http://localhost:3000`.

If port 3000 is busy:

```powershell
$env:PORT="3004"; npm start
```

## Roles

- Guest: joins as an avatar, moves with WASD, chats, reacts, watches the stage.
- DJ: streams line-in / virtual audio cable, MP3, WAV, or browser tab audio.
- Visual Artist: streams screen visuals or local MP4/MOV video to the LED wall.

## Party Features

- Number keys `1`-`4` or the bottom dock: bounce, spin, wiggle, and float dance emotes synced to the room.
- Press `E` or use `Sit` near the couch lounge to sit by the soft fireplace.
- Alien reactions: Energy Burst, UFO Beam, Cosmic Bloom, and Heart Pulse.
- Collectible cosmic crystals increase player score and respawn automatically.
- DJ global events: Bass Drop, Meteor Shower, Portal Open, and Alien Arrival.
- BPM/energy controls drive the dance floor pulse and stage visuals.

## DJ Audio Options

- Line-in / virtual cable: route Ableton, Cubase, Rekordbox, Serato, or system audio into a virtual input, then select it in the DJ panel.
- MP3/WAV: choose a local audio file and click `Stream MP3 / WAV`.
- SoundCloud: paste a SoundCloud URL, open it, then click `Share Tab Audio` and choose that browser tab with tab audio enabled.

## Deploy

This is a single Node app with no external database. Temporary room state is stored in memory.

Vercel is not recommended for the full multiplayer app because Socket.io needs a persistent WebSocket-capable Node server.

### Render

1. Push this folder to a GitHub repo.
2. In Render, choose `New` -> `Blueprint`.
3. Select the repo. Render will use `render.yaml`.
4. Deploy.

Render settings if creating manually:

- Environment: `Node`
- Build command: `npm install`
- Start command: `npm start`
- Health check path: `/health`

### Railway

1. Push this folder to a GitHub repo.
2. In Railway, choose `New Project` -> `Deploy from GitHub repo`.
3. Railway will use `railway.json`.
4. Deploy.

### Docker / VPS

Build and run:

```bash
docker build -t neon-vector-party .
docker run -p 3000:3000 neon-vector-party
```

### Generic Node Host

```bash
npm install --omit=dev
npm start
```

Set `PORT` if your host provides one. The server binds to `0.0.0.0` by default for cloud deployment.

WebRTC microphone, tab audio, camera, and screen capture require HTTPS on real domains. `localhost` is allowed for local development.

Health check: `/health`
