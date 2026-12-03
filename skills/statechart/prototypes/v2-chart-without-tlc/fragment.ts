// Version 2 prototype fragment: a mini TLA+ reader, evaluator, and bounded
// explorer for the subset of TLA+ the upstream corpus actually uses.
//
// This is NOT TLC. It exists to measure what the original chart-creation
// path loses when TLC is removed: the pristine pipeline
// (ir.ts, passes/, backends/) is reused unchanged downstream of the graph,
// so any fidelity delta comes from exploration and rule checking only.

import fs from "node:fs";
import path from "node:path";

export type Value =
  | boolean
  | number
  | string
  | { kind: "model"; name: string }
  | { kind: "set"; members: Value[] }
  | { kind: "interval"; lo: number; hi: number }
  | { kind: "function"; printedAs: "tuple" | "record" | "pairs"; keys: Value[]; values: Value[] };

export type Vars = { [name: string]: Value };

export class Unsupported extends Error {
  readonly feature: string;
  constructor(feature: string) {
    super(`unsupported TLA+ feature: ${feature}`);
    this.feature = feature;
  }
}

// ---------------------------------------------------------------- lexer

type Tok = { kind: "sym" | "ident" | "num" | "str"; text: string; bullet?: boolean };

const SYMBOLS = [
  "==", "=>", "<=>", "\\/", "/\\", "~~", "|->", "..", "...", "<<", ">>", "\\E", "\\A",
  "\\in", "\\notin", "\\subseteq", "\\subset", "\\union", "\\cup", "\\cap", "\\intersect",
  "\\div", "\\neg", "\\lnot", "[]", "<>", "#", "<-", "~", "[", "]", "(", ")", "{", "}", ",",
  "=", "/=", "<", ">", "<=", ">=", "+", "-", "*", "%", "^", "'", ".", "!", ":", "_",
];

const KEYWORDS = new Set([
  "EXTENDS", "VARIABLE", "VARIABLES", "CONSTANT", "CONSTANTS", "IF", "THEN", "ELSE",
  "UNCHANGED", "INSTANCE", "WITH", "LOCAL", "MODULE", "TRUE", "FALSE", "CHOOSE",
  "SUBSET", "LET", "IN", "ASSUME", "NEW",
]);

export function lex(text: string, file: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  const n = text.length;
  let firstOnLine = true;
  const emit = (tok: Tok) => {
    if (firstOnLine && tok.kind === "sym" && (tok.text === "/\\" || tok.text === "\\/"))
      tok.bullet = true;
    firstOnLine = false;
    toks.push(tok);
  };
  while (i < n) {
    const c = text[i];
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === "\r" || c === "\n") {
      i++;
      firstOnLine = true;
      continue;
    }
    if (c === "\\" && text[i + 1] === "*") {
      while (i < n && text[i] !== "\n") i++;
      continue;
    }
    if (c === "(" && text[i + 1] === "*") {
      let depth = 1;
      i += 2;
      firstOnLine = false;
      while (i < n && depth > 0) {
        if (text[i] === "(" && text[i + 1] === "*") {
          depth++;
          i += 2;
        } else if (text[i] === "*" && text[i + 1] === ")") {
          depth--;
          i += 2;
        } else {
          if (text[i] === "\n") firstOnLine = true;
          else if (firstOnLine && text[i] !== " " && text[i] !== "\t") firstOnLine = false;
          i++;
        }
      }
      if (depth > 0) throw new Error(`${file}: unterminated block comment`);
      continue;
    }
    if (c === '"') {
      let s = "";
      i++;
      while (i < n && text[i] !== '"') {
        if (text[i] === "\\" && i + 1 < n) {
          s += text[i + 1];
          i += 2;
        } else s += text[i++];
      }
      if (i >= n) throw new Error(`${file}: unterminated string`);
      i++;
      emit({ kind: "str", text: s });
      continue;
    }
    if (/[0-9]/.test(c)) {
      let s = "";
      while (i < n && /[0-9]/.test(text[i])) s += text[i++];
      emit({ kind: "num", text: s });
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let s = "";
      while (i < n && /[A-Za-z0-9_]/.test(text[i])) s += text[i++];
      emit({ kind: "ident", text: s });
      continue;
    }
    const sym = SYMBOLS.find((s) => text.startsWith(s, i));
    if (sym) {
      // Longest-match: multi-char symbols before single-char ones.
      const multi = SYMBOLS.filter((s) => s.length > 1 && text.startsWith(s, i)).sort(
        (a, b) => b.length - a.length,
      )[0];
      emit({ kind: "sym", text: multi ?? sym });
      i += (multi ?? sym).length;
      continue;
    }
    throw new Error(`${file}: cannot lex character ${JSON.stringify(c)} at offset ${i}`);
  }
  return toks;
}

// ---------------------------------------------------------------- AST

export type Expr =
  | { t: "num"; v: number }
  | { t: "str"; v: string }
  | { t: "bool"; v: boolean }
  | { t: "var"; name: string }
  | { t: "prime"; name: string }
  | { t: "field"; of: Expr; name: string }
  | { t: "index"; of: Expr; arg: Expr }
  | { t: "call"; name: string; args: Expr[] }
  | { t: "and"; parts: Expr[] }
  | { t: "or"; parts: Expr[] }
  | { t: "not"; e: Expr }
  | { t: "impl"; a: Expr; b: Expr }
  | { t: "cmp"; op: string; a: Expr; b: Expr }
  | { t: "arith"; op: string; a: Expr; b: Expr }
  | { t: "range"; a: Expr; b: Expr }
  | { t: "enum"; items: Expr[] }
  | { t: "tuple"; items: Expr[] }
  | { t: "record"; fields: [string, Expr][] }
  | { t: "if"; c: Expr; a: Expr; b: Expr }
  | { t: "quant"; kind: "exists" | "forall"; name: string; domain: Expr; body: Expr }
  | { t: "unchanged"; names: string[] }
  | { t: "always"; body: Expr }
  | { t: "step"; body: Expr }
  | { t: "temporal" }
  | { t: "choose" };

