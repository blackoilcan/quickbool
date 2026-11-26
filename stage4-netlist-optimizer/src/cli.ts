import type { QNLDocument } from "../../common/types/index.ts";
import { processStage4 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qnl> <output.opt.qnl>");
    Deno.exit(1);
  }
  const raw = JSON.parse(await Deno.readTextFile(inputPath)) as QNLDocument;
  const opt = processStage4(raw);
  await Deno.writeTextFile(outputPath, JSON.stringify(opt, null, 2));
  const rep = opt.optimizationReport;
  console.log(
    `[Stage 4] Gates: ${rep?.originalGateCount} -> ${rep?.optimizedGateCount}, Levels: ${rep?.logicLevels}, Critical Path: ${rep?.estimatedCriticalPathDelayPs}ps`,
  );
}
