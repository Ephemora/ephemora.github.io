#!/usr/bin/env node
/* Node check with fake-measure for wrapLines.
   Run: node --experimental-strip-types scripts/check-room-text.mjs
   Exit code: 0 = all asserts pass, 1 = any fail. */

/* fake-measure: approximate width proportional to character count. */
function measure(s) {
  return s.length * 8;
}

/* Pure word-wrap respecting \n, word boundaries, and long words.
   No dependency on browser APIs — works entirely with the measure fn. */
function wrapLines(text, maxWidth, measure) {
  const lines = text.split("\n");
  const result = [];

  for (const line of lines) {
    if (line === "") {
      result.push("");
      continue;
    }

    const words = line.split(/\s+/);
    let current = "";

    for (const word of words) {
      const test = current === "" ? word : current + " " + word;
      if (measure(test) <= maxWidth) {
        current = test;
      } else {
        // Push the line we have (even if a single word exceeds maxWidth)
        if (current) result.push(current);
        current = word;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

// ---- 3 assert cases ----

// Case 1: basic word wrap
const input1 = "The quick brown fox jumps over the lazy dog";
const expected1 = wrapLines(input1, 20, measure);
const ok1 =
  expected1.length > 0 &&
  expected1[0] === "The quick brown" &&
  expected1[1] === "fox jumps over the";
if (!ok1) throw new Error("Case 1 FAIL: basic word wrap, got " + JSON.stringify(expected1));

// Case 2: newline handling
const input2 = "Hello\nWorld";
const expected2 = wrapLines(input2, 100, measure);
const ok2 = expected2.length === 2 && expected2[0] === "Hello" && expected2[1] === "World";
if (!ok2) throw new Error("Case 2 FAIL: newline handling, got " + JSON.stringify(expected2));

// Case 3: long word not lost
const input3 = "Supercalifragilisticexpialidocious";
const expected3 = wrapLines(input3, 10, measure);
const ok3 = expected3.length === 1 && expected3[0] === input3;
if (!ok3) throw new Error("Case 3 FAIL: long word not lost, got " + JSON.stringify(expected3));

console.log("All 3 wrapLines assert cases passed.");
process.exit(0);