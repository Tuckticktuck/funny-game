import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const $ = (id) => document.getElementById(id);
const canvas = $("scene");
const state = {
  mode: "ready",
  time: 0,
  waitTimer: 0,
  castElapsed: 0,
  returnTimer: 0,
  reelProgress: 0,
  tension: 0.2,
  fightTimer: 1.7,
  catches: 0,
  coins: 0,
  record: 0,
  log: [],
  currentCatch: null,
  toastTimer: null,
  look: { yaw: 0, pitch: -0.08, dragging: false, x: 0, y: 0 }
};

const species = [
  { name: "Bluegill", color: "#9ebf9b", min: 5, max: 10, weight: 0.34, base: 5, factor: 0.65, note: "A bright little lake regular. Always a welcome sight." },
  { name: "Largemouth Bass", color: "#9ab77d", min: 10, max: 24, weight: 0.30, base: 9, factor: 1.15, note: "A spirited catch with plenty of fight in it." },
  { name: "Rainbow Trout", color: "#d08a70", min: 9, max: 21, weight: 0.18, base: 13, factor: 1.25, note: "A beautiful flash of color from the cool water." },
  { name: "Channel Catfish", color: "#a7a8a0", min: 12, max: 30, weight: 0.12, base: 17, factor: 1.4, note: "A whiskered bottom-dweller. Strong and steady." },
  { name: "Golden Koi", color: "#d9aa59", min: 8, max: 18, weight: 0.05, base: 34, factor: 2.1, note: "A rare golden visitor. A little lake-day magic." },
  { name: "Legendary Muskie", color: "#8ca9a4", min: 28, max: 44, weight: 0.01, base: 65, factor: 2.8, note: "An almost mythical Cedar Lake resident. What a story." }
];

function loadProgress() {
  try {
    const saved = JSON.parse(localStorage.getItem("stillwater-save") || "{}");
    state.catches = Number(saved.catches) || 0;
    state.coins = Number(saved.coins) || 0;
    state.record = Number(saved.record) || 0;
    state.log = Array.isArray(saved.log) ? saved.log.slice(0, 30) : [];
  } catch (error) {
    console.warn("Saved progress could not be read.", error);
  }
}
function saveProgress() {
  try {
    localStorage.setItem("stillwater-save", JSON.stringify({
      catches: state.catches, coins: state.coins, record: state.record, log: state.log.slice(0, 30)
    }));
  } catch (error) {
    console.warn("Progress could not be saved in this browser.", error);
    showToast("Your browser couldn't save this session.");
  }
}
loadProgress();

let renderer, scene, camera, waterMaterial, bobber, bobberTop, fishingLine, rodTip;
let ripples = [];
let fishShadows = [];
let castStart = new THREE.Vector3();
let castTarget = new THREE.Vector3();
let linePoints = [];
let initialized = false;
const clock = new THREE.Clock();

function material(color, roughness = 0.8, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
}
function cylinderBetween(parent, a, b, radiusA, radiusB, mat, segments = 8) {
  const direction = new THREE.Vector3().subVectors(b, a);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusB, radiusA, direction.length(), segments), mat);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  parent.add(mesh);
  return mesh;
}

function buildTree(x, z, scale = 1, color = 0x39664a) {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  group.scale.setScalar(scale);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 3.7, 7), material(0x5c4935));
  trunk.position.y = 1.7;
  group.add(trunk);
  const leavesMat = material(color, 1);
  const shapes = [
    [0, 3.55, 0, 1.25], [-0.62, 3.1, 0.12, 0.88], [0.55, 3.15, -0.08, 0.96],
    [0.05, 4.35, 0, 0.88], [-0.38, 4.0, -0.38, 0.75]
  ];
  shapes.forEach(([sx, sy, sz, size]) => {
    const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), leavesMat);
    leaves.position.set(sx, sy, sz);
    leaves.scale.set(1, 1.12, 0.92);
    group.add(leaves);
  });
  scene.add(group);
  return group;
}

