// Footer year
document.getElementById("year").textContent = new Date().getFullYear();

// ---------- Tabs ----------
// Only the main year tabs; sub-tabs inside a panel are handled separately below
const tabs = Array.from(document.querySelectorAll('.tabs [role="tab"]'));
const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls")));

function selectTab(tab, { focus = false, updateHash = true } = {}) {
  tabs.forEach((t, i) => {
    const on = t === tab;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    panels[i].hidden = !on;
  });
  if (focus) tab.focus();
  tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  if (updateHash) history.replaceState(null, "", "#" + tab.getAttribute("aria-controls"));
}

tabs.forEach((tab) => tab.addEventListener("click", () => selectTab(tab)));

// Arrow keys / Home / End move between tabs
document.querySelector('.tabs[role="tablist"]').addEventListener("keydown", (e) => {
  const i = tabs.indexOf(document.activeElement);
  if (i < 0) return;
  let next = null;
  if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
  else if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
  else if (e.key === "Home") next = tabs[0];
  else if (e.key === "End") next = tabs[tabs.length - 1];
  if (next) {
    e.preventDefault();
    selectTab(next, { focus: true });
  }
});

// ---------- Sub-tabs inside a panel (e.g. Main List / Additional List) ----------
function selectSubtab(subtab, { focus = false, updateHash = true } = {}) {
  const group = Array.from(subtab.parentElement.querySelectorAll('[role="tab"]'));
  group.forEach((t) => {
    const on = t === subtab;
    t.setAttribute("aria-selected", on);
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
  });
  if (focus) subtab.focus();
  if (updateHash) history.replaceState(null, "", "#" + subtab.getAttribute("aria-controls"));
}

document.querySelectorAll(".subtabs").forEach((list) => {
  const group = Array.from(list.querySelectorAll('[role="tab"]'));
  group.forEach((t) => t.addEventListener("click", () => selectSubtab(t)));
  list.addEventListener("keydown", (e) => {
    const i = group.indexOf(document.activeElement);
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (i < 0 || !step) return;
    e.preventDefault();
    selectSubtab(group[(i + step + group.length) % group.length], { focus: true });
  });
});

// Open the tab named in the URL (e.g. #summer-2027, or a sub-list like
// #summer-2027-additional), so every tab and list has its own link
function fromHash() {
  const id = location.hash.slice(1);
  const tab = tabs.find((t) => t.getAttribute("aria-controls") === id);
  if (tab) return selectTab(tab, { updateHash: false });

  const subtab = document.querySelector(`.subtabs [aria-controls="${CSS.escape(id)}"]`);
  if (subtab) {
    const panel = subtab.closest('[role="tabpanel"]');
    selectTab(tabs.find((t) => t.getAttribute("aria-controls") === panel.id), { updateHash: false });
    selectSubtab(subtab, { updateHash: false });
  }
}
window.addEventListener("hashchange", fromHash);
fromHash();

// =====================================================================
// Editable program tables
//
// Each `.programs[data-source]` block loads its rows from a JSON file in
// this repo. Anyone can view and filter. Editors click Edit, paste a
// GitHub token once, change cells, and Save — which commits the JSON file
// back to the repo through the GitHub API. GitHub Pages then republishes.
// =====================================================================

const GITHUB = { owner: "10anwita10", repo: "anwapp", branch: "main" };
const TOKEN_KEY = "anwapp-github-token";

const COLUMNS = [
  // Program cell holds two fields: name + description
  { key: "appsOpen", label: "Apps open" },
  { key: "appsClose", label: "Apps close" },
  { key: "dates", label: "Program dates" },
  { key: "cost", label: "Cost" },
  { key: "url", label: "Url" },
  { key: "location", label: "Location" },
];
const EMPTY_PROGRAM = { status: "", name: "", desc: "", appsOpen: "", appsClose: "", dates: "", cost: "", url: "", location: "" };

