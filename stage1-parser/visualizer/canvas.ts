import type { CanvasRegion, QASTDocument, QuickBOOLVisualizer } from "../../common/types/index.ts";
import { beginRegionRender, drawGrid, endRegionRender, resolveCanvasRegion } from "../../common/utilities/canvas_helpers.ts";

interface TreeNodeItem {
  id: string;
  label: string;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  line?: number;
  y?: number;
}

export class Stage1ParserVisualizer implements QuickBOOLVisualizer<QASTDocument> {
  private data: QASTDocument | null = null;
  private collapsedIds = new Set<string>();
  private lastItems: TreeNodeItem[] = [];

  setData(data: QASTDocument): void {
    this.data = data;
  }

  toggleNode(id: string): void {
    if (this.collapsedIds.has(id)) {
      this.collapsedIds.delete(id);
    } else {
      this.collapsedIds.add(id);
    }
  }

  hitTest(y: number): string | null {
    const hit = this.lastItems.find((item) => item.y !== undefined && y >= item.y - 12 && y <= item.y + 8);
    return hit?.hasChildren ? hit.id : null;
  }

  clear(): void {
    this.data = null;
    this.lastItems = [];
  }

  resize(_width: number, _height: number): void {
    // Responsive layout computed on render
  }

  render(canvas: HTMLCanvasElement, region?: CanvasRegion): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reg = resolveCanvasRegion(canvas, region);
    beginRegionRender(ctx, reg, "#0f172a");
    drawGrid(ctx, reg, 24);

    if (!this.data) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "14px monospace";
      ctx.fillText("Stage 1: No .qast data loaded", reg.x + 20, reg.y + 32);
      endRegionRender(ctx);
      return;
    }

    // Header
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 14px monospace";
    ctx.fillText(
      `Stage 1 AST (${this.data.signals.length} signals, ${this.data.modules.length} modules, ${this.data.tokens?.length ?? 0} tokens)`,
      reg.x + 16,
      reg.y + 24,
    );

    const items: TreeNodeItem[] = [];
    const addNode = (id: string, label: string, depth: number, children?: () => void, line?: number) => {
      const expanded = !this.collapsedIds.has(id);
      items.push({ id, label, depth, hasChildren: Boolean(children), expanded, line });
      if (children && expanded) children();
    };

    addNode("root", "Program", 0, () => {
      addNode("signals", `Signals (${this.data!.signals.length})`, 1, () => {
        for (const s of this.data!.signals) {
          addNode(`sig:${s.name}`, `${s.kind} ${s.name}: bit[${s.width}]`, 2, undefined, s.location?.line);
        }
      });
      if (this.data!.functions.length > 0) {
        addNode("funcs", `Functions (${this.data!.functions.length})`, 1, () => {
          for (const f of this.data!.functions) {
            addNode(`fn:${f.name}`, `function ${f.name}(${f.params.length} args)`, 2, undefined, f.location?.line);
          }
        });
      }
      if (this.data!.modules.length > 0) {
        addNode("mods", `Modules (${this.data!.modules.length})`, 1, () => {
          for (const m of this.data!.modules) {
            addNode(`mod:${m.name}`, `module ${m.name} (${m.statements.length} stmts)`, 2, undefined, m.location?.line);
          }
        });
      }
      addNode("stmts", `Top Statements (${this.data!.statements.length})`, 1, () => {
        this.data!.statements.forEach((st, idx) => {
          addNode(`st:${idx}`, `${st.type}`, 2, undefined, st.location?.line);
        });
      });
    });

    let y = reg.y + 52;
    ctx.font = "12px monospace";
    for (const item of items) {
      if (y > reg.y + reg.height - 12) break;
      item.y = y;
      const x = reg.x + 20 + item.depth * 20;
      const prefix = item.hasChildren ? (item.expanded ? "[-] " : "[+] ") : "• ";
      ctx.fillStyle = item.hasChildren ? "#facc15" : "#e2e8f0";
      ctx.fillText(`${prefix}${item.label}`, x, y);
      if (item.line !== undefined) {
        ctx.fillStyle = "#64748b";
        ctx.fillText(`L${item.line}`, reg.x + reg.width - 54, y);
      }
      y += 20;
    }

    this.lastItems = items;
    endRegionRender(ctx);
  }
}
