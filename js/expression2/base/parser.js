import { TokenVariant, Keyword, Grammar, Operator, Trace, tokenize } from "./tokenizer.js";

export function parseProgram(source, options = {}) {
  const { tokens, errors, warnings } = tokenize(source);
  if (errors.length > 0) {
    const { message, trace } = errors[0];
    throw new Error(`[Tokenizer Error] Line ${trace?.startLine ?? 1}, Col ${trace?.startCol ?? 1}: ${message}`);
  }
  const parser = new Parser(tokens);
  const result = parser.process(tokens);
  return {
    ...result,
    tokens,
    warnings: [...warnings, ...parser.warnings],
    entryFile: options.entryFile || "main.txt"
  };
}

export const NodeVariant = Object.freeze({
  Block: 1,
  If: 2,
  While: 3,
  For: 4,
  Foreach: 5,
  Break: 6,
  Continue: 7,
  Return: 8,
  Increment: 9,
  Decrement: 10,
  CompoundArithmetic: 11,
  Assignment: 12,
  Const: 13,
  Switch: 14,
  Function: 15,
  Include: 16,
  Try: 17,
  Event: 18,
  ExprTernary: 19,
  ExprDefault: 20,
  ExprLogicalOp: 21,
  ExprBinaryOp: 22,
  ExprComparison: 23,
  ExprEquals: 24,
  ExprBitShift: 25,
  ExprArithmetic: 26,
  ExprUnaryOp: 27,
  ExprMethodCall: 28,
  ExprIndex: 29,
  ExprGrouped: 30,
  ExprCall: 31,
  ExprDynCall: 32,
  ExprUnaryWire: 33,
  ExprArray: 34,
  ExprTable: 35,
  ExprFunction: 36,
  ExprLiteral: 37,
  ExprIdent: 38,
  ExprConstant: 39
});

export class Node {
  constructor(variant, data, trace) {
    this.variant = variant;
    this.data = data;
    this.trace = trace;
  }
  isExpr() {
    return this.variant >= NodeVariant.ExprTernary;
  }
}

export class Parser {
  constructor(tokens = []) {
    this.tokens = tokens;
    this.ntokens = tokens.length;
    this.index = 0;
    this.warnings = [];
    this.deltaVars = Object.create(null);
    this.includeFiles = [];
    this.cache = new Map();
  }

  eof() { return this.index >= this.ntokens; }
  at() { return this.tokens[this.index]; }
  prev() { return this.tokens[this.index - 1]; }

  consume(variant) {
    const t = this.at();
    if (!t || t.variant !== variant) return null;
    this.index++;
    return t;
  }

  consumeValue(variant, value) {
    const t = this.at();
    if (!t || t.variant !== variant || t.value !== value) return null;
    this.index++;
    return t;
  }

  consumeTailing(variant, value = undefined) {
    const t = this.at();
    if (!t || t.variant !== variant || t.whitespaced) return null;
    if (value !== undefined && t.value !== value) return null;
    this.index++;
    return t;
  }

  consumeLeading(variant, value) {
    const at = this.at();
    const next = this.tokens[this.index + 1];
    if (!at || !next || next.whitespaced) return null;
    if (at.variant !== variant || at.value !== value) return null;
    this.index++;
    return at;
  }

  error(message, trace = null) {
    const tr = trace || this.at()?.trace || this.prev()?.trace || new Trace(1, 1, 1, 1);
    throw new Error(`[Parser Error] Line ${tr.startLine}, Col ${tr.startCol}: ${message}`);
  }

  warn(message, trace = null) {
    this.warnings.push({ message, trace: trace || this.prev()?.trace });
  }

  assert(v, message, trace = null) {
    if (!v) this.error(message, trace);
    return v;
  }

  cacheNode(idx, node) {
    this.cache.set(idx, { index: this.index, node });
    return node;
  }

