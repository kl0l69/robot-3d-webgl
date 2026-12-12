/* ==================================================================
   robot.js
   Builds ARES-01 out of simple primitives and animates the joints.

   The whole robot is a hierarchy (a small scene graph):

       root
        └ body                      <- bobs and leans while walking
           ├ hips
           │   ├ hipL -> thighL -> shinL -> footL
           │   └ hipR -> thighR -> shinR -> footR
           ├ torso
           │   ├ shoulderL -> armL -> forearmL -> handL
           │   ├ shoulderR -> armR -> forearmR -> handR
           │   └ head -> visor, eyes, antenna
           └ backpack

   Every limb group is placed exactly on the joint (shoulder, elbow,
   knee...) and the mesh inside it is pushed down by half its length.
   That way rotating the group rotates the limb around the joint and
   the children follow automatically - no manual trigonometry needed
   for the chain, which is the main reason to model a robot this way.

   Small detail meshes (vents, panel lines, fingers, rings, pistons)
   are merged per material inside their own group at build time, so a
   detailed robot still costs a small number of draw calls. The big
   parts keep their own meshes, which is what the hover labels read.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  /* ---------------------------------------------------------------
     Geometry helpers
     --------------------------------------------------------------- */

  // A rounded rectangle as a 2D path. Used as the base for the
  // extruded boxes below.
  function roundedRect(w, h, r) {
    const s = new THREE.Shape();
    const x = -w / 2;
    const y = -h / 2;
    const rr = Math.min(r, w / 2, h / 2);

    s.moveTo(x + rr, y);
    s.lineTo(x + w - rr, y);
    s.quadraticCurveTo(x + w, y, x + w, y + rr);
    s.lineTo(x + w, y + h - rr);
    s.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    s.lineTo(x + rr, y + h);
    s.quadraticCurveTo(x, y + h, x, y + h - rr);
    s.lineTo(x, y + rr);
    s.quadraticCurveTo(x, y, x + rr, y);
    return s;
  }

  // Box with rounded edges. I extrude a rounded 2D shape and let the
  // bevel round the four long edges, so the finished solid is still
  // exactly w x h x d. Sharp boxes look like placeholder art; a 2-3 cm
  // round over every edge catches the light and reads as a real shell.
  function roundedBox(w, h, d, r) {
    const b = Math.max(0.002, Math.min(r, w / 2 - 0.002, h / 2 - 0.002, d / 2 - 0.002));
    const shape = roundedRect(w - 2 * b, h - 2 * b, Math.max(0.004, b * 0.8));
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: d - 2 * b,
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 3,
      curveSegments: 6,
      steps: 1,
    });
    geo.center();
    geo.computeVertexNormals();
    return geo;
  }

  // Squeeze a geometry along X and Z depending on height, so a box can
  // taper from the waist up. bottom/top are scale factors.
  function taper(geo, bottom, top) {
    const pos = geo.attributes.position;
    geo.computeBoundingBox();
    const y0 = geo.boundingBox.min.y;
    const y1 = geo.boundingBox.max.y;
    for (let i = 0; i < pos.count; i++) {
      const t = (pos.getY(i) - y0) / (y1 - y0 || 1);
      const k = bottom + (top - bottom) * t;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }

  function capsule(radius, length, radialSegments) {
    return new THREE.CapsuleGeometry(radius, length, 6, radialSegments || 18);
  }

  function disc(radius, height, segments) {
    return new THREE.CylinderGeometry(radius, radius, height, segments || 24);
  }

  function ring(radius, tube, segments) {
    return new THREE.TorusGeometry(radius, tube, 8, segments || 20);
  }

  /* ---------------------------------------------------------------
     Materials
     Seven surfaces, each with its own roughness and metalness, so the
     white shell, the orange trim, the dark joints and the glass visor
     do not read as the same plastic. They all pick up the environment
     map built in world.js through scene.environment.
     --------------------------------------------------------------- */

  function makeMaterials() {
    return {
      // Painted white shell: mostly diffuse, a soft sheen.
      shell: new THREE.MeshStandardMaterial({
        color: 0xeef2f7,
        roughness: 0.36,
        metalness: 0.08,
        envMapIntensity: 0.9,
      }),
      // Orange trim and shoulder pads.
      trim: new THREE.MeshStandardMaterial({
        color: 0xe4550d,
        roughness: 0.52,
        metalness: 0.06,
        envMapIntensity: 0.42,
      }),
      // Dark machined joints, hinges and pistons.
      joint: new THREE.MeshStandardMaterial({
        color: 0x232a36,
        roughness: 0.52,
        metalness: 0.72,
        envMapIntensity: 0.85,
      }),
      // Polished steel: antenna, rings, finger tips.
      steel: new THREE.MeshStandardMaterial({
        color: 0xc3ccd9,
        roughness: 0.18,
        metalness: 1.0,
        envMapIntensity: 1.25,
      }),
      // Visor glass: dark, smooth, a little emissive so it never goes
      // completely black in shadow.
      visor: new THREE.MeshStandardMaterial({
        color: 0x060a11,
        roughness: 0.07,
        metalness: 0.55,
        emissive: 0x0a2233,
        emissiveIntensity: 0.35,
        envMapIntensity: 1.4,
      }),
      // Emissive lenses, core and trim lights.
      glow: new THREE.MeshStandardMaterial({
        color: 0x0b1a22,
        roughness: 0.3,
        metalness: 0.1,
        emissive: 0x3fdcff,
        emissiveIntensity: 2.0,
      }),
      // Rubber: soles, cable sleeves, grip pads.
      rubber: new THREE.MeshStandardMaterial({
        color: 0x12161d,
        roughness: 0.95,
        metalness: 0.02,
        envMapIntensity: 0.4,
      }),
    };
  }

  /* ---------------------------------------------------------------
     Build
     --------------------------------------------------------------- */

  RP.createRobot = function () {
    const mats = makeMaterials();
    const parts = []; // meshes that carry a hover label
    const detailBuckets = new Map(); // group -> material -> [meshes]

    const root = new THREE.Group();
    root.name = 'ARES-01';

    // Everything that bobs up and down sits under "body" so the
    // ground shadow stays under the feet.
    const body = new THREE.Group();
    body.name = 'body';
    root.add(body);

    function mesh(geo, mat, label, parent, pos, rot, detail) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);

      if (detail) {
        // Small trims are merged into one mesh per material later.
        m.userData.label = label;
        let byMat = detailBuckets.get(parent);
        if (!byMat) {
          byMat = new Map();
          detailBuckets.set(parent, byMat);
        }
        const list = byMat.get(mat);
        if (list) list.push(m);
        else byMat.set(mat, [m]);
        return m;
      }

      m.userData.label = label;
      parent.add(m);
      parts.push(m);
      return m;
    }

    function group(parent, name, pos) {
      const g = new THREE.Group();
      g.name = name;
      if (pos) g.position.set(pos[0], pos[1], pos[2]);
      parent.add(g);
      return g;
    }

    /* ---------------- hips and legs ---------------- */

    const hips = group(body, 'hips', [0, 1.02, 0]);
    mesh(taper(roundedBox(0.46, 0.26, 0.33, 0.07), 0.84, 1.0), mats.shell, 'Pelvis', hips);
    mesh(roundedBox(0.34, 0.07, 0.27, 0.03), mats.trim, 'Waist band', hips, [0, 0.11, 0.01]);
    mesh(roundedBox(0.2, 0.09, 0.06, 0.02), mats.joint, 'Belt buckle', hips, [0, 0.06, 0.17], null, true);
    // Side guards over the hip joints.
    mesh(roundedBox(0.1, 0.18, 0.24, 0.035), mats.trim, 'Hip guard', hips, [-0.235, -0.06, 0], null, true);
    mesh(roundedBox(0.1, 0.18, 0.24, 0.035), mats.trim, 'Hip guard', hips, [0.235, -0.06, 0], null, true);

    function buildLeg(side) {
      const sx = side === 'L' ? -1 : 1;

      const hip = group(hips, 'hip' + side, [0.15 * sx, -0.12, 0]);
      mesh(new THREE.SphereGeometry(0.095, 20, 16), mats.joint, 'Hip joint', hip);
      mesh(ring(0.105, 0.014), mats.steel, 'Hip ring', hip, [0.055 * sx, 0, 0], [0, Math.PI / 2, 0], true);

      const thigh = group(hip, 'thigh' + side);
      mesh(capsule(0.098, 0.2), mats.shell, 'Thigh', thigh, [0, -0.2, 0]);
      mesh(roundedBox(0.14, 0.2, 0.09, 0.03), mats.shell, 'Thigh plate', thigh, [0, -0.2, 0.055], null, true);
      mesh(roundedBox(0.05, 0.16, 0.05, 0.015), mats.joint, 'Thigh piston', thigh, [0.07 * sx, -0.18, -0.06], null, true);

      const knee = group(thigh, 'knee' + side, [0, -0.4, 0]);
      mesh(new THREE.SphereGeometry(0.09, 20, 16), mats.joint, 'Knee joint', knee);
      mesh(roundedBox(0.15, 0.12, 0.14, 0.035), mats.trim, 'Knee cap', knee, [0, 0.005, 0.07]);
      mesh(ring(0.07, 0.012), mats.steel, 'Knee ring', knee, [0.075 * sx, 0, 0], [0, Math.PI / 2, 0], true);

      const shin = group(knee, 'shin' + side);
      mesh(capsule(0.082, 0.21), mats.shell, 'Shin', shin, [0, -0.18, 0]);
      mesh(roundedBox(0.12, 0.22, 0.06, 0.022), mats.steel, 'Shin plate', shin, [0, -0.17, 0.075], null, true);
      mesh(roundedBox(0.06, 0.18, 0.06, 0.02), mats.joint, 'Calf piston', shin, [0, -0.16, -0.075], null, true);
      mesh(roundedBox(0.09, 0.03, 0.03, 0.01), mats.joint, 'Shin vent', shin, [0, -0.06, 0.09], null, true);

      const foot = group(shin, 'foot' + side, [0, -0.37, 0]);
      mesh(new THREE.SphereGeometry(0.072, 16, 14), mats.joint, 'Ankle joint', foot);
      mesh(roundedBox(0.19, 0.11, 0.3, 0.04), mats.shell, 'Foot', foot, [0, -0.055, 0.04]);
      mesh(roundedBox(0.17, 0.06, 0.12, 0.025), mats.shell, 'Toe cap', foot, [0, -0.08, 0.19], null, true);
      mesh(roundedBox(0.15, 0.07, 0.09, 0.025), mats.trim, 'Heel guard', foot, [0, -0.07, -0.1], null, true);
      mesh(roundedBox(0.2, 0.03, 0.32, 0.012), mats.rubber, 'Sole', foot, [0, -0.115, 0.04], null, true);

      return { hip, thigh, knee, shin, foot };
    }

    const legL = buildLeg('L');
    const legR = buildLeg('R');

    /* ---------------- torso ---------------- */

    const torso = group(body, 'torso', [0, 1.24, 0]);
    mesh(disc(0.135, 0.12), mats.joint, 'Waist joint', torso, [0, -0.06, 0]);
    // Two abdominal segments, so the waist bends instead of being one slab.
    mesh(roundedBox(0.36, 0.09, 0.28, 0.04), mats.joint, 'Abdomen', torso, [0, 0.0, 0], null, true);
    mesh(roundedBox(0.42, 0.08, 0.3, 0.04), mats.joint, 'Abdomen', torso, [0, 0.08, 0], null, true);

    mesh(taper(roundedBox(0.58, 0.52, 0.38, 0.1), 0.74, 1.0), mats.shell, 'Chest', torso, [0, 0.36, 0]);
    // Upper chest plate and collar, layered over the shell.
    mesh(taper(roundedBox(0.5, 0.16, 0.36, 0.06), 1.0, 0.9), mats.trim, 'Chest plate', torso, [0, 0.52, 0.01]);
    mesh(roundedBox(0.36, 0.05, 0.3, 0.02), mats.joint, 'Collar bone', torso, [0, 0.6, 0.02], null, true);

    // Panel lines: thin recessed strips across the chest.
    mesh(roundedBox(0.3, 0.012, 0.02, 0.005), mats.joint, 'Panel line', torso, [0, 0.4, 0.196], null, true);
    mesh(roundedBox(0.3, 0.012, 0.02, 0.005), mats.joint, 'Panel line', torso, [0, 0.33, 0.2], null, true);

    // Power core: a steel ring around a glowing disc.
    mesh(ring(0.072, 0.014), mats.steel, 'Core ring', torso, [0, 0.28, 0.2], [0, 0, 0], true);
    mesh(disc(0.058, 0.04, 20), mats.glow, 'Power core', torso, [0, 0.28, 0.2], [Math.PI / 2, 0, 0]);

    // Vent slats on both sides of the chest.
    for (let i = 0; i < 3; i++) {
      mesh(roundedBox(0.11, 0.018, 0.03, 0.008), mats.joint, 'Chest vent', torso, [-0.19, 0.18 + i * 0.045, 0.17], null, true);
      mesh(roundedBox(0.11, 0.018, 0.03, 0.008), mats.joint, 'Chest vent', torso, [0.19, 0.18 + i * 0.045, 0.17], null, true);
    }

    // Backpack: main pack, two vents, two exhaust cylinders.
    mesh(roundedBox(0.34, 0.34, 0.16, 0.05), mats.joint, 'Backpack', torso, [0, 0.34, -0.26]);
    mesh(roundedBox(0.24, 0.03, 0.02, 0.008), mats.steel, 'Back vent', torso, [0, 0.42, -0.35], null, true);
    mesh(roundedBox(0.24, 0.03, 0.02, 0.008), mats.steel, 'Back vent', torso, [0, 0.3, -0.35], null, true);
    mesh(disc(0.045, 0.12, 16), mats.joint, 'Exhaust', torso, [-0.1, 0.52, -0.3], [Math.PI / 2, 0, 0], true);
    mesh(disc(0.045, 0.12, 16), mats.joint, 'Exhaust', torso, [0.1, 0.52, -0.3], [Math.PI / 2, 0, 0], true);

    /* ---------------- arms ---------------- */

    function buildArm(side) {
      const sx = side === 'L' ? -1 : 1;

      const shoulder = group(torso, 'shoulder' + side, [0.345 * sx, 0.47, 0]);
      mesh(new THREE.SphereGeometry(0.1, 20, 16), mats.joint, 'Shoulder joint', shoulder);
      mesh(roundedBox(0.22, 0.16, 0.24, 0.055), mats.trim, 'Shoulder pad', shoulder, [0.03 * sx, 0.05, 0]);
      mesh(roundedBox(0.2, 0.03, 0.2, 0.012), mats.shell, 'Shoulder trim', shoulder, [0.03 * sx, 0.13, 0], null, true);
      // Piston from the chest into the shoulder.
      mesh(disc(0.022, 0.16, 12), mats.steel, 'Shoulder piston', shoulder, [-0.06 * sx, 0.02, 0.1], [0.5, 0, 0.35 * sx], true);

      const arm = group(shoulder, 'arm' + side);
      mesh(capsule(0.082, 0.18), mats.shell, 'Upper arm', arm, [0, -0.17, 0]);
      mesh(roundedBox(0.09, 0.14, 0.08, 0.025), mats.trim, 'Arm band', arm, [0.02 * sx, -0.12, 0], null, true);

      const elbow = group(arm, 'elbow' + side, [0, -0.34, 0]);
      mesh(new THREE.SphereGeometry(0.08, 18, 14), mats.joint, 'Elbow joint', elbow);
      mesh(ring(0.062, 0.011), mats.steel, 'Elbow ring', elbow, [0.062 * sx, 0, 0], [0, Math.PI / 2, 0], true);

      const forearm = group(elbow, 'forearm' + side);
      // Two segments with a joint between them: reads as mechanical.
      mesh(capsule(0.072, 0.11), mats.shell, 'Forearm', forearm, [0, -0.1, 0]);
      mesh(capsule(0.064, 0.09), mats.shell, 'Forearm lower', forearm, [0, -0.24, 0], null, true);
      mesh(roundedBox(0.09, 0.1, 0.05, 0.018), mats.steel, 'Forearm plate', forearm, [0, -0.11, 0.06], null, true);
      mesh(disc(0.016, 0.14, 10), mats.steel, 'Forearm piston', forearm, [0.05 * sx, -0.16, -0.04], [0.2, 0, 0.1 * sx], true);

      const hand = group(forearm, 'hand' + side, [0, -0.33, 0]);
      mesh(roundedBox(0.11, 0.12, 0.09, 0.03), mats.joint, 'Hand', hand, [0, -0.05, 0]);
      mesh(roundedBox(0.115, 0.045, 0.1, 0.018), mats.trim, 'Knuckle guard', hand, [0, -0.01, 0], null, true);
      // Four fingers and a thumb, two segments each, all merged.
      for (let f = 0; f < 4; f++) {
        const fx = -0.033 + f * 0.022;
        mesh(roundedBox(0.018, 0.05, 0.02, 0.008), mats.steel, 'Finger', hand, [fx, -0.13, 0.005], null, true);
        mesh(roundedBox(0.016, 0.04, 0.018, 0.007), mats.joint, 'Finger tip', hand, [fx, -0.17, 0.012], [0.35, 0, 0], true);
      }
      mesh(roundedBox(0.02, 0.045, 0.02, 0.008), mats.steel, 'Thumb', hand, [0.055 * sx, -0.08, 0.03], [0, 0, -0.6 * sx], true);

      return { shoulder, arm, elbow, forearm, hand };
    }

    const armL = buildArm('L');
    const armR = buildArm('R');

    /* ---------------- head ---------------- */

    mesh(disc(0.12, 0.05), mats.joint, 'Collar', torso, [0, 0.6, 0]);

    const neck = group(torso, 'neck', [0, 0.66, 0]);
    mesh(disc(0.06, 0.1), mats.joint, 'Neck', neck, [0, 0.02, 0]);
    // Cable sleeves around the neck.
    mesh(ring(0.075, 0.012), mats.rubber, 'Neck cable', neck, [0, 0.0, 0], [Math.PI / 2, 0, 0], true);
    mesh(ring(0.075, 0.012), mats.rubber, 'Neck cable', neck, [0, 0.04, 0], [Math.PI / 2, 0, 0], true);

    const head = group(neck, 'head', [0, 0.1, 0]);
    // Skull, brow and jaw are separate volumes so the face has depth.
    mesh(roundedBox(0.4, 0.3, 0.36, 0.09), mats.shell, 'Head', head, [0, 0.1, 0]);
    mesh(roundedBox(0.38, 0.05, 0.26, 0.02), mats.joint, 'Brow', head, [0, 0.235, 0.05], null, true);
    mesh(roundedBox(0.34, 0.08, 0.3, 0.03), mats.joint, 'Jaw', head, [0, -0.02, 0.03]);
    mesh(roundedBox(0.2, 0.02, 0.16, 0.008), mats.rubber, 'Chin vent', head, [0, -0.055, 0.15], null, true);

    // Visor recess with two lens housings.
    mesh(roundedBox(0.3, 0.12, 0.06, 0.04), mats.visor, 'Visor', head, [0, 0.13, 0.16]);
    mesh(disc(0.052, 0.03, 20), mats.joint, 'Lens housing', head, [-0.085, 0.13, 0.19], [Math.PI / 2, 0, 0], true);
    mesh(disc(0.052, 0.03, 20), mats.joint, 'Lens housing', head, [0.085, 0.13, 0.19], [Math.PI / 2, 0, 0], true);
    mesh(disc(0.038, 0.02, 20), mats.glow, 'Eye', head, [-0.085, 0.13, 0.205], [Math.PI / 2, 0, 0]);
    mesh(disc(0.038, 0.02, 20), mats.glow, 'Eye', head, [0.085, 0.13, 0.205], [Math.PI / 2, 0, 0]);

    // Cheek panels and ear units.
    mesh(roundedBox(0.06, 0.1, 0.14, 0.02), mats.trim, 'Cheek panel', head, [-0.17, 0.06, 0.06], null, true);
    mesh(roundedBox(0.06, 0.1, 0.14, 0.02), mats.trim, 'Cheek panel', head, [0.17, 0.06, 0.06], null, true);
    mesh(disc(0.062, 0.05, 20), mats.trim, 'Ear unit', head, [-0.215, 0.1, 0], [0, 0, Math.PI / 2]);
    mesh(disc(0.062, 0.05, 20), mats.trim, 'Ear unit', head, [0.215, 0.1, 0], [0, 0, Math.PI / 2]);
    mesh(ring(0.045, 0.01), mats.steel, 'Ear ring', head, [-0.24, 0.1, 0], [0, Math.PI / 2, 0], true);
    mesh(ring(0.045, 0.01), mats.steel, 'Ear ring', head, [0.24, 0.1, 0], [0, Math.PI / 2, 0], true);

    // Antenna: base, rod, glowing tip.
    mesh(disc(0.02, 0.03, 12), mats.joint, 'Antenna base', head, [0.13, 0.27, -0.02], null, true);
    mesh(disc(0.011, 0.17, 10), mats.steel, 'Antenna', head, [0.14, 0.36, -0.03], [0, 0, -0.16], true);
    mesh(new THREE.SphereGeometry(0.026, 14, 12), mats.glow, 'Antenna tip', head, [0.152, 0.45, -0.035]);

    /* ---------------- contact shadow ----------------
       A soft blob under the feet. The real shadow comes from the
       directional light, this just keeps the robot grounded when it
       jumps and the shadow map gets far away. */

    const blobCanvas = document.createElement('canvas');
    blobCanvas.width = blobCanvas.height = 128;
    const bctx = blobCanvas.getContext('2d');
    const grad = bctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    bctx.fillStyle = grad;
    bctx.fillRect(0, 0, 128, 128);

    const blobTex = new THREE.CanvasTexture(blobCanvas);
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: blobTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.012;
    blob.name = 'contact shadow';
    root.add(blob);

    /* ---------------- merge the small details ----------------
       Every detail mesh in a group that shares a material becomes one
       mesh, so all the vents, panel lines, rings, pistons and fingers
       cost a handful of draw calls instead of a hundred. The big parts
       stay separate, and those are the ones the hover labels read. */

    const tmpMatrix = new THREE.Matrix4();
    const tmpNormal = new THREE.Matrix3();
    const tmpVec = new THREE.Vector3();

    function mergeDetails(parent, byMat) {
      byMat.forEach((list, material) => {
        if (list.length === 1) {
          const only = list[0];
          only.castShadow = true;
          only.receiveShadow = true;
          parent.add(only);
          parts.push(only);
          return;
        }

        let total = 0;
        const prepared = list.map((m) => {
          m.updateMatrix();
          const src = m.geometry;
          const g = src.index ? src.toNonIndexed() : src;
          total += g.attributes.position.count;
          return { g, m, src };
        });

        const pos = new Float32Array(total * 3);
        const nor = new Float32Array(total * 3);
        let o = 0;

        prepared.forEach(({ g, m, src }) => {
          const p = g.attributes.position;
          const n = g.attributes.normal;
          tmpNormal.getNormalMatrix(m.matrix);
          for (let i = 0; i < p.count; i++) {
            tmpVec.fromBufferAttribute(p, i).applyMatrix4(m.matrix);
            pos[o] = tmpVec.x;
            pos[o + 1] = tmpVec.y;
            pos[o + 2] = tmpVec.z;
            tmpVec.fromBufferAttribute(n, i).applyNormalMatrix(tmpNormal).normalize();
            nor[o] = tmpVec.x;
            nor[o + 1] = tmpVec.y;
            nor[o + 2] = tmpVec.z;
            o += 3;
          }
          if (g !== src) g.dispose();
          src.dispose();
        });

        const merged = new THREE.BufferGeometry();
        merged.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        merged.computeBoundingSphere();

        const out = new THREE.Mesh(merged, material);
        out.castShadow = true;
        out.receiveShadow = true;
        out.userData.label = parent.name + ' detail';
        parent.add(out);
        parts.push(out);
      });
    }

    detailBuckets.forEach((byMat, parent) => mergeDetails(parent, byMat));

    const joints = {
      hips,
      torso,
      neck,
      head,
      legL,
      legR,
      armL,
      armR,
      blob,
    };

    return {
      root,
      body,
      joints,
      materials: mats,
      parts,
      // pose memory, so every frame can ease towards its target
      state: { wave: 0, lean: 0, dance: 0 },
    };
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (current, target, dt, speed) =>
    current + (target - current) * (1 - Math.exp(-speed * dt));

  RP.pose = function (robot, p) {
    const j = robot.joints;
    const dt = Math.min(p.dt, 0.05);

    // How much of the walk cycle is applied right now. Idle is the
    // same code with amplitude 0, so there is no pop when you stop.
    const a = clamp(p.speedNorm, 0, 1);
    const s = Math.sin(p.phase);
    const swing = 0.62 * a;

    /* ---- legs ---- */
    // Thigh swings forward and back, knee bends on the way through,
    // ankle counter-rotates so the foot stays flat on the ground.
    j.legL.thigh.rotation.x = -s * swing;
    j.legR.thigh.rotation.x = s * swing;

    const kneeL = Math.max(0, Math.sin(p.phase + Math.PI * 0.55)) * 1.15 * a;
    const kneeR = Math.max(0, Math.sin(p.phase + Math.PI * 1.55)) * 1.15 * a;
    j.legL.shin.rotation.x = kneeL + 0.05;
    j.legR.shin.rotation.x = kneeR + 0.05;

    j.legL.foot.rotation.x = -(j.legL.thigh.rotation.x + j.legL.shin.rotation.x) * 0.5;
    j.legR.foot.rotation.x = -(j.legR.thigh.rotation.x + j.legR.shin.rotation.x) * 0.5;

    // Sideways stepping: the hips roll and the legs open a little.
    const st = p.strafeNorm || 0;
    j.legL.hip.rotation.z = st * 0.18;
    j.legR.hip.rotation.z = st * 0.18;

    /* ---- arms ---- */
    // Arms swing opposite to the leg on the same side.
    j.armL.arm.rotation.x = s * 0.5 * a + Math.sin(p.time * 1.4) * 0.02 * (1 - a);
    j.armR.arm.rotation.x = -s * 0.5 * a - Math.sin(p.time * 1.4) * 0.02 * (1 - a);
    // z rotation splays the arms away from the body: negative for the
    // left arm, positive for the right one.
    j.armL.arm.rotation.z = -0.09 - 0.02 * (1 - a);
    j.armR.arm.rotation.z = 0.09 + 0.02 * (1 - a);

    j.armL.forearm.rotation.x = -0.14 - Math.max(0, s) * 0.45 * a;
    j.armR.forearm.rotation.x = -0.14 - Math.max(0, -s) * 0.45 * a;

    /* ---- wave ----
       The right arm blends towards a raised pose. state.wave is eased
       so the arm lifts instead of snapping up. */
    robot.state.wave = smooth(robot.state.wave, p.wave ? 1 : 0, dt, 6);
    const w = robot.state.wave;
    if (w > 0.001) {
      j.armR.arm.rotation.z = 0.09 + (1.5 - 0.09) * w;
      j.armR.arm.rotation.x = j.armR.arm.rotation.x * (1 - w) - 0.2 * w;
      j.armR.forearm.rotation.x = j.armR.forearm.rotation.x * (1 - w) - 0.2 * w;
      // elbow stays bent so the hand is up, then it swings side to side
      j.armR.forearm.rotation.z = (0.85 + Math.sin(p.time * 9) * 0.45) * w;
      j.head.rotation.z = -0.06 * w;
    } else {
      j.armR.forearm.rotation.z = 0;
      j.head.rotation.z = 0;
    }

    /* ---- body ---- */
    // Two bobs per cycle (one per step) plus a slow breath when idle.
    const bob = -Math.abs(Math.sin(p.phase)) * 0.035 * a;
    const breath = Math.sin(p.time * 1.5) * 0.006 * (1 - a);
    robot.body.position.y = bob + breath;

    // Lean forward while running, and into the turn while turning.
    robot.state.lean = smooth(robot.state.lean, (p.turnNorm || 0), dt, 5);
    robot.body.rotation.x = -0.07 * a - 0.03 * Math.max(0, a - 0.6);
    robot.body.rotation.z = -robot.state.lean * 0.13 + st * 0.1;

    // Counter-rotation: hips and shoulders twist against each other.
    j.hips.rotation.y = -s * 0.1 * a;
    j.torso.rotation.y = s * 0.14 * a;
    j.torso.rotation.x = Math.sin(p.phase * 2) * 0.02 * a;

    /* ---- head ---- */
    // Looks where it is going, and idles around when standing still.
    const look = clamp((p.turnNorm || 0) * 0.5, -0.5, 0.5);
    j.head.rotation.y =
      look + Math.sin(p.time * 0.55) * 0.28 * (1 - a) * (1 - w) + Math.sin(p.phase) * 0.04 * a;
    j.head.rotation.x = -0.04 * a + Math.sin(p.time * 0.9) * 0.03 * (1 - a);

    /* ---- jump ---- */
    if (p.airborne) {
      j.legL.thigh.rotation.x = 0.5;
      j.legR.thigh.rotation.x = 0.28;
      j.legL.shin.rotation.x = 0.95;
      j.legR.shin.rotation.x = 0.7;
      j.legL.foot.rotation.x = -0.5;
      j.legR.foot.rotation.x = -0.4;
      j.armL.arm.rotation.x = -0.6;
      j.armR.arm.rotation.x = -0.6;
      j.armL.arm.rotation.z = -0.45;
      j.armR.arm.rotation.z = 0.45;
    }

    /* ---- dance ----
       A routine from dance.js, blended over whatever the walk cycle
       produced. The weight eases in when a dance starts and out when
       it is cancelled or finished, so there is no pop at either end. */
    const danceTarget = p.dance && p.dance.active ? 1 : 0;
    robot.state.dance = smooth(robot.state.dance || 0, danceTarget, dt, danceTarget ? 7 : 6);
    const dw = robot.state.dance;
    if (dw > 0.002 && p.dance && p.dance.routine) {
      RP.applyDance(robot, p.dance.routine.pose(p.dance.t), dw);
    } else {
      robot.body.rotation.y = 0;
    }

    /* ---- glow pulse ---- */
    const pulse = 1.7 + Math.sin(p.time * 2.2) * 0.35;
    robot.materials.glow.emissiveIntensity = pulse;
    robot.materials.visor.emissiveIntensity = 0.45 + Math.sin(p.time * 2.2) * 0.12;

    // The blob fades and shrinks as the robot leaves the ground.
    const h = clamp(robot.root.position.y, 0, 1);
    j.blob.material.opacity = 0.55 * (1 - h * 0.8);
    j.blob.scale.setScalar(1 - h * 0.35);
  };
})();
