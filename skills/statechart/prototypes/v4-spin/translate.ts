// Version 4 prototype, reading (a): keep the TLA+ input contract
// (SPEC.tla + .cfg) and replace the checker with Spin.
//
// This translator emits a Promela model from the same TLA+ fragment the
// Version 2 evaluator covers: Init assignments, actions as
// guard + primed-assignments + UNCHANGED, state-predicate invariants.
// Actions become nondeterministic do-options; invariants become an LTL
// safety claim. Primed-to-primed references (small' = small - (big' - big))
// force sequential temp saves, which is one of the measured translation
// nuances: TLA+ assigns a whole successor state at once, Promela assigns
// one variable at a time.
//
// Usage:
//   node --disable-warning=ExperimentalWarning \
//     prototypes/v4-spin/translate.ts CORPUS_DIR/NAME [--out FILE]
//
// Writes the Promela model to stdout (or --out).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readModule, substitute, type Expr, type Module, Unsupported } from "../v2-chart-without-tlc/fragment.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

function readCfgInvariants(cfgFile: string): string[] {
  const text = fs.readFileSync(cfgFile, "utf8");
  const out: string[] = [];
  let section = "";
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line) continue;
    const words = line.split(/\s+/);
    if (/^[A-Z_]+$/.test(words[0])) section = words[0];
    if (section.startsWith("INVARIANT"))
      for (const w of words) if (!/^[A-Z_]+$/.test(w)) out.push(w);
  }
  return out;
}

const primed = (e: Expr): string[] => {
  switch (e.t) {
    case "prime":
      return [e.name];
    case "and":
    case "or":
    case "enum":
    case "tuple":
      return e.t === "and" || e.t === "or"
        ? e.parts.flatMap(primed)
        : e.items?.flatMap(primed) ?? [];
    case "cmp":
    case "arith":
    case "range":
      return [...primed(e.a), ...primed(e.b)];
    case "not":
      return primed(e.e);
    case "if":
      return [...primed(e.c), ...primed(e.a), ...primed(e.b)];
    case "call":
      return e.args.flatMap(primed);
    case "unchanged":
      return e.names;
    default:
      return [];
  }
};

const isNum = (v: unknown): v is number => typeof v === "number";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStr = (v: unknown): v is string => typeof v === "string";
const isSet = (v: unknown): v is { kind: "set"; members: unknown[] } =>
  typeof v === "object" && v !== null && (v as { kind?: string }).kind === "set";

/** Emit an expression. `olds` names variables whose UNPRIMED reads must see
 * the pre-step value: TLA+ reads unprimed variables as the old state and
 * primed ones as the successor, but sequential Promela reads one current
 * value, so the translator snapshots the old value per step. */
function emit(
  e: Expr,
  defs: Map<string, { params: string[]; body: Expr }>,
  olds: ReadonlySet<string> = new Set(),
): string {
  switch (e.t) {
    case "num":
      return String(e.v);
    case "str":
      return JSON.stringify(e.v);
    case "bool":
      return e.v ? "1" : "0";
    case "var":
      return olds.has(e.name) ? `old_${e.name}` : e.name;
    case "prime":
      // A primed read is the successor value: with sequential assignment
      // the variable already holds it when a forward conjunct reads it.
      return e.name;
    case "and":
      return `(${e.parts.map((p) => emit(p, defs, olds)).join(" && ")})`;
    case "or":
      return `(${e.parts.map((p) => emit(p, defs, olds)).join(" || ")})`;
    case "not":
      return `(!${emit(e.e, defs, olds)})`;
    case "impl":
      return `(!${emit(e.a, defs, olds)} || ${emit(e.b, defs, olds)})`;
    case "cmp":
      switch (e.op) {
        case "=":
          return `(${emit(e.a, defs, olds)} == ${emit(e.b, defs, olds)})`;
        case "/=":
        case "#":
          return `(${emit(e.a, defs, olds)} != ${emit(e.b, defs, olds)})`;
        case "<":
        case ">":
        case "<=":
        case ">=":
          return `(${emit(e.a, defs, olds)} ${e.op} ${emit(e.b, defs, olds)})`;
        case "\\in":
          return emitIn(e.a, e.b, defs, olds);
        case "\\notin":
          return `(!${emitIn(e.a, e.b, defs, olds)})`;
        default:
          throw new Unsupported(`comparison ${e.op} in the Promela translation`);
      }
    case "arith":
      switch (e.op) {
        case "+":
        case "-":
        case "*":
          return `(${emit(e.a, defs, olds)} ${e.op} ${emit(e.b, defs, olds)})`;
        case "\\div":
          return `(${emit(e.a, defs, olds)} / ${emit(e.b, defs, olds)})`;
        case "%":
          return `(${emit(e.a, defs, olds)} % ${emit(e.b, defs, olds)})`;
        default:
          throw new Unsupported(`arithmetic ${e.op} in the Promela translation`);
      }
    case "range":
      throw new Unsupported("a bare interval outside \\in in the Promela translation");
    case "if":
      // Promela has no conditional expression; IF becomes if-fi statements
      // at the assignment level, so an IF here (inside a guard, an LTL
      // formula, or arithmetic) is a recorded translation loss.
      throw new Unsupported("IF inside a guard or formula in the Promela translation");
    case "enum":
      return `{${e.items.length}} /* set literal */`;
    case "call": {
      const def = defs.get(e.name);
      if (def === undefined) throw new Unsupported(`operator ${e.name} in the Promela translation`);
      if (def.params.length !== e.args.length)
        throw new Unsupported(`operator ${e.name} arity in the Promela translation`);
      // Inline parameterized operators by textual parameter substitution.
      const macro = emit(def.body, defs, olds);
      return macro.replace(
        new RegExp(`\\b(${def.params.join("|")})\\b`, "g"),
        (m, p) => `(${emit(e.args[def.params.indexOf(p)], defs, olds)})`,
      );
    }
    default:
      throw new Unsupported(`expression of shape ${e.t} in the Promela translation`);
  }
}

