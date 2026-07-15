/* ============================================================
   NutriBot — app.js
   IBM Watsonx.ai Nutrition Agent Frontend Logic
============================================================ */

"use strict";

// ── State ──────────────────────────────────────────────────
const state = {
  theme: localStorage.getItem("nb-theme") || "light",
  familyMembers: JSON.parse(localStorage.getItem("nb-family") || "[]"),
  waterGlasses: parseInt(localStorage.getItem("nb-water") || "0"),
  macroData: null,
  isTyping: false,
};

// ── DOM Helpers ────────────────────────────────────────────
const $ = (id) => document.getElementById(id);
const $q = (sel, ctx = document) => ctx.querySelector(sel);
const $qa = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

// ── Init ───────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  applyTheme(state.theme);
  initTabs();
  initChat();
  initBmi();
  initMealPlan();
  initFamily();
  initProfile();
  initDashboard();
  loadProfile();
  loadSuggestions();
  buildWaterTracker();
});

// ── Theme Toggle ───────────────────────────────────────────
function applyTheme(theme) {
  document.documentElement.setAttribute("data-bs-theme", theme);
  const icon = theme === "dark" ? "bi-sun-fill" : "bi-moon-stars-fill";
  $qa(".theme-toggle").forEach((btn) => {
    btn.querySelector("i").className = `bi ${icon}`;
  });
  localStorage.setItem("nb-theme", theme);
  state.theme = theme;
}

$("themeToggle")?.addEventListener("click", () =>
  applyTheme(state.theme === "dark" ? "light" : "dark")
);
$("themeToggleMobile")?.addEventListener("click", () =>
  applyTheme(state.theme === "dark" ? "light" : "dark")
);

// ── Tab Navigation ─────────────────────────────────────────
function initTabs() {
  $qa(".nav-pill").forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      const tab = link.dataset.tab;
      if (!tab) return;

      // Update active nav link
      $qa(".nav-pill").forEach((l) => l.classList.remove("active"));
      link.classList.add("active");

      // Show correct section
      $qa(".tab-section").forEach((s) => s.classList.remove("active"));
      $(`tab-${tab}`)?.classList.add("active");

      // Close mobile nav
      const bsCollapse = bootstrap.Collapse.getInstance($("navbarNav"));
      if (bsCollapse) bsCollapse.hide();
    });
  });
}

// ── Chat ───────────────────────────────────────────────────
function initChat() {
  const input   = $("chatInput");
  const sendBtn = $("sendBtn");

  // Auto-resize textarea
  input?.addEventListener("input", () => {
    $("charCount").textContent = `${input.value.length} / 2000`;
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 160) + "px";
  });

  // Send on Enter (Shift+Enter = newline)
  input?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  sendBtn?.addEventListener("click", sendMessage);
  $("clearChatBtn")?.addEventListener("click", clearChat);
  $("analyzeFoodBtn")?.addEventListener("click", openFoodAnalyzeModal);

  // Modal analyze
  $("modalAnalyzeBtn")?.addEventListener("click", analyzeFromModal);
  $("modalFoodInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") analyzeFromModal();
  });

  // Dashboard analyze
  $("analyzeFoodDashBtn")?.addEventListener("click", analyzeFoodDash);
  $("foodAnalyzeInput")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") analyzeFoodDash();
  });
}

async function sendMessage(text = null) {
  const input = $("chatInput");
  const msg = (text || input?.value || "").trim();
  if (!msg || state.isTyping) return;

  // Clear input
  if (!text && input) {
    input.value = "";
    input.style.height = "auto";
    $("charCount").textContent = "0 / 2000";
  }

  appendMessage("user", msg);
  showTyping();

  try {
    const profile = getLocalProfile();
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: msg, user_profile: profile }),
    });
    const data = await res.json();
    removeTyping();
    appendMessage("bot", data.reply || data.error || "Sorry, I could not get a response.", data.timestamp);
  } catch (err) {
    removeTyping();
    appendMessage("bot", "⚠️ Network error. Please check your connection and try again.");
  }

  // Hide suggestions after first message
  $("suggestionsBar").style.display = "none";
}

