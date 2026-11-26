import type {
  NetlistGate,
  QNLDocument,
  QTNDocument,
  TransistorDevice,
  TransistorGateGroup,
} from "../../common/types/index.ts";
import { EDUCATIONAL_CMOS_100NM } from "../../common/tech/cmos_model.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQNL } from "../../common/validators/schema_validator.ts";

class TransistorBuilder {
  private txCounter = 0;
  private nodeCounter = 0;
  transistors: TransistorDevice[] = [];
  gateGroups: TransistorGateGroup[] = [];
  nodes = new Set<string>(["VDD", "GND"]);

  private newNode(prefix: string): string {
    const n = `${prefix}_n${++this.nodeCounter}`;
    this.nodes.add(n);
    return n;
  }

  private addTx(
    type: "NMOS" | "PMOS",
    gate: string,
    drain: string,
    source: string,
    gateGroupId: string,
    widthScale = 1,
  ): string {
    const id = `M${++this.txCounter}`;
    this.nodes.add(gate);
    this.nodes.add(drain);
    this.nodes.add(source);
    const baseW = type === "PMOS"
      ? EDUCATIONAL_CMOS_100NM.pmosNominalWidthNm
      : EDUCATIONAL_CMOS_100NM.nmosNominalWidthNm;
    this.transistors.push({
      id,
      type,
      gate,
      drain,
      source,
      body: type === "PMOS" ? "VDD" : "GND",
      widthNm: Math.round(baseW * widthScale),
      lengthNm: EDUCATIONAL_CMOS_100NM.nominalLengthNm,
      modelRef: type === "PMOS" ? "PMOS_100NM" : "NMOS_100NM",
      gateGroupId,
    });
    return id;
  }

  private emitInv(inNet: string, outNet: string, groupId: string, txIds: string[]): void {
    txIds.push(this.addTx("PMOS", inNet, outNet, "VDD", groupId));
    txIds.push(this.addTx("NMOS", inNet, outNet, "GND", groupId));
  }

  private emitNand(inputs: string[], outNet: string, groupId: string, txIds: string[], internals: string[]): void {
    // Parallel PMOS pull-up
    for (const inp of inputs) {
      txIds.push(this.addTx("PMOS", inp, outNet, "VDD", groupId));
    }
    // Series NMOS pull-down (wider to compensate for series resistance)
    let prev = "GND";
    for (let i = inputs.length - 1; i >= 0; i--) {
      const drain = i === 0 ? outNet : this.newNode(groupId);
      if (i !== 0) internals.push(drain);
      txIds.push(this.addTx("NMOS", inputs[i], drain, prev, groupId, inputs.length));
      prev = drain;
    }
  }

  private emitNor(inputs: string[], outNet: string, groupId: string, txIds: string[], internals: string[]): void {
    // Series PMOS pull-up
    let prev = "VDD";
    for (let i = 0; i < inputs.length; i++) {
      const drain = i === inputs.length - 1 ? outNet : this.newNode(groupId);
      if (i !== inputs.length - 1) internals.push(drain);
      txIds.push(this.addTx("PMOS", inputs[i], drain, prev, groupId, inputs.length));
      prev = drain;
    }
    // Parallel NMOS pull-down
    for (const inp of inputs) {
      txIds.push(this.addTx("NMOS", inp, outNet, "GND", groupId));
    }
  }

