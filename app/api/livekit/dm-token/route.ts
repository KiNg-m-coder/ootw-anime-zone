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
    if (authError || !user) {
      return NextResponse.json({ error: "You must be signed in to make a voice call." }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const friendId = typeof body.friendId === "string" ? body.friendId : "";
    if (!UUID_PATTERN.test(friendId) || friendId === user.id) {
      return NextResponse.json({ error: "Choose a valid friend to call." }, { status: 400 });
    }

    // A caller can only receive a token for a room shared with an accepted friend.
    const { data: friendship, error: friendshipError } = await supabase
      .from("anime_friend_requests")
      .select("id")
      .eq("status", "accepted")
      .or(`and(sender_id.eq.${user.id},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${user.id})`)
      .maybeSingle();

    if (friendshipError) {
      console.error("DM voice friendship check failed:", friendshipError);
      return NextResponse.json({ error: "Could not verify this friendship." }, { status: 500 });
    }
    if (!friendship) {
      return NextResponse.json({ error: "Voice calls are only available between accepted friends." }, { status: 403 });
    }

    const apiKey = process.env.LIVEKIT_API_KEY;
    const apiSecret = process.env.LIVEKIT_API_SECRET;
    const serverUrl = process.env.LIVEKIT_URL;
    if (!apiKey || !apiSecret || !serverUrl) {
      return NextResponse.json({ error: "LiveKit server configuration is missing." }, { status: 500 });
    }

    // Both friends independently receive credentials for the same private, pair-specific room.
    const roomName = `anime-zone-dm-${[user.id, friendId].sort().join("-")}`;
    const token = new AccessToken(apiKey, apiSecret, { identity: user.id, ttl: "1h" });
    token.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      // Audio-only DM calls. Prevent camera and screen-share tracks at the token level.
      canPublishSources: [TrackSource.MICROPHONE],
    });

    return NextResponse.json({ token: await token.toJwt(), serverUrl, roomName });
  } catch (error) {
    console.error("DM voice token error:", error);
    return NextResponse.json({ error: "Failed to create a private voice connection." }, { status: 500 });
  }
}