function appendMessage(role, content, timestamp = null) {
  const container = $("chatMessages");
  const time = timestamp || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const wrap = document.createElement("div");
  wrap.className = `message ${role}`;

  const avatar = document.createElement("div");
  avatar.className = `msg-avatar ${role}`;
  avatar.innerHTML = role === "bot" ? "🤖" : "👤";

  const contentDiv = document.createElement("div");
  contentDiv.className = "msg-content";

  if (role === "bot") {
    contentDiv.innerHTML = `<div class="rendered-response">${renderMarkdown(content)}</div>`;
  } else {
    contentDiv.textContent = content;
  }

  const timeDiv = document.createElement("div");
  timeDiv.className = "msg-time";
  timeDiv.textContent = time;

  const innerWrap = document.createElement("div");
  innerWrap.appendChild(contentDiv);
  innerWrap.appendChild(timeDiv);

  wrap.appendChild(avatar);
  wrap.appendChild(innerWrap);
  container.appendChild(wrap);
  container.scrollTop = container.scrollHeight;
  state.isTyping = false;
}

function showTyping() {
  state.isTyping = true;
  $("sendBtn").disabled = true;
  const container = $("chatMessages");
  const div = document.createElement("div");
  div.className = "message bot typing-indicator";
  div.id = "typingIndicator";
  div.innerHTML = `
    <div class="msg-avatar bot">🤖</div>
    <div class="msg-content">
      <span class="dot"></span><span class="dot"></span><span class="dot"></span>
    </div>`;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function removeTyping() {
  $("typingIndicator")?.remove();
  $("sendBtn").disabled = false;
}

async function clearChat() {
  if (!confirm("Clear all chat history?")) return;
  $("chatMessages").innerHTML = "";
  await fetch("/api/clear-chat", { method: "POST" });
  $("suggestionsBar").style.display = "";
  // Re-add welcome card
  const wc = document.createElement("div");
  wc.className = "welcome-card";
  wc.innerHTML = `
    <div class="welcome-icon">🥗</div>
    <h2>Welcome to NutriBot</h2>
    <p class="welcome-sub">Your AI-powered nutrition coach, powered by <strong>IBM Watsonx.ai</strong></p>
    <div class="welcome-features">
      <span><i class="bi bi-check-circle-fill text-success"></i> Personalized meal plans</span>
      <span><i class="bi bi-check-circle-fill text-success"></i> Calorie &amp; macro analysis</span>
      <span><i class="bi bi-check-circle-fill text-success"></i> Indian food expertise</span>
      <span><i class="bi bi-check-circle-fill text-success"></i> Family nutrition support</span>
    </div>`;
  $("chatMessages").appendChild(wc);
}

// ── Quick Suggestion Chips ─────────────────────────────────
async function loadSuggestions() {
  try {
    const res  = await fetch("/api/quick-suggestions");
    const data = await res.json();
    const bar  = $("suggestionChips");
    if (!bar) return;
    bar.innerHTML = "";
    (data.suggestions || []).forEach((s) => {
      const chip = document.createElement("button");
      chip.className = "suggestion-chip";
      chip.textContent = s;
      chip.addEventListener("click", () => sendMessage(s));
      bar.appendChild(chip);
    });
  } catch (_) {}
}

// ── Markdown Renderer (lightweight) ───────────────────────
function renderMarkdown(text) {
  if (!text) return "";
  let html = escapeHtml(text);

  // Code blocks
  html = html.replace(/```[\w]*\n?([\s\S]*?)```/g, "<pre><code>$1</code></pre>");

  // Headings
  html = html.replace(/^### (.+)$/gm, "<h4>$1</h4>");
  html = html.replace(/^## (.+)$/gm, "<h3>$1</h3>");
  html = html.replace(/^# (.+)$/gm, "<h3>$1</h3>");

  // Bold + italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

  // Inline code
  html = html.replace(/`(.+?)`/g, "<code>$1</code>");

  // Blockquote
  html = html.replace(/^&gt; (.+)$/gm, "<blockquote>$1</blockquote>");

  // Horizontal rule
  html = html.replace(/^---+$/gm, "<hr/>");

  // Unordered list
  html = html.replace(/((?:^[•\-\*] .+\n?)+)/gm, (match) => {
    const items = match.trim().split("\n").map((l) => `<li>${l.replace(/^[•\-\*] /, "")}</li>`).join("");
    return `<ul>${items}</ul>`;
  });

  // Ordered list
  html = html.replace(/((?:^\d+\. .+\n?)+)/gm, (match) => {
    const items = match.trim().split("\n").map((l) => `<li>${l.replace(/^\d+\. /, "")}</li>`).join("");
    return `<ol>${items}</ol>`;
  });

  // Paragraphs
  html = html.split(/\n{2,}/).map((p) => {
    if (/^<[hupobr]/.test(p.trim())) return p;
    return `<p>${p.replace(/\n/g, "<br/>")}</p>`;
  }).join("\n");

  return html;
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ── Food Analysis ──────────────────────────────────────────
function openFoodAnalyzeModal() {
  const modal = new bootstrap.Modal($("analyzeFoodModal"));
  modal.show();
}

async function analyzeFromModal() {
  const input = $("modalFoodInput");
  const food  = input?.value.trim();
  if (!food) return;

  const resultEl = $("modalAnalysisResult");
  resultEl.innerHTML = `<div class="text-center py-3"><div class="loading-spinner"></div><p class="mt-2 text-muted small">Analyzing nutrition…</p></div>`;

  try {
    const res  = await fetch("/api/analyze-food", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ food }),
    });
    const data = await res.json();
    resultEl.innerHTML = `<div class="analysis-result">${renderMarkdown(data.analysis || data.error)}</div>`;
  } catch (err) {
    resultEl.innerHTML = `<div class="alert alert-danger">Network error. Please try again.</div>`;
  }
}

async function analyzeFoodDash() {
  const input = $("foodAnalyzeInput");
  const food  = input?.value.trim();
  if (!food) return;

  const resultEl = $("foodAnalysisResult");
  resultEl.style.display = "block";
  resultEl.innerHTML = `<div class="text-center py-3"><div class="loading-spinner"></div></div>`;

  try {
    const res  = await fetch("/api/analyze-food", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ food }),
    });
    const data = await res.json();
    resultEl.innerHTML = renderMarkdown(data.analysis || data.error);
  } catch (err) {
    resultEl.innerHTML = `<div class="alert alert-danger">Error analyzing food. Please try again.</div>`;
  }
}