function buildWorld() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x9dbdc0);
  scene.fog = new THREE.Fog(0x9dbdc0, 42, 155);

  camera = new THREE.PerspectiveCamera(49, window.innerWidth / window.innerHeight, 0.1, 320);
  camera.position.set(0, 3.45, 14.2);
  camera.rotation.order = "YXZ";
  camera.rotation.set(state.look.pitch, state.look.yaw, 0);

  const hemi = new THREE.HemisphereLight(0xe6f3e7, 0x314c3d, 1.75);
  scene.add(hemi);
  const sunLight = new THREE.DirectionalLight(0xffe4b6, 2.1);
  sunLight.position.set(-28, 38, 22);
  scene.add(sunLight);
  const rimLight = new THREE.DirectionalLight(0xa6d8d5, 0.65);
  rimLight.position.set(35, 15, -45);
  scene.add(rimLight);

  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(5.2, 24, 16),
    new THREE.MeshBasicMaterial({ color: 0xffe2ad })
  );
  sun.position.set(-48, 37, -105);
  scene.add(sun);

  const farGround = new THREE.Mesh(new THREE.PlaneGeometry(300, 100), material(0x637b55));
  farGround.rotation.x = -Math.PI / 2;
  farGround.position.set(0, -0.15, -145);
  scene.add(farGround);
  const nearGround = new THREE.Mesh(new THREE.PlaneGeometry(300, 95), material(0x6c8058));
  nearGround.rotation.x = -Math.PI / 2;
  nearGround.position.set(0, -0.16, 66);
  scene.add(nearGround);
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(300, 8), material(0xb4a47b));
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, -0.08, 21.5);
  scene.add(sand);

  const hillMat = material(0x718c65);
  [[-75, -104, 27, 16, 13], [-34, -110, 39, 21, 18], [35, -112, 48, 20, 17], [81, -105, 31, 18, 15]].forEach((h) => {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hillMat);
    hill.position.set(h[0], h[4] - 4, h[1]);
    hill.scale.set(h[2], h[3], 15);
    scene.add(hill);
  });

  const waterVertex = [
    "uniform float uTime;",
    "varying vec2 vUv;",
    "varying float vWave;",
    "void main(){",
    "vUv=uv;",
    "vec3 p=position;",
    "float w=sin(p.x*0.065+uTime*0.58)*0.14+cos(p.y*0.087-uTime*0.44)*0.10+sin((p.x-p.y)*0.035+uTime*0.32)*0.07;",
    "p.z+=w;",
    "vWave=w;",
    "gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);",
    "}"
  ].join("\n");
  const waterFragment = [
    "uniform float uTime;",
    "varying vec2 vUv;",
    "varying float vWave;",
    "void main(){",
    "float depth=smoothstep(-0.30,0.30,vWave);",
    "vec3 deep=vec3(0.025,0.16,0.17);",
    "vec3 teal=vec3(0.10,0.34,0.32);",
    "float shimmer=pow(max(0.0,sin(vUv.x*260.0+uTime*1.1)*sin(vUv.y*175.0-uTime*0.7)),15.0)*0.20;",
    "float glint=pow(max(0.0,sin(vUv.x*42.0+uTime*0.22)),22.0)*0.055;",
    "vec3 color=mix(deep,teal,depth*0.78)+vec3(shimmer+glint,shimmer*1.15+glint,shimmer*0.88+glint*0.75);",
    "gl_FragColor=vec4(color,1.0);",
    "}"
  ].join("\n");
  waterMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: waterVertex,
    fragmentShader: waterFragment
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(220, 115), waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -38);
  water.renderOrder = 1;
  scene.add(water);

  // A quiet ring of trees gives the far bank a little depth.
  for (let i = 0; i < 30; i++) {
    const x = -70 + i * 4.8 + Math.sin(i * 2.1) * 3;
    const z = -94 - Math.sin(i * 1.7) * 4;
    const colors = [0x355e43, 0x456f4e, 0x567a50, 0x3a684b];
    buildTree(x, z, 0.72 + (i % 5) * 0.12, colors[i % colors.length]);
  }
  for (let i = 0; i < 13; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    buildTree(side * (18 + (i % 7) * 5), 11 - (i % 5) * 12, 0.55 + (i % 3) * 0.13, 0x426b4b);
  }

  // Simple reeds and stones along the near shore.
  for (let i = 0; i < 46; i++) {
    const x = -36 + i * 1.6;
    const reedGroup = new THREE.Group();
    reedGroup.position.set(x, 0, 17.6 + Math.sin(i * 1.3) * 1.2);
    for (let j = 0; j < 3; j++) {
      const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.045, 0.9 + (j % 2) * 0.35, 5), material(0x70884c));
      reed.position.set((j - 1) * 0.12, 0.43, (j - 1) * 0.08);
      reed.rotation.z = (j - 1) * 0.13;
      reedGroup.add(reed);
    }
    scene.add(reedGroup);
  }

  // The old wooden pier, built plank by plank.
  const dockBase = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.28, 15.8), material(0x594832));
  dockBase.position.set(0, 0.16, 14.1);
  scene.add(dockBase);
  for (let z = 6.7; z <= 21.7; z += 1.15) {
    const plank = new THREE.Mesh(new THREE.BoxGeometry(6.15, 0.13, 1.05), material(0x9a7952));
    plank.position.set(0, 0.34, z);
    scene.add(plank);
    for (let side = -1; side <= 1; side += 2) {
      const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.014, 8), material(0x3c4036, 0.5, { metalness: 0.5 }));
      nail.rotation.x = Math.PI / 2;
      nail.position.set(side * 2.75, 0.415, z);
      scene.add(nail);
    }
  }
  for (let side = -1; side <= 1; side += 2) {
    for (let z = 9; z <= 20; z += 5.5) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.3, 8), material(0x73583d));
      post.position.set(side * 2.95, -0.13, z);
      scene.add(post);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 8), material(0x9a7952));
      cap.position.set(side * 2.95, 0.58, z);
      scene.add(cap);
    }
  }

  // Subtle fish shadows drift just below the clear surface.
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x082e30, transparent: true, opacity: 0.20, depthWrite: false, side: THREE.DoubleSide });
  for (let i = 0; i < 9; i++) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CircleGeometry(0.55, 18), shadowMat);
    body.scale.set(1.45, 0.42, 1);
    body.rotation.x = -Math.PI / 2;
    group.add(body);
    const tailShape = new THREE.Shape();
    tailShape.moveTo(-0.58, 0);
    tailShape.lineTo(-1.02, 0.25);
    tailShape.lineTo(-1.02, -0.25);
    tailShape.closePath();
    const tail = new THREE.Mesh(new THREE.ShapeGeometry(tailShape), shadowMat);
    tail.rotation.x = -Math.PI / 2;
    tail.position.y = 0.002;
    group.add(tail);
    group.position.set(-13 + i * 3.2, 0.12, -8 - (i % 3) * 8);
    group.userData = { homeX: group.position.x, homeZ: group.position.z, phase: i * 1.7, speed: 0.18 + (i % 4) * 0.06 };
    scene.add(group);
    fishShadows.push(group);
  }

  // A tiny moving sky cloud, made from soft low-poly forms.
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xe4e6d6, transparent: true, opacity: 0.32 });
  for (let i = 0; i < 3; i++) {
    const cloud = new THREE.Group();
    for (let j = 0; j < 4; j++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), cloudMat);
      puff.scale.set(2.8 + (j % 2) * 0.8, 0.65 + (j % 3) * 0.12, 0.8);
      puff.position.x = (j - 1.5) * 1.7;
      cloud.add(puff);
    }
    cloud.position.set(-50 + i * 42, 25 + (i % 2) * 6, -95);
    scene.add(cloud);
  }

  // First-person rod and reel sit just in front of the camera.
  const rodGroup = new THREE.Group();
  camera.add(rodGroup);
  scene.add(camera);
  const handleMat = material(0x2a302b, 0.92);
  const rodMat = material(0x354f43, 0.38, { metalness: 0.2 });
  const trimMat = material(0xc3a978, 0.36, { metalness: 0.45 });
  const root = new THREE.Vector3(0.62, -0.62, -1.15);
  const tip = new THREE.Vector3(0.06, 0.88, -3.55);
  cylinderBetween(rodGroup, root, tip, 0.085, 0.012, rodMat, 9);
  const gripEnd = new THREE.Vector3(0.67, -0.47, -1.38);
  cylinderBetween(rodGroup, root, gripEnd, 0.12, 0.075, handleMat, 9);
  const reelCenter = new THREE.Vector3(0.68, -0.79, -1.55);
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.13, 18), material(0x202d2b, 0.35, { metalness: 0.65 }));
  reel.rotation.x = Math.PI / 2;
  reel.position.copy(reelCenter);
  rodGroup.add(reel);
  const reelSide = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.17, 16), trimMat);
  reelSide.rotation.x = Math.PI / 2;
  reelSide.position.set(0.68, -0.79, -1.64);
  rodGroup.add(reelSide);
  const reelArm = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.31, 0.05), trimMat);
  reelArm.position.set(0.87, -0.87, -1.58);
  reelArm.rotation.z = -0.6;
  rodGroup.add(reelArm);
  const reelKnob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), handleMat);
  reelKnob.position.set(0.96, -1.01, -1.58);
  rodGroup.add(reelKnob);
  for (let i = 1; i <= 4; i++) {
    const t = i / 5;
    const p = root.clone().lerp(tip, t);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.028 - t * 0.012, 0.008, 5, 10), trimMat);
    ring.position.copy(p);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().subVectors(tip, root).normalize());
    rodGroup.add(ring);
  }
  rodTip = new THREE.Object3D();
  rodTip.position.copy(tip);
  rodGroup.add(rodTip);

  bobber = new THREE.Group();
  const bobberWhite = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 10), material(0xf0e9d5, 0.35));
  bobberWhite.scale.y = 0.85;
  bobberWhite.position.y = -0.025;
  bobber.add(bobberWhite);
  bobberTop = new THREE.Mesh(new THREE.SphereGeometry(0.105, 14, 10), material(0xd75e45, 0.35));
  bobberTop.scale.y = 0.8;
  bobberTop.position.y = 0.075;
  bobber.add(bobberTop);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.27, 7), material(0xf0dfb3));
  antenna.position.y = 0.24;
  bobber.add(antenna);
  bobber.visible = false;
  scene.add(bobber);

  const lineMat = new THREE.LineBasicMaterial({ color: 0xe3e3d2, transparent: true, opacity: 0.82 });
  fishingLine = new THREE.Line(new THREE.BufferGeometry(), lineMat);
  fishingLine.visible = false;
  scene.add(fishingLine);

  const rippleMat = new THREE.MeshBasicMaterial({ color: 0xd4e5d2, transparent: true, opacity: 0.32, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32 + i * 0.25, 0.012, 5, 36), rippleMat.clone());
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    scene.add(ring);
    ripples.push(ring);
  }
}

