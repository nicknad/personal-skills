import assert from "node:assert/strict";
import { test } from "node:test";
import type { Resolution } from "../extract.ts";
import { rustAdapter } from "../languages/rust.ts";

const analyzerOf = (
  files: Record<string, string>,
  manifests: Record<string, string> = { "Cargo.toml": '[package]\nname = "demo"\n' },
) => {
  const filesMap = new Map(Object.entries(files));
  const manifestMap = new Map(Object.entries(manifests));
  return rustAdapter.createAnalyzer({
    files: filesMap,
    paths: new Set([...filesMap.keys(), ...manifestMap.keys()]),
    manifests: manifestMap,
  });
};

const targetsOf = (resolution: Resolution, expected?: string[]): string[] => {
  assert.equal(resolution.status, "resolved", JSON.stringify(resolution));
  return resolution.status === "resolved" ? resolution.targets : [];
};

const pickImports = (imports: ReturnType<ReturnType<typeof analyzerOf>["extract"]>) =>
  imports.map(({ specifier, line, scope }) =>
    scope ? { specifier, line, scope } : { specifier, line },
  );

test("extracts Rust use paths and ignores nested comments, raw strings, chars, and lifetimes", () => {
  const code = [
    "// use fake::a;",
    "/* outer /* nested use fake::b; */ still use fake::c; */",
    "use crate::core::Service;",
    "pub use super::util::{self, helper as h};",
    "use crate::models::{User, Account as Acct};",
    'const RAW: &str = r#"use fake::d;"#;',
    'const TXT: &str = "use fake::e;";',
    "const CHR: char = 'x';",
    "fn f<'a>(x: &'a str) -> &'a str {",
    "    use self::inner::Thing;",
    "    x",
    "}",
    "extern crate other_lib as other;",
    "mod tests {",
    "    use super::*;",
    "}",
  ].join("\n");
  const analyzer = analyzerOf({ "src/lib.rs": code });
  assert.deepEqual(pickImports(analyzer.extract("src/lib.rs", code)), [
    { specifier: "crate::core::Service", line: 3 },
    { specifier: "super::util", line: 4 },
    { specifier: "super::util::helper", line: 4 },
    { specifier: "crate::models::User", line: 5 },
    { specifier: "crate::models::Account", line: 5 },
    { specifier: "self::inner::Thing", line: 10 },
    { specifier: "other_lib", line: 13 },
    { specifier: "super::*", line: 15, scope: ["tests"] },
  ]);
});

test("expands grouped, nested, glob, and aliased use trees", () => {
  const code = "use crate::foo::{bar::{baz, self as b, *}, qux::*, Quux as Q};\n";
  const analyzer = analyzerOf({ "src/lib.rs": code });
  assert.deepEqual(
    pickImports(analyzer.extract("src/lib.rs", code)).map((entry) => entry.specifier),
    [
      "crate::foo::bar::baz",
      "crate::foo::bar",
      "crate::foo::bar::*",
      "crate::foo::qux::*",
      "crate::foo::Quux",
    ],
  );
});

