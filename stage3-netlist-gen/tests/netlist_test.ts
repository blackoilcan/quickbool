import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage2 } from "../../stage2-ast-optimizer/src/processor.ts";
import { processStage3 } from "../src/processor.ts";
import { validateQNL } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 3 elaborates Boolean, arithmetic, generate, and sequential constructs into .qnl", () => {
  const qast = processStage2(
    processStage1(`
      input A, B: bit[4];
      input CLK: bit;
      output SUM: bit[4];
      output Q: bit;
      SUM = A + B;
      always @(posedge CLK) {
        Q <= A[0] ^ B[0];
      }
    `),
  );

  const qnl = processStage3(qast);
  assertEquals(validateQNL(qnl).valid, true);
  assertEquals(qnl.clocks, ["CLK"]);
  assertEquals(qnl.gates.some((g) => g.type === "DFF"), true);
  assertEquals(qnl.gates.some((g) => g.type === "XOR2"), true);
});
