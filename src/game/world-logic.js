const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const STAIRWAYS = [
  // Underground Maintenance Tunnels (-1, y=-3.6) <-> 1F Engineering (0, y=0)
  {
    id: "tunnel-stairs",
    lowerFloor: -1,
    lowerY: -3.6,
    upperY: 0,
    axis: "x",
    start: -2.6,
    end: 0.8,
    minX: -2.6,
    maxX: 0.8,
    minZ: 20.45,
    maxZ: 21.75,
    requiresHatchOpen: true,
  },
  // 1F Engineering (0, y=0) <-> 2F Production/Archive (1, y=3.4)
  {
    id: "lower-stairs",
    lowerFloor: 0,
    lowerY: 0,
    upperY: 3.4,
    axis: "x",
    start: -3.3,
    end: 1.3,
    minX: -3.3,
    maxX: 1.3,
    minZ: 17.725,
    maxZ: 19.275,
    requiresHatchOpen: false,
  },
  // 2F Hallway (1, y=3.4) <-> 3F Control (2, y=6.8)
  {
    id: "upper-stairs",
    lowerFloor: 1,
    lowerY: 3.4,
    upperY: 6.8,
    axis: "z",
    start: 16.95,
    end: 20.05,
    minX: 2.025,
    maxX: 3.275,
    minZ: 16.95,
    maxZ: 20.05,
    requiresHatchOpen: false,
  },
];

export const BASE_FLOOR_ELEVATIONS = {
  "-1": -3.6,
  "0": 0,
  "1": 3.4,
  "2": 6.8,
};

export const FLOOR_LABELS = {
  "-1": "B1 — MAINTENANCE TUNNELS",
  "0": "1F — BROADCAST & ENGINEERING",
  "1": "2F — PRODUCTION & ARCHIVE",
  "2": "3F — NEWS, CONTROL & SIGNAL",
};

export function getFloorBaseY(floorLevel) {
  return BASE_FLOOR_ELEVATIONS[String(floorLevel)] ?? 0;
}

export function getFloorPosition(x, z, floorLevel, hatchOpen = false) {
  for (const stair of STAIRWAYS) {
    if (stair.requiresHatchOpen && !hatchOpen && floorLevel === 0) continue;
    const coord = stair.axis === "x" ? x : z;
    if (
      floorLevel >= stair.lowerFloor &&
      floorLevel <= stair.lowerFloor + 1 &&
      coord >= stair.start &&
      coord <= stair.end &&
      x >= stair.minX &&
      x <= stair.maxX &&
      z >= stair.minZ &&
      z <= stair.maxZ
    ) {
      const t = (coord - stair.start) / (stair.end - stair.start);
      return stair.lowerY + t * (stair.upperY - stair.lowerY);
    }
  }
  return getFloorBaseY(floorLevel);
}

export function resolveFloorTransition(prevX, prevZ, nextX, nextZ, currentFloor, hatchOpen = false) {
  for (const stair of STAIRWAYS) {
    if (stair.requiresHatchOpen && !hatchOpen) continue;
    const acrossPrev = stair.axis === "x" ? prevZ : prevX;
    const minAcross = stair.axis === "x" ? stair.minZ : stair.minX;
    const maxAcross = stair.axis === "x" ? stair.maxZ : stair.maxX;
    if (acrossPrev < minAcross || acrossPrev > maxAcross) continue;

    const currentCoord = stair.axis === "x" ? prevX : prevZ;
    const nextCoord = stair.axis === "x" ? nextX : nextZ;

    if (
      currentFloor === stair.lowerFloor &&
      currentCoord >= stair.start &&
      currentCoord <= stair.end &&
      nextCoord > stair.end
    ) {
      return stair.lowerFloor + 1;
    }
    if (
      currentFloor === stair.lowerFloor + 1 &&
      currentCoord >= stair.start &&
      currentCoord <= stair.end &&
      nextCoord < stair.start
    ) {
      return stair.lowerFloor;
    }
  }
  return currentFloor;
}

export function overlapsWall(x, z, playerBottom, playerTop, playerRadius, collisionWalls, wallThickness = 0.2) {
  for (const wall of collisionWalls) {
    const [width, height] = wall.size;
    const [wallX, wallY, wallZ] = wall.position;
    const wallBottom = wallY - height / 2;
    const wallTop = wallY + height / 2;
    if (wallBottom >= playerTop || wallTop <= playerBottom) continue;

    const deltaX = x - wallX;
    const deltaZ = z - wallZ;
    const cosine = Math.cos(wall.rotationY || 0);
    const sine = Math.sin(wall.rotationY || 0);
    const localX = deltaX * cosine - deltaZ * sine;
    const localZ = deltaX * sine + deltaZ * cosine;
    const nearestX = clamp(localX, -width / 2, width / 2);
    const nearestZ = clamp(localZ, -wallThickness / 2, wallThickness / 2);
    if ((localX - nearestX) ** 2 + (localZ - nearestZ) ** 2 < playerRadius ** 2) {
      return true;
    }
  }
  return false;
}

