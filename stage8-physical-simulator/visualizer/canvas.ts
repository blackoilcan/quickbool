import type { CanvasRegion, QPHYDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

export class Stage8PhysicalVisualizer implements QuickBOOLVisualizer<QPHYDocument> {
  private data: QPHYDocument | null = null;

  setData(data: QPHYDocument): void {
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
      ctx.fillText("Stage 8: No .qphy physical report loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    ctx.fillStyle = this.data.hasCriticalViolations ? "#f87171" : "#4ade80";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 8 Physical Sim | Delay: ${this.data.timing.estimatedDelayPs}ps | Power: ${this.data.power.totalEstimatedPowerMw}mW | Area: ${this.data.areaUm2}um2`,
      reg.x + 16,
      reg.y + 24,
    );

    // Delay heatmap bars per gate
    const maxArr = Math.max(1, this.data.timing.estimatedDelayPs);
    const critSet = new Set(this.data.timing.criticalPathGateIds);
    let y = reg.y + 54;
    ctx.font = "12px monospace";

    for (const gd of this.data.timing.gateDetails) {
      if (y > reg.y + reg.height - 90) break;
      const barW = Math.max(8, ((gd.gateDelayPs + gd.wireDelayPs) / maxArr) * (reg.width - 240));
      ctx.fillStyle = critSet.has(gd.gateId) ? "#fb7185" : "#38bdf8";
      ctx.fillText(`${gd.gateId} (${gd.gateType})`, reg.x + 16, y + 12);
      ctx.fillRect(reg.x + 150, y + 2, barW, 12);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillText(`${(gd.gateDelayPs + gd.wireDelayPs).toFixed(1)}ps`, reg.x + 158 + barW, y + 12);
      y += 22;
    }

    // Constraint results footer
    let cy = reg.y + reg.height - 70;
    for (const cr of this.data.constraintResults) {
      if (cy > reg.y + reg.height - 10) break;
      ctx.fillStyle = cr.passed ? "#4ade80" : "#f87171";
      ctx.fillText(
        `[${cr.passed ? "PASS" : "FAIL"}] ${cr.name}: ${cr.actual}${cr.unit} (limit ${cr.limit}${cr.unit})`,
        reg.x + 16,
        cy,
      );
      cy += 18;
    }

    endRegionRender(ctx);
  }
}
