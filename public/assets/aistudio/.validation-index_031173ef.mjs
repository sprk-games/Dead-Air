
    import * as THREE from "three";
    import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
    import { CONFIG } from "./config.js";

    const mount = document.querySelector("#game");
    const startScreen = document.querySelector("#start-screen");
    const enterButton = document.querySelector("#enter");
    const loadingLabel = document.querySelector("#loading");
    const ambience = document.querySelector("#ambience");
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
      for (const label of new Set(codes.map(keyLabel))) {
        const key = document.createElement("kbd");
        key.textContent = label;
        element.appendChild(key);
      }
    };
    const movementKeys = Object.values(controls.movement);
    appendKeyLabels(document.querySelector('[data-key-mapping="movement"]'), movementKeys.map(([key]) => key));
    const movementAlternates = movementKeys.map(([, key]) => key).filter(Boolean);
    if (movementAlternates.length) {
      const alternateLabel = document.createElement("span");
      alternateLabel.textContent = "or";
      document.querySelector('[data-key-mapping="movement"]').appendChild(alternateLabel);
      appendKeyLabels(document.querySelector('[data-key-mapping="movement"]'), movementAlternates);
    }
    for (const controlName of ["interact", "flashlight", "crouch", "zoom", "settings"]) {
      appendKeyLabels(document.querySelector(`[data-key-mapping="${controlName}"]`), controls[controlName]);
    }
    const settingsShortcutHint = document.querySelector("#settings-shortcut-hint");
    settingsShortcutHint.textContent = "Press ";
    appendKeyLabels(settingsShortcutHint, controls.settings);
    settingsShortcutHint.append(" to open settings");
    const settingsCloseHint = document.querySelector("#settings-close-hint");
    appendKeyLabels(settingsCloseHint, controls.settings);
    if (controls.closeSettings.length) {
      settingsCloseHint.append(" or ");
      appendKeyLabels(settingsCloseHint, controls.closeSettings);
    }
    settingsCloseHint.append(" to close");
    document.title = CONFIG.game.pageTitle;
    mount.setAttribute("aria-label", `${CONFIG.station.name} broadcast room`);
    document.querySelector(".brand strong").textContent = CONFIG.game.name;
    document.querySelector(".brand span").textContent = `${CONFIG.station.location} / FM ${CONFIG.station.frequency}`;
    document.querySelector(".eyebrow").textContent = CONFIG.intro.eyebrow;
    const gameTitle = document.querySelector(".intro h1");
    gameTitle.replaceChildren(...CONFIG.game.nameLines.flatMap((line, index) => (
      index === 0 ? [document.createTextNode(line)] : [document.createElement("br"), document.createTextNode(line)]
    )));
    document.querySelector(".subtitle").textContent = `${CONFIG.station.roomName} / ${CONFIG.station.frequency} FM`;
    document.querySelector(".signal-readout span:first-child").textContent = `${CONFIG.station.frequency} FM`;
    document.querySelector(".signal-readout span:last-child").textContent = `${CONFIG.station.frequency} MHz`;
    document.querySelector(".description").textContent = CONFIG.intro.description;
    enterButton.textContent = CONFIG.intro.enterLabel;
    loadingLabel.textContent = CONFIG.intro.loadingLabel;
    const audioCredit = document.querySelector(".audio-credit");
    const audioCreditLink = audioCredit.querySelector("a");
    audioCreditLink.textContent = CONFIG.audio.creditName;
    audioCreditLink.href = CONFIG.audio.creditUrl;
    audioCredit.lastChild.textContent = ` ${CONFIG.audio.creditLicense}`;
    ambience.src = CONFIG.audio.source;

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
    const markAsOutdoor = (object) => {
      object.layers.set(outdoorLayer);
      return object;
    };
    const graphicsSettings = {
      performance: false,
      shaders: true,
      shadows: true,
      fog: true,
      grain: true
    };
    const defaultFov = camera.fov;
    let zoomLevel = 1;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    const getPixelRatio = () => Math.min(devicePixelRatio, graphicsSettings.performance ? 1 : 1.5);
    renderer.setPixelRatio(getPixelRatio());
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    mount.appendChild(renderer.domElement);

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
    flashlight.castShadow = true;
    flashlight.shadow.mapSize.set(1024, 1024);
    flashlight.shadow.camera.near = 0.1;
    flashlight.shadow.camera.far = flashlightConfig.distance;
    flashlight.shadow.bias = -0.0001;
    flashlight.shadow.normalBias = 0.025;
    flashlight.shadow.radius = 3;
    flashlight.visible = false;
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
    flashlightHotspot.visible = false;
    const flashlightTarget = new THREE.Object3D();
    flashlightTarget.position.set(0.08, -0.05, -4);
    camera.add(flashlight, flashlightHotspot, flashlightTarget);
    flashlight.target = flashlightTarget;
    flashlightHotspot.target = flashlightTarget;

    const flashlightModel = new THREE.Group();
    flashlightModel.position.set(0.34, -0.28, -0.72);
    flashlightModel.rotation.set(-0.08, 0, -0.42);
    camera.add(flashlightModel);
    const flashlightBodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x171a1c,
      metalness: 0.78,
      roughness: 0.3
    });
    const flashlightBezelMaterial = new THREE.MeshStandardMaterial({
      color: 0x303234,
      metalness: 0.86,
      roughness: 0.24
    });
    const flashlightLensMaterial = new THREE.MeshBasicMaterial({ color: 0x34312b });
    const flashlightBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.047, 0.3, 20),
      flashlightBodyMaterial
    );
    flashlightBody.rotation.x = -Math.PI / 2;
    flashlightBody.position.z = -0.02;
    flashlightModel.add(flashlightBody);
    const flashlightHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.066, 0.045, 0.07, 24),
      flashlightBezelMaterial
    );
    flashlightHead.rotation.x = -Math.PI / 2;
    flashlightHead.position.z = -0.19;
    flashlightModel.add(flashlightHead);
    const flashlightLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.052, 24),
      flashlightLensMaterial
    );
    flashlightLens.position.z = -0.228;
    flashlightModel.add(flashlightLens);
    const flashlightGrip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.048, 0.11, 20),
      new THREE.MeshStandardMaterial({ color: 0x25282a, metalness: 0.35, roughness: 0.72 })
    );
    flashlightGrip.rotation.x = -Math.PI / 2;
    flashlightGrip.position.z = 0.09;
    flashlightModel.add(flashlightGrip);
    let flashlightOn = false;
    let flashlightBattery = 100;
    let flashlightBatteryDepleting = true;
    let displayedBattery = -1;
    const updateFlashlightStatus = () => {
      const batteryPercent = Math.ceil(flashlightBattery);
      const isEmpty = flashlightBattery <= 0;
      flashlightState.textContent = isEmpty
        ? "FLASHLIGHT EMPTY"
        : (flashlightOn ? "FLASHLIGHT ON" : "FLASHLIGHT OFF");
      flashlightBatteryValue.textContent = `${batteryPercent}%`;
      flashlightBatteryTrack.setAttribute("aria-valuenow", String(batteryPercent));
      flashlightBatteryTrack.setAttribute("aria-valuetext", `${batteryPercent}%`);
      flashlightBatteryFill.style.width = `${batteryPercent}%`;
      flashlightStatus.classList.toggle("is-low", batteryPercent < 50);
      flashlightStatus.classList.toggle("is-empty", isEmpty);
      displayedBattery = batteryPercent;
    };
    const setFlashlightOn = (enabled) => {
      flashlightOn = enabled && flashlightBattery > 0;
      flashlight.visible = flashlightOn;
      flashlightHotspot.visible = flashlightOn;
      flashlightLensMaterial.color.setHex(flashlightOn ? 0xfff0d7 : 0x34312b);
      updateFlashlightStatus();
    };
    updateFlashlightStatus();

    scene.add(camera);

    const outsideLighting = CONFIG.scene.lighting.outside;
    const ceilingLights = [];
    const ceilingFixtureMaterial = new THREE.MeshStandardMaterial({
      color: 0xf2e5ca,
      emissive: 0xffdca8,
      emissiveIntensity: CONFIG.scene.lighting.ceiling.fixtureEmissiveIntensity,
      roughness: 0.38,
      metalness: 0.04
    });
    const ceilingHousingMaterial = new THREE.MeshStandardMaterial({
      color: 0x48433a,
      roughness: 0.64,
      metalness: 0.38
    });
    const ceilingReflectorMaterial = new THREE.MeshStandardMaterial({
      color: 0x777162,
      roughness: 0.32,
      metalness: 0.7
    });
    const ceilingCavityMaterial = new THREE.MeshStandardMaterial({
      color: 0x171719,
      roughness: 0.78,
      metalness: 0.12
    });
    const ceilingLightConfig = CONFIG.scene.lighting.ceiling;
    let extraLightingEnabled = false;
    const ceilingLightMaterial = new THREE.PointLight(
      ceilingLightConfig.color,
      ceilingLightConfig.intensity,
      ceilingLightConfig.distance,
      ceilingLightConfig.decay
    );
    for (const [x, z] of [...CONFIG.scene.room.ceilingLights, [-7, 8.8]]) {
      const fixture = new THREE.Group();
      fixture.position.set(x, 0, z);
      scene.add(fixture);

      const housing = new THREE.Mesh(
        new THREE.BoxGeometry(1.16, 0.11, 0.42),
        ceilingHousingMaterial
      );
      housing.position.y = 3.325;
      housing.castShadow = true;
      housing.receiveShadow = true;
      fixture.add(housing);

      const cavity = new THREE.Mesh(
        new THREE.BoxGeometry(1.04, 0.018, 0.3),
        ceilingCavityMaterial
      );
      cavity.position.y = 3.264;
      fixture.add(cavity);

      const lens = new THREE.Mesh(
        new THREE.BoxGeometry(0.94, 0.024, 0.22),
        ceilingFixtureMaterial
      );
      lens.position.y = 3.242;
      lens.receiveShadow = true;
      fixture.add(lens);

      for (const side of [-1, 1]) {
        const longReflector = new THREE.Mesh(
          new THREE.BoxGeometry(1.08, 0.025, 0.045),
          ceilingReflectorMaterial
        );
        longReflector.position.set(0, 3.264, side * 0.184);
        fixture.add(longReflector);

        const shortReflector = new THREE.Mesh(
          new THREE.BoxGeometry(0.045, 0.025, 0.32),
          ceilingReflectorMaterial
        );
        shortReflector.position.set(side * 0.555, 3.264, 0);
        fixture.add(shortReflector);

        const tube = new THREE.Mesh(
          new THREE.CylinderGeometry(0.019, 0.019, 0.84, 12),
          ceilingFixtureMaterial
        );
        tube.rotation.z = Math.PI / 2;
        tube.position.set(0, 3.232, side * 0.065);
        fixture.add(tube);
      }

      const mountMaterial = ceilingHousingMaterial;
      for (const side of [-1, 1]) {
        const mount = new THREE.Mesh(
          new THREE.CylinderGeometry(0.025, 0.025, 0.035, 12),
          mountMaterial
        );
        mount.position.set(side * 0.46, 3.385, 0);
        mount.castShadow = true;
        fixture.add(mount);
      }

      const light = ceilingLightMaterial.clone();
      light.position.set(x, 3.03, z);
      scene.add(light);
      ceilingLights.push(light);
    }

    const loader = new THREE.TextureLoader();
    const loadTexture = (path, repeatX, repeatY) => {
      const texture = loader.load(path, undefined, undefined, (error) => {
        console.error(`Could not load room texture: ${path}`, error);
      });
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeatX, repeatY);
      return texture;
    };
    const loadSurfaceMap = (path, repeatX, repeatY) => {
      const texture = loader.load(path, undefined, undefined, (error) => {
        console.error(`Could not load room surface map: ${path}`, error);
      });
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(repeatX, repeatY);
      return texture;
    };
    const createCeilingBumpMap = () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 256;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Could not create the ceiling surface texture.");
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
    let surfaceShadersEnabled = true;
    const surfaceShaderMaterials = new Set();
    const addSurfaceGrain = (material, colorVariation = 0, woodGrain = false) => {
      surfaceShaderMaterials.add(material);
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
            diffuseColor.rgb *= 1.0 - woodFiber * 0.045;` : ""}
            `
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

    const floorTexture = loadTexture(CONFIG.textures.floor.color, ...CONFIG.textures.floor.repeat);
    const floorNormal = loadSurfaceMap(CONFIG.textures.floor.normal, ...CONFIG.textures.floor.repeat);
    const floorRoughness = loadSurfaceMap(CONFIG.textures.floor.roughness, ...CONFIG.textures.floor.repeat);
    const wallTexture = loadTexture(CONFIG.textures.wall.color, ...CONFIG.textures.wall.repeat);
    const wallNormal = loadSurfaceMap(CONFIG.textures.wall.normal, ...CONFIG.textures.wall.repeat);
    const wallRoughness = loadSurfaceMap(CONFIG.textures.wall.roughness, ...CONFIG.textures.wall.repeat);
    const woodTexture = loadTexture(CONFIG.textures.wood.color, ...CONFIG.textures.wood.repeat);
    const woodNormal = loadSurfaceMap(CONFIG.textures.wood.normal, ...CONFIG.textures.wood.repeat);
    const woodRoughness = loadSurfaceMap(CONFIG.textures.wood.roughness, ...CONFIG.textures.wood.repeat);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 9),
      addSurfaceGrain(new THREE.MeshStandardMaterial({
        map: floorTexture,
        normalMap: floorNormal,
        roughnessMap: floorRoughness,
        roughness: 0.76,
        color: 0x9b8060
      }))
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0;
    floor.receiveShadow = true;
    scene.add(floor);

    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 9),
      addSurfaceGrain(new THREE.MeshStandardMaterial({
        color: 0x81796a,
        roughness: 0.96,
        bumpMap: createCeilingBumpMap(),
        bumpScale: 0.022,
        side: THREE.DoubleSide
      }), 0.11)
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 3.4;
    ceiling.receiveShadow = true;
    scene.add(ceiling);

    const ceilingTrimMaterial = new THREE.MeshStandardMaterial({
      color: 0x51483b,
      roughness: 0.72,
      metalness: 0.08
    });
    const addCeilingTrim = (width, height, depth, x, y, z) => {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(width, height, depth),
        ceilingTrimMaterial
      );
      trim.position.set(x, y, z);
      trim.castShadow = true;
      trim.receiveShadow = true;
      scene.add(trim);
    };
    addCeilingTrim(7.92, 0.09, 0.13, 0, 3.34, -4.42);
    addCeilingTrim(7.92, 0.09, 0.13, 0, 3.34, 4.42);
    addCeilingTrim(0.13, 0.09, 8.72, -3.92, 3.34, 0);
    addCeilingTrim(0.13, 0.09, 8.72, 3.92, 3.34, 0);
    addCeilingTrim(0.055, 0.045, 8.72, 0, 3.37, 0);
    addCeilingTrim(7.72, 0.045, 0.055, 0, 3.37, 0);

    const wallMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
      map: wallTexture,
      normalMap: wallNormal,
      roughnessMap: wallRoughness,
      color: 0x786b68,
      roughness: 0.88,
      side: THREE.DoubleSide
    }));
    const addWall = (width, height, x, y, z, rotationY = 0) => {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wallMaterial);
      wall.position.set(x, y, z);
      wall.rotation.y = rotationY;
      wall.receiveShadow = true;
      scene.add(wall);
    };
    for (const wall of CONFIG.scene.room.walls) {
      addWall(...wall.size, ...wall.position, wall.rotationY);
    }

    const wainscotMaterial = addSurfaceGrain(new THREE.MeshStandardMaterial({
      map: woodTexture,
      normalMap: woodNormal,
      roughnessMap: woodRoughness,
      color: 0x9a7750,
      roughness: 0.88,
      side: THREE.DoubleSide
    }));
    const addWainscot = (width, x, z, rotationY) => {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.05), wainscotMaterial);
      panel.position.set(x, 0.57, z);
      panel.rotation.y = rotationY;
      panel.receiveShadow = true;
      scene.add(panel);
    };
    for (const wainscot of CONFIG.scene.room.wainscots) {
      addWainscot(wainscot.width, wainscot.x, wainscot.z, wainscot.rotationY);
    }

    const secondRoomCenterZ = 9;
    const secondRoomFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 9),
      floor.material
    );
    secondRoomFloor.rotation.x = -Math.PI / 2;
    secondRoomFloor.position.set(0, 0, secondRoomCenterZ);
    secondRoomFloor.receiveShadow = true;
    scene.add(secondRoomFloor);

    const secondRoomCeiling = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 9),
      ceiling.material
    );
    secondRoomCeiling.rotation.x = Math.PI / 2;
    secondRoomCeiling.position.set(0, 3.4, secondRoomCenterZ);
    secondRoomCeiling.receiveShadow = true;
    scene.add(secondRoomCeiling);

    const breakRoomWalls = [
      { size: [2.35, 3.4], position: [-4, 1.7, 6.775], rotationY: Math.PI / 2 },
      { size: [2.35, 3.4], position: [-4, 1.7, 10.825], rotationY: Math.PI / 2 },
      { size: [1.7, 0.95], position: [-4, 2.925, 8.8], rotationY: Math.PI / 2 },
      { size: [6, 3.4], position: [-7, 1.7, 5.6], rotationY: 0 },
      { size: [6, 3.4], position: [-7, 1.7, 12], rotationY: 0 },
      { size: [6.4, 3.4], position: [-10, 1.7, 8.8], rotationY: Math.PI / 2 },
    ];
    for (const wall of breakRoomWalls) {
      addWall(...wall.size, ...wall.position, wall.rotationY);
    }
    addWall(9, 3.4, 4, 1.7, secondRoomCenterZ, -Math.PI / 2);
    addWall(8, 3.4, 0, 1.7, 13.5);
    addWainscot(2.35, -3.96, 6.775, Math.PI / 2);
    addWainscot(2.35, -3.96, 10.825, Math.PI / 2);
    addWainscot(9, 3.96, secondRoomCenterZ, -Math.PI / 2);
    addWainscot(8, 0, 13.46, 0);

    const breakRoomFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6.4),
      floor.material
    );
    breakRoomFloor.rotation.x = -Math.PI / 2;
    breakRoomFloor.position.set(-7, 0, 8.8);
    breakRoomFloor.receiveShadow = true;
    scene.add(breakRoomFloor);

    const breakRoomCeiling = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6.4),
      ceiling.material
    );
    breakRoomCeiling.rotation.x = Math.PI / 2;
    breakRoomCeiling.position.set(-7, 3.4, 8.8);
    breakRoomCeiling.receiveShadow = true;
    scene.add(breakRoomCeiling);

    addWainscot(6, -7, 5.56, 0);
    addWainscot(6, -7, 11.96, 0);
    addWainscot(6.4, -9.96, 8.8, Math.PI / 2);

    for (const [width, depth, x, y, z] of [
      [5.92, 0.13, -7, 3.34, 5.6],
      [5.92, 0.13, -7, 3.34, 12],
      [0.13, 6.32, -10, 3.34, 8.8],
    ]) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.09, depth),
        ceilingTrimMaterial
      );
      trim.position.set(x, y, z);
      trim.castShadow = true;
      trim.receiveShadow = true;
      scene.add(trim);
    }

    const breakRoomFurniture = [];
    const breakRoomWoodMaterial = new THREE.MeshStandardMaterial({
      map: woodTexture,
      color: 0x866342,
      roughness: 0.78
    });
    const breakRoomMetalMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a4b48,
      metalness: 0.58,
      roughness: 0.48
    });
    const makeFurnitureGroup = (position) => {
      const group = new THREE.Group();
      group.position.set(...position);
      scene.add(group);
      breakRoomFurniture.push(group);
      return group;
    };
    const addFurniturePart = (parent, size, position, material) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      part.position.set(...position);
      part.castShadow = true;
      part.receiveShadow = true;
      parent.add(part);
      return part;
    };

    const coffeeCounter = makeFurnitureGroup([-9.15, 0, 7]);
    addFurniturePart(coffeeCounter, [1.25, 0.82, 2.2], [0, 0.41, 0], breakRoomMetalMaterial);
    addFurniturePart(coffeeCounter, [1.38, 0.1, 2.32], [0, 0.87, 0], breakRoomWoodMaterial);

    const breakRoomTable = makeFurnitureGroup([-6.6, 0, 10.15]);
    addFurniturePart(breakRoomTable, [1.55, 0.12, 1.35], [0, 0.76, 0], breakRoomWoodMaterial);
    for (const x of [-0.66, 0.66]) {
      for (const z of [-0.56, 0.56]) {
        addFurniturePart(breakRoomTable, [0.09, 0.72, 0.09], [x, 0.36, z], breakRoomMetalMaterial);
      }
    }

    for (const position of [[-5.3, 0, 10.15], [-7.9, 0, 10.15]]) {
      const chair = makeFurnitureGroup(position);
      addFurniturePart(chair, [0.48, 0.12, 0.48], [0, 0.48, 0], breakRoomWoodMaterial);
      addFurniturePart(chair, [0.48, 0.62, 0.1], [0, 0.79, -0.19], breakRoomWoodMaterial);
      for (const x of [-0.18, 0.18]) {
        for (const z of [-0.17, 0.17]) {
          addFurniturePart(chair, [0.055, 0.48, 0.055], [x, 0.24, z], breakRoomMetalMaterial);
        }
      }
    }

    const breakRoomSign = document.createElement("canvas");
    breakRoomSign.width = 512;
    breakRoomSign.height = 128;
    const breakRoomSignContext = breakRoomSign.getContext("2d");
    breakRoomSignContext.fillStyle = "#342c23";
    breakRoomSignContext.fillRect(0, 0, breakRoomSign.width, breakRoomSign.height);
    breakRoomSignContext.strokeStyle = "#b99b6b";
    breakRoomSignContext.lineWidth = 6;
    breakRoomSignContext.strokeRect(8, 8, breakRoomSign.width - 16, breakRoomSign.height - 16);
    breakRoomSignContext.fillStyle = "#ead9b4";
    breakRoomSignContext.font = "bold 42px sans-serif";
    breakRoomSignContext.textAlign = "center";
    breakRoomSignContext.textBaseline = "middle";
    breakRoomSignContext.fillText("STAFF BREAK ROOM", 256, 64);
    const breakRoomSignTexture = new THREE.CanvasTexture(breakRoomSign);
    breakRoomSignTexture.colorSpace = THREE.SRGBColorSpace;
    const breakRoomSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.53),
      new THREE.MeshStandardMaterial({ map: breakRoomSignTexture, roughness: 0.76 })
    );
    breakRoomSignMesh.position.set(-9.94, 2.55, 8.8);
    breakRoomSignMesh.rotation.y = Math.PI / 2;
    scene.add(breakRoomSignMesh);

    for (const [width, depth, x, y, z] of [
      [7.92, 0.13, 0, 3.34, 4.42],
      [7.92, 0.13, 0, 3.34, 13.58],
      [0.13, 9.16, -3.92, 3.34, secondRoomCenterZ],
      [0.13, 9.16, 3.92, 3.34, secondRoomCenterZ],
    ]) {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(width, 0.09, depth),
        ceilingTrimMaterial
      );
      trim.position.set(x, y, z);
      trim.castShadow = true;
      trim.receiveShadow = true;
      scene.add(trim);
    }

    const storageMetalMaterial = new THREE.MeshStandardMaterial({
      color: 0x454744,
      metalness: 0.62,
      roughness: 0.56
    });
    const storageCrateMaterial = new THREE.MeshStandardMaterial({
      color: 0x584936,
      roughness: 0.9
    });
    for (const z of [7.2, 8.8, 10.4]) {
      const shelf = new THREE.Mesh(
        new THREE.BoxGeometry(0.82, 0.09, 1.42),
        storageMetalMaterial
      );
      shelf.position.set(3.43, 0.65 + (z === 8.8 ? 0.95 : 1.9), z);
      shelf.castShadow = true;
      shelf.receiveShadow = true;
      scene.add(shelf);
    }
    for (const x of [3.05, 3.81]) {
      const upright = new THREE.Mesh(
        new THREE.BoxGeometry(0.07, 2.55, 0.07),
        storageMetalMaterial
      );
      upright.position.set(x, 1.3, 8.8);
      upright.castShadow = true;
      scene.add(upright);
    }
    for (const [x, y, z, size] of [
      [3.42, 0.45, 7.3, 0.58],
      [3.42, 1.35, 8.9, 0.62],
      [3.42, 2.28, 10.35, 0.54],
    ]) {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(size, size * 0.72, size),
        storageCrateMaterial
      );
      crate.position.set(x, y, z);
      crate.castShadow = true;
      crate.receiveShadow = true;
      scene.add(crate);
    }

    const steelTexture = loadTexture(
      CONFIG.textures.steel.color,
      ...CONFIG.textures.steel.repeat
    );
    const steelNormal = loadSurfaceMap(
      CONFIG.textures.steel.normal,
      ...CONFIG.textures.steel.repeat
    );
    const steelMetallic = loadSurfaceMap(
      CONFIG.textures.steel.metallic,
      ...CONFIG.textures.steel.repeat
    );
    const steelRoughness = loadSurfaceMap(
      CONFIG.textures.steel.roughness,
      ...CONFIG.textures.steel.repeat
    );
    const broadcastSteelMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
      map: steelTexture,
      normalMap: steelNormal,
      metalnessMap: steelMetallic,
      roughnessMap: steelRoughness,
      color: 0xc4c7c4,
      metalness: 0.9,
      roughness: 0.28,
      envMapIntensity: 1.45,
      normalScale: new THREE.Vector2(0.72, 0.72),
      clearcoat: 0.28,
      clearcoatRoughness: 0.2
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
      normalScale: new THREE.Vector2(0.62, 0.62),
      clearcoat: 0.36,
      clearcoatRoughness: 0.22
    }), 0.012);
    const rackScreenMaterials = [
      new THREE.MeshStandardMaterial({
        color: 0x7bb69a,
        roughness: 0.3
      }),
      new THREE.MeshStandardMaterial({
        color: 0xc28b5a,
        roughness: 0.32
      })
    ];
    const rackControlMaterial = new THREE.MeshStandardMaterial({
      color: 0x474945,
      metalness: 0.78,
      roughness: 0.3
    });
    const rackAccentMaterial = new THREE.MeshStandardMaterial({
      color: 0xa18455,
      metalness: 0.84,
      roughness: 0.27
    });
    const rackFastenerGeometry = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10);
    const equipmentCollisionBounds = [];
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
        maxZ: bounds.max.z
      });
    };
    for (const furniture of breakRoomFurniture) {
      addEquipmentCollider(furniture);
    }
    const addEquipmentBox = (width, height, depth, x, y, z, material, parent = scene) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
      part.position.set(x, y, z);
      part.castShadow = true;
      part.receiveShadow = true;
      parent.add(part);
    };
    const addEquipmentKnob = (x, y, z, radius = 0.045, parent = scene) => {
      const knob = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius * 1.12, 0.045, 16),
        rackControlMaterial
      );
      knob.rotation.x = Math.PI / 2;
      knob.position.set(x, y, z);
      knob.castShadow = true;
      parent.add(knob);
      const indicator = new THREE.Mesh(
        new THREE.BoxGeometry(0.009, radius * 0.72, 0.008),
        rackAccentMaterial
      );
      indicator.position.set(x, y + radius * 0.22, z - 0.027);
      parent.add(indicator);
    };

    const transmitterConsole = new THREE.Group();
    transmitterConsole.position.set(-3.5, 0.7, 11.7);
    transmitterConsole.rotation.y = -Math.PI / 2;
    transmitterConsole.scale.set(1.25, 1.25, 1.2);
    scene.add(transmitterConsole);
    const addConsoleBox = (width, height, depth, x, y, z, material) => (
      addEquipmentBox(width, height, depth, x, y, z, material, transmitterConsole)
    );
    const addConsoleKnob = (x, y, z, radius = 0.045) => (
      addEquipmentKnob(x, y, z, radius, transmitterConsole)
    );
    addConsoleBox(3.6, 1.12, 0.62, 0, 0, 0, broadcastSteelMaterial);
    addConsoleBox(3.3, 0.44, 0.035, 0, 0.26, -0.33, rackEnamelMaterial);
    for (let channel = 0; channel < 3; channel++) {
      const x = (channel - 1) * 1.08;
      addConsoleBox(0.98, 0.38, 0.025, x, 0.26, -0.362, broadcastSteelMaterial);
      addConsoleBox(
        channel === 1 ? 0.62 : 0.43,
        channel === 1 ? 0.24 : 0.12,
        0.012,
        x,
        channel === 1 ? 0.31 : 0.335,
        -0.381,
        rackScreenMaterials[channel === 1 ? 1 : 0]
      );
      for (let control = 0; control < 4; control++) {
        addConsoleKnob(x - 0.34 + control * 0.105, 0.19, -0.392, 0.025);
      }
      for (let led = 0; led < 5; led++) {
        addConsoleBox(
          0.018,
          0.035 + (led % 2) * 0.018,
          0.012,
          x + 0.1 + led * 0.045,
          0.19,
          -0.383,
          rackScreenMaterials[led < 3 ? 0 : 1]
        );
      }
    }
    for (let grid = 0; grid < 4; grid++) {
      const x = -0.23 + grid * 0.15;
      addConsoleBox(0.006, 0.18, 0.005, x, 0.31, -0.391, rackControlMaterial);
    }
    for (let grid = 0; grid < 3; grid++) {
      addConsoleBox(0.52, 0.006, 0.005, 0, 0.25 + grid * 0.06, -0.391, rackControlMaterial);
    }
    const signalTrace = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.27, 0.29, -0.398),
      new THREE.Vector3(-0.19, 0.33, -0.398),
      new THREE.Vector3(-0.12, 0.28, -0.398),
      new THREE.Vector3(-0.04, 0.35, -0.398),
      new THREE.Vector3(0.04, 0.32, -0.398),
      new THREE.Vector3(0.12, 0.37, -0.398),
      new THREE.Vector3(0.2, 0.3, -0.398),
      new THREE.Vector3(0.27, 0.34, -0.398)
    ]);
    transmitterConsole.add(new THREE.Line(
      signalTrace,
      new THREE.LineBasicMaterial({ color: 0x9dffe0, transparent: true, opacity: 0.95 })
    ));
    for (let toggle = 0; toggle < 5; toggle++) {
      const x = -1.35 + toggle * 0.675;
      addConsoleBox(0.075, 0.045, 0.035, x, -0.22, -0.36, rackControlMaterial);
      const lever = new THREE.Mesh(
        new THREE.BoxGeometry(0.018, 0.12, 0.025),
        toggle === 2 ? rackAccentMaterial : broadcastSteelMaterial
      );
      lever.position.set(x, -0.15 + (toggle % 2) * 0.025, -0.385);
      lever.rotation.z = toggle % 2 ? -0.22 : 0.22;
      lever.castShadow = true;
      transmitterConsole.add(lever);
    }
    const valveRingMaterial = new THREE.MeshStandardMaterial({
      color: 0x9b4935,
      metalness: 0.72,
      roughness: 0.34
    });
    for (const x of [-1.47, 1.47]) {
      const valve = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 20), valveRingMaterial);
      valve.position.set(x, -0.32, -0.375);
      valve.castShadow = true;
      transmitterConsole.add(valve);
      for (let spoke = 0; spoke < 4; spoke++) {
        const angle = spoke * Math.PI / 4;
        const handle = new THREE.Mesh(
          new THREE.BoxGeometry(0.19, 0.018, 0.018),
          rackAccentMaterial
        );
        handle.position.set(x, -0.32, -0.375);
        handle.rotation.z = angle;
        transmitterConsole.add(handle);
      }
    }
    addEquipmentCollider(transmitterConsole);

    const rackPositions = [-1.62, 0, 1.62];
    for (let rackIndex = 0; rackIndex < rackPositions.length; rackIndex++) {
      const x = rackPositions[rackIndex];
      const rack = new THREE.Group();
      rack.position.y = -0.06;
      scene.add(rack);
      addEquipmentBox(0.12, 1.82, 0.045, x - 0.36, 1.55, 13.455, broadcastSteelMaterial, rack);
      addEquipmentBox(0.12, 1.82, 0.045, x + 0.36, 1.55, 13.455, broadcastSteelMaterial, rack);
      addEquipmentBox(1.16, 0.07, 0.62, x, 0.545, 13.16, broadcastSteelMaterial, rack);
      for (const side of [-1, 1]) {
        addEquipmentBox(0.075, 0.06, 0.56, x + side * 0.36, 0.47, 13.16, broadcastSteelMaterial, rack);
        addEquipmentBox(0.15, 0.36, 0.045, x + side * 0.36, 0.42, 13.455, rackEnamelMaterial, rack);
        for (const boltY of [0.3, 0.54]) {
          const anchor = new THREE.Mesh(
            new THREE.CylinderGeometry(0.027, 0.027, 0.02, 12),
            rackAccentMaterial
          );
          anchor.rotation.x = Math.PI / 2;
          anchor.position.set(x + side * 0.36, boltY, 13.4225);
          anchor.castShadow = true;
          rack.add(anchor);
        }
      }
      addEquipmentBox(1.13, 1.94, 0.54, x, 1.55, 13.16, broadcastSteelMaterial, rack);
      addEquipmentBox(1.03, 1.78, 0.035, x, 1.55, 12.878, rackEnamelMaterial, rack);
      for (const side of [-1, 1]) {
        addEquipmentBox(0.035, 1.68, 0.025, x + side * 0.47, 1.55, 12.85, broadcastSteelMaterial, rack);
        for (let screw = 0; screw < 8; screw++) {
          const screwY = 0.79 + screw * 0.215;
          const fastener = new THREE.Mesh(rackFastenerGeometry, rackAccentMaterial);
          fastener.rotation.x = Math.PI / 2;
          fastener.position.set(x + side * 0.47, screwY, 12.829);
          rack.add(fastener);
        }
      }

      for (let unit = 0; unit < 4; unit++) {
        const y = 0.89 + unit * 0.43;
        addEquipmentBox(0.84, 0.37, 0.025, x, y, 12.824, rackEnamelMaterial, rack);
        if (unit === 0) {
          addEquipmentBox(
            0.44,
            0.13,
            0.012,
            x,
            y + 0.04,
            12.805,
            rackScreenMaterials[rackIndex === 1 ? 1 : 0],
            rack
          );
          for (let bar = 0; bar < 6; bar++) {
            addEquipmentBox(
              0.025,
              0.035 + (bar % 3) * 0.018,
              0.009,
              x - 0.36 + bar * 0.064,
              y - 0.09,
              12.802,
              rackScreenMaterials[bar < 4 ? 0 : 1],
              rack
            );
          }
          addEquipmentKnob(x + 0.33, y - 0.07, 12.79, 0.035, rack);
        } else if (unit === 1 && rackIndex === 1) {
          for (let meter = 0; meter < 2; meter++) {
            const meterX = x - 0.19 + meter * 0.38;
            const gauge = new THREE.Mesh(
              new THREE.CylinderGeometry(0.075, 0.075, 0.018, 24),
              rackAccentMaterial
            );
            gauge.rotation.x = Math.PI / 2;
            gauge.position.set(meterX, y + 0.015, 12.797);
            rack.add(gauge);
            addEquipmentBox(0.09, 0.008, 0.008, meterX, y + 0.035, 12.783, rackScreenMaterials[1], rack);
          }
          addEquipmentKnob(x + 0.34, y - 0.09, 12.79, 0.035, rack);
        } else if (unit === 2 && rackIndex === 2) {
          for (let vent = 0; vent < 7; vent++) {
            addEquipmentBox(
              0.43,
              0.012,
              0.012,
              x - 0.11,
              y + 0.105 - vent * 0.032,
              12.802,
              rackControlMaterial,
              rack
            );
          }
          addEquipmentKnob(x + 0.34, y - 0.07, 12.79, 0.035, rack);
        } else {
          addEquipmentBox(0.42, 0.085, 0.012, x - 0.16, y + 0.035, 12.802, rackControlMaterial, rack);
          for (let control = 0; control < 3; control++) {
            addEquipmentKnob(x - 0.21 + control * 0.14, y - 0.1, 12.79, 0.027, rack);
          }
        }
      }
      addEquipmentCollider(rack);
    }

    const windowSillPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(8.4, 0.48),
      wainscotMaterial
    );
    windowSillPanel.position.set(3.96, 0.26, 0);
    windowSillPanel.rotation.y = -Math.PI / 2;
    scene.add(windowSillPanel);

    const trimMaterial = new THREE.MeshStandardMaterial({ color: 0x493522, roughness: 0.8 });
    for (const z of [-4.42, 4.42]) {
      for (const y of [0.11, 1.1]) {
        const segments = z > 0
          ? [{ width: 5, x: -1.5 }, { width: 1, x: 3.5 }]
          : [{ width: 8, x: 0 }];
        for (const segment of segments) {
          const trim = new THREE.Mesh(new THREE.BoxGeometry(segment.width, 0.1, 0.07), trimMaterial);
          trim.position.set(segment.x, y, z);
          scene.add(trim);
        }
      }
    }
    for (const x of [-3.92]) {
      for (const y of [0.11, 1.1]) {
        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 9), trimMaterial);
        trim.position.set(x, y, 0);
        scene.add(trim);
      }
    }

    const windowTrimMaterial = new THREE.MeshStandardMaterial({
      color: 0x493323,
      roughness: 0.68,
      metalness: 0.04
    });
    const windowWoodMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
      map: woodTexture,
      normalMap: woodNormal,
      roughnessMap: woodRoughness,
      color: 0x795b3c,
      roughness: 0.58,
      clearcoat: 0.16,
      clearcoatRoughness: 0.42
    }), 0, true);
    const windowBeadMaterial = new THREE.MeshStandardMaterial({
      color: 0x9a7852,
      roughness: 0.62
    });
    const windowBrassMaterial = new THREE.MeshStandardMaterial({
      color: 0x80683e,
      metalness: 0.72,
      roughness: 0.3
    });
    const addWindowPart = (width, height, depth, x, y, z, material) => {
      const part = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
      part.position.set(x, y, z);
      part.castShadow = true;
      part.receiveShadow = true;
      scene.add(part);
      return part;
    };

    for (const y of [0.59, 3.15]) {
      addWindowPart(0.2, 0.18, 8.55, 3.82, y, 0, windowTrimMaterial);
    }
    for (const z of [-4.25, 4.25]) {
      addWindowPart(0.2, 2.56, 0.18, 3.82, 1.87, z, windowTrimMaterial);
    }

    const windowSill = addWindowPart(
      0.38,
      0.11,
      8.62,
      3.76,
      0.57,
      0,
      windowWoodMaterial
    );
    windowSill.receiveShadow = true;
    addWindowPart(0.23, 0.07, 8.48, 3.82, 0.47, 0, windowTrimMaterial);
    addWindowPart(0.11, 0.09, 8.36, 3.84, 0.65, 0, windowBeadMaterial);

    for (const y of [0.69, 1.87, 3.05]) {
      addWindowPart(0.13, 0.1, 8.18, 3.9, y, 0, windowWoodMaterial);
      if (y !== 1.87) {
        addWindowPart(0.06, 0.035, 8.02, 3.86, y + (y < 1 ? 0.07 : -0.07), 0, windowBeadMaterial);
      }
    }
    for (const z of [-4.08, -2.04, 0, 2.04, 4.08]) {
      const meetingStile = z === 0;
      addWindowPart(
        0.13,
        2.38,
        meetingStile ? 0.15 : 0.11,
        3.9,
        1.87,
        z,
        windowWoodMaterial
      );
      if (!meetingStile) {
        addWindowPart(0.055, 2.2, 0.035, 3.855, 1.87, z, windowBeadMaterial);
      }
    }

    for (const z of [-3.98, 3.98]) {
      for (const y of [1.12, 2.62]) {
        addWindowPart(0.07, 0.24, 0.1, 3.77, y, z, windowBrassMaterial);
        addWindowPart(0.12, 0.045, 0.14, 3.72, y - 0.08, z, windowBrassMaterial);
        addWindowPart(0.12, 0.045, 0.14, 3.72, y + 0.08, z, windowBrassMaterial);
      }
    }
    for (const z of [-0.19, 0.19]) {
      addWindowPart(0.08, 0.12, 0.075, 3.78, 1.84, z, windowBrassMaterial);
      const latch = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, 0.18, 12),
        windowBrassMaterial
      );
      latch.rotation.z = Math.PI / 2;
      latch.position.set(3.72, 1.84, z);
      scene.add(latch);
    }

    const deskMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
      map: woodTexture,
      normalMap: woodNormal,
      roughnessMap: woodRoughness,
      color: 0x987047,
      roughness: 0.82,
      clearcoat: 0.24,
      clearcoatRoughness: 0.34
    }), 0, true);
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(7.86, 0.16, 0.92), deskMaterial);
    deskTop.position.set(0, 1.02, -4.02);
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    scene.add(deskTop);

    const cabinetMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
      map: woodTexture,
      normalMap: woodNormal,
      roughnessMap: woodRoughness,
      color: 0x765332,
      roughness: 0.88,
      clearcoat: 0.1,
      clearcoatRoughness: 0.5
    }), 0, true);
    const cabinetBody = new THREE.Mesh(new THREE.BoxGeometry(7.68, 0.82, 0.76), cabinetMaterial);
    cabinetBody.position.set(0, 0.49, -4.08);
    cabinetBody.castShadow = true;
    cabinetBody.receiveShadow = true;
    scene.add(cabinetBody);

    const cabinetFront = -3.69;
    const drawerMaterial = addSurfaceGrain(new THREE.MeshPhysicalMaterial({
      map: woodTexture,
      normalMap: woodNormal,
      roughnessMap: woodRoughness,
      color: 0x8c6841,
      roughness: 0.78,
      clearcoat: 0.14,
      clearcoatRoughness: 0.4
    }), 0, true);
    const handleMaterial = new THREE.MeshStandardMaterial({ color: 0x76664b, metalness: 0.78, roughness: 0.34 });
    for (const x of [-2.55, 0, 2.55]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.65, 0.055), drawerMaterial);
      door.position.set(x, 0.5, cabinetFront);
      door.castShadow = true;
      scene.add(door);

      for (const side of [-1, 1]) {
        const stile = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.59, 0.035), trimMaterial);
        stile.position.set(x + side * 1.1, 0.5, cabinetFront - 0.047);
        scene.add(stile);
      }
      for (const y of [0.2, 0.8]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.045, 0.035), trimMaterial);
        rail.position.set(x, y, cabinetFront - 0.047);
        scene.add(rail);
      }

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.045, 0.07), handleMaterial);
      handle.position.set(x, 0.5, cabinetFront - 0.085);
      scene.add(handle);
    }
    const toeKick = new THREE.Mesh(
      new THREE.BoxGeometry(7.6, 0.12, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x392c1f, roughness: 0.9 })
    );
    toeKick.position.set(0, 0.08, -3.67);
    scene.add(toeKick);

    const stoolSeat = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.4, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0x533d28, roughness: 0.85 })
    );
    stoolSeat.position.set(0, 0.68, -2.72);
    stoolSeat.castShadow = true;
    scene.add(stoolSeat);
    const stoolLegs = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, 0.58, 12), trimMaterial);
    stoolLegs.position.set(0, 0.36, -2.72);
    stoolLegs.castShadow = true;
    scene.add(stoolLegs);

    const signCanvas = document.createElement("canvas");
    signCanvas.width = 512;
    signCanvas.height = 160;
    const signContext = signCanvas.getContext("2d");
    signContext.fillStyle = "#27221b";
    signContext.fillRect(0, 0, 512, 160);
    signContext.strokeStyle = "#9c7345";
    signContext.lineWidth = 8;
    signContext.strokeRect(8, 8, 496, 144);
    signContext.textAlign = "center";
    signContext.textBaseline = "middle";
    signContext.font = "bold 62px Arial, sans-serif";
    signContext.fillStyle = "#e14b3f";
    signContext.fillText(CONFIG.signage.text, 256, 84);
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
        roughness: 0.9
      })
    );
    onAirSign.position.fromArray(CONFIG.signage.position);
    scene.add(onAirSign);
    const signGlow = new THREE.PointLight(0xb52a24, 1.8, 4.5, 2);
    signGlow.position.fromArray(CONFIG.signage.glowPosition);
    scene.add(signGlow);

    const outdoorGround = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 100),
      new THREE.MeshStandardMaterial({
        color: 0x171820,
        roughness: 0.94,
        side: THREE.DoubleSide
      })
    );
    outdoorGround.rotation.x = -Math.PI / 2;
    outdoorGround.position.set(48, -0.08, 0);
    outdoorGround.receiveShadow = true;
    scene.add(markAsOutdoor(outdoorGround));

    const random = (() => {
      let seed = 80421;
      return () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
    })();

    const snowbankMaterial = new THREE.MeshStandardMaterial({
      color: 0x171a20,
      roughness: 1
    });
    const snowbankGeometry = new THREE.IcosahedronGeometry(1, 1);
    for (let index = 0; index < 15; index++) {
      const bank = new THREE.Mesh(snowbankGeometry, snowbankMaterial);
      bank.position.set(8 + random() * 27, -0.28 + random() * 0.12, (random() - 0.5) * 28);
      bank.scale.set(1.3 + random() * 3.2, 0.22 + random() * 0.5, 1.2 + random() * 2.8);
      bank.receiveShadow = true;
      scene.add(markAsOutdoor(bank));
    }

    const treeCount = 250;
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

    for (let index = 0; index < treeCount; index++) {
      const x = 35 + random() * 78;
      const z = (random() - 0.5) * 110;
      const height = 4.5 + random() * 5.5;
      const crownSize = 1.5 + random() * 2.4;
      const base = Math.max(0, (42 - x) * 0.065);

      treeTransform.position.set(x, height / 2, z);
      treeTransform.scale.set(1, height, 1);
      treeTransform.rotation.set(0, random() * Math.PI, 0);
      treeTransform.updateMatrix();
      trunks.setMatrixAt(index, treeTransform.matrix);

      for (let cluster = 0; cluster < 3; cluster++) {
        const angle = (cluster / 3) * Math.PI * 2 + random() * 0.65;
        treeTransform.position.set(
          x + Math.cos(angle) * crownSize * 0.42,
          height - crownSize * 0.35 + random() * crownSize * 0.32 + base,
          z + Math.sin(angle) * crownSize * 0.42
        );
        const size = crownSize * (0.62 + random() * 0.38);
        treeTransform.scale.set(size, size * (0.72 + random() * 0.4), size);
        treeTransform.rotation.set(random() * 0.3, random() * Math.PI, random() * 0.3);
        treeTransform.updateMatrix();
        canopies.setMatrixAt(leafIndex, treeTransform.matrix);
        canopies.setColorAt(leafIndex, new THREE.Color(leafPalette[Math.floor(random() * leafPalette.length)]));
        leafIndex++;
      }
    }
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    scene.add(markAsOutdoor(trunks), markAsOutdoor(canopies));

    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0x9caec6 })
    );
    moon.position.set(72, 30, -37);
    moon.visible = false;
    scene.add(markAsOutdoor(moon));

    const starPositions = new Float32Array(180 * 3);
    for (let index = 0; index < 180; index++) {
      starPositions[index * 3] = 30 + random() * 90;
      starPositions[index * 3 + 1] = 10 + random() * 58;
      starPositions[index * 3 + 2] = (random() - 0.5) * 95;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
    const stars = markAsOutdoor(new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({ color: 0x515663, size: 0.09, sizeAttenuation: true })
    ));
    stars.visible = false;
    scene.add(stars);

    const lampPoleMaterial = new THREE.MeshStandardMaterial({ color: 0x343a3b, metalness: 0.72, roughness: 0.38 });
    const lampX = 16;
    const lampZ = -14.5;
    const lampPole = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.12, 5.5, 10), lampPoleMaterial);
    lampPole.position.set(lampX, 2.75, lampZ);
    scene.add(markAsOutdoor(lampPole));
    const lampArm = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.08), lampPoleMaterial);
    lampArm.position.set(lampX - 0.5, 5.43, lampZ);
    scene.add(markAsOutdoor(lampArm));
    const lampHead = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.34, 0.28, 12),
      new THREE.MeshStandardMaterial({ color: 0x292d2e, metalness: 0.45, roughness: 0.45 })
    );
    lampHead.position.set(lampX - 1.02, 5.25, lampZ);
    scene.add(markAsOutdoor(lampHead));
    const lampBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xdcb77c })
    );
    lampBulb.position.set(lampX - 1.02, 5.08, lampZ);
    scene.add(markAsOutdoor(lampBulb));
    const streetLamp = new THREE.PointLight(0xffc77d, outsideLighting.streetLampIntensity, 28, 1.8);
    streetLamp.position.set(lampX - 1.02, 5.05, lampZ);
    streetLamp.castShadow = false;
    streetLamp.layers.set(outdoorLayer);
    scene.add(streetLamp);

    const snowCount = 1900;
    const snowPositions = new Float32Array(snowCount * 3);
    for (let index = 0; index < snowCount; index++) {
      snowPositions[index * 3] = 4.3 + random() * 25;
      snowPositions[index * 3 + 1] = 0.2 + random() * 13;
      snowPositions[index * 3 + 2] = (random() - 0.5) * 19;
    }
    const snowGeometry = new THREE.BufferGeometry();
    snowGeometry.setAttribute("position", new THREE.BufferAttribute(snowPositions, 3));
    const snowfall = new THREE.Points(
      snowGeometry,
      new THREE.PointsMaterial({ color: 0x747b88, size: 0.06, transparent: true, opacity: 0.48, sizeAttenuation: true })
    );
    snowfall.frustumCulled = false;
    scene.add(markAsOutdoor(snowfall));

    const fitModel = (root, size, position, rotationY = 0) => {
      const bounds = new THREE.Box3().setFromObject(root);
      const dimensions = bounds.getSize(new THREE.Vector3());
      const largest = Math.max(dimensions.x, dimensions.y, dimensions.z);
      if (!Number.isFinite(largest) || largest <= 0) {
        throw new Error("A loaded room model has no measurable dimensions.");
      }
      root.scale.setScalar(size / largest);
      root.updateMatrixWorld(true);
      const fittedBounds = new THREE.Box3().setFromObject(root);
      const center = fittedBounds.getCenter(new THREE.Vector3());
      root.position.sub(center);
      root.position.y -= fittedBounds.min.y - center.y;
      root.position.add(new THREE.Vector3(...position));
      root.rotation.y = rotationY;
      root.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
            if (material.emissive) {
              material.emissive.set(0, 0, 0);
              material.emissiveIntensity = 0;
            }
          }
        }
      });
      scene.add(root);
    };

    const gltfLoader = new GLTFLoader();
    const loadModel = (path, size, position, rotationY = 0) => new Promise((resolve) => {
      gltfLoader.load(path, (gltf) => {
        try {
          fitModel(gltf.scene, size, position, rotationY);
          addEquipmentCollider(gltf.scene);
          resolve(gltf.scene);
        } catch (error) {
          console.error(`Could not place room model: ${path}`, error);
          resolve(null);
        }
      }, undefined, (error) => {
        console.error(`Could not load room model: ${path}`, error);
        resolve(null);
      });
    });

    const modelsReady = Promise.all(
      [...CONFIG.models, {
        source: "models/coffee_machine.glb",
        scale: 0.72,
        position: [-9.12, 0.92, 7],
      }].map(({ source, scale, position, rotationY }) => (
        loadModel(source, scale, position, rotationY)
      ))
    );

    const keys = new Set();
    let settingsOpen = false;
    let settingsReturnToGame = false;
    let mouseSensitivity = 1;
    let audioVolume = CONFIG.audio.volume;
    let yaw = 0;
    let pitch = 0;
    let previousTime = performance.now();
    const playerConfig = {
      ...CONFIG.scene.player,
      roomBounds: { ...CONFIG.scene.player.roomBounds, minX: -9.5 }
    };
    const playerHeight = playerConfig.height;
    const playerRadius = playerConfig.radius;
    let fallbackLook = false;
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    const movement = new THREE.Vector3();
    const clock = new THREE.Clock();
    let lampFlickerUntil = 0;
    let isDaytime = false;
    equipmentCollisionBounds.push({
      ...playerConfig.deskBounds,
      minY: 0,
      maxY: 1.1
    });
    const collisionWalls = [...CONFIG.scene.room.walls, ...breakRoomWalls];
    const overlapsWall = (x, z, playerTop) => collisionWalls.some((wall) => {
      const [width, height] = wall.size;
      const [wallX, wallY, wallZ] = wall.position;
      const wallBottom = wallY - height / 2;
      const wallTop = wallY + height / 2;
      if (wallBottom >= playerTop || wallTop <= 0) return false;

      const deltaX = x - wallX;
      const deltaZ = z - wallZ;
      const cosine = Math.cos(wall.rotationY);
      const sine = Math.sin(wall.rotationY);
      const localX = deltaX * cosine - deltaZ * sine;
      const localZ = deltaX * sine + deltaZ * cosine;
      const nearestX = THREE.MathUtils.clamp(localX, -width / 2, width / 2);
      return (localX - nearestX) ** 2 + localZ ** 2 < playerRadius ** 2;
    });
    const overlapsEquipment = (x, z, playerBottom, playerTop) => equipmentCollisionBounds.some((bounds) => {
      if (bounds.minY >= playerTop || bounds.maxY <= playerBottom) return false;
      const nearestX = THREE.MathUtils.clamp(x, bounds.minX, bounds.maxX);
      const nearestZ = THREE.MathUtils.clamp(z, bounds.minZ, bounds.maxZ);
      return (x - nearestX) ** 2 + (z - nearestZ) ** 2 < playerRadius ** 2;
    });

    const updateCamera = (delta) => {
      camera.rotation.order = "YXZ";
      camera.rotation.y = yaw;
      camera.rotation.x = pitch;
      forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      right.set(Math.cos(yaw), 0, -Math.sin(yaw));
      movement.set(0, 0, 0);
      const crouching = controls.crouch.some((code) => keys.has(code));
      if (controls.movement.forward.some((code) => keys.has(code))) movement.add(forward);
      if (controls.movement.backward.some((code) => keys.has(code))) movement.sub(forward);
      if (controls.movement.right.some((code) => keys.has(code))) movement.add(right);
      if (controls.movement.left.some((code) => keys.has(code))) movement.sub(right);
      if (movement.lengthSq() > 0) {
        movement.normalize().multiplyScalar((crouching ? playerConfig.crouchSpeed : playerConfig.walkSpeed) * delta);
        const nextX = THREE.MathUtils.clamp(
          camera.position.x + movement.x,
          playerConfig.roomBounds.minX,
          playerConfig.roomBounds.maxX
        );
        const nextZ = THREE.MathUtils.clamp(
          camera.position.z + movement.z,
          playerConfig.roomBounds.minZ,
          playerConfig.roomBounds.maxZ
        );
        const playerBottom = camera.position.y - (crouching ? playerConfig.crouchHeight : playerHeight);
        const playerTop = camera.position.y;
        if (
          !overlapsEquipment(nextX, camera.position.z, playerBottom, playerTop) &&
          !overlapsWall(nextX, camera.position.z, playerTop)
        ) {
          camera.position.x = nextX;
        }
        if (
          !overlapsEquipment(camera.position.x, nextZ, playerBottom, playerTop) &&
          !overlapsWall(camera.position.x, nextZ, playerTop)
        ) {
          camera.position.z = nextZ;
        }
      }
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        crouching ? playerConfig.crouchHeight : playerHeight,
        12,
        delta
      );

    };

    const updateWorldPrompt = () => {
      worldPrompt.hidden = true;
    };

    const animate = (time) => {
      requestAnimationFrame(animate);
      const delta = Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      if (settingsOpen) {
        renderer.render(scene, camera);
        return;
      }
      updateCamera(delta);
      updateWorldPrompt();
      const targetFov = defaultFov / zoomLevel;
      const nextFov = THREE.MathUtils.damp(camera.fov, targetFov, 10, delta);
      if (Math.abs(nextFov - camera.fov) > 0.01) {
        camera.fov = nextFov;
        camera.updateProjectionMatrix();
      }
      const elapsed = clock.getElapsedTime();
      if (flashlightOn && flashlightBatteryDepleting) {
        flashlightBattery = Math.max(
          0,
          flashlightBattery - (delta * 100) / flashlightConfig.batteryDurationSeconds
        );
        if (flashlightBattery <= 0) setFlashlightOn(false);
      }
      if (Math.ceil(flashlightBattery) !== displayedBattery) updateFlashlightStatus();
      const flashlightOutput = flashlightBattery >= 50
        ? 1
        : Math.pow(flashlightBattery / 50, 1.65);
      flashlight.intensity = flashlightConfig.intensity * flashlightOutput;
      flashlightHotspot.intensity = flashlightConfig.hotspotIntensity * flashlightOutput;
      if (flashlightOn) {
        flashlightLensMaterial.color.setRGB(
          0.2 + flashlightOutput * 0.8,
          0.18 + flashlightOutput * 0.72,
          0.16 + flashlightOutput * 0.58
        );
      } else {
        flashlightLensMaterial.color.setHex(0x34312b);
      }
      if (random() < delta * 0.75) lampFlickerUntil = elapsed + 0.045 + random() * 0.1;
      const lampFlicker = elapsed < lampFlickerUntil ? 0.08 : (random() < 0.018 ? 0.55 : 1);
      streetLamp.intensity = isDaytime ? 0 : outsideLighting.streetLampIntensity * lampFlicker;
      lampBulb.material.color.setHex(isDaytime
        ? 0x746e64
        : (lampFlicker < 0.2 ? 0x625747 : 0xdcb77c));
      const snow = snowGeometry.attributes.position;
      for (let index = 0; index < snowCount; index++) {
        const offset = index * 3;
        snow.array[offset] += delta * 0.28;
        snow.array[offset + 1] -= delta * (0.8 + (index % 7) * 0.09);
        snow.array[offset + 2] += delta * 0.12;
        if (snow.array[offset + 1] < 0.15) {
          snow.array[offset] = 4.3 + random() * 25;
          snow.array[offset + 1] = 12 + random() * 2;
          snow.array[offset + 2] = (random() - 0.5) * 19;
        }
      }
      snow.needsUpdate = true;
      const ceilingIntensity = extraLightingEnabled
        ? ceilingLightConfig.extraIntensity
        : ceilingLightConfig.intensity;
      for (const light of ceilingLights) light.intensity = ceilingIntensity;
      ceilingFixtureMaterial.emissiveIntensity = extraLightingEnabled
        ? ceilingLightConfig.extraFixtureEmissiveIntensity
        : ceilingLightConfig.fixtureEmissiveIntensity;
      renderer.render(scene, camera);
    };
    requestAnimationFrame(animate);

    let previousSettingsFocus = null;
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
      settingsReturnToGame = startScreen.classList.contains("is-hidden") || fallbackLook ||
        document.pointerLockElement === renderer.domElement;
      settingsOpen = true;
      keys.clear();
      settingsScreen.classList.remove("is-hidden");
      previousSettingsFocus = document.activeElement;
      settingsTabs.find((tab) => tab.getAttribute("aria-selected") === "true").focus();
      if (document.pointerLockElement === renderer.domElement) document.exitPointerLock();
    };
    const closeSettings = () => {
      if (!settingsOpen) return;
      settingsOpen = false;
      settingsScreen.classList.add("is-hidden");
      if (previousSettingsFocus && typeof previousSettingsFocus.focus === "function") previousSettingsFocus.focus();
      if (settingsReturnToGame) {
        if (typeof renderer.domElement.requestPointerLock === "function") {
          renderer.domElement.requestPointerLock();
        } else {
          fallbackLook = true;
        }
      }
      settingsReturnToGame = false;
    };

    const applyGraphicsSettings = () => {
      const performance = graphicsSettings.performance;
      const shadersEnabled = graphicsSettings.shaders && !performance;
      const shadowsEnabled = graphicsSettings.shadows && !performance;
      const fogEnabled = graphicsSettings.fog && !performance;
      const grainEnabled = graphicsSettings.grain && !performance;

      if (surfaceShadersEnabled !== shadersEnabled) {
        surfaceShadersEnabled = shadersEnabled;
        for (const material of surfaceShaderMaterials) material.needsUpdate = true;
      }
      if (renderer.shadowMap.enabled !== shadowsEnabled) {
        renderer.shadowMap.enabled = shadowsEnabled;
        renderer.shadowMap.needsUpdate = true;
      }
      scene.fog = fogEnabled ? roomFog : null;
      grainOverlay.classList.toggle("is-disabled", !grainEnabled);
      const pixelRatio = getPixelRatio();
      if (renderer.getPixelRatio() !== pixelRatio) {
        renderer.setPixelRatio(pixelRatio);
        renderer.setSize(innerWidth, innerHeight);
      }

      for (const toggle of document.querySelectorAll(".setting-toggle")) {
        const setting = toggle.dataset.setting;
        const enabled = setting === "performance"
          ? performance
          : graphicsSettings[setting] && !performance;
        toggle.setAttribute("aria-pressed", String(enabled));
      }
    };

    for (const tab of settingsTabs) {
      tab.addEventListener("click", () => selectSettingsTab(tab));
      tab.addEventListener("keydown", (event) => {
        const currentIndex = settingsTabs.indexOf(tab);
        let nextIndex = currentIndex;
        if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % settingsTabs.length;
        else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + settingsTabs.length) % settingsTabs.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = settingsTabs.length - 1;
        else return;
        event.preventDefault();
        settingsTabs[nextIndex].focus();
        selectSettingsTab(settingsTabs[nextIndex]);
      });
    }

    for (const toggle of document.querySelectorAll(".setting-toggle")) {
      toggle.addEventListener("click", () => {
        const enabled = toggle.getAttribute("aria-pressed") !== "true";
        const setting = toggle.dataset.setting;
        if (setting === "performance") {
          graphicsSettings.performance = enabled;
        } else {
          graphicsSettings.performance = false;
          graphicsSettings[setting] = enabled;
        }
        applyGraphicsSettings();
      });
    }

    sensitivityInput.addEventListener("input", () => {
      mouseSensitivity = Number(sensitivityInput.value);
      sensitivityValue.value = `${mouseSensitivity.toFixed(1)}Ã—`;
    });
    volumeInput.value = String(Math.round(audioVolume * 100));
    volumeValue.value = `${volumeInput.value}%`;
    ambience.volume = audioVolume;
    volumeInput.addEventListener("input", () => {
      audioVolume = Number(volumeInput.value) / 100;
      ambience.volume = audioVolume;
      volumeValue.value = `${volumeInput.value}%`;
    });
    settingsCloseButton.addEventListener("click", closeSettings);
    settingsDoneButton.addEventListener("click", closeSettings);
    developerForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const command = CONFIG.developer.commands.find(
        ({ input }) => input.toLowerCase() === developerInput.value.trim().toLowerCase()
      );
      if (!command) {
        developerOutput.textContent = CONFIG.developer.invalidCommandMessage;
        return;
      }

      if (command.action === "extraLighting") {
        extraLightingEnabled = true;
      } else if (command.action === "normalLighting") {
        extraLightingEnabled = false;
      } else if (command.action === "day") {
        isDaytime = true;
        scene.background.setHex(outsideLighting.dayBackgroundColor);
        moon.visible = false;
        stars.visible = false;
      } else if (command.action === "night") {
        isDaytime = false;
        scene.background.setHex(CONFIG.scene.backgroundColor);
        moon.visible = true;
        stars.visible = true;
      } else if (command.action === "infiniteFlash") {
        flashlightBatteryDepleting = false;
      } else if (command.action === "normalFlash") {
        flashlightBatteryDepleting = true;
      } else {
        console.error(`Unsupported developer command action: ${command.action}`);
        developerOutput.textContent = "This command is not available.";
        return;
      }
      developerOutput.textContent = command.successMessage;
      developerInput.value = "";
    });

    enterButton.addEventListener("click", () => {
      ambience.volume = audioVolume;
      ambience.play().catch((error) => {
        console.error("Could not start the background music.", error);
        loadingLabel.textContent = CONFIG.intro.audioErrorLabel;
      });
      if (typeof renderer.domElement.requestPointerLock === "function") {
        renderer.domElement.requestPointerLock();
      } else {
        fallbackLook = true;
        startScreen.classList.add("is-hidden");
        flashlightStatus.hidden = false;
      }
    });
    document.addEventListener("pointerlockchange", () => {
      const isLocked = document.pointerLockElement === renderer.domElement;
      if (isLocked) fallbackLook = false;
      if (!settingsOpen) startScreen.classList.toggle("is-hidden", isLocked || fallbackLook);
      flashlightStatus.hidden = !(isLocked || fallbackLook);
    });
    document.addEventListener("pointerlockerror", (event) => {
      console.warn("Pointer lock is unavailable; using mouse-look without pointer capture.", event);
      fallbackLook = true;
      if (!settingsOpen) startScreen.classList.add("is-hidden");
      flashlightStatus.hidden = false;
    });
    document.addEventListener("mousemove", (event) => {
      if (settingsOpen) return;
      if (document.pointerLockElement !== renderer.domElement && !fallbackLook) return;
      yaw -= event.movementX * 0.0022 * mouseSensitivity;
      pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.002 * mouseSensitivity, -1.35, 1.35);
    });
    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const isTyping = target instanceof HTMLElement && (
        target.isContentEditable || target.matches("input:not([type='range']), textarea, select")
      );
      if (controls.settings.includes(event.code) && !event.repeat && !isTyping) {
        event.preventDefault();
        if (settingsOpen) closeSettings();
        else openSettings();
        return;
      }
      if (settingsOpen) {
        if (controls.closeSettings.includes(event.code)) {
          event.preventDefault();
          closeSettings();
        } else if (event.key === "Tab") {
          const focusable = [...settingsScreen.querySelectorAll("button:not([disabled]), input:not([disabled])")];
          const first = focusable[0];
          const last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
        return;
      }
      if (!event.repeat && controls.flashlight.includes(event.code) &&
        (document.pointerLockElement === renderer.domElement || fallbackLook)) {
        setFlashlightOn(!flashlightOn);
      }
      if (controls.interact.includes(event.code)) {
        return;
      }
      keys.add(event.code);
      if (!event.repeat && (document.pointerLockElement === renderer.domElement || fallbackLook)) {
        if (controls.zoom.includes(event.code)) {
          zoomLevel = zoomLevel >= 3 ? 1 : zoomLevel + 1;
        }
      }
      const configuredKeys = [
        ...Object.values(controls.movement).flat(),
        ...controls.crouch,
        ...controls.interact,
        ...controls.flashlight,
        ...controls.zoom,
      ];
      if (event.code === "Space" || configuredKeys.includes(event.code)) event.preventDefault();
    });
    document.addEventListener("keyup", (event) => {
      keys.delete(event.code);
    });
    window.addEventListener("blur", () => keys.clear());
    window.addEventListener("resize", () => {
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(innerWidth, innerHeight);
      renderer.setPixelRatio(getPixelRatio());
    });

    modelsReady.then(async () => {
      try {
        await renderer.compileAsync(scene, camera);
        renderer.render(scene, camera);
      } catch (error) {
        console.error("Could not precompile room lighting.", error);
      } finally {
        enterButton.disabled = false;
        loadingLabel.textContent = CONFIG.intro.readyLabel;
      }
    });
  