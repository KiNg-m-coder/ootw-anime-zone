
"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { LiveKitRoom, RoomAudioRenderer, useLocalParticipant, useParticipants } from "@livekit/components-react";
import { createClient } from "../src/lib/client";
import NotificationPrompt from "../src/components/NotificationPrompt";
import { enablePushNotifications } from "../src/lib/notifications";

type Screen =
  | "welcome"
  | "choose"
  | "guest"
  | "signup"
  | "signin"
  | "lobby";

type Tab = "lobby" | "chat" | "global" | "leaderboard" | "watch";
type ImageType = "avatar" | "banner";
type AnimeTheme = "light" | "dark" | "neon-blue" | "neon-purple" | "snow-blue";
const ANIME_THEMES: { id: AnimeTheme; label: string; emoji: string }[] = [
  { id: "light", label: "Light", emoji: "☀️" },
  { id: "dark", label: "Dark", emoji: "🌙" },
  { id: "neon-blue", label: "Neon Blue", emoji: "💠" },
  { id: "neon-purple", label: "Neon Purple", emoji: "💜" },
  { id: "snow-blue", label: "Anizoni Snow Blue", emoji: "❄️" },
];

type Profile = {
  user_id: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  last_seen_at: string | null;
};

type FriendSearchResult = {
  user_id: string;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  banner_url?: string | null;
};

type FriendRequest = {
  id: string;
  sender_id: string;
  recipient_id: string;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  requester?: FriendSearchResult & { last_seen_at?: string | null };
};

type Friend = FriendSearchResult & {
  request_id: string;
  last_seen_at: string | null;
  is_online: boolean;
  last_message?: DirectMessage | null;
  unread_count?: number;
};

type DirectMessage = {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string;
};

type GlobalMessage = {
  id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
  display_name?: string;
  avatar_url?: string | null;
  bio?: string;
  last_seen_at?: string | null;
  banner_url?: string | null;
  reply_to?: string | null;
  reply_username?: string | null;
  reply_preview?: string | null;
  leaderboardRanks?: { az: number | null; exp: number | null; time: number | null };
};

type WatchRoom = {
  id: string;
  room_code: string;
  name: string;
  created_by: string;
  video_url: string | null;
  playback_position: number;
  is_playing: boolean;
  playback_updated_at: string | null;
  created_at: string;
  member_count: number;
  creator_username: string;
  creator_display_name: string;
};

type WatchRoomMember = {
  user_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

type WatchRoomMessage = {
  id: string;
  room_id: string;
  user_id: string;
  content: string;
  created_at: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
};

type Announcement = {
  id: string;
  message: string;
  created_at: string;
  created_by: string;
  admin_username?: string;
  admin_display_name?: string | null;
  admin_avatar_url?: string | null;
};

type ActivePerson = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  last_seen_at: string | null;
};

type SuggestionVote = -1 | 1;

type Suggestion = {
  id: string;
  user_id: string;
  username: string;
  avatar_url?: string | null;
  content: string;
  created_at: string;
  likes: number;
  dislikes: number;
  myVote: SuggestionVote | null;
};

type SuggestionPostRow = {
  id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
};

type SuggestionVoteRow = {
  suggestion_id: string;
  user_id: string;
  vote: SuggestionVote;
};

function getSouthAfricaMonthKey(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value ?? "";
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  return `${year}-${month}`;
}

// December 2026 is already reserved for Solo Leveling. The fresh monthly vote
// therefore targets January 2027, then rolls forward one month at a time.
function getUpcomingThemeVoteMonthKey(): string {
  const currentKey = getSouthAfricaMonthKey();
  const baseKey = currentKey <= "2026-12" ? "2026-12" : currentKey;
  const [year, month] = baseKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}`;
}

function getMonthLabel(monthKey: string): string {
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${monthKey}-01T00:00:00Z`));
}

const ANIME_ZONE_STICKER_PREFIX = "AZSTICKER:";
type StickerTarget = "dm" | "global" | "watch";
type GiphySticker = {
  id: string;
  title?: string;
  images?: {
    fixed_width?: { url?: string };
    fixed_width_small?: { url?: string };
    original?: { url?: string };
  };
};

