const makeMaterial = (THREE, color, options = {}) => new THREE.MeshStandardMaterial({
  color,
  roughness: 0.72,
  ...options,
});

const addBox = (THREE, parent, size, position, material) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const addCylinder = (THREE, parent, radiusTop, radiusBottom, height, position, material, segments = 16) => {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
    material
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
};

const addRadio = (THREE, group, materials) => {
  const { bakelite, dark, brass, glow } = materials;
  addBox(THREE, group, [0.88, 0.42, 0.34], [0, 0.22, 0], bakelite);
  addBox(THREE, group, [0.82, 0.34, 0.018], [0, 0.23, -0.18], dark);
  addBox(THREE, group, [0.28, 0.12, 0.012], [-0.19, 0.3, -0.194], glow);
  addBox(THREE, group, [0.16, 0.018, 0.009], [-0.19, 0.24, -0.203], brass);
  addBox(THREE, group, [0.13, 0.014, 0.009], [-0.19, 0.27, -0.203], brass);

  for (let bar = 0; bar < 6; bar++) {
    addBox(THREE, group, [0.16, 0.009, 0.01], [0.25, 0.34 - bar * 0.038, -0.195], brass);
  }
  for (const x of [-0.34, 0.35]) {
    const knob = addCylinder(THREE, group, 0.054, 0.06, 0.045, [x, 0.2, -0.208], brass);
    knob.rotation.x = Math.PI / 2;
    const center = addCylinder(THREE, group, 0.012, 0.012, 0.048, [x, 0.2, -0.235], dark, 12);
    center.rotation.x = Math.PI / 2;
  }
  addBox(THREE, group, [0.72, 0.025, 0.035], [0, 0.035, 0.02], dark);

  const antenna = addCylinder(THREE, group, 0.009, 0.014, 1, [0.31, 0.7, 0.08], brass, 8);
  const direction = new THREE.Vector3(0.13, 0.48, 0).normalize();
  antenna.scale.y = 0.5;
  antenna.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);
};

const addComputer = (THREE, group, materials) => {
  const { caseColor, dark, key, brass } = materials;
  addBox(THREE, group, [0.8, 0.48, 0.43], [0, 0.42, 0], caseColor);
  addBox(THREE, group, [0.67, 0.34, 0.018], [0, 0.44, -0.222], dark);

  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 512;
  screenCanvas.height = 256;
  const context = screenCanvas.getContext("2d");
  if (context) {
    context.fillStyle = "#13211c";
    context.fillRect(0, 0, 512, 256);
    context.fillStyle = "#8fc19d";
    context.font = "bold 28px monospace";
    context.fillText("HOLLOWAY COUNTY", 30, 58);
    context.fillStyle = "#d4a36a";
    context.font = "bold 42px monospace";
    context.fillText("88.4", 30, 122);
    context.fillStyle = "#8fc19d";
    context.font = "20px monospace";
    context.fillText("SIGNAL LOST", 30, 178);
    context.fillRect(30, 204, 452, 3);
    context.fillStyle = "#597563";
    context.fillRect(30, 204, 118, 3);
  }
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  const screenFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.61, 0.28),
    new THREE.MeshStandardMaterial({
      map: screenTexture,
      emissive: 0x365b40,
      emissiveMap: screenTexture,
      emissiveIntensity: 0.8,
      roughness: 0.42,
    })
  );
  screenFace.position.set(0, 0.44, -0.236);
  group.add(screenFace);

  addBox(THREE, group, [0.32, 0.08, 0.2], [0, 0.14, 0.02], caseColor);
  addBox(THREE, group, [0.92, 0.045, 0.32], [0, 0.035, -0.34], caseColor);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 11; column++) {
      if (row === 2 && column > 3 && column < 8) continue;
      addBox(
        THREE,
        group,
        [0.052, 0.018, 0.045],
        [-0.39 + column * 0.075, 0.068, -0.45 + row * 0.075],
        key
      );
    }
  }
  addBox(THREE, group, [0.18, 0.014, 0.048], [0, 0.068, -0.375], brass);
};