function emitIn(
  a: Expr,
  b: Expr,
  defs: Map<string, { params: string[]; body: Expr }>,
  olds: ReadonlySet<string>,
): string {
  if (b.t === "range")
    return `(${emit(b.a, defs, olds)} <= ${emit(a, defs, olds)} && ${emit(a, defs, olds)} <= ${emit(b.b, defs, olds)})`;
  if (b.t === "enum") return `(${e_tla_membership(a, b, defs, olds)})`;
  throw new Unsupported("membership outside a range or enumerated set in the Promela translation");
}

const e_tla_membership = (
  a: Expr,
  set: { t: "enum"; items: Expr[] },
  defs: Map<string, { params: string[]; body: Expr }>,
  olds: ReadonlySet<string>,
) => set.items.map((m) => `${emit(a, defs, olds)} == ${emit(m, defs, olds)}`).join(" || ");

function flattenActions(body: Expr, defs: Map<string, { params: string[]; body: Expr }>): Expr[] {
  if (body.t === "or") return body.parts.flatMap((p) => flattenActions(p, defs));
  return [body];
}

function initAssignments(
  module: Module,
  defs: Map<string, { params: string[]; body: Expr }>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const initDef = module.defs.get("Init");
  if (initDef === undefined) throw new Unsupported("no Init");
  const parts = initDef.body.t === "and" ? initDef.body.parts : [initDef.body];
  for (const part of parts)
    if (part.t === "cmp" && part.op === "=" && part.a.t === "var")
      out[part.a.name] = emit(part.b, defs);
  for (const v of module.variables) if (out[v] === undefined) out[v] = "0";
  return out;
}

function isCallOfIf(
  e: Expr,
  defs: Map<string, { params: string[]; body: Expr }>,
): e is { t: "call"; name: string; args: Expr[] } {
  if (e.t !== "call") return false;
  const def = defs.get(e.name);
  return def !== undefined && def.params.length === e.args.length && def.body.t === "if";
}

