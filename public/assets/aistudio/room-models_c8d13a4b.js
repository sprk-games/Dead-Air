const makeMaterial = (THREE, color, options = {}) => new THREE.MeshStandardMaterial({
  color,
  roughness: 0.72,
  ...options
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
  if (!context) throw new Error("Could not create the computer screen texture.");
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
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  const screenFace = new THREE.Mesh(
    new THREE.PlaneGeometry(0.61, 0.28),
    new THREE.MeshStandardMaterial({
      map: screenTexture,
      emissive: 0x365b40,
      emissiveMap: screenTexture,
      emissiveIntensity: 0.8,
      roughness: 0.42
    })
  );
  screenFace.position.set(0, 0.44, -0.236);
  group.add(screenFace);

  addBox(THREE, group, [0.32, 0.08, 0.2], [0, 0.14, 0.02], caseColor);
  addBox(THREE, group, [0.92, 0.045, 0.32], [0, 0.035, -0.34], caseColor);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 11; column++) {
      const width = row === 2 && column > 3 && column < 8 ? 0.09 : 0.052;
      if (row === 2 && column > 3 && column < 8) continue;
      addBox(
        THREE,
        group,
        [width, 0.018, 0.045],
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
      glow: makeMaterial(THREE, 0xa6573b, { emissive: 0x48150c, emissiveIntensity: 0.35 })
    },
    computer: {
      caseColor: makeMaterial(THREE, 0x746b55, { roughness: 0.82 }),
      dark: makeMaterial(THREE, 0x181a17, { roughness: 0.58 }),
      key: makeMaterial(THREE, 0x39372e, { roughness: 0.82 }),
      brass: makeMaterial(THREE, 0x967447, { metalness: 0.62, roughness: 0.38 })
    },
    coffee: {
      enamel: makeMaterial(THREE, 0x343936, { metalness: 0.38, roughness: 0.43 }),
      dark: makeMaterial(THREE, 0x171a18, { roughness: 0.47 }),
      steel: makeMaterial(THREE, 0x77756a, { metalness: 0.74, roughness: 0.33 }),
      brass: makeMaterial(THREE, 0x99764b, { metalness: 0.66, roughness: 0.35 }),
      glass: makeMaterial(THREE, 0x5d6658, { metalness: 0.08, roughness: 0.22, transparent: true, opacity: 0.68 }),
      glow: makeMaterial(THREE, 0xb64c36, { emissive: 0x66170e, emissiveIntensity: 0.65 })
    }
  };
  const builders = { radio: addRadio, computer: addComputer, coffee: addCoffeeMachine };

  for (const { type, position } of placements) {
    const builder = builders[type];
    if (!builder) throw new Error(`Unknown handmade room model: ${type}`);
    const group = new THREE.Group();
    group.name = `Handmade ${type}`;
    builder(THREE, group, palettes[type]);
    group.position.set(...position);
    scene.add(group);
    addCollider?.(group);
  }
};
