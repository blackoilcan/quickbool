import type {
  DesignConstraints,
  Diagnostic,
  PrimitiveGateType,
  QuickBOOLArtifactHeader,
} from "./common.ts";

export interface NetlistPort {
  name: string;
  width: number;
  bits: string[];
}

export interface NetlistNet {
  name: string;
  driver: string | null;
  sinks: string[];
  capacitanceFf?: number;
}

export interface NetlistGate {
  id: string;
  type: PrimitiveGateType;
  inputs: string[];
  outputs: string[];
  clock?: string;
  reset?: string;
  enable?: string;
  modulePath?: string;
  level?: number;
}

export interface NetlistCapacitor {
  id: string;
  node: string;
  capacitanceFf: number;
}

export interface NetlistOptimizationReport {
  originalGateCount: number;
  optimizedGateCount: number;
  logicLevels: number;
  maxFanout: number;
  estimatedCriticalPathDelayPs: number;
  estimatedAreaUm2: number;
  removedGateIds: string[];
  mergedNets: Array<{ from: string; to: string }>;
  criticalPathGateIds: string[];
  passesApplied: string[];
}

export interface QNLDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-Netlist";
  topModule: string;
  inputs: NetlistPort[];
  outputs: NetlistPort[];
  clocks: string[];
  nets: NetlistNet[];
  gates: NetlistGate[];
  capacitors: NetlistCapacitor[];
  constraints: DesignConstraints;
  diagnostics?: Diagnostic[];
  optimizationReport?: NetlistOptimizationReport;
}