export function overlapsEquipment(x, z, playerBottom, playerTop, playerRadius, equipmentBounds) {
  for (const bounds of equipmentBounds) {
    if (bounds.minY >= playerTop || bounds.maxY <= playerBottom) continue;
    const nearestX = clamp(x, bounds.minX, bounds.maxX);
    const nearestZ = clamp(z, bounds.minZ, bounds.maxZ);
    if ((x - nearestX) ** 2 + (z - nearestZ) ** 2 < playerRadius ** 2) {
      return true;
    }
  }
  return false;
}

export function segmentIntersectsSegment2D(ax, az, bx, bz, cx, cz, dx, dz) {
  const rdx = bx - ax;
  const rdz = bz - az;
  const sdx = dx - cx;
  const sdz = dz - cz;
  const denom = rdx * sdz - rdz * sdx;
  if (Math.abs(denom) < 1e-6) return false;
  const qpx = cx - ax;
  const qpz = cz - az;
  const t = (qpx * sdz - qpz * sdx) / denom;
  const u = (qpx * rdz - qpz * rdx) / denom;
  return t > 0.02 && t < 0.98 && u >= 0 && u <= 1;
}

export function isLineOccludedByWalls(ax, ay, az, bx, by, bz, collisionWalls) {
  const minY = Math.min(ay, by);
  const maxY = Math.max(ay, by);
  for (const wall of collisionWalls) {
    const [width, height] = wall.size;
    const [wx, wy, wz] = wall.position;
    const wallBottom = wy - height / 2;
    const wallTop = wy + height / 2;
    if (wallTop < minY || wallBottom > maxY) continue;

    const halfW = width / 2;
    const cos = Math.cos(wall.rotationY || 0);
    const sin = Math.sin(wall.rotationY || 0);
    // Wall local X axis points along (cos, -sin) in world (x, z)
    const cx = wx - halfW * cos;
    const cz = wz + halfW * sin;
    const dx = wx + halfW * cos;
    const dz = wz - halfW * sin;
    if (segmentIntersectsSegment2D(ax, az, bx, bz, cx, cz, dx, dz)) {
      return true;
    }
  }
  return false;
}

export function computePointIllumination(px, py, pz, lightSources, collisionWalls) {
  let illum = 0;
  for (const light of lightSources) {
    if (!light.active) continue;
    const dy = Math.abs(py - light.y);
    if (dy > 3.6) continue;
    const dx = px - light.x;
    const dz = pz - light.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const maxDist = light.distance || 8;
    if (distSq > maxDist * maxDist) continue;
    if (isLineOccludedByWalls(px, py, pz, light.x, light.y, light.z, collisionWalls)) continue;
    const dist = Math.sqrt(distSq);
    const falloff = Math.max(0, 1 - dist / maxDist);
    illum += falloff * falloff * (light.weight ?? 0.65);
  }
  return clamp(illum, 0, 1);
}

/**
 * Pure dynamic shadow-based sound trigger evaluator.
 * Detects when the player stands in shadow or sweeps their flashlight cone across a dark anomaly.
 */
