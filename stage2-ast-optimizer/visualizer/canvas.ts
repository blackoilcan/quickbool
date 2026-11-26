import type { CanvasRegion, QASTDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";
import { serializeExpr } from "../src/processor.ts";

export interface Stage2ComparisonData {
  original?: QASTDocument;
  optimized: QASTDocument;
}

export class Stage2ASTOptimizerVisualizer implements QuickBOOLVisualizer<Stage2ComparisonData> {
  private data: Stage2ComparisonData | null = null;

  setData(data: Stage2ComparisonData): void {
    this.data = data;
  }

  clear(): void {
    this.data = null;
  }

  resize(_width: number, _height: number): void {}

  render(canvas: HTMLCanvasElement, region?: CanvasRegion): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reg = resolveCanvasRegion(canvas, region);
    beginRegionRender(ctx, reg, "#0f172a");
    drawGrid(ctx, reg, 24);

    if (!this.data) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px monospace";
      ctx.fillText("Stage 2: No AST optimization data loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    const rep = this.data.optimized.optimizationReport;
    ctx.fillStyle = "#34d399";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 2 AST Optimizer | Eliminated: ${rep?.eliminatedNodes ?? 0} nodes | Depth -${rep?.estimatedDepthReduction ?? 0} | CSE: ${rep?.commonSubexpressionsDetected ?? 0}`,
      reg.x + 16,
      reg.y + 24,
    );

    const halfW = Math.floor(reg.width / 2);
    ctx.strokeStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(reg.x + halfW, reg.y + 36);
    ctx.lineTo(reg.x + halfW, reg.y + reg.height);
    ctx.stroke();

    ctx.font = "bold 12px monospace";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText("Original AST Expressions", reg.x + 16, reg.y + 50);
    ctx.fillText("Optimized AST Expressions", reg.x + halfW + 16, reg.y + 50);

    const simplifiedSet = new Set(rep?.simplifiedTargets ?? []);
    const origStmts = (this.data.original?.statements ?? []).filter((s) => s.type === "Assignment");
    const optStmts = this.data.optimized.statements.filter((s) => s.type === "Assignment");

    ctx.font = "12px monospace";
    let y = reg.y + 74;
    for (let i = 0; i < Math.max(origStmts.length, optStmts.length); i++) {
      if (y > reg.y + reg.height - 14) break;
      const o = origStmts[i];
      const n = optStmts[i];
      if (o && o.type === "Assignment") {
        ctx.fillStyle = simplifiedSet.has(o.target.name) ? "#f87171" : "#cbd5e1";
        ctx.fillText(`${o.target.name} = ${serializeExpr(o.expression)}`.slice(0, 48), reg.x + 16, y);
      }
      if (n && n.type === "Assignment") {
        ctx.fillStyle = simplifiedSet.has(n.target.name) ? "#4ade80" : "#cbd5e1";
        ctx.fillText(`${n.target.name} = ${serializeExpr(n.expression)}`.slice(0, 48), reg.x + halfW + 16, y);
      }
      y += 20;
    }

    endRegionRender(ctx);
  }
}
