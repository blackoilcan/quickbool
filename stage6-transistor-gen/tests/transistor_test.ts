import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage3 } from "../../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../../stage4-netlist-optimizer/src/processor.ts";
import { processStage6 } from "../src/processor.ts";
import { validateQTN } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 6 expands CMOS inverter, NAND, and DFF into PMOS/NMOS transistors", () => {
  const qnl = processStage4(
    processStage3(
      processStage1(`
        input A, B, CLK: bit;
        output Y, Q: bit;
        Y = !(A & B);
        always @(posedge CLK) {
          Q <= Y;
        }
      `),
    ),
  );

  const qtn = processStage6(qnl);
  assertEquals(validateQTN(qtn).valid, true);
  assertEquals(qtn.transistors.some((t) => t.type === "PMOS"), true);
  assertEquals(qtn.transistors.some((t) => t.type === "NMOS"), true);
  assertEquals(qtn.gateGroups.length >= 2, true);
});
