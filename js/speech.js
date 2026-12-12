/* ==================================================================
   speech.js
   The speech bubble above the robot's head and the spoken audio.

   The bubble is a plain DOM element, not part of the WebGL scene.
   Every frame the head joint is projected from world space to screen
   space, so the bubble follows the robot and the camera and stays
   readable at any distance. The line types out one character at a
   time, and the same line goes to the browser's speech synthesiser.

   The lines are Egyptian Arabic. When the device exposes an Arabic
   voice it is used; otherwise the English version of the same line is
   spoken, so the audio still makes sense on a machine without one.
   ================================================================== */

(function () {
  const RP = (window.RobotProject = window.RobotProject || {});

  const LINES = {
    intro: {
      ar: 'أهلاً بيك. أنا ARES-01، روبوت معمول لمشروع الكمبيوتر جرافيكس. جرّب تمشيني، أو خلّيني أرقصلك حاجة.',
      en: 'Hello. I am ARES-01, a robot built for a computer graphics project. Walk me around, or let me dance for you.',
    },
    walk: {
      ar: 'أنا ماشي على رجليّا، وكل خطوة بتتحسب من سرعتي مش من عدد الفريمات.',
      en: 'I walk on my own legs, and every step comes from my speed, not from the frame count.',
    },
    jump: {
      ar: 'نطة بسيطة بالجاذبية، وأول ما أوصل الأرض برجع أقف تاني.',
      en: 'A simple jump under gravity, and I am back on the ground before you know it.',
    },
    dance: {
      ar: 'كل رقصة ليها طابعها. اختار واحدة من القايمة تحت، أو اضغط G عشان تنقّل بينهم.',
      en: 'Every dance has its own style. Pick one from the list below, or press G to step through them.',
    },
  };

  const TYPE_MS = 26; // one character every 26 ms
  const HOLD = 2.6; // seconds the finished line stays up

  RP.createSpeech = function (robot, camera) {
    const bubble = document.getElementById('bubble');
    const textEl = document.getElementById('bubbleText');
    const anchor = new THREE.Vector3();

    let visible = false;
    let full = '';
    let shown = 0;
    let typedAt = 0;
    let hideAt = 0;
    let voices = [];

    /* ---------------- voice selection ---------------- */

    function refreshVoices() {
      if (!window.speechSynthesis) return;
      voices = window.speechSynthesis.getVoices() || [];
    }

    if (window.speechSynthesis) {
      refreshVoices();
      // Chrome fills the voice list asynchronously, so listen for it.
      if (window.speechSynthesis.addEventListener) {
        window.speechSynthesis.addEventListener('voiceschanged', refreshVoices);
      }
    }

    function pickVoice() {
      if (!voices.length) refreshVoices();
      const arabic = voices.filter((v) => /^ar/i.test(v.lang || ''));
      if (arabic.length) {
        const eg = arabic.find((v) => /^ar[-_]EG/i.test(v.lang));
        const chosen = eg || arabic[0];
        return { voice: chosen, lang: chosen.lang, arabic: true };
      }
      const english = voices.find((v) => /^en/i.test(v.lang || ''));
      return { voice: english || null, lang: english ? english.lang : 'en-US', arabic: false };
    }

    function speak(line) {
      if (!window.speechSynthesis || typeof window.SpeechSynthesisUtterance !== 'function') return;
      const pick = pickVoice();
      const utterance = new window.SpeechSynthesisUtterance(pick.arabic ? line.ar : line.en);
      if (pick.voice) utterance.voice = pick.voice;
      utterance.lang = pick.lang;
      utterance.rate = 1;
      utterance.pitch = 0.92;
      utterance.volume = 1;
      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
      } catch (err) {
        // Speech is a bonus. If the browser refuses, the bubble still works.
      }
    }

    /* ---------------- bubble ---------------- */

    function say(key) {
      const line = LINES[key];
      if (!line) return;
      full = line.ar;
      shown = 0;
      typedAt = 0;
      hideAt = 0;
      visible = true;
      textEl.textContent = '';
      bubble.classList.add('visible');
      speak(line);
    }

    function hide() {
      visible = false;
      bubble.classList.remove('visible');
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    }

    // Called once per frame after the scene is rendered, so the camera
    // matrices used by project() are already up to date.
    function update(dt, now) {
      if (!visible) return;

      if (shown < full.length) {
        typedAt += dt * 1000;
        const step = Math.floor(typedAt / TYPE_MS);
        if (step > 0) {
          typedAt -= step * TYPE_MS;
          shown = Math.min(full.length, shown + step);
          textEl.textContent = full.slice(0, shown);
          if (shown >= full.length) hideAt = now + HOLD;
        }
      } else if (hideAt && now > hideAt) {
        hide();
        return;
      }

      robot.joints.head.getWorldPosition(anchor);
      anchor.y += 0.62;
      anchor.project(camera);

      if (anchor.z > 1) {
        bubble.style.opacity = '0';
        return;
      }
      bubble.style.opacity = '';

      const x = (anchor.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-anchor.y * 0.5 + 0.5) * window.innerHeight;
      // Keep the card on screen when the robot is near an edge.
      const margin = Math.min(120, window.innerWidth * 0.28);
      const cx = Math.min(window.innerWidth - margin, Math.max(margin, x));
      bubble.style.transform =
        'translate(-50%, -100%) translate(' + cx.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    }

    return {
      say,
      hide,
      update,
      isTalking() {
        return visible && shown < full.length;
      },
    };
  };
})();