  expandGate(gate: NetlistGate): void {
    const txIds: string[] = [];
    const internals: string[] = [];
    const ins = gate.inputs;
    const out = gate.outputs[0];

    switch (gate.type) {
      case "INV":
        this.emitInv(ins[0], out, gate.id, txIds);
        break;

      case "BUF": {
        const mid = this.newNode(gate.id);
        internals.push(mid);
        this.emitInv(ins[0], mid, gate.id, txIds);
        this.emitInv(mid, out, gate.id, txIds);
        break;
      }

      case "NAND2":
      case "NAND3":
        this.emitNand(ins, out, gate.id, txIds, internals);
        break;

      case "NOR2":
      case "NOR3":
        this.emitNor(ins, out, gate.id, txIds, internals);
        break;

      case "AND2":
      case "AND3": {
        const mid = this.newNode(gate.id);
        internals.push(mid);
        this.emitNand(ins, mid, gate.id, txIds, internals);
        this.emitInv(mid, out, gate.id, txIds);
        break;
      }

      case "OR2":
      case "OR3": {
        const mid = this.newNode(gate.id);
        internals.push(mid);
        this.emitNor(ins, mid, gate.id, txIds, internals);
        this.emitInv(mid, out, gate.id, txIds);
        break;
      }

      case "XOR2": {
        const [a, b] = ins;
        const na = this.newNode(gate.id);
        const nb = this.newNode(gate.id);
        const p1 = this.newNode(gate.id);
        const p2 = this.newNode(gate.id);
        const n1 = this.newNode(gate.id);
        const n2 = this.newNode(gate.id);
        internals.push(na, nb, p1, p2, n1, n2);
        this.emitInv(a, na, gate.id, txIds);
        this.emitInv(b, nb, gate.id, txIds);
        // Pull-up: (A & ~B) | (~A & B) complement -> (~A | B) & (A | ~B)
        txIds.push(this.addTx("PMOS", a, p1, "VDD", gate.id));
        txIds.push(this.addTx("PMOS", b, p1, "VDD", gate.id));
        txIds.push(this.addTx("PMOS", na, out, p1, gate.id));
        txIds.push(this.addTx("PMOS", nb, out, p1, gate.id));
        // Pull-down: (A & B) | (~A & ~B)
        txIds.push(this.addTx("NMOS", a, n1, "GND", gate.id));
        txIds.push(this.addTx("NMOS", b, out, n1, gate.id));
        txIds.push(this.addTx("NMOS", na, n2, "GND", gate.id));
        txIds.push(this.addTx("NMOS", nb, out, n2, gate.id));
        break;
      }

      case "XNOR2": {
        const mid = this.newNode(gate.id);
        internals.push(mid);
        this.expandGate({ ...gate, type: "XOR2", outputs: [mid] });
        this.emitInv(mid, out, gate.id, txIds);
        return; // XOR2 already pushed group; append INV to same group
      }

      case "MUX2": {
        const [sel, d0, d1] = ins;
        const nsel = this.newNode(gate.id);
        const muxBar = this.newNode(gate.id);
        internals.push(nsel, muxBar);
        this.emitInv(sel, nsel, gate.id, txIds);
        // Complementary pass-transistor branches + output inverter
        txIds.push(this.addTx("NMOS", nsel, muxBar, d0, gate.id));
        txIds.push(this.addTx("PMOS", sel, muxBar, d0, gate.id));
        txIds.push(this.addTx("NMOS", sel, muxBar, d1, gate.id));
        txIds.push(this.addTx("PMOS", nsel, muxBar, d1, gate.id));
        this.emitInv(muxBar, out, gate.id, txIds);
        break;
      }

      case "DEMUX": {
        const [sel, d] = ins;
        const nsel = this.newNode(gate.id);
        const y0b = this.newNode(gate.id);
        const y1b = this.newNode(gate.id);
        internals.push(nsel, y0b, y1b);
        this.emitInv(sel, nsel, gate.id, txIds);
        this.emitNand([nsel, d], y0b, gate.id, txIds, internals);
        this.emitInv(y0b, gate.outputs[0], gate.id, txIds);
        this.emitNand([sel, d], y1b, gate.id, txIds, internals);
        this.emitInv(y1b, gate.outputs[1] ?? this.newNode(gate.id), gate.id, txIds);
        break;
      }

      case "TRI_STATE_BUFFER": {
        const [d, en] = ins;
        const nen = this.newNode(gate.id);
        const invD = this.newNode(gate.id);
        const pTop = this.newNode(gate.id);
        const nBot = this.newNode(gate.id);
        internals.push(nen, invD, pTop, nBot);
        this.emitInv(en, nen, gate.id, txIds);
        this.emitInv(d, invD, gate.id, txIds);
        txIds.push(this.addTx("PMOS", nen, pTop, "VDD", gate.id));
        txIds.push(this.addTx("PMOS", invD, out, pTop, gate.id));
        txIds.push(this.addTx("NMOS", en, nBot, "GND", gate.id));
        txIds.push(this.addTx("NMOS", invD, out, nBot, gate.id));
        break;
      }

      case "LATCH": {
        const [d, en] = ins;
        const nen = this.newNode(gate.id);
        const qm = this.newNode(gate.id);
        const qb = this.newNode(gate.id);
        internals.push(nen, qm, qb);
        this.emitInv(en, nen, gate.id, txIds);
        txIds.push(this.addTx("NMOS", en, qm, d, gate.id));
        txIds.push(this.addTx("PMOS", nen, qm, d, gate.id));
        this.emitInv(qm, qb, gate.id, txIds);
        this.emitInv(qb, out, gate.id, txIds);
        break;
      }

      case "DFF": {
        // Master-Slave positive-edge CMOS D Flip-Flop
        const d = ins[0];
        const clk = gate.clock ?? "CLK";
        const nclk = this.newNode(gate.id);
        const masterQ = this.newNode(gate.id);
        const masterQb = this.newNode(gate.id);
        const slaveIn = this.newNode(gate.id);
        const slaveQb = this.newNode(gate.id);
        internals.push(nclk, masterQ, masterQb, slaveIn, slaveQb);
        this.emitInv(clk, nclk, gate.id, txIds);
        // Master transmission gate (transparent when CLK=0)
        txIds.push(this.addTx("NMOS", nclk, masterQ, d, gate.id));
        txIds.push(this.addTx("PMOS", clk, masterQ, d, gate.id));
        this.emitInv(masterQ, masterQb, gate.id, txIds);
        // Slave transmission gate (transparent when CLK=1)
        txIds.push(this.addTx("NMOS", clk, slaveIn, masterQb, gate.id));
        txIds.push(this.addTx("PMOS", nclk, slaveIn, masterQb, gate.id));
        this.emitInv(slaveIn, out, gate.id, txIds);
        this.emitInv(out, slaveQb, gate.id, txIds);
        break;
      }
    }

    this.gateGroups.push({
      gateId: gate.id,
      gateType: gate.type,
      transistorIds: txIds,
      inputs: gate.inputs,
      outputs: gate.outputs,
      internalNodes: internals,
    });
  }
}

export function processStage6(qnl: QNLDocument): QTNDocument {
  assertValid<QNLDocument>(qnl, validateQNL, "QNL");
  const builder = new TransistorBuilder();
  for (const g of qnl.gates) {
    builder.expandGate(g);
  }

  return {
    ...createHeader("QuickBOOL-TransistorNetlist", "stage6-transistor-gen", qnl.sourceFile),
    technology: EDUCATIONAL_CMOS_100NM,
    rails: { vdd: "VDD", gnd: "GND" },
    primaryInputs: qnl.inputs.flatMap((i) => i.bits),
    primaryOutputs: qnl.outputs.flatMap((o) => o.bits),
    clocks: qnl.clocks,
    nodes: Array.from(builder.nodes),
    gateGroups: builder.gateGroups,
    transistors: builder.transistors,
    capacitors: qnl.capacitors,
    constraints: qnl.constraints,
  };
}
