import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { parseDoctor, parseReplay, parseVerify } from "../verify/cli.ts";

const work = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-cli-"));

const writeCase = (name: string, text: string): string => {
  const file = path.join(work, name);
  fs.writeFileSync(file, text);
  return file;
};

const csproj = writeCase("MyService.Tests.csproj", "<Project />");
const pml = writeCase("model.pml", "init { skip }");
const spec = writeCase("spec.tla", "---- MODULE spec ----\n====");
const config = writeCase("spec.cfg", "SPECIFICATION spec");
const trace = writeCase("bug.trace", "{}");

test("verify selects each engine and validates its required inputs", () => {
  const coyote = parseVerify(["--engine", "coyote", "--project", csproj]);
  assert.equal(coyote.engine, "coyote");
  assert.equal(coyote.out, "statechart-output");
  const spin = parseVerify(["--engine", "spin", "--model", pml, "--out", "o"]);
  assert.equal(spin.engine, "spin");
  assert.equal(spin.model, pml);
  const both = parseVerify(["--engine", "both", "--project", csproj, "--model", pml]);
  assert.equal(both.engine, "both");
  const tla = parseVerify(["--engine", "tla", "--spec", spec]);
  assert.equal(tla.configFile, config);
});

test("verify rejects the wrong engine's flags", () => {
  assert.throws(() => parseVerify(["--engine", "spin", "--model", pml, "--spec", spec]), /--spec and --config apply only/);
  assert.throws(() => parseVerify(["--engine", "coyote", "--project", csproj, "--model", pml]), /--model applies only/);
  assert.throws(() => parseVerify(["--engine", "spin", "--project", csproj]), /--project applies only/);
  assert.throws(() => parseVerify(["--engine", "tla", "--test", "X"]), /--test applies only/);
  assert.throws(() => parseVerify(["--engine", "tla"]), /needs --spec FILE/);
  assert.throws(() => parseVerify(["--engine", "coyote"]), /needs --project FILE/);
  assert.throws(() => parseVerify(["--engine", "spin"]), /needs --model FILE/);
  assert.throws(() => parseVerify(["--engine", "spin", "--model", pml, "--iterations", "10"]), /--iterations is a Coyote/);
  assert.throws(() => parseVerify(["--engine", "coyote", "--project", csproj, "--max-depth", "10"]), /--max-depth and --memory are Spin/);
  assert.throws(() => parseVerify(["--engine", "coyote", "--project", csproj, "--view", "v.mjs"]), /--view applies only/);
});

test("verify rejects missing files and malformed values", () => {
  assert.throws(() => parseVerify(["--engine", "coyote", "--project", "nope.csproj"]), /Cannot find/);
  assert.throws(() => parseVerify(["--engine", "spin", "--model", "nope.pml"]), /Cannot find/);
  assert.throws(() => parseVerify(["--engine", "coyote", "--project", pml]), /wants a \.csproj/);
  assert.throws(() => parseVerify(["--engine", "spin", "--model", csproj]), /wants a \.pml/);
  assert.throws(() => parseVerify(["--engine", "spin", "--model", pml, "--iterations", "0"]), /positive whole number/);
  assert.throws(() => parseVerify(["--engine", "nope"]), /wants coyote, spin, both, or tla/);
  assert.throws(() => parseVerify([]), /wants coyote, spin, both, or tla/);
});

test("verify parses the engine budgets and common options", () => {
  const parsed = parseVerify([
    "--engine",
    "both",
    "--project",
    csproj,
    "--test",
    "ConcurrencyTests",
    "--model",
    pml,
    "--iterations",
    "250",
    "--max-depth",
    "5000",
    "--memory",
    "512",
    "--timeout",
    "30",
    "--keep-temp",
    "--verbose",
    "--out",
    "my-out",
  ]);
  assert.equal(parsed.iterations, 250);
  assert.equal(parsed.maxDepth, 5000);
  assert.equal(parsed.memoryMb, 512);
  assert.equal(parsed.timeoutSeconds, 30);
  assert.equal(parsed.keepTemp, true);
  assert.equal(parsed.verbose, true);
  assert.equal(parsed.out, "my-out");
  assert.equal(parsed.test, "ConcurrencyTests");
});

test("verify --engine tla defaults the config to the spec beside it and accepts a view", () => {
  const view = writeCase("view.mjs", "export const state = (v) => 'x';");
  const parsed = parseVerify(["--engine", "tla", "--spec", spec, "--view", view]);
  assert.equal(parsed.configFile, config);
  assert.equal(parsed.view, view);
  assert.throws(
    () => parseVerify(["--engine", "tla", "--spec", writeCase("lonely.tla", "x")]),
    /Cannot find the TLC config/,
  );
});

test("replay validates the engine, its inputs, and the trace", () => {
  const spin = parseReplay(["--engine", "spin", "--model", pml, "--trace", trace]);
  assert.equal(spin.out, "statechart-replay");
  const coyote = parseReplay(["--engine", "coyote", "--project", csproj, "--trace", trace]);
  assert.equal(coyote.project, csproj);
  assert.throws(() => parseReplay(["--engine", "spin", "--model", pml]), /needs --trace FILE/);
  assert.throws(() => parseReplay(["--engine", "coyote", "--trace", trace]), /needs --project FILE/);
  assert.throws(() => parseReplay(["--engine", "spin", "--model", pml, "--trace", "nope"]), /Cannot find the trace/);
  assert.throws(() => parseReplay(["--engine", "tla", "--trace", trace]), /wants coyote or spin/);
});

test("doctor takes at most an engine name and rejects other flags", () => {
  assert.deepEqual(parseDoctor([]), { sub: "doctor", engine: undefined });
  assert.deepEqual(parseDoctor(["--engine", "lean"]), { sub: "doctor", engine: "lean" });
  assert.throws(() => parseDoctor(["--engine", "nope"]), /wants coyote, spin, tla, or lean/);
  assert.throws(() => parseDoctor(["--out", "x"]), /does not apply to statechart doctor/);
  assert.throws(() => parseDoctor(["positional"]), /takes no positional/);
});

test("a subcommand takes no positional arguments of its own", () => {
  assert.throws(() => parseVerify(["--engine", "spin", "--model", pml, "extra"]), /takes no positional/);
  assert.throws(() => parseReplay(["--engine", "spin", "--model", pml, "--trace", trace, "extra"]), /takes no positional/);
});
