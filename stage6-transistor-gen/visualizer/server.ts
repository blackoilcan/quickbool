import { processStage6 } from "../src/processor.ts";
import type { QNLDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8106 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/transistors" && req.method === "POST") {
      const qnl = (await req.json()) as QNLDocument;
      return Response.json(processStage6(qnl));
    }
    return new Response("Stage 6 Transistor Generator (POST /transistors)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
