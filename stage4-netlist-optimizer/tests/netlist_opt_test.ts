import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage3 } from "../../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../src/processor.ts";
import { validateQNL } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 4 eliminates redundant buffers, double inverters, and duplicate gates", () => {
  const qast = processStage1(`
    input A, B: bit;
    output Y1, Y2: bit;
    wire T1, T2;
    T1 = !(!A);
    T2 = A & B;
    Y1 = T1 & T2;
    Y2 = A & B;
  `);
  const rawQnl = processStage3(qast);
  const optQnl = processStage4(rawQnl);
  assertEquals(validateQNL(optQnl).valid, true);
  assertEquals(optQnl.gates.length <= rawQnl.gates.length, true);
  assertEquals((optQnl.optimizationReport?.removedGateIds.length ?? 0) > 0, true);
});