test("resolves Rust crate, super, self, and item paths through the module tree", () => {
  const files = {
    "Cargo.toml": '[package]\nname = "demo"\n',
    "src/lib.rs": "mod api;\nmod core;\nmod models;\n#[path = \"custom/extra.rs\"]\nmod extra;\n",
    "src/api.rs": "mod handlers;\nmod routes;\n",
    "src/api/handlers.rs": [
      "use crate::core::Service;",
      "use super::routes::Router;",
      "use crate::models::{User, Account};",
      "use crate::missing::Thing;",
      "use serde::Serialize;",
    ].join("\n"),
    "src/api/routes.rs": "use super::handlers::handle;\n",
    "src/core/mod.rs": "pub mod service;\nuse crate::models::User;\n",
    "src/core/service.rs": "use super::super::models::Account;\n",
    "src/models.rs": "pub struct User;\npub struct Account;\n",
    "src/custom/extra.rs": "use crate::models::User;\n",
  };
  const analyzer = analyzerOf(files);
  const handlers = analyzer.extract("src/api/handlers.rs", files["src/api/handlers.rs"]);
  const resolutions = handlers.map((raw) => analyzer.resolve("src/api/handlers.rs", raw));
  assert.deepEqual(targetsOf(resolutions[0]), ["src/core/mod.rs"]);
  assert.deepEqual(targetsOf(resolutions[1]), ["src/api/routes.rs"]);
  assert.deepEqual(targetsOf(resolutions[2]), ["src/models.rs"]);
  assert.deepEqual(targetsOf(resolutions[3]), ["src/models.rs"]);
  assert.equal(resolutions[4].status, "unresolved");
  assert.equal(resolutions[5].status, "external");

  const routeUse = analyzer.extract("src/api/routes.rs", files["src/api/routes.rs"])[0];
  assert.deepEqual(targetsOf(analyzer.resolve("src/api/routes.rs", routeUse)), ["src/api/handlers.rs"]);

  const serviceUse = analyzer.extract("src/core/service.rs", files["src/core/service.rs"])[0];
  assert.deepEqual(targetsOf(analyzer.resolve("src/core/service.rs", serviceUse)), ["src/models.rs"]);

  const modUse = analyzer.extract("src/core/mod.rs", files["src/core/mod.rs"])[0];
  assert.deepEqual(targetsOf(analyzer.resolve("src/core/mod.rs", modUse)), ["src/models.rs"]);

  const extraUse = analyzer.extract("src/custom/extra.rs", files["src/custom/extra.rs"])[0];
  assert.deepEqual(targetsOf(analyzer.resolve("src/custom/extra.rs", extraUse)), ["src/models.rs"]);
});

test("inline module scopes resolve super paths to the owning file", () => {
  const files = {
    "src/lib.rs": "mod api;\nmod models;\n",
    "src/api.rs": "pub mod handlers;\nmod routes;\n",
    "src/models.rs": "pub struct User;\n",
    "src/api/routes.rs": "pub struct Router;\n",
    "src/api/handlers.rs": [
      "use crate::models::User;",
      "mod tests {",
      "    use super::*;",
      "    use super::super::routes::Router;",
      "    use self::helper::Thing;",
      "}",
    ].join("\n"),
  };
  const analyzer = analyzerOf(files);
  const imports = analyzer.extract("src/api/handlers.rs", files["src/api/handlers.rs"]);
  const resolved = imports.map((raw) => analyzer.resolve("src/api/handlers.rs", raw));
  assert.deepEqual(targetsOf(resolved[0]), ["src/models.rs"]);
  assert.deepEqual(targetsOf(resolved[1]), ["src/api/handlers.rs"]);
  assert.deepEqual(targetsOf(resolved[2]), ["src/api/routes.rs"]);
  assert.deepEqual(targetsOf(resolved[3]), ["src/api/handlers.rs"]);
});

test("resolves workspace crates from Cargo.toml package names and path modules", () => {
  const manifests = {
    "Cargo.toml": '[workspace]\nmembers = ["crates/core", "crates/app"]\n',
    "crates/core/Cargo.toml": '[package]\nname = "acme-core"\n',
    "crates/app/Cargo.toml": '[package]\nname = "acme-app"\n',
  };
  const files = {
    "crates/core/src/lib.rs": "pub mod model;\n",
    "crates/core/src/model.rs": "pub struct Item;\n",
    "crates/app/src/main.rs":
      "mod service;\nuse acme_core::model::Item;\nuse crate::service::run;\n",
    "crates/app/src/service.rs": "use acme_core::model::Item;\nuse super::*;\n",
  };
  const analyzer = analyzerOf(files, manifests);

  const mainImports = analyzer.extract("crates/app/src/main.rs", files["crates/app/src/main.rs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("crates/app/src/main.rs", mainImports[0])), [
    "crates/core/src/model.rs",
  ]);
  assert.deepEqual(targetsOf(analyzer.resolve("crates/app/src/main.rs", mainImports[1])), [
    "crates/app/src/service.rs",
  ]);

  const serviceImports = analyzer.extract("crates/app/src/service.rs", files["crates/app/src/service.rs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("crates/app/src/service.rs", serviceImports[0])), [
    "crates/core/src/model.rs",
  ]);
  assert.deepEqual(targetsOf(analyzer.resolve("crates/app/src/service.rs", serviceImports[1])), [
    "crates/app/src/main.rs",
  ]);
});

