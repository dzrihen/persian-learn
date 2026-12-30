/* RLBoost — shared, identical in all 4 apps (language from window.RL_LANG).
 * Additive only: pre-update progress snapshot, daily mix, listening mode, alphabet track,
 * tap-any-word (sound + Hebrew transliteration + meaning), font size, extra reading/listening
 * exercise types. Never writes the progress / SRS keys (only reads them). */
(function (global) {
  "use strict";
  const LANG = global.RL_LANG || { code: "el", nameHe: "", srsKey: "gl_srs_v1" };
  const CODE = LANG.code;
  const RTL = CODE === "ar" || CODE === "fa";
  const VER = (function () {
    try {
      const s = document.querySelector('script[src*="boost.js"]');
      const m = s && s.src.match(/[?&]v=(\d+)/);
      return m ? m[1] : "0";
    } catch (e) { return "0"; }
  })();
  const FONT_KEY = "rl_font_v1";
  const ABC_KEY = (LANG.srsKey || "rl") + "_abc_v1";

  /* ---------- 1. Progress safety: one snapshot of the old state per app version ---------- */
  function snapshot() {
    try {
      const pk = global.RLProgress && RLProgress.KEY;
      if (!pk) return;
      const sk = LANG.srsKey;
      const snapKey = pk + "_pre_v" + VER;
      if (localStorage.getItem(snapKey)) return;
      const p = localStorage.getItem(pk) || localStorage.getItem(pk + "_backup");
      if (!p) return;
      let rich = 0;
      try { rich = RLProgress.richness(JSON.parse(p)); } catch (e) {}
      if (!rich) return;
      const s = sk ? (localStorage.getItem(sk) || localStorage.getItem(sk + "_backup")) : null;
      localStorage.setItem(snapKey, JSON.stringify({ at: Date.now(), v: VER, progress: p, srs: s }));
      // keep the newest 3 snapshots only
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.indexOf(pk + "_pre_v") === 0) keys.push(k);
      }
      keys.sort((a, b) => Number(a.split("_pre_v")[1]) - Number(b.split("_pre_v")[1]));
      while (keys.length > 3) localStorage.removeItem(keys.shift());
    } catch (e) {}
  }
  snapshot();

  /** Restore only if the snapshot is richer than the current state (importState refuses weaker). */
  function restoreSnapshotIfRicher() {
    const pk = RLProgress.KEY;
    let best = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k.indexOf(pk + "_pre_v") !== 0) continue;
      try {
        const o = JSON.parse(localStorage.getItem(k));
        const pr = JSON.parse(o.progress);
        if (!best || RLProgress.richness(pr) > RLProgress.richness(best.p)) best = { p: pr, o: o };
      } catch (e) {}
    }
    if (!best) return "לא נמצא גיבוי מלפני העדכון";
    if (RLProgress.richness(best.p) <= RLProgress.richness(RLProgress.get())) return "ההתקדמות הנוכחית שלך מלאה — אין מה לשחזר";
    RLProgress.importState(best.p, { fromBackup: true });
    return "שוחזר ✓";
  }

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function core(w) { return String(w || "").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\u200C]+$/gu, ""); }
  function words(s) { return String(s || "").split(/\s+/).map(core).filter(Boolean); }
  function tl(text) { try { return global.RLHeTl ? RLHeTl(text) : ""; } catch (e) { return ""; } }
  function tlOn() {
    try { const s = RLProgress.get().settings || {}; return s.translitMode !== "never" && s.translit !== false; } catch (e) { return true; }
  }
  function speak(t, slow) {
    if (!global.RLSpeech) return Promise.resolve();
    try { return slow && RLSpeech.speakSlow ? RLSpeech.speakSlow(t) : RLSpeech.speak(t, { force: true }); } catch (e) { return Promise.resolve(); }
  }
  function dirAttr() { return RTL ? "rtl" : "ltr"; }
  function today() { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); }

  /* ---------- 2. Font size ---------- */
  const FONT_STEPS = [["1", "רגיל"], ["1.12", "גדול"], ["1.25", "גדול מאוד"], ["1.4", "ענק"]];
  function fontScale() { try { return localStorage.getItem(FONT_KEY) || "1.12"; } catch (e) { return "1.12"; } }
  function applyFont() {
    const f = Number(fontScale()) || 1;
    document.documentElement.style.fontSize = Math.round(f * 100) + "%";
  }
  try { applyFont(); } catch (e) {}

  /* ---------- 3. Styles ---------- */
  function injectStyle() {
    if (document.getElementById("rl-boost-style")) return;
    const st = document.createElement("style");
    st.id = "rl-boost-style";
    st.textContent =
      ".bx-card .bx-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}" +
      ".bx-card .bx-grid .btn{min-height:56px;font-size:.95rem}" +
      ".bx-font{display:flex;gap:6px;margin-top:10px}.bx-font button{flex:1;border:2px solid var(--border,#e5e5e5);background:#fff;border-radius:12px;padding:8px 0;font-weight:700}" +
      ".bx-font button.on{border-color:#1CB0F6;color:#1CB0F6}" +
      ".bx-screen{padding:12px 4px 90px}.bx-top{display:flex;align-items:center;gap:8px;margin-bottom:10px}.bx-top h1{font-size:1.25rem;flex:1}" +
      ".bx-letters{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}" +
      ".bx-letter{background:#fff;border:2px solid var(--border,#e5e5e5);border-radius:14px;padding:10px 4px;text-align:center;cursor:pointer}" +
      ".bx-letter .ch{font-size:2rem;line-height:1.2}.bx-letter .nm{font-size:.78rem;color:var(--muted,#777)}.bx-letter.seen{border-color:#58CC02}" +
      ".bx-detail{background:#fff;border-radius:16px;padding:16px;margin:10px 0;border:2px solid #1CB0F6;text-align:center}" +
      ".bx-detail .big{font-size:4rem;line-height:1.1}.bx-forms{display:flex;justify-content:center;gap:14px;font-size:2rem;margin:6px 0}" +
      ".bx-forms span small{display:block;font-size:.7rem;color:var(--muted,#777)}" +
      ".bx-ex{font-size:1.6rem;margin-top:8px}.bx-tl{color:#1a6fb0;font-weight:700;margin-top:2px}.bx-he{color:var(--muted,#666)}" +
      ".bx-listen{background:#fff;border-radius:16px;padding:18px;text-align:center;min-height:220px}" +
      ".bx-listen .tgt{font-size:1.7rem;line-height:1.5;margin:8px 0}.bx-ctrl{display:flex;gap:8px;margin-top:12px}.bx-ctrl .btn{flex:1}" +
      "#bx-pop{position:fixed;left:10px;right:10px;bottom:14px;z-index:10050;background:#fff;border-radius:18px;box-shadow:0 10px 30px rgba(0,0,0,.25);padding:14px 16px;text-align:center;direction:rtl}" +
      "#bx-pop .w{font-size:2rem}#bx-pop .t{color:#1a6fb0;font-weight:800;font-size:1.15rem}#bx-pop .m{margin:4px 0 8px;color:#333}" +
      "#bx-pop .r{display:flex;gap:8px}#bx-pop .r button{flex:1;border:0;border-radius:12px;padding:10px;font-weight:700;background:#e8f4ff;color:#1a6fb0}" +
      ".exercise-card .ru-big{cursor:pointer}.bx-taphint{font-size:.75rem;color:var(--muted,#888);text-align:center;margin-top:-4px}" +
      ".bx-word-big{font-size:2.6rem;text-align:center;margin:14px 0}";
    document.head.appendChild(st);
  }

  /* ---------- 4. Content pools ---------- */
  const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
  function curLevel() { try { return RLProgress.get().currentLevel || "A1"; } catch (e) { return "A1"; } }
  function bankUpTo(lv) {
    const B = global.RL_XBANK || {};
    const out = [];
    const idx = Math.max(0, LEVELS.indexOf(lv));
    for (let i = 0; i <= idx; i++) (B[LEVELS[i]] || []).forEach((r) => out.push({ he: r[0], ru: r[1], lv: LEVELS[i] }));
    return out;
  }
  function completedPool(max) {
    const out = [];
    const seen = {};
    try {
      const done = Object.keys(RLProgress.get().completed || {});
      shuffle(done).slice(0, 40).forEach((id) => {
        const les = RLCurriculum.getLesson(id);
        if (!les) return;
        (les.exercises || []).forEach((ex) => {
          if (!ex || !ex.ru || !ex.he || typeof ex.ru !== "string") return;
          if (words(ex.ru).length < 2 || seen[ex.ru]) return;
          seen[ex.ru] = 1;
          out.push({ he: ex.he, ru: ex.ru });
        });
      });
    } catch (e) {}
    return shuffle(out).slice(0, max || 60);
  }
  function wordPoolFromLesson(list) {
    const out = [];
    const seen = {};
    const add = (ru, he) => {
      ru = core(ru);
      if (!ru || !he || seen[ru] || /\s/.test(ru) || ru.length < 2) return;
      if (/[\u0590-\u05FF]/.test(ru)) return;
      seen[ru] = 1;
      out.push({ ru: ru, he: String(he).replace(/[.!?]+$/, "") });
    };
    (list || []).forEach((ex) => {
      if (!ex) return;
      (ex.pairs || []).forEach((p) => p && add(p.ru, p.he));
      if (ex.type === "speak_repeat" && ex.ru && words(ex.ru).length === 1) add(ex.ru, ex.he);
      if (ex.type === "listen_choice" && ex.ru && words(ex.ru).length === 1) {
        const c = (ex.choices || []).find((x) => x && x.correct);
        if (c) add(ex.ru, c.he);
      }
    });
    if (out.length < 4) {
      // fall back to words of the lesson's sentences (meaning from the glossary when it is loaded)
      const G = global.RL_GLOSS || {};
      (list || []).forEach((ex) => {
        if (!ex || typeof ex.ru !== "string") return;
        words(ex.ru).forEach((w) => {
          if (w.length < 3 || seen[w] || out.length >= 12) return;
          seen[w] = 1;
          out.push({ ru: w, he: glossFor(w, G) });
        });
      });
    }
    return out;
  }

  /* ---------- 5. Extra exercise types (rendered through the engine hook) ---------- */
  const TYPES = { x_word_listen: 1, x_script_read: 1, x_tl_pick: 1 };
  function makeWordEx(kind, pick, others) {
    if (kind === "x_script_read") {
      const t = tl(pick.ru);
      const opts = [t].concat(others.map((o) => tl(o.ru))).filter((x, i, a) => x && a.indexOf(x) === i);
      if (opts.length < 3 || !t) return null;
      return { type: kind, ru: pick.ru, he: pick.he, answer: t, options: shuffle(opts.slice(0, 4)), _gen: 2 };
    }
    const opts = [pick.ru].concat(others.map((o) => o.ru)).filter((x, i, a) => a.indexOf(x) === i);
    if (opts.length < 3) return null;
    return { type: kind, ru: pick.ru, he: pick.he, options: shuffle(opts.slice(0, 4)), _gen: 2 };
  }
  function augment(lesson, list) {
    if (!lesson || !Array.isArray(list) || list.length < 6) return list;
    if (/^(GRAM|TEST)$/.test(String(lesson.level || ""))) return list;
    if (list.some((e) => e && e.type === "alphabet")) return list;
    const pool = wordPoolFromLesson(list);
    if (pool.length < 4) return list;
    const kinds = shuffle(["x_word_listen", "x_script_read", "x_tl_pick"]).slice(0, 2);
    const out = list.slice();
    const picks = shuffle(pool);
    kinds.forEach((k, i) => {
      const pick = picks[i];
      const others = shuffle(pool.filter((p) => p.ru !== pick.ru)).slice(0, 3);
      const ex = makeWordEx(k, pick, others);
      if (!ex) return;
      const pos = Math.min(out.length - 1, i === 0 ? 3 : Math.floor(out.length * 0.6));
      out.splice(Math.max(1, pos), 0, ex);
    });
    return out;
  }
  function canRender(type) { return !!TYPES[type]; }
  function render(card, ex, api) {
    const el = api.el;
    const finishOk = (b) => {
      if (b) b.classList.add("correct");
      speak(ex.ru);
      const d = document.createDocumentFragment();
      d.appendChild(api.targetText(ex.ru));
      d.appendChild(document.createTextNode(" · " + (tl(ex.ru) || "") + (ex.he ? " = " + ex.he : "")));
      api.succeed(d);
    };
    const wrong = (b, right) => { if (b) b.classList.add("wrong"); api.fail("התשובה: " + right); };
    const box = el("div", "choices");
    if (ex.type === "x_word_listen") {
      card.appendChild(el("div", "ex-prompt", "🎧 האזן ובחר את המילה ששמעת"));
      card.appendChild(api.ttsButton(ex.ru, false));
      if (api.autoPlay) api.autoPlay(ex.ru);
      ex.options.forEach((o) => {
        const b = api.markTarget(el("button", "choice ru", esc(o)));
        b.type = "button";
        const t = tlOn() ? tl(o) : "";
        if (t) { const s = el("div", "he-tl-line choice-tl", esc(t)); s.setAttribute("dir", "rtl"); b.appendChild(s); }
        b.onclick = () => { if (api.isBusy()) return; o === ex.ru ? finishOk(b) : wrong(b, ex.ru + " (" + tl(ex.ru) + ")"); };
        box.appendChild(b);
      });
    } else if (ex.type === "x_script_read") {
      card.appendChild(el("div", "ex-prompt", "📖 איך קוראים את המילה?"));
      card.appendChild(api.markTarget(el("div", "bx-word-big", esc(ex.ru))));
      if (ex.he) card.appendChild(el("div", "bx-taphint", "רמז: " + esc(ex.he)));
      ex.options.forEach((o) => {
        const b = el("button", "choice", esc(o));
        b.type = "button";
        b.setAttribute("dir", "rtl");
        b.onclick = () => { if (api.isBusy()) return; o === ex.answer ? finishOk(b) : wrong(b, ex.answer); };
        box.appendChild(b);
      });
    } else {
      card.appendChild(el("div", "ex-prompt", "🔤 איזו מילה נכתבת כך?"));
      card.appendChild(el("div", "bx-word-big", '<span style="color:#1a6fb0">' + esc(tl(ex.ru)) + "</span>"));
      if (ex.he) card.appendChild(el("div", "bx-taphint", "(" + esc(ex.he) + ")"));
      ex.options.forEach((o) => {
        const b = api.markTarget(el("button", "choice ru", esc(o)));
        b.type = "button";
        b.style.fontSize = "1.5rem";
        b.onclick = () => { if (api.isBusy()) return; o === ex.ru ? finishOk(b) : wrong(b, ex.ru + " (" + tl(ex.ru) + ")"); };
        box.appendChild(b);
      });
    }
    card.appendChild(box);
  }

  /* ---------- 6. Tap any word: sound + transliteration + meaning ---------- */
  let glossP = null;
  function loadGloss() {
    if (global.RL_GLOSS) return Promise.resolve(global.RL_GLOSS);
    if (glossP) return glossP;
    glossP = new Promise((res) => {
      const s = document.createElement("script");
      s.src = "./data/glossary.js?v=" + VER;
      s.onload = () => res(global.RL_GLOSS || {});
      s.onerror = () => { glossP = null; res({}); };
      document.head.appendChild(s);
    });
    return glossP;
  }
  function glossKeyVariants(w) {
    const a = [w, w.toLowerCase()];
    const n = w.normalize("NFD").replace(/[\u0300-\u036f\u064B-\u065F\u0670]/g, "").normalize("NFC");
    a.push(n, n.toLowerCase());
    if (RTL) {
      const s = n.replace(/[أإآ]/g, "ا");
      a.push(s);
      ["ال", "و", "ب", "بال", "عال", "لل", "هال", "ل", "ف"].forEach((p) => { if (s.indexOf(p) === 0 && s.length > p.length + 1) a.push(s.slice(p.length)); });
    }
    return a;
  }
  function glossFor(w, G) {
    const keys = glossKeyVariants(w);
    for (const k of keys) if (G[k]) return G[k];
    return "";
  }
  function hidePop() { const p = document.getElementById("bx-pop"); if (p) p.remove(); }
  function showPop(word) {
    hidePop();
    injectStyle();
    const p = document.createElement("div");
    p.id = "bx-pop";
    p.innerHTML = '<div class="w target-text" dir="' + dirAttr() + '">' + esc(word) + '</div><div class="t">' + esc(tl(word)) + '</div><div class="m">…</div>' +
      '<div class="r"><button type="button" data-a="n">🔊 השמע</button><button type="button" data-a="s">🐢 איטי</button><button type="button" data-a="x">✕</button></div>';
    document.body.appendChild(p);
    p.querySelector('[data-a="n"]').onclick = (e) => { e.stopPropagation(); speak(word); };
    p.querySelector('[data-a="s"]').onclick = (e) => { e.stopPropagation(); speak(word, true); };
    p.querySelector('[data-a="x"]').onclick = (e) => { e.stopPropagation(); hidePop(); };
    speak(word);
    loadGloss().then((G) => { const m = p.querySelector(".m"); if (m) m.textContent = glossFor(word, G) || "(אין תרגום למילה בודדת — ראה את תרגום המשפט)"; });
    clearTimeout(showPop._t);
    showPop._t = setTimeout(hidePop, 9000);
  }
  function wordAtPoint(x, y) {
    let node = null, off = 0;
    if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
    else if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); if (c) { node = c.offsetNode; off = c.offset; } }
    if (!node || node.nodeType !== 3) return "";
    const t = node.textContent;
    let a = off, b = off;
    const isW = (ch) => /[\p{L}\p{M}\u200C'\-]/u.test(ch);
    while (a > 0 && isW(t[a - 1])) a--;
    while (b < t.length && isW(t[b])) b++;
    return core(t.slice(a, b));
  }
  function onDocClick(ev) {
    const pop = document.getElementById("bx-pop");
    if (pop && pop.contains(ev.target)) return;
    const tgt = ev.target && ev.target.closest && ev.target.closest(".ru-big, .bx-tap, .story-line .target-text, .story-text .target-text");
    if (!tgt || tgt.closest("button, .chip, .choice, .slot, [role=button]")) { if (pop) hidePop(); return; }
    const w = wordAtPoint(ev.clientX, ev.clientY);
    if (w && /\p{L}/u.test(w) && !/[\u0590-\u05FF]/.test(w)) showPop(w);
  }
  document.addEventListener("click", onDocClick, false);
  setTimeout(() => { try { loadGloss(); } catch (e) {} }, 5000);

  /* ---------- 7. Alphabet track ---------- */
  const ABC = {
    ar: [["ا","אליף","א","أنا","אנא","אני"],["ب","בא","ב","بيت","בית","בית"],["ت","תא","ת","تفاح","תופאח","תפוחים"],["ث","ת׳א","ת / ס (בפלסטינית)","ثلج","תלג׳","שלג"],["ج","ג׳ים","ג׳","جبنة","ג׳בנה","גבינה"],["ح","חא","ח גרונית","حليب","חליב","חלב"],["خ","ח׳א","ח׳ (כמו ח בעברית)","خبز","ח׳בז","לחם"],["د","דאל","ד","دار","דאר","בית"],["ذ","ד׳אל","ד / ז (בפלסטינית)","ذهب","דהב","זהב"],["ر","רא","ר מתגלגלת","رز","רוז","אורז"],["ز","זין","ז","زيت","זית","שמן"],["س","סין","ס","سمك","סמכּ","דג"],["ش","שין","ש","شاي","שאי","תה"],["ص","צאד","ס חזקה","صابون","סאבון","סבון"],["ض","צ׳אד","ד חזקה","ضو","דו","אור"],["ط","טא","ט חזקה","طاولة","טאולה","שולחן"],["ظ","ט׳א","ז חזקה","ظهر","דהר","גב"],["ع","עין","ע גרונית","عين","עין","עין"],["غ","ע׳ין","ר׳ גרונית (כמו ר צרפתית)","غالي","ע׳אלי","יקר"],["ف","פא","פ","فرن","פרן","תנור"],["ق","קאף","א — בפלסטינית נהגית כעצירה","قهوة","אהווה","קפה"],["ك","כאף","כּ","كتاب","כּתאב","ספר"],["ل","לאם","ל","ليمون","לימון","לימון"],["م","מים","מ","مي","מיי","מים"],["ن","נון","נ","نار","נאר","אש"],["ه","הא","ה","هون","הון","כאן"],["و","ואו","ו / וּ","ولد","ולד","ילד"],["ي","יא","י / אִי","يوم","יום","יום"]],
    fa: [["ا","אלף","א","آب","אב","מים"],["ب","בה","ב","بابا","באבא","אבא"],["پ","פה","פּ","پدر","פדר","אבא"],["ت","תה","ת","تو","תו","אתה"],["ث","סה","ס","ثانیه","סאניה","שנייה"],["ج","ג׳ים","ג׳","جا","ג׳א","מקום"],["چ","צ׳ה","צ׳","چای","צ׳אי","תה"],["ح","חה","ה","حال","האל","מצב"],["خ","ח׳ה","ח","خونه","חונה","בית"],["د","דאל","ד","دست","דסת","יד"],["ذ","זאל","ז","ذرت","זורת","תירס"],["ر","רה","ר","روز","רוז","יום"],["ز","זה","ז","زن","זן","אישה"],["ژ","ז׳ה","ז׳","ژاکت","ז׳אקת","ז׳קט"],["س","סין","ס","سلام","סלאם","שלום"],["ش","שין","ש","شب","שב","לילה"],["ص","סאד","ס","صبح","סובח","בוקר"],["ض","זאד","ז","ضعیف","זעיף","חלש"],["ط","תא","ת","طلا","טלא","זהב"],["ظ","זא","ז","ظهر","זוהר","צהריים"],["ع","עין","א (עצירה קלה)","عکس","אקס","תמונה"],["غ","ע׳ין","ע׳ (ר׳ גרונית)","غذا","ע׳זא","אוכל"],["ف","פה","פ","فردا","פרדא","מחר"],["ق","ע׳אף","ע׳ (ר׳ גרונית)","قهوه","ע׳אהווה","קפה"],["ک","קאף","ק","کتاب","קתאב","ספר"],["گ","גאף","ג","گل","גול","פרח"],["ل","לאם","ל","لب","לב","שפה"],["م","מים","מ","مادر","מאדר","אמא"],["ن","נון","נ","نون","נון","לחם"],["و","ואו","ו / וּ","ورزش","ורזש","ספורט"],["ه","הה","ה","هوا","האווא","אוויר"],["ی","יה","י / אִי","یک","יק","אחד"]],
    ru: [["А а","א","אַ","мама","מאמה","אמא"],["Б б","בֶּ","ב","брат","בראט","אח"],["В в","וֶ","ו","вода","וודא","מים"],["Г г","גֶ","ג","город","גורוד","עיר"],["Д д","דֶ","ד","дом","דום","בית"],["Е е","יֶה","יֶ / אֶ","еда","יידא","אוכל"],["Ё ё","יוֹ","יוֹ","ёлка","יולקה","עץ אשוח"],["Ж ж","ז׳ֶ","ז׳","жена","ז׳נה","אישה"],["З з","זֶ","ז","зима","זימה","חורף"],["И и","אִי","אִי","игра","איגרה","משחק"],["Й й","אִי קצרה","י","чай","צ׳אי","תה"],["К к","קא","ק","кот","קוט","חתול"],["Л л","אֶל","ל","лук","לוק","בצל"],["М м","אֶם","מ","мир","מיר","עולם / שלום"],["Н н","אֶן","נ","нос","נוס","אף"],["О о","אוֹ","אוֹ (לא מוטעם: אַ)","окно","אקנו","חלון"],["П п","פֶּ","פּ","папа","פאפה","אבא"],["Р р","אֶר","ר מתגלגלת","рука","רוקה","יד"],["С с","אֶס","ס","сок","סוק","מיץ"],["Т т","טֶ","ט","тут","טוט","כאן"],["У у","אוּ","אוּ","утро","אוטרה","בוקר"],["Ф ф","אֶף","פ","фото","פוטה","תמונה"],["Х х","חא","ח","хлеб","חלב","לחם"],["Ц ц","צֶ","צ","цвет","צווט","צבע"],["Ч ч","צ׳ֶה","צ׳","час","צ׳אס","שעה"],["Ш ш","שא","ש","школа","שקולה","בית ספר"],["Щ щ","שְׁצ׳א","ש רכה וארוכה","борщ","בורשץ׳","בורשט"],["Ъ ъ","סימן קשה","מפריד, בלי צליל","подъезд","פאדיֶזד","כניסה לבניין"],["Ы ы","אִי עמוקה","אִי עמוקה","сыр","סיר","גבינה"],["Ь ь","סימן רך","מרכך את האות שלפניו","день","דיין","יום"],["Э э","אֶ","אֶ","это","אֶטה","זה"],["Ю ю","יוּ","יוּ","юг","יוק","דרום"],["Я я","יָה","יָה","я","יא","אני"]],
    el: [["Α α","אלפא","אַ","αγάπη","אגאפי","אהבה"],["Β β","ויטה","ו","βιβλίο","וִיבליו","ספר"],["Γ γ","גאמה","ג רכה (לפני ε/ι: י)","γάλα","גאלה","חלב"],["Δ δ","דלתה","ד׳ (כמו th ב-this)","δρόμος","דרומוס","רחוב"],["Ε ε","אפסילון","אֶ","ελιά","אליה","זית"],["Ζ ζ","זיטה","ז","ζάχαρη","זאחארי","סוכר"],["Η η","איטה","אִי","ήλιος","איליוס","שמש"],["Θ θ","תיטה","ת׳ (כמו th ב-think)","θάλασσα","תאלאסה","ים"],["Ι ι","יוטה","אִי","ιδέα","אידאה","רעיון"],["Κ κ","קאפה","ק","καφές","קאפס","קפה"],["Λ λ","לאמדה","ל","λεμόνι","למוני","לימון"],["Μ μ","מי","מ","μήλο","מילו","תפוח"],["Ν ν","ני","נ","νερό","נרו","מים"],["Ξ ξ","קסי","קס","ξύλο","קסילו","עץ"],["Ο ο","אומיקרון","אוֹ","όνομα","אונומה","שם"],["Π π","פי","פּ","πόλη","פולי","עיר"],["Ρ ρ","רו","ר מתגלגלת","ρύζι","ריזי","אורז"],["Σ σ ς","סיגמה","ס (ς בסוף מילה)","σπίτι","ספיטי","בית"],["Τ τ","טאף","ט","τσάι","צאי","תה"],["Υ υ","איפסילון","אִי","ύπνος","איפנוס","שינה"],["Φ φ","פי","פ","φίλος","פילוס","חבר"],["Χ χ","חי","ח","χέρι","חרי","יד"],["Ψ ψ","פסי","פס","ψωμί","פסומי","לחם"],["Ω ω","אומגה","אוֹ","ώρα","אורה","שעה"]],
  };
  const ABC_TIPS = {
    ar: ["כותבים מימין לשמאל, כמו בעברית.", "רוב האותיות מתחברות ומשנות צורה: בתחילת מילה, באמצע ובסוף.", "ا د ذ ر ز و לא מתחברות לאות שאחריהן.", "תנועות קצרות כמעט לא נכתבות — לכן התעתיק העברי עוזר.", "בדיבור הפלסטיני ق נהגית בדרך כלל כעצירה (א), ו-ث כ-ת או ס."],
    fa: ["כותבים מימין לשמאל, כמו בעברית.", "4 אותיות שאין בערבית: پ (פּ), چ (צ׳), ژ (ז׳), گ (ג).", "ا د ذ ر ز ژ و לא מתחברות לאות שאחריהן.", "תנועות קצרות לא נכתבות — התעתיק העברי מראה איך לקרוא.", "ـه בסוף מילה נהגית לרוב «ֶה» (خونه = חונה)."],
    ru: ["כותבים משמאל לימין.", "חלק מהאותיות נראות כמו לטיניות אבל נשמעות אחרת: В=ו, Н=נ, Р=ר, С=ס, У=אוּ, Х=ח.", "О שאינה מוטעמת נשמעת כמו אַ (молоко = מאלאקו).", "Ь מרכך את האות שלפניה; Ъ מפריד."],
    el: ["כותבים משמאל לימין.", "הטעם (´) מראה איזו הברה מודגשת.", "צירופים: ου = אוּ, αι = אֶ, ει / οι = אִי.", "μπ = ב, ντ = ד, γκ / γγ = ג.", "σ בתוך מילה, ς בסוף מילה."],
  };
  function abcSeen() { try { return JSON.parse(localStorage.getItem(ABC_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function abcMark(ch) { try { const s = abcSeen(); s[ch] = (s[ch] || 0) + 1; localStorage.setItem(ABC_KEY, JSON.stringify(s)); } catch (e) {} }
  function forms(ch) {
    if (!RTL) return "";
    const nonJoin = "اأإآدذرزژو".indexOf(ch) >= 0;
    const z = "\u200d";
    const f = nonJoin ? [[ch, "לבד"], [z + ch, "סוף"]] : [[ch, "לבד"], [ch + z, "התחלה"], [z + ch + z, "אמצע"], [z + ch, "סוף"]];
    return '<div class="bx-forms" dir="rtl">' + f.map((x) => "<span>" + x[0] + "<small>" + x[1] + "</small></span>").join("") + "</div>";
  }

  /* ---------- 8. Screens ---------- */
  let ctx = null; // { appEl, navigate, showNav }
  function screenShell(title) {
    injectStyle();
    if (ctx.showNav) ctx.showNav(false);
    ctx.appEl.innerHTML = '<div class="bx-screen"><div class="bx-top"><button type="button" class="close-btn" id="bx-back" aria-label="חזרה">✕</button><h1>' + esc(title) + '</h1></div><div id="bx-body"></div></div>';
    document.getElementById("bx-back").onclick = () => { stopListen(); if (global.RLSpeech) RLSpeech.stop(); ctx.navigate("home"); };
    return document.getElementById("bx-body");
  }

  function renderAbc() {
    const list = ABC[CODE] || [];
    const body = screenShell("🔤 לימוד האותיות");
    const seen = abcSeen();
    body.innerHTML = '<div class="card"><p class="sub">הקש על אות כדי לשמוע מילה לדוגמה, לראות איך היא נשמעת בעברית' + (RTL ? " ואת צורותיה בתוך מילה" : "") + ".</p>" +
      "<ul style=\"padding-inline-start:18px;font-size:.88rem;line-height:1.6\">" + (ABC_TIPS[CODE] || []).map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul>" +
      '<button type="button" class="btn btn-primary" id="bx-abc-quiz" style="margin-top:8px">✏️ בוחן אותיות (10 שאלות)</button></div>' +
      '<div id="bx-abc-detail"></div><div class="bx-letters" dir="' + dirAttr() + '">' +
      list.map((r, i) => '<div class="bx-letter' + (seen[r[0]] ? " seen" : "") + '" data-i="' + i + '"><div class="ch target-text">' + esc(r[0]) + '</div><div class="nm">' + esc(r[1]) + "</div></div>").join("") + "</div>";
    body.querySelectorAll(".bx-letter").forEach((d) => {
      d.onclick = () => {
        const r = list[Number(d.dataset.i)];
        abcMark(r[0]);
        d.classList.add("seen");
        const ch = r[0].split(" ")[0];
        const det = document.getElementById("bx-abc-detail");
        det.innerHTML = '<div class="bx-detail"><div class="big target-text">' + esc(r[0]) + '</div><div><b>' + esc(r[1]) + "</b> · נשמעת כמו: <b>" + esc(r[2]) + "</b></div>" + forms(ch) +
          '<div class="bx-ex target-text bx-tap" dir="' + dirAttr() + '">' + esc(r[3]) + '</div><div class="bx-tl">' + esc(r[4]) + '</div><div class="bx-he">' + esc(r[5]) + "</div>" +
          '<div class="bx-ctrl"><button type="button" class="btn btn-ghost" id="bx-say">🔊 השמע</button><button type="button" class="btn btn-ghost" id="bx-say-s">🐢 איטי</button></div></div>';
        document.getElementById("bx-say").onclick = () => speak(r[3]);
        document.getElementById("bx-say-s").onclick = () => speak(r[3], true);
        speak(r[3]);
        det.scrollIntoView({ behavior: "smooth", block: "start" });
      };
    });
    document.getElementById("bx-abc-quiz").onclick = () => abcQuiz(list);
  }

  function abcQuiz(list) {
    const body = screenShell("✏️ בוחן אותיות");
    const qs = shuffle(list).slice(0, 10);
    let i = 0, ok = 0;
    function q() {
      if (i >= qs.length) {
        if (ok >= 7 && global.RLProgress && RLProgress.awardXp) RLProgress.awardXp(5);
        body.innerHTML = '<div class="celeb"><div class="big">' + (ok >= 7 ? "🏆" : "👍") + "</div><h1>" + ok + " / " + qs.length + "</h1>" + (ok >= 7 ? '<div class="xp-gain">+5 XP</div>' : "") +
          '<button type="button" class="btn btn-primary" id="bx-q-again">שוב</button><button type="button" class="btn btn-ghost" id="bx-q-back" style="margin-top:8px">לאותיות</button></div>';
        document.getElementById("bx-q-again").onclick = () => abcQuiz(list);
        document.getElementById("bx-q-back").onclick = renderAbc;
        return;
      }
      const r = qs[i];
      const reverse = i % 2 === 1;
      const others = shuffle(list.filter((x) => x !== r)).slice(0, 3);
      const opts = shuffle([r].concat(others));
      body.innerHTML = '<div class="card" style="text-align:center"><p class="sub">' + (i + 1) + " / " + qs.length + "</p>" +
        (reverse ? '<div class="ex-prompt">איזו אות נשמעת כמו «' + esc(r[2]) + "»? (" + esc(r[4]) + " = " + esc(r[5]) + ")</div>"
                 : '<div class="ex-prompt">איך נשמעת האות?</div><div class="bx-detail"><div class="big target-text">' + esc(r[0]) + "</div></div>") +
        '<div class="choices" id="bx-q-ch"></div></div>';
      const box = document.getElementById("bx-q-ch");
      opts.forEach((o) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "choice" + (reverse ? " target-text" : "");
        b.style.fontSize = reverse ? "1.8rem" : "1.05rem";
        b.textContent = reverse ? o[0] : o[2] + " (" + o[1] + ")";
        b.onclick = () => {
          if (box.dataset.done) return;
          box.dataset.done = "1";
          const good = o === r;
          if (good) ok++;
          b.classList.add(good ? "correct" : "wrong");
          speak(r[3]);
          setTimeout(() => { i++; q(); }, good ? 900 : 1800);
          if (!good) box.querySelectorAll("button").forEach((x) => { if ((reverse ? x.textContent === r[0] : x.textContent.indexOf(r[2]) === 0)) x.classList.add("correct"); });
        };
        box.appendChild(b);
      });
    }
    q();
  }

  let listenGen = 0;
  function stopListen() { listenGen++; }
  function renderListen() {
    const lv = curLevel();
    const pool = shuffle(completedPool(40).concat(shuffle(bankUpTo(lv)).slice(0, 30))).slice(0, 40);
    const body = screenShell("🎧 האזנה רצופה");
    if (!pool.length) { body.innerHTML = '<div class="card">עוד אין משפטים — השלם שיעור אחד ונסה שוב.</div>'; return; }
    let i = 0, paused = false, slow = false, showHe = true;
    body.innerHTML = '<div class="card"><p class="sub">משפטים מהשיעורים שלמדת + משפטים יומיומיים חדשים. כל משפט מושמע, ואחרי הפסקה קצרה מושמע שוב. אפשר להקשיב בלי להסתכל.</p></div>' +
      '<div class="bx-listen"><div class="sub" id="bx-l-n"></div><div class="tgt target-text bx-tap" id="bx-l-t" dir="' + dirAttr() + '"></div><div class="bx-tl" id="bx-l-tl"></div><div class="bx-he" id="bx-l-he"></div>' +
      '<div class="bx-ctrl"><button type="button" class="btn btn-ghost" id="bx-l-p">⏸ עצור</button><button type="button" class="btn btn-ghost" id="bx-l-s">🐢 איטי</button><button type="button" class="btn btn-ghost" id="bx-l-x">⏭ הבא</button></div>' +
      '<div class="bx-ctrl"><button type="button" class="btn btn-ghost" id="bx-l-h">🙈 הסתר תרגום</button></div></div>';
    const $ = (id) => document.getElementById(id);
    function show() {
      const r = pool[i % pool.length];
      $("bx-l-n").textContent = (i % pool.length) + 1 + " / " + pool.length;
      $("bx-l-t").textContent = r.ru;
      $("bx-l-tl").textContent = tlOn() ? tl(r.ru) : "";
      $("bx-l-he").textContent = showHe ? r.he : "";
      return r;
    }
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    async function loop() {
      const g = ++listenGen;
      while (g === listenGen && document.getElementById("bx-l-t")) {
        if (paused) { await wait(400); continue; }
        const r = show();
        await Promise.race([speak(r.ru, slow), wait(15000)]);
        if (g !== listenGen) return;
        await wait(1500);
        if (g !== listenGen || paused) continue;
        await Promise.race([speak(r.ru, true), wait(18000)]);
        if (g !== listenGen) return;
        await wait(2200);
        if (g !== listenGen) return;
        if (!paused) i++;
      }
    }
    $("bx-l-p").onclick = function () { paused = !paused; this.textContent = paused ? "▶ המשך" : "⏸ עצור"; if (paused && global.RLSpeech) RLSpeech.stop(); };
    $("bx-l-s").onclick = function () { slow = !slow; this.textContent = slow ? "🐇 רגיל" : "🐢 איטי"; };
    $("bx-l-x").onclick = () => { if (global.RLSpeech) RLSpeech.stop(); i++; paused = false; $("bx-l-p").textContent = "⏸ עצור"; loop(); };
    $("bx-l-h").onclick = function () { showHe = !showHe; this.textContent = showHe ? "🙈 הסתר תרגום" : "👁 הצג תרגום"; show(); };
    loop();
  }

  function buildDaily() {
    const lv = curLevel();
    const bank = shuffle(bankUpTo(lv));
    const cur = bank.filter((r) => r.lv === lv);
    const fromBank = shuffle(cur.slice(0, 5).concat(bank.slice(0, 5))).filter((r, i, a) => a.findIndex((x) => x.ru === r.ru) === i).slice(0, 6);
    const pool = fromBank.concat(completedPool(8).slice(0, 6));
    const all = shuffle(pool);
    if (all.length < 4) return null;
    const heOthers = (r) => shuffle(all.filter((x) => x.ru !== r.ru)).slice(0, 3).map((x) => x.he);
    const kinds = ["read_choice", "listen_choice", "sentence_build", "listen_order", "true_false", "he_pick"];
    const ex = all.map((r, i) => {
      const k = kinds[i % kinds.length];
      const ws = words(r.ru);
      if (k === "read_choice" || k === "listen_choice") return { type: k, ru: r.ru, he: r.he, choices: shuffle([{ he: r.he, correct: true }].concat(heOthers(r).map((h) => ({ he: h, correct: false })))) };
      if (k === "sentence_build" || k === "listen_order") {
        const dis = shuffle([].concat.apply([], all.filter((x) => x.ru !== r.ru).map((x) => words(x.ru))).filter((w) => ws.indexOf(w) < 0)).slice(0, 3);
        return { type: k, ru: r.ru, he: r.he, words: ws, distractors: dis };
      }
      if (k === "true_false") { const truth = Math.random() < 0.5; const o = heOthers(r)[0]; return { type: k, ru: r.ru, he: truth || !o ? r.he : o, correctHe: r.he, truth: truth || !o }; }
      return { type: "he_pick", ru: r.ru, he: r.he, options: shuffle([r.ru].concat(shuffle(all.filter((x) => x.ru !== r.ru)).slice(0, 3).map((x) => x.ru))) };
    });
    return { id: "daily-" + today(), level: "SRS", unitId: "daily", titleHe: "תרגול יומי", xp: 12, exercises: ex };
  }
  function startDaily() {
    const lesson = buildDaily();
    if (!lesson) { alert("השלם עוד כמה שיעורים כדי לפתוח תרגול יומי"); return; }
    injectStyle();
    if (ctx.showNav) ctx.showNav(false);
    window.__RL_LESSON_ACTIVE = true;
    ctx.appEl.innerHTML = '<div id="lesson-root"></div>';
    let runner = null;
    const done = () => { window.__RL_LESSON_ACTIVE = false; if (runner && runner.destroy) runner.destroy(); runner = null; };
    runner = RLEngine.runLesson(lesson, document.getElementById("lesson-root"), {
      onExit() { done(); ctx.navigate("home"); },
      onComplete(r) {
        const xp = (r && r.xp) || 12;
        RLProgress.awardXp(xp);
        done();
        ctx.appEl.innerHTML = '<div class="celeb"><div class="big">🎯</div><h1>התרגול היומי הושלם!</h1><div class="xp-gain">+' + xp + ' XP</div>' +
          '<button type="button" class="btn btn-primary" id="bx-d-home">חזרה לבית</button></div>';
        document.getElementById("bx-d-home").onclick = () => ctx.navigate("home");
      },
    });
  }

  /* ---------- 9. Home card ---------- */
  function homeHtml() {
    injectStyle();
    const f = fontScale();
    return '<div class="card bx-card"><h2>🧰 כלים ללמידה קלה</h2>' +
      '<p class="sub">טיפ: בכל תרגיל אפשר להקיש על מילה במשפט — תשמע אותה ותראה תעתיק ותרגום.</p>' +
      '<div class="bx-grid">' +
      '<button type="button" class="btn btn-primary" id="bx-daily">🎯 תרגול יומי</button>' +
      '<button type="button" class="btn btn-ghost" id="bx-listen">🎧 האזנה רצופה</button>' +
      '<button type="button" class="btn btn-ghost" id="bx-abc">🔤 לימוד האותיות</button>' +
      '<button type="button" class="btn btn-ghost" id="bx-tl">' + (tlOn() ? "✅ תעתיק עברי פעיל" : "⬜ להפעיל תעתיק עברי") + "</button>" +
      "</div>" +
      '<div class="sub" style="margin-top:10px;margin-bottom:0">גודל כתב</div><div class="bx-font">' +
      FONT_STEPS.map((s) => '<button type="button" data-f="' + s[0] + '" class="' + (s[0] === f ? "on" : "") + '" style="font-size:' + (0.8 + (Number(s[0]) - 1) * 1.6) + 'rem">' + s[1] + "</button>").join("") +
      "</div></div>";
  }
  function wireHome(appEl, c) {
    ctx = { appEl: appEl, navigate: c.navigate, showNav: c.showNav };
    const q = (id) => appEl.querySelector("#" + id);
    if (q("bx-daily")) q("bx-daily").onclick = startDaily;
    if (q("bx-listen")) q("bx-listen").onclick = renderListen;
    if (q("bx-abc")) q("bx-abc").onclick = renderAbc;
    if (q("bx-tl")) q("bx-tl").onclick = function () {
      const on = !tlOn();
      RLProgress.setSetting("translitMode", on ? "always" : "never");
      RLProgress.setSetting("translit", on);
      this.textContent = on ? "✅ תעתיק עברי פעיל" : "⬜ להפעיל תעתיק עברי";
      const sel = appEl.querySelector("#sel-translit");
      if (sel) sel.value = on ? "always" : "never";
    };
    appEl.querySelectorAll(".bx-font button").forEach((b) => {
      b.onclick = () => {
        try { localStorage.setItem(FONT_KEY, b.dataset.f); } catch (e) {}
        applyFont();
        appEl.querySelectorAll(".bx-font button").forEach((x) => x.classList.toggle("on", x === b));
      };
    });
  }

  global.RLBoost = {
    VER: VER, snapshot: snapshot, restoreSnapshotIfRicher: restoreSnapshotIfRicher,
    augment: augment, canRender: canRender, render: render,
    homeHtml: homeHtml, wireHome: wireHome, buildDaily: buildDaily,
    _abc: ABC, _glossFor: glossFor, _loadGloss: loadGloss, _wordPool: wordPoolFromLesson,
  };
})(window);