type Def = {
  name: string;
  params: string[];
  body: Expr;
  local: boolean;
  substituted?: boolean;
};

export type Module = {
  name: string;
  variables: string[];
  constants: string[];
  defs: Map<string, Def>;
  extensions: string[];
};

// ---------------------------------------------------------------- parser

class Parser {
  i = 0;
  readonly toks: Tok[];
  constructor(toks: Tok[]) {
    this.toks = toks;
  }

  peek(o = 0) {
    return this.toks[this.i + o];
  }
  at(text: string) {
    const t = this.peek();
    return t !== undefined && t.text === text && (t.kind === "sym" || t.kind === "ident");
  }
  take(text: string) {
    if (!this.at(text)) return false;
    this.i++;
    return true;
  }
  expect(text: string) {
    if (!this.take(text)) throw new Error(`expected ${text}, found ${this.peek()?.text ?? "end"}`);
  }
  ident() {
    const t = this.peek();
    if (t === undefined || t.kind !== "ident" || KEYWORDS.has(t.text))
      throw new Error(`expected identifier, found ${t?.text ?? "end"}`);
    this.i++;
    return t.text;
  }

  expr(): Expr {
    return this.ifExpr();
  }

  /**
   * Bullet form: TLA+ writes multi-line conjunctions as
   *   Def ==
   *     /\ part
   *     /\ part
   * where each bullet starts a line. Parse a chain of same-operator bullets,
   * allowing the other operator to nest inside an operand.
   */
  bulletExpr(): Expr {
    const t = this.peek();
    if (t !== undefined && t.kind === "sym" && t.bullet && (t.text === "/\\" || t.text === "\\/")) {
      const op = t.text;
      this.i++;
      return this.bulletChain(op);
    }
    return this.expr();
  }

  bulletChain(op: string): Expr {
    const parts = [this.operandOf(op)];
    for (;;) {
      const next = this.peek();
      if (next === undefined || next.kind !== "sym" || next.text !== op || !next.bullet) break;
      this.i++;
      parts.push(this.operandOf(op));
    }
    return op === "/\\" ? { t: "and", parts } : { t: "or", parts };
  }

  operandOf(op: string): Expr {
    const t = this.peek();
    const other = op === "/\\" ? "\\/" : "/\\";
    // An and-bullet's operand can be a nested or-bullet chain that starts
    // mid-line: /\ \/ (A) \/ (B). The first \/ is not first on its line.
    if (t !== undefined && t.kind === "sym" && t.text === other) {
      this.i++;
      return this.bulletChain(other);
    }
    if (t !== undefined && t.kind === "sym" && t.bullet && (t.text === "/\\" || t.text === "\\/"))
      return this.bulletExpr();
    return this.ifExpr();
  }

  ifExpr(): Expr {
    if (this.take("IF")) {
      const c = this.orExpr();
      this.expect("THEN");
      const a = this.ifExpr();
      this.expect("ELSE");
      const b = this.ifExpr();
      return { t: "if", c, a, b };
    }
    return this.implExpr();
  }

  implExpr(): Expr {
    let a = this.orExpr();
    while (this.at("=>")) {
      this.i++;
      const b = this.implExpr();
      a = { t: "impl", a, b };
    }
    if (this.take("<=>")) {
      const b = this.implExpr();
      return { t: "cmp", op: "<=>", a, b };
    }
    return a;
  }

  orExpr(): Expr {
    const parts = [this.andExpr()];
    while (this.at("\\/") && !this.peek()?.bullet) {
      this.i++;
      parts.push(this.andExpr());
    }
    return parts.length === 1 ? parts[0] : { t: "or", parts };
  }

  andExpr(): Expr {
    const parts = [this.notExpr()];
    while (this.at("/\\") && !this.peek()?.bullet) {
      this.i++;
      parts.push(this.notExpr());
    }
    return parts.length === 1 ? parts[0] : { t: "and", parts };
  }

  notExpr(): Expr {
    if (this.at("~") || this.at("\\neg") || this.at("\\lnot")) {
      this.i++;
      return { t: "not", e: this.notExpr() };
    }
    return this.cmpExpr();
  }

  static CMP = ["=", "/=", "#", "<", ">", "<=", ">=", "\\in", "\\notin", "\\subseteq", "\\subset"];

  cmpExpr(): Expr {
    let a = this.addExpr();
    for (;;) {
      const t = this.peek();
      if (t === undefined || t.kind !== "sym") return a;
      const op = Parser.CMP.find((c) => c === t.text);
      if (op === undefined) return a;
      this.i++;
      const b = this.addExpr();
      a = { t: "cmp", op, a, b };
    }
  }

  static ADD = ["+", "-"];
  addExpr(): Expr {
    let a = this.mulExpr();
    for (;;) {
      const t = this.peek();
      if (t !== undefined && t.kind === "sym" && t.text === "..") {
        // The interval operator binds inside comparisons: x \\in 0..3.
        this.i++;
        const b = this.mulExpr();
        a = { t: "range", a, b };
        continue;
      }
      const op = t !== undefined && t.kind === "sym" ? Parser.ADD.find((c) => c === t.text) : undefined;
      if (op === undefined) return a;
      this.i++;
      const b = this.mulExpr();
      a = { t: "arith", op, a, b };
    }
  }

  static MUL = ["*", "\\div", "%"];
  mulExpr(): Expr {
    let a = this.unary();
    for (;;) {
      const t = this.peek();
      const op = t !== undefined && t.kind === "sym" ? Parser.MUL.find((c) => c === t.text) : undefined;
      if (op === undefined) return a;
      this.i++;
      const b = this.unary();
      a = { t: "arith", op, a, b };
    }
  }

