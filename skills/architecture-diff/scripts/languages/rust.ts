// Rust module tree and use-path resolution.
//
// Files are linked into crates through `mod` declarations (including
// `#[path = "..."]`) and Cargo.toml package names. A `use` path resolves to the
// file of the deepest module it names, or to that module's file when the last
// segment is an item. External crates are reported as external.

import { posix } from "node:path";
import type {
  AnalyzerInput,
  LanguageAdapter,
  LanguageAnalyzer,
  RawImport,
  Resolution,
} from "../language.ts";
import { byText } from "../model.ts";

type RustTokenType = "ident" | "string" | "punct";
export interface RustToken {
  type: RustTokenType;
  value: string;
  line: number;
}

const isIdentStart = (c: string | undefined): boolean => c !== undefined && /[A-Za-z_]/.test(c);
const isIdentPart = (c: string | undefined): boolean => c !== undefined && /[A-Za-z0-9_]/.test(c);

const tryRawString = (
  text: string,
  start: number,
): { value: string; end: number; newlines: number } | undefined => {
  for (const prefix of ["br", "cr", "r"]) {
    if (!text.startsWith(prefix, start)) continue;
    let j = start + prefix.length;
    let hashes = 0;
    while (text[j] === "#") {
      hashes++;
      j++;
    }
    if (text[j] !== '"') continue;
    const contentStart = j + 1;
    const closing = `"${"#".repeat(hashes)}`;
    let end = text.indexOf(closing, contentStart);
    if (end < 0) end = text.length;
    const value = text.slice(contentStart, end);
    return { value, end: Math.min(end + closing.length, text.length), newlines: (value.match(/\n/g) ?? []).length };
  }
  return undefined;
};

const readQuotedString = (
  text: string,
  quoteIndex: number,
): { value: string; end: number; newlines: number } => {
  let i = quoteIndex + 1;
  let value = "";
  let newlines = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"') return { value, end: i + 1, newlines };
    if (c === "\\") {
      const next = text[i + 1];
      if (next === undefined) {
        i++;
        break;
      }
      if (next === "\n") {
        newlines++;
        i += 2;
        continue;
      }
      if (next === "n") value += "\n";
      else if (next === "r") value += "\r";
      else if (next === "t") value += "\t";
      else if (next === "0") value += "\0";
      else if (next === "x") {
        const hex = text.slice(i + 2, i + 4);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          value += String.fromCharCode(parseInt(hex, 16));
          i += 4;
          continue;
        }
        value += next;
      } else if (next === "u" && text[i + 2] === "{") {
        const close = text.indexOf("}", i + 3);
        if (close > 0) {
          const hex = text.slice(i + 3, close);
          const cp = parseInt(hex, 16);
          if (/^[0-9a-fA-F]+$/.test(hex) && !Number.isNaN(cp)) value += String.fromCodePoint(cp);
          i = close + 1;
          continue;
        }
        value += next;
      } else {
        value += next;
      }
      i += 2;
      continue;
    }
    if (c === "\n") newlines++;
    value += c;
    i++;
  }
  return { value, end: i, newlines };
};

const charLiteralEnd = (text: string, quoteIndex: number): number | undefined => {
  if (text[quoteIndex] !== "'") return undefined;
  let j = quoteIndex + 1;
  if (j >= text.length) return undefined;
  if (text[j] === "\\") {
    j++;
    if (text[j] === "u" && text[j + 1] === "{") {
      const close = text.indexOf("}", j + 2);
      if (close < 0) return undefined;
      j = close + 1;
    } else if (text[j] === "x") {
      j += 3;
    } else {
      j += 1;
    }
    return text[j] === "'" ? j + 1 : undefined;
  }
  if (text[j] === "'" || text[j] === "\n") return undefined;
  const cp = text.codePointAt(j);
  if (cp === undefined) return undefined;
  const width = cp > 0xffff ? 2 : 1;
  return text[j + width] === "'" ? j + width + 1 : undefined;
};

