import type { SourceLocation, TokenRecord } from "../../common/types/index.ts";

export type TokenKind =
  | "KEYWORD"
  | "IDENT"
  | "NUMBER"
  | "UNIT_LITERAL"
  | "OPERATOR"
  | "PUNCT"
  | "EOF";

export interface Token extends TokenRecord {
  kind: TokenKind;
}

const KEYWORDS = new Set([
  "input",
  "output",
  "wire",
  "reg",
  "const",
  "bit",
  "memory",
  "function",
  "return",
  "module",
  "gate",
  "buffer",
  "generate",
  "in",
  "always",
  "on",
  "posedge",
  "negedge",
  "if",
  "else",
  "switch",
  "case",
  "default",
  "capacitor",
  "timing",
  "power",
  "physical",
  "replicate",
  "true",
  "false",
  "NAND",
  "NOR",
]);

const MULTI_OPS = ["<->", "~^", "->", "<=", ">=", "==", "!=", "<<", ">>", ".."];
const SINGLE_OPS = new Set(["!", "&", "|", "^", "+", "-", "*", "/", "%", "<", ">", "="]);
const PUNCTS = new Set(["(", ")", "{", "}", "[", "]", ";", ":", ",", ".", "@"]);

export class LexerError extends Error {
  constructor(message: string, public location: SourceLocation) {
    super(`${message} (line ${location.line}, col ${location.column})`);
  }
}

export function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = (count = 1) => {
    for (let k = 0; k < count; k++) {
      if (source[i] === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };

  while (i < source.length) {
    const ch = source[i];

    // Whitespace
    if (/\s/.test(ch)) {
      advance();
      continue;
    }

    // Single-line comment
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") advance();
      continue;
    }

    // Multi-line comment
    if (ch === "/" && source[i + 1] === "*") {
      const startLoc: SourceLocation = { line, column: col };
      advance(2);
      while (i < source.length && !(source[i] === "*" && source[i + 1] === "/")) {
        advance();
      }
      if (i >= source.length) {
        throw new LexerError("Unterminated multi-line comment", startLoc);
      }
      advance(2);
      continue;
    }

    const startLine = line;
    const startCol = col;

    // Multi-character operators (check longest first)
    const matchedMulti = MULTI_OPS.find((op) => source.startsWith(op, i));
    if (matchedMulti) {
      advance(matchedMulti.length);
      tokens.push({
        kind: matchedMulti === ".." ? "PUNCT" : "OPERATOR",
        value: matchedMulti,
        location: { line: startLine, column: startCol, endLine: line, endColumn: col },
      });
      continue;
    }

    // Numbers & unit literals (e.g. 5fF, 2ns, 1.0V, 100um2, 0b1010, 0xFF)
    if (/[0-9]/.test(ch)) {
      let raw = "";
      if (ch === "0" && (source[i + 1] === "b" || source[i + 1] === "x" || source[i + 1] === "B" || source[i + 1] === "X")) {
        raw += source.slice(i, i + 2);
        advance(2);
        while (i < source.length && /[0-9a-fA-F_]/.test(source[i])) {
          raw += source[i];
          advance();
        }
        tokens.push({
          kind: "NUMBER",
          value: raw,
          location: { line: startLine, column: startCol, endLine: line, endColumn: col },
        });
        continue;
      }

      while (i < source.length && /[0-9.]/.test(source[i])) {
        if (source[i] === "." && source[i + 1] === ".") break; // range 0..8
        raw += source[i];
        advance();
      }

      // Optional physical unit suffix
      let unit = "";
      while (i < source.length && /[a-zA-Z0-9]/.test(source[i])) {
        unit += source[i];
        advance();
      }

      tokens.push({
        kind: unit.length > 0 ? "UNIT_LITERAL" : "NUMBER",
        value: raw + unit,
        location: { line: startLine, column: startCol, endLine: line, endColumn: col },
      });
      continue;
    }

    // Identifiers and keywords (note: X and Z are logic literals handled in parser as identifiers/constants)
    if (/[a-zA-Z_]/.test(ch)) {
      let ident = "";
      while (i < source.length && /[a-zA-Z0-9_]/.test(source[i])) {
        ident += source[i];
        advance();
      }
      const kind: TokenKind = KEYWORDS.has(ident) ? "KEYWORD" : "IDENT";
      tokens.push({
        kind,
        value: ident,
        location: { line: startLine, column: startCol, endLine: line, endColumn: col },
      });
      continue;
    }

    // Single-character operators
    if (SINGLE_OPS.has(ch)) {
      advance();
      tokens.push({
        kind: "OPERATOR",
        value: ch,
        location: { line: startLine, column: startCol, endLine: line, endColumn: col },
      });
      continue;
    }

    // Punctuation
    if (PUNCTS.has(ch)) {
      advance();
      tokens.push({
        kind: "PUNCT",
        value: ch,
        location: { line: startLine, column: startCol, endLine: line, endColumn: col },
      });
      continue;
    }

    throw new LexerError(`Unexpected character '${ch}'`, { line: startLine, column: startCol });
  }

  tokens.push({
    kind: "EOF",
    value: "",
    location: { line, column: col },
  });
  return tokens;
}
