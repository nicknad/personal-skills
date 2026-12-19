// JavaScript and TypeScript import extraction and relative resolution.

import { posix } from "node:path";
import type { LanguageAdapter, LanguageAnalyzer, RawImport } from "../language.ts";

export const JS_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
const TS_FOR_JS: Record<string, string[]> = {
  ".js": [".ts", ".tsx", ".js", ".jsx"],
  ".jsx": [".tsx", ".ts", ".jsx", ".js"],
  ".mjs": [".mts", ".mjs"],
  ".cjs": [".cts", ".cjs"],
};

type TokenType = "ident" | "string" | "punct" | "template";
interface Token {
  type: TokenType;
  value: string;
  line: number;
}

const REGEX_PREV_KEYWORDS = new Set([
  "return", "typeof", "case", "in", "of", "delete", "void", "throw", "new",
  "do", "else", "yield", "await", "instanceof",
]);
const REGEX_PREV_PUNCT = new Set([
  "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "<", "~", "^",
]);

export const lexJs = (text: string): Token[] => {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  const isIdentStart = (c: string) => /[A-Za-z_$]/.test(c);
  const isIdentPart = (c: string) => /[\w$]/.test(c);

  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") {
      line++;
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "/" && text[i + 1] === "/") {
      i += 2;
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) {
        if (text[i] === "\n") line++;
        i++;
      }
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      const startLine = line;
      const quote = ch;
      i++;
      let value = "";
      while (i < text.length && text[i] !== quote) {
        if (text[i] === "\\") {
          i++;
          if (i < text.length) {
            if (text[i] === "\n") line++;
            value += text[i];
            i++;
          }
        } else {
          if (text[i] === "\n") line++;
          value += text[i];
          i++;
        }
      }
      if (i < text.length && text[i] === quote) i++;
      tokens.push({ type: "string", value, line: startLine });
      continue;
    }
    if (ch === "`") {
      const startLine = line;
      i++;
      let depth = 0;
      while (i < text.length) {
        const c = text[i];
        if (c === "\\") {
          if (text[i + 1] === "\n") line++;
          i += 2;
          continue;
        }
        if (c === "\n") {
          line++;
          i++;
          continue;
        }
        if (depth === 0 && c === "`") {
          i++;
          break;
        }
        if (c === "$" && text[i + 1] === "{") {
          depth++;
          i += 2;
          continue;
        }
        if (depth > 0 && c === "{") {
          depth++;
          i++;
          continue;
        }
        if (depth > 0 && c === "}") {
          depth--;
          i++;
          continue;
        }
        if (depth > 0 && (c === "'" || c === '"')) {
          const quote = c;
          i++;
          while (i < text.length && text[i] !== quote) {
            if (text[i] === "\\") {
              if (text[i + 1] === "\n") line++;
              i += 2;
              continue;
            }
            if (text[i] === "\n") line++;
            i++;
          }
          if (i < text.length) i++;
          continue;
        }
        i++;
      }
      tokens.push({ type: "template", value: "", line: startLine });
      continue;
    }
    if (ch === "/") {
      const prev = tokens[tokens.length - 1];
      const regexAllowed =
        !prev ||
        (prev.type === "punct" && REGEX_PREV_PUNCT.has(prev.value)) ||
        (prev.type === "ident" && REGEX_PREV_KEYWORDS.has(prev.value));
      if (regexAllowed) {
        const startLine = line;
        i++;
        let inClass = false;
        while (i < text.length) {
          const c = text[i];
          if (c === "\\") {
            if (text[i + 1] === "\n") line++;
            i += 2;
            continue;
          }
          if (c === "\n") {
            line++;
            i++;
            break;
          }
          if (c === "[") inClass = true;
          else if (c === "]") inClass = false;
          else if (c === "/" && !inClass) {
            i++;
            break;
          }
          i++;
        }
        while (i < text.length && /[a-z]/i.test(text[i])) i++;
        tokens.push({ type: "punct", value: "/", line: startLine });
        continue;
      }
      tokens.push({ type: "punct", value: "/", line });
      i++;
      continue;
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < text.length && isIdentPart(text[j])) j++;
      tokens.push({ type: "ident", value: text.slice(i, j), line });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < text.length && /[\w.]/.test(text[j])) j++;
      tokens.push({ type: "punct", value: text.slice(i, j), line });
      i = j;
      continue;
    }
    tokens.push({ type: "punct", value: ch, line });
    i++;
  }
  return tokens;
};

