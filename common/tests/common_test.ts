import { assertEquals, assertThrows } from "@std/assert";
import {
  createHeader,
  parseAreaToUm2,
  parseCapacitanceToFf,
  parseLengthToUm,
  parsePowerToMw,
  parseTimeToPs,
  parseVoltageToV,
} from "../utilities/units.ts";
import {
  EDUCATIONAL_CMOS_100NM,
  MASK_LAYER_DEFINITIONS,
} from "../tech/cmos_model.ts";
import {
  validateQAST,
  validateQLAY,
  validateQMASK,
  validateQNL,
  validateQPHY,
  validateQSIM,
  validateQTN,
} from "../validators/schema_validator.ts";

Deno.test("unit parsers convert QuickBOOL physical units accurately", () => {
  assertEquals(parseTimeToPs("2ns"), 2000);
  assertEquals(parseTimeToPs("100ps"), 100);
  assertEquals(parseCapacitanceToFf("5fF"), 5);
  assertEquals(parseCapacitanceToFf("0.5pF"), 500);
  assertEquals(parsePowerToMw("10mW"), 10);
  assertEquals(parseVoltageToV("1.0V"), 1.0);
  assertEquals(parseLengthToUm("500um"), 500);
  assertEquals(parseLengthToUm("100nm"), 0.1);
  assertEquals(parseAreaToUm2("100um2"), 100);
  assertThrows(() => parseTimeToPs("bad_unit"));
});

Deno.test("CMOS model and mask layer definitions are consistent", () => {
  assertEquals(EDUCATIONAL_CMOS_100NM.supplyVoltageV, 1.0);
  assertEquals(MASK_LAYER_DEFINITIONS.length, 9);
});

Deno.test("schema validators accept valid documents and reject malformed ones", () => {
  const qast = {
    ...createHeader("QuickBOOL-AST", "test"),
    signals: [],
    memories: [],
    capacitors: [],
    functions: [],
    modules: [],
    statements: [],
    constraints: {},
  };
  assertEquals(validateQAST(qast).valid, true);
  assertEquals(validateQAST({ format: "Wrong" }).valid, false);

  const qnl = {
    ...createHeader("QuickBOOL-Netlist", "test"),
    topModule: "TOP",
    inputs: [],
    outputs: [],
    clocks: [],
    nets: [],
    gates: [{ id: "G1", type: "INV", inputs: ["A"], outputs: ["Y"] }],
    capacitors: [],
    constraints: {},
  };
  assertEquals(validateQNL(qnl).valid, true);
  assertEquals(
    validateQNL({
      ...qnl,
      gates: [
        { id: "G1", type: "INV", inputs: ["A"], outputs: ["Y"] },
        { id: "G1", type: "INV", inputs: ["A"], outputs: ["Z"] },
      ],
    }).valid,
    false,
  );

  const qsim = {
    ...createHeader("QuickBOOL-Simulation", "test"),
    mode: "truth_table",
    summary: { totalCases: 0, passed: 0, failed: 0, hasCombinationalLoop: false, undefinedOutputCount: 0 },
    testVectors: [],
    waveforms: [],
    errors: [],
  };
  assertEquals(validateQSIM(qsim).valid, true);

  const qtn = {
    ...createHeader("QuickBOOL-TransistorNetlist", "test"),
    technology: EDUCATIONAL_CMOS_100NM,
    rails: { vdd: "VDD", gnd: "GND" },
    primaryInputs: [],
    primaryOutputs: [],
    clocks: [],
    nodes: [],
    gateGroups: [],
    transistors: [],
    capacitors: [],
    constraints: {},
  };
  assertEquals(validateQTN(qtn).valid, true);

  const qlay = {
    ...createHeader("QuickBOOL-Layout", "test"),
    dimensions: { widthUm: 10, heightUm: 10, areaUm2: 100 },
    layers: ["M1"],
    powerRails: [],
    components: [],
    routedNets: [],
    parasitics: [],
    drcViolations: [],
    congestionMetrics: { maxTrackDensity: 0, averageTrackDensity: 0, totalWireLengthUm: 0 },
    constraints: {},
  };
  assertEquals(validateQLAY(qlay).valid, true);

  const qphy = {
    ...createHeader("QuickBOOL-PhysicalReport", "test"),
    timing: {},
    power: {},
    signalIntegrity: {},
    areaUm2: 100,
    maxWireLengthUm: 10,
    maxFanout: 1,
    constraints: {},
    constraintResults: [],
    hasCriticalViolations: false,
  };
  assertEquals(validateQPHY(qphy).valid, true);

  const qmask = {
    ...createHeader("QuickBOOL-Mask", "test"),
    verified: true,
    technology: "QuickBOOL-EduCMOS-100nm",
    dimensions: { widthNm: 1000, heightNm: 1000 },
    layers: MASK_LAYER_DEFINITIONS,
    shapes: [],
    layoutToMaskMappings: [],
    geometricChecks: { passed: true, warnings: [], errors: [] },
  };
  assertEquals(validateQMASK(qmask).valid, true);
});