// Status column: same badges as the 9th grade activity cards
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6.5 12.5 3.5 3.5 7.5-8"/></svg>';
const CLOCK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 7v5l3 2"/></svg>';
const STATUSES = {
  "in-progress": { label: "In progress", className: "progress-badge", svg: CLOCK_SVG },
  completed: { label: "Completed", className: "done-badge", svg: CHECK_SVG },
};
// Url column: a short link showing the site's name; only http(s) addresses become links
function urlLink(url) {
  const text = (url || "").trim();
  if (!text) return document.createTextNode("");
  let parsed;
  try {
    parsed = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return document.createTextNode(text);
  }
  if (!/^https?:$/.test(parsed.protocol)) return document.createTextNode(text);
  return el("a", {
    href: parsed.href,
    target: "_blank",
    rel: "noopener",
    className: "url-link",
    title: parsed.href,
    textContent: `${parsed.hostname.replace(/^www\./, "")} ↗`,
  });
}

function statusBadge(status) {
  const st = STATUSES[status];
  if (!st) return document.createTextNode("");
  const badge = el("span", { className: `status-badge is-inline ${st.className}`, title: st.label, ariaLabel: st.label });
  badge.innerHTML = st.svg; // fixed icon markup from above, never from the data
  return badge;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// ---- Filter values, worked out from the text so editors never tag anything ----
function deriveTags(p) {
  const loc = (p.location || "").toLowerCase();
  const virtual = /virtual|online|hybrid/.test(loc);
  const residential = /\bresidential\b/.test(loc); // "nonresidential" doesn't match
  const inPerson = /in-person|in person|residential/.test(loc) || !virtual;
  const format = [inPerson && "in-person", virtual && "virtual", residential && "residential"].filter(Boolean);

  const costs = ((p.cost || "").match(/\d[\d,]*/g) || [])
    .map((n) => Number(n.replace(/,/g, "")))
    .filter((n) => n >= 100);

  const closeText = (p.appsClose || "").toLowerCase();
  let close = "";
  if (/until|rolling|filled/.test(closeText)) close = "rolling";
  else {
    const m = closeText.match(/jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/);
    if (m) close = m[0];
  }

  const host = /stanford/i.test(`${p.name} ${p.location}`) ? "stanford" : "other";
  return { format, costs, close, host };
}

function costMatches(costs, range) {
  if (!range) return true;
  if (range === "tbd") return costs.length === 0;
  const [lo, hi] = range.split("-").map((n) => (n === "" ? Infinity : Number(n)));
  return costs.some((c) => c >= lo && c <= hi);
}

// ---- Text <-> base64 that keeps characters like "–" intact ----
const toBase64 = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
};
const fromBase64 = (b64) =>
  new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

// ---- Token storage ----
const getToken = () => localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
function storeToken(token, remember) {
  (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
}
function forgetToken() {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
}

function askForToken() {
  const dialog = document.getElementById("token-dialog");
  const form = dialog.querySelector("form");
  form.reset();
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener(
      "close",
      () => {
        const token = form.token.value.trim();
        if (dialog.returnValue === "ok" && token) {
          storeToken(token, form.remember.checked);
          resolve(token);
        } else resolve(null);
      },
      { once: true }
    );
  });
}

async function github(path, token, options = {}) {
  const res = await fetch(`https://api.github.com/repos/${GITHUB.owner}/${GITHUB.repo}/${path}`, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, ok: res.ok, body };
}

function el(tag, { dataset, ...props } = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props);
  if (dataset) Object.assign(node.dataset, dataset);
  children.forEach((c) => node.append(c));
  return node;
}

