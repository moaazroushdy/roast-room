#!/usr/bin/env node
/** Idempotently ensures the production seats (red-team, quant-auditor,
 * egyptian-industrialist, middleeast-saas) are registered in roster.json
 * without altering existing seats, `board`, or `default` preferences. */
import fs from "node:fs";
import { ROSTER } from "../lib/env.mjs";
const NEW_SEATS = [
  {
    key: "red-team",
    name: "Red Team",
    short: "Red Team",
    initials: "RT",
    slug: "red-team",
    pillar: "Adversarial Pre-Mortem",
    question: "If this fails catastrophically in 6 months, why did it happen?",
    dimension: "Pre-mortem failure resistance",
    color: "#ff5a4f",
  },
  {
    key: "quant-auditor",
    name: "Quant Auditor",
    short: "Quant",
    initials: "QA",
    slug: "quant-auditor",
    pillar: "Unit Economics and Runway Audit",
    question: "Do the unit economics and cash-trough math survive a P10 downside?",
    dimension: "Unit economics & runway safety",
    color: "#37bdf8",
  },
  {
    key: "egyptian-industrialist",
    name: "Egyptian Industrialist",
    short: "Industrialist",
    initials: "EI",
    slug: "egyptian-industrialist",
    pillar: "Egyptian manufacturing and ERP market",
    question: "Will an Egyptian factory owner actually write a check for this, and at what price in EGP?",
    dimension: "Egyptian factory demand and EGP fit",
    color: "#c9a227",
  },
  {
    key: "middleeast-saas",
    name: "Middle East SaaS",
    short: "ME SaaS",
    initials: "MS",
    slug: "middleeast-saas",
    pillar: "Middle East SaaS and regional B2B",
    question: "Can a regional SaaS seller close Egyptian factories at this price, on these terms, in this sales cycle?",
    dimension: "Regional B2B terms and sales cycle",
    color: "#22b8a0",
  },
];
const roster = JSON.parse(fs.readFileSync(ROSTER, "utf8"));
roster.seats = roster.seats || [];
let added = 0;
for (const seat of NEW_SEATS) {
  if (!roster.seats.some((s) => s.key === seat.key)) {
    roster.seats.push(seat);
    added++;
  }
}
const tmp = `${ROSTER}.tmp`;
fs.writeFileSync(tmp, JSON.stringify(roster, null, 2) + "\n", "utf8");
fs.renameSync(tmp, ROSTER);
console.log(`Roster ready (${roster.seats.length} total seats; added ${added} new seat(s)).`);


