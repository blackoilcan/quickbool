import type {
  ASTExpression,
  ASTStatement,
  ASTTarget,
  FunctionDeclaration,
  ModuleDeclaration,
  NetlistGate,
  NetlistNet,
  NetlistPort,
  PrimitiveGateType,
  QASTDocument,
  QNLDocument,
} from "../../common/types/index.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQAST } from "../../common/validators/schema_validator.ts";

class NetlistBuilder {
  private gateCounter = 0;
  private netCounter = 0;
  gates: NetlistGate[] = [];
  clocks = new Set<string>();
  signalWidths = new Map<string, number>();
  functions = new Map<string, FunctionDeclaration>();
  modules = new Map<string, ModuleDeclaration>();
  memories = new Map<string, { wordWidth: number; depth: number }>();

  newGateId(prefix = "G"): string {
    return `${prefix}${++this.gateCounter}`;
  }

  newNet(prefix = "N"): string {
    return `${prefix}${++this.netCounter}`;
  }

  bitName(signal: string, idx: number, width?: number): string {
    const w = width ?? this.signalWidths.get(signal) ?? 1;
    return w === 1 && idx === 0 ? signal : `${signal}[${idx}]`;
  }

  signalBits(signal: string): string[] {
    const w = this.signalWidths.get(signal) ?? 1;
    if (w === 1) return [signal];
    return Array.from({ length: w }, (_, i) => `${signal}[${i}]`);
  }

  emitGate(
    type: PrimitiveGateType,
    inputs: string[],
    outputs: string[],
    extra?: Partial<NetlistGate>,
  ): string[] {
    const id = this.newGateId();
    this.gates.push({ id, type, inputs, outputs, ...extra });
    return outputs;
  }

  emit1(type: PrimitiveGateType, inputs: string[]): string {
    const out = this.newNet();
    this.emitGate(type, inputs, [out]);
    return out;
  }

  elaborateAdd(aBits: string[], bBits: string[]): { sum: string[]; carry: string } {
    const width = Math.max(aBits.length, bBits.length);
    const sum: string[] = [];
    let carry = "CONST_0";

    for (let i = 0; i < width; i++) {
      const a = aBits[i] ?? "CONST_0";
      const b = bBits[i] ?? "CONST_0";
      if (i === 0) {
        // Half adder
        sum.push(this.emit1("XOR2", [a, b]));
        carry = this.emit1("AND2", [a, b]);
      } else {
        // Full adder
        const s1 = this.emit1("XOR2", [a, b]);
        const c1 = this.emit1("AND2", [a, b]);
        sum.push(this.emit1("XOR2", [s1, carry]));
        const c2 = this.emit1("AND2", [s1, carry]);
        carry = this.emit1("OR2", [c1, c2]);
      }
    }
    return { sum, carry };
  }

  elaborateSub(aBits: string[], bBits: string[]): { diff: string[]; borrow: string } {
    const width = Math.max(aBits.length, bBits.length);
    const invB = Array.from({ length: width }, (_, i) =>
      this.emit1("INV", [bBits[i] ?? "CONST_0"])
    );
    // A + ~B + 1
    const sum: string[] = [];
    let carry = "CONST_1";
    for (let i = 0; i < width; i++) {
      const a = aBits[i] ?? "CONST_0";
      const b = invB[i];
      const s1 = this.emit1("XOR2", [a, b]);
      const c1 = this.emit1("AND2", [a, b]);
      sum.push(this.emit1("XOR2", [s1, carry]));
      const c2 = this.emit1("AND2", [s1, carry]);
      carry = this.emit1("OR2", [c1, c2]);
    }
    return { diff: sum, borrow: this.emit1("INV", [carry]) };
  }

  elaborateEq(aBits: string[], bBits: string[]): string {
    const width = Math.max(aBits.length, bBits.length);
    const eqBits = Array.from({ length: width }, (_, i) =>
      this.emit1("XNOR2", [aBits[i] ?? "CONST_0", bBits[i] ?? "CONST_0"])
    );
    return eqBits.reduce((acc, cur) => this.emit1("AND2", [acc, cur]));
  }

  elaborateMux(sel: string, d0: string[], d1: string[]): string[] {
    const width = Math.max(d0.length, d1.length);
    return Array.from({ length: width }, (_, i) =>
      this.emit1("MUX2", [sel, d0[i] ?? "CONST_0", d1[i] ?? "CONST_0"])
    );
  }

