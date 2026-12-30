/* App router + screens */
(function () {
  "use strict";

  const LEVEL_COLORS = {
    A1: "#0D9488",
    A2: "#1CB0F6",
    B1: "#CE82FF",
    B2: "#FF9600",
    C1: "#FF4B4B",
    C2: "#654ea3",
  };

  const appEl = document.getElementById("app");
  const navEl = document.getElementById("bottom-nav");
  const APP_SYNC_ID = "persian-learn";
  const APP_FILE_PREFIX = "persian-learn";
  let route = "home";
  let activeLevel = null;
  let lessonRunner = null;
  // While a lesson is open, block stray navigate() (ghost-tap on bottom-nav «בית»).
  window.__RL_LESSON_ACTIVE = false;
  let lessonGuardUntil = 0;
  let lastNavigateReason = "";
  let continueStarting = false;

  function qs(sel, root) {
    return (root || document).querySelector(sel);
  }

  function updateDebugBanner() {
    if (!/[?&]debug=1(?:&|$)/.test(location.search || "")) return;
    let el = document.getElementById("rl-debug-nav");
    if (!el) {
      el = document.createElement("div");
      el.id = "rl-debug-nav";
      el.setAttribute("aria-hidden", "true");
      el.style.cssText =
        "position:fixed;top:0;left:0;right:0;z-index:99999;background:rgba(0,0,0,.82);color:#8f8;font:11px/1.3 ui-monospace,monospace;padding:4px 8px;pointer-events:none;unicode-bidi:plaintext";
      document.body.appendChild(el);
    }
    let reloadHint = "";
    try {
      const lr = sessionStorage.getItem("rl_last_reload");
      if (lr) {
        reloadHint = " | lastReload=" + lr;
        sessionStorage.removeItem("rl_last_reload");
      }
    } catch (e) {}
    el.textContent =
      (lastNavigateReason || "(none)") +
      " | active=" +
      !!window.__RL_LESSON_ACTIVE +
      " | guardMs=" +
      Math.max(0, lessonGuardUntil - Date.now()) +
      reloadHint;
  }

  function beginLessonGuard() {
    window.__RL_LESSON_ACTIVE = true;
    lessonGuardUntil = Date.now() + 2000;
    lastNavigateReason = "lesson-guard-on @" + Date.now();
    updateDebugBanner();
  }

  function endLessonGuard() {
    window.__RL_LESSON_ACTIVE = false;
    lessonGuardUntil = 0;
    continueStarting = false;
    lastNavigateReason = "lesson-guard-off @" + Date.now();
    updateDebugBanner();
  }

  function showNav(v) {
    navEl.classList.toggle("hidden", !v);
    if (!v) {
      // Bulletproof hide: class + inline so a lingering tap cannot hit «בית».
      navEl.style.display = "none";
      navEl.style.pointerEvents = "none";
      navEl.setAttribute("aria-hidden", "true");
      navEl.querySelectorAll(".nav-btn").forEach((b) => {
        b.disabled = true;
        b.style.pointerEvents = "none";
      });
    } else {
      navEl.style.display = "";
      navEl.style.pointerEvents = "";
      navEl.removeAttribute("aria-hidden");
      navEl.querySelectorAll(".nav-btn").forEach((b) => {
        b.disabled = false;
        b.style.pointerEvents = "";
      });
    }
  }

  function setActiveNav(name) {
    navEl.querySelectorAll(".nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.route === name);
    });
  }

  function statsBar() {
    const p = RLProgress.get();
    const total = RLCurriculum.totalLessons();
    const done = Object.keys(p.completed).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return (
      '<div class="stats-bar">' +
      '<span class="stat-pill streak">🔥 ' +
      (p.streak || 0) +
      "</span>" +
      '<span class="stat-pill xp">⚡ ' +
      (p.xp || 0) +
      " XP</span>" +
      '<span class="stat-pill pct">✅ ' +
      pct +
      "%</span>" +
      '<span class="stat-pill vocab" title="מילים שנלמדו">📚 ' +
      ((RLCurriculum.vocabLearnedCount && RLCurriculum.vocabLearnedCount()) || 0) +
      "</span>" +
      (window.RLSrs
        ? '<span class="stat-pill srs" title="חזרה">🔁 ' + RLSrs.dueCount() + "</span>"
        : "") +
      "</div>"
    );
  }

  function installTipHtml() {
    if (RLProgress.get().installTipDismissed) return "";
    return (
      '<div class="install-tip" id="install-tip">' +
      '<div class="tip-body"><strong>התקן למסך הבית</strong>' +
      "<ol><li>ב־Chrome: תפריט ⋮ ← הוסף למסך הבית</li>" +
      "<li>ב־Safari: שתף □↑ ← הוסף למסך הבית</li></ol></div>" +
      '<button type="button" class="tip-dismiss" id="tip-x" aria-label="סגור">✕</button></div>'
    );
  }

  // ——— Screens ———

  function backupCardHtml() {
    if (!window.RLCloudSync) return "";
    const st = RLCloudSync.status();
    const hasCode = !!(st && st.hasCode);
    const hasProg = !!(RLProgress.hasProgress && RLProgress.hasProgress());
    const needRemind = !hasCode && hasProg;
    const border = needRemind
      ? "border:2px solid #FF9600;box-shadow:0 0 0 3px rgba(255,150,0,.2)"
      : hasCode
        ? ""
        : "border:2px solid #1CB0F6";
    const remind = needRemind
      ? '<p class="sub" style="color:#B35C00;font-weight:700;margin-bottom:8px">⚠️ חשוב: עדיין אין קוד גיבוי — בלי זה «ניקוי נתוני אתר» מוחק את כל ההתקדמות לצמיתות.</p>'
      : !hasCode
        ? '<p class="sub" style="color:#0B6E99;margin-bottom:8px">מומלץ להפעיל גיבוי ענן אחרי השיעור הראשון — ואז לשמור את הקוד בוואטסאפ.</p>'
        : "";
    return (
      '<div class="card backup-card" id="backup-card"' +
      (border ? ' style="' + border + '"' : "") +
      "><h2>גיבוי התקדמות ☁️</h2>" +
      remind +
      '<p class="sub">שמרו את ההתקדמות גם אם הטלפון מנקה נתוני אתר.</p>' +
      '<p class="sub" id="sync-status-line" style="margin-bottom:10px"></p>' +
      '<div class="sync-code-box" id="sync-code-box" hidden>' +
      '<div class="sub">קוד שחזור (שמרו בוואטסאפ / פתק):</div>' +
      '<div class="sync-code" id="sync-code-text"></div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-copy-code" style="width:100%;margin-top:8px">העתק קוד</button></div>' +
      '<button type="button" class="btn btn-primary" id="btn-enable-cloud" style="margin-top:8px">' +
      (needRemind ? "הפעילו גיבוי ענן עכשיו" : "הפעל/סנכרן גיבוי ענן") +
      "</button>" +
      '<button type="button" class="btn btn-blue" id="btn-restore-cloud" style="margin-top:8px">שחזר מקוד</button>' +
      '<div class="backup-row" style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-export-file" style="flex:1">ייצוא</button>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-share-file" style="flex:1">שתף גיבוי</button>' +
      '<label class="btn btn-ghost btn-sm" style="flex:1;text-align:center;cursor:pointer">ייבוא קובץ' +
      '<input type="file" id="btn-import-file" accept="application/json,.json" hidden /></label></div>' +
      '<p class="sub" style="margin-top:10px">אחרי «ניקוי נתוני אתר» השתמשו בקוד או בקובץ כדי לשחזר. עדכון אפליקציה / Service Worker <strong>לא</strong> מוחק התקדמות.</p></div>'
    );
  }

  // Toasts never cover lesson/feedback buttons: shown only when no lesson is running (nav visible), at the top.
  function rlToastSafe() {
    try {
      if (window.__RL_LESSON_ACTIVE) return false;
      if (document.getElementById("lesson-root")) return false;
      if (document.querySelector(".feedback.show")) return false;
      const nav = document.querySelector(".bottom-nav, nav");
      if (nav && (nav.classList.contains("hidden") || nav.hidden)) return false;
    } catch (e) {}
    return true;
  }
  function rlToastDefer(fn, arg) {
    fn._pending = arg;
    if (fn._w) return;
    fn._w = setInterval(function () {
      if (!rlToastSafe()) return;
      clearInterval(fn._w); fn._w = 0;
      const a = fn._pending; fn._pending = null;
      fn(a);
    }, 1500);
  }
  function rlToastGuard() {
    if (rlToastGuard._w) return;
    rlToastGuard._w = setInterval(function () {
      if (rlToastSafe()) return;
      const pt = document.getElementById("rl-progress-toast"); if (pt) pt.hidden = true;
      const ct = document.getElementById("rl-cloud-backup-toast");
      if (ct && !ct.hidden) { ct.hidden = true; if (showCloudBackupToast._last) rlToastDefer(showCloudBackupToast, showCloudBackupToast._last); }
    }, 700);
  }
  const RL_TOAST_POS = "position:fixed;top:calc(env(safe-area-inset-top, 0px) + 10px);left:12px;right:12px;";

  function showProgressToast(msg) {
    if (!msg) return;
    if (!rlToastSafe()) return rlToastDefer(showProgressToast, msg);
    rlToastGuard();
    try {
      let el = document.getElementById("rl-progress-toast");
      if (!el) {
        el = document.createElement("div");
        el.id = "rl-progress-toast";
        el.setAttribute("role", "status");
        el.style.cssText =
          RL_TOAST_POS + "pointer-events:none;z-index:9999;background:#1CB0F6;color:#fff;padding:12px 14px;border-radius:12px;font-weight:700;text-align:center;box-shadow:0 6px 20px rgba(0,0,0,.2)";
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.hidden = false;
      clearTimeout(showProgressToast._t);
      showProgressToast._t = setTimeout(function () {
        el.hidden = true;
      }, 4500);
    } catch (e) {}
  }


  function showCloudBackupToast(notice) {
    if (!notice || !notice.code) return;
    if (!rlToastSafe()) return rlToastDefer(showCloudBackupToast, notice);
    rlToastGuard();
    showCloudBackupToast._last = notice;
    try {
      let el = document.getElementById("rl-cloud-backup-toast");
      if (!el) {
        el = document.createElement("div");
        el.id = "rl-cloud-backup-toast";
        el.setAttribute("role", "status");
        el.style.cssText =
          RL_TOAST_POS + "z-index:10000;background:#58CC02;color:#fff;padding:14px 14px 12px;border-radius:14px;font-weight:700;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.25);line-height:1.45";
        document.body.appendChild(el);
      }
      const code = String(notice.code);
      el.innerHTML =
        '<div style="margin-bottom:6px">☁️ ההתקדמות מגובה בענן. שמור את הקוד:</div>' +
        '<div style="font-family:ui-monospace,monospace;font-size:1.05rem;letter-spacing:0.04em;background:rgba(0,0,0,.18);padding:8px 10px;border-radius:10px;margin:6px 0 10px;word-break:break-all" id="rl-cloud-toast-code">' +
        code.replace(/&/g, "&amp;").replace(/</g, "&lt;") +
        "</div>" +
        '<button type="button" id="rl-cloud-toast-copy" style="border:0;background:#fff;color:#3d8c00;font-weight:800;padding:8px 14px;border-radius:10px;cursor:pointer">העתק קוד</button>' +
        '<button type="button" id="rl-cloud-toast-dismiss" style="border:0;background:transparent;color:#fff;font-weight:700;padding:8px 12px;margin-right:6px;cursor:pointer;opacity:.9">סגור</button>';
      el.hidden = false;
      clearTimeout(showCloudBackupToast._t);
      const copyBtn = el.querySelector("#rl-cloud-toast-copy");
      const dismissBtn = el.querySelector("#rl-cloud-toast-dismiss");
      function hide() {
        el.hidden = true;
        showCloudBackupToast._last = null;
      }
      if (copyBtn) {
        copyBtn.onclick = async function () {
          try {
            await navigator.clipboard.writeText(code);
            copyBtn.textContent = "הועתק ✓";
          } catch (e) {
            try {
              prompt("העתיקו את הקוד:", code);
            } catch (e2) {}
          }
        };
      }
      if (dismissBtn) dismissBtn.onclick = hide;
      showCloudBackupToast._t = setTimeout(hide, 12000);
    } catch (e) {}
  }

  function maybeShowRestoreNotice() {
    try {
      if (window.RLProgress && RLProgress.consumeRestoreNotice) {
        const n = RLProgress.consumeRestoreNotice();
        if (n && n.source === "backup") {
          showProgressToast(
            "שוחזר גיבוי מקומי · " +
              (n.completed || 0) +
              " שיעורים · " +
              (n.xp || 0) +
              " XP"
          );
        }
      }
      if (window.RLCloudSync && RLCloudSync.consumeMergeNotice) {
        const m = RLCloudSync.consumeMergeNotice();
        if (m && m.kind === "restored_cloud") {
          showProgressToast(
            "שוחזר מהענן · " +
              (m.completed || 0) +
              " שיעורים · " +
              (m.xp || 0) +
              " XP"
          );
        } else if (m && m.kind === "kept_local") {
          showProgressToast("נשמרה ההתקדמות המקומית (הענן היה ריק/חלש)");
        }
      }
    } catch (e) {}
  }

  async function renderHome() {
    showNav(true);
    setActiveNav("home");
    const curLv = RLProgress.get().currentLevel || "A1";
    try {
      await RLCurriculum.ensureLevel(curLv);
    } catch (e) {}
    const next = RLCurriculum.findNextLesson
      ? await RLCurriculum.findNextLesson()
      : RLCurriculum.nextLesson();
    const p = RLProgress.get();
    const total = RLCurriculum.totalLessons();
    const done = Object.keys(p.completed).length;

    let continueHtml;
    if (next) {
      continueHtml =
        '<div class="continue-card">' +
        '<div class="label">המשך ללמוד · ' +
        next.level +
        "</div>" +
        '<div class="title">' +
        escape(next.titleHe) +
        "</div>" +
        '<button type="button" class="btn" id="btn-continue">המשך ←</button></div>';
    } else {
      continueHtml =
        '<div class="card"><h2>סיימת את כל השיעורים! 🎉</h2>' +
        '<p class="sub">אפשר לחזור ולתרגל שיעורים שהשלמת.</p>' +
        '<button type="button" class="btn btn-primary" id="btn-levels">לרמות</button></div>';
    }

    // Path hook: a pending step (e.g. unit checkpoint) is recommended before the next lesson.
    const pathStep = window.RLPath && next ? RLPath.pendingBefore(next.id) : null;
    if (pathStep) continueHtml = RLPath.continueCardHtml(pathStep);

    appEl.innerHTML =
      statsBar() +
      installTipHtml() +
      '<div class="hero"><div class="owl">🪷</div>' +
      "<h1>לומדים פרסית</h1>" +
      '<p class="sub" style="color:var(--muted)">מסלול A1→C2 · תרגול יומיומי · שיחה · חזרה · דקדוק</p></div>' +
      continueHtml +
      (window.RLPath ? RLPath.homeMenuHtml() : '<div id="home-extra-menu"></div>') +
      (window.RLBoost ? RLBoost.homeHtml() : "") +
      '<div class="card">' +
      "<h2>ההתקדמות שלך</h2>" +
      '<p class="sub">אתה בשיעור ' +
      Math.min(done + 1, total) +
      " מתוך " +
      total +
      "</p>" +
      '<div class="progress-track"><div class="progress-fill" style="width:' +
      (total ? Math.round((done / total) * 100) : 0) +
      '%"></div></div>' +
      '<p class="sub" style="margin-top:10px">' +
      done +
      " שיעורים הושלמו</p>" +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-path" style="margin-top:10px;width:100%">פתח מסלול</button>' +
      "</div>" +
      backupCardHtml() +
      convHomeCard() +
      (window.RLPath ? "" : srsHomeCard()) +
      grammarHomeCard() +
      '<div class="card"><h2>הגדרות</h2>' +
      '<div class="toggle-row"><span>תעתיק בעברית</span>' +
      '<select id="sel-translit" class="tl-select" aria-label="תעתיק">' +
      [["auto", "אוטומטי"], ["always", "תמיד"], ["never", "אף פעם"]]
        .map(function (o) {
          const cur = p.settings.translitMode || (p.settings.translit === false ? "never" : "auto");
          return '<option value="' + o[0] + '"' + (cur === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        })
        .join("") +
      "</select></div>" +
      '<p class="sub" style="color:var(--muted);font-size:0.78rem;margin:-4px 0 8px">אוטומטי: מלא בהתחלה, בהמשך רק למילים חדשות, ובשלבים מתקדמים בהקשה.</p>' +
      '<div class="toggle-row"><span>צליל TTS</span>' +
      '<button type="button" class="toggle' +
      (p.settings.sound !== false ? " on" : "") +
      '" id="tog-sound" aria-label="צליל"></button></div>' +
      '<div class="toggle-row"><span>דיבור איטי ללומדים (~0.9)</span>' +
      '<button type="button" class="toggle' +
      (p.settings.speechRate !== "normal" ? " on" : "") +
      '" id="tog-slow" aria-label="קצב דיבור"></button></div>' +
      "</div>";


    wireBackupCard();
    if (window.RLPath) RLPath.wireHome(appEl, { step: pathStep, next: next });
    if (window.RLBoost) RLBoost.wireHome(appEl, { navigate: navigate, showNav: showNav });

    const tipX = qs("#tip-x");
    if (tipX) {
      tipX.onclick = () => {
        RLProgress.dismissInstallTip();
        qs("#install-tip") && qs("#install-tip").remove();
      };
    }
    const bc = qs("#btn-continue");
    if (bc) wireHomeContinue(bc, next.id);
    const bl = qs("#btn-levels");
    if (bl) bl.onclick = () => navigate("levels");
    const bp = qs("#btn-path");
    if (bp) bp.onclick = () => navigate("path");
    qs("#sel-translit").onchange = function () {
      RLProgress.setSetting("translitMode", this.value);
      RLProgress.setSetting("translit", this.value !== "never");
    };
    qs("#tog-sound").onclick = function () {
      const on = RLProgress.get().settings.sound === false;
      RLProgress.setSetting("sound", on);
      this.classList.toggle("on", on);
    };
    qs("#tog-slow").onclick = function () {
      const slow = RLProgress.get().settings.speechRate === "normal";
      RLProgress.setSetting("speechRate", slow ? "slow" : "normal");
      this.classList.toggle("on", slow);
    };
    const br = qs("#btn-srs-review");
    if (br) br.onclick = () => startSrsReview();
    const bc2 = qs("#btn-conv");
    if (bc2) bc2.onclick = () => navigate("conversation");
    const bg = qs("#btn-grammar");
    if (bg) bg.onclick = () => navigate("grammar");
  }

  function srsHomeCard() {
    if (!window.RLSrs) return "";
    const due = RLSrs.dueCount();
    const total = RLSrs.totalCards();
    return (
      '<div class="card srs-card">' +
      "<h2>חזרה על מילים</h2>" +
      '<p class="sub">חזרה מרווחת בסגנון Anki · ' +
      total +
      " כרטיסים במאגר</p>" +
      '<div class="srs-due">' +
      (due
        ? '<span class="due-num">' + due + "</span> ממתינים לחזרה היום"
        : "אין כרטיסים למועד היום — כל הכבוד!") +
      "</div>" +
      (due
        ? '<button type="button" class="btn btn-primary" id="btn-srs-review">התחל חזרה (' +
          Math.min(due, RLSrs.SESSION_SIZE) +
          " כרטיסים)</button>"
        : '<button type="button" class="btn btn-ghost" id="btn-srs-review" disabled>אין חזרה כרגע</button>') +
      "</div>"
    );
  }

  function convHomeCard() {
    const n = (window.RLConversation && RLConversation.scenarios().length) || 0;
    return (
      '<div class="card conv-home-card">' +
      '<div class="conv-home-badge">תרגול יומיומי</div>' +
      "<h2>💬 שיחה</h2>" +
      '<p class="sub">תרחישי חיי יום · הזמנות, נסיעות, בריאות, עבודה ועוד · <strong>' +
      n +
      "</strong> תרחישים</p>" +
      '<button type="button" class="btn btn-primary" id="btn-conv">התחל שיחה יומיומית ←</button></div>'
    );
  }

  function grammarHomeCard() {
    const ids = (RLCurriculum.grammarLessonIds && RLCurriculum.grammarLessonIds()) || [];
    const done = RLProgress.countCompleted(ids);
    return (
      '<div class="card">' +
      "<h2>דקדוק</h2>" +
      '<p class="sub">מין, מקרים, אספקט ותנועה · ' +
      done +
      "/" +
      ids.length +
      " שיעורים</p>" +
      '<button type="button" class="btn btn-ghost" id="btn-grammar">למסלול הדקדוק ←</button></div>'
    );
  }

  function startSrsReview() {
    if (!window.RLSrs) return;
    const lesson = RLSrs.buildReviewLesson();
    if (!lesson) return;
    showNav(false);
    if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
    appEl.innerHTML = '<div id="lesson-root"></div>';
    const root = qs("#lesson-root");
    const exitOpenedAt = Date.now();
    let exitHandled = false;
    beginLessonGuard();
    lessonRunner = RLEngine.runLesson(lesson, root, {
      onExit(opts) {
        if (!(opts && opts.force) && Date.now() - exitOpenedAt < 1000) return;
        if (exitHandled) return;
        exitHandled = true;
        if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
        lessonRunner = null;
        endLessonGuard();
        navigate("home", { force: true, reason: "srs-onExit" });
      },
      onComplete({ xp }) {
        endLessonGuard();
        RLProgress.awardXp(xp || 10);
        if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
        lessonRunner = null;
        appEl.innerHTML =
          '<div class="celeb"><div class="big">🔁</div><h1>חזרה הושלמה!</h1>' +
          '<div class="xp-gain">+' +
          (xp || 10) +
          " XP</div>" +
          '<button type="button" class="btn btn-primary" id="btn-srs-done">חזרה לבית</button></div>';
        qs("#btn-srs-done").onclick = () =>
          navigate("home", { force: true, reason: "srs-done" });
      },
    });
  }

  async function renderLevels() {
    showNav(true);
    setActiveNav("levels");
    let html = statsBar() + "<h1 style='margin-bottom:12px'>רמות CEFR</h1><div class='level-grid'>";
    RLCurriculum.LEVEL_ORDER.forEach((id, i) => {
      const lv = RLCurriculum.levelMeta ? RLCurriculum.levelMeta(id) : RLCurriculum.getLevel(id) || { id: id, titleHe: id, subtitleHe: "" };
      const total = RLCurriculum.lessonCountForLevel
        ? RLCurriculum.lessonCountForLevel(id)
        : RLCurriculum.lessonIdsForLevel(id).length;
      const done = RLCurriculum.completedCountForLevel
        ? RLCurriculum.completedCountForLevel(id)
        : RLProgress.countCompleted(RLCurriculum.lessonIdsForLevel(id));
      const pct = total ? Math.round((done / total) * 100) : 0;
      const unlocked = i === 0 || RLCurriculum.isLevelUnlocked(id);
      html +=
        '<button type="button" class="level-card' +
        (unlocked ? "" : " locked") +
        '" data-level="' +
        id +
        '">' +
        '<div class="level-badge" style="background:' +
        (LEVEL_COLORS[id] || "#0D9488") +
        '">' +
        id +
        "</div>" +
        '<div class="level-info"><strong>' +
        escape(lv.titleHe) +
        "</strong>" +
        "<span>" +
        escape(lv.subtitleHe || "") +
        " · " +
        total +
        " שיעורים</span>" +
        '<div class="progress-track"><div class="progress-fill" style="width:' +
        pct +
        '%;background:' +
        (LEVEL_COLORS[id] || "#0D9488") +
        '"></div></div>' +
        "<span>" +
        done +
        "/" +
        total +
        (unlocked ? "" : " 🔒") +
        "</span>" +
        (unlocked
          ? ""
          : (function () {
              const prev = RLCurriculum.LEVEL_ORDER[i - 1];
              const rem = RLCurriculum.remainingToUnlockNext
                ? RLCurriculum.remainingToUnlockNext(prev)
                : 0;
              return (
                '<span class="unlock-hint">נותרו ' +
                rem +
                " שיעורים ברמה " +
                prev +
                " לפני הפתיחה</span>"
              );
            })()) +
        "</div></button>";
    });
    html += "</div>";
    appEl.innerHTML = html;
    appEl.querySelectorAll(".level-card").forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.dataset.level;
        RLProgress.setLevel(id);
        activeLevel = id;
        await navigate("path");
      };
    });
  }

  async function renderPath() {
    showNav(true);
    setActiveNav("path");
    const levelId = activeLevel || RLProgress.get().currentLevel || "A1";
    activeLevel = levelId;
    if (!RLCurriculum.getLevel(levelId)) {
      appEl.innerHTML = '<div class="boot">טוען ' + levelId + "…</div>";
    }
    try {
      await RLCurriculum.ensureLevel(levelId);
    } catch (e) {
      appEl.innerHTML =
        '<div class="boot"><p>טעינת ' +
        levelId +
        ' נכשלה</p><button type="button" class="btn btn-primary" id="lvl-retry">נסה שוב</button></div>';
      qs("#lvl-retry").onclick = () => renderPath();
      return;
    }
    const level = RLCurriculum.getLevel(levelId);
    if (!level) {
      appEl.innerHTML = "<p>רמה לא נמצאה</p>";
      return;
    }
    const ordered = RLCurriculum.lessonIdsForLevel(levelId);
    const stepMap = window.RLPath ? RLPath.stepsForLevel(levelId) : {};

    let html =
      '<div class="path-header">' +
      statsBar() +
      "<h1>" +
      levelId +
      " · " +
      escape(level.titleHe) +
      "</h1>" +
      '<p class="sub" style="color:var(--muted)">' +
      escape(level.subtitleHe) +
      "</p>" +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-back-levels" style="margin-top:8px">← כל הרמות</button>' +
      "</div><div class='path-units'>";

    (level.units || []).forEach((unit, ui) => {
      html +=
        '<div class="unit-banner"><div class="unit-num">יחידה ' +
        (ui + 1) +
        '</div><div class="unit-title">' +
        escape(unit.titleHe) +
        '</div><div class="unit-ru ru">' +
        escape(unit.titleRu || "") +
        "</div></div>";

      (unit.lessons || []).forEach((les) => {
        const st = RLProgress.lessonStatus(les.id, ordered);
        let cls = "locked";
        let ico = "🔒";
        if (st === "done") {
          cls = "done";
          ico = "★";
        } else if (st === "current") {
          cls = "current";
          ico = les.checkpoint ? "⚑" : "▶";
        } else if (st === "unlocked") {
          cls = "unlocked";
          ico = les.checkpoint ? "⚑" : "○";
        }
        if (les.checkpoint) {
          cls += " checkpoint";
          if (st === "done") ico = "⚑";
        }
        // Allow redo of done; allow current; block locked
        html +=
          '<div class="path-node-wrap">' +
          '<div><button type="button" class="path-node ' +
          cls +
          '" data-id="' +
          les.id +
          '" data-st="' +
          st +
          '">' +
          ico +
          '</button><div class="node-label">' +
          escape(les.titleHe) +
          "</div></div></div>" +
          (window.RLPath ? RLPath.nodesHtml(les.id, stepMap) : "");
      });
    });
    html += "</div>";
    appEl.innerHTML = html;
    qs("#btn-back-levels").onclick = () => navigate("levels");
    appEl.querySelectorAll(".path-node").forEach((btn) => {
      btn.onclick = () => {
        const st = btn.dataset.st;
        if (st === "locked") return;
        startLesson(btn.dataset.id);
      };
    });
    if (window.RLPath) RLPath.wirePath(appEl);
  }


  function refreshSyncStatusLine() {
    const line = qs("#sync-status-line");
    if (!line || !window.RLCloudSync) return;
    const st = RLCloudSync.status();
    if (!st.endpointReady) {
      line.textContent = "שרת גיבוי לא מוכן.";
      return;
    }
    if (st.hasCode) {
      line.innerHTML =
        "קוד פעיל · עדכון אחרון: <strong>" +
        (st.lastPushAt ? new Date(st.lastPushAt).toLocaleString("he-IL") : "עדיין לא") +
        "</strong>";
      const box = qs("#sync-code-box");
      const txt = qs("#sync-code-text");
      if (box && txt) {
        box.hidden = false;
        txt.textContent = st.code;
      }
    } else {
      line.textContent =
        "אחרי השיעור הראשון יופעל גיבוי ענן אוטומטית (או לחצו «הפעל גיבוי ענן»).";
    }
  }

  function wireBackupCard() {
    if (!window.RLCloudSync) return;
    refreshSyncStatusLine();
    const enable = qs("#btn-enable-cloud");
    if (enable) {
      enable.onclick = async () => {
        enable.disabled = true;
        enable.textContent = "מסנכרן…";
        try {
          const r = await RLCloudSync.enableCloud();
          refreshSyncStatusLine();
          alert(
            "קוד הגיבוי שלכם:\n\n" +
              r.code +
              "\n\nשמרו אותו מחוץ לדפדפן (וואטסאפ לעצמכם / פתק). אחרי «ניקוי נתוני אתר» תזינו אותו ב«שחזר מקוד»."
          );
        } catch (e) {
          alert("סנכרון נכשל: " + (e && e.message ? e.message : e));
        } finally {
          enable.disabled = false;
          enable.textContent = "הפעל / סנכרן גיבוי ענן";
          refreshSyncStatusLine();
        }
      };
    }
    const restore = qs("#btn-restore-cloud");
    if (restore) {
      restore.onclick = async () => {
        const code = prompt(
          "הזינו את קוד הגיבוי (לפחות 10 תווים):",
          RLCloudSync.getCode() || ""
        );
        if (!code) return;
        restore.disabled = true;
        try {
          const pr = await RLCloudSync.pullAndRestore(code);
          if (pr && pr.keptLocal) {
            alert("הענן ריק/חלש — ההתקדמות המקומית נשמרה. לא נדרס כלום.");
          } else {
            alert("ההתקדמות שוחזרה מהענן. מרענן…");
          }
          try {
            sessionStorage.setItem("rl_last_reload", "cloud-manual-restore");
          } catch (e) {}
          location.reload();
        } catch (e) {
          alert("שחזור נכשל: " + (e && e.message ? e.message : e));
        } finally {
          restore.disabled = false;
        }
      };
    }
    const copy = qs("#btn-copy-code");
    if (copy) {
      copy.onclick = async () => {
        const c = RLCloudSync.getCode();
        if (!c) return;
        try {
          await navigator.clipboard.writeText(c);
          copy.textContent = "הועתק ✓";
          setTimeout(() => (copy.textContent = "העתק קוד"), 1500);
        } catch (e) {
          prompt("העתיקו את הקוד:", c);
        }
      };
    }
    const exp = qs("#btn-export-file");
    if (exp) {
      exp.onclick = () => {
        const name = RLCloudSync.downloadBackup();
        alert("הורד: " + name + " — שמרו מחוץ לדפדפן.");
      };
    }
    const share = qs("#btn-share-file");
    if (share) {
      share.onclick = async () => {
        try {
          await RLCloudSync.shareBackup();
        } catch (e) {
          RLCloudSync.downloadBackup();
        }
      };
    }
    const inp = qs("#btn-import-file");
    if (inp) {
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        try {
          await RLCloudSync.importFromFile(f);
          alert("ייבוא הצליח. מרענן…");
          try {
            sessionStorage.setItem("rl_last_reload", "file-import");
          } catch (e) {}
          location.reload();
        } catch (e) {
          alert("ייבוא נכשל: " + (e && e.message ? e.message : e));
        } finally {
          inp.value = "";
        }
      };
    }
  }

  function initCloudSync(appId, filePrefix) {
    if (!window.RLCloudSync) return;
    RLCloudSync.cfg({ appId: appId, filePrefix: filePrefix });
    RLCloudSync.attachAutoSync();
    try {
      if (RLCloudSync.setAutoEnableHandler) {
        RLCloudSync.setAutoEnableHandler(function (notice) {
          showCloudBackupToast(notice);
        });
      }
      const pending = RLCloudSync.consumeAutoEnableNotice && RLCloudSync.consumeAutoEnableNotice();
      if (pending) showCloudBackupToast(pending);
    } catch (eAE) {}
    try {
      if (typeof maybeShowRestoreNotice === "function") maybeShowRestoreNotice();
    } catch (e) {}
    try {
      const empty = !(RLProgress.hasProgress && RLProgress.hasProgress());
      const code = RLCloudSync.getCode();
      if (!(empty && code)) return;

      // Defer auto-pull until after first paint + 2s so «המשך» is not raced by reload.
      let cancelled = false;
      function lessonBusy() {
        return !!(
          window.__RL_LESSON_ACTIVE ||
          (typeof continueStarting !== "undefined" && continueStarting) ||
          lessonRunner
        );
      }
      function cancelIfBusy() {
        if (lessonBusy()) cancelled = true;
      }

      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          setTimeout(function () {
            cancelIfBusy();
            if (cancelled || lessonBusy()) return;
            RLCloudSync.pullAndRestore(code)
              .then(function () {
                // User may have started a lesson while the pull was in flight.
                if (cancelled || lessonBusy()) return;
                const nowHas = !!(RLProgress.hasProgress && RLProgress.hasProgress());
                // Avoid pull→reload loops when cloud payload is also empty.
                if (!nowHas) return;
                // Still idle on home/boot only — apply restore in place (no location.reload).
                const idleHome =
                  !lessonBusy() && (route === "home" || route === "boot" || !route);
                if (!idleHome) return;
                try {
                  if (typeof maybeShowRestoreNotice === "function") maybeShowRestoreNotice();
                } catch (eN) {}
                try {
                  if (typeof navigate === "function") {
                    navigate("home", { force: true, reason: "cloud-restore" });
                  }
                } catch (err) {
                  // Older navigate(name) — still refresh home UI without full reload.
                  try {
                    navigate("home");
                  } catch (e2) {}
                }
              })
              .catch(function () {});
          }, 2000);
        });
      });
    } catch (e) {}
  }

  function renderProgress() {
    showNav(true);
    setActiveNav("progress");
    const p = RLProgress.get();
    const total = RLCurriculum.totalLessons();
    const done = Object.keys(p.completed).length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    let rows = "";
    RLCurriculum.LEVEL_ORDER.forEach((id) => {
      const total = RLCurriculum.lessonCountForLevel
        ? RLCurriculum.lessonCountForLevel(id)
        : RLCurriculum.lessonIdsForLevel(id).length;
      const d = RLCurriculum.completedCountForLevel
        ? RLCurriculum.completedCountForLevel(id)
        : RLProgress.countCompleted(RLCurriculum.lessonIdsForLevel(id));
      const lp = total ? Math.round((d / total) * 100) : 0;
      rows +=
        '<div class="level-prog-row"><span class="tag">' +
        id +
        '</span><div style="flex:1"><div class="progress-track"><div class="progress-fill" style="width:' +
        lp +
        "%;background:" +
        (LEVEL_COLORS[id] || "#0D9488") +
        '"></div></div></div><span style="font-size:0.8rem;color:var(--muted)">' +
        d +
        "/" +
        total +
        "</span></div>";
    });

    appEl.innerHTML =
      statsBar() +
      '<div class="card" style="text-align:center">' +
      '<div class="pct-big">' +
      pct +
      "%</div>" +
      '<div class="pct-label">אתה בשיעור ' +
      Math.min(done + 1, total) +
      " מתוך " +
      total +
      "</div>" +
      "<p>🔥 רצף: <strong>" +
      (p.streak || 0) +
      "</strong> ימים · ⚡ <strong>" +
      (p.xp || 0) +
      "</strong> XP</p>" +
      "<p class=\"sub\">מילים שנלמדו: <strong>" +
      ((RLCurriculum.vocabLearnedCount && RLCurriculum.vocabLearnedCount()) || 0) +
      "</strong>" +
      (window.RL_META && RL_META.bankSize ? " · מאגר קורס ≈ " + RL_META.bankSize : "") +
      "</p></div>" +
      '<div class="card"><h2>לפי רמה</h2>' +
      rows +
      "</div>" +
      backupCardHtml() +
      '<div class="card"><h2>טיפ</h2><p class="sub">שיעור אחד ביום ≈ כ־6 שנים לסיום A1→C2. מסלול צפוף (~2000 שיעורים), יסוד רחב, חזרות ושערי ביקורת — אל תמהרו.</p></div>';
    wireBackupCard();
  }

  function renderConversation() {
    showNav(true);
    setActiveNav("conversation");
    const all = (RLConversation && RLConversation.scenarios()) || [];
    const themeLabels = {
      food: "אוכל",
      travel: "נסיעות",
      health: "בריאות",
      work: "עבודה",
      shopping: "קניות",
      social: "חברתי",
      housing: "דיור",
      services: "שירותים",
      emergency: "חירום",
    };
    const themes = Array.from(
      new Set(all.map((s) => s.theme).filter(Boolean))
    ).sort((a, b) => (themeLabels[a] || a).localeCompare(themeLabels[b] || b, "he"));
    let activeTheme = window.__convThemeFilter || "all";
    if (activeTheme !== "all" && themes.indexOf(activeTheme) < 0) activeTheme = "all";

    const filtered =
      activeTheme === "all" ? all : all.filter((s) => s.theme === activeTheme);
    const by = {};
    filtered.forEach((s) => {
      (by[s.level] || (by[s.level] = [])).push(s);
    });
    const order = ["A1", "A2", "B1", "B2", "C1", "C2"];

    let chips =
      '<button type="button" class="theme-chip' +
      (activeTheme === "all" ? " on" : "") +
      '" data-theme="all">הכל (' +
      all.length +
      ")</button>";
    themes.forEach((th) => {
      const count = all.filter((s) => s.theme === th).length;
      chips +=
        '<button type="button" class="theme-chip' +
        (activeTheme === th ? " on" : "") +
        '" data-theme="' +
        th +
        '">' +
        (themeLabels[th] || th) +
        " (" +
        count +
        ")</button>";
    });

    let html =
      statsBar() +
      "<h1 style='margin-bottom:4px'>תרגול יומיומי · שיחה</h1>" +
      '<p class="sub" style="color:var(--muted);margin-bottom:10px">' +
      all.length +
      " תרחישים מעשיים — בחרו תשובה או כתבו/דברו חופשי</p>" +
      '<div class="theme-filters">' +
      chips +
      "</div>";

    order.forEach((lv) => {
      const list = by[lv] || [];
      if (!list.length) return;
      html +=
        '<div class="unit-banner"><div class="unit-num">' +
        lv +
        '</div><div class="unit-title">תרחישי ' +
        lv +
        " · " +
        list.length +
        "</div></div>";
      list.forEach((sc) => {
        const th = sc.theme ? themeLabels[sc.theme] || sc.theme : "";
        html +=
          '<button type="button" class="level-card conv-card" data-sid="' +
          sc.id +
          '"><div class="level-info"><strong>' +
          escape(sc.titleHe) +
          "</strong><span>" +
          (th ? "🏷 " + th + " · " : "") +
          escape(sc.settingHe || sc.titleRu || "") +
          "</span></div></button>";
      });
    });
    if (!filtered.length) {
      html += '<div class="card"><p class="sub">אין תרחישים בנושא הזה.</p></div>';
    }
    appEl.innerHTML = html;
    appEl.querySelectorAll(".theme-chip").forEach((btn) => {
      btn.onclick = () => {
        window.__convThemeFilter = btn.dataset.theme || "all";
        renderConversation();
      };
    });
    appEl.querySelectorAll(".conv-card").forEach((btn) => {
      btn.onclick = () => {
        const sc = RLConversation.scenarios().find((s) => s.id === btn.dataset.sid);
        if (sc) startConversation(sc);
      };
    });
  }

  function startConversation(scenario) {
    showNav(false);
    beginLessonGuard();
    if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
    appEl.innerHTML = '<div id="lesson-root"></div>';
    const root = qs("#lesson-root");
    const exitOpenedAt = Date.now();
    let exitHandled = false;
    lessonRunner = RLConversation.runScenario(scenario, root, {
      onExit(opts) {
        if (!(opts && opts.force) && Date.now() - exitOpenedAt < 1000) return;
        if (exitHandled) return;
        exitHandled = true;
        if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
        lessonRunner = null;
        endLessonGuard();
        navigate("conversation", { force: true, reason: "conv-onExit" });
      },
      onComplete({ xp }) {
        endLessonGuard();
        RLProgress.awardXp(xp || 10);
        if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
        lessonRunner = null;
        appEl.innerHTML =
          '<div class="celeb"><div class="big">💬</div><h1>שיחה הושלמה!</h1><p>' +
          escape(scenario.titleHe) +
          '</p><div class="xp-gain">+' +
          (xp || 10) +
          ' XP</div><button type="button" class="btn btn-primary" id="btn-c-done">עוד שיחה</button>' +
          '<button type="button" class="btn btn-ghost" id="btn-c-home" style="margin-top:8px">לבית</button></div>';
        qs("#btn-c-done").onclick = () =>
          navigate("conversation", { force: true, reason: "conv-done" });
        qs("#btn-c-home").onclick = () =>
          navigate("home", { force: true, reason: "conv-home" });
      },
    });
  }

  function renderGrammar() {
    showNav(true);
    setActiveNav("path");
    const gram = RLCurriculum.getGrammar && RLCurriculum.getGrammar();
    if (!gram) {
      appEl.innerHTML = "<p>דקדוק לא נטען</p>";
      return;
    }
    const ordered = RLCurriculum.grammarLessonIds();
    let html =
      '<div class="path-header">' +
      statsBar() +
      "<h1>דקדוק</h1>" +
      '<p class="sub" style="color:var(--muted)">' +
      escape(gram.subtitleHe || "") +
      "</p>" +
      '<button type="button" class="btn btn-ghost btn-sm" id="btn-back-home" style="margin-top:8px">← בית</button>' +
      "</div><div class='path-units'>";
    (gram.units || []).forEach((unit, ui) => {
      html +=
        '<div class="unit-banner"><div class="unit-num">יח׳ ' +
        (ui + 1) +
        '</div><div class="unit-title">' +
        escape(unit.titleHe) +
        '</div><div class="unit-ru ru">' +
        escape(unit.titleRu || "") +
        "</div></div>";
      (unit.lessons || []).forEach((les) => {
        const st = RLProgress.lessonStatus(les.id, ordered);
        let cls = "locked";
        let ico = "🔒";
        if (st === "done") {
          cls = "done";
          ico = "★";
        } else if (st === "current" || st === "unlocked") {
          cls = st === "current" ? "current" : "unlocked";
          ico = "▶";
        }
        // Grammar: unlock all after first; use sequential like main path
        html +=
          '<div class="path-node-wrap"><div><button type="button" class="path-node ' +
          cls +
          '" data-id="' +
          les.id +
          '" data-st="' +
          st +
          '">' +
          ico +
          '</button><div class="node-label">' +
          escape(les.titleHe) +
          "</div></div></div>";
      });
    });
    html += "</div>";
    appEl.innerHTML = html;
    qs("#btn-back-home").onclick = () => navigate("home");
    appEl.querySelectorAll(".path-node").forEach((btn) => {
      btn.onclick = () => {
        if (btn.dataset.st === "locked") return;
        startLesson(btn.dataset.id);
      };
    });
  }

  function wireHomeContinue(btn, lessonId) {
    if (!btn) return;
    const kickoff = (e) => {
      if (e) {
        try {
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        } catch (err) {}
      }
      if (continueStarting || window.__RL_LESSON_ACTIVE) return;
      continueStarting = true;
      // Hide nav FIRST so the same finger-up cannot hit «בית».
      showNav(false);
      beginLessonGuard();
      appEl.innerHTML = '<div class="boot">פותח שיעור…</div>';
      // Defer past the opening gesture (rAF×2 + 300ms) so the tap cannot hit new UI.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(() => {
            startLesson(lessonId, { fromHome: true }).catch((err) => {
              console.error("startLesson failed", err);
              endLessonGuard();
              navigate("home", { force: true, reason: "startLesson-error" });
            });
          }, 300);
        });
      });
    };
    // pointerup first on touch; click as mouse/keyboard fallback. Guard prevents double-fire.
    btn.addEventListener("pointerup", kickoff);
    btn.addEventListener("click", kickoff);
  }

  async function startLesson(lessonId, opts) {
    opts = opts || {};
    // Hide nav before any await / DOM swap — critical on phone.
    showNav(false);
    beginLessonGuard();
    if (!opts.fromHome) {
      appEl.innerHTML = '<div class="boot">פותח שיעור…</div>';
      // Tiny yield so «פותח» paints; home path already deferred longer.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }

    let lesson = RLCurriculum.getLesson(lessonId);
    if (!lesson) {
      const m = String(lessonId || "").match(/^(a1|a2|b1|b2|c1|c2)/i);
      if (m) {
        appEl.innerHTML = '<div class="boot">טוען ' + m[1].toUpperCase() + "…</div>";
        try {
          await RLCurriculum.ensureLevel(m[1].toUpperCase());
        } catch (e) {
          endLessonGuard();
          showNav(true);
          appEl.innerHTML =
            '<div class="boot"><p>טעינה נכשלה</p><button type="button" class="btn btn-primary" id="les-retry">נסה שוב</button></div>';
          qs("#les-retry").onclick = () => startLesson(lessonId);
          return;
        }
        lesson = RLCurriculum.getLesson(lessonId);
      }
    }
    if (!lesson) {
      endLessonGuard();
      showNav(true);
      appEl.innerHTML =
        '<div class="boot"><p>השיעור לא נמצא</p><button type="button" class="btn btn-primary" id="les-missing">חזרה</button></div>';
      const back = qs("#les-missing");
      if (back) back.onclick = () => navigate("path", { force: true, reason: "lesson-missing" });
      return;
    }
    if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();

    appEl.innerHTML = '<div id="lesson-root"></div>';
    const root = qs("#lesson-root");

    try {
      const exitOpenedAt = Date.now();
      let exitHandled = false;
      lessonRunner = RLEngine.runLesson(lesson, root, {
        onExit(exitOpts) {
          // Ignore re-entrant / ghost exits for 1s after open (force bypasses for empty/error UI).
          if (!(exitOpts && exitOpts.force) && Date.now() - exitOpenedAt < 1000) return;
          if (exitHandled) return;
          exitHandled = true;
          if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
          lessonRunner = null;
          endLessonGuard();
          const dest =
            lesson.level === "GRAM" ? "grammar" : lesson.level === "SRS" ? "home" : "path";
          navigate(dest, { force: true, reason: "lesson-onExit" });
        },
        onComplete({ xp, perfect, mistakes }) {
          endLessonGuard();
          RLProgress.completeLesson(lesson.id, xp, perfect);
          // ensure next level unlock is reflected
          const lvl = lesson.level;
          if (lvl !== "SRS" && RLCurriculum.isLevelComplete(lvl)) {
            const next = RLCurriculum.nextLevelId(lvl);
            if (next) RLProgress.setLevel(next);
          }
          showCelebration(lesson, xp, perfect, mistakes);
        },
      });
    } catch (e) {
      console.error("runLesson failed", e);
      if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
      lessonRunner = null;
      endLessonGuard();
      appEl.innerHTML =
        '<div class="boot"><p>שגיאה בפתיחת השיעור</p><p class="sub" style="color:var(--muted)">' +
        escape(e && e.message ? e.message : e) +
        '</p><button type="button" class="btn btn-primary" id="les-err">חזרה למסלול</button></div>';
      const b = qs("#les-err");
      if (b)
        b.onclick = () =>
          navigate(lesson.level === "GRAM" ? "grammar" : "path", {
            force: true,
            reason: "lesson-error",
          });
    }
  }

  function showCelebration(lesson, xp, perfect, mistakes) {
    showNav(false);
    appEl.innerHTML =
      '<div class="celeb">' +
      '<div class="big">' +
      (perfect ? "🏆" : "🎉") +
      "</div>" +
      "<h1>" +
      (perfect ? "שיעור מושלם!" : "שיעור הושלם!") +
      "</h1>" +
      "<p>" +
      escape(lesson.titleHe) +
      "</p>" +
      '<div class="xp-gain">+' +
      xp +
      " XP</div>" +
      (mistakes
        ? '<p class="sub" style="color:var(--muted)">טעויות: ' + mistakes + " — מצוין שהמשכת!</p>"
        : "") +
      '<div id="celeb-tip"></div>' +
      '<button type="button" class="btn btn-primary" id="btn-next-les">השיעור הבא</button>' +
      '<button type="button" class="btn btn-ghost" id="btn-to-path" style="margin-top:8px">חזרה למסלול</button>' +
      "</div>";

    if (window.RLTips && lesson && lesson.level !== "GRAM") {
      RLTips.pick(lesson).then((tip) => {
        const slot = qs("#celeb-tip");
        if (tip && slot) slot.appendChild(RLTips.cardEl(tip, "טיפ לסיום השיעור"));
      }).catch(() => {});
    }
    qs("#btn-to-path").onclick = () =>
      navigate(lesson.level === "GRAM" ? "grammar" : "path", {
        force: true,
        reason: "celebration-path",
      });
    qs("#btn-next-les").onclick = async () => {
      if (lesson.level !== "GRAM" && window.RLPath && RLPath.offerAfter(lesson.id)) return;
      if (lesson.level === "GRAM") {
        const ids = RLCurriculum.grammarLessonIds();
        const idx = ids.indexOf(lesson.id);
        const nid = idx >= 0 ? ids[idx + 1] : null;
        if (nid) startLesson(nid);
        else navigate("grammar", { force: true, reason: "celebration-grammar-done" });
        return;
      }
      const nxt = RLCurriculum.findNextLesson
        ? await RLCurriculum.findNextLesson()
        : RLCurriculum.nextLesson();
      if (nxt) startLesson(nxt.id);
      else navigate("home", { force: true, reason: "celebration-all-done" });
    };
  }

  function escape(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function navigate(name, navOpts) {
    navOpts = navOpts || {};
    const reason = navOpts.reason || "navigate:" + name;
    const now = Date.now();
    if (window.__RL_LESSON_ACTIVE && !navOpts.force) {
      const fromNav = String(reason).indexOf("bottom-nav:") === 0;
      // Block all navigate for 2s after open; always block bottom-nav while lesson live.
      if (now < lessonGuardUntil || fromNav) {
        lastNavigateReason = "BLOCKED " + reason + " → " + name + " @" + now;
        updateDebugBanner();
        console.warn("[RL] navigate blocked while lesson active:", name, reason);
        return;
      }
    }
    lastNavigateReason = reason + " → " + name + " @" + now;
    updateDebugBanner();
    route = name;
    if (name === "home") await renderHome();
    else if (name === "path") await renderPath();
    else if (name === "levels") await renderLevels();
    else if (name === "progress") renderProgress();
    else if (name === "conversation") renderConversation();
    else if (name === "grammar") renderGrammar();
  }

  navEl.querySelectorAll(".nav-btn").forEach((btn) => {
    btn.onclick = (e) => {
      if (e) {
        try {
          e.stopPropagation();
        } catch (err) {}
      }
      navigate(btn.dataset.route, { reason: "bottom-nav:" + btn.dataset.route });
    };
  });

  // Boot: wait for A1 only (lazy-load other levels on demand)
  const BOOT_TIMEOUT_MS = 45000;

  function globalReady() {
    return (
      window.RLCurriculum &&
      window.RLProgress &&
      window.RLEngine &&
      window.RLSpeech &&
      window.RLSrs &&
      !!RLCurriculum.getLevel("A1")
    );
  }

  async function boot() {
    appEl.innerHTML = '<div class="boot">טוען A1…</div>';
    if (!window.RLCurriculum || !RLCurriculum.ensureLevel) {
      appEl.innerHTML =
        '<div class="boot"><p>שגיאה: curriculum לא נטען</p>' +
        '<button type="button" class="btn btn-primary" id="boot-retry">נסה שוב</button></div>';
      qs("#boot-retry").onclick = () => boot();
      return;
    }
    try {
      const load = (async () => {
        await RLCurriculum.ensureLevel("A1");
        if (RLCurriculum._collect) RLCurriculum._collect();
        if (!RLCurriculum.getLevel("A1")) throw new Error("A1 לא מוכן");
      })();
      await Promise.race([
        load,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("timeout")), BOOT_TIMEOUT_MS)
        ),
      ]);
      activeLevel = RLProgress.get().currentLevel || "A1";
      initCloudSync(APP_SYNC_ID, APP_FILE_PREFIX);
      await navigate("home");
    } catch (e) {
      const msg =
        e && e.message === "timeout"
          ? "הטעינה ארכה יותר מדי (45 שניות)."
          : "טעינת A1 נכשלה.";
      const detail = e && e.message && e.message !== "timeout" ? String(e.message) : "";
      appEl.innerHTML =
        '<div class="boot"><p>' +
        msg +
        "</p>" +
        (detail ? '<p class="sub" style="color:var(--muted)">' + escape(detail) + "</p>" : "") +
        '<button type="button" class="btn btn-primary" id="boot-retry">נסה שוב</button></div>';
      qs("#boot-retry").onclick = () => boot();
    }
  }

  // Path hooks (js/path.js): path steps / home cards can run screens and lessons.
  if (window.RLPath) {
    RLPath.setAppContext({
      el: () => appEl,
      navigate: (n) => navigate(n),
      startLesson: (id) => startLesson(id),
      showNav: (b) => showNav(b),
      async startNextLesson() {
        const nxt = RLCurriculum.findNextLesson ? await RLCurriculum.findNextLesson() : RLCurriculum.nextLesson();
        if (nxt) startLesson(nxt.id);
        else {
          window.__RL_LESSON_ACTIVE = false;
          navigate("home");
        }
      },
      runLesson(lesson, cb) {
        cb = cb || {};
        window.__RL_LESSON_ACTIVE = true;
        showNav(false);
        if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
        appEl.innerHTML = '<div id="lesson-root"></div>';
        lessonRunner = RLEngine.runLesson(lesson, qs("#lesson-root"), {
          onResult: cb.onResult,
          onExit() {
            if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
            lessonRunner = null;
            window.__RL_LESSON_ACTIVE = false;
            if (cb.onExit) cb.onExit();
            else navigate("path");
          },
          onComplete(r) {
            if (lessonRunner && lessonRunner.destroy) lessonRunner.destroy();
            lessonRunner = null;
            window.__RL_LESSON_ACTIVE = false;
            if (cb.onComplete) cb.onComplete(r);
            else navigate("path");
          },
        });
        return lessonRunner;
      },
    });
  }

  boot();
})();
