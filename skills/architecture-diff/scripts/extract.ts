// Read two git revisions and build deterministic component/import graphs.
//
// The tool reads git objects only. It never checks out files, runs project
// code, installs dependencies, or evaluates PR content.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import {
  byText,
  EDGE_KIND,
  sortedSites,
  type FileEntry,
  type Graph,
  type GraphComponent,
  type GraphEdge,
  type ImportSite,
  type RevisionInfo,
  type SnapshotStats,
} from "./model.ts";

export interface RawImport {
  specifier: string;
  line: number;
  names?: string[];
}

export interface LanguageAdapter {
  id: string;
  extensions: string[];
  extract(text: string): RawImport[];
  resolve(fromFile: string, raw: RawImport, files: ReadonlySet<string>): string[];
}

const JS_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"];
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

const extractJs = (text: string): RawImport[] => {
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

const resolveJs = (fromFile: string, raw: RawImport, files: ReadonlySet<string>): string[] => {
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

const extractPython = (text: string): RawImport[] => {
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

const resolvePython = (fromFile: string, raw: RawImport, files: ReadonlySet<string>): string[] => {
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

export const ADAPTERS: LanguageAdapter[] = [
  { id: "js", extensions: JS_EXTENSIONS, extract: extractJs, resolve: resolveJs },
  { id: "python", extensions: [".py"], extract: extractPython, resolve: resolvePython },
];

export const SUPPORTED_EXTENSIONS = ADAPTERS.flatMap((adapter) => adapter.extensions);

const adapterFor = (filePath: string): LanguageAdapter | undefined => {
  const ext = posix.extname(filePath).toLowerCase();
  return ADAPTERS.find((adapter) => adapter.extensions.includes(ext));
};

const UNSUPPORTED_SOURCE_EXTENSIONS = new Set([
  ".cs", ".go", ".java", ".kt", ".kts", ".rb", ".rs", ".swift", ".php", ".c", ".cc",
  ".cpp", ".cxx", ".h", ".hpp", ".scala", ".m", ".mm", ".lua", ".pl", ".r", ".ex",
  ".exs", ".dart", ".vue", ".svelte",
]);

export const componentIdOf = (filePath: string, depth: number): string => {
  const dir = posix.dirname(filePath);
  if (dir === ".") return ".";
  return dir.split("/").slice(0, Math.max(1, depth)).join("/");
};

const git = (repo: string, args: string[], encoding: "utf8" | "buffer", input?: string): string | Buffer => {
  try {
    return execFileSync("git", ["-C", repo, ...args], {
      encoding: encoding === "utf8" ? "utf8" : undefined,
      input,
      maxBuffer: 512 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    const e = error as { stderr?: string | Buffer; message?: string };
    const stderr = e.stderr ? e.stderr.toString().trim() : "";
    throw new Error(`git ${args.join(" ")} failed: ${stderr || e.message || "unknown error"}`);
  }
};

const gitText = (repo: string, args: string[]): string => (git(repo, args, "utf8") as string).trim();
const gitBuffer = (repo: string, args: string[], input?: string): Buffer =>
  git(repo, args, "buffer", input) as Buffer;

// Read many blobs with two git processes instead of one per file. Batch-check
// first lets us skip oversized blobs before their bytes are read.
const blobSizes = (repo: string, oids: string[]): Map<string, number> => {
  const sizes = new Map<string, number>();
  if (!oids.length) return sizes;
  const input = `${oids.join("\n")}\n`;
  const lines = (git(repo, ["cat-file", "--batch-check"], "utf8", input) as string)
    .trim()
    .split(/\r?\n/);
  if (lines.length !== oids.length) {
    throw new Error(`git cat-file --batch-check returned ${lines.length} rows for ${oids.length} objects`);
  }
  for (let i = 0; i < oids.length; i++) {
    const [oid, type, sizeText] = lines[i].split(" ");
    if (oid !== oids[i] || type !== "blob" || !/^\d+$/.test(sizeText ?? "")) {
      throw new Error(`git could not read blob ${oids[i]}: ${lines[i]}`);
    }
    sizes.set(oid, Number(sizeText));
  }
  return sizes;
};

const blobContents = (repo: string, oids: string[]): Map<string, Buffer> => {
  const blobs = new Map<string, Buffer>();
  if (!oids.length) return blobs;
  const input = `${oids.join("\n")}\n`;
  const output = gitBuffer(repo, ["cat-file", "--batch"], input);
  let offset = 0;
  for (const oid of oids) {
    const newline = output.indexOf(0x0a, offset);
    if (newline < 0) throw new Error(`git cat-file --batch ended before ${oid}`);
    const header = output.subarray(offset, newline).toString("utf8");
    const [gotOid, type, sizeText] = header.split(" ");
    if (gotOid !== oid || type !== "blob" || !/^\d+$/.test(sizeText ?? "")) {
      throw new Error(`git cat-file --batch returned an unexpected header for ${oid}: ${header}`);
    }
    const size = Number(sizeText);
    const start = newline + 1;
    const end = start + size;
    if (end > output.length) throw new Error(`git cat-file --batch truncated ${oid}`);
    blobs.set(oid, output.subarray(start, end));
    offset = end + 1;
  }
  return blobs;
};

export interface RangeSpec {
  base: string;
  head: string;
  triple: boolean;
}

export const parseRange = (range: string): RangeSpec => {
  if (range.includes("...")) {
    const parts = range.split("...");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(`Invalid revision range: ${range}. Use base...head or base..head.`);
    }
    return { base: parts[0], head: parts[1], triple: true };
  }
  const parts = range.split("..");
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { base: parts[0], head: parts[1], triple: false };
  }
  throw new Error(`Invalid revision range: ${range}. Use base...head or base..head.`);
};

export const resolveRange = (repo: string, range: string): { base: RevisionInfo; head: RevisionInfo } => {
  const spec = parseRange(range);
  const headRevision = gitText(repo, ["rev-parse", "--verify", `${spec.head}^{commit}`]);
  const baseRevision = spec.triple
    ? gitText(repo, ["merge-base", spec.base, spec.head])
    : gitText(repo, ["rev-parse", "--verify", `${spec.base}^{commit}`]);
  const treeOf = (revision: string) => gitText(repo, ["rev-parse", `${revision}^{tree}`]);
  return {
    base: { revision: baseRevision, tree: treeOf(baseRevision) },
    head: { revision: headRevision, tree: treeOf(headRevision) },
  };
};

export interface Snapshot {
  revision: string;
  tree: string;
  graph: Graph;
  stats: SnapshotStats;
}

export interface SnapshotOptions {
  depth: number;
  maxFileBytes: number;
}

interface TreeEntry {
  mode: string;
  type: string;
  oid: string;
  path: string;
}

const listTree = (repo: string, tree: string): TreeEntry[] => {
  const output = gitBuffer(repo, ["ls-tree", "-r", "-z", tree]).toString("utf8");
  const entries: TreeEntry[] = [];
  for (const record of output.split("\0")) {
    if (!record) continue;
    const tab = record.indexOf("\t");
    if (tab < 0) continue;
    const [mode, type, oid] = record.slice(0, tab).split(" ");
    entries.push({ mode, type, oid, path: record.slice(tab + 1) });
  }
  return entries.sort((a, b) => byText(a.path, b.path));
};

export const buildSnapshot = (
  repo: string,
  revision: string,
  tree: string,
  options: SnapshotOptions,
): Snapshot => {
  const stats: SnapshotStats = {
    parsedFiles: 0,
    skippedLarge: 0,
    skippedBinary: 0,
    unsupportedLanguages: {},
    unresolvedImports: 0,
    externalImports: 0,
  };
  const files = new Map<string, { entry: FileEntry; text: string }>();

  const candidates: TreeEntry[] = [];
  for (const item of listTree(repo, tree)) {
    if (item.type !== "blob" || (item.mode !== "100644" && item.mode !== "100755")) continue;
    const ext = posix.extname(item.path).toLowerCase();
    if (!adapterFor(item.path)) {
      if (UNSUPPORTED_SOURCE_EXTENSIONS.has(ext)) {
        stats.unsupportedLanguages[ext] = (stats.unsupportedLanguages[ext] ?? 0) + 1;
      }
      continue;
    }
    candidates.push(item);
  }
  const uniqueOids = [...new Set(candidates.map((item) => item.oid))].sort(byText);
  const sizes = blobSizes(repo, uniqueOids);
  const wanted: string[] = [];
  for (const oid of uniqueOids) {
    if ((sizes.get(oid) ?? 0) <= options.maxFileBytes) wanted.push(oid);
  }
  const blobs = blobContents(repo, wanted);
  for (const item of candidates) {
    const bytes = blobs.get(item.oid);
    if (!bytes) {
      stats.skippedLarge++;
      continue;
    }
    if (bytes.includes(0)) {
      stats.skippedBinary++;
      continue;
    }
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    files.set(item.path, {
      entry: { path: item.path, sha256: createHash("sha256").update(bytes).digest("hex") },
      text,
    });
  }
  stats.parsedFiles = files.size;
  const fileSet = new Set(files.keys());

  const componentFiles = new Map<string, FileEntry[]>();
  for (const [filePath, { entry }] of files) {
    const id = componentIdOf(filePath, options.depth);
    const list = componentFiles.get(id) ?? [];
    list.push(entry);
    componentFiles.set(id, list);
  }

  const evidence = new Map<string, GraphEdge>();
  for (const [filePath, { text }] of files) {
    const adapter = adapterFor(filePath);
    if (!adapter) continue;
    const from = componentIdOf(filePath, options.depth);
    for (const raw of adapter.extract(text)) {
      const targets = adapter.resolve(filePath, raw, fileSet);
      if (!targets.length) {
        if (raw.specifier.startsWith(".")) stats.unresolvedImports++;
        else stats.externalImports++;
        continue;
      }
      for (const targetFile of targets) {
        const to = componentIdOf(targetFile, options.depth);
        if (to === from) continue;
        const key = `${from}\0${to}`;
        let edge = evidence.get(key);
        if (!edge) {
          edge = { kind: EDGE_KIND, from, to, sites: [] };
          evidence.set(key, edge);
        }
        edge.sites.push({ file: filePath, line: raw.line, specifier: raw.specifier });
      }
    }
  }

  const components: GraphComponent[] = [...componentFiles.entries()]
    .map(([id, list]) => ({
      id,
      files: list.sort((a, b) => byText(a.path, b.path)),
    }))
    .sort((a, b) => byText(a.id, b.id));

  const edges: GraphEdge[] = [...evidence.values()]
    .map((edge) => ({ ...edge, sites: sortedSites(edge.sites) }))
    .sort((a, b) => byText(a.from, b.from) || byText(a.to, b.to));

  return { revision, tree, graph: { components, edges }, stats };
};
