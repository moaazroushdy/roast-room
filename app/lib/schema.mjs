/** Zero-dependency runtime validators for the Roast Room wire contracts.
 *
 * Each validator returns { valid: boolean, errors: string[] }.
 */
const ALLOWED_LABELS = ["GO", "GO WITH CONDITIONS", "RESHAPE", "WAIT", "DON'T DO IT"];
const ALLOWED_RUIN = ["none", "possible", "likely"];
const ALLOWED_DOOR = ["one-way", "two-way"];
function required(obj, key) {
  const v = obj[key];
  return v !== undefined && v !== null && v !== "";
}
function inRange(n, lo, hi) {
  return typeof n === "number" && !Number.isNaN(n) && n >= lo && n <= hi;
}
/** Validate the council setup / brief payload. */
export function validateBrief(brief) {
  const errors = [];
  if (!brief || typeof brief !== "object") return { valid: false, errors: ["brief must be an object"] };
  if (!required(brief, "title") || typeof brief.title !== "string") errors.push("title required (string)");
  if (!required(brief, "decision") || typeof brief.decision !== "string") errors.push("decision required (string)");
  if (!required(brief, "brief") || typeof brief.brief !== "string") errors.push("brief required (string)");
  if (!Array.isArray(brief.options) || brief.options.length < 2 || brief.options.length > 4) {
    errors.push("options must be an array of 2 to 4");
  } else {
    const seen = new Set();
    for (const o of brief.options) {
      if (!o || typeof o !== "object") { errors.push("each option must be an object"); continue; }
      if (!["A", "B", "C", "D"].includes(o.id)) errors.push(`option id "${o.id}" must be A, B, C, or D`);
      if (seen.has(o.id)) errors.push(`duplicate option id "${o.id}"`);
      seen.add(o.id);
      if (!required(o, "label") || typeof o.label !== "string") errors.push(`option ${o.id} label required (string)`);
    }
  }
  if (!Array.isArray(brief.assumptions)) errors.push("assumptions must be an array");
  else for (const a of brief.assumptions) if (typeof a !== "string") errors.push("each assumption must be a string");
  if (!brief.weights || typeof brief.weights !== "object" || Array.isArray(brief.weights)) {
    errors.push("weights must be an object of { seatKey: { weight, reason } }");
  } else {
    for (const seat of Object.keys(brief.weights)) {
      const w = brief.weights[seat];
      if (!w || typeof w !== "object") { errors.push(`weight for ${seat} must be an object`); continue; }
      if (!inRange(w.weight, 1, 3)) errors.push(`weight for ${seat} must be integer 1 to 3`);
      if (!required(w, "reason") || typeof w.reason !== "string") errors.push(`weight for ${seat} reason required (string)`);
    }
  }
  if (!Array.isArray(brief.seats) || brief.seats.length === 0) errors.push("seats must be a non-empty array");
  else for (const s of brief.seats) if (typeof s !== "string") errors.push("each seat must be a string");
  return { valid: errors.length === 0, errors };
}
/** Validate a parsed seat card. Accepts either scalar optionScores (0..10) or
 * 3-point range objects { low, base, high }. */
