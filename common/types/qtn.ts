import type {
  DesignConstraints,
  Diagnostic,
  PrimitiveGateType,
  QuickBOOLArtifactHeader,
} from "./common.ts";
import type { NetlistCapacitor } from "./qnl.ts";

export interface CMOSTechnologySpec {
  name: string;
  supplyVoltageV: number;
  nominalLengthNm: number;
  nmosNominalWidthNm: number;
  pmosNominalWidthNm: number;
  vthNmosV: number;
  vthPmosV: number;
  nmosOnResistanceOhm: number;
  pmosOnResistanceOhm: number;
  gateCapacitanceFf: number;
  staticLeakageNwPerTransistor: number;
}

export interface TransistorDevice {
  id: string;
  type: "NMOS" | "PMOS";
  gate: string;
  drain: string;
  source: string;
  body: string;
  widthNm: number;
  lengthNm: number;
  modelRef: string;
  gateGroupId: string;
}

export interface TransistorGateGroup {
  gateId: string;
  gateType: PrimitiveGateType;
  transistorIds: string[];
  inputs: string[];
  outputs: string[];
  internalNodes: string[];
}

export interface QTNDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-TransistorNetlist";
  technology: CMOSTechnologySpec;
  rails: {
    vdd: string;
    gnd: string;
  };
  primaryInputs: string[];
  primaryOutputs: string[];
  clocks: string[];
  nodes: string[];
  gateGroups: TransistorGateGroup[];
  transistors: TransistorDevice[];
  capacitors: NetlistCapacitor[];
  constraints: DesignConstraints;
  diagnostics?: Diagnostic[];
}