  evalConst(expr: ASTExpression, env: Record<string, number>): number | null {
    if (expr.type === "Literal") {
      if (expr.value === "0") return 0;
      if (expr.value === "1") return 1;
      return typeof expr.value === "number" ? expr.value : null;
    }
    if (expr.type === "Identifier" && expr.name in env) return env[expr.name];
    if (expr.type === "BinaryExpression") {
      const l = this.evalConst(expr.left, env);
      const r = this.evalConst(expr.right, env);
      if (l !== null && r !== null) {
        if (expr.operator === "ADD") return l + r;
        if (expr.operator === "SUB") return l - r;
      }
    }
    return null;
  }

  elaborateExpr(
    expr: ASTExpression,
    env: Record<string, number>,
    portMap: Record<string, string[]>,
  ): string[] {
    switch (expr.type) {
      case "Literal": {
        if (expr.value === "0") return ["CONST_0"];
        if (expr.value === "1") return ["CONST_1"];
        if (expr.value === "X") return ["CONST_X"];
        if (expr.value === "Z") return ["CONST_Z"];
        const n = Number(expr.value);
        const w = expr.width ?? Math.max(1, n.toString(2).length);
        return Array.from({ length: w }, (_, i) => ((n >> i) & 1 ? "CONST_1" : "CONST_0"));
      }
      case "Identifier": {
        if (expr.name in portMap) return portMap[expr.name];
        if (expr.name in env) {
          const v = env[expr.name];
          return [v ? "CONST_1" : "CONST_0"];
        }
        return this.signalBits(expr.name);
      }
      case "IndexExpression": {
        const idx = this.evalConst(expr.index, env);
        const bits = expr.target in portMap ? portMap[expr.target] : this.signalBits(expr.target);
        if (idx !== null) {
          return [bits[idx] ?? "CONST_0"];
        }
        // Dynamic memory or array indexing via mux tree
        if (this.memories.has(expr.target)) {
          const mem = this.memories.get(expr.target)!;
          const addrBits = this.elaborateExpr(expr.index, env, portMap);
          let cur: string[][] = Array.from({ length: mem.depth }, (_, row) =>
            Array.from({ length: mem.wordWidth }, (_, b) => `${expr.target}_${row}[${b}]`)
          );
          for (let s = 0; s < addrBits.length && cur.length > 1; s++) {
            const next: string[][] = [];
            for (let j = 0; j < cur.length; j += 2) {
              next.push(this.elaborateMux(addrBits[s], cur[j], cur[j + 1] ?? cur[j]));
            }
            cur = next;
          }
          return cur[0];
        }
        return [bits[0] ?? "CONST_0"];
      }
      case "SliceExpression": {
        const bits = expr.target in portMap ? portMap[expr.target] : this.signalBits(expr.target);
        const res: string[] = [];
        for (let i = expr.lsb; i <= expr.msb; i++) {
          res.push(bits[i] ?? "CONST_0");
        }
        return res;
      }
      case "ReplicateExpression": {
        const val = this.elaborateExpr(expr.value, env, portMap);
        const res: string[] = [];
        for (let i = 0; i < expr.count; i++) res.push(...val);
        return res;
      }
      case "UnaryExpression": {
        const op = this.elaborateExpr(expr.operand, env, portMap);
        return op.map((b) => this.emit1("INV", [b]));
      }
      case "BinaryExpression": {
        const l = this.elaborateExpr(expr.left, env, portMap);
        const r = this.elaborateExpr(expr.right, env, portMap);
        const width = Math.max(l.length, r.length);
        const pad = (arr: string[], i: number) => arr[i] ?? (arr.length === 1 ? arr[0] : "CONST_0");

        switch (expr.operator) {
          case "AND":
            return Array.from({ length: width }, (_, i) => this.emit1("AND2", [pad(l, i), pad(r, i)]));
          case "OR":
            return Array.from({ length: width }, (_, i) => this.emit1("OR2", [pad(l, i), pad(r, i)]));
          case "XOR":
            return Array.from({ length: width }, (_, i) => this.emit1("XOR2", [pad(l, i), pad(r, i)]));
          case "XNOR":
            return Array.from({ length: width }, (_, i) => this.emit1("XNOR2", [pad(l, i), pad(r, i)]));
          case "NAND":
            return Array.from({ length: width }, (_, i) => this.emit1("NAND2", [pad(l, i), pad(r, i)]));
          case "NOR":
            return Array.from({ length: width }, (_, i) => this.emit1("NOR2", [pad(l, i), pad(r, i)]));
          case "IMPLIES":
            return Array.from({ length: width }, (_, i) => {
              const notL = this.emit1("INV", [pad(l, i)]);
              return this.emit1("OR2", [notL, pad(r, i)]);
            });
          case "EQUIV":
            return Array.from({ length: width }, (_, i) => this.emit1("XNOR2", [pad(l, i), pad(r, i)]));
          case "ADD":
            return this.elaborateAdd(l, r).sum;
          case "SUB":
            return this.elaborateSub(l, r).diff;
          case "EQ":
            return [this.elaborateEq(l, r)];
          case "NEQ":
            return [this.emit1("INV", [this.elaborateEq(l, r)])];
          case "LT":
            return [this.elaborateSub(l, r).borrow];
          case "GTE":
            return [this.emit1("INV", [this.elaborateSub(l, r).borrow])];
          case "GT":
            return [this.elaborateSub(r, l).borrow];
          case "LTE":
            return [this.emit1("INV", [this.elaborateSub(r, l).borrow])];
          case "SHL": {
            const sh = this.evalConst(expr.right, env) ?? 1;
            return [...Array(Math.min(sh, l.length)).fill("CONST_0"), ...l.slice(0, Math.max(0, l.length - sh))];
          }
          case "SHR": {
            const sh = this.evalConst(expr.right, env) ?? 1;
            return [...l.slice(sh), ...Array(Math.min(sh, l.length)).fill("CONST_0")];
          }
          default:
            return Array.from({ length: width }, (_, i) => this.emit1("AND2", [pad(l, i), pad(r, i)]));
        }
      }
      case "FunctionCall": {
        const fn = this.functions.get(expr.name);
        if (!fn) return ["CONST_0"];
        const fnPorts: Record<string, string[]> = { ...portMap };
        fn.params.forEach((p, idx) => {
          fnPorts[p.name] = this.elaborateExpr(expr.args[idx], env, portMap);
        });
        for (const st of fn.body) {
          if (st.type === "ReturnStatement") {
            return this.elaborateExpr(st.expression, env, fnPorts);
          }
        }
        return ["CONST_0"];
      }
      case "StructReturn":
        return Object.values(expr.fields).flatMap((f) => this.elaborateExpr(f, env, portMap));
    }
  }

