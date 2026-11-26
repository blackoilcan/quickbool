import type {
  DesignConstraints,
  Diagnostic,
  QuickBOOLArtifactHeader,
} from "./common.ts";

export interface GateTimingDetail {
  gateId: string;
  gateType: string;
  gateDelayPs: number;
  wireDelayPs: number;
  transitionTimePs: number;
  arrivalTimePs: number;
}

export interface BlockPowerDetail {
  gateId: string;
  gateType: string;
  switchingActivity: number;
  effectiveCapacitanceFf: number;
  dynamicPowerMw: number;
  staticPowerMw: number;
}

export interface ConstraintCheckResult {
  category: "timing" | "power" | "physical" | "signal_integrity";
  name: string;
  limit: number;
  actual: number;
  unit: string;
  passed: boolean;
  severity: "info" | "warning" | "critical";
}

export interface QPHYDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-PhysicalReport";
  timing: {
    estimatedDelayPs: number;
    criticalPathGateIds: string[];
    criticalPathNets: string[];
    gateDetails: GateTimingDetail[];
    setupViolations: Diagnostic[];
    holdViolations: Diagnostic[];
    maxTransitionPs: number;
  };
  power: {
    switchingFrequencyGhz: number;
    supplyVoltageV: number;
    estimatedDynamicPowerMw: number;
    estimatedStaticPowerMw: number;
    totalEstimatedPowerMw: number;
    blockPower: BlockPowerDetail[];
  };
  signalIntegrity: {
    crosstalkWarnings: Diagnostic[];
    siViolations: Diagnostic[];
    maxCrosstalkMv: number;
  };
  areaUm2: number;
  maxWireLengthUm: number;
  maxFanout: number;
  constraints: DesignConstraints;
  constraintResults: ConstraintCheckResult[];
  hasCriticalViolations: boolean;
}