  process(tokens = this.tokens) {
    this.tokens = tokens;
    this.ntokens = tokens.length;
    this.index = 0;
    this.warnings = [];
    this.deltaVars = Object.create(null);
    this.includeFiles = [];
    this.cache.clear();

    if (this.eof()) {
      return {
        ast: new Node(NodeVariant.Block, [], new Trace(0, 0, 0, 0)),
        deltaVars: this.deltaVars,
        includeFiles: this.includeFiles
      };
    }

    const stmts = [];
    while (true) {
      if (this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
        this.error("Statement separator (,) must not appear multiple times");
      }
      const beforeIdx = this.index;
      const stmt = this.stmt() || this.expr();
      stmts.push(stmt);
      if (this.eof()) break;
      if (!this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
        this.assert(this.at()?.whitespaced, "Statements must be separated by comma (,) or whitespace", stmt.trace);
      }
      if (this.index === beforeIdx) {
        this.error("Parser made no progress", this.at()?.trace);
      }
    }

    const trace = stmts[0].trace.stitch(stmts[stmts.length - 1].trace);
    return {
      ast: new Node(NodeVariant.Block, stmts, trace),
      deltaVars: this.deltaVars,
      includeFiles: this.includeFiles
    };
  }

  condition() {
    this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() expected before condition");
    const expr = this.expr();
    this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Right parenthesis ()) missing, to close condition");
    return expr;
  }

  typeToken() {
    const t = this.consume(TokenVariant.LowerIdent);
    if (t) {
      if (t.value === "normal") {
        this.warn("Use of deprecated type [normal]", t.trace);
        t.value = "number";
      }
      return t;
    }
    const fn = this.consumeValue(TokenVariant.Keyword, Keyword.Function);
    if (fn) {
      fn.value = "function";
      fn.variant = TokenVariant.LowerIdent;
      return fn;
    }
    return null;
  }

  indices() {
    const list = [];
    while (true) {
      const lsb = this.consumeTailing(TokenVariant.Grammar, Grammar.LSquare);
      if (!lsb) break;
      const exp = this.expr();
      if (this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
        const ty = this.assert(this.typeToken(), "Indexing operator ([]) requires a valid type [X, t]");
        const rsb = this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RSquare), "Right square bracket (]) missing");
        list.push([exp, ty, lsb.trace.stitch(rsb.trace)]);
      } else {
        const rsb = this.assert(this.consumeTailing(TokenVariant.Grammar, Grammar.RSquare), "Indexing operator ([]) must not be preceded by whitespace");
        list.push([exp, null, lsb.trace.stitch(rsb.trace)]);
      }
    }
    return list;
  }

  block() {
    const lcb = this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LCurly), "Left curly bracket ({) expected for block");
    const stmts = [];
    const rcbEmpty = this.consumeValue(TokenVariant.Grammar, Grammar.RCurly);
    if (rcbEmpty) return new Node(NodeVariant.Block, stmts, lcb.trace.stitch(rcbEmpty.trace));

    while (!this.eof()) {
      if (this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
        this.error("Statement separator (,) must not appear multiple times");
      }
      const beforeIdx = this.index;
      stmts.push(this.stmt() || this.expr());
      const rcb = this.consumeValue(TokenVariant.Grammar, Grammar.RCurly);
      if (rcb) return new Node(NodeVariant.Block, stmts, lcb.trace.stitch(rcb.trace));
      if (!this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
        if (this.eof()) break;
        this.assert(this.at()?.whitespaced, "Statements must be separated by comma (,) or whitespace");
      }
      if (this.index === beforeIdx) {
        this.error("Parser made no progress inside block", this.at()?.trace);
      }
    }
    this.error("Right curly bracket (}) missing, to close block");
  }

  parameters() {
    this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() must appear for function parameters name");
    const params = [];
    if (this.consumeValue(TokenVariant.Grammar, Grammar.RParen)) return params;

    while (true) {
      let variadic = false;
      if (this.consumeValue(TokenVariant.Grammar, Grammar.LSquare)) {
        const group = [];
        do {
          group.push(this.assert(this.consume(TokenVariant.Ident), "Expected parameter name"));
        } while (!this.consumeValue(TokenVariant.Grammar, Grammar.RSquare));

        let type = null;
        if (this.consumeValue(TokenVariant.Operator, Operator.Col)) {
          type = this.assert(this.typeToken(), "Expected type after colon (:)");
        } else {
          this.warn("You should explicitly mark the type of these parameters");
        }

        for (const name of group) {
          params.push({ name, type, variadic: false });
        }
      } else {
        variadic = Boolean(this.consumeValue(TokenVariant.Operator, Operator.Spread));
        const name = this.assert(this.consume(TokenVariant.Ident), "Expected parameter name");
        let type = null;
        if (this.consumeValue(TokenVariant.Operator, Operator.Col)) {
          type = this.assert(this.typeToken(), "Expected valid parameter type");
        }
        params.push({ name, type, variadic });
      }

      if (variadic) {
        this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Variadic parameter must be final in list");
        return params;
      }
      if (this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) continue;
      if (this.consumeValue(TokenVariant.Grammar, Grammar.RParen)) return params;
      this.error("Expected comma (,) to separate parameters");
    }
  }

  stmt() {
    if (this.consumeValue(TokenVariant.Keyword, Keyword.If)) {
      const startTrace = this.prev().trace;
      const cond = this.condition();
      const blk = this.assert(this.block(), "Expected block after if condition");
      const chain = [[cond, blk]];
      while (this.consumeValue(TokenVariant.Keyword, Keyword.Elseif)) {
        chain.push([this.condition(), this.assert(this.block(), "Expected block after elseif condition")]);
      }
      if (this.consumeValue(TokenVariant.Keyword, Keyword.Else)) {
        chain.push([null, this.assert(this.block(), "Expected block after else keyword")]);
      }
      return new Node(NodeVariant.If, chain, startTrace.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.While)) {
      const tr = this.prev().trace;
      return new Node(NodeVariant.While, [this.condition(), this.block(), false], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Do)) {
      const tr = this.prev().trace;
      const blk = this.block();
      this.assert(this.consumeValue(TokenVariant.Keyword, Keyword.While), "while expected after do block");
      return new Node(NodeVariant.While, [this.condition(), blk, true], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.For)) {
      const tr = this.prev().trace;
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() expected");
      const v = this.assert(this.consume(TokenVariant.Ident), "Variable expected for numeric index");
      this.assert(this.consumeValue(TokenVariant.Operator, Operator.Ass), "Assignment operator (=) expected");
      const start = this.expr();
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.Comma), "Comma (,) expected");
      const stop = this.expr();
      const step = this.consumeValue(TokenVariant.Grammar, Grammar.Comma) ? this.expr() : null;
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Right parenthesis ()) expected");
      return new Node(NodeVariant.For, [v, start, stop, step, this.block()], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Foreach)) {
      const tr = this.prev().trace;
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() missing after foreach statement");
      const key = this.assert(this.consume(TokenVariant.Ident), "Variable expected to hold the key");
      let keyType = null;
      if (this.consumeValue(TokenVariant.Operator, Operator.Col)) {
        keyType = this.assert(this.typeToken(), "Type expected after colon");
      }
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.Comma), "Comma (,) expected after key variable");
      const value = this.assert(this.consume(TokenVariant.Ident), "Variable expected to hold the value");
      this.assert(this.consumeValue(TokenVariant.Operator, Operator.Col), "Colon (:) expected to separate type from variable");
      const valueType = this.assert(this.typeToken(), "Type expected after colon");
      this.assert(this.consumeValue(TokenVariant.Operator, Operator.Ass), "Equals sign (=) expected after value type to specify table");
      const table = this.expr();
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Missing right parenthesis after foreach statement");
      return new Node(NodeVariant.Foreach, [key, keyType, value, valueType, table, this.block()], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Switch)) {
      const tr = this.prev().trace;
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() expected before switch condition");
      const cond = this.expr();
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Right parenthesis ()) expected before switch condition");
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LCurly), "Left curly bracket ({) expected after switch condition");

      const cases = [];
      let defaultBlock = null;

      if (!this.eof() && !(this.at()?.variant === TokenVariant.Grammar && this.at()?.value === Grammar.RCurly)) {
          this.assert(
            this.at()?.variant === TokenVariant.Keyword &&
              (this.at()?.value === Keyword.Case || this.at()?.value === Keyword.Default),
            "Expected case or default in switch block"
          );

          while (!this.eof()) {
            const caseTok = this.consumeValue(TokenVariant.Keyword, Keyword.Case);
            let caseExpr = null;
            if (caseTok) {
              caseExpr = this.expr();
              this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.Comma), "Comma (,) expected after case condition");
            }

            const defaultTok = this.consumeValue(TokenVariant.Keyword, Keyword.Default);
            if (defaultTok) {
              this.assert(!defaultBlock, "Only one default case (default:) may exist.");
              this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.Comma), "Comma (,) expected after default case");
            } else if (!caseTok) {
              break;
            }

            this.assert(!this.eof(), "Case block is missing after case declaration.");

            const body = [];
            while (!this.eof()) {
              const cur = this.at();
              if (
                cur?.variant === TokenVariant.Grammar && cur.value === Grammar.RCurly ||
                cur?.variant === TokenVariant.Keyword && (cur.value === Keyword.Case || cur.value === Keyword.Default)
              ) {
                break;
              }
              if (this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
                this.error("Statement separator (,) must not appear multiple times");
              }

              const beforeIdx = this.index;
              const stmt = this.stmt() || this.expr();
              body.push(stmt);

              if (!this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
                if (this.eof()) break;
                const next = this.at();
                if (next?.variant === TokenVariant.Grammar && next.value === Grammar.RCurly) break;
                if (next?.variant === TokenVariant.Keyword && (next.value === Keyword.Case || next.value === Keyword.Default)) break;
                this.assert(next?.whitespaced, "Statements must be separated by comma (,) or whitespace", stmt.trace);
              }
              if (this.index === beforeIdx) {
                this.error("Parser made no progress inside switch case", this.at()?.trace);
              }
            }

            const anchor = (defaultTok || caseTok).trace;
            const blockTrace = body.length > 0
              ? anchor.stitch(body[0].trace).stitch(body[body.length - 1].trace)
              : anchor;
            const blockNode = new Node(NodeVariant.Block, body, blockTrace);

            if (defaultTok) {
              defaultBlock = blockNode;
            } else {
              cases.push([caseExpr, blockNode]);
            }
          }
        }

      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RCurly), "Right curly bracket (}) missing, to close switch block");
      return new Node(NodeVariant.Switch, [cond, cases, defaultBlock], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Break)) return new Node(NodeVariant.Break, null, this.prev().trace);
    if (this.consumeValue(TokenVariant.Keyword, Keyword.Continue)) return new Node(NodeVariant.Continue, null, this.prev().trace);

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Return)) {
      const tr = this.prev().trace;
      if (this.consumeValue(TokenVariant.LowerIdent, "void")) {
        return new Node(NodeVariant.Return, null, tr.stitch(this.prev().trace));
      }
      if (this.at()?.variant === TokenVariant.Grammar && this.at().value === Grammar.RCurly) {
        return new Node(NodeVariant.Return, null, tr);
      }
      const expr = this.expr();
      return new Node(NodeVariant.Return, expr, tr.stitch(expr.trace));
    }

    const v = this.consume(TokenVariant.Ident);
    if (v) {
      if (this.consumeTailing(TokenVariant.Operator, Operator.Inc)) return new Node(NodeVariant.Increment, v, v.trace.stitch(this.prev().trace));
      if (this.consumeTailing(TokenVariant.Operator, Operator.Dec)) return new Node(NodeVariant.Decrement, v, v.trace.stitch(this.prev().trace));
      for (const [op, arith] of [
        [Operator.Aadd, Operator.Add], [Operator.Asub, Operator.Sub],
        [Operator.Amul, Operator.Mul], [Operator.Adiv, Operator.Div]
      ]) {
        if (this.consumeValue(TokenVariant.Operator, op)) {
          return new Node(NodeVariant.CompoundArithmetic, [v, arith, this.expr()], v.trace.stitch(this.prev().trace));
        }
      }
      this.index--;
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Const)) {
      const tr = this.prev().trace;
      const name = this.assert(this.consume(TokenVariant.Ident), "Expected variable name after const");
      this.assert(this.consumeValue(TokenVariant.Operator, Operator.Ass), "Expected = after const name");
      return new Node(NodeVariant.Const, [name, this.expr()], tr.stitch(this.prev().trace));
    }

    const isLocal = Boolean(
      this.consumeValue(TokenVariant.Keyword, Keyword.Local) ||
      this.consumeValue(TokenVariant.Keyword, Keyword.Let)
    );
    const firstIdent = this.consume(TokenVariant.Ident);
    if (!firstIdent) {
      this.assert(!isLocal, "Variable name expected after local/let");
    } else {
      const startIdx = this.index;
      const firstIndices = isLocal ? [] : this.indices();
      if (this.consumeValue(TokenVariant.Operator, Operator.Ass)) {
        const assignments = [[firstIdent, firstIndices, firstIdent.trace]];
        while (true) {
          const candIdx = this.index;
          const candVar = this.consume(TokenVariant.Ident);
          if (!candVar) break;
          const candIndices = this.indices();
          if (this.consumeValue(TokenVariant.Operator, Operator.Ass)) {
            assignments.push([candVar, candIndices, candVar.trace]);
          } else {
            this.index = candIdx;
            break;
          }
        }
        const rhs = this.expr();
        return new Node(
          NodeVariant.Assignment,
          [isLocal, assignments, rhs],
          firstIdent.trace.stitch(this.prev().trace)
        );
      }
      this.index = isLocal ? startIdx : startIdx - 1;
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Function)) {
      const tr = this.prev().trace;
      const first = this.assert(this.typeToken(), "Expected return type or name after function");
      if (this.consumeValue(TokenVariant.Operator, Operator.Col)) {
        const name = this.assert(this.consume(TokenVariant.LowerIdent), "Expected method name");
        return new Node(NodeVariant.Function, [null, first, name, this.parameters(), this.block()], tr.stitch(this.prev().trace));
      }
      const second = this.consume(TokenVariant.LowerIdent);
      if (second && this.consumeValue(TokenVariant.Operator, Operator.Col)) {
        const name = this.assert(this.consume(TokenVariant.LowerIdent), "Expected method name");
        return new Node(NodeVariant.Function, [first, second, name, this.parameters(), this.block()], tr.stitch(this.prev().trace));
      }
      if (second) {
        return new Node(NodeVariant.Function, [first, null, second, this.parameters(), this.block()], tr.stitch(this.prev().trace));
      }
      this.assert(
        first.value !== "function",
        'Identifier expected. "function" is a reserved keyword that cannot be used here',
        tr
      );
      return new Node(NodeVariant.Function, [null, null, first, this.parameters(), this.block()], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword["#Include"])) {
      const tr = this.prev().trace;
      const path = this.assert(this.consume(TokenVariant.String), "Expected string after #include");
      this.includeFiles.push(path.value);
      return new Node(NodeVariant.Include, path.value, tr.stitch(path.trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Event)) {
      const tr = this.prev().trace;
      const name = this.assert(this.consume(TokenVariant.LowerIdent), "Expected event name");
      return new Node(NodeVariant.Event, [name, this.parameters(), this.block()], tr.stitch(this.prev().trace));
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Try)) {
      const tr = this.prev().trace;
      const tryBlock = this.block();
      this.assert(this.consumeValue(TokenVariant.Keyword, Keyword.Catch), "Try block must be followed by catch statement");
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() expected after catch keyword");
      const errIdent = this.assert(this.consume(TokenVariant.Ident), "Variable expected after left parenthesis (() in catch statement");
      let errType = null;
      if (this.consumeValue(TokenVariant.Operator, Operator.Col)) {
        errType = this.assert(this.typeToken(), "Expected type name after : for error value");
      }
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Right parenthesis ()) missing, to close catch statement");
      const catchBlock = this.block();
      return new Node(NodeVariant.Try, [tryBlock, errIdent, errType, catchBlock], tr.stitch(this.prev().trace));
    }

    return null;
  }

  expr(ignoreAssign = false) {
    const startIdx = this.index;
    const cached = this.cache.get(startIdx);
    if (cached) {
      this.index = cached.index;
      return cached.node;
    }

    if (this.consume(TokenVariant.Ident)) {
      if (!ignoreAssign && this.consumeValue(TokenVariant.Operator, Operator.Ass)) {
        this.error("Assignment operator (=) must not be part of equation ( Did you mean == ? )");
      }
      if (this.consumeValue(TokenVariant.Operator, Operator.Aadd)) {
        this.error("Additive assignment operator (+=) must not be part of equation");
      } else if (this.consumeValue(TokenVariant.Operator, Operator.Asub)) {
        this.error("Subtractive assignment operator (-=) must not be part of equation");
      } else if (this.consumeValue(TokenVariant.Operator, Operator.Amul)) {
        this.error("Multiplicative assignment operator (*=) must not be part of equation");
      } else if (this.consumeValue(TokenVariant.Operator, Operator.Adiv)) {
        this.error("Divisive assignment operator (/=) must not be part of equation");
      }
      this.index--;
    }

    const cond = this.expr2();
    if (this.consumeValue(TokenVariant.Operator, Operator.Qsm)) {
      const ifTrue = this.expr();
      this.assert(this.consumeValue(TokenVariant.Operator, Operator.Col), "Conditional operator (:) expected");
      const ifFalse = this.expr();
      return this.cacheNode(startIdx, new Node(NodeVariant.ExprTernary, [cond, ifTrue, ifFalse], cond.trace.stitch(ifFalse.trace)));
    }
    if (this.consumeValue(TokenVariant.Operator, Operator.Def)) {
      const rhs = this.expr();
      return this.cacheNode(startIdx, new Node(NodeVariant.ExprDefault, [cond, rhs], cond.trace.stitch(rhs.trace)));
    }
    return this.cacheNode(startIdx, cond);
  }

  recurseLeft(fn, variant, ops) {
    let lhs = fn.call(this);
    while (true) {
      let matched = false;
      for (const op of ops) {
        if (this.consumeValue(TokenVariant.Operator, op)) {
          const rhs = fn.call(this);
          lhs = new Node(variant, [lhs, op, rhs], lhs.trace.stitch(rhs.trace));
          matched = true;
          break;
        }
      }
      if (!matched) break;
    }
    return lhs;
  }

  expr2() { return this.recurseLeft(this.expr3, NodeVariant.ExprLogicalOp, [Operator.Or]); }
  expr3() { return this.recurseLeft(this.expr4, NodeVariant.ExprLogicalOp, [Operator.And]); }
  expr4() { return this.recurseLeft(this.expr5, NodeVariant.ExprBinaryOp, [Operator.Bor]); }
  expr5() { return this.recurseLeft(this.expr6, NodeVariant.ExprBinaryOp, [Operator.Band]); }
  expr6() { return this.recurseLeft(this.expr7, NodeVariant.ExprBinaryOp, [Operator.Bxor]); }
  expr7() { return this.recurseLeft(this.expr8, NodeVariant.ExprEquals, [Operator.Eq, Operator.Neq]); }
  expr8() { return this.recurseLeft(this.expr9, NodeVariant.ExprComparison, [Operator.Gth, Operator.Lth, Operator.Geq, Operator.Leq]); }
  expr9() { return this.recurseLeft(this.expr10, NodeVariant.ExprBitShift, [Operator.Bshr, Operator.Bshl]); }
  expr10() { return this.recurseLeft(this.expr11, NodeVariant.ExprArithmetic, [Operator.Add, Operator.Sub]); }
  expr11() { return this.recurseLeft(this.expr12, NodeVariant.ExprArithmetic, [Operator.Mul, Operator.Div, Operator.Mod]); }
  expr12() { return this.recurseLeft(this.expr13, NodeVariant.ExprArithmetic, [Operator.Exp]); }

  expr13() {
    if (this.consumeLeading(TokenVariant.Operator, Operator.Add)) return this.expr14();
    if (this.consumeLeading(TokenVariant.Operator, Operator.Sub)) {
      const tr = this.prev().trace;
      const exp = this.expr14();
      return new Node(NodeVariant.ExprUnaryOp, [Operator.Sub, exp], tr.stitch(exp.trace));
    }
    if (this.consumeLeading(TokenVariant.Operator, Operator.Not)) {
      const tr = this.prev().trace;
      const exp = this.expr13();
      return new Node(NodeVariant.ExprUnaryOp, [Operator.Not, exp], tr.stitch(exp.trace));
    }
    return this.expr14();
  }

  argumentsList() {
    const lp = this.assert(this.consumeTailing(TokenVariant.Grammar, Grammar.LParen), "Left parenthesis (() expected");
    const args = [];
    if (this.consumeValue(TokenVariant.Grammar, Grammar.RParen)) return args;
    do {
      args.push(this.expr());
    } while (this.consumeValue(TokenVariant.Grammar, Grammar.Comma));
    this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Right parenthesis ()) missing", lp.trace);
    return args;
  }

  argumentsKV() {
    const before = this.index;
    if (!this.consumeTailing(TokenVariant.Grammar, Grammar.LParen)) {
      this.index = before;
      return null;
    }
    if (this.consumeValue(TokenVariant.Grammar, Grammar.RParen)) return [];
    const first = this.expr(true);
    if (!this.consumeValue(TokenVariant.Operator, Operator.Ass)) {
      this.index = before;
      return null;
    }
    const pairs = [[first, this.expr()]];
    while (this.consumeValue(TokenVariant.Grammar, Grammar.Comma)) {
      const k = this.expr();
      this.assert(this.consumeValue(TokenVariant.Operator, Operator.Ass), "Expected = in key-value pair");
      pairs.push([k, this.expr()]);
    }
    this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Expected )");
    return pairs;
  }

  expr14() {
    let expr = this.expr15();
    while (true) {
      if (this.consumeTailing(TokenVariant.Operator, Operator.Col)) {
        const fn = this.assert(this.consumeTailing(TokenVariant.LowerIdent), "Expected method name after :");
        expr = new Node(NodeVariant.ExprMethodCall, [expr, fn, this.argumentsList()], expr.trace.stitch(this.prev().trace));
      } else {
        const idx = this.indices();
        if (idx.length > 0) {
          expr = new Node(NodeVariant.ExprIndex, [expr, idx], expr.trace.stitch(this.prev().trace));
        } else if (this.consumeTailing(TokenVariant.Grammar, Grammar.LParen)) {
          this.index--;
          const args = this.argumentsList();
          let typ = null;
          if (this.consumeValue(TokenVariant.Grammar, Grammar.LSquare)) {
            typ = this.assert(this.typeToken(), "Expected return type in [type]");
            this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RSquare), "Expected ]");
          }
          return new Node(NodeVariant.ExprDynCall, [expr, args, typ], expr.trace.stitch(this.prev().trace));
        } else {
          break;
        }
      }
    }
    return expr;
  }

  expr15() {
    if (this.consumeValue(TokenVariant.Grammar, Grammar.LParen)) {
      const e = this.expr();
      this.assert(this.consumeValue(TokenVariant.Grammar, Grammar.RParen), "Right parenthesis ()) missing");
      return e;
    }

    if (this.consumeValue(TokenVariant.Keyword, Keyword.Function)) {
      const tr = this.prev().trace;
      const params = this.parameters();
      const blk = this.block();
      return new Node(NodeVariant.ExprFunction, [params, blk], tr.stitch(this.prev().trace));
    }

    const fn = this.consume(TokenVariant.LowerIdent);
    if (fn) {
      if (fn.value === "array") {
        return new Node(NodeVariant.ExprArray, this.argumentsKV() || this.argumentsList(), fn.trace.stitch(this.prev().trace));
      }
      if (fn.value === "table") {
        return new Node(NodeVariant.ExprTable, this.argumentsKV() || this.argumentsList(), fn.trace.stitch(this.prev().trace));
      }
      return new Node(NodeVariant.ExprCall, [fn, this.argumentsList()], fn.trace.stitch(this.prev().trace));
    }

    const bool = this.consume(TokenVariant.Boolean);
    if (bool) return new Node(NodeVariant.ExprLiteral, ["n", bool.value ? 1 : 0], bool.trace);

    const num =
      this.consume(TokenVariant.Decimal) ||
      this.consume(TokenVariant.Hexadecimal) ||
      this.consume(TokenVariant.Binary);
    if (num) return new Node(NodeVariant.ExprLiteral, ["n", num.value], num.trace);

    const advNum = this.consume(TokenVariant.Complex) || this.consume(TokenVariant.Quat);
    if (advNum) {
      const m = String(advNum.value).match(/^([-+eE0-9.]*)(.*)$/);
      const val = m ? Number(m[1]) : NaN;
      this.assert(Number.isFinite(val), "Malformed numeric literal", advNum.trace);
      const suffix = m ? m[2] : "";
      if (suffix === "") return new Node(NodeVariant.ExprLiteral, ["n", val], advNum.trace);
      if (suffix === "i") return new Node(NodeVariant.ExprLiteral, ["c", [0, val]], advNum.trace);
      if (suffix === "j") return new Node(NodeVariant.ExprLiteral, ["q", [0, 0, val, 0]], advNum.trace);
      if (suffix === "k") return new Node(NodeVariant.ExprLiteral, ["q", [0, 0, 0, val]], advNum.trace);
      this.error(`Unrecognized numeric suffix ${suffix}`, advNum.trace);
    }

    const str = this.consume(TokenVariant.String);
    if (str) return new Node(NodeVariant.ExprLiteral, ["s", str.value], str.trace);

    for (const op of [Operator.Trg, Operator.Dlt, Operator.Imp]) {
      const tok = this.consumeValue(TokenVariant.Operator, op);
      if (tok) {
        const id = this.assert(this.consumeTailing(TokenVariant.Ident), "Expected variable after wire operator");
        if (op === Operator.Dlt) this.deltaVars[id.value] = true;
        return new Node(NodeVariant.ExprUnaryWire, [op, id], tok.trace.stitch(id.trace));
      }
    }

    const ident = this.consume(TokenVariant.Ident);
    if (ident) return new Node(NodeVariant.ExprIdent, ident, ident.trace);

    const constant = this.consume(TokenVariant.Constant);
    if (constant) return new Node(NodeVariant.ExprConstant, constant, constant.trace);

    if (this.consumeValue(TokenVariant.Operator, Operator.Gth)) {
      this.error("Greater than operator (>) must be preceded by an expression");
    }
    if (this.consumeValue(TokenVariant.Operator, Operator.Lth)) {
      this.error("Less than operator (<) must be preceded by an expression");
    }

    const cur = this.at();
    this.error(`Unexpected token found (${cur ? cur.display() : "EOF"})`, cur?.trace);
  }
}