  private resolveTargetBits(target: ASTTarget, env: Record<string, number>, portMap: Record<string, string[]>): string[] {
    const base = target.name in portMap ? portMap[target.name] : this.signalBits(target.name);
    if (target.type === "SignalTarget") return base;
    if (target.type === "IndexTarget") {
      const idx = this.evalConst(target.index, env) ?? 0;
      return [base[idx] ?? `${target.name}[${idx}]`];
    }
    const res: string[] = [];
    for (let i = target.lsb; i <= target.msb; i++) res.push(base[i] ?? `${target.name}[${i}]`);
    return res;
  }

  elaborateStatements(
    stmts: ASTStatement[],
    env: Record<string, number>,
    portMap: Record<string, string[]>,
    clockContext?: { clock: string; condition?: string },
  ): void {
    for (const st of stmts) {
      if (st.type === "Assignment") {
        const rhs = this.elaborateExpr(st.expression, env, portMap);
        if (st.nonBlocking && clockContext) {
          // Sequential DFF assignment (handles both signal and memory[addr] <= data)
          if (st.target.type === "IndexTarget" && this.memories.has(st.target.name)) {
            const mem = this.memories.get(st.target.name)!;
            const addrBits = this.elaborateExpr(st.target.index, env, portMap);
            for (let row = 0; row < mem.depth; row++) {
              // Address match decoder
              const matchBits = addrBits.map((ab, b) => {
                const expect1 = (row >> b) & 1;
                return expect1 ? ab : this.emit1("INV", [ab]);
              });
              let rowSel = matchBits.reduce((a, b) => this.emit1("AND2", [a, b]));
              if (clockContext.condition) {
                rowSel = this.emit1("AND2", [rowSel, clockContext.condition]);
              }
              for (let bit = 0; bit < mem.wordWidth; bit++) {
                const qNet = `${st.target.name}_${row}[${bit}]`;
                const dIn = this.emit1("MUX2", [rowSel, qNet, rhs[bit] ?? "CONST_0"]);
                this.emitGate("DFF", [dIn], [qNet], { clock: clockContext.clock });
              }
            }
          } else {
            const lhs = this.resolveTargetBits(st.target, env, portMap);
            for (let i = 0; i < lhs.length; i++) {
              const dNet = clockContext.condition
                ? this.emit1("MUX2", [clockContext.condition, lhs[i], rhs[i] ?? "CONST_0"])
                : (rhs[i] ?? "CONST_0");
              this.emitGate("DFF", [dNet], [lhs[i]], { clock: clockContext.clock });
            }
          }
        } else {
          const lhs = this.resolveTargetBits(st.target, env, portMap);
          for (let i = 0; i < lhs.length; i++) {
            this.emitGate("BUF", [rhs[i] ?? "CONST_0"], [lhs[i]]);
          }
        }
      } else if (st.type === "GateInstance") {
        const ins = st.inputs.flatMap((e) => this.elaborateExpr(e, env, portMap));
        const outs = st.outputs.flatMap((t) => this.resolveTargetBits(t, env, portMap));
        this.emitGate(st.gateType, ins, outs);
      } else if (st.type === "GenerateBlock") {
        st.signals.forEach((s) => this.signalWidths.set(s.name, s.width));
        for (let i = st.start; i < st.end; i++) {
          this.elaborateStatements(st.statements, { ...env, [st.iterator]: i }, portMap, clockContext);
        }
      } else if (st.type === "SequentialBlock") {
        this.clocks.add(st.clockSignal);
        this.elaborateStatements(st.body, env, portMap, { clock: st.clockSignal });
      } else if (st.type === "IfStatement") {
        const cond = this.elaborateExpr(st.condition, env, portMap)[0];
        if (clockContext) {
          // Lower if/else inside clocked block using MUX2 per bit
          const thenMap = new Map<string, string[]>();
          const elseMap = new Map<string, string[]>();
          const collectTarget = (branch: ASTStatement[], map: Map<string, string[]>) => {
            for (const b of branch) {
              if (b.type === "Assignment") {
                const key = b.target.name;
                map.set(key, this.elaborateExpr(b.expression, env, portMap));
              }
            }
          };
          collectTarget(st.thenBranch, thenMap);
          if (st.elseBranch) collectTarget(st.elseBranch, elseMap);

          if (thenMap.size > 0 && elseMap.size > 0) {
            for (const [name, tBits] of thenMap.entries()) {
              const eBits = elseMap.get(name) ?? this.signalBits(name);
              const lhs = name in portMap ? portMap[name] : this.signalBits(name);
              for (let i = 0; i < lhs.length; i++) {
                const muxOut = this.emit1("MUX2", [cond, eBits[i] ?? "CONST_0", tBits[i] ?? "CONST_0"]);
                this.emitGate("DFF", [muxOut], [lhs[i]], { clock: clockContext.clock });
              }
            }
            continue;
          }
          this.elaborateStatements(st.thenBranch, env, portMap, { ...clockContext, condition: cond });
          if (st.elseBranch) {
            const notCond = this.emit1("INV", [cond]);
            this.elaborateStatements(st.elseBranch, env, portMap, { ...clockContext, condition: notCond });
          }
        }
      } else if (st.type === "SwitchStatement") {
        const selBits = this.elaborateExpr(st.selector, env, portMap);
        const branchOutputs = st.cases.map((c) => {
          const map = new Map<string, string[]>();
          for (const b of c.body) {
            if (b.type === "Assignment") {
              map.set(b.target.name, this.elaborateExpr(b.expression, env, portMap));
            }
          }
          return { match: c.match, map };
        });

        const targets = new Set<string>();
        branchOutputs.forEach((b) => b.map.forEach((_, k) => targets.add(k)));

        for (const tName of targets) {
          const lhs = tName in portMap ? portMap[tName] : this.signalBits(tName);
          let cur = Array(lhs.length).fill("CONST_0");
          for (const b of branchOutputs) {
            const val = b.map.get(tName);
            if (!val) continue;
            if (b.match === "default") {
              cur = val;
              continue;
            }
            const constBits = Array.from({ length: selBits.length }, (_, i) =>
              ((Number(b.match) >> i) & 1) ? "CONST_1" : "CONST_0"
            );
            const eq = this.elaborateEq(selBits, constBits);
            cur = this.elaborateMux(eq, cur, val);
          }
          for (let i = 0; i < lhs.length; i++) {
            this.emitGate("BUF", [cur[i] ?? "CONST_0"], [lhs[i]]);
          }
        }
      } else if (st.type === "ModuleInstance") {
        const mod = this.modules.get(st.moduleName);
        if (!mod) continue;
        const modPorts: Record<string, string[]> = { ...portMap };
        for (const p of mod.ports) {
          const conn = st.portConnections[p.name];
          if (conn) {
            if (p.direction === "input") {
              modPorts[p.name] = this.elaborateExpr(conn, env, portMap);
            } else if (conn.type === "Identifier") {
              modPorts[p.name] = conn.name in portMap ? portMap[conn.name] : this.signalBits(conn.name);
            }
          }
        }
        mod.signals.forEach((s) => {
          this.signalWidths.set(`${st.instanceName}.${s.name}`, s.width);
          modPorts[s.name] = Array.from({ length: s.width }, (_, i) =>
            s.width === 1 ? `${st.instanceName}.${s.name}` : `${st.instanceName}.${s.name}[${i}]`
          );
        });
        this.elaborateStatements(mod.statements, env, modPorts, clockContext);
      }
    }
  }
}

