import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LAUNCH_AT = Date.parse("2026-12-01T00:00:00+02:00");

function getClientIp(request: NextRequest): string | null {
  // On Vercel, x-forwarded-for is populated by the platform. Use the first
  // address in the chain (the original client) and normalize IPv4-mapped IPv6.
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const candidate = (forwarded?.split(",")[0] || realIp || "").trim();
  if (!candidate) return null;
  return candidate.startsWith("::ffff:") ? candidate.slice(7) : candidate;
}

export async function GET(request: NextRequest) {
  const configuredIp = process.env.AZ_PRELAUNCH_IP?.trim();
  const beforeLaunch = Date.now() < LAUNCH_AT;
  const clientIp = getClientIp(request);
  const allowed = beforeLaunch && Boolean(configuredIp && clientIp && clientIp === configuredIp);

  return NextResponse.json(
    { allowed },
    { headers: { "Cache-Control": "no-store, private, max-age=0" } },
  );
}
