import type { Diagnostic, QuickBOOLArtifactHeader } from "./common.ts";

export type MaskLayerName =
  | "N_WELL"
  | "ACTIVE_DIFF"
  | "POLYSILICON"
  | "N_IMPLANT"
  | "P_IMPLANT"
  | "CONTACT"
  | "METAL1"
  | "VIA"
  | "METAL2";

export interface MaskLayerDefinition {
  name: MaskLayerName;
  purpose: string;
  colorHex: string;
  gdsLayerNumber: number;
}

export interface MaskShape {
  id: string;
  layer: MaskLayerName;
  kind: "rect" | "polygon";
  /** For rect: [xNm, yNm, widthNm, heightNm]. For polygon: flat [x1, y1, x2, y2, ...]. */
  coords: number[];
  sourceComponentId?: string;
  net?: string;
}

export interface QMASKDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-Mask";
  verified: boolean;
  technology: string;
  dimensions: {
    widthNm: number;
    heightNm: number;
  };
  layers: MaskLayerDefinition[];
  shapes: MaskShape[];
  layoutToMaskMappings: Array<{
    layoutComponentId: string;
    maskShapeIds: string[];
  }>;
  geometricChecks: {
    passed: boolean;
    warnings: Diagnostic[];
    errors: Diagnostic[];
  };
  svgExports?: Record<MaskLayerName, string>;
}
