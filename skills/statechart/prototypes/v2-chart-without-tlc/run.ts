// Version 2 prototype driver: run the pristine chart pipeline over a
// TLC-free exploration and measure fidelity against the committed golden
// charts of the upstream corpus.
//
// Usage, from pstack/skills/statechart:
//   node --disable-warning=ExperimentalWarning \
//     prototypes/v2-chart-without-tlc/run.ts [--case NAME] [--out DIR]
//
// For every corpus case the driver prints one row: whether the no-TLC chart
// is byte-identical to the golden chart.mmd, differs (with the first line
// that differs), or the case is unsupported (with the TLA+ feature that
// stopped the fragment). A full table lands in <out>/fidelity.md.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inspect } from "node:util";
import { pathToFileURL, fileURLToPath } from "node:url";
import {
  CHECK_DEADLOCK,
  CHART_STATES,
  type CheckResult,
  type Graph,
  type Mark,
  type Property,
  type Rule,
  type Spec,
  type State,
  type Vars,
  type Verdict,
} from "../../scripts/ir.ts";
import { addPast, deadEnds, finder, mark } from "../../scripts/passes/annotate.ts";
import { compile } from "../../scripts/pipeline.ts";
import { checkView } from "../../scripts/frontends/view.ts";
import {
  evaluate,
  initialStates,
  parseExprText,
  readModule,
  successors,
  Unsupported,
  type Env,
  type Expr,
  type Module,
  type Value,
} from "./fragment.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const corpus = path.resolve(here, "..", "..", "scripts", "test", "corpus");

// ------------------------------------------------------------------ config

type Cfg = {
  invariants: string[];
  properties: string[];
  constraint?: string;
  actionConstraint?: string;
  checkDeadlock: boolean;
  init?: string;
  next?: string;
  spec?: string;
  constants: { name: string; text: string }[];
};

function readCfg(file: string): Cfg {
  const text = fs.readFileSync(file, "utf8");
  const cfg: Cfg = { invariants: [], properties: [], checkDeadlock: true, constants: [] };
  let section = "";
  const RULE_SECTIONS = ["INVARIANT", "INVARIANTS", "PROPERTY", "PROPERTIES"];
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("\\")) continue;
    const words = line.split(/\s+/);
    const head = words[0];
    if (/^[A-Z_]+$/.test(head)) section = head;
    if (RULE_SECTIONS.includes(section)) {
      for (const w of words)
        if (!/^[A-Z_]+$/.test(w)) {
          if (section.startsWith("INVARIANT")) cfg.invariants.push(w);
          else cfg.properties.push(w);
        }
    } else if (section === "CONSTRAINT") cfg.constraint ??= words.slice(1).find((w) => !/^[A-Z_]+$/.test(w));
    else if (section === "ACTION_CONSTRAINT")
      cfg.actionConstraint ??= words.slice(1).find((w) => !/^[A-Z_]+$/.test(w));
    else if (section === "CHECK_DEADLOCK") {
      if (words.slice(1).some((w) => w.toUpperCase() === "FALSE")) cfg.checkDeadlock = false;
    } else if (section === "CONSTANT" || section === "CONSTANTS") {
      // CONSTANTS Workers = {w1, w2}: the name follows the keyword.
      const cname = words[1];
      if (cname !== undefined && !/^[A-Z_]+$/.test(cname)) {
        const arrow = line.indexOf("<-");
        const eq = line.indexOf("=");
        if (arrow !== -1 && (eq === -1 || arrow < eq))
          cfg.constants.push({ name: cname, text: line.slice(arrow + 2).trim() });
        else if (eq !== -1) cfg.constants.push({ name: cname, text: line.slice(eq + 1).trim() });
      }
    } else if (section === "INIT") cfg.init = words[1];
    else if (section === "NEXT") cfg.next = words[1];
    else if (section === "SPECIFICATION") cfg.spec = words[1];
  }
  return cfg;
}

// ------------------------------------------------------------- exploration

