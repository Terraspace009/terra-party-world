import * as THREE from "/vendor/three/three.module.js";

const PALETTE = {
  black: 0x020607,
  deepGlass: 0x071112,
  electricAqua: 0x00f5ff,
  luminousMint: 0x48ffbd,
  pearl: 0xf5ffff,
  iridescentBlue: 0x7df9ff,
  softGold: 0xffd166,
};

export class PartyWorld {
  constructor(canvas) {
    this.canvas = canvas;
    this.players = new Map();
    this.reactions = [];
    this.globalEvents = [];
    this.crystals = new Map();
    this.aliveObjects = [];
    this.seats = [];
    this.keys = new Set();
    this.selfId = null;
    this.selfPosition = new THREE.Vector3(0, 0, 8);
    this.selfRotation = 0;
    this.controls = { bpm: 128, energy: 65, color: "#00f5ff", strobe: false, fog: true };
    this.clock = new THREE.Clock();
    this.videoTexture = null;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(PALETTE.black);

    this.scene = new THREE.Scene();
    this.scene.fog = null;
    this.camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 120);
    this.camera.position.set(0, 7, 13);

    this.pointer = { dragging: false, lastX: 0, lastY: 0, yaw: 0, pitch: -0.24 };
    this.buildWorld();
    this.bindInput();
    window.addEventListener("resize", () => this.resize());
  }

  buildWorld() {
    this.scene.add(new THREE.HemisphereLight(PALETTE.pearl, PALETTE.black, 0.9));
    this.neonLight = new THREE.PointLight(PALETTE.electricAqua, 78, 76);
    this.neonLight.position.set(0, 8, -10);
    this.scene.add(this.neonLight);
    this.stageWarmLight = new THREE.PointLight(PALETTE.softGold, 18, 24);
    this.stageWarmLight.position.set(0, 3.2, -9.8);
    this.scene.add(this.stageWarmLight);
    this.loungeWarmLight = new THREE.PointLight(PALETTE.softGold, 14, 18);
    this.loungeWarmLight.position.set(-22, 2.4, 20.7);
    this.scene.add(this.loungeWarmLight);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(92, 92, 48, 48),
      new THREE.MeshPhysicalMaterial({
      color: PALETTE.deepGlass,
        transmission: 0.08,
        transparent: true,
        opacity: 0.92,
        metalness: 0.38,
        roughness: 0.02,
        clearcoat: 1,
        clearcoatRoughness: 0.02,
        reflectivity: 0.85,
      })
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(92, 46, PALETTE.electricAqua, 0x123033);
    grid.material.transparent = true;
    grid.material.opacity = 0.14;
    this.scene.add(grid);

    this.addSciFiShell();
    this.addSkyResortBackdrop();
    this.addSideRooms();
    this.addFloatingDecor();
    this.addVolumetricBeams();
    this.addCutePartyProps();
    this.addLoungeZone();

    this.danceFloor = new THREE.Group();
    const tileGeometry = new THREE.CylinderGeometry(0.92, 0.92, 0.045, 28);
    for (let x = -4; x <= 4; x++) {
      for (let z = -1; z <= 7; z++) {
        const tile = new THREE.Mesh(
          tileGeometry,
          new THREE.MeshPhysicalMaterial({
            color: 0x102a2c,
            emissive: 0x77dfcf,
            emissiveIntensity: 0.18,
            transparent: true,
            opacity: 0.62,
            transmission: 0.08,
            metalness: 0.2,
            roughness: 0.02,
            clearcoat: 1,
          })
        );
        tile.position.set(x * 2.05, 0.02, z * 2.05);
        this.danceFloor.add(tile);
      }
    }
    this.scene.add(this.danceFloor);

    this.stage = new THREE.Group();
    const stageBase = new THREE.Mesh(
      new THREE.BoxGeometry(17, 1, 5),
      new THREE.MeshPhysicalMaterial({ color: 0x0b1719, metalness: 0.42, roughness: 0.05, clearcoat: 1, emissive: 0x2bbfac, emissiveIntensity: 0.14 })
    );
    stageBase.position.set(0, 0.5, -13);
    this.stage.add(stageBase);

    this.screenMaterial = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        bpm: { value: this.controls.bpm },
        energy: { value: this.controls.energy / 100 },
        color: { value: new THREE.Color(this.controls.color) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec2 vUv;
        uniform float time;
        uniform float bpm;
        uniform float energy;
        uniform vec3 color;
        void main() {
          float beat = sin(time * bpm / 60.0 * 6.28318) * 0.5 + 0.5;
          float scan = sin((vUv.y + time * 0.7) * 80.0) * 0.08;
          float bars = step(0.55, sin((vUv.x * 10.0 + time * 1.2) + sin(vUv.y * 11.0)) * 0.5 + 0.5);
          vec3 mint = vec3(0.55, 1.0, 0.82);
          vec3 pearl = vec3(0.86, 0.98, 1.0);
          vec3 base = mix(pearl, mix(color, mint, vUv.x), 0.36 + energy * 0.42);
          float pulse = 0.25 + beat * (0.4 + energy * 0.55);
          gl_FragColor = vec4(base * (pulse + bars * 0.75 + scan), 1.0);
        }
      `,
    });
    this.stageScreen = new THREE.Mesh(new THREE.PlaneGeometry(15, 6.8), this.screenMaterial);
    this.stageScreen.position.set(0, 5.2, -15.55);
    this.stage.add(this.stageScreen);

    const trussMat = new THREE.MeshPhysicalMaterial({ color: 0xdffcff, metalness: 0.38, roughness: 0.05, clearcoat: 1, emissive: 0x5de6d5, emissiveIntensity: 0.1 });
    [-8.6, 8.6].forEach((x) => {
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.35, 8.2, 0.35), trussMat);
      tower.position.set(x, 4.1, -15.5);
      this.stage.add(tower);
    });
    this.scene.add(this.stage);

    this.ribbons = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const ribbon = new THREE.Mesh(
        new THREE.TorusGeometry(2.8 + i * 0.32, 0.018, 8, 96),
        new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0x9fffe8 : i % 3 === 1 ? 0x8fd8ff : 0xffffff, transparent: true, opacity: 0.5 })
      );
      ribbon.position.set((i - 4) * 1.7, 4.1 + (i % 3) * 0.35, -8.5 - (i % 2) * 0.8);
      ribbon.rotation.x = Math.PI / 2.2;
      ribbon.rotation.y = (i - 4) * 0.08;
      this.ribbons.add(ribbon);
    }
    this.scene.add(this.ribbons);

    const particleGeometry = new THREE.BufferGeometry();
    const particlePositions = new Float32Array(900 * 3);
    for (let i = 0; i < particlePositions.length; i += 3) {
      particlePositions[i] = (Math.random() - 0.5) * 38;
      particlePositions[i + 1] = Math.random() * 10 + 0.4;
      particlePositions[i + 2] = (Math.random() - 0.5) * 38;
    }
    particleGeometry.setAttribute("position", new THREE.BufferAttribute(particlePositions, 3));
    this.particles = new THREE.Points(
      particleGeometry,
      new THREE.PointsMaterial({ color: 0x8cfaff, size: 0.035, transparent: true, opacity: 0.65 })
    );
    this.scene.add(this.particles);
  }

  addSciFiShell() {
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0x020607,
      emissive: 0x071112,
      emissiveIntensity: 0.16,
      metalness: 0.2,
      roughness: 0.08,
      side: THREE.BackSide,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(52, 56, 22, 0, Math.PI * 2, 0, Math.PI * 0.52), shellMat);
    dome.position.y = -0.6;
    this.scene.add(dome);

    const ringColors = [0x8ff7ff, 0x9dffcf, 0xffffff];
    for (let i = 0; i < 5; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(7 + i * 2.8, 0.035, 8, 120),
        new THREE.MeshBasicMaterial({ color: ringColors[i % ringColors.length], transparent: true, opacity: 0.64 })
      );
      ring.position.y = 7.2 + i * 0.78;
      ring.rotation.x = Math.PI / 2;
      this.scene.add(ring);
    }

    const ceiling = new THREE.Group();
    const saucer = new THREE.Mesh(
      new THREE.CylinderGeometry(4.7, 6.2, 0.5, 72),
      new THREE.MeshPhysicalMaterial({ color: 0xdffcff, emissive: 0x5de6d5, emissiveIntensity: 0.2, metalness: 0.35, roughness: 0.06, clearcoat: 1 })
    );
    saucer.position.y = 10.3;
    ceiling.add(saucer);
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 2.5, 0.34, 48),
      new THREE.MeshBasicMaterial({ color: 0x8af7ff, transparent: true, opacity: 0.86 })
    );
    core.position.y = 9.92;
    ceiling.add(core);
    for (let i = 0; i < 16; i++) {
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(0.54, 0.18, 0.92),
        new THREE.MeshPhysicalMaterial({ color: 0xf5ffff, emissive: i % 2 ? 0x85e8bd : 0x76d4eb, emissiveIntensity: 0.44, metalness: 0.2, roughness: 0.05, clearcoat: 1 })
      );
      const angle = (i / 16) * Math.PI * 2;
      pod.position.set(Math.cos(angle) * 4.75, 9.88, Math.sin(angle) * 4.75);
      pod.rotation.y = -angle;
      ceiling.add(pod);
    }
    this.scene.add(ceiling);
  }

  addSideRooms() {
    const wallMat = new THREE.MeshPhysicalMaterial({ color: 0x071112, emissive: 0x1e746f, emissiveIntensity: 0.08, metalness: 0.28, roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.72 });
    [
      { x: -34, z: -8, label: "CHILL DOME", color: "#6dddf2" },
      { x: 34, z: -8, label: "PORTAL", color: "#7ee7ff" },
      { x: -32, z: 20, label: "GARDEN", color: "#66ffbf" },
      { x: 32, z: 22, label: "SKY CAFE", color: "#a7f5ff" },
    ].forEach((room) => {
      const alcove = new THREE.Mesh(new THREE.BoxGeometry(0.55, 5.4, 7.2), wallMat);
      alcove.position.set(room.x, 2.7, room.z);
      this.scene.add(alcove);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.65), this.makeSignMaterial(room.label, room.color));
      panel.position.set(room.x > 0 ? room.x - 0.32 : room.x + 0.32, 3.75, room.z - 1.4);
      panel.rotation.y = room.x > 0 ? -Math.PI / 2 : Math.PI / 2;
      this.scene.add(panel);
    });

    const portalMat = new THREE.MeshBasicMaterial({ color: 0x8ff7ff, transparent: true, opacity: 0.82 });
    const portal = new THREE.Mesh(new THREE.TorusGeometry(2, 0.12, 12, 80), portalMat);
    portal.position.set(34.6, 2.2, 8.8);
    portal.rotation.y = Math.PI / 2;
    this.scene.add(portal);

    const portalCore = new THREE.Mesh(
      new THREE.CircleGeometry(1.72, 48),
      new THREE.MeshBasicMaterial({ color: 0xdffcff, transparent: true, opacity: 0.46 })
    );
    portalCore.position.copy(portal.position);
    portalCore.rotation.y = Math.PI / 2;
    this.scene.add(portalCore);
  }

  addSkyResortBackdrop() {
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(112, 40, 20),
      new THREE.MeshBasicMaterial({ color: 0x010304, side: THREE.BackSide })
    );
    this.scene.add(sky);

    const moon = new THREE.Group();
    const face = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 28, 18),
      new THREE.MeshStandardMaterial({ color: 0xfffff4, emissive: 0xe9ffff, emissiveIntensity: 0.55, roughness: 0.28 })
    );
    moon.add(face);
    [-0.62, 0.62].forEach((x) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0x6bc7d6 }));
      eye.position.set(x, 0.35, -2.05);
      moon.add(eye);
    });
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.025, 6, 32, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x6bc7d6 })
    );
    smile.position.set(0, -0.2, -2.08);
    smile.rotation.z = Math.PI;
    moon.add(smile);
    moon.position.set(-24, 15, -62);
    this.scene.add(moon);

    for (let i = 0; i < 3; i++) {
      const cloud = new THREE.Group();
      for (let j = 0; j < 4; j++) {
        const puff = new THREE.Mesh(
          new THREE.SphereGeometry(0.8 + j * 0.12, 12, 8),
          new THREE.MeshBasicMaterial({ color: 0xdffcff, transparent: true, opacity: 0.12 })
        );
        puff.position.set(j * 0.8, Math.sin(j) * 0.12, 0);
        puff.scale.y = 0.42;
        cloud.add(puff);
      }
      cloud.position.set(-48 + i * 14, 10 + (i % 3) * 1.4, -48 + (i % 2) * 16);
      cloud.userData = { kind: "cloud", offset: i };
      this.scene.add(cloud);
      this.aliveObjects.push(cloud);
    }
  }

  addFloatingDecor() {
    const planetColors = [0xbcefff, 0x7ee7ff, 0xdffcff, 0x9dffcf];
    for (let i = 0; i < 9; i++) {
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(0.28 + Math.random() * 0.28, 18, 12),
        new THREE.MeshStandardMaterial({ color: planetColors[i % planetColors.length], emissive: planetColors[i % planetColors.length], emissiveIntensity: 0.22, roughness: 0.18 })
      );
      planet.position.set((Math.random() - 0.5) * 30, 5.5 + Math.random() * 4.2, -10 + Math.random() * 18);
      this.scene.add(planet);
      if (i % 2 === 0) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(planet.geometry.parameters.radius * 1.55, 0.018, 6, 42),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.54 })
        );
        ring.position.copy(planet.position);
        ring.rotation.x = Math.PI / 2.3;
        this.scene.add(ring);
      }
    }
    for (let i = 0; i < 2; i++) this.addFloatingWhale(i);
    for (let i = 0; i < 12; i++) this.addBubble(i);
    for (let i = 0; i < 6; i++) this.addAlienTree(i);
  }

  addVolumetricBeams() {
    this.beams = new THREE.Group();
    [-5.8, 0, 5.8].forEach((x, index) => {
      const beam = new THREE.Mesh(
        new THREE.ConeGeometry(1.25, 12, 28, 1, true),
        new THREE.MeshBasicMaterial({
          color: index === 1 ? 0xdffcff : 0x8ff7ff,
          transparent: true,
          opacity: 0.075,
          depthWrite: false,
          side: THREE.DoubleSide,
        })
      );
      beam.position.set(x, 5.8, -12.8);
      beam.rotation.x = Math.PI;
      this.beams.add(beam);
    });
    this.scene.add(this.beams);
  }

  addFloatingWhale(index) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.9, 18, 10),
      new THREE.MeshStandardMaterial({ color: 0xb8f4ff, emissive: 0x82e7ff, emissiveIntensity: 0.16, roughness: 0.22 })
    );
    body.scale.set(1.9, 0.65, 0.72);
    group.add(body);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.8, 4), new THREE.MeshStandardMaterial({ color: 0x9eeadf, roughness: 0.2 }));
    tail.position.set(1.8, 0, 0);
    tail.rotation.z = -Math.PI / 2;
    group.add(tail);
    group.userData = { kind: "whale", offset: index, radius: 13 + index * 3, speed: 0.08 + index * 0.02 };
    this.scene.add(group);
    this.aliveObjects.push(group);
  }

  addBubble(index) {
    const bubble = new THREE.Mesh(
      new THREE.SphereGeometry(0.12 + Math.random() * 0.22, 10, 8),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, roughness: 0.02, transmission: 0.65, clearcoat: 1 })
    );
    bubble.position.set((Math.random() - 0.5) * 36, 1 + Math.random() * 8, (Math.random() - 0.5) * 32);
    bubble.userData = { kind: "bubble", offset: index, baseY: bubble.position.y };
    this.scene.add(bubble);
    this.aliveObjects.push(bubble);
  }

  addAlienTree(index) {
    const group = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 1.4, 8), new THREE.MeshStandardMaterial({ color: 0xd9f7ef, roughness: 0.18 }));
    trunk.position.y = 0.7;
    group.add(trunk);
    const crown = new THREE.Mesh(
      new THREE.SphereGeometry(0.72, 14, 9),
      new THREE.MeshStandardMaterial({ color: index % 2 ? 0x9dffcf : 0x9fefff, emissive: 0x88f8df, emissiveIntensity: 0.16, roughness: 0.28 })
    );
    crown.position.y = 1.65;
    crown.scale.set(1, 0.72, 1);
    group.add(crown);
    const angle = (index / 12) * Math.PI * 2;
    const radius = 15 + (index % 3);
    group.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    group.userData = { kind: "tree", offset: index };
    this.scene.add(group);
    this.aliveObjects.push(group);
  }

  addCutePartyProps() {
    const platformMat = new THREE.MeshStandardMaterial({
      color: 0x8fd8ff,
      emissive: 0x31206f,
      emissiveIntensity: 0.35,
      metalness: 0.46,
      roughness: 0.22,
    });
    [
      { x: -9, z: 6, s: 3.5 },
      { x: 9, z: 6, s: 3.2 },
      { x: -18, z: -16, s: 4.2 },
      { x: 18, z: -16, s: 4.2 },
      { x: -30, z: 0, s: 3.8 },
      { x: 30, z: 0, s: 3.8 },
      { x: 0, z: 30, s: 5.2 },
    ].forEach((pad) => {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(pad.s, pad.s * 1.08, 0.22, 36), platformMat.clone());
      mesh.position.set(pad.x, 0.14, pad.z);
      this.scene.add(mesh);
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(pad.s * 1.08, 0.04, 8, 64),
        new THREE.MeshBasicMaterial({ color: 0x9dffcf, transparent: true, opacity: 0.62 })
      );
      halo.rotation.x = Math.PI / 2;
      halo.position.set(pad.x, 0.33, pad.z);
      this.scene.add(halo);
    });

    this.stageRings = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(6.2 + i * 1.1, 0.035, 8, 96),
        new THREE.MeshBasicMaterial({ color: i % 2 ? 0x9dffcf : 0x7ee7ff, transparent: true, opacity: 0.72 })
      );
      ring.position.set(0, 7.2 + i * 0.38, -13.8);
      ring.rotation.x = Math.PI / 2.35;
      this.stageRings.add(ring);
    }
    this.scene.add(this.stageRings);

    for (let i = 0; i < 5; i++) this.addUfo(i);
    for (let i = 0; i < 7; i++) this.addJellyfish(i);
    for (let i = 0; i < 12; i++) this.addFloatingCrystal(i);
  }

  addLoungeZone() {
    const baseMat = new THREE.MeshPhysicalMaterial({ color: 0x6f969f, roughness: 0.16, metalness: 0.05, clearcoat: 1 });
    const cushionMat = new THREE.MeshPhysicalMaterial({ color: 0xb7dfde, roughness: 0.22, clearcoat: 0.75 });
    const lounge = new THREE.Group();
    const platform = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 9.2, 0.28, 48), baseMat);
    platform.position.set(-22, 0.18, 24);
    lounge.add(platform);

    const couchBack = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.35, 0.52), cushionMat);
    couchBack.position.set(-22, 1.08, 27.2);
    lounge.add(couchBack);
    for (let i = 0; i < 4; i++) {
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.42, 1.55), cushionMat.clone());
      cushion.position.set(-24.3 + i * 1.55, 0.62, 26.2);
      lounge.add(cushion);
      this.seats.push(new THREE.Vector3(cushion.position.x, 0, cushion.position.z - 0.15));
    }

    const fireBase = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.55, 0.32, 32), baseMat.clone());
    fireBase.position.set(-22, 0.48, 20.7);
    lounge.add(fireBase);
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.7, 1.55, 18),
      new THREE.MeshBasicMaterial({ color: 0x9dffcf, transparent: true, opacity: 0.72 })
    );
    flame.position.set(-22, 1.35, 20.7);
    flame.userData = { kind: "fireplaceFlame", offset: 0 };
    lounge.add(flame);
    this.aliveObjects.push(flame);

    const label = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.25), this.makeSignMaterial("COUCH LOUNGE", "#7ee7ff"));
    label.position.set(-22, 2.6, 28.3);
    lounge.add(label);
    this.scene.add(lounge);
  }

  addUfo(index) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.55, 18, 8),
      new THREE.MeshStandardMaterial({ color: 0xb7ecff, emissive: 0x2e66ff, emissiveIntensity: 0.22, metalness: 0.5, roughness: 0.2 })
    );
    body.scale.y = 0.28;
    group.add(body);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.7, 0.045, 8, 42),
      new THREE.MeshBasicMaterial({ color: index % 2 ? 0x9dffcf : 0x7ee7ff })
    );
    rim.rotation.x = Math.PI / 2;
    group.add(rim);
    group.userData = { kind: "ufo", speed: 0.18 + index * 0.025, radius: 9 + index * 1.2, offset: index * 1.7 };
    this.scene.add(group);
    this.aliveObjects.push(group);
  }

  addJellyfish(index) {
    const group = new THREE.Group();
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 14, 8),
      new THREE.MeshStandardMaterial({ color: 0xdffcff, emissive: 0x7ee7ff, emissiveIntensity: 0.32, transparent: true, opacity: 0.78 })
    );
    cap.scale.y = 0.65;
    group.add(cap);
    for (let i = 0; i < 4; i++) {
      const strand = new THREE.Mesh(
        new THREE.CylinderGeometry(0.012, 0.018, 0.9, 5),
        new THREE.MeshBasicMaterial({ color: 0x9fefff, transparent: true, opacity: 0.54 })
      );
      strand.position.set((i - 1.5) * 0.12, -0.55, 0);
      group.add(strand);
    }
    group.userData = { kind: "jelly", base: new THREE.Vector3((index - 3) * 4.2, 4.6 + (index % 3), -5 + (index % 4) * 3.5), offset: index };
    this.scene.add(group);
    this.aliveObjects.push(group);
  }

  addFloatingCrystal(index) {
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: 0x9dffcf, emissive: 0x42ffd2, emissiveIntensity: 0.55, metalness: 0.25, roughness: 0.16 })
    );
    mesh.position.set((Math.random() - 0.5) * 28, 2.2 + Math.random() * 4, (Math.random() - 0.5) * 24);
    mesh.userData = { kind: "floatCrystal", offset: index };
    this.scene.add(mesh);
    this.aliveObjects.push(mesh);
  }

  makeSignMaterial(text, color) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 192;
    const context = canvas.getContext("2d");
    context.fillStyle = "rgba(24, 8, 46, 0.86)";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = color;
    context.lineWidth = 8;
    context.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
    context.fillStyle = color;
    context.font = "800 48px Segoe UI, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, canvas.width / 2, 82);
    context.fillStyle = "rgba(238, 251, 255, 0.82)";
    context.font = "700 22px Segoe UI, sans-serif";
    context.fillText("WORLDS BEYOND", canvas.width / 2, 130);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true });
  }

  bindInput() {
    window.addEventListener("keydown", (event) => this.keys.add(event.key.toLowerCase()));
    window.addEventListener("keyup", (event) => this.keys.delete(event.key.toLowerCase()));
    this.canvas.addEventListener("pointerdown", (event) => {
      this.pointer.dragging = true;
      this.pointer.lastX = event.clientX;
      this.pointer.lastY = event.clientY;
    });
    window.addEventListener("pointerup", () => (this.pointer.dragging = false));
    window.addEventListener("pointermove", (event) => {
      if (!this.pointer.dragging) return;
      this.pointer.yaw -= (event.clientX - this.pointer.lastX) * 0.004;
      this.pointer.pitch = THREE.MathUtils.clamp(this.pointer.pitch - (event.clientY - this.pointer.lastY) * 0.003, -0.95, 0.45);
      this.pointer.lastX = event.clientX;
      this.pointer.lastY = event.clientY;
    });
  }

  resize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  setSelf(id) {
    this.selfId = id;
  }

  setPlayers(players) {
    players.forEach((player) => this.upsertPlayer(player));
    const activeIds = new Set(players.map((player) => player.id));
    [...this.players.keys()].forEach((id) => {
      if (!activeIds.has(id)) this.removePlayer(id);
    });
  }

  upsertPlayer(player) {
    let avatar = this.players.get(player.id);
    if (!avatar) {
      avatar = this.createAvatar(player);
      this.players.set(player.id, avatar);
      this.scene.add(avatar.group);
    }
    if (avatar.name !== player.name || avatar.score !== (player.score || 0)) {
      this.updateLabel(avatar.nameSprite, `${player.name}  ${player.score || 0}`);
    }
    avatar.name = player.name;
    avatar.target.set(player.position.x, 0, player.position.z);
    avatar.role = player.role;
    avatar.score = player.score || avatar.score || 0;
    avatar.emote = player.emote || avatar.emote || "idle";
    avatar.body.material.color.set(player.color);
    avatar.body.material.emissive.set(player.role === "dj" ? "#8ff7ff" : player.role === "visual" ? "#9dffcf" : "#bdefff");
    if (player.id === this.selfId) this.selfPosition.copy(avatar.target);
  }

  createAvatar(player) {
    const group = new THREE.Group();
    const color = new THREE.Color(player.color);
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.42, 0.8, 6, 14),
      new THREE.MeshStandardMaterial({ color, emissive: 0x001e22, emissiveIntensity: 0.6, metalness: 0.28, roughness: 0.32 })
    );
    body.position.y = 0.78;
    group.add(body);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.48, 18, 12),
      new THREE.MeshStandardMaterial({ color, emissive: 0x00141a, emissiveIntensity: 0.45, metalness: 0.2, roughness: 0.34 })
    );
    head.position.y = 1.58;
    group.add(head);

    const eyes = new THREE.Group();
    [-0.16, 0.16].forEach((x) => {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 10, 8),
        new THREE.MeshBasicMaterial({ color: player.role === "visual" ? 0x57a6ff : 0x101827 })
      );
      eye.position.set(x, 1.65, -0.43);
      eye.scale.y = 1.25;
      eyes.add(eye);
    });
    group.add(eyes);

    const earGeometry = player.role === "dj" ? new THREE.ConeGeometry(0.18, 0.48, 4) : new THREE.ConeGeometry(0.16, 0.38, 5);
    [-0.3, 0.3].forEach((x) => {
      const ear = new THREE.Mesh(
        earGeometry,
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, metalness: 0.2, roughness: 0.4 })
      );
      ear.position.set(x, 2.03, 0);
      ear.rotation.z = x < 0 ? 0.34 : -0.34;
      group.add(ear);
    });

    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.16, 0.7, 8),
      new THREE.MeshStandardMaterial({ color, emissive: 0x001e22, emissiveIntensity: 0.35, metalness: 0.18, roughness: 0.42 })
    );
    tail.position.set(0, 0.72, 0.48);
    tail.rotation.x = Math.PI * 0.72;
    group.add(tail);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.025, 8, 36),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.72 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.08;
    group.add(ring);

    const nameSprite = this.makeLabel(`${player.name}  ${player.score || 0}`);
    nameSprite.position.y = 2.55;
    group.add(nameSprite);
    group.position.set(player.position.x, 0, player.position.z);

    return {
      group,
      body,
      head,
      eyes,
      tail,
      ring,
      nameSprite,
      target: group.position.clone(),
      role: player.role,
      emote: player.emote || "idle",
      score: player.score || 0,
      seed: Math.random() * 100,
    };
  }

  makeLabel(text) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 64;
    const context = canvas.getContext("2d");
    context.fillStyle = "rgba(0, 0, 0, 0.42)";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "rgba(0, 245, 255, 0.7)";
    context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    context.font = "700 26px Segoe UI, sans-serif";
    context.fillStyle = "#eaffff";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(text, canvas.width / 2, canvas.height / 2);
    const texture = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true }));
    sprite.scale.set(2.3, 0.58, 1);
    return sprite;
  }

  updateLabel(sprite, text) {
    const next = this.makeLabel(text);
    sprite.material.map?.dispose();
    sprite.material.map = next.material.map;
    sprite.material.needsUpdate = true;
  }

  setPlayerEmote(id, emote) {
    const avatar = this.players.get(id);
    if (avatar) avatar.emote = emote || "idle";
  }

  setCrystals(crystals) {
    crystals.forEach((crystal) => this.upsertCrystal(crystal));
    const activeIds = new Set(crystals.map((crystal) => crystal.id));
    [...this.crystals.keys()].forEach((id) => {
      if (!activeIds.has(id)) this.removeCrystal(id);
    });
  }

  upsertCrystal(crystal) {
    let mesh = this.crystals.get(crystal.id);
    if (!mesh) {
      mesh = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.38, 0),
        new THREE.MeshStandardMaterial({ color: 0xb9fff7, emissive: 0x62fff0, emissiveIntensity: 0.85, metalness: 0.35, roughness: 0.14 })
      );
      mesh.userData.id = crystal.id;
      this.crystals.set(crystal.id, mesh);
      this.scene.add(mesh);
    }
    mesh.position.set(crystal.position.x, crystal.position.y || 0.45, crystal.position.z);
    mesh.visible = crystal.active;
    mesh.userData.active = crystal.active;
  }

  collectCrystal(crystalId, playerId) {
    const mesh = this.crystals.get(crystalId);
    if (mesh) mesh.visible = false;
    const avatar = this.players.get(playerId);
    if (avatar) this.spawnParticles(avatar.group.position, "cosmicBloom");
  }

  removeCrystal(id) {
    const mesh = this.crystals.get(id);
    if (!mesh) return;
    this.scene.remove(mesh);
    this.crystals.delete(id);
  }

  getTouchedCrystalIds() {
    const ids = [];
    this.crystals.forEach((mesh, id) => {
      if (!mesh.visible) return;
      const dx = mesh.position.x - this.selfPosition.x;
      const dz = mesh.position.z - this.selfPosition.z;
      if (Math.hypot(dx, dz) < 1.05) ids.push(id);
    });
    return ids;
  }

  trySit() {
    let bestSeat = null;
    let bestDistance = Infinity;
    this.seats.forEach((seat) => {
      const distance = Math.hypot(seat.x - this.selfPosition.x, seat.z - this.selfPosition.z);
      if (distance < bestDistance) {
        bestSeat = seat;
        bestDistance = distance;
      }
    });
    if (!bestSeat || bestDistance > 3.2) return false;
    this.selfPosition.copy(bestSeat);
    this.selfRotation = Math.PI;
    const self = this.players.get(this.selfId);
    if (self) {
      self.target.copy(bestSeat);
      self.emote = "sit";
    }
    return true;
  }

  applyEmoteAnimation(avatar, dt) {
    const t = this.clock.elapsedTime + avatar.seed;
    if (avatar.emote === "bounce") {
      avatar.group.position.y += Math.abs(Math.sin(t * 6)) * 0.28;
      avatar.body.scale.y = 1 + Math.sin(t * 6) * 0.08;
    } else if (avatar.emote === "spin") {
      avatar.group.rotation.y += dt * 7;
    } else if (avatar.emote === "wiggle") {
      avatar.body.rotation.z = Math.sin(t * 10) * 0.24;
      avatar.head.rotation.z = Math.sin(t * 9) * 0.18;
    } else if (avatar.emote === "float") {
      avatar.group.position.y += Math.sin(t * 2.8) * 0.34 + 0.28;
      avatar.ring.scale.setScalar(1 + Math.sin(t * 4) * 0.16);
    } else if (avatar.emote === "sit") {
      avatar.group.position.y = 0.18;
      avatar.body.rotation.x = -0.22;
      avatar.body.scale.y = THREE.MathUtils.lerp(avatar.body.scale.y, 0.72, 0.18);
      avatar.head.position.y = THREE.MathUtils.lerp(avatar.head.position.y, 1.25, 0.18);
    } else {
      avatar.body.scale.y = THREE.MathUtils.lerp(avatar.body.scale.y, 1, 0.1);
      avatar.body.rotation.z = THREE.MathUtils.lerp(avatar.body.rotation.z, 0, 0.12);
      avatar.body.rotation.x = THREE.MathUtils.lerp(avatar.body.rotation.x, 0, 0.12);
      avatar.head.rotation.z = THREE.MathUtils.lerp(avatar.head.rotation.z, 0, 0.12);
      avatar.head.position.y = THREE.MathUtils.lerp(avatar.head.position.y, 1.58, 0.12);
      avatar.ring.scale.lerp(new THREE.Vector3(1, 1, 1), 0.12);
    }
  }

  updateAliveObjects(time, dt) {
    this.stageRings?.children.forEach((ring, index) => {
      ring.rotation.z += dt * (0.35 + index * 0.18);
      ring.material.opacity = 0.45 + Math.sin(time * 1.7 + index) * 0.18;
    });
    this.aliveObjects.forEach((object) => {
      const data = object.userData;
      if (data.kind === "ufo") {
        const angle = time * data.speed + data.offset;
        object.position.set(Math.cos(angle) * data.radius, 5.1 + Math.sin(time * 1.4 + data.offset) * 0.5, Math.sin(angle) * data.radius);
        object.rotation.y += dt * 1.4;
      } else if (data.kind === "jelly") {
        object.position.copy(data.base).add(new THREE.Vector3(Math.sin(time * 0.8 + data.offset) * 0.8, Math.sin(time * 1.5 + data.offset) * 0.45, 0));
        object.rotation.y += dt * 0.45;
        object.scale.y = 1 + Math.sin(time * 2.2 + data.offset) * 0.08;
      } else if (data.kind === "floatCrystal") {
        object.rotation.y += dt * 0.8;
        object.position.y += Math.sin(time * 1.2 + data.offset) * dt * 0.16;
      } else if (data.kind === "whale") {
        const angle = time * data.speed + data.offset * 2.1;
        object.position.set(Math.cos(angle) * data.radius, 6.4 + Math.sin(time * 0.8 + data.offset) * 0.8, Math.sin(angle) * data.radius - 3);
        object.rotation.y = -angle + Math.PI / 2;
        object.scale.y = 1 + Math.sin(time * 1.6 + data.offset) * 0.06;
      } else if (data.kind === "bubble") {
        object.position.y += dt * (0.2 + (data.offset % 5) * 0.035);
        object.position.x += Math.sin(time + data.offset) * dt * 0.12;
        if (object.position.y > 10) object.position.y = 0.8;
      } else if (data.kind === "cloud") {
        object.position.x += dt * 0.08;
        if (object.position.x > 58) object.position.x = -58;
      } else if (data.kind === "tree") {
        object.rotation.y = Math.sin(time * 0.5 + data.offset) * 0.08;
      } else if (data.kind === "fireplaceFlame") {
        object.scale.set(1 + Math.sin(time * 5) * 0.08, 1 + Math.sin(time * 7) * 0.18, 1 + Math.cos(time * 5) * 0.08);
        object.rotation.y += dt * 0.7;
      }
    });
  }

  updateCrystals(time) {
    this.crystals.forEach((mesh, id) => {
      if (!mesh.visible) return;
      mesh.rotation.y += 0.035;
      mesh.rotation.x += 0.018;
      mesh.position.y = 0.55 + Math.sin(time * 2.2 + id.length) * 0.16;
    });
  }

  updateGlobalEvents(dt) {
    this.globalEvents = this.globalEvents.filter((event) => {
      event.life -= dt;
      const p = 1 - event.life / event.maxLife;
      event.group.children.forEach((child, index) => {
        if (event.eventName === "bassDrop") {
          child.scale.setScalar(1 + p * 6);
          child.material.opacity = Math.max(0, 1 - p);
        } else if (event.eventName === "portalOpen") {
          child.rotation.z += dt * 2.8;
          child.scale.setScalar(1 + Math.sin(p * Math.PI) * 1.2);
          child.material.opacity = Math.max(0, Math.sin(p * Math.PI));
        } else if (event.eventName === "meteorShower") {
          child.position.x += dt * 3.5;
          child.position.y -= dt * 5.4;
          child.position.z += dt * 1.1;
        } else if (event.eventName === "alienArrival") {
          child.position.y -= dt * 1.6;
          child.rotation.y += dt * 2;
          child.scale.setScalar(1 + Math.sin(p * Math.PI) * 1.4);
        }
      });
      if (event.life <= 0) {
        this.scene.remove(event.group);
        return false;
      }
      return true;
    });
  }

  removePlayer(id) {
    const avatar = this.players.get(id);
    if (!avatar) return;
    this.scene.remove(avatar.group);
    this.players.delete(id);
  }

  setControls(controls) {
    this.controls = { ...this.controls, ...controls };
    this.neonLight.color.set(this.controls.color);
    this.screenMaterial.uniforms.bpm.value = this.controls.bpm;
    this.screenMaterial.uniforms.energy.value = this.controls.energy / 100;
    this.screenMaterial.uniforms.color.value.set(this.controls.color);
    this.scene.fog = null;
    this.particles.visible = this.controls.fog;
  }

  setStageVideo(video) {
    if (!video) return;
    this.videoTexture = new THREE.VideoTexture(video);
    this.videoTexture.colorSpace = THREE.SRGBColorSpace;
    this.stageScreen.material = new THREE.MeshBasicMaterial({ map: this.videoTexture, toneMapped: false });
  }

  addReaction(entry) {
    const avatar = this.players.get(entry.from);
    const position = avatar?.group.position || new THREE.Vector3(entry.position?.x || 0, 0, entry.position?.z || 0);
    this.spawnParticles(position, entry.reaction);
  }

  spawnParticles(position, type) {
    const count = type === "ufoBeam" ? 36 : 52;
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const velocities = [];
    for (let i = 0; i < count; i++) {
      positions[i * 3] = position.x;
      positions[i * 3 + 1] = 1.1 + Math.random() * 0.8;
      positions[i * 3 + 2] = position.z;
      const angle = Math.random() * Math.PI * 2;
      const speed = type === "heartPulse" ? 0.9 : 1.8 + Math.random() * 1.8;
      velocities.push(new THREE.Vector3(Math.cos(angle) * speed, Math.random() * 2.2, Math.sin(angle) * speed));
    }
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const color = {
      energyBurst: 0x7ee7ff,
      ufoBeam: 0x9dffcf,
      cosmicBloom: 0xbdfcff,
      heartPulse: 0x9dffcf,
    }[type] || 0xffffff;
    const points = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({ color, size: type === "ufoBeam" ? 0.08 : 0.105, transparent: true, opacity: 0.95 })
    );
    this.scene.add(points);
    this.reactions.push({ kind: "particles", points, velocities, life: 2.4, maxLife: 2.4, type });
  }

  addGlobalEvent(eventName) {
    const group = new THREE.Group();
    if (eventName === "bassDrop") {
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(1 + i * 0.8, 0.035, 8, 80),
          new THREE.MeshBasicMaterial({ color: i % 2 ? 0x9dffcf : 0x7ee7ff, transparent: true, opacity: 0.9 })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.35 + i * 0.05;
        group.add(ring);
      }
    } else if (eventName === "portalOpen") {
      const portal = new THREE.Mesh(
        new THREE.TorusGeometry(2.6, 0.18, 12, 96),
        new THREE.MeshBasicMaterial({ color: 0x8ff7ff, transparent: true, opacity: 0.95 })
      );
      portal.position.set(0, 3.2, -8);
      group.add(portal);
    } else {
      const count = eventName === "meteorShower" ? 28 : 16;
      for (let i = 0; i < count; i++) {
        const mesh = new THREE.Mesh(
          eventName === "alienArrival" ? new THREE.SphereGeometry(0.18, 10, 8) : new THREE.ConeGeometry(0.08, 0.9, 7),
          new THREE.MeshBasicMaterial({ color: eventName === "alienArrival" ? 0x9dffcf : 0xffd166, transparent: true, opacity: 0.9 })
        );
        mesh.position.set((Math.random() - 0.5) * 28, 8 + Math.random() * 4, -12 + Math.random() * 20);
        mesh.rotation.z = Math.random() * Math.PI;
        group.add(mesh);
      }
    }
    this.scene.add(group);
    this.globalEvents.push({ eventName, group, life: 3, maxLife: 3 });
  }

  update(dt) {
    const speed = 9.4;
    const forward = new THREE.Vector3(Math.sin(this.pointer.yaw), 0, Math.cos(this.pointer.yaw));
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    const movement = new THREE.Vector3();
    if (this.keys.has("w")) movement.add(forward.multiplyScalar(-1));
    if (this.keys.has("s")) movement.add(forward);
    if (this.keys.has("a")) movement.add(right.multiplyScalar(-1));
    if (this.keys.has("d")) movement.add(right);
    if (movement.lengthSq() > 0 && this.selfId) {
      movement.normalize().multiplyScalar(speed * dt);
      this.selfPosition.add(movement);
      this.selfPosition.x = THREE.MathUtils.clamp(this.selfPosition.x, -42, 42);
      this.selfPosition.z = THREE.MathUtils.clamp(this.selfPosition.z, -42, 42);
      this.selfRotation = Math.atan2(movement.x, movement.z);
      const self = this.players.get(this.selfId);
      if (self) self.target.copy(this.selfPosition);
    }

    this.players.forEach((avatar) => {
      const bob = Math.sin(this.clock.elapsedTime * 2.1 + avatar.seed) * 0.08;
      avatar.group.position.lerp(avatar.target, 0.22);
      avatar.group.position.y = bob;
      avatar.group.rotation.y = Math.sin(this.clock.elapsedTime * 0.8 + avatar.seed) * 0.08;
      avatar.body.rotation.y += dt * (avatar.role === "dj" ? 1.4 : 0.7);
      avatar.head.rotation.y = Math.sin(this.clock.elapsedTime * 1.8 + avatar.group.position.x) * 0.22;
      avatar.tail.rotation.z = Math.sin(this.clock.elapsedTime * 5 + avatar.seed) * 0.28;
      const blink = Math.sin(this.clock.elapsedTime * 3.1 + avatar.seed) > 0.965 ? 0.12 : 1;
      avatar.eyes.scale.y = THREE.MathUtils.lerp(avatar.eyes.scale.y, blink, 0.45);
      this.applyEmoteAnimation(avatar, dt);
      avatar.ring.rotation.z += dt * 1.8;
      avatar.nameSprite.position.y = 2.55 + bob * 0.25;
    });

    const cameraDistance = 12.5;
    const cameraHeight = 6.2 + Math.sin(this.pointer.pitch) * 6.2;
    this.camera.position.lerp(
      new THREE.Vector3(
        this.selfPosition.x + Math.sin(this.pointer.yaw) * cameraDistance,
        cameraHeight,
        this.selfPosition.z + Math.cos(this.pointer.yaw) * cameraDistance
      ),
      0.08
    );
    this.camera.lookAt(this.selfPosition.x, 1.45 + Math.sin(-this.pointer.pitch) * 3.6, this.selfPosition.z);

    const time = this.clock.elapsedTime;
    this.screenMaterial.uniforms.time.value = time;
    const beat = Math.sin(time * (this.controls.bpm / 60) * Math.PI * 2) * 0.5 + 0.5;
    const energy = this.controls.energy / 100;
    this.neonLight.intensity = 34 + beat * 40 * energy;
    this.ribbons.children.forEach((ribbon, index) => {
      ribbon.rotation.z = Math.sin(time * 0.6 + index) * 0.3;
      ribbon.rotation.y += dt * (0.14 + index * 0.015);
      ribbon.position.y += Math.sin(time * 1.2 + index) * dt * 0.16;
      ribbon.material.opacity = this.controls.strobe ? (beat > 0.62 ? 0.72 : 0.2) : 0.28 + energy * 0.28;
    });
    this.beams?.children.forEach((beam, index) => {
      beam.rotation.z += dt * (0.05 + index * 0.02);
      beam.material.opacity = 0.045 + beat * 0.045 * (0.4 + energy);
    });
    this.danceFloor.children.forEach((tile, index) => {
      const localBeat = Math.sin(time * (this.controls.bpm / 60) * Math.PI * 2 + index * 0.35) * 0.5 + 0.5;
      tile.material.emissiveIntensity = 0.12 + localBeat * (0.3 + energy * 0.65);
      tile.scale.setScalar(1 + localBeat * 0.055 * (0.5 + energy));
      tile.position.y = 0.025 + Math.sin(time * 1.6 + index * 0.25) * 0.025;
    });
    this.updateAliveObjects(time, dt);
    this.updateCrystals(time);
    this.updateGlobalEvents(dt);
    this.particles.rotation.y += dt * 0.025;

    this.reactions = this.reactions.filter((reaction) => {
      reaction.life -= dt;
      if (reaction.kind === "particles") {
        const attr = reaction.points.geometry.attributes.position;
        for (let i = 0; i < attr.count; i++) {
          attr.array[i * 3] += reaction.velocities[i].x * dt;
          attr.array[i * 3 + 1] += reaction.velocities[i].y * dt;
          attr.array[i * 3 + 2] += reaction.velocities[i].z * dt;
          reaction.velocities[i].y -= dt * 1.35;
        }
        attr.needsUpdate = true;
        reaction.points.material.opacity = Math.max(0, reaction.life / reaction.maxLife);
      }
      if (reaction.life <= 0) {
        if (reaction.points) {
          this.scene.remove(reaction.points);
          reaction.points.geometry.dispose();
          reaction.points.material.dispose();
        }
        return false;
      }
      return true;
    });

    this.renderer.render(this.scene, this.camera);
  }

  start() {
    const loop = () => {
      requestAnimationFrame(loop);
      this.update(Math.min(this.clock.getDelta(), 0.05));
    };
    loop();
  }

  getSelfState() {
    return {
      position: { x: this.selfPosition.x, y: 0, z: this.selfPosition.z },
      rotation: this.selfRotation,
      energy: this.keys.size > 0 ? 80 : 20,
    };
  }
}
