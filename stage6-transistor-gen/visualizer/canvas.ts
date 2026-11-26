import type { CanvasRegion, QTNDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

export class Stage6TransistorVisualizer implements QuickBOOLVisualizer<QTNDocument> {
  private data: QTNDocument | null = null;

  setData(data: QTNDocument): void {
    this.data = data;
  }

  clear(): void {
    this.data = null;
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
      ctx.fillText("Stage 6: No .qtn transistor netlist loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    ctx.fillStyle = "#f472b6";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 6 CMOS Transistors (${this.data.transistors.length} devices, ${this.data.gateGroups.length} gates) | VDD=${this.data.technology.supplyVoltageV}V`,
      reg.x + 16,
      reg.y + 24,
    );

    // VDD & GND rails
    const railYTop = reg.y + 52;
    const railYBot = reg.y + reg.height - 28;
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(reg.x + 16, railYTop);
    ctx.lineTo(reg.x + reg.width - 16, railYTop);
    ctx.stroke();
    ctx.fillStyle = "#ef4444";
    ctx.font = "11px monospace";
    ctx.fillText("VDD", reg.x + 18, railYTop - 6);

    ctx.strokeStyle = "#22c55e";
    ctx.beginPath();
    ctx.moveTo(reg.x + 16, railYBot);
    ctx.lineTo(reg.x + reg.width - 16, railYBot);
    ctx.stroke();
    ctx.fillStyle = "#22c55e";
    ctx.fillText("GND", reg.x + 18, railYBot + 14);

    const txById = new Map(this.data.transistors.map((t) => [t.id, t]));
    let x = reg.x + 24;
    for (const grp of this.data.gateGroups) {
      if (x > reg.x + reg.width - 120) break;
      const txs = grp.transistorIds.map((id) => txById.get(id)!).filter(Boolean);
      const pmos = txs.filter((t) => t.type === "PMOS");
      const nmos = txs.filter((t) => t.type === "NMOS");
      const boxW = Math.max(96, Math.max(pmos.length, nmos.length) * 32 + 20);
      const boxH = railYBot - railYTop - 24;

      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 1;
      ctx.strokeRect(x, railYTop + 12, boxW, boxH);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillText(`${grp.gateId} (${grp.gateType})`, x + 6, railYTop + 26);

      pmos.forEach((t, idx) => {
        const txX = x + 10 + idx * 32;
        const txY = railYTop + 44;
        ctx.fillStyle = "#a855f7";
        ctx.fillRect(txX, txY, 24, 24);
        ctx.fillStyle = "#fff";
        ctx.fillText("P", txX + 8, txY + 16);
      });

      nmos.forEach((t, idx) => {
        const txX = x + 10 + idx * 32;
        const txY = railYBot - 60;
        ctx.fillStyle = "#3b82f6";
        ctx.fillRect(txX, txY, 24, 24);
        ctx.fillStyle = "#fff";
        ctx.fillText("N", txX + 8, txY + 16);
      });

      x += boxW + 16;
    }

    endRegionRender(ctx);
  }
}
