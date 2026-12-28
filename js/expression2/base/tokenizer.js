export const TokenVariant = Object.freeze({
  Whitespace: 1,
  Hexadecimal: 2,
  Binary: 3,
  Decimal: 4,
  Quat: 5,
  Complex: 6,
  String: 7,
  Boolean: 8,
  Grammar: 9,
  Operator: 10,
  Keyword: 11,
  LowerIdent: 12,
  Ident: 13,
  Discard: 14,
  Constant: 15
});

export const VariantLookup = Object.freeze(
  Object.fromEntries(Object.entries(TokenVariant).map(([k, v]) => [v, k]))
);

export const Keyword = Object.freeze({
  If: 1, Elseif: 2, Else: 3, While: 4, For: 5, Foreach: 6,
  Break: 7, Continue: 8, Return: 9, Const: 10, Local: 11, Let: 12,
  Switch: 13, Case: 14, Default: 15, Function: 16, Try: 17, Catch: 18,
  Do: 19, Event: 20, "#Include": 21
});

export const KeywordNames = Object.freeze(
  Object.fromEntries(Object.entries(Keyword).map(([k, v]) => [v, k]))
);

export const Grammar = Object.freeze({
  LParen: 1, RParen: 2, LSquare: 3, RSquare: 4,
  LCurly: 5, RCurly: 6, Comma: 7
});

export const GrammarNames = Object.freeze(
  Object.fromEntries(Object.entries(Grammar).map(([k, v]) => [v, k]))
);

export const Operator = Object.freeze({
  Ass: 1, Aadd: 2, Asub: 3, Amul: 4, Adiv: 5,
  Add: 6, Sub: 7, Mul: 8, Div: 9, Mod: 10, Exp: 11,
  Eq: 12, Neq: 13, Gth: 14, Lth: 15, Geq: 16, Leq: 17,
  And: 18, Or: 19, Xor: 20, Band: 21, Bor: 22, Bxor: 23,
  Bshl: 24, Bshr: 25, Not: 26, Col: 27, Spread: 28,
  Inc: 29, Dec: 30, Qsm: 31, Def: 32, Trg: 33, Dlt: 34, Imp: 35
});

export const OperatorNames = Object.freeze(
  Object.fromEntries(Object.entries(Operator).map(([k, v]) => [v, k]))
);

export const KeywordLookup = Object.freeze({
  if: Keyword.If, elseif: Keyword.Elseif, else: Keyword.Else,
  while: Keyword.While, for: Keyword.For, foreach: Keyword.Foreach,
  break: Keyword.Break, continue: Keyword.Continue, return: Keyword.Return,
  const: Keyword.Const, local: Keyword.Local, let: Keyword.Let,
  switch: Keyword.Switch, case: Keyword.Case, default: Keyword.Default,
  function: Keyword.Function, try: Keyword.Try, catch: Keyword.Catch,
  do: Keyword.Do, event: Keyword.Event, "#include": Keyword["#Include"]
});

export const GrammarLookup = Object.freeze({
  "(": Grammar.LParen, ")": Grammar.RParen,
  "[": Grammar.LSquare, "]": Grammar.RSquare,
  "{": Grammar.LCurly, "}": Grammar.RCurly,
  ",": Grammar.Comma
});

// [op, nextMap] — counterpart of optable in the original
const optable = (() => {
  const root = Object.create(null);
  const add = (str, op) => {
    let cur = root;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (!cur[ch]) cur[ch] = [null, null];
      if (i === str.length - 1) {
        cur[ch][0] = op;
      } else {
        if (!cur[ch][1]) cur[ch][1] = Object.create(null);
        cur = cur[ch][1];
      }
    }
  };
  add("=", Operator.Ass);
  add("+=", Operator.Aadd); add("-=", Operator.Asub); add("*=", Operator.Amul); add("/=", Operator.Adiv);
  add("+", Operator.Add); add("-", Operator.Sub); add("*", Operator.Mul); add("/", Operator.Div);
  add("%", Operator.Mod); add("^", Operator.Exp);
  add("==", Operator.Eq); add("!=", Operator.Neq);
  add(">", Operator.Gth); add("<", Operator.Lth); add(">=", Operator.Geq); add("<=", Operator.Leq);
  add("&&", Operator.Band); add("||", Operator.Bor); add("^^", Operator.Bxor);
  add("&", Operator.And); add("|", Operator.Or);
  add("<<", Operator.Bshl); add(">>", Operator.Bshr);
  add("!", Operator.Not); add(":", Operator.Col); add("...", Operator.Spread);
  add("++", Operator.Inc); add("--", Operator.Dec);
  add("?", Operator.Qsm); add("?:", Operator.Def);
  add("~", Operator.Trg); add("$", Operator.Dlt); add("->", Operator.Imp);
  return root;
})();

