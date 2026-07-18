// ---------- Users / auth layer ----------
// Lightweight, client-only "accounts" so a few people can share one device
// without their workout data mixing. Passwords are stored in plain text in
// localStorage - this is a casual deterrent, not real security.

const USERS_KEY = "gymtracker-users-v1";
const SESSION_KEY = "gymtracker-session-v1";

function loadUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function saveUsers() {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch (e) {
    return null;
  }
}

function setSession(userId) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({ userId }));
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

let users = loadUsers();
let currentUser = null;

// ---------- Storage layer ----------
// Everything reads/writes through these functions so the persistence
// mechanism (currently localStorage) can be swapped for a real DB later
// without touching the rest of the app. Data is namespaced per logged-in
// user so each person's workouts stay separate.

function dataKeyFor(userId) {
  return `gymtracker-data-v1-${userId}`;
}

function loadData(userId) {
  try {
    const raw = localStorage.getItem(dataKeyFor(userId));
    if (!raw) return { exercises: [], templates: [], workouts: [] };
    const parsed = JSON.parse(raw);
    return {
      exercises: parsed.exercises || [],
      templates: parsed.templates || [],
      workouts: parsed.workouts || [],
    };
  } catch (e) {
    console.error("Datan lataus epäonnistui", e);
    return { exercises: [], templates: [], workouts: [] };
  }
}

function persist() {
  localStorage.setItem(dataKeyFor(currentUser.id), JSON.stringify(db));
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

let db = { exercises: [], templates: [], workouts: [] };

// In-memory state for the workout currently being built in the "Treeni" tab.
let currentEntries = []; // [{ exerciseId, sets: [{ weight, reps }] }]

// ---------- Exercise helpers ----------

function findOrCreateExercise(rawName) {
  const name = rawName.trim();
  if (!name) return null;
  const existing = db.exercises.find(
    (e) => e.name.toLowerCase() === name.toLowerCase()
  );
  if (existing) return existing.id;
  const exercise = { id: uid(), name };
  db.exercises.push(exercise);
  persist();
  return exercise.id;
}

function getExercise(id) {
  return db.exercises.find((e) => e.id === id);
}

// ---------- Tabs ----------

function switchTab(tab) {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });
  document.querySelectorAll(".view").forEach((view) => {
    view.classList.toggle("active", view.id === `view-${tab}`);
  });
  if (tab === "historia") renderHistory();
  if (tab === "kehitys") renderProgressTab();
  if (tab === "pohjat") renderTemplatesTab();
}

document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => switchTab(btn.dataset.tab));
});

// ---------- Treeni tab ----------

function todayISO() {
  const d = new Date();
  const offset = d.getTimezoneOffset();
  return new Date(d.getTime() - offset * 60000).toISOString().slice(0, 10);
}

function renderExerciseOptions() {
  const datalist = document.getElementById("exercise-options");
  datalist.innerHTML = db.exercises
    .map((e) => `<option value="${escapeHtml(e.name)}"></option>`)
    .join("");
}

function renderTemplateSelect() {
  const select = document.getElementById("template-select");
  select.innerHTML =
    `<option value="">— ei pohjaa —</option>` +
    db.templates
      .map((t) => `<option value="${t.id}">${escapeHtml(t.name)}</option>`)
      .join("");
}

function addExerciseToWorkout(exerciseId) {
  if (!exerciseId) return;
  if (currentEntries.some((e) => e.exerciseId === exerciseId)) return;
  currentEntries.push({ exerciseId, sets: [{ weight: "", reps: "" }] });
  renderExerciseList();
}

function removeExerciseFromWorkout(index) {
  currentEntries.splice(index, 1);
  renderExerciseList();
}

function addSetRow(entryIndex) {
  currentEntries[entryIndex].sets.push({ weight: "", reps: "" });
  renderExerciseList();
}

function removeSetRow(entryIndex, setIndex) {
  currentEntries[entryIndex].sets.splice(setIndex, 1);
  if (currentEntries[entryIndex].sets.length === 0) {
    currentEntries[entryIndex].sets.push({ weight: "", reps: "" });
  }
  renderExerciseList();
}

