import type { QLAYDocument, QPHYDocument } from "../../common/types/index.ts";
import { processStage9 } from "./processor.ts";

if (import.meta.main) {
  const [qlayPath, qphyPath, outputPath] = Deno.args;
  if (!qlayPath || !qphyPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qlay> <input.qphy> <output.qmask>");
    Deno.exit(1);
  }
  const qlay = JSON.parse(await Deno.readTextFile(qlayPath)) as QLAYDocument;
  const qphy = JSON.parse(await Deno.readTextFile(qphyPath)) as QPHYDocument;
  const qmask = processStage9(qlay, qphy);
  await Deno.writeTextFile(outputPath, JSON.stringify(qmask, null, 2));
  console.log(`[Stage 9] Generated verified ${outputPath} (${qmask.shapes.length} shapes across ${qmask.layers.length} layers).`);
}
