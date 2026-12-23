(function () {
  "use strict";
  var root = document.documentElement;
  root.classList.add("js");

  /* ---------------- Theme toggle ---------------- */
  var THEME_KEY = "zz-theme";
  function storedTheme() { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } }
  function storeTheme(v) { try { localStorage.setItem(THEME_KEY, v); } catch (e) { /* private mode */ } }
  function isDark() {
    var t = root.getAttribute("data-theme");
    if (t) return t === "dark";
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  var saved = storedTheme();
  if (saved === "light" || saved === "dark") root.setAttribute("data-theme", saved);
  var toggle = document.getElementById("theme-toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var next = isDark() ? "light" : "dark";
      root.setAttribute("data-theme", next);
      storeTheme(next);
    });
  }

  /* ---------------- Tabs (hash routing: #about, #research, ...) ---------------- */
  var tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
  var panels = Array.prototype.slice.call(document.querySelectorAll(".panel"));
  var names = panels.map(function (p) { return p.getAttribute("data-name"); });
  var BASE_TITLE = document.title;   // full title from <title>, used on the default tab

  function show(name, focus) {
    if (names.indexOf(name) === -1) name = names[0];
    panels.forEach(function (p) { p.classList.toggle("active", p.getAttribute("data-name") === name); });
    tabs.forEach(function (t) {
      var on = t.getAttribute("data-tab") === name;
      t.setAttribute("aria-selected", on ? "true" : "false");
      t.tabIndex = on ? 0 : -1;
      if (on && t.scrollIntoView && focus !== "none") t.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
    document.title = name === names[0] ? BASE_TITLE : cap(name) + " · Zidan Zhang";
    if (name === "code") loadRepoStats();
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function current() { return (location.hash || "").replace("#", "") || names[0]; }

  function go(name) {
    if (history.pushState) history.pushState(null, "", "#" + name); else location.hash = name;
    show(name);
    // If the reader has scrolled past the header, bring the new tab's top into view.
    var header = document.querySelector(".site-header");
    var top = header ? header.offsetHeight : 0;
    if (window.scrollY > top) window.scrollTo({ top: top, behavior: "smooth" });
  }

  tabs.forEach(function (t, i) {
    t.addEventListener("click", function (e) {
      e.preventDefault();
      go(t.getAttribute("data-tab"));
    });
    t.addEventListener("keydown", function (e) {
      var d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      var n = tabs[(i + d + tabs.length) % tabs.length];
      n.focus(); n.click();
    });
  });
  // In-page links such as <a href="#code"> switch tabs too.
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[data-goto]');
    if (!a) return;
    e.preventDefault();
    go(a.getAttribute("data-goto"));
  });
  window.addEventListener("popstate", function () { show(current(), "none"); });
  window.addEventListener("hashchange", function () { show(current(), "none"); });

  /* ---------------- Publications ---------------- */
  var PUBS = (window.SITE_PUBLICATIONS || []).map(function (p, i) { p._i = i; return p; });
  var listEl = document.getElementById("pub-list");
  var searchEl = document.getElementById("pub-search");
  var countEl = document.getElementById("pub-count");
  var filter = "all";

  function setCounts() {
    var nFirst = PUBS.filter(function (p) { return p.first; }).length;
    document.querySelectorAll("[data-count]").forEach(function (el) {
      var k = el.getAttribute("data-count");
      el.textContent = k === "first" ? nFirst : k === "co" ? PUBS.length - nFirst : PUBS.length;
    });
  }

  function strip(html) { var d = document.createElement("div"); d.innerHTML = html; return d.textContent || ""; }
  function esc(s) { return s.replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function highlight(html, q) {
    if (!q) return html;
    var re = new RegExp("(" + q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "gi");
    // only touch text between tags
    return html.replace(/(^|>)([^<]+)(?=<|$)/g, function (m, a, text) { return a + text.replace(re, "<mark>$1</mark>"); });
  }

  // latest = true for the About tab's "Latest publications": adds the introduction and drops the
  // authorship tags (the author list already shows the first author).
  function pubItem(p, q, latest) {
    var badges = "";
    if (!latest) {
      if (p.preprint) badges += '<span class="badge alt">Preprint</span>';
      if (p.coFirst) badges += '<span class="badge">Co-first</span>';
      else if (p.leadAuthor) badges += '<span class="badge">First author</span>';
      if (p.corresponding) badges += '<span class="badge">Corresponding</span>';
    }
    return '<li class="pub">' +
      '<div class="title">' + (p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + highlight(p.title, q) + "</a>"
                                     : highlight(p.title, q)) + badges + "</div>" +
      '<div class="authors">' + highlight(p.authors, q) + "</div>" +
      '<div class="venue"><i>' + highlight(p.journal, q) + "</i>, " + p.year + (p.details ? ", " + p.details : "") +
      (p.citedBy ? ' <a class="cites" href="' + esc(p.citedByUrl || p.url) + '" target="_blank" rel="noopener">Cited by ' + p.citedBy + "</a>" : "") +
      "</div>" +
      (latest && p.summary ? '<p class="pub-summary">' + p.summary + "</p>" : "") +
      "</li>";
  }

  // About tab: the two newest first-author (or co-first) papers, preprints left out, with their introductions.
  function renderLatest() {
    var el = document.getElementById("latest-pubs");
    if (!el) return;
    var latest = PUBS.filter(function (p) { return !p.preprint && (p.leadAuthor || p.coFirst); })
      .sort(function (a, b) { return (b.year - a.year) || (a._i - b._i); })
      .slice(0, 2);
    el.innerHTML = latest.map(function (p) { return pubItem(p, "", true); }).join("");
    if (!latest.length) el.parentNode.hidden = true;
  }

  function renderPubs() {
    if (!listEl) return;
    var q = (searchEl && searchEl.value || "").trim();
    var ql = q.toLowerCase();
    var items = PUBS.filter(function (p) {
      if (filter === "first" && !p.first) return false;
      if (filter === "co" && p.first) return false;
      if (!ql) return true;
      if (p._hay === undefined) p._hay = strip(p.title + " " + p.authors + " " + p.journal + " " + p.year).toLowerCase();
      return p._hay.indexOf(ql) !== -1;
    });
    var byCites = sortSel && sortSel.value === "cited";
    items.sort(byCites
      ? function (a, b) { return (b.citedBy || 0) - (a.citedBy || 0) || (b.year - a.year) || (a._i - b._i); }
      : function (a, b) { return (b.year - a.year) || (a._i - b._i); });

    if (countEl) countEl.textContent = items.length === PUBS.length
      ? PUBS.length + " publications"
      : "Showing " + items.length + " of " + PUBS.length;

    if (!items.length) { listEl.innerHTML = '<p class="empty">No publications match “' + esc(q) + '”.</p>'; return; }

    var html = "", year = null;
    if (byCites) html += '<section class="year-group flat"><ol class="pub-list">';
    items.forEach(function (p) {
      if (!byCites && p.year !== year) {
        if (year !== null) html += "</ol></section>";
        year = p.year;
        html += '<section class="year-group"><div class="year-label">' + year + '</div><ol class="pub-list">';
      }
      html += pubItem(p, q);
    });
    html += "</ol></section>";
    listEl.innerHTML = html;
  }

  var sortSel = document.getElementById("pub-sort");
  if (sortSel) sortSel.addEventListener("change", renderPubs);
  if (searchEl) {
    var t;
    searchEl.addEventListener("input", function () { clearTimeout(t); t = setTimeout(renderPubs, 80); });
  }
  document.querySelectorAll(".segmented button").forEach(function (b) {
    b.addEventListener("click", function () {
      filter = b.getAttribute("data-filter");
      document.querySelectorAll(".segmented button").forEach(function (x) {
        x.setAttribute("aria-pressed", x === b ? "true" : "false");
      });
      renderPubs();
    });
  });

  /* ---------------- Code tab: live star counts (optional) ---------------- */
  var statsLoaded = false;
  function loadRepoStats() {
    if (statsLoaded || !window.fetch) return;
    statsLoaded = true;
    var cards = document.querySelectorAll("[data-repo]");
    var byRepo = {};
    cards.forEach(function (c) { byRepo[c.getAttribute("data-repo").toLowerCase()] = c; });
    var owners = {};
    Object.keys(byRepo).forEach(function (full) { owners[full.split("/")[0]] = true; });
    Object.keys(owners).forEach(function (owner) {
      // /users/{name}/repos works for both personal accounts and organizations.
      fetch("https://api.github.com/users/" + owner + "/repos?per_page=100")
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (repos) {
          (repos || []).forEach(function (r) {
            var card = byRepo[(r.full_name || "").toLowerCase()];
            if (!card) return;
            var s = card.querySelector(".stars");
            if (s && r.stargazers_count) s.textContent = "★ " + r.stargazers_count;
            var u = card.querySelector(".updated");
            if (u && r.pushed_at) u.textContent = "Updated " + new Date(r.pushed_at).toLocaleDateString(undefined, { year: "numeric", month: "short" });
          });
        })
        .catch(function () { /* offline or rate-limited: cards still work */ });
    });
  }

  /* ---------------- Figure lightbox ---------------- */
  var dlg = document.getElementById("lightbox");
  document.addEventListener("click", function (e) {
    var f = e.target.closest && e.target.closest(".figure-frame");
    if (!f || !dlg || !dlg.showModal) return;
    var img = f.querySelector("img");
    dlg.querySelector("img").src = img.currentSrc || img.src;
    dlg.querySelector("img").alt = img.alt;
    dlg.querySelector("p").textContent = img.alt;
    dlg.showModal();
  });
  if (dlg) {
    dlg.addEventListener("click", function (e) { if (e.target === dlg || e.target.tagName === "BUTTON") dlg.close(); });
  }

  /* ---------------- Email (assembled here to keep it away from scrapers) ---------------- */
  document.querySelectorAll("[data-email]").forEach(function (el) {
    var parts = el.getAttribute("data-email").split("|");
    var addr = parts[0] + "@" + parts[1];
    if (el.tagName === "A") el.href = "mailto:" + addr;
    var label = el.querySelector(".email-text");
    if (label) label.textContent = addr;
  });

  /* ---------------- Contact form (answers go to a Google Form) ----------------
     data-gform    = the form's ".../formResponse" URL
     data-gfields  = JSON map from our field names to Google's "entry.NNN" ids     */
  var cform = document.getElementById("contact-form");
  if (cform) {
    var gformUrl = (cform.getAttribute("data-gform") || "").trim();
    var gfields = {};
    try { gfields = JSON.parse(cform.getAttribute("data-gfields") || "{}"); } catch (e) { gfields = {}; }
    var card = cform.parentNode;
    var done = card.querySelector(".form-done");
    var statusEl = cform.querySelector(".form-status");
    var submitBtn = cform.querySelector(".submit");
    var openedAt = Date.now();
    var mailEl = document.querySelector("[data-email]");
    var myEmail = mailEl ? mailEl.getAttribute("data-email").replace("|", "@") : "";
    var MESSAGES = {
      name: { valueMissing: "Please enter your name." },
      email: { valueMissing: "Please enter your email address.", typeMismatch: "Please enter a valid email address." },
      message: { valueMissing: "Please write a short message.", tooShort: "Please write at least 10 characters." }
    };

    function fieldError(input, msg) {
      var holder = input.parentNode;
      var err = holder.querySelector(".field-error");
      if (!msg) {
        input.removeAttribute("aria-invalid");
        if (err) err.remove();
        return;
      }
      if (!err) {
        err = document.createElement("span");
        err.className = "field-error";
        err.id = input.id + "-error";
        holder.appendChild(err);
      }
      err.textContent = msg;
      input.setAttribute("aria-invalid", "true");
      input.setAttribute("aria-describedby", err.id);
    }
    function validate() {
      var first = null;
      Object.keys(MESSAGES).forEach(function (name) {
        var input = cform.elements[name];
        input.value = input.value.replace(/^\s+|\s+$/g, "") === "" ? "" : input.value;
        var v = input.validity, msg = "";
        if (!v.valid) {
          for (var k in MESSAGES[name]) if (v[k]) { msg = MESSAGES[name][k]; break; }
          msg = msg || input.validationMessage;
        }
        fieldError(input, msg);
        if (msg && !first) first = input;
      });
      return first;
    }
    function setStatus(html, isError) {
      statusEl.innerHTML = html;
      statusEl.className = "form-status" + (isError ? " error" : "");
    }
    function fallback() {
      return myEmail ? ' You can also email me directly at <a href="mailto:' + myEmail + '">' + myEmail + "</a>." : "";
    }
    function showDone(name, email) {
      card.querySelector(".done-name").textContent = name ? ", " + name.split(" ")[0] : "";
      card.querySelector(".done-email").textContent = email;
      cform.hidden = true;
      done.hidden = false;
      done.querySelector("button").focus();
    }

    cform.addEventListener("input", function (e) {
      if (e.target.getAttribute("aria-invalid") === "true" && e.target.validity.valid) fieldError(e.target, "");
    });
    document.getElementById("cf-again").addEventListener("click", function () {
      cform.reset();
      setStatus("");
      done.hidden = true;
      cform.hidden = false;
      openedAt = Date.now();
      cform.elements.name.focus();
    });

    cform.addEventListener("submit", function (e) {
      e.preventDefault();
      setStatus("");
      var bad = validate();
      if (bad) { bad.focus(); return; }

      var f = cform.elements;
      var name = f.name.value.trim(), email = f.email.value.trim();
      // Bots tick the hidden box or submit instantly; pretend success and send nothing.
      if (f.botcheck.checked || Date.now() - openedAt < 3000) { showDone(name, email); return; }
      if (!gformUrl || !gfields.name) {
        setStatus("The contact form is not connected yet." + fallback(), true);
        return;
      }

      var values = {
        name: name,
        email: email,
        topic: f.topic.value,
        message: f.message.value.trim()
      };
      var body = new URLSearchParams();
      Object.keys(gfields).forEach(function (k) {
        if (values[k]) body.append(gfields[k], values[k]);
      });

      submitBtn.disabled = true;
      submitBtn.textContent = "Sending…";
      // Google Forms does not allow reading the reply from another site ("no-cors"),
      // so a completed request counts as sent; only a network failure is an error.
      fetch(gformUrl, { method: "POST", mode: "no-cors", body: body })
        .then(function () { showDone(name, email); cform.reset(); })
        .catch(function () {
          setStatus("Sorry, your message could not be sent. Please check your connection and try again." + fallback(), true);
        })
        .then(function () {
          submitBtn.disabled = false;
          submitBtn.textContent = "Send message";
        });
    });
  }

  /* ---------------- Scholar metrics on the About tab ---------------- */
  var SCHOLAR = window.SITE_SCHOLAR;
  if (SCHOLAR) {
    document.querySelectorAll("[data-scholar]").forEach(function (el) {
      var k = el.getAttribute("data-scholar");
      if (k === "fetched") {
        var d = new Date(SCHOLAR.fetched + "T12:00:00");
        if (!isNaN(d)) el.textContent = d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
      } else if (SCHOLAR[k] != null) {
        el.textContent = Number(SCHOLAR[k]).toLocaleString("en-US");
      }
    });
  }

  /* ---------------- Boot ---------------- */
  setCounts();
  renderLatest();
  renderPubs();
  show(current(), "none");
  var yr = document.getElementById("year");
  if (yr) yr.textContent = new Date().getFullYear();
})();