function renderExerciseList() {
  const container = document.getElementById("exercise-list");
  if (currentEntries.length === 0) {
    container.innerHTML =
      '<p class="empty-state">Lisää liike aloittaaksesi treenin kirjaamisen.</p>';
    return;
  }

  container.innerHTML = currentEntries
    .map((entry, entryIndex) => {
      const exercise = getExercise(entry.exerciseId);
      const setsHtml = entry.sets
        .map((set, setIndex) => {
          return `
            <div class="set-row">
              <span class="set-index">${setIndex + 1}</span>
              <input type="number" inputmode="decimal" min="0" step="0.5" placeholder="kg"
                value="${set.weight}"
                data-role="weight" data-entry="${entryIndex}" data-set="${setIndex}">
              <input type="number" inputmode="numeric" min="0" step="1" placeholder="toistot"
                value="${set.reps}"
                data-role="reps" data-entry="${entryIndex}" data-set="${setIndex}">
              <button type="button" class="danger" data-action="remove-set"
                data-entry="${entryIndex}" data-set="${setIndex}">×</button>
            </div>`;
        })
        .join("");

      return `
        <div class="exercise-card">
          <div class="exercise-card-header">
            <h3>${escapeHtml(exercise ? exercise.name : "?")}</h3>
            <button type="button" class="danger" data-action="remove-exercise"
              data-entry="${entryIndex}">Poista</button>
          </div>
          ${setsHtml}
          <button type="button" class="add-set-btn" data-action="add-set"
            data-entry="${entryIndex}">+ Lisää sarja</button>
        </div>`;
    })
    .join("");
}

document.getElementById("exercise-list").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const entryIndex = Number(btn.dataset.entry);
  if (btn.dataset.action === "add-set") addSetRow(entryIndex);
  if (btn.dataset.action === "remove-exercise") removeExerciseFromWorkout(entryIndex);
  if (btn.dataset.action === "remove-set")
    removeSetRow(entryIndex, Number(btn.dataset.set));
});

document.getElementById("exercise-list").addEventListener("input", (e) => {
  const input = e.target.closest("input[data-role]");
  if (!input) return;
  const entryIndex = Number(input.dataset.entry);
  const setIndex = Number(input.dataset.set);
  const role = input.dataset.role;
  currentEntries[entryIndex].sets[setIndex][role] = input.value;
});

document.getElementById("add-exercise-btn").addEventListener("click", () => {
  const input = document.getElementById("new-exercise-name");
  const id = findOrCreateExercise(input.value);
  if (id) {
    addExerciseToWorkout(id);
    renderExerciseOptions();
    input.value = "";
  }
  input.focus();
});

document.getElementById("new-exercise-name").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    document.getElementById("add-exercise-btn").click();
  }
});

document.getElementById("template-select").addEventListener("change", (e) => {
  const templateId = e.target.value;
  if (!templateId) return;
  const template = db.templates.find((t) => t.id === templateId);
  if (!template) return;
  template.exerciseIds.forEach((id) => addExerciseToWorkout(id));
  e.target.value = "";
});

document.getElementById("save-workout-btn").addEventListener("click", () => {
  const msg = document.getElementById("save-msg");
  const validEntries = currentEntries
    .map((entry) => ({
      exerciseId: entry.exerciseId,
      sets: entry.sets
        .filter((s) => s.weight !== "" && s.reps !== "")
        .map((s) => ({ weight: Number(s.weight), reps: Number(s.reps) })),
    }))
    .filter((entry) => entry.sets.length > 0);

  if (validEntries.length === 0) {
    msg.textContent = "Lisää vähintään yksi täytetty sarja ennen tallennusta.";
    return;
  }

  const date = document.getElementById("workout-date").value || todayISO();
  db.workouts.push({ id: uid(), date, entries: validEntries });
  persist();

  currentEntries = [];
  renderExerciseList();
  msg.textContent = "Treeni tallennettu!";
  setTimeout(() => (msg.textContent = ""), 2500);
});

function initTreeniTab() {
  document.getElementById("workout-date").value = todayISO();
  renderExerciseOptions();
  renderTemplateSelect();
  renderExerciseList();
}

// ---------- Historia tab ----------

function deleteWorkout(id) {
  if (!confirm("Poistetaanko tämä treenimerkintä?")) return;
  db.workouts = db.workouts.filter((w) => w.id !== id);
  persist();
  renderHistory();
}

