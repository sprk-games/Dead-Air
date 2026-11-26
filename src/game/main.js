import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CONFIG } from "./config.js";
import { createAudioEngine } from "./audio-engine.js";
import { createMultiplayerClient } from "./multiplayer.js";
import { createRemotePlayerAvatar } from "./room-models.js";
import { buildStationScene } from "./station-builder.js";
import {
  FLOOR_LABELS,
  applyMissionInteraction,
  createInitialMissionState,
  evaluateShadowTriggers,
  getFloorPosition,
  getMissionSummary,
  getZoneName,
  mergeMissionStates,
  overlapsEquipment,
  overlapsWall,
  resolveFloorTransition,
} from "./world-logic.js";

const mount = document.querySelector("#game");
const startScreen = document.querySelector("#start-screen");
const enterButton = document.querySelector("#enter");
const coopButton = document.querySelector("#open-coop");
const editAccountButton = document.querySelector("#edit-account");
const openSettingsButton = document.querySelector("#open-settings");
const loadingLabel = document.querySelector("#loading");
const ambience = document.querySelector("#ambience");

const pauseScreen = document.querySelector("#pause-screen");
const continueButton = document.querySelector("#continue-game");
const pauseCoopButton = document.querySelector("#pause-coop");
const pauseSettingsButton = document.querySelector("#pause-settings");
const quitGameButton = document.querySelector("#quit-game");

const outcomeScreen = document.querySelector("#outcome-screen");
const outcomeRestartButton = document.querySelector("#outcome-restart");
const outcomeMenuButton = document.querySelector("#outcome-menu");

const menuDialog = document.querySelector("#menu-dialog");
const menuDialogTitle = document.querySelector("#menu-dialog-title");
const menuDialogCopy = document.querySelector("#menu-dialog-copy");
const accountForm = document.querySelector("#account-form");
const accountNameInput = document.querySelector("#account-name");
const dialogCancelButton = document.querySelector("#dialog-cancel");
const dialogStatus = document.querySelector("#dialog-status");

const coopDialog = document.querySelector("#coop-dialog");
const coopCloseButton = document.querySelector("#coop-close");
const coopHostButton = document.querySelector("#coop-host-btn");
const coopLeaveButton = document.querySelector("#coop-leave-btn");
const coopJoinForm = document.querySelector("#coop-join-form");
const coopCodeInput = document.querySelector("#coop-code-input");
const coopStatusText = document.querySelector("#coop-status-text");
const coopRoomDisplay = document.querySelector("#coop-room-display");

const settingsScreen = document.querySelector("#settings-screen");
const settingsCloseButton = document.querySelector("#settings-close");
const settingsDoneButton = document.querySelector("#settings-done");
const settingsTabs = [...document.querySelectorAll(".settings-tab")];
const settingsPanels = [...document.querySelectorAll('[role="tabpanel"]')];

const grainOverlay = document.querySelector(".grain");
const worldPrompt = document.querySelector("#world-prompt");
const flashlightStatus = document.querySelector("#flashlight-status");
const flashlightState = document.querySelector("#flashlight-state");
const flashlightBatteryValue = document.querySelector("#flashlight-battery-value");
const flashlightBatteryTrack = flashlightStatus.querySelector('[role="progressbar"]');
const flashlightBatteryFill = document.querySelector("#flashlight-battery-fill");

const hudZone = document.querySelector("#hud-zone");
const hudObjective = document.querySelector("#hud-objective");
const hudShadowAlert = document.querySelector("#hud-shadow-alert");
const hudShadowFill = document.querySelector("#hud-shadow-fill");
const hudCoopBadge = document.querySelector("#hud-coop-badge");

const sensitivityInput = document.querySelector("#sensitivity");
const sensitivityValue = document.querySelector("#sensitivity-value");
const volumeInput = document.querySelector("#volume");
const volumeValue = document.querySelector("#volume-value");
const developerForm = document.querySelector("#developer-form");
const developerInput = document.querySelector("#developer-input");
const developerOutput = document.querySelector("#developer-output");

const controls = CONFIG.controls;
const keyLabel = (code) => {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Arrow")) return code.slice(5);
  if (code === "Escape") return "Esc";
  if (code === "ShiftLeft" || code === "ShiftRight") return "Shift";
  return code;
};
const appendKeyLabels = (element, codes) => {
  if (!element) return;
  for (const label of new Set(codes.map(keyLabel))) {
    const key = document.createElement("kbd");
    key.textContent = label;
    element.appendChild(key);
  }
};
const movementKeys = Object.values(controls.movement);
const movementEl = document.querySelector('[data-key-mapping="movement"]');
appendKeyLabels(movementEl, movementKeys.map(([key]) => key));
const movementAlternates = movementKeys.map(([, key]) => key).filter(Boolean);
if (movementAlternates.length && movementEl) {
  const alternateLabel = document.createElement("span");
  alternateLabel.textContent = "or";
  movementEl.appendChild(alternateLabel);
  appendKeyLabels(movementEl, movementAlternates);
}
for (const controlName of ["interact", "flashlight", "crouch", "zoom", "ping", "settings"]) {
  appendKeyLabels(document.querySelector(`[data-key-mapping="${controlName}"]`), controls[controlName]);
}
const settingsShortcutHint = document.querySelector("#settings-shortcut-hint");
settingsShortcutHint.textContent = "Press ";
appendKeyLabels(settingsShortcutHint, controls.settings);
settingsShortcutHint.append(" to pause • ");
appendKeyLabels(settingsShortcutHint, controls.ping);
settingsShortcutHint.append(" to ping");