export const extractJs = (text: string): RawImport[] => {
  const tokens = lexJs(text);
  const out: RawImport[] = [];
  const seen = new Set<string>();
  const add = (specifier: string, line: number) => {
    const key = `${line}\0${specifier}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ specifier, line });
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== "ident") continue;

    if (tok.value === "require") {
      const open = tokens[i + 1];
      const arg = tokens[i + 2];
      const close = tokens[i + 3];
      if (open?.value === "(" && arg?.type === "string" && (close?.value === ")" || close?.value === ",")) {
        add(arg.value, arg.line);
      }
      continue;
    }

    if (tok.value === "import") {
      const next = tokens[i + 1];
      if (!next || next.value === ".") continue;
      if (next.value === "(") {
        const arg = tokens[i + 2];
        if (arg?.type === "string") add(arg.value, arg.line);
        continue;
      }
      if (next.type === "string") {
        add(next.value, next.line);
        continue;
      }
      for (let j = i + 1; j < Math.min(tokens.length, i + 200); j++) {
        const t = tokens[j];
        if (t.type === "punct" && t.value === ";") break;
        if (t.type === "ident" && (t.value === "import" || t.value === "export")) break;
        if (t.type === "ident" && t.value === "from" && tokens[j + 1]?.type === "string") {
          add(tokens[j + 1].value, tokens[j + 1].line);
          break;
        }
      }
      continue;
    }

    if (tok.value === "export") {
      const next = tokens[i + 1];
      if (!next) continue;
      const lookahead = next.type === "ident" && next.value === "type" ? tokens[i + 2] : next;
      if (!lookahead || !(lookahead.value === "*" || lookahead.value === "{")) continue;
      for (let j = i + 1; j < Math.min(tokens.length, i + 200); j++) {
        const t = tokens[j];
        if (t.type === "punct" && t.value === ";") break;
        if (t.type === "ident" && (t.value === "import" || t.value === "export")) break;
        if (t.type === "ident" && t.value === "from" && tokens[j + 1]?.type === "string") {
          add(tokens[j + 1].value, tokens[j + 1].line);
          break;
        }
        const allowed =
          t.type === "ident" ||
          t.type === "string" ||
          (t.type === "punct" && (t.value === "*" || t.value === "{" || t.value === "}" || t.value === ","));
        if (!allowed) break;
      }
    }
  }
  return out;
};

export const resolveJs = (fromFile: string, raw: RawImport, files: ReadonlySet<string>): string[] => {
  const spec = raw.specifier;
  if (!spec.startsWith("./") && !spec.startsWith("../") && spec !== "." && spec !== "..") return [];
  const base = posix.normalize(posix.join(posix.dirname(fromFile), spec));
  if (base === ".." || base.startsWith("../")) return [];

  const ext = posix.extname(base);
  const candidates: string[] = [];
  if (JS_EXTENSIONS.includes(ext)) {
    const stem = base.slice(0, -ext.length);
    for (const alt of TS_FOR_JS[ext] ?? [ext]) candidates.push(stem + alt);
    if (!candidates.includes(base)) candidates.push(base);
  } else if (ext !== "") {
    if (files.has(base)) return [base];
    return [];
  } else {
    candidates.push(base);
    for (const e of JS_EXTENSIONS) candidates.push(base + e);
    for (const e of JS_EXTENSIONS) candidates.push(posix.join(base, "index" + e));
  }
  const target = candidates.find((candidate) => files.has(candidate));
  return target ? [target] : [];
};

export const jsAdapter: LanguageAdapter = {
  id: "js",
  extensions: JS_EXTENSIONS,
  createAnalyzer(input): LanguageAnalyzer {
    const files = new Set(input.files.keys());
    return {
      extract: (_filePath, text) => extractJs(text),
      resolve: (fromFile, raw) => {
        const targets = resolveJs(fromFile, raw, files);
        if (targets.length) return { status: "resolved", targets };
        return raw.specifier.startsWith(".") ? { status: "unresolved" } : { status: "external" };
      },
    };
  },
};
