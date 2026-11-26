import { processStage9 } from "../src/processor.ts";
import type { QLAYDocument, QPHYDocument } from "../../common/types/index.ts";

if (import.meta.main) {
  Deno.serve({ port: 8109 }, async (req) => {
    const url = new URL(req.url);
    if (url.pathname === "/mask" && req.method === "POST") {
      const body = (await req.json()) as { qlay: QLAYDocument; qphy: QPHYDocument };
      return Response.json(processStage9(body.qlay, body.qphy));
    }
    return new Response("Stage 9 Lithography Mask Generator (POST /mask)", {
      headers: { "content-type": "text/plain" },
    });
  });
}
