/* ==================================================================
   camera-rig.js
   A small orbit camera that follows the robot.

   The camera position is computed in spherical coordinates around a
   point that chases the robot (yaw, pitch, distance). The yaw is the
   robot's heading plus whatever the user has dragged, so turning the
   robot swings the camera with it but dragging still works.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  RP.createCameraRig = function (camera, domElement) {
    const limits = { minPitch: 0.02, maxPitch: 1.15, minDist: 2.6, maxDist: 13 };

    const rig = {
      userYaw: 0.0, // extra rotation from dragging
      pitch: 0.16,
      distance: 5.9,
      // smoothed values, so the camera glides instead of snapping
      yawSmooth: null,
      pitchSmooth: 0.16,
      distSmooth: 5.9,
      target: new THREE.Vector3(0, 1.05, 0),
      targetSmooth: new THREE.Vector3(0, 1.05, 0),
      dragging: false,
    };

    let lastX = 0;
    let lastY = 0;

    function onDown(e) {
      rig.dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      domElement.setPointerCapture && domElement.setPointerCapture(e.pointerId);
    }

    function onMove(e) {
      if (!rig.dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      rig.userYaw -= dx * 0.005;
      rig.pitch = Math.min(limits.maxPitch, Math.max(limits.minPitch, rig.pitch + dy * 0.004));
    }

    function onUp(e) {
      rig.dragging = false;
      domElement.releasePointerCapture && domElement.releasePointerCapture(e.pointerId);
    }

    function onWheel(e) {
      e.preventDefault();
      rig.distance = Math.min(
        limits.maxDist,
        Math.max(limits.minDist, rig.distance + Math.sign(e.deltaY) * 0.55)
      );
    }

    domElement.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    domElement.addEventListener('wheel', onWheel, { passive: false });

    /* -------------------------------------------------------------
       update(): called once per frame.
       robotPos  - world position of the robot root
       robotYaw  - heading in radians
       ------------------------------------------------------------- */
    rig.update = function (dt, robotPos, robotYaw, followWeight) {
      const follow = followWeight === undefined ? 1 : followWeight;

      // Where the camera is aiming: a point at chest height that
      // chases the robot with a little lag.
      rig.target.set(robotPos.x, robotPos.y + 1.05, robotPos.z);
      rig.targetSmooth.lerp(rig.target, 1 - Math.exp(-8 * dt));

      // Heading the camera wants to sit behind, blended with the
      // robot heading by followWeight (1 = always behind the robot).
      const desiredYaw = robotYaw * follow + rig.userYaw;

      if (rig.yawSmooth === null) rig.yawSmooth = desiredYaw;
      // Angle lerp that survives the wrap at +/-PI.
      let diff = desiredYaw - rig.yawSmooth;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      rig.yawSmooth += diff * (1 - Math.exp(-5 * dt));

      rig.pitchSmooth += (rig.pitch - rig.pitchSmooth) * (1 - Math.exp(-9 * dt));
      rig.distSmooth += (rig.distance - rig.distSmooth) * (1 - Math.exp(-7 * dt));

      const p = rig.pitchSmooth;
      const d = rig.distSmooth;
      const y = rig.yawSmooth;

      // Spherical -> cartesian. The camera sits opposite the facing
      // direction, so it looks at the robot's back while walking.
      camera.position.set(
        rig.targetSmooth.x + Math.sin(y) * Math.cos(p) * d,
        rig.targetSmooth.y + Math.sin(p) * d + 0.35,
        rig.targetSmooth.z + Math.cos(y) * Math.cos(p) * d
      );
      camera.lookAt(rig.targetSmooth);
    };

    rig.reset = function () {
      rig.userYaw = 0;
      rig.pitch = 0.16;
      rig.distance = 5.9;
    };

    return rig;
  };
})();
