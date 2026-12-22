/* vsl-pitch.js — VSL page behaviour:
     1. stage — sound on: top folds, headline shrinks, player grows and pins
     2. "people watching now" counter
     3. the first tap on the player frames the video
     4. today's date and one-line labels */
(function () {
  "use strict";

  var video = document.getElementById("video");
  var player = document.querySelector("vturb-smartplayer");

  var rand = function (n) {
    return Math.floor(Math.random() * n);
  };

  var lessMotion = function () {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  };

  /* Replays a CSS animation: removing and re-adding the class in one go is
     not enough, the style change has to be flushed in between. */
  var replay = function (el, className) {
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  };

  /* [data-fit-line] text shrinks until it fits its box on one line, 11px
     floor; below that it wraps. Each pass costs a forced layout, so the step
     is proportional to the overshoot: two or three reads, not twenty. */
  var shrinkToFit = function (text) {
    var box = text.parentNode;
    text.style.fontSize = "";
    text.style.whiteSpace = "";
    var cs = window.getComputedStyle(box);
    var available = box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
    if (!available || !text.scrollWidth || text.scrollWidth <= available) return;

    var base = parseFloat(window.getComputedStyle(text).fontSize) || 20;
    var size = Math.max(11, Math.floor((base * available) / text.scrollWidth));
    text.style.fontSize = size + "px";
    for (var pass = 0; text.scrollWidth > available && size > 11 && pass < 6; pass++) {
      size = Math.max(11, Math.floor((size * available) / text.scrollWidth));
      text.style.fontSize = size + "px";
    }
    text.style.whiteSpace = text.scrollWidth > available ? "normal" : "";
  };

  var fitLines = function () {
    document.querySelectorAll("[data-fit-line]").forEach(shrinkToFit);
  };

  /* ---- 1. Stage --------------------------------------------------------- */

  /* Opt-in with data-stage on #video. When the viewer turns the sound on the
     page steps out of the player's way: is-stage and is-stripped. If the player never reports a volume change, or the sound
     can't be read, the stage opens data-stage-fallback ms (default 5000)
     after play. Everything stays in flow — no overlay, no fixed
     positioning. */
  var stageActive = false;
  var stageDone = false;

  var measureSticky = function () {
    var pinned = document.querySelector(".vsl-video");
    var height = pinned && document.body.classList.contains("is-stripped") ? pinned.offsetHeight : 0;
    document.body.style.setProperty("--sticky-h", height + "px");
  };

  var enterStage = function () {
    if (stageActive || stageDone) return;
    stageActive = true;
    /* The stage never makes the player narrower than it is now. The width
       at rest is copied, not worked out from the viewport: that sum misses
       whenever the scrollbar or the gutter differ from what it assumes. */
    if (video) video.style.setProperty("--vsl-rest-w", video.offsetWidth + "px");
    document.body.classList.add("is-stage", "is-stripped");
    window.setTimeout(measureSticky, 600); /* after the transition */
  };

  var exitStage = function () {
    if (!stageActive) return;
    stageActive = false;
    stageDone = true;
    document.body.classList.remove("is-stage");
  };

  if (video && video.hasAttribute("data-stage")) {
    var sawVolume = false;
    var fallback = null;
    var fallbackMs = Number(video.getAttribute("data-stage-fallback")) || 5000;

    /* video:volumechange carries only {volume:N} and never reports mute: the
       player mutes through the <video>'s own .muted and leaves volume at 1.
       Trusting the payload reads "sound on" while the video is silent, so the
       element is the source of truth. Some players keep it in a closed
       shadow root, reachable only through smartplayer.instances.
       true / false = sound on / off; null = can't tell. */
    var readSound = function () {
      var sp = window.smartplayer && window.smartplayer.instances && window.smartplayer.instances[0];
      var v = (player && player.querySelector("video")) || (sp && sp.video) || document.querySelector("video");
      if (!v || typeof v.muted !== "boolean") return null;
      return !v.muted && v.volume > 0;
    };

    if (player) {
      player.addEventListener("video:volumechange", function () {
        var sound = readSound();
        if (sound === null) return; /* leave it to the play fallback */
        sawVolume = true;
        window.clearTimeout(fallback);
        if (sound) enterStage();
      });
      player.addEventListener("video:play", function () {
        if (fallback === null && !sawVolume) fallback = window.setTimeout(enterStage, fallbackMs);
      });
    }

    document.addEventListener("keydown", function (e) {
      if (stageActive && (e.key === "Escape" || e.key === "Esc")) exitStage();
    });
  }

  /* ---- 2. Live viewers --------------------------------------------------- */

  var viewers = document.querySelector("[data-live-viewers]");
  if (viewers) {
    var min = Number(viewers.getAttribute("data-live-min")) || 1000;
    var max = Number(viewers.getAttribute("data-live-max")) || 3000;
    var count = min + 20 + rand(500);
    var format = function (value) {
      return new Intl.NumberFormat("en-US").format(value);
    };

    var drift = function () {
      var direction = Math.random() > 0.45 ? 1 : -1;
      count = Math.min(max, Math.max(min, count + direction * (1 + rand(9))));
      viewers.textContent = format(count);
      replay(viewers, "is-changing");
      window.setTimeout(drift, 2200 + Math.random() * 2600);
    };

    viewers.textContent = format(count);
    window.setTimeout(drift, 1800);
  }

  /* ---- 3. First tap frames the video ------------------------------------- */

  /* The 9:16 player is taller than what fits under the headline on a phone,
     so the tap that starts it also scrolls it into frame. Only the first tap;
     later taps are pause/resume.

     The player swallows the tap (stopPropagation), so this listens on the
     document in the capture phase, which runs before the player's handler.
     The scroll waits for the finger to lift: iOS treats a page that moves
     mid-touch as a scroll gesture and doubles up the player toggle (play,
     then pause). The extra 350ms covers the player's thumbnail → video swap. */
  if (video && video.hasAttribute("data-tap-frame")) {
    var framed = false;
    var scroll = function () {
      window.removeEventListener("pointerup", scroll, true);
      window.removeEventListener("touchend", scroll, true);
      window.setTimeout(function () {
        video.scrollIntoView({ behavior: lessMotion() ? "auto" : "smooth", block: "center" });
      }, 350);
    };

    var frame = function (e) {
      if (framed) return;
      var path = e.composedPath ? e.composedPath() : [];
      if (path.indexOf(video) === -1 && !video.contains(e.target)) return;
      framed = true;
      window.addEventListener("pointerup", scroll, true);
      window.addEventListener("touchend", scroll, true);
    };

    document.addEventListener("pointerdown", frame, true);
    document.addEventListener("touchstart", frame, true);
  }

  /* ---- 4. Today's date, one-line labels ---------------------------------- */

  /* [data-today] gets today's date, US Eastern:
       long     — October 6, 2026
       numeric  — 10/06/2026
       datetime — October 6, 2026 / 1:52 PM EDT (EST in winter) */
  document.querySelectorAll("[data-today]").forEach(function (el) {
    var mode = el.getAttribute("data-today");
    var options = { timeZone: "America/New_York", year: "numeric" };
    if (mode === "numeric") {
      options.month = "2-digit";
      options.day = "2-digit";
    } else {
      options.month = "long";
      options.day = "numeric";
    }
    if (mode === "datetime") {
      options.hour = "numeric";
      options.minute = "2-digit";
      options.timeZoneName = "short";
    }
    try {
      el.textContent = new Intl.DateTimeFormat("en-US", options)
        .format(new Date())
        .replace(/(,| at) (\d{1,2}:)/, " / $2");
    } catch (e) {}
  });

  fitLines();
  var lastWidth = window.innerWidth;
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    if (window.innerWidth === lastWidth) return; /* mobile URL bar show/hide */
    lastWidth = window.innerWidth;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      fitLines();
      measureSticky();
    }, 150);
  });
})();