const addCoffeeMachine = (THREE, group, materials) => {
  const { enamel, dark, steel, brass, glass, glow } = materials;
  addBox(THREE, group, [0.5, 0.16, 0.37], [0, 0.09, 0], dark);
  addBox(THREE, group, [0.42, 0.48, 0.27], [0, 0.39, 0.025], enamel);
  addBox(THREE, group, [0.35, 0.18, 0.025], [0, 0.46, -0.125], dark);
  addBox(THREE, group, [0.23, 0.1, 0.012], [0, 0.47, -0.145], steel);
  addBox(THREE, group, [0.045, 0.045, 0.014], [-0.12, 0.47, -0.16], glow);
  for (const x of [-0.055, 0.055]) {
    const button = addCylinder(THREE, group, 0.025, 0.025, 0.025, [x, 0.32, -0.15], brass, 12);
    button.rotation.x = Math.PI / 2;
  }

  addCylinder(THREE, group, 0.16, 0.16, 0.08, [0, 0.68, 0.02], steel, 24);
  addBox(THREE, group, [0.35, 0.025, 0.26], [0, 0.18, -0.18], steel);
  for (let slot = 0; slot < 7; slot++) {
    addBox(THREE, group, [0.012, 0.006, 0.16], [-0.14 + slot * 0.047, 0.196, -0.18], dark);
  }

  const carafe = addCylinder(THREE, group, 0.105, 0.13, 0.2, [0, 0.32, -0.26], glass, 20);
  carafe.scale.x = 1.2;
  addCylinder(THREE, group, 0.11, 0.11, 0.025, [0, 0.43, -0.26], dark, 20);
  const handle = new THREE.Mesh(
    new THREE.TorusGeometry(0.09, 0.018, 8, 20, Math.PI),
    dark
  );
  handle.rotation.z = Math.PI / 2;
  handle.position.set(0.13, 0.32, -0.26);
  handle.castShadow = true;
  group.add(handle);
};

export const createRoomModels = (THREE, scene, placements, addCollider) => {
  const palettes = {
    radio: {
      bakelite: makeMaterial(THREE, 0x33231d, { metalness: 0.18, roughness: 0.48 }),
      dark: makeMaterial(THREE, 0x100f0d, { roughness: 0.5 }),
      brass: makeMaterial(THREE, 0x987448, { metalness: 0.72, roughness: 0.34 }),
      glow: makeMaterial(THREE, 0xa6573b, { emissive: 0x48150c, emissiveIntensity: 0.35 }),
    },
    computer: {
      caseColor: makeMaterial(THREE, 0x746b55, { roughness: 0.82 }),
      dark: makeMaterial(THREE, 0x181a17, { roughness: 0.58 }),
      key: makeMaterial(THREE, 0x39372e, { roughness: 0.82 }),
      brass: makeMaterial(THREE, 0x967447, { metalness: 0.62, roughness: 0.38 }),
    },
    coffee: {
      enamel: makeMaterial(THREE, 0x343936, { metalness: 0.38, roughness: 0.43 }),
      dark: makeMaterial(THREE, 0x171a18, { roughness: 0.47 }),
      steel: makeMaterial(THREE, 0x77756a, { metalness: 0.74, roughness: 0.33 }),
      brass: makeMaterial(THREE, 0x99764b, { metalness: 0.66, roughness: 0.35 }),
      glass: makeMaterial(THREE, 0x5d6658, { metalness: 0.08, roughness: 0.22, transparent: true, opacity: 0.68 }),
      glow: makeMaterial(THREE, 0xb64c36, { emissive: 0x66170e, emissiveIntensity: 0.65 }),
    },
  };
  const builders = { radio: addRadio, computer: addComputer, coffee: addCoffeeMachine };

  for (const { type, position } of placements) {
    const builder = builders[type];
    if (!builder) continue;
    const group = new THREE.Group();
    group.name = `Handmade ${type}`;
    builder(THREE, group, palettes[type]);
    group.position.set(...position);
    scene.add(group);
    addCollider?.(group);
  }
};

export function createBreakerPanel(THREE, id, labelText) {
  const group = new THREE.Group();
  const cabinetMat = makeMaterial(THREE, 0x2c3032, { metalness: 0.68, roughness: 0.44 });
  const darkMat = makeMaterial(THREE, 0x131517, { roughness: 0.6 });
  const brassMat = makeMaterial(THREE, 0x9c7c48, { metalness: 0.78, roughness: 0.3 });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xc24334,
    emissive: 0x9c2016,
    emissiveIntensity: 1.4,
    roughness: 0.3,
  });

  addBox(THREE, group, [0.56, 0.74, 0.16], [0, 0, 0], cabinetMat);
  addBox(THREE, group, [0.46, 0.62, 0.03], [0, 0, 0.085], darkMat);

  const leverPivot = new THREE.Group();
  leverPivot.position.set(0.2, -0.05, 0.09);
  const arm = addBox(THREE, leverPivot, [0.04, 0.24, 0.04], [0.06, 0.1, 0], brassMat);
  arm.castShadow = false;
  const grip = addBox(THREE, leverPivot, [0.09, 0.055, 0.055], [0.06, 0.22, 0], makeMaterial(THREE, 0x9b372c, { roughness: 0.5 }));
  grip.castShadow = false;
  leverPivot.rotation.x = 0.65;
  group.add(leverPivot);

  const led = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), ledMat);
  led.position.set(-0.14, 0.2, 0.11);
  group.add(led);

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#181818";
    ctx.fillRect(0, 0, 256, 64);
    ctx.fillStyle = "#e4d7c5";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "center";
    ctx.fillText(labelText, 128, 39);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.1),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  plate.position.set(0, -0.2, 0.105);
  group.add(plate);

  return {
    id,
    group,
    setEngaged(engaged) {
      leverPivot.rotation.x = engaged ? -0.65 : 0.65;
      ledMat.color.setHex(engaged ? 0x5cc484 : 0xc24334);
      ledMat.emissive.setHex(engaged ? 0x2d8a4e : 0x9c2016);
    },
  };
}

