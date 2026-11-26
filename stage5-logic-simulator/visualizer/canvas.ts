import type { CanvasRegion, QSIMDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

export class Stage5LogicSimVisualizer implements QuickBOOLVisualizer<QSIMDocument> {
  private data: QSIMDocument | null = null;

  setData(data: QSIMDocument): void {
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
      ctx.fillText("Stage 5: No .qsim simulation data loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    const s = this.data.summary;
    ctx.fillStyle = s.failed === 0 ? "#4ade80" : "#f87171";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 5 Logic Sim (${this.data.mode}) | Cases: ${s.totalCases} | Pass: ${s.passed} | Fail: ${s.failed}`,
      reg.x + 16,
      reg.y + 24,
    );

    const labelW = 120;
    const stepW = Math.max(24, Math.min(56, (reg.width - labelW - 32) / Math.max(1, s.totalCases)));
    let y = reg.y + 56;

    for (const trace of this.data.waveforms) {
      if (y > reg.y + reg.height - 28) break;
      ctx.fillStyle = trace.kind === "clock" ? "#facc15" : trace.kind === "output" ? "#38bdf8" : "#cbd5e1";
      ctx.font = "12px monospace";
      ctx.fillText(trace.signal.slice(0, 14), reg.x + 16, y + 14);

      ctx.strokeStyle = trace.kind === "clock" ? "#facc15" : trace.kind === "output" ? "#38bdf8" : "#4ade80";
      ctx.lineWidth = 2;
      ctx.beginPath();
      trace.values.forEach((val, idx) => {
        const x = reg.x + labelW + idx * stepW;
        const yLevel = val === "1" ? y : val === "0" ? y + 18 : y + 9;
        if (idx === 0) {
          ctx.moveTo(x, yLevel);
        } else {
          const prevVal = trace.values[idx - 1];
          const prevY = prevVal === "1" ? y : prevVal === "0" ? y + 18 : y + 9;
          if (prevY !== yLevel) ctx.lineTo(x, prevY);
          ctx.lineTo(x, yLevel);
        }
        ctx.lineTo(x + stepW, yLevel);
      });
      ctx.stroke();
      y += 32;
    }

    endRegionRender(ctx);
  }
}