function waterWave(x, z, time) {
  return Math.sin(x * 0.065 + time * 0.58) * 0.14
    + Math.cos(z * 0.087 - time * 0.44) * 0.10
    + Math.sin((x + z + 38) * 0.035 + time * 0.32) * 0.07;
}

function resize() {
  if (!renderer || !camera) return;
  const width = window.innerWidth;
  const height = window.innerHeight;
  camera.aspect = width / height;
  camera.fov = width < 600 ? 52 : 49;
  camera.updateProjectionMatrix();
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toast.classList.remove("show"), 2300);
}

function hideBiteAlert() {
  $("bite-alert").classList.remove("show");
}

function setMode(mode) {
  state.mode = mode;
  const button = $("main-action");
  const label = $("action-label");
  const symbol = $("action-symbol");
  const phase = $("phase-label");
  const title = $("status-title");
  const copy = $("status-copy");
  const panel = $("reel-panel");
  const hint = $("control-hint");
  button.disabled = false;
  button.classList.remove("bite-button");
  panel.classList.toggle("visible", mode === "reeling");

  if (mode === "ready") {
    phase.textContent = "A MOMENT OF CALM";
    title.textContent = "Ready when you are.";
    copy.textContent = "Cast your line into the lake and see who comes by.";
    label.textContent = "CAST YOUR LINE";
    symbol.textContent = "↗";
    hint.textContent = "TAP TO CAST  ·  TAKE YOUR TIME";
  } else if (mode === "casting") {
    phase.textContent = "LINE IN THE AIR";
    title.textContent = "Out into the blue.";
    copy.textContent = "Your bait is landing. Now we wait.";
    label.textContent = "CASTING...";
    symbol.textContent = "〰";
    hint.textContent = "A LITTLE PATIENCE GOES A LONG WAY";
    button.disabled = true;
  } else if (mode === "waiting") {
    phase.textContent = "A LITTLE PATIENCE";
    title.textContent = "The lake is thinking.";
    copy.textContent = "Keep an eye on that bobber. Something might be curious.";
    label.textContent = "WAITING FOR A BITE";
    symbol.textContent = "◌";
    hint.textContent = "LISTEN TO THE WATER";
    button.disabled = true;
  } else if (mode === "bite") {
    phase.textContent = "THERE IT IS";
    title.textContent = "A fish is on the line!";
    copy.textContent = "Tap now to set the hook and start reeling.";
    label.textContent = "SET THE HOOK";
    symbol.textContent = "✦";
    hint.textContent = "TAP TO REEL · WATCH YOUR TENSION";
    button.classList.add("bite-button");
  } else if (mode === "reeling") {
    phase.textContent = "HOLD STEADY";
    title.textContent = "Easy does it.";
    copy.textContent = "Tap to reel. Give the line a moment to relax between pulls.";
    label.textContent = "REEL IN";
    symbol.textContent = "↻";
    hint.textContent = "SHORT, STEADY PULLS WORK BEST";
  } else if (mode === "lost") {
    phase.textContent = "ONE THAT GOT AWAY";
    title.textContent = "The fish slipped away.";
    copy.textContent = "It happens to every angler. Take another cast.";
    label.textContent = "TRY AGAIN";
    symbol.textContent = "↗";
    hint.textContent = "THE NEXT ONE MIGHT BE THE ONE";
    button.disabled = true;
  }
}

