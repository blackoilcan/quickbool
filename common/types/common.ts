export type ArtifactFormat =
  | "QuickBOOL-AST"
  | "QuickBOOL-Netlist"
  | "QuickBOOL-Simulation"
  | "QuickBOOL-TransistorNetlist"
  | "QuickBOOL-Layout"
  | "QuickBOOL-PhysicalReport"
  | "QuickBOOL-Mask";

export interface QuickBOOLArtifactHeader {
  format: ArtifactFormat;
  version: "1.0";
  generatedBy: string;
  timestamp: string;
  sourceFile?: string;
}

export interface SourceLocation {
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
}

export interface Diagnostic {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  location?: SourceLocation;
  componentId?: string;
}

export type LogicValue = "0" | "1" | "X" | "Z";

export type SignalKind = "input" | "output" | "wire" | "reg" | "const";

export type BooleanOperator =
  | "NOT"
  | "AND"
  | "OR"
  | "XOR"
  | "XNOR"
  | "NAND"
  | "NOR"
  | "IMPLIES"
  | "EQUIV";

export type ArithmeticOperator =
  | "ADD"
  | "SUB"
  | "MUL"
  | "DIV"
  | "MOD"
  | "SHL"
  | "SHR"
  | "EQ"
  | "NEQ"
  | "LT"
  | "GT"
  | "LTE"
  | "GTE";

export type PrimitiveGateType =
  | "INV"
  | "BUF"
  | "AND2"
  | "AND3"
  | "OR2"
  | "OR3"
  | "NAND2"
  | "NAND3"
  | "NOR2"
  | "NOR3"
  | "XOR2"
  | "XNOR2"
  | "MUX2"
  | "DEMUX"
  | "DFF"
  | "LATCH"
  | "TRI_STATE_BUFFER";

export interface TimingConstraints {
  clockPeriodPs?: number;
  inputDelayPs?: number;
  outputDelayPs?: number;
  maxDelayPs?: number;
  minDelayPs?: number;
  setupTimePs?: number;
  holdTimePs?: number;
}

export interface PowerConstraints {
  maxDynamicPowerMw?: number;
  maxStaticPowerMw?: number;
  supplyVoltageV?: number;
}

export interface PhysicalConstraints {
  maxAreaUm2?: number;
  maxWireLengthUm?: number;
  maxFanout?: number;
  maxTransitionPs?: number;
  minSpacingNm?: number;
}

export interface DesignConstraints {
  timing?: TimingConstraints;
  power?: PowerConstraints;
  physical?: PhysicalConstraints;
}
