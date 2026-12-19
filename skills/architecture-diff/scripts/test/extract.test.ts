import assert from "node:assert/strict";
import { test } from "node:test";
import { ADAPTERS, componentIdOf, type LanguageAdapter, type Resolution } from "../extract.ts";
import { maskPython } from "../languages/python.ts";

const js = ADAPTERS.find((adapter) => adapter.id === "js")!;
const python = ADAPTERS.find((adapter) => adapter.id === "python")!;

const analyzerOf = (adapter: LanguageAdapter, files: string[]) =>
  adapter.createAnalyzer({
    files: new Map(files.map((file) => [file, ""])),
    paths: new Set(files),
    manifests: new Map(),
  });

const targetsOf = (resolution: Resolution, message = "expected resolved imports"): string[] => {
  assert.equal(resolution.status, "resolved", message);
  return resolution.status === "resolved" ? resolution.targets : [];
};

test("extracts JS/TS imports and ignores comments, strings, templates, and regexes", () => {
  const code = [
    '// import fake from "./comment"',
    'import { a } from "./a";',
    'import type { T } from "../types";',
    'import "./side-effect";',
    "export { b as c } from './b';",
    'export * from "./star";',
    'export type { X } from "./types";',
    'const s = "import x from \'./string\'";',
    'const t = `import y from "./template"`;',
    '/* require("./block") */',
    'const r = require("./cjs");',
    'const d = import("./dynamic");',
    'const re = /import "nope"/;',
    "export { a }",
    "const later = 1;",
  ].join("\n");
  const analyzer = analyzerOf(js, ["src/file.ts"]);
  const imports = analyzer.extract("src/file.ts", code).map(({ specifier, line }) => ({ specifier, line }));
  assert.deepEqual(imports, [
    { specifier: "./a", line: 2 },
    { specifier: "../types", line: 3 },
    { specifier: "./side-effect", line: 4 },
    { specifier: "./b", line: 5 },
    { specifier: "./star", line: 6 },
    { specifier: "./types", line: 7 },
    { specifier: "./cjs", line: 11 },
    { specifier: "./dynamic", line: 12 },
  ]);
});

test("resolves relative JS/TS imports across extensions and index files", () => {
  const files = [
    "src/api/a.ts",
    "src/core/index.ts",
    "src/core/b.tsx",
    "src/legacy/old.js",
  ];
  const analyzer = analyzerOf(js, files);
  const resolve = (specifier: string, from = "src/api/a.ts") =>
    analyzer.resolve(from, { specifier, line: 1 });
  assert.deepEqual(targetsOf(resolve("../core")), ["src/core/index.ts"]);
  assert.deepEqual(targetsOf(resolve("../core/b.js")), ["src/core/b.tsx"]);
  assert.deepEqual(targetsOf(resolve("../legacy/old")), ["src/legacy/old.js"]);
  assert.deepEqual(resolve("react"), { status: "external" });
  assert.deepEqual(resolve("../../outside"), { status: "unresolved" });
  assert.deepEqual(targetsOf(resolve("./a.ts")), ["src/api/a.ts"]);
});

test("extracts Python import forms and ignores comments and strings", () => {
  const code = [
    "# import fake",
    "import os, a.b as c",
    "from . import one, two  # comment",
    "from .mod import thing",
    "from ..pkg.sub import (",
    "    alpha,",
    "    beta as b,",
    ")",
    'text = """',
    "from .fake import nope",
    "import alsofake",
    '"""',
    'x = "import nope2"',
  ].join("\n");
  assert.ok(!maskPython(code).includes("fake"));
  const analyzer = analyzerOf(python, ["pkg/app.py"]);
  const imports = analyzer
    .extract("pkg/app.py", code)
    .map(({ specifier, line, names }) => ({ specifier, line, names }));
  assert.deepEqual(imports, [
    { specifier: "os", line: 2, names: undefined },
    { specifier: "a.b", line: 2, names: undefined },
    { specifier: ".", line: 3, names: ["one", "two"] },
    { specifier: ".mod", line: 4, names: ["thing"] },
    { specifier: "..pkg.sub", line: 5, names: ["alpha", "beta"] },
  ]);
});

test("resolves Python relative and repo-root absolute imports", () => {
  const files = [
    "pkg/__init__.py",
    "pkg/mod.py",
    "pkg/sub/__init__.py",
    "pkg/sub/one.py",
    "pkg/sub/two.py",
    "pkg/sub/caller.py",
    "src/app.py",
  ];
  const analyzer = analyzerOf(python, files);
  const resolve = (from: string, raw: { specifier: string; line: number; names?: string[] }) =>
    analyzer.resolve(from, raw);
  assert.deepEqual(targetsOf(resolve("pkg/sub/caller.py", { specifier: ".", line: 1, names: ["one", "two"] })), [
    "pkg/sub/one.py",
    "pkg/sub/two.py",
  ]);
  assert.deepEqual(targetsOf(resolve("pkg/sub/caller.py", { specifier: "..mod", line: 1, names: ["thing"] })), [
    "pkg/mod.py",
  ]);
  assert.deepEqual(targetsOf(resolve("pkg/sub/caller.py", { specifier: "pkg.mod", line: 1, names: ["x"] })), [
    "pkg/mod.py",
  ]);
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: "os", line: 1 }), { status: "external" });
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: ".missing", line: 1 }), { status: "unresolved" });
  assert.deepEqual(targetsOf(resolve("pkg/sub/caller.py", { specifier: ".", line: 1, names: [] })), [
    "pkg/sub/__init__.py",
  ]);
});

test("component ids group files by directory depth", () => {
  assert.equal(componentIdOf("src/api/users.ts", 2), "src/api");
  assert.equal(componentIdOf("src/api/v1/users.ts", 2), "src/api");
  assert.equal(componentIdOf("src/api/users.ts", 1), "src");
  assert.equal(componentIdOf("main.py", 2), ".");
  assert.equal(componentIdOf("skills/statechart/scripts/test/x.ts", 4), "skills/statechart/scripts/test");
});