const valueKey = (v: Value): string => {
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return JSON.stringify(v);
  if (v.kind === "model") return `model:${v.name}`;
  if (v.kind === "interval") return v.hi < v.lo ? "{}" : `${v.lo}..${v.hi}`;
  if (v.kind === "set") return `{${v.members.map(valueKey).join(",")}}`;
  return v.printedAs === "tuple" ? `<<${v.values.map(valueKey).join(",")}>>` : "function";
};

const stateText = (vars: Vars, variables: string[]): string =>
  JSON.stringify(variables.map((v) => valueKey(vars[v])));

function evalBool(e: Expr, env: Env): boolean | undefined {
  try {
    const v = evaluate(e, env);
    return typeof v === "boolean" ? v : undefined;
  } catch (error) {
    if (error instanceof Unsupported) throw error;
    return undefined;
  }
}

type CaseResult = {
  outcome: "chart-identical" | "report-diff" | "chart-diff" | "unsupported" | "error";
  detail: string;
};

async function runCase(name: string, dir: string, outDir: string): Promise<CaseResult> {
  const module = readModule(path.join(dir, `${name}.tla`));
  const cfg = readCfg(path.join(dir, `${name}.cfg`));

  // --- Init/Next from the config, or from SPECIFICATION Spec.
  let initName: string | undefined = cfg.init;
  let nextName: string | undefined = cfg.next;
  let nextBody: Expr | undefined;
  let liveness = false;
  if (cfg.spec !== undefined) {
    const def = module.defs.get(cfg.spec);
    if (def === undefined) throw new Unsupported(`SPECIFICATION ${cfg.spec}`);
    const parts = def.body.t === "and" ? def.body.parts : [def.body];
    const kept = parts.filter((p) => p.t !== "temporal");
    if (kept.length !== parts.length) liveness = true;
    const initPart = kept.find((p) => p.t === "var");
    const alwaysPart = kept.find((p) => p.t === "always" && p.body.t === "step");
    if (initPart === undefined || alwaysPart === undefined)
      throw new Unsupported("SPECIFICATION is not Init /\\ [][Next]_vars (+ fairness)");
    initName = initPart.name;
    const stepBody = (alwaysPart.body as { t: "step"; body: Expr }).body;
    if (stepBody.t === "var") nextName = stepBody.name;
    else if (stepBody.t === "call") nextName = stepBody.name;
    else {
      // An inline next formula: dissect it directly.
      nextName = cfg.next ?? "Next";
      nextBody = stepBody;
    }
  }
  if (initName === undefined || nextName === undefined)
    throw new Unsupported("neither INIT/NEXT nor a fragment SPECIFICATION");

  const initDef = module.defs.get(initName);
  if (initDef === undefined || initDef.params.length > 0) throw new Unsupported(`Init ${initName}`);
  if (nextBody === undefined) {
    const nextDef = module.defs.get(nextName);
    if (nextDef === undefined || nextDef.params.length > 0) throw new Unsupported(`Next ${nextName}`);
    nextBody = nextDef.body;
  }

  // --- Actions: named disjuncts of Next, else "Next" itself. When a
  // disjunct's body is a call, TLC labels the step with the called
  // operator's name (CounterRules draws "M!Jump", not "Jump").
  const actions: { name: string; expr: Expr }[] = [];
  const body = nextBody;
  const flatten = function* (part: Expr): Generator<Expr> {
    if (part.t === "or") {
      for (const arm of part.parts) yield* flatten(arm);
    } else yield part;
  };
  const dissect = (part: Expr) => {
    if (part.t === "var") {
      const def = module.defs.get(part.name);
      if (def === undefined) throw new Unsupported(`action ${part.name}`);
      const name = def.body.t === "call" ? def.body.name : part.name;
      actions.push({ name, expr: def.body });
    } else if (part.t === "call" && module.defs.has(part.name))
      actions.push({ name: part.name, expr: part });
    else actions.push({ name: nextName!, expr: part });
  };
  if (body.t === "or") {
    for (const part of body.parts)
      for (const leaf of flatten(part)) dissect(leaf);
  } else actions.push({ name: nextName, expr: body });

  const rules: Rule[] = cfg.invariants.map((n) => ({ kind: "invariant" as const, name: n }));
  const deadName =
    cfg.invariants.includes("NoDeadlock") || cfg.properties.includes("NoDeadlock")
      ? CHECK_DEADLOCK
      : "NoDeadlock";
  if (cfg.checkDeadlock) rules.push({ kind: "deadlock", name: deadName });

  const invExprs: { rule: Rule; expr: Expr }[] = [];
  for (const rule of rules)
    if (rule.kind === "invariant") {
      const def = module.defs.get(rule.name);
      if (def === undefined) throw new Unsupported(`invariant ${rule.name}`);
      invExprs.push({ rule, expr: def.body });
    }

  const envOf = (vars: Vars): Env => ({ vars, defs: module.defs, constants });
  const constants: Vars = {};
  for (const { name, text } of cfg.constants) {
    constants[name] = evaluate(parseExprText(text), {
      vars: {},
      defs: module.defs,
      constants,
      unboundAsModel: true,
    });
  }
  const constraintDef = cfg.constraint ? module.defs.get(cfg.constraint) : undefined;
  const acDef = cfg.actionConstraint ? module.defs.get(cfg.actionConstraint) : undefined;

  // --- BFS exploration.
  const states = new Map<string, State>();
  const steps: { from: string; to: string; action: string }[] = [];
  const stepSeen = new Set<string>();
  const ids = new Map<string, string>();
  const parent = new Map<string, { id: string; action: string }>();
  const marks: Mark[] = [];
  const broken = new Map<string, { id?: string; vars?: Vars; trace?: { action: string; vars: Vars }[] }>();
  const queue: { id: string; vars: Vars }[] = [];
  let cut = false;

  const stateVars = (vars: Vars): Vars => {
    // TLC prints state variables in sorted name order (CounterFan's golden
    // label is "done=FALSE x=0" though the spec declares x first).
    const out: Vars = {};
    for (const v of [...module.variables].sort()) out[v] = vars[v];
    return out;
  };

  const check = (vars: Vars, id: string | undefined) => {
    const hit: string[] = [];
    for (const inv of invExprs) {
      const verdict = evalBool(inv.expr, envOf(vars));
      if (verdict === false) hit.push(inv.rule.name);
      else if (verdict === undefined) throw new Unsupported(`invariant ${inv.rule.name} body`);
    }
    if (hit.length) {
      marks.push({ values: module.variables.map((v) => vars[v]), broken: hit });
      for (const ruleName of hit) {
        if (!broken.has(ruleName)) broken.set(ruleName, { id, vars });
        if (id !== undefined) {
          const s = states.get(id)!;
          for (const rule of rules)
            if (rule.kind === "invariant" && rule.name === ruleName && !s.breaks.some((r) => r.name === ruleName))
              s.breaks.push(rule);
        }
      }
    }
  };

  const add = (vars: Vars, start: boolean, from?: { id: string; action: string }): string | undefined => {
    for (const v of module.variables)
      if (!(v in vars)) throw new Unsupported(`Init leaves the variable ${v} unbound`);
    const text = stateText(vars, module.variables);
    const known = ids.get(text);
    if (known !== undefined) {
      if (from !== undefined) {
        const key = `${from.id},${known},${from.action}`;
        if (!stepSeen.has(key)) {
          stepSeen.add(key);
          steps.push({ from: from.id, to: known, action: from.action });
        }
      }
      return undefined;
    }
    if (states.size >= CHART_STATES) {
      cut = true;
      return undefined;
    }
    const id = String(states.size);
    ids.set(text, id);
    states.set(id, { vars: stateVars(vars), start, breaks: [] });
    if (from !== undefined) {
      parent.set(id, { id: from.id, action: from.action });
      const key = `${from.id},${id},${from.action}`;
      if (!stepSeen.has(key)) {
        stepSeen.add(key);
        steps.push({ from: from.id, to: id, action: from.action });
      }
    }
    return id;
  };

  const seenInit = new Set<string>();
  for (const vars of initialStates(initDef.body, envOf({}), module.variables)) {
    const text = stateText(vars, module.variables);
    if (seenInit.has(text)) continue;
    seenInit.add(text);
    // Initial states are subject to the CONSTRAINT too: TLC checks their
    // rules but explores none when they fall outside (CounterInitPastHolds).
    const inBounds =
      constraintDef === undefined ||
      (() => {
        const v = evalBool(constraintDef.body, envOf(vars));
        return v !== false;
      })();
    check(vars, undefined);
    if (!inBounds) {
      // A rule that breaks on an out-of-bounds initial state ends its
      // shortest path there: a single-state trace, as TLC's counterexample.
      const trace = [{ action: "", vars: stateVars(vars) }];
      for (const inv of invExprs) {
        const verdict = evalBool(inv.expr, envOf(vars));
        if (verdict === false) {
          const entry = broken.get(inv.rule.name);
          if (entry !== undefined && entry.trace === undefined) entry.trace = trace;
          if (entry === undefined) broken.set(inv.rule.name, { id: undefined, vars, trace });
        }
      }
      continue;
    }
    const id = add(vars, true);
    if (id === undefined) continue;
    queue.push({ id, vars });
  }
  if (states.size === 0) {
    // TLC writes an empty chart when every initial state is past the
    // constraint; compile() below reproduces that empty output.
  }

  const dead = new Map<string, string>();
  while (queue.length) {
    const { id, vars } = queue.shift()!;
    let enabled = 0;
    for (const action of actions) {
      const nexts = successors(action.expr, action.name, envOf(vars), module.variables);
      for (const s of nexts) {
        const inBounds =
          constraintDef === undefined ||
          (() => {
            const v = evalBool(constraintDef.body, envOf(s.vars));
            return v !== false;
          })();
        // ACTION_CONSTRAINT filters the STEP: an excluded step is not
        // explored and does not count against deadlock, but its successor is
        // still checked against the rules, exactly as TLC treats it.
        const stepAllowed =
          acDef === undefined ||
          (() => {
            try {
              return evaluate(acDef.body, {
                vars,
                primes: s.vars,
                defs: module.defs,
                constants,
              }) !== false;
            } catch {
              return true;
            }
          })();
        // Deadlock is about the model, not the constraints: a state whose
        // only steps are constraint-excluded is not a deadlock (the golden
        // report's own caveat), so every successor counts toward enabled.
        if (nexts.length) enabled++;
        if (inBounds && stepAllowed) {
          const to = add(s.vars, false, { id, action: action.name });
          if (to !== undefined) {
            check(s.vars, to);
            queue.push({ id: to, vars: s.vars });
          }
        } else {
          // Past the CONSTRAINT: rules are still checked, but the state is
          // never explored or drawn, exactly as TLC treats it.
          const before = marks.length;
          check(s.vars, undefined);
          if (marks.length > before) {
            const path: { action: string; vars: Vars }[] = [];
            for (let cur = id; ; ) {
              const p = parent.get(cur);
              const s2 = states.get(cur)!;
              path.unshift({ action: p?.action ?? "", vars: s2.vars });
              if (p === undefined) break;
              cur = p.id;
            }
            path.push({ action: action.name, vars: stateVars(s.vars) });
            for (const ruleName of marks[before].broken) {
              const entry = broken.get(ruleName);
              if (entry !== undefined && entry.trace === undefined) entry.trace = path;
            }
          }
        }
      }
    }
    if (enabled === 0 && cfg.checkDeadlock && !dead.has(deadName)) {
      if (process.env.V2_DEBUG) console.error(`DEAD: ${deadName} at state ${id}`);
      dead.set(deadName, id);
      broken.set(deadName, { id });
    }
  }

  const graph: Graph = { states, steps };
  const spec: Spec & { folder: string } = {
    module: name,
    variables: module.variables,
    invariants: cfg.invariants,
    properties: cfg.properties,
    deadlock: cfg.checkDeadlock,
    folder: dir,
    written: [],
  };

  const verdicts: Verdict[] = [];
  for (const rule of rules) {
    if (rule.kind === "deadlock") {
      verdicts.push({
        rule,
        outcome: dead.has(rule.name) ? "broken" : "holds",
        messages: undefined,
      });
    } else {
      verdicts.push({
        rule,
        outcome: broken.has(rule.name) ? "broken" : "holds",
        messages: undefined,
      });
    }
  }

  // --- annotate: marks, past-bound bug ends, deadlock ends.
  const find = finder(graph, spec.variables);
  mark(graph, marks, spec.variables, rules, find);
  const past = new Map<string, Set<Rule>>();
  const excludes = !!cfg.actionConstraint;
  for (const [ruleName, entry] of broken)
    if (entry.trace !== undefined) {
      const rule = rules.find((r) => r.name === ruleName)!;
      addPast(graph, entry.trace, spec.variables, rule, past, excludes, find);
    }
  for (const [ruleName, deadId] of dead)
    if (deadId !== undefined) {
      // TLC's deadlock counterexample is the dead state itself; addPast
      // marks the in-graph state so the chart and report carry NoDeadlock.
      const rule: Rule = { kind: "deadlock", name: ruleName };
      if (process.env.V2_DEBUG)
        console.error(`DEAD-ADDPAST ${ruleName} id=${deadId} vars=${JSON.stringify(states.get(deadId)!.vars)}`);
      addPast(
        graph,
        [{ action: "", vars: states.get(deadId)!.vars }],
        spec.variables,
        rule,
        past,
        excludes,
        find,
      );
    }
  if (!cfg.constraint && !cfg.actionConstraint)
    for (const [ruleName, deadId] of dead)
      if (deadId !== undefined) deadEnds(graph, { kind: "deadlock", name: ruleName });
  if (process.env.V2_DEBUG)
    for (const [id, s] of graph.states)
      console.error(`STATE ${id}: ${JSON.stringify(s.vars)} breaks=${s.breaks.map((r) => r.name).join(",")}`);

  // --- properties.
  const properties: Property[] = [];
  for (const ruleName of cfg.properties) {
    const def = module.defs.get(ruleName);
    const rule: Rule = { kind: "property", name: ruleName };
    let outcome: Verdict["outcome"] = "holds";
    let initialOnly = false;
    if (def === undefined) outcome = "not checked";
    else if (liveness && hasFairness(module.defs.get(cfg.spec!)?.body)) {
      // A liveness property under a fair spec needs a lasso search.
      const always = def.body.t === "always" ? def.body.body : def.body;
      if (always === undefined || def.body.t === "temporal") outcome = "not checked";
      else if (def.body.t === "always") outcome = "not checked";
      else {
        // A state predicate under a fair spec is still checked per state.
        outcome = checkEvery(def.body);
      }
    } else if (def.body.t === "always") {
      outcome = checkEvery(def.body.body);
    } else if (def.body.t === "temporal") {
      outcome = "not checked";
    } else {
      initialOnly = true;
      outcome = checkInitial(def.body);
    }
    properties.push({ rule, outcome, messages: undefined, bug: undefined, initialOnly });
  }

  function checkEvery(e: Expr): Verdict["outcome"] {
    for (const s of graph.states.values()) {
      const v = evalBool(e, envOf(s.vars));
      if (v === false) return "broken";
      if (v === undefined) return "not checked";
    }
    return "holds";
  }
  function checkInitial(e: Expr): Verdict["outcome"] {
    for (const s of graph.states.values())
      if (s.start) {
        const v = evalBool(e, envOf(s.vars));
        if (v === false) return "broken";
        if (v === undefined) return "not checked";
      }
    return "holds";
  }
  function hasFairness(e: Expr | undefined): boolean {
    return e !== undefined && e.t === "and" && e.parts.some((p) => p.t === "temporal");
  }

  const anyBroken =
    verdicts.some((v) => v.outcome === "broken") || properties.some((p) => p.outcome === "broken");

  const result: CheckResult = {
    spec,
    graph,
    paths: undefined,
    rules: verdicts,
    properties,
    exit: anyBroken ? 1 : 0,
    stop: undefined,
    drawing: undefined,
    states: { distinct: states.size, initial: seenInit.size, complete: !cut, cut },
    messages: ["(explored by the Version 2 fragment explorer; no TLC ran)"],
  };

  const viewFile = path.join(dir, "view.mjs");
  const view = checkView(
    fs.existsSync(viewFile) ? await import(pathToFileURL(viewFile).href) : {},
    inspect,
  );
  const compiled = compile(result, view);

  const chart = [...(compiled.files.get("chart.mmd") ?? [])].join("") + "\n";
  const report = compiled.report + "\n";
  const goldenChart = fs.existsSync(path.join(dir, "chart.mmd"))
    ? fs.readFileSync(path.join(dir, "chart.mmd"), "utf8")
    : undefined;
  const goldenReport = fs.readFileSync(path.join(dir, "report.md"), "utf8");

  const caseOut = path.join(outDir, name);
  fs.mkdirSync(caseOut, { recursive: true });
  fs.writeFileSync(path.join(caseOut, "chart.mmd"), chart);
  fs.writeFileSync(path.join(caseOut, "report.md"), report);

  if (goldenChart === undefined) return { outcome: "chart-diff", detail: "no golden chart" };
  if (chart === goldenChart && report === goldenReport)
    return { outcome: "chart-identical", detail: "chart and report byte-identical" };
  if (chart === goldenChart)
    return { outcome: "report-diff", detail: "chart identical; report prose differs" };
  fs.writeFileSync(path.join(caseOut, "golden-chart.mmd"), goldenChart);
  fs.writeFileSync(path.join(caseOut, "golden-report.md"), goldenReport);
  return { outcome: "chart-diff", detail: firstDifference(chart, goldenChart) };
}