const escapes = Object.freeze({
  "\\": "\\", '"': '"', a: "\x07", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v", "0": "\0"
});

function consumeBalancedBraces(str, startPos) {
  if (str[startPos] !== "{") return null;
  let depth = 0;
  for (let i = startPos; i < str.length; i++) {
    if (str[i] === "{") depth++;
    else if (str[i] === "}") {
      depth--;
      if (depth === 0) return str.slice(startPos, i + 1);
    }
  }
  return null;
}

export class Trace {
  constructor(startLine, startCol, endLine, endCol) {
    this.startLine = startLine;
    this.startCol = startCol;
    this.endLine = endLine;
    this.endCol = endCol;
  }
  stitch(other) {
    return other ? new Trace(this.startLine, this.startCol, other.endLine, other.endCol) : this;
  }
  toString() {
    return `${this.startLine}:${this.startCol}-${this.endLine}:${this.endCol}`;
  }
}

export class Token {
  constructor(variant, value, trace = null, whitespaced = false) {
    this.variant = variant;
    this.value = value;
    this.trace = trace;
    this.whitespaced = whitespaced;
  }
  debug() {
    if (this.variant === TokenVariant.Operator) return `Token { variant = Operator, value = ${OperatorNames[this.value]}, trace = ${this.trace} }`;
    if (this.variant === TokenVariant.Keyword) return `Token { variant = Keyword, value = ${KeywordNames[this.value]}, trace = ${this.trace} }`;
    if (this.variant === TokenVariant.Grammar) return `Token { variant = Grammar, value = ${GrammarNames[this.value]}, trace = ${this.trace} }`;
    return `Token { variant = ${VariantLookup[this.variant]}, value = ${this.value}, trace = ${this.trace} }`;
  }
  display() {
    if (this.variant === TokenVariant.Operator) return OperatorNames[this.value] || "unknown?!";
    if (this.variant === TokenVariant.Keyword) return KeywordNames[this.value] || "unknown?!";
    if (this.variant === TokenVariant.Grammar) return GrammarNames[this.value] || "unknown?!";
    return VariantLookup[this.variant] || "unknown?!";
  }
}

const isDigit = (char) => char >= "0" && char <= "9";

export class Tokenizer {
  constructor() {
    this.pos = 0;
    this.col = 1;
    this.line = 1;
    this.code = "";
    this.warnings = [];
    this.errors = [];
    this._getTrace = null;
  }

  static Execute(code) {
    const inst = new Tokenizer();
    const tokens = inst.Process(code);
    const ok = inst.errors.length === 0;
    return [ok, ok ? tokens : inst.errors, inst];
  }

  GetTrace() {
    return this._getTrace ? this._getTrace() : new Trace(this.line, this.col, this.line, this.col);
  }

  Error(message, trace = null, quickFix = null) {
    this.errors.push({ message, trace: trace || this.GetTrace(), quickFix });
  }

  Warning(message, trace = null, quickFix = null) {
    this.warnings.push({ message, trace: trace || this.GetTrace(), quickFix });
  }

  At() { return this.code[this.pos] ?? ""; }
  Prev() { return this.code[this.pos - 1] ?? ""; }
  PeekChar() { return this.code[this.pos + 1] ?? ""; }

  SkipChar() {
    this.pos += 1;
    this.col += 1;
  }

  NextChar() {
    this.pos += 1;
    this.col += 1;
    return this.At();
  }

  ConsumePattern(re) {
    const m = this.code.slice(this.pos).match(re);
    if (!m) return null;
    this.pos += m[0].length;
    this.col += m[0].length;
    return m[0];
  }

