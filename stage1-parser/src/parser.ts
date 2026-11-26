import type {
  ArithmeticOperator,
  ASTExpression,
  ASTStatement,
  ASTTarget,
  BooleanOperator,
  CapacitorDeclaration,
  DesignConstraints,
  Diagnostic,
  FunctionDeclaration,
  FunctionParameter,
  MemoryDeclaration,
  ModuleDeclaration,
  ModulePort,
  PrimitiveGateType,
  QASTDocument,
  SignalDeclaration,
  SignalKind,
  SourceLocation,
} from "../../common/types/index.ts";
import {
  createHeader,
  parseAreaToUm2,
  parseCapacitanceToFf,
  parseLengthToUm,
  parsePowerToMw,
  parseTimeToPs,
  parseVoltageToV,
} from "../../common/utilities/units.ts";
import { type Token, tokenize } from "./lexer.ts";

/**
 * Documented Operator Precedence Table (lowest -> highest):
 *  1: <-> (EQUIV)
 *  2: ->  (IMPLIES)
 *  3: |, NOR
 *  4: ^, ~^
 *  5: &, NAND
 *  6: ==, !=
 *  7: <, >, <=, >=
 *  8: <<, >>
 *  9: +, -
 * 10: *, /, %
 * 11: ! (Unary NOT)
 */
const BINARY_PRECEDENCE: Record<
  string,
  { prec: number; op: BooleanOperator | ArithmeticOperator }
> = {
  "<->": { prec: 1, op: "EQUIV" },
  "->": { prec: 2, op: "IMPLIES" },
  "|": { prec: 3, op: "OR" },
  "NOR": { prec: 3, op: "NOR" },
  "^": { prec: 4, op: "XOR" },
  "~^": { prec: 4, op: "XNOR" },
  "&": { prec: 5, op: "AND" },
  "NAND": { prec: 5, op: "NAND" },
  "==": { prec: 6, op: "EQ" },
  "!=": { prec: 6, op: "NEQ" },
  "<": { prec: 7, op: "LT" },
  ">": { prec: 7, op: "GT" },
  "<=": { prec: 7, op: "LTE" },
  ">=": { prec: 7, op: "GTE" },
  "<<": { prec: 8, op: "SHL" },
  ">>": { prec: 8, op: "SHR" },
  "+": { prec: 9, op: "ADD" },
  "-": { prec: 9, op: "SUB" },
  "*": { prec: 10, op: "MUL" },
  "/": { prec: 10, op: "DIV" },
  "%": { prec: 10, op: "MOD" },
};

const VALID_PRIMITIVES = new Set<PrimitiveGateType>([
  "INV",
  "BUF",
  "AND2",
  "AND3",
  "OR2",
  "OR3",
  "NAND2",
  "NAND3",
  "NOR2",
  "NOR3",
  "XOR2",
  "XNOR2",
  "MUX2",
  "DEMUX",
  "DFF",
  "LATCH",
  "TRI_STATE_BUFFER",
]);

export class ParseError extends Error {
  constructor(message: string, public location: SourceLocation) {
    super(`${message} (line ${location.line}, col ${location.column})`);
  }
}

export class Parser {
  private pos = 0;
  private diagnostics: Diagnostic[] = [];

  constructor(private tokens: Token[]) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private advance(): Token {
    const tok = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos++;
    return tok;
  }