export function processStage3(qast: QASTDocument): QNLDocument {
  assertValid<QASTDocument>(qast, validateQAST, "QAST");

  const builder = new NetlistBuilder();
  qast.functions.forEach((f) => builder.functions.set(f.name, f));
  qast.modules.forEach((m) => builder.modules.set(m.name, m));
  qast.memories.forEach((m) => builder.memories.set(m.name, { wordWidth: m.wordWidth, depth: m.depth }));
  qast.signals.forEach((s) => builder.signalWidths.set(s.name, s.width));

  const inputs: NetlistPort[] = [];
  const outputs: NetlistPort[] = [];
  for (const s of qast.signals) {
    const bits = builder.signalBits(s.name);
    if (s.kind === "input") inputs.push({ name: s.name, width: s.width, bits });
    if (s.kind === "output") outputs.push({ name: s.name, width: s.width, bits });
  }

  builder.elaborateStatements(qast.statements, {}, {});

  // Also elaborate standalone module if top-level statements are empty
  if (qast.statements.length === 0 && qast.modules.length > 0) {
    const top = qast.modules[qast.modules.length - 1];
    top.ports.forEach((p) => {
      builder.signalWidths.set(p.name, p.width);
      const bits = builder.signalBits(p.name);
      if (p.direction === "input" && !inputs.some((i) => i.name === p.name)) {
        inputs.push({ name: p.name, width: p.width, bits });
      }
      if (p.direction === "output" && !outputs.some((o) => o.name === p.name)) {
        outputs.push({ name: p.name, width: p.width, bits });
      }
    });
    top.signals.forEach((s) => builder.signalWidths.set(s.name, s.width));
    builder.elaborateStatements(top.statements, {}, {});
  }

  // Build nets map
  const netMap = new Map<string, NetlistNet>();
  const ensureNet = (name: string): NetlistNet => {
    let n = netMap.get(name);
    if (!n) {
      n = { name, driver: null, sinks: [] };
      netMap.set(name, n);
    }
    return n;
  };

  for (const g of builder.gates) {
    for (const out of g.outputs) {
      ensureNet(out).driver = g.id;
    }
    for (const inp of g.inputs) {
      ensureNet(inp).sinks.push(g.id);
    }
    if (g.clock) ensureNet(g.clock).sinks.push(g.id);
  }
  for (const c of qast.capacitors) {
    ensureNet(c.node).capacitanceFf = c.capacitanceFf;
  }

  return {
    ...createHeader("QuickBOOL-Netlist", "stage3-netlist-gen", qast.sourceFile),
    topModule: qast.modules[qast.modules.length - 1]?.name ?? "TOP",
    inputs,
    outputs,
    clocks: Array.from(builder.clocks),
    nets: Array.from(netMap.values()),
    gates: builder.gates,
    capacitors: qast.capacitors.map((c) => ({ id: c.id, node: c.node, capacitanceFf: c.capacitanceFf })),
    constraints: qast.constraints,
  };
}