const settingsCloseHint = document.querySelector("#settings-close-hint");
appendKeyLabels(settingsCloseHint, controls.settings);
if (controls.closeSettings.length) {
  settingsCloseHint.append(" or ");
  appendKeyLabels(settingsCloseHint, controls.closeSettings);
}
settingsCloseHint.append(" to close");

document.title = CONFIG.game.pageTitle;
ambience.src = CONFIG.audio.source;

const audio = createAudioEngine();

// Scene, Camera & Software GL Detection
const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.scene.backgroundColor);
const roomFog = new THREE.FogExp2(CONFIG.scene.backgroundColor, CONFIG.scene.fogDensity);
scene.fog = roomFog;

const camera = new THREE.PerspectiveCamera(
  CONFIG.scene.camera.fieldOfView,
  innerWidth / innerHeight,
  CONFIG.scene.camera.near,
  CONFIG.scene.camera.far
);
camera.position.fromArray(CONFIG.scene.camera.position);
const outdoorLayer = 1;
camera.layers.enable(outdoorLayer);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
let isSoftwareGl = false;
try {
  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const gpuRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "") : "";
  isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(gpuRenderer);
} catch {}

const graphicsSettings = {
  performance: isSoftwareGl,
  shaders: !isSoftwareGl,
  shadows: !isSoftwareGl,
  fog: true,
  grain: !isSoftwareGl,
};
const getPixelRatio = () => (isSoftwareGl ? 0.5 : Math.min(devicePixelRatio, graphicsSettings.performance ? 1 : 1.5));
renderer.setPixelRatio(getPixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = graphicsSettings.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
mount.appendChild(renderer.domElement);

// Environment IBL for realistic brushed steel & glass reflections
if (!isSoftwareGl) {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.28;
  pmremGenerator.dispose();
} else {
  const hemi = new THREE.HemisphereLight(0x8899aa, 0x22201d, 0.42);
  scene.add(hemi);
}

// Flashlight (Sole Shadow-Casting Light) + Viewmodel
const flashlightConfig = CONFIG.scene.lighting.flashlight;
const flashlight = new THREE.SpotLight(
  flashlightConfig.color,
  flashlightConfig.intensity,
  flashlightConfig.distance,
  flashlightConfig.angle,
  flashlightConfig.penumbra,
  flashlightConfig.decay
);
flashlight.position.set(0.34, -0.26, -0.95);
flashlight.layers.enable(outdoorLayer);
flashlight.castShadow = graphicsSettings.shadows;
flashlight.shadow.mapSize.set(isSoftwareGl ? 512 : 1024, isSoftwareGl ? 512 : 1024);
flashlight.shadow.camera.near = 0.1;
flashlight.shadow.camera.far = flashlightConfig.distance;
flashlight.shadow.bias = -0.0001;
flashlight.shadow.normalBias = 0.025;
flashlight.visible = true;
flashlight.intensity = 0;

const flashlightHotspot = new THREE.SpotLight(
  flashlightConfig.color,
  flashlightConfig.hotspotIntensity,
  flashlightConfig.hotspotDistance,
  flashlightConfig.hotspotAngle,
  flashlightConfig.hotspotPenumbra,
  flashlightConfig.decay
);
flashlightHotspot.position.copy(flashlight.position);
flashlightHotspot.layers.enable(outdoorLayer);
flashlightHotspot.castShadow = false;
flashlightHotspot.visible = !isSoftwareGl;
flashlightHotspot.intensity = 0;

const flashlightTarget = new THREE.Object3D();
flashlightTarget.position.set(0.08, -0.05, -4);
camera.add(flashlight, flashlightHotspot, flashlightTarget);
flashlight.target = flashlightTarget;
flashlightHotspot.target = flashlightTarget;

const flashlightModel = new THREE.Group();
flashlightModel.position.set(0.34, -0.28, -0.72);
flashlightModel.rotation.set(-0.08, 0, -0.42);
camera.add(flashlightModel);
const flashlightLensMaterial = new THREE.MeshBasicMaterial({ color: 0x34312b });
const flashlightBody = new THREE.Mesh(
  new THREE.CylinderGeometry(0.038, 0.047, 0.3, 18),
  new THREE.MeshStandardMaterial({ color: 0x171a1c, metalness: 0.78, roughness: 0.3 })
);
flashlightBody.rotation.x = -Math.PI / 2;
flashlightBody.position.z = -0.02;
const flashlightHead = new THREE.Mesh(
  new THREE.CylinderGeometry(0.066, 0.045, 0.07, 20),
  new THREE.MeshStandardMaterial({ color: 0x303234, metalness: 0.86, roughness: 0.24 })
);
flashlightHead.rotation.x = -Math.PI / 2;
flashlightHead.position.z = -0.19;
const flashlightLens = new THREE.Mesh(new THREE.CircleGeometry(0.052, 20), flashlightLensMaterial);
flashlightLens.position.z = -0.228;
flashlightModel.add(flashlightBody, flashlightHead, flashlightLens);
scene.add(camera);

// Build Station, Underground Tunnels, Interactables, and Shadows
const world = buildStationScene(THREE, renderer, scene, CONFIG, outdoorLayer, isSoftwareGl);
const defaultFov = camera.fov;
let zoomLevel = 1;

// Gameplay State
const keys = new Set();
let gameStarted = false;
let pauseOpen = false;
let settingsOpen = false;
let settingsReturnToGame = false;
let coopOpen = false;
let outcomeOpen = false;
let fallbackLook = false;
let dragLookActive = false;
let ignoreNextMouseDelta = false;

let mouseSensitivity = 1;
let audioVolume = CONFIG.audio.volume;
let yaw = -0.58;
let pitch = 0;
let playerFloor = 0;
let flashlightOn = false;
let flashlightBattery = 100;
let flashlightBatteryDepleting = true;
let displayedBattery = -1;
let extraLightingEnabled = false;
let isDaytime = false;
let lampFlickerUntil = 0;
let stepAccumulator = 0;
let shadowAlertHideTimer = null;

let missionState = createInitialMissionState();
const lastTriggeredShadowMap = new Map();
const remotePlayers = new Map(); // id -> { avatar, lastState }
const activePings = []; // { mesh, expiresAt }

let displayName = "Guest";
try {
  displayName = localStorage.getItem("dead-air-display-name") || "Guest";
} catch {}
editAccountButton.setAttribute("aria-label", `Edit account. Current display name: ${displayName}`);

// Preallocated scratch vectors (Zero per-frame allocations)
const forwardVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const moveVec = new THREE.Vector3();

const setAppState = (state) => {
  document.body.dataset.state = state;
};
setAppState("title");

const syncMissionToWorld = () => {
  for (const item of world.interactables) {
    item.onUpdate?.(missionState);
  }
  const summary = getMissionSummary(missionState);
  hudObjective.textContent = summary.currentStep;
  document.body.dataset.missionStep = summary.currentStep;

  // Boost 1F/2F/3F lighting slightly when sub-breakers are all online
  const tunnelPowerBoost = summary.tunnelsReady ? 0.55 : 0;
  world.onAirSign.material.emissiveIntensity = missionState.broadcastRestored ? 1.8 : (0.5 + tunnelPowerBoost * 0.4);
  world.signGlow.intensity = missionState.broadcastRestored ? 3.2 : 1.8;

  if (missionState.broadcastRestored && !outcomeOpen && gameStarted) {
    outcomeOpen = true;
    setAppState("gameover");
    if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
    outcomeScreen.classList.remove("is-hidden");
    outcomeRestartButton.focus();
  }
};

const showShadowAlert = (text) => {
  hudShadowAlert.textContent = text;
  hudShadowAlert.hidden = false;
  document.body.dataset.lastShadowEvent = text;
  clearTimeout(shadowAlertHideTimer);
  shadowAlertHideTimer = setTimeout(() => {
    hudShadowAlert.hidden = true;
  }, 3600);
};

const spawnPingBeacon = (x, y, z, colorHex = 0xd18a78) => {
  const geo = new THREE.CylinderGeometry(0.06, 0.06, 1.8, 10);
  const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78 });
  const beacon = new THREE.Mesh(geo, mat);
  beacon.position.set(x, y - 0.5, z);
  scene.add(beacon);
  activePings.push({ mesh: beacon, mat, geo, expiresAt: performance.now() + 7500 });
};