// ── BMI Calculator ─────────────────────────────────────────
function initBmi() {
  $("bmiForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();

    const weight   = parseFloat($("bmiWeight")?.value);
    const height   = parseFloat($("bmiHeight")?.value);
    const age      = parseInt($("bmiAge")?.value);
    const gender   = $("bmiGender")?.value;
    const activity = $("bmiActivity")?.value;
    const goal     = $("bmiGoal")?.value;

    if (!weight || !height || !age) {
      showToast("Please fill in weight, height, and age.");
      return;
    }

    try {
      const res  = await fetch("/api/bmi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weight, height, age, gender, activity, goal }),
      });
      const data = await res.json();
      if (data.error) { showToast(data.error); return; }

      renderBmiResults(data);
      $("bmiEmptyState").style.display = "none";
      $("bmiResults").style.display = "block";

      // Store for dashboard
      state.macroData = {
        calories: data.tdee.tdee,
        ...data.macros,
      };
    } catch (err) {
      showToast("Failed to calculate BMI. Please try again.");
    }
  });

  $("useMacrosBtn")?.addEventListener("click", () => {
    if (state.macroData) {
      updateDashboardStats(state.macroData);
      // Switch to dashboard tab
      $qa(".nav-pill").forEach((l) => l.classList.remove("active"));
      const dashLink = $qa(".nav-pill").find((l) => l.dataset.tab === "dashboard");
      if (dashLink) dashLink.classList.add("active");
      $qa(".tab-section").forEach((s) => s.classList.remove("active"));
      $("tab-dashboard")?.classList.add("active");
      showToast("✅ Macro targets updated in Dashboard!");
    }
  });
}