export function validateSeatCard(card, optionIds = []) {
  const errors = [];
  if (!card || typeof card !== "object") return { valid: false, errors: ["card must be an object"] };
  if (!required(card, "seat") || typeof card.seat !== "string") errors.push("seat required (string)");
  if (!required(card, "stance") || typeof card.stance !== "string") errors.push("stance required (string)");
  if (!Array.isArray(optionIds) || optionIds.length === 0) {
    errors.push("optionIds must be a non-empty array");
  } else if (!card.optionScores || typeof card.optionScores !== "object") {
    errors.push("optionScores required (object)");
  } else {
    for (const id of optionIds) {
      if (!(id in card.optionScores)) {
        errors.push(`optionScores missing option ${id}`);
      } else {
        const raw = card.optionScores[id];
        const v = typeof raw === "object" && raw !== null ? raw.base : raw;
        if (!inRange(v, 0, 10)) errors.push(`optionScores.${id} must be number 0 to 10, got ${JSON.stringify(raw)}`);
      }
    }
    for (const id of Object.keys(card.optionScores)) {
      if (!optionIds.includes(id)) errors.push(`optionScores has unknown option ${id}`);
    }
  }
  if (card.pillarScore !== undefined && card.pillarScore !== null && !inRange(card.pillarScore, 0, 10)) {
    errors.push("pillarScore must be 0 to 10");
  }
  if (card.confidence !== undefined && card.confidence !== null && !inRange(card.confidence, 0, 5)) {
    errors.push("confidence must be 0 to 5");
  }
  if (card.ruinRisk !== undefined && card.ruinRisk !== "" && !ALLOWED_RUIN.includes(card.ruinRisk)) {
    errors.push(`ruinRisk must be one of ${ALLOWED_RUIN.join(", ")}`);
  }
  if (card.door !== undefined && card.door !== "" && !ALLOWED_DOOR.includes(card.door)) {
    errors.push(`door must be one of ${ALLOWED_DOOR.join(", ")}`);
  }
  return { valid: errors.length === 0, errors };
}
/** Validate one crux entry. */
export function validateCrux(crux) {
  const errors = [];
  if (!crux || typeof crux !== "object") return { valid: false, errors: ["crux must be an object"] };
  if (!required(crux, "question") || typeof crux.question !== "string") errors.push("question required (string)");
  if (!Array.isArray(crux.sides)) errors.push("sides must be an array");
  else {
    for (const s of crux.sides) {
      if (!s || typeof s !== "object") { errors.push("each side must be an object"); continue; }
      if (!required(s, "position") || typeof s.position !== "string") errors.push("side position required (string)");
      if (!Array.isArray(s.seats)) errors.push(`side "${s.position}" seats must be an array`);
      else for (const seat of s.seats) if (typeof seat !== "string") errors.push(`side "${s.position}" has non-string seat`);
    }
  }
  return { valid: errors.length === 0, errors };
}
/** Validate the Chair's verdict. */
export function validateVerdict(verdict, optionIds = []) {
  const errors = [];
  if (!verdict || typeof verdict !== "object") return { valid: false, errors: ["verdict must be an object"] };
  if (!ALLOWED_LABELS.includes(verdict.label)) errors.push(`label must be one of ${ALLOWED_LABELS.join(", ")}`);
  if (!required(verdict, "call") || typeof verdict.call !== "string") errors.push("call required (string)");
  if (!optionIds.includes(verdict.recommended)) errors.push(`recommended "${verdict.recommended}" not a valid option id`);
  if (!Array.isArray(optionIds) || optionIds.length === 0) {
    errors.push("optionIds must be a non-empty array");
  } else if (!verdict.scores || typeof verdict.scores !== "object") {
    errors.push("scores required (object)");
  } else {
    for (const id of optionIds) {
      if (!(id in verdict.scores)) {
        errors.push(`scores missing option ${id}`);
      } else {
        const v = verdict.scores[id];
        const num = typeof v === "number" ? v : (v && typeof v.score === "number" ? v.score : null);
        if (num === null || !inRange(num, 0, 10)) errors.push(`scores.${id} must be number 0 to 10, got ${JSON.stringify(v)}`);
      }
    }
  }
  if (verdict.confidence !== undefined && verdict.confidence !== null && !inRange(verdict.confidence, 0, 10)) {
    errors.push("confidence must be 0 to 10");
  }
  if (!Array.isArray(verdict.why)) errors.push("why must be an array");
  else {
    for (const w of verdict.why) {
      if (!w || typeof w !== "object") { errors.push("each why entry must be an object"); continue; }
      if (!required(w, "point") || typeof w.point !== "string") errors.push("why point required (string)");
      if (!required(w, "seat") || typeof w.seat !== "string") errors.push("why seat required (string)");
      if (!required(w, "framework") || typeof w.framework !== "string") errors.push("why framework required (string)");
    }
  }
  if (!Array.isArray(verdict.conditions)) errors.push("conditions must be an array");
  if (!Array.isArray(verdict.next_steps)) errors.push("next_steps must be an array");
  if (!required(verdict, "cheapest_test") || typeof verdict.cheapest_test !== "string") errors.push("cheapest_test required (string)");
  if (!required(verdict, "kill_criteria") || typeof verdict.kill_criteria !== "string") errors.push("kill_criteria required (string)");
  return { valid: errors.length === 0, errors };
}