// Multiplayer Setup (PeerJS WebRTC + Local BroadcastChannel)
const multiplayer = createMultiplayerClient({
  onPeerState(state) {
    let entry = remotePlayers.get(state.id);
    if (!entry) {
      const avatar = createRemotePlayerAvatar(THREE, state.id, state.name);
      scene.add(avatar.group);
      entry = { avatar };
      remotePlayers.set(state.id, entry);
      // Immediately share current mission state with newly discovered peer
      multiplayer.sendMissionSync(missionState);
    }
    entry.avatar.setState(state);
  },
  onPeerDisconnect(id) {
    const entry = remotePlayers.get(id);
    if (entry) {
      scene.remove(entry.avatar.group);
      entry.avatar.dispose();
      remotePlayers.delete(id);
    }
  },
  onMissionSync(incoming) {
    missionState = mergeMissionStates(missionState, incoming);
    syncMissionToWorld();
  },
  onPing(ping) {
    spawnPingBeacon(ping.x, ping.y, ping.z, 0x7bc79a);
    audio.playPing();
    showShadowAlert(`${ping.name}: ${ping.label}`);
  },
  onStatusChange({ role, roomCode, peerCount, status, detail }) {
    coopStatusText.textContent = detail || "Offline — Solo shift";
    coopRoomDisplay.textContent = roomCode ? `ROOM CODE: ${roomCode}` : "NOT CONNECTED";
    coopLeaveButton.disabled = role === "solo";
    hudCoopBadge.textContent = roomCode
      ? `CO-OP ${roomCode} (${peerCount + 1} ONLINE)`
      : "SOLO SHIFT";
    document.body.dataset.coopRoom = roomCode || "";
    document.body.dataset.coopPeers = String(peerCount);
    if (status === "hosting" && roomCode) {
      coopCodeInput.value = roomCode;
    }
  },
});

const updateFlashlightStatus = () => {
  const batteryPercent = Math.ceil(flashlightBattery);
  const isEmpty = flashlightBattery <= 0;
  flashlightState.textContent = isEmpty
    ? "FLASHLIGHT EMPTY"
    : (flashlightOn ? "FLASHLIGHT ON" : "FLASHLIGHT OFF");
  flashlightBatteryValue.textContent = `${batteryPercent}%`;
  flashlightBatteryTrack.setAttribute("aria-valuenow", String(batteryPercent));
  flashlightBatteryFill.style.width = `${batteryPercent}%`;
  flashlightStatus.classList.toggle("is-low", batteryPercent < 50);
  flashlightStatus.classList.toggle("is-empty", isEmpty);
  displayedBattery = batteryPercent;
};

const setFlashlightOn = (enabled, playSfx = false) => {
  const next = enabled && flashlightBattery > 0;
  if (playSfx && next !== flashlightOn) audio.playClick(next);
  flashlightOn = next;
  flashlightLensMaterial.color.setHex(flashlightOn ? 0xfff0d7 : 0x34312b);
  updateFlashlightStatus();
};
updateFlashlightStatus();
syncMissionToWorld();

