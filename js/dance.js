/* ==================================================================
   dance.js
   The dance routines and the blend that applies them to the rig.

   A routine is a pure function of its own clock: given the time t it
   returns the target angle for each joint channel. Nothing is stored
   between frames, so a routine can be started, interrupted or
   restarted at any moment and the pose is always well defined.

   Each routine loops on its own length, and pose() mixes the result
   over the walk cycle with a weight that eases in and out, so
   entering a dance, leaving it and cancelling it with the movement
   keys all stay smooth.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  const TAU = Math.PI * 2;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

  // A smooth 0..1..0 window, used to bring one move in and out.
  function window01(t, from, to) {
    if (t <= from || t >= to) return 0;
    return Math.sin(((t - from) / (to - from)) * Math.PI);
  }

  /* ---------------------------------------------------------------
     PUBG victory emote
     The lobby dance from PUBG Mobile: standing bounce, fists held up
     near the chest, alternating short punches on the beat, hips
     swaying and knees dipping, then both arms up on the last bar.
     --------------------------------------------------------------- */

  function pubgPose(t) {
    const beat = 0.6;
    const ph = (t / beat) * Math.PI;
    const sway = Math.sin(ph);
    const bounce = Math.abs(Math.sin(ph));
    const finish = window01(t, 5.1, 6.4);

    // Fists at chest height, elbows tucked, punching alternately.
    let armLx = -1.15 - 0.35 * Math.max(0, sway);
    let armRx = -1.15 - 0.35 * Math.max(0, -sway);
    let foreLx = -1.55 + 0.45 * Math.max(0, sway);
    let foreRx = -1.55 + 0.45 * Math.max(0, -sway);
    let armLz = -0.5;
    let armRz = 0.5;

    if (finish > 0) {
      armLz += (-2.35 - armLz) * finish;
      armRz += (2.35 - armRz) * finish;
      armLx += (-0.25 - armLx) * finish;
      armRx += (-0.25 - armRx) * finish;
      foreLx += (-0.2 - foreLx) * finish;
      foreRx += (-0.2 - foreRx) * finish;
    }

    return {
      hipsY: 0.22 * sway,
      torsoY: -0.3 * sway,
      torsoX: 0.05 + 0.06 * bounce,
      headY: 0.18 * sway,
      headX: 0.06 + 0.08 * bounce,
      armLx,
      armRx,
      armLz,
      armRz,
      foreLx,
      foreRx,
      thighL: -0.12 * bounce,
      thighR: -0.12 * bounce,
      shinL: 0.16 + 0.3 * bounce,
      shinR: 0.16 + 0.3 * bounce,
      footL: -0.1 - 0.14 * bounce,
      footR: -0.1 - 0.14 * bounce,
      bodyY: -0.055 * bounce,
      bodyZ: 0.05 * sway,
    };
  }

  /* ---------------------------------------------------------------
     Hip-hop
     Heavier and slower than the emote: weight shifts from foot to
     foot, shoulders roll, one arm crosses the body while the other
     swings out, with a lean and a knee bounce on every beat.
     --------------------------------------------------------------- */

  function hiphopPose(t) {
    const beat = 0.5;
    const ph = (t / beat) * Math.PI;
    const sway = Math.sin(ph);
    const roll = Math.cos(ph);
    const bounce = Math.abs(Math.sin(ph));
    const point = window01(t, 3.5, 5.0); // one arm points up mid-routine

    // Left arm swings across the body, right arm swings out, then swap.
    let armLx = -0.5 - 0.5 * Math.max(0, sway);
    let armRx = -0.5 - 0.5 * Math.max(0, -sway);
    let armLz = -0.45 - 0.5 * Math.max(0, -sway);
    let armRz = 0.45 + 0.5 * Math.max(0, sway);
    let foreLx = -0.9 - 0.5 * Math.max(0, sway);
    let foreRx = -0.9 - 0.5 * Math.max(0, -sway);

    if (point > 0) {
      armRz += (1.9 - armRz) * point;
      armRx += (-0.15 - armRx) * point;
      foreRx += (-0.1 - foreRx) * point;
    }

    return {
      hipsY: 0.3 * sway,
      torsoY: -0.42 * sway,
      torsoX: 0.1 + 0.04 * bounce,
      headY: 0.26 * sway,
      headX: 0.05 + 0.05 * bounce,
      headZ: 0.1 * roll,
      armLx,
      armRx,
      armLz,
      armRz,
      foreLx,
      foreRx,
      thighL: -0.22 * Math.max(0, sway),
      thighR: -0.22 * Math.max(0, -sway),
      shinL: 0.2 + 0.4 * Math.max(0, sway),
      shinR: 0.2 + 0.4 * Math.max(0, -sway),
      footL: -0.15 - 0.1 * Math.max(0, sway),
      footR: -0.15 - 0.1 * Math.max(0, -sway),
      hipZ: 0.1 * sway,
      bodyY: -0.07 * bounce,
      bodyZ: 0.09 * sway,
    };
  }

  /* ---------------------------------------------------------------
     Comic
     Deliberately silly: high-knee march with the elbows stuck out,
     head tilting side to side, then a double take where the head
     snaps left and right before the next loop.
     --------------------------------------------------------------- */

  function comicPose(t) {
    const beat = 0.42;
    const ph = (t / beat) * Math.PI;
    const step = Math.sin(ph);
    const lift = Math.max(0, step);
    const liftR = Math.max(0, -step);
    const snap = window01(t, 4.6, 6.2);
    const doubleTake = snap > 0 ? Math.sin((t - 4.6) * 9) * snap : 0;

    return {
      hipsY: -0.18 * step,
      torsoY: 0.16 * step,
      torsoX: 0.04,
      headY: 0.1 * step + 0.5 * doubleTake,
      headX: 0.05 * Math.abs(step),
      headZ: 0.18 * step,
      // Elbows out to the sides, forearms hanging: the chicken look.
      armLz: -(1.25 + 0.25 * step),
      armRz: 1.25 - 0.25 * step,
      armLx: -0.25 + 0.2 * Math.sin(ph * 2),
      armRx: -0.25 - 0.2 * Math.sin(ph * 2),
      foreLx: -1.1,
      foreRx: -1.1,
      foreLz: -0.5 * lift,
      foreRz: 0.5 * liftR,
      thighL: -0.75 * lift,
      thighR: -0.75 * liftR,
      shinL: 0.15 + 0.95 * lift,
      shinR: 0.15 + 0.95 * liftR,
      footL: -0.15 - 0.35 * lift,
      footR: -0.15 - 0.35 * liftR,
      bodyY: 0.02 * Math.abs(step),
      bodyZ: 0.06 * step,
    };
  }

  /* ---------------------------------------------------------------
     Robot
     Mechanical and stepped: the body moves in short bursts and then
     holds, the head turns in quarter turns, the arms fold into right
     angles. The hold is what sells it, so each step is a fast ease
     followed by a freeze.
     --------------------------------------------------------------- */

  function stepValue(t, step) {
    const i = Math.floor(t / step);
    const f = (t % step) / step;
    const k = f < 0.3 ? ease(f / 0.3) : 1; // move, then hold
    return { i, k };
  }

  function robotPose(t) {
    const step = 0.45;
    const { i, k } = stepValue(t, step);
    const odd = i % 2 === 0 ? 1 : -1;

    // Each step alternates between two fixed poses, so the motion
    // snaps from one right angle to the other.
    const armLz = -0.5 - 0.45 * (odd > 0 ? 1 : 0.2) * k;
    const armRz = 0.5 + 0.45 * (odd > 0 ? 0.2 : 1) * k;
    const headTurn = odd * (Math.PI / 2) * 0.42 * k;

    return {
      hipsY: 0.3 * odd * k,
      torsoY: -0.4 * odd * k,
      torsoX: 0.02,
      headY: headTurn,
      headX: 0.04 * k,
      armLz,
      armRz,
      armLx: -0.35 - 0.55 * k,
      armRx: -0.35 - 0.55 * (1 - k),
      foreLx: -1.5 * k,
      foreRx: -1.5 * (1 - k),
      thighL: -0.18 * k,
      thighR: -0.18 * (1 - k),
      shinL: 0.25 * k,
      shinR: 0.25 * (1 - k),
      footL: -0.12,
      footR: -0.12,
      bodyY: -0.02 * k,
      bodyZ: 0,
    };
  }

  RP.DANCES = [
    { id: 'pubg', label: 'PUBG', length: 6.4, pose: pubgPose },
    { id: 'hiphop', label: 'Hip-hop', length: 7.0, pose: hiphopPose },
    { id: 'comic', label: 'Comic', length: 6.6, pose: comicPose },
    { id: 'robot', label: 'Robot', length: 7.2, pose: robotPose },
  ];

  /* ---------------------------------------------------------------
     Apply a routine's targets over the pose that is already on the
     rig. w is the blend weight, 0 = pure walk cycle, 1 = pure dance.
     --------------------------------------------------------------- */

  const CHANNELS = [
    ['hipsY', (j) => j.hips.rotation, 'y'],
    ['torsoY', (j) => j.torso.rotation, 'y'],
    ['torsoX', (j) => j.torso.rotation, 'x'],
    ['headY', (j) => j.head.rotation, 'y'],
    ['headX', (j) => j.head.rotation, 'x'],
    ['headZ', (j) => j.head.rotation, 'z'],
    ['armLx', (j) => j.armL.arm.rotation, 'x'],
    ['armRx', (j) => j.armR.arm.rotation, 'x'],
    ['armLz', (j) => j.armL.arm.rotation, 'z'],
    ['armRz', (j) => j.armR.arm.rotation, 'z'],
    ['foreLx', (j) => j.armL.forearm.rotation, 'x'],
    ['foreRx', (j) => j.armR.forearm.rotation, 'x'],
    ['foreLz', (j) => j.armL.forearm.rotation, 'z'],
    ['foreRz', (j) => j.armR.forearm.rotation, 'z'],
    ['thighL', (j) => j.legL.thigh.rotation, 'x'],
    ['thighR', (j) => j.legR.thigh.rotation, 'x'],
    ['shinL', (j) => j.legL.shin.rotation, 'x'],
    ['shinR', (j) => j.legR.shin.rotation, 'x'],
    ['footL', (j) => j.legL.foot.rotation, 'x'],
    ['footR', (j) => j.legR.foot.rotation, 'x'],
    ['hipZ', (j) => j.legL.hip.rotation, 'z'],
    ['hipZ', (j) => j.legR.hip.rotation, 'z'],
  ];

  RP.applyDance = function (robot, targets, w) {
    const j = robot.joints;
    for (let c = 0; c < CHANNELS.length; c++) {
      const [key, getter, axis] = CHANNELS[c];
      const target = targets[key];
      if (target === undefined) continue;
      const rot = getter(j);
      rot[axis] = rot[axis] * (1 - w) + target * w;
    }

    if (targets.bodyY !== undefined) {
      robot.body.position.y = robot.body.position.y * (1 - w) + targets.bodyY * w;
    }
    if (targets.bodyZ !== undefined) {
      robot.body.rotation.z = robot.body.rotation.z * (1 - w) + targets.bodyZ * w;
    }
    robot.body.rotation.y = (targets.bodyYaw || 0) * w;
  };
})();
