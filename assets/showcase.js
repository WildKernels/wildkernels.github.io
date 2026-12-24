/* Wild Kernels — shared behaviour. No frameworks, no trackers. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  var fmt = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ","); };
  var size = function (mb) { return mb >= 1 ? mb.toFixed(1) + " MB" : Math.round(mb * 1024) + " KB"; };
  var K = window.WK_STATS || {};

  /* ---------- live numbers (stats.js) ---------- */
  var statsReady = false;
  function fillStats() {
    if (!window.WK_STATS) return;
    K = window.WK_STATS;
    $$("[data-stat]").forEach(function (el) {
      var v = K[el.dataset.stat];
      if (v === undefined) return;
      el.textContent = (el.dataset.stat === "tag" || el.dataset.stat === "date_text") ? v : fmt(v);
    });
    $$("[data-kline]").forEach(function (tile) {
      var n = K.line_counts && K.line_counts[tile.dataset.kline];
      var slot = $("[data-line]", tile);
      if (n !== undefined && slot) slot.textContent = fmt(n);
    });
    renderTiles();
    renderRepoMeta();
    statsReady = true;
  }

  /* home page: one line per kernel tree with its latest release */
  function renderRepoMeta() {
    var host = $("#repo-meta");
    var list = window.WK_STATS && window.WK_STATS.repos;
    if (!host || !list || !list.length) return;
    host.innerHTML = list.map(function (r) {
      return '<div class="rm-row">' +
        '<span class="rm-name">' + esc(r.name) + '</span>' +
        '<a class="rm-tag" href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.tag) + '</a>' +
        '<span class="rm-date">' + esc(r.date_text) + '</span>' +
        '<span class="rm-count">' + fmt(r.images) + ' images</span>' +
        '</div>';
    }).join('');
  }

  function renderTiles() {
    var host = $("#vers");
    if (!host) return;
    var K2 = window.WK_STATS;
    if (!K2) return;
    var order = K2.line_order || Object.keys(K2.line_counts || {});
    host.innerHTML = order.map(function (line) {
      var targets = (K2.line_targets && K2.line_targets[line]) || [];
      var android = targets.length
        ? "Android " + targets.map(function (a) { return a.replace("android", ""); }).join(" · ")
        : "";
      var n = (K2.line_counts && K2.line_counts[line]) || 0;
      return '<a class="ver" data-kline="' + line + '" href="builds.html#line=' + encodeURIComponent(line) + '">' +
        '<div class="n">' + line + '</div>' +
        '<div class="t">' + android + '</div>' +
        '<div class="c">' + fmt(n) + " builds →</div></a>";
    }).join("");
  }

  fillStats();
  document.addEventListener("DOMContentLoaded", fillStats);
  document.addEventListener("wk:stats", function () { fillStats(); });

  /* ---------- build browser ---------- */
  var grid = $("#bgrid");
  if (grid && !(window.WK && window.WK.repos)) {
    // data.js did not load: say so instead of leaving an em dash and an empty grid
    var errCount = $("#count");
    if (errCount) errCount.textContent = "build list unavailable";
    grid.innerHTML = '<p class="load-error">The build list could not load. Reload the page, or browse the releases on <a href="https://github.com/WildKernels">github.com/WildKernels</a>.</p>';
  }
  if (grid && window.WK && window.WK.repos) {
    var D = window.WK;

    var LABELS = {
      all: { f1: "Kernel Version", root: "Root flavor" },
      gki: { f1: "Kernel Version", root: "Root flavor" },
      oneplus: { f1: "Device", root: "Root" },
      samsung: { f1: "Device model", root: "" },
      sultan: { f1: "Device", root: "Build" }
    };
    var state = { repo: "all", f1: "", root: "", q: "", limit: 24, sort: "dl" };
    var el = {
      tabs: $("#repo-tabs"), f1: $("#f1"), root: $("#froot"), q: $("#q"),
      count: $("#count"), release: $("#release-meta"), more: $("#more"), empty: $("#empty"),
      l1: $("#l1"), sort: $("#sort"), clear: $("#clear")
    };

    // only flashable kernel images are listed and counted — manager APKs and
    // the NoMount metamodule ship in the same release but are not kernels
    var isImage = function (a) {
      return a.kind === "kernel" || /anykernel3\.zip$/i.test(a.name || "");
    };
    var assets = function () {
      var out;
      if (state.repo === "all") {
        out = [];
        Object.keys(D.repos).forEach(function (k) { out = out.concat(D.repos[k].assets || []); });
      } else {
        out = D.repos[state.repo].assets || [];
      }
      return out.filter(isImage);
    };
    // kernel tabs: one entry per line + Android target, e.g. "5.10-android12";
    // device tabs: the device name
    var f1v = function (a) {
      if (a.line) return a.line + (a.android ? "-" + a.android : "");
      return a.device || "";
    };

    function uniq(list) {
      var seen = {}, out = [];
      list.forEach(function (v) {
        if (v && !seen[v]) { seen[v] = 1; out.push(v); }
      });
      return out.sort(function (a, b) {
        if (/^[\d.]+$/.test(a) && /^[\d.]+$/.test(b)) {
          var pa = a.split(".").map(Number), pb = b.split(".").map(Number);
          return pa[0] - pb[0] || pa[1] - pb[1];
        }
        return a.localeCompare(b, undefined, { numeric: true });
      });
    }

    function fillSelect(sel, values, current, allLabel, label) {
      sel.innerHTML = '<option value="">' + (allLabel || "All") + "</option>" + values.map(function (v) {
        var text = label ? label(v) : v;
        return '<option value="' + esc(v) + '"' + (v === current ? " selected" : "") + ">" + esc(text) + "</option>";
      }).join("");
      sel.disabled = !values.length;
    }

    function sync() {
      var L = LABELS[state.repo];
      el.l1.textContent = L.f1;
      var f1vals = uniq(assets().map(f1v));
      if (L.f1 === "Kernel Version") {
        // line + Android target pairs, e.g. 5.10-android12 / 6.18-android17
        f1vals = f1vals.filter(function (v) { return /^\d+\.\d+-android\d+$/.test(v); });
        if (state.f1 && f1vals.indexOf(state.f1) < 0) {
          f1vals.push(state.f1);
          f1vals.sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
        }
      }
      fillSelect(el.f1, f1vals, state.f1, "All", L.f1 === "Kernel Version"
        ? function (v) { return /-android/.test(v) ? v : v + " (all targets)"; }
        : null);
      if (L.root) {
        el.root.parentElement.hidden = false;
        var rootVals = uniq(assets().map(function (a) { return a.root; }));
        if (L.root === "Root flavor") {
          // the three root flavours we ship, in a fixed order
          var flavours = ["KernelSU", "KernelSU-Next", "BakaSU"];
          rootVals = flavours.filter(function (f) { return rootVals.indexOf(f) >= 0; });
          if (state.root && rootVals.indexOf(state.root) < 0) rootVals.push(state.root);
        }
        fillSelect(el.root, rootVals, state.root);
      } else {
        el.root.parentElement.hidden = true;
      }
      if (state.repo === "all") {
        var totalStars = Object.keys(D.repos).reduce(function (s, k) { return s + (D.repos[k].stars || 0); }, 0);
        el.release.innerHTML = "All repos · ★ " + fmt(totalStars) + " stars";
      } else {
        var repo = D.repos[state.repo];
        el.release.innerHTML = "latest <a href=\"" + esc(repo.url) + "\" target=\"_blank\" rel=\"noopener\">" +
          esc(repo.tag) + "</a> · published " + esc(repo.published) + " · ★ " + fmt(repo.stars) + " stars";
      }
    }

    function fillTabCounts() {
      $$(".tab", el.tabs).forEach(function (t) {
        var repo = t.dataset.repo;
        var n = repo === "all"
          ? Object.keys(D.repos).reduce(function (s, k) { return s + (D.repos[k].assets || []).filter(isImage).length; }, 0)
          : ((D.repos[repo] && D.repos[repo].assets) || []).filter(isImage).length;
        var span = t.querySelector("span");
        if (span) span.textContent = fmt(n);
      });
    }

    // numeric key for 'newest version': uses the kernel version where there is
    // one (GKI, OnePlus), else the One UI / LOS version (Samsung); ties fall back
    // to the build number so Samsung 35306 sorts above 32761
    function verKey(a) {
      var v = a.version || a.oneui || a.los || "";
      var nums = String(v).match(/\d+/g);
      return nums ? nums.map(Number) : [0];
    }
    function cmpVer(x, y) {
      var n = Math.max(x.length, y.length);
      for (var i = 0; i < n; i++) {
        var d = (y[i] || 0) - (x[i] || 0);
        if (d) return d;
      }
      return 0;
    }

    function rows() {
      var q = state.q.trim().toLowerCase();
      var out = assets().filter(function (a) {
        if (state.f1) {
          var v = f1v(a);
          var hit = v === state.f1;
          /* older deep links (#line=5.10) still select a whole line */
          if (!hit && state.f1.indexOf("-android") < 0 && a.line === state.f1) hit = true;
          if (!hit) return false;
        }
        if (state.root && a.root !== state.root) return false;
        if (q && a.name.toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
      if (state.sort === "name") out.sort(function (a, b) { return a.name.localeCompare(b.name); });
      else if (state.sort === "new") out.sort(function (a, b) {
        // newest release first, then highest kernel/One UI version, then the
        // manager build number, then the file name — one ordering that works on
        // every repo tab and on All
        var d = String(b.at || "").localeCompare(String(a.at || ""));
        if (d) return d;
        d = cmpVer(verKey(a), verKey(b));
        if (d) return d;
        d = (Number(b.build) || 0) - (Number(a.build) || 0);
        if (d) return d;
        return a.name.localeCompare(b.name);
      });
      else out.sort(function (a, b) { return b.dl - a.dl || a.name.localeCompare(b.name); });
      return out;
    }

    function mark(name) {
      var q = state.q.trim();
      if (!q) return esc(name);
      var i = name.toLowerCase().indexOf(q.toLowerCase());
      if (i < 0) return esc(name);
      return esc(name.slice(0, i)) + "<mark>" + esc(name.slice(i, i + q.length)) + "</mark>" + esc(name.slice(i + q.length));
    }

    function render() {
      var all = rows();
      el.count.innerHTML = "<b>" + fmt(all.length) + "</b> " + (all.length === 1 ? "file" : "files") +
        (all.length !== assets().length ? " of " + fmt(assets().length) : "");
      el.empty.hidden = all.length > 0;
      if (el.clear) el.clear.hidden = !(state.f1 || state.root || state.q);

      grid.innerHTML = all.slice(0, state.limit).map(function (a) {
        var meta = [];
        if (a.version && !a.no_meta) meta.push('<span class="v">' + esc(a.version) + "</span>");
        if (a.android) meta.push("<span>" + esc(a.android) + "</span>");
        if (a.oneui) meta.push("<span>One UI: " + esc(a.oneui) + "</span>");
        if (a.los) meta.push("<span>LOS: " + esc(a.los) + "</span>");
        if (a.device && !a.no_meta) meta.push("<span>" + (a.oneui || a.los ? "Model: " : "") + esc(a.device) + "</span>");
        if (a.channel) meta.push("<span>" + esc(a.channel) + "</span>");
        if (a.susfs) meta.push("<span>" + esc(a.susfs) + "</span>");
        if (a.kind === "manager") meta.push("<span>" + (a.spoofed ? "spoofed" : "normal") + " · " + esc(a.abi || "") + "</span>");
        if (a.kind === "module") meta.push("<span>meta module</span>");
        if (!a.no_meta) meta.push('<span class="r">' + esc(a.root || a.kind) + "</span>");
        meta.push('<span class="s">' + size(a.size) + " · " + fmt(a.dl) + " ↓</span>");
        return '<article class="bitem">' +
          '<span class="fname">' + mark(a.name) + "</span>" +
          '<a class="get" href="' + esc(a.url) + '" aria-label="Download ' + esc(a.name) + '">download ↓</a>' +
          '<span class="fmeta">' + meta.join("") + "</span></article>";
      }).join("");

      el.more.hidden = all.length <= state.limit;
      if (!el.more.hidden) {
        $("button", el.more).textContent = "load " + Math.min(24, all.length - state.limit) + " more of " + fmt(all.length);
      }
    }

    $$(".tab", el.tabs).forEach(function (t) {
      t.addEventListener("click", function () {
        state.repo = t.dataset.repo;
        state.f1 = state.root = state.q = "";
        state.limit = 24;
        el.q.value = "";
        $$(".tab", el.tabs).forEach(function (x) {
          x.setAttribute("aria-pressed", String(x === t));
        });
        sync(); fillTabCounts(); render(); writeHash();
      });
    });

    [el.f1, el.root].forEach(function (sel) {
      sel.addEventListener("change", function () {
        state[sel.id === "f1" ? "f1" : "root"] = sel.value;
        state.limit = 24; render(); writeHash();
      });
    });
    el.q.addEventListener("input", function () { state.q = el.q.value; state.limit = 24; render(); writeHash(); });
    el.sort.addEventListener("change", function () { state.sort = el.sort.value; render(); writeHash(); });
    if (el.clear) el.clear.addEventListener("click", function () {
      state.f1 = state.root = state.q = "";
      el.q.value = ""; state.limit = 24; sync(); render(); writeHash();
    });
    $("button", el.more).addEventListener("click", function () { state.limit += 24; render(); });

    // deep links: builds.html#line=6.1&android=android14&root=KernelSU&q=&sort=
    function applyHash() {
      var h = new URLSearchParams(location.hash.replace(/^#/, ""));
      var repo = h.get("repo") || "all";
      state.repo = D.repos[repo] ? repo : "all";
      var _line = h.get("line") || "", _android = h.get("android") || "";
      state.f1 = _line && _android ? _line + "-" + _android : _line;
      state.root = h.get("root") || "";
      state.q = h.get("q") || "";
      state.sort = h.get("sort") || "dl";
      el.q.value = state.q;
      el.sort.value = state.sort;
      state.limit = 24;
      $$(".tab", el.tabs).forEach(function (x) {
        x.setAttribute("aria-pressed", String(x.dataset.repo === state.repo));
      });
      sync(); fillTabCounts(); render();
    }
    // keep the view in the URL so reload, back and shared links work
    function writeHash() {
      var p = new URLSearchParams();
      if (state.repo !== "all") p.set("repo", state.repo);
      if (state.f1) {
        var i = state.f1.indexOf("-android");
        if (i > 0) { p.set("line", state.f1.slice(0, i)); p.set("android", state.f1.slice(i + 1)); }
        else p.set("line", state.f1);
      }
      if (state.root) p.set("root", state.root);
      if (state.q.trim()) p.set("q", state.q.trim());
      if (state.sort !== "dl") p.set("sort", state.sort);
      var qs = p.toString();
      history.replaceState(null, "", location.pathname + location.search + (qs ? "#" + qs : ""));
    }
    applyHash();
    window.addEventListener("hashchange", applyHash);
    sync(); fillTabCounts(); render();
  }

  /* ---------- docs: TOC highlight ---------- */
  var toc = $$(".toc a[href^='#']");
  if (toc.length) {
    var heads = toc.map(function (a) { return document.getElementById(a.getAttribute("href").slice(1)); });
    var pin = null; /* clicked / deep-linked entry wins until the reader scrolls */
    var setOn = function (id) {
      toc.forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + id); });
    };
    var spy = function () {
      if (pin) { setOn(pin); return; }
      var line = window.pageYOffset + 140; /* just under the sticky header */
      var idx = -1;
      for (var i = 0; i < heads.length; i++) {
        if (heads[i] && heads[i].getBoundingClientRect().top + window.pageYOffset <= line) idx = i;
      }
      /* short page, tall window: the last section cannot reach the line,
         so at the bottom of the page the last entry is the active one */
      if (window.innerHeight + window.pageYOffset >= document.documentElement.scrollHeight - 4) {
        idx = heads.length - 1;
      }
      if (idx < 0) idx = 0;
      setOn(heads[idx] ? heads[idx].id : "");
    };
    var pending = false;
    window.addEventListener("scroll", function () {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () { spy(); pending = false; });
    }, { passive: true });
    window.addEventListener("resize", spy);
    ["wheel", "touchstart", "keydown", "pointerdown"].forEach(function (ev) {
      window.addEventListener(ev, function () { pin = null; }, { passive: true });
    });
    toc.forEach(function (a) {
      a.addEventListener("click", function () {
        pin = a.getAttribute("href").slice(1);
        setOn(pin);
      });
    });
    window.addEventListener("hashchange", function () {
      var id = location.hash.slice(1);
      if (id) { pin = id; setOn(id); } else { pin = null; spy(); }
    });
    if (location.hash.length > 1) pin = location.hash.slice(1);
    spy();
  }

  /* ---------- copy buttons on code blocks (docs + help) ---------- */
  $$("pre").forEach(function (pre) {
    if (pre.closest(".lookup")) return; // the home lookup card shows example output, nothing to copy
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pre-copy";
    btn.textContent = "copy";
    btn.setAttribute("aria-label", "Copy code");
    pre.classList.add("has-copy");
    pre.appendChild(btn);
    btn.addEventListener("click", function () {
      var code = pre.querySelector("code") || pre;
      navigator.clipboard.writeText(code.innerText).then(function () {
        btn.textContent = "copied";
        setTimeout(function () { btn.textContent = "copy"; }, 1400);
      });
    });
  });
})();
