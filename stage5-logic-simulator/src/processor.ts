import type {
  Diagnostic,
  LogicValue,
  NetlistGate,
  QNLDocument,
  QSIMDocument,
  SimulationTestVector,
  WaveformTrace,
} from "../../common/types/index.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQNL } from "../../common/validators/schema_validator.ts";

export interface SimulationOptions {
  vectors?: Array<{
    inputs: Record<string, LogicValue>;
    expectedOutputs?: Record<string, LogicValue>;
  }>;
  cycles?: number;
}

function notVal(a: LogicValue): LogicValue {
  if (a === "0") return "1";
  if (a === "1") return "0";
  return "X";
}

function andVal(vals: LogicValue[]): LogicValue {
  if (vals.includes("0")) return "0";
  if (vals.some((v) => v === "X" || v === "Z")) return "X";
  return "1";
}

function orVal(vals: LogicValue[]): LogicValue {
  if (vals.includes("1")) return "1";
  if (vals.some((v) => v === "X" || v === "Z")) return "X";
  return "0";
}

function xor2Val(a: LogicValue, b: LogicValue): LogicValue {
  if (a === "X" || a === "Z" || b === "X" || b === "Z") return "X";
  return a !== b ? "1" : "0";
}

export function evaluateGate(gate: NetlistGate, env: Map<string, LogicValue>): LogicValue[] {
  const ins = gate.inputs.map((n) => env.get(n) ?? "X");
  switch (gate.type) {
    case "INV":
      return [notVal(ins[0] ?? "X")];
    case "BUF":
      return [ins[0] ?? "X"];
    case "AND2":
    case "AND3":
      return [andVal(ins)];
    case "OR2":
    case "OR3":
      return [orVal(ins)];
    case "NAND2":
    case "NAND3":
      return [notVal(andVal(ins))];
    case "NOR2":
    case "NOR3":
      return [notVal(orVal(ins))];
    case "XOR2":
      return [xor2Val(ins[0] ?? "X", ins[1] ?? "X")];
    case "XNOR2":
      return [notVal(xor2Val(ins[0] ?? "X", ins[1] ?? "X"))];
    case "MUX2": {
      const [sel, d0, d1] = ins;
      if (sel === "0") return [d0 ?? "X"];
      if (sel === "1") return [d1 ?? "X"];
      return d0 === d1 ? [d0 ?? "X"] : ["X"];
    }
    case "DEMUX": {
      const [sel, d] = ins;
      if (sel === "0") return [d ?? "X", "0"];
      if (sel === "1") return ["0", d ?? "X"];
      return ["X", "X"];
    }
    case "TRI_STATE_BUFFER": {
      const [d, en] = ins;
      if (en === "1") return [d ?? "X"];
      if (en === "0") return ["Z"];
      return ["X"];
    }
    case "LATCH": {
      const [d, en] = ins;
      if (en === "1") return [d ?? "X"];
      return [env.get(gate.outputs[0]) ?? "0"];
    }
    case "DFF":
      // Handled on clock edge
      return [env.get(gate.outputs[0]) ?? "0"];
  }
}

export function detectCombinationalLoop(qnl: QNLDocument): boolean {
  const adj = new Map<string, string[]>();
  const driver = new Map<string, string>();
  for (const g of qnl.gates) {
    if (g.type === "DFF" || g.type === "LATCH") continue;
    for (const o of g.outputs) driver.set(o, g.id);
  }
  for (const g of qnl.gates) {
    if (g.type === "DFF" || g.type === "LATCH") continue;
    const deps: string[] = [];
    for (const inp of g.inputs) {
      const d = driver.get(inp);
      if (d) deps.push(d);
    }
    adj.set(g.id, deps);
  }

  const state = new Map<string, 0 | 1 | 2>(); // 0=unvisited, 1=visiting, 2=done
  const dfs = (id: string): boolean => {
    state.set(id, 1);
    for (const nxt of adj.get(id) ?? []) {
      const s = state.get(nxt) ?? 0;
      if (s === 1) return true;
      if (s === 0 && dfs(nxt)) return true;
    }
    state.set(id, 2);
    return false;
  };
  for (const g of qnl.gates) {
    if ((state.get(g.id) ?? 0) === 0 && dfs(g.id)) return true;
  }
  return false;
}

