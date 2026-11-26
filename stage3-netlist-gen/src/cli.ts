import type { QASTDocument } from "../../common/types/index.ts";
import { processStage3 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qast> <output.qnl>");
    Deno.exit(1);
  }
  const qast = JSON.parse(await Deno.readTextFile(inputPath)) as QASTDocument;
  const qnl = processStage3(qast);
  await Deno.writeTextFile(outputPath, JSON.stringify(qnl, null, 2));
  console.log(`[Stage 3] Generated ${outputPath} (${qnl.gates.length} gates, ${qnl.nets.length} nets).`);
}