function renderBmiResults(data) {
  const { bmi, tdee, macros } = data;

  // BMI
  const bmiVal  = $("bmiValue");
  const bmiCat  = $("bmiCategory");
  const bmiAlert = $("bmiAlert");
  bmiVal.textContent  = bmi.bmi;
  bmiCat.textContent  = bmi.category;
  bmiCat.className    = `bmi-category badge bg-${bmi.color}`;
  bmiAlert.className  = `alert alert-${bmi.color} mt-3 mb-0`;
  $("bmiAdvice").textContent    = bmi.advice;
  $("bmiHealthyRange").textContent = bmi.healthy_range;

  // Animate BMI value
  bmiVal.style.animation = "none";
  void bmiVal.offsetWidth;
  bmiVal.style.animation = "slideUp .4s ease";

  // TDEE cards
  const tdeeContainer = $("tdeeCards");
  tdeeContainer.innerHTML = `
    <div class="col-6 col-md-3">
      <div class="tdee-item">
        <div class="tdee-number text-success">${tdee.bmr}</div>
        <div class="tdee-label">BMR</div>
        <div class="tdee-goal">Base metabolic rate</div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="tdee-item">
        <div class="tdee-number text-primary">${tdee.tdee}</div>
        <div class="tdee-label">TDEE kcal/day</div>
        <div class="tdee-goal">Maintenance</div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="tdee-item">
        <div class="tdee-number text-warning">${tdee.weight_loss_calories}</div>
        <div class="tdee-label">Weight Loss</div>
        <div class="tdee-goal">−500 kcal deficit</div>
      </div>
    </div>
    <div class="col-6 col-md-3">
      <div class="tdee-item">
        <div class="tdee-number text-info">${tdee.weight_gain_calories}</div>
        <div class="tdee-label">Muscle Gain</div>
        <div class="tdee-goal">+300 kcal surplus</div>
      </div>
    </div>`;

  // Macros
  const macroContainer = $("macroResults");
  macroContainer.innerHTML = `
    <div class="macro-bar-item">
      <div class="macro-bar-label">
        <span>🟢 Protein</span>
        <span>${macros.protein_g}g <small class="text-muted">(${macros.protein_pct}%)</small></span>
      </div>
      <div class="progress"><div class="progress-bar" style="width:${macros.protein_pct}%;background:#4ade80"></div></div>
    </div>
    <div class="macro-bar-item">
      <div class="macro-bar-label">
        <span>🔵 Carbohydrates</span>
        <span>${macros.carbs_g}g <small class="text-muted">(${macros.carbs_pct}%)</small></span>
      </div>
      <div class="progress"><div class="progress-bar" style="width:${macros.carbs_pct}%;background:#60a5fa"></div></div>
    </div>
    <div class="macro-bar-item">
      <div class="macro-bar-label">
        <span>🟠 Fat</span>
        <span>${macros.fat_g}g <small class="text-muted">(${macros.fat_pct}%)</small></span>
      </div>
      <div class="progress"><div class="progress-bar" style="width:${macros.fat_pct}%;background:#f97316"></div></div>
    </div>`;
}