function renderHistory() {
  const container = document.getElementById("history-list");
  const sorted = [...db.workouts].sort((a, b) => (a.date < b.date ? 1 : -1));

  if (sorted.length === 0) {
    container.innerHTML = '<p class="empty-state">Ei vielä tallennettuja treenejä.</p>';
    return;
  }

  container.innerHTML = sorted
    .map((w) => {
      const exercisesHtml = w.entries
        .map((entry) => {
          const exercise = getExercise(entry.exerciseId);
          const chips = entry.sets
            .map((s) => `<span class="history-set-chip">${s.weight} kg × ${s.reps}</span>`)
            .join("");
          return `
            <div class="history-exercise">
              <div class="ex-name">${escapeHtml(exercise ? exercise.name : "?")}</div>
              <div class="history-sets">${chips}</div>
            </div>`;
        })
        .join("");

      return `
        <div class="history-day">
          <div class="history-day-header">
            <h3>${formatDate(w.date)}</h3>
            <button type="button" class="danger" data-id="${w.id}">Poista</button>
          </div>
          ${exercisesHtml}
        </div>`;
    })
    .join("");

  container.querySelectorAll("button[data-id]").forEach((btn) => {
    btn.addEventListener("click", () => deleteWorkout(btn.dataset.id));
  });
}

// ---------- Kehitys tab ----------

function renderProgressExerciseSelect() {
  const select = document.getElementById("progress-exercise-select");
  const previousValue = select.value;
  select.innerHTML = db.exercises
    .map((e) => `<option value="${e.id}">${escapeHtml(e.name)}</option>`)
    .join("");
  if (previousValue && db.exercises.some((e) => e.id === previousValue)) {
    select.value = previousValue;
  }
}

function renderProgressTab() {
  renderProgressExerciseSelect();
  const select = document.getElementById("progress-exercise-select");
  renderProgress(select.value);
}

document.getElementById("progress-exercise-select").addEventListener("change", (e) => {
  renderProgress(e.target.value);
});

function renderProgress(exerciseId) {
  const container = document.getElementById("progress-content");
  if (!exerciseId) {
    container.innerHTML = '<p class="empty-state">Lisää ensin liikkeitä Treeni-välilehdellä.</p>';
    return;
  }

  const sessions = db.workouts
    .map((w) => {
      const entry = w.entries.find((e) => e.exerciseId === exerciseId);
      if (!entry || entry.sets.length === 0) return null;
      const maxWeight = Math.max(...entry.sets.map((s) => s.weight));
      const volume = entry.sets.reduce((sum, s) => sum + s.weight * s.reps, 0);
      return { date: w.date, maxWeight, volume };
    })
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  if (sessions.length === 0) {
    container.innerHTML = '<p class="empty-state">Ei vielä dataa tälle liikkeelle.</p>';
    return;
  }

  const best = Math.max(...sessions.map((s) => s.maxWeight));
  const latest = sessions[sessions.length - 1];

  const statsHtml = `
    <div class="stat-row">
      <div class="stat-box">
        <div class="stat-value">${best} kg</div>
        <div class="stat-label">Paras paino</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${sessions.length}</div>
        <div class="stat-label">Kertaa kirjattu</div>
      </div>
      <div class="stat-box">
        <div class="stat-value">${latest.maxWeight} kg</div>
        <div class="stat-label">Viimeisin</div>
      </div>
    </div>`;

  const weightChart = buildLineChart(
    sessions.map((s) => ({ x: formatDateShort(s.date), y: s.maxWeight }))
  );
  const volumeChart = buildLineChart(
    sessions.map((s) => ({ x: formatDateShort(s.date), y: s.volume }))
  );

  container.innerHTML = `
    ${statsHtml}
    <p class="empty-state" style="padding:0 0 0.4rem;text-align:left;">Maksimipaino / kerta</p>
    ${weightChart}
    <p class="empty-state" style="padding:1rem 0 0.4rem;text-align:left;">Volyymi (kg × toistot) / kerta</p>
    ${volumeChart}
  `;
}