  unary(): Expr {
    const t = this.peek();
    if (t !== undefined && t.kind === "sym" && t.text === "-") {
      this.i++;
      const e = this.unary();
      return { t: "arith", op: "-", a: { t: "num", v: 0 }, b: e };
    }
    return this.power();
  }

  power(): Expr {
    const a = this.atom();
    if (this.at("^")) {
      this.i++;
      const b = this.unary();
      return { t: "arith", op: "^", a, b };
    }
    return a;
  }

  atom(): Expr {
    const t = this.peek();
    if (t === undefined) throw new Error("unexpected end of module");
    if (t.kind === "num") {
      this.i++;
      return { t: "num", v: Number(t.text) };
    }
    if (t.kind === "str") {
      this.i++;
      return { t: "str", v: t.text };
    }
    if (t.kind === "sym") {
      if (t.text === "(") {
        this.i++;
        const e = this.bulletExpr();
        this.expect(")");
        return e;
      }
      if (t.text === "<<") {
        this.i++;
        const items: Expr[] = [];
        if (!this.at(">>")) {
          items.push(this.expr());
          while (this.take(",")) items.push(this.expr());
        }
        this.expect(">>");
        return { t: "tuple", items };
      }
      if (t.text === "{") {
        this.i++;
        const items: Expr[] = [];
        if (!this.at("}")) {
          items.push(this.expr());
          while (this.take(",")) items.push(this.expr());
        }
        this.expect("}");
        return { t: "enum", items };
      }
      if (t.text === "[") {
        this.i++;
        // [f |-> v, ...] record constructor.
        if (this.peek()?.kind === "ident" && this.peek(1)?.text === "|->") {
          const fields: [string, Expr][] = [];
          for (;;) {
            const name = this.ident();
            this.expect("|->");
            fields.push([name, this.expr()]);
            if (!this.take(",")) break;
          }
          this.expect("]");
          return { t: "record", fields };
        }
        // [x \\in S |-> e] function value, [S -> T] function set, or
        // [f : S, ...] record set: all beyond the fragment.
        if (this.peek()?.kind === "ident" && this.peek(1)?.text === "\\in")
          throw new Unsupported("function constructor [x \\in S |-> e]");
        if (this.peek(1)?.text === "->")
          throw new Unsupported("function-set constructor [S -> T]");
        if (this.peek()?.kind === "ident" && this.peek(1)?.text === ":")
          throw new Unsupported("record-set constructor [f : S, ...]");
        // Temporal step [A]_v: the [] of [][A]_v was consumed upstream.
        const body = this.orExpr();
        this.expect("]");
        // The stuttering suffix: _v (lexed as one ident) or _<<v, w>>.
        if (this.at("_")) {
          this.i++;
          if (this.at("<<")) {
            this.i++;
            this.ident();
            while (this.take(",")) this.ident();
            this.expect(">>");
          }
        } else if (this.peek()?.kind === "ident" && this.peek().text.startsWith("_")) {
          this.i++;
        }
        return { t: "step", body };
      }
      if (t.text === "[]") {
        this.i++;
        // SANY binds [] to the single tightest unit that follows it
        // (`[][Next]_vars`, `[](P)`), never across a later /\ conjunct.
        return { t: "always", body: this.power() };
      }
      if (t.text === "<>") {
        this.i++;
        // A liveness formula: consume the operand and mark the body temporal.
        this.orExpr();
        return { t: "temporal" };
      }
      if (t.text === "\\E" || t.text === "\\A") {
        this.i++;
        const kind = t.text === "\\E" ? "exists" : "forall";
        const name = this.ident();
        this.expect("\\in");
        const domain = this.expr();
        this.expect(":");
        const body = this.expr();
        return { t: "quant", kind, name, domain, body };
      }
      if (t.text === "~~") {
        this.i++;
        return { t: "temporal" };
      }
    }
    if (t.kind === "ident") {
      if (t.text === "TRUE" || t.text === "FALSE") {
        this.i++;
        return { t: "bool", v: t.text === "TRUE" };
      }
      if (t.text === "IF") return this.ifExpr();
      if (t.text === "UNCHANGED") {
        this.i++;
        const names: string[] = [];
        if (this.at("<<")) {
          this.i++;
          names.push(this.ident());
          while (this.take(",")) names.push(this.ident());
          this.expect(">>");
        } else {
          const first = this.ident();
          if (this.take(",")) {
            names.push(first, this.ident());
            while (this.take(",")) names.push(this.ident());
          } else names.push(first);
        }
        return { t: "unchanged", names };
      }
      if (t.text === "CHOOSE") {
        this.i++;
        return { t: "choose" };
      }
      if (t.text === "SUBSET") {
        this.i++;
        return { t: "call", name: "$SUBSET", args: [this.atom()] };
      }
      if (/^(WF|SF)_/.test(t.text)) {
        // Fairness conjunct: temporal for our purposes; parse and drop it.
        this.i++;
        if (this.at("(")) {
          this.i++;
          this.expr();
          this.expect(")");
        }
        return { t: "temporal" };
      }
      const name = this.ident();
      if (this.at("(")) {
        this.i++;
        const args: Expr[] = [];
        if (!this.at(")")) {
          args.push(this.expr());
          while (this.take(",")) args.push(this.expr());
        }
        this.expect(")");
        return { t: "call", name, args };
      }
      if (this.take("'")) return { t: "prime", name };
      if (this.take("!")) {
        // C!Op or C!Op(args): a definition imported through an INSTANCE.
        const qualified = `${name}!${this.ident()}`;
        if (this.at("(")) {
          this.i++;
          const args: Expr[] = [];
          if (!this.at(")")) {
            args.push(this.expr());
            while (this.take(",")) args.push(this.expr());
          }
          this.expect(")");
          return { t: "call", name: qualified, args };
        }
        if (this.take("'")) return { t: "prime", name: qualified };
        return { t: "var", name: qualified };
      }
      if (this.at("[")) {
        // Sequence or function application: Name[i].
        this.i++;
        const arg = this.expr();
        this.expect("]");
        let of: Expr = { t: "var", name };
        return { t: "index", of, arg };
      }
      let of: Expr = { t: "var", name };
      while (this.at(".")) {
        this.i++;
        const f = this.ident();
        of = { t: "field", of, name: f };
      }
      return of;
    }
    throw new Error(
      `unexpected token ${t.text} (tokens: ${this.toks
        .slice(Math.max(0, this.i - 4), this.i + 6)
        .map((k) => `${k.kind}:${k.text}`)
        .join(" ")})`,
    );
  }
}

