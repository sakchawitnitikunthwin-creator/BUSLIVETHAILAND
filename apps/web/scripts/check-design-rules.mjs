// Design-system guard, run as the web package's test and in CI.
// Fails the build if any source file breaks the global UI rules:
//   1. no gradients (CSS functions, gradient text, SVG gradients)
//   2. no glassmorphism (backdrop-filter / blur filters)
//   3. no raw colour literals outside the design tokens file
//   4. no loading spinners (skeletons are mandatory for content loading)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = join(root, "src");
const TOKENS_FILE = join("src", "styles", "tokens.css");

const rules = [
  { name: "gradient", pattern: /gradient/i },
  { name: "glass / blur effect", pattern: /backdrop-filter|filter:\s*blur|blur\(/i },
  { name: "background-clip text", pattern: /background-clip:\s*text/i },
  { name: "spinner", pattern: /spinner|animate-spin/i },
  {
    name: "raw colour outside tokens.css",
    pattern: /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/,
    skip: (file) => file === TOKENS_FILE,
    // themeColor in the root layout must be a literal for the <meta> tag.
    allow: (line) => /themeColor/.test(line),
  },
];

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if ([".css", ".ts", ".tsx"].includes(extname(path))) yield path;
  }
}

const violations = [];
let files = 0;
for (const path of walk(srcDir)) {
  files += 1;
  const file = relative(root, path);
  readFileSync(path, "utf8")
    .split("\n")
    .forEach((line, index) => {
      // prose in comments may mention the forbidden words
      const code = line.replace(/\/\*.*?\*\/|\/\/.*$|^\s*\*.*$|^\s*\/\*.*$/g, "");
      for (const rule of rules) {
        if (rule.skip?.(file) || rule.allow?.(code)) continue;
        if (rule.pattern.test(code))
          violations.push(`${file}:${index + 1}  ${rule.name}: ${line.trim()}`);
      }
    });
}

if (violations.length > 0) {
  console.error(`Design rule violations (${violations.length}):\n` + violations.join("\n"));
  process.exit(1);
}
console.info(
  `design rules OK — ${files} files checked: no gradients, no blur, no raw colours, no spinners`,
);
