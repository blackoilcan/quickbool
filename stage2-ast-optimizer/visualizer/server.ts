import { processStage2 } from "../src/processor.ts";
import type { QASTDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8102 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/optimize" && req.method === "POST") {
      const qast = (await req.json()) as QASTDocument;
      return Response.json(processStage2(qast));
    }
    return new Response("Stage 2 AST Optimizer Service (POST /optimize)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