// Closest Eligible Interactable Finder
const findNearestInteractable = () => {
  let best = null;
  let bestDist = Infinity;
  for (const item of world.interactables) {
    if (item.isDone(missionState)) continue;
    if (item.floorLevel !== playerFloor) continue;
    const d = Math.hypot(
      camera.position.x - item.x,
      camera.position.y - item.y,
      camera.position.z - item.z
    );
    if (d <= item.radius && d < bestDist) {
      best = item;
      bestDist = d;
    }
  }
  return best;
};

const triggerInteract = () => {
  if (!gameStarted || pauseOpen || settingsOpen || coopOpen || outcomeOpen) return;
  const target = findNearestInteractable();
  if (!target) return;
  const res = applyMissionInteraction(missionState, target.id);
  if (res.changed) {
    missionState = res.state;
    syncMissionToWorld();
    multiplayer.sendMissionSync(missionState);
    if (target.id === "hatch") audio.playInteract("hatch");
    else if (target.id.startsWith("valve-")) audio.playInteract("valve");
    else if (target.id === "signal-console") audio.playInteract("broadcast");
    else audio.playInteract("switch");
  }
  if (res.message) showShadowAlert(res.message);
};

// Movement & Camera Update
const updateCamera = (delta) => {
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  if (!gameStarted) {
    moveVec.set(0, 0, 0);
    return;
  }

  forwardVec.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  rightVec.set(Math.cos(yaw), 0, -Math.sin(yaw));
  moveVec.set(0, 0, 0);

  const playerCfg = CONFIG.scene.player;
  const crouching = controls.crouch.some((code) => keys.has(code));
  if (controls.movement.forward.some((code) => keys.has(code))) moveVec.add(forwardVec);
  if (controls.movement.backward.some((code) => keys.has(code))) moveVec.sub(forwardVec);
  if (controls.movement.right.some((code) => keys.has(code))) moveVec.add(rightVec);
  if (controls.movement.left.some((code) => keys.has(code))) moveVec.sub(rightVec);

  if (moveVec.lengthSq() > 0) {
    moveVec.normalize().multiplyScalar((crouching ? playerCfg.crouchSpeed : playerCfg.walkSpeed) * delta);
    const nextX = THREE.MathUtils.clamp(camera.position.x + moveVec.x, playerCfg.roomBounds.minX, playerCfg.roomBounds.maxX);
    const nextZ = THREE.MathUtils.clamp(camera.position.z + moveVec.z, playerCfg.roomBounds.minZ, playerCfg.roomBounds.maxZ);

    const nextFloorX = resolveFloorTransition(
      camera.position.x,
      camera.position.z,
      nextX,
      camera.position.z,
      playerFloor,
      missionState.hatchOpen
    );
    const nextFloorYX = getFloorPosition(nextX, camera.position.z, nextFloorX, missionState.hatchOpen);
    const playerTopX = nextFloorYX + (crouching ? playerCfg.crouchHeight : playerCfg.height);
    if (
      !overlapsEquipment(nextX, camera.position.z, nextFloorYX, playerTopX, playerCfg.radius, world.equipmentCollisionBounds) &&
      !overlapsWall(nextX, camera.position.z, nextFloorYX, playerTopX, playerCfg.radius, world.collisionWalls)
    ) {
      camera.position.x = nextX;
      playerFloor = nextFloorX;
    }

    const nextFloorZ = resolveFloorTransition(
      camera.position.x,
      camera.position.z,
      camera.position.x,
      nextZ,
      playerFloor,
      missionState.hatchOpen
    );
    const nextFloorYZ = getFloorPosition(camera.position.x, nextZ, nextFloorZ, missionState.hatchOpen);
    const playerTopZ = nextFloorYZ + (crouching ? playerCfg.crouchHeight : playerCfg.height);
    if (
      !overlapsEquipment(camera.position.x, nextZ, nextFloorYZ, playerTopZ, playerCfg.radius, world.equipmentCollisionBounds) &&
      !overlapsWall(camera.position.x, nextZ, nextFloorYZ, playerTopZ, playerCfg.radius, world.collisionWalls)
    ) {
      camera.position.z = nextZ;
      playerFloor = nextFloorZ;
    }

    stepAccumulator += delta * (crouching ? 1.3 : 2.15);
    if (stepAccumulator >= 1) {
      stepAccumulator = 0;
      audio.playFootstep(playerFloor === -1, crouching);
    }
  }

  const targetFloorY = getFloorPosition(camera.position.x, camera.position.z, playerFloor, missionState.hatchOpen);
  camera.position.y = THREE.MathUtils.damp(
    camera.position.y,
    targetFloorY + (crouching ? playerCfg.crouchHeight : playerCfg.height),
    12,
    delta
  );
};

// Render & Simulation Loop with Software-GL Pacing Guard
const startTimeMs = performance.now();
let previousTime = startTimeMs;
let lastNetSend = 0;
let lastShadowEval = 0;

function afterDraw(fn) {
  if (isSoftwareGl) {
    setTimeout(() => requestAnimationFrame(fn), 220);
  } else {
    requestAnimationFrame(fn);
  }
}

