export interface CanvasRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface QuickBOOLVisualizer<T = unknown> {
  setData(data: T): void;
  render(canvas: HTMLCanvasElement, region?: CanvasRegion): void;
  clear(): void;
  resize(width: number, height: number): void;
}
