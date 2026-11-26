import { processStage7 } from "../src/processor.ts";
import type { QTNDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8107 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/layout" && req.method === "POST") {
      const qtn = (await req.json()) as QTNDocument;
      return Response.json(processStage7(qtn));
    }
    return new Response("Stage 7 Physical Layout & Auto-Router (POST /layout)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