const animate = (time) => {
  const delta = Math.min((time - previousTime) / 1000, isSoftwareGl ? 0.14 : 0.05);
  previousTime = time;

  if (settingsOpen || pauseOpen || coopOpen || outcomeOpen || (isSoftwareGl && !gameStarted)) {
    if (!isSoftwareGl) renderer.render(scene, camera);
    afterDraw(animate);
    return;
  }

  updateCamera(delta);

  const targetFov = defaultFov / zoomLevel;
  const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 10, delta);
  if (Math.abs(nextFov - camera.fov) > 0.01) {
    camera.fov = nextFov;
    camera.updateProjectionMatrix();
  }

  const elapsed = (time - startTimeMs) / 1000;
  const moving = moveVec.lengthSq() > 0;
  if (gameStarted) {
    const headSway = Math.sin(elapsed * (moving ? 10 : 1.7));
    camera.position.y += headSway * (moving ? 0.012 : 0.003);
    camera.rotation.z = THREE.MathUtils.damp(camera.rotation.z, moving ? headSway * 0.0025 : 0, 8, delta);

    hudZone.textContent = getZoneName(camera.position.x, camera.position.z, playerFloor);
    document.body.dataset.floor = String(playerFloor);

    const nearest = findNearestInteractable();
    if (nearest) {
      worldPrompt.textContent = `[E] ${nearest.prompt}`;
      worldPrompt.hidden = false;
    } else {
      worldPrompt.hidden = true;
    }
  } else {
    worldPrompt.hidden = true;
  }

  // Flashlight Battery
  if (flashlightOn && flashlightBatteryDepleting) {
    flashlightBattery = Math.max(0, flashlightBattery - (delta * 100) / flashlightConfig.batteryDurationSeconds);
    if (flashlightBattery <= 0) setFlashlightOn(false);
  }
  if (Math.ceil(flashlightBattery) !== displayedBattery) updateFlashlightStatus();
  const flashlightOutput = flashlightOn
    ? (flashlightBattery >= 50 ? 1 : Math.pow(flashlightBattery / 50, 1.65))
    : 0;
  flashlight.intensity = flashlightConfig.intensity * flashlightOutput;
  flashlightHotspot.intensity = isSoftwareGl ? 0 : flashlightConfig.hotspotIntensity * flashlightOutput;

  // Outdoor flickering streetlamp & emergency tunnel sconces
  if (Math.random() < delta * 0.75) lampFlickerUntil = elapsed + 0.045 + Math.random() * 0.1;
  const lampFlicker = elapsed < lampFlickerUntil ? 0.08 : (Math.random() < 0.018 ? 0.55 : 1);
  world.streetLamp.intensity = isDaytime ? 0 : CONFIG.scene.lighting.outside.streetLampIntensity * lampFlicker;
  world.lampBulb.material.color.setHex(isDaytime ? 0x746e64 : (lampFlicker < 0.2 ? 0x625747 : 0xdcb77c));

  const tunnelPulse = 0.88 + Math.sin(elapsed * 3.1) * 0.14;
  const tunnelIntensity = (missionState.breakers["breaker-cistern"] ? 9.5 : 7.5) * tunnelPulse;

  // Dust & Snow Particle Motion (skip per-frame buffer re-upload on SwiftShader)
  if (!isSoftwareGl) {
    const motes = world.dustGeo.attributes.position;
    for (let i = 0; i < world.dustCount; i++) {
      const offset = i * 3;
      motes.array[offset] += Math.sin(elapsed * 0.7 + i) * delta * 0.012;
      motes.array[offset + 1] += delta * (0.008 + (i % 4) * 0.004);
      if (motes.array[offset + 1] > 3.28) motes.array[offset + 1] = 0.18;
    }
    motes.needsUpdate = true;

    const snow = world.snowGeo.attributes.position;
    for (let i = 0; i < world.snowCount; i++) {
      const offset = i * 3;
      snow.array[offset] += delta * 0.28;
      snow.array[offset + 1] -= delta * (0.8 + (i % 7) * 0.09);
      if (snow.array[offset + 1] < 0.15) {
        snow.array[offset + 1] = 12.2;
      }
    }
    snow.needsUpdate = true;
  }

  // Update Dynamic Proximity Ceiling & Tunnel Light Pool
  const ceilingIntensity = extraLightingEnabled
    ? CONFIG.scene.lighting.ceiling.extraIntensity
    : CONFIG.scene.lighting.ceiling.intensity;
  world.updateLightPool(
    camera.position.x,
    camera.position.y,
    camera.position.z,
    ceilingIntensity,
    tunnelIntensity
  );
  world.ceilingFixtureMaterial.emissiveIntensity = extraLightingEnabled
    ? CONFIG.scene.lighting.ceiling.extraFixtureEmissiveIntensity
    : CONFIG.scene.lighting.ceiling.fixtureEmissiveIntensity;

  // Dynamic Shadow-Based Sound Triggers (Evaluated ~8x/sec)
  if (gameStarted && time - lastShadowEval > 125) {
    lastShadowEval = time;
    const shadowEval = evaluateShadowTriggers({
      playerPos: camera.position,
      yaw,
      pitch,
      floorLevel: playerFloor,
      flashlightOn,
      flashlightBattery,
      lightSources: world.lightSources,
      collisionWalls: world.collisionWalls,
      shadowAnomalies: CONFIG.shadowAnomalies,
      lastTriggeredMap: lastTriggeredShadowMap,
      nowMs: time,
    });
    hudShadowFill.style.width = `${shadowEval.shadowTension}%`;
    document.body.dataset.shadowLevel = String(shadowEval.shadowTension);

    if (shadowEval.triggeredEvent) {
      const ev = shadowEval.triggeredEvent;
      lastTriggeredShadowMap.set(ev.id, time);
      audio.playShadowTrigger(ev);
      showShadowAlert(`${ev.zone} — ${ev.label}`);
      const fig = world.shadowEntityMeshes.get(ev.id);
      if (fig) fig.userData.recoil = 1;
    }
  }

  // Animate Shadow Silhouette Recoil
  for (const fig of world.shadowEntityMeshes.values()) {
    if (fig.userData.recoil > 0) {
      fig.userData.recoil = Math.max(0, fig.userData.recoil - delta * 1.4);
      fig.position.x = fig.userData.baseX + Math.sin(elapsed * 22) * 0.06 * fig.userData.recoil;
      fig.visible = fig.userData.recoil > 0.15;
    } else {
      fig.visible = true;
      fig.position.x = fig.userData.baseX + Math.sin(elapsed * 1.3) * 0.04;
    }
  }

  // Clean expired teammate pings
  for (let i = activePings.length - 1; i >= 0; i--) {
    const p = activePings[i];
    if (time > p.expiresAt) {
      scene.remove(p.mesh);
      p.geo.dispose();
      p.mat.dispose();
      activePings.splice(i, 1);
    } else {
      p.mat.opacity = 0.4 + 0.35 * Math.sin(elapsed * 6);
    }
  }

  // Broadcast Co-op Player State (~18Hz)
  if (gameStarted && time - lastNetSend > 55) {
    lastNetSend = time;
    multiplayer.sendPlayerState({
      name: displayName,
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      yaw,
      pitch,
      crouch: controls.crouch.some((c) => keys.has(c)),
      flashlightOn,
      floorLevel: playerFloor,
    });
  }

  renderer.render(scene, camera);
  afterDraw(animate);
};