function buildLineChart(points) {
  const width = 600;
  const height = 220;
  const padding = { top: 20, right: 20, bottom: 28, left: 36 };

  if (points.length === 0) {
    return '<p class="empty-state">Ei dataa.</p>';
  }

  const values = points.map((p) => p.y);
  const minY = Math.min(...values, 0);
  const maxY = Math.max(...values);
  const yRange = maxY - minY || 1;
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const stepX = points.length > 1 ? innerW / (points.length - 1) : 0;

  const coords = points.map((p, i) => ({
    x: padding.left + (points.length > 1 ? i * stepX : innerW / 2),
    y: padding.top + innerH - ((p.y - minY) / yRange) * innerH,
    label: p.x,
    value: p.y,
  }));

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const labelEvery = Math.max(1, Math.ceil(points.length / 6));

  let svg = `<svg class="chart" viewBox="0 0 ${width} ${height}" xmlns="http://www.w3.org/2000/svg">`;
  svg += `<line class="chart-axis" x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${height - padding.bottom}" />`;
  svg += `<line class="chart-axis" x1="${padding.left}" y1="${height - padding.bottom}" x2="${width - padding.right}" y2="${height - padding.bottom}" />`;
  if (points.length > 1) {
    svg += `<polyline class="chart-line" points="${linePoints}" />`;
  }
  coords.forEach((c, i) => {
    svg += `<circle class="chart-point" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="3.5"><title>${escapeHtml(c.label)}: ${c.value}</title></circle>`;
    if (i === 0 || i === coords.length - 1 || i % labelEvery === 0) {
      svg += `<text class="chart-label" x="${c.x.toFixed(1)}" y="${height - padding.bottom + 14}" text-anchor="middle">${escapeHtml(c.label)}</text>`;
    }
  });
  svg += `<text class="chart-label" x="${padding.left - 6}" y="${padding.top + 4}" text-anchor="end">${maxY}</text>`;
  svg += `<text class="chart-label" x="${padding.left - 6}" y="${height - padding.bottom}" text-anchor="end">${minY}</text>`;
  svg += `</svg>`;
  return svg;
}

// ---------- Pohjat tab ----------

let templatePickerSelection = new Set();

function renderTemplateExercisePicker() {
  const container = document.getElementById("template-exercise-picker");
  if (db.exercises.length === 0) {
    container.innerHTML =
      '<p class="empty-state">Lisää ensin liikkeitä Treeni-välilehdellä.</p>';
    return;
  }
  container.innerHTML = db.exercises
    .map((e) => {
      const checked = templatePickerSelection.has(e.id);
      return `
        <label class="chip-checkbox ${checked ? "checked" : ""}">
          <input type="checkbox" value="${e.id}" ${checked ? "checked" : ""}>
          ${escapeHtml(e.name)}
        </label>`;
    })
    .join("");
}

document.getElementById("template-exercise-picker").addEventListener("change", (e) => {
  const checkbox = e.target.closest("input[type=checkbox]");
  if (!checkbox) return;
  if (checkbox.checked) templatePickerSelection.add(checkbox.value);
  else templatePickerSelection.delete(checkbox.value);
  renderTemplateExercisePicker();
});

document.getElementById("save-template-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("template-name");
  const name = nameInput.value.trim();
  if (!name) {
    alert("Anna pohjalle nimi.");
    return;
  }
  if (templatePickerSelection.size === 0) {
    alert("Valitse vähintään yksi liike.");
    return;
  }
  db.templates.push({
    id: uid(),
    name,
    exerciseIds: Array.from(templatePickerSelection),
  });
  persist();
  nameInput.value = "";
  templatePickerSelection = new Set();
  renderTemplateExercisePicker();
  renderTemplateList();
  renderTemplateSelect();
});

function deleteTemplate(id) {
  if (!confirm("Poistetaanko tämä pohja?")) return;
  db.templates = db.templates.filter((t) => t.id !== id);
  persist();
  renderTemplateList();
  renderTemplateSelect();
}