// ---------------------------------------------------------------- module reading

const BUILTIN_EXTENDS = new Set([
  "Naturals", "Integers", "Sequences", "FiniteSets", "TLC", "Bags", "Functions", "Randomization",
]);

export function readModule(file: string, seen = new Set<string>()): Module {
  const text = fs.readFileSync(file, "utf8");
  const name = path.basename(file, ".tla");
  if (seen.has(name)) throw new Error(`circular EXTENDS/INSTANCE of module ${name}`);
  seen.add(name);
  const header = text.match(/^----\s*MODULE\s+(\S+)\s*----/m);
  if (!header) throw new Error(`${file}: no module header`);
  // Strip header and trailer so the parser sees only the body.
  const body = text.slice(text.indexOf(header[0]) + header[0].length, text.lastIndexOf("===="));
  const toks = lex(body, file).filter(
    (t) => !(t.kind === "sym" && t.text === "===" || t.kind === "sym" && t.text === "----"),
  );
  const p = new Parser(toks);
  const module: Module = {
    name,
    variables: [],
    constants: [],
    defs: new Map(),
    extensions: [],
  };
  while (p.i < p.toks.length) {
    if (p.take("EXTENDS")) {
      for (;;) {
        const ext = p.ident();
        module.extensions.push(ext);
        if (!p.take(",")) break;
      }
      continue;
    }
    if (p.take("VARIABLE") || p.take("VARIABLES")) {
      for (;;) {
        module.variables.push(p.ident());
        if (!p.take(",")) break;
      }
      continue;
    }
    if (p.take("CONSTANT") || p.take("CONSTANTS")) {
      for (;;) {
        const c = p.ident();
        if (!p.at("(")) {
          module.constants.push(c);
          module.defs.set(c, { name: c, params: [], body: { t: "var", name: c }, local: false });
        } else {
          this_params: {
            const save = p.i;
            p.i++;
            const params: string[] = [];
            try {
              for (;;) {
                params.push(p.ident());
                if (!p.take(",")) break;
              }
              p.expect(")");
              if (p.at("==")) break this_params;
            } catch {
              /* not a parameter list */
            }
            p.i = save;
          }
          module.constants.push(c);
          module.defs.set(c, { name: c, params: [], body: { t: "var", name: c }, local: false });
        }
        if (!p.take(",")) break;
      }
      continue;
    }
    if (p.at("INSTANCE")) {
      // INSTANCE M [WITH x <- e]
      p.i++;
      const target = p.ident();
      const subst = new Map<string, Expr>();
      if (p.take("WITH")) {
        for (;;) {
          const from = p.ident();
          p.expect("<-");
          subst.set(from, p.expr());
          if (!p.take(",")) break;
        }
      }
      const base = readModule(path.join(path.dirname(file), `${target}.tla`), seen);
      for (const [defName, def] of base.defs) {
        if (def.params.length === 0) {
          let body = def.body;
          if (subst.size > 0) body = substitute(body, subst);
          module.defs.set(defName, { name: defName, params: [], body, local: false });
        }
      }
      for (const v of base.variables) if (!module.variables.includes(v)) module.variables.push(v);
      continue;
    }
    if (p.at("LOCAL")) {
      // LOCAL Name == expr, or LOCAL I == INSTANCE M [WITH ...].
      p.i++;
      const defName = p.ident();
      let params: string[] = [];
      if (p.at("(")) {
        p.i++;
        for (;;) {
          params.push(p.ident());
          if (!p.take(",")) break;
        }
        p.expect(")");
      }
      p.expect("==");
      if (p.at("INSTANCE")) {
        p.i++;
        const target = p.ident();
        const subst = new Map<string, Expr>();
        if (p.take("WITH")) {
          for (;;) {
            const from = p.ident();
            p.expect("<-");
            subst.set(from, p.expr());
            if (!p.take(",")) break;
          }
        }
        const base = readModule(path.join(path.dirname(file), `${target}.tla`), seen);
        for (const [baseName, def] of base.defs) {
          let body = def.body;
          if (subst.size > 0) body = substitute(body, subst);
          const qualified = `${defName}!${baseName}`;
          module.defs.set(qualified, { name: qualified, params: def.params, body, local: true });
        }
        continue;
      }
      const body = (() => {
        try {
          return p.bulletExpr();
        } catch (error) {
          if (error instanceof Unsupported) throw error;
          const message = error instanceof Error ? error.message : String(error);
          throw new Error(`while parsing the LOCAL definition ${defName}: ${message}`);
        }
      })();
      module.defs.set(defName, { name: defName, params, body, local: true });
      continue;
    }
    // USE DEF a, b: a resolution directive; the merged names are already in
    // scope, so the directive itself is consumed and ignored.
    if (p.at("USE")) {
      p.i++;
      if (p.at("DEF")) {
        p.i++;
        for (;;) {
          if (p.peek()?.kind === "ident" || p.at("INSTANCE")) p.i++;
          else if (p.take(",")) continue;
          else break;
        }
        continue;
      }
      throw new Unsupported("USE directive other than USE DEF");
    }
    // Operator definition: Name == expr | Name(p) == expr
    const defName = p.ident();
    let params: string[] = [];
    if (p.at("(")) {
      p.i++;
      for (;;) {
        params.push(p.ident());
        if (!p.take(",")) break;
      }
      p.expect(")");
    }
    p.expect("==");
    if (p.at("INSTANCE")) {
      // C == INSTANCE M [WITH x <- e]: base definitions become C!Def.
      p.i++;
      const target = p.ident();
      const subst = new Map<string, Expr>();
      if (p.take("WITH")) {
        for (;;) {
          const from = p.ident();
          p.expect("<-");
          subst.set(from, p.expr());
          if (!p.take(",")) break;
        }
      }
      const base = readModule(path.join(path.dirname(file), `${target}.tla`), seen);
      for (const [baseName, def] of base.defs) {
        let body = def.body;
        if (subst.size > 0) body = substitute(body, subst);
        const qualified = `${defName}!${baseName}`;
        module.defs.set(qualified, { name: qualified, params: def.params, body, local: false });
      }
      continue;
    }
    const body = (() => {
      try {
        return p.bulletExpr();
      } catch (error) {
        if (error instanceof Unsupported) throw error;
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`while parsing the definition ${defName}: ${message}`);
      }
    })();
    module.defs.set(defName, { name: defName, params, body, local: false });
  }
  // Merge non-builtin EXTENDS from sibling files (ShadowLib, MediaPlayer, ...).
  for (const ext of module.extensions) {
    if (BUILTIN_EXTENDS.has(ext)) continue;
    const base = readModule(path.join(path.dirname(file), `${ext}.tla`), seen);
    for (const [name, def] of base.defs)
      if (!module.defs.has(name)) module.defs.set(name, def);
    for (const v of base.variables) if (!module.variables.includes(v)) module.variables.push(v);
  }
  return module;
}

