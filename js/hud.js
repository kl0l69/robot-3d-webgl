/* ==================================================================
   hud.js
   Keyboard and touch input, the stats panel and the part tooltip.
   Nothing in here touches the 3D scene directly: it only fills the
   `input` object that main.js reads every frame.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  const KEYMAP = {
    KeyW: 'forward',
    ArrowUp: 'forward',
    KeyS: 'back',
    ArrowDown: 'back',
    KeyA: 'left',
    ArrowLeft: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    KeyQ: 'strafeL',
    KeyE: 'strafeR',
    ShiftLeft: 'run',
    ShiftRight: 'run',
    KeyF: 'wave',
  };

  RP.createHud = function (input, actions) {
    const fpsEl = document.getElementById('fps');
    const speedEl = document.getElementById('speed');
    const headingEl = document.getElementById('heading');
    const partsEl = document.getElementById('parts');
    const tooltip = document.getElementById('tooltip');
    const helpPanel = document.getElementById('helpPanel');
    const padButtons = Array.from(document.querySelectorAll('.pad-btn'));
    const actionButtons = Array.from(document.querySelectorAll('.action-btn'));
    const danceList = document.getElementById('danceList');
    const danceButtons = [];

    /* ---------------- keyboard ---------------- */

    window.addEventListener('keydown', (e) => {
      const action = KEYMAP[e.code];
      if (action) {
        input[action] = true;
        e.preventDefault();
      }

      if (e.code === 'Space') {
        actions.onJump();
        e.preventDefault();
      }
      if (e.code === 'KeyR') actions.onReset();
      if (e.code === 'KeyT') {
        actions.onTalk();
        e.preventDefault();
      }
      if (e.code === 'KeyG') {
        actions.onDance();
        e.preventDefault();
      }
      if (e.code === 'KeyH') {
        helpPanel.style.display = helpPanel.style.display === 'none' ? '' : 'none';
      }
    });

    window.addEventListener('keyup', (e) => {
      const action = KEYMAP[e.code];
      if (action) input[action] = false;
    });

    // If the window loses focus mid step the keyup never arrives,
    // which leaves the robot walking forever. Clear everything.
    window.addEventListener('blur', () => {
      Object.keys(input).forEach((k) => (input[k] = false));
      padButtons.forEach((b) => b.classList.remove('active'));
    });

    /* ---------------- on screen pad ---------------- */

    padButtons.forEach((btn) => {
      const key = btn.dataset.key;

      const press = (e) => {
        e.preventDefault();
        btn.classList.add('active');
        if (key === 'wave') {
          input.wave = true;
        } else {
          input[key] = true;
        }
      };

      const release = () => {
        btn.classList.remove('active');
        if (key === 'wave') input.wave = false;
        else input[key] = false;
      };

      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('pointerleave', release);
    });

    /* ---------------- talk and dance buttons ---------------- */

    actionButtons.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        if (btn.dataset.action === 'talk') actions.onTalk();
        else if (btn.dataset.action === 'dance') actions.onDance();

        // Quick press feedback: these are single shots, not holds.
        btn.classList.add('active');
        setTimeout(() => btn.classList.remove('active'), 220);
      });
    });

    /* ---------------- dance picker ---------------- */

    if (danceList && RP.DANCES) {
      RP.DANCES.forEach((dance, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dance-btn';
        btn.textContent = dance.label;
        btn.dataset.dance = String(index);
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          actions.onSelectDance(index);
        });
        danceList.appendChild(btn);
        danceButtons.push(btn);
      });
    }

    function setActiveDance(index) {
      danceButtons.forEach((btn, i) => btn.classList.toggle('active', i === index));
    }

    /* ---------------- stats ---------------- */

    let frames = 0;
    let acc = 0;
    let fps = 0;

    function tickStats(dt, info) {
      frames++;
      acc += dt;
      if (acc >= 0.3) {
        fps = Math.round(frames / acc);
        frames = 0;
        acc = 0;
        fpsEl.textContent = fps;
        speedEl.textContent = info.speed.toFixed(2) + ' m/s';
        headingEl.textContent = Math.round(info.heading) + '\u00b0';
        partsEl.textContent = info.parts;
      }
    }

    /* ---------------- tooltip ---------------- */

    function showTooltip(label, x, y) {
      tooltip.textContent = label;
      tooltip.style.left = x + 'px';
      tooltip.style.top = y + 'px';
      tooltip.classList.add('visible');
    }

    function hideTooltip() {
      tooltip.classList.remove('visible');
    }

    return { tickStats, showTooltip, hideTooltip, setActiveDance };
  };
})();
