import type { CanvasRegion, QLAYDocument, QuickBOOLVisualizer, RoutingLayerName } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

export class Stage7LayoutVisualizer implements QuickBOOLVisualizer<QLAYDocument> {
  private data: QLAYDocument | null = null;
  private visibleLayers = new Set<RoutingLayerName>(["DIFF", "POLY", "M1", "M2"]);
  private highlightedNet: string | null = null;
  private zoom = 1;
  private panX = 0;
  private panY = 0;

  setData(data: QLAYDocument): void {
    this.data = data;
  }

  toggleLayer(layer: RoutingLayerName): void {
    if (this.visibleLayers.has(layer)) this.visibleLayers.delete(layer);
    else this.visibleLayers.add(layer);
  }

  highlightNet(net: string | null): void {
    this.highlightedNet = net;
  }

  setViewport(zoom: number, panX: number, panY: number): void {
    this.zoom = Math.max(0.25, Math.min(8, zoom));
    this.panX = panX;
    this.panY = panY;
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
      ctx.fillText("Stage 7: No .qlay physical layout loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    const scale = Math.min(
      (reg.width - 48) / Math.max(1, this.data.dimensions.widthUm),
      (reg.height - 64) / Math.max(1, this.data.dimensions.heightUm),
    );

    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 7 Layout | ${this.data.dimensions.widthUm}x${this.data.dimensions.heightUm}um (${this.data.dimensions.areaUm2}um2) | Wire: ${this.data.congestionMetrics.totalWireLengthUm}um | DRC: ${this.data.drcViolations.length}`,
      reg.x + 16,
      reg.y + 24,
    );

    ctx.save();
    ctx.translate(reg.x + 24 + this.panX, reg.y + 44 + this.panY);
    ctx.scale(scale * this.zoom, scale * this.zoom);

    // Power rails
    if (this.visibleLayers.has("M1")) {
      for (const rail of this.data.powerRails) {
        ctx.fillStyle = rail.net === "VDD" ? "rgba(239, 68, 68, 0.65)" : "rgba(34, 197, 94, 0.65)";
        ctx.fillRect(rail.xUm, rail.yUm, rail.widthUm, rail.heightUm);
      }
    }

    // Transistors & Capacitors
    if (this.visibleLayers.has("DIFF")) {
      for (const comp of this.data.components) {
        ctx.fillStyle = comp.kind === "PMOS" ? "rgba(168, 85, 247, 0.7)" : comp.kind === "NMOS" ? "rgba(59, 130, 246, 0.7)" : "rgba(250, 204, 21, 0.7)";
        ctx.fillRect(comp.xUm, comp.yUm, comp.widthUm, comp.heightUm);
      }
    }

    // Routed wires
    for (const rn of this.data.routedNets) {
      const isHi = this.highlightedNet === rn.net;
      for (const seg of rn.segments) {
        if (!this.visibleLayers.has(seg.layer)) continue;
        ctx.strokeStyle = isHi ? "#facc15" : seg.layer === "M1" ? "#38bdf8" : "#ec407a";
        ctx.lineWidth = Math.max(0.08, seg.widthUm);
        ctx.beginPath();
        ctx.moveTo(seg.x1Um, seg.y1Um);
        ctx.lineTo(seg.x2Um, seg.y2Um);
        ctx.stroke();
      }
    }

    // DRC violation markers
    for (const v of this.data.drcViolations) {
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 0.15;
      ctx.strokeRect(v.xUm - 0.3, v.yUm - 0.3, 0.6, 0.6);
    }

    ctx.restore();
    endRegionRender(ctx);
  }
}
