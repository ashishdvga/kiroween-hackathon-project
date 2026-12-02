#!/usr/bin/env node
// Erebos Archive: PreToolUse guard. Kiro runs this before the agent uses a
// write or shell tool. If the call would change a guardrail file, it exits
// non-zero, which blocks the tool call and tells the agent why.
// Humans can still edit these files normally in the editor or on GitHub.

const PROTECTED = [
  "content/_guard/",
  "scripts/validate-places.mjs",
  "scripts/protect-guardrails.mjs",
  ".kiro/hooks/",
  ".kiro/steering/place-data.md",
  ".kiro/steering/research-places.md",
  ".github/workflows/",
  ".github/CODEOWNERS",
];
// Shell commands that only read or run the checker are fine; these signal a change.
const WRITEY = /(>{1,2}|\btee\b|\brm\b|\bmv\b|\bcp\b|\bln\b|\bsed\b[^|]*\s-i|\bperl\b[^|]*\s-i|\btruncate\b|\bchmod\b|\bchown\b|\bdd\b|\bunlink\b|\binstall\b|\bgit\s+(checkout|restore|rm|mv|reset|stash|apply|am|revert)\b|\bnode\s+(-e|--eval)\b|\bpython3?\s+-c\b|\bdeno\s+eval\b|\bbun\s+-e\b|\bwriteFile|\bopen\(.*['"]w)/;

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  // Normalise Windows paths and escaped JSON: any run of \ or / becomes one /.
  const text = raw.replace(/[\\/]+/g, "/");
  const hit = PROTECTED.find((p) => text.includes(p.replace(/\/$/, "")));
  if (!hit) process.exit(0);

  const isShell = process.argv.includes("--shell");
  if (isShell && !WRITEY.test(text)) process.exit(0); // e.g. `node scripts/validate-places.mjs`

  console.error(
    `Blocked: "${hit}" is an Erebos Archive guardrail file and the agent may not change it. ` +
    `Do not try another way to edit, move or delete it. If a rule seems wrong, stop and tell the user.`
  );
  process.exit(2);
});
