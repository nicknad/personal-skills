import { Buffer } from "node:buffer";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import { checkView } from "./frontends/view.ts";
import { checkLeanView } from "./lean/frontends/view.ts";
import { compileLean } from "./lean/pipeline.ts";
import { extractFacts } from "./lean/run.ts";
import { compile } from "./pipeline.ts";
import { check, messageOf } from "./run.ts";
import { orchestrate, type VerifyOptions } from "./verify/orchestrate.ts";
import { modelLines, sequenceLines } from "./present/mermaid.ts";
import { report as combinedReport } from "./present/report.ts";
import { serializeEvidence } from "./evidence/validate.ts";
import { exitCodeOf } from "./evidence/types.ts";

const [mode, stage, ...rest] = process.argv.slice(2);

try {
  const draft = path.join(stage, "draft");
  let exit: number;

  if (mode === "verify" || mode === "replay") {
    const [configPath] = rest;
    const config = JSON.parse(fs.readFileSync(configPath, "utf8")) as VerifyOptions & {
      workRoot: string;
      trace?: string;
      keepTemp?: boolean;
      verbose?: boolean;
    };
    fs.mkdirSync(draft, { recursive: true });
    const result = await orchestrate({
      options: {
        engine: config.engine,
        project: config.project,
        test: config.test,
        model: config.model,
        spec: config.spec,
        configFile: config.configFile,
        view: config.view,
        iterations: config.iterations,
        maxDepth: config.maxDepth,
        memoryMb: config.memoryMb,
        timeoutSeconds: config.timeoutSeconds,
        verbose: config.verbose,
      },
      artifactRoot: draft,
      workRoot: config.workRoot,
      orchestrationLog: path.join(draft, "logs", "orchestration.log"),
      replayTrace: mode === "replay" ? config.trace : undefined,
    });
    fs.writeFileSync(path.join(draft, "manifest.json"), `${JSON.stringify(result.manifest, null, 2)}\n`);
    fs.writeFileSync(path.join(draft, "result.json"), serializeEvidence(result));
    fs.writeFileSync(path.join(draft, "report.md"), combinedReport(result, mode === "replay"));
    const inputTexts = result.manifest.inputs
      .filter((input) => input.kind === "promela" || input.kind === "csproj")
      .map((input) => ({
        path: input.path,
        kind: input.kind,
        text: input.kind === "promela" ? fs.readFileSync(input.path, "utf8") : undefined,
      }));
    const sequence = sequenceLines(result);
    if (sequence !== undefined) {
      fs.mkdirSync(path.join(draft, "charts"), { recursive: true });
      fs.writeFileSync(path.join(draft, "charts", "sequence.mmd"), `${sequence.join("\n")}\n`);
    }
    const model = modelLines(result, inputTexts);
    if (model !== undefined) {
      fs.mkdirSync(path.join(draft, "charts"), { recursive: true });
      fs.writeFileSync(path.join(draft, "charts", "model.mmd"), `${model.join("\n")}\n`);
    }
    exit = exitCodeOf(result.overall);
  } else if (mode === "lean") {
    const [leanFile, theorem, tacticsFlag, viewFile] = rest;
    const view = checkLeanView(
      viewFile ? await import(pathToFileURL(path.resolve(viewFile)).href) : {},
      inspect,
    );
    const facts = await extractFacts({ file: leanFile, theorem });
    const compiled = compileLean(facts, { view, tactics: tacticsFlag === "1" });
    exit = compiled.exit;
    fs.mkdirSync(draft);
    for (const [name, content] of compiled.files) {
      const fd = fs.openSync(path.join(draft, name), "wx");
      try {
        fs.writeSync(fd, Buffer.from(content));
        fs.writeSync(fd, "\n");
      } finally {
        fs.closeSync(fd);
      }
    }
  } else {
    const [specFile, configFile, viewFile] = rest;
    const view = checkView(
      viewFile ? await import(pathToFileURL(path.resolve(viewFile)).href) : {},
      inspect,
    );
    const compiled = compile(await check(specFile, configFile), view);
    exit = compiled.exit;
    fs.mkdirSync(draft);
    for (const [name, parts] of compiled.files) {
      const fd = fs.openSync(path.join(draft, name), "wx");
      try {
        for (const part of parts)
          fs.writeSync(fd, typeof part === "string" ? Buffer.from(part) : part);
        fs.writeSync(fd, "\n");
      } finally {
        fs.closeSync(fd);
      }
    }
  }

  fs.renameSync(draft, path.join(stage, "done"));
  process.exit(exit);
} catch (error) {
  console.error(messageOf(error));
  process.exit(2);
}
