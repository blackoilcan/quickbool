import { processStage4 } from "../src/processor.ts";
import type { QNLDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8104 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/optimize-netlist" && req.method === "POST") {
      const qnl = (await req.json()) as QNLDocument;
      return Response.json(processStage4(qnl));
    }
    return new Response("Stage 4 Netlist Optimizer (POST /optimize-netlist)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
