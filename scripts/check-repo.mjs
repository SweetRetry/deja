import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseSync } from "vite";

function listRepoFiles() {
  return execSync("git ls-files --cached --others --exclude-standard", { encoding: "utf8" })
    .split("\n")
    .filter((f) => f && fs.existsSync(f));
}

function collectJsComments(file, src) {
  const res = parseSync(file, src);
  if (res.errors.length > 0) {
    throw new Error(`${file}: parse error: ${res.errors.map((e) => e.message).join("; ")}`);
  }
  return res.comments.map((c) => lineAt(src, c.start));
}

function scanRustComments(src) {
  const lines = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    const next = src[i + 1];
    if (ch === "r" || ((ch === "b" || ch === "c") && next === "r")) {
      const prev = i > 0 ? src[i - 1] : "";
      if (!/[A-Za-z0-9_]/.test(prev)) {
        let j = ch === "r" ? i + 1 : i + 2;
        let hashes = 0;
        while (j < n && src[j] === "#") {
          hashes++;
          j++;
        }
        if (j < n && src[j] === '"') {
          j++;
          while (j < n) {
            if (src[j] === '"') {
              let k = 0;
              while (k < hashes && src[j + 1 + k] === "#") k++;
              if (k === hashes) {
                j = j + 1 + hashes;
                break;
              }
            }
            j++;
          }
          i = j;
          continue;
        }
      }
    }
    if (ch === '"') {
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "'") {
      if (src[i + 1] === "\\") {
        let j = i + 2;
        while (j < n && src[j] !== "'" && src[j] !== "\n") j++;
        if (j < n && src[j] === "'") {
          i = j + 1;
          continue;
        }
      } else if (i + 2 < n && src[i + 2] === "'" && src[i + 1] !== "\n") {
        i += 3;
        continue;
      }
      i++;
      continue;
    }
    if (ch === "/" && next === "/") {
      lines.push(lineAt(src, i));
      i += 2;
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      lines.push(lineAt(src, i));
      i += 2;
      let depth = 1;
      while (i < n && depth > 0) {
        if (src[i] === "/" && src[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (src[i] === "*" && src[i + 1] === "/") {
          depth--;
          i += 2;
        } else {
          i++;
        }
      }
      continue;
    }
    i++;
  }
  return lines;
}

function scanCssComments(src) {
  const lines = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < n) {
        if (src[i] === "\\") {
          i += 2;
          continue;
        }
        if (src[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      lines.push(lineAt(src, i));
      i += 2;
      while (i < n && !(src[i] === "*" && src[i + 1] === "/")) i++;
      if (i < n) i += 2;
      continue;
    }
    i++;
  }
  return lines;
}

function scanHtmlComments(file, src) {
  const lines = [];
  const htmlRe = /<!--[\s\S]*?-->/g;
  let m;
  while ((m = htmlRe.exec(src)) !== null) {
    lines.push(lineAt(src, m.index));
  }
  const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  while ((m = scriptRe.exec(src)) !== null) {
    const body = m[1];
    if (!body.trim()) continue;
    const baseLine = lineAt(src, m.index + m[0].indexOf(body)) - 1;
    for (const ln of collectJsComments(`${file}.inline.js`, body)) {
      lines.push(baseLine + ln);
    }
  }
  const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  while ((m = styleRe.exec(src)) !== null) {
    const body = m[1];
    if (!body.trim()) continue;
    const baseLine = lineAt(src, m.index + m[0].indexOf(body)) - 1;
    for (const ln of scanCssComments(body)) {
      lines.push(baseLine + ln);
    }
  }
  return lines;
}

function scanHashComments(src) {
  const lines = [];
  let i = 0;
  const n = src.length;
  let inSingle = false;
  let inDouble = false;
  let lineStart = true;

  if (src.startsWith("#!")) {
    while (i < n && src[i] !== "\n") i++;
    if (i < n) i++;
  }

  while (i < n) {
    const ch = src[i];
    if (inSingle) {
      if (ch === "'") inSingle = false;
      i++;
      continue;
    }
    if (inDouble) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i++;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      lineStart = false;
      i++;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      lineStart = false;
      i++;
      continue;
    }
    if (ch === "\\") {
      lineStart = false;
      i += 2;
      continue;
    }
    if (ch === "\n") {
      lineStart = true;
      i++;
      continue;
    }
    if (ch === "#" && (lineStart || /[ \t]/.test(src[i - 1]))) {
      lines.push(lineAt(src, i));
      while (i < n && src[i] !== "\n") i++;
      continue;
    }
    if (ch !== " " && ch !== "\t" && ch !== "\r") {
      lineStart = false;
    }
    i++;
  }
  return lines;
}

