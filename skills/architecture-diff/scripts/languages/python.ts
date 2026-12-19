// Python import extraction and resolution.

import { posix } from "node:path";
import { byText } from "../model.ts";
import type { LanguageAdapter, LanguageAnalyzer, RawImport } from "../language.ts";

export const maskPython = (text: string): string => {
  const chars = text.split("");
  const blank = (start: number, end: number) => {
    for (let k = start; k < end; k++) {
      if (chars[k] !== "\n" && chars[k] !== "\r") chars[k] = " ";
    }
  };
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === "#") {
      let j = i;
      while (j < text.length && text[j] !== "\n") j++;
      blank(i, j);
      i = j;
      continue;
    }
    if (c === '"' || c === "'") {
      const triple = text.slice(i, i + 3) === c.repeat(3);
      const quote = triple ? c.repeat(3) : c;
      let j = i + quote.length;
      while (j < text.length) {
        if (text[j] === "\\") {
          j += 2;
          continue;
        }
        if (text.startsWith(quote, j)) {
          j += quote.length;
          break;
        }
        j++;
      }
      blank(i, Math.min(j, text.length));
      i = Math.min(j, text.length);
      continue;
    }
    i++;
  }
  return chars.join("");
};

const countParen = (text: string, ch: string): number => text.split(ch).length - 1;

const parseImportedNames = (tail: string): string[] => {
  const cleaned = tail.replace(/[()]/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return [];
  return cleaned
    .split(",")
    .map((part) => part.trim().split(/\s+as\s+/)[0].trim())
    .filter((name) => /^[A-Za-z_]\w*$/.test(name));
};

export const extractPython = (text: string): RawImport[] => {
  const lines = maskPython(text).split(/\r?\n/);
  const out: RawImport[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fromMatch = /^\s*from\s+(\.*[A-Za-z_][\w.]*|\.+)\s+import\s+([\s\S]*)$/.exec(line);
    if (fromMatch) {
      let j = i;
      let tail = fromMatch[2];
      while (countParen(tail, "(") > countParen(tail, ")") && j + 1 < lines.length) {
        j++;
        tail += " " + lines[j];
      }
      out.push({ specifier: fromMatch[1], line: i + 1, names: parseImportedNames(tail) });
      i = j;
      continue;
    }
    const importMatch = /^\s*import\s+([\s\S]*)$/.exec(line);
    if (importMatch) {
      const tail = importMatch[1].replace(/[()]/g, " ");
      for (const part of tail.split(",")) {
        const name = part.trim().split(/\s+/)[0];
        if (name && /^[A-Za-z_][\w.]*$/.test(name)) {
          out.push({ specifier: name, line: i + 1 });
        }
      }
    }
  }
  return out;
};

export const resolvePython = (fromFile: string, raw: RawImport, files: ReadonlySet<string>): string[] => {
  const resolvePath = (base: string): string | undefined => {
    const moduleFile = base ? `${base}.py` : ".py";
    if (base && files.has(moduleFile)) return moduleFile;
    const initFile = base ? `${base}/__init__.py` : "__init__.py";
    if (files.has(initFile)) return initFile;
    return undefined;
  };
  const targets = new Set<string>();
  const spec = raw.specifier;

  if (spec.startsWith(".")) {
    const level = spec.length - spec.replace(/^\.+/, "").length;
    const rest = spec.slice(level).replaceAll(".", "/");
    let dir = posix.dirname(fromFile);
    if (dir === ".") dir = "";
    for (let l = 1; l < level; l++) {
      dir = posix.dirname(dir || ".");
      if (dir === ".") dir = "";
    }
    if (rest) {
      const base = [dir, rest].filter(Boolean).join("/");
      const direct = resolvePath(base);
      if (direct) targets.add(direct);
      for (const name of raw.names ?? []) {
        const sub = resolvePath(`${base}/${name}`);
        if (sub) targets.add(sub);
      }
    } else {
      let any = false;
      for (const name of raw.names ?? []) {
        const target = resolvePath([dir, name].filter(Boolean).join("/"));
        if (target) {
          targets.add(target);
          any = true;
        }
      }
      if (!any) {
        const pkg = resolvePath(dir);
        if (pkg) targets.add(pkg);
      }
    }
  } else {
    const base = spec.replaceAll(".", "/");
    const direct = resolvePath(base);
    if (direct) targets.add(direct);
    for (const name of raw.names ?? []) {
      const sub = resolvePath(`${base}/${name}`);
      if (sub) targets.add(sub);
    }
  }
  return [...targets].sort(byText);
};

export const pythonAdapter: LanguageAdapter = {
  id: "python",
  extensions: [".py"],
  createAnalyzer(input): LanguageAnalyzer {
    const files = new Set(input.files.keys());
    return {
      extract: (_filePath, text) => extractPython(text),
      resolve: (fromFile, raw) => {
        const targets = resolvePython(fromFile, raw, files);
        if (targets.length) return { status: "resolved", targets };
        return raw.specifier.startsWith(".") ? { status: "unresolved" } : { status: "external" };
      },
    };
  },
};
