import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage3 } from "../../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../../stage4-netlist-optimizer/src/processor.ts";
import { processStage5 } from "../src/processor.ts";
import { validateQSIM } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 5 generates truth table and verifies combinational XNOR circuit", () => {
  const qnl = processStage4(
    processStage3(
      processStage1(`
        input A, B: bit;
        output Y: bit;
        Y = (A & B) | (!A & !B);
      `),
    ),
  );
  const qsim = processStage5(qnl);
  assertEquals(validateQSIM(qsim).valid, true);
  assertEquals(qsim.mode, "truth_table");
  assertEquals(qsim.summary.totalCases, 4);
  assertEquals(qsim.summary.passed, 4);
  assertEquals(qsim.testVectors.map((v) => v.actualOutputs.Y), ["1", "0", "0", "1"]);
});

Deno.test("Stage 5 simulates sequential DFF circuit across clock cycles", () => {
  const qnl = processStage4(
    processStage3(
      processStage1(`
        input CLK, RESET, D: bit;
        output Q: bit;
        always @(posedge CLK) {
          if (RESET) Q <= 0;
          else Q <= D;
        }
      `),
    ),
  );
  const qsim = processStage5(qnl, {
    vectors: [
      { inputs: { RESET: "1", D: "1" }, expectedOutputs: { Q: "0" } },
      { inputs: { RESET: "0", D: "1" }, expectedOutputs: { Q: "1" } },
      { inputs: { RESET: "0", D: "0" }, expectedOutputs: { Q: "0" } },
    ],
  });
  assertEquals(qsim.summary.passed, 3);
  assertEquals(qsim.summary.failed, 0);
});