export function substitute(body: Expr, subst: Map<string, Expr>): Expr {
  const walk = (e: Expr): Expr => {
    switch (e.t) {
      case "var": {
        const s = subst.get(e.name);
        return s === undefined ? e : s;
      }
      case "prime": {
        const s = subst.get(e.name);
        if (s !== undefined && s.t === "var") return { t: "prime", name: s.name };
        return e;
      }
      case "and":
        return { t: "and", parts: e.parts.map(walk) };
      case "or":
        return { t: "or", parts: e.parts.map(walk) };
      case "not":
        return { t: "not", e: walk(e.e) };
      case "impl":
        return { t: "impl", a: walk(e.a), b: walk(e.b) };
      case "cmp":
        return { t: "cmp", op: e.op, a: walk(e.a), b: walk(e.b) };
      case "arith":
        return { t: "arith", op: e.op, a: walk(e.a), b: walk(e.b) };
      case "range":
        return { t: "range", a: walk(e.a), b: walk(e.b) };
      case "enum":
        return { t: "enum", items: e.items.map(walk) };
      case "tuple":
        return { t: "tuple", items: e.items.map(walk) };
      case "record":
        return { t: "record", fields: e.fields.map(([k, v]) => [k, walk(v)] as [string, Expr]) };
      case "if":
        return { t: "if", c: walk(e.c), a: walk(e.a), b: walk(e.b) };
      case "quant":
        return { t: "quant", kind: e.kind, name: e.name, domain: walk(e.domain), body: walk(e.body) };
      case "always":
        return { t: "always", body: walk(e.body) };
      case "step":
        return { t: "step", body: walk(e.body) };
      case "unchanged":
        return { t: "unchanged", names: e.names.map((n) => (subst.get(n)?.t === "var" ? (subst.get(n) as { name: string }).name : n)) };
      case "call":
        return { t: "call", name: e.name, args: e.args.map(walk) };
      case "field":
        return { t: "field", of: walk(e.of), name: e.name };
      case "index":
        return { t: "index", of: walk(e.of), arg: walk(e.arg) };
      default:
        return e;
    }
  };
  return walk(body);
}

// ---------------------------------------------------------------- evaluation

export type Env = {
  vars: Vars;
  primes?: Vars;
  defs: Map<string, Def>;
  constants: Vars;
  bounds?: Map<string, Value>;
  /** Treat unbound names as TLC model values (config CONSTANT syntax). */
  unboundAsModel?: boolean;
};

const asBool = (v: Value): boolean => {
  if (typeof v !== "boolean") throw new Error(`expected TRUE/FALSE, found ${showShort(v)}`);
  return v;
};

export function showShort(v: Value): string {
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (typeof v === "number" || typeof v === "string") return String(v);
  if (v.kind === "model") return v.name;
  if (v.kind === "interval") return `${v.lo}..${v.hi}`;
  if (v.kind === "set") return `{${v.members.map(showShort).join(", ")}}`;
  return v.printedAs === "tuple"
    ? `<<${v.values.map(showShort).join(", ")}>>`
    : `[${v.keys.map((k, i) => `${showShort(k)} |-> ${showShort(v.values[i])}`).join(", ")}]`;
}

const valueKey = (v: Value): string => {
  if (typeof v === "boolean") return v ? "T" : "F";
  if (typeof v === "number") return `n${v}`;
  if (typeof v === "string") return JSON.stringify(v);
  if (v.kind === "model") return `m:${v.name}`;
  if (v.kind === "interval") return `i${v.lo}:${v.hi}`;
  return `s{${v.members.map(valueKey).join(",")}}`;
};

const setMembers = (v: Value): Value[] => {
  if (v.kind === "set") return v.members;
  if (v.kind === "interval") {
    if (v.hi - v.lo > 10_000) throw new Unsupported(`interval ${v.lo}..${v.hi} is too large to enumerate`);
    const out: Value[] = [];
    for (let x = v.lo; x <= v.hi; x++) out.push(x);
    return out;
  }
  throw new Error(`expected a set, found ${showShort(v)}`);
};

