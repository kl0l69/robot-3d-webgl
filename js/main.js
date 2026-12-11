/* ==================================================================
   main.js
   Boots everything and runs the frame loop: input -> movement ->
   pose -> camera -> render.
   ================================================================== */

(function () {
  const RP = window.RobotProject;

  const canvas = document.getElementById('scene');
  const world = RP.createWorld(canvas);
  const robot = RP.createRobot();
  world.scene.add(robot.root);

  const rig = RP.createCameraRig(world.camera, canvas);
  rig.userYaw = Math.PI * 0.78; // start looking at the robot from the front

  const input = {
    forward: false,
    back: false,
    left: false,
    right: false,
    strafeL: false,
    strafeR: false,
    run: false,
    wave: false,
  };

  /* ---------------- movement state ---------------- */

  const motion = {
    yaw: 0, // heading, radians
    speed: 0, // forward speed, m/s (negative = walking backwards)
    side: 0, // sideways speed, m/s
    phase: 0, // walk cycle phase
    y: 0, // height above the ground
    vy: 0, // vertical velocity
    airborne: false,
  };

  const WALK = 1.55;
  const RUN = 3.3;
  const BACK = 1.0;
  const SIDE = 1.15;
  const TURN = 2.3; // radians per second
  const GRAVITY = 15.0;
  const JUMP_V = 5.1;
  const ARENA = 7.4;

  function jump() {
    if (motion.airborne) return;
    motion.airborne = true;
    motion.vy = JUMP_V;
  }

  function reset() {
    motion.yaw = 0;
    motion.speed = 0;
    motion.side = 0;
    motion.y = 0;
    motion.vy = 0;
    motion.airborne = false;
    motion.phase = 0;
    robot.root.position.set(0, 0, 0);
    robot.root.rotation.y = 0;
    rig.reset();
    rig.userYaw = Math.PI * 0.78;
  }

  /* ---------------- one frame ---------------- */

  let time = 0;

  function update(dt) {
    time += dt;

    /* -- turning -- */
    const turnInput = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    motion.yaw += turnInput * TURN * dt;

    /* -- forward / backward -- */
    let targetSpeed = 0;
    if (input.forward) targetSpeed = input.run ? RUN : WALK;
    else if (input.back) targetSpeed = -BACK;

    // Accelerate towards the target instead of jumping to it, so the
    // walk starts and stops with a bit of weight.
    const accel = targetSpeed === 0 ? 9 : 6;
    motion.speed += (targetSpeed - motion.speed) * (1 - Math.exp(-accel * dt));
    if (Math.abs(motion.speed) < 0.01) motion.speed = 0;

    /* -- sideways -- */
    const sideInput = (input.strafeR ? 1 : 0) - (input.strafeL ? 1 : 0);
    motion.side += (sideInput * SIDE - motion.side) * (1 - Math.exp(-7 * dt));
    if (Math.abs(motion.side) < 0.01) motion.side = 0;

    /* -- integrate position -- */
    const sinY = Math.sin(motion.yaw);
    const cosY = Math.cos(motion.yaw);

    // Forward in local space is +Z, so the world direction is
    // (sin yaw, 0, cos yaw). Right is that vector rotated -90 degrees.
    robot.root.position.x += (sinY * motion.speed - cosY * motion.side) * dt;
    robot.root.position.z += (cosY * motion.speed + sinY * motion.side) * dt;

    // Keep the robot on the stage.
    const r = Math.hypot(robot.root.position.x, robot.root.position.z);
    if (r > ARENA) {
      robot.root.position.x *= ARENA / r;
      robot.root.position.z *= ARENA / r;
    }

    /* -- jump -- */
    if (motion.airborne) {
      motion.vy -= GRAVITY * dt;
      motion.y += motion.vy * dt;
      if (motion.y <= 0) {
        motion.y = 0;
        motion.vy = 0;
        motion.airborne = false;
      }
    }
    robot.root.position.y = motion.y;
    robot.root.rotation.y = motion.yaw;

    /* -- walk cycle -- */
    const groundSpeed = Math.abs(motion.speed) + Math.abs(motion.side) * 0.7;
    motion.phase += groundSpeed * dt * 5.2;
    // Speed normalised to 0..1 for the pose function. Running gives
    // a slightly larger stride than walking.
    const speedNorm = Math.min(1, groundSpeed / 2.6);

    /* -- pose -- */
    RP.pose(robot, {
      dt,
      time,
      phase: motion.phase,
      speedNorm,
      turnNorm: turnInput,
      strafeNorm: motion.side / SIDE,
      airborne: motion.airborne,
      wave: input.wave,
    });

    /* -- camera -- */
    // +PI puts the camera behind the robot instead of in front of it.
    rig.update(dt, robot.root.position, motion.yaw + Math.PI);

    /* -- hud -- */
    const heading = (((motion.yaw * 180) / Math.PI) % 360 + 360) % 360;
    hud.tickStats(dt, {
      speed: Math.abs(motion.speed) + Math.abs(motion.side),
      heading,
      parts: robot.parts.length,
    });

    world.renderer.render(world.scene, world.camera);
  }

  /* ---------------- hud + hover ---------------- */

  const hud = RP.createHud(input, { onJump: jump, onReset: reset });

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  canvas.addEventListener('pointermove', (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(pointer, world.camera);

    const hits = raycaster.intersectObjects(robot.parts, false);
    if (hits.length > 0 && !rig.dragging) {
      hud.showTooltip(hits[0].object.userData.label, e.clientX, e.clientY);
    } else {
      hud.hideTooltip();
    }
  });

  canvas.addEventListener('pointerleave', () => hud.hideTooltip());

  /* ---------------- loop ---------------- */

  const clock = new THREE.Clock();
  let rafId = 0;
  let demoMode = false;

  function frame() {
    rafId = requestAnimationFrame(frame);
    // Clamp dt so a tab that was in the background does not make the
    // robot teleport when it comes back.
    const dt = Math.min(clock.getDelta(), 0.05);
    update(dt);
  }

  // Render one frame before revealing the scene.
  update(0.016);
  document.getElementById('boot').classList.add('hidden');
  frame();

  /* ---------------- debug / capture hooks ----------------
     Handy while working on the project: freeze the loop and advance
     the simulation by hand, e.g. to grab a clean screenshot.
     Type robotApp.setDemo(true) in the console. */

  window.robotApp = {
    robot,
    world,
    rig,
    input,
    motion,
    setDemo(on) {
      demoMode = !!on;
      if (demoMode) {
        cancelAnimationFrame(rafId);
      } else {
        clock.getDelta();
        frame();
      }
    },
    step(dt) {
      update(dt || 1 / 60);
    },
    setView(userYaw, pitch, distance) {
      if (userYaw !== undefined) rig.userYaw = userYaw;
      if (pitch !== undefined) rig.pitch = pitch;
      if (distance !== undefined) rig.distance = distance;
    },
    isDemo() {
      return demoMode;
    },
  };
})();