export function evaluateShadowTriggers({
  playerPos,
  yaw,
  pitch,
  floorLevel,
  flashlightOn,
  flashlightBattery,
  lightSources,
  collisionWalls,
  shadowAnomalies,
  lastTriggeredMap,
  nowMs,
  cooldownMs = 7500,
}) {
  const playerAmbient = computePointIllumination(
    playerPos.x,
    playerPos.y,
    playerPos.z,
    lightSources,
    collisionWalls
  );
  const flashlightBounce = flashlightOn && flashlightBattery > 0 ? 0.34 : 0;
  const playerDarkness = clamp(1 - (playerAmbient + flashlightBounce), 0, 1);

  // Camera forward vector matching Three.js YXZ Euler (yaw around Y, pitch around X)
  const cosPitch = Math.cos(pitch);
  const lookX = -Math.sin(yaw) * cosPitch;
  const lookY = Math.sin(pitch);
  const lookZ = -Math.cos(yaw) * cosPitch;

  let triggeredEvent = null;
  let maxAnomalyTension = 0;

  for (const anomaly of shadowAnomalies) {
    if (Math.abs(anomaly.floorLevel - floorLevel) > 0 && !(floorLevel === -1 && anomaly.floorLevel === -1)) {
      continue;
    }
    const vx = anomaly.x - playerPos.x;
    const vy = anomaly.y - playerPos.y;
    const vz = anomaly.z - playerPos.z;
    const dist = Math.hypot(vx, vy, vz);
    if (dist > 14 || dist < 0.2) continue;

    const occluded = isLineOccludedByWalls(
      playerPos.x,
      playerPos.y,
      playerPos.z,
      anomaly.x,
      anomaly.y,
      anomaly.z,
      collisionWalls
    );
    if (occluded) continue;

    const invDist = 1 / dist;
    const dotForward = (vx * lookX + vy * lookY + vz * lookZ) * invDist;
    const anomalyAmbient = computePointIllumination(
      anomaly.x,
      anomaly.y,
      anomaly.z,
      lightSources,
      collisionWalls
    );
    const inDeepShadow = anomalyAmbient < 0.45;
    const beamHit = flashlightOn && flashlightBattery > 0 && dotForward > 0.91 && dist < 12;
    const darknessCreep = dist <= anomaly.triggerRadius && playerDarkness > 0.42;

    if (inDeepShadow && (beamHit || darknessCreep)) {
      const proximityTension = clamp(1 - dist / 12, 0.25, 1);
      maxAnomalyTension = Math.max(maxAnomalyTension, proximityTension);

      const lastTime = lastTriggeredMap.get(anomaly.id) ?? -Infinity;
      if (nowMs - lastTime >= cooldownMs) {
        // Stereo pan (-1 left .. +1 right) using camera right vector (cos(yaw), 0, -sin(yaw))
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);
        const pan = clamp((vx * rightX + vz * rightZ) * invDist, -0.92, 0.92);

        triggeredEvent = {
          id: anomaly.id,
          zone: anomaly.zone,
          label: anomaly.label,
          soundType: beamHit ? "shadow_breach" : anomaly.soundType,
          pan,
          distance: dist,
          intensity: clamp(beamHit ? 0.95 : proximityTension, 0.35, 1),
          beamHit,
        };
        break;
      }
    }
  }

  const shadowTension = Math.round(
    clamp(playerDarkness * 65 + maxAnomalyTension * 35, 0, 100)
  );

  return {
    playerDarkness,
    shadowTension,
    triggeredEvent,
  };
}

export function createInitialMissionState() {
  return {
    hatchOpen: false,
    breakers: {
      "breaker-pump": false,
      "breaker-conduit": false,
      "breaker-cistern": false,
    },
    valves: {
      "valve-coolant": false,
      "valve-pressure": false,
    },
    archiveRelay: false,
    broadcastRestored: false,
  };
}

export function getMissionSummary(mission) {
  const breakersOn = Object.values(mission.breakers).filter(Boolean).length;
  const totalBreakers = Object.keys(mission.breakers).length;
  const valvesOn = Object.values(mission.valves).filter(Boolean).length;
  const totalValves = Object.keys(mission.valves).length;
  const tunnelsReady = breakersOn === totalBreakers && valvesOn === totalValves;
  const consoleUnlocked = tunnelsReady && mission.archiveRelay;

  let currentStep = "Open the maintenance hatch in 1F Engineering [E]";
  if (mission.broadcastRestored) {
    currentStep = "88.4 FM transmission restored — Signal Live";
  } else if (consoleUnlocked) {
    currentStep = "Activate the 3F Signal Control Broadcast Console [E]";
  } else if (tunnelsReady) {
    currentStep = "Reset the 2F Archive Relay Switch [E]";
  } else if (mission.hatchOpen) {
    currentStep = `Sub-tunnels: Breakers ${breakersOn}/${totalBreakers}, Valves ${valvesOn}/${totalValves}`;
  }

  return {
    breakersOn,
    totalBreakers,
    valvesOn,
    totalValves,
    tunnelsReady,
    consoleUnlocked,
    currentStep,
  };
}