export const lexRust = (text: string): RustToken[] => {
  const tokens: RustToken[] = [];
  let i = 0;
  let line = 1;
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
      let depth = 1;
      i += 2;
      while (i < text.length && depth > 0) {
        if (text[i] === "/" && text[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (text[i] === "*" && text[i + 1] === "/") {
          depth--;
          i += 2;
        } else {
          if (text[i] === "\n") line++;
          i++;
        }
      }
      continue;
    }
    const raw = tryRawString(text, i);
    if (raw) {
      tokens.push({ type: "string", value: raw.value, line });
      line += raw.newlines;
      i = raw.end;
      continue;
    }
    if ((ch === "b" || ch === "c") && text[i + 1] === '"') {
      const read = readQuotedString(text, i + 1);
      tokens.push({ type: "string", value: read.value, line });
      line += read.newlines;
      i = read.end;
      continue;
    }
    if (ch === "b" && text[i + 1] === "'") {
      const end = charLiteralEnd(text, i + 1);
      if (end !== undefined) {
        i = end;
        continue;
      }
    }
    if (ch === '"') {
      const read = readQuotedString(text, i);
      tokens.push({ type: "string", value: read.value, line });
      line += read.newlines;
      i = read.end;
      continue;
    }
    if (ch === "'") {
      const end = charLiteralEnd(text, i);
      if (end !== undefined) {
        i = end;
        continue;
      }
      tokens.push({ type: "punct", value: "'", line });
      i++;
      continue;
    }
    if (ch === "r" && text[i + 1] === "#" && isIdentStart(text[i + 2])) {
      let j = i + 3;
      while (j < text.length && isIdentPart(text[j])) j++;
      tokens.push({ type: "ident", value: text.slice(i, j), line });
      i = j;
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
      while (j < text.length && /[A-Za-z0-9_]/.test(text[j])) j++;
      tokens.push({ type: "punct", value: text.slice(i, j), line });
      i = j;
      continue;
    }
    if (ch === ":" && text[i + 1] === ":") {
      tokens.push({ type: "punct", value: "::", line });
      i += 2;
      continue;
    }
    tokens.push({ type: "punct", value: ch, line });
    i++;
  }
  return tokens;
};

interface ModDecl {
  name: string;
  line: number;
  path?: string;
}

interface UseLeaf {
  segments: string[];
  glob: boolean;
}

interface ParsedRust {
  imports: RawImport[];
  mods: ModDecl[];
}

const parseUseTree = (
  tokens: RustToken[],
  start: number,
): { leaves: UseLeaf[]; next: number } => {
  let i = start;
  while (tokens[i]?.value === "::") i++;
  const leaves: UseLeaf[] = [];

  const parseTree = (base: string[], stop: ReadonlySet<string>): void => {
    let segments = [...base];
    let saw = false;
    while (i < tokens.length) {
      const token = tokens[i];
      if (stop.has(token.value) || token.value === ";") {
        if (saw) leaves.push({ segments, glob: false });
        return;
      }
      if (token.value === "*") {
        leaves.push({ segments, glob: true });
        i++;
        return;
      }
      if (token.type !== "ident") return;
      if (token.value === "as") {
        i += 2;
        return;
      }
      if (token.value === "self" && base.length > 0 && !saw) {
        saw = true;
        i++;
      } else {
        segments.push(token.value);
        saw = true;
        i++;
      }
      const next = tokens[i];
      if (next?.value === "::") {
        const look = tokens[i + 1];
        if (look?.value === "{") {
          i += 2;
          while (i < tokens.length && tokens[i].value !== "}") {
            parseTree(segments, new Set([",", "}"]));
            if (tokens[i]?.value === ",") i++;
            else if (tokens[i]?.value === "}") break;
            else i++;
          }
          if (tokens[i]?.value === "}") i++;
          return;
        }
        if (look?.value === "*") {
          leaves.push({ segments, glob: true });
          i += 2;
          return;
        }
        i++;
        continue;
      }
      if (next?.value === "as") {
        i += 2;
        leaves.push({ segments, glob: false });
        return;
      }
      if (!next || stop.has(next.value) || next.value === ";") {
        leaves.push({ segments, glob: false });
        return;
      }
      leaves.push({ segments, glob: false });
      return;
    }
  };

  parseTree([], new Set([";"]));
  let j = i;
  while (j < tokens.length && tokens[j].value !== ";") j++;
  return { leaves, next: Math.min(j + 1, tokens.length) };
};

