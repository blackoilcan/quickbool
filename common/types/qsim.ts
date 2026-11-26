import type {
  Diagnostic,
  LogicValue,
  QuickBOOLArtifactHeader,
} from "./common.ts";

export interface SimulationTestVector {
  index: number;
  cycle?: number;
  inputs: Record<string, LogicValue>;
  expectedOutputs?: Record<string, LogicValue>;
  actualOutputs: Record<string, LogicValue>;
  passed?: boolean;
}

export interface WaveformTrace {
  signal: string;
  kind: "clock" | "input" | "output" | "internal";
  values: LogicValue[];
}

export interface QSIMDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-Simulation";
  mode: "truth_table" | "user_vectors" | "auto_vectors" | "sequential";
  summary: {
    totalCases: number;
    passed: number;
    failed: number;
    hasCombinationalLoop: boolean;
    undefinedOutputCount: number;
  };
  testVectors: SimulationTestVector[];
  waveforms: WaveformTrace[];
  errors: Diagnostic[];
}
