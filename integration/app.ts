import { join } from "jsr:@std/path@^1.0.8";
import { processStage1 } from "../stage1-parser/src/processor.ts";
import { processStage2 } from "../stage2-ast-optimizer/src/processor.ts";
import { processStage3 } from "../stage3-netlist-gen/src/processor.ts";
import { processStage4 } from "../stage4-netlist-optimizer/src/processor.ts";
import { processStage5 } from "../stage5-logic-simulator/src/processor.ts";
import { processStage6 } from "../stage6-transistor-gen/src/processor.ts";
import { processStage7 } from "../stage7-layout-router/src/processor.ts";
import { processStage8 } from "../stage8-physical-simulator/src/processor.ts";
import { processStage9 } from "../stage9-mask-generator/src/processor.ts";

const ROOT = Deno.cwd();
const WEB_DIR = join(ROOT, "integration", "web");
const EXAMPLES_DIR = join(ROOT, "examples");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
};

if (import.meta.main) {
  const port = Number(Deno.env.get("PORT") ?? 8000);
  console.log(`QuickBOOL EDA Workbench running at http://localhost:${port}`);

  Deno.serve({ port }, async (req) => {
    const url = new URL(req.url);

    if (url.pathname === "/api/examples" && req.method === "GET") {
      const files: Array<{ name: string; source: string }> = [];
      for await (const entry of Deno.readDir(EXAMPLES_DIR)) {
        if (entry.isFile && entry.name.endsWith(".qbool")) {
          files.push({
            name: entry.name,
            source: await Deno.readTextFile(join(EXAMPLES_DIR, entry.name)),
          });
        }
      }
      files.sort((a, b) => a.name.localeCompare(b.name));
      return Response.json(files);
    }

    if (url.pathname === "/api/run" && req.method === "POST") {
      try {
        const { source, fileName } = (await req.json()) as { source: string; fileName?: string };
        const qast = processStage1(source, fileName ?? "editor.qbool");
        const optQast = processStage2(qast);
        const qnl = processStage3(optQast);
        const optQnl = processStage4(qnl);
        const qsim = processStage5(optQnl);
        const qtn = processStage6(optQnl);
        const qlay = processStage7(qtn);
        const qphy = processStage8(qlay, qtn);
        let qmask = null;
        let maskError: string | null = null;
        try {
          qmask = processStage9(qlay, qphy);
        } catch (err) {
          maskError = err instanceof Error ? err.message : String(err);
        }
        return Response.json({
          ok: true,
          artifacts: { qast, optQast, qnl, optQnl, qsim, qtn, qlay, qphy, qmask },
          maskError,
        });
      } catch (err) {
        return Response.json(
          { ok: false, error: err instanceof Error ? err.message : String(err) },
          { status: 400 },
        );
      }
    }

    const relPath = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
    const filePath = join(WEB_DIR, relPath);
    try {
      const content = await Deno.readTextFile(filePath);
      const ext = relPath.slice(relPath.lastIndexOf("."));
      return new Response(content, {
        headers: { "content-type": MIME[ext] ?? "text/plain; charset=utf-8" },
      });
    } catch {
      return new Response("Not Found", { status: 404 });
    }
  });
}
