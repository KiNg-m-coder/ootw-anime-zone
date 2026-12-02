import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { TrackSource } from "@livekit/protocol";
import { createClient } from "@/src/lib/server";

export const runtime = "nodejs";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: "You must be signed in to join room voice chat." }, { status: 401 });

    const body = await request.json().catch(() => ({}));
    const roomId = typeof body.roomId === "string" ? body.roomId : "";
    if (!UUID_PATTERN.test(roomId)) return NextResponse.json({ error: "Choose a valid Watch room." }, { status: 400 });

    // A valid room membership is required; knowing a room ID alone never grants voice access.
    const { data: membership, error: membershipError } = await supabase
      .from("anime_watch_room_members")
      .select("room_id")
      .eq("room_id", roomId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (membershipError) {
      console.error("Watch voice membership check failed:", membershipError);
      return NextResponse.json({ error: "Could not verify Watch room membership." }, { status: 500 });
    }
    if (!membership) return NextResponse.json({ error: "Join the Watch room before connecting to voice." }, { status: 403 });

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const serverUrl = process.env.LIVEKIT_URL;
    if (!apiKey || !apiSecret || !serverUrl) return NextResponse.json({ error: "LiveKit server configuration is missing." }, { status: 500 });

    const roomName = `anime-zone-watch-${roomId}`;
    const token = new AccessToken(apiKey, apiSecret, { identity: user.id, ttl: "1h" });
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canPublishSources: [TrackSource.MICROPHONE],
    });
    return NextResponse.json({ token: await token.toJwt(), serverUrl, roomName });
  } catch (error) {
    console.error("Watch voice token error:", error);
    return NextResponse.json({ error: "Failed to create Watch voice access." }, { status: 500 });
  }
}
