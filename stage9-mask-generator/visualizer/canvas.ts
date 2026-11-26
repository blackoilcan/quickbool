import type { CanvasRegion, MaskLayerName, QMASKDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

export class Stage9MaskVisualizer implements QuickBOOLVisualizer<QMASKDocument> {
  private data: QMASKDocument | null = null;
  private visibleLayers = new Set<MaskLayerName>([
    "N_WELL",
    "ACTIVE_DIFF",
    "POLYSILICON",
    "N_IMPLANT",
    "P_IMPLANT",
    "CONTACT",
    "METAL1",
    "VIA",
    "METAL2",
  ]);
  private zoom = 1;
  private panX = 0;
  private panY = 0;

  setData(data: QMASKDocument): void {
    this.data = data;
  }

  toggleLayer(layer: MaskLayerName): void {
    if (this.visibleLayers.has(layer)) this.visibleLayers.delete(layer);
    else this.visibleLayers.add(layer);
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
      ctx.fillText("Stage 9: No .qmask lithography mask loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    ctx.fillStyle = "#34d399";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 9 Lithography Mask (${this.data.shapes.length} shapes, ${this.data.dimensions.widthNm}x${this.data.dimensions.heightNm}nm)`,
      reg.x + 16,
      reg.y + 24,
    );

    const scale = Math.min(
      (reg.width - 48) / Math.max(1, this.data.dimensions.widthNm),
      (reg.height - 64) / Math.max(1, this.data.dimensions.heightNm),
    );
    const colorMap = new Map(this.data.layers.map((l) => [l.name, l.colorHex]));

    ctx.save();
    ctx.translate(reg.x + 24 + this.panX, reg.y + 44 + this.panY);
    ctx.scale(scale * this.zoom, scale * this.zoom);

    for (const def of this.data.layers) {
      if (!this.visibleLayers.has(def.name)) continue;
      ctx.fillStyle = colorMap.get(def.name) ?? "#fff";
      ctx.globalAlpha = 0.55;
      for (const s of this.data.shapes) {
        if (s.layer !== def.name) continue;
        if (s.kind === "rect") {
          ctx.fillRect(s.coords[0], s.coords[1], s.coords[2], s.coords[3]);
        }
      }
    }

    ctx.restore();
    endRegionRender(ctx);
  }
}