  private match(value: string): boolean {
    if (this.peek().value === value) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(value: string, msg?: string): Token {
    const tok = this.peek();
    if (tok.value !== value) {
      throw new ParseError(
        msg ?? `Expected '${value}', found '${tok.value || "EOF"}'`,
        tok.location,
      );
    }
    return this.advance();
  }

  private expectIdent(msg?: string): Token {
    const tok = this.peek();
    if (tok.kind !== "IDENT" && tok.kind !== "KEYWORD") {
      throw new ParseError(
        msg ?? `Expected identifier, found '${tok.value || "EOF"}'`,
        tok.location,
      );
    }
    return this.advance();
  }

  parseProgram(sourceFile?: string): QASTDocument {
    const signals: SignalDeclaration[] = [];
    const memories: MemoryDeclaration[] = [];
    const capacitors: CapacitorDeclaration[] = [];
    const functions: FunctionDeclaration[] = [];
    const modules: ModuleDeclaration[] = [];
    const statements: ASTStatement[] = [];
    const constraints: DesignConstraints = {};

    while (this.peek().kind !== "EOF") {
      const tok = this.peek();
      if (
        tok.value === "input" ||
        tok.value === "output" ||
        tok.value === "wire" ||
        tok.value === "reg" ||
        tok.value === "const"
      ) {
        signals.push(...this.parseSignalDeclarations());
      } else if (tok.value === "memory") {
        memories.push(this.parseMemoryDeclaration());
      } else if (tok.value === "capacitor") {
        capacitors.push(this.parseCapacitorDeclaration());
      } else if (tok.value === "function") {
        functions.push(this.parseFunctionDeclaration());
      } else if (tok.value === "module") {
        modules.push(this.parseModuleDeclaration());
      } else if (tok.value === "timing") {
        constraints.timing = { ...constraints.timing, ...this.parseTimingBlock() };
      } else if (tok.value === "power") {
        constraints.power = { ...constraints.power, ...this.parsePowerBlock() };
      } else if (tok.value === "physical") {
        constraints.physical = { ...constraints.physical, ...this.parsePhysicalBlock() };
      } else {
        statements.push(this.parseStatement());
      }
    }

    this.validateScopes(signals, memories, functions, modules, statements);

    return {
      ...createHeader("QuickBOOL-AST", "stage1-parser", sourceFile),
      signals,
      memories,
      capacitors,
      functions,
      modules,
      statements,
      constraints,
      tokens: this.tokens.filter((t) => t.kind !== "EOF"),
      diagnostics: this.diagnostics,
    };
  }

  private parseTypeWidth(): number {
    this.expect("bit", "Expected 'bit' type");
    if (this.match("[")) {
      const widthTok = this.advance();
      const width = Number(widthTok.value);
      if (!Number.isInteger(width) || width <= 0) {
        throw new ParseError(`Invalid bit width '${widthTok.value}'`, widthTok.location);
      }
      this.expect("]");
      return width;
    }
    return 1;
  }

  private parseSignalDeclarations(): SignalDeclaration[] {
    const kindTok = this.advance();
    const kind = kindTok.value as SignalKind;
    const names: Array<{ name: string; location: SourceLocation }> = [];

    do {
      const id = this.expectIdent("Expected signal name");
      names.push({ name: id.value, location: id.location });
    } while (this.match(","));

    let width = 1;
    if (this.match(":")) {
      width = this.parseTypeWidth();
    }

    let initialValue: ASTExpression | undefined;
    if (this.match("=")) {
      initialValue = this.parseExpression();
    }
    this.expect(";", "Expected ';' after signal declaration");

    return names.map((n) => ({
      name: n.name,
      kind,
      width,
      ...(initialValue ? { initialValue } : {}),
      location: n.location,
    }));
  }

  private parseMemoryDeclaration(): MemoryDeclaration {
    const start = this.expect("memory").location;
    const nameTok = this.expectIdent("Expected memory name");
    this.expect(":");
    const wordWidth = this.parseTypeWidth();
    this.expect("[");
    const depthTok = this.advance();
    const depth = Number(depthTok.value);
    if (!Number.isInteger(depth) || depth <= 0) {
      throw new ParseError(`Invalid memory depth '${depthTok.value}'`, depthTok.location);
    }
    this.expect("]");
    this.expect(";");
    return { name: nameTok.value, wordWidth, depth, location: start };
  }

  private parseCapacitorDeclaration(): CapacitorDeclaration {
    const start = this.expect("capacitor").location;
    const idTok = this.expectIdent("Expected capacitor name");
    this.expect("(");
    let node = "";
    let capacitanceFf = 0;
    while (!this.match(")")) {
      const key = this.expectIdent().value;
      this.expect("=");
      if (key === "node") {
        node = this.expectIdent().value;
      } else if (key === "capacitance") {
        const valTok = this.advance();
        capacitanceFf = parseCapacitanceToFf(valTok.value);
      } else {
        throw new ParseError(`Unknown capacitor property '${key}'`, this.peek().location);
      }
      this.match(",");
    }
    this.expect(";");
    if (!node) {
      throw new ParseError(`Capacitor '${idTok.value}' missing 'node'`, start);
    }
    return { id: idTok.value, node, capacitanceFf, location: start };
  }

  private parseFunctionDeclaration(): FunctionDeclaration {
    const start = this.expect("function").location;
    const nameTok = this.expectIdent("Expected function name");
    this.expect("(");
    const params: FunctionParameter[] = [];
    if (this.peek().value !== ")") {
      do {
        const pName = this.expectIdent("Expected parameter name").value;
        let pWidth = 1;
        if (this.match(":")) pWidth = this.parseTypeWidth();
        params.push({ name: pName, width: pWidth });
      } while (this.match(","));
    }
    this.expect(")");
    let returnWidth = 1;
    if (this.match(":")) returnWidth = this.parseTypeWidth();
    this.expect("{");
    const body: ASTStatement[] = [];
    while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
      body.push(this.parseStatement());
    }
    this.expect("}");
    return { name: nameTok.value, params, returnWidth, body, location: start };
  }

