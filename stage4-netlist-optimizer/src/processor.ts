import type {
  NetlistGate,
  NetlistNet,
  PrimitiveGateType,
  QNLDocument,
} from "../../common/types/index.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQNL } from "../../common/validators/schema_validator.ts";

const GATE_DELAY_PS: Record<PrimitiveGateType, number> = {
  INV: 15,
  BUF: 20,
  NAND2: 22,
  NAND3: 28,
  NOR2: 24,
  NOR3: 32,
  AND2: 35,
  AND3: 42,
  OR2: 38,
  OR3: 46,
  XOR2: 50,
  XNOR2: 52,
  MUX2: 45,
  DEMUX: 45,
  DFF: 60,
  LATCH: 50,
  TRI_STATE_BUFFER: 25,
};

const GATE_AREA_UM2: Record<PrimitiveGateType, number> = {
  INV: 0.8,
  BUF: 1.2,
  NAND2: 1.4,
  NAND3: 2.0,
  NOR2: 1.5,
  NOR3: 2.2,
  AND2: 2.0,
  AND3: 2.6,
  OR2: 2.1,
  OR3: 2.8,
  XOR2: 3.4,
  XNOR2: 3.5,
  MUX2: 3.0,
  DEMUX: 3.2,
  DFF: 6.5,
  LATCH: 4.5,
  TRI_STATE_BUFFER: 1.8,
};

function isCommutative(t: PrimitiveGateType): boolean {
  return ["AND2", "AND3", "OR2", "OR3", "NAND2", "NAND3", "NOR2", "NOR3", "XOR2", "XNOR2"].includes(t);
}