// ── Meal Plan ──────────────────────────────────────────────
function initMealPlan() {
  $("mealPlanForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = $("generateMealPlanBtn");
    const result = $("mealPlanResult");

    const preferences = {
      calories: parseInt($("mpCalories")?.value) || 2000,
      diet_type: $("mpDietType")?.value,
      cuisine:   $("mpCuisine")?.value,
      goal:      $("mpGoal")?.value,
      days:      parseInt($("mpDays")?.value) || 7,
    };

    btn.disabled = true;
    btn.innerHTML = `<span class="loading-spinner me-2"></span>Generating your meal plan…`;
    result.innerHTML = `<div class="text-center py-5"><div class="loading-spinner" style="width:32px;height:32px;border-width:4px"></div><p class="mt-3 text-muted">NutriBot is crafting your personalized ${preferences.days}-day meal plan… ✨</p></div>`;

    try {
      const profile = getLocalProfile();
      const res  = await fetch("/api/meal-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferences, user_profile: profile }),
      });
      const data = await res.json();
      result.innerHTML = `
        <div class="d-flex justify-content-between align-items-center mb-3">
          <h5 class="panel-title mb-0"><i class="bi bi-calendar-check me-2"></i>${preferences.days}-Day ${preferences.cuisine} Meal Plan</h5>
          <button class="btn btn-sm btn-outline-secondary" onclick="copyToClipboard('mealPlanText')">
            <i class="bi bi-clipboard me-1"></i>Copy
          </button>
        </div>
        <div id="mealPlanText" class="rendered-response">${renderMarkdown(data.meal_plan || data.error)}</div>
        <div class="text-muted small mt-3"><i class="bi bi-clock me-1"></i>Generated at ${data.timestamp}</div>`;
    } catch (err) {
      result.innerHTML = `<div class="alert alert-danger"><i class="bi bi-exclamation-circle me-2"></i>Failed to generate meal plan. Please try again.</div>`;
    }

    btn.disabled = false;
    btn.innerHTML = `<i class="bi bi-stars me-2"></i>Generate AI Meal Plan`;
  });
}

// ── Family Planner ─────────────────────────────────────────
function initFamily() {
  renderFamilyMembers();

  $("addMemberBtn")?.addEventListener("click", () => {
    const modal = new bootstrap.Modal($("addMemberModal"));
    // Clear form
    ["memberName","memberAge","memberGoal","memberRestrictions"].forEach(id => { const el = $(id); if (el) el.value = ""; });
    modal.show();
  });

  $("saveMemberBtn")?.addEventListener("click", () => {
    const name   = $("memberName")?.value.trim();
    const age    = $("memberAge")?.value.trim();
    const gender = $("memberGender")?.value;
    const goal   = $("memberGoal")?.value.trim();
    const restrictions = $("memberRestrictions")?.value.trim();

    if (!name || !age) { showToast("Please enter name and age."); return; }

    state.familyMembers.push({ name, age, gender, goal: goal || "good health", restrictions: restrictions || "none" });
    localStorage.setItem("nb-family", JSON.stringify(state.familyMembers));
    renderFamilyMembers();
    bootstrap.Modal.getInstance($("addMemberModal"))?.hide();
  });

  $("generateFamilyPlanBtn")?.addEventListener("click", generateFamilyPlan);
}

function renderFamilyMembers() {
  const container = $("familyMembers");
  if (!container) return;

  if (state.familyMembers.length === 0) {
    container.innerHTML = `<p class="text-muted small text-center py-3">No family members added yet.<br/>Click "Add Member" to get started.</p>`;
    return;
  }

  container.innerHTML = state.familyMembers.map((m, i) => `
    <div class="member-card">
      <div class="member-info">
        <strong>${m.name}</strong>
        <br/>
        <small>${m.gender}, Age ${m.age} · ${m.goal}</small>
      </div>
      <button class="member-remove" onclick="removeMember(${i})" title="Remove">
        <i class="bi bi-x-lg"></i>
      </button>
    </div>`).join("");
}

function removeMember(i) {
  state.familyMembers.splice(i, 1);
  localStorage.setItem("nb-family", JSON.stringify(state.familyMembers));
  renderFamilyMembers();
}

