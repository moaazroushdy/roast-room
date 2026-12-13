// The Roast Room verdict & business plan as a branded PDF, built in the browser
// with a vendored jsPDF, so the room still needs nothing installed.
const C = {
  ink: [7, 18, 28], soft: [55, 68, 82], mute: [112, 124, 138], rule: [226, 231, 237],
  tint: [243, 246, 249], track: [228, 233, 239], accent: [55, 189, 248], white: [255, 255, 255],
};
const LABEL = { go: [63, 207, 142], amber: [255, 144, 37], red: [255, 90, 79] };
const labelColor = (l) => (/DON'T/.test(l) ? LABEL.red : /RESHAPE|WAIT/.test(l) ? LABEL.amber : LABEL.go);
const CONFIDENCE_PRINCIPLES = [
  ["Confidence comes from evidence", "Your brain gathers data from your actions. Once you successfully do something, even if you were terrified, your brain realizes you survived and can handle it again."],
  ["Track your progress", "To fight negative narratives, maintain a system that tracks your actions, not just your moods. Objective data helps you see progress that isn't always obvious day-to-day."],
  ["Start with tiny tweaks", "Avoid burnout and self-doubt by breaking big goals into tasks so small they are impossible to fail. Consistent small wins build the momentum needed for larger achievements."],
  ["Emotion follows motion", "Do not wait for fear to vanish before starting. Accept that your brain is wired for survival, not comfort. By being willing to remain uncomfortable while taking action, you prove to yourself that you can move forward despite fear."],
  ["Carry the fear", "Instead of trying to eliminate fear, treat it as something you can carry with you while you do the hard things anyway."],
];
let libReady = null;
function loadLib() {
  if (window.jspdf) return Promise.resolve();
  libReady ??= new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "/vendor/jspdf.umd.min.js";
    s.onload = res;
    s.onerror = () => rej(new Error("could not load the PDF library"));
    document.head.appendChild(s);
  });
  return libReady;
}
const fileCache = {};
async function fetchBase64(url) {
  if (fileCache[url]) return fileCache[url];
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return (fileCache[url] = btoa(bin));
}
async function addFonts(doc) {
  for (const [file, style] of [["Montserrat-Regular.ttf", "normal"], ["Montserrat-SemiBold.ttf", "semibold"], ["Montserrat-Bold.ttf", "bold"]]) {
    doc.addFileToVFS(file, await fetchBase64(`/brand/fonts/${file}`));
    doc.addFont(file, "Montserrat", style);
  }
}
const clean = (t) => String(t ?? "").replace(/\s*\((?:S\d+|source[^)]*)[^)]*\)/gi, "").replace(/\*\*/g, "").replace(/[—–]/g, ", ").replace(/\s+/g, " ").trim();
const dateLine = (id) => {
  const m = String(id || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
};
export async function downloadVerdictPdf({ setup, verdict: ev, businessPlan = null, byKey, id }) {
  await loadLib();
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "pt", format: "letter", compress: true });
  await addFonts(doc);
  const logo = "data:image/png;base64," + (await fetchBase64("/brand/ais-horizontal-on-light.png"));
  const v = ev.verdict;
  const seats = ev.seats || [];
  const options = setup.options || [];
  const seatKey = (x) => {
    const t = String(x || "").toLowerCase().trim();
    return Object.values(byKey).find((s) => s.key === t.replace(/\s+/g, "") || s.short.toLowerCase() === t || s.name.toLowerCase() === t || t.includes(s.name.split(" ").pop().toLowerCase()))?.key;
  };
  const who = (x) => byKey[seatKey(x)]?.name || x || "";
  const W = 612, H = 792, M = 54, CW = W - M * 2;
  let y = M;
  const font = (size, style = "normal", color = C.ink) => { doc.setFont("Montserrat", style); doc.setFontSize(size); doc.setTextColor(...color); };
  const lines = (text, width, size, style = "normal") => { font(size, style); return doc.splitTextToSize(clean(text), width); };
  const lh = (size) => size * 1.42;
  const ensure = (h) => { if (y + h > H - 64) { doc.addPage(); y = M; } };
  const para = (text, { size = 10.5, style = "normal", color = C.soft, x = M, width = CW, gap = 6 } = {}) => {
    const ls = lines(text, width, size, style);
    ensure(ls.length * lh(size));
    font(size, style, color);
    doc.text(ls, x, y + size, { lineHeightFactor: 1.42 });
    y += ls.length * lh(size) + gap;
  };
  const kicker = (text) => { font(8, "semibold", C.mute); doc.setCharSpace(1.2); doc.text(text.toUpperCase(), M, y + 8); doc.setCharSpace(0); y += 16; };
  const section = (title, keep = 70) => {
    ensure(48 + keep);
    y += 10;
    doc.setDrawColor(...C.rule); doc.setLineWidth(0.75); doc.line(M, y, W - M, y);
    y += 16;
    font(12.5, "bold", C.ink); doc.text(title, M, y + 10);
    y += 22;
  };
  const bullet = (label, text) => {
    const pre = label ? (/[?!.:]$/.test(label.trim()) ? `${label.trim()} ` : `${label}: `) : "";
    font(10.5, "semibold");
    if (pre && doc.getTextWidth(pre) > CW * 0.4) {
      const head = lines(label, CW - 14, 10.5, "semibold");
      const body = lines(text, CW - 14, 10.5);
      ensure((head.length + body.length) * lh(10.5) + 4);
      doc.setFillColor(...C.accent); doc.circle(M + 3, y + 6.6, 2.2, "F");
      font(10.5, "semibold", C.ink); doc.text(head, M + 14, y + 10.5, { lineHeightFactor: 1.42 });
      y += head.length * lh(10.5);
      font(10.5, "normal", C.soft); doc.text(body, M + 14, y + 10.5, { lineHeightFactor: 1.42 });
      y += body.length * lh(10.5) + 5;
      return;
    }
    const preW = pre ? doc.getTextWidth(pre) : 0;
    const body = lines(text, CW - 14 - preW, 10.5);
    const rest = body.length > 1 ? lines(body.slice(1).join(" "), CW - 14, 10.5) : [];
    ensure((1 + rest.length) * lh(10.5) + 4);
    doc.setFillColor(...C.accent); doc.circle(M + 3, y + 6.6, 2.2, "F");
    if (pre) { font(10.5, "semibold", C.ink); doc.text(pre, M + 14, y + 10.5); }
    font(10.5, "normal", C.soft);
    doc.text(body[0] || "", M + 14 + preW, y + 10.5);
    if (rest.length) doc.text(rest, M + 14, y + 10.5 + lh(10.5), { lineHeightFactor: 1.42 });
    y += (1 + rest.length) * lh(10.5) + 5;
  };
  // ---------------------------------------------------------------- header
  doc.addImage(logo, "PNG", M, y, 62, 62 * 374 / 900, "ais-logo", "SLOW");
  font(15, "bold", C.ink); doc.text("Roast Room", W - M, y + 12, { align: "right" });
  font(8.5, "normal", C.mute); doc.text(`Executive Decision & Business Plan · ${dateLine(id)}`, W - M, y + 25, { align: "right" });
  y += 40;
  doc.setDrawColor(...C.ink); doc.setLineWidth(1.2); doc.line(M, y, W - M, y);
  y += 26;
  // ---------------------------------------------------------------- the decision
  kicker("The decision");
  const title = lines(setup.title || "Untitled decision", CW, 22, "bold");
  font(22, "bold", C.ink); doc.text(title, M, y + 20, { lineHeightFactor: 1.18 });
  y += title.length * 22 * 1.18 + 8;
  const n = seats.length || (setup.seats || []).length;
  const rounds = v.votes ? 3 : 2;
  para(`${setup.mode === "quick" ? "Quick council" : "Full council"} · ${n} advisors · ${rounds} rounds`, { size: 9.5, color: C.mute, gap: 4 });
  if (setup.decision) para(setup.decision, { size: 10.5, color: C.soft, gap: 8 });
  // ---------------------------------------------------------------- the verdict box
  const label = String(v.label || "").toUpperCase();
  font(13, "bold");
  const badgeW = doc.getTextWidth(label) + 24;
  const callLines = lines(v.call, CW - 32, 12.5, "semibold");
  const meta = [
    `Confidence ${v.confidence ?? "-"}/10`,
    v.spread != null ? `Spread ${v.spread}` : "",
    v.votes ? `${v.votes.endorse || 0} endorse, ${v.votes.amend || 0} amend, ${v.votes.dissent || 0} dissent` : "",
  ].filter(Boolean).join(" · ");
  const boxH = 16 + 28 + 12 + callLines.length * lh(12.5) + 8 + 14 + 14;
  ensure(boxH + 10);
  y += 6;
  doc.setFillColor(...C.tint); doc.roundedRect(M, y, CW, boxH, 10, 10, "F");
  doc.setFillColor(...labelColor(label)); doc.roundedRect(M + 16, y + 16, badgeW, 28, 7, 7, "F");
  font(13, "bold", C.ink); doc.text(label, M + 16 + 12, y + 16 + 19);
  font(8, "semibold", C.mute); doc.setCharSpace(1.2); doc.text("THE COUNCIL'S CALL", M + 16 + badgeW + 12, y + 16 + 17.5); doc.setCharSpace(0);
  let by = y + 16 + 28 + 12;
  font(12.5, "semibold", C.ink); doc.text(callLines, M + 16, by + 12.5, { lineHeightFactor: 1.42 });
  by += callLines.length * lh(12.5) + 8;
  font(9.5, "normal", C.mute); doc.text(meta, M + 16, by + 9.5);
  y += boxH + 8;
  if (v.override_note) para(`Rule override: ${v.override_note}`, { size: 9.5, style: "semibold", color: LABEL.amber });
  // ---------------------------------------------------------------- scores
  section("Scores & Quantitative Audit");
  const best = v.recommended;
  const optStats = v.optimization;
  for (const o of options) {
    const sc = v.scores?.[o.id]?.score;
    const prob = optStats?.probBest?.[o.id];
    const p10 = optStats?.p10Downside?.[o.id];
    const isBest = o.id === best;
    const optSuffix = prob != null ? ` (${Math.round(prob * 100)}% win, P10 ${p10})` : "";
    const lab = lines(o.label + optSuffix, CW - 200, 10.5, isBest ? "semibold" : "normal");
    const rowH = Math.max(24, lab.length * lh(10.5) + 6);
    ensure(rowH + 6);
    doc.setFillColor(...(isBest ? C.ink : C.track)); doc.roundedRect(M, y, 20, 20, 5, 5, "F");
    font(10, "bold", isBest ? C.white : C.soft); doc.text(o.id, M + 10, y + 13.8, { align: "center" });
    font(10.5, isBest ? "semibold" : "normal", C.ink); doc.text(lab, M + 30, y + 13.5, { lineHeightFactor: 1.42 });
    const bx = W - M - 170, bw = 120;
    doc.setFillColor(...C.track); doc.roundedRect(bx, y + 8, bw, 5, 2.5, 2.5, "F");
    if (typeof sc === "number") { doc.setFillColor(...(isBest ? C.accent : [150, 205, 235])); doc.roundedRect(bx, y + 8, Math.max(5, bw * sc / 10), 5, 2.5, 2.5, "F"); }
    font(14, "bold", C.ink); doc.text(typeof sc === "number" ? String(sc) : "-", W - M, y + 15, { align: "right" });
    if (isBest) { font(7.5, "semibold", C.accent); doc.text("RECOMMENDED", bx, y + 24); }
    y += rowH + 6;
  }
  if (optStats?.sensitivity?.[0]?.note) {
    para(`Break-even sensitivity: ${optStats.sensitivity[0].note}`, { size: 9, color: C.mute, gap: 4 });
  }
  if (v.why?.length) { section("Why the council landed here"); for (const w of v.why.slice(0, 3)) bullet(who(w.seat), w.point); }
  if (seats.length) {
    section("How each advisor scored it", 18 + seats.length * 22);
    const showVote = Boolean(v.votes);
    const cols = [{ t: "Advisor", w: 150 }, { t: "Weight", w: 52, c: true }, ...options.map((o) => ({ t: o.id, w: 40, c: true })), ...(showVote ? [{ t: "Vote", w: 70 }] : [])];
    const head = () => {
      let x = M; font(8, "semibold", C.mute);
      for (const c of cols) { doc.text(c.t.toUpperCase(), c.c ? x + c.w / 2 : x, y + 8, c.c ? { align: "center" } : undefined); x += c.w; }
      y += 14; doc.setDrawColor(...C.rule); doc.setLineWidth(0.75); doc.line(M, y, W - M, y); y += 4;
    };
    ensure(40); head();
    for (const s of seats) {
      if (y + 22 > H - 64) { doc.addPage(); y = M; head(); }
      const info = byKey[s.key] || {};
      let x = M;
      font(10, "semibold", C.ink); doc.text(info.name || s.key, x, y + 13); x += cols[0].w;
      font(10, "normal", C.soft); doc.text(String(s.weight ?? "-"), x + cols[1].w / 2, y + 13, { align: "center" }); x += cols[1].w;
      for (const o of options) { font(10, "semibold", C.ink); doc.text(String(s.optionScores?.[o.id] ?? "-"), x + 20, y + 13, { align: "center" }); x += 40; }
      if (showVote) { font(9.5, "normal", C.soft); doc.text(String(s.stance || "endorse").replace(/^./, (c) => c.toUpperCase()), x, y + 13); }
      y += 20; doc.setDrawColor(...C.rule); doc.line(M, y, W - M, y); y += 2;
    }
  }
  if (v.conditions?.length) {
    section("Hard Conditions Before Commitment");
    v.conditions.forEach((c, idx) => bullet(`Condition ${idx + 1}`, c));
  }
  if (v.minority?.quote) {
    section("Watch out");
    para(`${who(v.minority.seat)}: "${clean(v.minority.quote)}"`, { size: 10.5, style: "semibold", color: C.ink, gap: 4 });
    if (v.minority.would_have_to_be_true) para(`For this to be right: ${v.minority.would_have_to_be_true}`, { size: 9.5, color: C.mute });
  }
  if (v.next_steps?.length || v.cheapest_test || v.kill_criteria) {
    section("What to do next");
    for (const s of (v.next_steps || []).slice(0, 3)) bullet(s.when, s.action);
    if (v.cheapest_test) bullet("Cheapest test", v.cheapest_test);
    if (v.kill_criteria) bullet("Kill it if", v.kill_criteria);
    if (v.revisit) bullet("Revisit", v.revisit);
  }
  // ---------------------------------------------------------------- Business Plan, Marketing & Finance Tips
  if (businessPlan) {
    section("Business Plan & Marketing Playbook");
    if (businessPlan.executive_summary) para(businessPlan.executive_summary, { size: 10.5, style: "semibold", color: C.ink });
    if (businessPlan.value_proposition) bullet("Value proposition", businessPlan.value_proposition);
    if (businessPlan.target_customer) bullet("Target customer", businessPlan.target_customer);
    if (businessPlan.pricing_and_offer) bullet("Offer & pricing", businessPlan.pricing_and_offer);
    if (businessPlan.marketing_plan?.core_channel) bullet("Core channel", businessPlan.marketing_plan.core_channel);
    if (businessPlan.marketing_plan?.positioning_hook) bullet("Positioning hook", businessPlan.marketing_plan.positioning_hook);
    for (const t of (businessPlan.marketing_plan?.tactics || []).slice(0, 3)) bullet("Marketing move", t);
    section("Finance & Operator Tips");
    if (businessPlan.finance_plan?.runway_rule) bullet("Runway rule", businessPlan.finance_plan.runway_rule);
    if (businessPlan.finance_plan?.unit_economics_target) bullet("Unit economics", businessPlan.finance_plan.unit_economics_target);
    for (const f of (businessPlan.finance_plan?.capital_tips || []).slice(0, 3)) bullet("Finance tip", f);
    for (const op of (businessPlan.operator_tips || []).slice(0, 3)) bullet("Operator tip", op);
  }
  // ---------------------------------------------------------------- Action Confidence & Anti-Fear Rules
  section("Action Confidence System (Start Without Waiting for Fear to Vanish)");
  if (businessPlan?.confidence_system?.personal_note) {
    para(businessPlan.confidence_system.personal_note, { size: 10, style: "semibold", color: C.ink });
  }
  for (const [heading, desc] of CONFIDENCE_PRINCIPLES) bullet(heading, desc);
  if (businessPlan?.confidence_system?.tiny_tweaks?.length) {
    section("Tiny Tweaks (Impossible-to-Fail Starting Steps)");
    for (const tw of businessPlan.confidence_system.tiny_tweaks) {
      bullet("Micro-action", `${tw.step} (Track: ${tw.evidence_metric})`);
    }
  }
  if (v.fights?.length) { section("Where they fought"); for (const f of v.fights.slice(0, 3)) bullet(f.crux, f.story); }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...C.rule); doc.setLineWidth(0.75); doc.line(M, H - 46, W - M, H - 46);
    font(7.5, "semibold", C.mute);
    const tag = `Roast Room by AI Automation Society · ${p} of ${pages}`;
    const tagW = doc.getTextWidth(tag);
    doc.text(tag, W - M, H - 34, { align: "right" });
    font(7.5, "normal", C.mute);
    doc.text(doc.splitTextToSize(v.disclaimer || "Simulated advisors built from each person's public work. They are not the people and do not speak for them.", CW - tagW - 24), M, H - 34, { lineHeightFactor: 1.35 });
  }
  const name = `Roast Room - ${String(setup.title || id || "verdict").replace(/[\\/:*?"<>|]+/g, "").slice(0, 80)}.pdf`;
  doc.save(name);
  return name;
}