// ---- One editable program table ----
function setupPrograms(block) {
  const source = block.dataset.source;
  const tbody = block.querySelector("tbody");
  const form = block.querySelector("form.filters");
  const countBadge = block.querySelector("[data-count]");
  const filterCount = form.querySelector(".filter-count");
  const resetBtn = form.querySelector(".filter-reset");
  const closeSelect = form.querySelector('select[name="close"]');
  const editBtn = block.querySelector('[data-action="edit"]');
  const editBar = block.querySelector(".edit-bar");
  const status = block.querySelector(".save-status");

  let programs = []; // what's published
  let draft = null; // copy being edited (null when not editing)
  let sha = null; // GitHub's version id of the file, to catch conflicting saves
  let dirty = false;

  function showStatus(message, kind = "info") {
    status.textContent = message;
    status.dataset.kind = kind;
    status.hidden = !message;
  }

  // -- Close-month filter options come from the data itself --
  function refreshCloseOptions() {
    const current = closeSelect.value;
    const found = new Set(programs.map((p) => deriveTags(p).close).filter(Boolean));
    const options = MONTHS.filter((m) => found.has(m)).map((m) => [m, MONTH_NAMES[MONTHS.indexOf(m)]]);
    if (found.has("rolling")) options.push(["rolling", "Until spots filled"]);
    closeSelect.replaceChildren(
      el("option", { value: "", textContent: "Any" }),
      ...options.map(([value, label]) => el("option", { value, textContent: label }))
    );
    closeSelect.value = options.some(([v]) => v === current) ? current : "";
  }

  // -- View mode --
  function renderView() {
    const f = Object.fromEntries(new FormData(form));
    const q = (f.q || "").trim().toLowerCase();
    const rows = [];

    programs.forEach((p) => {
      const t = deriveTags(p);
      const text = Object.values(p).join(" ").toLowerCase();
      const match =
        (!q || text.includes(q)) &&
        (!f.format || t.format.includes(f.format)) &&
        costMatches(t.costs, f.cost) &&
        (!f.close || t.close === f.close) &&
        (!f.host || t.host === f.host);
      if (!match) return;

      const programCell = el("td", { dataset: { label: "Program" } }, [el("strong", { textContent: p.name })]);
      if (p.desc) programCell.append(el("span", { className: "desc", textContent: p.desc }));
      rows.push(
        el("tr", {}, [
          el("td", { className: "status-cell", dataset: { label: "Status" } }, [statusBadge(p.status)]),
          programCell,
          ...COLUMNS.map((c) =>
            c.key === "url"
              ? el("td", { className: "url-cell", dataset: { label: c.label } }, [urlLink(p.url)])
              : el("td", { textContent: p[c.key] || "", dataset: { label: c.label } })
          ),
        ])
      );
    });

    if (rows.length === 0) {
      const msg = programs.length ? "No programs match these filters." : "No programs yet.";
      rows.push(el("tr", { className: "empty-row" }, [el("td", { colSpan: 8, textContent: msg })]));
    }
    tbody.replaceChildren(...rows);

    const filtering = q || f.format || f.cost || f.close || f.host;
    const shown = rows[0].classList.contains("empty-row") ? 0 : rows.length;
    filterCount.textContent = filtering ? `Showing ${shown} of ${programs.length}` : `Showing all ${programs.length}`;
    resetBtn.hidden = !filtering;
    countBadge.textContent = programs.length;
    // Keep the "Main List" sub-tab's count in step with the data
    const subpanel = block.closest(".subpanel");
    const subCount = subpanel && document.querySelector(`[aria-controls="${subpanel.id}"] [data-count]`);
    if (subCount) subCount.textContent = programs.length;
    form.querySelectorAll("select").forEach((s) => s.classList.toggle("active", s.value !== ""));
  }

  // -- Edit mode --
  function field(i, key, label, multiline = true) {
    const input = el(multiline ? "textarea" : "input", {
      className: "cell-input",
      value: draft[i][key] || "",
      rows: 1,
      ariaLabel: `${label}, row ${i + 1}`,
      placeholder: label,
    });
    input.dataset.index = i;
    input.dataset.key = key;
    return input;
  }

  function renderEdit() {
    const rows = draft.map((p, i) => {
      const remove = el("button", { type: "button", className: "row-remove", textContent: "Remove" });
      remove.dataset.remove = i;
      const status = el("select", { className: "cell-input status-select", ariaLabel: `Status, row ${i + 1}` }, [
        el("option", { value: "", textContent: "—" }),
        ...Object.entries(STATUSES).map(([value, st]) => el("option", { value, textContent: st.label })),
      ]);
      status.value = p.status || "";
      status.dataset.index = i;
      status.dataset.key = "status";
      return el("tr", { className: "editing-row" }, [
        el("td", { className: "status-cell", dataset: { label: "Status" } }, [status]),
        el("td", { dataset: { label: "Program" } }, [
          field(i, "name", "Program name", false),
          field(i, "desc", "Short description"),
          remove,
        ]),
        ...COLUMNS.map((c) => el("td", { dataset: { label: c.label } }, [field(i, c.key, c.label)])),
      ]);
    });
    // Last row: a full-width "+" button for adding another program
    const addBtn = el("button", { type: "button", className: "add-row-btn", textContent: "+ Add program" });
    addBtn.dataset.action = "add";
    rows.push(el("tr", { className: "add-row" }, [el("td", { colSpan: 8 }, [addBtn])]));
    tbody.replaceChildren(...rows);
    tbody.querySelectorAll("textarea").forEach(autoGrow);
    countBadge.textContent = draft.length;
  }

  function autoGrow(t) {
    t.style.height = "auto";
    t.style.height = t.scrollHeight + 2 + "px";
  }

  function setEditing(on) {
    block.classList.toggle("is-editing", on);
    editBar.hidden = !on;
    block.querySelector(".head-actions").hidden = on;
    form.hidden = on;
  }

  // Add a blank program at the bottom and put the cursor in its name box.
  // Works from view mode too: it switches to editing first.
  async function addRow() {
    if (!draft) {
      await startEditing();
      if (!draft) return; // sign-in cancelled or failed
    }
    draft.push({ ...EMPTY_PROGRAM });
    dirty = true;
    renderEdit();
    const rows = tbody.querySelectorAll("tr.editing-row");
    const name = rows[rows.length - 1].querySelector("input.cell-input");
    name.scrollIntoView({ block: "center", behavior: "smooth" });
    name.focus({ preventScroll: true });
  }

  tbody.addEventListener("input", (e) => {
    const t = e.target;
    if (!draft || !t.dataset.key) return;
    draft[t.dataset.index][t.dataset.key] = t.value;
    dirty = true;
    if (t.tagName === "TEXTAREA") autoGrow(t);
  });

  tbody.addEventListener("click", (e) => {
    const i = e.target.dataset.remove;
    if (i === undefined) return;
    const name = draft[i].name || "this program";
    if (!confirm(`Remove ${name}?`)) return;
    draft.splice(Number(i), 1);
    dirty = true;
    renderEdit();
  });

  async function startEditing() {
    let token = getToken() || (await askForToken());
    if (!token) return;

    editBtn.disabled = true;
    showStatus("Loading the latest version from GitHub…");
    const res = await github(`contents/${source}?ref=${GITHUB.branch}`, token);
    editBtn.disabled = false;

    if (res.status === 401) {
      forgetToken();
      return showStatus("That GitHub token didn't work (it may be wrong or expired). Click Edit to enter a new one.", "error");
    }
    if (res.ok) {
      programs = JSON.parse(fromBase64(res.body.content));
      sha = res.body.sha;
    } else if (res.status === 404) {
      sha = null; // file isn't on GitHub yet; the first save creates it
    } else {
      return showStatus(`Couldn't reach GitHub (error ${res.status}). Try again in a moment.`, "error");
    }

    draft = structuredClone(programs);
    dirty = false;
    setEditing(true);
    renderEdit();
    showStatus("");
  }

  function stopEditing() {
    draft = null;
    dirty = false;
    setEditing(false);
    refreshCloseOptions();
    renderView();
  }

  async function save() {
    const cleaned = draft
      .map((p) => Object.fromEntries(Object.keys(EMPTY_PROGRAM).map((k) => [k, (p[k] || "").trim()])))
      .filter((p) => Object.values(p).some(Boolean)); // drop fully blank rows
    if (cleaned.some((p) => !p.name)) {
      return showStatus("Every program needs a name before saving.", "error");
    }

    const token = getToken();
    if (!token) return showStatus("Your GitHub token is missing. Click Cancel, then Edit to sign in again.", "error");

    const saveBtn = block.querySelector('[data-action="save"]');
    saveBtn.disabled = true;
    showStatus("Saving to GitHub…");

    const res = await github(`contents/${source}`, token, {
      method: "PUT",
      body: JSON.stringify({
        message: `Update ${source.split("/").pop()} from the website`,
        content: toBase64(JSON.stringify(cleaned, null, 2) + "\n"),
        branch: GITHUB.branch,
        ...(sha ? { sha } : {}),
      }),
    });
    saveBtn.disabled = false;

    if (res.ok) {
      programs = cleaned;
      sha = res.body.content.sha;
      stopEditing();
      return showStatus("Saved. The live site will show the changes in about a minute.", "success");
    }
    if (res.status === 401) {
      forgetToken();
      return showStatus("GitHub rejected the token. Your edits are still here — click Forget token, then Save again to enter a new one.", "error");
    }
    if (res.status === 403 || res.status === 404) {
      return showStatus("This token can't write to the anwapp repository. Make sure it has Contents: Read and write access to anwapp.", "error");
    }
    if (res.status === 409 || res.status === 422) {
      return showStatus("Someone else saved changes after you started editing. Copy anything you need, click Cancel, then Edit again to get their version.", "error");
    }
    showStatus(`Save failed (error ${res.status}${res.body.message ? ": " + res.body.message : ""}). Your edits are still here.`, "error");
  }

  block.addEventListener("click", async (e) => {
    const action = e.target.dataset.action;
    if (action === "edit") startEditing();
    if (action === "add") addRow();
    if (action === "cancel") {
      if (dirty && !confirm("Discard your unsaved changes?")) return;
      stopEditing();
      showStatus("");
    }
    if (action === "save") save();
    if (action === "forget") {
      forgetToken();
      showStatus("Token removed from this browser. You'll be asked for it again when you save.");
      // Saving next will need a token; ask right away so edits aren't lost.
      const token = await askForToken();
      if (token) showStatus("New token saved. Click Save changes.");
    }
  });

  window.addEventListener("beforeunload", (e) => {
    if (dirty) e.preventDefault();
  });

  form.addEventListener("input", renderView);
  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("reset", () => setTimeout(renderView));

  // -- Initial load from the JSON file published with the site --
  fetch(`${source}?v=${Date.now()}`)
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((data) => {
      programs = data;
      refreshCloseOptions();
      renderView();
    })
    .catch(() => {
      tbody.replaceChildren(
        el("tr", { className: "empty-row" }, [el("td", { colSpan: 8, textContent: "Couldn't load programs. Please refresh the page." })])
      );
    });
}

