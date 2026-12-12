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

  const speech = RP.createSpeech(robot, world.camera);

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
  const BODY_RADIUS = 0.42; // used against the city colliders
  const city = world.city;

  function jump() {
    if (motion.airborne) return;
    if (dance.active) stopDance();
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

  /* ---------------- speech and dance ---------------- */

  const DANCES = RP.DANCES || [];
  const STORE_KEY = 'ares01.dance';
  const DANCE_PASSES = 2; // how many times a routine repeats before it stops

  const dance = { active: false, t: 0, routine: DANCES[0] };

  const TALK_ORDER = ['intro', 'walk', 'jump', 'dance'];
  let talkIndex = 0;
  let walkLineAt = -100;

  function loadDanceIndex() {
    try {
      const saved = parseInt(window.localStorage.getItem(STORE_KEY), 10);
      if (!isNaN(saved) && saved >= 0 && saved < DANCES.length) return saved;
    } catch (err) {
      // Private mode or storage disabled: just start from the first one.
    }
    return 0;
  }

  function saveDanceIndex(index) {
    try {
      window.localStorage.setItem(STORE_KEY, String(index));
    } catch (err) {
      // Nothing to do: the choice simply does not survive a reload.
    }
  }

  let danceIndex = loadDanceIndex();

  function talk() {
    speech.say(TALK_ORDER[talkIndex % TALK_ORDER.length]);
    talkIndex += 1;
  }

  function startDance() {
    dance.routine = DANCES[danceIndex];
    dance.t = 0;
    dance.active = true;
    speech.say('dance');
  }

  // G starts the current dance, and each further press moves to the
  // next routine and starts it, so the four can be cycled quickly.
  function danceKey() {
    if (dance.active) nextDance();
    else startDance();
  }

  function nextDance() {
    danceIndex = (danceIndex + 1) % DANCES.length;
    saveDanceIndex(danceIndex);
    hud.setActiveDance(danceIndex);
    startDance();
  }

  function selectDance(index) {
    if (index < 0 || index >= DANCES.length) return;
    danceIndex = index;
    saveDanceIndex(danceIndex);
    hud.setActiveDance(danceIndex);
    startDance();
  }

  // The routine clock stops where it is, so the pose can blend back to
  // the walk cycle from whatever frame the dance was interrupted on.
  function stopDance() {
    dance.active = false;
  }

  /* ---------------- one frame ---------------- */

  let time = 0;

  function update(dt) {
    time += dt;

    /* -- dance -- */
    if (dance.active && dance.routine) {
      dance.t += dt;
      if (dance.t >= dance.routine.length * DANCE_PASSES) dance.active = false;
    }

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

    // Walking, turning or strafing takes control back immediately.
    const moving =
      input.forward || input.back || input.left || input.right || input.strafeL || input.strafeR;
    if (dance.active && moving) stopDance();

    /* -- integrate position -- */
    const sinY = Math.sin(motion.yaw);
    const cosY = Math.cos(motion.yaw);

    // Forward in local space is +Z, so the world direction is
    // (sin yaw, 0, cos yaw). Right is that vector rotated -90 degrees.
    robot.root.position.x += (sinY * motion.speed - cosY * motion.side) * dt;
    robot.root.position.z += (cosY * motion.speed + sinY * motion.side) * dt;

    // Keep the robot on the street and out of the buildings, the
    // parked cars and the poles.
    const solved = city.resolve(robot.root.position.x, robot.root.position.z, BODY_RADIUS);
    const limitX = city.ROAD_HALF + 2.8;
    const limitZ = city.STREET_END - 3;
    robot.root.position.x = Math.max(-limitX, Math.min(limitX, solved.x));
    robot.root.position.z = Math.max(-limitZ, Math.min(limitZ, solved.z));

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
    // The pavement is a kerb height above the road.
    robot.root.position.y =
      motion.y + city.groundHeight(robot.root.position.x, robot.root.position.z);
    robot.root.rotation.y = motion.yaw;

    // Move the sun with the robot so the shadow map stays on him.
    world.lights.key.position.set(robot.root.position.x + 5, 8, robot.root.position.z + 4.5);
    world.lights.key.target.position.set(robot.root.position.x, 0, robot.root.position.z);
    world.lights.key.target.updateMatrixWorld();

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
      dance: {
        active: dance.active,
        t: dance.routine ? dance.t % dance.routine.length : 0,
        routine: dance.routine,
      },
    });

    // One walking line per session, and only after the intro is done.
    if (
      !dance.active &&
      Math.abs(motion.speed) > 1.0 &&
      time > 8 &&
      time - walkLineAt > 30 &&
      !speech.isTalking()
    ) {
      walkLineAt = time;
      speech.say('walk');
    }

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

    // After the render, so the camera matrices are current.
    speech.update(dt, time);
  }

  /* ---------------- hud + hover ---------------- */

  const hud = RP.createHud(input, {
    onJump: jump,
    onReset: reset,
    onTalk: talk,
    onDance: danceKey,
    onSelectDance: selectDance,
  });
  hud.setActiveDance(danceIndex);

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
    speech,
    dance,
    talk,
    startDance,
    stopDance,
    nextDance,
    selectDance,
    danceList: DANCES,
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