export function evaluate(e: Expr, env: Env): Value {
  switch (e.t) {
    case "num":
      return e.v;
    case "str":
      return e.v;
    case "bool":
      return e.v;
    case "temporal":
      throw new Unsupported("temporal operator ([] <>, WF, SF)");
    case "choose":
      throw new Unsupported("CHOOSE");
    case "var": {
      if (env.bounds?.has(e.name)) return env.bounds.get(e.name)!;
      if (e.name in env.constants) return env.constants[e.name];
      if (e.name in env.vars) return env.vars[e.name];
      if (e.name === "Nat" || e.name === "Int")
        return { kind: "model", name: e.name };
      if (env.defs.has(e.name) && env.defs.get(e.name)!.params.length === 0) {
        const body = env.defs.get(e.name)!.body;
        if (body.t === "var" && body.name === e.name)
          throw new Error(
            `the constant ${e.name} is not assigned in the config and cannot be evaluated`,
          );
        return evaluate(body, env);
      }
      if (env.unboundAsModel) return { kind: "model", name: e.name };
      throw new Error(`variable ${e.name} is not bound`);
    }
    case "prime": {
      const v = env.primes?.[e.name];
      if (v === undefined) throw new Error(`primed ${e.name}' is not bound`);
      return v;
    }
    case "field": {
      const of = evaluate(e.of, env);
      return applyIndex(of, e.name, env);
    }
    case "index": {
      const of = evaluate(e.of, env);
      const arg = evaluate(e.arg, env);
      return applyIndex(of, arg, env);
    }
    case "call": {
      if (e.name === "$SUBSET") {
        const members = setMembers(evaluate(e.args[0], env));
        if (members.length > 16) throw new Unsupported("SUBSET of a set larger than 16");
        const out: Value[] = [];
        const total = 1 << members.length;
        for (let mask = 0; mask < total; mask++) {
          const picked: Value[] = [];
          for (let b = 0; b < members.length; b++) if (mask & (1 << b)) picked.push(members[b]);
          out.push({ kind: "set", members: picked });
        }
        return { kind: "set", members: out };
      }
      const def = env.defs.get(e.name);
      if (def === undefined) throw new Unsupported(`operator ${e.name} (not a fragment definition)`);
      if (def.params.length !== e.args.length)
        throw new Error(`${e.name} takes ${def.params.length} arguments, given ${e.args.length}`);
      const bounds = new Map<string, Value>();
      for (let i = 0; i < def.params.length; i++) bounds.set(def.params[i], evaluate(e.args[i], env));
      return evaluate(def.body, { ...env, bounds });
    }
    case "and": {
      let result: Value = true;
      for (const part of e.parts) result = and2(result, evaluate(part, env));
      return result;
    }
    case "or": {
      let result: Value = false;
      for (const part of e.parts) result = or2(result, evaluate(part, env));
      return result;
    }
    case "not":
      return !asBool(evaluate(e.e, env));
    case "impl":
      return !asBool(evaluate(e.a, env)) || asBool(evaluate(e.b, env));
    case "if": {
      const c = tryBool(e.c, env);
      if (c !== undefined) return evaluate(c ? e.a : e.b, env);
      // Condition mentions unbound quantifier variables: handled in quantifier path.
      throw new Error("IF condition could not be evaluated");
    }
    case "cmp": {
      const a = evaluate(e.a, env);
      const b = evaluate(e.b, env);
      switch (e.op) {
        case "=":
          return equal(a, b);
        case "/=":
        case "#":
          return !equal(a, b);
        case "<=>":
          return asBool(a) === asBool(b);
        case "<":
          return both(a, b, (x, y) => x < y);
        case ">":
          return both(a, b, (x, y) => x > y);
        case "<=":
          return both(a, b, (x, y) => x <= y);
        case ">=":
          return both(a, b, (x, y) => x >= y);
        case "\\in":
          return inSet(a, b);
        case "\\notin":
          return !inSet(a, b);
        case "\\subseteq":
        case "\\subset": {
          const sub = new Set(setMembers(a).map(valueKey));
          if (e.op === "\\subset" && sub.size === membersCount(b)) return false;
          for (const m of setMembers(b)) if (!sub.has(valueKey(m))) return false;
          return true;
        }
        default:
          throw new Unsupported(`comparison ${e.op}`);
      }
    }
    case "arith": {
      const a = evaluate(e.a, env);
      const b = evaluate(e.b, env);
      if (typeof a !== "number" || typeof b !== "number")
        throw new Error(`arithmetic on ${showShort(a)} and ${showShort(b)}`);
      switch (e.op) {
        case "+":
          return a + b;
        case "-":
          return a - b;
        case "*":
          return a * b;
        case "\\div":
          if (b === 0) throw new Error("division by zero");
          return Math.floor(a / b);
        case "%":
          if (b === 0) throw new Error("modulo by zero");
          return ((a % b) + b) % b;
        case "^":
          if (b < 0 || b > 32) throw new Unsupported(`exponent ${b}`);
          return Math.pow(a, b);
        default:
          throw new Unsupported(`arithmetic ${e.op}`);
      }
    }
    case "range": {
      const a = evaluate(e.a, env);
      const b = evaluate(e.b, env);
      if (typeof a !== "number" || typeof b !== "number")
        throw new Error(`interval bounds are not numbers`);
      if (b - a > 10_000) throw new Unsupported(`interval ${a}..${b} is too large`);
      return { kind: "interval", lo: a, hi: b };
    }
    case "enum": {
      const members = e.items.map((it) => evaluate(it, env));
      return { kind: "set", members: dedupe(members) };
    }
    case "tuple": {
      const values = e.items.map((it) => evaluate(it, env));
      return { kind: "function", printedAs: "tuple", keys: values.map((_, i) => i + 1), values };
    }
    case "record": {
      const keys: Value[] = [];
      const values: Value[] = [];
      for (const [k, v] of e.fields) {
        keys.push(k);
        values.push(evaluate(v, env));
      }
      return { kind: "function", printedAs: "record", keys, values };
    }
    case "quant": {
      const domain = evaluate(e.domain, env);
      const members = setMembers(domain);
      for (const m of members) {
        const one = asBool(
          evaluate(e.body, {
            ...env,
            bounds: new Map([...(env.bounds ?? []), [e.name, m]]),
          }),
        );
        if (e.kind === "exists" && one) return true;
        if (e.kind === "forall" && !one) return false;
      }
      return e.kind === "exists" ? false : true;
    }
    case "unchanged":
      throw new Error("UNCHANGED outside an action");
  }
}