document.querySelectorAll(".programs[data-source]").forEach(setupPrograms);

// =====================================================================
// Report cards
//
// The PDFs live in the PRIVATE repo below, so they are never published
// with this site. Clicking a card downloads the file through the GitHub
// API using the same token as editing, then shows it in a viewer with
// Download / Open in new tab.
// =====================================================================

const PRIVATE_REPO = { owner: "10anwita10", repo: "anwapp-private", branch: "main" };
const MIME = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg" };

(function setupReportCards() {
  // Report cards and award certificates both open in the same viewer.
  // data-folder picks the folder in the private repo (default: report-cards).
  const cards = document.querySelectorAll(".report-card[data-file], .award-card[data-file], .private-link[data-file]");
  if (!cards.length) return;

  const viewer = document.getElementById("pdf-viewer");
  const frame = document.getElementById("pdf-frame");
  const image = document.getElementById("pdf-image");
  const title = document.getElementById("pdf-viewer-title");
  const download = document.getElementById("pdf-download");
  const openTab = document.getElementById("pdf-open");
  const status = document.getElementById("report-status");
  const cache = new Map(); // file name -> blob URL, so reopening is instant

  function showStatus(message, kind = "info") {
    status.textContent = message;
    status.dataset.kind = kind;
    status.hidden = !message;
    // The message box lives on the Records tab; on any other tab, show errors as a popup
    if (kind === "error" && status.closest("[hidden]")) alert(message);
  }

  async function fetchFile(path, token) {
    const url = `https://api.github.com/repos/${PRIVATE_REPO.owner}/${PRIVATE_REPO.repo}/contents/${path}?ref=${PRIVATE_REPO.branch}`;
    const res = await fetch(url, {
      headers: {
        Accept: "application/vnd.github.raw",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
    if (!res.ok) return { status: res.status };
    const ext = path.split(".").pop().toLowerCase();
    const blob = new Blob([await res.arrayBuffer()], { type: MIME[ext] || "application/octet-stream" });
    return { status: res.status, url: URL.createObjectURL(blob) };
  }

  async function open(card) {
    const { file, title: name, download: downloadName } = card.dataset;
    const path = `${card.dataset.folder || "report-cards"}/${file}`;
    const isPdf = file.toLowerCase().endsWith(".pdf");

    if (!cache.has(path)) {
      let token = getToken() || (await askForToken());
      if (!token) return;

      card.setAttribute("aria-busy", "true");
      showStatus(`Loading ${name}…`);
      let result;
      try {
        result = await fetchFile(path, token);
      } catch {
        result = { status: 0 };
      }
      card.removeAttribute("aria-busy");

      if (result.status === 401) {
        forgetToken();
        return showStatus("That GitHub token didn't work (wrong or expired). Click the card again to enter a new one.", "error");
      }
      if (result.status === 403 || result.status === 404) {
        return showStatus("This token can't read your private files. On GitHub, edit the token and add anwapp-private under Repository access (Contents: Read).", "error");
      }
      if (!result.url) {
        return showStatus("Couldn't load that file. Check your internet connection and try again.", "error");
      }
      cache.set(path, result.url);
      showStatus("");
    }

    const blobUrl = cache.get(path);
    title.textContent = name;
    // PDFs show in the browser's PDF viewer; certificates that are photos show as an image
    frame.hidden = !isPdf;
    image.hidden = isPdf;
    if (isPdf) frame.src = blobUrl;
    else {
      image.src = blobUrl;
      image.alt = name;
    }
    download.href = blobUrl;
    download.download = downloadName;
    openTab.href = blobUrl;
    viewer.showModal();
  }

  cards.forEach((card) => card.addEventListener("click", () => open(card)));

  function close() {
    viewer.close();
  }
  document.getElementById("pdf-close").addEventListener("click", close);
  // Clicking the dark area outside the viewer closes it
  viewer.addEventListener("click", (e) => {
    if (e.target === viewer) close();
  });
  viewer.addEventListener("close", () => {
    frame.removeAttribute("src");
    image.removeAttribute("src");
  });
})();

// =====================================================================
// Grade tabs for award sections (Records tab: Math, Science Fair, Coding)
//
// Each section marked data-grade-tabs gets a row of tabs:
// All · 5th · 6th · 7th · 8th · 9th Grade. Clicking one shows only that
// grade's cards (each card has data-grade="5" etc.).
// =====================================================================
(function setupGradeTabs() {
  const GRADES = ["all", "5", "6", "7", "8", "9"];
  const label = (g) => (g === "all" ? "All" : `${g}th Grade`);

  document.querySelectorAll("[data-grade-tabs]").forEach((section) => {
    const grid = section.querySelector(".award-grid");
    const cards = Array.from(grid.querySelectorAll(".award-card"));
    const what = section.dataset.emptyLabel || "achievements";

    const bar = el("div", { className: "grade-tabs", ariaLabel: "Filter by grade" });
    bar.setAttribute("role", "group");
    const empty = el("p", { className: "empty grade-empty", hidden: true });

    GRADES.forEach((g) => {
      const n = g === "all" ? cards.length : cards.filter((c) => c.dataset.grade === g).length;
      const btn = el("button", { type: "button", className: "grade-tab" }, [
        label(g),
        el("span", { className: "grade-tab-count", textContent: n }),
      ]);
      btn.dataset.grade = g;
      btn.setAttribute("aria-pressed", g === "all");
      if (n === 0) btn.classList.add("is-empty");
      bar.append(btn);
    });

    function show(g) {
      let visible = 0;
      cards.forEach((c) => {
        const on = g === "all" || c.dataset.grade === g;
        c.hidden = !on;
        if (on) visible++;
      });
      bar.querySelectorAll(".grade-tab").forEach((b) => b.setAttribute("aria-pressed", b.dataset.grade === g));
      empty.textContent = g === "all" ? `No ${what} added yet.` : `No ${what} in ${label(g)} yet.`;
      empty.hidden = visible > 0;
    }

    bar.addEventListener("click", (e) => {
      const btn = e.target.closest(".grade-tab");
      if (btn) show(btn.dataset.grade);
    });

    section.querySelector(".section-title").after(bar);
    grid.after(empty);
    show("all");
  });
})();
