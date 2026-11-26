import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage3 } from "../../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../../stage4-netlist-optimizer/src/processor.ts";
import { processStage6 } from "../../stage6-transistor-gen/src/processor.ts";
import { processStage7 } from "../src/processor.ts";
import { validateQLAY } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 7 places transistors, routes nets with A*, and extracts parasitics", () => {
  const qtn = processStage6(
    processStage4(
      processStage3(
        processStage1(`
          input A, B: bit;
          output Y: bit;
          capacitor CLOAD(node = Y, capacitance = 5fF);
          Y = !(A & B);
        `),
      ),
    ),
  );

  const qlay = processStage7(qtn);
  assertEquals(validateQLAY(qlay).valid, true);
  assertEquals(qlay.drcViolations.length, 0);
  assertEquals(qlay.routedNets.length > 0, true);
  assertEquals(qlay.parasitics.some((p) => p.loadCapacitanceFf >= 5), true);
});
