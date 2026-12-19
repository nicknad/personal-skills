// C# namespace and type index with using-directive resolution.
//
// Files are indexed for declared namespaces and types (including nested types
// and block or file-scoped namespaces). `using N;`, `using static N.T;`, and
// `using A = N.T;` resolve through those indexes. Unknown targets are treated
// as external assemblies because their source is not in the repository.

import { posix } from "node:path";
import type {
  AnalyzerInput,
  LanguageAdapter,
  LanguageAnalyzer,
  ManifestEdge,
  RawImport,
  Resolution,
} from "../language.ts";
import { byText } from "../model.ts";

export interface CsharpToken {
  type: "ident" | "punct" | "string";
  value: string;
  line: number;
}

const isIdentStart = (c: string | undefined): boolean =>
  c !== undefined && /[\p{L}_]/u.test(c);
const isIdentPart = (c: string | undefined): boolean =>
  c !== undefined && /[\p{L}\p{Nd}_]/u.test(c);

const charLiteralEnd = (text: string, start: number): number | undefined => {
  if (text[start] !== "'") return undefined;
  let j = start + 1;
  if (j >= text.length || text[j] === "\n") return undefined;
  if (text[j] === "\\") {
    if (text[j + 1] === "'") return text[j + 2] === "'" ? j + 3 : undefined;
    j += 2;
    while (j < text.length && text[j] !== "'" && text[j] !== "\n") j++;
    return text[j] === "'" ? j + 1 : undefined;
  }
  const cp = text.codePointAt(j);
  if (cp === undefined) return undefined;
  const width = cp > 0xffff ? 2 : 1;
  return text[j + width] === "'" ? j + width + 1 : undefined;
};

const nestedLiteral = (text: string, start: number): { end: number; newlines: number } | undefined => {
  if (text[start] === "'") {
    const end = charLiteralEnd(text, start);
    if (end === undefined) return undefined;
    return { end, newlines: 0 };
  }
  if (text[start] === "/" && text[start + 1] === "/") {
    let j = start + 2;
    while (j < text.length && text[j] !== "\n") j++;
    return { end: j, newlines: 0 };
  }
  if (text[start] === "/" && text[start + 1] === "*") {
    let j = start + 2;
    let newlines = 0;
    while (j < text.length && !(text[j] === "*" && text[j + 1] === "/")) {
      if (text[j] === "\n") newlines++;
      j++;
    }
    return { end: Math.min(j + 2, text.length), newlines };
  }
  if (text[start] === '"' || text[start] === "$" || text[start] === "@") {
    return skipString(text, start);
  }
  return undefined;
};

function skipString(text: string, start: number): { end: number; newlines: number } | undefined {
  let i = start;
  let dollars = 0;
  let verbatim = false;
  while (text[i] === "$" || text[i] === "@") {
    if (text[i] === "$") dollars++;
    else verbatim = true;
    i++;
  }
  if (text[i] !== '"') return undefined;
  let quoteCount = 0;
  while (text[i + quoteCount] === '"') quoteCount++;
  let newlines = 0;
  const count = (from: number, to: number) => {
    for (let k = from; k < to; k++) if (text[k] === "\n") newlines++;
  };

  if (quoteCount >= 3) {
    const closing = '"'.repeat(quoteCount);
    let end = text.indexOf(closing, i + quoteCount);
    if (end < 0) end = text.length;
    count(start, end);
    return { end: Math.min(end + quoteCount, text.length), newlines };
  }

  let j = i + 1;
  let depth = 0;
  while (j < text.length) {
    const c = text[j];
    if (depth === 0) {
      if (verbatim) {
        if (c === '"') {
          if (text[j + 1] === '"') {
            j += 2;
            continue;
          }
          j++;
          break;
        }
      } else {
        if (c === "\\") {
          if (text[j + 1] === "\n") newlines++;
          j += 2;
          continue;
        }
        if (c === '"') {
          j++;
          break;
        }
      }
      if (dollars > 0 && c === "{") {
        if (text[j + 1] === "{") {
          j += 2;
          continue;
        }
        depth++;
        j++;
        continue;
      }
      if (dollars > 0 && c === "}") {
        if (text[j + 1] === "}") {
          j += 2;
          continue;
        }
        j++;
        continue;
      }
    } else {
      if (c === "{") {
        depth++;
        j++;
        continue;
      }
      if (c === "}") {
        depth--;
        j++;
        continue;
      }
      const nested = nestedLiteral(text, j);
      if (nested) {
        count(j, nested.end);
        j = nested.end;
        continue;
      }
    }
    if (c === "\n") newlines++;
    j++;
  }
  return { end: j, newlines };
}