function lineAt(src, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (src.charCodeAt(i) === 10) line++;
  }
  return line;
}

function checkNoComments(files) {
  const errors = [];
  for (const file of files) {
    const ext = path.extname(file);
    let commentLines = null;
    const src = fs.readFileSync(file, "utf8");
    if ([".ts", ".tsx", ".js", ".mjs"].includes(ext)) {
      commentLines = collectJsComments(file, src);
    } else if (ext === ".rs") {
      commentLines = scanRustComments(src);
    } else if (ext === ".css") {
      commentLines = scanCssComments(src);
    } else if (ext === ".html" || ext === ".svg") {
      commentLines = scanHtmlComments(file, src);
    } else if (ext === ".sh" || file.startsWith(".githooks/") || ext === ".toml") {
      commentLines = scanHashComments(src);
    }
    if (commentLines && commentLines.length > 0) {
      for (const ln of commentLines) {
        errors.push(`${file}:${ln}: code comment is not allowed`);
      }
    }
  }
  return errors;
}

const UI_RULES = [
  {
    name: "no arbitrary color or shadow values",
    re: /\b(?:bg|text|border|ring|fill|stroke|shadow)-\[(?:#|rgb|hsl|oklch)/g,
  },
  {
    name: "no arbitrary font sizes",
    re: /\btext-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g,
  },
  {
    name: "no opacity for disabled states (use bg-surface-1 / text-subtle-foreground)",
    re: /\b(?:aria-)?disabled:opacity-\d+/g,
  },
  {
    name: "no text opacity for hierarchy (use text-muted-foreground / text-subtle-foreground)",
    re: /\btext-(?:foreground|muted-foreground|subtle-foreground|primary|destructive)\/\d+/g,
  },
  {
    name: "no decorative gradients",
    re: /\b(?:bg-gradient-|bg-linear-|bg-radial-|bg-conic-)/g,
  },
  {
    name: "weights 400, 500, 600 only",
    re: /\bfont-(?:thin|extralight|light|bold|extrabold|black)\b/g,
  },
  {
    name: "no spring bounce",
    re: /\bbounce:\s*(?!0(?:\.0+)?\b)\d/g,
  },
];

const ONBOARDING_ONLY_RE = /\b(?:shadow-print|shadow-print-lifted|bg-paper|text-ink)\b/g;

function checkDesignInvariants(files) {
  const errors = [];
  for (const file of files) {
    if (!file.startsWith("src/") || !/\.(?:ts|tsx)$/.test(file)) continue;
    const src = fs.readFileSync(file, "utf8");
    const lines = src.split("\n");
    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      for (const rule of UI_RULES) {
        rule.re.lastIndex = 0;
        if (rule.re.test(line)) {
          errors.push(`${file}:${idx + 1}: ${rule.name}`);
        }
      }
      if (!file.startsWith("src/features/onboarding/")) {
        ONBOARDING_ONLY_RE.lastIndex = 0;
        if (ONBOARDING_ONLY_RE.test(line)) {
          errors.push(`${file}:${idx + 1}: onboarding-only token used outside src/features/onboarding/`);
        }
      }
    }
  }

  const css = fs.readFileSync("design/globals.css", "utf8");
  for (const size of ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"]) {
    const expected = `--shadow-${size}: 0 0 #0000;`;
    if (!css.includes(expected)) {
      errors.push(`design/globals.css: missing "${expected}"`);
    }
  }

  const rootBlock = css.match(/:root\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  const darkBlock = css.match(/\.dark\s*\{([\s\S]*?)\}/)?.[1] ?? "";
  for (const token of ["--paper", "--ink"]) {
    const rootVal = rootBlock.match(new RegExp(`${token}:\\s*([^;]+);`))?.[1]?.trim();
    const darkVal = darkBlock.match(new RegExp(`${token}:\\s*([^;]+);`))?.[1]?.trim();
    if (!rootVal || rootVal !== darkVal) {
      errors.push(`design/globals.css: ${token} must match between :root and .dark`);
    }
  }

  const buttonSrc = fs.readFileSync("src/components/ui/button.tsx", "utf8");
  if (/\boutline\s*:/.test(buttonSrc)) {
    errors.push("src/components/ui/button.tsx: outline variant is not allowed");
  }

  return errors;
}

const files = listRepoFiles();
const errors = [...checkNoComments(files), ...checkDesignInvariants(files)];

if (errors.length > 0) {
  for (const err of errors) console.error(err);
  process.exit(1);
}

console.log(`check-repo: ok (${files.length} files checked, 0 comments, all design invariants hold)`);
