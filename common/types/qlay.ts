import type {
  DesignConstraints,
  Diagnostic,
  QuickBOOLArtifactHeader,
} from "./common.ts";

export type RoutingLayerName = "M1" | "M2" | "POLY" | "DIFF";

export interface PlacedTerminal {
  name: string;
  net: string;
  xUm: number;
  yUm: number;
  layer: RoutingLayerName;
}

export interface PlacedComponent {
  id: string;
  gateGroupId: string;
  kind: "NMOS" | "PMOS" | "CAPACITOR";
  xUm: number;
  yUm: number;
  widthUm: number;
  heightUm: number;
  terminals: PlacedTerminal[];
}

export interface WireSegment {
  x1Um: number;
  y1Um: number;
  x2Um: number;
  y2Um: number;
  widthUm: number;
  layer: RoutingLayerName;
}

export interface ViaPoint {
  xUm: number;
  yUm: number;
  fromLayer: RoutingLayerName;
  toLayer: RoutingLayerName;
}

export interface RoutedNet {
  net: string;
  segments: WireSegment[];
  vias: ViaPoint[];
  totalLengthUm: number;
  bendCount: number;
}

export interface NetParasitics {
  net: string;
  wireResistanceOhm: number;
  wireCapacitanceFf: number;
  couplingCapacitanceFf: number;
  loadCapacitanceFf: number;
  crosstalkScore: number;
  adjacentNets: string[];
}

export interface DRCViolation {
  code: string;
  message: string;
  xUm: number;
  yUm: number;
  net?: string;
  componentId?: string;
}

export interface QLAYDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-Layout";
  dimensions: {
    widthUm: number;
    heightUm: number;
    areaUm2: number;
  };
  layers: RoutingLayerName[];
  powerRails: Array<{
    net: string;
    xUm: number;
    yUm: number;
    widthUm: number;
    heightUm: number;
    layer: RoutingLayerName;
  }>;
  components: PlacedComponent[];
  routedNets: RoutedNet[];
  parasitics: NetParasitics[];
  drcViolations: DRCViolation[];
  congestionMetrics: {
    maxTrackDensity: number;
    averageTrackDensity: number;
    totalWireLengthUm: number;
  };
  constraints: DesignConstraints;
  diagnostics?: Diagnostic[];
}
