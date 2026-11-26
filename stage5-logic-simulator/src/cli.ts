import type { QNLDocument } from "../../common/types/index.ts";
import { processStage5 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qnl> <output.qsim>");
    Deno.exit(1);
  }
  const qnl = JSON.parse(await Deno.readTextFile(inputPath)) as QNLDocument;
  const qsim = processStage5(qnl);
  await Deno.writeTextFile(outputPath, JSON.stringify(qsim, null, 2));
  console.log(
    `[Stage 5] Mode=${qsim.mode}, Cases=${qsim.summary.totalCases}, Passed=${qsim.summary.passed}, Failed=${qsim.summary.failed}`,
  );
}
