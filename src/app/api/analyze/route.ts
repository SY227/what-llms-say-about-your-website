import { NextRequest } from "next/server";

import { analyzeDomain } from "@/lib/analyze";
import type { ProgressEvent } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

function jsonLine(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`${JSON.stringify(payload)}\n`);
}

export async function POST(request: NextRequest) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();

  void (async () => {
    try {
      const body = (await request.json()) as { domain?: string };
      const domain = body.domain?.trim();

      if (!domain) {
        await writer.write(jsonLine({ type: "error", error: "Enter a domain to analyze." }));
        return;
      }

      const report = await analyzeDomain(domain, async (event: ProgressEvent) => {
        await writer.write(jsonLine({ type: "progress", event }));
      });

      await writer.write(jsonLine({ type: "result", report }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Something went wrong during analysis.";
      await writer.write(jsonLine({ type: "error", error: message }));
    } finally {
      await writer.close();
    }
  })();

  return new Response(readable, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