function updateStats() {
  $("coin-count").textContent = state.coins.toLocaleString();
  $("catch-count").textContent = state.catches.toLocaleString();
}

function startCast() {
  if (state.mode !== "ready") return;
  const tipWorld = rodTip.getWorldPosition(new THREE.Vector3());
  castStart.copy(tipWorld);
  const targetX = (Math.random() - 0.5) * 10;
  const targetZ = -13 - Math.random() * 12;
  castTarget.set(targetX, waterWave(targetX, targetZ, state.time) + 0.20, targetZ);
  bobber.position.copy(castStart);
  bobber.visible = true;
  fishingLine.visible = true;
  ripples.forEach((ring) => { ring.visible = false; });
  state.castElapsed = 0;
  setMode("casting");
}

function beginReeling() {
  state.reelProgress = 0;
  state.tension = 0.22;
  state.fightTimer = 1.45;
  setMode("reeling");
  hideBiteAlert();
  reelTap();
}

function reelTap() {
  if (state.mode !== "reeling") return;
  if (state.tension > 0.82) {
    state.reelProgress = Math.min(0.98, state.reelProgress + 0.055);
  } else {
    state.reelProgress = Math.min(1, state.reelProgress + (state.tension < 0.62 ? 0.18 : 0.13));
  }
  state.tension = Math.min(1, state.tension + 0.105);
  updateReelMeters();
  if (state.reelProgress >= 1) landFish();
  else if (state.tension >= 0.96) loseFish();
}

