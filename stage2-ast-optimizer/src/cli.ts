import type { QASTDocument } from "../../common/types/index.ts";
import { processStage2 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qast> <output.opt.qast>");
    Deno.exit(1);
  }
  const raw = JSON.parse(await Deno.readTextFile(inputPath)) as QASTDocument;
  const opt = processStage2(raw);
  await Deno.writeTextFile(outputPath, JSON.stringify(opt, null, 2));
  console.log(`[Stage 2] Eliminated ${opt.optimizationReport?.eliminatedNodes ?? 0} AST nodes -> ${outputPath}`);
}