const tryBool = (e: Expr, env: Env): boolean | undefined => {
  try {
    return asBool(evaluate(e, env));
  } catch {
    return undefined;
  }
};

/** Apply a record access or a sequence/function index to a Value. */
function applyIndex(of: Value, key: Value | string, env: Env): Value {
  void env;
  if (typeof of !== "object" || of.kind !== "function")
    throw new Error(`index access on ${showShort(of)}`);
  const at = of.keys.findIndex((k) => valueKey(k) === valueKey(key as Value));
  if (at === -1) throw new Error(`no field or index ${showShort(key as Value)}`);
  return of.values[at];
}

const and2 = (a: Value, b: Value): Value => asBool(a) && asBool(b);
const or2 = (a: Value, b: Value): Value => asBool(a) || asBool(b);

const both = (a: Value, b: Value, ok: (x: number, y: number) => boolean): boolean => {
  if (typeof a !== "number" || typeof b !== "number")
    throw new Error(`order comparison on ${showShort(a)} and ${showShort(b)}`);
  return ok(a, b);
};

const membersCount = (v: Value): number => setMembers(v).length;

const dedupe = (members: Value[]): Value[] => {
  const seen = new Set<string>();
  const out: Value[] = [];
  for (const m of members) {
    const k = valueKey(m);
    if (!seen.has(k)) {
      seen.add(k);
      out.push(m);
    }
  }
  return out;
};

export const equal = (a: Value, b: Value): boolean => valueKey(a) === valueKey(b);

const inSet = (a: Value, b: Value): boolean => {
  if (typeof b === "object" && b.kind === "model" && b.name === "Nat")
    return typeof a === "number" && Number.isInteger(a) && a >= 0;
  if (typeof b === "object" && b.kind === "model" && b.name === "Int")
    return typeof a === "number" && Number.isInteger(a);
  if (b.kind === "set" || b.kind === "interval") {
    for (const m of setMembers(b)) if (equal(a, m)) return true;
    return false;
  }
  if (typeof b !== "object") throw new Error(`expected a set, found ${showShort(b)}`);
  throw new Unsupported("function-application membership (f[x] \\in S)");
};

// ------------------------------------------------- state generation (Init)

type Binding = { vars: Vars };

export function* initialStates(init: Expr, env: Env, variables: string[]): Generator<Vars> {
  yield* generate(init, { ...env, vars: {} }, variables, []);
}

function* generate(
  e: Expr,
  env: Env,
  variables: string[],
  done: string[],
): Generator<Vars> {
  switch (e.t) {
    case "and": {
      function* chain(index: number, vars: Vars): Generator<Vars> {
        if (index === e.parts.length) {
          yield { ...vars };
          return;
        }
        for (const bound of generate(e.parts[index], { ...env, vars }, variables, done))
          yield* chain(index + 1, bound);
      }
      yield* chain(0, env.vars);
      return;
    }
    case "or":
      for (const part of e.parts) yield* generate(part, env, variables, done);
      return;
    case "bool":
      if (e.v) yield* generate({ t: "and", parts: [] }, env, variables, done);
      return;
    case "if": {
      const c = tryBool(e.c, env);
      if (c !== undefined) {
        yield* generate(c ? e.a : e.b, env, variables, done);
        return;
      }
      yield* generate(e.a, env, variables, done);
      yield* generate(e.b, env, variables, done);
      return;
    }
    case "cmp": {
      if (e.op === "=") {
        // x = expr | <<x, y>> = <<expr, expr>> | [x |-> e] shapes
        for (const bound of unify(e.a, e.b, env, done)) yield bound;
        return;
      }
      if (e.op === "\\in" && e.a.t === "var" && !(e.a.name in env.vars)) {
        for (const m of setMembers(evaluate(e.b, env))) {
          const vars = { ...env.vars, [e.a.name]: m };
          yield* generate({ t: "and", parts: [] }, { ...env, vars }, variables, done);
        }
        return;
      }
      // A constraint over already-bound variables: filter.
      if (asBool(evaluate(e, env))) yield* generate({ t: "and", parts: [] }, env, variables, done);
      return;
    }
    default:
      // Anything else must evaluate to TRUE under current bindings.
      if (asBool(evaluate(e, env))) yield* generate({ t: "and", parts: [] }, env, variables, done);
  }
}

function* unify(a: Expr, b: Expr, env: Env, done: string[]): Generator<Vars> {
  if (a.t === "tuple" && b.t === "tuple" && a.items.length === b.items.length) {
    function* chain(index: number, vars: Vars): Generator<Vars> {
      if (index === a.items.length) {
        yield { ...vars };
        return;
      }
      for (const bound of unify(a.items[index], b.items[index], { ...env, vars }, done))
        yield* chain(index + 1, bound);
    }
    yield* chain(0, env.vars);
    return;
  }
  if (a.t === "var" && !(a.name in env.vars)) {
    const value = evaluate(b, env);
    const vars = { ...env.vars, [a.name]: value };
    yield* generate({ t: "and", parts: [] }, { ...env, vars }, done);
    return;
  }
  if (b.t === "var" && !(b.name in env.vars)) {
    yield* unify(b, a, env, done);
    return;
  }
  // Both sides closed: treat as a constraint.
  if (equal(evaluate(a, env), evaluate(b, env)))
    yield* generate({ t: "and", parts: [] }, env, [], done);
}

