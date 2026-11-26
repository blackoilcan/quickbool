import { assertEquals } from "@std/assert";
import { processStage1 } from "../../stage1-parser/src/processor.ts";
import { processStage2, serializeExpr } from "../src/processor.ts";
import { validateQAST } from "../../common/validators/schema_validator.ts";

Deno.test("Stage 2 applies Boolean identities, double negation, and Quine-McCluskey minimization", () => {
  const qast = processStage1(`
    input A, B: bit;
    output Y1, Y2, Y3: bit;
    wire UNUSED_W: bit;
    UNUSED_W = A & B;
    Y1 = (A & B) | (A & !B);
    Y2 = !!A & 1;
    Y3 = (A | 0) ^ (B ^ B);
  `);

  const opt = processStage2(qast);
  assertEquals(validateQAST(opt).valid, true);
  assertEquals(opt.signals.some((s) => s.name === "UNUSED_W"), false);

  const y1 = opt.statements.find((s) => s.type === "Assignment" && s.target.name === "Y1");
  const y2 = opt.statements.find((s) => s.type === "Assignment" && s.target.name === "Y2");
  const y3 = opt.statements.find((s) => s.type === "Assignment" && s.target.name === "Y3");

  if (y1?.type === "Assignment") assertEquals(serializeExpr(y1.expression), "A");
  if (y2?.type === "Assignment") assertEquals(serializeExpr(y2.expression), "A");
  if (y3?.type === "Assignment") assertEquals(serializeExpr(y3.expression), "A");
  assertEquals((opt.optimizationReport?.eliminatedNodes ?? 0) > 0, true);
});
