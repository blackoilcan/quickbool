import { assertEquals } from "@std/assert";
import { fromFileUrl } from "jsr:@std/path@^1.0.8";
import { runFullPipeline } from "../pipeline.ts";
import {
  validateQAST,
  validateQLAY,
  validateQMASK,
  validateQNL,
  validateQPHY,
  validateQSIM,
  validateQTN,
} from "../../common/validators/schema_validator.ts";

const EXAMPLES = [
  "../../examples/01_basic_gates.qbool",
  "../../examples/02_half_full_adder.qbool",
  "../../examples/03_ripple_carry_adder_8bit.qbool",
  "../../examples/04_mux_decoder.qbool",
  "../../examples/05_register_counter.qbool",
  "../../examples/06_small_memory.qbool",
  "../../examples/07_alu_8bit.qbool",
];

for (const ex of EXAMPLES) {
  Deno.test(`End-to-end 9-stage pipeline succeeds for ${ex}`, async () => {
    const tmp = await Deno.makeTempDir({ prefix: "qb_e2e_" });
    try {
      const res = await runFullPipeline(fromFileUrl(new URL(ex, import.meta.url)), tmp);
      assertEquals(validateQAST(res.qast).valid, true);
      assertEquals(validateQAST(res.optQast).valid, true);
      assertEquals(validateQNL(res.qnl).valid, true);
      assertEquals(validateQNL(res.optQnl).valid, true);
      assertEquals(validateQSIM(res.qsim).valid, true);
      assertEquals(validateQTN(res.qtn).valid, true);
      assertEquals(validateQLAY(res.qlay).valid, true);
      assertEquals(validateQPHY(res.qphy).valid, true);
      assertEquals(validateQMASK(res.qmask).valid, true);
      assertEquals(res.qphy.hasCriticalViolations, false);
      assertEquals(res.qmask.verified, true);
    } finally {
      await Deno.remove(tmp, { recursive: true });
    }
  });
}