export function createSteamValve(THREE, id) {
  const group = new THREE.Group();
  const ironMat = makeMaterial(THREE, 0x3b4042, { metalness: 0.72, roughness: 0.48 });
  const wheelMat = makeMaterial(THREE, 0x9c3d32, { metalness: 0.45, roughness: 0.42 });
  const pipe = addCylinder(THREE, group, 0.085, 0.085, 1.5, [0, 0, 0], ironMat, 12);
  pipe.castShadow = false;
  const collar = addCylinder(THREE, group, 0.12, 0.12, 0.14, [0, 0, 0], ironMat, 12);
  collar.rotation.x = Math.PI / 2;

  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(0, 0, 0.16);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.028, 10, 20), wheelMat);
  wheelGroup.add(rim);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.025, 0.025), wheelMat);
    spoke.rotation.z = (i * Math.PI) / 3;
    wheelGroup.add(spoke);
  }
  group.add(wheelGroup);

  return {
    id,
    group,
    wheelGroup,
    setSealed(sealed) {
      wheelGroup.rotation.z = sealed ? Math.PI * 1.4 : 0;
      wheelMat.color.setHex(sealed ? 0x4c8d64 : 0x9c3d32);
    },
  };
}

export function createRemotePlayerAvatar(THREE, playerId, name) {
  const group = new THREE.Group();
  group.name = `RemotePlayer-${playerId}`;

  const coatMat = makeMaterial(THREE, 0x2f3b44, { roughness: 0.8 });
  const gearMat = makeMaterial(THREE, 0x1c1e22, { roughness: 0.65, metalness: 0.35 });
  const visorMat = new THREE.MeshStandardMaterial({
    color: 0xb9d0d6,
    emissive: 0x3a5d66,
    emissiveIntensity: 0.45,
    roughness: 0.2,
    metalness: 0.5,
  });

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.24, 0.78, 12), coatMat);
  torso.position.y = 0.98;
  torso.castShadow = false;
  bodyGroup.add(torso);

  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.62, 10), gearMat);
  legs.position.y = 0.31;
  bodyGroup.add(legs);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.52, 0);
  bodyGroup.add(headPivot);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), gearMat);
  headPivot.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.075, 0.09), visorMat);
  visor.position.set(0, 0.02, -0.13);
  headPivot.add(visor);

  const torch = new THREE.Mesh(
    new THREE.CylinderGeometry(0.026, 0.032, 0.22, 10),
    makeMaterial(THREE, 0x44494c, { metalness: 0.8, roughness: 0.25 })
  );
  torch.rotation.x = Math.PI / 2;
  torch.position.set(0.25, -0.15, -0.22);
  headPivot.add(torch);

  // Subtle volumetric beam cone + non-shadow PointLight so teammates illuminate dark corridors cleanly
  const beamGeo = new THREE.ConeGeometry(0.95, 5.4, 16, 1, true);
  beamGeo.translate(0, -2.7, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffebd0,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beamCone = new THREE.Mesh(beamGeo, beamMat);
  beamCone.position.set(0.25, -0.15, -0.34);
  headPivot.add(beamCone);

  const torchLight = new THREE.PointLight(0xffebd0, 3.2, 6.5, 2);
  torchLight.position.set(0.25, -0.15, -1.6);
  torchLight.castShadow = false;
  headPivot.add(torchLight);

  // Callsign sprite
  const labelCanvas = document.createElement("canvas");
  labelCanvas.width = 256;
  labelCanvas.height = 64;
  const ctx = labelCanvas.getContext("2d");
  const drawLabel = (text) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = "rgba(8, 7, 8, 0.75)";
    ctx.fillRect(16, 12, 224, 40);
    ctx.strokeStyle = "rgba(209, 138, 120, 0.7)";
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 12, 224, 40);
    ctx.fillStyle = "#e6ddd3";
    ctx.font = "bold 21px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.slice(0, 16), 128, 33);
  };
  drawLabel(name || "Operative");
  const labelTex = new THREE.CanvasTexture(labelCanvas);
  labelTex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex, transparent: true }));
  sprite.position.set(0, 1.94, 0);
  sprite.scale.set(0.95, 0.24, 1);
  group.add(sprite);

  return {
    group,
    setState(state) {
      group.position.set(state.x, state.y - (state.crouch ? 0.98 : 1.62), state.z);
      group.rotation.y = state.yaw;
      headPivot.rotation.x = state.pitch;
      bodyGroup.scale.y = state.crouch ? 0.68 : 1;
      beamCone.visible = Boolean(state.flashlightOn);
      torchLight.visible = Boolean(state.flashlightOn);
      if (state.name) {
        drawLabel(state.name);
        labelTex.needsUpdate = true;
      }
    },
    dispose() {
      labelTex.dispose();
    },
  };
}