  private parseModuleDeclaration(): ModuleDeclaration {
    const start = this.expect("module").location;
    const nameTok = this.expectIdent("Expected module name");
    this.expect("(");
    const ports: ModulePort[] = [];
    if (this.peek().value !== ")") {
      do {
        const dirTok = this.advance();
        if (dirTok.value !== "input" && dirTok.value !== "output") {
          throw new ParseError(`Expected 'input' or 'output' port direction`, dirTok.location);
        }
        const pName = this.expectIdent("Expected port name").value;
        let width = 1;
        if (this.match(":")) width = this.parseTypeWidth();
        ports.push({ name: pName, direction: dirTok.value, width });
      } while (this.match(","));
    }
    this.expect(")");
    this.expect("{");

    const signals: SignalDeclaration[] = [];
    const memories: MemoryDeclaration[] = [];
    const capacitors: CapacitorDeclaration[] = [];
    const statements: ASTStatement[] = [];

    while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
      const v = this.peek().value;
      if (v === "input" || v === "output" || v === "wire" || v === "reg" || v === "const") {
        signals.push(...this.parseSignalDeclarations());
      } else if (v === "memory") {
        memories.push(this.parseMemoryDeclaration());
      } else if (v === "capacitor") {
        capacitors.push(this.parseCapacitorDeclaration());
      } else {
        statements.push(this.parseStatement());
      }
    }
    this.expect("}");