function renderTemplateList() {
  const container = document.getElementById("template-list");
  if (db.templates.length === 0) {
    container.innerHTML = '<p class="empty-state">Ei vielä tallennettuja pohjia.</p>';
    return;
  }
  container.innerHTML = db.templates
    .map((t) => {
      const names = t.exerciseIds
        .map((id) => getExercise(id)?.name)
        .filter(Boolean)
        .join(", ");
      return `
        <div class="template-card">
          <div class="template-card-header">
            <h3>${escapeHtml(t.name)}</h3>
            <button type="button" class="danger" data-id="${t.id}">Poista</button>
          </div>
          <div class="template-exercises">${escapeHtml(names)}</div>
        </div>`;
    })
    .join("");

  container.querySelectorAll("button[data-id]").forEach((btn) => {
    btn.addEventListener("click", () => deleteTemplate(btn.dataset.id));
  });
}

function renderTemplatesTab() {
  renderTemplateExercisePicker();
  renderTemplateList();
}

// ---------- Utils ----------

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(iso) {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}

function formatDateShort(iso) {
  const [, m, d] = iso.split("-");
  return `${d}.${m}.`;
}

// ---------- Auth flow ----------

let pendingLoginUser = null;

function renderUserList() {
  const container = document.getElementById("user-list");
  if (users.length === 0) {
    container.innerHTML =
      '<p class="empty-state">Ei vielä käyttäjiä. Luo ensimmäinen alla olevalla lomakkeella.</p>';
    return;
  }
  container.innerHTML = users
    .map(
      (u) =>
        `<button type="button" class="user-select-btn" data-id="${u.id}">${escapeHtml(u.name)}</button>`
    )
    .join("");
}

function showAuthScreen() {
  document.getElementById("auth-screen").style.display = "flex";
  document.getElementById("app-content").style.display = "none";
  document.getElementById("login-prompt").classList.remove("visible");
  pendingLoginUser = null;
  renderUserList();
}

function loginAs(user) {
  currentUser = user;
  db = loadData(user.id);
  currentEntries = [];
  setSession(user.id);
  document.getElementById("auth-screen").style.display = "none";
  document.getElementById("app-content").style.display = "block";
  document.getElementById("current-user-name").textContent = user.name;
  switchTab("treeni");
  initTreeniTab();
}

function logout() {
  clearSession();
  currentUser = null;
  db = { exercises: [], templates: [], workouts: [] };
  currentEntries = [];
  showAuthScreen();
}

document.getElementById("user-list").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-id]");
  if (!btn) return;
  pendingLoginUser = users.find((u) => u.id === btn.dataset.id);
  if (!pendingLoginUser) return;
  document.getElementById("login-prompt-name").textContent =
    `Kirjaudu käyttäjänä ${pendingLoginUser.name}`;
  document.getElementById("login-prompt").classList.add("visible");
  const passwordInput = document.getElementById("login-password");
  passwordInput.value = "";
  document.getElementById("login-msg").textContent = "";
  passwordInput.focus();
});

document.getElementById("login-cancel-btn").addEventListener("click", () => {
  pendingLoginUser = null;
  document.getElementById("login-prompt").classList.remove("visible");
});

function attemptLogin() {
  if (!pendingLoginUser) return;
  const password = document.getElementById("login-password").value;
  const msg = document.getElementById("login-msg");
  if (password !== pendingLoginUser.password) {
    msg.textContent = "Väärä salasana.";
    return;
  }
  const user = pendingLoginUser;
  pendingLoginUser = null;
  loginAs(user);
}

document.getElementById("login-submit-btn").addEventListener("click", attemptLogin);
document.getElementById("login-password").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    attemptLogin();
  }
});

document.getElementById("create-user-btn").addEventListener("click", () => {
  const nameInput = document.getElementById("new-user-name");
  const passwordInput = document.getElementById("new-user-password");
  const msg = document.getElementById("auth-msg");
  const name = nameInput.value.trim();
  const password = passwordInput.value;

  if (!name || !password) {
    msg.textContent = "Anna sekä nimi että salasana.";
    return;
  }
  if (users.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
    msg.textContent = "Tämä nimi on jo käytössä.";
    return;
  }

  const user = { id: uid(), name, password };
  users.push(user);
  saveUsers();
  nameInput.value = "";
  passwordInput.value = "";
  msg.textContent = "";
  loginAs(user);
});

document.getElementById("logout-btn").addEventListener("click", logout);

// ---------- Init ----------

function boot() {
  const session = getSession();
  if (session) {
    const user = users.find((u) => u.id === session.userId);
    if (user) {
      loginAs(user);
      return;
    }
  }
  showAuthScreen();
}

boot();
