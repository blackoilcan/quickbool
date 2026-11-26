import { processStage1 } from "../src/processor.ts";

const HTML = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>QuickBOOL Stage 1 Visualizer</title></head>
<body style="margin:0;background:#0f172a;color:#e2e8f0;font-family:monospace;">
  <div style="padding:12px;border-bottom:1px solid #334155;">Stage 1: Lexer, Parser & AST Viewer (API: POST /parse)</div>
  <canvas id="c" width="960" height="600"></canvas>
</body>
</html>`;

if (import.meta.main) {
  Deno.serve({ port: 8101 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/parse" && req.method === "POST") {
      const code = await req.text();
      return Response.json(processStage1(code));
    }
    return new Response(HTML, { headers: { "content-type": "text/html" } });
  });
}
