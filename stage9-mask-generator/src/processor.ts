import type {
  MaskLayerName,
  MaskShape,
  QLAYDocument,
  QMASKDocument,
  QPHYDocument,
} from "../../common/types/index.ts";
import { MASK_LAYER_DEFINITIONS } from "../../common/tech/cmos_model.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQLAY, validateQPHY } from "../../common/validators/schema_validator.ts";

export function processStage9(qlay: QLAYDocument, qphy: QPHYDocument): QMASKDocument {
  assertValid<QLAYDocument>(qlay, validateQLAY, "QLAY");
  assertValid<QPHYDocument>(qphy, validateQPHY, "QPHY");

  if (qphy.hasCriticalViolations) {
    const failed = qphy.constraintResults.filter((c) => !c.passed).map((c) => c.name).join(", ");
    throw new Error(
      `Stage 9 refused to generate verified mask: unresolved critical physical violations (${failed || "DRC/Timing/SI"}).`,
    );
  }

  const shapes: MaskShape[] = [];
  const mappings: Array<{ layoutComponentId: string; maskShapeIds: string[] }> = [];
  let shapeCounter = 0;

  const addRect = (
    layer: MaskLayerName,
    xNm: number,
    yNm: number,
    wNm: number,
    hNm: number,
    sourceComponentId?: string,
    net?: string,
  ): string => {
    const id = `S${++shapeCounter}`;
    shapes.push({
      id,
      layer,
      kind: "rect",
      coords: [Math.round(xNm), Math.round(yNm), Math.max(20, Math.round(wNm)), Math.max(20, Math.round(hNm))],
      ...(sourceComponentId ? { sourceComponentId } : {}),
      ...(net ? { net } : {}),
    });
    return id;
  };

  // Convert placed transistors into CMOS fabrication layers
  for (const comp of qlay.components) {
    const x = comp.xUm * 1000;
    const y = comp.yUm * 1000;
    const w = comp.widthUm * 1000;
    const h = comp.heightUm * 1000;
    const created: string[] = [];

    if (comp.kind === "PMOS" || comp.kind === "NMOS") {
      if (comp.kind === "PMOS") {
        created.push(addRect("N_WELL", x - 150, y - 150, w + 300, h + 300, comp.id));
        created.push(addRect("P_IMPLANT", x - 60, y - 60, w + 120, h + 120, comp.id));
      } else {
        created.push(addRect("N_IMPLANT", x - 60, y - 60, w + 120, h + 120, comp.id));
      }
      // Active diffusion
      created.push(addRect("ACTIVE_DIFF", x, y, w, h, comp.id));
      // Polysilicon gate strip (extends 80nm above/below active)
      created.push(addRect("POLYSILICON", x + w * 0.4, y - 80, Math.max(100, w * 0.2), h + 160, comp.id));
      // Source & Drain contacts
      created.push(addRect("CONTACT", x + 50, y + h * 0.35, 80, 80, comp.id));
      created.push(addRect("CONTACT", x + w - 130, y + h * 0.35, 80, 80, comp.id));
    } else {
      // Capacitor top/bottom plate on M1/M2
      created.push(addRect("METAL1", x, y, w, h, comp.id));
      created.push(addRect("METAL2", x + 50, y + 50, w - 100, h - 100, comp.id));
    }
    mappings.push({ layoutComponentId: comp.id, maskShapeIds: created });
  }

  // Power rails on Metal 1
  for (const rail of qlay.powerRails) {
    addRect("METAL1", rail.xUm * 1000, rail.yUm * 1000, rail.widthUm * 1000, rail.heightUm * 1000, rail.net, rail.net);
  }

  // Routed signal wires & vias
  for (const rn of qlay.routedNets) {
    for (const seg of rn.segments) {
      const layer: MaskLayerName = seg.layer === "M2" ? "METAL2" : seg.layer === "POLY" ? "POLYSILICON" : "METAL1";
      const minX = Math.min(seg.x1Um, seg.x2Um) * 1000;
      const minY = Math.min(seg.y1Um, seg.y2Um) * 1000;
      const dx = Math.abs(seg.x2Um - seg.x1Um) * 1000;
      const dy = Math.abs(seg.y2Um - seg.y1Um) * 1000;
      const wireW = seg.widthUm * 1000;
      addRect(layer, minX - wireW / 2, minY - wireW / 2, dx + wireW, dy + wireW, undefined, rn.net);
    }
    for (const via of rn.vias) {
      addRect("VIA", via.xUm * 1000 - 60, via.yUm * 1000 - 60, 120, 120, undefined, rn.net);
    }
  }

  const widthNm = Math.round(qlay.dimensions.widthUm * 1000);
  const heightNm = Math.round(qlay.dimensions.heightUm * 1000);

  // Generate per-layer SVG exports
  const svgExports = {} as Record<MaskLayerName, string>;
  for (const def of MASK_LAYER_DEFINITIONS) {
    const layerShapes = shapes.filter((s) => s.layer === def.name);
    const rects = layerShapes
      .map((s) => `<rect id="${s.id}" x="${s.coords[0]}" y="${s.coords[1]}" width="${s.coords[2]}" height="${s.coords[3]}" fill="${def.colorHex}" fill-opacity="0.7" />`)
      .join("\n  ");
    svgExports[def.name] = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widthNm} ${heightNm}">\n  ${rects}\n</svg>`;
  }

  return {
    ...createHeader("QuickBOOL-Mask", "stage9-mask-generator", qlay.sourceFile),
    verified: true,
    technology: "QuickBOOL-EduCMOS-100nm",
    dimensions: { widthNm, heightNm },
    layers: MASK_LAYER_DEFINITIONS,
    shapes,
    layoutToMaskMappings: mappings,
    geometricChecks: {
      passed: qlay.drcViolations.length === 0,
      warnings: [],
      errors: [],
    },
    svgExports,
  };
}
