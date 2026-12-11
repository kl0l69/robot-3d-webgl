/* ==================================================================
   world.js
   Renderer, camera, lights and the stage the robot stands on.

   Lighting setup is a small three point rig (key / fill / rim) plus a
   hemisphere light for the sky bounce. The key light is the only one
   that casts shadows, because shadow maps are expensive.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  // Vertical gradient painted into a canvas. Used for the sky behind
  // the robot and, as an equirectangular texture, for reflections.
  function gradientTexture(stops, w, h) {
    const canvas = document.createElement('canvas');
    canvas.width = w || 8;
    canvas.height = h || 256;
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    stops.forEach((s) => g.addColorStop(s[0], s[1]));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  RP.createWorld = function (canvas) {
    /* ---------------- renderer ---------------- */

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    // sRGB output + filmic tone mapping. Without these the white shell
    // clips to flat grey and the whole render looks washed out.
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.74;

    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    /* ---------------- scene ---------------- */

    const scene = new THREE.Scene();
    scene.background = gradientTexture([
      [0, '#12203a'],
      [0.42, '#0b1424'],
      [1, '#04070c'],
    ]);
    scene.fog = new THREE.Fog(0x070c14, 8, 21);

    // A tiny environment map built from a gradient. Metals need
    // something to reflect, otherwise they render nearly black.
    const envSource = gradientTexture(
      [
        [0, '#4d6b9c'],
        [0.5, '#1d2739'],
        [0.52, '#0a0e15'],
        [1, '#04060a'],
      ],
      64,
      128
    );
    envSource.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    scene.environment = pmrem.fromEquirectangular(envSource).texture;
    envSource.dispose();
    pmrem.dispose();

    /* ---------------- camera ---------------- */

    const camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / window.innerHeight,
      0.1,
      200
    );
    camera.position.set(0, 2.4, 6.5);
    camera.lookAt(0, 1.1, 0);

    /* ---------------- lights ---------------- */

    const hemi = new THREE.HemisphereLight(0x9fc0ff, 0x141a24, 0.18);
    scene.add(hemi);

    // Key light: the sun. Placed high and to the right so the shadow
    // falls to the left of the robot and stays inside the stage.
    const key = new THREE.DirectionalLight(0xfff1dd, 1.35);
    key.position.set(5, 8, 4.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.camera.left = -7;
    key.shadow.camera.right = 7;
    key.shadow.camera.top = 7;
    key.shadow.camera.bottom = -7;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    scene.add(key);
    scene.add(key.target);

    // Cool rim light from behind, separates the robot from the fog.
    const rim = new THREE.DirectionalLight(0x4fc6ff, 0.85);
    rim.position.set(-6, 4, -6);
    scene.add(rim);

    // Warm fill from the front left, keeps the shadow side readable.
    const fill = new THREE.DirectionalLight(0xff9a5c, 0.35);
    fill.position.set(-4, 2.2, 5);
    scene.add(fill);

    /* ---------------- stage ---------------- */

    const stage = new THREE.Mesh(
      new THREE.CircleGeometry(9, 96),
      new THREE.MeshStandardMaterial({
        color: 0x05080e,
        roughness: 0.92,
        metalness: 0.08,
        envMapIntensity: 0.16,
      })
    );
    stage.rotation.x = -Math.PI / 2;
    stage.receiveShadow = true;
    scene.add(stage);

    // Grid drawn slightly above the floor to avoid z-fighting.
    const grid = new THREE.GridHelper(18, 36, 0x2f4a72, 0x172231);
    grid.position.y = 0.003;
    grid.material.transparent = true;
    grid.material.opacity = 0.5;
    scene.add(grid);

    // Two accent rings so the eye has something to read the scale from.
    [2.6, 4.2].forEach((r, i) => {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r, r + 0.015, 128),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0xff8a3d : 0x3fdcff,
          transparent: true,
          opacity: i === 0 ? 0.35 : 0.18,
          side: THREE.DoubleSide,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.006;
      scene.add(ring);
    });

    /* ---------------- resize ---------------- */

    function resize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
    }
    window.addEventListener('resize', resize);

    return { renderer, scene, camera, lights: { hemi, key, rim, fill }, stage, resize };
  };
})();