export const parseRustFile = (text: string): ParsedRust => {
  const tokens = lexRust(text);
  const imports: RawImport[] = [];
  const mods: ModDecl[] = [];
  const seen = new Set<string>();
  const scope: string[] = [];
  const braces: Array<{ inlineMod?: string }> = [];
  let pendingPath: string | undefined;
  let i = 0;

  const addImport = (specifier: string, line: number) => {
    if (!specifier) return;
    const key = `${line}\0${scope.join("::")}\0${specifier}`;
    if (seen.has(key)) return;
    seen.add(key);
    imports.push(scope.length ? { specifier, line, scope: [...scope] } : { specifier, line });
  };

  while (i < tokens.length) {
    const token = tokens[i];
    if (token.value === "#") {
      let j = i + 1;
      if (tokens[j]?.value === "!") j++;
      if (tokens[j]?.value === "[") {
        let depth = 1;
        j++;
        const inner: RustToken[] = [];
        while (j < tokens.length && depth > 0) {
          if (tokens[j].value === "[") depth++;
          else if (tokens[j].value === "]") {
            depth--;
            if (depth === 0) {
              j++;
              break;
            }
          }
          if (depth > 0) inner.push(tokens[j]);
          j++;
        }
        for (let k = 0; k < inner.length - 2; k++) {
          if (
            inner[k].type === "ident" &&
            inner[k].value === "path" &&
            inner[k + 1].value === "=" &&
            inner[k + 2].type === "string"
          ) {
            pendingPath = inner[k + 2].value;
          }
        }
        i = j;
        continue;
      }
    }
    if (token.type === "punct" && token.value === "{") {
      braces.push({});
      i++;
      continue;
    }
    if (token.type === "punct" && token.value === "}") {
      const entry = braces.pop();
      if (entry?.inlineMod) scope.pop();
      pendingPath = undefined;
      i++;
      continue;
    }
    if (token.type === "punct" && token.value === ";") {
      pendingPath = undefined;
      i++;
      continue;
    }
    if (token.type === "ident" && token.value === "use") {
      const parsed = parseUseTree(tokens, i + 1);
      for (const leaf of parsed.leaves) {
        const path = leaf.segments.join("::");
        addImport(leaf.glob ? `${path}::*` : path, token.line);
      }
      i = parsed.next;
      pendingPath = undefined;
      continue;
    }
    if (
      token.type === "ident" &&
      token.value === "extern" &&
      tokens[i + 1]?.type === "ident" &&
      tokens[i + 1].value === "crate" &&
      tokens[i + 2]?.type === "ident"
    ) {
      addImport(tokens[i + 2].value, token.line);
      let j = i + 3;
      while (j < tokens.length && tokens[j].value !== ";") j++;
      i = j < tokens.length ? j + 1 : j;
      pendingPath = undefined;
      continue;
    }
    if (token.type === "ident" && token.value === "mod" && tokens[i + 1]?.type === "ident") {
      const name = tokens[i + 1].value;
      const after = tokens[i + 2];
      if (after?.value === ";") {
        if (!scope.length) mods.push({ name, line: token.line, path: pendingPath });
        pendingPath = undefined;
        i += 3;
        continue;
      }
      if (after?.value === "{") {
        scope.push(name);
        braces.push({ inlineMod: name });
        pendingPath = undefined;
        i += 3;
        continue;
      }
    }
    if (
      token.type === "ident" &&
      ["fn", "struct", "enum", "impl", "trait", "type", "const", "static", "macro_rules"].includes(token.value)
    ) {
      pendingPath = undefined;
    }
    i++;
  }
  return { imports, mods };
};

