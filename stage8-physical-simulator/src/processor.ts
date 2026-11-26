import type {
  BlockPowerDetail,
  ConstraintCheckResult,
  Diagnostic,
  GateTimingDetail,
  QLAYDocument,
  QPHYDocument,
  QTNDocument,
} from "../../common/types/index.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQLAY, validateQTN } from "../../common/validators/schema_validator.ts";

export function processStage8(qlay: QLAYDocument, qtn: QTNDocument): QPHYDocument {
  assertValid<QLAYDocument>(qlay, validateQLAY, "QLAY");
  assertValid<QTNDocument>(qtn, validateQTN, "QTN");

  const constraints = { ...qtn.constraints, ...qlay.constraints };
  const tech = qtn.technology;
  const vdd = constraints.power?.supplyVoltageV ?? tech.supplyVoltageV;
  const clockPeriodPs = constraints.timing?.clockPeriodPs ?? 2000;
  const freqGhz = 1000 / Math.max(1, clockPeriodPs); // 1 / ps in GHz * 1000 -> 1000/ps = GHz

  const parasiticsByNet = new Map(qlay.parasitics.map((p) => [p.net, p]));
  const arrivalByNet = new Map<string, number>();
  const pathByNet = new Map<string, string[]>();
  const netsByPath = new Map<string, string[]>();

  const inputDelayPs = constraints.timing?.inputDelayPs ?? 0;
  for (const inp of qtn.primaryInputs) {
    arrivalByNet.set(inp, inputDelayPs);
    pathByNet.set(inp, []);
    netsByPath.set(inp, [inp]);
  }

  const gateDetails: GateTimingDetail[] = [];
  let maxArrivalPs = 0;
  let maxTransitionPs = 0;
  let criticalPathGateIds: string[] = [];
  let criticalPathNets: string[] = [];

  // Topological RC delay pass
  for (let pass = 0; pass < qtn.gateGroups.length; pass++) {
    for (const grp of qtn.gateGroups) {
      const isSeq = grp.gateType === "DFF" || grp.gateType === "LATCH";
      let worstIn = inputDelayPs;
      let worstGates: string[] = [];
      let worstNets: string[] = [];

      if (!isSeq) {
        for (const inp of grp.inputs) {
          const a = arrivalByNet.get(inp) ?? inputDelayPs;
          if (a >= worstIn) {
            worstIn = a;
            worstGates = pathByNet.get(inp) ?? [];
            worstNets = netsByPath.get(inp) ?? [];
          }
        }
      }

      const outNet = grp.outputs[0];
      const para = parasiticsByNet.get(outNet);
      const cLoadFf = para?.loadCapacitanceFf ?? tech.gateCapacitanceFf;
      const rWireOhm = para?.wireResistanceOhm ?? 1.0;

      // First-order RC model: t_gate = 0.69 * R_on * C_load (in ps: * 1e-3) + intrinsic 10ps
      const rOn = (tech.nmosOnResistanceOhm + tech.pmosOnResistanceOhm) / 2;
      const gateDelayPs = Number((0.69 * rOn * cLoadFf * 1e-3 + 10).toFixed(2));
      const wireDelayPs = Number((rWireOhm * cLoadFf * 1e-3).toFixed(2));
      const transitionTimePs = Number((2.2 * (rOn + rWireOhm) * cLoadFf * 1e-3).toFixed(2));
      const arrivalTimePs = Number((worstIn + gateDelayPs + wireDelayPs).toFixed(2));

      if (pass === qtn.gateGroups.length - 1) {
        gateDetails.push({
          gateId: grp.gateId,
          gateType: grp.gateType,
          gateDelayPs,
          wireDelayPs,
          transitionTimePs,
          arrivalTimePs,
        });
      }

      if (transitionTimePs > maxTransitionPs) maxTransitionPs = transitionTimePs;
      const nextGates = [...worstGates, grp.gateId];
      const nextNets = [...worstNets, outNet];

      for (const o of grp.outputs) {
        arrivalByNet.set(o, arrivalTimePs);
        pathByNet.set(o, nextGates);
        netsByPath.set(o, nextNets);
        if (arrivalTimePs > maxArrivalPs) {
          maxArrivalPs = arrivalTimePs;
          criticalPathGateIds = nextGates;
          criticalPathNets = nextNets;
        }
      }
    }
  }

  const outputDelayPs = constraints.timing?.outputDelayPs ?? 0;
  const estimatedDelayPs = Number((maxArrivalPs + outputDelayPs).toFixed(2));

  // Setup & hold checks for sequential elements
  const setupViolations: Diagnostic[] = [];
  const holdViolations: Diagnostic[] = [];
  const setupTimePs = constraints.timing?.setupTimePs ?? 100;
  const holdTimePs = constraints.timing?.holdTimePs ?? 50;

  for (const grp of qtn.gateGroups) {
    if (grp.gateType === "DFF") {
      const dNet = grp.inputs[0];
      const arr = arrivalByNet.get(dNet) ?? 0;
      if (arr + setupTimePs > clockPeriodPs) {
        setupViolations.push({
          severity: "error",
          code: "SETUP_VIOLATION",
          message: `Setup violation at ${grp.gateId}: arrival ${arr}ps + setup ${setupTimePs}ps > period ${clockPeriodPs}ps`,
          componentId: grp.gateId,
        });
      }
      if (arr < holdTimePs && arr > 0) {
        holdViolations.push({
          severity: "warning",
          code: "HOLD_VIOLATION",
          message: `Potential hold violation at ${grp.gateId}: arrival ${arr}ps < hold ${holdTimePs}ps`,
          componentId: grp.gateId,
        });
      }
    }
  }

  // Power estimation: P_dynamic = alpha * C * V^2 * f
  // C in fF (1e-15 F), f in GHz (1e9 Hz) => C * V^2 * f is in uW (1e-6 W), so * 1e-3 = mW
  const alpha = 0.25;
  const blockPower: BlockPowerDetail[] = qtn.gateGroups.map((grp) => {
    const outPara = parasiticsByNet.get(grp.outputs[0]);
    const cEffFf = (outPara?.loadCapacitanceFf ?? tech.gateCapacitanceFf) + grp.transistorIds.length * 0.4;
    const pDynMw = Number((alpha * cEffFf * vdd * vdd * freqGhz * 1e-3).toFixed(5));
    const pStatMw = Number((grp.transistorIds.length * tech.staticLeakageNwPerTransistor * vdd * 1e-6).toFixed(6));
    return {
      gateId: grp.gateId,
      gateType: grp.gateType,
      switchingActivity: alpha,
      effectiveCapacitanceFf: Number(cEffFf.toFixed(3)),
      dynamicPowerMw: pDynMw,
      staticPowerMw: pStatMw,
    };
  });

  const estimatedDynamicPowerMw = Number(blockPower.reduce((s, b) => s + b.dynamicPowerMw, 0).toFixed(4));
  const estimatedStaticPowerMw = Number(blockPower.reduce((s, b) => s + b.staticPowerMw, 0).toFixed(5));
  const totalEstimatedPowerMw = Number((estimatedDynamicPowerMw + estimatedStaticPowerMw).toFixed(4));

  // Signal integrity & crosstalk
  const crosstalkWarnings: Diagnostic[] = [];
  const siViolations: Diagnostic[] = [];
  let maxCrosstalkMv = 0;

  for (const p of qlay.parasitics) {
    const xtMv = Number((p.crosstalkScore * vdd * 1000).toFixed(1));
    if (xtMv > maxCrosstalkMv) maxCrosstalkMv = xtMv;
    if (p.crosstalkScore > 0.5) {
      siViolations.push({
        severity: "error",
        code: "CROSSTALK_CRITICAL",
        message: `Severe crosstalk on net '${p.net}' (${xtMv}mV, adjacent: ${p.adjacentNets.join(", ")})`,
      });
    } else if (p.crosstalkScore > 0.2) {
      crosstalkWarnings.push({
        severity: "warning",
        code: "CROSSTALK_WARN",
        message: `Elevated crosstalk on net '${p.net}' (${xtMv}mV)`,
      });
    }
  }

  const maxWireLengthUm = Math.max(0, ...qlay.routedNets.map((r) => r.totalLengthUm));
  const maxFanout = Math.max(0, ...qlay.parasitics.map((p) => p.adjacentNets.length));

  // Constraint verification
  const constraintResults: ConstraintCheckResult[] = [];
  if (constraints.timing?.maxDelayPs !== undefined) {
    constraintResults.push({
      category: "timing",
      name: "max_delay",
      limit: constraints.timing.maxDelayPs,
      actual: estimatedDelayPs,
      unit: "ps",
      passed: estimatedDelayPs <= constraints.timing.maxDelayPs,
      severity: estimatedDelayPs <= constraints.timing.maxDelayPs ? "info" : "critical",
    });
  }
  if (constraints.power?.maxDynamicPowerMw !== undefined) {
    constraintResults.push({
      category: "power",
      name: "max_dynamic_power",
      limit: constraints.power.maxDynamicPowerMw,
      actual: estimatedDynamicPowerMw,
      unit: "mW",
      passed: estimatedDynamicPowerMw <= constraints.power.maxDynamicPowerMw,
      severity: estimatedDynamicPowerMw <= constraints.power.maxDynamicPowerMw ? "info" : "critical",
    });
  }
  if (constraints.physical?.maxAreaUm2 !== undefined) {
    constraintResults.push({
      category: "physical",
      name: "max_area",
      limit: constraints.physical.maxAreaUm2,
      actual: qlay.dimensions.areaUm2,
      unit: "um2",
      passed: qlay.dimensions.areaUm2 <= constraints.physical.maxAreaUm2,
      severity: qlay.dimensions.areaUm2 <= constraints.physical.maxAreaUm2 ? "info" : "critical",
    });
  }
  if (constraints.physical?.maxWireLengthUm !== undefined) {
    constraintResults.push({
      category: "physical",
      name: "max_wire_length",
      limit: constraints.physical.maxWireLengthUm,
      actual: qlay.congestionMetrics.totalWireLengthUm,
      unit: "um",
      passed: qlay.congestionMetrics.totalWireLengthUm <= constraints.physical.maxWireLengthUm,
      severity: qlay.congestionMetrics.totalWireLengthUm <= constraints.physical.maxWireLengthUm ? "info" : "critical",
    });
  }

  const hasCriticalViolations =
    constraintResults.some((c) => !c.passed && c.severity === "critical") ||
    setupViolations.length > 0 ||
    siViolations.length > 0 ||
    qlay.drcViolations.length > 0;

  return {
    ...createHeader("QuickBOOL-PhysicalReport", "stage8-physical-simulator", qlay.sourceFile),
    timing: {
      estimatedDelayPs,
      criticalPathGateIds,
      criticalPathNets,
      gateDetails,
      setupViolations,
      holdViolations,
      maxTransitionPs,
    },
    power: {
      switchingFrequencyGhz: Number(freqGhz.toFixed(3)),
      supplyVoltageV: vdd,
      estimatedDynamicPowerMw,
      estimatedStaticPowerMw,
      totalEstimatedPowerMw,
      blockPower,
    },
    signalIntegrity: {
      crosstalkWarnings,
      siViolations,
      maxCrosstalkMv,
    },
    areaUm2: qlay.dimensions.areaUm2,
    maxWireLengthUm,
    maxFanout,
    constraints,
    constraintResults,
    hasCriticalViolations,
  };
}
