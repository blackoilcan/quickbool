import type { CanvasRegion, NetlistGate, QNLDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

interface GateBox {
  gate: NetlistGate;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Stage3NetlistVisualizer implements QuickBOOLVisualizer<QNLDocument> {
  private data: QNLDocument | null = null;
  private selectedGateId: string | null = null;
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private boxes: GateBox[] = [];

  setData(data: QNLDocument): void {
    this.data = data;
  }

  setViewport(zoom: number, panX: number, panY: number): void {
    this.zoom = Math.max(0.25, Math.min(4, zoom));
    this.panX = panX;
    this.panY = panY;
  }

  selectGateAt(x: number, y: number): string | null {
    const gx = (x - this.panX) / this.zoom;
    const gy = (y - this.panY) / this.zoom;
    const hit = this.boxes.find((b) => gx >= b.x && gx <= b.x + b.w && gy >= b.y && gy <= b.y + b.h);
    this.selectedGateId = hit ? hit.gate.id : null;
    return this.selectedGateId;
  }

  clear(): void {
    this.data = null;
    this.boxes = [];
  }

  resize(_w: number, _h: number): void {}

  render(canvas: HTMLCanvasElement, region?: CanvasRegion): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reg = resolveCanvasRegion(canvas, region);
    beginRegionRender(ctx, reg, "#0f172a");
    drawGrid(ctx, reg, 24);

    if (!this.data) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px monospace";
      ctx.fillText("Stage 3: No .qnl netlist loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 3 Logical Netlist: ${this.data.topModule} (${this.data.gates.length} gates, ${this.data.nets.length} nets)`,
      reg.x + 16,
      reg.y + 24,
    );

    // Compute simple topological levels for directed graph layout
    const driverLevel = new Map<string, number>();
    this.data.inputs.flatMap((i) => i.bits).forEach((b) => driverLevel.set(b, 0));
    const gateLevel = new Map<string, number>();

    for (let pass = 0; pass < this.data.gates.length; pass++) {
      for (const g of this.data.gates) {
        const lvl = 1 + Math.max(0, ...g.inputs.map((inp) => driverLevel.get(inp) ?? 0));
        gateLevel.set(g.id, lvl);
        g.outputs.forEach((out) => driverLevel.set(out, lvl));
      }
    }

    const byLevel = new Map<number, NetlistGate[]>();
    for (const g of this.data.gates) {
      const l = gateLevel.get(g.id) ?? 1;
      const arr = byLevel.get(l) ?? [];
      arr.push(g);
      byLevel.set(l, arr);
    }

    this.boxes = [];
    const outPos = new Map<string, { x: number; y: number }>();
    for (const [lvl, gates] of byLevel.entries()) {
      gates.forEach((gate, idx) => {
        const x = reg.x + 30 + (lvl - 1) * 150;
        const y = reg.y + 52 + idx * 54;
        const w = 104;
        const h = 36;
        this.boxes.push({ gate, x, y, w, h });
        gate.outputs.forEach((o) => outPos.set(o, { x: x + w, y: y + h / 2 }));
      });
    }

    ctx.save();
    ctx.translate(this.panX, this.panY);
    ctx.scale(this.zoom, this.zoom);

    // Draw wires
    for (const b of this.boxes) {
      const selected = b.gate.id === this.selectedGateId;
      for (const inp of b.gate.inputs) {
        const src = outPos.get(inp);
        if (!src) continue;
        ctx.strokeStyle = selected ? "#facc15" : "#475569";
        ctx.lineWidth = selected ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.bezierCurveTo(src.x + 25, src.y, b.x - 25, b.y + b.h / 2, b.x, b.y + b.h / 2);
        ctx.stroke();
      }
    }

    // Draw gate nodes
    ctx.font = "11px monospace";
    for (const b of this.boxes) {
      const selected = b.gate.id === this.selectedGateId;
      ctx.fillStyle = selected ? "#1e3a8a" : "#1e293b";
      ctx.strokeStyle = selected ? "#facc15" : "#38bdf8";
      ctx.lineWidth = selected ? 2 : 1;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(`${b.gate.id}: ${b.gate.type}`, b.x + 6, b.y + 15);
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(`-> ${b.gate.outputs[0] ?? ""}`.slice(0, 14), b.x + 6, b.y + 29);
    }

    ctx.restore();
    endRegionRender(ctx);
  }
}
