import { assertEquals, assertThrows } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage3 } from "../../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../../stage4-netlist-optimizer/src/processor.ts";
import { processStage6 } from "../../stage6-transistor-gen/src/processor.ts";
import { processStage7 } from "../../stage7-layout-router/src/processor.ts";
import { processStage8 } from "../../stage8-physical-simulator/src/processor.ts";
import { processStage9 } from "../src/processor.ts";
import { validateQMASK } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 9 generates 9-layer CMOS mask and SVG exports when verified", () => {
  const qnl = processStage4(processStage3(processStage1(`input A: bit; output Y: bit; Y = !A;`)));
  const qtn = processStage6(qnl);
  const qlay = processStage7(qtn);
  const qphy = processStage8(qlay, qtn);
  const qmask = processStage9(qlay, qphy);

  assertEquals(validateQMASK(qmask).valid, true);
  assertEquals(qmask.verified, true);
  assertEquals(qmask.layers.length, 9);
  assertEquals(Boolean(qmask.svgExports?.METAL1.includes("<svg")), true);
});

Deno.test("Stage 9 refuses to generate mask when critical violations exist", () => {
  const qnl = processStage4(
    processStage3(
      processStage1(`
        input A: bit;
        output Y: bit;
        Y = !A;
        timing { max_delay = 1ps; }
      `),
    ),
  );
  const qtn = processStage6(qnl);
  const qlay = processStage7(qtn);
  const qphy = processStage8(qlay, qtn);
  assertEquals(qphy.hasCriticalViolations, true);
  assertThrows(() => processStage9(qlay, qphy));
});