function getStickerUrl(content: string): string | null {
  if (!content.startsWith(ANIME_ZONE_STICKER_PREFIX)) return null;
  const url = content.slice(ANIME_ZONE_STICKER_PREFIX.length).trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !/^media\d*\.giphy\.com$/i.test(parsed.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

function StickerPicker({ onSelect, onClose }: { onSelect: (url: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [stickers, setStickers] = useState<GiphySticker[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const apiKey = process.env.NEXT_PUBLIC_GIPHY_API_KEY;

  async function loadStickers(searchTerm = "") {
    if (!apiKey) {
      setError("GIPHY API key not found. Check NEXT_PUBLIC_GIPHY_API_KEY in .env.local and restart the app.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const endpoint = searchTerm.trim()
        ? `https://api.giphy.com/v1/stickers/search?api_key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(searchTerm.trim())}&limit=30&rating=pg&lang=en`
        : `https://api.giphy.com/v1/stickers/trending?api_key=${encodeURIComponent(apiKey)}&limit=30&rating=pg`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error(response.status === 401 ? "GIPHY rejected the API key. Check that it was copied correctly." : `GIPHY returned an error (${response.status}).`);
      const payload = await response.json();
      setStickers(Array.isArray(payload.data) ? payload.data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load stickers from GIPHY.");
      setStickers([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void loadStickers(); }, []);

  return (
    <div className="fixed bottom-[88px] left-3 z-[120] flex max-h-[min(430px,65dvh)] w-[min(370px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-[#454b66] bg-[#171a27] text-white shadow-2xl sm:bottom-24 sm:left-6">
      <div className="flex items-center gap-2 border-b border-[#34384d] p-3">
        <div className="min-w-0 flex-1"><p className="text-sm font-black">Anizoni Stickers</p><p className="text-[10px] text-[#aeb7d5]">Powered by GIPHY</p></div>
        <button type="button" onClick={onClose} aria-label="Close stickers" className="rounded-lg px-2 py-1 text-lg text-[#aeb7d5] hover:bg-[#30364c]">×</button>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void loadStickers(query); }} className="flex gap-2 border-b border-[#34384d] p-3">
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search anime stickers…" className="min-w-0 flex-1 rounded-xl border border-[#414760] bg-[#22263a] px-3 py-2 text-sm text-white outline-none placeholder:text-[#8c94b0] focus:border-[#9d8cf0]" />
        <button type="submit" disabled={loading} className="rounded-xl bg-[#8055d6] px-3 py-2 text-xs font-black text-white disabled:opacity-50">Search</button>
      </form>
      <div className="flex items-center justify-between px-3 pt-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#aeb7d5]">{query.trim() ? `Results for “${query.trim()}”` : "Trending stickers"}</span>
        <button type="button" onClick={() => { setQuery(""); void loadStickers(""); }} className="text-[10px] font-bold text-[#b9a8ff]">Trending</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {loading ? <p className="py-10 text-center text-xs text-[#aeb7d5]">Loading stickers…</p> : error ? <p role="alert" className="px-3 py-8 text-center text-xs leading-5 text-rose-300">{error}</p> : stickers.length === 0 ? <p className="py-10 text-center text-xs text-[#aeb7d5]">No stickers found. Try another search.</p> : <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{stickers.map((sticker) => {
          const sendUrl = sticker.images?.fixed_width?.url || sticker.images?.original?.url;
          const previewUrl = sticker.images?.fixed_width_small?.url || sendUrl;
          if (!sendUrl || !previewUrl) return null;
          return <button key={sticker.id} type="button" title={sticker.title || "Send sticker"} onClick={() => onSelect(sendUrl)} className="flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-[#252a3d] p-1 transition hover:bg-[#343953] focus:outline-none focus:ring-2 focus:ring-violet-400"><img src={previewUrl} alt={sticker.title || "GIPHY sticker"} loading="lazy" className="max-h-full max-w-full object-contain" /></button>;
        })}</div>}
      </div>
      <div className="border-t border-[#34384d] px-3 py-2 text-center text-[9px] text-[#8c94b0]">Powered by GIPHY</div>
    </div>
  );
}

type WatchEmbedInfo = { type: "youtube" | "vimeo" | "instagram" | "tiktok" | "video" | "invalid"; src: string };

function WatchRoomPlayer({ client, room, getEmbed, isHost }: { client: ReturnType<typeof createClient>; room: WatchRoom; getEmbed: (url: string) => WatchEmbedInfo; isHost: boolean }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const applyingRemote = useRef(false);
  const lastStamp = useRef(0);
  const playingRef = useRef(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const embed = room.video_url ? getEmbed(room.video_url) : { type: "invalid" as const, src: "" };
  const supportsSync = embed.type === "youtube" || embed.type === "video";

  function youtubeCommand(func: string, args: unknown[] = []) {
    iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
  }

  function applyRemote(row: { playback_position: number; is_playing: boolean; playback_updated_at: string | null }, force = false) {
    if (!row.playback_updated_at) return;
    const stamp = new Date(row.playback_updated_at).getTime();
    if (!Number.isFinite(stamp) || (!force && stamp <= lastStamp.current)) return;
    lastStamp.current = stamp;
    const elapsed = row.is_playing ? Math.max(0, (Date.now() - stamp) / 1000) : 0;
    const target = Math.max(0, Number(row.playback_position || 0) + elapsed);
    playingRef.current = row.is_playing;
    setIsPlaying(row.is_playing);
    setCurrentTime(target);
    applyingRemote.current = true;
    if (embed.type === "video" && videoRef.current) {
      const player = videoRef.current;
      if (Math.abs(player.currentTime - target) > 1.5) player.currentTime = target;
      if (row.is_playing && player.paused) void player.play().catch(() => undefined);
      if (!row.is_playing && !player.paused) player.pause();
    } else if (embed.type === "youtube") {
      youtubeCommand("seekTo", [target, true]);
      youtubeCommand(row.is_playing ? "playVideo" : "pauseVideo");
    }
    window.setTimeout(() => { applyingRemote.current = false; }, 800);
  }

  async function saveState(position: number, playing: boolean) {
    const { data: auth } = await client.auth.getUser();
    if (!auth.user) return;
    const stamp = Math.max(Date.now(), lastStamp.current + 1);
    const updatedAt = new Date(stamp).toISOString();
    const { error } = await client.from("anime_watch_rooms").update({ playback_position: Math.max(0, position), is_playing: playing, playback_updated_at: updatedAt }).eq("id", room.id);
    if (error) console.error("Room playback sync error:", error);
    else { lastStamp.current = stamp; playingRef.current = playing; setIsPlaying(playing); setCurrentTime(Math.max(0, position)); }
  }

  useEffect(() => {
    if (embed.type !== "youtube" || !isPlaying) return;
    const timer = window.setInterval(() => setCurrentTime((value) => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [embed.type, isPlaying]);

  useEffect(() => {
    if (!room.video_url || !supportsSync) return;
    lastStamp.current = 0;
    playingRef.current = false;
    setCurrentTime(0);
    setIsPlaying(false);
    let cancelled = false;
    const load = async () => {
      const { data, error } = await client.from("anime_watch_rooms").select("playback_position, is_playing, playback_updated_at").eq("id", room.id).maybeSingle();
      if (!cancelled && !error && data) applyRemote(data);
    };
    void load();
    const channel = client.channel(`watch-room-playback-${room.id}`).on("postgres_changes", { event: "UPDATE", schema: "public", table: "anime_watch_rooms", filter: `id=eq.${room.id}` }, (payload) => {
      const row = payload.new as { playback_position: number; is_playing: boolean; playback_updated_at: string | null };
      applyRemote(row);
    }).subscribe();
    const timer = window.setInterval(() => { void load(); }, 12000);
    return () => { cancelled = true; window.clearInterval(timer); void client.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id, room.video_url, embed.type]);

  async function togglePlayback() {
    if (!supportsSync) return;
    const next = !playingRef.current;
    const position = videoRef.current?.currentTime ?? currentTime;
    applyingRemote.current = true;
    if (embed.type === "video" && videoRef.current) {
      if (next) await videoRef.current.play().catch(() => undefined); else videoRef.current.pause();
    } else if (embed.type === "youtube") youtubeCommand(next ? "playVideo" : "pauseVideo");
    await saveState(position, next);
    window.setTimeout(() => { applyingRemote.current = false; }, 800);
  }

  async function seekBy(delta: number) {
    if (!supportsSync) return;
    const position = Math.max(0, (videoRef.current?.currentTime ?? currentTime) + delta);
    if (embed.type === "video" && videoRef.current) videoRef.current.currentTime = position;
    else youtubeCommand("seekTo", [position, true]);
    await saveState(position, playingRef.current);
  }

  if (!room.video_url || embed.type === "invalid") return <div className="flex h-full w-full min-h-0 flex-col items-center justify-center overflow-hidden px-4 text-center"><span className="text-3xl sm:text-4xl">📺</span><p className="mt-2 text-sm font-black text-white">No stream added yet</p><p className="mt-1 max-w-[min(90%,24rem)] text-xs leading-5 text-[#929ab8]">Add a supported video link below to start watching together.</p></div>;

  return <div className="relative flex h-full min-h-0 w-full flex-col bg-black">
    <div className="relative min-h-0 flex-1 bg-black">{embed.type === "video" ? <video ref={videoRef} key={room.video_url} src={embed.src} controls={false} playsInline preload="metadata" onLoadedMetadata={() => { if (room.playback_updated_at) applyRemote(room, true); }} onPlay={() => { if (!applyingRemote.current) void saveState(videoRef.current?.currentTime || 0, true); }} onPause={() => { if (!applyingRemote.current) void saveState(videoRef.current?.currentTime || 0, false); }} onSeeked={() => { if (!applyingRemote.current) void saveState(videoRef.current?.currentTime || 0, playingRef.current); }} onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)} className="h-full w-full bg-black object-contain" /> : <iframe ref={iframeRef} key={room.video_url} src={embed.src} onLoad={() => { if (room.playback_updated_at) applyRemote(room, true); }} title={`${room.name} stream`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="h-full w-full border-0 bg-black" />}</div>
    {isHost && supportsSync && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="pointer-events-auto flex items-center gap-3 rounded-full border border-white/15 bg-black/65 px-3 py-2 shadow-2xl backdrop-blur-md"><button type="button" aria-label="Back 10 seconds" onClick={() => void seekBy(-10)} className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-black text-white hover:bg-white/15">↶<span className="sr-only">10</span></button><button type="button" aria-label={isPlaying ? "Pause for everyone" : "Play for everyone"} onClick={() => void togglePlayback()} className="flex h-14 w-14 items-center justify-center rounded-full bg-violet-600 text-xl font-black text-white shadow-lg shadow-violet-950/50">{isPlaying ? "Ⅱ" : "▶"}</button><button type="button" aria-label="Forward 10 seconds" onClick={() => void seekBy(10)} className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-black text-white hover:bg-white/15">↷<span className="sr-only">10</span></button></div></div>}
    {isHost && supportsSync && <div className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-[10px] font-semibold text-white/80">Shared playback · {Math.floor(currentTime / 60)}:{String(Math.floor(currentTime % 60)).padStart(2,"0")}</div>}
    {!supportsSync && <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-black/65 px-3 py-2 text-center text-[10px] text-white/80">This provider manages its own playback controls; synchronisation may be limited.</div>}
  </div>;
}


type LeaderboardCategory = "az" | "exp" | "time";
type LeaderboardRow = {
  user_id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  score: number;
  rank: number;
};

function LeaderboardComingSoon({ client, userId }: { client: ReturnType<typeof createClient>; userId: string }) {
  const [category, setCategory] = useState<LeaderboardCategory>("az");
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [joined, setJoined] = useState(false);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [announcement, setAnnouncement] = useState<LeaderboardRow | null>(null);
  const [shadowMonarch, setShadowMonarch] = useState<LeaderboardRow | null>(null);
  const [announcementVisible, setAnnouncementVisible] = useState(false);
  const touchStart = useRef<number | null>(null);
  const categories: LeaderboardCategory[] = ["az", "exp", "time"];
  const winner = shadowMonarch;

  async function loadBoard() {
    const { data: membership, error: membershipError } = await client
      .from("anime_leaderboard_members")
      .select("user_id")
      .eq("user_id", userId)
      .maybeSingle();
    if (membershipError) throw membershipError;
    setJoined(Boolean(membership));
    if (!membership) {
      setRows([]);
      setLoading(false);
      return;
    }
    const { data, error: boardError } = await client.rpc("anime_leaderboard_get", { p_category: category });
    if (boardError) throw boardError;
    setRows((Array.isArray(data) ? data : []) as LeaderboardRow[]);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const { data: membership, error: membershipError } = await client
          .from("anime_leaderboard_members").select("user_id").eq("user_id", userId).maybeSingle();
        if (membershipError) throw membershipError;
        if (!active) return;
        setJoined(Boolean(membership));
        const [{ data, error: boardError }, { data: azData, error: azError }] = await Promise.all([
          client.rpc("anime_leaderboard_get", { p_category: category }),
          client.rpc("anime_leaderboard_get", { p_category: "az" }),
        ]);
        if (boardError) throw boardError;
        if (azError) throw azError;
        if (!active) return;
        setRows((Array.isArray(data) ? data : []) as LeaderboardRow[]);
        const azRows = (Array.isArray(azData) ? azData : []) as LeaderboardRow[];
        setShadowMonarch(azRows.find((row) => row.rank === 1) || null);
        if (membership && document.visibilityState === "visible" && document.hasFocus()) {
          await client.rpc("anime_leaderboard_heartbeat");
        }
        setError("");
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not load the Hunter rankings.");
      } finally {
        if (active) setLoading(false);
      }
    };
    setLoading(true);
    void refresh();
    const interval = window.setInterval(() => void refresh(), 30000);
    // Profile changes (including avatar changes) refresh the RPC result immediately.
    const profileChannel = client.channel(`anime-leaderboard-profiles-${userId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "anime_profiles" }, () => { void refresh(); })
      .subscribe();
    return () => {
      active = false;
      window.clearInterval(interval);
      void client.removeChannel(profileChannel);
    };
  }, [client, userId, category]);

  useEffect(() => {
    if (!winner) return;
    setAnnouncement(winner);
    setAnnouncementVisible(true);
    const timer = window.setTimeout(() => setAnnouncementVisible(false), 5000);
    return () => window.clearTimeout(timer);
  }, [winner?.user_id]);

  async function joinRankings() {
    setJoining(true);
    setError("");
    try {
      const { error: joinError } = await client.rpc("anime_leaderboard_join");
      if (joinError) throw joinError;
      await loadBoard();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join the rankings.");
    } finally {
      setJoining(false);
    }
  }

  function moveCategory(direction: number) {
    const current = categories.indexOf(category);
    setCategory(categories[(current + direction + categories.length) % categories.length]);
  }

  const categoryName = category === "az" ? "AZ COINS" : category === "exp" ? "EXPERIENCE" : "TIME SPENT";
  const formatScore = (score: number) => category === "time"
    ? `${Math.floor(score / 3600)}h ${Math.floor((score % 3600) / 60)}m`
    : Math.max(0, Number(score) || 0).toLocaleString();

  const podium = [1, 2, 3].map((rank) => rows.find((row) => row.rank === rank)).filter(Boolean) as LeaderboardRow[];
  const crownName = (rank: number) => rank === 1
    ? (category === "az" ? "SHADOW MONARCH" : category === "time" ? "BERU" : "1ST PLACE")
    : rank === 2 ? "SILVER CROWN" : "BRONZE CROWN";
  const avatar = (row: LeaderboardRow, size: string) => <div className={`relative flex ${size} shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-sky-300/50 bg-[#101b32] text-lg font-black text-sky-100 shadow-[0_0_25px_rgba(14,165,233,.22)]`}>
    {row.avatar_url ? <img src={row.avatar_url} alt={`${row.username}'s avatar`} className="h-full w-full object-cover" /> : (row.display_name || row.username || "?").charAt(0).toUpperCase()}
  </div>;

  return <section className="relative min-h-[calc(100dvh-170px)] w-full overflow-hidden bg-[#050b18] px-3 pb-10 pt-5 text-white sm:px-6">
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(0,139,255,.2),transparent_48%),linear-gradient(180deg,#071326_0%,#050b18_65%)]" />
    <div className="relative z-10 mx-auto w-full max-w-6xl">
      <div className="text-center">
        <p className="text-[9px] font-black tracking-[.55em] text-sky-300/70 sm:text-[10px]">ANIZONI · HUNTER ASSOCIATION</p>
        <h1 className="mt-2 text-3xl font-black tracking-[.08em] sm:text-5xl">HUNTER <span className="text-sky-300">RANKINGS</span></h1>
        <p className="mt-2 text-[10px] font-bold tracking-[.25em] text-slate-400">WEEKLY HUNTER SEASON · SCORES RESET EVERY MONDAY</p>
      </div>

      <div className="mx-auto mt-7 flex max-w-xl items-center gap-2 rounded-2xl border border-sky-300/20 bg-[#0b172b]/90 p-2 shadow-[0_0_35px_rgba(0,125,255,.09)]">
        <button type="button" onClick={() => moveCategory(-1)} aria-label="Previous ranking" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/15 bg-white/[.04] text-xl text-sky-200">‹</button>
        <div className="min-w-0 flex-1 text-center" onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientX ?? null; }} onTouchEnd={(event) => { if (touchStart.current === null) return; const delta = event.changedTouches[0].clientX - touchStart.current; if (Math.abs(delta) > 45) moveCategory(delta < 0 ? 1 : -1); touchStart.current = null; }}>
          <p className="text-[8px] font-black tracking-[.4em] text-sky-300/55">CURRENT CATEGORY</p>
          <p className="mt-0.5 text-sm font-black tracking-[.22em] text-white sm:text-base">{categoryName}</p>
          <div className="mt-2 flex justify-center gap-1.5">{categories.map((item) => <button key={item} type="button" onClick={() => setCategory(item)} aria-label={`Show ${item} rankings`} className={`h-1 rounded-full transition-all ${category === item ? "w-7 bg-sky-300" : "w-3 bg-slate-600"}`} />)}</div>
        </div>
        <button type="button" onClick={() => moveCategory(1)} aria-label="Next ranking" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/15 bg-white/[.04] text-xl text-sky-200">›</button>
      </div>

      {error && <p role="alert" className="mx-auto mt-4 max-w-2xl rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-center text-xs text-rose-200">{error}</p>}

      {!joined && <div className="mx-auto mt-8 max-w-xl rounded-3xl border border-sky-300/20 bg-[#0b172b]/90 p-7 text-center shadow-[0_0_45px_rgba(0,125,255,.08)]">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-sky-300/25 bg-sky-400/10 text-3xl">⚔️</div>
        <h2 className="mt-5 text-xl font-black">Your hunter journey starts here.</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-400">Join the rankings to compete for AZ, build your future EXP level, and earn your place among the hunters. Only members who join are ranked.</p>
        <button type="button" onClick={() => void joinRankings()} disabled={joining} className="mt-6 w-full rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-5 py-3.5 text-sm font-black tracking-wider text-white shadow-[0_0_25px_rgba(14,165,233,.25)] transition hover:brightness-110 disabled:opacity-50">{joining ? "REGISTERING…" : "JOIN THE RANKINGS"}</button>
      </div>}
        {category === "exp" ? <div className="mx-auto mt-8 max-w-xl rounded-3xl border border-sky-300/20 bg-[#0b172b]/90 px-6 py-12 text-center"><div className="text-4xl">✧</div><p className="mt-4 text-xs font-black tracking-[.35em] text-sky-300">EXPERIENCE SYSTEM</p><h2 className="mt-3 text-2xl font-black">Coming soon.</h2><p className="mt-3 text-sm leading-6 text-slate-400">EXP will come from being active in Anizoni, sending messages, and joining Watch. Levels and rewards will be introduced in a later update.</p></div> : <>
        <div className="mt-7 grid grid-cols-3 items-end gap-2 sm:mx-auto sm:max-w-3xl sm:gap-5">
          {[podium.find((row) => row.rank === 2), podium.find((row) => row.rank === 1), podium.find((row) => row.rank === 3)].map((row, index) => {
            const rank = index === 0 ? 2 : index === 1 ? 1 : 3;
            const tone = rank === 1 ? "border-sky-300/55 shadow-[0_0_38px_rgba(14,165,233,.22)]" : rank === 2 ? "border-slate-300/30" : "border-orange-300/25";
            return <div key={rank} className={`relative flex min-w-0 flex-col items-center rounded-2xl border ${tone} bg-gradient-to-b from-[#12243c] to-[#091326] px-2 pb-4 pt-4 ${rank === 1 ? "min-h-56 sm:min-h-64" : "min-h-48 sm:min-h-56"}`}>
              {rank === 1 && <>
                <div aria-hidden="true" className="pointer-events-none absolute -inset-3 -z-0 rounded-[1.4rem] bg-sky-400/15 blur-2xl animate-pulse" />
                <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-[4.2rem] z-0 h-28 w-28 -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(56,189,248,.38)_0%,rgba(14,165,233,.16)_42%,transparent_72%)] blur-md animate-pulse sm:top-[4.5rem] sm:h-36 sm:w-36" />
              </>}
              <span aria-label={rank === 1 ? "Gold crown" : rank === 2 ? "Silver crown" : "Bronze crown"} className={`relative z-10 text-2xl ${rank === 1 ? "text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,.65)]" : rank === 2 ? "text-slate-200 drop-shadow-[0_0_10px_rgba(226,232,240,.35)]" : "text-orange-300 drop-shadow-[0_0_10px_rgba(251,146,60,.35)]"}`}>♛</span>
              {row && rank === 1 ? <div className="relative z-10 my-2 flex h-20 w-20 items-center justify-center sm:h-24 sm:w-24">
                <div aria-hidden="true" className="absolute inset-0 rounded-full border border-sky-200/70 shadow-[0_0_12px_rgba(56,189,248,.9),0_0_30px_rgba(14,165,233,.75),inset_0_0_18px_rgba(56,189,248,.35)] animate-[spin_9s_linear_infinite]" />
                <div aria-hidden="true" className="absolute -inset-2 rounded-full bg-sky-400/25 blur-lg animate-pulse" />
                <span aria-hidden="true" className="absolute -left-1 top-2 h-2 w-2 rounded-full bg-cyan-200 shadow-[0_0_12px_4px_rgba(34,211,238,.8)] animate-ping" />
                <span aria-hidden="true" className="absolute -right-1 bottom-3 h-1.5 w-1.5 rounded-full bg-sky-100 shadow-[0_0_10px_3px_rgba(125,211,252,.9)] animate-pulse" />
                <span aria-hidden="true" className="absolute left-2 -bottom-0.5 h-1.5 w-1.5 rounded-full bg-blue-200 shadow-[0_0_10px_3px_rgba(96,165,250,.9)] animate-ping" />
                <div className="relative rounded-full p-[3px] shadow-[0_0_24px_rgba(14,165,233,.9)]">{avatar(row, "h-16 w-16 sm:h-20 sm:w-20")}</div>
              </div> : row ? <div className="relative z-10">{avatar(row, "h-12 w-12 sm:h-16 sm:w-16")}</div> : <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/5 text-slate-600">—</div>}
              <p className="mt-2 w-full truncate text-center text-xs font-black sm:text-sm">{row ? `@${row.username}` : "Awaiting hunter"}</p>
              <p className="mt-1 text-[8px] font-black tracking-[.14em] text-sky-200/65">{crownName(rank)}</p>
              <p className="mt-2 text-base font-black tabular-nums text-white">{row ? formatScore(row.score) : "—"}</p>
              <p className="mt-1 text-[8px] font-black tracking-[.3em] text-slate-500">#{rank}</p>
            </div>;
          })}
        </div>

        <div className="mt-8 overflow-hidden rounded-2xl border border-sky-300/15 bg-[#091426]/90">
          <div className="flex items-center justify-between border-b border-white/[.07] px-4 py-3"><div><p className="text-xs font-black tracking-[.18em]">HUNTER REGISTER</p><p className="mt-1 text-[9px] text-slate-500">{rows.length} ranked hunters</p></div><span className="rounded-lg border border-sky-300/20 bg-sky-300/5 px-2 py-1 text-[9px] font-black tracking-wider text-sky-200">{categoryName}</span></div>
          {loading ? <p className="px-4 py-10 text-center text-xs text-slate-500">Syncing hunter records…</p> : rows.length === 0 ? <p className="px-4 py-10 text-center text-xs text-slate-500">No hunters have joined this ranking yet.</p> : <div className="divide-y divide-white/[.06]">{rows.map((row) => <div key={row.user_id} className={`flex min-w-0 items-center gap-3 px-3 py-3 sm:px-5 ${row.rank === 1 ? "bg-sky-400/[.07]" : ""}`}>
            <span className={`w-7 shrink-0 text-center text-xs font-black tabular-nums ${row.rank <= 3 ? "text-sky-200" : "text-slate-500"}`}>{String(row.rank).padStart(2,"0")}</span>
            <div className="relative">{avatar(row, "h-10 w-10")}{row.rank === 1 && category === "az" && <span title="Shadow Monarch · Gold crown" className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-amber-200/70 bg-[#392b08] text-[11px] text-amber-200">♛</span>}{row.rank === 2 && <span title="Silver crown · 2nd place" className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-slate-200/70 bg-[#29313d] text-[11px] text-slate-100">♛</span>}{row.rank === 3 && <span title="Bronze crown · 3rd place" className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-orange-300/70 bg-[#3b2415] text-[11px] text-orange-200">♛</span>}{row.rank === 1 && category === "time" && <span title="Beru" className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-fuchsia-200/50 bg-[#321d43] text-[9px] text-fuchsia-100">✦</span>}</div>
            <div className="min-w-0 flex-1"><p className="truncate text-xs font-black text-white">{row.display_name || row.username}</p><p className="truncate text-[10px] text-slate-500">@{row.username}{row.rank === 1 && category === "az" ? " · SHADOW MONARCH" : row.rank === 1 && category === "time" ? " · BERU" : ""}</p></div>
            <p className="shrink-0 text-right text-xs font-black tabular-nums text-sky-200">{formatScore(row.score)}</p>
          </div>)}</div>}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-[9px] font-bold tracking-wider text-slate-600"><span>AZ · MAIN CURRENCY</span><span>EXP · LEVELS COMING LATER</span><span>TIME · ACTIVE PRESENCE</span><span>GIFTER · OPENS DEC 10</span></div>
        </>}
    </div>

    {announcementVisible && announcement && <div role="status" className="fixed inset-x-3 top-4 z-[150] mx-auto max-w-lg animate-[az-message-in_.45s_ease-out_both] rounded-2xl border border-sky-300/40 bg-[#071629]/95 p-4 shadow-[0_0_45px_rgba(14,165,233,.25)] backdrop-blur-xl">
      <div className="flex items-center gap-3">{avatar(announcement, "h-12 w-12")}<div className="min-w-0 flex-1"><p className="text-[9px] font-black tracking-[.24em] text-sky-300">SYSTEM MESSAGE</p><p className="mt-1 text-[10px] font-bold leading-4 text-white sm:text-xs">A NEW SHADOW MONARCH HAS BEEN RECOGNIZED.</p><p className="mt-1 truncate text-xs font-black text-sky-200">NEW SHADOW MONARCH: @{announcement.username}</p></div><button type="button" onClick={() => setAnnouncementVisible(false)} aria-label="Dismiss announcement" className="self-start text-slate-500">×</button></div>
    </div>}
  </section>;
}

function DMVoiceControls({ friendName, minimized, onMinimize, onReturn, onLeave }: { friendName: string; minimized: boolean; onMinimize: () => void; onReturn: () => void; onLeave: () => void }) {
  const { localParticipant } = useLocalParticipant();
  const participants = useParticipants();
  const [micEnabled, setMicEnabled] = useState(false);
  const [micBusy, setMicBusy] = useState(false);
  const [micError, setMicError] = useState("");
  const remoteParticipants = participants.filter((participant) => participant.identity !== localParticipant.identity);
  const remoteSpeaking = remoteParticipants.some((participant) => participant.isSpeaking);

  async function toggleMicrophone() {
    if (micBusy) return;
    setMicBusy(true);
    setMicError("");
    try {
      // The microphone is requested only after the user explicitly presses this button.
      await localParticipant.setMicrophoneEnabled(!micEnabled);
      setMicEnabled((current) => !current);
    } catch (error) {
      setMicError(error instanceof Error ? error.message : "Microphone permission was denied or unavailable.");
    } finally {
      setMicBusy(false);
    }
  }

  if (minimized) return <div className="fixed bottom-[max(92px,calc(env(safe-area-inset-bottom)+82px))] right-3 z-[160] flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-2xl border border-emerald-300/25 bg-[#151b2a]/95 p-2 text-white shadow-[0_12px_50px_rgba(0,0,0,.55)] backdrop-blur-xl sm:right-6">
    <span className={`ml-1 h-2.5 w-2.5 shrink-0 rounded-full ${remoteSpeaking ? "animate-pulse bg-emerald-400" : "bg-emerald-500"}`} />
    <button type="button" onClick={onReturn} className="min-w-0 rounded-xl px-2 py-2 text-left hover:bg-white/5" aria-label="Return to voice call">
      <span className="block max-w-[38vw] truncate text-xs font-black sm:max-w-48">{friendName}</span>
      <span className="block text-[10px] text-emerald-200/80">📞 Return to call · {remoteParticipants.length ? "Connected" : "Connecting"}</span>
    </button>
    <button type="button" onClick={onLeave} aria-label="End voice call" title="End call" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-lg text-white hover:bg-rose-500">✕</button>
  </div>;

  return <div className="fixed inset-0 z-[160] flex items-center justify-center bg-[#050711]/95 p-4 backdrop-blur-xl">
    <div className="relative w-full max-w-md rounded-[2rem] border border-violet-300/20 bg-gradient-to-b from-[#20243a] to-[#10121b] p-6 text-center text-white shadow-[0_25px_90px_rgba(0,0,0,.65)]">
      <button type="button" onClick={onMinimize} aria-label="Minimize call and return to Anizoni" title="Return to Anizoni" className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[.06] text-xl text-slate-200 transition hover:bg-white/10">⌄</button>
      <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border border-violet-300/30 bg-violet-500/10 text-4xl">📞</div>
      <p className="mt-5 text-[10px] font-black tracking-[.3em] text-violet-200/70">ANIZONI VOICE</p>
      <h2 className="mt-2 text-2xl font-black">{friendName}</h2>
      <p className="mt-2 text-sm text-slate-400">{remoteParticipants.length ? (remoteSpeaking ? "They're speaking" : "Connected · voice call active") : "Waiting for them to join…"}</p>
      <div className="mt-6 flex items-center justify-center gap-2 text-xs text-slate-300"><span className={`h-2.5 w-2.5 rounded-full ${remoteSpeaking ? "animate-pulse bg-emerald-400" : "bg-slate-500"}`} />{remoteParticipants.length ? "Friend connected" : "Invite sent"}</div>
      <div className="mt-8 flex items-center justify-center gap-4">
        <button type="button" onClick={() => void toggleMicrophone()} disabled={micBusy} className={`flex h-16 w-16 items-center justify-center rounded-full border text-2xl transition ${micEnabled ? "border-emerald-300/40 bg-emerald-500/20 text-emerald-100" : "border-white/10 bg-[#30354b] text-white"}`} aria-label={micEnabled ? "Mute microphone" : "Unmute microphone"}>{micEnabled ? "🎙️" : "🔇"}</button>
        <button type="button" onClick={onLeave} className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-2xl text-white shadow-lg shadow-rose-950/40 transition hover:bg-rose-500" aria-label="End voice call">✕</button>
      </div>
      <p className="mt-3 text-[11px] text-slate-400">{micEnabled ? "Microphone on · tap to mute" : "You're muted · tap to enable your microphone"}</p>
      {micError && <p role="alert" className="mt-3 rounded-xl border border-rose-400/20 bg-rose-500/10 p-3 text-xs text-rose-200">{micError}</p>}
      <p className="mt-5 text-[10px] leading-5 text-slate-500">Tap the down arrow to return to Anizoni without ending your call. Your microphone stays off until you choose to enable it.</p>
    </div>
  </div>;
}

function DMVoiceCall({ friendId, friendName, minimized, onMinimize, onReturn, onLeave }: { friendId: string; friendName: string; minimized: boolean; onMinimize: () => void; onReturn: () => void; onLeave: () => void }) {
  const [token, setToken] = useState("");
  const [serverUrl, setServerUrl] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function connect() {
      try {
        const response = await fetch("/api/livekit/dm-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ friendId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not start the voice call.");
        if (!result.token || !result.serverUrl) throw new Error("LiveKit returned an incomplete voice connection.");
        if (!cancelled) { setToken(result.token); setServerUrl(result.serverUrl); }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "Could not connect to voice chat.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void connect();
    return () => { cancelled = true; };
  }, [friendId]);

  if (loading) return <div className="fixed inset-0 z-[160] flex items-center justify-center bg-[#050711]/95 p-6 text-center text-sm text-white">Connecting to secure voice room…</div>;
  if (error || !token || !serverUrl) return <div className="fixed inset-0 z-[160] flex items-center justify-center bg-[#050711]/95 p-4"><div className="w-full max-w-sm rounded-3xl border border-rose-300/20 bg-[#171a27] p-6 text-center text-white"><p className="text-lg font-black">Voice call unavailable</p><p className="mt-2 break-words text-sm text-rose-200">{error || "Could not create a voice connection."}</p><button type="button" onClick={onLeave} className="mt-5 rounded-xl bg-[#343953] px-5 py-3 text-sm font-bold">Close</button></div></div>;

  return <LiveKitRoom serverUrl={serverUrl} token={token} connect={true} audio={false} video={false} className="contents" onError={(cause) => setError(cause.message)}>
    <RoomAudioRenderer />
    <DMVoiceControls friendName={friendName} minimized={minimized} onMinimize={onMinimize} onReturn={onReturn} onLeave={onLeave} />
  </LiveKitRoom>;
}

function WatchVoicePanel({ roomId, members, hostId, currentUserId, onModerate }: { roomId: string; members: WatchRoomMember[]; hostId: string; currentUserId: string; onModerate: (userId: string, action: "kick" | "ban") => void }) {
  const [token, setToken] = useState("");
  const [serverUrl, setServerUrl] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    async function connect() {
      try {
        const response = await fetch("/api/livekit/watch-voice-token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roomId }) });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not join room voice chat.");
        if (!result.token || !result.serverUrl) throw new Error("LiveKit returned an incomplete voice connection.");
        if (!cancelled) { setToken(result.token); setServerUrl(result.serverUrl); }
      } catch (error) { if (!cancelled) setConnectionError(error instanceof Error ? error.message : "Voice chat is unavailable."); }
      finally { if (!cancelled) setLoading(false); }
    }
    void connect();
    return () => { cancelled = true; };
  }, [roomId]);
  if (loading) return <div className="px-1 py-1 text-[10px] text-[#8992ae]">🎙️ Connecting to room voice…</div>;
  if (connectionError || !token || !serverUrl) return <div role="status" className="px-1 py-1 text-[10px] text-rose-200">Voice unavailable: {connectionError || "Could not connect."}</div>;
  return <LiveKitRoom key={roomId} serverUrl={serverUrl} token={token} connect={true} audio={false} video={false} className="contents" onError={(error) => setConnectionError(error.message)}>
    <RoomAudioRenderer />
    <WatchVoiceControls members={members} hostId={hostId} currentUserId={currentUserId} onModerate={onModerate} />
  </LiveKitRoom>;
}

function WatchVoiceControls({ members, hostId, currentUserId, onModerate }: { members: WatchRoomMember[]; hostId: string; currentUserId: string; onModerate: (userId: string, action: "kick" | "ban") => void }) {
  const { localParticipant } = useLocalParticipant();
  const participants = useParticipants();
  const [micBusy, setMicBusy] = useState(false);
  const [micError, setMicError] = useState("");
  const micEnabled = localParticipant.isMicrophoneEnabled;
  async function toggleMic() {
    if (micBusy) return;
    setMicBusy(true); setMicError("");
    try { await localParticipant.setMicrophoneEnabled(!micEnabled); }
    catch (error) { setMicError(error instanceof Error ? error.message : "Microphone permission was denied."); }
    finally { setMicBusy(false); }
  }
  const participantById = new Map(participants.map((participant) => [participant.identity, participant]));
  return <div className="space-y-1">
    <div className="flex min-w-0 items-center gap-2">
      <button type="button" onClick={() => void toggleMic()} disabled={micBusy} className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-[10px] font-black transition ${micEnabled ? "bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-300/30" : "bg-[#222c3d] text-white ring-1 ring-white/10"}`} aria-label={micEnabled ? "Turn microphone off" : "Turn microphone on"}>{micEnabled ? "🎙️ Mic on" : "🔇 Mic off"}</button>
      <span className="min-w-0 truncate text-[9px] text-[#8992ae]">Everyone joins muted</span>
    </div>
    <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1">{members.map((member) => {
      const participant = participantById.get(member.user_id);
      const isMicOn = !!participant?.isMicrophoneEnabled;
      return <span key={member.user_id} title={`${member.display_name}: ${isMicOn ? "Mic On" : "Mic Off"}`} className="flex items-center gap-1 rounded-full border border-[#414760] bg-[#22263a] py-1 pl-1 pr-2 text-[9px] text-[#cbd2e8]">
        {member.avatar_url ? <img src={member.avatar_url} alt="" className="h-5 w-5 rounded-full object-cover"/> : <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#51427f]">{member.display_name.charAt(0).toUpperCase()}</span>}
        <span>{member.display_name}{member.user_id === hostId ? " · Host" : ""}</span>
        <span className={`font-black ${isMicOn ? "text-emerald-300" : "text-slate-500"}`}>{isMicOn ? "🎙️ On" : "🔇 Off"}</span>
        {hostId === currentUserId && member.user_id !== currentUserId && <span className="ml-1 flex gap-1"><button type="button" onClick={() => onModerate(member.user_id,"kick")} className="rounded bg-amber-400/10 px-1 py-0.5 font-black text-amber-200">K</button><button type="button" onClick={() => onModerate(member.user_id,"ban")} className="rounded bg-rose-400/10 px-1 py-0.5 font-black text-rose-200">B</button></span>}
      </span>;
    })}</div>
    {micError && <p role="alert" className="text-[10px] text-rose-300">{micError}</p>}
  </div>;
}

export default function Home() {
  const [supabase] = useState(() => createClient());

  const [screen, setScreen] = useState<Screen>("welcome");
  const [tab, setTab] = useState<Tab>("lobby");
  const [rolloutNow, setRolloutNow] = useState<number | null>(null);
  const [prelaunchBypass, setPrelaunchBypass] = useState(false);
  const rolloutEnd = Date.parse("2026-12-01T00:00:00+02:00");
  const isPreLaunch = rolloutNow !== null && rolloutNow < rolloutEnd && !prelaunchBypass;
  const rolloutRemaining = Math.max(0, rolloutEnd - (rolloutNow ?? Date.now()));
  const rolloutDays = Math.floor(rolloutRemaining / 86400000);
  const rolloutHours = Math.floor((rolloutRemaining % 86400000) / 3600000);
  const rolloutMinutes = Math.floor((rolloutRemaining % 3600000) / 60000);
  const rolloutSeconds = Math.floor((rolloutRemaining % 60000) / 1000);

  useEffect(() => {
    const update = () => setRolloutNow(Date.now());
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // The server checks the visitor IP. The allowed IP is never shipped in this client bundle.
  useEffect(() => {
    let cancelled = false;
    const checkAccess = async () => {
      try {
        const response = await fetch("/api/prelaunch-access", { cache: "no-store" });
        if (!response.ok) return;
        const result = await response.json();
        if (!cancelled) setPrelaunchBypass(result?.allowed === true);
      } catch {
        // If the check fails, keep the normal countdown restrictions in place.
      }
    };
    void checkAccess();
    const refresh = window.setInterval(() => void checkAccess(), 60000);
    return () => { cancelled = true; window.clearInterval(refresh); };
  }, []);

  useEffect(() => {
    if (isPreLaunch && (tab === "chat" || tab === "watch")) setTab("lobby");
  }, [isPreLaunch, tab]);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [appInstalled, setAppInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState("");

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    setAppInstalled(standalone);
    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> });
    };
    const handleInstalled = () => { setAppInstalled(true); setInstallPrompt(null); setInstallMessage("Anizoni is installed on this device."); };
    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", handlePrompt); window.removeEventListener("appinstalled", handleInstalled); };
  }, []);

  async function installAnimeZone() {
    if (appInstalled) return;
    if (!installPrompt) {
      setInstallMessage("To install, use your browser menu and choose ‘Install app’ or ‘Add to Home Screen’.");
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallMessage("Anizoni installation started.");
    setInstallPrompt(null);
  }

  const [username, setUsername] = useState("");
  const [isGuestAccount, setIsGuestAccount] = useState(false);
  const [restoringSession, setRestoringSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sendingReset, setSendingReset] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  // Profile state
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<ImageType | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [profileError, setProfileError] = useState("");
  const [azBalance, setAzBalance] = useState(0);
  const [azTransactions, setAzTransactions] = useState<{ id: string; amount: number; description: string; created_at: string }[]>([]);
  const [azWalletLoading, setAzWalletLoading] = useState(false);
  const [dailyAzNotice, setDailyAzNotice] = useState("");

  // Profile popup and instant image previews
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);

  // Friends and friend requests (works for guest and registered auth users).
  const [friendSearchOpen, setFriendSearchOpen] = useState(false);
  const [friendSearchTerm, setFriendSearchTerm] = useState("");
  const [friendSearchResults, setFriendSearchResults] = useState<FriendSearchResult[]>([]);
  const [friendSearchLoading, setFriendSearchLoading] = useState(false);
  const friendSearchSequence = useRef(0);
  const [friendActionLoading, setFriendActionLoading] = useState<string | null>(null);
  const [friendError, setFriendError] = useState("");
  const [friendNotice, setFriendNotice] = useState("");
  const [incomingRequests, setIncomingRequests] = useState<FriendRequest[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequest[]>([]);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendsLoading, setFriendsLoading] = useState(false);
  const [friendRequestsOpen, setFriendRequestsOpen] = useState(false);
  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [unreadByFriend, setUnreadByFriend] = useState<Record<string, number>>({});
  const [selectedChatFriendId, setSelectedChatFriendId] = useState("");
  const [chatMessages, setChatMessages] = useState<DirectMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState("");
  const [dmCallOpen, setDmCallOpen] = useState(false);
  const [dmCallMinimized, setDmCallMinimized] = useState(false);
  const [dmCallTarget, setDmCallTarget] = useState<{ id: string; name: string } | null>(null);
  const [dmCallError, setDmCallError] = useState("");
  const [incomingDmCall, setIncomingDmCall] = useState<{ from: string; displayName: string } | null>(null);
  const dmCallChannelRef = useRef<any>(null);
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [globalMessages, setGlobalMessages] = useState<GlobalMessage[]>([]);
  const [globalDraft, setGlobalDraft] = useState("");
  const [globalLoading, setGlobalLoading] = useState(false);
  const [globalSending, setGlobalSending] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [globalReplyTo, setGlobalReplyTo] = useState<GlobalMessage | null>(null);
  const [mentionSuggestions, setMentionSuggestions] = useState<FriendSearchResult[]>([]);
  const [mentionSearchLoading, setMentionSearchLoading] = useState(false);
  const [globalMentionNotice, setGlobalMentionNotice] = useState("");
  const [unreadMentionCount, setUnreadMentionCount] = useState(0);
  const globalTouchStart = useRef<{ x: number; y: number } | null>(null);
  const globalScrollRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [announcementDraft, setAnnouncementDraft] = useState("");
  const [announcementError, setAnnouncementError] = useState("");
  const [announcementSending, setAnnouncementSending] = useState(false);
  const [selectedGlobalMember, setSelectedGlobalMember] = useState<GlobalMessage | null>(null);

  // Watch streaming rooms
  const [watchRooms, setWatchRooms] = useState<WatchRoom[]>([]);
  const [watchRoomsLoading, setWatchRoomsLoading] = useState(false);
  const [activeWatchRoom, setActiveWatchRoom] = useState<WatchRoom | null>(null);
  const [watchRoomMembers, setWatchRoomMembers] = useState<WatchRoomMember[]>([]);
  const [watchRoomMessages, setWatchRoomMessages] = useState<WatchRoomMessage[]>([]);
  const [watchRoomMessagesLoading, setWatchRoomMessagesLoading] = useState(false);
  const [watchRoomDraft, setWatchRoomDraft] = useState("");
  const [watchRoomSending, setWatchRoomSending] = useState(false);
  const [watchRoomError, setWatchRoomError] = useState("");
  const [watchRoomNotice, setWatchRoomNotice] = useState("");
  const [watchRoomModalOpen, setWatchRoomModalOpen] = useState(false);
  const [watchRoomNameDraft, setWatchRoomNameDraft] = useState("");
  const [watchRoomCodeDraft, setWatchRoomCodeDraft] = useState("");
  const [watchRoomJoinDraft, setWatchRoomJoinDraft] = useState("");
  const [watchRoomBusy, setWatchRoomBusy] = useState(false);
  const [watchRoomVideoDraft, setWatchRoomVideoDraft] = useState("");
  const [watchRoomVideoSaving, setWatchRoomVideoSaving] = useState(false);
  const [watchRoomVideoError, setWatchRoomVideoError] = useState("");
  const [watchChatOpen, setWatchChatOpen] = useState(false);
  const watchRoomScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeWatchRoom) return;
    const orientation = window.screen.orientation as ScreenOrientation & { lock?: (value: "landscape") => Promise<void>; unlock?: () => void };
    void orientation.lock?.("landscape").catch(() => undefined);
    return () => { try { orientation.unlock?.(); } catch { /* browser may not support orientation unlock */ } };
  }, [activeWatchRoom?.id]);

  // Shared sticker picker state for DMs, Global and Watch room chat.
  const [stickerPickerTarget, setStickerPickerTarget] = useState<StickerTarget | null>(null);
  const [stickerSending, setStickerSending] = useState(false);

  // Community suggestion feed
  const [suggestionText, setSuggestionText] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [postingSuggestion, setPostingSuggestion] = useState(false);
  const [suggestionError, setSuggestionError] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [theme, setTheme] = useState<AnimeTheme>("dark");
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [themeSaving, setThemeSaving] = useState(false);
  const [themeMessage, setThemeMessage] = useState("");
  const [localClock, setLocalClock] = useState("");
  useEffect(() => { const updateClock = () => setLocalClock(new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Johannesburg", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date())); updateClock(); const timer = window.setInterval(updateClock, 1000); return () => window.clearInterval(timer); }, []);
  const [isShadowMonarch, setIsShadowMonarch] = useState(false);
  const [myLeaderboardRanks, setMyLeaderboardRanks] = useState<{ az: number | null; exp: number | null; time: number | null }>({ az: null, exp: null, time: null });
  const [avatarZoomUrl, setAvatarZoomUrl] = useState<string | null>(null);
  const [deletingSuggestionId, setDeletingSuggestionId] = useState<string | null>(null);
  const [deletingGlobalMessageId, setDeletingGlobalMessageId] = useState<string | null>(null);
  const [notificationEnabled, setNotificationEnabled] = useState(false);
  const [notificationSettingsLoading, setNotificationSettingsLoading] = useState(false);
  const [notificationSettingsError, setNotificationSettingsError] = useState("");

  // Monthly community anime theme voting and live site activity.
  const monthlyAnimeOptions = [
    "One Piece", "Naruto", "Jujutsu Kaisen", "Demon Slayer", "Solo Leveling",
    "Attack on Titan", "My Hero Academia", "Black Clover", "Bleach", "Dragon Ball",
    "Classroom of the Elite", "Death Note", "Chainsaw Man", "Spy x Family", "Hunter x Hunter",
  ];
  const [monthlyVotes, setMonthlyVotes] = useState<{ anime_name: string; votes: number; my_vote: boolean }[]>([]);
  const [monthlyVoteLoading, setMonthlyVoteLoading] = useState(false);
  const [monthlyVoteError, setMonthlyVoteError] = useState("");
  const [siteVisits, setSiteVisits] = useState(0);
  const [onlineNow, setOnlineNow] = useState(0);
  const [activePeopleOpen, setActivePeopleOpen] = useState(false);
  const [activePeople, setActivePeople] = useState<ActivePerson[]>([]);
  const [activePeopleLoading, setActivePeopleLoading] = useState(false);
  const [animeCovers, setAnimeCovers] = useState<Record<string, string>>({});
  const monthlyVoteMonthKey = getUpcomingThemeVoteMonthKey();
  const monthlyVoteMonthLabel = getMonthLabel(monthlyVoteMonthKey);


  useEffect(() => {
    if (!profileMenuOpen) return;
    void loadAzWallet();
    let cancelled = false;

    async function loadNotificationPreference() {
      setNotificationSettingsLoading(true);
      setNotificationSettingsError("");
      try {
        const response = await fetch("/api/notifications/preferences");
        if (!response.ok) throw new Error("Could not load notification settings.");
        const result = await response.json();
        if (!cancelled) setNotificationEnabled(Boolean(result.preferences?.enabled));
      } catch (err) {
        if (!cancelled) {
          setNotificationSettingsError(err instanceof Error ? err.message : "Could not load notification settings.");
        }
      } finally {
        if (!cancelled) setNotificationSettingsLoading(false);
      }
    }

    void loadNotificationPreference();
    return () => { cancelled = true; };
  }, [profileMenuOpen]);

  async function toggleProfileNotifications() {
    if (notificationSettingsLoading) return;
    setNotificationSettingsLoading(true);
    setNotificationSettingsError("");
    try {
      if (notificationEnabled) {
        const response = await fetch("/api/notifications/preferences", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ enabled: false }),
        });
        if (!response.ok) throw new Error("Could not turn notifications off.");
        setNotificationEnabled(false);
      } else {
        await enablePushNotifications();
        setNotificationEnabled(true);
      }
    } catch (err) {
      setNotificationSettingsError(err instanceof Error ? err.message : "Could not update notification settings.");
    } finally {
      setNotificationSettingsLoading(false);
    }
  }

  // Restore an existing guest or registered session when Anizoni is reopened.
  // Supabase persists the auth session in this browser until the user logs out.
  useEffect(() => {
    let cancelled = false;

    async function restoreExistingSession() {
      try {
        const { data: { session }, error: sessionError } =
          await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!session) return;

        const savedUsername = await getSavedUsername(session.user.id);
        if (!savedUsername || cancelled) return;

        setUsername(savedUsername);
        setIsGuestAccount(Boolean((session.user as { is_anonymous?: boolean }).is_anonymous));
        setScreen("lobby");
        setTab("lobby");
      } catch (restoreError) {
        console.error("Session restore error:", restoreError);
      } finally {
        if (!cancelled) setRestoringSession(false);
      }
    }

    void restoreExistingSession();
    return () => { cancelled = true; };
    // Run once when the app opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function isAnimeZoneAdmin(value: string) {
    const normalized = value.trim().replace(/^@/, "").toLowerCase();
    return normalized === "ootw_team" || normalized === "animeking" || normalized === "animeking2026" || normalized === "animezone2026" || normalized === "rohit" || normalized === "madara";
  }

  function AdminName({ value }: { value: string }) {
    if (!isAnimeZoneAdmin(value)) return <span className="inline-flex items-center gap-1.5">{value}<span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-black tracking-wide text-emerald-400">JUNIOR</span></span>;
    return <span className="inline-flex items-center gap-1"><span className="bg-gradient-to-r from-red-500 via-amber-400 via-green-500 via-cyan-500 via-blue-500 to-fuchsia-500 bg-clip-text font-black text-transparent">{value}</span><span aria-label="Anizoni admin" title="Anizoni admin" className="text-red-500">👑</span></span>;
  }

  function validUsername(value: string) {
    const clean = value.trim();

    if (clean.length < 3 || clean.length > 20) {
      return "Username must be between 3 and 20 characters.";
    }

    if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
      return "Use only letters, numbers and underscores.";
    }

    return "";
  }

  async function getOrCreateSession() {
    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) throw sessionError;

    if (session) return session.user;

    const { data, error: signInError } =
      await supabase.auth.signInAnonymously();

    if (signInError) throw signInError;

    if (!data.user) {
      throw new Error("Could not create your guest session.");
    }

    return data.user;
  }

  async function getSavedUsername(userId: string) {
    const { data, error: queryError } = await supabase
      .from("anime_usernames")
      .select("username")
      .eq("user_id", userId)
      .maybeSingle();

    if (queryError) throw queryError;

    return data?.username ?? null;
  }

  async function saveUsername(userId: string, value: string) {
    const clean = value.trim();

    const { error: insertError } = await supabase
      .from("anime_usernames")
      .insert({
        user_id: userId,
        username: clean,
        username_normalized: clean.toLowerCase(),
      });

    if (insertError) {
      if (insertError.code === "23505") {
        throw new Error(
          insertError.message.includes("user_id")
            ? "This account already has a username. Try signing in or continuing as a guest."
            : "That username is already taken. Try another one."
        );
      }

      throw insertError;
    }
  }

  async function loadAzWallet(userId?: string) {
    setAzWalletLoading(true);
    try {
      let id = userId;
      if (!id) {
        const { data: auth } = await supabase.auth.getUser();
        id = auth.user?.id;
      }
      if (!id) return;
      const [{ data: member, error: memberError }, { data: transactions, error: transactionError }] = await Promise.all([
        supabase.from("anime_leaderboard_members").select("az_balance").eq("user_id", id).maybeSingle(),
        supabase.from("anime_az_transactions").select("id, amount, description, created_at").eq("user_id", id).order("created_at", { ascending: false }).limit(5),
      ]);
      if (memberError) throw memberError;
      if (transactionError) throw transactionError;
      setAzBalance(Number(member?.az_balance || 0));
      setAzTransactions((transactions || []) as { id: string; amount: number; description: string; created_at: string }[]);
    } catch (err) {
      // The profile remains usable if the wallet migration has not been run yet.
      console.warn("AZ wallet is not available yet:", err);
    } finally {
      setAzWalletLoading(false);
    }
  }

  async function claimDailyAzReward(userId: string) {
    try {
      const { data, error: rewardError } = await supabase.rpc("anime_az_claim_daily_login");
      if (rewardError) throw rewardError;
      const result = data as { rewarded?: boolean; balance?: number } | null;
      if (typeof result?.balance === "number") setAzBalance(result.balance);
      if (result?.rewarded) setDailyAzNotice("Daily login reward: +20 AZ added to your wallet.");
      else setDailyAzNotice("Your daily +20 AZ reward has already been claimed.");
      await loadAzWallet(userId);
    } catch (err) {
      console.warn("Daily AZ reward is not available yet:", err);
    }
  }

  async function awardMessageAz(sourceType: "dm" | "global", messageId: string) {
    try {
      const { error: rewardError } = await supabase.rpc("anime_az_reward_message", {
        p_source_type: sourceType,
        p_message_id: messageId,
      });
      if (rewardError) throw rewardError;
      await loadAzWallet();
    } catch (err) {
      // Sending the message must still succeed if the reward service is unavailable.
      console.warn("AZ message reward could not be recorded:", err);
    }
  }

  // Create or load the user's profile.
  async function loadProfile() {
    setProfileLoading(true);
    setProfileError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) throw userError;
      if (!user) throw new Error("Please sign in again.");

      const { data: existingProfile, error: fetchError } = await supabase
        .from("anime_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (fetchError) throw fetchError;

      let currentProfile = existingProfile as Profile | null;

      if (!currentProfile) {
        const { data: newProfile, error: createError } = await supabase
          .from("anime_profiles")
          .insert({
            user_id: user.id,
            display_name: username,
            bio: "",
          })
          .select("*")
          .single();

        if (createError) throw createError;

        currentProfile = newProfile as Profile;
      }

      setProfile(currentProfile);
      setDisplayName(currentProfile.display_name || username);
      setBio(currentProfile.bio || "");

      await claimDailyAzReward(user.id);
      await updateLastSeen(user.id);
    } catch (err) {
      console.error("Profile loading error:", err);
      setProfileError(
        err instanceof Error
          ? err.message
          : "Could not load your profile."
      );
    } finally {
      setProfileLoading(false);
    }
  }

  async function updateLastSeen(userId?: string) {
    try {
      let id = userId;

      if (!id) {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) return;
        id = user.id;
      }

      const timestamp = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("anime_profiles")
        .update({ last_seen_at: timestamp })
        .eq("user_id", id);

      if (updateError) throw updateError;

      setProfile((previous) =>
        previous
          ? { ...previous, last_seen_at: timestamp }
          : previous
      );
    } catch (err) {
      console.error("Presence update error:", err);
    }
  }

  // Search automatically as the user types, with a short debounce so we do not
  // send a database request for every keystroke.
  useEffect(() => {
    const term = friendSearchTerm.trim();
    const sequence = ++friendSearchSequence.current;

    if (!friendSearchOpen || term.length < 2) {
      setFriendSearchResults([]);
      setFriendSearchLoading(false);
      if (term.length < 2) setFriendError("");
      return;
    }

    setFriendSearchLoading(true);
    setFriendError("");
    const timeout = window.setTimeout(async () => {
      try {
        const { data, error: searchError } = await supabase.rpc("anime_search_users", { search_term: term });
        if (sequence !== friendSearchSequence.current) return;
        if (searchError) throw searchError;
        setFriendSearchResults((data || []) as FriendSearchResult[]);
      } catch (err) {
        if (sequence !== friendSearchSequence.current) return;
        console.error("Friend search error:", err);
        setFriendSearchResults([]);
        setFriendError(err instanceof Error ? err.message : "Could not search Anizoni users.");
      } finally {
        if (sequence === friendSearchSequence.current) setFriendSearchLoading(false);
      }
    }, 300);

    return () => window.clearTimeout(timeout);
  }, [friendSearchTerm, friendSearchOpen]);

  async function sendFriendRequest(targetUserId: string) {
    setFriendActionLoading(targetUserId);
    setFriendError("");
    setFriendNotice("");
    try {
      const { error: requestError } = await supabase.rpc("anime_send_friend_request", { target_user_id: targetUserId });
      if (requestError) throw requestError;
      setFriendNotice("Friend request sent!");
      setSelectedGlobalMember((current) => current?.user_id === targetUserId ? null : current);
      setOutgoingRequests((current) => current.some((row) => row.recipient_id === targetUserId && row.status === "pending") ? current : [...current, { id: `local-${targetUserId}`, sender_id: profile?.user_id || "", recipient_id: targetUserId, status: "pending", created_at: new Date().toISOString() }]);
      setFriendSearchResults((current) => current.filter((person) => person.user_id !== targetUserId));
      await loadFriendData();
    } catch (err) {
      console.error("Send friend request error:", err);
      setFriendError(err instanceof Error ? err.message : "Could not send friend request.");
    } finally {
      setFriendActionLoading(null);
    }
  }

  async function respondToFriendRequest(requestId: string, decision: "accepted" | "declined") {
    setFriendActionLoading(requestId);
    setFriendError("");
    try {
      const { error: responseError } = await supabase.rpc("anime_respond_friend_request", { request_id: requestId, decision });
      if (responseError) throw responseError;
      await loadFriendData();
    } catch (err) {
      console.error("Friend request response error:", err);
      setFriendError(err instanceof Error ? err.message : "Could not update friend request.");
    } finally {
      setFriendActionLoading(null);
    }
  }

  async function loadFriendData() {
    setFriendsLoading(true);
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const currentUserId = authData.user?.id;
      if (!currentUserId) return;

      const { data: requestRows, error: requestsError } = await supabase
        .from("anime_friend_requests")
        .select("id, sender_id, recipient_id, status, created_at")
        .or(`sender_id.eq.${currentUserId},recipient_id.eq.${currentUserId}`)
        .order("created_at", { ascending: false });
      if (requestsError) throw requestsError;

      const rows = (requestRows || []) as FriendRequest[];
      setOutgoingRequests(rows.filter((row) => row.status === "pending" && row.sender_id === currentUserId));
      const accepted = rows.filter((row) => row.status === "accepted");
      const friendIds = accepted.map((row) => row.sender_id === currentUserId ? row.recipient_id : row.sender_id);
      const incomingRows = rows.filter((row) => row.status === "pending" && row.recipient_id === currentUserId);
      const relatedIds = Array.from(new Set([...friendIds, ...incomingRows.map((row) => row.sender_id)]));
      if (relatedIds.length === 0) {
        setIncomingRequests(incomingRows);
        setFriends([]);
        return;
      }

      const [{ data: names, error: namesError }, { data: profiles, error: profilesError }] = await Promise.all([
        supabase.from("anime_usernames").select("user_id, username").in("user_id", relatedIds),
        supabase.from("anime_profiles").select("user_id, display_name, bio, avatar_url, banner_url, last_seen_at").in("user_id", relatedIds),
      ]);
      if (namesError) throw namesError;
      if (profilesError) throw profilesError;
      const nameRows = names || [];
      const profileRows = profiles || [];
      setIncomingRequests(incomingRows.map((request) => {
        const name = nameRows.find((item) => item.user_id === request.sender_id);
        const person = profileRows.find((item) => item.user_id === request.sender_id);
        return { ...request, requester: name ? { user_id: request.sender_id, username: name.username, display_name: person?.display_name || name.username, bio: person?.bio || "", avatar_url: person?.avatar_url || null, last_seen_at: person?.last_seen_at || null } : undefined };
      }));
      const nextFriends: Friend[] = friendIds.flatMap((id) => {
        const name = nameRows.find((item) => item.user_id === id);
        if (!name) return [];
        const personProfile = profileRows.find((item) => item.user_id === id);
        const relation = accepted.find((row) => row.sender_id === id || row.recipient_id === id);
        return [{
          user_id: id,
          username: name.username,
          display_name: personProfile?.display_name || name.username,
          bio: personProfile?.bio || "",
          avatar_url: personProfile?.avatar_url || null,
          banner_url: personProfile?.banner_url || null,
          request_id: relation?.id || "",
          last_seen_at: personProfile?.last_seen_at || null,
          is_online: Boolean(personProfile?.last_seen_at && Date.now() - new Date(personProfile.last_seen_at).getTime() < 90000),
        }];
      });
      setFriends(nextFriends);
    } catch (err) {
      console.error("Friend data loading error:", err);
      const message = err instanceof TypeError && /fetch/i.test(err.message)
        ? "Could not reach Supabase while loading friends. Check the browser connection, NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY, and the Supabase project status."
        : err instanceof Error ? err.message : "Could not load friends.";
      setFriendError(message);
    } finally {
      setFriendsLoading(false);
    }
  }

  const selectedChatFriend = friends.find((friend) => friend.user_id === selectedChatFriendId) ?? null;
  const callFriendId = dmCallOpen ? dmCallTarget?.id : selectedChatFriendId;

  useEffect(() => {
    const currentUserId = profile?.user_id;
    if (screen !== "lobby" || (!dmCallOpen && tab !== "chat") || !currentUserId || !callFriendId) return;
    const pair = [currentUserId, callFriendId].sort().join("-");
    const channel = supabase.channel(`anime-dm-call-${pair}`, { config: { broadcast: { self: false } } });
    dmCallChannelRef.current = channel;
    channel
      .on("broadcast", { event: "invite" }, ({ payload }) => {
        if (payload?.from === callFriendId) {
          setIncomingDmCall({ from: payload.from, displayName: String(payload.displayName || selectedChatFriend?.display_name || selectedChatFriend?.username || "Your friend") });
        }
      })
      .on("broadcast", { event: "ended" }, ({ payload }) => {
        if (payload?.from === callFriendId) {
          setDmCallOpen(false);
          setDmCallMinimized(false);
          setDmCallTarget(null);
          setIncomingDmCall(null);
        }
      })
      .on("broadcast", { event: "declined" }, ({ payload }) => {
        if (payload?.from === callFriendId) {
          setDmCallOpen(false);
          setDmCallMinimized(false);
          setDmCallTarget(null);
          setDmCallError(`${dmCallTarget?.name || selectedChatFriend?.display_name || selectedChatFriend?.username || "Your friend"} declined the call.`);
        }
      })
      .subscribe();
    return () => {
      dmCallChannelRef.current = null;
      if (!dmCallOpen) setIncomingDmCall(null);
      void supabase.removeChannel(channel);
    };
  }, [supabase, screen, tab, profile?.user_id, selectedChatFriendId, callFriendId, selectedChatFriend?.display_name, selectedChatFriend?.username]);

  async function startDmVoiceCall() {
    if (!selectedChatFriend || dmCallOpen) return;
    setDmCallMinimized(false);
    setDmCallTarget({ id: selectedChatFriend.user_id, name: selectedChatFriend.display_name || selectedChatFriend.username });
    setDmCallError("");
    const channel = dmCallChannelRef.current;
    if (channel) {
      const result = await channel.send({ type: "broadcast", event: "invite", payload: { from: profile?.user_id, displayName: profile?.display_name || username } });
      if (result !== "ok") setDmCallError("Call invite could not be delivered. Ask your friend to open this chat and try again.");
    } else {
      setDmCallError("The call channel is still connecting. Try again in a moment.");
      return;
    }
    setDmCallOpen(true);
  }

  async function endDmVoiceCall() {
    if (dmCallChannelRef.current && profile?.user_id) {
      await dmCallChannelRef.current.send({ type: "broadcast", event: "ended", payload: { from: profile.user_id } });
    }
    setDmCallOpen(false);
    setDmCallMinimized(false);
    setDmCallTarget(null);
    setIncomingDmCall(null);
  }

  async function loadUnreadMessages(currentUserId?: string) {
    try {
      let id = currentUserId;
      if (!id) {
        const { data: auth } = await supabase.auth.getUser();
        id = auth.user?.id;
      }
      if (!id) return;

      const { data: readRows, error: readError } = await supabase
        .from("anime_dm_read_states")
        .select("friend_id, last_read_at")
        .eq("user_id", id);
      if (readError) throw readError;

      const { data: incoming, error: messageError } = await supabase
        .from("anime_direct_messages")
        .select("id, sender_id, recipient_id, content, created_at")
        .eq("recipient_id", id)
        .order("created_at", { ascending: false })
        .limit(500);
      if (messageError) throw messageError;

      const readAt = new Map<string, number>((readRows ?? []).map((row: { friend_id: string; last_read_at: string }) => [row.friend_id, new Date(row.last_read_at).getTime()]));
      const unread = (incoming ?? []).filter((message) => {
        const lastRead = readAt.get(message.sender_id);
        return lastRead === undefined || new Date(message.created_at).getTime() > lastRead;
      });
      const grouped = unread.reduce<Record<string, number>>((counts, message) => {
        counts[message.sender_id] = (counts[message.sender_id] || 0) + 1;
        return counts;
      }, {});
      setUnreadByFriend(grouped);
      setUnreadMessageCount(unread.length);
      setFriends((current) => current.map((friend) => ({ ...friend, unread_count: grouped[friend.user_id] || 0 })));
    } catch (err) {
      console.error("Unread chat count error:", err);
    }
  }

  async function loadChatMessages(friendId: string, markRead = true) {
    if (!friendId) return;
    setChatLoading(true);
    setChatError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Please sign in again.");

      const { data, error: messagesError } = await supabase
        .from("anime_direct_messages")
        .select("id, sender_id, recipient_id, content, created_at")
        .or(`and(sender_id.eq.${auth.user.id},recipient_id.eq.${friendId}),and(sender_id.eq.${friendId},recipient_id.eq.${auth.user.id})`)
        .order("created_at", { ascending: true })
        .limit(300);
      if (messagesError) throw messagesError;
      setChatMessages((data ?? []) as DirectMessage[]);

      if (markRead) {
        const { error: readError } = await supabase
          .from("anime_dm_read_states")
          .upsert({
            user_id: auth.user.id,
            friend_id: friendId,
            last_read_at: new Date().toISOString(),
          }, { onConflict: "user_id,friend_id" });
        if (readError) throw readError;
        await loadUnreadMessages(auth.user.id);
      }
    } catch (err) {
      console.error("Chat load error:", err);
      const message = err instanceof TypeError && /fetch/i.test(err.message)
        ? "Could not reach Supabase while loading this conversation. Check your connection, the public Supabase URL/key in the deployment environment, and the Supabase project status."
        : err instanceof Error ? err.message : "Could not load this conversation.";
      setChatError(message);
    } finally {
      setChatLoading(false);
    }
  }
async function requestDmPush(messageId: string) {
  try {
    const response = await fetch("/api/notifications/dm", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ messageId }),
    });

    if (!response.ok) {
      console.error("DM push notification failed:", await response.text());
    }
  } catch (error) {
    console.error("DM notification request failed:", error);
  }
}
  async function sendChatMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = chatDraft.trim();
    if (!content || !selectedChatFriend || chatSending) return;

    setChatSending(true);
    setChatError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Please sign in again.");

      const { data: insertedMessage, error: insertError } = await supabase
  .from("anime_direct_messages")
  .insert({
    sender_id: auth.user.id,
    recipient_id: selectedChatFriend.user_id,
    content,
  })
  .select("id")
  .single();

if (insertError) throw insertError;

if (insertedMessage?.id) {
  await requestDmPush(insertedMessage.id);
  await awardMessageAz("dm", insertedMessage.id);
}
      if (insertError) throw insertError;

      setChatDraft("");
      await loadChatMessages(selectedChatFriend.user_id, false);
      await loadUnreadMessages(auth.user.id);
    } catch (err) {
      console.error("Send chat message error:", err);
      setChatError(err instanceof Error ? err.message : "Could not send your message.");
    } finally {
      setChatSending(false);
    }
  }

  function openDirectMessage(friendId: string) {
    setSelectedChatFriendId(friendId);
    setChatMenuOpen(false);
    void loadChatMessages(friendId, true);
  }

  async function removeChatFriend() {
    if (!selectedChatFriend) return;
    const confirmed = window.confirm(`Remove ${selectedChatFriend.username} from your friends? Your existing messages will not be deleted.`);
    if (!confirmed) return;
    setFriendActionLoading(selectedChatFriend.user_id);
    setChatError("");
    try {
      const { error: removeError } = await supabase.from("anime_friend_requests").delete().eq("id", selectedChatFriend.request_id).eq("status", "accepted");
      if (removeError) throw removeError;
      setSelectedChatFriendId("");
      setChatMessages([]);
      await loadFriendData();
    } catch (err) {
      console.error("Remove friend error:", err);
      setChatError(err instanceof Error ? err.message : "Could not remove this friend. Check the friendship table's delete policy.");
    } finally {
      setFriendActionLoading(null);
      setChatMenuOpen(false);
    }
  }

  function openFriendProfile(friend: Friend) {
    setSelectedGlobalMember({ id: `profile-${friend.user_id}`, user_id: friend.user_id, username: friend.username, display_name: friend.display_name || friend.username, content: "", created_at: new Date().toISOString(), bio: friend.bio || "", avatar_url: friend.avatar_url, last_seen_at: friend.last_seen_at, banner_url: friend.banner_url || null });
    setChatMenuOpen(false);
  }

  function getActivityLabel(lastSeenAt: string | null) {
    if (!lastSeenAt) return "Activity unavailable";
    const elapsed = Math.max(0, Date.now() - new Date(lastSeenAt).getTime());
    if (elapsed < 90_000) return "Active now";
    const minutes = Math.floor(elapsed / 60_000);
    if (minutes < 60) return `Active ${minutes} min ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `Active ${hours} hr ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return "Active yesterday";
    return `Active ${days} days ago`;
  }

  useEffect(() => {
    if (screen === "lobby" && tab === "chat") {
      void loadFriendData();
      void loadUnreadMessages();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab]);

  useEffect(() => {
    if (!selectedChatFriendId) {
      setChatMessages([]);
      return;
    }
    void loadChatMessages(selectedChatFriendId, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChatFriendId]);

  useEffect(() => {
    if (screen !== "lobby" || tab !== "chat") return;
    const channel = supabase
      .channel("anime-zone-dm-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_direct_messages" }, () => {
        if (selectedChatFriendId) void loadChatMessages(selectedChatFriendId, true);
        void loadUnreadMessages();
        void loadFriendData();
      })
      .subscribe();
    const timer = window.setInterval(() => {
      void loadFriendData();
      void loadUnreadMessages();
      if (selectedChatFriendId) void loadChatMessages(selectedChatFriendId, true);
    }, 20000);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab, selectedChatFriendId]);

  useEffect(() => {
    const element = chatScrollRef.current;
    if (!element) return;
    const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    // Keep the latest messages in view, but don't yank someone away from older messages they're reading.
    if (distanceFromBottom < 180) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [chatMessages]);

  async function loadGlobalMessages() {
    setGlobalLoading(true);
    setGlobalError("");
    try {
      const { data, error: queryError } = await supabase
        .from("anime_global_messages")
        .select("id, user_id, username, content, created_at, reply_to")
        .order("created_at", { ascending: true })
        .limit(150);
      if (queryError) throw queryError;
      const rows = (data ?? []) as GlobalMessage[];
      const ids = [...new Set(rows.map((row) => row.user_id))];
      const [{ data: profiles }, { data: names }] = ids.length ? await Promise.all([
        supabase.from("anime_profiles").select("user_id, display_name, avatar_url, banner_url, bio, last_seen_at").in("user_id", ids),
        supabase.from("anime_usernames").select("user_id, username").in("user_id", ids),
      ]) : [{ data: [] }, { data: [] }];
      const enriched = rows.map((row) => {
        const person = (profiles ?? []).find((item) => item.user_id === row.user_id);
        const name = (names ?? []).find((item) => item.user_id === row.user_id);
        const replied = row.reply_to ? rows.find((candidate) => candidate.id === row.reply_to) : null;
        const repliedName = replied ? names?.find((item) => item.user_id === replied.user_id)?.username : null;
        return { ...row, display_name: person?.display_name || name?.username || row.username,
          avatar_url: person?.avatar_url || null, banner_url: person?.banner_url || null, bio: person?.bio || "",
          last_seen_at: person?.last_seen_at || null, reply_username: repliedName || replied?.username || null,
          reply_preview: replied?.content || null };
      });
      setGlobalMessages(enriched);
    } catch (err) {
      console.error("Global chat load error:", err);
      setGlobalError(err instanceof Error ? err.message : "Could not load Global Chat.");
    } finally {
      setGlobalLoading(false);
    }
  }

  // Suggest usernames while the member types an @mention in Global Chat.
  useEffect(() => {
    const match = globalDraft.match(/(?:^|\s)@([a-zA-Z0-9_]{1,20})$/);
    if (!match) {
      setMentionSuggestions([]);
      setMentionSearchLoading(false);
      return;
    }
    let active = true;
    setMentionSearchLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const { data, error: searchError } = await supabase.rpc("anime_search_users", { search_term: match[1] });
        if (searchError) throw searchError;
        if (active) setMentionSuggestions(((data || []) as FriendSearchResult[]).slice(0, 6));
      } catch (err) {
        console.error("Mention search error:", err);
        if (active) setMentionSuggestions([]);
      } finally {
        if (active) setMentionSearchLoading(false);
      }
    }, 180);
    return () => { active = false; window.clearTimeout(timer); };
  }, [globalDraft, supabase]);

  function chooseGlobalMention(person: FriendSearchResult) {
    setGlobalDraft((current) => current.replace(/(?:^|\s)@[a-zA-Z0-9_]{1,20}$/, (match) => `${match.startsWith(" ") ? " " : ""}@${person.username} `));
    setMentionSuggestions([]);
  }

  async function loadMentionNotifications() {
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { data, error: notificationError } = await supabase
        .from("anime_global_notifications")
        .select("id, message_id, sender_username, created_at")
        .eq("recipient_id", auth.user.id)
        .is("read_at", null)
        .order("created_at", { ascending: false })
        .limit(10);
      if (notificationError) throw notificationError;
      setUnreadMentionCount(data?.length || 0);
      if (data?.length) {
        const newest = data[0];
        setGlobalMentionNotice(`You were mentioned by @${newest.sender_username} in Global Chat.`);
      }
    } catch (err) {
      console.error("Mention notification load error:", err);
    }
  }

  async function markMentionNotificationsRead() {
    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) return;
      const { error: updateError } = await supabase
        .from("anime_global_notifications")
        .update({ read_at: new Date().toISOString() })
        .eq("recipient_id", auth.user.id)
        .is("read_at", null);
      if (updateError) throw updateError;
      setUnreadMentionCount(0);
      setGlobalMentionNotice("");
    } catch (err) {
      console.error("Mark mention notifications read error:", err);
    }
  }

  function beginGlobalReply(message: GlobalMessage) {
    setGlobalReplyTo(message);
    setGlobalMentionNotice("");
  }

  async function sendGlobalMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = globalDraft.trim();
    if (!content || globalSending) return;
    setGlobalSending(true);
    setGlobalError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Please sign in again.");
      const { data: insertedMessage, error: insertError } = await supabase
        .from("anime_global_messages")
        .insert({ user_id: auth.user.id, content, reply_to: globalReplyTo?.id || null })
        .select("id")
        .single();
      if (insertError) throw insertError;
      if (insertedMessage?.id) await awardMessageAz("global", insertedMessage.id);
      setGlobalDraft("");
      setGlobalReplyTo(null);
      setMentionSuggestions([]);
      await loadGlobalMessages();
    } catch (err) {
      console.error("Global chat send error:", err);
      setGlobalError(err instanceof Error ? err.message : "Could not send message.");
    } finally {
      setGlobalSending(false);
    }
  }

  async function deleteGlobalMessage(messageId: string) {
    if (!isAdmin || deletingGlobalMessageId) return;
    if (!window.confirm("Delete this Global Chat message? This cannot be undone.")) return;

    setDeletingGlobalMessageId(messageId);
    setGlobalError("");
    try {
      // The database RLS policy is the final authority; this client check only
      // controls the interface and avoids unnecessary requests.
      const { data: adminResult, error: adminCheckError } = await supabase.rpc("anime_is_admin");
      if (adminCheckError) throw adminCheckError;
      if (adminResult !== true) throw new Error("Only Anizoni admins can delete Global Chat messages.");

      const { error: deleteError } = await supabase
        .from("anime_global_messages")
        .delete()
        .eq("id", messageId);
      if (deleteError) throw deleteError;

      setGlobalMessages((current) => current.filter((message) => message.id !== messageId));
      setGlobalReplyTo((current) => current?.id === messageId ? null : current);
    } catch (err) {
      console.error("Global message deletion error:", err);
      setGlobalError(err instanceof Error ? err.message : "Could not delete this Global Chat message.");
    } finally {
      setDeletingGlobalMessageId(null);
    }
  }

  // Keep mention alerts active even when the member is viewing another tab.
  useEffect(() => {
    if (screen !== "lobby") return;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;
    async function watchMentionAlerts() {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || cancelled) return;
      await loadMentionNotifications();
      channel = supabase
        .channel(`anime-zone-mentions-${auth.user.id}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "anime_global_notifications", filter: `recipient_id=eq.${auth.user.id}` }, (payload) => {
          const incoming = payload.new as { sender_username?: string };
          setUnreadMentionCount((count) => count + 1);
          setGlobalMentionNotice(`You were mentioned by @${incoming.sender_username || "a member"} in Global Chat.`);
        })
        .subscribe();
    }
    void watchMentionAlerts();
    return () => { cancelled = true; if (channel) void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  useEffect(() => {
    if (screen !== "lobby" || tab !== "global") return;
    void loadGlobalMessages();
    void loadMentionNotifications();
    const channel = supabase
      .channel("anime-zone-global-chat-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "anime_global_messages" }, () => {
        void loadGlobalMessages();
      })
      .subscribe();
    const timer = window.setInterval(() => { void loadGlobalMessages(); void loadMentionNotifications(); }, 30000);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab]);

  useEffect(() => {
    const element = globalScrollRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [globalMessages]);

  function getWatchEmbed(urlValue: string): { type: "youtube" | "vimeo" | "instagram" | "tiktok" | "video" | "invalid"; src: string } {
    const raw = urlValue.trim();
    if (!raw) return { type: "invalid", src: "" };
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { type: "invalid", src: "" };
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { type: "invalid", src: "" };
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (host === "youtu.be" || host === "youtube.com" || host.endsWith(".youtube.com")) {
      const id = host === "youtu.be"
        ? parsed.pathname.split("/").filter(Boolean)[0]
        : parsed.searchParams.get("v") || parsed.pathname.match(/\/(?:embed|shorts|live)\/([^/?]+)/)?.[1];
      if (!id) return { type: "invalid", src: "" };
      return { type: "youtube", src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&loop=1&playlist=${encodeURIComponent(id)}&enablejsapi=1&controls=0&origin=${encodeURIComponent(window.location.origin)}` };
    }
    if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
      const id = parsed.pathname.match(/\/(\d+)/)?.[1];
      return id ? { type: "vimeo", src: `https://player.vimeo.com/video/${id}?loop=1` } : { type: "invalid", src: "" };
    }
    if (host === "instagram.com" || host.endsWith(".instagram.com")) {
      const match = parsed.pathname.match(/\/(?:p|reel|tv)\/([^/]+)/);
      return match ? { type: "instagram", src: `https://www.instagram.com/${parsed.pathname.split("/").filter(Boolean)[0]}/${encodeURIComponent(match[1])}/embed` } : { type: "invalid", src: "" };
    }
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
      const id = parsed.pathname.match(/\/video\/(\d+)/)?.[1];
      return id ? { type: "tiktok", src: `https://www.tiktok.com/player/v1/${id}` } : { type: "invalid", src: "" };
    }
    if (/\.(mp4|webm|ogg)(?:$)/i.test(parsed.pathname)) return { type: "video", src: raw };
    return { type: "invalid", src: "" };
  }

  async function loadWatchRooms() {
    setWatchRoomsLoading(true);
    try {
      await supabase.rpc("anime_watch_cleanup_rooms");
      const { data, error } = await supabase.from("anime_watch_rooms").select("id, room_code, name, created_by, video_url, playback_position, is_playing, playback_updated_at, created_at").order("created_at", { ascending: false });
      if (error) throw error;
      const rows = data ?? [];
      if (!rows.length) { setWatchRooms([]); return; }
      const ids = rows.map((room) => room.id);
      const creatorIds = [...new Set(rows.map((room) => room.created_by))];
      const [{ data: members, error: membersError }, { data: names, error: namesError }, { data: profiles, error: profilesError }] = await Promise.all([
        supabase.from("anime_watch_room_members").select("room_id, user_id").in("room_id", ids),
        supabase.from("anime_usernames").select("user_id, username").in("user_id", creatorIds),
        supabase.from("anime_profiles").select("user_id, display_name").in("user_id", creatorIds),
      ]);
      if (membersError) throw membersError;
      if (namesError) throw namesError;
      if (profilesError) throw profilesError;
      const enrichedRooms = rows.map((room) => {
        const name = names?.find((item) => item.user_id === room.created_by);
        const profileRow = profiles?.find((item) => item.user_id === room.created_by);
        return { ...room, member_count: (members ?? []).filter((member) => member.room_id === room.id).length, creator_username: name?.username || "Anizoni member", creator_display_name: profileRow?.display_name || name?.username || "Anizoni member" };
      }) as WatchRoom[];
      setWatchRooms(enrichedRooms.filter((room) => room.member_count > 0));
    } catch (err) {
      console.error("Watch rooms loading error:", err);
      setWatchRoomError(err instanceof Error ? err.message : "Could not load live rooms. Run the Watch Rooms SQL setup first.");
    } finally { setWatchRoomsLoading(false); }
  }

  async function loadWatchRoomMembers(roomId: string) {
    try {
      const { data, error } = await supabase.from("anime_watch_room_members").select("user_id").eq("room_id", roomId);
      if (error) throw error;
      const ids = (data ?? []).map((row) => row.user_id);
      if (!ids.length) {
        setWatchRoomMembers([]);
        if (profile?.user_id) { setActiveWatchRoom(null); setWatchRoomMessages([]); setWatchRoomNotice("You were removed from that room."); }
        return;
      }
      const [{ data: names, error: namesError }, { data: profiles, error: profilesError }] = await Promise.all([
        supabase.from("anime_usernames").select("user_id, username").in("user_id", ids),
        supabase.from("anime_profiles").select("user_id, display_name, avatar_url").in("user_id", ids),
      ]);
      if (namesError) throw namesError;
      if (profilesError) throw profilesError;
      const members = ids.map((id) => {
        const name = names?.find((row) => row.user_id === id);
        const profileRow = profiles?.find((row) => row.user_id === id);
        return { user_id: id, username: name?.username || "member", display_name: profileRow?.display_name || name?.username || "Member", avatar_url: profileRow?.avatar_url || null };
      });
      setWatchRoomMembers(members);
      const me = profile?.user_id;
      if (me && !ids.includes(me)) {
        setActiveWatchRoom(null);
        setWatchRoomMessages([]);
        setWatchRoomNotice("You were removed from that room.");
      }
    } catch (err) { console.error("Watch room members error:", err); }
  }

  async function loadWatchRoomMessages(roomId: string) {
    setWatchRoomMessagesLoading(true);
    try {
      const { data, error } = await supabase.from("anime_watch_room_messages").select("id, room_id, user_id, content, created_at").eq("room_id", roomId).order("created_at", { ascending: true }).limit(250);
      if (error) throw error;
      const rows = data ?? [];
      const ids = [...new Set(rows.map((row) => row.user_id))];
      const [{ data: names, error: namesError }, { data: profiles, error: profilesError }] = ids.length ? await Promise.all([
        supabase.from("anime_usernames").select("user_id, username").in("user_id", ids),
        supabase.from("anime_profiles").select("user_id, display_name, avatar_url").in("user_id", ids),
      ]) : [{ data: [], error: null }, { data: [], error: null }];
      if (namesError) throw namesError;
      if (profilesError) throw profilesError;
      setWatchRoomMessages(rows.map((row) => {
        const name = names?.find((item) => item.user_id === row.user_id);
        const person = profiles?.find((item) => item.user_id === row.user_id);
        return { ...row, username: name?.username || "member", display_name: person?.display_name || name?.username || "Member", avatar_url: person?.avatar_url || null };
      }) as WatchRoomMessage[]);
    } catch (err) { setWatchRoomError(err instanceof Error ? err.message : "Could not load room chat."); }
    finally { setWatchRoomMessagesLoading(false); }
  }

  async function enterWatchRoom(roomIdOrCode: string) {
    if (watchRoomBusy) return;
    setWatchRoomBusy(true);
    setWatchRoomError("");
    try {
      const input = roomIdOrCode.trim();
      let roomId: string | null = null;
      let roomCode: string | null = null;
      if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input)) roomId = input;
      else if (/^https?:\/\//i.test(input)) {
        const parsed = new URL(input);
        roomId = parsed.searchParams.get("watchRoom");
        if (!roomId) throw new Error("That invite link does not contain a Watch room.");
      } else roomCode = input.toUpperCase();
      const { data, error } = await supabase.rpc("anime_watch_join_room", { p_room_id: roomId, p_room_code: roomCode });
      if (error) throw error;
      const joinedId = (data as string) || roomId;
      if (!joinedId) throw new Error("Could not enter the room.");
      const { data: room, error: roomError } = await supabase.from("anime_watch_rooms").select("id, room_code, name, created_by, video_url, playback_position, is_playing, playback_updated_at, created_at").eq("id", joinedId).single();
      if (roomError) throw roomError;
      const [{ data: name }, { data: creator }] = await Promise.all([
        supabase.from("anime_usernames").select("username").eq("user_id", room.created_by).maybeSingle(),
        supabase.from("anime_profiles").select("display_name").eq("user_id", room.created_by).maybeSingle(),
      ]);
      const active = { ...room, member_count: 0, creator_username: name?.username || "Anizoni member", creator_display_name: creator?.display_name || name?.username || "Anizoni member" } as WatchRoom;
      setActiveWatchRoom(active);
      setWatchRoomVideoDraft(room.video_url || "");
      setWatchRoomNotice("");
      setWatchRoomMessages([]);
      await Promise.all([loadWatchRooms(), loadWatchRoomMembers(joinedId), loadWatchRoomMessages(joinedId)]);
      window.history.replaceState({}, "", `${window.location.pathname}${window.location.hash}`);
    } catch (err) { setWatchRoomError(err instanceof Error ? err.message : "Could not join that room."); }
    finally { setWatchRoomBusy(false); }
  }

  async function createWatchRoom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (watchRoomBusy) return;
    setWatchRoomBusy(true);
    setWatchRoomError("");
    try {
      const { data, error } = await supabase.rpc("anime_watch_create_room", { p_name: watchRoomNameDraft.trim(), p_code: watchRoomCodeDraft.trim().toUpperCase() });
      if (error) throw error;
      const roomId = data as string;
      const { data: room, error: roomError } = await supabase.from("anime_watch_rooms").select("id, room_code, name, created_by, video_url, playback_position, is_playing, playback_updated_at, created_at").eq("id", roomId).single();
      if (roomError) throw roomError;
      setWatchRoomModalOpen(false);
      setWatchRoomNameDraft("");
      setWatchRoomCodeDraft("");
      setActiveWatchRoom({ ...room, member_count: 1, creator_username: username || "You", creator_display_name: profile?.display_name || username || "You" } as WatchRoom);
      setWatchRoomVideoDraft("");
      await Promise.all([loadWatchRooms(), loadWatchRoomMembers(roomId), loadWatchRoomMessages(roomId)]);
    } catch (err) { setWatchRoomError(err instanceof Error ? err.message : "Could not create the room. Check that the room code is unique."); }
    finally { setWatchRoomBusy(false); }
  }

  async function leaveWatchRoom() {
    if (!activeWatchRoom || watchRoomBusy) return;
    setWatchRoomBusy(true);
    const roomId = activeWatchRoom.id;
    try {
      const { error } = await supabase.rpc("anime_watch_leave_room", { p_room_id: roomId });
      if (error) throw error;
      setActiveWatchRoom(null);
      setWatchChatOpen(false);
      setWatchRoomMessages([]);
      setWatchRoomMembers([]);
      setWatchRoomNotice("");
      await loadWatchRooms();
      window.history.replaceState({}, "", `${window.location.pathname}${window.location.hash}`);
    } catch (err) { setWatchRoomError(err instanceof Error ? err.message : "Could not leave the room."); }
    finally { setWatchRoomBusy(false); }
  }

  async function sendWatchRoomMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = watchRoomDraft.trim();
    if (!content || !activeWatchRoom || watchRoomSending) return;
    setWatchRoomSending(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in to chat in this room.");
      const { error } = await supabase.from("anime_watch_room_messages").insert({ room_id: activeWatchRoom.id, user_id: auth.user.id, content });
      if (error) throw error;
      setWatchRoomDraft("");
      await loadWatchRoomMessages(activeWatchRoom.id);
    } catch (err) { setWatchRoomError(err instanceof Error ? err.message : "Could not send your message."); }
    finally { setWatchRoomSending(false); }
  }

  async function saveWatchRoomVideo() {
    if (!activeWatchRoom || watchRoomVideoSaving) return;
    const url = watchRoomVideoDraft.trim();
    if (url && getWatchEmbed(url).type === "invalid") { setWatchRoomVideoError("Paste a supported YouTube, TikTok, Instagram, Vimeo or direct MP4/WebM/OGG URL."); return; }
    setWatchRoomVideoSaving(true);
    setWatchRoomVideoError("");
    try {
      const { error } = await supabase.from("anime_watch_rooms").update({ video_url: url || null, playback_position: 0, is_playing: false, playback_updated_at: new Date().toISOString() }).eq("id", activeWatchRoom.id);
      if (error) throw error;
      setActiveWatchRoom((current) => current ? { ...current, video_url: url || null, playback_position: 0, is_playing: false, playback_updated_at: new Date().toISOString() } : current);
      await loadWatchRooms();
    } catch (err) { setWatchRoomVideoError(err instanceof Error ? err.message : "Could not update the stream link."); }
    finally { setWatchRoomVideoSaving(false); }
  }

  async function moderateWatchRoomMember(userId: string, action: "kick" | "ban") {
    if (!activeWatchRoom || watchRoomBusy || userId === activeWatchRoom.created_by) return;
    const label = action === "kick" ? "temporarily kick this member for 10 minutes" : "ban this member until the room closes";
    if (!window.confirm(`Are you sure you want to ${label}?`)) return;
    setWatchRoomBusy(true);
    try {
      const { error } = await supabase.rpc("anime_watch_moderate_member", { p_room_id: activeWatchRoom.id, p_user_id: userId, p_action: action });
      if (error) throw error;
      await Promise.all([loadWatchRoomMembers(activeWatchRoom.id), loadWatchRooms()]);
    } catch (err) { setWatchRoomError(err instanceof Error ? err.message : "Could not moderate that member."); }
    finally { setWatchRoomBusy(false); }
  }

  async function sendAnimeZoneSticker(url: string, target: StickerTarget) {
    if (stickerSending) return;
    setStickerSending(true);
    const content = `${ANIME_ZONE_STICKER_PREFIX}${url}`;
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Please sign in again to send a sticker.");

      if (target === "dm") {
        if (!selectedChatFriend) throw new Error("Open a friend's chat before sending a sticker.");
        const { data: insertedMessage, error: insertError } = await supabase
  .from("anime_direct_messages")
  .insert({
    sender_id: auth.user.id,
    recipient_id: selectedChatFriend.user_id,
    content,
  })
  .select("id")
  .single();

if (insertError) throw insertError;

if (insertedMessage?.id) {
  await requestDmPush(insertedMessage.id);
}
        await loadChatMessages(selectedChatFriend.user_id, false);
        await loadUnreadMessages(auth.user.id);
      } else if (target === "global") {
        const { error: insertError } = await supabase.from("anime_global_messages").insert({ user_id: auth.user.id, content, reply_to: globalReplyTo?.id || null });
        if (insertError) throw insertError;
        setGlobalReplyTo(null);
        await loadGlobalMessages();
      } else {
        if (!activeWatchRoom) throw new Error("Join a Watch room before sending a sticker.");
        const { error: insertError } = await supabase.from("anime_watch_room_messages").insert({ room_id: activeWatchRoom.id, user_id: auth.user.id, content });
        if (insertError) throw insertError;
        await loadWatchRoomMessages(activeWatchRoom.id);
      }
      setStickerPickerTarget(null);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not send sticker.";
      if (target === "dm") setChatError(message);
      else if (target === "global") setGlobalError(message);
      else setWatchRoomError(message);
    } finally {
      setStickerSending(false);
    }
  }

  async function openMemberProfile(userId: string, fallbackUsername: string) {
    try {
      const [{ data: name }, { data: person }] = await Promise.all([
        supabase.from("anime_usernames").select("username").eq("user_id", userId).maybeSingle(),
        supabase.from("anime_profiles").select("display_name, bio, avatar_url, banner_url, last_seen_at").eq("user_id", userId).maybeSingle(),
      ]);
      const resolvedUsername = name?.username || fallbackUsername;
      let leaderboardRanks: { az: number | null; exp: number | null; time: number | null } = { az: null, exp: null, time: null };
      try {
        const [azResult, expResult, timeResult] = await Promise.all([
          supabase.rpc("anime_leaderboard_get", { p_category: "az" }),
          supabase.rpc("anime_leaderboard_get", { p_category: "exp" }),
          supabase.rpc("anime_leaderboard_get", { p_category: "time" }),
        ]);
        if (azResult.error) throw azResult.error;
        if (expResult.error) throw expResult.error;
        if (timeResult.error) throw timeResult.error;
        const findRank = (result: typeof azResult) => {
          const row = Array.isArray(result.data) ? result.data.find((entry: { user_id?: string }) => entry.user_id === userId) : null;
          return row && Number.isFinite(Number(row.rank)) ? Number(row.rank) : null;
        };
        leaderboardRanks = { az: findRank(azResult), exp: findRank(expResult), time: findRank(timeResult) };
      } catch (rankError) {
        // Keep the profile usable if leaderboard data is temporarily unavailable.
        console.warn("Could not load this member's leaderboard ranks:", rankError);
      }
      setSelectedGlobalMember({
        id: `profile-${userId}`,
        user_id: userId,
        username: resolvedUsername,
        content: "",
        created_at: new Date().toISOString(),
        display_name: person?.display_name || resolvedUsername,
        avatar_url: person?.avatar_url || null,
        banner_url: person?.banner_url || null,
        bio: person?.bio || "",
        last_seen_at: person?.last_seen_at || null,
        leaderboardRanks,
      });
    } catch (err) {
      console.error("Member profile loading error:", err);
      setFriendError(err instanceof Error ? err.message : "Could not load this member's profile.");
    }
  }

  useEffect(() => {
    if (screen !== "lobby" || tab !== "watch") return;
    void loadWatchRooms();
    const channel = supabase
      .channel("anime-zone-watch-rooms-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_watch_rooms" }, (payload) => {
        void loadWatchRooms();
        const row = payload.new as Partial<WatchRoom>;
        if (activeWatchRoom && row.id === activeWatchRoom.id) setActiveWatchRoom((current) => current ? { ...current, name: row.name || current.name, video_url: row.video_url ?? current.video_url, playback_position: row.playback_position ?? current.playback_position, is_playing: row.is_playing ?? current.is_playing, playback_updated_at: row.playback_updated_at ?? current.playback_updated_at } : current);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_watch_room_members" }, () => {
        void loadWatchRooms();
        if (activeWatchRoom) void loadWatchRoomMembers(activeWatchRoom.id);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_watch_room_messages" }, (payload) => {
        if (activeWatchRoom && (payload.new as { room_id?: string })?.room_id === activeWatchRoom.id) void loadWatchRoomMessages(activeWatchRoom.id);
      })
      .subscribe();
    const timer = window.setInterval(() => {
      void loadWatchRooms();
      if (activeWatchRoom) {
        void loadWatchRoomMembers(activeWatchRoom.id);
        void loadWatchRoomMessages(activeWatchRoom.id);
      }
    }, 12000);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab, activeWatchRoom?.id]);

  useEffect(() => {
    const element = watchRoomScrollRef.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [watchRoomMessages]);

  useEffect(() => {
    if (!activeWatchRoom || screen !== "lobby" || tab !== "watch") return;
    const roomId = activeWatchRoom.id;
    const ping = () => { void supabase.rpc("anime_watch_heartbeat_room", { p_room_id: roomId }); };
    ping();
    const timer = window.setInterval(ping, 20000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeWatchRoom?.id, screen, tab]);

  useEffect(() => {
    if (screen === "lobby" && new URLSearchParams(window.location.search).has("watchRoom")) setTab("watch");
  }, [screen]);

  useEffect(() => {
    if (screen !== "lobby" || tab !== "watch" || activeWatchRoom) return;
    const roomId = new URLSearchParams(window.location.search).get("watchRoom");
    if (roomId) void enterWatchRoom(roomId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab, activeWatchRoom?.id]);

  async function loadAnnouncements() {
    try {
      const { data, error: queryError } = await supabase
        .from("anime_announcements")
        .select("id, message, created_at, created_by")
        .order("created_at", { ascending: false })
        .limit(5);
      if (queryError) throw queryError;
      const rows = (data ?? []) as Announcement[];
      if (rows.length === 0) {
        setAnnouncements([]);
        return;
      }
      const adminIds = [...new Set(rows.map((row) => row.created_by))];
      const [{ data: profiles, error: profilesError }, { data: usernames, error: usernamesError }] = await Promise.all([
        supabase.from("anime_profiles").select("user_id, display_name, avatar_url").in("user_id", adminIds),
        supabase.from("anime_usernames").select("user_id, username").in("user_id", adminIds),
      ]);
      if (profilesError) throw profilesError;
      if (usernamesError) throw usernamesError;
      setAnnouncements(rows.map((row) => {
        const profileRow = profiles?.find((person) => person.user_id === row.created_by);
        const usernameRow = usernames?.find((person) => person.user_id === row.created_by);
        return {
          ...row,
          admin_username: usernameRow?.username || "admin",
          admin_display_name: profileRow?.display_name || null,
          admin_avatar_url: profileRow?.avatar_url || null,
        };
      }));
    } catch (err) {
      console.error("Announcement load error:", err);
      setAnnouncements([]);
    }
  }

  async function postAnnouncement() {
    const message = announcementDraft.trim();
    if (!message || !isAdmin || announcementSending) return;
    setAnnouncementSending(true);
    setAnnouncementError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in again.");
      const { error: insertError } = await supabase.from("anime_announcements").insert({
        message, created_by: auth.user.id,
      });
      if (insertError) throw insertError;
      setAnnouncementDraft("");
      await loadAnnouncements();
    } catch (err) {
      setAnnouncementError(err instanceof Error ? err.message : "Could not publish announcement.");
    } finally {
      setAnnouncementSending(false);
    }
  }

  async function loadSuggestions() {
    setSuggestionsLoading(true);
    setSuggestionError("");

    try {
      const { data: postRows, error: postsError } = await supabase
        .from("anime_suggestions")
        .select("id, user_id, username, content, created_at")
        .order("created_at", { ascending: false })
        .limit(50);

      if (postsError) throw postsError;

      const posts = (postRows || []) as SuggestionPostRow[];
      if (posts.length === 0) {
        setSuggestions([]);
        return;
      }

      const postIds = posts.map((post) => post.id);
      const memberIds = [...new Set(posts.map((post) => post.user_id))];
      const [{ data: voteRows, error: votesError }, { data: memberProfiles, error: memberProfilesError }] = await Promise.all([
        supabase
          .from("anime_suggestion_votes")
          .select("suggestion_id, user_id, vote")
          .in("suggestion_id", postIds),
        supabase
          .from("anime_profiles")
          .select("user_id, avatar_url")
          .in("user_id", memberIds),
      ]);

      if (votesError) throw votesError;
      if (memberProfilesError) throw memberProfilesError;

      const votes = (voteRows || []) as SuggestionVoteRow[];
      const { data: userData } = await supabase.auth.getUser();
      const currentUserId = userData.user?.id;

      setSuggestions(
        posts.map((post) => {
          const postVotes = votes.filter((vote) => vote.suggestion_id === post.id);
          return {
            ...post,
            avatar_url: memberProfiles?.find((person) => person.user_id === post.user_id)?.avatar_url || null,
            likes: postVotes.filter((vote) => vote.vote === 1).length,
            dislikes: postVotes.filter((vote) => vote.vote === -1).length,
            myVote:
              postVotes.find((vote) => vote.user_id === currentUserId)?.vote ??
              null,
          };
        })
      );
    } catch (err) {
      console.error("Community feed loading error:", err);
      setSuggestionError(
        err instanceof Error
          ? err.message
          : "Could not load community suggestions."
      );
    } finally {
      setSuggestionsLoading(false);
    }
  }

  const validAnimeTheme = (value: unknown): value is AnimeTheme =>
    ANIME_THEMES.some((item) => item.id === value);

  async function loadAnimeTheme() {
    try {
      const { data: auth } = await supabase.auth.getUser();
      const local = window.localStorage.getItem("az_theme_local");
      if (validAnimeTheme(local)) { setTheme(local); return; }
      if (!auth.user) { setTheme("dark"); return; }
      const { data, error } = await supabase.from("anime_member_preferences").select("theme_override").eq("user_id", auth.user.id).maybeSingle();
      if (error) throw error;
      setTheme(validAnimeTheme(data?.theme_override) ? data.theme_override : "dark");
    } catch (err) {
      console.warn("Personal theme could not be loaded:", err);
      try { const local = window.localStorage.getItem("az_theme_local"); if (validAnimeTheme(local)) setTheme(local); } catch {}
    }
  }

  async function savePersonalTheme(nextTheme: AnimeTheme) {
    setThemeSaving(true);
    setThemeMessage("");
    setTheme(nextTheme);
    try {
      window.localStorage.setItem("az_theme_local", nextTheme);
      setThemeMessage("Your theme is saved on this device only.");
    } catch {
      setThemeMessage("Theme changed for this session, but this browser could not save it.");
    } finally {
      setThemeSaving(false);
    }
  }

  useEffect(() => {
    if (screen !== "lobby") return;
    void loadAnimeTheme();
    // Personal theme only; there is no community-wide theme control.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  useEffect(() => {
    if (!profile?.user_id || screen !== "lobby") { setIsShadowMonarch(false); return; }
    let active = true;
    const refreshMonarch = async () => {
      const [azResult, expResult, timeResult] = await Promise.all([
        supabase.rpc("anime_leaderboard_get", { p_category: "az" }),
        supabase.rpc("anime_leaderboard_get", { p_category: "exp" }),
        supabase.rpc("anime_leaderboard_get", { p_category: "time" }),
      ]);
      if (!active || azResult.error || expResult.error || timeResult.error) return;
      const findRank = (result: typeof azResult) => {
        const row = Array.isArray(result.data) ? result.data.find((item: { user_id?: string }) => item.user_id === profile.user_id) : null;
        return row && Number.isFinite(Number(row.rank)) ? Number(row.rank) : null;
      };
      setMyLeaderboardRanks({ az: findRank(azResult), exp: findRank(expResult), time: findRank(timeResult) });
      const leader = Array.isArray(azResult.data) ? azResult.data.find((row: { rank?: number }) => row.rank === 1) : null;
      setIsShadowMonarch(Boolean(leader && leader.user_id === profile.user_id));
    };
    void refreshMonarch();
    const timer = window.setInterval(() => void refreshMonarch(), 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [supabase, profile?.user_id, screen]);

  async function refreshAdminStatus() {
    try {
      const { data, error: adminError } = await supabase.rpc("anime_is_admin");
      if (adminError) throw adminError;
      setIsAdmin(data === true);
    } catch (err) {
      console.error("Admin status check failed:", err);
      setIsAdmin(false);
    }
  }

  async function deleteSuggestion(suggestionId: string) {
    if (!isAdmin) {
      setSuggestionError("Only Anizoni admins can delete community suggestions.");
      return;
    }

    const confirmed = window.confirm("Delete this community suggestion? This cannot be undone.");
    if (!confirmed) return;

    setDeletingSuggestionId(suggestionId);
    setSuggestionError("");

    try {
      const { error: deleteError } = await supabase
        .from("anime_suggestions")
        .delete()
        .eq("id", suggestionId);

      if (deleteError) throw deleteError;

      setSuggestions((current) => current.filter((item) => item.id !== suggestionId));
    } catch (err) {
      console.error("Suggestion deletion error:", err);
      setSuggestionError(
        err instanceof Error ? err.message : "Could not delete this suggestion."
      );
    } finally {
      setDeletingSuggestionId(null);
    }
  }

  async function postSuggestion() {
    const cleanContent = suggestionText.trim();

    if (!cleanContent) {
      setSuggestionError("Write your suggestion before posting.");
      return;
    }

    if (cleanContent.length > 300) {
      setSuggestionError("Suggestions must be 300 characters or fewer.");
      return;
    }

    setPostingSuggestion(true);
    setSuggestionError("");

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!userData.user) throw new Error("Please sign in again before posting.");

      const { error: insertError } = await supabase
        .from("anime_suggestions")
        .insert({
          user_id: userData.user.id,
          username,
          content: cleanContent,
        });

      if (insertError) throw insertError;

      setSuggestionText("");
      await loadSuggestions();
    } catch (err) {
      console.error("Community suggestion post error:", err);
      setSuggestionError(
        err instanceof Error ? err.message : "Could not post your suggestion."
      );
    } finally {
      setPostingSuggestion(false);
    }
  }

  async function voteOnSuggestion(
    suggestionId: string,
    nextVote: SuggestionVote
  ) {
    setSuggestionError("");

    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!userData.user) throw new Error("Please sign in again to vote.");

      const existingSuggestion = suggestions.find((item) => item.id === suggestionId);
      if (!existingSuggestion) return;

      if (existingSuggestion.myVote === nextVote) {
        const { error: deleteError } = await supabase
          .from("anime_suggestion_votes")
          .delete()
          .eq("suggestion_id", suggestionId)
          .eq("user_id", userData.user.id);
        if (deleteError) throw deleteError;
      } else {
        const { error: voteError } = await supabase
          .from("anime_suggestion_votes")
          .upsert(
            {
              suggestion_id: suggestionId,
              user_id: userData.user.id,
              vote: nextVote,
            },
            { onConflict: "suggestion_id,user_id" }
          );
        if (voteError) throw voteError;
      }

      await loadSuggestions();
    } catch (err) {
      console.error("Community suggestion vote error:", err);
      setSuggestionError(
        err instanceof Error ? err.message : "Could not save your vote."
      );
    }
  }

  async function loadMonthlyVotes() {
    setMonthlyVoteLoading(true); setMonthlyVoteError("");
    try {
      const monthKey = monthlyVoteMonthKey;
      const { data, error: voteError } = await supabase.from("anime_monthly_theme_votes").select("anime_name,user_id").eq("month_key", monthKey);
      if (voteError) throw voteError;
      const { data: auth } = await supabase.auth.getUser();
      setMonthlyVotes(monthlyAnimeOptions.map((name) => ({ anime_name: name, votes: (data || []).filter((v: {anime_name:string}) => v.anime_name === name).length, my_vote: (data || []).some((v: {anime_name:string;user_id:string}) => v.anime_name === name && v.user_id === auth.user?.id) })).sort((a,b) => b.votes-a.votes));
    } catch (err) { setMonthlyVoteError(err instanceof Error ? err.message : "Could not load monthly votes."); }
    finally { setMonthlyVoteLoading(false); }
  }

  async function castMonthlyAnimeVote(animeName: string) {
    setMonthlyVoteLoading(true); setMonthlyVoteError("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error("Sign in again to vote.");
      if (!monthlyAnimeOptions.includes(animeName)) throw new Error("That anime is not in this month's voting list.");
      const monthKey = monthlyVoteMonthKey;
      if (animeName === "Solo Leveling") throw new Error("Solo Leveling is already the December theme.");
      const { error: upsertError } = await supabase.from("anime_monthly_theme_votes").upsert({ month_key: monthKey, user_id: auth.user.id, anime_name: animeName }, { onConflict: "month_key,user_id" });
      if (upsertError) throw upsertError;
      await loadMonthlyVotes();
    } catch (err) {
      console.error("Monthly anime vote error:", err);
      setMonthlyVoteError(err instanceof Error ? err.message : "Could not save your vote. Check the Supabase voting SQL and permissions.");
      setMonthlyVoteLoading(false);
    }
  }

  async function refreshSiteActivity() {
    try {
      const { data, error: pingError } = await supabase.rpc("anime_zone_ping");
      if (pingError) throw pingError;
      const row = Array.isArray(data) ? data[0] : data;
      if (row) { setSiteVisits(Number(row.total_visits || 0)); setOnlineNow(Number(row.online_now || 0)); }
    } catch (err) { console.warn("Site activity is not configured yet:", err); }
  }

  async function loadActivePeople() {
    setActivePeopleLoading(true);
    try {
      const cutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const { data: profiles, error: profilesError } = await supabase
        .from("anime_profiles")
        .select("user_id, display_name, avatar_url, last_seen_at")
        .gte("last_seen_at", cutoff)
        .order("last_seen_at", { ascending: false })
        .limit(100);
      if (profilesError) throw profilesError;
      const profileRows = profiles || [];
      if (profileRows.length === 0) {
        setActivePeople([]);
        return;
      }
      const ids = profileRows.map((person) => person.user_id);
      const { data: usernames, error: usernamesError } = await supabase
        .from("anime_usernames")
        .select("user_id, username")
        .in("user_id", ids);
      if (usernamesError) throw usernamesError;
      setActivePeople(profileRows.map((person) => ({
        user_id: person.user_id,
        username: usernames?.find((entry) => entry.user_id === person.user_id)?.username || "member",
        display_name: person.display_name || null,
        avatar_url: person.avatar_url || null,
        last_seen_at: person.last_seen_at || null,
      })));
    } catch (err) {
      console.error("Active people load error:", err);
      setActivePeople([]);
    } finally {
      setActivePeopleLoading(false);
    }
  }

  useEffect(() => {
    if (screen !== "lobby") return;
    void refreshSiteActivity();
    const timer = window.setInterval(() => void refreshSiteActivity(), 30000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  useEffect(() => {
    if (screen !== "lobby" || tab !== "lobby") return;
    let cancelled = false;
    const aliases = monthlyAnimeOptions.map((name, index) => `anime${index}: Media(search: ${JSON.stringify(name)}, type: ANIME) { coverImage { medium } }`).join("\n");
    void fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query: `query { ${aliases} }` }),
    }).then(async (response) => {
      if (!response.ok) throw new Error("Anime cover lookup failed");
      const payload = await response.json();
      if (cancelled) return;
      const covers: Record<string, string> = {};
      monthlyAnimeOptions.forEach((name, index) => {
        const image = payload?.data?.[`anime${index}`]?.coverImage?.medium;
        if (typeof image === "string") covers[name] = image;
      });
      setAnimeCovers(covers);
    }).catch((error) => console.warn("Anime cover lookup unavailable:", error));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab]);

  useEffect(() => {
    if (screen !== "lobby" || tab !== "lobby") return;
    void loadMonthlyVotes();
    void loadAnnouncements();
    const channel = supabase.channel("anime-zone-lobby-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_announcements" }, () => { void loadAnnouncements(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_monthly_theme_votes" }, () => { void loadMonthlyVotes(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "anime_suggestions" }, () => { void loadSuggestions(); })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "anime_profiles" }, () => { void loadAnnouncements(); void loadSuggestions(); })
      .subscribe();
    const timer = window.setInterval(() => {
      void loadMonthlyVotes();
      void loadAnnouncements();
      void loadSuggestions();
    }, 45000);
    return () => { window.clearInterval(timer); void supabase.removeChannel(channel); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab, monthlyVoteMonthKey]);

  // Admin privileges are verified by Supabase for the current authenticated user.
  useEffect(() => {
    if (screen === "lobby") {
      void refreshAdminStatus();
    } else {
      setIsAdmin(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, username]);

  // Load the community feed whenever a member opens the lobby tab.
  useEffect(() => {
    if (screen === "lobby" && tab === "lobby") {
      void loadSuggestions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab]);

  // Keep last-seen updated while the lobby is open.
  useEffect(() => {
    if (screen !== "lobby") return;

    void loadProfile();

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void updateLastSeen();
      }
    }, 30000);

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void updateLastSeen();
      }
    }

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      window.clearInterval(interval);
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  async function continueAsGuest() {
    const validation = validUsername(username);

    if (validation) {
      setError(validation);
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const user = await getOrCreateSession();
      const existingUsername = await getSavedUsername(user.id);

      if (existingUsername) {
        setUsername(existingUsername);
        setIsGuestAccount(true);
        try { window.localStorage.setItem("az_guest_username", existingUsername); } catch {}
        setScreen("lobby");
        setTab("lobby");
        return;
      }

      await saveUsername(user.id, username);

      try { window.localStorage.setItem("az_guest_username", username.trim()); } catch {}
      setUsername(username.trim());
      setIsGuestAccount(true);
      setScreen("lobby");
      setTab("lobby");
    } catch (err) {
      console.error("Guest account error:", err);
      setError(
        err instanceof Error ? err.message : "Could not continue as guest."
      );
    } finally {
      setLoading(false);
    }
  }

  async function createAccount() {
    const validation = validUsername(username);

    if (validation) {
      setError(validation);
      return;
    }

    if (!email.trim()) {
      setError("Please enter your email address.");
      return;
    }

    if (password.length < 4) {
      setError("Password must be at least 4 characters.");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const user = await getOrCreateSession();

      let existingUsername = await getSavedUsername(user.id);

      if (!existingUsername) {
        await saveUsername(user.id, username);
        existingUsername = username.trim();
      }

      const { error: updateError } = await supabase.auth.updateUser(
        {
          email: email.trim(),
          password,
        },
        {
          emailRedirectTo: "https://ootw-anime-zone.vercel.app/",
        }
      );

      if (updateError) throw updateError;

      setUsername(existingUsername);
      setIsGuestAccount(false);
      setScreen("lobby");
      setTab("lobby");

      setNotice(
        "Your account details have been saved. Check your email and open the verification link to confirm your email address. Check your spam folder too."
      );
    } catch (err) {
      console.error("Account creation error:", err);
      setError(
        err instanceof Error ? err.message : "Could not create your account."
      );
    } finally {
      setLoading(false);
    }
  }

  async function sendPasswordReset() {
    if (!email.trim()) {
      setError("Enter the email address for your Anizoni account first.");
      return;
    }
    setSendingReset(true);
    setError("");
    setNotice("");
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo: `${window.location.origin}/reset-password` }
      );
      if (resetError) throw resetError;
      setNotice("If an account exists for that email, Supabase will send a password reset link. Check your inbox and spam folder.");
    } catch (err) {
      console.error("Password reset error:", err);
      setError(err instanceof Error ? err.message : "Could not send the reset email.");
    } finally {
      setSendingReset(false);
    }
  }

  async function signIn() {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }

    setLoading(true);
    setError("");
    setNotice("");

    try {
      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (signInError) throw signInError;

      if (!data.user) {
        throw new Error("Could not find your account.");
      }

      const savedUsername = await getSavedUsername(data.user.id);

      if (!savedUsername) {
        throw new Error(
          "Your account has no saved Anizoni username. Please contact support."
        );
      }

      setUsername(savedUsername);
      setIsGuestAccount(false);
      setScreen("lobby");
      setTab("lobby");
    } catch (err) {
      console.error("Sign in error:", err);
      const message = err instanceof Error ? err.message : "Could not sign in.";
      setError(message.toLowerCase().includes("invalid login credentials")
        ? "Email or password is incorrect. Use the email you registered with, or choose Forgot password? to reset it. Your Anizoni username alone cannot sign you in."
        : message);
    } finally {
      setLoading(false);
    }
  }

  async function logOut() {
    setLoading(true);
    setError("");
    setNotice("");

    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;

      // A guest is temporary: remove its remembered device identity only after sign-out succeeds.
      // Registered account data remains in Supabase and can be restored by signing in again.
      try { window.localStorage.removeItem("az_guest_username"); } catch {}
      setIsGuestAccount(false);
      setUsername("");
      setProfile(null);
      setProfileMenuOpen(false);
      setEditingProfile(false);
      setAvatarPreview(null);
      setBannerPreview(null);
      setSuggestions([]);
      setSuggestionText("");
      setScreen("welcome");
      setTab("lobby");
      setPassword("");
      setEmail("");
    } catch (err) {
      console.error("Logout error:", err);
      setError(
        err instanceof Error ? err.message : "Could not log out. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  async function saveProfile() {
    if (!profile) return;

    const cleanName = displayName.trim();
    const cleanBio = bio.trim();

    if (!cleanName) {
      setProfileError("Your display name cannot be empty.");
      return;
    }

    if (cleanName.length > 30) {
      setProfileError("Your display name must be 30 characters or fewer.");
      return;
    }

    if (cleanBio.length > 160) {
      setProfileError("Your bio must be 160 characters or fewer.");
      return;
    }

    setSavingProfile(true);
    setProfileError("");

    try {
      const { data, error: updateError } = await supabase
        .from("anime_profiles")
        .update({
          display_name: cleanName,
          bio: cleanBio,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", profile.user_id)
        .select("*")
        .single();

      if (updateError) throw updateError;

      setProfile(data as Profile);
      setEditingProfile(false);
    } catch (err) {
      console.error("Profile save error:", err);
      setProfileError(
        err instanceof Error ? err.message : "Could not save your profile."
      );
    } finally {
      setSavingProfile(false);
    }
  }

  async function uploadProfileImage(
    event: ChangeEvent<HTMLInputElement>,
    type: ImageType
  ) {
    const input = event.currentTarget;
    const file = input.files?.[0];

    if (!file || !profile) {
      input.value = "";
      return;
    }

    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      setProfileError("Please choose a PNG, JPG or WEBP image.");
      input.value = "";
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setProfileError("Please choose an image smaller than 3 MB.");
      input.value = "";
      return;
    }

    // Create and display a local preview before the upload starts.
    const previewUrl = URL.createObjectURL(file);

    if (type === "avatar") {
      setAvatarPreview(previewUrl);
    } else {
      setBannerPreview(previewUrl);
    }

    setUploadingImage(type);
    setProfileError("");

    try {
      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `${profile.user_id}/${type}-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("anime-profiles")
        .upload(filePath, file, {
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const { data: publicUrlData } = supabase.storage
        .from("anime-profiles")
        .getPublicUrl(filePath);

      const imageUrl = publicUrlData.publicUrl;

      const updateField =
        type === "avatar"
          ? { avatar_url: imageUrl }
          : { banner_url: imageUrl };

      const { data, error: updateError } = await supabase
        .from("anime_profiles")
        .update({
          ...updateField,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", profile.user_id)
        .select("*")
        .single();

      if (updateError) throw updateError;

      setProfile(data as Profile);

      if (type === "avatar") {
        setAvatarPreview(null);
      } else {
        setBannerPreview(null);
      }
    } catch (err) {
      console.error("Image upload error:", err);

      if (type === "avatar") {
        setAvatarPreview(null);
      } else {
        setBannerPreview(null);
      }

      const uploadMessage =
        err instanceof TypeError ||
        (err instanceof Error && err.message.toLowerCase().includes("failed to fetch"))
          ? "Could not reach Supabase Storage. Check your internet connection and confirm that the anime-profiles Storage bucket exists in your Supabase project."
          : err instanceof Error
            ? err.message
            : "Could not upload that image.";

      setProfileError(uploadMessage);
    } finally {
      URL.revokeObjectURL(previewUrl);
      setUploadingImage(null);
      input.value = "";
    }
  }

  function formatLastSeen(lastSeen: string | null) {
    if (!lastSeen) return "Last seen unknown";

    const difference = Math.max(
      0,
      Date.now() - new Date(lastSeen).getTime()
    );

    if (difference < 90000) return "Online now";

    const minutes = Math.floor(difference / 60000);

    if (minutes < 60) {
      return `Last seen ${minutes} minute${minutes === 1 ? "" : "s"} ago`;
    }

    const hours = Math.floor(minutes / 60);

    if (hours < 24) {
      return `Last seen ${hours} hour${hours === 1 ? "" : "s"} ago`;
    }

    const days = Math.floor(hours / 24);
    return `Last seen ${days} day${days === 1 ? "" : "s"} ago`;
  }

  function goTo(next: Screen) {
    setError("");
    setNotice("");
    if (next === "guest") {
      try {
        const rememberedGuest = window.localStorage.getItem("az_guest_username");
        if (rememberedGuest) setUsername(rememberedGuest);
      } catch {
        // Guest username convenience is optional if browser storage is unavailable.
      }
    }
    setScreen(next);
  }

  if (restoringSession) {
    return (
      <main className="anizoni-splash min-h-screen" role="status" aria-label="Entering the Anizoni world">
        <div className="anizoni-splash__content">
          <img src="/anizoni-logo.webp" alt="Anizoni official logo" className="anizoni-splash__logo" />
          <p className="anizoni-splash__message">Entering the Anizoni World...</p>
          <span className="anizoni-splash__loader" aria-hidden="true"><i /><i /><i /></span>
        </div>
      </main>
    );
  }

  if (screen === "welcome") {
    return (
      <main className="relative min-h-screen overflow-hidden bg-[#11131d] text-[#f4f5fb] before:pointer-events-none before:fixed before:inset-0 before:bg-[radial-gradient(ellipse_at_15%_10%,rgba(124,58,237,0.22),transparent_38%),radial-gradient(ellipse_at_85%_30%,rgba(8,145,178,0.13),transparent_35%),radial-gradient(ellipse_at_50%_100%,rgba(190,24,93,0.12),transparent_42%)] before:content-['']">
        <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-6">
          <header className="flex items-center justify-between py-7">
            <div className="flex items-center gap-3">
              <img src="/anizoni-logo.webp" alt="Anizoni logo" className="h-11 w-11 rounded-xl bg-white object-contain ring-1 ring-purple-400/60 shadow-lg shadow-purple-900/40" />
              <span className="text-lg font-black tracking-wide">
                <span className="text-[#b69aff]">ANIZONI</span>
              </span>
            </div>
            <span className="rounded-full border border-[#d9d4ff] bg-[#ffffff]/80 px-4 py-2 text-xs font-semibold text-[#6555a5]">
              COMMUNITY • ANIME • FRIENDS
            </span>
          </header>

          <section className="flex flex-1 flex-col items-center justify-center py-16 text-center">
            <div className="mb-8 rounded-[2.5rem] bg-gradient-to-br from-fuchsia-500 via-violet-500 to-cyan-400 p-1 shadow-2xl shadow-purple-950/70">
              <img src="/anizoni-logo.webp" alt="Anizoni official logo" className="h-36 w-36 rounded-[2.2rem] bg-white object-contain p-2" />
            </div>

            <p className="mb-4 rounded-full bg-[#ffffff] px-5 py-2 text-xs font-bold uppercase tracking-[0.25em] text-[#6555a5] shadow-sm">
              A new world awaits
            </p>

            <h1 className="text-5xl font-black leading-tight sm:text-7xl">
              Welcome to
              <span className="block text-[#a78bfa]">Anizoni.</span>
            </h1>

            <p className="mt-6 max-w-xl text-base leading-8 text-[#686184] sm:text-lg">
              Discover anime, meet fellow fans, share your favourite moments
              and become part of a community beyond this world.
            </p>

            <button
              onClick={() => goTo("choose")}
              className="mt-10 rounded-2xl bg-[#8b5cf6] px-10 py-4 font-bold text-white shadow-lg shadow-purple-950/50 transition hover:-translate-y-1 hover:bg-[#7c3aed]"
            >
              Enter Anizoni →
            </button>

            <p className="mt-12 text-xs font-medium tracking-wide text-[#85809d]">
              BUILT FOR THE ANIME COMMUNITY
            </p>
          </section>
        </div>
      </main>
    );
  }

  if (screen === "choose") {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f4f2ff] px-5 py-12 text-[#292448] before:pointer-events-none before:fixed before:inset-0 before:bg-[radial-gradient(ellipse_at_15%_10%,rgba(124,58,237,0.22),transparent_38%),radial-gradient(ellipse_at_85%_30%,rgba(8,145,178,0.13),transparent_35%)] before:content-['']">
        <div className="relative z-10 w-full max-w-md rounded-[2rem] border border-[#d9d4ff] bg-[#ffffff]/95 p-8 shadow-xl shadow-purple-950/50">
          <button onClick={() => goTo("welcome")} className="text-sm font-semibold text-[#7664c2]">
            ← Back
          </button>

          <img src="/anizoni-logo.webp" alt="Anizoni official logo" className="mt-7 h-24 w-24 rounded-2xl bg-white object-contain p-2 ring-2 ring-purple-400/50 shadow-lg shadow-purple-900/40" />
          <h1 className="mt-5 text-3xl font-black">Join Anizoni</h1>
          <p className="mt-3 text-sm leading-6 text-[#6e6889]">
            Choose how you want to enter our community.
          </p>

          <button
            onClick={() => goTo("guest")}
            className="mt-8 w-full rounded-2xl bg-[#8b5cf6] p-5 text-left text-white transition hover:bg-[#7c3aed]"
          >
            <span className="block text-lg font-black">Continue as Guest</span>
            <span className="mt-1 block text-sm text-white/80">
              Username only · No email or password
            </span>
          </button>

          <button
            onClick={() => goTo("signup")}
            className="mt-4 w-full rounded-2xl border-2 border-[#d9d4ff] bg-[#f0efff] p-5 text-left transition hover:bg-[#f4f2ff]"
          >
            <span className="block text-lg font-black">Create an Account</span>
            <span className="mt-1 block text-sm text-[#6e6889]">
              Username, email and password · Recoverable account
            </span>
          </button>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#e1eff8]" />
            <span className="text-xs font-semibold text-[#77718f]">ALREADY A MEMBER?</span>
            <div className="h-px flex-1 bg-[#e1eff8]" />
          </div>

          <button
            onClick={() => goTo("signin")}
            className="w-full rounded-2xl py-3 font-bold text-[#7561c8] hover:bg-[#e9e7ff]"
          >
            Sign in to your account →
          </button>
        </div>
      </main>
    );
  }

  if (screen === "guest" || screen === "signup" || screen === "signin") {
    const isGuest = screen === "guest";
    const isSignup = screen === "signup";

    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#f4f2ff] px-5 py-12 text-[#292448] before:pointer-events-none before:fixed before:inset-0 before:bg-[radial-gradient(ellipse_at_15%_10%,rgba(124,58,237,0.22),transparent_38%),radial-gradient(ellipse_at_85%_30%,rgba(8,145,178,0.13),transparent_35%)] before:content-['']">
        <div className="relative z-10 w-full max-w-md rounded-[2rem] border border-[#d9d4ff] bg-[#ffffff]/95 p-8 shadow-xl shadow-purple-950/50">
          <button onClick={() => goTo("choose")} className="text-sm font-semibold text-[#7664c2]">
            ← Back
          </button>

          <img src="/anizoni-logo.webp" alt="Anizoni official logo" className="mt-6 h-24 w-24 rounded-2xl bg-white object-contain p-2 ring-2 ring-purple-400/50 shadow-lg shadow-purple-900/40" />

          <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-[#7664c2]">
            {isGuest ? "Guest access" : isSignup ? "Create your account" : "Welcome back"}
          </p>

          <h1 className="mt-2 text-3xl font-black">
            {isGuest ? "Choose a username" : isSignup ? "Sign up" : "Sign in"}
          </h1>

          <p className="mt-3 text-sm leading-6 text-[#6e6889]">
            {isGuest
              ? "Your guest session stays on this device until you log out. Choose a username to get started."
              : isSignup
                ? "Create a recoverable account to keep access to your profile."
                : "Sign in with the email and password you registered with."}
          </p>

          {screen !== "signin" && (
            <>
              <label className="mt-7 block text-sm font-bold">Username</label>
              <div className="mt-2 flex items-center rounded-2xl border-2 border-[#d9d4ff] bg-[#f0efff] px-4 focus-within:border-[#c084fc]">
                <span className="font-bold text-[#8bb9d8]">@</span>
                <input
                  value={username}
                  onChange={(event) => {
                    setUsername(event.target.value);
                    setError("");
                  }}
                  maxLength={20}
                  placeholder="YourAnimeName"
                  className="w-full bg-transparent px-3 py-4 text-sm font-semibold outline-none"
                />
              </div>
            </>
          )}

          {!isGuest && (
            <>
              <label className="mt-6 block text-sm font-bold">Email</label>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setError("");
                }}
                placeholder="you@example.com"
                className="mt-2 w-full rounded-2xl border-2 border-[#d9d4ff] bg-[#f0efff] px-4 py-4 text-sm outline-none focus:border-[#c084fc]"
              />

              <label className="mt-6 block text-sm font-bold">Password</label>
              <input
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  setError("");
                }}
                placeholder={isSignup ? "At least 4 characters" : "Your password"}
                className="mt-2 w-full rounded-2xl border-2 border-[#d9d4ff] bg-[#f0efff] px-4 py-4 text-sm outline-none focus:border-[#c084fc]"
              />
            </>
          )}

          {error && (
            <p className="mt-4 break-words rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-500">
              {error}
            </p>
          )}

          {notice && (
            <p className="mt-4 break-words rounded-xl bg-green-50 px-4 py-3 text-sm font-medium text-green-700">
              {notice}
            </p>
          )}

          <button
            disabled={loading}
            onClick={() => {
              if (isGuest) void continueAsGuest();
              else if (isSignup) void createAccount();
              else void signIn();
            }}
            className="mt-7 w-full rounded-2xl bg-[#8b5cf6] px-6 py-4 font-bold text-white shadow-lg shadow-purple-950/50 transition hover:bg-[#7c3aed] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading
              ? "Please wait..."
              : isGuest
                ? "Enter as Guest →"
                : isSignup
                  ? "Create Account →"
                  : "Sign In →"}
          </button>

          {screen === "signup" && (
            <p className="mt-5 text-center text-xs text-[#77718f]">
              Already registered?{" "}
              <button onClick={() => goTo("signin")} className="font-bold text-[#7561c8]">
                Sign in
              </button>
            </p>
          )}

          {screen === "signin" && (
            <button
              type="button"
              onClick={() => void sendPasswordReset()}
              disabled={sendingReset}
              className="mt-4 text-sm font-bold text-[#7561c8] underline underline-offset-4 disabled:opacity-50"
            >
              {sendingReset ? "Sending reset link..." : "Forgot password?"}
            </button>
          )}

          {screen === "signin" && (
            <p className="mt-5 text-center text-xs text-[#77718f]">
              New here?{" "}
              <button onClick={() => goTo("signup")} className="font-bold text-[#7561c8]">
                Create an account
              </button>
            </p>
          )}
        </div>
      </main>
    );
  }

  return (
    <main data-az-theme={theme} className="az-theme-root relative min-h-screen overflow-hidden pb-24 text-[#f4f5fb]">
      {screen === "lobby" && tab !== "lobby" && <NotificationPrompt />}
      {theme === "snow-blue" && <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[25] overflow-hidden">{Array.from({ length: 54 }, (_, index) => <span key={index} className="az-snowflake" style={{ left: `${(index * 37) % 100}%`, fontSize: `${8 + (index % 5) * 3}px`, animationDuration: `${7 + (index % 9) * 1.35}s`, animationDelay: `${-((index * 1.7) % 18)}s`, opacity: 0.35 + (index % 5) * 0.12 }}>❄</span>)}</div>}
      <style>{`
        .az-theme-root { transition: background-color .2s ease, color .2s ease; background:#11131d; color:#f4f5fb; }
        @keyframes az-message-in { from { opacity:0; transform:translateY(5px) scale(.99); } to { opacity:1; transform:translateY(0) scale(1); } }
        @keyframes az-snow-fall { 0% { transform:translate3d(0,-8vh,0) rotate(0deg); opacity:0; } 10% { opacity:.85; } 90% { opacity:.75; } 100% { transform:translate3d(35px,108vh,0) rotate(360deg); opacity:0; } }
        .az-snowflake { position:fixed; top:-8vh; z-index:25; pointer-events:none; color:rgba(105,195,255,.98); text-shadow:0 0 9px rgba(56,189,248,.95),0 0 18px rgba(37,99,235,.65); animation:az-snow-fall linear infinite; user-select:none; }
        @media (prefers-reduced-motion: reduce) { .az-snowflake { animation:none; display:none; } }
        .az-theme-root[data-az-theme="dark"] { background:#11131d; color:#f4f5fb; }
        .az-theme-root[data-az-theme="light"] { background:#f4f6fb; color:#20243a; }
        .az-theme-root[data-az-theme="neon-blue"] { background:#061321; color:#e0f5ff; }
        .az-theme-root[data-az-theme="neon-purple"] { background:#160d25; color:#f4eaff; }
        .az-theme-root[data-az-theme="snow-blue"] { background:#eaf7ff; color:#15314a; }
        .az-theme-root[data-az-theme="light"] [class*="bg-[#"] { background-color:#fff !important; border-color:#d8e0ec !important; }
        .az-theme-root[data-az-theme="snow-blue"] [class*="bg-[#"] { background-color:#e5f4ff !important; border-color:#b7d9f2 !important; }
        .az-theme-root[data-az-theme="neon-blue"] [class*="bg-[#"] { background-color:#0b2238 !important; }
        .az-theme-root[data-az-theme="neon-purple"] [class*="bg-[#"] { background-color:#26143b !important; }
        .az-theme-root[data-az-theme="light"] .text-white:not(button), .az-theme-root[data-az-theme="snow-blue"] .text-white:not(button) { color:#243449 !important; }
        .az-theme-root[data-az-theme="light"] button.text-white, .az-theme-root[data-az-theme="light"] button .text-white,
        .az-theme-root[data-az-theme="snow-blue"] button.text-white, .az-theme-root[data-az-theme="snow-blue"] button .text-white { color:#fff !important; }
        .az-theme-root[data-az-theme="light"] [class*="bg-gradient-to-b"], .az-theme-root[data-az-theme="light"] [class*="bg-gradient-to-r"] { background-image:none !important; background-color:#fff !important; }
        .az-theme-root[data-az-theme="snow-blue"] [class*="bg-gradient-to-b"], .az-theme-root[data-az-theme="snow-blue"] [class*="bg-gradient-to-r"] { background-image:none !important; background-color:#e5f4ff !important; }
        .az-theme-root[data-az-theme="light"] nav button[class*="bg-[#30334d]"], .az-theme-root[data-az-theme="snow-blue"] nav button[class*="bg-[#30334d]"] { background:#dbeafe !important; color:#1e3a5f !important; }

        .az-theme-root[data-az-theme="light"] .text-slate-400, .az-theme-root[data-az-theme="light"] .text-slate-500, .az-theme-root[data-az-theme="light"] .text-slate-600,
        .az-theme-root[data-az-theme="light"] .text-\[\#a5abc2\], .az-theme-root[data-az-theme="light"] .text-\[\#929ab8\], .az-theme-root[data-az-theme="light"] .text-\[\#858da8\], .az-theme-root[data-az-theme="light"] .text-\[\#737c9a\] { color:#536579 !important; }
        .az-theme-root[data-az-theme="snow-blue"] .text-slate-400, .az-theme-root[data-az-theme="snow-blue"] .text-slate-500, .az-theme-root[data-az-theme="snow-blue"] .text-slate-600,
        .az-theme-root[data-az-theme="snow-blue"] .text-\[\#a5abc2\], .az-theme-root[data-az-theme="snow-blue"] .text-\[\#929ab8\], .az-theme-root[data-az-theme="snow-blue"] .text-\[\#858da8\], .az-theme-root[data-az-theme="snow-blue"] .text-\[\#737c9a\] { color:#49657f !important; }
        .az-theme-root[data-az-theme="light"] input, .az-theme-root[data-az-theme="light"] textarea, .az-theme-root[data-az-theme="light"] select,
        .az-theme-root[data-az-theme="snow-blue"] input, .az-theme-root[data-az-theme="snow-blue"] textarea, .az-theme-root[data-az-theme="snow-blue"] select { color:#1f3348 !important; background:#fff !important; border-color:#c8d8e8 !important; }
        .az-theme-root[data-az-theme="light"] input::placeholder, .az-theme-root[data-az-theme="light"] textarea::placeholder,
        .az-theme-root[data-az-theme="snow-blue"] input::placeholder, .az-theme-root[data-az-theme="snow-blue"] textarea::placeholder { color:#667b90 !important; }
        .az-theme-root[data-az-theme="light"] nav { background:rgba(255,255,255,.96) !important; color:#243449 !important; border-color:#d8e0ec !important; }
        .az-theme-root[data-az-theme="snow-blue"] nav { background:rgba(229,244,255,.96) !important; color:#243449 !important; border-color:#b7d9f2 !important; }
        @media (max-width: 640px) { .az-theme-root { padding-bottom: calc(5.5rem + env(safe-area-inset-bottom)); } }
      `}</style>
      <div className={`relative z-10 mx-auto ${tab === "chat" || tab === "global" || tab === "watch" ? "w-full max-w-none px-0" : "max-w-7xl px-6 sm:px-8"}`}>
        {(tab === "lobby" || tab === "leaderboard") && <header className="flex items-center justify-between gap-4 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => {
              setDisplayName(profile?.display_name || username); setBio(profile?.bio || "");
              setProfileError(""); setProfileMenuOpen(true); setEditingProfile(false);
            }} aria-label="Open your profile" className="relative h-12 w-12 shrink-0 overflow-visible rounded-full border-2 border-[#7771a8] bg-[#272a3a] shadow-lg">
              <span className="block h-full w-full overflow-hidden rounded-full">{profile?.avatar_url ? <img src={profile.avatar_url} alt="Your profile" className="h-full w-full object-cover" /> : <img src="/anizoni-logo.webp" alt="Anizoni" className="h-full w-full bg-white object-contain p-1" />}</span>
              {isShadowMonarch && <span title="Shadow Monarch" className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full border border-amber-200 bg-[#392b08] text-[11px] text-amber-200 shadow-[0_0_14px_4px_rgba(251,191,36,.55)]">♛</span>}
            </button>
{tab !== "lobby" &&             <button type="button" onClick={() => {
              setFriendSearchOpen(true); setFriendSearchTerm(""); setFriendSearchResults([]);
              setFriendError(""); setFriendNotice("");
            }} aria-label="Search friends" title="Search friends" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#41445b] bg-[#202333] text-xl text-white hover:bg-[#30354b]">⌕</button>}
            <div className="min-w-0">
              <p className="truncate text-sm font-black text-white">{profile?.display_name || username}</p>
              <p className="text-xs text-[#a5a8bd]">{formatLastSeen(profile?.last_seen_at ?? null)}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <button type="button" onClick={() => setThemeMenuOpen((open) => !open)} aria-label="Choose theme" title="Choose theme" className="rounded-xl border border-[#41445b] bg-[#202333] px-3 py-2 text-sm font-bold text-white hover:bg-[#30354b]">🎨</button>
              {themeMenuOpen && <div className="fixed right-3 top-20 z-[110] max-h-[min(70dvh,34rem)] w-64 overflow-y-auto rounded-2xl border border-[#414760] bg-[#1b1f2e] p-3 text-white shadow-2xl">
                <p className="px-2 pb-2 text-xs font-black uppercase tracking-wider text-[#aeb7d5]">Your theme</p>
                {ANIME_THEMES.map((item) => <button key={item.id} type="button" onClick={() => void savePersonalTheme(item.id)} disabled={themeSaving} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-[#30364c] ${theme === item.id ? "bg-[#30364c]" : ""}`}><span>{item.emoji}</span><span className="flex-1">{item.label}</span>{theme === item.id && <span>✓</span>}</button>)}
                
        
                {themeMessage && <p className="mt-2 rounded-lg bg-black/20 p-2 text-[11px] text-[#cbd5e1]">{themeMessage}</p>}
                <p className="mt-2 text-[10px] leading-4 text-[#929ab8]">Your theme is personal and does not change anyone else’s Anizoni.</p>
              </div>}
            </div>
            <button type="button" onClick={() => void logOut()} disabled={loading} className="rounded-xl border border-[#41445b] bg-[#202333] px-3 py-2 text-xs font-bold text-[#d8daea] hover:bg-[#30354b] disabled:opacity-50">{loading ? "…" : "Log out"}</button>
          </div>
        </header>}
        {(tab === "lobby" || tab === "leaderboard") && !appInstalled && <div className="pb-3">
          <button type="button" onClick={() => void installAnimeZone()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-300/20 bg-violet-500/10 px-4 py-3 text-xs font-black text-violet-100 transition hover:bg-violet-500/20">⬇ Install Anizoni</button>
          {installMessage && <p role="status" className="mt-2 text-center text-[11px] text-violet-200/70">{installMessage}</p>}
        </div>}

        {tab === "lobby" ? (
          <section className={`mx-auto w-full max-w-5xl space-y-6 pb-8 ${isPreLaunch ? "min-h-[calc(100dvh-190px)]" : ""}`}>
            {isPreLaunch ? <div className="flex min-h-[calc(100dvh-210px)] flex-col items-center justify-center overflow-hidden rounded-3xl border border-sky-300/15 bg-[radial-gradient(ellipse_at_center,rgba(13,45,78,.42),#02040a_70%)] px-5 py-12 text-center shadow-[0_25px_90px_rgba(0,0,0,.65)]">
              <p className="text-[10px] font-black tracking-[.55em] text-sky-300/65">ANIZONI · SYSTEM UPDATE</p>
              <div className="my-8 flex h-24 w-24 items-center justify-center rounded-full border border-sky-300/20 bg-sky-400/[.06] text-5xl shadow-[0_0_70px_rgba(14,165,233,.16)]">🌑</div>
              <p className="text-xs font-black tracking-[.28em] text-violet-200/70">15 VOTES FOR SOLO LEVELING</p>
              <h1 className="mt-4 text-4xl font-black tracking-tight text-white sm:text-6xl">UPDATE 2</h1>
              <p className="mt-3 max-w-md text-sm leading-6 text-slate-400">The Shadow Monarch is approaching. Anizoni is preparing something new.</p>
              <div className="mt-9 grid grid-cols-4 gap-2 sm:gap-4">
                {[{label:"DAYS",value:rolloutDays},{label:"HOURS",value:rolloutHours},{label:"MINUTES",value:rolloutMinutes},{label:"SECONDS",value:rolloutSeconds}].map((item) => <div key={item.label} className="min-w-0 rounded-2xl border border-sky-300/15 bg-[#080f1c]/90 px-3 py-4 sm:min-w-20 sm:px-5"><p className="text-2xl font-black tabular-nums text-sky-100 sm:text-4xl">{String(item.value).padStart(2,"0")}</p><p className="mt-1 text-[8px] font-black tracking-[.2em] text-sky-300/50">{item.label}</p></div>)}
              </div>
              <p className="mt-8 text-[10px] font-bold tracking-[.2em] text-slate-600">ARISE OF THE SHADOW MONARCH · 1 DECEMBER · 00:00 SAST</p>
            </div> : <>
            <div className="relative overflow-hidden rounded-2xl border border-sky-300/20 bg-gradient-to-r from-[#08172a] via-[#101b34] to-[#08111f] px-5 py-4 text-center shadow-[0_0_35px_rgba(14,165,233,.12)]"><p className="text-[9px] font-black tracking-[.35em] text-sky-300/65">ANIZONI · UPDATE 2</p><h2 className="mt-1 text-xl font-black tracking-wide text-white sm:text-2xl">ARISE OF THE SHADOW MONARCH</h2><p className="mt-1 text-[10px] text-sky-100/55">The new era begins now.</p></div>
            <div className="relative overflow-hidden rounded-3xl border border-sky-300/15 bg-gradient-to-br from-[#101b31] via-[#0a1222] to-black p-5 shadow-[0_18px_65px_rgba(0,0,0,.45)] sm:p-7">
              <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
              <p className="relative text-[9px] font-black tracking-[.45em] text-sky-300/70">ANIZONI · COMMUNITY HUB</p>
              <h1 className="relative mt-2 text-3xl font-black tracking-tight text-white sm:text-4xl">Welcome back, <span className="text-sky-300">{profile?.display_name || username}</span></h1>
              <p className="relative mt-2 max-w-xl text-sm leading-6 text-slate-400">Your home for anime, community votes, announcements and the next big theme.</p>
              <div className="relative mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[.045] p-4"><p className="text-[9px] font-black tracking-[.22em] text-slate-400">TOTAL VISITS</p><p className="mt-2 text-2xl font-black tabular-nums text-white sm:text-3xl">{siteVisits.toLocaleString()}</p><p className="mt-1 text-[10px] text-slate-500">All-time Anizoni visits</p></div>
                <button type="button" onClick={() => { setActivePeopleOpen(true); void loadActivePeople(); }} className="rounded-2xl border border-emerald-300/20 bg-emerald-400/[.07] p-4 text-left transition hover:border-emerald-300/40 hover:bg-emerald-400/[.12]"><div className="flex items-center justify-between gap-2"><p className="text-[9px] font-black tracking-[.22em] text-emerald-200/80">ACTIVE PEOPLE</p><span className="flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,.8)]" /></div><p className="mt-2 text-2xl font-black tabular-nums text-white sm:text-3xl">{onlineNow.toLocaleString()}</p><p className="mt-1 text-[10px] text-emerald-100/50">Tap to see who's online · ↗</p></button>
              </div>
            </div>

            <section className="overflow-hidden rounded-3xl border border-violet-300/15 bg-[#0b1020] shadow-[0_16px_50px_rgba(0,0,0,.3)]">
              <div className="border-b border-white/[.07] bg-gradient-to-r from-violet-500/10 to-sky-500/10 px-4 py-4 sm:px-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[9px] font-black tracking-[.35em] text-violet-200/60">COMMUNITY VOTE</p><h2 className="mt-1 text-xl font-black text-white sm:text-2xl">Monthly Anime Choice</h2><p className="mt-1 text-xs text-slate-400">Choose the next community theme · {monthlyVoteMonthLabel}</p></div><div className="rounded-xl border border-sky-300/25 bg-sky-300/10 px-3 py-2 text-right"><p className="text-[8px] font-black tracking-[.2em] text-sky-200/60">CURRENT THEME</p><p className="mt-1 text-xs font-black text-sky-100">SOLO LEVELING</p><p className="text-[9px] text-sky-200/60">DECEMBER</p></div></div></div>
              {monthlyVoteError && <p role="alert" className="mx-4 mt-3 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200 sm:mx-6">{monthlyVoteError}</p>}
              <div className="max-h-[490px] overflow-y-auto overscroll-contain p-3 sm:p-5"><div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {monthlyAnimeOptions.map((animeName) => {
                  const vote = monthlyVotes.find((item) => item.anime_name === animeName);
                  const isCurrent = animeName === "Solo Leveling";
                  return <div key={animeName} className={`flex min-w-0 items-center gap-3 rounded-2xl border p-2.5 ${isCurrent ? "border-sky-300/35 bg-sky-400/[.08]" : vote?.my_vote ? "border-violet-300/40 bg-violet-400/[.08]" : "border-white/[.07] bg-white/[.025]"}`}>
                    <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#202a40]">{animeCovers[animeName] ? <img src={animeCovers[animeName]} alt={`${animeName} cover`} className="h-full w-full object-cover" loading="lazy" /> : <div className="flex h-full w-full items-center justify-center text-xs font-black text-slate-400">{animeName.split(/\s+/).slice(0,2).map((word) => word[0]).join("")}</div>}</div>
                    <div className="min-w-0 flex-1"><p className="truncate text-xs font-black text-white sm:text-sm">{animeName}</p><p className={`mt-1 text-[9px] font-bold tracking-wide ${isCurrent ? "text-sky-200" : "text-slate-500"}`}>{isCurrent ? "✦ CURRENT DECEMBER THEME" : `${vote?.votes ?? 0} VOTE${vote?.votes === 1 ? "" : "S"}`}</p></div>
                    <button type="button" onClick={() => void castMonthlyAnimeVote(animeName)} disabled={isCurrent || monthlyVoteLoading} className={`shrink-0 rounded-xl px-3 py-2 text-[10px] font-black transition disabled:cursor-not-allowed disabled:opacity-60 ${isCurrent ? "border border-sky-300/20 bg-sky-300/10 text-sky-200" : vote?.my_vote ? "bg-violet-500/20 text-violet-100" : "bg-white/[.07] text-slate-200 hover:bg-violet-500/20"}`}>{isCurrent ? "CURRENT" : vote?.my_vote ? "VOTED ✓" : "VOTE"}</button>
                  </div>;
                })}
              </div></div>
              <p className="border-t border-white/[.06] px-4 py-3 text-[10px] leading-5 text-slate-500 sm:px-6">One vote per account. You can change your vote until the monthly choice closes. Solo Leveling is already locked in as December's theme.</p>
            </section>

            <section className="overflow-hidden rounded-3xl border border-amber-300/15 bg-[#10131f] shadow-[0_16px_50px_rgba(0,0,0,.28)]">
              <div className="flex items-center justify-between gap-3 border-b border-white/[.07] px-4 py-4 sm:px-6"><div><p className="text-[9px] font-black tracking-[.35em] text-amber-200/55">OFFICIAL UPDATES</p><h2 className="mt-1 text-xl font-black text-white">Admin Announcements</h2></div><span className="rounded-lg border border-amber-300/20 bg-amber-300/[.07] px-2.5 py-1 text-[9px] font-black tracking-wider text-amber-100">SYSTEM</span></div>
              {isAdmin && <form onSubmit={(event) => { event.preventDefault(); void postAnnouncement(); }} className="border-b border-white/[.07] bg-amber-300/[.035] p-4 sm:p-5"><label htmlFor="lobby-announcement" className="mb-2 block text-[10px] font-black uppercase tracking-wider text-amber-100/70">Admin · Post an announcement</label><textarea id="lobby-announcement" value={announcementDraft} onChange={(event) => setAnnouncementDraft(event.target.value)} maxLength={1000} rows={3} placeholder="Share an official Anizoni update…" className="w-full resize-y rounded-xl border border-amber-200/15 bg-black/30 px-3 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-amber-200/40"/><div className="mt-2 flex items-center justify-between gap-3">{announcementError && <p role="alert" className="text-xs text-rose-300">{announcementError}</p>}<button type="submit" disabled={!announcementDraft.trim() || announcementSending} className="ml-auto rounded-xl bg-amber-300 px-4 py-2.5 text-xs font-black text-[#17120a] disabled:opacity-50">{announcementSending ? "Publishing…" : "Publish announcement"}</button></div></form>}
              <div className="divide-y divide-white/[.06]">{announcements.length === 0 ? <p className="px-5 py-10 text-center text-xs text-slate-500">No announcements yet. Official updates will appear here.</p> : announcements.map((item) => <article key={item.id} className="flex items-start gap-3 p-4 sm:px-6"><div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-200/25 bg-[#24283a] text-sm font-black text-amber-100">{item.admin_avatar_url ? <img src={item.admin_avatar_url} alt={`${item.admin_username || "Admin"}'s profile`} className="h-full w-full object-cover" /> : (item.admin_display_name || item.admin_username || "A").charAt(0).toUpperCase()}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><p className="text-xs font-black text-amber-100">{item.admin_display_name || item.admin_username || "Anizoni Admin"}</p><span className="rounded-md bg-amber-300/10 px-1.5 py-0.5 text-[8px] font-black text-amber-200">ADMIN</span><time className="text-[9px] text-slate-600">{new Date(item.created_at).toLocaleString()}</time></div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{item.message}</p></div></article>)}</div>
            </section>

            <section className="overflow-hidden rounded-3xl border border-emerald-300/15 bg-[#0e1720] shadow-[0_16px_50px_rgba(0,0,0,.28)]">
              <div className="border-b border-white/[.07] px-4 py-4 sm:px-6"><p className="text-[9px] font-black tracking-[.35em] text-emerald-200/55">COMMUNITY VOICE</p><h2 className="mt-1 text-xl font-black text-white">People's Suggestions</h2><p className="mt-1 text-xs text-slate-400">Share ideas for anime themes and Anizoni improvements.</p></div>
              <form onSubmit={(event) => { event.preventDefault(); void postSuggestion(); }} className="border-b border-white/[.07] p-4 sm:p-5"><textarea value={suggestionText} onChange={(event) => setSuggestionText(event.target.value)} maxLength={300} rows={2} placeholder="Suggest an anime, event or feature…" className="w-full resize-y rounded-xl border border-emerald-200/15 bg-black/25 px-3 py-3 text-sm text-white outline-none placeholder:text-slate-600 focus:border-emerald-200/40"/><div className="mt-2 flex items-center justify-between gap-3"><p className="text-[9px] text-slate-600">{suggestionText.length}/300</p><button type="submit" disabled={!suggestionText.trim() || postingSuggestion} className="rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-black text-[#04130c] disabled:opacity-50">{postingSuggestion ? "Posting…" : "Post suggestion"}</button></div>{suggestionError && <p role="alert" className="mt-2 text-xs text-rose-300">{suggestionError}</p>}</form>
              {suggestionsLoading && suggestions.length === 0 ? <p className="px-5 py-8 text-center text-xs text-slate-500">Loading community suggestions…</p> : suggestions.length === 0 ? <p className="px-5 py-8 text-center text-xs text-slate-500">No suggestions yet. Be the first to share one.</p> : <div className="divide-y divide-white/[.06]">{suggestions.map((item) => <article key={item.id} className="flex items-start gap-3 p-4 sm:px-6"><div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-[#24283a] text-xs font-black text-white">{item.avatar_url ? <img src={item.avatar_url} alt={`${item.username}'s profile`} className="h-full w-full object-cover" /> : item.username.charAt(0).toUpperCase()}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-black text-white">@{item.username}</p><time className="text-[9px] text-slate-600">{new Date(item.created_at).toLocaleString()}</time>{isAdmin && <button type="button" onClick={() => void deleteSuggestion(item.id)} disabled={deletingSuggestionId === item.id} className="ml-auto text-[9px] font-black text-rose-300">{deletingSuggestionId === item.id ? "Deleting…" : "Delete"}</button>}</div><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-200">{item.content}</p><div className="mt-3 flex items-center gap-2"><button type="button" onClick={() => void voteOnSuggestion(item.id, 1)} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-black ${item.myVote === 1 ? "bg-emerald-400/20 text-emerald-200" : "bg-white/[.06] text-slate-400 hover:text-emerald-200"}`}>▲ {item.likes}</button><button type="button" onClick={() => void voteOnSuggestion(item.id, -1)} className={`rounded-lg px-2.5 py-1.5 text-[10px] font-black ${item.myVote === -1 ? "bg-rose-400/20 text-rose-200" : "bg-white/[.06] text-slate-400 hover:text-rose-200"}`}>▼ {item.dislikes}</button></div></div></article>)}</div>}
            </section>
            </>}
          </section>
        ) : tab === "chat" ? (
          <section className={`fixed inset-0 z-[140] mx-auto flex min-h-0 w-full max-w-[1800px] flex-col overflow-hidden bg-[#05070d] ${activeWatchRoom ? "" : "bottom-[76px]"} md:static md:mb-6 md:h-[calc(100dvh-90px)] md:rounded-3xl md:border md:border-[#34384d] md:shadow-2xl`}>
            {!selectedChatFriend && <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[#303449] bg-[#171a27] px-4 py-4 sm:px-6 md:rounded-t-3xl">
              <div className="min-w-0"><h1 className="text-2xl font-black text-white sm:text-3xl">Anizoni</h1><p className="text-sm text-[#a5abc2]">Friends & private messages</p></div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setFriendRequestsOpen(true)} aria-label="Friend requests" title="Friend requests" className="relative flex h-11 w-11 items-center justify-center rounded-2xl border border-[#414760] bg-[#252a3d] text-xl text-white transition hover:border-violet-400">👤{incomingRequests.length > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white">{incomingRequests.length > 99 ? "99+" : incomingRequests.length}</span>}</button>
                <button type="button" onClick={() => { setFriendSearchOpen(true); setFriendSearchTerm(""); setFriendSearchResults([]); setFriendError(""); }} aria-label="Search people" title="Search people" className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#414760] bg-[#252a3d] text-2xl text-white transition hover:border-violet-400">⌕</button>
              </div>
            </header>}
            <div className="grid min-h-0 flex-1 gap-3 overflow-hidden p-2 sm:p-3 lg:grid-cols-[minmax(290px,370px)_minmax(0,1fr)]">
              <aside className={`${selectedChatFriendId ? "hidden lg:flex" : "flex"} min-h-0 flex-col overflow-hidden rounded-[1.6rem] border border-[#34384d] bg-[#171a27] shadow-lg`}>
                <div className="flex shrink-0 items-center justify-between border-b border-[#303449] px-5 py-5"><div><h2 className="text-xl font-black text-white">People</h2><p className="mt-1 text-xs text-[#929bb8]">{friends.length} friends</p></div><div className="flex items-center gap-2"><button type="button" onClick={() => setThemeMenuOpen((open) => !open)} aria-label="Choose theme" title="Choose theme" className="rounded-xl border border-[#414760] bg-[#252a3d] px-3 py-2 text-sm text-white">🎨</button><button type="button" onClick={() => { void loadFriendData(); void loadUnreadMessages(); }} disabled={friendsLoading} aria-label="Refresh friends" className="rounded-xl border border-[#414760] bg-[#252a3d] px-3 py-2 text-sm font-bold text-[#c5b9ff]">{friendsLoading ? "…" : "↻"}</button></div></div>
                <div className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-3">
                  {friendsLoading && friends.length === 0 ? <p className="p-5 text-sm text-[#858da8]">Loading friends…</p> : friends.length === 0 ? <div className="p-7 text-center"><p className="text-3xl">👥</p><p className="mt-3 font-bold text-white">No friends yet</p><p className="mt-2 text-sm leading-6 text-[#858da8]">Find people in Anizoni to start chatting.</p><button type="button" onClick={() => setFriendSearchOpen(true)} className="mt-4 rounded-xl bg-[#8055d6] px-4 py-2 text-sm font-bold text-white">Find friends</button></div> : friends.map((friend) => {
                    const unread = unreadByFriend[friend.user_id] || friend.unread_count || 0;
                    const online = Boolean(friend.last_seen_at && Date.now() - new Date(friend.last_seen_at).getTime() < 90_000);
                    return <button type="button" key={friend.user_id} onClick={() => openDirectMessage(friend.user_id)} className={`flex w-full items-center gap-3 rounded-2xl p-3 text-left transition hover:bg-[#252a3d] ${selectedChatFriendId === friend.user_id ? "bg-[#292b46] ring-1 ring-violet-400/30" : ""}`}>
                      <span className="relative h-14 w-14 shrink-0 overflow-visible rounded-full bg-[#252a3d] ring-1 ring-white/10">{friend.avatar_url ? <img src={friend.avatar_url} alt="" className="h-full w-full rounded-full object-cover" /> : <span className="flex h-full w-full items-center justify-center rounded-full text-lg font-black text-[#b9a9ff]">{friend.display_name?.charAt(0)?.toUpperCase() || "?"}</span>}
                        <span className={`absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-[3px] border-[#171a27] ${online ? "bg-emerald-400" : "bg-slate-500"}`} />
                        {unread > 0 && <span className="absolute -right-2 -top-2 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-[#171a27] bg-rose-600 px-1.5 text-[10px] font-black text-white shadow-lg">{unread > 4 ? "+4" : unread}</span>}
                      </span>
                      <span className="min-w-0 flex-1"><span className="block truncate font-bold text-white">{friend.display_name || friend.username}</span><span className="mt-1 block truncate text-xs text-[#929bb8]">{unread > 0 ? `${unread > 4 ? "+4" : unread} new message${unread === 1 ? "" : "s"}` : getActivityLabel(friend.last_seen_at)}</span></span>
                      {unread > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" />}
                    </button>;
                  })}
                </div>
              </aside>
              <section className={`${selectedChatFriendId ? "flex" : "hidden lg:flex"} relative min-h-0 min-w-0 flex-col overflow-hidden rounded-[1.6rem] border border-[#34384d] bg-[#171a27] shadow-lg`}>
                {selectedChatFriend ? <>
                  <header className="relative z-20 flex shrink-0 items-center gap-3 border-b border-[#303449] bg-[#171a27] px-3 py-3 sm:px-5">
                    <button type="button" onClick={() => { setSelectedChatFriendId(""); setChatMenuOpen(false); }} aria-label="Back to friends" className="rounded-xl bg-[#252a3d] px-3 py-2 text-sm font-bold text-white lg:hidden">←</button>
                    <button type="button" onClick={() => openFriendProfile(selectedChatFriend)} className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full bg-[#252a3d] ring-1 ring-white/10">{selectedChatFriend.avatar_url ? <img src={selectedChatFriend.avatar_url} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center font-black text-[#b9a9ff]">{selectedChatFriend.display_name?.charAt(0)?.toUpperCase() || "?"}</span>}<span className={`absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[#171a27] ${selectedChatFriend.last_seen_at && Date.now() - new Date(selectedChatFriend.last_seen_at).getTime() < 90_000 ? "bg-emerald-400" : "bg-slate-500"}`} /></button>
                    <button type="button" onClick={() => openFriendProfile(selectedChatFriend)} className="min-w-0 flex-1 text-left"><span className="block truncate font-black text-white">{selectedChatFriend.display_name || selectedChatFriend.username}</span><span className="block truncate text-xs text-[#929bb8]">@{selectedChatFriend.username} · {getActivityLabel(selectedChatFriend.last_seen_at)}</span></button>
                    <button type="button" onClick={() => void startDmVoiceCall()} disabled={dmCallOpen} aria-label={dmCallOpen ? "Voice call active" : "Start voice call"} title={dmCallOpen ? "Voice call active" : "Voice call"} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-300/20 bg-emerald-500/10 text-xl text-emerald-200 transition hover:bg-emerald-500/20 disabled:opacity-50">📞</button>
                    <div className="relative"><button type="button" onClick={() => setChatMenuOpen((open) => !open)} aria-label="Conversation options" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#414760] bg-[#252a3d] text-xl text-white">⋮</button>
                      {chatMenuOpen && <div className="absolute right-0 top-12 z-50 w-48 overflow-hidden rounded-xl border border-[#414760] bg-[#202437] p-1 shadow-2xl"><button type="button" onClick={() => openFriendProfile(selectedChatFriend)} className="w-full rounded-lg px-3 py-3 text-left text-sm font-semibold text-white hover:bg-[#343953]">View Profile</button><button type="button" onClick={() => void removeChatFriend()} disabled={friendActionLoading === selectedChatFriend.user_id} className="w-full rounded-lg px-3 py-3 text-left text-sm font-semibold text-rose-300 hover:bg-rose-500/10">{friendActionLoading === selectedChatFriend.user_id ? "Removing…" : "Remove Friend"}</button></div>}
                    </div>
                  </header>
                  {dmCallError && <p role="status" className="shrink-0 border-b border-amber-300/20 bg-amber-500/10 px-4 py-2 text-xs text-amber-100">{dmCallError}</p>}
                  {incomingDmCall && !dmCallOpen && <div className="flex shrink-0 items-center gap-3 border-b border-emerald-300/20 bg-emerald-500/10 px-4 py-3"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-500/20">☎</span><div className="min-w-0 flex-1"><p className="text-sm font-black text-white">Incoming voice call</p><p className="truncate text-xs text-emerald-100/70">{incomingDmCall.displayName} is calling you</p></div><button type="button" onClick={() => { if (incomingDmCall) setDmCallTarget({ id: incomingDmCall.from, name: incomingDmCall.displayName }); setIncomingDmCall(null); setDmCallMinimized(false); setDmCallOpen(true); }} className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-white">Accept</button><button type="button" onClick={() => { if (dmCallChannelRef.current && profile?.user_id) void dmCallChannelRef.current.send({ type: "broadcast", event: "declined", payload: { from: profile.user_id } }); setIncomingDmCall(null); }} className="rounded-xl bg-[#343953] px-3 py-2 text-xs font-bold text-white">Decline</button></div>}
                  <div ref={chatScrollRef} className="az-dm-scroll min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-[#10121b] p-4 text-white sm:p-6">
                    {chatMessages.length === 0 && !chatLoading && <div className="mx-auto mb-8 max-w-sm text-center"><div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-violet-300/30 bg-[#252a3d] text-2xl font-black text-[#b9a9ff]">{selectedChatFriend.avatar_url ? <img src={selectedChatFriend.avatar_url} alt="" className="h-full w-full object-cover" /> : (selectedChatFriend.display_name || selectedChatFriend.username).charAt(0).toUpperCase()}</div><p className="mt-3 font-black text-white">{selectedChatFriend.display_name || selectedChatFriend.username}</p><p className="mt-1 text-xs text-[#858da8]">This is the beginning of your conversation with @{selectedChatFriend.username}.</p></div>}
                    {chatLoading && chatMessages.length === 0 ? <p className="text-center text-sm text-[#858da8]">Loading messages…</p> : chatMessages.map((message) => {
                      const mine = message.sender_id !== selectedChatFriend.user_id;
                      return <div key={message.id} className={`flex animate-[az-message-in_.18s_ease-out] ${mine ? "justify-end" : "justify-start"}`}><div className={`max-w-[86%] break-words rounded-3xl px-4 py-3 shadow-sm sm:max-w-[72%] ${mine ? "rounded-br-md bg-[#7954d8] text-white" : "rounded-bl-md border border-[#34394f] bg-[#202437] text-white"}`}>{getStickerUrl(message.content) ? <img src={getStickerUrl(message.content) || ""} alt="Sticker" className="max-h-48 max-w-full rounded-xl object-contain" /> : <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.content}</p>}<p className={`mt-1 text-right text-[10px] ${mine ? "text-white/70" : "text-[#929bb8]"}`}>{new Date(message.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</p></div></div>;
                    })}
                  </div>
                  {chatError && <p role="alert" className="shrink-0 border-t border-rose-500/20 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">{chatError}</p>}
                  <form onSubmit={sendChatMessage} className="flex shrink-0 items-center gap-2 border-t border-[#303449] bg-[#171a27] px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:gap-3 sm:p-4">
                    <button type="button" title="Open sticker picker" onClick={() => setStickerPickerTarget((target) => target === "dm" ? null : "dm")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#414760] bg-[#22263a] text-xl text-white">☻</button>
                    <input value={chatDraft} onChange={(event) => setChatDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (chatDraft.trim() && !chatSending) event.currentTarget.form?.requestSubmit(); } }} maxLength={2000} placeholder="Message…" autoComplete="off" className="h-12 min-w-0 flex-1 rounded-full border border-[#414760] bg-[#22263a] px-4 text-base text-white outline-none placeholder:text-[#858da8] focus:border-[#9b83ef]" />
                    <button type="submit" disabled={!chatDraft.trim() || chatSending} className="h-12 shrink-0 rounded-full bg-[#8055d6] px-5 text-sm font-black text-white transition hover:bg-[#7045c5] disabled:opacity-50">{chatSending ? "…" : "Send"}</button>
                  </form>
                </> : <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center"><div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-violet-300/20 bg-[#252a3d] text-4xl">💬</div><h2 className="mt-5 text-2xl font-black text-white">Your messages</h2><p className="mt-2 max-w-sm text-sm leading-7 text-[#858da8]">Choose a friend to open your private conversation.</p></div>}
              </section>
            </div>
          </section>
        ) : tab === "global" ? (
          <section className="fixed inset-x-0 bottom-[76px] top-0 z-40 flex min-h-0 flex-col bg-[#10121b] md:static md:mx-auto md:mb-6 md:h-[calc(100dvh-90px)] md:max-w-none md:rounded-3xl md:border md:border-[#34384d] md:shadow-2xl">
            <header className="flex shrink-0 items-center gap-2.5 border-b border-[#29354b] bg-[#111a2a] px-3 py-3 sm:gap-3 sm:px-5 md:rounded-t-3xl">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/20 bg-sky-400/10 text-xl text-sky-200">🌐</div>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-black tracking-[.28em] text-sky-300/70">ANIZONI</p>
                <h1 className="truncate text-base font-black tracking-wide text-white sm:text-lg">GLOBAL</h1>
                <p className="truncate text-[10px] text-[#9baac3]">Community chat · {onlineNow > 0 ? `${onlineNow} online` : "Live conversation"}</p>
              </div>
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-1.5 text-[9px] font-black tracking-wider text-emerald-300 sm:inline-flex"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />LIVE</span>
              <button type="button" onClick={() => { setDisplayName(profile?.display_name || username); setBio(profile?.bio || ""); setProfileError(""); setProfileMenuOpen(true); setEditingProfile(false); }} aria-label="Open your profile" className="relative h-9 w-9 shrink-0 overflow-visible rounded-full border-2 border-[#647a9c] bg-[#202b40]"><span className="block h-full w-full overflow-hidden rounded-full">{profile?.avatar_url ? <img src={profile.avatar_url} alt="Your profile" className="h-full w-full object-cover" /> : <img src="/anizoni-logo.webp" alt="Anizoni" className="h-full w-full bg-white object-contain p-1" />}</span>{isShadowMonarch && <span title="Shadow Monarch" className="absolute -right-1 -top-2 flex h-4 w-4 items-center justify-center rounded-full border border-amber-200 bg-[#392b08] text-[9px] text-amber-200 shadow-[0_0_12px_3px_rgba(251,191,36,.55)]">♛</span>}</button>
              <span className="inline-flex shrink-0 rounded-lg border border-[#34445e] bg-[#1b2940] px-1.5 py-2 font-mono text-[9px] font-bold tabular-nums text-sky-100 sm:px-2 sm:text-[10px]" aria-label="South Africa local time">{localClock || "--:--:--"}</span>
              <button type="button" onClick={() => setThemeMenuOpen((open) => !open)} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#34445e] bg-[#1b2940] text-sm text-white" aria-label="Choose theme">🎨</button>
              {unreadMentionCount > 0 && <button type="button" onClick={() => void markMentionNotificationsRead()} aria-label={`${unreadMentionCount} unread mentions`} className="rounded-xl bg-rose-500 px-2.5 py-2 text-[10px] font-black text-white">🔔 {unreadMentionCount}</button>}
              <button type="button" onClick={() => void loadGlobalMessages()} aria-label="Refresh chat" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#34445e] bg-[#1b2940] text-sm font-bold text-sky-200">↻</button>
              <button type="button" onClick={() => void logOut()} disabled={loading} className="hidden rounded-xl border border-[#34445e] bg-[#1b2940] px-3 py-2 text-[10px] font-bold text-[#d8daea] disabled:opacity-50 sm:block">{loading ? "…" : "Log out"}</button>
            </header>
            <div ref={globalScrollRef} style={{ backgroundImage: "linear-gradient(rgba(5,10,20,.84), rgba(5,10,20,.90)), url('/solo-leveling-global.webp')", backgroundSize: "cover", backgroundPosition: "center top", backgroundAttachment: "fixed" }} className="az-global-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain bg-[#0b1220] px-3 py-5 sm:px-6 md:px-8">
              <div className="mx-auto mb-5 max-w-md text-center"><p className="text-xs font-bold uppercase tracking-[.16em] text-[#9a8ab5]">Welcome to the conversation</p><p className="mt-1 text-xs text-[#aaa3b3]">Be respectful. Keep it anime-friendly.</p></div>
              {globalMentionNotice && <button type="button" onClick={() => void markMentionNotificationsRead()} className="sticky top-0 z-10 mx-auto block rounded-full border border-violet-400/30 bg-violet-500/20 px-4 py-2 text-xs font-bold text-violet-100 shadow-lg">🔔 {globalMentionNotice} · Tap to dismiss</button>}
              {globalLoading && globalMessages.length === 0 ? <p className="py-12 text-center text-sm text-[#85809d]">Loading messages…</p> : globalMessages.length === 0 ? <div className="py-16 text-center"><p className="text-4xl">💬</p><p className="mt-3 font-bold text-white">It's quiet in here</p><p className="mt-1 text-sm text-[#9993a5]">Start the first conversation.</p></div> : globalMessages.map((message) => {
                const mine = message.user_id === profile?.user_id;
                return <div key={message.id} onTouchStart={(event) => { const touch = event.touches[0]; globalTouchStart.current = { x: touch.clientX, y: touch.clientY }; }} onTouchEnd={(event) => { const start = globalTouchStart.current; if (!start) return; const touch = event.changedTouches[0]; const dx = touch.clientX - start.x; const dy = touch.clientY - start.y; if (Math.abs(dx) > 65 && Math.abs(dy) < 45) beginGlobalReply(message); globalTouchStart.current = null; }} className={`group flex w-full items-end gap-2 ${mine ? "justify-end" : "justify-start"}`}>
                  <div className={`flex shrink-0 flex-col gap-1 ${mine ? "order-2" : ""}`}><button type="button" onClick={() => void openMemberProfile(message.user_id, message.username)} aria-label={`View ${message.username}'s profile`} className="h-9 w-9 overflow-hidden rounded-full border border-[#414760] bg-[#252a3d]">{message.avatar_url ? <img src={message.avatar_url} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center text-sm text-white">{(message.display_name || message.username).charAt(0).toUpperCase()}</span>}</button>{message.avatar_url && <button type="button" onClick={() => setAvatarZoomUrl(message.avatar_url || null)} aria-label="Zoom profile picture" className="text-[9px] font-bold text-[#aeb7d5]">Zoom</button>}</div>
                  <div className={`w-fit max-w-[88%] sm:max-w-[72%] ${mine ? "items-end" : "items-start"}`}>
                    <button type="button" onClick={() => void openMemberProfile(message.user_id, message.username)} className={`mb-1 px-2 text-sm font-bold ${mine ? "block text-right text-[#b6a7ff]" : "text-[#aeb7d5]"}`}>{mine ? "You" : message.display_name || <AdminName value={message.username} />} <span className="text-xs font-medium text-[#737c9a]">@<AdminName value={message.username} /></span></button>
                    <div className={`rounded-2xl px-4 py-3 shadow-[0_5px_18px_rgba(0,0,0,.16)] ${mine ? "rounded-br-md bg-[#4d61a8] text-white" : "rounded-bl-md border border-[#293951] bg-[#172338] text-white"}`}>
                      {message.reply_to && <div className="mb-2 rounded-lg border-l-2 border-violet-300/70 bg-black/15 px-3 py-2 text-xs text-white/75"><span className="font-bold">Replying to @{message.reply_username || "member"}</span><p className="mt-1 line-clamp-2">{message.reply_preview || "Original message unavailable"}</p></div>}
                      {getStickerUrl(message.content) ? <img src={getStickerUrl(message.content) || ""} alt="Sticker" className="max-h-52 max-w-full rounded-xl object-contain" /> : <p className="whitespace-pre-wrap break-words text-base leading-7">{message.content.split(/(@[a-zA-Z0-9_]+)/g).map((part, index) => part.startsWith("@") ? <span key={index} className="font-black text-[#d7c8ff]">{part}</span> : part)}</p>}
                    </div>
                    <div className={`mt-1 flex items-center gap-3 px-2 text-[10px] text-[#7e87a4] ${mine ? "justify-end" : ""}`}><span>{new Date(message.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</span><button type="button" onClick={() => beginGlobalReply(message)} className="font-bold text-[#b6a7ff] opacity-100 sm:opacity-0 sm:group-hover:opacity-100">↩ Reply</button>{isAdmin && <button type="button" onClick={() => void deleteGlobalMessage(message.id)} disabled={deletingGlobalMessageId === message.id} className="font-bold text-rose-400 disabled:opacity-50">{deletingGlobalMessageId === message.id ? "Deleting…" : "Delete"}</button>}</div>
                  </div>
                </div>;
              })}
            </div>
            {globalError && <p role="alert" className="shrink-0 bg-red-50 px-4 py-2 text-xs text-red-600">{globalError}</p>}
            <div className="relative shrink-0 border-t border-[#29354b] bg-[#111a2a] px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5 md:rounded-b-3xl">
              {globalReplyTo && <div className="mb-2 flex items-center gap-3 rounded-xl border-l-2 border-violet-400 bg-[#22263a] px-3 py-2"><div className="min-w-0 flex-1"><p className="text-[11px] font-black text-violet-200">Replying to @{globalReplyTo.username}</p><p className="truncate text-xs text-[#aeb7d5]">{globalReplyTo.content}</p></div><button type="button" onClick={() => setGlobalReplyTo(null)} className="rounded-lg px-2 py-1 text-sm text-[#c9cde0]" aria-label="Cancel reply">✕</button></div>}
              {mentionSuggestions.length > 0 && <div className="mb-2 max-h-48 overflow-y-auto rounded-xl border border-[#414760] bg-[#22263a] p-2 shadow-xl">{mentionSuggestions.map((person) => <button type="button" key={person.user_id} onClick={() => chooseGlobalMention(person)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-white hover:bg-[#343953]"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#51427f]">{person.username.charAt(0).toUpperCase()}</span><span className="font-bold">@{person.username}</span><span className="ml-auto text-xs text-[#9ba2bc]">{person.display_name}</span></button>)}</div>}
              {mentionSearchLoading && <p className="mb-1 px-2 text-[10px] text-[#9ba2bc]">Finding members…</p>}
              <form onSubmit={sendGlobalMessage} className="mx-auto flex w-full max-w-6xl items-end gap-2"><button type="button" title="Open sticker picker" onClick={() => setStickerPickerTarget((target) => target === "global" ? null : "global")} className="h-12 shrink-0 rounded-2xl border border-[#414760] bg-[#22263a] px-3 text-xl text-white">☻</button><textarea value={globalDraft} onChange={(event) => setGlobalDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (globalDraft.trim() && !globalSending) event.currentTarget.form?.requestSubmit(); } }} maxLength={1000} rows={1} placeholder="Message everyone… use @ to mention" className="max-h-24 min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-[#414760] bg-[#22263a] px-4 py-3 text-base text-white outline-none placeholder:text-[#8c94b0] focus:border-[#9d8cf0]"/><button type="submit" disabled={!globalDraft.trim() || globalSending} className="flex h-12 shrink-0 items-center justify-center rounded-2xl bg-[#8055d6] px-5 text-sm font-bold text-white transition hover:bg-[#7045c5] disabled:opacity-50">{globalSending ? "…" : "Send"}</button></form>
            </div>
          </section>
        ) : tab === "watch" ? (
          <section className={`fixed inset-0 z-[140] mx-auto flex min-h-0 w-full max-w-[1800px] flex-col overflow-hidden bg-[#05070d] ${activeWatchRoom ? "" : "bottom-[76px]"} md:static md:mb-6 md:h-[calc(100dvh-90px)] md:rounded-3xl md:border md:border-[#34384d] md:shadow-2xl`}>
            {activeWatchRoom ? (
              <div className="relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#05070d] text-white">
                <header className="z-20 flex shrink-0 items-center gap-2 border-b border-white/10 bg-[#0b0e18]/95 px-3 py-2 sm:px-5">
                  <button type="button" onClick={() => void leaveWatchRoom()} disabled={watchRoomBusy} aria-label="Exit to Watch" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-xl text-white hover:bg-white/20">←</button>
                  <div className="min-w-0 flex-1"><h1 className="truncate text-xs font-black sm:text-sm">{activeWatchRoom.name}</h1><p className="text-[9px] text-white/50">ROOM {activeWatchRoom.room_code} · {watchRoomMembers.length} watching</p></div>
                  <button type="button" onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}?watchRoom=${activeWatchRoom.id}`); setWatchRoomNotice("Invite link copied."); }} className="rounded-full bg-white/10 px-3 py-2 text-[10px] font-bold text-white/90 hover:bg-white/20">Invite</button>
                  <button type="button" onClick={() => setWatchChatOpen((open) => !open)} aria-label={watchChatOpen ? "Close chat panel" : "Open chat panel"} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-lg font-black text-white shadow-lg shadow-violet-950/40">{watchChatOpen ? "》" : "《"}</button>
                </header>
                {watchRoomError && <p role="alert" className="z-20 shrink-0 bg-rose-500/15 px-3 py-1.5 text-[10px] text-rose-200">{watchRoomError}</p>}
                {watchRoomNotice && <p role="status" className="z-20 shrink-0 bg-emerald-500/10 px-3 py-1.5 text-[10px] text-emerald-200">{watchRoomNotice}</p>}
                <div className="z-20 shrink-0 border-b border-white/10 bg-[#0b0e18]/95 px-3 py-2 sm:px-5">
                  <div className="mb-1 flex items-center justify-between"><span className="text-[9px] font-black uppercase tracking-[.18em] text-white/45">In this room</span><span className="text-[9px] text-white/40">Microphones start muted</span></div>
                  <WatchVoicePanel roomId={activeWatchRoom.id} members={watchRoomMembers} hostId={activeWatchRoom.created_by} currentUserId={profile?.user_id || ""} onModerate={(userId, action) => void moderateWatchRoomMember(userId, action)} />
                </div>
                <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black">
                  <div className="h-full w-full max-h-full max-w-full">
                    <WatchRoomPlayer client={supabase} room={activeWatchRoom} getEmbed={getWatchEmbed} isHost={activeWatchRoom.created_by === profile?.user_id} />
                  </div>
                  <aside className={`absolute inset-y-0 right-0 z-30 flex w-[min(92vw,390px)] flex-col border-l border-white/10 bg-[#101421]/[.98] shadow-2xl backdrop-blur-xl transition-transform duration-300 ${watchChatOpen ? "translate-x-0" : "translate-x-full pointer-events-none"}`} aria-hidden={!watchChatOpen}>
                    <header className="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-3">
                      <div><h2 className="text-sm font-black">Room chat</h2><p className="text-[9px] text-white/45">{watchRoomMembers.length} people watching</p></div>
                      <button type="button" onClick={() => setWatchChatOpen(false)} aria-label="Close chat" className="rounded-full bg-white/10 px-3 py-2 text-sm font-black">》</button>
                    </header>
                    {activeWatchRoom.created_by === profile?.user_id && <div className="shrink-0 border-b border-white/10 bg-[#171c2b] p-3"><label htmlFor="watch-room-video" className="mb-1.5 block text-[9px] font-black uppercase tracking-wider text-violet-200">Host · Change video</label><div className="flex min-w-0 gap-2"><input id="watch-room-video" value={watchRoomVideoDraft} onChange={(event) => setWatchRoomVideoDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveWatchRoomVideo(); }} placeholder="Paste video URL…" className="min-h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-black/35 px-3 text-xs text-white outline-none placeholder:text-white/35 focus:border-violet-400"/><button type="button" onClick={() => void saveWatchRoomVideo()} disabled={watchRoomVideoSaving} className="shrink-0 rounded-lg bg-violet-600 px-3 text-[10px] font-black text-white disabled:opacity-50">{watchRoomVideoSaving ? "…" : "Load"}</button></div>{watchRoomVideoError && <p role="alert" className="mt-1 text-[10px] text-rose-300">{watchRoomVideoError}</p>}</div>}
                    <div ref={watchRoomScrollRef} className="az-watch-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3">
                      {watchRoomMessagesLoading && watchRoomMessages.length === 0 ? <p className="py-4 text-center text-xs text-white/45">Loading chat…</p> : watchRoomMessages.length === 0 ? <p className="py-4 text-center text-xs text-white/45">Say hi — you're first here.</p> : watchRoomMessages.map((message) => <div key={message.id} className="flex items-start gap-2"><div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#30364c] text-xs font-black">{message.avatar_url ? <img src={message.avatar_url} alt="" className="h-full w-full object-cover"/> : message.display_name.charAt(0).toUpperCase()}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-baseline gap-x-2"><span className="text-[11px] font-bold text-violet-200">{message.display_name}</span><time className="text-[9px] text-white/35">{new Date(message.created_at).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</time></div>{getStickerUrl(message.content) ? <img src={getStickerUrl(message.content) || ""} alt="Sticker" className="mt-1 max-h-40 max-w-full rounded-xl object-contain"/> : <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-white/90">{message.content}</p>}</div></div>)}
                    </div>
                    <div className="relative shrink-0 border-t border-white/10 bg-[#151a28] p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
                      <form onSubmit={sendWatchRoomMessage} className="flex items-end gap-2"><button type="button" title="Open GIF and sticker picker" onClick={() => setStickerPickerTarget((target) => target === "watch" ? null : "watch")} className="h-10 shrink-0 rounded-xl bg-white/10 px-3 text-lg">☻</button><textarea value={watchRoomDraft} onChange={(event) => setWatchRoomDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); if (watchRoomDraft.trim() && !watchRoomSending) event.currentTarget.form?.requestSubmit(); } }} maxLength={1000} rows={1} placeholder="Message the room…" className="max-h-24 min-h-10 min-w-0 flex-1 resize-none rounded-xl border border-white/10 bg-black/30 px-3 py-2.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-violet-400"/><button type="submit" disabled={!watchRoomDraft.trim() || watchRoomSending} className="h-10 shrink-0 rounded-xl bg-violet-600 px-4 text-[10px] font-black disabled:opacity-50">{watchRoomSending ? "…" : "Send"}</button></form>
                    </div>
                  </aside>
                </main>
              </div>
            ) : (
              <>
                <header className="flex shrink-0 items-center gap-3 border-b border-[#303449] bg-[#171a27] px-4 py-3 sm:px-6 sm:py-4"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#29243d] text-xl">📺</div><div className="min-w-0 flex-1"><h1 className="font-black tracking-wide text-white">LIVE STREAMING <span className="text-[#a78bfa]">/</span> WATCH STREAMS</h1><p className="text-[10px] text-[#a2a8c0] sm:text-xs">Create your room code or join a friend with their code or invite link.</p></div><button type="button" onClick={() => setThemeMenuOpen((open) => !open)} aria-label="Choose theme" className="rounded-xl border border-[#414760] bg-[#252a3d] px-3 py-2 text-sm text-white">🎨</button><button type="button" onClick={() => void loadWatchRooms()} aria-label="Refresh rooms" className="rounded-xl px-3 py-2 text-sm font-bold text-[#b9a8ff]">↻</button><button type="button" onClick={() => setWatchRoomModalOpen(true)} aria-label="Create watch room" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-violet-300/30 bg-violet-500/20 text-2xl text-white shadow-lg shadow-violet-950/30">📺</button></header>
                {watchRoomError && <p role="alert" className="shrink-0 border-b border-rose-400/20 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">{watchRoomError}</p>}
                {watchRoomNotice && <p className="shrink-0 border-b border-emerald-400/20 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-200">{watchRoomNotice}</p>}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-5">
                  <div className="mx-auto mb-4 w-full max-w-6xl rounded-2xl border border-[#34384d] bg-[#171a27] p-3 sm:p-4"><p className="mb-2 text-[10px] font-black uppercase tracking-[.2em] text-[#929ab8]">Join with a room code or invite link</p><form onSubmit={(event) => { event.preventDefault(); void enterWatchRoom(watchRoomJoinDraft); }} className="flex min-w-0 flex-col gap-2 sm:flex-row"><input value={watchRoomJoinDraft} onChange={(event) => setWatchRoomJoinDraft(event.target.value)} placeholder="Enter room code or paste invite link" className="min-w-0 flex-1 rounded-xl border border-[#414760] bg-[#22263a] px-3 py-3 text-sm text-white outline-none placeholder:text-[#8c94b0] focus:border-[#9d8cf0]"/><button type="submit" disabled={!watchRoomJoinDraft.trim() || watchRoomBusy} className="rounded-xl bg-[#8055d6] px-5 py-3 text-xs font-black text-white disabled:opacity-50">{watchRoomBusy ? "Entering…" : "ENTER ROOM"}</button></form></div>
                  <div className="mx-auto w-full max-w-6xl"><div className="mb-3 flex items-center justify-between"><div><h2 className="text-sm font-black text-white sm:text-base">Live rooms</h2><p className="text-[10px] text-[#929ab8]">{watchRooms.length} currently listed</p></div><button type="button" onClick={() => setWatchRoomModalOpen(true)} className="rounded-xl border border-violet-300/25 bg-violet-500/15 px-3 py-2 text-xs font-black text-violet-100">＋ Create room</button></div>
                    {watchRoomsLoading && watchRooms.length === 0 ? <p className="py-16 text-center text-sm text-[#929ab8]">Loading live rooms…</p> : watchRooms.length === 0 ? <div className="rounded-3xl border border-dashed border-[#414760] bg-[#171a27]/70 px-5 py-14 text-center"><span className="text-5xl">📺</span><h3 className="mt-4 text-lg font-black text-white">No live rooms yet</h3><p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-[#929ab8]">Invite your friends and start a watch party. Your room will appear here while someone is inside.</p><button type="button" onClick={() => setWatchRoomModalOpen(true)} className="mt-5 rounded-xl bg-[#8055d6] px-5 py-3 text-xs font-black text-white">CREATE THE FIRST ROOM</button></div> : <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{watchRooms.map((room) => <button key={room.id} type="button" onClick={() => void enterWatchRoom(room.id)} disabled={watchRoomBusy} className="group rounded-2xl border border-[#34384d] bg-[#171a27] p-4 text-left transition hover:border-violet-300/50 hover:bg-[#202438] disabled:opacity-60"><div className="flex items-start gap-3"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-2xl">📺</div><div className="min-w-0 flex-1"><h3 className="truncate font-black text-white">{room.name}</h3><p className="mt-1 truncate text-[10px] text-[#929ab8]">Hosted by {room.creator_display_name}</p></div><span className="rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black text-emerald-300">● LIVE</span></div><div className="mt-4 flex items-center justify-between border-t border-[#34384d] pt-3"><span className="text-xs text-[#aeb7d5]">👥 {room.member_count} {room.member_count === 1 ? "person" : "people"}</span><span className="text-xs font-black text-violet-200 group-hover:translate-x-0.5">JOIN ROOM →</span></div></button>)}</div>}
                  </div>
                </div>
                <div className="shrink-0 border-t border-[#303449] bg-[#171a27] px-4 py-2 text-center text-[9px] text-[#737c9a]">Only rooms with at least one person inside are listed.</div>
              </>
            )}
          </section>
        ) : null}
      </div>

      {stickerPickerTarget && <StickerPicker onClose={() => setStickerPickerTarget(null)} onSelect={(url) => void sendAnimeZoneSticker(url, stickerPickerTarget)} />}
      {dmCallOpen && dmCallTarget && <DMVoiceCall friendId={dmCallTarget.id} friendName={dmCallTarget.name} minimized={dmCallMinimized} onMinimize={() => setDmCallMinimized(true)} onReturn={() => setDmCallMinimized(false)} onLeave={() => void endDmVoiceCall()} />}

      {watchRoomModalOpen && <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm" onClick={() => setWatchRoomModalOpen(false)}>
        <section role="dialog" aria-modal="true" aria-labelledby="create-watch-room-title" className="w-full max-w-md rounded-3xl border border-violet-300/20 bg-[#171a27] p-5 text-white shadow-2xl sm:p-6" onClick={(event) => event.stopPropagation()}>
          <header className="flex items-start gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-2xl">📺</div><div className="min-w-0 flex-1"><h2 id="create-watch-room-title" className="text-lg font-black">Create a Watch Room</h2><p className="mt-1 text-xs leading-5 text-[#929ab8]">Choose a name and make your own room code.</p></div><button type="button" onClick={() => setWatchRoomModalOpen(false)} aria-label="Close" className="rounded-lg px-2 py-1 text-xl text-[#aeb7d5]">×</button></header>
          <form onSubmit={createWatchRoom} className="mt-5 space-y-4"><label className="block"><span className="mb-1.5 block text-[10px] font-black uppercase tracking-wider text-[#aeb7d5]">Room name</span><input required minLength={2} maxLength={40} value={watchRoomNameDraft} onChange={(event) => setWatchRoomNameDraft(event.target.value)} placeholder="e.g. Solo Leveling Night" className="w-full rounded-xl border border-[#414760] bg-[#22263a] px-3 py-3 text-sm text-white outline-none placeholder:text-[#8c94b0] focus:border-violet-300"/></label>
            <label className="block"><span className="mb-1.5 block text-[10px] font-black uppercase tracking-wider text-[#aeb7d5]">Your room code</span><input required minLength={4} maxLength={16} pattern="[A-Za-z0-9_-]{4,16}" value={watchRoomCodeDraft} onChange={(event) => setWatchRoomCodeDraft(event.target.value.toUpperCase())} placeholder="MYROOM24" className="w-full rounded-xl border border-[#414760] bg-[#22263a] px-3 py-3 text-sm uppercase tracking-widest text-white outline-none placeholder:text-[#8c94b0] focus:border-violet-300"/><p className="mt-1.5 text-[10px] text-[#737c9a]">4–16 letters, numbers, hyphens or underscores. Codes must be unique.</p></label>
            {watchRoomError && <p role="alert" className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-200">{watchRoomError}</p>}
            <button type="submit" disabled={watchRoomBusy || watchRoomNameDraft.trim().length < 2 || watchRoomCodeDraft.trim().length < 4} className="w-full rounded-xl bg-[#8055d6] px-5 py-3.5 text-xs font-black tracking-wider text-white disabled:opacity-50">{watchRoomBusy ? "CREATING…" : "CREATE & ENTER ROOM"}</button>
          </form>
        </section>
      </div>}

      {themeMenuOpen && (tab === "global" || tab === "watch" || tab === "chat") && <div className="fixed right-3 top-16 z-[95] max-h-[78dvh] w-[min(19rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-[#414760] bg-[#1b1f2e] p-3 text-white shadow-2xl">
        <div className="flex items-center justify-between px-2 pb-2"><p className="text-xs font-black uppercase tracking-wider text-[#aeb7d5]">Choose your theme</p><button type="button" onClick={() => setThemeMenuOpen(false)} className="rounded-lg px-2 py-1 text-white/70">✕</button></div>
        {ANIME_THEMES.map((item) => <button key={item.id} type="button" onClick={() => void savePersonalTheme(item.id)} disabled={themeSaving} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-[#30364c] ${theme === item.id ? "bg-[#30364c]" : ""}`}><span>{item.emoji}</span><span className="flex-1">{item.label}</span>{theme === item.id && <span>✓</span>}</button>)}
        
        
        {themeMessage && <p className="mt-2 rounded-lg bg-black/20 p-2 text-[11px] text-[#cbd5e1]">{themeMessage}</p>}
        <p className="mt-2 text-[10px] leading-4 text-[#929ab8]">Only your own display changes.</p>
      </div>}

      {tab === "leaderboard" && (isPreLaunch ? <div className="mx-auto flex min-h-[55dvh] max-w-3xl flex-col items-center justify-center px-5 text-center"><p className="text-[10px] font-black tracking-[.4em] text-sky-300/60">ANIZONI RANKINGS</p><h2 className="mt-4 text-3xl font-black text-white sm:text-5xl">The rankings awaken at midnight</h2><p className="mt-3 text-sm text-slate-400">Your place in the new era will be revealed when Update 2 begins.</p><div className="mt-7 rounded-2xl border border-sky-300/20 bg-[#0b1424] px-6 py-4"><p className="text-3xl font-black tabular-nums text-sky-100">{String(rolloutHours).padStart(2,"0")}:{String(rolloutMinutes).padStart(2,"0")}:{String(rolloutSeconds).padStart(2,"0")}</p><p className="mt-1 text-[9px] font-black tracking-[.25em] text-sky-300/50">UNTIL MIDNIGHT SAST</p></div></div> : profile?.user_id ? <LeaderboardComingSoon client={supabase} userId={profile.user_id} /> : null)}

      {activePeopleOpen && (
        <div className="fixed inset-0 z-[105] flex items-center justify-center bg-black/80 px-4 py-6 backdrop-blur-sm" onClick={() => setActivePeopleOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="active-people-title" className="max-h-[82dvh] w-full max-w-md overflow-hidden rounded-3xl border border-emerald-300/20 bg-[#101a22] text-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <header className="flex items-center justify-between border-b border-white/[.08] px-5 py-4"><div><p className="text-[9px] font-black tracking-[.3em] text-emerald-200/60">LIVE COMMUNITY</p><h2 id="active-people-title" className="mt-1 text-lg font-black">Active People <span className="text-emerald-300">({activePeople.length})</span></h2></div><button type="button" onClick={() => setActivePeopleOpen(false)} className="rounded-lg px-3 py-2 text-slate-400 hover:bg-white/10">✕</button></header>
            <div className="max-h-[65dvh] overflow-y-auto p-3">{activePeopleLoading ? <p className="py-12 text-center text-xs text-slate-400">Checking who's online…</p> : activePeople.length === 0 ? <p className="py-12 text-center text-xs text-slate-400">No members have been active in the last two minutes.</p> : <div className="space-y-1">{activePeople.map((person) => <div key={person.user_id} className="flex items-center gap-3 rounded-xl px-3 py-2.5"><div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-emerald-300/20 bg-[#253341] text-xs font-black">{person.avatar_url ? <img src={person.avatar_url} alt={`${person.username}'s avatar`} className="h-full w-full object-cover" /> : (person.display_name || person.username).charAt(0).toUpperCase()}<span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-[#101a22] bg-emerald-400" /></div><div className="min-w-0 flex-1"><p className="truncate text-xs font-black">{person.display_name || person.username}</p><p className="truncate text-[10px] text-slate-500">@{person.username}</p></div><span className="text-[9px] font-black text-emerald-300">ONLINE</span></div>)}</div>}</div>
            <footer className="border-t border-white/[.08] p-3"><button type="button" onClick={() => void loadActivePeople()} disabled={activePeopleLoading} className="w-full rounded-xl border border-emerald-300/20 bg-emerald-300/[.08] px-4 py-2.5 text-xs font-black text-emerald-100 disabled:opacity-50">{activePeopleLoading ? "Refreshing…" : "↻ Refresh active members"}</button><p className="mt-2 text-center text-[9px] text-slate-600">Active means seen in Anizoni within the last 2 minutes.</p></footer>
          </section>
        </div>
      )}

      {selectedGlobalMember && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm" onClick={() => setSelectedGlobalMember(null)}>
          <section role="dialog" aria-modal="true" className="w-full max-w-sm overflow-hidden rounded-3xl border border-[#414760] bg-[#1b1f2e] text-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="relative h-28 bg-gradient-to-r from-[#33345d] to-[#17445a]" style={{ backgroundImage: selectedGlobalMember.banner_url ? `url(${selectedGlobalMember.banner_url})` : undefined, backgroundSize: "cover", backgroundPosition: "center" }}>
              <button type="button" onClick={() => setSelectedGlobalMember(null)} className="absolute right-3 top-3 rounded-full bg-black/40 px-3 py-1 text-white">✕</button>
            </div>
            <div className="px-6 pb-6">
              <button type="button" onClick={() => selectedGlobalMember.avatar_url && setAvatarZoomUrl(selectedGlobalMember.avatar_url)} className="relative z-10 -mt-9 flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border-4 border-[#1b1f2e] bg-[#30364c] text-2xl font-black">{selectedGlobalMember.avatar_url ? <img src={selectedGlobalMember.avatar_url} alt="Zoom profile picture" className="h-full w-full object-cover" /> : (selectedGlobalMember.display_name || selectedGlobalMember.username).charAt(0).toUpperCase()}</button>
              <h2 className="mt-3 text-xl font-black">{selectedGlobalMember.display_name || selectedGlobalMember.username}</h2>
              <p className="text-sm text-[#aeb7d5]">@{selectedGlobalMember.username}</p>
              <div className="mt-4 rounded-2xl border border-sky-300/15 bg-[#111a2b] p-3">
                <p className="text-[9px] font-black tracking-[.22em] text-sky-200/70">LEADERBOARD RANKS</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {[{ label: "AZ COINS", rank: selectedGlobalMember.leaderboardRanks?.az }, { label: "EXP", rank: selectedGlobalMember.leaderboardRanks?.exp }, { label: "TIME", rank: selectedGlobalMember.leaderboardRanks?.time }].map((item) => { const suffix = item.rank === 1 ? "st" : item.rank === 2 ? "nd" : item.rank === 3 ? "rd" : "th"; return <div key={item.label} className="rounded-xl bg-white/[.04] px-2 py-2 text-center"><p className="text-[9px] font-black tracking-wider text-slate-400">{item.label}</p><p className="mt-1 text-sm font-black text-white">{item.rank ? `${item.rank}${suffix}` : "—"}</p></div>; })}
                </div>
                <p className="mt-2 text-[9px] text-slate-500">Only members who joined the rankings receive a position.</p>
              </div>
              <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#e0e3f0]">{selectedGlobalMember.bio || "No bio added yet."}</p>
              <p className="mt-3 text-xs text-[#929bb8]">{formatLastSeen(selectedGlobalMember.last_seen_at || null)}</p>
              {selectedGlobalMember.user_id !== profile?.user_id && (() => { const alreadyFriend = friends.some((friend) => friend.user_id === selectedGlobalMember.user_id); const requestPending = outgoingRequests.some((request) => request.recipient_id === selectedGlobalMember.user_id && request.status === "pending"); const incomingPending = incomingRequests.some((request) => request.sender_id === selectedGlobalMember.user_id && request.status === "pending"); return alreadyFriend ? <div className="mt-5 w-full rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-center text-sm font-black text-emerald-300">✓ Friends</div> : requestPending ? <div className="mt-5 w-full rounded-xl border border-sky-400/40 bg-sky-400/10 px-4 py-3 text-center text-sm font-black text-sky-200">✓ Request Sent</div> : incomingPending ? <button type="button" onClick={() => { const request = incomingRequests.find((item) => item.sender_id === selectedGlobalMember.user_id); if (request) void respondToFriendRequest(request.id, "accepted"); setSelectedGlobalMember(null); }} className="mt-5 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-black text-white">Accept Friend Request</button> : <button type="button" onClick={() => void sendFriendRequest(selectedGlobalMember.user_id)} disabled={friendActionLoading === selectedGlobalMember.user_id} className="mt-5 w-full rounded-xl bg-[#7564d8] px-4 py-3 text-sm font-black text-white disabled:opacity-50">{friendActionLoading === selectedGlobalMember.user_id ? "Sending…" : "＋ Add friend"}</button>; })()}
            </div>
          </section>
        </div>
      )}

      {friendRequestsOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 px-4 py-6 backdrop-blur-sm" onClick={() => setFriendRequestsOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="friend-requests-title" className="max-h-[82dvh] w-full max-w-md overflow-hidden rounded-3xl border border-[#414760] bg-[#171a27] text-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <header className="flex items-center justify-between border-b border-[#303449] px-5 py-4"><div><h2 id="friend-requests-title" className="text-xl font-black">Friend requests</h2><p className="mt-1 text-xs text-[#929bb8]">{incomingRequests.length} pending</p></div><button type="button" onClick={() => setFriendRequestsOpen(false)} aria-label="Close friend requests" className="rounded-xl bg-[#252a3d] px-3 py-2 text-white">✕</button></header>
            <div className="max-h-[65dvh] space-y-2 overflow-y-auto p-3">{incomingRequests.length === 0 ? <p className="px-5 py-10 text-center text-sm text-[#929bb8]">No pending friend requests.</p> : incomingRequests.map((request) => <div key={request.id} className="flex items-center gap-3 rounded-2xl border border-[#34394f] bg-[#202437] p-3"><span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#30364c] text-lg font-black text-[#c5b9ff]">{request.requester?.avatar_url ? <img src={request.requester.avatar_url} alt="" className="h-full w-full object-cover" /> : (request.requester?.display_name || request.requester?.username || "?").charAt(0).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate font-bold">{request.requester?.display_name || request.requester?.username || "Anizoni member"}</span><span className="block truncate text-xs text-[#929bb8]">@{request.requester?.username || "member"}</span></span><button type="button" onClick={() => void respondToFriendRequest(request.id, "accepted")} disabled={friendActionLoading === request.id} className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-black text-white disabled:opacity-50">Accept</button><button type="button" onClick={() => void respondToFriendRequest(request.id, "declined")} disabled={friendActionLoading === request.id} className="rounded-xl bg-rose-600/15 px-3 py-2 text-xs font-black text-rose-300 disabled:opacity-50">Decline</button></div>)}</div>
          </section>
        </div>
      )}

      {friendSearchOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4 py-6 backdrop-blur-sm" onClick={() => setFriendSearchOpen(false)}>
          <section role="dialog" aria-modal="true" aria-labelledby="friend-search-title" className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-[2rem] border border-[#c9c2f5] bg-[#ffffff] p-6 shadow-2xl shadow-purple-950/70" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-3"><div><h2 id="friend-search-title" className="text-2xl font-black">Find Friends</h2><p className="mt-1 text-sm text-[#6e6889]">Search by Anizoni username.</p></div><button type="button" onClick={() => setFriendSearchOpen(false)} className="rounded-xl bg-[#e4e1ff] px-3 py-2 font-bold text-[#41366f]" aria-label="Close">✕</button></div>
            <div className="mt-6">
              <input value={friendSearchTerm} onChange={(event) => setFriendSearchTerm(event.target.value)} maxLength={20} placeholder="Search username..." autoComplete="off" className="w-full rounded-xl border border-[#c9c2f5] bg-[#f5f4ff] px-4 py-4 text-sm text-[#30284e] placeholder:text-[#85809d] outline-none focus:border-[#c084fc]" />
              <p className="mt-2 text-xs text-[#85809d]">{friendSearchTerm.trim().length < 2 ? "Type at least 2 characters to find people." : friendSearchLoading ? "Searching..." : `${friendSearchResults.length} ${friendSearchResults.length === 1 ? "user" : "users"} found`}</p>
            </div>
            {friendError && <p role="alert" className="mt-4 break-words rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-200">{friendError}</p>}
            {friendNotice && <p className="mt-4 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{friendNotice}</p>}
            <div className="mt-5 space-y-3">{friendSearchResults.map((person) => <div key={person.user_id} className="flex items-center gap-3 rounded-2xl border border-[#d9d4ff] bg-[#f5f4ff] p-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#e4e1ff]">{person.avatar_url ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover" /> : <span>👤</span>}</div><div className="min-w-0 flex-1"><p className="truncate font-bold"><AdminName value={person.username} /></p><p className="truncate text-xs text-[#7561c8]">@{person.username}</p><p className="mt-1 line-clamp-2 text-xs text-[#77718f]">{person.bio || "Anizoni member"}</p></div><button type="button" onClick={() => void sendFriendRequest(person.user_id)} disabled={friendActionLoading === person.user_id} className="shrink-0 rounded-xl bg-[#8b5cf6] px-3 py-2 text-xs font-bold text-white disabled:opacity-50">{friendActionLoading === person.user_id ? "Sending..." : "Add Friend"}</button></div>)}
            {friendSearchResults.length === 0 && !friendSearchLoading && friendSearchTerm.trim().length >= 2 && !friendError && <p className="rounded-xl border border-dashed border-[#c9c2f5] p-6 text-center text-sm text-[#77718f]">No users found. Check the spelling and try again.</p>}</div>
            <p className="mt-5 text-xs leading-5 text-[#85809d]">Guest and registered accounts can appear in search. Guest accounts may lose access if their temporary browser session is cleared.</p>
          </section>
        </div>
      )}



      {avatarZoomUrl && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-5" onClick={() => setAvatarZoomUrl(null)}><button type="button" onClick={() => setAvatarZoomUrl(null)} className="absolute right-5 top-5 rounded-full bg-white/15 px-4 py-2 text-white" aria-label="Close enlarged picture">✕</button><img src={avatarZoomUrl} alt="Enlarged profile picture" className="max-h-[85dvh] max-w-[90vw] rounded-2xl object-contain shadow-2xl" onClick={(event) => event.stopPropagation()} /></div>}

      {profileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#17324d]/50 px-4 py-6 backdrop-blur-sm"
          onClick={() => {
            if (!savingProfile && uploadingImage === null) {
              setProfileMenuOpen(false);
              setEditingProfile(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-dialog-title"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[2rem] bg-[#ffffff] p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 id="profile-dialog-title" className="text-xl font-black">
                  Your Profile
                </h2>
                <p className="mt-1 text-sm text-[#6e6889]">
                  Manage your Anizoni identity.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen(false);
                  setEditingProfile(false);
                  setProfileError("");
                }}
                disabled={savingProfile || uploadingImage !== null}
                className="rounded-xl bg-[#f0f8fd] px-4 py-2 font-bold text-[#6b9dbd] disabled:opacity-50"
                aria-label="Close profile"
              >
                ✕
              </button>
            </div>

            {profileLoading ? (
              <p className="mt-6 text-sm text-[#6e6889]">
                Loading your profile...
              </p>
            ) : (
              <>
                <div className="mt-6 overflow-hidden rounded-2xl">
                  <div
                    className="relative h-32 bg-gradient-to-r from-[#8ed3ff] to-[#77c4f7] bg-cover bg-center"
                    style={{
                      backgroundImage: `url("${bannerPreview || profile?.banner_url || ""}")`,
                    }}
                  >
                    {!bannerPreview && !profile?.banner_url && (
                      <span className="absolute inset-0 flex items-center justify-center text-5xl text-white/60">
                        ✦
                      </span>
                    )}
                  </div>

                  <div className="relative z-10 -mt-10 px-4 pb-2">
                    <div className="relative flex h-20 w-20 items-center justify-center overflow-visible rounded-2xl border-4 border-white bg-[#e9e7ff] text-4xl shadow-md">
                      {avatarPreview || profile?.avatar_url ? (
                        <img
                          src={avatarPreview || profile?.avatar_url || ""}
                          alt="Profile picture preview"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <img src="/anizoni-logo.webp" alt="Anizoni" className="h-full w-full bg-white object-contain p-1" />
                      )}
                      {isShadowMonarch && <span title="Shadow Monarch" className="absolute -right-2 -top-3 z-20 flex h-8 w-8 items-center justify-center rounded-full border-2 border-amber-200 bg-gradient-to-br from-[#fbbf24] to-[#92400e] text-lg text-[#241504] shadow-[0_0_22px_7px_rgba(251,191,36,.65)]">♛</span>}
                    </div>
                  </div>
                </div>

                <h3 className="mt-4 text-xl font-black">
                  {profile?.display_name || username}
                </h3>
                <p className="text-sm text-[#78a0ba]">@{username}</p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {[{ label: "AZ COINS", rank: myLeaderboardRanks.az }, { label: "EXP", rank: myLeaderboardRanks.exp }, { label: "TIME", rank: myLeaderboardRanks.time }].map((item) => { const suffix = item.rank === 1 ? "st" : item.rank === 2 ? "nd" : item.rank === 3 ? "rd" : "th"; return <div key={item.label} className="rounded-xl border border-sky-200/10 bg-[#111a2b] px-2 py-2 text-center"><p className="text-[8px] font-black tracking-wider text-slate-400">{item.label}</p><p className="mt-1 text-sm font-black text-white">{item.rank ? `${item.rank}${suffix}` : "—"}</p></div>; })}
                </div>
                <div className="mt-5 rounded-2xl border border-amber-300/30 bg-gradient-to-br from-[#171b2b] via-[#20243a] to-[#30233c] p-4 text-white shadow-[0_12px_35px_rgba(15,23,42,.18)]">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[9px] font-black tracking-[.28em] text-amber-200/80">ANIZONI WALLET</p>
                      <p className="mt-1 text-2xl font-black tabular-nums">🪙 {azWalletLoading ? "…" : azBalance.toLocaleString()} <span className="text-xs tracking-wider text-amber-200">AZ</span></p>
                    </div>
                    <span className="rounded-xl border border-amber-200/20 bg-amber-200/10 px-3 py-2 text-[10px] font-black text-amber-100">+20 AZ / DAY</span>
                  </div>
                  <p className="mt-2 text-[10px] leading-4 text-slate-300">Earn +20 AZ for your first login each day and +5 AZ for each qualifying text message you send.</p>
                  {dailyAzNotice && <p className="mt-2 text-[10px] font-bold text-emerald-300">{dailyAzNotice}</p>}
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <p className="text-[9px] font-black tracking-[.18em] text-slate-400">RECENT WALLET ACTIVITY</p>
                    {azTransactions.length ? <div className="mt-2 space-y-2">{azTransactions.map((item) => <div key={item.id} className="flex items-center justify-between gap-3 text-[10px]"><span className="min-w-0 truncate text-slate-300">{item.description}</span><span className="shrink-0 font-black text-emerald-300">+{Number(item.amount).toLocaleString()} AZ</span></div>)}</div> : <p className="mt-2 text-[10px] text-slate-500">{azWalletLoading ? "Loading wallet activity…" : "Your AZ activity will appear here."}</p>}
                  </div>
                </div>
                {isShadowMonarch && <div className="mt-4 overflow-hidden rounded-2xl border border-amber-300/60 bg-gradient-to-r from-[#241804] via-[#78500b] to-[#241804] p-[1px] shadow-[0_0_30px_rgba(251,191,36,.35)]"><div className="rounded-2xl bg-[#07182c]/95 px-4 py-3 text-center"><p className="text-[9px] font-black tracking-[.42em] text-amber-200">ANIZONI · SUPREME TITLE</p><p className="mt-1 text-xl font-black tracking-[.12em] text-white drop-shadow-[0_0_12px_rgba(251,191,36,.75)]">♛ SHADOW MONARCH ♛</p><p className="mt-1 text-[9px] font-bold tracking-[.22em] text-amber-200/80">THE HIGHEST AZ RANK</p></div></div>}

                {editingProfile ? (
                  <>
                    <div className="mt-6 grid gap-3 sm:grid-cols-2">
                      <label className="cursor-pointer rounded-xl border-2 border-dashed border-[#c9c2f5] bg-[#f0efff] p-4 text-center hover:bg-[#f4f2ff]">
                        <span className="block text-2xl">📷</span>
                        <span className="mt-2 block text-sm font-bold">
                          {uploadingImage === "avatar"
                            ? "Uploading..."
                            : "Change picture"}
                        </span>
                        <span className="mt-1 block text-xs text-[#6e6889]">
                          PNG, JPG or WEBP · Max 3 MB
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={uploadingImage !== null}
                          onChange={(event) =>
                            void uploadProfileImage(event, "avatar")
                          }
                        />
                      </label>

                      <label className="cursor-pointer rounded-xl border-2 border-dashed border-[#c9c2f5] bg-[#f0efff] p-4 text-center hover:bg-[#f4f2ff]">
                        <span className="block text-2xl">🖼️</span>
                        <span className="mt-2 block text-sm font-bold">
                          {uploadingImage === "banner"
                            ? "Uploading..."
                            : "Change banner"}
                        </span>
                        <span className="mt-1 block text-xs text-[#6e6889]">
                          PNG, JPG or WEBP · Max 3 MB
                        </span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          disabled={uploadingImage !== null}
                          onChange={(event) =>
                            void uploadProfileImage(event, "banner")
                          }
                        />
                      </label>
                    </div>

                    <label className="mt-5 block text-sm font-bold">
                      Display name
                    </label>
                    <input
                      value={displayName}
                      onChange={(event) => setDisplayName(event.target.value)}
                      maxLength={30}
                      placeholder="Your display name"
                      className="mt-2 w-full rounded-xl border-2 border-[#d9d4ff] bg-[#f0efff] px-4 py-3 text-sm outline-none focus:border-[#c084fc]"
                    />
                    <p className="mt-1 text-right text-xs text-[#85809d]">
                      {displayName.length}/30
                    </p>

                    <label className="mt-4 block text-sm font-bold">
                      Username · Locked
                    </label>
                    <input
                      type="text"
                      value={`@${username}`}
                      readOnly
                      aria-label="Permanent username"
                      className="mt-2 w-full cursor-not-allowed rounded-xl border border-[#d9d4ff] bg-[#f0f7fb] px-4 py-3 text-sm font-semibold text-[#6e6889] outline-none"
                    />
                    <p className="mt-1 text-xs text-[#85809d]">
                      Your username is permanent and cannot be changed.
                    </p>

                    <label className="mt-4 block text-sm font-bold">Bio</label>
                    <textarea
                      value={bio}
                      onChange={(event) => setBio(event.target.value)}
                      maxLength={160}
                      rows={3}
                      placeholder="Tell everyone about yourself..."
                      className="mt-2 w-full resize-none rounded-xl border-2 border-[#d9d4ff] bg-[#f0efff] px-4 py-3 text-sm outline-none focus:border-[#c084fc]"
                    />
                    <p className="mt-1 text-right text-xs text-[#85809d]">
                      {bio.length}/160
                    </p>

                    {profileError && (
                      <p className="mt-4 break-words rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
                        {profileError}
                      </p>
                    )}

                    <div className="mt-5 flex gap-3">
                      <button
                        type="button"
                        onClick={() => void saveProfile()}
                        disabled={savingProfile || uploadingImage !== null}
                        className="flex-1 rounded-xl bg-[#8b5cf6] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
                      >
                        {savingProfile ? "Saving..." : "Save changes"}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingProfile(false);
                          setDisplayName(profile?.display_name || username);
                                    setBio(profile?.bio || "");
                          setProfileError("");
                        }}
                        disabled={savingProfile || uploadingImage !== null}
                        className="rounded-xl bg-[#f0f7fb] px-4 py-3 text-sm font-bold text-[#6e6889] disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-[#6e6889]">
                      {profile?.bio ||
                        "No bio yet. Tell the community about yourself!"}
                    </p>

                    <p className="mt-3 text-xs text-[#85809d]">
                      {formatLastSeen(profile?.last_seen_at ?? null)}
                    </p>

                    {profileError && (
                      <p className="mt-4 break-words rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
                        {profileError}
                      </p>
                    )}

                    {isGuestAccount && (
                      <div className="mt-6 rounded-2xl border border-fuchsia-400/30 bg-gradient-to-r from-[#26143c] to-[#13243a] p-5">
                        <p className="text-base font-black text-white">Save your Anizoni account</p>
                        <p className="mt-2 text-sm leading-6 text-[#686184]">Create a login with your email and password. Your current username and profile will be kept.</p>
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setEditingProfile(false);
                            setError("");
                            setNotice("");
                            setEmail("");
                            setPassword("");
                            setScreen("signup");
                          }}
                          className="mt-4 w-full rounded-xl bg-[#8b5cf6] px-5 py-3 font-bold text-white transition hover:bg-[#7c3aed]"
                        >
                          Sign Up & Save Account →
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setDisplayName(profile?.display_name || username);
                                setBio(profile?.bio || "");
                        setProfileError("");
                        setEditingProfile(true);
                      }}
                      className="mt-6 w-full rounded-xl bg-[#8b5cf6] px-5 py-3 font-bold text-white hover:bg-[#7c3aed]"
                    >
                      ✎ Edit profile
                    </button>
                  </>
                )}
              </>
            )}
            <div className="mt-6 rounded-2xl border border-[#d9d4ff] bg-[#f7f5ff] p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-black text-[#41366f]">🔔 Notifications</h3>
                  <p className="mt-1 text-xs leading-5 text-[#6e6889]">
                    Receive alerts for messages, mentions and Anizoni updates.
                  </p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black ${notificationEnabled ? "bg-emerald-100 text-emerald-700" : "bg-[#e9e7ff] text-[#6e6889]"}`}>
                  {notificationEnabled ? "ON" : "OFF"}
                </span>
              </div>
              {notificationSettingsError && <p role="alert" className="mt-3 text-xs text-red-600">{notificationSettingsError}</p>}
              <button
                type="button"
                onClick={() => void toggleProfileNotifications()}
                disabled={notificationSettingsLoading}
                className="mt-3 w-full rounded-xl bg-[#8b5cf6] px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
              >
                {notificationSettingsLoading ? "Updating…" : notificationEnabled ? "Turn notifications off" : "Enable notifications"}
              </button>
              <p className="mt-2 text-[10px] leading-4 text-[#85809d]">
                You can change this any time. Your browser may ask for notification permission.
              </p>
            </div>
          </section>
        </div>
      )}

      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#303449] bg-[#171a27]/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 text-white backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center justify-around gap-2">
          <button
            onClick={() => setTab("lobby")}
            className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition ${
              tab === "lobby"
                ? "bg-[#30334d] text-white"
                : "text-[#9ba2bc]"
            }`}
          >
            <span className="text-xl">🏠</span>
            Lobby
          </button>
          {!isPreLaunch && <button
            onClick={() => setTab("chat")}
            className={`relative flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition ${tab === "chat" ? "bg-[#30334d] text-white" : "text-[#9ba2bc]"}`}
          >
            <span className="relative text-xl">💬{unreadMessageCount > 0 && <span className="absolute -right-4 -top-3 min-w-5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black leading-4 text-white">{unreadMessageCount > 9 ? "9+" : unreadMessageCount}</span>}</span>
            Chat
          </button>}
          <button
            onClick={() => setTab("global")}
            className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition ${tab === "global" ? "bg-[#30334d] text-white" : "text-[#9ba2bc]"}`}
          >
            <span className="relative text-xl">🌐{unreadMentionCount > 0 && <span className="absolute -right-4 -top-3 min-w-5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-black leading-4 text-white">{unreadMentionCount}</span>}</span>
            Global
          </button>
          {!isPreLaunch && <button
            onClick={() => setTab("watch")}
            className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition ${tab === "watch" ? "bg-[#30334d] text-white" : "text-[#9ba2bc]"}`}
          >
            <span className="text-xl">▶️</span>
            Watch
          </button>}
          <button
            onClick={() => setTab("leaderboard")}
            className={`flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-[11px] font-bold transition ${tab === "leaderboard" ? "bg-[#30334d] text-white" : "text-[#9ba2bc]"}`}
          >
            <span className="text-xl">🏆</span>
            Leaderboard
          </button>
        </div>
      </nav>
    </main>
  );
}