function updateReelMeters() {
  $("progress-fill").style.width = (state.reelProgress * 100) + "%";
  $("progress-number").textContent = Math.round(state.reelProgress * 100) + "%";
  $("tension-fill").style.width = (state.tension * 100) + "%";
  $("tension-number").textContent = state.tension < 0.35 ? "LOW" : state.tension < 0.7 ? "STEADY" : "HIGH";
  $("tension-number").style.color = state.tension > 0.78 ? "#efb477" : "#e8f1e4";
}

function fishIllustration(color = "#a9c78e") {
  return `<svg viewBox="0 0 160 100" role="img" aria-label="Fish illustration">
    <path d="M24 50C43 20 103 18 128 50 103 82 43 80 24 50Z" fill="${color}"/>
    <path d="M27 50 5 25 7 75Z" fill="#d3dfb9"/>
    <path d="M68 25 83 8 99 27Z" fill="#d3dfb9"/>
    <path d="M67 75 84 91 98 73Z" fill="#d3dfb9"/>
    <path d="M35 47Q49 39 62 47" fill="none" stroke="rgba(20,48,40,.35)" stroke-width="3" stroke-linecap="round"/>
    <circle cx="108" cy="43" r="4" fill="#173b36"/>
  </svg>`;
}

function chooseFish() {
  let roll = Math.random();
  for (const fish of species) {
    roll -= fish.weight;
    if (roll <= 0) return fish;
  }
  return species[0];
}

