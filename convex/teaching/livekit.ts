// The media server (LiveKit: LiveKit Cloud or self-hosted). Only server code
// holds the API secret. Tokens are plain JWTs and the admin API is JSON over
// HTTPS, so no SDK is needed.
import { SignJWT } from "jose";
import { fail } from "./errors";

type Server = { url: string; key: string; secret: string };

export function livekitServer(): Server | null {
  const { LIVEKIT_URL: url, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env;
  return url && key && secret ? { url: url.replace(/\/+$/, ""), key, secret } : null;
}

type VideoGrant = {
  room?: string;
  roomJoin?: boolean;
  roomCreate?: boolean;
  roomAdmin?: boolean;
  canPublish?: boolean;
  canPublishSources?: ("camera" | "microphone" | "screen_share" | "screen_share_audio")[];
  canPublishData?: boolean;
  canSubscribe?: boolean;
  canUpdateOwnMetadata?: boolean;
};

async function sign(
  server: Server,
  video: VideoGrant,
  who: { identity: string; name?: string; attributes?: Record<string, string> },
  ttlSeconds: number,
) {
  const now = Math.floor(Date.now() / 1000);
  return await new SignJWT({ video, name: who.name, attributes: who.attributes })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(server.key)
    .setSubject(who.identity)
    .setNotBefore(now - 10)
    .setExpirationTime(now + ttlSeconds)
    .sign(new TextEncoder().encode(server.secret));
}

/** Only has to last until the browser has connected. */
const JOIN_TTL_SECONDS = 120;

export function joinToken(
  server: Server,
  args: { room: string; identity: string; name: string; role: "host" | "learner"; camera: boolean },
) {
  const host = args.role === "host";
  return sign(
    server,
    {
      room: args.room,
      roomJoin: true,
      canSubscribe: true,
      canPublish: true,
      canPublishSources: [
        "microphone",
        ...(host || args.camera ? (["camera"] as const) : []),
        ...(host ? (["screen_share", "screen_share_audio"] as const) : []),
      ],
      canPublishData: false,
      canUpdateOwnMetadata: false,
    },
    { identity: args.identity, name: args.name, attributes: { role: args.role } },
    JOIN_TTL_SECONDS,
  );
}

/** Returns null when the room or participant is already gone. */
async function call<T>(server: Server, method: string, grant: VideoGrant, body: object): Promise<T | null> {
  const token = await sign(server, grant, { identity: "xamsadine-server" }, 60);
  let res: Response;
  try {
    res = await fetch(`${server.url.replace(/^ws/, "http")}/twirp/livekit.RoomService/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error(`[calls] ${method} could not reach the media server`, error);
    fail("calls_unavailable");
  }
  if (res.status === 404) return null;
  if (!res.ok) {
    console.error(`[calls] ${method} failed with status ${res.status}`);
    fail("calls_unavailable");
  }
  return (await res.json()) as T;
}

export const createRoom = (server: Server, room: string, maxParticipants: number) =>
  call(server, "CreateRoom", { roomCreate: true }, {
    name: room,
    max_participants: maxParticipants,
    empty_timeout: 10 * 60,
    departure_timeout: 5 * 60,
  });

export const deleteRoom = (server: Server, room: string) =>
  call(server, "DeleteRoom", { roomCreate: true }, { room });

type Participant = { identity: string; tracks?: { sid: string; type?: string; source?: string; muted?: boolean }[] };

export async function listParticipants(server: Server, room: string): Promise<Participant[]> {
  const res = await call<{ participants?: Participant[] }>(server, "ListParticipants", { roomAdmin: true, room }, { room });
  return res?.participants ?? [];
}

export const removeParticipant = (server: Server, room: string, identity: string) =>
  call(server, "RemoveParticipant", { roomAdmin: true, room }, { room, identity });

export async function muteMicrophone(server: Server, room: string, identity: string) {
  const participant = (await listParticipants(server, room)).find((p) => p.identity === identity);
  for (const track of participant?.tracks ?? []) {
    if (track.source !== "MICROPHONE" || track.muted) continue;
    await call(server, "MutePublishedTrack", { roomAdmin: true, room }, { room, identity, track_sid: track.sid, muted: true });
  }
}
