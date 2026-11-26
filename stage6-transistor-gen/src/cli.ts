import type { QNLDocument } from "../../common/types/index.ts";
import { processStage6 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qnl> <output.qtn>");
    Deno.exit(1);
  }
  const qnl = JSON.parse(await Deno.readTextFile(inputPath)) as QNLDocument;
  const qtn = processStage6(qnl);
  await Deno.writeTextFile(outputPath, JSON.stringify(qtn, null, 2));
  console.log(
    `[Stage 6] Generated ${outputPath} (${qtn.transistors.length} transistors across ${qtn.gateGroups.length} gate groups).`,
  );
}