export function processStage4(inputDoc: QNLDocument): QNLDocument {
  assertValid<QNLDocument>(inputDoc, validateQNL, "QNL");
  const originalGateCount = inputDoc.gates.length;
  const primaryOutputNets = new Set(inputDoc.outputs.flatMap((o) => o.bits));
  const capacitorNets = new Set(inputDoc.capacitors.map((c) => c.node));

  let gates: NetlistGate[] = structuredClone(inputDoc.gates);
  const removedGateIds: string[] = [];
  const mergedNets: Array<{ from: string; to: string }> = [];

  const rewriteNetRefs = (from: string, to: string) => {
    if (from === to) return;
    mergedNets.push({ from, to });
    for (const g of gates) {
      g.inputs = g.inputs.map((inp) => (inp === from ? to : inp));
    }
  };

  // Pass 1: Collapse internal BUF gates & constant-folded gates
  let changed = true;
  while (changed) {
    changed = false;
    const nextGates: NetlistGate[] = [];
    for (const g of gates) {
      if (g.type === "BUF" && g.inputs.length === 1 && g.outputs.length === 1) {
        const out = g.outputs[0];
        const inp = g.inputs[0];
        if (!primaryOutputNets.has(out) && !capacitorNets.has(out)) {
          rewriteNetRefs(out, inp);
          removedGateIds.push(g.id);
          changed = true;
          continue;
        }
      }
      if (g.type === "AND2" && g.inputs.includes("CONST_0") && !primaryOutputNets.has(g.outputs[0])) {
        rewriteNetRefs(g.outputs[0], "CONST_0");
        removedGateIds.push(g.id);
        changed = true;
        continue;
      }
      if (g.type === "OR2" && g.inputs.includes("CONST_1") && !primaryOutputNets.has(g.outputs[0])) {
        rewriteNetRefs(g.outputs[0], "CONST_1");
        removedGateIds.push(g.id);
        changed = true;
        continue;
      }
      nextGates.push(g);
    }
    gates = nextGates;
  }

  // Pass 2: Double-inverter elimination (INV -> INV)
  const driverByNet = new Map<string, NetlistGate>();
  for (const g of gates) {
    for (const o of g.outputs) driverByNet.set(o, g);
  }
  const afterDoubleInv: NetlistGate[] = [];
  for (const g of gates) {
    if (g.type === "INV" && g.inputs.length === 1 && g.outputs.length === 1) {
      const drv = driverByNet.get(g.inputs[0]);
      if (drv && drv.type === "INV" && !primaryOutputNets.has(g.outputs[0])) {
        rewriteNetRefs(g.outputs[0], drv.inputs[0]);
        removedGateIds.push(g.id);
        continue;
      }
    }
    afterDoubleInv.push(g);
  }
  gates = afterDoubleInv;

  // Pass 3: Structural hashing (merge equivalent combinational gates)
  const sigMap = new Map<string, string>();
  const afterHash: NetlistGate[] = [];
  for (const g of gates) {
    if (g.type === "DFF" || g.type === "LATCH" || g.outputs.length !== 1) {
      afterHash.push(g);
      continue;
    }
    const out = g.outputs[0];
    if (primaryOutputNets.has(out)) {
      afterHash.push(g);
      continue;
    }
    const normInputs = isCommutative(g.type) ? [...g.inputs].sort() : g.inputs;
    const key = `${g.type}:${normInputs.join(",")}`;
    const existing = sigMap.get(key);
    if (existing) {
      rewriteNetRefs(out, existing);
      removedGateIds.push(g.id);
    } else {
      sigMap.set(key, out);
      afterHash.push(g);
    }
  }
  gates = afterHash;

  // Pass 4: Dead-gate elimination (backward reachability from primary outputs & sequential elements)
  const liveNets = new Set<string>([...primaryOutputNets, ...capacitorNets]);
  let liveChanged = true;
  while (liveChanged) {
    liveChanged = false;
    for (const g of gates) {
      const isSeq = g.type === "DFF" || g.type === "LATCH";
      if (isSeq || g.outputs.some((o) => liveNets.has(o))) {
        for (const inp of g.inputs) {
          if (!liveNets.has(inp)) {
            liveNets.add(inp);
            liveChanged = true;
          }
        }
        if (g.clock && !liveNets.has(g.clock)) {
          liveNets.add(g.clock);
          liveChanged = true;
        }
      }
    }
  }

  const finalGates: NetlistGate[] = [];
  for (const g of gates) {
    const isSeq = g.type === "DFF" || g.type === "LATCH";
    if (isSeq || g.outputs.some((o) => liveNets.has(o))) {
      finalGates.push(g);
    } else {
      removedGateIds.push(g.id);
    }
  }

  // Pass 5: Compute levels, fanout, area, and critical path
  const netArrival = new Map<string, number>();
  const netLevel = new Map<string, number>();
  const netPath = new Map<string, string[]>();
  inputDoc.inputs.flatMap((i) => i.bits).forEach((b) => {
    netArrival.set(b, 0);
    netLevel.set(b, 0);
    netPath.set(b, []);
  });

  let maxLevel = 0;
  let criticalDelay = 0;
  let criticalPathGateIds: string[] = [];

  for (let pass = 0; pass < finalGates.length; pass++) {
    for (const g of finalGates) {
      const isSeq = g.type === "DFF" || g.type === "LATCH";
      const baseLvl = isSeq ? 0 : Math.max(0, ...g.inputs.map((i) => netLevel.get(i) ?? 0));
      const lvl = baseLvl + 1;
      g.level = lvl;
      if (lvl > maxLevel) maxLevel = lvl;

      let worstInDelay = 0;
      let worstInPath: string[] = [];
      if (!isSeq) {
        for (const inp of g.inputs) {
          const d = netArrival.get(inp) ?? 0;
          if (d >= worstInDelay) {
            worstInDelay = d;
            worstInPath = netPath.get(inp) ?? [];
          }
        }
      }
      const outDelay = worstInDelay + (GATE_DELAY_PS[g.type] ?? 30);
      const outPath = [...worstInPath, g.id];
      for (const o of g.outputs) {
        netArrival.set(o, outDelay);
        netLevel.set(o, lvl);
        netPath.set(o, outPath);
        if (outDelay > criticalDelay) {
          criticalDelay = outDelay;
          criticalPathGateIds = outPath;
        }
      }
    }
  }

  // Rebuild nets
  const netMap = new Map<string, NetlistNet>();
  const ensureNet = (name: string): NetlistNet => {
    let n = netMap.get(name);
    if (!n) {
      n = { name, driver: null, sinks: [] };
      netMap.set(name, n);
    }
    return n;
  };
  for (const g of finalGates) {
    g.outputs.forEach((o) => (ensureNet(o).driver = g.id));
    g.inputs.forEach((i) => ensureNet(i).sinks.push(g.id));
    if (g.clock) ensureNet(g.clock).sinks.push(g.id);
  }
  for (const c of inputDoc.capacitors) {
    ensureNet(c.node).capacitanceFf = c.capacitanceFf;
  }

  const nets = Array.from(netMap.values());
  const maxFanout = Math.max(0, ...nets.map((n) => n.sinks.length));
  const estimatedAreaUm2 = Number(
    finalGates.reduce((s, g) => s + (GATE_AREA_UM2[g.type] ?? 2.0), 0).toFixed(2),
  );

  return {
    ...inputDoc,
    ...createHeader("QuickBOOL-Netlist", "stage4-netlist-optimizer", inputDoc.sourceFile),
    nets,
    gates: finalGates,
    optimizationReport: {
      originalGateCount,
      optimizedGateCount: finalGates.length,
      logicLevels: maxLevel,
      maxFanout,
      estimatedCriticalPathDelayPs: criticalDelay,
      estimatedAreaUm2,
      removedGateIds,
      mergedNets,
      criticalPathGateIds,
      passesApplied: [
        "buffer_and_constant_collapse",
        "double_inverter_elimination",
        "structural_hashing_cse",
        "dead_gate_elimination",
        "critical_path_and_fanout_analysis",
      ],
    },
  };
}
