import type { CanvasRegion, QNLDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

export class Stage4NetlistOptimizerVisualizer implements QuickBOOLVisualizer<QNLDocument> {
  private data: QNLDocument | null = null;

  setData(data: QNLDocument): void {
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
      ctx.fillText("Stage 4: No optimized .qnl loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    const rep = this.data.optimizationReport;
    ctx.fillStyle = "#a78bfa";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 4 Netlist Opt | Gates: ${rep?.originalGateCount ?? 0} -> ${rep?.optimizedGateCount ?? this.data.gates.length} | Levels: ${rep?.logicLevels ?? 0} | Delay: ${rep?.estimatedCriticalPathDelayPs ?? 0}ps`,
      reg.x + 16,
      reg.y + 24,
    );

    const crit = new Set(rep?.criticalPathGateIds ?? []);
    let y = reg.y + 56;
    ctx.font = "12px monospace";
    for (const g of this.data.gates) {
      if (y > reg.y + reg.height - 16) break;
      const isCrit = crit.has(g.id);
      ctx.fillStyle = isCrit ? "#fb7185" : "#38bdf8";
      ctx.fillText(
        `${isCrit ? "[CRIT]" : "      "} ${g.id} (${g.type}) L${g.level ?? 1} : [${g.inputs.join(", ")}] -> ${g.outputs.join(", ")}`,
        reg.x + 16,
        y,
      );
      y += 20;
    }

    endRegionRender(ctx);
  }
}
