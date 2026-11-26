import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage3 } from "../../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../../stage4-netlist-optimizer/src/processor.ts";
import { processStage6 } from "../../stage6-transistor-gen/src/processor.ts";
import { processStage7 } from "../../stage7-layout-router/src/processor.ts";
import { processStage8 } from "../src/processor.ts";
import { validateQPHY } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 8 computes RC delay, dynamic power, and verifies constraints", () => {
  const qnl = processStage4(
    processStage3(
      processStage1(`
        input A, B: bit;
        output Y: bit;
        Y = A & B;
        timing { clock_period = 5ns; max_delay = 4ns; }
        power { supply_voltage = 1.0V; max_dynamic_power = 5mW; }
        physical { max_area = 500um2; }
      `),
    ),
  );
  const qtn = processStage6(qnl);
  const qlay = processStage7(qtn);
  const qphy = processStage8(qlay, qtn);

  assertEquals(validateQPHY(qphy).valid, true);
  assertEquals(qphy.hasCriticalViolations, false);
  assertEquals(qphy.timing.estimatedDelayPs > 0, true);
  assertEquals(qphy.power.totalEstimatedPowerMw > 0, true);
  assertEquals(qphy.constraintResults.every((c) => c.passed), true);
});
