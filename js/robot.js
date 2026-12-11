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

  function disc(radius, height) {
    return new THREE.CylinderGeometry(radius, radius, height, 24);
  }

  /* ---------------------------------------------------------------
     Materials
     All of them are MeshStandardMaterial so they react to the lights
     and to the environment map made in world.js.
     --------------------------------------------------------------- */

  function makeMaterials() {
    return {
      shell: new THREE.MeshStandardMaterial({
        color: 0xe7ecf3,
        roughness: 0.38,
        metalness: 0.16,
      }),
      accent: new THREE.MeshStandardMaterial({
        color: 0xf2731d,
        roughness: 0.4,
        metalness: 0.1,
      }),
      joint: new THREE.MeshStandardMaterial({
        color: 0x2b3240,
        roughness: 0.55,
        metalness: 0.55,
      }),
      metal: new THREE.MeshStandardMaterial({
        color: 0x9aa6b8,
        roughness: 0.22,
        metalness: 0.95,
      }),
      visor: new THREE.MeshStandardMaterial({
        color: 0x0a0e15,
        roughness: 0.1,
        metalness: 0.7,
        emissive: 0x0a2233,
        emissiveIntensity: 0.6,
      }),
      glow: new THREE.MeshStandardMaterial({
        color: 0x0b1a22,
        roughness: 0.3,
        metalness: 0.1,
        emissive: 0x3fdcff,
        emissiveIntensity: 2.0,
      }),
    };
  }

  /* ---------------------------------------------------------------
     Build
     --------------------------------------------------------------- */

  RP.createRobot = function () {
    const mats = makeMaterials();
    const parts = []; // every mesh, with a human label for the hover tooltip

    const root = new THREE.Group();
    root.name = 'ARES-01';

    // Everything that bobs up and down sits under "body" so the
    // ground shadow stays under the feet.
    const body = new THREE.Group();
    body.name = 'body';
    root.add(body);

    function mesh(geo, mat, label, parent, pos, rot) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.label = label;
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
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
    mesh(taper(roundedBox(0.46, 0.24, 0.32, 0.07), 0.82, 1.0), mats.shell, 'Pelvis', hips);
    mesh(roundedBox(0.32, 0.08, 0.26, 0.03), mats.accent, 'Waist band', hips, [0, 0.1, 0.02]);

    function buildLeg(side) {
      const sx = side === 'L' ? -1 : 1;

      const hip = group(hips, 'hip' + side, [0.15 * sx, -0.12, 0]);
      mesh(new THREE.SphereGeometry(0.095, 20, 16), mats.joint, 'Hip joint', hip);

      const thigh = group(hip, 'thigh' + side);
      mesh(capsule(0.095, 0.215), mats.shell, 'Thigh', thigh, [0, -0.2, 0]);

      const knee = group(thigh, 'knee' + side, [0, -0.4, 0]);
      mesh(new THREE.SphereGeometry(0.088, 20, 16), mats.joint, 'Knee joint', knee);
      mesh(roundedBox(0.14, 0.1, 0.13, 0.03), mats.accent, 'Knee cap', knee, [0, 0, 0.075]);

      const shin = group(knee, 'shin' + side);
      mesh(capsule(0.08, 0.225), mats.shell, 'Shin', shin, [0, -0.18, 0]);
      mesh(roundedBox(0.11, 0.2, 0.05, 0.02), mats.metal, 'Shin plate', shin, [0, -0.17, 0.07]);

      const foot = group(shin, 'foot' + side, [0, -0.37, 0]);
      mesh(new THREE.SphereGeometry(0.07, 16, 14), mats.joint, 'Ankle joint', foot);
      mesh(roundedBox(0.2, 0.1, 0.34, 0.04), mats.joint, 'Foot', foot, [0, -0.06, 0.05]);
      mesh(roundedBox(0.18, 0.035, 0.3, 0.015), mats.accent, 'Sole', foot, [0, -0.105, 0.05]);

      return { hip, thigh, knee, shin, foot };
    }

    const legL = buildLeg('L');
    const legR = buildLeg('R');

    /* ---------------- torso ---------------- */

    // The torso pivots a little against the hips while walking.
    const torso = group(body, 'torso', [0, 1.24, 0]);
    mesh(disc(0.13, 0.12), mats.joint, 'Waist joint', torso, [0, -0.06, 0]);

    mesh(taper(roundedBox(0.58, 0.6, 0.38, 0.1), 0.72, 1.0), mats.shell, 'Chest', torso, [0, 0.31, 0]);
    mesh(roundedBox(0.38, 0.22, 0.05, 0.035), mats.accent, 'Chest plate', torso, [0, 0.38, 0.178]);
    mesh(disc(0.065, 0.05), mats.glow, 'Power core', torso, [0, 0.31, 0.19], [Math.PI / 2, 0, 0]);
    // Two vent slots under the plate, they break up the flat shell.
    mesh(roundedBox(0.22, 0.025, 0.03, 0.01), mats.joint, 'Chest vent', torso, [0, 0.22, 0.19]);
    mesh(roundedBox(0.22, 0.025, 0.03, 0.01), mats.joint, 'Chest vent', torso, [0, 0.18, 0.19]);
    mesh(roundedBox(0.46, 0.12, 0.34, 0.05), mats.joint, 'Waist', torso, [0, 0.0, 0]);

    // Backpack, with two vents so the back is not a flat slab.
    mesh(roundedBox(0.34, 0.34, 0.15, 0.05), mats.joint, 'Backpack', torso, [0, 0.3, -0.25]);
    mesh(roundedBox(0.26, 0.04, 0.02, 0.008), mats.metal, 'Back vent', torso, [0, 0.36, -0.35]);
    mesh(roundedBox(0.26, 0.04, 0.02, 0.008), mats.metal, 'Back vent', torso, [0, 0.26, -0.35]);

    /* ---------------- arms ---------------- */

    function buildArm(side) {
      const sx = side === 'L' ? -1 : 1;

      const shoulder = group(torso, 'shoulder' + side, [0.345 * sx, 0.47, 0]);
      mesh(new THREE.SphereGeometry(0.1, 20, 16), mats.joint, 'Shoulder joint', shoulder);
      mesh(roundedBox(0.2, 0.14, 0.22, 0.05), mats.accent, 'Shoulder pad', shoulder, [0.02 * sx, 0.04, 0]);

      const arm = group(shoulder, 'arm' + side);
      mesh(capsule(0.082, 0.19), mats.shell, 'Upper arm', arm, [0, -0.17, 0]);

      const elbow = group(arm, 'elbow' + side, [0, -0.34, 0]);
      mesh(new THREE.SphereGeometry(0.078, 18, 14), mats.joint, 'Elbow joint', elbow);

      const forearm = group(elbow, 'forearm' + side);
      mesh(capsule(0.072, 0.19), mats.shell, 'Forearm', forearm, [0, -0.16, 0]);
      mesh(roundedBox(0.1, 0.16, 0.05, 0.02), mats.metal, 'Forearm plate', forearm, [0, -0.15, 0.06]);

      const hand = group(forearm, 'hand' + side, [0, -0.33, 0]);
      mesh(roundedBox(0.12, 0.16, 0.1, 0.035), mats.joint, 'Hand', hand, [0, -0.07, 0]);
      mesh(roundedBox(0.13, 0.05, 0.11, 0.02), mats.accent, 'Knuckle guard', hand, [0, -0.02, 0]);

      return { shoulder, arm, elbow, forearm, hand };
    }

    const armL = buildArm('L');
    const armR = buildArm('R');

    /* ---------------- head ---------------- */

    // Collar: hides the gap where the head meets the chest.
    mesh(disc(0.12, 0.05), mats.joint, 'Collar', torso, [0, 0.6, 0]);

    const neck = group(torso, 'neck', [0, 0.66, 0]);
    mesh(disc(0.06, 0.1), mats.joint, 'Neck', neck, [0, 0.02, 0]);

    const head = group(neck, 'head', [0, 0.1, 0]);
    mesh(roundedBox(0.42, 0.34, 0.38, 0.1), mats.shell, 'Head', head, [0, 0.1, 0]);
    mesh(roundedBox(0.34, 0.14, 0.05, 0.045), mats.visor, 'Visor', head, [0, 0.13, 0.185]);
    mesh(roundedBox(0.08, 0.035, 0.02, 0.012), mats.glow, 'Eye', head, [-0.085, 0.135, 0.212]);
    mesh(roundedBox(0.08, 0.035, 0.02, 0.012), mats.glow, 'Eye', head, [0.085, 0.135, 0.212]);
    mesh(roundedBox(0.16, 0.04, 0.04, 0.015), mats.joint, 'Mouth vent', head, [0, 0.02, 0.19]);

    // Antenna: thin rod plus a glowing tip.
    mesh(disc(0.012, 0.18), mats.metal, 'Antenna', head, [0.13, 0.34, 0], [0, 0, -0.18]);
    mesh(new THREE.SphereGeometry(0.03, 14, 12), mats.glow, 'Antenna tip', head, [0.147, 0.43, 0]);

    // Ear discs, rotated so they face sideways.
    mesh(disc(0.065, 0.05), mats.accent, 'Ear unit', head, [-0.215, 0.1, 0], [0, 0, Math.PI / 2]);
    mesh(disc(0.065, 0.05), mats.accent, 'Ear unit', head, [0.215, 0.1, 0], [0, 0, Math.PI / 2]);

    /* ---------------- shadow blob ----------------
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
      state: { wave: 0, lean: 0 },
    };
  };

  /* ---------------------------------------------------------------
     Animation
     p = {
       dt,          seconds since last frame
       time,        total elapsed time
       phase,       walk cycle phase, grows with distance travelled
       speedNorm,   0..1, how fast the robot is walking
       turnNorm,    -1..1, turning input
       strafeNorm,  -1..1, sideways input
       airborne,    true while jumping
       wave,        true while the wave key is held
     }
     --------------------------------------------------------------- */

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