function landFish() {
  if (state.mode !== "reeling") return;
  const fish = chooseFish();
  const length = fish.min + Math.random() * (fish.max - fish.min);
  const weight = Math.max(0.2, Math.pow(length / 12, 2.35) * (0.25 + Math.random() * 0.42));
  const value = Math.round(fish.base + length * fish.factor);
  const caughtAt = new Date();
  state.currentCatch = {
    name: fish.name, color: fish.color, note: fish.note,
    length: length.toFixed(1), weight: weight.toFixed(1), value,
    date: caughtAt.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
    timestamp: caughtAt.getTime()
  };
  state.catches += 1;
  state.coins += value;
  state.record = Math.max(state.record, length);
  state.log.unshift(state.currentCatch);
  state.log = state.log.slice(0, 30);
  saveProgress();
  updateStats();
  bobber.visible = false;
  fishingLine.visible = false;
  ripples.forEach((ring) => { ring.visible = false; });
  $("catch-illustration").innerHTML = fishIllustration(fish.color);
  $("catch-name").textContent = fish.name;
  $("catch-description").textContent = fish.note;
  $("catch-length").textContent = length.toFixed(1) + " in";
  $("catch-weight").textContent = weight.toFixed(1) + " lb";
  $("catch-value").textContent = "+" + value + " ✦";
  setMode("ready");
  state.mode = "caught";
  $("catch-modal").classList.add("open");
}

function loseFish() {
  if (state.mode !== "reeling") return;
  hideBiteAlert();
  bobber.visible = false;
  fishingLine.visible = false;
  ripples.forEach((ring) => { ring.visible = false; });
  setMode("lost");
  state.returnTimer = 1.8;
  showToast("The line went slack. Better luck on the next cast.");
}

