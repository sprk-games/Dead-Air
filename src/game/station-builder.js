import {
  createBreakerPanel,
  createRoomModels,
  createSteamValve,
} from "./room-models.js";

export function buildStationScene(THREE, renderer, scene, CONFIG, outdoorLayer, isSoftwareGl = false) {
  const wallThickness = 0.2;
  const stationFloorHeight = CONFIG.scene.floorHeight;
  const tunnelY = CONFIG.scene.tunnelFloorY;
  const collisionWalls = [];
  const equipmentCollisionBounds = [];
  const ceilingLights = [];
  const ceilingLightNodes = [];
  const emergencyLights = [];
  const lightSources = []; // Pure data descriptors for shadow evaluation & dynamic light pooling
  const interactables = []; // { id, label, prompt, x, y, z, floorLevel, radius, onUpdate }
  const shadowEntityMeshes = new Map();

  const loader = new THREE.TextureLoader();
  const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy?.() || 4, 8);

  const loadTexture = (path, repeatX, repeatY, isColor = true) => {
    const texture = loader.load(path, undefined, undefined, (error) => {
      console.error(`Texture failed to load: ${path}`, error);
    });
    if (isColor) texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(repeatX, repeatY);
    if (isSoftwareGl) {
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      texture.anisotropy = 1;
    } else {
      texture.anisotropy = maxAniso;
    }
    return texture;
  };

  const createCeilingBumpMap = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) return null;
    const image = context.createImageData(canvas.width, canvas.height);
    for (let y = 0; y < canvas.height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const index = (y * canvas.width + x) * 4;
        const hash = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
        const grain = (hash - Math.floor(hash) - 0.5) * 34;
        const cloud = Math.sin(x * 0.12 + Math.sin(y * 0.08) * 3) * 6;
        const value = 128 + grain + cloud;
        image.data[index] = value;
        image.data[index + 1] = value;
        image.data[index + 2] = value;
        image.data[index + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(8, 9);
    return texture;
  };

  let surfaceShadersEnabled = !isSoftwareGl;
  const surfaceShaderMaterials = new Set();
  const addSurfaceGrain = (material, colorVariation = 0, woodGrain = false) => {
    surfaceShaderMaterials.add(material);
    if (isSoftwareGl) return material;
    material.onBeforeCompile = (shader) => {
      if (!surfaceShadersEnabled) return;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSurfaceWorldPosition;")
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvSurfaceWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;"
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSurfaceWorldPosition;")
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          ${colorVariation > 0 ? `
          float plasterCloud = sin(vSurfaceWorldPosition.x * 2.1 + sin(vSurfaceWorldPosition.z * 1.7) * 1.2)
            * cos(vSurfaceWorldPosition.z * 2.4 + vSurfaceWorldPosition.x * 1.1);
          float plasterSpeckle = fract(sin(dot(floor(vSurfaceWorldPosition * 36.0), vec3(127.1, 311.7, 74.7))) * 43758.5453);
          diffuseColor.rgb *= 1.0 + plasterCloud * ${colorVariation.toFixed(3)}
            + (plasterSpeckle - 0.5) * ${(colorVariation * 0.58).toFixed(3)};` : ""}
          ${woodGrain ? `
          float woodWave = sin(vSurfaceWorldPosition.x * 31.0
            + sin(vSurfaceWorldPosition.z * 2.7 + vSurfaceWorldPosition.y) * 1.8);
          float woodFiber = smoothstep(0.82, 0.99, woodWave);
          diffuseColor.rgb *= 1.0 - woodFiber * 0.045;` : ""}`
        )
        .replace(
          "#include <roughnessmap_fragment>",
          `#include <roughnessmap_fragment>
          float surfaceGrain = fract(sin(dot(floor(vSurfaceWorldPosition * 48.0), vec3(127.1, 311.7, 74.7))) * 43758.5453);
          roughnessFactor = clamp(roughnessFactor + (surfaceGrain - 0.5) * 0.065
            ${woodGrain ? " + woodFiber * 0.08" : ""}, 0.04, 1.0);`
        );
    };
    material.customProgramCacheKey = () => `surface-grain-${colorVariation}-${woodGrain}-${surfaceShadersEnabled}`;
    material.needsUpdate = true;
    return material;
  };

  // Load PBR Textures
  const floorTexture = loadTexture(CONFIG.textures.floor.color, ...CONFIG.textures.floor.repeat, true);
  const floorNormal = loadTexture(CONFIG.textures.floor.normal, ...CONFIG.textures.floor.repeat, false);
  const floorRoughness = loadTexture(CONFIG.textures.floor.roughness, ...CONFIG.textures.floor.repeat, false);

  const wallTexture = loadTexture(CONFIG.textures.wall.color, ...CONFIG.textures.wall.repeat, true);
  const wallNormal = loadTexture(CONFIG.textures.wall.normal, ...CONFIG.textures.wall.repeat, false);
  const wallRoughness = loadTexture(CONFIG.textures.wall.roughness, ...CONFIG.textures.wall.repeat, false);

  const woodTexture = loadTexture(CONFIG.textures.wood.color, ...CONFIG.textures.wood.repeat, true);
  const woodNormal = loadTexture(CONFIG.textures.wood.normal, ...CONFIG.textures.wood.repeat, false);
  const woodRoughness = loadTexture(CONFIG.textures.wood.roughness, ...CONFIG.textures.wood.repeat, false);

  const steelTexture = loadTexture(CONFIG.textures.steel.color, ...CONFIG.textures.steel.repeat, true);
  const steelNormal = loadTexture(CONFIG.textures.steel.normal, ...CONFIG.textures.steel.repeat, false);
  const steelMetallic = loadTexture(CONFIG.textures.steel.metallic, ...CONFIG.textures.steel.repeat, false);
  const steelRoughness = loadTexture(CONFIG.textures.steel.roughness, ...CONFIG.textures.steel.repeat, false);

  const stoneFloorTex = loadTexture(CONFIG.textures.stoneFloor.color, ...CONFIG.textures.stoneFloor.repeat, true);
  const stoneFloorNormal = loadTexture(CONFIG.textures.stoneFloor.normal, ...CONFIG.textures.stoneFloor.repeat, false);
  const stoneFloorRough = loadTexture(CONFIG.textures.stoneFloor.roughness, ...CONFIG.textures.stoneFloor.repeat, false);

  const stoneBrickAO = loadTexture(CONFIG.textures.stoneBrick.ao, ...CONFIG.textures.stoneBrick.repeat, false);
  const stoneBrickBump = loadTexture(CONFIG.textures.stoneBrick.bump, ...CONFIG.textures.stoneBrick.repeat, false);

  const fabricTex = loadTexture(CONFIG.textures.fabric.color, ...CONFIG.textures.fabric.repeat, true);
  const fabricNormal = loadTexture(CONFIG.textures.fabric.normal, ...CONFIG.textures.fabric.repeat, false);

  // Materials
  const floorMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
    map: floorTexture,
    normalMap: floorNormal,
    roughnessMap: floorRoughness,
    roughness: 0.76,
    color: 0x9b8060,
  }));

  const ceilingMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
    color: 0x81796a,
    roughness: 0.96,
    bumpMap: createCeilingBumpMap(),
    bumpScale: 0.022,
    side: THREE.DoubleSide,
  }), 0.11);

  const wallMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
    map: wallTexture,
    normalMap: wallNormal,
    roughnessMap: wallRoughness,
    color: 0x786b68,
    roughness: 0.88,
    side: THREE.DoubleSide,
  }));

  const wainscotMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
    map: woodTexture,
    normalMap: woodNormal,
    roughnessMap: woodRoughness,
    color: 0x9a7750,
    roughness: 0.88,
    side: THREE.DoubleSide,
  }));

  const tunnelFloorMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
    map: stoneFloorTex,
    normalMap: stoneFloorNormal,
    roughnessMap: stoneFloorRough,
    color: 0x868c90,
    roughness: 0.84,
    metalness: 0.08,
  }), 0.08);

  const tunnelWallMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
    color: 0x767a7e,
    map: stoneBrickAO,
    bumpMap: stoneBrickBump,
    bumpScale: 0.045,
    roughness: 0.9,
    side: THREE.DoubleSide,
  }), 0.12);

  const tunnelCeilingMaterial = new THREE.MeshStandardMaterial({
    color: 0x292c30,
    roughness: 0.94,
    side: THREE.DoubleSide,
  });

  const acousticFabricMaterial = new THREE.MeshStandardMaterial({
    map: fabricTex,
    normalMap: fabricNormal,
    color: 0x5c3632,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });

  const ceilingTrimMaterial = new THREE.MeshStandardMaterial({ color: 0x51483b, roughness: 0.72, metalness: 0.08 });
  const trimMaterial = new THREE.MeshStandardMaterial({ color: 0x493522, roughness: 0.8 });

  const addFloorSection = (width, depth, x, y, z, material) => {
    const section = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
    section.rotation.x = -Math.PI / 2;
    section.position.set(x, y, z);
    section.receiveShadow = true;
    scene.add(section);
    return section;
  };
  const addCeilingSection = (width, depth, x, y, z, material) => {
    const section = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
    section.rotation.x = Math.PI / 2;
    section.position.set(x, y, z);
    section.receiveShadow = true;
    scene.add(section);
    return section;
  };
  const addWall = (width, height, x, y, z, rotationY = 0, material = wallMaterial, registerCollision = true) => {
    const wall = new THREE.Mesh(
      new THREE.BoxGeometry(width, height, wallThickness),
      material
    );
    wall.position.set(x, y, z);
    wall.rotation.y = rotationY;
    wall.receiveShadow = true;
    scene.add(wall);
    if (registerCollision) {
      collisionWalls.push({
        size: [width, height],
        position: [x, y, z],
        rotationY,
      });
    }
    return wall;
  };
  const addWainscot = (width, x, z, rotationY, floorY = 0) => {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.05), wainscotMaterial);
    panel.position.set(x, floorY + 0.57, z);
    panel.rotation.y = rotationY;
    panel.receiveShadow = true;
    scene.add(panel);
  };
  const addEquipmentCollider = (object) => {
    object.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(object);
    if (bounds.isEmpty()) return;
    equipmentCollisionBounds.push({
      minX: bounds.min.x,
      maxX: bounds.max.x,
      minY: bounds.min.y,
      maxY: bounds.max.y,
      minZ: bounds.min.z,
      maxZ: bounds.max.z,
    });
  };

  // --- Ceiling Fixtures (1F, 2F, 3F) ---
  const ceilingLightConfig = CONFIG.scene.lighting.ceiling;
  const ceilingFixtureMaterial = new THREE.MeshStandardMaterial({
    color: 0xf2e5ca,
    emissive: 0xffdca8,
    emissiveIntensity: ceilingLightConfig.fixtureEmissiveIntensity,
    roughness: 0.38,
    metalness: 0.04,
  });
  const ceilingHousingMaterial = new THREE.MeshStandardMaterial({ color: 0x48433a, roughness: 0.64, metalness: 0.38 });
  const ceilingReflectorMaterial = new THREE.MeshStandardMaterial({ color: 0x777162, roughness: 0.32, metalness: 0.7 });
  const ceilingCavityMaterial = new THREE.MeshStandardMaterial({ color: 0x171719, roughness: 0.78, metalness: 0.12 });

  for (const [x, z, floorY = 0] of CONFIG.scene.room.ceilingLights) {
    const fixture = new THREE.Group();
    fixture.position.set(x, 0, z);
    scene.add(fixture);

    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.11, 0.42), ceilingHousingMaterial);
    housing.position.y = floorY + 3.325;
    housing.receiveShadow = true;
    fixture.add(housing);

    const cavity = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.018, 0.3), ceilingCavityMaterial);
    cavity.position.y = floorY + 3.264;
    fixture.add(cavity);

    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.024, 0.22), ceilingFixtureMaterial);
    lens.position.y = floorY + 3.242;
    fixture.add(lens);

    for (const side of [-1, 1]) {
      const longReflector = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.025, 0.045), ceilingReflectorMaterial);
      longReflector.position.set(0, floorY + 3.264, side * 0.184);
      fixture.add(longReflector);

      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.84, 12), ceilingFixtureMaterial);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(0, floorY + 3.232, side * 0.065);
      fixture.add(tube);
    }

    const lightData = {
      id: `ceil-${x}-${z}-${floorY}`,
      x,
      y: floorY + 3.03,
      z,
      floorLevel: Math.round(floorY / stationFloorHeight),
      distance: ceilingLightConfig.distance,
      weight: 0.52,
      active: true,
      isTunnel: false,
    };
    ceilingLightNodes.push(lightData);
    lightSources.push(lightData);
  }

  // Fast Light Pool: only 4 pooled PointLights active in scene shader at once (2 on software GL)
  const poolSize = isSoftwareGl ? 2 : 4;
  for (let i = 0; i < poolSize; i++) {
    const pLight = new THREE.PointLight(
      ceilingLightConfig.color,
      ceilingLightConfig.intensity,
      ceilingLightConfig.distance,
      ceilingLightConfig.decay
    );
    pLight.castShadow = false;
    scene.add(pLight);
    ceilingLights.push(pLight);
  }

  // --- 1F Broadcast Room + Break Room + Transmitter Hall ---
  addFloorSection(8, 9, 0, 0, 0, floorMaterial);
  addCeilingSection(8, 9, 0, 3.4, 0, ceilingMaterial);
  addFloorSection(8, 9, 0, 0, 9, floorMaterial);
  addCeilingSection(8, 9, 0, 3.4, 9, ceilingMaterial);

  for (const wall of CONFIG.scene.room.walls) {
    addWall(...wall.size, ...wall.position, wall.rotationY);
  }
  for (const wainscot of CONFIG.scene.room.wainscots) {
    addWainscot(wainscot.width, wainscot.x, wainscot.z, wainscot.rotationY);
  }
  addWall(9, 3.4, 4, 1.7, 9, -Math.PI / 2);
  addWall(8, 3.4, 0, 1.7, 13.5);
  addWainscot(9, 3.86, 9, -Math.PI / 2);
  addWainscot(8, 0, 13.36, 0);

  // Acoustic fabric sound panels inside Broadcast Studio
  for (const z of [-2.4, 1.4]) {
    const acoustic = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.85, 2.2), acousticFabricMaterial);
    acoustic.position.set(-3.86, 1.95, z);
    scene.add(acoustic);
  }

  // Ceiling trim beams
  const addCeilingTrim = (width, height, depth, x, y, z) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), ceilingTrimMaterial);
    trim.position.set(x, y, z);
    scene.add(trim);
  };
  addCeilingTrim(7.92, 0.09, 0.13, 0, 3.34, -4.42);
  addCeilingTrim(7.92, 0.09, 0.13, 0, 3.34, 4.42);
  addCeilingTrim(0.13, 0.09, 8.72, -3.92, 3.34, 0);
  addCeilingTrim(0.13, 0.09, 8.72, 3.92, 3.34, 0);

  // --- 1F Engineering Wing (with cutout at x:[-3.4..0.8], z:[20.3..21.9] for Maintenance Tunnel Stairwell!) ---
  const stationWingCenterZ = 18;
  // Tile Engineering 1F floor cleanly around stairwell hole
  addFloorSection(8, 6.8, 0, 0, 16.9, floorMaterial); // z: 13.5..20.3
  addFloorSection(8, 0.6, 0, 0, 22.2, floorMaterial); // z: 21.9..22.5
  addFloorSection(3.2, 1.6, 2.4, 0, 21.1, floorMaterial); // x: 0.8..4.0, z: 20.3..21.9
  addFloorSection(0.6, 1.6, -3.7, 0, 21.1, floorMaterial); // x: -4.0..-3.4, z: 20.3..21.9

  addWall(2.6, 3.4, -2.7, 1.7, 13.5);
  addWall(2.6, 3.4, 2.7, 1.7, 13.5);
  addWall(9, 3.4, -4, 1.7, stationWingCenterZ, Math.PI / 2);
  addWall(9, 3.4, 4, 1.7, stationWingCenterZ, -Math.PI / 2);
  addWall(8, 3.4, 0, 1.7, 22.5);
  addWainscot(2.6, -2.7, 13.36, 0);
  addWainscot(2.6, 2.7, 13.36, 0);
  addWainscot(9, -3.86, stationWingCenterZ, Math.PI / 2);
  addWainscot(9, 3.86, stationWingCenterZ, -Math.PI / 2);
  addWainscot(8, 0, 22.36, 0);

  const dividerZ = 17.1;
  addWall(4.4, 3.4, -1.8, 1.7, dividerZ);
  addWall(0.6, 3.4, 3.7, 1.7, dividerZ);
  addWainscot(4.4, -1.8, dividerZ - 0.14, 0);
  addWainscot(0.6, 3.7, dividerZ - 0.14, 0);

  // --- 2F Production & Archive ---
  const upperFloorMaterial = floorMaterial.clone();
  upperFloorMaterial.side = THREE.DoubleSide;
  addFloorSection(8, 3.1, 0, stationFloorHeight, 15.05, upperFloorMaterial);
  addFloorSection(8, 2.1, 0, stationFloorHeight, 21.45, upperFloorMaterial);
  addFloorSection(2.7, 3.8, 2.65, stationFloorHeight, 18.5, upperFloorMaterial);
  addCeilingSection(8, 9, 0, 6.8, stationWingCenterZ, ceilingMaterial);
  addWall(9, 3.4, -4, 5.1, stationWingCenterZ, Math.PI / 2);
  addWall(9, 3.4, 4, 5.1, stationWingCenterZ, -Math.PI / 2);
  addWall(8, 3.4, 0, 5.1, 22.5);
  for (const z of [16.6, 20.4]) {
    addWall(4.7, 3.4, -1.65, 5.1, z);
    addWall(0.7, 3.4, 3.65, 5.1, z);
    addWainscot(4.7, -1.65, z - 0.14, 0, stationFloorHeight);
    addWainscot(0.7, 3.65, z - 0.14, 0, stationFloorHeight);
  }
  addWainscot(9, -3.86, stationWingCenterZ, Math.PI / 2, stationFloorHeight);
  addWainscot(9, 3.86, stationWingCenterZ, -Math.PI / 2, stationFloorHeight);
  addWainscot(8, 0, 22.36, 0, stationFloorHeight);

  // --- 3F News, Control, Signal ---
  addFloorSection(8, 9, 0, stationFloorHeight * 2 + 0.002, stationWingCenterZ, upperFloorMaterial);
  addCeilingSection(8, 9, 0, stationFloorHeight * 3, stationWingCenterZ, ceilingMaterial);
  addWall(8, 3.4, 0, stationFloorHeight * 2 + 1.7, 13.5);
  addWall(8, 3.4, 0, stationFloorHeight * 2 + 1.7, 22.5);
  addWall(9, 3.4, -4, stationFloorHeight * 2 + 1.7, stationWingCenterZ, Math.PI / 2);
  addWall(9, 3.4, 4, stationFloorHeight * 2 + 1.7, stationWingCenterZ, -Math.PI / 2);
  for (const z of [16.5, 19.8]) {
    addWall(5.1, 3.4, -1.45, stationFloorHeight * 2 + 1.7, z);
    addWall(0.65, 3.4, 3.675, stationFloorHeight * 2 + 1.7, z);
    addWainscot(5.1, -1.45, z - 0.14, 0, stationFloorHeight * 2);
    addWainscot(0.65, 3.675, z - 0.14, 0, stationFloorHeight * 2);
  }
  addWainscot(8, 0, 13.36, 0, stationFloorHeight * 2);
  addWainscot(8, 0, 22.36, 0, stationFloorHeight * 2);
  addWainscot(9, -3.86, stationWingCenterZ, Math.PI / 2, stationFloorHeight * 2);
  addWainscot(9, 3.86, stationWingCenterZ, -Math.PI / 2, stationFloorHeight * 2);

  // Room Signs
  const addRoomSign = (label, position, rotationY = 0) => {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 128;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#171514";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#934a3f";
    context.fillRect(0, 0, 8, canvas.height);
    context.fillStyle = "#d5c6b5";
    context.font = "bold 28px monospace";
    context.fillText(label, 28, 76);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 0.36),
      new THREE.MeshStandardMaterial({
        map: texture,
        emissive: 0x251714,
        roughness: 0.78,
        side: THREE.DoubleSide,
      })
    );
    sign.position.set(...position);
    sign.rotation.y = rotationY;
    scene.add(sign);
  };
  addRoomSign("ENGINEERING / 01", [0, 2.8, 22.38], Math.PI);
  addRoomSign("MAINTENANCE TUNNELS / B1", [1.55, 1.9, 21.1], -Math.PI / 2);
  addRoomSign("PRODUCTION / 02", [0, 6.25, 16.48]);
  addRoomSign("ARCHIVE / 02", [0, 6.25, 20.48], Math.PI);
  addRoomSign("NEWS / 03", [0, 9.65, 16.38]);
  addRoomSign("CONTROL / 03", [0, 9.65, 19.68], Math.PI);
  addRoomSign("SIGNAL / 03", [0, 9.65, 22.38], Math.PI);

  // --- Stairs: 1F -> 2F and 2F -> 3F ---
  const stairWoodMaterial = new THREE.MeshStandardMaterial({ color: 0x493729, roughness: 0.86 });
  const stairRiserMaterial = new THREE.MeshStandardMaterial({ color: 0x211c1a, roughness: 0.94 });
  const stairRailMaterial = new THREE.MeshStandardMaterial({ color: 0x403b34, metalness: 0.48, roughness: 0.62 });
  const addStairBox = (size, position, material) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    part.position.set(...position);
    part.castShadow = true;
    part.receiveShadow = true;
    scene.add(part);
    return part;
  };

  // 1F -> 2F stairs
  const stairStartX = -3.3;
  const stairEndX = 1.3;
  const stairCenterZ = 18.5;
  const stairWidth = 1.55;
  const stairSteps = 20;
  const stairRun = (stairEndX - stairStartX) / stairSteps;
  const stairRise = stationFloorHeight / stairSteps;
  const stairSlope = Math.atan2(stationFloorHeight, stairEndX - stairStartX);

  const stairSupport = addStairBox(
    [4.78, 0.12, stairWidth],
    [(stairStartX + stairEndX) / 2, stationFloorHeight / 2 - 0.05, stairCenterZ],
    stairRiserMaterial
  );
  stairSupport.rotation.z = stairSlope;
  for (let step = 0; step < stairSteps; step++) {
    const x = stairStartX + (step + 0.5) * stairRun;
    const top = (step + 1) * stairRise;
    addStairBox([stairRun + 0.025, 0.09, stairWidth - 0.12], [x, top - 0.045, stairCenterZ], stairWoodMaterial);
    addStairBox([0.07, top, stairWidth - 0.12], [x - stairRun / 2 + 0.035, top / 2, stairCenterZ], stairRiserMaterial);
  }
  for (const side of [-1, 1]) {
    const rail = addStairBox(
      [4.78, 0.075, 0.075],
      [(stairStartX + stairEndX) / 2, stationFloorHeight / 2 + 0.88, stairCenterZ + side * 0.9],
      stairRailMaterial
    );
    rail.rotation.z = stairSlope;
    for (let post = 0; post <= 5; post++) {
      const progress = post / 5;
      const x = stairStartX + progress * (stairEndX - stairStartX);
      const y = progress * stationFloorHeight + 0.42;
      addStairBox([0.055, 0.85, 0.055], [x, y, stairCenterZ + side * 0.9], stairRailMaterial);
    }
  }

  // 2F -> 3F stairs
  const upperStairStartZ = 16.95;
  const upperStairEndZ = 20.05;
  const upperStairCenterX = 2.65;
  const upperStairWidth = 1.25;
  const upperStairRun = (upperStairEndZ - upperStairStartZ) / stairSteps;
  const upperStairRise = stationFloorHeight / stairSteps;
  const upperStairSlope = Math.atan2(stationFloorHeight, upperStairEndZ - upperStairStartZ);
  const upperStairSupport = addStairBox(
    [upperStairWidth, 0.12, upperStairEndZ - upperStairStartZ + 0.18],
    [upperStairCenterX, stationFloorHeight * 1.5 - 0.05, (upperStairStartZ + upperStairEndZ) / 2],
    stairRiserMaterial
  );
  upperStairSupport.rotation.x = -upperStairSlope;
  for (let step = 0; step < stairSteps; step++) {
    const z = upperStairStartZ + (step + 0.5) * upperStairRun;
    const top = stationFloorHeight + (step + 1) * upperStairRise;
    addStairBox([upperStairWidth - 0.12, 0.09, upperStairRun + 0.025], [upperStairCenterX, top - 0.045, z], stairWoodMaterial);
    addStairBox(
      [upperStairWidth - 0.12, top - stationFloorHeight, 0.07],
      [upperStairCenterX, stationFloorHeight + (top - stationFloorHeight) / 2, z - upperStairRun / 2 + 0.035],
      stairRiserMaterial
    );
  }
  for (const side of [-1, 1]) {
    const rail = addStairBox(
      [0.075, 0.075, upperStairEndZ - upperStairStartZ + 0.18],
      [upperStairCenterX + side * (upperStairWidth / 2 + 0.14), stationFloorHeight * 1.5 + 0.88, (upperStairStartZ + upperStairEndZ) / 2],
      stairRailMaterial
    );
    rail.rotation.x = -upperStairSlope;
    for (let post = 0; post <= 5; post++) {
      const progress = post / 5;
      const z = upperStairStartZ + progress * (upperStairEndZ - upperStairStartZ);
      const y = stationFloorHeight + progress * stationFloorHeight + 0.42;
      addStairBox([0.055, 0.85, 0.055], [upperStairCenterX + side * (upperStairWidth / 2 + 0.14), y, z], stairRailMaterial);
    }
  }

  // --- Underground Maintenance Hatch + Concrete Descent Stairs (1F Engineering -> B1 Tunnels) ---
  const steelMat = new THREE.MeshStandardMaterial({
    map: steelTexture,
    normalMap: steelNormal,
    metalnessMap: steelMetallic,
    roughnessMap: steelRoughness,
    color: 0x8e9396,
    metalness: 0.85,
    roughness: 0.34,
  });
  const hazardMat = new THREE.MeshStandardMaterial({ color: 0xb66a2e, roughness: 0.52, metalness: 0.25 });
  const concreteStairMat = new THREE.MeshStandardMaterial({ color: 0x3b3f42, roughness: 0.9 });

  // Safety railings around the stairwell cutout on 1F
  for (const z of [20.28, 21.92]) {
    addStairBox([4.2, 0.06, 0.06], [-1.3, 0.92, z], hazardMat);
    for (let x = -3.35; x <= 0.8; x += 1.04) {
      addStairBox([0.06, 0.92, 0.06], [x, 0.46, z], stairRailMaterial);
    }
  }
  addStairBox([0.06, 0.92, 1.64], [-3.4, 0.46, 21.1], stairRailMaterial);
  addStairBox([0.06, 0.06, 1.64], [-3.4, 0.92, 21.1], hazardMat);
  // Colliders preventing side-drop from 1F into the stairwell hole
  collisionWalls.push({ size: [4.2, 1.6], position: [-1.3, 0.8, 20.28], rotationY: 0 });
  collisionWalls.push({ size: [4.2, 1.6], position: [-1.3, 0.8, 21.92], rotationY: 0 });
  collisionWalls.push({ size: [1.65, 1.6], position: [-3.42, 0.8, 21.1], rotationY: Math.PI / 2 });

  // Hatch hinge & heavy diamond-plate steel lid covering x: -3.3..0.8, z: 20.3..21.9
  const hatchPivot = new THREE.Group();
  hatchPivot.position.set(-3.35, 0.05, 21.1);
  scene.add(hatchPivot);
  const hatchLid = new THREE.Mesh(new THREE.BoxGeometry(4.15, 0.08, 1.56), steelMat);
  hatchLid.position.set(2.075, 0, 0);
  hatchLid.castShadow = true;
  hatchLid.receiveShadow = true;
  hatchPivot.add(hatchLid);
  const hatchHandle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.42), hazardMat);
  hatchHandle.position.set(3.85, 0.08, 0);
  hatchPivot.add(hatchHandle);

  const hatchBlockerWall = { size: [1.7, 1.9], position: [0.82, 0.95, 21.1], rotationY: Math.PI / 2 };
  collisionWalls.push(hatchBlockerWall);

  // Concrete steps from x=0.8 (y=0) down to x=-2.6 (y=-3.6) along z=21.1
  const tStartX = -2.6;
  const tEndX = 0.8;
  const tSteps = 18;
  const tRun = (tEndX - tStartX) / tSteps;
  const tRise = (0 - tunnelY) / tSteps;
  for (let s = 0; s < tSteps; s++) {
    const sx = tStartX + (s + 0.5) * tRun;
    const sy = tunnelY + (s + 1) * tRise;
    addStairBox([tRun + 0.03, 0.12, 1.38], [sx, sy - 0.06, 21.1], concreteStairMat);
  }
  // Stairwell shaft walls below y=0
  addWall(4.4, 3.6, -1.6, -1.8, 20.28, 0, tunnelWallMaterial, false);
  addWall(4.4, 3.6, -1.6, -1.8, 21.92, 0, tunnelWallMaterial, false);

  interactables.push({
    id: "hatch",
    label: "MAINTENANCE HATCH",
    prompt: "UNLATCH MAINTENANCE HATCH (B1 TUNNELS)",
    x: 1.05,
    y: 0.6,
    z: 21.1,
    floorLevel: 0,
    radius: 2.3,
    isDone: (m) => m.hatchOpen,
    onUpdate: (m) => {
      hatchPivot.rotation.z = m.hatchOpen ? 1.18 : 0;
      const idx = collisionWalls.indexOf(hatchBlockerWall);
      if (m.hatchOpen && idx !== -1) collisionWalls.splice(idx, 1);
      else if (!m.hatchOpen && idx === -1) collisionWalls.push(hatchBlockerWall);
    },
  });

  // --- B1 UNDERGROUND MAINTENANCE TUNNELS (y = -3.6, height = 3.0m) ---
  const tWallH = 3.0;
  const tWallY = tunnelY + tWallH / 2; // -2.1
  const tCeilY = tunnelY + tWallH; // -0.6

  // Main Spine Floor + Ceiling (x: -3.8..-1.2, z: -4.2..22.4)
  addFloorSection(2.8, 26.8, -2.5, tunnelY, 9.1, tunnelFloorMaterial);
  addCeilingSection(2.8, 26.8, -2.5, tCeilY, 9.1, tunnelCeilingMaterial);
  // Stairwell landing pad
  addFloorSection(3.6, 2.0, -1.8, tunnelY, 21.1, tunnelFloorMaterial);
  addCeilingSection(1.5, 2.0, -3.1, tCeilY, 21.1, tunnelCeilingMaterial);

  // Pump Vault Alcove (x: -1.3..3.7, z: 12.0..15.6)
  addFloorSection(5.2, 3.8, 1.2, tunnelY, 13.8, tunnelFloorMaterial);
  addCeilingSection(5.2, 3.8, 1.2, tCeilY, 13.8, tunnelCeilingMaterial);

  // Conduit Junction Alcove (x: -1.3..3.5, z: 5.0..8.6)
  addFloorSection(5.0, 3.8, 1.1, tunnelY, 6.8, tunnelFloorMaterial);
  addCeilingSection(5.0, 3.8, 1.1, tCeilY, 6.8, tunnelCeilingMaterial);

  // Foundation Cistern Vault (x: -3.8..2.9, z: -4.2..1.6)
  addFloorSection(6.8, 6.0, -0.45, tunnelY, -1.3, tunnelFloorMaterial);
  addCeilingSection(6.8, 6.0, -0.45, tCeilY, -1.3, tunnelCeilingMaterial);

  // Tunnel Collision & Rendered Stone Brick Walls
  addWall(26.6, tWallH, -3.8, tWallY, 9.1, Math.PI / 2, tunnelWallMaterial); // West Spine
  addWall(4.8, tWallH, -1.5, tWallY, 22.3, 0, tunnelWallMaterial); // North Back
  addWall(2.1, tWallH, 0.85, tWallY, 21.1, Math.PI / 2, tunnelWallMaterial); // East of Stairwell
  addWall(2.2, tWallH, -0.2, tWallY, 20.25, 0, tunnelWallMaterial); // South of Stairwell
  addWall(4.7, tWallH, -1.3, tWallY, 17.95, Math.PI / 2, tunnelWallMaterial); // Spine East upper
  addWall(3.4, tWallH, -1.3, tWallY, 10.3, Math.PI / 2, tunnelWallMaterial); // Spine East mid
  addWall(3.4, tWallH, -1.3, tWallY, 3.3, Math.PI / 2, tunnelWallMaterial); // Spine East lower

  // Pump Vault perimeter
  addWall(5.0, tWallH, 1.2, tWallY, 15.6, 0, tunnelWallMaterial);
  addWall(5.0, tWallH, 1.2, tWallY, 12.0, 0, tunnelWallMaterial);
  addWall(3.6, tWallH, 3.7, tWallY, 13.8, Math.PI / 2, tunnelWallMaterial);

  // Conduit Junction perimeter
  addWall(4.8, tWallH, 1.1, tWallY, 8.6, 0, tunnelWallMaterial);
  addWall(4.8, tWallH, 1.1, tWallY, 5.0, 0, tunnelWallMaterial);
  addWall(3.6, tWallH, 3.5, tWallY, 6.8, Math.PI / 2, tunnelWallMaterial);

  // Foundation Cistern perimeter
  addWall(4.2, tWallH, 0.8, tWallY, 1.6, 0, tunnelWallMaterial);
  addWall(5.8, tWallH, 2.9, tWallY, -1.3, Math.PI / 2, tunnelWallMaterial);
  addWall(6.7, tWallH, -0.45, tWallY, -4.2, 0, tunnelWallMaterial);

  // Underground industrial details: Steel rib arches, overhead steam pipes, emergency sconces
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x5c4738, metalness: 0.7, roughness: 0.45 });
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x26292c, metalness: 0.65, roughness: 0.55 });
  const emergencyGlowMat = new THREE.MeshStandardMaterial({
    color: 0xff5a42,
    emissive: 0xc92c1c,
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });

  // Long overhead steam pipes down the spine
  for (const px of [-3.35, -3.1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 24, 10), pipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(px, tCeilY - 0.22, 8.5);
    scene.add(pipe);
  }
  for (let az = -2; az <= 19; az += 3.5) {
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.14, 0.16), ribMat);
    topBeam.position.set(-2.55, tCeilY - 0.08, az);
    scene.add(topBeam);
  }

  // Pump Vault heavy generator block
  const pumpUnit = new THREE.Group();
  pumpUnit.position.set(2.3, tunnelY, 13.8);
  const pumpBody = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.4, 1.7), new THREE.MeshStandardMaterial({ color: 0x2d3832, metalness: 0.55, roughness: 0.5 }));
  pumpBody.position.y = 0.7;
  pumpUnit.add(pumpBody);
  scene.add(pumpUnit);
  addEquipmentCollider(pumpUnit);

  // Grated drainage channel in Foundation Cistern
  const grateMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.2),
    new THREE.MeshStandardMaterial({ color: 0x162226, metalness: 0.82, roughness: 0.18 })
  );
  grateMesh.rotation.x = -Math.PI / 2;
  grateMesh.position.set(0.3, tunnelY + 0.015, -1.6);
  scene.add(grateMesh);

  // Flickering red emergency bulkhead sconces in the tunnels (no shadow casting for GPU speed)
  const sconceLocations = [
    [-2.5, tCeilY - 0.35, 19.6],
    [-2.5, tCeilY - 0.35, 13.8],
    [2.1, tCeilY - 0.35, 6.8],
    [-0.4, tCeilY - 0.35, -1.5],
  ];
  for (const [sx, sy, sz] of sconceLocations) {
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), emergencyGlowMat);
    bulb.position.set(sx, sy, sz);
    scene.add(bulb);
    const eData = {
      id: `tunnel-sconce-${sz}`,
      x: sx,
      y: sy - 0.18,
      z: sz,
      floorLevel: -1,
      distance: 7.2,
      weight: 0.32,
      active: true,
      isTunnel: true,
    };
    ceilingLightNodes.push(eData);
    lightSources.push(eData);
  }
  const tunnelPoolLight = new THREE.PointLight(0xff5e42, 8.5, 15.5, 1.25);
  tunnelPoolLight.castShadow = false;
  scene.add(tunnelPoolLight);
  emergencyLights.push(tunnelPoolLight);

  // Interactive Sub-Tunnel Breakers, Steam Valves, Archive Relay, and 3F Signal Console
  const breakerConfigs = [
    { id: "breaker-pump", label: "PUMP VAULT", pos: [3.55, tunnelY + 1.45, 12.9], rotY: -Math.PI / 2, interactPos: [2.8, tunnelY + 1.4, 12.9] },
    { id: "breaker-conduit", label: "CONDUIT BUS", pos: [3.35, tunnelY + 1.45, 6.8], rotY: -Math.PI / 2, interactPos: [2.6, tunnelY + 1.4, 6.8] },
    { id: "breaker-cistern", label: "MAIN SUB-GRID", pos: [2.75, tunnelY + 1.45, -1.3], rotY: -Math.PI / 2, interactPos: [2.0, tunnelY + 1.4, -1.3] },
  ];
  for (const cfg of breakerConfigs) {
    const panel = createBreakerPanel(THREE, cfg.id, cfg.label);
    panel.group.position.set(...cfg.pos);
    panel.group.rotation.y = cfg.rotY;
    scene.add(panel.group);
    interactables.push({
      id: cfg.id,
      label: `${cfg.label} BREAKER`,
      prompt: `ENGAGE ${cfg.label} BREAKER`,
      x: cfg.interactPos[0],
      y: cfg.interactPos[1],
      z: cfg.interactPos[2],
      floorLevel: -1,
      radius: 2.3,
      isDone: (m) => Boolean(m.breakers[cfg.id]),
      onUpdate: (m) => panel.setEngaged(Boolean(m.breakers[cfg.id])),
    });
  }

  const valveConfigs = [
    { id: "valve-coolant", label: "COOLANT STEAM VALVE", pos: [1.4, tunnelY + 1.25, 15.42], rotY: Math.PI, interactPos: [1.4, tunnelY + 1.2, 14.7] },
    { id: "valve-pressure", label: "CISTERN PRESSURE VALVE", pos: [-0.4, tunnelY + 1.25, -4.02], rotY: 0, interactPos: [-0.4, tunnelY + 1.2, -3.2] },
  ];
  for (const cfg of valveConfigs) {
    const valve = createSteamValve(THREE, cfg.id);
    valve.group.position.set(...cfg.pos);
    valve.group.rotation.y = cfg.rotY;
    scene.add(valve.group);
    interactables.push({
      id: cfg.id,
      label: cfg.label,
      prompt: `SEAL ${cfg.label}`,
      x: cfg.interactPos[0],
      y: cfg.interactPos[1],
      z: cfg.interactPos[2],
      floorLevel: -1,
      radius: 2.4,
      isDone: (m) => Boolean(m.valves[cfg.id]),
      onUpdate: (m) => valve.setSealed(Boolean(m.valves[cfg.id])),
    });
  }

  // 2F Archive Relay Panel
  const archivePanel = createBreakerPanel(THREE, "archive-relay", "2F ARCHIVE RELAY");
  archivePanel.group.position.set(-3.82, stationFloorHeight + 1.45, 21.4);
  archivePanel.group.rotation.y = Math.PI / 2;
  scene.add(archivePanel.group);
  interactables.push({
    id: "archive-relay",
    label: "2F ARCHIVE RELAY",
    prompt: "ACTIVATE 2F ARCHIVE RELAY SWITCH",
    x: -3.1,
    y: stationFloorHeight + 1.4,
    z: 21.4,
    floorLevel: 1,
    radius: 2.5,
    isDone: (m) => m.archiveRelay,
    onUpdate: (m) => archivePanel.setEngaged(m.archiveRelay),
  });

  // 3F Signal Broadcast Console Interactive Beacon
  const signalIndicatorMat = new THREE.MeshStandardMaterial({
    color: 0xc24334,
    emissive: 0x8f1d16,
    emissiveIntensity: 1.5,
  });
  const signalBeacon = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.24, 12), signalIndicatorMat);
  signalBeacon.position.set(-0.9, stationFloorHeight * 2 + 1.0, 21.1);
  scene.add(signalBeacon);
  interactables.push({
    id: "signal-console",
    label: "88.4 FM BROADCAST CONSOLE",
    prompt: "RESTORE 88.4 FM TRANSMISSION",
    x: -0.9,
    y: stationFloorHeight * 2 + 1.4,
    z: 20.6,
    floorLevel: 2,
    radius: 2.7,
    isDone: (m) => m.broadcastRestored,
    onUpdate: (m) => {
      signalIndicatorMat.color.setHex(m.broadcastRestored ? 0x62d992 : 0xc24334);
      signalIndicatorMat.emissive.setHex(m.broadcastRestored ? 0x248c50 : 0x8f1d16);
    },
  });

  // Shadow Anomaly Silhouettes (faint translucent shadow forms in corners that recoil when caught by flashlight!)
  const silhouetteMat = new THREE.MeshBasicMaterial({
    color: 0x050507,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  for (const anomaly of CONFIG.shadowAnomalies) {
    const figure = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, 1.35, 10), silhouetteMat.clone());
    torso.position.y = 0.68;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), torso.material);
    head.position.y = 1.52;
    figure.add(torso, head);
    const baseY = anomaly.floorLevel === -1 ? tunnelY : anomaly.floorLevel * stationFloorHeight;
    figure.position.set(anomaly.x, baseY, anomaly.z);
    figure.userData.baseX = anomaly.x;
    figure.userData.baseZ = anomaly.z;
    figure.userData.recoil = 0;
    scene.add(figure);
    shadowEntityMeshes.set(anomaly.id, figure);
  }

  // --- Original Studio Furniture, Storage Shelves, Transmitter Racks, Windows, Desk, ON AIR sign ---
  const storageMetalMaterial = new THREE.MeshStandardMaterial({ color: 0x454744, metalness: 0.62, roughness: 0.56 });
  const storageCrateMaterial = new THREE.MeshStandardMaterial({ color: 0x584936, roughness: 0.9 });
  for (const z of [7.2, 8.8, 10.4]) {
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.09, 1.42), storageMetalMaterial);
    shelf.position.set(3.43, 0.65 + (z === 8.8 ? 0.95 : 1.9), z);
    scene.add(shelf);
  }
  for (const x of [3.05, 3.81]) {
    const upright = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.55, 0.07), storageMetalMaterial);
    upright.position.set(x, 1.3, 8.8);
    scene.add(upright);
  }
  for (const [x, y, z, size] of [[3.42, 0.45, 7.3, 0.58], [3.42, 1.35, 8.9, 0.62], [3.42, 2.28, 10.35, 0.54]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.72, size), storageCrateMaterial);
    crate.position.set(x, y, z);
    scene.add(crate);
  }

  const broadcastSteelMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
    map: steelTexture,
    normalMap: steelNormal,
    metalnessMap: steelMetallic,
    roughnessMap: steelRoughness,
    color: 0xc4c7c4,
    metalness: 0.9,
    roughness: 0.28,
    envMapIntensity: 1.45,
    clearcoat: 0.28,
    clearcoatRoughness: 0.2,
  }), 0.018);
  const rackEnamelMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
    map: steelTexture,
    normalMap: steelNormal,
    metalnessMap: steelMetallic,
    roughnessMap: steelRoughness,
    color: 0x555a57,
    metalness: 0.78,
    roughness: 0.3,
    envMapIntensity: 1.35,
    clearcoat: 0.36,
    clearcoatRoughness: 0.22,
  }), 0.012);
  const rackScreenMaterials = [
    new THREE.MeshStandardMaterial({ color: 0x7bb69a, emissive: 0x1a3b2a, emissiveIntensity: 0.45, roughness: 0.3 }),
    new THREE.MeshStandardMaterial({ color: 0xc28b5a, emissive: 0x4b2410, emissiveIntensity: 0.45, roughness: 0.32 }),
  ];
  const rackControlMaterial = new THREE.MeshStandardMaterial({ color: 0x474945, metalness: 0.78, roughness: 0.3 });
  const rackAccentMaterial = new THREE.MeshStandardMaterial({ color: 0xa18455, metalness: 0.84, roughness: 0.27 });

  const addEquipmentBox = (w, h, d, x, y, z, material, parent = scene) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    parent.add(part);
  };

  for (const z of [14.5, 18.2, 21.1]) {
    const desk = new THREE.Group();
    desk.position.set(-1.35, stationFloorHeight * 2, z);
    addEquipmentBox(3.2, 0.12, 1.05, 0, 0.78, 0, broadcastSteelMaterial, desk);
    addEquipmentBox(1.7, 0.22, 0.82, 0, 0.58, 0.03, rackEnamelMaterial, desk);
    for (const lx of [-1.43, 1.43]) {
      for (const lz of [-0.42, 0.42]) {
        addEquipmentBox(0.09, 0.72, 0.09, lx, 0.36, lz, rackControlMaterial, desk);
      }
    }
    scene.add(desk);
    addEquipmentCollider(desk);
  }

  // Transmitter Console in 1F Transmitter Hall
  const transmitterConsole = new THREE.Group();
  transmitterConsole.position.set(-3.5, 0.7, 11.7);
  transmitterConsole.rotation.y = -Math.PI / 2;
  transmitterConsole.scale.set(1.25, 1.25, 1.2);
  scene.add(transmitterConsole);
  addEquipmentBox(3.6, 1.12, 0.62, 0, 0, 0, broadcastSteelMaterial, transmitterConsole);
  addEquipmentBox(3.3, 0.44, 0.035, 0, 0.26, -0.33, rackEnamelMaterial, transmitterConsole);
  for (let ch = 0; ch < 3; ch++) {
    const cx = (ch - 1) * 1.08;
    addEquipmentBox(0.98, 0.38, 0.025, cx, 0.26, -0.362, broadcastSteelMaterial, transmitterConsole);
    addEquipmentBox(ch === 1 ? 0.62 : 0.43, ch === 1 ? 0.24 : 0.12, 0.012, cx, ch === 1 ? 0.31 : 0.335, -0.381, rackScreenMaterials[ch === 1 ? 1 : 0], transmitterConsole);
  }
  addEquipmentCollider(transmitterConsole);

  // Transmitter Racks
  for (let rackIndex = 0; rackIndex < 3; rackIndex++) {
    const rx = [-1.62, 0, 1.62][rackIndex];
    const rack = new THREE.Group();
    rack.position.y = -0.06;
    scene.add(rack);
    addEquipmentBox(1.13, 1.94, 0.54, rx, 1.55, 13.16, broadcastSteelMaterial, rack);
    addEquipmentBox(1.03, 1.78, 0.035, rx, 1.55, 12.878, rackEnamelMaterial, rack);
    for (let unit = 0; unit < 4; unit++) {
      const uy = 0.89 + unit * 0.43;
      addEquipmentBox(0.84, 0.37, 0.025, rx, uy, 12.824, rackEnamelMaterial, rack);
      if (unit === 0) {
        addEquipmentBox(0.44, 0.13, 0.012, rx, uy + 0.04, 12.805, rackScreenMaterials[rackIndex === 1 ? 1 : 0], rack);
      }
    }
    addEquipmentCollider(rack);
  }

  // Broadcast Room Window + Frame + Grime Glass
  const windowWoodMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
    map: woodTexture,
    normalMap: woodNormal,
    roughnessMap: woodRoughness,
    color: 0x795b3c,
    roughness: 0.58,
    clearcoat: 0.16,
  }), 0, true);
  const windowTrimMaterial = new THREE.MeshStandardMaterial({ color: 0x493323, roughness: 0.68 });
  const addWindowPart = (w, h, d, x, y, z, mat) => {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    part.position.set(x, y, z);
    part.castShadow = true;
    part.receiveShadow = true;
    scene.add(part);
  };
  for (const y of [0.59, 3.15]) addWindowPart(0.2, 0.18, 8.55, 3.82, y, 0, windowTrimMaterial);
  for (const z of [-4.25, 4.25]) addWindowPart(0.2, 2.56, 0.18, 3.82, 1.87, z, windowTrimMaterial);
  addWindowPart(0.38, 0.11, 8.62, 3.76, 0.57, 0, windowWoodMaterial);
  for (const y of [0.69, 1.87, 3.05]) addWindowPart(0.13, 0.1, 8.18, 3.9, y, 0, windowWoodMaterial);
  for (const z of [-4.08, -2.04, 0, 2.04, 4.08]) addWindowPart(0.13, 2.38, z === 0 ? 0.15 : 0.11, 3.9, 1.87, z, windowWoodMaterial);

  const windowGlassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xa2b4b8,
    metalness: 0.08,
    roughness: 0.15,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const z of [-3.06, -1.02, 1.02, 3.06]) {
    for (const y of [1.28, 2.46]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 1.08), windowGlassMaterial);
      pane.rotation.y = Math.PI / 2;
      pane.position.set(3.84, y, z);
      scene.add(pane);
    }
  }

  // Broadcast Desk + Cabinet + Stool + ON AIR Sign
  const deskMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
    map: woodTexture,
    normalMap: woodNormal,
    roughnessMap: woodRoughness,
    color: 0x987047,
    roughness: 0.82,
    clearcoat: 0.24,
  }), 0, true);
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(7.86, 0.16, 0.92), deskMaterial);
  deskTop.position.set(0, 1.02, -4.02);
  deskTop.castShadow = true;
  deskTop.receiveShadow = true;
  scene.add(deskTop);
  const cabinetBody = new THREE.Mesh(new THREE.BoxGeometry(7.68, 0.82, 0.76), trimMaterial);
  cabinetBody.position.set(0, 0.49, -4.08);
  scene.add(cabinetBody);

  const stoolSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.14, 16), trimMaterial);
  stoolSeat.position.set(0, 0.68, -2.72);
  scene.add(stoolSeat);
  const stoolLegs = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.58, 12), rackControlMaterial);
  stoolLegs.position.set(0, 0.36, -2.72);
  scene.add(stoolLegs);

  const signCanvas = document.createElement("canvas");
  signCanvas.width = 512;
  signCanvas.height = 160;
  const signCtx = signCanvas.getContext("2d");
  if (signCtx) {
    signCtx.fillStyle = "#27221b";
    signCtx.fillRect(0, 0, 512, 160);
    signCtx.strokeStyle = "#9c7345";
    signCtx.lineWidth = 8;
    signCtx.strokeRect(8, 8, 496, 144);
    signCtx.textAlign = "center";
    signCtx.textBaseline = "middle";
    signCtx.font = "bold 62px Arial, sans-serif";
    signCtx.fillStyle = "#e14b3f";
    signCtx.fillText(CONFIG.signage.text, 256, 84);
  }
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const onAirSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.36),
    new THREE.MeshStandardMaterial({
      map: signTexture,
      color: 0x393126,
      emissive: 0x8c1d19,
      emissiveMap: signTexture,
      emissiveIntensity: 0.5,
      roughness: 0.9,
    })
  );
  onAirSign.position.fromArray(CONFIG.signage.position);
  scene.add(onAirSign);
  const signGlow = new THREE.PointLight(0xb52a24, 1.8, 4.5, 2);
  signGlow.position.fromArray(CONFIG.signage.glowPosition);
  signGlow.castShadow = false;
  scene.add(signGlow);

  // Outdoor Snowy Forest + Flickering Streetlamp + Moon + Stars + Dust Motes
  const markAsOutdoor = (obj) => {
    obj.layers.set(outdoorLayer);
    return obj;
  };
  const random = (() => {
    let seed = 80421;
    return () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  })();

  const outdoorGround = new THREE.Mesh(
    new THREE.PlaneGeometry(150, 100),
    new THREE.MeshStandardMaterial({ color: 0x171820, roughness: 0.94, side: THREE.DoubleSide })
  );
  outdoorGround.rotation.x = -Math.PI / 2;
  outdoorGround.position.set(48, -0.08, 0);
  outdoorGround.receiveShadow = true;
  scene.add(markAsOutdoor(outdoorGround));

  const treeCount = isSoftwareGl ? 48 : 180;
  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.25, 1, 6),
    new THREE.MeshStandardMaterial({ color: 0x342d2a, roughness: 1 }),
    treeCount
  );
  const canopies = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshStandardMaterial({ color: 0x35513c, roughness: 1, flatShading: true }),
    treeCount * 3
  );
  const treeTransform = new THREE.Object3D();
  const leafPalette = [0x273b30, 0x304638, 0x3c513c, 0x293d35, 0x45513b];
  let leafIndex = 0;
  for (let i = 0; i < treeCount; i++) {
    const x = 35 + random() * 78;
    const z = (random() - 0.5) * 110;
    const height = 4.5 + random() * 5.5;
    const crownSize = 1.5 + random() * 2.4;
    treeTransform.position.set(x, height / 2, z);
    treeTransform.scale.set(1, height, 1);
    treeTransform.rotation.set(0, random() * Math.PI, 0);
    treeTransform.updateMatrix();
    trunks.setMatrixAt(i, treeTransform.matrix);
    for (let c = 0; c < 3; c++) {
      const angle = (c / 3) * Math.PI * 2 + random() * 0.65;
      treeTransform.position.set(
        x + Math.cos(angle) * crownSize * 0.42,
        height - crownSize * 0.35 + random() * crownSize * 0.32,
        z + Math.sin(angle) * crownSize * 0.42
      );
      const size = crownSize * (0.62 + random() * 0.38);
      treeTransform.scale.set(size, size * (0.72 + random() * 0.4), size);
      treeTransform.updateMatrix();
      canopies.setMatrixAt(leafIndex, treeTransform.matrix);
      canopies.setColorAt(leafIndex, new THREE.Color(leafPalette[Math.floor(random() * leafPalette.length)]));
      leafIndex++;
    }
  }
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  scene.add(markAsOutdoor(trunks), markAsOutdoor(canopies));

  const moon = new THREE.Mesh(new THREE.SphereGeometry(1.7, 20, 16), new THREE.MeshBasicMaterial({ color: 0x9caec6 }));
  moon.position.set(72, 30, -37);
  moon.visible = false;
  scene.add(markAsOutdoor(moon));

  const starPositions = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    starPositions[i * 3] = 30 + random() * 90;
    starPositions[i * 3 + 1] = 10 + random() * 58;
    starPositions[i * 3 + 2] = (random() - 0.5) * 95;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
  const stars = markAsOutdoor(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x515663, size: 0.09 })));
  stars.visible = false;
  scene.add(stars);

  const lampX = 16;
  const lampZ = -14.5;
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x343a3b, metalness: 0.72, roughness: 0.38 });
  const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.12, 5.5, 10), lampPoleMat);
  lampPole.position.set(lampX, 2.75, lampZ);
  const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.08), lampPoleMat);
  lampArm.position.set(lampX - 0.5, 5.43, lampZ);
  const lampBulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xdcb77c }));
  lampBulb.position.set(lampX - 1.02, 5.08, lampZ);
  scene.add(markAsOutdoor(lampPole), markAsOutdoor(lampArm), markAsOutdoor(lampBulb));
  const streetLamp = new THREE.PointLight(0xffc77d, CONFIG.scene.lighting.outside.streetLampIntensity, 28, 1.8);
  streetLamp.position.set(lampX - 1.02, 5.05, lampZ);
  streetLamp.layers.set(outdoorLayer);
  scene.add(streetLamp);

  // Soft radial particle sprite texture (prevents square particle edges)
  const particleCanvas = document.createElement("canvas");
  particleCanvas.width = particleCanvas.height = 32;
  const pCtx = particleCanvas.getContext("2d");
  if (pCtx) {
    const grad = pCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, "rgba(255,255,255,0.92)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.48)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    pCtx.fillStyle = grad;
    pCtx.fillRect(0, 0, 32, 32);
  }
  const particleTex = new THREE.CanvasTexture(particleCanvas);

  // Snow & Dust Particles
  const snowCount = isSoftwareGl ? 180 : 1100;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = 4.3 + random() * 25;
    snowPos[i * 3 + 1] = 0.2 + random() * 13;
    snowPos[i * 3 + 2] = (random() - 0.5) * 19;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowfall = markAsOutdoor(new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({ color: 0x9ca7b4, map: particleTex, size: 0.045, transparent: true, opacity: 0.45, depthWrite: false })
  ));
  snowfall.frustumCulled = false;
  scene.add(snowfall);

  const dustCount = isSoftwareGl ? 60 : 280;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = (random() - 0.5) * 7.2;
    dustPos[i * 3 + 1] = 0.18 + random() * 3.05;
    dustPos[i * 3 + 2] = -3.8 + random() * 16.3;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const dustMotes = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({ color: 0xc6b89e, map: particleTex, size: 0.06, transparent: true, opacity: 0.22, depthWrite: false })
  );
  dustMotes.frustumCulled = false;
  scene.add(dustMotes);

  // Create Handmade Station Models (radios, computers, coffee machines)
  createRoomModels(THREE, scene, CONFIG.models, addEquipmentCollider);
  equipmentCollisionBounds.push({
    ...CONFIG.scene.player.deskBounds,
    minY: 0,
    maxY: 1.1,
  });

  const rankedLights = [];
  const updateLightPool = (px, py, pz, ceilingIntensity, tunnelIntensity) => {
    rankedLights.length = 0;
    for (let i = 0; i < ceilingLightNodes.length; i++) {
      const node = ceilingLightNodes[i];
      if (node.isTunnel) continue;
      const dx = node.x - px;
      const dy = node.y - py;
      const dz = node.z - pz;
      rankedLights.push({ node, distSq: dx * dx + dy * dy * 2.5 + dz * dz });
    }
    rankedLights.sort((a, b) => a.distSq - b.distSq);
    for (let i = 0; i < ceilingLights.length; i++) {
      const slot = ceilingLights[i];
      const pick = rankedLights[i];
      if (pick) {
        slot.position.set(pick.node.x, pick.node.y, pick.node.z);
        slot.intensity = ceilingIntensity;
      } else {
        slot.intensity = 0;
      }
    }
    // Nearest red emergency tunnel sconce
    let bestTunnel = null;
    let bestTDist = Infinity;
    for (let i = 0; i < ceilingLightNodes.length; i++) {
      const node = ceilingLightNodes[i];
      if (!node.isTunnel) continue;
      const dx = node.x - px;
      const dy = node.y - py;
      const dz = node.z - pz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestTDist) {
        bestTDist = d;
        bestTunnel = node;
      }
    }
    if (bestTunnel && emergencyLights[0]) {
      emergencyLights[0].position.set(bestTunnel.x, bestTunnel.y, bestTunnel.z);
      emergencyLights[0].intensity = py < -0.5 ? tunnelIntensity : 0;
    }
  };

  return {
    collisionWalls,
    equipmentCollisionBounds,
    ceilingLights,
    updateLightPool,
    ceilingFixtureMaterial,
    emergencyLights,
    lightSources,
    interactables,
    shadowEntityMeshes,
    surfaceShaderMaterials,
    setSurfaceShadersEnabled(enabled) {
      if (surfaceShadersEnabled !== enabled) {
        surfaceShadersEnabled = enabled;
        for (const mat of surfaceShaderMaterials) mat.needsUpdate = true;
      }
    },
    snowGeo,
    snowCount,
    dustGeo,
    dustCount,
    streetLamp,
    lampBulb,
    moon,
    stars,
    onAirSign,
    signGlow,
  };
}