function firstDifference(a: string, b: string): string {
  const al = a.split("\n");
  const bl = b.split("\n");
  for (let i = 0; i < Math.max(al.length, bl.length); i++) {
    if (al[i] !== bl[i]) {
      const clip = (s: string | undefined) =>
        s === undefined ? "<missing>" : s.length > 90 ? `${s.slice(0, 90)}...` : s;
      return `line ${i + 1}: ours=${JSON.stringify(clip(al[i]))} golden=${JSON.stringify(clip(bl[i]))}`;
    }
  }
  return "identical";
}

// -------------------------------------------------------------------- main

const argv = process.argv.slice(2);
const caseName = argv.includes("--case") ? argv[argv.indexOf("--case") + 1] : undefined;
const outDirArg = argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : undefined;
const outDir = outDirArg ?? fs.mkdtempSync(path.join(os.tmpdir(), "statechart-v2-"));
fs.mkdirSync(outDir, { recursive: true });

const rows: { name: string; result: CaseResult }[] = [];
for (const name of fs.readdirSync(corpus)) {
  if (caseName !== undefined && name !== caseName) continue;
  const dir = path.join(corpus, name);
  if (!fs.statSync(dir).isDirectory()) continue;
  let result: CaseResult;
  try {
    result = await runCase(name, dir, outDir);
  } catch (error) {
    if (error instanceof Error && /call stack/i.test(error.message))
      console.error(name, error.stack?.split("\n").slice(0, 12).join("\n"));
    result =
      error instanceof Unsupported
        ? { outcome: "unsupported", detail: error.feature }
        : { outcome: "error", detail: error instanceof Error ? error.message : String(error) };
  }
  rows.push({ name, result });
  const mark = { "chart-identical": "✔", "report-diff": "≈", "chart-diff": "✖", unsupported: "∅", error: "!" };
  console.log(`${mark[result.outcome]} ${name}: ${result.outcome} — ${result.detail}`);
}

const byKind = new Map<string, number>();
for (const { result } of rows) byKind.set(result.outcome, (byKind.get(result.outcome) ?? 0) + 1);
const lines = [
  `# Version 2 corpus fidelity (${new Date().toISOString()})`,
  "",
  `Total: ${rows.length}. ${[...byKind].map(([k, v]) => `${k}: ${v}`).join(", ")}.`,
  "",
  "| case | outcome | detail |",
  "| --- | --- | --- |",
];
for (const { name, result } of rows)
  lines.push(`| ${name} | ${result.outcome} | ${result.detail.replaceAll("|", "\\|")} |`);
fs.writeFileSync(path.join(outDir, "fidelity.md"), `${lines.join("\n")}\n`);
