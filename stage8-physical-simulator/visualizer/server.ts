import { processStage8 } from "../src/processor.ts";
import type { QLAYDocument, QTNDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8108 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/physical-sim" && req.method === "POST") {
      const body = (await req.json()) as { qlay: QLAYDocument; qtn: QTNDocument };
      return Response.json(processStage8(body.qlay, body.qtn));
    }
    return new Response("Stage 8 Physical Simulator (POST /physical-sim)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