test("ignores macro_rules bodies and resolves self paths through inline module names", () => {
  const code = [
    "macro_rules! fake {",
    "    () => { use fake_path::Thing; };",
    "}",
    "pub use self::inner::Item;",
    "mod inner {",
    "    pub struct Item;",
    "}",
  ].join("\n");
  const analyzer = analyzerOf({ "src/lib.rs": code });
  const imports = analyzer.extract("src/lib.rs", code);
  assert.deepEqual(pickImports(imports), [{ specifier: "self::inner::Item", line: 4 }]);
  assert.deepEqual(targetsOf(analyzer.resolve("src/lib.rs", imports[0])), ["src/lib.rs"]);
});

test("attributes paths through generated submodules to the deepest known inline module", () => {
  const files = {
    "src/lib.rs": [
      "pub mod api;",
      "pub mod pb {",
      "    pub mod v1 {",
      "        include_proto!();",
      "    }",
      "}",
    ].join("\n"),
    "src/api.rs": "use crate::pb::v1::generated::Thing;\nuse crate::missing::Thing;\n",
  };
  const analyzer = analyzerOf(files);
  const imports = analyzer.extract("src/api.rs", files["src/api.rs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("src/api.rs", imports[0])), ["src/lib.rs"]);
  assert.equal(analyzer.resolve("src/api.rs", imports[1]).status, "unresolved");
});

test("uses an unlinked mod.rs as a root before other unlinked files", () => {
  const manifests = { "benches/Cargo.toml": '[package]\nname = "benches"\n' };
  const files = {
    "benches/src/header_map/mod.rs": "mod basic;\nmod vec_map;\n",
    "benches/src/header_map/basic.rs": "use crate::vec_map::VecMap;\n",
    "benches/src/header_map/vec_map.rs": "pub struct VecMap;\n",
  };
  const analyzer = analyzerOf(files, manifests);
  const imports = analyzer.extract("benches/src/header_map/basic.rs", files["benches/src/header_map/basic.rs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("benches/src/header_map/basic.rs", imports[0])), [
    "benches/src/header_map/vec_map.rs",
  ]);
});

test("emits crate edges from inline, subtable, and workspace Cargo dependencies", () => {
  const manifests = {
    "Cargo.toml": [
      "[workspace]",
      'members = ["crates/core", "crates/util", "crates/app"]',
      "",
      "[workspace.dependencies]",
      'shared-util = { path = "crates/util" }',
    ].join("\n"),
    "crates/core/Cargo.toml": [
      "[package]",
      'name = "acme-core"',
      "",
      "[dependencies.helper]",
      'path = "../util"',
    ].join("\n"),
    "crates/util/Cargo.toml": '[package]\nname = "shared-util"\n',
    "crates/app/Cargo.toml": [
      "[package]",
      'name = "acme-app"',
      "",
      "[dependencies]",
      'acme-core = { path = "../core" }',
      "shared-util = { workspace = true }",
      '# ignored = { path = "../core" }',
      'serde = "1"',
    ].join("\n"),
  };
  const files = {
    "crates/app/src/main.rs": "fn main() {}\n",
    "crates/core/src/lib.rs": "pub fn core() {}\n",
    "crates/util/src/lib.rs": "pub fn util() {}\n",
  };
  const analyzer = analyzerOf(files, manifests);
  assert.deepEqual(analyzer.manifestEdges?.(), [
    {
      file: "crates/app/Cargo.toml",
      line: 5,
      specifier: "acme-core",
      targetFile: "crates/core/Cargo.toml",
      kind: "crate",
    },
    {
      file: "crates/app/Cargo.toml",
      line: 6,
      specifier: "shared-util",
      targetFile: "crates/util/Cargo.toml",
      kind: "crate",
    },
    {
      file: "crates/core/Cargo.toml",
      line: 5,
      specifier: "helper",
      targetFile: "crates/util/Cargo.toml",
      kind: "crate",
    },
  ]);
});

test("links #[path] modules and resolves their imports", () => {
  const files = {
    "src/lib.rs": 'mod models;\n#[path = "custom/extra.rs"]\nmod extra;\n',
    "src/custom/extra.rs": "use crate::models::User;\n",
    "src/models.rs": "pub struct User;\n",
  };
  const analyzer = analyzerOf(files);
  const imports = analyzer.extract("src/custom/extra.rs", files["src/custom/extra.rs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("src/custom/extra.rs", imports[0])), ["src/models.rs"]);
});
