/* Speech: cached MP3 when available, else Web Speech TTS (fa-IR) */
(function (global) {
  "use strict";

  let preferredVoice = null;
  let voicesReady = false;
  let userGesture = false;
  let audioUnlocked = false;
  let audioManifest = null; // { hash: "audio/....mp3" }
  let manifestPromise = null;
  let currentAudio = null;
  let playGen = 0;
  const preloadCache = new Map(); // hash -> HTMLAudioElement
  const SILENT_WAV =
    "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=";

  function markGesture() {
    userGesture = true;
    unlockAudio();
  }
  if (typeof document !== "undefined") {
    ["pointerdown", "keydown", "touchstart", "click"].forEach((ev) => {
      document.addEventListener(ev, markGesture, { once: false, capture: true, passive: true });
    });
  }

  /** Unlock mobile autoplay: play a tiny silent clip inside a user gesture. */
  function unlockAudio() {
    userGesture = true;
    if (audioUnlocked) return;
    audioUnlocked = true;
    try {
      const a = new Audio(SILENT_WAV);
      a.volume = 0.01;
      const p = a.play();
      if (p && p.then) p.catch(function () {});
    } catch (e) {}
    try {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (AC) {
        const ctx = new AC();
        if (ctx.state === "suspended") ctx.resume().catch(function () {});
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        gain.gain.value = 0.0001;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(0);
        osc.stop(0.01);
        setTimeout(function () {
          try {
            ctx.close();
          } catch (e2) {}
        }, 50);
      }
    } catch (e) {}
  }

  function scoreVoice(v) {
    const name = v.name || "";
    const lang = (v.lang || "").toLowerCase();
    let s = 0;
    if (lang === "fa-ir") s += 20;
    else if (lang.startsWith("fa")) s += 12;
    if (/google|microsoft|neural|enhanced|premium|natural/i.test(name)) s += 8;
    if (/dilara|farid|persian|farsi|iran|فارسی/i.test(name)) s += 6;
    if (/female|woman/i.test(name)) s += 2;
    if (/male|nestor|stefanos/i.test(name)) s -= 1;
    if (/compact|online \(natural\) compact/i.test(name)) s -= 2;
    return s;
  }

  function pickVoice() {
    if (typeof speechSynthesis === "undefined") return;
    const voices = speechSynthesis.getVoices() || [];
    const fa = voices.filter(
      (v) =>
        (v.lang || "").toLowerCase().startsWith("fa") ||
        /persian|farsi|فارسی|iran|dilara|farid/i.test(v.name || "")
    );
    fa.sort((a, b) => scoreVoice(b) - scoreVoice(a));
    preferredVoice = fa[0] || null;
    voicesReady = true;
  }

  if (typeof speechSynthesis !== "undefined") {
    pickVoice();
    speechSynthesis.onvoiceschanged = pickVoice;
  }

  function learnerRate() {
    try {
      const s = (global.RLProgress && RLProgress.get().settings) || {};
      if (s.speechRate === "normal") return 1.0;
      return 0.9;
    } catch (e) {
      return 0.9;
    }
  }

  /**
   * Normalize Persian/Arabic script for stable hashing & loose match:
   * ye/ke variants, alef forms, ZWNJ/ZWSP, tatweel, diacritics, whitespace.
   */
  function normalizeFa(text) {
    return String(text || "")
      .normalize("NFC")
      .replace(/\u064a/g, "\u06cc") // ي -> ی
      .replace(/\u0649/g, "\u06cc") // ى -> ی
      .replace(/\u0643/g, "\u06a9") // ك -> ک
      .replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627") // آ أ إ ٱ -> ا
      .replace(/\u0629/g, "\u0647") // ة -> ه
      .replace(/[\u064b-\u065f\u0670]/g, "") // harakat
      .replace(/[\u200c\u200b\u200d\ufeff\u0640]/g, "") // ZWNJ/ZWSP/ZWJ/BOM/tatweel
      .replace(/\s+/g, " ")
      .trim();
  }

  /** djb2 hex of a string (already prepared). */
  function djb2Hex(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) + h) ^ s.charCodeAt(i);
      h = h >>> 0;
    }
    return h.toString(16);
  }

  /** Stable short hash for audio lookup (normalized Persian). */
  function textHash(text) {
    return djb2Hex(normalizeFa(text));
  }

  /** Legacy trim-only hash (pre-v2 manifests / filenames). */
  function legacyHash(text) {
    return djb2Hex(String(text || "").trim());
  }

  function loadManifest() {
    if (audioManifest) return Promise.resolve(audioManifest);
    if (manifestPromise) return manifestPromise;
    if (global.RL_AUDIO_MANIFEST) {
      audioManifest = global.RL_AUDIO_MANIFEST;
      return Promise.resolve(audioManifest);
    }
    manifestPromise = fetch("./audio/manifest.json", { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : {}))
      .then((j) => {
        audioManifest = j || {};
        return audioManifest;
      })
      .catch(() => {
        audioManifest = {};
        return audioManifest;
      });
    return manifestPromise;
  }

  function soundEnabled() {
    try {
      return !global.RLProgress || RLProgress.get().settings.sound !== false;
    } catch (e) {
      return true;
    }
  }

  function toUrl(path) {
    if (!path) return null;
    if (path.startsWith("http") || path.startsWith("./") || path.startsWith("/") || path.startsWith("data:")) {
      return path;
    }
    return "./" + path;
  }

  function resolvePath(man, text, idKey) {
    if (!man) return null;
    if (idKey && man[idKey]) return man[idKey];
    const raw = String(text || "").trim();
    const norm = normalizeFa(text);
    const hNorm = djb2Hex(norm);
    const hLegacy = djb2Hex(raw);
    // Prefer dedicated slow word clips (audio/w/) when present
    return (
      man["w:" + hNorm] ||
      man["w:" + hLegacy] ||
      man[hNorm] ||
      man[hLegacy] ||
      man[norm] ||
      man[raw] ||
      null
    );
  }

  function resolveSlowPath(man, text) {
    if (!man || !text) return null;
    const norm = normalizeFa(text);
    const hNorm = djb2Hex(norm);
    const hLegacy = djb2Hex(String(text).trim());
    return (
      man["slow:" + hNorm] ||
      man["slow:" + hLegacy] ||
      man["slow:" + norm] ||
      null
    );
  }

  function stop() {
    playGen += 1;
    try {
      if (currentAudio) {
        currentAudio.onended = null;
        currentAudio.onerror = null;
        currentAudio.oncanplay = null;
        currentAudio.pause();
        try {
          currentAudio.src = "";
        } catch (e) {}
        currentAudio = null;
      }
    } catch (e) {}
    try {
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    } catch (e) {}
  }

  function playFile(url, rate, gen) {
    return new Promise((resolve) => {
      try {
        if (gen != null && gen !== playGen) {
          resolve({ ok: false, source: "file", cancelled: true });
          return;
        }
        // Stop previous HTMLAudio / TTS but keep this playGen
        try {
          if (currentAudio) {
            currentAudio.onended = null;
            currentAudio.onerror = null;
            currentAudio.pause();
            currentAudio = null;
          }
        } catch (e) {}
        try {
          if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
        } catch (e) {}

        const a = new Audio();
        a.preload = "auto";
        currentAudio = a;
        a.playbackRate = rate != null ? rate : learnerRate();
        let settled = false;
        const done = (ok) => {
          if (settled) return;
          settled = true;
          if (!ok) {
            // never let a late-loading clip start after we fall back to TTS
            try { a.onended = null; a.onerror = null; a.oncanplay = null; a.pause(); a.removeAttribute("src"); a.load(); } catch (e) {}
          }
          if (currentAudio === a) currentAudio = null;
          resolve({ ok: !!ok, source: "file", cancelled: gen != null && gen !== playGen });
        };
        a.onended = () => done(true);
        a.onerror = () => done(false);
        a.src = url;

        const tryPlay = () => {
          if (settled) return;
          if (gen != null && gen !== playGen) return done(false);
          const p = a.play();
          if (p && p.then) {
            p.catch(() => done(false));
          }
        };

        // Prefer waiting for enough data; avoid the old 900ms false-fail on mobile.
        if (a.readyState >= 2) {
          tryPlay();
        } else {
          a.oncanplay = tryPlay;
          a.load();
        }

        // Safety: if still paused after 8s, treat as failure (404 / network).
        setTimeout(() => {
          if (!settled && (a.paused || a.error)) done(false);
        }, 8000);
      } catch (e) {
        resolve({ ok: false, source: "file" });
      }
    });
  }

  function speakTts(text, opts, gen) {
    if (!text || typeof speechSynthesis === "undefined") {
      return Promise.resolve({ ok: false, source: "tts" });
    }
    opts = opts || {};
    return new Promise((resolve) => {
      try {
        if (gen != null && gen !== playGen) {
          resolve({ ok: false, source: "tts", cancelled: true });
          return;
        }
        if (!preferredVoice) pickVoice();
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(String(text));
        u.lang = "fa-IR";
        u.rate = opts.rate != null ? opts.rate : learnerRate();
        u.pitch = opts.pitch != null ? opts.pitch : 1;
        if (preferredVoice) u.voice = preferredVoice;
        let settled = false;
        const done = (ok) => {
          if (settled) return;
          settled = true;
          resolve({ ok: !!ok, source: "tts" });
        };
        u.onend = () => done(true);
        u.onerror = () => done(false);
        speechSynthesis.speak(u);
        // Chrome sometimes needs a kick after cancel
        setTimeout(() => {
          if (settled) return;
          if (gen != null && gen !== playGen) return done(false);
          if (!speechSynthesis.speaking && !speechSynthesis.pending) {
            try {
              speechSynthesis.speak(u);
            } catch (e2) {}
          }
        }, 40);
        setTimeout(() => {
          if (!settled && !speechSynthesis.speaking && !speechSynthesis.pending) {
            done(false);
          }
        }, 1200);
      } catch (e) {
        resolve({ ok: false, source: "tts" });
      }
    });
  }

  function speak(text, opts) {
    opts = opts || {};
    if (!text) return Promise.resolve({ ok: false });
    if (!soundEnabled() && !opts.force) return Promise.resolve({ ok: false });

    const rate = opts.rate != null ? opts.rate : learnerRate();
    const idKey = opts.audioId || null;
    const gen = ++playGen;

    // Always stop previous clip / utterance before starting a new one
    try {
      if (currentAudio) {
        currentAudio.onended = null;
        currentAudio.onerror = null;
        currentAudio.pause();
        currentAudio = null;
      }
    } catch (e) {}
    try {
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    } catch (e) {}

    return loadManifest().then((man) => {
      if (gen !== playGen) return { ok: false, cancelled: true };
      const path = resolvePath(man, text, idKey);
      if (path) {
        const url = toUrl(path);
        return playFile(url, rate, gen).then((r) => {
          if (gen !== playGen) return { ok: false, cancelled: true };
          if (r && r.ok) return r;
          // 404 / decode / autoplay error → TTS fallback
          return speakTts(text, opts, gen);
        });
      }
      return speakTts(text, opts, gen);
    });
  }

  function autoPlay(text, opts) {
    if (!text) return Promise.resolve({ ok: false, blocked: false });
    if (!soundEnabled()) return Promise.resolve({ ok: false, blocked: false });
    return speak(text, opts).then((r) => ({
      ok: !!(r && r.ok),
      blocked: !(r && r.ok) && !userGesture,
      needsGesture: !userGesture,
      source: r && r.source,
    }));
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function preload(text) {
    if (!text) return;
    const key = textHash(text);
    if (preloadCache.has(key)) return;
    loadManifest().then((man) => {
      const path = resolvePath(man, text, null);
      if (!path) return;
      try {
        const a = new Audio();
        a.preload = "auto";
        a.src = toUrl(path);
        preloadCache.set(key, a);
        // Cap cache size
        if (preloadCache.size > 24) {
          const first = preloadCache.keys().next().value;
          preloadCache.delete(first);
        }
      } catch (e) {}
    });
  }

  async function speakTurns(texts, gapMs, opts) {
    opts = opts || {};
    const list = (texts || []).map((t) => String(t || "").trim()).filter(Boolean);
    if (!list.length) return { ok: false };
    if (!soundEnabled() && !opts.force) return { ok: false };

    // One generation token for the whole sequence (stop() / new speak cancels it)
    const gen = ++playGen;
    try {
      if (currentAudio) {
        currentAudio.onended = null;
        currentAudio.onerror = null;
        currentAudio.pause();
        currentAudio = null;
      }
    } catch (e) {}
    try {
      if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
    } catch (e2) {}

    const gap = gapMs == null ? 500 : gapMs;
    // Pre-slowed word clips should play at 1.0; optional extra slowdown via opts.rate
    const fileRate = opts.rate != null ? opts.rate : 1.0;
    const ttsRate = opts.ttsRate != null ? opts.ttsRate : 0.75;

    const man = await loadManifest();
    if (gen !== playGen) {
      if (typeof opts.onDone === "function") opts.onDone(false);
      return { ok: false, cancelled: true };
    }

    for (let i = 0; i < list.length; i++) {
      if (gen !== playGen) {
        if (typeof opts.onDone === "function") opts.onDone(false);
        return { ok: false, cancelled: true };
      }
      if (typeof opts.onTurn === "function") {
        try {
          opts.onTurn(i, list[i], list.length);
        } catch (e3) {}
      }
      if (i + 1 < list.length) preload(list[i + 1]);

      const path = resolvePath(man, list[i], null);
      let r;
      if (path) {
        r = await playFile(toUrl(path), fileRate, gen);
        if (gen !== playGen) {
          if (typeof opts.onDone === "function") opts.onDone(false);
          return { ok: false, cancelled: true };
        }
        if (!(r && r.ok) && !(r && r.cancelled)) {
          r = await speakTts(list[i], { rate: ttsRate }, gen);
        }
      } else {
        r = await speakTts(list[i], { rate: ttsRate }, gen);
      }
      if (gen !== playGen || (r && r.cancelled)) {
        if (typeof opts.onDone === "function") opts.onDone(false);
        return { ok: false, cancelled: true };
      }
      if (i < list.length - 1 && gap > 0) {
        await sleep(gap);
        if (gen !== playGen) {
          if (typeof opts.onDone === "function") opts.onDone(false);
          return { ok: false, cancelled: true };
        }
      }
    }
    if (typeof opts.onDone === "function") {
      try {
        opts.onDone(true);
      } catch (e4) {}
    }
    return { ok: true };
  }

  /** Play a pre-generated slow full-sentence clip when available. */
  function speakSlow(text, opts) {
    opts = opts || {};
    if (!text) return Promise.resolve({ ok: false });
    const h = textHash(text);
    const id = "slow:" + h;
    // rate 1.0 — clip is already -35% from edge-tts
    return loadManifest().then((man) => {
      const slowPath = resolveSlowPath(man, text) || man[id];
      if (slowPath) {
        return speak(text, Object.assign({}, opts, { audioId: id, rate: opts.rate != null ? opts.rate : 1.0 }));
      }
      // Fallback: normal clip slowed in the player
      // Single words resolve to pre-slowed w: clips → play those at 1.0 (no double slowdown)
      const np = resolvePath(man, text, null);
      const preSlowed = !!(np && /audio\/w\//.test(np));
      return speak(text, Object.assign({}, opts, { rate: opts.rate != null ? opts.rate : (preSlowed ? 1.0 : 0.7) }));
    });
  }


  const Rec =
    global.SpeechRecognition || global.webkitSpeechRecognition || null;

  function canRecognize() {
    return !!Rec;
  }

  function recognizeOnce(timeoutMs) {
    return new Promise((resolve) => {
      if (!Rec) {
        resolve({ ok: false, reason: "unsupported", transcript: "" });
        return;
      }
      let done = false;
      const finish = (result) => {
        if (done) return;
        done = true;
        try {
          r.stop();
        } catch (e) {}
        resolve(result);
      };
      const r = new Rec();
      r.lang = "fa-IR";
      r.interimResults = false;
      r.maxAlternatives = 3;
      r.onresult = (ev) => {
        const alts = [];
        for (let i = 0; i < ev.results[0].length; i++) {
          alts.push(ev.results[0][i].transcript);
        }
        finish({ ok: true, transcript: alts[0] || "", alternatives: alts });
      };
      r.onerror = () => finish({ ok: false, reason: "error", transcript: "" });
      r.onend = () => finish({ ok: false, reason: "ended", transcript: "" });
      try {
        r.start();
      } catch (e) {
        finish({ ok: false, reason: "start_failed", transcript: "" });
      }
      setTimeout(() => finish({ ok: false, reason: "timeout", transcript: "" }), timeoutMs || 6000);
    });
  }

  function normalizeRu(s) {
    // Kept name for API compat; Persian-aware
    return normalizeFa(s).toLowerCase();
  }

  function looseMatch(heard, expected) {
    const a = normalizeRu(heard);
    const b = normalizeRu(expected);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.includes(b) || b.includes(a)) return true;
    const ta = new Set(a.split(" "));
    const tb = b.split(" ");
    const hit = tb.filter((t) => ta.has(t)).length;
    return hit >= Math.ceil(tb.length * 0.6);
  }

  // Prefetch manifest (does not block boot)
  loadManifest();

  global.RLSpeech = {
    speak,
    autoPlay,
    speakTurns,
    speakSlow,
    stop,
    preload,
    unlockAudio,
    canRecognize,
    recognizeOnce,
    normalizeFa,
    normalizeRu,
    looseMatch,
    textHash,
    legacyHash,
    loadManifest,
    voicesReady: () => voicesReady,
    preferredVoiceName: () => (preferredVoice && preferredVoice.name) || null,
    hasUserGesture: () => userGesture,
    getRate: learnerRate,
  };

  /* Central audio guard: identical play requests within 600ms are collapsed into one
     (protects against autoplay + tap / double render / double listeners). Each new
     distinct request already cancels the previous clip + TTS inside speak(). */
  (function () {
    const S = global.RLSpeech;
    if (!S || S.__guarded) return;
    S.__guarded = true;
    const DEDUPE_MS = 600;
    let last = { key: "", t: 0, p: null };
    const stats = (global.__RL_AUDIO_STATS = global.__RL_AUDIO_STATS || { requests: 0, deduped: 0 });
    function guard(kind, text, run) {
      const key = kind + "|" + (Array.isArray(text) ? text.join("\u0001") : String(text || "").trim());
      const now = Date.now();
      stats.requests++;
      if (last.p && last.key === key && now - last.t < DEDUPE_MS) {
        stats.deduped++;
        return last.p;
      }
      const p = Promise.resolve(run());
      last = { key: key, t: now, p: p };
      return p;
    }
    const raw = { speak: S.speak, autoPlay: S.autoPlay, speakSlow: S.speakSlow, speakTurns: S.speakTurns, stop: S.stop };
    S.speak = function (text, opts) {
      const k = "n" + (opts && opts.rate != null ? ":" + opts.rate : "") + (opts && opts.audioId ? ":" + opts.audioId : "");
      return guard(k, text, () => raw.speak(text, opts));
    };
    S.autoPlay = function (text, opts) {
      // shares the "n" key with speak(): autoplay + immediate replay tap = one playback
      const k = "n" + (opts && opts.rate != null ? ":" + opts.rate : "");
      let viaAuto = false;
      const p = guard(k, text, () => { viaAuto = true; return raw.autoPlay(text, opts); });
      if (viaAuto) return p;
      return p.then((r) => (r && "blocked" in r ? r : { ok: !!(r && r.ok), blocked: false, source: r && r.source }));
    };
    if (raw.speakSlow) S.speakSlow = function (text, opts) { return guard("slow", text, () => raw.speakSlow(text, opts)); };
    S.speakTurns = function (texts, gap, opts) { return guard("turns", texts, () => raw.speakTurns(texts, gap, opts)); };
    S.stop = function () { last = { key: "", t: 0, p: null }; return raw.stop(); };
  })();
})(window);
