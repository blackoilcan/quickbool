import type { CanvasRegion } from "../types/index.ts";

export function resolveCanvasRegion(
  canvas: HTMLCanvasElement,
  region?: CanvasRegion,
): CanvasRegion {
  if (region) return region;
  return { x: 0, y: 0, width: canvas.width, height: canvas.height };
}

export function beginRegionRender(
  ctx: CanvasRenderingContext2D,
  region: CanvasRegion,
  backgroundColor = "#0f172a",
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(region.x, region.y, region.width, region.height);
  ctx.clip();
  ctx.fillStyle = backgroundColor;
  ctx.fillRect(region.x, region.y, region.width, region.height);
}

export function endRegionRender(ctx: CanvasRenderingContext2D): void {
  ctx.restore();
}

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  region: CanvasRegion,
  spacing = 24,
  color = "rgba(148, 163, 184, 0.12)",
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let x = region.x; x <= region.x + region.width; x += spacing) {
    ctx.beginPath();
    ctx.moveTo(x, region.y);
    ctx.lineTo(x, region.y + region.height);
    ctx.stroke();
  }
  for (let y = region.y; y <= region.y + region.height; y += spacing) {
    ctx.beginPath();
    ctx.moveTo(region.x, y);
    ctx.lineTo(region.x + region.width, y);
    ctx.stroke();
  }
  ctx.restore();
}
