import { processStage3 } from "../src/processor.ts";
import type { QASTDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8103 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/netlist" && req.method === "POST") {
      const qast = (await req.json()) as QASTDocument;
      return Response.json(processStage3(qast));
    }
    return new Response("Stage 3 Logical Netlist Generator (POST /netlist)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