async function generateFamilyPlan() {
  if (state.familyMembers.length === 0) {
    showToast("Please add at least one family member first.");
    return;
  }

  const btn    = $("generateFamilyPlanBtn");
  const result = $("familyPlanResult");

  btn.disabled = true;
  btn.innerHTML = `<span class="loading-spinner me-2"></span>Generating family plan…`;
  result.innerHTML = `<div class="text-center py-5"><div class="loading-spinner" style="width:32px;height:32px;border-width:4px"></div><p class="mt-3 text-muted">Crafting personalized nutrition plans for your family… 💚</p></div>`;

  try {
    const res  = await fetch("/api/family-plan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ members: state.familyMembers }),
    });
    const data = await res.json();
    result.innerHTML = `
      <div class="d-flex justify-content-between align-items-center mb-3">
        <h5 class="panel-title mb-0"><i class="bi bi-people-fill me-2"></i>Family Nutrition Plan</h5>
        <button class="btn btn-sm btn-outline-secondary" onclick="copyToClipboard('familyPlanText')">
          <i class="bi bi-clipboard me-1"></i>Copy
        </button>
      </div>
      <div id="familyPlanText" class="rendered-response">${renderMarkdown(data.plan || data.error)}</div>`;
  } catch (err) {
    result.innerHTML = `<div class="alert alert-danger">Failed to generate family plan. Please try again.</div>`;
  }

  btn.disabled = false;
  btn.innerHTML = `<i class="bi bi-stars me-2"></i>Generate Family Plan`;
}

// ── Profile ────────────────────────────────────────────────
function initProfile() {
  $("profileForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const profile = buildProfileObject();
    localStorage.setItem("nb-profile", JSON.stringify(profile));

    try {
      await fetch("/api/save-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
    } catch (_) {}

    const alert = $("profileSaveAlert");
    alert.style.display = "block";
    setTimeout(() => { alert.style.display = "none"; }, 4000);
  });

  $("clearProfileBtn")?.addEventListener("click", () => {
    if (!confirm("Clear your profile?")) return;
    ["profName","profAge","profAllergies","profConditions","profNotes"].forEach((id) => {
      const el = $(id); if (el) el.value = "";
    });
    ["profGender","profGoal","profDiet"].forEach((id) => {
      const el = $(id); if (el) el.selectedIndex = 0;
    });
    localStorage.removeItem("nb-profile");
  });
}

function buildProfileObject() {
  return {
    name:              $("profName")?.value.trim() || "User",
    age:               $("profAge")?.value || "",
    gender:            $("profGender")?.value || "",
    goal:              $("profGoal")?.value || "",
    diet_preference:   $("profDiet")?.value || "",
    allergies:         $("profAllergies")?.value.trim() || "none",
    health_conditions: $("profConditions")?.value.trim() || "none",
    notes:             $("profNotes")?.value.trim() || "",
  };
}

function loadProfile() {
  const saved = localStorage.getItem("nb-profile");
  if (!saved) return;
  try {
    const p = JSON.parse(saved);
    if ($("profName"))    $("profName").value = p.name || "";
    if ($("profAge"))     $("profAge").value  = p.age  || "";
    if ($("profGender"))  $("profGender").value = p.gender || "";
    if ($("profGoal"))    $("profGoal").value  = p.goal   || "";
    if ($("profDiet"))    $("profDiet").value  = p.diet_preference || "";
    if ($("profAllergies")) $("profAllergies").value = p.allergies || "";
    if ($("profConditions")) $("profConditions").value = p.health_conditions || "";
    if ($("profNotes"))  $("profNotes").value = p.notes || "";
  } catch (_) {}
}

function getLocalProfile() {
  try {
    return JSON.parse(localStorage.getItem("nb-profile") || "{}");
  } catch (_) { return {}; }
}

// ── Dashboard ──────────────────────────────────────────────
function initDashboard() {
  // Try to load saved macro data
  const saved = localStorage.getItem("nb-macros");
  if (saved) {
    try {
      state.macroData = JSON.parse(saved);
      updateDashboardStats(state.macroData);
    } catch (_) {}
  }
}

