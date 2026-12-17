(function () {
  var THEME_KEY = "kpsc_theme";
  var SIZE_KEY = "kpsc_text_size";
  var STUDY_KEY = "kpsc_study_engine_v1";

  function applyPrefs() {
    var root = document.documentElement;
    try {
      var th = localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
      var sz = localStorage.getItem(SIZE_KEY) === "large" ? "large" : "normal";
      root.setAttribute("data-theme", th);
      root.setAttribute("data-text-size", sz);
    } catch (_) {}
  }

  function isNativeShell() {
    if (document.documentElement.classList.contains("is-native-app")) return true;
    try {
      if (sessionStorage.getItem("kpsc_apk_shell") === "1") return true;
    } catch (_) {}
    var cap = window.Capacitor;
    return Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  }

  function openDisplayPopover() {
    var old = document.getElementById("kpsc-display-pop");
    if (old) {
      old.remove();
      return;
    }
    var pop = document.createElement("div");
    pop.id = "kpsc-display-pop";
    pop.className = "display-pop";
    pop.setAttribute("role", "dialog");
    pop.setAttribute("aria-label", "Display settings");

    function render() {
      var curTheme = document.documentElement.getAttribute("data-theme") || "light";
      var curSize = document.documentElement.getAttribute("data-text-size") || "normal";
      pop.innerHTML = "";

      var head = document.createElement("div");
      head.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;";
      var title = document.createElement("strong");
      title.textContent = "Display Settings";
      title.style.fontSize = "0.92rem";
      var closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.textContent = "✕";
      closeBtn.className = "btn";
      closeBtn.style.cssText = "padding:0.15rem 0.45rem;min-height:auto;";
      closeBtn.onclick = function () { pop.remove(); };
      head.appendChild(title);
      head.appendChild(closeBtn);
      pop.appendChild(head);

      var lbl1 = document.createElement("div");
      lbl1.textContent = "Theme";
      lbl1.style.cssText = "font-size:0.78rem;font-weight:700;color:var(--muted);margin-bottom:0.3rem;";
      pop.appendChild(lbl1);

      var row1 = document.createElement("div");
      row1.style.cssText = "display:flex;gap:0.4rem;margin-bottom:0.65rem;";
      ["light", "dark"].forEach(function (val) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "btn" + (curTheme === val ? " btn-primary" : "");
        b.style.cssText = "flex:1;justify-content:center;font-size:0.84rem;padding:0.35rem 0.5rem;";
        b.textContent = val === "light" ? "☀ Light" : "🌙 Dark";
        b.onclick = function () {
          try { localStorage.setItem(THEME_KEY, val); } catch (_) {}
          applyPrefs();
          render();
        };
        row1.appendChild(b);
      });
      pop.appendChild(row1);

      var lbl2 = document.createElement("div");
      lbl2.textContent = "Reading Text Size";
      lbl2.style.cssText = "font-size:0.78rem;font-weight:700;color:var(--muted);margin-bottom:0.3rem;";
      pop.appendChild(lbl2);

      var row2 = document.createElement("div");
      row2.style.cssText = "display:flex;gap:0.4rem;";
      ["normal", "large"].forEach(function (val) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "btn" + (curSize === val ? " btn-primary" : "");
        b.style.cssText = "flex:1;justify-content:center;font-size:0.84rem;padding:0.35rem 0.5rem;";
        b.textContent = val === "normal" ? "Aa Normal" : "Aa+ Large";
        b.onclick = function () {
          try { localStorage.setItem(SIZE_KEY, val); } catch (_) {}
          applyPrefs();
          render();
        };
        row2.appendChild(b);
      });
      pop.appendChild(row2);
    }

    function closePopover() {
      document.removeEventListener("mousedown", onOutsideClick);
      document.removeEventListener("keydown", onEscKey);
      if (pop.parentNode) pop.remove();
    }
    function onOutsideClick(e) {
      if (pop.contains(e.target)) return;
      var btn = document.getElementById("kpsc-display-btn");
      if (btn && btn.contains(e.target)) return;
      if (e.target && e.target.closest && e.target.closest(".apk-icon-btn")) return;
      closePopover();
    }
    function onEscKey(e) {
      if (e.key === "Escape") closePopover();
    }

    render();
    document.body.appendChild(pop);
    setTimeout(function () {
      document.addEventListener("mousedown", onOutsideClick);
      document.addEventListener("keydown", onEscKey);
    }, 0);
  }

  function mountWebDisplayButton() {
    var actions = document.querySelector("header.site-header .header-actions") || document.querySelector("header.site-header .header-row");
    if (!actions || document.getElementById("kpsc-display-btn")) return;
    var btn = document.createElement("button");
    btn.id = "kpsc-display-btn";
    btn.type = "button";
    btn.className = "btn header-icon-btn";
    btn.innerHTML = 'Aa<span class="display-label"> Display</span>';
    btn.setAttribute("aria-label", "Theme and text size settings");
    btn.onclick = openDisplayPopover;
    actions.appendChild(btn);
  }

  function openToolsSheet() {
    var old = document.querySelector(".apk-sheet-backdrop");
    if (old) {
      old.remove();
      return;
    }
    var bd = document.createElement("div");
    bd.className = "apk-sheet-backdrop";
    bd.onclick = function (e) {
      if (e.target === bd) bd.remove();
    };
    var sheet = document.createElement("div");
    sheet.className = "apk-sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-label", "All KPSC Study Tools");

    var top = document.createElement("div");
    top.style.cssText = "display:flex;justify-content:space-between;align-items:center;margin-bottom:0.75rem;";
    var h = document.createElement("strong");
    h.textContent = "All KPSC Self-Study Tools";
    h.style.fontSize = "1rem";
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "btn";
    closeBtn.style.cssText = "padding:0.25rem 0.6rem;min-height:auto;";
    closeBtn.textContent = "Close";
    closeBtn.onclick = function () { bd.remove(); };
    top.appendChild(h);
    top.appendChild(closeBtn);
    sheet.appendChild(top);

    var groups = [
      {
        title: "Learn & Reference",
        items: [
          ["📋", "18 Exam Syllabi", "/exams/"],
          ["📰", "CA 2026", "/current-affairs/"],
          ["📖", "72 Textbooks", "/library/"],
          ["📚", "56 Lessons", "/lessons/"],
          ["🏛", "Govt Dossiers", "/dossiers/"],
        ],
      },
      {
        title: "Practice & Mastery",
        items: [
          ["🎯", "Mistake Vault", "/mistakes/"],
          ["⏱", "Timed Mocks", "/mocks/"],
          ["🗂", "Flashcards", "/flashcards/"],
          ["⚡", "Trap Drills", "/drills/"],
          ["📝", "Topic MCQs", "/practice/"],
          ["🧮", "Maths & Atlas", "/trainers/"],
        ],
      },
      {
        title: "Exam Strategy & App",
        items: [
          ["📅", "Exam Calendar", "/calendar/"],
          ["👤", "Account & Sync", "/account/"],
          ["🧭", "Study Planner", "/planner/"],
          ["📊", "Cutoffs & PET", "/cutoffs/"],
          ["✍", "Mains Studio", "/mains/"],
          ["⚖", "Key Objection", "/key-challenge/"],
          ["📲", "App Updates", "/app/"],
        ],
      },
    ];

    groups.forEach(function (grp) {
      var gl = document.createElement("div");
      gl.textContent = grp.title;
      gl.style.cssText = "font-size:0.78rem;font-weight:700;color:var(--muted);margin:0.35rem 0;";
      sheet.appendChild(gl);
      var grid = document.createElement("div");
      grid.className = "apk-tool-grid";
      grp.items.forEach(function (it) {
        var a = document.createElement("a");
        a.className = "apk-tool-link";
        a.href = it[2];
        a.textContent = it[0] + " " + it[1];
        a.onclick = function () { bd.remove(); };
        grid.appendChild(a);
      });
      sheet.appendChild(grid);
    });

    bd.appendChild(sheet);
    document.body.appendChild(bd);
  }

  function mountApkChrome() {
    document.documentElement.classList.add("is-native-app");
    if (document.querySelector(".apk-topbar")) return;

    var bar = document.createElement("div");
    bar.className = "apk-topbar";

    var p = window.location.pathname || "/";
    var isHome = p === "/" || p === "/index.html";
    if (!isHome) {
      var backBtn = document.createElement("button");
      backBtn.type = "button";
      backBtn.className = "apk-icon-btn";
      backBtn.textContent = "←";
      backBtn.setAttribute("aria-label", "Go back");
      backBtn.onclick = function () {
        if (window.history.length > 1) window.history.back();
        else window.location.href = "/";
      };
      bar.appendChild(backBtn);
    }

    var h1 = document.querySelector("main h1");
    var titleEl = document.createElement("div");
    titleEl.className = "apk-title";
    titleEl.textContent = isHome
      ? "KPSC Self-Study"
      : ((h1 && h1.textContent && h1.textContent.trim()) || "KPSC Self-Study");
    bar.appendChild(titleEl);

    var searchBtn = document.createElement("button");
    searchBtn.type = "button";
    searchBtn.className = "apk-icon-btn";
    searchBtn.textContent = "🔍";
    searchBtn.setAttribute("aria-label", "Search");
    searchBtn.onclick = function () {
      window.__kpscSearchPending = true;
      window.dispatchEvent(new CustomEvent("kpsc:open-search"));
    };
    bar.appendChild(searchBtn);

    var dispBtn = document.createElement("button");
    dispBtn.type = "button";
    dispBtn.className = "apk-icon-btn";
    dispBtn.textContent = "Aa";
    dispBtn.setAttribute("aria-label", "Display settings");
    dispBtn.onclick = openDisplayPopover;
    bar.appendChild(dispBtn);

    document.body.appendChild(bar);

    var nav = document.createElement("nav");
    nav.className = "apk-bottom-nav";
    nav.setAttribute("aria-label", "App navigation");
    var tabs = [
      { icon: "🏠", label: "Home", href: "/" },
      { icon: "📋", label: "Syllabus", href: "/exams/" },
      { icon: "📚", label: "Learn", href: "/lessons/" },
      { icon: "📝", label: "Papers", href: "/papers/" },
    ];
    tabs.forEach(function (t) {
      var a = document.createElement("a");
      var active = t.href === "/" ? isHome : p.indexOf(t.href.slice(0, -1)) === 0;
      a.className = "apk-tab" + (active ? " active" : "");
      a.href = t.href;
      a.innerHTML = "<span>" + t.icon + "</span><span>" + t.label + "</span>";
      nav.appendChild(a);
    });
    var moreBtn = document.createElement("button");
    moreBtn.type = "button";
    moreBtn.className = "apk-tab";
    moreBtn.innerHTML = "<span>☰</span><span>More</span>";
    moreBtn.onclick = openToolsSheet;
    nav.appendChild(moreBtn);
    document.body.appendChild(nav);
  }

  async function mountSeamlessLessonFlow() {
    var path = window.location.pathname || "";
    var match = path.match(/^\/lessons\/(lesson-[^/]+)(?:\/index\.html)?\/?$/);
    if (!match) return;
    var currentLessonId = match[1];

    var prog = document.createElement("div");
    prog.className = "lesson-read-progress";
    prog.setAttribute("aria-hidden", "true");
    document.body.appendChild(prog);

    function updateProg() {
      var doc = document.documentElement;
      var max = Math.max(1, doc.scrollHeight - window.innerHeight);
      var scrollTop = window.scrollY || doc.scrollTop || 0;
      var pct = Math.max(0, Math.min(100, Math.round((scrollTop / max) * 100)));
      prog.style.width = pct + "%";
    }
    window.addEventListener("scroll", updateProg, { passive: true });
    window.addEventListener("resize", updateProg, { passive: true });
    if (typeof ResizeObserver === "function" && document.body) {
      new ResizeObserver(updateProg).observe(document.body);
    }
    updateProg();

    try {
      var res = await fetch("/data/index-shell.json");
      if (!res.ok) return;
      var shell = await res.json();
      var lessons = Array.isArray(shell && shell.lessons) ? shell.lessons : [];
      var exams = (shell && shell.coverage && Array.isArray(shell.coverage.exams)) ? shell.coverage.exams : [];
      if (lessons.length === 0) return;

      var targetExamId = "sslc-prelims-ldc";
      try {
        var st = JSON.parse(localStorage.getItem(STUDY_KEY) || "{}");
        if (st && st.profile && st.profile.exam_id) targetExamId = st.profile.exam_id;
      } catch (_) {}

      var examObj = null;
      for (var i = 0; i < exams.length; i++) {
        if (exams[i] && exams[i].exam_id === targetExamId) {
          examObj = exams[i];
          break;
        }
      }
      var modList = examObj && Array.isArray(examObj.referenced_module_ids)
        ? examObj.referenced_module_ids
        : (examObj && Array.isArray(examObj.module_ids) ? examObj.module_ids : []);
      var modSet = new Set(modList);
      var pool = lessons.filter(function (l) {
        return modSet.size === 0 || modSet.has(l.module_id);
      });
      if (pool.length === 0) pool = lessons;

      var idx = pool.findIndex(function (l) { return l.lesson_id === currentLessonId; });
      var nextLesson = idx >= 0 ? pool[(idx + 1) % pool.length] : pool[0];
      if (!nextLesson) return;

      var main = document.querySelector("main");
      if (!main || document.getElementById("kpsc-next-lesson-card")) return;

      var card = document.createElement("section");
      card.id = "kpsc-next-lesson-card";
      card.className = "card no-print";
      card.style.cssText = "border-left:5px solid var(--accent);margin-top:1rem;";
      card.innerHTML =
        '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.6rem;">' +
        '<div><span class="badge badge-accent">Seamless Study Flow</span>' +
        '<h3 style="margin:0.3rem 0 0.15rem;font-size:1.02rem;">Next in Your Exam Syllabus</h3>' +
        '<div style="font-size:0.9rem;color:var(--muted);"></div></div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;">' +
        '<a class="btn btn-primary" href="/lessons/' + nextLesson.lesson_id + '/">Next Lesson →</a>' +
        '<a class="btn" href="/mistakes/">Mistake Vault</a>' +
        "</div></div>";
      var subDiv = card.querySelector("div > div > div");
      if (subDiv) {
        subDiv.textContent = nextLesson.title.en + (nextLesson.title.ml ? " · " + nextLesson.title.ml : "");
      }
      main.appendChild(card);
    } catch (_) {}
  }

  applyPrefs();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      if (isNativeShell()) mountApkChrome();
      else mountWebDisplayButton();
      void mountSeamlessLessonFlow();
    });
  } else {
    if (isNativeShell()) mountApkChrome();
    else mountWebDisplayButton();
    void mountSeamlessLessonFlow();
  }
})();
