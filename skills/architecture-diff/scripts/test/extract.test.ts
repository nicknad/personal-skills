import assert from "node:assert/strict";
import { test } from "node:test";
import { ADAPTERS, componentIdOf, maskPython } from "../extract.ts";

const js = ADAPTERS.find((adapter) => adapter.id === "js")!;
const python = ADAPTERS.find((adapter) => adapter.id === "python")!;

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
  const imports = js.extract(code).map(({ specifier, line }) => ({ specifier, line }));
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
  const files = new Set([
    "src/api/a.ts",
    "src/core/index.ts",
    "src/core/b.tsx",
    "src/legacy/old.js",
  ]);
  const resolve = (specifier: string, from = "src/api/a.ts") =>
    js.resolve(from, { specifier, line: 1 }, files);
  assert.deepEqual(resolve("../core"), ["src/core/index.ts"]);
  assert.deepEqual(resolve("../core/b.js"), ["src/core/b.tsx"]);
  assert.deepEqual(resolve("../legacy/old"), ["src/legacy/old.js"]);
  assert.deepEqual(resolve("react"), []);
  assert.deepEqual(resolve("../../outside"), []);
  assert.deepEqual(resolve("./a.ts"), ["src/api/a.ts"]);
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
  const imports = python.extract(code).map(({ specifier, line, names }) => ({ specifier, line, names }));
  assert.deepEqual(imports, [
    { specifier: "os", line: 2, names: undefined },
    { specifier: "a.b", line: 2, names: undefined },
    { specifier: ".", line: 3, names: ["one", "two"] },
    { specifier: ".mod", line: 4, names: ["thing"] },
    { specifier: "..pkg.sub", line: 5, names: ["alpha", "beta"] },
  ]);
});

test("resolves Python relative and repo-root absolute imports", () => {
  const files = new Set([
    "pkg/__init__.py",
    "pkg/mod.py",
    "pkg/sub/__init__.py",
    "pkg/sub/one.py",
    "pkg/sub/two.py",
    "pkg/sub/caller.py",
    "src/app.py",
  ]);
  const resolve = (from: string, raw: { specifier: string; line: number; names?: string[] }) =>
    python.resolve(from, raw, files);
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: ".", line: 1, names: ["one", "two"] }), [
    "pkg/sub/one.py",
    "pkg/sub/two.py",
  ]);
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: "..mod", line: 1, names: ["thing"] }), [
    "pkg/mod.py",
  ]);
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: "pkg.mod", line: 1, names: ["x"] }), [
    "pkg/mod.py",
  ]);
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: "os", line: 1 }), []);
  assert.deepEqual(resolve("pkg/sub/caller.py", { specifier: ".", line: 1, names: [] }), [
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