  ConsumePatternMulti(re) {
    const m = this.code.slice(this.pos).match(re);
    if (!m) return null;
    const match = m[0];
    const newlines = (match.match(/\n/g) || []).length;
    this.pos += match.length;
    if (newlines !== 0) {
      this.col = match.length - match.lastIndexOf("\n");
      this.line += newlines;
    } else {
      this.col += match.length;
    }
    return match;
  }

  /** A number, the next character is a digit. */
  NextNumber() {
    if (this.ConsumePattern(/^0x/)) {
      const nums = this.ConsumePattern(/^[0-9a-fA-F]+/);
      if (nums) {
        const val = parseInt(nums, 16);
        if (!Number.isNaN(val)) return new Token(TokenVariant.Hexadecimal, val);
      }
      this.Error("Malformed hexadecimal number");
      return false;
    }

    if (this.ConsumePattern(/^0b/)) {
      const nums = this.ConsumePattern(/^[01]+/);
      if (nums) return new Token(TokenVariant.Binary, parseInt(nums, 2));
      if (this.ConsumePattern(/^\w+/)) this.Error("Malformed binary number");
      else this.Error("No valid digits found for number");
      return false;
    }

    let match = this.ConsumePattern(/^[0-9]+\.?[0-9]*[eE][+-]?[0-9]+/);
    if (match) {
      const val = Number(match);
      if (!Number.isNaN(val)) return new Token(TokenVariant.Decimal, val);
      this.Error("Malformed decimal number");
      return false;
    }

    match = this.ConsumePattern(/^[0-9]+\.?[0-9]*[jk]/);
    if (match) {
      if (this.ConsumePattern(/^[a-zA-Z_]/)) this.Error("Malformed quaternion literal");
      return new Token(TokenVariant.Quat, match);
    }

    match = this.ConsumePattern(/^[0-9]+\.?[0-9]*i/);
    if (match) {
      if (this.ConsumePattern(/^[a-zA-Z_]/)) this.Error("Malformed complex number literal");
      return new Token(TokenVariant.Complex, match);
    }

    const val = Number(this.ConsumePattern(/^[0-9]+\.?[0-9]*/));
    if (!Number.isNaN(val)) return new Token(TokenVariant.Decimal, val);
    this.Error("Malformed decimal number");
    return false;
  }