interface CrateUnit {
  name: string | undefined;
  root: string;
  modules: Map<string, string>;
}

interface FileContext {
  unit: CrateUnit;
  path: string[];
}

const moduleKey = (segments: string[]): string => segments.join("::");

const parseCargoPackageName = (text: string): string | undefined => {
  let section = "";
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const header = /^\[([^\]]+)\]/.exec(line);
    if (header) {
      section = header[1].trim();
      continue;
    }
    if (section !== "package") continue;
    const name = /^name\s*=\s*["']([^"']+)["']/.exec(line);
    if (name) return name[1];
  }
  return undefined;
};

const normalizeCrateName = (name: string): string => name.replaceAll("-", "_");

const resolvedTargets = (targets: string[]): Resolution => {
  const unique = [...new Set(targets)].sort(byText);
  return unique.length ? { status: "resolved", targets: unique } : { status: "unresolved" };
};

const resolveModFile = (
  file: string,
  decl: ModDecl,
  files: ReadonlyMap<string, string>,
): string | undefined => {
  if (decl.path) {
    const candidate = posix.normalize(posix.join(posix.dirname(file), decl.path));
    return files.has(candidate) ? candidate : undefined;
  }
  const dir = posix.dirname(file);
  const base = posix.basename(file);
  const stem = base.replace(/\.rs$/, "");
  const moduleDir =
    base === "lib.rs" || base === "main.rs" || base === "mod.rs" ? dir : posix.join(dir, stem);
  const candidates = [
    posix.join(moduleDir, `${decl.name}.rs`),
    posix.join(moduleDir, decl.name, "mod.rs"),
  ];
  return candidates.find((candidate) => files.has(candidate));
};

