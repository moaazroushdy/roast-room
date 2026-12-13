import assert from "node:assert";
import { normalizeSides } from "../app/lib/watch.mjs";
// RED: these assertions fail before normalizeSides exists / behaves correctly.
assert.deepStrictEqual(normalizeSides([
  { position: "Yes", seats: ["bezos", "graham"] },
  { position: "No", seats: ["hormozi"] },
]), [
  { position: "Yes", seats: ["bezos", "graham"] },
  { position: "No", seats: ["hormozi"] },
], "array form passes through");
assert.deepStrictEqual(normalizeSides({
  pro: ["bezos", "garyvee"],
  con: ["buffett", "graham"],
}), [
  { position: "pro", seats: ["bezos", "garyvee"] },
  { position: "con", seats: ["buffett", "graham"] },
], "object form {pro:[],con:[]} normalizes to array");
assert.deepStrictEqual(normalizeSides({
  pro: ["Hormozi", "Gary V", "Bezos"],
  con: ["Sara", "Graham", "Buffett", "Martell"],
}), [
  { position: "pro", seats: ["hormozi", "garyvee", "bezos"] },
  { position: "con", seats: ["blakely", "graham", "buffett", "martell"] },
], "object form maps display names to seat keys");
assert.deepStrictEqual(normalizeSides(undefined), [], "undefined returns empty");
assert.deepStrictEqual(normalizeSides(null), [], "null returns empty");
assert.deepStrictEqual(normalizeSides({}), [], "empty object returns empty");
console.log("ALL TESTS PASSED");