// ------------------------------------------------- successor generation

export type Successor = { vars: Vars; action: string };

/** Parse a standalone expression (a config CONSTANT value). */
export function parseExprText(text: string): Expr {
  const p = new Parser(lex(text, "<config>"));
  return p.expr();
}

export function successors(
  action: Expr,
  actionName: string,
  env: Env,
  variables: string[],
): Successor[] {
  // A quantified action (\E w \in S : A) enumerates its domain: each member
  // yields the successors of the body with w bound, as TLC does.
  if (action.t === "quant" && action.kind === "exists") {
    const members = setMembers(evaluate(action.domain, env));
    const out: Successor[] = [];
    for (const m of members) {
      const bound: Env = { ...env, bounds: new Map([...(env.bounds ?? []), [action.name, m]]) };
      out.push(...successors(action.body, actionName, bound, variables));
    }
    return out;
  }
  // A bare name resolves to its parameterless definition; TLC keeps the
  // disjunct's own name as the action label.
  if (action.t === "var" && env.defs.get(action.name)?.params.length === 0) {
    const def = env.defs.get(action.name)!;
    return successors(def.body, action.name, env, variables);
  }
  // A call inlines its body with parameters substituted (Moves!Jump(x, x')).
  if (action.t === "call") {
    const def = env.defs.get(action.name);
    if (def !== undefined && def.params.length === action.args.length) {
      const subst = new Map<string, Expr>();
      for (let i = 0; i < def.params.length; i++) subst.set(def.params[i], action.args[i]);
      return successors(substitute(def.body, subst), actionName, env, variables);
    }
  }
  // Split the action into: conjuncts without primes (guards) and with.
  const parts = action.t === "and" ? action.parts : [action];
  const guards: Expr[] = [];
  const assignments: Expr[] = [];
  for (const part of parts) {
    if (part.t === "unchanged") assignments.push(part);
    else if (mentions(part, "prime")) assignments.push(part);
    else guards.push(part);
  }
  for (const g of guards) {
    try {
      if (!asBool(evaluate(g, env))) return [];
    } catch (error) {
      throw new Unsupported(
        `guard of ${actionName} that depends on primed or unknown values (${String(error)})`,
      );
    }
  }
  const out: Successor[] = [];
  const emit = (primes: Vars) => {
    for (const v of variables)
      if (!(v in primes)) primes[v] = env.vars[v];
    out.push({ vars: primes, action: actionName });
  };
  const assign = (part: Expr, primes: Vars, tail: Expr[]): void => {
    if (part.t === "unchanged") {
      walk(tail, primes);
      return;
    }
    if (part.t === "cmp" && part.op === "=" && part.a.t === "prime") {
      const value = evaluate(part.b, { ...env, primes });
      primes[part.a.name] = value;
      walk(tail, primes);
      return;
    }
    if (part.t === "cmp" && part.op === "\\in" && part.a.t === "prime") {
      for (const m of setMembers(evaluate(part.b, { ...env, primes }))) {
        const copy: Vars = { ...primes, [part.a.name]: m };
        walk(tail, copy);
      }
      return;
    }
    if (part.t === "or") {
      for (const arm of part.parts) assign(arm, { ...primes }, tail);
      return;
    }
    if (part.t === "and") {
      walk([...part.parts, ...tail], primes);
      return;
    }
    if (part.t === "cmp" || part.t === "not") {
      // A guard among the assignment conjuncts: filter the branch.
      if (!asBool(evaluate(part, { ...env, primes }))) return;
      walk(tail, primes);
      return;
    }
    if (part.t === "if") {
      const c = tryBool(part.c, { ...env, primes });
      if (c === undefined) throw new Unsupported("IF inside an assignment that reads primed values");
      assign(c ? part.a : part.b, primes, tail);
      return;
    }
    throw new Unsupported(`action conjunct of shape ${part.t}`);
  };
  const walk = (queue: Expr[], primes: Vars): void => {
    const [head, ...tail] = queue;
    if (head === undefined) {
      emit(primes);
      return;
    }
    assign(head, primes, tail);
  };
  walk(assignments, {});
  return out;
}

function mentions(e: Expr, kind: "prime"): boolean {
  switch (e.t) {
    case "prime":
      return true;
    case "and":
      return e.parts.some((p) => mentions(p, kind));
    case "or":
      return e.parts.some((p) => mentions(p, kind));
    case "not":
      return mentions(e.e, kind);
    case "impl":
      return mentions(e.a, kind) || mentions(e.b, kind);
    case "cmp":
    case "arith":
      return mentions(e.a, kind) || mentions(e.b, kind);
    case "range":
      return mentions(e.a, kind) || mentions(e.b, kind);
    case "enum":
      return e.items.some((p) => mentions(p, kind));
    case "tuple":
      return e.items.some((p) => mentions(p, kind));
    case "record":
      return e.fields.some(([, v]) => mentions(v, kind));
    case "if":
      return mentions(e.c, kind) || mentions(e.a, kind) || mentions(e.b, kind);
    case "quant":
      return mentions(e.domain, kind) || mentions(e.body, kind);
    case "always":
    case "step":
      return mentions(e.body, kind);
    case "call":
      return e.args.some((p) => mentions(p, kind));
    case "field":
      return mentions(e.of, kind);
    case "index":
      return mentions(e.of, kind) || mentions(e.arg, kind);
    default:
      return false;
  }
}

// Quantifiers inside actions (TwoPhase) need different successor semantics;
// we treat \E inside a guard as unsupported at the action level. This is
// detected by evaluate() throwing on unbound names.