const buildAnalyzer = (input: AnalyzerInput): LanguageAnalyzer => {
  const parsedByFile = new Map<string, ParsedRust>();
  const sortedFiles = [...input.files.keys()].sort(byText);
  for (const file of sortedFiles) {
    parsedByFile.set(file, parseRustFile(input.files.get(file)!));
  }

  const fileContext = new Map<string, FileContext>();
  const crateByName = new Map<string, CrateUnit>();

  const buildUnit = (root: string, name: string | undefined): CrateUnit => {
    const unit: CrateUnit = { name, root, modules: new Map() };
    const visited = new Set<string>();
    const visit = (file: string, path: string[]) => {
      if (visited.has(file)) return;
      visited.add(file);
      const key = moduleKey(path);
      if (!unit.modules.has(key)) unit.modules.set(key, file);
      if (!fileContext.has(file)) fileContext.set(file, { unit, path });
      const parsed = parsedByFile.get(file);
      if (!parsed) return;
      for (const decl of parsed.mods) {
        const target = resolveModFile(file, decl, input.files);
        if (!target) continue;
        const childPath = [...path, decl.name];
        if (unit.modules.has(moduleKey(childPath))) continue;
        visit(target, childPath);
      }
    };
    visit(root, []);
    return unit;
  };

  const registerName = (name: string | undefined, unit: CrateUnit): void => {
    if (!name) return;
    const key = normalizeCrateName(name);
    if (!crateByName.has(key)) crateByName.set(key, unit);
  };

  const packageDirs = new Map<string, string | undefined>();
  for (const [manifestPath, text] of [...input.manifests.entries()].sort(([a], [b]) => byText(a, b))) {
    if (posix.basename(manifestPath) !== "Cargo.toml") continue;
    const dir = posix.dirname(manifestPath);
    packageDirs.set(dir === "." ? "" : dir, parseCargoPackageName(text));
  }

  for (const [dir, packageName] of [...packageDirs.entries()].sort(([a], [b]) => byText(a, b))) {
    const prefix = dir ? `${dir}/` : "";
    const fallbackName = dir ? posix.basename(dir) : undefined;
    const name = packageName ?? fallbackName;
    const libRoot = `${prefix}src/lib.rs`;
    const mainRoot = `${prefix}src/main.rs`;
    if (input.files.has(libRoot)) {
      const unit = buildUnit(libRoot, name);
      registerName(name, unit);
    }
    if (input.files.has(mainRoot) && !fileContext.has(mainRoot)) {
      const unit = buildUnit(mainRoot, name);
      if (!input.files.has(libRoot)) registerName(name, unit);
    }
  }

  // Crates without a Cargo.toml (or roots in a package that already claimed the
  // file) fall back to directory names; unlinked files become single-file roots.
  for (const file of sortedFiles) {
    if (fileContext.has(file)) continue;
    if (/(^|\/)src\/(lib|main)\.rs$/.test(file)) {
      const srcDir = posix.dirname(file);
      const pkgDir = posix.dirname(srcDir);
      const name = pkgDir === "." ? undefined : posix.basename(pkgDir);
      const unit = buildUnit(file, name);
      if (name) registerName(name, unit);
    }
  }
  for (const file of sortedFiles) {
    if (fileContext.has(file)) continue;
    buildUnit(file, undefined);
  }

  const deepestTarget = (unit: CrateUnit, segments: string[]): string | undefined => {
    if (!segments.length) return unit.modules.get("");
    const full = moduleKey(segments);
    const fullMatch = unit.modules.get(full);
    if (fullMatch) return fullMatch;
    return unit.modules.get(moduleKey(segments.slice(0, -1)));
  };

  return {
    extract: (filePath) => parsedByFile.get(filePath)?.imports ?? [],
    resolve: (fromFile, raw) => {
      const context = fileContext.get(fromFile);
      if (!context) return { status: "external" };
      let specifier = raw.specifier;
      if (specifier.endsWith("::*")) specifier = specifier.slice(0, -3);
      const segments = specifier.split("::").filter(Boolean);
      if (!segments.length) return { status: "unresolved" };
      const first = segments[0];
      const scope = raw.scope ?? [];

      if (first === "crate") {
        const target = deepestTarget(context.unit, segments.slice(1));
        return target ? resolvedTargets([target]) : { status: "unresolved" };
      }
      if (first === "self") {
        if (scope.length) return resolvedTargets([fromFile]);
        const target = deepestTarget(context.unit, context.path.concat(segments.slice(1)));
        return target ? resolvedTargets([target]) : { status: "unresolved" };
      }
      if (first === "super") {
        let count = 0;
        while (count < segments.length && segments[count] === "super") count++;
        let logical = context.path.concat(scope);
        for (let k = 0; k < count; k++) {
          if (!logical.length) return { status: "unresolved" };
          logical = logical.slice(0, -1);
        }
        if (logical.length > context.path.length) {
          return resolvedTargets([fromFile]);
        }
        const rest = segments.slice(count);
        const target = deepestTarget(context.unit, logical.concat(rest));
        return target ? resolvedTargets([target]) : { status: "unresolved" };
      }

      const workspaceCrate = crateByName.get(first);
      if (workspaceCrate) {
        const target = deepestTarget(workspaceCrate, segments.slice(1));
        return target ? resolvedTargets([target]) : { status: "unresolved" };
      }
      if (context.unit.modules.has(first)) {
        const target = deepestTarget(context.unit, segments);
        return target ? resolvedTargets([target]) : { status: "unresolved" };
      }
      return { status: "external" };
    },
  };
};

export const rustAdapter: LanguageAdapter = {
  id: "rust",
  extensions: [".rs"],
  manifests: (filePath) => posix.basename(filePath) === "Cargo.toml",
  createAnalyzer: buildAnalyzer,
};
