import test from "node:test";
import assert from "node:assert/strict";
import {
  applyMissionInteraction,
  createInitialMissionState,
  evaluateShadowTriggers,
  getFloorPosition,
  getMissionSummary,
  getZoneName,
  isLineOccludedByWalls,
  mergeMissionStates,
  overlapsWall,
  resolveFloorTransition,
  validatePeerMessage,
} from "../src/game/world-logic.js";

test("Tunnel stairwell blocks descent when hatch is closed and allows smooth descent when open", () => {
  // Hatch closed: staying at floor 0, elevation remains 0
  assert.equal(getFloorPosition(-0.5, 21.1, 0, false), 0);
  assert.equal(resolveFloorTransition(0.5, 21.1, -3.1, 21.1, 0, false), 0);

  // Hatch open: midpoint x=-0.9 on stairs (-2.6..0.8) maps halfway between -3.6 and 0 => -1.8
  assert.ok(Math.abs(getFloorPosition(-0.9, 21.1, 0, true) - -1.8) < 0.01);

  // Crossing past start (-2.6) from stair transitions floor 0 -> -1
  assert.equal(resolveFloorTransition(-2.2, 21.1, -2.7, 21.1, 0, true), -1);
  // Climbing back up past end (0.8) transitions floor -1 -> 0
  assert.equal(resolveFloorTransition(0.5, 21.1, 0.9, 21.1, -1, true), 0);
  assert.equal(getFloorPosition(-2.8, 14.0, -1, true), -3.6);
});

test("Vertical wall collision isolates B1 tunnels from 1F rooms", () => {
  const walls = [
    // 1F wall y: 0..3.4
    { size: [8, 3.4], position: [0, 1.7, 13.5], rotationY: 0 },
    // B1 tunnel wall y: -3.6..-0.6
    { size: [4, 3.0], position: [-1.3, -2.1, 10.3], rotationY: Math.PI / 2 },
  ];

  // Player in B1 spine walking under 1F wall at z=13.5 should NOT collide with 1F wall
  assert.equal(overlapsWall(-2.5, 13.5, -3.6, -1.98, 0.42, walls), false);
  // Player on 1F walking above B1 wall at x=-1.3, z=10.3 should NOT collide with B1 wall
  assert.equal(overlapsWall(-1.3, 10.3, 0, 1.62, 0.42, walls), false);
  // Player in B1 hitting B1 wall at x=-1.3, z=10.3 MUST collide
  assert.equal(overlapsWall(-1.3, 10.3, -3.6, -1.98, 0.42, walls), true);
});

test("Dynamic shadow-based sound triggers detect dark anomalies, obey wall occlusion, and respect cooldowns", () => {
  const anomalies = [
    {
      id: "shadow-tunnel-conduit",
      zone: "Tunnel / Conduit Junction",
      label: "Metallic scrape inside Conduit Junction",
      x: 2.5,
      y: -2.6,
      z: 6.8,
      floorLevel: -1,
      triggerRadius: 3.8,
      soundType: "scrape",
    },
  ];
  const darkLights = [];
  const lastTriggered = new Map();

  // Player at (-0.5, -2.0, 6.8) looking East (+X, yaw = -Math.PI/2) with flashlight ON
  const resHit = evaluateShadowTriggers({
    playerPos: { x: -0.5, y: -2.0, z: 6.8 },
    yaw: -Math.PI / 2,
    pitch: 0,
    floorLevel: -1,
    flashlightOn: true,
    flashlightBattery: 80,
    lightSources: darkLights,
    collisionWalls: [],
    shadowAnomalies: anomalies,
    lastTriggeredMap: lastTriggered,
    nowMs: 10000,
  });

  assert.ok(resHit.triggeredEvent, "Expected flashlight beam into shadowed conduit to trigger sound");
  assert.equal(resHit.triggeredEvent.soundType, "shadow_breach");
  assert.ok(Math.abs(resHit.triggeredEvent.pan) < 0.15, "Target straight ahead should pan near center");

  // Cooldown prevents immediate re-trigger
  lastTriggered.set("shadow-tunnel-conduit", 10000);
  const resCooldown = evaluateShadowTriggers({
    playerPos: { x: -0.5, y: -2.0, z: 6.8 },
    yaw: -Math.PI / 2,
    pitch: 0,
    floorLevel: -1,
    flashlightOn: true,
    flashlightBattery: 80,
    lightSources: darkLights,
    collisionWalls: [],
    shadowAnomalies: anomalies,
    lastTriggeredMap: lastTriggered,
    nowMs: 12000,
  });
  assert.equal(resCooldown.triggeredEvent, null);

  // Wall between player and anomaly blocks trigger even after cooldown expires
  const blockingWall = [{ size: [4, 3.0], position: [1.0, -2.1, 6.8], rotationY: Math.PI / 2 }];
  assert.equal(isLineOccludedByWalls(-0.5, -2.0, 6.8, 2.5, -2.6, 6.8, blockingWall), true);
  const resOccluded = evaluateShadowTriggers({
    playerPos: { x: -0.5, y: -2.0, z: 6.8 },
    yaw: -Math.PI / 2,
    pitch: 0,
    floorLevel: -1,
    flashlightOn: true,
    flashlightBattery: 80,
    lightSources: darkLights,
    collisionWalls: blockingWall,
    shadowAnomalies: anomalies,
    lastTriggeredMap: lastTriggered,
    nowMs: 25000,
  });
  assert.equal(resOccluded.triggeredEvent, null);
});

test("Co-op mission progression, state merging, and peer validation work cleanly", () => {
  let m = createInitialMissionState();
  // Cannot jump straight to 3F signal console before tunnel breakers/valves & 2F archive relay
  assert.equal(applyMissionInteraction(m, "signal-console").changed, false);

  m = applyMissionInteraction(m, "hatch").state;
  m = applyMissionInteraction(m, "breaker-pump").state;
  m = applyMissionInteraction(m, "breaker-conduit").state;
  m = applyMissionInteraction(m, "breaker-cistern").state;
  m = applyMissionInteraction(m, "valve-coolant").state;
  m = applyMissionInteraction(m, "valve-pressure").state;
  assert.equal(getMissionSummary(m).tunnelsReady, true);

  m = applyMissionInteraction(m, "archive-relay").state;
  assert.equal(getMissionSummary(m).consoleUnlocked, true);

  m = applyMissionInteraction(m, "signal-console").state;
  assert.equal(m.broadcastRestored, true);

  // Merging partial states preserves progress monotonically
  const peerA = applyMissionInteraction(createInitialMissionState(), "breaker-pump").state;
  const peerB = applyMissionInteraction(createInitialMissionState(), "valve-pressure").state;
  const merged = mergeMissionStates(peerA, peerB);
  assert.equal(merged.breakers["breaker-pump"], true);
  assert.equal(merged.valves["valve-pressure"], true);

  // Peer message validation rejects malformed coordinates and clamps valid ones
  assert.equal(validatePeerMessage({ type: "player_state", id: "p1", x: "bad", y: 1, z: 1 }), null);
  const clean = validatePeerMessage({
    type: "player_state",
    id: "p2",
    name: "  Alex  ",
    x: 99,
    y: -3.6,
    z: 14,
    yaw: 1.2,
    pitch: 0.1,
    crouch: false,
    flashlightOn: true,
    floorLevel: -1,
  });
  assert.equal(clean.name, "Alex");
  assert.equal(clean.x, 20);
  assert.equal(getZoneName(2.2, 13.8, -1), "B1 — Pump Vault");
});
