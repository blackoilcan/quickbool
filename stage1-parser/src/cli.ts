import { processStage1 } from "./processor.ts";

if (import.meta.main) {
  const [inputPath, outputPath] = Deno.args;
  if (!inputPath || !outputPath) {
    console.error("Usage: deno run --allow-read --allow-write src/cli.ts <input.qbool> <output.qast>");
    Deno.exit(1);
  }
  const source = await Deno.readTextFile(inputPath);
  const qast = processStage1(source, inputPath);
  await Deno.writeTextFile(outputPath, JSON.stringify(qast, null, 2));
  console.log(`[Stage 1] Generated ${outputPath} (${qast.signals.length} signals, ${qast.statements.length} top-level statements).`);
}
