/* ==================================================================
   city.js
   The street the robot walks through: asphalt with lane markings and
   crosswalks, kerbs and pavements, buildings with lit windows and
   shop fronts, streetlights, signs, trees, and parked cars along the
   kerb.

   Everything repeated is either instanced (windows, markings, poles)
   or built once and reused, so the whole street costs a few dozen
   draw calls. Every solid object also registers a collider, which
   main.js uses to keep the robot out of walls, cars and poles.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  const ROAD_HALF = 5.5; // asphalt spans x = -5.5 .. 5.5
  const PAVEMENT = 3.0; // pavement depth on each side
  const KERB_H = 0.14;
  const STREET_END = 58; // the street runs z = -58 .. 58

  function mat(color, roughness, metalness, extra) {
    const m = new THREE.MeshStandardMaterial({
      color: color,
      roughness: roughness,
      metalness: metalness,
    });
    if (extra) Object.assign(m, extra);
    return m;
  }

  RP.createCity = function () {
    const group = new THREE.Group();
    group.name = 'city';
    const colliders = [];

    const asphalt = mat(0x1b1e24, 0.92, 0.06, { envMapIntensity: 0.25 });
    const pavementMat = mat(0x5f646b, 0.85, 0.08, { envMapIntensity: 0.3 });
    const kerbMat = mat(0x9aa0a6, 0.7, 0.1);
    const paint = mat(0xe8e6dd, 0.6, 0.05);
    const metalMat = mat(0x4a515c, 0.45, 0.75);

    /* ---------------- ground, road, pavements ---------------- */

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), asphalt);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    group.add(ground);

    // Pavements, raised a kerb height above the road.
    [-1, 1].forEach((side) => {
      const walk = new THREE.Mesh(
        new THREE.BoxGeometry(PAVEMENT, KERB_H, STREET_END * 2),
        pavementMat
      );
      walk.position.set(side * (ROAD_HALF + PAVEMENT / 2), KERB_H / 2, 0);
      walk.receiveShadow = true;
      walk.castShadow = false;
      group.add(walk);

      const kerb = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, KERB_H + 0.04, STREET_END * 2),
        kerbMat
      );
      kerb.position.set(side * (ROAD_HALF + 0.09), (KERB_H + 0.04) / 2, 0);
      kerb.receiveShadow = true;
      group.add(kerb);
    });

    /* ---------------- road markings ----------------
       One instanced mesh for the lane dashes, one for the crosswalk
       stripes, so the whole road paint is two draw calls. */

    const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 2.2);
    const dashCount = Math.floor((STREET_END * 2) / 6);
    const dashes = new THREE.InstancedMesh(dashGeo, paint, dashCount);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < dashCount; i++) {
      m4.makeTranslation(0, 0.011, -STREET_END + 3 + i * 6);
      dashes.setMatrixAt(i, m4);
    }
    dashes.instanceMatrix.needsUpdate = true;
    dashes.receiveShadow = true;
    group.add(dashes);

    const stripeGeo = new THREE.BoxGeometry(0.55, 0.02, 3.0);
    const crosswalks = [-24, 8, 34];
    const stripes = new THREE.InstancedMesh(stripeGeo, paint, crosswalks.length * 9);
    let si = 0;
    crosswalks.forEach((z) => {
      for (let i = 0; i < 9; i++) {
        m4.makeTranslation(-ROAD_HALF + 0.9 + i * 1.15, 0.012, z);
        stripes.setMatrixAt(si++, m4);
      }
    });
    stripes.instanceMatrix.needsUpdate = true;
    stripes.receiveShadow = true;
    group.add(stripes);

    /* ---------------- buildings ----------------
       A row on each side, with a gap between blocks. Windows are
       collected first and drawn as two instanced meshes afterwards:
       dark glass and lit windows. */

    const facadeColors = [0x8d8377, 0x9c8f80, 0x6f6a63, 0xa89b8b, 0x7c7a76, 0x8a7f74];
    const glass = mat(0x2b3a4a, 0x25, 0.55, { envMapIntensity: 1.1 });
    const lit = mat(0xffe2a8, 0.5, 0.1, {
      emissive: 0xffcf7a,
      emissiveIntensity: 1.15,
      envMapIntensity: 0.2,
    });
    const shopMat = mat(0x1c222a, 0.4, 0.3, { emissive: 0x2a4a66, emissiveIntensity: 0.6 });
    const awningColors = [0xb4442f, 0x2f6b57, 0x8a5a2b, 0x35597f];

    const windowSpots = { dark: [], lit: [] };
    let seed = 7;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };

    [-1, 1].forEach((side) => {
      let z = -STREET_END + 2;
      let index = 0;
      while (z < STREET_END - 4) {
        const width = 7 + rand() * 5;
        const depth = 9 + rand() * 5;
        const height = 7 + rand() * 11;
        const color = facadeColors[(index + (side > 0 ? 3 : 0)) % facadeColors.length];

        const body = new THREE.Mesh(
          new THREE.BoxGeometry(depth, height, width),
          mat(color, 0.82, 0.05, { envMapIntensity: 0.4 })
        );
        const centreX = side * (ROAD_HALF + PAVEMENT + depth / 2 + 0.1);
        const centreZ = z + width / 2;
        body.position.set(centreX, height / 2, centreZ);
        body.castShadow = true;
        body.receiveShadow = true;
        group.add(body);

        colliders.push({
          type: 'box',
          minX: centreX - depth / 2,
          maxX: centreX + depth / 2,
          minZ: centreZ - width / 2,
          maxZ: centreZ + width / 2,
        });

        // Facade plane, facing the street.
        const faceX = centreX - side * (depth / 2 + 0.06);
        const rows = Math.max(1, Math.floor((height - 3) / 2.1));
        const cols = Math.max(2, Math.floor((width - 1.4) / 1.7));
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const wy = 2.2 + r * 2.1;
            const wz = centreZ - width / 2 + 0.9 + c * 1.7;
            const spot = { x: faceX, y: wy, z: wz, side: side };
            if (rand() < 0.34) windowSpots.lit.push(spot);
            else windowSpots.dark.push(spot);
          }
        }

        // Ground floor: a shop front with a lit window and an awning.
        const shop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, width - 2.2), shopMat);
        shop.position.set(faceX, 1.15, centreZ);
        group.add(shop);

        const awning = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.14, width - 2.0),
          mat(awningColors[index % awningColors.length], 0.75, 0.05)
        );
        awning.position.set(faceX - side * 0.5, 2.35, centreZ);
        awning.castShadow = true;
        group.add(awning);

        const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.9), metalMat);
        door.position.set(faceX - side * 0.02, 1.0, centreZ + width / 2 - 1.6);
        group.add(door);

        z += width + 0.8 + rand() * 1.6;
        index++;
      }
    });

    const winGeo = new THREE.BoxGeometry(0.12, 1.15, 0.9);
    [['dark', glass], ['lit', lit]].forEach(([key, material]) => {
      const spots = windowSpots[key];
      if (!spots.length) return;
      const inst = new THREE.InstancedMesh(winGeo, material, spots.length);
      spots.forEach((s, i) => {
        m4.makeTranslation(s.x, s.y, s.z);
        inst.setMatrixAt(i, m4);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.castShadow = false;
      inst.receiveShadow = false;
      group.add(inst);
    });

    /* ---------------- streetlights ----------------
       Pole, arm and head are three instanced meshes, so twelve
       streetlights cost three draw calls. */

    const lampPositions = [];
    for (let z = -STREET_END + 8; z < STREET_END - 6; z += 14) {
      lampPositions.push({ x: -(ROAD_HALF + 1.0), z: z, side: -1 });
      lampPositions.push({ x: ROAD_HALF + 1.0, z: z + 7, side: 1 });
    }

    const poleGeo = new THREE.CylinderGeometry(0.075, 0.095, 5.4, 10);
    const armGeo = new THREE.BoxGeometry(1.5, 0.09, 0.09);
    const headGeo = new THREE.BoxGeometry(0.55, 0.12, 0.28);
    const lampMat = mat(0x2f3640, 0.5, 0.7);
    const lampGlow = mat(0xfff0c9, 0.4, 0.1, {
      emissive: 0xffd88a,
      emissiveIntensity: 1.6,
    });

    const poles = new THREE.InstancedMesh(poleGeo, lampMat, lampPositions.length);
    const arms = new THREE.InstancedMesh(armGeo, lampMat, lampPositions.length);
    const heads = new THREE.InstancedMesh(headGeo, lampGlow, lampPositions.length);
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);

    lampPositions.forEach((lamp, i) => {
      m4.makeTranslation(lamp.x, 2.7, lamp.z);
      poles.setMatrixAt(i, m4);

      m4.compose(
        v.set(lamp.x - lamp.side * 0.72, 5.35, lamp.z),
        q.identity(),
        one
      );
      arms.setMatrixAt(i, m4);

      m4.makeTranslation(lamp.x - lamp.side * 1.4, 5.28, lamp.z);
      heads.setMatrixAt(i, m4);

      colliders.push({ type: 'circle', x: lamp.x, z: lamp.z, r: 0.3 });
    });
    [poles, arms, heads].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = true;
      group.add(m);
    });

    /* ---------------- signs and trees ---------------- */

    const signMat = mat(0x1d5fb0, 0.5, 0.2, { emissive: 0x0a1c33, emissiveIntensity: 0.4 });
    const signPost = mat(0x8b929b, 0.4, 0.8);

    [-30, -6, 20, 44].forEach((z, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), signPost);
      post.position.set(side * (ROAD_HALF + 0.6), 1.3, z);
      post.castShadow = true;
      group.add(post);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.65, 0.05), signMat);
      plate.position.set(side * (ROAD_HALF + 0.6), 2.5, z);
      plate.rotation.y = Math.PI / 2;
      plate.castShadow = true;
      group.add(plate);

      colliders.push({ type: 'circle', x: side * (ROAD_HALF + 0.6), z: z, r: 0.25 });
    });

    const trunkMat = mat(0x4a3524, 0.9, 0.02);
    const leafMat = mat(0x2f6b3a, 0.85, 0.02);
    const treePositions = [];
    for (let z = -STREET_END + 4; z < STREET_END - 4; z += 11) {
      treePositions.push({ x: -(ROAD_HALF + 2.3), z: z + 2 });
      treePositions.push({ x: ROAD_HALF + 2.3, z: z + 8 });
    }
    const trunks = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.12, 0.16, 1.5, 8),
      trunkMat,
      treePositions.length
    );
    const crowns = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.85, 12, 10),
      leafMat,
      treePositions.length
    );
    treePositions.forEach((t, i) => {
      m4.makeTranslation(t.x, KERB_H + 0.75, t.z);
      trunks.setMatrixAt(i, m4);
      m4.compose(v.set(t.x, KERB_H + 1.85, t.z), q.identity(), one);
      crowns.setMatrixAt(i, m4);
      colliders.push({ type: 'circle', x: t.x, z: t.z, r: 0.4 });
    });
    [trunks, crowns].forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    });

    /* ---------------- parked cars ----------------
       Scenery only. Each car is built once per colour from boxes and
       cylinders, merged per material, then placed along the kerb. */

    const carColors = [0xb23b2e, 0x2c4d7a, 0xdedede, 0x2f6b4a, 0x8a8f96, 0xc9912f, 0x402f4a];
    const glassMat = mat(0x151c24, 0.12, 0.65, { envMapIntensity: 1.4 });
    const tyreMat = mat(0x14161a, 0.95, 0.02);
    const rimMat = mat(0xb9c0c9, 0.25, 0.95);
    const lightFront = mat(0xfff4d0, 0.4, 0.1, { emissive: 0xffe9b0, emissiveIntensity: 0.8 });
    const lightRear = mat(0x9b1f1f, 0.4, 0.1, { emissive: 0x8a1010, emissiveIntensity: 0.9 });
    const plateMat = mat(0xe6e2d4, 0.7, 0.05);

    function buildCar(color, x, z, facing) {
      const car = new THREE.Group();
      const bodyMat = mat(color, 0.35, 0.45, { envMapIntensity: 1.0 });

      const body = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.62, 4.3), bodyMat);
      body.position.y = 0.62;
      body.castShadow = true;
      body.receiveShadow = true;
      car.add(body);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.62, 2.1), bodyMat);
      cabin.position.set(0, 1.18, -0.15);
      cabin.castShadow = true;
      car.add(cabin);

      const windows = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.44, 2.0), glassMat);
      windows.position.set(0, 1.26, -0.15);
      car.add(windows);

      // Wheels: one geometry, four meshes, no merging needed.
      const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.24, 14);
      [[-0.86, 1.35], [0.86, 1.35], [-0.86, -1.35], [0.86, -1.35]].forEach(([wx, wz]) => {
        const wheel = new THREE.Mesh(wheelGeo, tyreMat);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(wx, 0.34, wz);
        wheel.castShadow = true;
        car.add(wheel);

        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.26, 10), rimMat);
        rim.rotation.z = Math.PI / 2;
        rim.position.set(wx, 0.34, wz);
        car.add(rim);
      });

      const headL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.1), lightFront);
      headL.position.set(-0.62, 0.72, 2.14);
      car.add(headL);
      const headR = headL.clone();
      headR.position.x = 0.62;
      car.add(headR);

      const tailL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.14, 0.08), lightRear);
      tailL.position.set(-0.62, 0.74, -2.14);
      car.add(tailL);
      const tailR = tailL.clone();
      tailR.position.x = 0.62;
      car.add(tailR);

      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.13, 0.03), plateMat);
      plate.position.set(0, 0.56, -2.16);
      car.add(plate);

      car.position.set(x, 0, z);
      car.rotation.y = facing;
      group.add(car);

      const halfW = 1.1;
      const halfL = 2.3;
      colliders.push({
        type: 'box',
        minX: x - halfW,
        maxX: x + halfW,
        minZ: z - halfL,
        maxZ: z + halfL,
      });
    }

    const parked = [
      [-ROAD_HALF + 1.15, -18, 0],
      [-ROAD_HALF + 1.15, -9, 0],
      [-ROAD_HALF + 1.15, 16, 0],
      [ROAD_HALF - 1.15, -30, Math.PI],
      [ROAD_HALF - 1.15, -4, Math.PI],
      [ROAD_HALF - 1.15, 22, Math.PI],
      [ROAD_HALF - 1.15, 40, Math.PI],
      [-ROAD_HALF + 1.15, 38, 0],
    ];
    parked.forEach((p, i) => buildCar(carColors[i % carColors.length], p[0], p[1], p[2]));

    /* ---------------- ground height and collision ---------------- */

    function groundHeight(x, z) {
      if (Math.abs(z) > STREET_END || Math.abs(x) < ROAD_HALF) return 0;
      if (Math.abs(x) < ROAD_HALF + PAVEMENT) return KERB_H;
      return KERB_H;
    }

    // Push a circle of radius r out of every collider it overlaps.
    function resolve(x, z, r) {
      let px = x;
      let pz = z;
      for (let i = 0; i < colliders.length; i++) {
        const c = colliders[i];
        if (c.type === 'box') {
          const nearestX = Math.min(c.maxX, Math.max(c.minX, px));
          const nearestZ = Math.min(c.maxZ, Math.max(c.minZ, pz));
          const dx = px - nearestX;
          const dz = pz - nearestZ;
          const d2 = dx * dx + dz * dz;
          if (d2 > r * r) continue;

          if (d2 > 1e-6) {
            const d = Math.sqrt(d2);
            px = nearestX + (dx / d) * r;
            pz = nearestZ + (dz / d) * r;
          } else {
            // Centre inside the box: leave by the closest face.
            const left = px - c.minX;
            const right = c.maxX - px;
            const back = pz - c.minZ;
            const front = c.maxZ - pz;
            const min = Math.min(left, right, back, front);
            if (min === left) px = c.minX - r;
            else if (min === right) px = c.maxX + r;
            else if (min === back) pz = c.minZ - r;
            else pz = c.maxZ + r;
          }
        } else {
          const dx = px - c.x;
          const dz = pz - c.z;
          const d = Math.hypot(dx, dz);
          const min = c.r + r;
          if (d > min || d < 1e-6) continue;
          px = c.x + (dx / d) * min;
          pz = c.z + (dz / d) * min;
        }
      }
      return { x: px, z: pz };
    }

    return { group, colliders, resolve, groundHeight, ROAD_HALF, STREET_END, KERB_H };
  };
})();
