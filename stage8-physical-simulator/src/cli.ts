import type { QLAYDocument, QTNDocument } from "../../common/types/index.ts";
import { processStage8 } from "./processor.ts";

if (import.meta.main) {
  const [qlayPath, qtnPath, outputPath] = Deno.args;
  if (!qlayPath || !qtnPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qlay> <input.qtn> <output.qphy>");
    Deno.exit(1);
  }
  const qlay = JSON.parse(await Deno.readTextFile(qlayPath)) as QLAYDocument;
  const qtn = JSON.parse(await Deno.readTextFile(qtnPath)) as QTNDocument;
  const qphy = processStage8(qlay, qtn);
  await Deno.writeTextFile(outputPath, JSON.stringify(qphy, null, 2));
  console.log(
    `[Stage 8] Delay=${qphy.timing.estimatedDelayPs}ps, Power=${qphy.power.totalEstimatedPowerMw}mW, CriticalViolations=${qphy.hasCriticalViolations}`,
  );
}
