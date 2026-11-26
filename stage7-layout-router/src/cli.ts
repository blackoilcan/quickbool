import type { QTNDocument } from "../../common/types/index.ts";
import { processStage7 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qtn> <output.qlay>");
    Deno.exit(1);
  }
  const qtn = JSON.parse(await Deno.readTextFile(inputPath)) as QTNDocument;
  const qlay = processStage7(qtn);
  await Deno.writeTextFile(outputPath, JSON.stringify(qlay, null, 2));
  console.log(
    `[Stage 7] Area=${qlay.dimensions.areaUm2}um2, RoutedNets=${qlay.routedNets.length}, WireLen=${qlay.congestionMetrics.totalWireLengthUm}um, DRC=${qlay.drcViolations.length}`,
  );
}