function updateDashboardStats(data) {
  $("dashCalories").textContent = data.calories || data.tdee || "—";
  $("dashProtein").textContent  = data.protein_g || "—";
  $("dashCarbs").textContent    = data.carbs_g   || "—";
  $("dashFat").textContent      = data.fat_g     || "—";

  $("legProtein").textContent = `${data.protein_g || 0}g (${data.protein_pct || 0}%)`;
  $("legCarbs").textContent   = `${data.carbs_g   || 0}g (${data.carbs_pct   || 0}%)`;
  $("legFat").textContent     = `${data.fat_g     || 0}g (${data.fat_pct     || 0}%)`;

  localStorage.setItem("nb-macros", JSON.stringify(data));
  drawMacroChart(data);
}

function drawMacroChart(data) {
  const canvas = $("macroChart");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const size  = 180;
  canvas.width = canvas.height = size;

  const values = [data.protein_pct || 25, data.carbs_pct || 50, data.fat_pct || 25];
  const colors = ["#4ade80", "#60a5fa", "#f97316"];
  const total  = values.reduce((a, b) => a + b, 0);

  ctx.clearRect(0, 0, size, size);
  let start = -Math.PI / 2;
  const cx = size / 2, cy = size / 2, r = size / 2 - 10;

  values.forEach((val, i) => {
    const angle = (val / total) * 2 * Math.PI;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, r, start, start + angle);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    start += angle;
  });

  // Center hole (donut)
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.55, 0, 2 * Math.PI);
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim() || "#fff";
  ctx.fill();

  // Center text
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#000";
  ctx.font = `bold ${size * 0.1}px Inter, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${data.calories || "?"} kcal`, cx, cy);
}

// ── Water Tracker ──────────────────────────────────────────
function buildWaterTracker() {
  const container = $("waterGlasses");
  if (!container) return;
  container.innerHTML = "";
  for (let i = 0; i < 8; i++) {
    const glass = document.createElement("div");
    glass.className = `water-glass ${i < state.waterGlasses ? "filled" : ""}`;
    glass.innerHTML = `<div class="fill"></div>`;
    glass.title = `Glass ${i + 1} (300ml)`;
    glass.addEventListener("click", () => toggleWater(i));
    container.appendChild(glass);
  }
  updateWaterProgress();
}

function toggleWater(idx) {
  // Fill up to idx or unfill
  const glasses = $qa(".water-glass");
  let filled = glasses.filter((g) => g.classList.contains("filled")).length;

  if (idx < filled) {
    // Unfill from idx+1 to end
    glasses.slice(idx + 1).forEach((g) => g.classList.remove("filled"));
    state.waterGlasses = idx + 1;
  } else {
    // Fill up to idx
    glasses.slice(0, idx + 1).forEach((g) => g.classList.add("filled"));
    state.waterGlasses = idx + 1;
  }
  localStorage.setItem("nb-water", state.waterGlasses);
  updateWaterProgress();
}

function updateWaterProgress() {
  const ml   = state.waterGlasses * 300;
  const pct  = Math.round((ml / 2400) * 100);
  const bar  = $("waterProgressBar");
  const lbl  = $("waterLabel");
  if (bar) bar.style.width = `${pct}%`;
  if (lbl) lbl.textContent = `${ml} / 2400 ml`;
}

function resetWater() {
  state.waterGlasses = 0;
  localStorage.setItem("nb-water", 0);
  buildWaterTracker();
}

// ── Clipboard ──────────────────────────────────────────────
function copyToClipboard(elementId) {
  const el = $(elementId);
  if (!el) return;
  const text = el.innerText || el.textContent;
  navigator.clipboard.writeText(text).then(() => showToast("✅ Copied to clipboard!")).catch(() => showToast("Failed to copy."));
}

// ── Toast ──────────────────────────────────────────────────
function showToast(message) {
  $("toastMessage").textContent = message;
  const toast = new bootstrap.Toast($("appToast"), { delay: 3500 });
  toast.show();
}

// ── Expose globals ─────────────────────────────────────────
window.removeMember   = removeMember;
window.resetWater     = resetWater;
window.copyToClipboard = copyToClipboard;
