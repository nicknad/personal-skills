import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChildResult } from "../adapters/contract.ts";
import { discoverCoyote } from "../adapters/coyote/discover.ts";
import { discoverSpin } from "../adapters/spin/discover.ts";
import { runDoctor } from "../verify/doctor.ts";

// Discovery reads a few environment variables, and the test process may have
// inherited them from a live toolchain. node:test runs each file in its own
// process, so clearing them here cannot leak into the other test files.
const saved: Record<string, string | undefined> = {};
for (const name of ["DOTNET", "COYOTE", "SPIN_HOME", "TLA2TOOLS", "JAVA", "CC", "LEAN_SYSROOT"])
  if (process.env[name] !== undefined) {
    saved[name] = process.env[name];
    delete process.env[name];
  }
process.on("exit", () => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

type Script = { stdout?: string; stderr?: string; error?: Error; status?: number | null };

/** A probe with canned responses, so discovery is tested without tools. */
const scriptOf = (scripts: Record<string, Script>) => {
  const probe = (file: string, args: string[]): Promise<ChildResult> => {
    const script = scripts[file];
    return Promise.resolve({
      status: script?.status ?? null,
      signal: null,
      stdout: script?.stdout ?? "",
      stderr: script?.stderr ?? "",
      error: script?.error ?? (script === undefined ? new Error("no script") : undefined),
    });
  };
  return probe;
};

test("spin discovery reports spin and the compiler it found", async () => {
  const probe = scriptOf({
    spin: { status: 0, stdout: "Spin Version 6.5.3 -- 3 November 2024\n" },
    "spin.exe": { status: 0, stdout: "Spin Version 6.5.3 -- 3 November 2024\n" },
    "gcc.exe": { status: 0, stdout: "gcc.exe (tdm64-1) 10.3.0\n" },
    gcc: { status: 0, stdout: "gcc.exe (tdm64-1) 10.3.0\n" },
    clang: { status: 0, stdout: "clang version 17\n" },
    cc: { status: 0, stdout: "cc\n" },
  });
  const discovery = await discoverSpin({ probe });
  assert.equal(discovery.ready, true);
  assert.equal(discovery.toolchain?.spinVersion, "6.5.3");
  assert.equal(discovery.toolchain?.ccVersion, "10.3.0");
});

test("spin discovery names both missing tools in the operator's words", async () => {
  const discovery = await discoverSpin({ probe: scriptOf({}) });
  assert.equal(discovery.ready, false);
  assert.equal(discovery.missing.length, 2);
  assert.match(discovery.missing[0], /Spin model checker/);
  assert.match(discovery.missing[1], /no C compiler/);
});

test("a failing .NET host is not mistaken for the coyote tool", async () => {
  const probe = scriptOf({
    dotnet: { status: 0, stdout: "11.0.100 [C:/dotnet/sdk]\n" },
    coyote: {
      status: 2147516566,
      stderr:
        "You must install or update .NET to run this application.\nFramework: 'Microsoft.NETCore.App', version '8.0.0' (x64)\n",
    },
  });
  const discovery = await discoverCoyote({ probe });
  assert.equal(discovery.ready, false);
  assert.ok(
    discovery.missing.some((message) => /coyote tool is not on PATH/.test(message)),
    discovery.missing.join("; "),
  );
});

test("a version-printing coyote counts as found even though --version exits nonzero", async () => {
  const probe = scriptOf({
    coyote: { status: 1, stdout: "1.7.11+4d2f9dd4e0fdeb528557e7058f3e4379c184c6da\n" },
    dotnet: { status: 0, stdout: "11.0.100 [C:/dotnet/sdk]\n" },
  });
  const discovery = await discoverCoyote({ probe });
  assert.equal(discovery.ready, true);
  assert.equal(discovery.toolchain?.coyoteVersion, "1.7.11+4d2f9dd4e0fdeb528557e7058f3e4379c184c6da");
  assert.deepEqual(discovery.toolchain?.dotnetSdks, ["11.0.100"]);
});

test("a .NET SDK older than 8 is not ready for the harness", async () => {
  const probe = scriptOf({
    coyote: { status: 1, stdout: "1.7.11+4d2f9dd4e0fdeb528557e7058f3e4379c184c6da\n" },
    dotnet: { status: 0, stdout: "6.0.100 [C:/dotnet/sdk]\n" },
  });
  const discovery = await discoverCoyote({ probe });
  assert.equal(discovery.ready, false);
  assert.ok(
    discovery.missing.some((message) => /needs version 8 or later/.test(message)),
    discovery.missing.join("; "),
  );
});

test("doctor reports every engine and never claims one is installed when it is not", async () => {
  const text = await runDoctor(undefined, scriptOf({}));
  for (const engine of ["Coyote:", "Spin:", "TLA\\+ / TLC:", "Lean 4:"]) {
    assert.match(text, new RegExp(`${engine} NOT READY`));
  }
  assert.match(text, /The base profile needs only Node/);
});

test("doctor narrows to one engine on request", async () => {
  const text = await runDoctor("spin", scriptOf({}));
  assert.match(text, /Spin: NOT READY/);
  assert.doesNotMatch(text, /Coyote:/);
  assert.doesNotMatch(text, /Lean 4:/);
});
