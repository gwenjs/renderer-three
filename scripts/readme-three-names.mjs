/**
 * The generated `## The three entry` block of README.md: the names of `three` that
 * `public-api.snap.json` lists under `./three`, one wrapped paragraph in a <details>.
 *
 *   node scripts/readme-three-names.mjs          print the block
 *   node scripts/readme-three-names.mjs --write  replace the block in README.md
 *
 * Run it after every bump of `three`, once `gwen-conformance check --profile plugin --write` has
 * rewritten the snapshot.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const HEADING = "## The three entry";
const WIDTH = 96;

/** The block, from its heading to the closing tag, with a blank line before the heading. */
export function renderThreeBlock(snapshot) {
  const entry = snapshot["./three"];
  const names = [...new Set([...entry.values, ...entry.types])].sort();
  const lines = [];
  let current = "";
  for (const name of names) {
    const word = `\`${name}\``;
    if (current !== "" && `${current} ${word}`.length > WIDTH) {
      lines.push(current);
      current = word;
    } else {
      current = current === "" ? word : `${current} ${word}`;
    }
  }
  lines.push(current);
  return [
    "",
    HEADING,
    "",
    "`@gwenjs/renderer-three/three` re-exports `three` at the pinned version (one copy of three.js for the game and the plugin). Names, regenerated at each `three` bump:",
    "",
    "<details>",
    "<summary>Names of `three`</summary>",
    "",
    ...lines,
    "",
    "</details>",
    "",
  ].join("\n");
}

if (import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const snapshot = JSON.parse(readFileSync(join(root, "public-api.snap.json"), "utf8"));
  const block = renderThreeBlock(snapshot);
  if (process.argv.includes("--write")) {
    const file = join(root, "README.md");
    const text = readFileSync(file, "utf8");
    writeFileSync(file, text.slice(0, text.indexOf(`\n${HEADING}`)) + block);
  } else {
    process.stdout.write(block);
  }
}