// Settings / Pause / Account / Co-op Modal Controllers
const selectSettingsTab = (selectedTab) => {
  const selectedPanelId = selectedTab.getAttribute("aria-controls");
  for (const tab of settingsTabs) {
    const isSelected = tab === selectedTab;
    tab.setAttribute("aria-selected", String(isSelected));
    tab.tabIndex = isSelected ? 0 : -1;
  }
  for (const panel of settingsPanels) panel.hidden = panel.id !== selectedPanelId;
};

const openSettings = () => {
  if (settingsOpen) return;
  settingsReturnToGame = gameStarted && !pauseOpen;
  settingsOpen = true;
  keys.clear();
  settingsScreen.classList.remove("is-hidden");
  settingsTabs.find((t) => t.getAttribute("aria-selected") === "true")?.focus();
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
};

const closeSettings = () => {
  if (!settingsOpen) return;
  settingsOpen = false;
  settingsScreen.classList.add("is-hidden");
  if (settingsReturnToGame) {
    if (typeof renderer.domElement.requestPointerLock === "function") {
      try { renderer.domElement.requestPointerLock(); } catch { fallbackLook = true; }
    } else {
      fallbackLook = true;
    }
  }
  settingsReturnToGame = false;
};

const pauseGame = () => {
  if (!gameStarted || pauseOpen || settingsOpen || coopOpen || outcomeOpen) return;
  pauseOpen = true;
  keys.clear();
  setAppState("paused");
  pauseScreen.classList.remove("is-hidden");
  continueButton.focus();
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
};

const resumeGame = () => {
  if (!pauseOpen) return;
  pauseOpen = false;
  setAppState("playing");
  pauseScreen.classList.add("is-hidden");
  if (typeof renderer.domElement.requestPointerLock === "function") {
    try { renderer.domElement.requestPointerLock(); } catch { fallbackLook = true; }
  } else {
    fallbackLook = true;
  }
};

const resetWorldProgress = () => {
  missionState = createInitialMissionState();
  lastTriggeredShadowMap.clear();
  syncMissionToWorld();
  camera.position.fromArray(CONFIG.scene.camera.position);
  yaw = -0.58;
  pitch = 0;
  playerFloor = 0;
  zoomLevel = 1;
  camera.fov = defaultFov;
  camera.updateProjectionMatrix();
  flashlightBattery = 100;
  setFlashlightOn(false);
};

const quitGame = () => {
  if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
  gameStarted = false;
  pauseOpen = false;
  outcomeOpen = false;
  fallbackLook = false;
  keys.clear();
  ambience.pause();
  ambience.currentTime = 0;
  resetWorldProgress();
  pauseScreen.classList.add("is-hidden");
  settingsScreen.classList.add("is-hidden");
  outcomeScreen.classList.add("is-hidden");
  startScreen.classList.remove("is-hidden");
  document.body.classList.add("menu-visible");
  flashlightStatus.hidden = true;
  setAppState("title");
};

const startGame = (fromAutostart = false) => {
  gameStarted = true;
  outcomeOpen = false;
  pauseOpen = false;
  pitch = 0;
  keys.clear();
  audio.unlock();
  ambience.volume = audioVolume;
  ambience.play().catch(() => {});

  setAppState("playing");
  document.body.classList.remove("menu-visible");
  startScreen.classList.add("is-hidden");
  outcomeScreen.classList.add("is-hidden");
  flashlightStatus.hidden = false;

  if (!fromAutostart && typeof renderer.domElement.requestPointerLock === "function") {
    try {
      const res = renderer.domElement.requestPointerLock();
      if (res && typeof res.catch === "function") {
        res.catch(() => { fallbackLook = true; });
      }
    } catch {
      fallbackLook = true;
    }
  } else {
    fallbackLook = true;
  }
};

// Account & Co-op Dialogs
const closeMenuDialog = () => menuDialog.classList.add("is-hidden");
const openMenuDialog = () => {
  dialogStatus.textContent = "";
  menuDialogTitle.textContent = "Edit operative callsign";
  menuDialogCopy.textContent = "Shown above your character in co-op sessions.";
  accountForm.hidden = false;
  menuDialog.classList.remove("is-hidden");
  accountNameInput.value = displayName;
  accountNameInput.focus();
};

const openCoopDialog = () => {
  coopOpen = true;
  keys.clear();
  coopDialog.classList.remove("is-hidden");
  coopCodeInput.focus();
};
const closeCoopDialog = () => {
  coopOpen = false;
  coopDialog.classList.add("is-hidden");
};

accountForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const nextName = accountNameInput.value.trim();
  if (!nextName) {
    dialogStatus.textContent = "Enter a callsign before saving.";
    accountNameInput.focus();
    return;
  }
  displayName = nextName;
  try { localStorage.setItem("dead-air-display-name", nextName); } catch {}
  editAccountButton.setAttribute("aria-label", `Edit account. Current display name: ${displayName}`);
  closeMenuDialog();
});

dialogCancelButton.addEventListener("click", closeMenuDialog);
coopButton.addEventListener("click", openCoopDialog);
pauseCoopButton.addEventListener("click", () => {
  pauseScreen.classList.add("is-hidden");
  pauseOpen = false;
  openCoopDialog();
});
coopCloseButton.addEventListener("click", closeCoopDialog);
coopHostButton.addEventListener("click", () => {
  const code = multiplayer.hostRoom();
  multiplayer.sendMissionSync(missionState);
  coopStatusText.textContent = `Hosting room ${code}. Share this code with teammates.`;
});
coopLeaveButton.addEventListener("click", () => multiplayer.disconnect());
coopJoinForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const code = coopCodeInput.value.trim();
  if (!multiplayer.joinRoom(code)) {
    coopStatusText.textContent = "Enter a valid 4–6 character room code.";
    return;
  }
});

enterButton.addEventListener("click", () => {
  closeMenuDialog();
  closeCoopDialog();
  startGame(false);
});
editAccountButton.addEventListener("click", openMenuDialog);
openSettingsButton.addEventListener("click", openSettings);
continueButton.addEventListener("click", resumeGame);
pauseSettingsButton.addEventListener("click", openSettings);
quitGameButton.addEventListener("click", quitGame);
outcomeRestartButton.addEventListener("click", () => {
  resetWorldProgress();
  startGame(false);
});
outcomeMenuButton.addEventListener("click", quitGame);

const applyGraphicsSettings = () => {
  const perf = graphicsSettings.performance;
  const shadersEnabled = graphicsSettings.shaders && !perf;
  const shadowsEnabled = graphicsSettings.shadows && !perf && !isSoftwareGl;
  const fogEnabled = graphicsSettings.fog && !perf;
  const grainEnabled = graphicsSettings.grain && !perf;

  world.setSurfaceShadersEnabled(shadersEnabled);
  if (renderer.shadowMap.enabled !== shadowsEnabled) {
    renderer.shadowMap.enabled = shadowsEnabled;
    flashlight.castShadow = shadowsEnabled;
    renderer.shadowMap.needsUpdate = true;
  }
  scene.fog = fogEnabled ? roomFog : null;
  grainOverlay.classList.toggle("is-disabled", !grainEnabled);
  renderer.setPixelRatio(getPixelRatio());
  renderer.setSize(innerWidth, innerHeight);

  for (const toggle of document.querySelectorAll(".setting-toggle")) {
    const setting = toggle.dataset.setting;
    const enabled = setting === "performance" ? perf : graphicsSettings[setting] && !perf;
    toggle.setAttribute("aria-pressed", String(enabled));
  }
};

for (const tab of settingsTabs) {
  tab.addEventListener("click", () => selectSettingsTab(tab));
}
for (const toggle of document.querySelectorAll(".setting-toggle")) {
  toggle.addEventListener("click", () => {
    const enabled = toggle.getAttribute("aria-pressed") !== "true";
    const setting = toggle.dataset.setting;
    if (setting === "performance") graphicsSettings.performance = enabled;
    else {
      graphicsSettings.performance = false;
      graphicsSettings[setting] = enabled;
    }
    applyGraphicsSettings();
  });
}

sensitivityInput.addEventListener("input", () => {
  mouseSensitivity = Number(sensitivityInput.value);
  sensitivityValue.value = `${mouseSensitivity.toFixed(1)}×`;
});
volumeInput.value = String(Math.round(audioVolume * 100));
volumeValue.value = `${volumeInput.value}%`;
ambience.volume = audioVolume;
volumeInput.addEventListener("input", () => {
  audioVolume = Number(volumeInput.value) / 100;
  ambience.volume = audioVolume;
  audio.setVolume(Math.min(1, audioVolume * 2.5));
  volumeValue.value = `${volumeInput.value}%`;
});
settingsCloseButton.addEventListener("click", closeSettings);
settingsDoneButton.addEventListener("click", closeSettings);

developerForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const cmd = CONFIG.developer.commands.find(
    ({ input }) => input.toLowerCase() === developerInput.value.trim().toLowerCase()
  );
  if (!cmd) {
    developerOutput.textContent = CONFIG.developer.invalidCommandMessage;
    return;
  }
  if (cmd.action === "extraLighting") extraLightingEnabled = true;
  else if (cmd.action === "normalLighting") extraLightingEnabled = false;
  else if (cmd.action === "day") {
    isDaytime = true;
    scene.background.setHex(CONFIG.scene.lighting.outside.dayBackgroundColor);
    world.moon.visible = false;
    world.stars.visible = false;
  } else if (cmd.action === "night") {
    isDaytime = false;
    scene.background.setHex(CONFIG.scene.backgroundColor);
    world.moon.visible = true;
    world.stars.visible = true;
  } else if (cmd.action === "infiniteFlash") flashlightBatteryDepleting = false;
  else if (cmd.action === "normalFlash") flashlightBatteryDepleting = true;
  else if (cmd.action === "teleportTunnel") {
    missionState = applyMissionInteraction(missionState, "hatch").state;
    syncMissionToWorld();
    playerFloor = -1;
    yaw = 0;
    pitch = 0;
    camera.position.set(-2.5, -3.6 + CONFIG.scene.player.height, 17.2);
  } else if (cmd.action === "teleportSignal") {
    playerFloor = 2;
    yaw = Math.PI;
    pitch = 0;
    camera.position.set(0.2, 6.8 + CONFIG.scene.player.height, 20.6);
  }
  developerOutput.textContent = cmd.successMessage;
  developerInput.value = "";
});