export function processStage5(qnl: QNLDocument, options: SimulationOptions = {}): QSIMDocument {
  assertValid<QNLDocument>(qnl, validateQNL, "QNL");
  const errors: Diagnostic[] = [];
  const hasLoop = detectCombinationalLoop(qnl);
  if (hasLoop) {
    errors.push({
      severity: "error",
      code: "COMBINATIONAL_LOOP",
      message: "Combinational feedback loop detected in netlist.",
    });
  }

  const inputBits = qnl.inputs.flatMap((i) => i.bits).filter((b) => !qnl.clocks.includes(b));
  const outputBits = qnl.outputs.flatMap((o) => o.bits);
  const isSequential = qnl.clocks.length > 0 || qnl.gates.some((g) => g.type === "DFF");

  // Build test vectors
  let vectors = options.vectors;
  let mode: QSIMDocument["mode"] = "user_vectors";
  if (!vectors) {
    if (isSequential) {
      mode = "sequential";
      const cycles = options.cycles ?? 8;
      vectors = Array.from({ length: cycles }, (_, cyc) => {
        const inputs: Record<string, LogicValue> = {};
        inputBits.forEach((b, idx) => {
          if (b.toUpperCase().includes("RESET")) {
            inputs[b] = cyc === 0 ? "1" : "0";
          } else {
            inputs[b] = ((cyc + idx) & 1) ? "1" : "0";
          }
        });
        return { inputs };
      });
    } else if (inputBits.length <= 6) {
      mode = "truth_table";
      const total = 1 << inputBits.length;
      vectors = Array.from({ length: total }, (_, row) => {
        const inputs: Record<string, LogicValue> = {};
        inputBits.forEach((b, idx) => {
          inputs[b] = (row >> (inputBits.length - 1 - idx)) & 1 ? "1" : "0";
        });
        return { inputs };
      });
    } else {
      mode = "auto_vectors";
      vectors = Array.from({ length: 16 }, (_, row) => {
        const inputs: Record<string, LogicValue> = {};
        inputBits.forEach((b, idx) => {
          inputs[b] = ((row * 7 + idx) % 2 === 1) ? "1" : "0";
        });
        return { inputs };
      });
    }
  }

  const stateEnv = new Map<string, LogicValue>();
  for (const g of qnl.gates) {
    if (g.type === "DFF" || g.type === "LATCH") {
      g.outputs.forEach((o) => stateEnv.set(o, "0"));
    }
  }

  const testVectors: SimulationTestVector[] = [];
  const waveformMap = new Map<string, LogicValue[]>();
  const tracked = [...qnl.clocks, ...inputBits, ...outputBits];
  tracked.forEach((s) => waveformMap.set(s, []));

  let passed = 0;
  let failed = 0;
  let undefinedOutputCount = 0;

  const propagateCombinational = (env: Map<string, LogicValue>) => {
    const maxIter = Math.max(10, qnl.gates.length + 2);
    for (let it = 0; it < maxIter; it++) {
      let changed = false;
      for (const g of qnl.gates) {
        if (g.type === "DFF") continue;
        const vals = evaluateGate(g, env);
        g.outputs.forEach((out, idx) => {
          const prev = env.get(out);
          if (prev !== vals[idx]) {
            env.set(out, vals[idx]);
            changed = true;
          }
        });
      }
      if (!changed) break;
    }
  };

  vectors.forEach((vec, idx) => {
    const env = new Map<string, LogicValue>(stateEnv);
    env.set("CONST_0", "0");
    env.set("CONST_1", "1");
    env.set("CONST_X", "X");
    env.set("CONST_Z", "Z");
    for (const [k, v] of Object.entries(vec.inputs)) {
      env.set(k, v);
    }

    propagateCombinational(env);

    // On posedge clock, sample DFF inputs into stateEnv and re-propagate
    if (isSequential) {
      const nextRegs = new Map<string, LogicValue>();
      for (const g of qnl.gates) {
        if (g.type === "DFF") {
          const dVal = env.get(g.inputs[0]) ?? "X";
          g.outputs.forEach((o) => nextRegs.set(o, dVal));
        }
      }
      for (const [k, v] of nextRegs.entries()) {
        stateEnv.set(k, v);
        env.set(k, v);
      }
      propagateCombinational(env);
    }

    const actualOutputs: Record<string, LogicValue> = {};
    for (const out of outputBits) {
      const val = env.get(out) ?? "X";
      actualOutputs[out] = val;
      if (val === "X") undefinedOutputCount++;
    }

    let ok: boolean | undefined = undefined;
    if (vec.expectedOutputs) {
      ok = Object.entries(vec.expectedOutputs).every(([k, exp]) => actualOutputs[k] === exp);
      if (ok) passed++;
      else failed++;
    } else {
      ok = !Object.values(actualOutputs).includes("X");
      if (ok) passed++;
      else failed++;
    }

    testVectors.push({
      index: idx,
      ...(isSequential ? { cycle: idx } : {}),
      inputs: vec.inputs,
      ...(vec.expectedOutputs ? { expectedOutputs: vec.expectedOutputs } : {}),
      actualOutputs,
      passed: ok,
    });

    for (const clk of qnl.clocks) waveformMap.get(clk)?.push(idx % 2 === 0 ? "1" : "0");
    for (const inp of inputBits) waveformMap.get(inp)?.push(vec.inputs[inp] ?? "X");
    for (const out of outputBits) waveformMap.get(out)?.push(actualOutputs[out] ?? "X");
  });

  const waveforms: WaveformTrace[] = [
    ...qnl.clocks.map((s) => ({ signal: s, kind: "clock" as const, values: waveformMap.get(s) ?? [] })),
    ...inputBits.map((s) => ({ signal: s, kind: "input" as const, values: waveformMap.get(s) ?? [] })),
    ...outputBits.map((s) => ({ signal: s, kind: "output" as const, values: waveformMap.get(s) ?? [] })),
  ];

  return {
    ...createHeader("QuickBOOL-Simulation", "stage5-logic-simulator", qnl.sourceFile),
    mode,
    summary: {
      totalCases: testVectors.length,
      passed,
      failed,
      hasCombinationalLoop: hasLoop,
      undefinedOutputCount,
    },
    testVectors,
    waveforms,
    errors,
  };
}