function main() {
  const argv = process.argv.slice(2);
  const specDir = path.resolve(argv[0] ?? "");
  const name = path.basename(specDir);
  const specFile = path.join(specDir, `${name}.tla`);
  const cfgFile = path.join(specDir, `${name}.cfg`);
  const outArg = argv.includes("--out") ? argv[argv.indexOf("--out") + 1] : undefined;

  const module = readModule(specFile);
  const defs = new Map(
    [...module.defs].map(([k, d]) => [k, { params: d.params, body: d.body }]),
  );
  const invariants = fs.existsSync(cfgFile) ? readCfgInvariants(cfgFile) : [];

  const init = initAssignments(module, defs);
  const nextDef = module.defs.get("Next");
  if (nextDef === undefined) throw new Unsupported("no Next");
  const rawActions = flattenActions(nextDef.body, defs);
  // Resolve named disjuncts to their bodies, keeping TLC's action names for
  // trail readability: the trail prints the option label.
  const actions: { name: string; body: Expr }[] = [];
  for (const raw of rawActions) {
    if (raw.t === "var") {
      const def = module.defs.get(raw.name);
      if (def === undefined) throw new Unsupported(`action ${raw.name}`);
      actions.push({ name: raw.name, body: def.body });
    } else actions.push({ name: "Next", body: raw });
  }

  const lines: string[] = [];
  lines.push(`/* Promela translated from ${name}.tla by the Version 4 prototype.`);
  lines.push(` * The input contract stays TLA+: SPEC.tla + its .cfg. Spin is the checker.`);
  lines.push(` * Translation notes are in the prototype README. */`);
  lines.push("");
  for (const v of module.variables)
    lines.push(`byte ${v} = ${init[v]}; /* TLA+ natural, bounded by the spec's guards */`);
  lines.push("");
  lines.push(`active proctype Model() {`);
  // Promela declares locals at the top of the process; the per-step
  // snapshots below assign into them.
  for (const v of module.variables) lines.push(`  int old_${v} = ${init[v]};`);
  lines.push(`  do`);
  for (const { name: actionName, body: action } of actions) {
    const parts = action.t === "and" ? action.parts : [action];
    const guards: Expr[] = [];
    const assigns: Expr[] = [];
    for (const part of parts) {
      if (part.t === "unchanged") continue;
      if (primed(part).length > 0) assigns.push(part);
      else guards.push(part);
    }
    const guardText = guards.map((g) => emit(g, defs)).join(" && ");
    // Each do-option is atomic: one TLA+ action is one state transition.
    // Without this, Spin counts an intermediate state per statement, which
    // inflated DieHard from TLC's 16 states to 714.
    lines.push(`  :: ${guardText || "true"} -> atomic { /* ${actionName} */`);
    // Snapshot the old value of every variable this action assigns: TLA+
    // reads unprimed names as the pre-step state and primed ones as the
    // successor, but sequential Promela reads one current value.
    const assignedVars = new Set<string>();
    for (const a of assigns)
      if (a.t === "cmp" && a.a.t === "prime") assignedVars.add(a.a.name);
    for (const v of [...assignedVars].sort())
      lines.push(`    old_${v} = ${v}; /* the state the step started from */`);
    // TLA+ assigns the whole successor state at once; sequential assignment
    // works only for forward primed references. A reference to a primed
    // variable that a LATER conjunct assigns is refused, not mistranslated.
    const assignedSoFar: Set<string> = new Set();
    for (const a of assigns) {
      if (a.t !== "cmp" || a.op !== "=" || a.a.t !== "prime")
        throw new Unsupported(`assignment of shape ${a.t} in the Promela translation`);
      const rhsPrimes = primed(a.b);
      for (const p of rhsPrimes)
        if (!assignedSoFar.has(p))
          throw new Unsupported(
            `the action ${actionName} assigns ${a.a.name} from ${p}', which a later conjunct assigns; the translator would have to build the successor state explicitly`,
          );
      if (a.b.t === "if" || isCallOfIf(a.b, defs)) {
        // A parameterized operator whose body is IF (Min) inlined at the
        // top of an assignment: Promela has no conditional expression, so
        // the IF becomes an if-fi whose guards are exclusive.
        const rhs = isCallOfIf(a.b, defs)
          ? substitute(
              defs.get(a.b.name)!.body,
              new Map(
                defs.get(a.b.name)!.params.map((p, i) => [p, a.b.args[i]] as [string, Expr]),
              ),
            )
          : a.b;
        lines.push(`    if`);
        lines.push(
          `    :: (${emit((rhs as { t: "if"; c: Expr }).c, defs, assignedVars)}) -> ${a.a.name} = ${emit((rhs as { t: "if"; a: Expr }).a, defs, assignedVars)};`,
        );
        lines.push(
          `    :: else -> ${a.a.name} = ${emit((rhs as { t: "if"; b: Expr }).b, defs, assignedVars)};`,
        );
        lines.push(`    fi`);
      } else lines.push(`    ${a.a.name} = ${emit(a.b, defs, assignedVars)};`);
      assignedSoFar.add(a.a.name);
    }
    lines.push(`    /* UNCHANGED variables: no statement, they keep their values */`);
    lines.push(`  }`);
  }
  lines.push(`  :: break /* TLA+ stuttering: the spec allows the state to stand */`);
  lines.push(`  od`);
  lines.push(`}`);
  lines.push("");
  for (const inv of invariants) {
    const def = module.defs.get(inv);
    if (def === undefined) throw new Unsupported(`invariant ${inv}`);
    lines.push(`#define ${inv} (${emit(def.body, defs)})`);
    lines.push(`ltl ${inv}_safety { [] ${inv} }`);
  }
  lines.push("");
  const text = lines.join("\n");
  if (outArg !== undefined) fs.writeFileSync(outArg, text);
  else process.stdout.write(text);
}

void here;
void isNum;
void isBool;
void isStr;
void isSet;

try {
  main();
} catch (error) {
  console.error(
    error instanceof Unsupported
      ? `translation loss: ${error.feature}`
      : error instanceof Error
        ? error.message
        : String(error),
  );
  process.exit(1);
}
