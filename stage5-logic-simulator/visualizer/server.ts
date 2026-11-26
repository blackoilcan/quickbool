import { processStage5 } from "../src/processor.ts";
import type { QNLDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8105 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/simulate" && req.method === "POST") {
      const qnl = (await req.json()) as QNLDocument;
      return Response.json(processStage5(qnl));
    }
    return new Response("Stage 5 Logical Circuit Simulator (POST /simulate)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