export function applyMissionInteraction(mission, targetId) {
  const next = {
    ...mission,
    breakers: { ...mission.breakers },
    valves: { ...mission.valves },
  };

  if (targetId === "hatch") {
    if (!next.hatchOpen) {
      next.hatchOpen = true;
      return { changed: true, state: next, message: "Maintenance hatch unlatched. Stairs open to B1 Tunnels." };
    }
    return { changed: false, state: next, message: "Maintenance hatch is already open." };
  }

  if (targetId in next.breakers) {
    if (!next.breakers[targetId]) {
      next.breakers[targetId] = true;
      return { changed: true, state: next, message: "Subterranean breaker engaged." };
    }
    return { changed: false, state: next, message: "Breaker already engaged." };
  }

  if (targetId in next.valves) {
    if (!next.valves[targetId]) {
      next.valves[targetId] = true;
      return { changed: true, state: next, message: "Steam pressure valve sealed." };
    }
    return { changed: false, state: next, message: "Valve already sealed." };
  }

  if (targetId === "archive-relay") {
    const summary = getMissionSummary(next);
    if (!summary.tunnelsReady) {
      return {
        changed: false,
        state: next,
        message: `Tunnel power unstable (${summary.breakersOn}/3 breakers, ${summary.valvesOn}/2 valves).`,
      };
    }
    if (!next.archiveRelay) {
      next.archiveRelay = true;
      return { changed: true, state: next, message: "2F Archive Relay locked. Head to 3F Signal Control." };
    }
    return { changed: false, state: next, message: "Archive Relay already active." };
  }

  if (targetId === "signal-console") {
    const summary = getMissionSummary(next);
    if (!summary.consoleUnlocked) {
      return {
        changed: false,
        state: next,
        message: "Signal blocked: restore B1 tunnel breakers/valves and 2F Archive Relay first.",
      };
    }
    if (!next.broadcastRestored) {
      next.broadcastRestored = true;
      return { changed: true, state: next, message: "88.4 FM Carrier Online — Dead Air cleared!" };
    }
    return { changed: false, state: next, message: "88.4 FM Carrier already broadcasting." };
  }

  return { changed: false, state: next, message: "" };
}

export function mergeMissionStates(localState, incomingState) {
  if (!incomingState || typeof incomingState !== "object") return localState;
  const merged = {
    hatchOpen: Boolean(localState.hatchOpen || incomingState.hatchOpen),
    breakers: { ...localState.breakers },
    valves: { ...localState.valves },
    archiveRelay: Boolean(localState.archiveRelay || incomingState.archiveRelay),
    broadcastRestored: Boolean(localState.broadcastRestored || incomingState.broadcastRestored),
  };
  if (incomingState.breakers) {
    for (const key of Object.keys(merged.breakers)) {
      merged.breakers[key] = Boolean(merged.breakers[key] || incomingState.breakers[key]);
    }
  }
  if (incomingState.valves) {
    for (const key of Object.keys(merged.valves)) {
      merged.valves[key] = Boolean(merged.valves[key] || incomingState.valves[key]);
    }
  }
  return merged;
}

export function validatePeerMessage(raw) {
  if (!raw || typeof raw !== "object" || typeof raw.type !== "string") return null;
  if (raw.type === "player_state") {
    const { id, name, x, y, z, yaw, pitch, crouch, flashlightOn, floorLevel } = raw;
    if (
      typeof id !== "string" ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z)
    ) {
      return null;
    }
    return {
      type: "player_state",
      id: id.slice(0, 32),
      name: typeof name === "string" && name.trim() ? name.trim().slice(0, 24) : "Operative",
      x: clamp(x, -20, 20),
      y: clamp(y, -10, 20),
      z: clamp(z, -20, 40),
      yaw: Number.isFinite(yaw) ? yaw : 0,
      pitch: Number.isFinite(pitch) ? clamp(pitch, -1.5, 1.5) : 0,
      crouch: Boolean(crouch),
      flashlightOn: Boolean(flashlightOn),
      floorLevel: Number.isInteger(floorLevel) ? floorLevel : 0,
    };
  }
  if (raw.type === "mission_sync" && raw.mission) {
    return { type: "mission_sync", mission: raw.mission };
  }
  if (raw.type === "ping" && Number.isFinite(raw.x) && Number.isFinite(raw.y) && Number.isFinite(raw.z)) {
    return {
      type: "ping",
      id: typeof raw.id === "string" ? raw.id.slice(0, 32) : "peer",
      name: typeof raw.name === "string" ? raw.name.slice(0, 24) : "Operative",
      x: raw.x,
      y: raw.y,
      z: raw.z,
      label: typeof raw.label === "string" ? raw.label.slice(0, 48) : "Teammate Ping",
    };
  }
  return null;
}

export function getZoneName(x, z, floorLevel) {
  if (floorLevel === -1) {
    if (z < 2.2) return "B1 — Foundation Cistern";
    if (z < 9.5 && x > -1.3) return "B1 — Conduit Junction";
    if (z >= 11.5 && z <= 16.0 && x > -1.3) return "B1 — Pump Vault";
    return "B1 — Maintenance Spine";
  }
  if (floorLevel === 0) {
    if (z < 4.5) return "1F — Broadcast Studio";
    if (z < 13.5) return "1F — Transmitter Hall";
    return "1F — Engineering 01";
  }
  if (floorLevel === 1) {
    if (z < 16.6) return "2F — Production 02";
    if (z > 20.4) return "2F — Archive 02";
    return "2F — Upper Landing";
  }
  if (z < 16.5) return "3F — News 03";
  if (z < 19.8) return "3F — Control 03";
  return "3F — Signal 03";
}
