import { NextRequest, NextResponse } from "next/server";

import { analyzeDomain } from "@/lib/analyze";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { domain?: string };
    const domain = body.domain?.trim();

    if (!domain) {
      return NextResponse.json({ error: "Enter a domain to analyze." }, { status: 400 });
    }

    const report = await analyzeDomain(domain);
    return NextResponse.json({ report });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong during analysis.";

    return NextResponse.json(
      {
        error: message,
      },
      { status: 500 },
    );
  }
}