export const lexCsharp = (text: string): CsharpToken[] => {
  const tokens: CsharpToken[] = [];
  let i = 0;
  let line = 1;
  let lineStart = true;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\n") {
      line++;
      lineStart = true;
      i++;
      continue;
    }
    if (ch === "\r") {
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (lineStart && ch === "#") {
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    lineStart = false;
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
    if (ch === "'") {
      const end = charLiteralEnd(text, i);
      if (end !== undefined) {
        i = end;
        continue;
      }
    }
    if (ch === '"' || ch === "$" || ch === "@") {
      const literal = skipString(text, i);
      if (literal) {
        tokens.push({ type: "string", value: "", line });
        line += literal.newlines;
        i = literal.end;
        continue;
      }
      if (ch === "@" && isIdentStart(text[i + 1])) {
        let j = i + 2;
        while (j < text.length && isIdentPart(text[j])) j++;
        tokens.push({ type: "ident", value: text.slice(i + 1, j), line });
        i = j;
        continue;
      }
      tokens.push({ type: "punct", value: ch, line });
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

interface DeclaredType {
  fullName: string;
  namespaceName: string;
}

interface ParsedCsharp {
  imports: RawImport[];
  types: DeclaredType[];
}

const parseDottedPath = (
  tokens: CsharpToken[],
  start: number,
): { name: string; next: number } | undefined => {
  let i = start;
  if (tokens[i]?.type === "ident" && tokens[i].value === "global" && tokens[i + 1]?.value === "::") {
    i += 2;
  } else if (tokens[i]?.value === "::") {
    i++;
  }
  if (tokens[i]?.type !== "ident") return undefined;
  let name = tokens[i].value;
  i++;
  while (tokens[i]?.value === "." || tokens[i]?.value === "::") {
    const next = tokens[i + 1];
    if (next?.type !== "ident") return undefined;
    name += `.${next.value}`;
    i += 2;
  }
  return { name, next: i };
};

const parseUsing = (
  tokens: CsharpToken[],
  usingIndex: number,
  scope: string[],
): { raw: RawImport; next: number } | undefined => {
  const line = tokens[usingIndex].line;
  let j = usingIndex + 1;
  if (tokens[j]?.value === "(") return undefined;
  let mode: RawImport["mode"] = "namespace";
  if (tokens[j]?.type === "ident" && tokens[j].value === "static") {
    mode = "type";
    j++;
  } else if (tokens[j]?.type === "ident" && tokens[j + 1]?.value === "=") {
    mode = "alias";
    j += 2;
  }
  const path = parseDottedPath(tokens, j);
  if (!path || tokens[path.next]?.value !== ";") return undefined;
  const raw: RawImport = { specifier: path.name, line, mode };
  if (scope.length) raw.scope = scope;
  return { raw, next: path.next + 1 };
};

export const parseCsharpFile = (text: string): ParsedCsharp => {
  const tokens = lexCsharp(text);
  const imports: RawImport[] = [];
  const types: DeclaredType[] = [];
  const braces: Array<{ namespace?: string; typeName?: string }> = [];
  let fileNamespace = "";
  let i = 0;

  const activeNamespace = (): string => {
    for (let k = braces.length - 1; k >= 0; k--) {
      if (braces[k].namespace !== undefined) return braces[k].namespace!;
    }
    return fileNamespace;
  };
  const activeTypes = (): string[] =>
    braces.filter((entry) => entry.typeName !== undefined).map((entry) => entry.typeName!);

  while (i < tokens.length) {
    const token = tokens[i];
    if (token.type === "punct" && token.value === "{") {
      braces.push({});
      i++;
      continue;
    }
    if (token.type === "punct" && token.value === "}") {
      braces.pop();
      i++;
      continue;
    }
    if (token.type === "ident" && token.value === "namespace") {
      const path = parseDottedPath(tokens, i + 1);
      if (path) {
        const delim = tokens[path.next];
        const parent = activeNamespace();
        const fullNamespace = parent ? `${parent}.${path.name}` : path.name;
        if (delim?.value === ";") {
          fileNamespace = fullNamespace;
          i = path.next + 1;
          continue;
        }
        if (delim?.value === "{") {
          braces.push({ namespace: fullNamespace });
          i = path.next + 1;
          continue;
        }
      }
    }
    if (token.type === "ident" && token.value === "using") {
      const scope = activeNamespace().split(".").filter(Boolean);
      const directive = parseUsing(tokens, i, scope);
      if (directive) {
        imports.push(directive.raw);
        i = directive.next;
        continue;
      }
    }
    if (
      token.type === "ident" &&
      (token.value === "class" ||
        token.value === "struct" ||
        token.value === "interface" ||
        token.value === "enum" ||
        token.value === "record")
    ) {
      let j = i + 1;
      if (
        token.value === "record" &&
        tokens[j]?.type === "ident" &&
        (tokens[j].value === "class" || tokens[j].value === "struct")
      ) {
        j++;
      }
      if (tokens[j]?.type === "ident") {
        const name = tokens[j].value;
        let k = j + 1;
        while (k < tokens.length && tokens[k].value !== "{" && tokens[k].value !== ";") k++;
        if (k < tokens.length) {
          const namespaceName = activeNamespace();
          const outer = activeTypes();
          const fullName = [namespaceName, ...outer, name].filter(Boolean).join(".");
          types.push({ fullName, namespaceName });
          if (tokens[k].value === "{") braces.push({ typeName: name });
          i = k + 1;
          continue;
        }
      }
    }
    i++;
  }
  return { imports, types };
};

interface ProjectReference {
  include: string;
  line: number;
}

const parseProjectReferences = (text: string): ProjectReference[] => {
  const chars = text.split("");
  for (const comment of text.matchAll(/<!--[\s\S]*?-->/g)) {
    const start = comment.index ?? 0;
    for (let i = start; i < start + comment[0].length; i++) {
      if (chars[i] !== "\n" && chars[i] !== "\r") chars[i] = " ";
    }
  }
  const masked = chars.join("");
  const refs: ProjectReference[] = [];
  for (const tag of masked.matchAll(/<ProjectReference\b([^>]*)>/g)) {
    const attrs = tag[1];
    const include = /\bInclude\s*=\s*(?:"([^"]+)"|'([^']+)')/.exec(attrs);
    if (!include) continue;
    const value = (include[1] ?? include[2]).trim();
    if (!value || value.includes("$(")) continue;
    const line = masked.slice(0, tag.index ?? 0).split(/\r?\n/).length;
    refs.push({ include: value, line });
  }
  return refs;
};

const buildAnalyzer = (input: AnalyzerInput): LanguageAnalyzer => {
  const parsedByFile = new Map<string, ParsedCsharp>();
  const namespaceIndex = new Map<string, Set<string>>();
  const typeIndex = new Map<string, Set<string>>();
  const addTo = (index: Map<string, Set<string>>, key: string, file: string) => {
    const set = index.get(key) ?? new Set<string>();
    set.add(file);
    index.set(key, set);
  };

  for (const file of [...input.files.keys()].sort(byText)) {
    const parsed = parseCsharpFile(input.files.get(file)!);
    parsedByFile.set(file, parsed);
    for (const declared of parsed.types) {
      if (declared.namespaceName) addTo(namespaceIndex, declared.namespaceName, file);
      addTo(typeIndex, declared.fullName, file);
    }
  }

  const projectManifests = [...input.manifests.keys()]
    .filter((file) => posix.extname(file).toLowerCase() === ".csproj")
    .sort(byText);
  const projectSet = new Set(projectManifests);
  const manifestEdges: ManifestEdge[] = [];
  for (const manifest of projectManifests) {
    const dir = posix.dirname(manifest);
    for (const reference of parseProjectReferences(input.manifests.get(manifest)!)) {
      const include = reference.include.replaceAll("\\", "/");
      const target = posix.normalize(posix.join(dir, include));
      if (!projectSet.has(target)) continue;
      manifestEdges.push({
        file: manifest,
        line: reference.line,
        specifier: reference.include,
        targetFile: target,
        kind: "project",
      });
    }
  }
  manifestEdges.sort(
    (a, b) =>
      byText(a.file, b.file) ||
      a.line - b.line ||
      byText(a.specifier, b.specifier) ||
      byText(a.targetFile, b.targetFile),
  );

  const filesOf = (set: Set<string> | undefined): string[] => (set ? [...set].sort(byText) : []);

  // C# resolves a using target from the innermost enclosing namespace outward.
  const candidates = function* (specifier: string, scope: string[]): Generator<string> {
    for (let i = scope.length; i >= 0; i--) {
      const prefix = scope.slice(0, i).join(".");
      yield prefix ? `${prefix}.${specifier}` : specifier;
    }
  };

  return {
    extract: (filePath) => parsedByFile.get(filePath)?.imports ?? [],
    manifestEdges: () => manifestEdges,
    resolve: (_fromFile, raw): Resolution => {
      const scope = raw.scope ?? [];
      let targets: string[] = [];
      if (raw.mode === "alias") {
        for (const candidate of candidates(raw.specifier, scope)) {
          targets = filesOf(typeIndex.get(candidate));
          if (targets.length) break;
          targets = filesOf(namespaceIndex.get(candidate));
          if (targets.length) break;
        }
      } else {
        const index = raw.mode === "type" ? typeIndex : namespaceIndex;
        for (const candidate of candidates(raw.specifier, scope)) {
          targets = filesOf(index.get(candidate));
          if (targets.length) break;
        }
      }
      return targets.length ? { status: "resolved", targets } : { status: "external" };
    },
  };
};

export const csharpAdapter: LanguageAdapter = {
  id: "csharp",
  extensions: [".cs"],
  manifests: (filePath) => posix.extname(filePath).toLowerCase() === ".csproj",
  createAnalyzer: buildAnalyzer,
};