    return {
      name: nameTok.value,
      ports,
      signals,
      memories,
      capacitors,
      statements,
      location: start,
    };
  }

  private parseKeyValueBlock(): Record<string, Token> {
    this.expect("{");
    const entries: Record<string, Token> = {};
    while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
      const k = this.expectIdent().value;
      this.expect("=");
      const v = this.advance();
      this.expect(";");
      entries[k] = v;
    }
    this.expect("}");
    return entries;
  }

  private parseTimingBlock() {
    this.expect("timing");
    const raw = this.parseKeyValueBlock();
    return {
      ...(raw.clock_period ? { clockPeriodPs: parseTimeToPs(raw.clock_period.value) } : {}),
      ...(raw.input_delay ? { inputDelayPs: parseTimeToPs(raw.input_delay.value) } : {}),
      ...(raw.output_delay ? { outputDelayPs: parseTimeToPs(raw.output_delay.value) } : {}),
      ...(raw.max_delay ? { maxDelayPs: parseTimeToPs(raw.max_delay.value) } : {}),
      ...(raw.min_delay ? { minDelayPs: parseTimeToPs(raw.min_delay.value) } : {}),
      ...(raw.setup_time ? { setupTimePs: parseTimeToPs(raw.setup_time.value) } : {}),
      ...(raw.hold_time ? { holdTimePs: parseTimeToPs(raw.hold_time.value) } : {}),
    };
  }

  private parsePowerBlock() {
    this.expect("power");
    const raw = this.parseKeyValueBlock();
    return {
      ...(raw.max_dynamic_power ? { maxDynamicPowerMw: parsePowerToMw(raw.max_dynamic_power.value) } : {}),
      ...(raw.max_static_power ? { maxStaticPowerMw: parsePowerToMw(raw.max_static_power.value) } : {}),
      ...(raw.supply_voltage ? { supplyVoltageV: parseVoltageToV(raw.supply_voltage.value) } : {}),
    };
  }

  private parsePhysicalBlock() {
    this.expect("physical");
    const raw = this.parseKeyValueBlock();
    return {
      ...(raw.max_area ? { maxAreaUm2: parseAreaToUm2(raw.max_area.value) } : {}),
      ...(raw.max_wire_length ? { maxWireLengthUm: parseLengthToUm(raw.max_wire_length.value) } : {}),
      ...(raw.max_fanout ? { maxFanout: Number(raw.max_fanout.value) } : {}),
      ...(raw.max_transition ? { maxTransitionPs: parseTimeToPs(raw.max_transition.value) } : {}),
      ...(raw.min_spacing ? { minSpacingNm: parseLengthToUm(raw.min_spacing.value) * 1000 } : {}),
    };
  }

  private parseStatement(): ASTStatement {
    const tok = this.peek();

    if (tok.value === "gate" || tok.value === "buffer") {
      return this.parseGateOrBufferInstance();
    }
    if (tok.value === "generate") {
      return this.parseGenerateBlock();
    }
    if (tok.value === "always" || tok.value === "on") {
      return this.parseSequentialBlock();
    }
    if (tok.value === "if") {
      return this.parseIfStatement();
    }
    if (tok.value === "switch") {
      return this.parseSwitchStatement();
    }
    if (tok.value === "return") {
      return this.parseReturnStatement();
    }

    // Module instantiation: MOD_NAME INST_NAME ( .PORT(EXPR), ... );
    if (tok.kind === "IDENT" && this.peek(1).kind === "IDENT" && this.peek(2).value === "(") {
      return this.parseModuleInstance();
    }

    // Assignment: target = expr; or target <= expr;
    return this.parseAssignment();
  }

  private parseGateOrBufferInstance(): ASTStatement {
    const kw = this.advance();
    let gateType: PrimitiveGateType;
    if (kw.value === "buffer") {
      gateType = "BUF";
    } else {
      const gTok = this.expectIdent("Expected gate primitive type");
      if (!VALID_PRIMITIVES.has(gTok.value as PrimitiveGateType)) {
        throw new ParseError(`Unknown gate primitive '${gTok.value}'`, gTok.location);
      }
      gateType = gTok.value as PrimitiveGateType;
    }

    const instTok = this.expectIdent("Expected gate instance name");
    this.expect("(");
    const inputs: ASTExpression[] = [];
    if (this.peek().value !== ")") {
      do {
        inputs.push(this.parseExpression());
      } while (this.match(","));
    }
    this.expect(")");
    this.expect("->");
    const outputs: ASTTarget[] = [];
    do {
      outputs.push(this.parseTarget());
    } while (this.match(","));
    this.expect(";");

    return {
      type: "GateInstance",
      gateType,
      instanceName: instTok.value,
      inputs,
      outputs,
      location: kw.location,
    };
  }

  private parseModuleInstance(): ASTStatement {
    const modTok = this.advance();
    const instTok = this.advance();
    this.expect("(");
    const portConnections: Record<string, ASTExpression> = {};
    if (this.peek().value !== ")") {
      do {
        this.expect(".");
        const portName = this.expectIdent("Expected port name").value;
        this.expect("(");
        const expr = this.parseExpression();
        this.expect(")");
        portConnections[portName] = expr;
      } while (this.match(","));
    }
    this.expect(")");
    this.expect(";");
    return {
      type: "ModuleInstance",
      moduleName: modTok.value,
      instanceName: instTok.value,
      portConnections,
      location: modTok.location,
    };
  }

  private parseGenerateBlock(): ASTStatement {
    const startLoc = this.expect("generate").location;
    const iterator = this.expectIdent("Expected loop variable").value;
    this.expect("in");
    const startVal = Number(this.advance().value);
    this.expect("..");
    const endVal = Number(this.advance().value);
    this.expect("{");

    const signals: SignalDeclaration[] = [];
    const statements: ASTStatement[] = [];
    while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
      const v = this.peek().value;
      if (v === "wire" || v === "reg") {
        // Support `wire X[i];` inside generate
        const kind = this.advance().value as SignalKind;
        const name = this.expectIdent().value;
        let width = 1;
        if (this.match("[")) {
          // Consume index inside generate declaration e.g. wire X[i];
          this.parseExpression();
          this.expect("]");
        } else if (this.match(":")) {
          width = this.parseTypeWidth();
        }
        this.expect(";");
        signals.push({ name, kind, width, location: this.peek().location });
      } else {
        statements.push(this.parseStatement());
      }
    }
    this.expect("}");

    return {
      type: "GenerateBlock",
      iterator,
      start: startVal,
      end: endVal,
      signals,
      statements,
      location: startLoc,
    };
  }

  private parseSequentialBlock(): ASTStatement {
    const startTok = this.advance();
    if (startTok.value === "always") {
      this.expect("@");
      this.expect("(");
    }
    const edgeTok = this.advance();
    if (edgeTok.value !== "posedge" && edgeTok.value !== "negedge") {
      throw new ParseError(`Expected 'posedge' or 'negedge'`, edgeTok.location);
    }
    const clockSignal = this.expectIdent("Expected clock signal").value;
    if (startTok.value === "always") {
      this.expect(")");
    }
    this.expect("{");
    const body: ASTStatement[] = [];
    while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
      body.push(this.parseStatement());
    }
    this.expect("}");
    return {
      type: "SequentialBlock",
      clockSignal,
      edge: edgeTok.value,
      body,
      location: startTok.location,
    };
  }

  private parseBlockOrSingleStatement(): ASTStatement[] {
    if (this.match("{")) {
      const stmts: ASTStatement[] = [];
      while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
        stmts.push(this.parseStatement());
      }
      this.expect("}");
      return stmts;
    }
    return [this.parseStatement()];
  }

  private parseIfStatement(): ASTStatement {
    const start = this.expect("if").location;
    this.expect("(");
    const condition = this.parseExpression();
    this.expect(")");
    const thenBranch = this.parseBlockOrSingleStatement();
    let elseBranch: ASTStatement[] | undefined;
    if (this.match("else")) {
      elseBranch = this.parseBlockOrSingleStatement();
    }
    return { type: "IfStatement", condition, thenBranch, elseBranch, location: start };
  }

  private parseSwitchStatement(): ASTStatement {
    const start = this.expect("switch").location;
    this.expect("(");
    const selector = this.parseExpression();
    this.expect(")");
    this.expect("{");
    const cases: Array<{ match: number | "default"; body: ASTStatement[] }> = [];
    while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
      let matchVal: number | "default";
      if (this.match("case")) {
        matchVal = Number(this.advance().value);
      } else if (this.match("default")) {
        matchVal = "default";
      } else {
        throw new ParseError(`Expected 'case' or 'default'`, this.peek().location);
      }
      this.expect(":");
      const body: ASTStatement[] = [];
      while (
        this.peek().value !== "case" &&
        this.peek().value !== "default" &&
        this.peek().value !== "}" &&
        this.peek().kind !== "EOF"
      ) {
        body.push(this.parseStatement());
      }
      cases.push({ match: matchVal, body });
    }
    this.expect("}");
    return { type: "SwitchStatement", selector, cases, location: start };
  }

  private parseReturnStatement(): ASTStatement {
    const start = this.expect("return").location;
    if (this.match("{")) {
      const fields: Record<string, ASTExpression> = {};
      while (this.peek().value !== "}" && this.peek().kind !== "EOF") {
        const key = this.expectIdent("Expected return field name").value;
        this.expect(":");
        fields[key] = this.parseExpression();
        this.match(",");
      }
      this.expect("}");
      this.match(";");
      return {
        type: "ReturnStatement",
        expression: { type: "StructReturn", fields, location: start },
        location: start,
      };
    }
    const expr = this.parseExpression();
    this.expect(";");
    return { type: "ReturnStatement", expression: expr, location: start };
  }

  private parseTarget(): ASTTarget {
    const nameTok = this.expectIdent("Expected target signal");
    if (this.match("[")) {
      const first = this.parseExpression();
      if (this.match(":")) {
        const second = this.parseExpression();
        this.expect("]");
        if (first.type !== "Literal" || second.type !== "Literal") {
          throw new ParseError("Slice bounds must be constant literals", nameTok.location);
        }
        return {
          type: "SliceTarget",
          name: nameTok.value,
          msb: Number(first.value),
          lsb: Number(second.value),
        };
      }
      this.expect("]");
      return { type: "IndexTarget", name: nameTok.value, index: first };
    }
    return { type: "SignalTarget", name: nameTok.value };
  }

  private parseAssignment(): ASTStatement {
    const start = this.peek().location;
    const target = this.parseTarget();
    let nonBlocking = false;
    if (this.match("<=")) {
      nonBlocking = true;
    } else {
      this.expect("=", "Expected '=' or '<=' in assignment");
    }
    const expression = this.parseExpression();
    this.expect(";", "Expected ';' after assignment");
    return { type: "Assignment", nonBlocking, target, expression, location: start };
  }

  private parseExpression(minPrec = 1): ASTExpression {
    let left = this.parseUnary();

    while (true) {
      const opTok = this.peek();
      const info = BINARY_PRECEDENCE[opTok.value];
      if (!info || info.prec < minPrec) break;

      this.advance();
      const right = this.parseExpression(info.prec + 1);
      left = {
        type: "BinaryExpression",
        operator: info.op,
        left,
        right,
        location: opTok.location,
      };
    }

    return left;
  }

  private parseUnary(): ASTExpression {
    if (this.peek().value === "!") {
      const op = this.advance();
      return {
        type: "UnaryExpression",
        operator: "NOT",
        operand: this.parseUnary(),
        location: op.location,
      };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): ASTExpression {
    const tok = this.peek();

    if (this.match("(")) {
      const expr = this.parseExpression();
      this.expect(")");
      return expr;
    }

    if (tok.value === "true") {
      this.advance();
      return { type: "Literal", value: "1", width: 1, location: tok.location };
    }
    if (tok.value === "false") {
      this.advance();
      return { type: "Literal", value: "0", width: 1, location: tok.location };
    }

    if (tok.kind === "NUMBER") {
      this.advance();
      const num = tok.value.startsWith("0b")
        ? parseInt(tok.value.slice(2).replaceAll("_", ""), 2)
        : tok.value.startsWith("0x")
        ? parseInt(tok.value.slice(2).replaceAll("_", ""), 16)
        : Number(tok.value);
      return {
        type: "Literal",
        value: num === 0 ? "0" : num === 1 ? "1" : num,
        location: tok.location,
      };
    }

    if (tok.value === "replicate") {
      this.advance();
      this.expect("(");
      const val = this.parseExpression();
      this.expect(",");
      const countTok = this.advance();
      const count = Number(countTok.value);
      this.expect(")");
      return { type: "ReplicateExpression", value: val, count, location: tok.location };
    }

    if (tok.kind === "IDENT") {
      this.advance();
      // Function call
      if (this.match("(")) {
        const args: ASTExpression[] = [];
        if (this.peek().value !== ")") {
          do {
            args.push(this.parseExpression());
          } while (this.match(","));
        }
        this.expect(")");
        return { type: "FunctionCall", name: tok.value, args, location: tok.location };
      }

      // Index or slice
      if (this.match("[")) {
        const first = this.parseExpression();
        if (this.match(":")) {
          const second = this.parseExpression();
          this.expect("]");
          if (first.type !== "Literal" || second.type !== "Literal") {
            throw new ParseError("Slice bounds must be constant literals", tok.location);
          }
          return {
            type: "SliceExpression",
            target: tok.value,
            msb: Number(first.value),
            lsb: Number(second.value),
            location: tok.location,
          };
        }
        this.expect("]");
        return {
          type: "IndexExpression",
          target: tok.value,
          index: first,
          location: tok.location,
        };
      }

      return { type: "Identifier", name: tok.value, location: tok.location };
    }

    throw new ParseError(
      `Unexpected token '${tok.value || "EOF"}' in expression`,
      tok.location,
    );
  }

  private validateScopes(
    signals: SignalDeclaration[],
    memories: MemoryDeclaration[],
    functions: FunctionDeclaration[],
    modules: ModuleDeclaration[],
    statements: ASTStatement[],
  ): void {
    const checkDuplicates = (decls: Array<{ name: string; location?: SourceLocation }>) => {
      const seen = new Set<string>();
      for (const d of decls) {
        if (seen.has(d.name)) {
          this.diagnostics.push({
            severity: "error",
            code: "DUPLICATE_SIGNAL",
            message: `Duplicate declaration of '${d.name}'`,
            location: d.location,
          });
        }
        seen.add(d.name);
      }
      return seen;
    };

    const topScope = checkDuplicates([...signals, ...memories]);
    const funcMap = new Map<string, FunctionDeclaration>();
    for (const f of functions) {
      if (funcMap.has(f.name)) {
        this.diagnostics.push({
          severity: "error",
          code: "DUPLICATE_FUNCTION",
          message: `Duplicate function '${f.name}'`,
          location: f.location,
        });
      }
      funcMap.set(f.name, f);
    }

    const checkExpr = (expr: ASTExpression, scope: Set<string>) => {
      switch (expr.type) {
        case "Identifier":
          if (!scope.has(expr.name)) {
            if (expr.name === "X" || expr.name === "Z") {
              const lit = expr as unknown as { type: string; value: string; width: number };
              lit.type = "Literal";
              lit.value = expr.name;
              lit.width = 1;
              delete (lit as { name?: string }).name;
            } else {
              this.diagnostics.push({
                severity: "error",
                code: "UNDEFINED_SIGNAL",
                message: `Undefined signal '${expr.name}'`,
                location: expr.location,
              });
            }
          }
          break;
        case "UnaryExpression":
          checkExpr(expr.operand, scope);
          break;
        case "BinaryExpression":
          checkExpr(expr.left, scope);
          checkExpr(expr.right, scope);
          break;
        case "IndexExpression":
          if (!scope.has(expr.target)) {
            this.diagnostics.push({
              severity: "error",
              code: "UNDEFINED_SIGNAL",
              message: `Undefined signal '${expr.target}'`,
              location: expr.location,
            });
          }
          checkExpr(expr.index, scope);
          break;
        case "SliceExpression":
          if (!scope.has(expr.target)) {
            this.diagnostics.push({
              severity: "error",
              code: "UNDEFINED_SIGNAL",
              message: `Undefined signal '${expr.target}'`,
              location: expr.location,
            });
          }
          break;
        case "FunctionCall": {
          const fn = funcMap.get(expr.name);
          if (!fn) {
            this.diagnostics.push({
              severity: "error",
              code: "UNDEFINED_FUNCTION",
              message: `Undefined function '${expr.name}'`,
              location: expr.location,
            });
          } else if (fn.params.length !== expr.args.length) {
            this.diagnostics.push({
              severity: "error",
              code: "ARITY_MISMATCH",
              message: `Function '${expr.name}' expects ${fn.params.length} args, got ${expr.args.length}`,
              location: expr.location,
            });
          }
          expr.args.forEach((a) => checkExpr(a, scope));
          break;
        }
        case "ReplicateExpression":
          checkExpr(expr.value, scope);
          break;
        case "StructReturn":
          Object.values(expr.fields).forEach((v) => checkExpr(v, scope));
          break;
      }
    };

    const checkStmts = (stmts: ASTStatement[], scope: Set<string>) => {
      for (const s of stmts) {
        if (s.type === "Assignment") {
          if (!scope.has(s.target.name)) {
            this.diagnostics.push({
              severity: "error",
              code: "UNDEFINED_SIGNAL",
              message: `Undefined assignment target '${s.target.name}'`,
              location: s.location,
            });
          }
          checkExpr(s.expression, scope);
        } else if (s.type === "GenerateBlock") {
          const genScope = new Set(scope);
          genScope.add(s.iterator);
          s.signals.forEach((sig) => genScope.add(sig.name));
          checkStmts(s.statements, genScope);
        } else if (s.type === "SequentialBlock") {
          checkStmts(s.body, scope);
        } else if (s.type === "IfStatement") {
          checkExpr(s.condition, scope);
          checkStmts(s.thenBranch, scope);
          if (s.elseBranch) checkStmts(s.elseBranch, scope);
        } else if (s.type === "SwitchStatement") {
          checkExpr(s.selector, scope);
          s.cases.forEach((c) => checkStmts(c.body, scope));
        } else if (s.type === "ReturnStatement") {
          checkExpr(s.expression, scope);
        } else if (s.type === "GateInstance") {
          s.inputs.forEach((i) => checkExpr(i, scope));
        }
      }
    };

    checkStmts(statements, topScope);
    for (const f of functions) {
      const fScope = new Set(topScope);
      f.params.forEach((p) => fScope.add(p.name));
      checkStmts(f.body, fScope);
    }
    for (const m of modules) {
      const mScope = new Set(topScope);
      m.ports.forEach((p) => mScope.add(p.name));
      m.signals.forEach((s) => mScope.add(s.name));
      m.memories.forEach((mem) => mScope.add(mem.name));
      checkStmts(m.statements, mScope);
    }
  }
}

export function parseQuickBOOL(source: string, sourceFile?: string): QASTDocument {
  const tokens = tokenize(source);
  const parser = new Parser(tokens);
  return parser.parseProgram(sourceFile);
}