// Pointer Lock + Fallback Mouse Look
document.addEventListener("pointerlockchange", () => {
  const isLocked = document.pointerLockElement === renderer.domElement;
  if (isLocked) {
    fallbackLook = false;
    ignoreNextMouseDelta = true;
  }
  if (gameStarted && !pauseOpen && !settingsOpen && !coopOpen && !outcomeOpen) {
    document.body.classList.remove("menu-visible");
    startScreen.classList.add("is-hidden");
    flashlightStatus.hidden = false;
  }
});
document.addEventListener("pointerlockerror", () => {
  fallbackLook = true;
});
renderer.domElement.addEventListener("mousedown", () => {
  if (gameStarted && !pauseOpen && !settingsOpen && !coopOpen && !outcomeOpen) {
    dragLookActive = true;
    audio.unlock();
    if (document.pointerLockElement !== renderer.domElement && typeof renderer.domElement.requestPointerLock === "function") {
      try {
        const res = renderer.domElement.requestPointerLock();
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch {}
    }
  }
});
window.addEventListener("mouseup", () => { dragLookActive = false; });

document.addEventListener("mousemove", (event) => {
  if (!gameStarted || settingsOpen || pauseOpen || coopOpen || outcomeOpen) return;
  if (document.pointerLockElement !== renderer.domElement && !dragLookActive) return;
  if (ignoreNextMouseDelta) {
    ignoreNextMouseDelta = false;
    return;
  }
  const dx = THREE.MathUtils.clamp(event.movementX || 0, -120, 120);
  const dy = THREE.MathUtils.clamp(event.movementY || 0, -120, 120);
  yaw -= dx * 0.0022 * mouseSensitivity;
  yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  pitch = THREE.MathUtils.clamp(pitch - dy * 0.002 * mouseSensitivity, -1.35, 1.35);
});

// Keyboard Bindings
document.addEventListener("keydown", (event) => {
  if (!menuDialog.classList.contains("is-hidden")) {
    if (event.key === "Escape") { event.preventDefault(); closeMenuDialog(); }
    return;
  }
  if (coopOpen) {
    if (event.key === "Escape") { event.preventDefault(); closeCoopDialog(); }
    return;
  }
  const target = event.target;
  const isTyping = target instanceof HTMLElement && (
    target.isContentEditable || target.matches("input:not([type='range']), textarea, select")
  );
  if (settingsOpen) {
    if (controls.closeSettings.includes(event.code)) {
      event.preventDefault();
      closeSettings();
    }
    return;
  }
  if (!gameStarted && !isTyping && (event.code === "Enter" || event.code === "Space")) {
    event.preventDefault();
    startGame(false);
    return;
  }
  if (!event.repeat && !isTyping && gameStarted &&
    (controls.settings.includes(event.code) || controls.closeSettings.includes(event.code))) {
    event.preventDefault();
    if (pauseOpen) resumeGame();
    else pauseGame();
    return;
  }
  if (controls.settings.includes(event.code) && !event.repeat && !isTyping && !gameStarted) {
    event.preventDefault();
    openSettings();
    return;
  }
  if (!event.repeat && !isTyping && gameStarted && controls.flashlight.includes(event.code)) {
    setFlashlightOn(!flashlightOn, true);
  }
  if (!event.repeat && !isTyping && gameStarted && controls.interact.includes(event.code)) {
    triggerInteract();
    return;
  }
  if (!event.repeat && !isTyping && gameStarted && controls.ping.includes(event.code)) {
    const label = FLOOR_LABELS[String(playerFloor)] || "Location Ping";
    spawnPingBeacon(camera.position.x, camera.position.y, camera.position.z);
    audio.playPing();
    multiplayer.sendPing({ x: camera.position.x, y: camera.position.y, z: camera.position.z, name: displayName, label });
    showShadowAlert(`Pinged ${label}`);
    return;
  }
  if (!event.repeat && !isTyping && gameStarted && controls.zoom.includes(event.code)) {
    zoomLevel = zoomLevel >= 3 ? 1 : zoomLevel + 1;
  }

  keys.add(event.code);
  const configuredKeys = [
    ...Object.values(controls.movement).flat(),
    ...controls.crouch,
    ...controls.interact,
    ...controls.flashlight,
    ...controls.zoom,
    ...controls.ping,
  ];
  if (!isTyping && (event.code === "Space" || configuredKeys.includes(event.code))) {
    event.preventDefault();
  }
});

document.addEventListener("keyup", (event) => keys.delete(event.code));
window.addEventListener("blur", () => { keys.clear(); dragLookActive = false; });
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { keys.clear(); dragLookActive = false; }
});
window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(getPixelRatio());
});

// Boot & URL Query Handling (?autostart=1, ?room=XXXX)
(async () => {
  try {
    world.updateLightPool(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      CONFIG.scene.lighting.ceiling.intensity,
      2.5
    );
    await renderer.compileAsync(scene, camera);
    renderer.render(scene, camera);
  } catch (error) {
    console.error("Could not precompile room lighting.", error);
  } finally {
    enterButton.disabled = false;
    loadingLabel.textContent = CONFIG.intro.readyLabel;
    applyGraphicsSettings();
    afterDraw(animate);

    const params = new URLSearchParams(window.location.search);
    const joinCode = params.get("room");
    if (joinCode) {
      multiplayer.joinRoom(joinCode);
    }
    if (params.get("autostart") === "1") {
      startGame(true);
    }
  }
})();
