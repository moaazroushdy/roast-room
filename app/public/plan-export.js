/** Interactive Business Plan & HTML Export + Append-Only Founder Memory UI.
 *
 * Self-contained module communicating with /api/memory/* and
 * /api/sessions/:id/business-plan* endpoints.
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[c]));
let currentSessionId = null;
window.addEventListener("roast:state", (e) => {
  const d = e.detail || {};
  if (d.session) currentSessionId = d.session;
  else if (d.type === "reset") currentSessionId = null;
});
function showToast(msg) {
  const t = $("#toast");
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  setTimeout(() => { t.hidden = true; }, 4500);
}
// ------------------------------------------------------------- Business Plan Modal
async function openBusinessPlan(sessionId) {
  const sid = sessionId || currentSessionId || window.__roastSessionId;
  if (!sid) {
    showToast("Open or finish a council session first.");
    return;
  }
  const dlg = $("#planDialog");
  const body = $("#planBody");
  body.innerHTML = '<p class="muted">Building business plan &amp; action playbook...</p>';
  if (!dlg.open) dlg.showModal();
  try {
    const res = await fetch(`/api/sessions/${encodeURIComponent(sid)}/business-plan`).then((r) => r.json());
    if (!res.ok || !res.plan) throw new Error(res.error || "Could not load business plan");
    renderPlanModal(sid, res.plan);
  } catch (err) {
    body.innerHTML = `<p class="muted">Failed to load business plan: ${esc(err.message)}</p>`;
  }
}
function renderPlanModal(sid, plan) {
  const body = $("#planBody");
  const progress = plan.progress || {};
  const tweaks = plan.confidence_system?.tiny_tweaks || [];
  const principles = plan.confidence_system?.principles || [];
  const doneCount = tweaks.filter((t, i) => progress[t.id || `tweak-${i + 1}`]?.completed).length;
  const pct = tweaks.length ? Math.round((doneCount / tweaks.length) * 100) : 0;
  body.innerHTML = `
    <div class="v-top" style="margin-bottom:14px;">
      <div>
        <div class="label">Council Business Plan &amp; Action Playbook</div>
        <h3 style="margin:4px 0 0;">${esc(plan.title)}</h3>
        <small class="muted">${esc(plan.verdictLabel)} · ${esc(plan.recommendedLabel)}</small>
      </div>
      <div class="actions">
        <button class="pill" type="button" data-download-html="${esc(sid)}">Download HTML</button>
      </div>
    </div>
    <div class="wr-grid">
      <div class="wr-card wr-wide">
        <h4>Executive Summary</h4>
        <p>${esc(plan.executive_summary)}</p>
        <div class="wr-grid" style="margin-top:10px;">
          <div><b>Value Proposition:</b> ${esc(plan.value_proposition)}</div>
          <div><b>Target Customer:</b> ${esc(plan.target_customer)}</div>
          <div><b>Pricing &amp; Offer:</b> ${esc(plan.pricing_and_offer)}</div>
          <div><b>Cheapest 7-Day Test:</b> ${esc(plan.cheapest_test || "Run small reversible test")}</div>
        </div>
      </div>
      <div class="wr-card">
        <h4>Marketing Playbook</h4>
        <p><b>Channel:</b> ${esc(plan.marketing_plan?.core_channel)}</p>
        <p><b>Hook:</b> ${esc(plan.marketing_plan?.positioning_hook)}</p>
        <p><b>Cadence:</b> ${esc(plan.marketing_plan?.cadence)}</p>
        <ul>${(plan.marketing_plan?.tactics || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </div>
      <div class="wr-card">
        <h4>Finance &amp; Capital Tips</h4>
        <p><b>Runway Rule:</b> ${esc(plan.finance_plan?.runway_rule)}</p>
        <p><b>Unit Economics:</b> ${esc(plan.finance_plan?.unit_economics_target)}</p>
        <ul>${(plan.finance_plan?.capital_tips || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
      </div>
      <div class="wr-card">
        <h4>30 / 60 / 90-Day Milestones</h4>
        <ul>${(plan.milestones || []).map((m) => `<li><b>${esc(m.window)}:</b> ${esc(m.goal)} <span class="muted">(${esc(m.metric)})</span></li>`).join("")}</ul>
      </div>
      <div class="wr-card">
        <h4>Operator Tips &amp; Guardrails</h4>
        <ul>${(plan.operator_tips || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>
        <p style="margin-top:8px;"><b>Kill criteria:</b> ${esc(plan.kill_criteria)}</p>
      </div>
      <div class="wr-card wr-wide">
        <h4>Action Confidence &amp; Anti-Fear System</h4>
        <p class="wr-note">${esc(plan.confidence_system?.personal_note)}</p>
        <div class="wr-principles">
          ${principles.map((p) => `<div class="wr-principle"><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div>`).join("")}
        </div>
        <h4 style="margin-top:16px;">Tiny Tweaks Action Tracker (${doneCount}/${tweaks.length} · ${pct}% evidence logged)</h4>
        <div class="wr-prob-bar" style="margin-bottom:10px;"><i style="width:${pct}%"></i></div>
        <div class="wr-tweaks">
          ${tweaks.map((t, i) => {
            const tid = t.id || `tweak-${i + 1}`;
            const isDone = Boolean(progress[tid]?.completed);
            return `
              <label class="wr-tweak ${isDone ? "done" : ""}">
                <input type="checkbox" data-plan-tweak="${esc(tid)}" data-step="${esc(t.step)}" ${isDone ? "checked" : ""} />
                <div>
                  <div class="wr-tweak-title">${esc(t.step)}</div>
                  <small class="muted">${esc(t.why_tiny)} · Track: ${esc(t.evidence_metric)}</small>
                </div>
              </label>`;
          }).join("")}
        </div>
      </div>
    </div>
  `;
  body.querySelectorAll("[data-plan-tweak]").forEach((cb) => {
    cb.addEventListener("change", async () => {
      const actionId = cb.getAttribute("data-plan-tweak");
      const step = cb.getAttribute("data-step");
      const completed = cb.checked;
      try {
        const res = await fetch(`/api/sessions/${encodeURIComponent(sid)}/business-plan/action`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ actionId, step, completed }),
        }).then((r) => r.json());
        if (res.ok) {
          plan.progress = res.progress;
          renderPlanModal(sid, plan);
          if (completed) showToast("Win logged to Founder Memory! Evidence builds confidence.");
        }
      } catch {
        showToast("Could not save progress.");
      }
    });
  });
}
function downloadBusinessPlanHtml(sessionId) {
  const sid = sessionId || currentSessionId || window.__roastSessionId;
  if (!sid) {
    showToast("Open or finish a council session first.");
    return;
  }
  const a = document.createElement("a");
  a.href = `/api/sessions/${encodeURIComponent(sid)}/business-plan.html?download=1`;
  a.download = `Roast-Room-Business-Plan-${sid}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
// ------------------------------------------------------------- Founder Memory Modal
async function openMemoryModal() {
  const dlg = $("#memoryDialog");
  const body = $("#memoryBody");
  body.innerHTML = '<p class="muted">Loading your persistent Founder Memory...</p>';
  if (!dlg.open) dlg.showModal();
  try {
    const data = await fetch("/api/memory").then((r) => r.json());
    renderMemoryModal(data);
  } catch (err) {
    body.innerHTML = `<p class="muted">Failed to load memory: ${esc(err.message)}</p>`;
  }
}
function renderMemoryModal(data) {
  const body = $("#memoryBody");
  const p = data.profile || {};
  const projects = data.projects || [];
  const entries = (data.entries || []).slice().reverse();
  const stats = data.stats || { totalEntries: entries.length, evidenceWins: 0, projectsCount: projects.length };
  body.innerHTML = `
    <div class="v-top" style="margin-bottom:14px;">
      <div>
        <div class="label">Persistent Append-Only Council Memory</div>
        <h3 style="margin:4px 0 0;">My Goals, Self &amp; Projects</h3>
        <small class="muted">${stats.totalEntries} memory notes · ${stats.evidenceWins} action evidence wins · ${stats.projectsCount} projects (smartly retrieved per debate)</small>
      </div>
    </div>
    <div class="wr-grid">
      <form class="wr-card" id="memProfileForm">
        <h4>Core Profile &amp; Goals</h4>
        <label class="wr-lbl">Name <input class="wr-input" name="name" value="${esc(p.name)}" placeholder="Your name"></label>
        <label class="wr-lbl">Role / Identity <input class="wr-input" name="role" value="${esc(p.role)}" placeholder="e.g. Solo founder, B2B ERP & AI builder"></label>
        <label class="wr-lbl">About Me <textarea class="wr-input" name="bio" rows="2" placeholder="Background, skills, style">${esc(p.bio)}</textarea></label>
        <label class="wr-lbl">Goals (one per line) <textarea class="wr-input" name="goals" rows="3" placeholder="e.g. Reach $20k MRR without burning out">${esc((p.goals || []).join("\n"))}</textarea></label>
        <label class="wr-lbl">Constraints (one per line) <textarea class="wr-input" name="constraints" rows="2" placeholder="e.g. 2 days/week available, $15k cash floor">${esc((p.constraints || []).join("\n"))}</textarea></label>
        <label class="wr-lbl">Strengths (one per line) <textarea class="wr-input" name="strengths" rows="2" placeholder="e.g. Deep engineering, fast prototyping">${esc((p.strengths || []).join("\n"))}</textarea></label>
        <button class="pill" type="submit" style="margin-top:8px;">Save Profile</button>
      </form>
      <div class="wr-card">
        <h4>Append Note or Evidence Win (Append-Only)</h4>
        <form id="memAppendForm" style="display:grid;gap:8px;margin-bottom:14px;">
          <select class="wr-select" name="category">
            <option value="goal">New Goal / Priority</option>
            <option value="self">About Me / Mindset / Fear</option>
            <option value="project">Project Update</option>
            <option value="evidence">Evidence Win (Action Taken!)</option>
          </select>
          <textarea class="wr-input" name="text" rows="2" placeholder="Add a goal, reflection, project update, or action win..." required></textarea>
          <input class="wr-input" name="tags" placeholder="Tags (comma separated, optional)">
          <button class="pill" type="submit">Append to Memory</button>
        </form>
        <h4>Add / Update Project</h4>
        <form id="memProjectForm" style="display:grid;gap:8px;">
          <input class="wr-input" name="name" placeholder="Project name" required>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <input class="wr-input" name="stage" placeholder="Stage (e.g. MVP, Live)">
            <input class="wr-input" name="metrics" placeholder="Metrics (e.g. $5k MRR)">
          </div>
          <input class="wr-input" name="notes" placeholder="Key context for the council">
          <button class="ghost" type="submit">Save Project</button>
        </form>
      </div>
      <div class="wr-card">
        <h4>Projects (${projects.length})</h4>
        ${projects.length ? `<ul>${projects.map((pr) => `<li><b>${esc(pr.name)}</b> [${esc(pr.stage)}] ${pr.metrics ? `· ${esc(pr.metrics)}` : ""}<br><small class="muted">${esc(pr.notes)}</small></li>`).join("")}</ul>` : '<p class="muted">No projects added yet.</p>'}
      </div>
      <div class="wr-card">
        <h4>Memory Timeline (Newest First)</h4>
        <div style="max-height:240px;overflow-y:auto;">
          ${entries.length ? `<ul>${entries.slice(0, 25).map((e) => `<li><span class="wr-badge ok">${esc(e.category)}</span> <small class="muted">${esc((e.timestamp || "").slice(0, 10))}</small><br>${esc(e.text)}</li>`).join("")}</ul>` : '<p class="muted">No appended notes yet. Every council verdict and completed tiny tweak is logged here.</p>'}
        </div>
      </div>
    </div>
  `;
  $("#memProfileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    const res = await fetch("/api/memory/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => r.json());
    if (res.ok) {
      showToast("Profile & goals saved to Founder Memory.");
      openMemoryModal();
    } else {
      showToast(res.error || "Could not save profile.");
    }
  });
  $("#memAppendForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    const res = await fetch("/api/memory/append", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        category: payload.category,
        text: payload.text,
        tags: String(payload.tags || "").split(",").map((x) => x.trim()).filter(Boolean),
      }),
    }).then((r) => r.json());
    if (res.ok) {
      showToast("Appended to Founder Memory.");
      openMemoryModal();
    } else {
      showToast(res.error || "Could not append entry.");
    }
  });
  $("#memProjectForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = Object.fromEntries(fd.entries());
    const res = await fetch("/api/memory/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => r.json());
    if (res.ok) {
      showToast("Project saved to Founder Memory.");
      openMemoryModal();
    } else {
      showToast(res.error || "Could not save project.");
    }
  });
}
// ------------------------------------------------------------- Event wiring
$("#memoryBtn")?.addEventListener("click", openMemoryModal);
$("#planBtn")?.addEventListener("click", () => openBusinessPlan());
document.addEventListener("click", (e) => {
  const planBtn = e.target.closest("[data-open-plan]");
  if (planBtn) {
    const sid = planBtn.getAttribute("data-open-plan");
    if ($("#historyDialog")?.open) $("#historyDialog").close();
    openBusinessPlan(sid);
    return;
  }
  const htmlBtn = e.target.closest("[data-download-html]");
  if (htmlBtn) {
    const sid = htmlBtn.getAttribute("data-download-html");
    downloadBusinessPlanHtml(sid);
  }
});