function handleAction() {
  if (state.mode === "ready") startCast();
  else if (state.mode === "bite") beginReeling();
  else if (state.mode === "reeling") reelTap();
  else if (state.mode === "lost") {
    state.returnTimer = 0;
    setMode("ready");
  }
}

function openJournal() {
  $("journal-total").textContent = state.catches.toLocaleString();
  $("journal-coins").textContent = state.coins.toLocaleString();
  $("journal-record").textContent = state.record ? state.record.toFixed(1) + " in" : "—";
  const list = $("journal-list");
  list.replaceChildren();
  if (!state.log.length) {
    const empty = document.createElement("div");
    empty.className = "empty-journal";
    empty.textContent = "No catches just yet. Your first fish is out there somewhere. Cast a line and start your story.";
    list.appendChild(empty);
  } else {
    state.log.forEach((entry) => {
      const row = document.createElement("div");
      row.className = "journal-entry";
      const fishIcon = document.createElement("span");
      fishIcon.className = "journal-fish";
      fishIcon.innerHTML = fishIllustration(entry.color || "#a9c78e");
      const info = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = entry.name || "Lake fish";
      const meta = document.createElement("small");
      meta.textContent = (entry.date || "Earlier") + " · " + Number(entry.length || 0).toFixed(1) + " in · " + Number(entry.weight || 0).toFixed(1) + " lb";
      info.append(name, meta);
      const value = document.createElement("span");
      value.className = "journal-value";
      value.textContent = "+" + (Number(entry.value) || 0) + " ✦";
      row.append(fishIcon, info, value);
      list.appendChild(row);
    });
  }
  $("journal-modal").classList.add("open");
}
function closeJournal() { $("journal-modal").classList.remove("open"); }
function finishCatch() {
  $("catch-modal").classList.remove("open");
  state.currentCatch = null;
  setMode("ready");
}

function updateScene(delta) {
  state.time += delta;
  waterMaterial.uniforms.uTime.value = state.time;
  fishShadows.forEach((fish) => {
    const d = fish.userData;
    fish.position.x = d.homeX + Math.sin(state.time * d.speed + d.phase) * 2.2;
    fish.position.z = d.homeZ + Math.cos(state.time * d.speed * 0.72 + d.phase) * 1.3;
    fish.rotation.y = Math.sin(state.time * d.speed + d.phase) * 0.14;
  });
  $("weather").textContent = "MILD · " + (72 + Math.round(Math.sin(state.time * 0.035) * 2)) + "°F";

  if (state.mode === "casting") {
    state.castElapsed += delta;
    const t = Math.min(1, state.castElapsed / 0.82);
    const eased = 1 - Math.pow(1 - t, 3);
    bobber.position.lerpVectors(castStart, castTarget, eased);
    bobber.position.y += Math.sin(t * Math.PI) * 2.25;
    if (t >= 1) {
      bobber.position.copy(castTarget);
      state.waitTimer = 4.5 + Math.random() * 6.5;
      setMode("waiting");
      for (let i = 0; i < ripples.length; i++) ripples[i].visible = true;
      showToast("Nice cast. Let the bait settle.");
    }
  } else if (state.mode === "waiting" || state.mode === "bite" || state.mode === "reeling") {
    const wave = waterWave(bobber.position.x, bobber.position.z, state.time);
    const dip = state.mode === "bite" ? 0.12 + Math.abs(Math.sin(state.time * 10)) * 0.09 : 0;
    bobber.position.y = 0.20 + wave * 0.35 + Math.sin(state.time * 2.4) * 0.035 - dip;
    bobber.rotation.z = Math.sin(state.time * 1.8) * 0.08;
    ripples.forEach((ring, i) => {
      ring.position.set(bobber.position.x, 0.15 + wave * 0.3 + i * 0.004, bobber.position.z);
      const pulse = ((state.time * 0.34 + i * 0.34) % 1);
      ring.scale.setScalar(0.65 + pulse * 1.3);
      ring.material.opacity = 0.27 * (1 - pulse);
    });
    if (state.mode === "waiting") {
      state.waitTimer -= delta;
      if (state.waitTimer <= 0) {
        setMode("bite");
        $("bite-alert").classList.add("show");
        setTimeout(hideBiteAlert, 2600);
        showToast("A fish is testing your bait!");
      }
    }
    if (state.mode === "reeling") {
      state.tension = Math.max(0.1, state.tension - delta * 0.16);
      state.fightTimer -= delta;
      if (state.fightTimer <= 0) {
        state.tension = Math.min(1, state.tension + 0.16 + Math.random() * 0.07);
        state.fightTimer = 1.25 + Math.random() * 1.45;
      }
      updateReelMeters();
      if (state.tension >= 0.96) loseFish();
    }
  } else if (state.mode === "lost") {
    state.returnTimer -= delta;
    if (state.returnTimer <= 0) setMode("ready");
  }

  if (bobber.visible && fishingLine.visible) {
    const tipWorld = rodTip.getWorldPosition(new THREE.Vector3());
    const end = bobber.position;
    linePoints.length = 0;
    for (let i = 0; i <= 14; i++) {
      const t = i / 14;
      const point = new THREE.Vector3().lerpVectors(tipWorld, end, t);
      point.y -= Math.sin(t * Math.PI) * (0.38 + Math.abs(end.z - tipWorld.z) * 0.012);
      linePoints.push(point);
    }
    fishingLine.geometry.dispose();
    fishingLine.geometry = new THREE.BufferGeometry().setFromPoints(linePoints);
  }
}