  Next() {
    // The patterns are slow, so only those are tried that can begin with the next character
    const first = this.At();
    if (first <= " " || first > "~") {
      const space = this.ConsumePatternMulti(/^\s+/);
      if (space) return new Token(TokenVariant.Whitespace, space);
    }

    if (isDigit(first)) return this.NextNumber();

    if ((first >= "a" && first <= "z") || first === "#") {
      const match = this.ConsumePattern(/^[a-z#][a-zA-Z0-9_]*/);
      if (Object.prototype.hasOwnProperty.call(KeywordLookup, match)) {
        return new Token(TokenVariant.Keyword, KeywordLookup[match]);
      }
      if (match === "true") return new Token(TokenVariant.Boolean, true);
      if (match === "false") return new Token(TokenVariant.Boolean, false);
      if (match[0] !== "#") return new Token(TokenVariant.LowerIdent, match);
      return null;
    }

    if (first >= "A" && first <= "Z") {
      return new Token(TokenVariant.Ident, this.ConsumePattern(/^[A-Z][a-zA-Z0-9_]*/));
    }

    if (first === "_") {
      const match = this.ConsumePattern(/^_[A-Z0-9_]+/);
      if (match) return new Token(TokenVariant.Constant, match);
      this.SkipChar();
      return new Token(TokenVariant.Ident, "_");
    }

    if (first === '"') {
      this.SkipChar();
      const buffer = [];
      while (true) {
        const m = this.ConsumePatternMulti(/^[^"\\]*["\\]/);
        const sline = this.line;
        const scol = this.col;
        if (!m) {
          this.ConsumePatternMulti(/^[^\n]*/);
          this.Error('Missing " to end string');
          return false;
        }
        buffer.push(m.slice(0, -1));
        if (m.endsWith('"')) break;

        const ch = this.At();
        let esc = "";
        let err = null;

        if (Object.prototype.hasOwnProperty.call(escapes, ch)) {
          this.SkipChar();
          esc = escapes[ch];
        } else if (ch === "u") {
          this.SkipChar();
          if (this.At() !== "{") {
            err = "Unicode escape must begin with {";
          } else {
            const raw = consumeBalancedBraces(this.code, this.pos);
            if (!raw) {
              err = "Unicode escape must end with }";
            } else {
              this.pos += raw.length;
              this.col += raw.length;
              const hex = raw.slice(1, -1);
              if (hex.length === 0) err = "Unicode escape cannot be empty";
              else if (hex.length > 6) err = "Unicode escape can only contain up to 6 characters";
              else if (!/^[0-9a-fA-F]+$/.test(hex)) err = "Unicode escape must contain hexadecimal digits";
              else {
                const num = parseInt(hex, 16);
                if (Number.isNaN(num)) err = "Unicode escape is invalid";
                else if (num < 0) err = "Unicode escape cannot be negative";
                else if (num >= 0x10ffff) err = "Unicode escape cannot be greater than 10ffff";
                else esc = String.fromCodePoint(num);
              }
            }
          }
        } else if (ch === "x") {
          this.SkipChar();
          const hex = this.ConsumePattern(/^[0-9a-fA-F]{2}/);
          if (!hex) err = "Hexadecimal escape expects 2 hex digits";
          else esc = String.fromCharCode(parseInt(hex, 16));
        } else {
          esc = "\\";
          this.Warning(`Invalid escape \\${ch}`, new Trace(sline, scol, this.line, this.col), [
            { at: new Trace(this.line, this.col - 1, this.line, this.col), replace: "" }
          ]);
        }

        if (err) {
          const tr = new Trace(sline, scol, this.line, this.col);
          this.ConsumePatternMulti(/^[^\n]*/);
          this.Error(err, tr);
          return false;
        }
        buffer.push(esc);
      }
      return new Token(TokenVariant.String, buffer.join(""));
    }

    if (Object.prototype.hasOwnProperty.call(GrammarLookup, first)) {
      this.SkipChar();
      return new Token(TokenVariant.Grammar, GrammarLookup[first]);
    }

    let op = optable[first] || null;
    while (op) {
      if (op[1] && op[1][this.PeekChar()]) {
        op = op[1][this.NextChar()];
      } else {
        break;
      }
    }
    this.SkipChar();
    if (op && op[0] !== null) {
      return new Token(TokenVariant.Operator, op[0]);
    }
    return null;
  }

  Process(code) {
    this.pos = 0;
    this.col = 1;
    this.line = 1;
    this.code = String(code).replace(/\r\n?/g, "\n");
    this.warnings = [];
    this.errors = [];

    const length = this.code.length;
    const tokens = [];
    const errBuf = [];

    let line = 1;
    let col = 1;
    let whitespaced = false;

    this._getTrace = () => new Trace(line, col, this.line, this.col);

    while (this.pos < length) {
      const tok = this.Next();
      if (tok === null || tok === undefined) {
        errBuf.push(this.Prev());
      } else if (tok !== false) {
        if (errBuf.length !== 0) {
          this.Error(`Unexpected symbol '${errBuf.join("")}'`, new Trace(line, col, line, col + errBuf.length));
          errBuf.length = 0;
        }
        if (tok.variant === TokenVariant.Whitespace) {
          line = this.line;
          col = this.col;
          whitespaced = true;
        } else {
          tok.trace = new Trace(line, col, this.line, this.col);
          tok.whitespaced = whitespaced;
          line = this.line;
          col = this.col;
          tokens.push(tok);
          whitespaced = false;
        }
      }
    }

    if (errBuf.length !== 0) {
      this.Error(`Unexpected symbol '${errBuf.join("")}'`, new Trace(line, col, line, col + errBuf.length));
    }

    return tokens;
  }
}

export function tokenize(source) {
  const [ok, res, inst] = Tokenizer.Execute(source);
  return { tokens: ok ? res : [], errors: ok ? [] : res, warnings: inst.warnings };
}