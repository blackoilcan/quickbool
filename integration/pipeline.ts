import { basename, join } from "jsr:@std/path@^1.0.8";
import type {
  QASTDocument,
  QLAYDocument,
  QMASKDocument,
  QNLDocument,
  QPHYDocument,
  QSIMDocument,
  QTNDocument,
} from "../common/types/index.ts";
import { processStage1 } from "../stage1-parser/src/processor.ts";
import { processStage2 } from "../stage2-ast-optimizer/src/processor.ts";
import { processStage3 } from "../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../stage4-netlist-optimizer/src/processor.ts";
import { processStage5 } from "../stage5-logic-simulator/src/processor.ts";
import { processStage6 } from "../stage6-transistor-gen/src/processor.ts";
import { processStage7 } from "../stage7-layout-router/src/processor.ts";
import { processStage8 } from "../stage8-physical-simulator/src/processor.ts";
import { processStage9 } from "../stage9-mask-generator/src/processor.ts";

export interface PipelineArtifacts {
  qast: QASTDocument;
  optQast: QASTDocument;
  qnl: QNLDocument;
  optQnl: QNLDocument;
  qsim: QSIMDocument;
  qtn: QTNDocument;
  qlay: QLAYDocument;
  qphy: QPHYDocument;
  qmask: QMASKDocument;
}

/**
 * Executes all 9 stages via JSON file handoff (or in-dir temp files)
 * so every stage validates and consumes serialized intermediate files.
 */
export async function runFullPipeline(
  sourcePath: string,
  outputDir?: string,
): Promise<PipelineArtifacts> {
  const source = await Deno.readTextFile(sourcePath);
  const name = basename(sourcePath, ".qbool");
  const outDir = outputDir ?? await Deno.makeTempDir({ prefix: `quickbool_${name}_` });
  await Deno.mkdir(outDir, { recursive: true });

  const writeAndRead = async <T>(fileName: string, data: T): Promise<T> => {
    const p = join(outDir, fileName);
    await Deno.writeTextFile(p, JSON.stringify(data, null, 2));
    return JSON.parse(await Deno.readTextFile(p)) as T;
  };

  // Stage 1
  const qast = await writeAndRead(`${name}.qast`, processStage1(source, sourcePath));
  // Stage 2
  const optQast = await writeAndRead(`${name}.opt.qast`, processStage2(qast));
  // Stage 3
  const qnl = await writeAndRead(`${name}.qnl`, processStage3(optQast));
  // Stage 4
  const optQnl = await writeAndRead(`${name}.opt.qnl`, processStage4(qnl));
  // Stage 5
  const qsim = await writeAndRead(`${name}.qsim`, processStage5(optQnl));
  // Stage 6
  const qtn = await writeAndRead(`${name}.qtn`, processStage6(optQnl));
  // Stage 7
  const qlay = await writeAndRead(`${name}.qlay`, processStage7(qtn));
  // Stage 8
  const qphy = await writeAndRead(`${name}.qphy`, processStage8(qlay, qtn));
  // Stage 9
  const qmask = await writeAndRead(`${name}.qmask`, processStage9(qlay, qphy));

  // Export per-layer SVGs
  if (qmask.svgExports) {
    const svgDir = join(outDir, "masks_svg");
    await Deno.mkdir(svgDir, { recursive: true });
    for (const [layer, svg] of Object.entries(qmask.svgExports)) {
      await Deno.writeTextFile(join(svgDir, `${name}_${layer}.svg`), svg);
    }
  }

  return { qast, optQast, qnl, optQnl, qsim, qtn, qlay, qphy, qmask };
}

if (import.meta.main) {
  const [sourcePath, outDir] = Deno.args;
  if (!sourcePath) {
    console.error("Usage: deno task quickbool <circuit.qbool> [output_dir]");
    Deno.exit(1);
  }
  const targetDir = outDir ?? join("build", basename(sourcePath, ".qbool"));
  const res = await runFullPipeline(sourcePath, targetDir);
  console.log(`QuickBOOL Pipeline Complete -> ${targetDir}`);
  console.log(`  Stage 1-2: ${res.optQast.signals.length} signals, eliminated ${res.optQast.optimizationReport?.eliminatedNodes ?? 0} AST nodes`);
  console.log(`  Stage 3-4: ${res.optQnl.gates.length} gates (from ${res.qnl.gates.length}), critical=${res.optQnl.optimizationReport?.estimatedCriticalPathDelayPs}ps`);
  console.log(`  Stage 5:   Sim ${res.qsim.summary.passed}/${res.qsim.summary.totalCases} passed`);
  console.log(`  Stage 6:   ${res.qtn.transistors.length} CMOS transistors`);
  console.log(`  Stage 7:   Area=${res.qlay.dimensions.areaUm2}um2, Wire=${res.qlay.congestionMetrics.totalWireLengthUm}um`);
  console.log(`  Stage 8:   Delay=${res.qphy.timing.estimatedDelayPs}ps, Power=${res.qphy.power.totalEstimatedPowerMw}mW, CriticalViolations=${res.qphy.hasCriticalViolations}`);
  console.log(`  Stage 9:   ${res.qmask.shapes.length} mask shapes across ${res.qmask.layers.length} layers (verified=${res.qmask.verified})`);
}