function animate() {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.04);
  if (initialized) {
    updateScene(delta);
    renderer.render(scene, camera);
  }
}

function init() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  } catch (error) {
    console.error(error);
    $("status-title").textContent = "This browser couldn't start 3D.";
    $("status-copy").textContent = "Try opening the game in a browser with WebGL enabled.";
    $("main-action").disabled = true;
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
  buildWorld();
  resize();
  initialized = true;
  updateStats();
  setMode("ready");
  animate();
}

$("main-action").addEventListener("click", handleAction);
$("keep-catch").addEventListener("click", finishCatch);
$("catch-close").addEventListener("click", finishCatch);
$("journal-open").addEventListener("click", openJournal);
$("journal-close").addEventListener("click", closeJournal);
$("journal-done").addEventListener("click", closeJournal);
$("journal-modal").addEventListener("click", (event) => { if (event.target === $("journal-modal")) closeJournal(); });
$("catch-modal").addEventListener("click", (event) => { if (event.target === $("catch-modal")) finishCatch(); });

window.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.repeat) return;
  if ($("catch-modal").classList.contains("open")) { finishCatch(); return; }
  if ($("journal-modal").classList.contains("open")) return;
  event.preventDefault();
  handleAction();
});
canvas.addEventListener("pointerdown", (event) => {
  state.look.dragging = true;
  state.look.x = event.clientX;
  state.look.y = event.clientY;
  try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
});
canvas.addEventListener("pointermove", (event) => {
  if (!state.look.dragging) return;
  const dx = event.clientX - state.look.x;
  const dy = event.clientY - state.look.y;
  state.look.x = event.clientX;
  state.look.y = event.clientY;
  state.look.yaw -= dx * 0.0032;
  state.look.pitch = THREE.MathUtils.clamp(state.look.pitch - dy * 0.0023, -0.30, 0.16);
  state.look.yaw = THREE.MathUtils.clamp(state.look.yaw, -0.62, 0.62);
  camera.rotation.set(state.look.pitch, state.look.yaw, 0);
});
canvas.addEventListener("pointerup", () => { state.look.dragging = false; });
canvas.addEventListener("pointercancel", () => { state.look.dragging = false; });
window.addEventListener("resize", resize);
window.addEventListener("contextmenu", (event) => event.preventDefault());

init();