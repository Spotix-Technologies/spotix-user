/**
 * GET /api/v1/discover?state=Lagos&genre=Music
 * Returns active, future discover events for a given Nigerian state.
 * `state` is optional — without it, upcoming events from every state are
 * returned (soonest first), which is what the Discover page shows on open.
 * Paginated: `limit` (default/max 20) and `cursor` (the `nextCursor` of the
 * previous page). Response: { events, nextCursor, hasMore }.
 * Rate limited: 30 requests / minute per IP.
 */
import { type NextRequest, NextResponse } from "next/server"
import { FieldPath } from "firebase-admin/firestore"
import { adminDb } from "@/app/lib/firebase-admin"
import { getOrSetSingleFlight } from "@/app/lib/redis"
import { NIGERIAN_STATES } from "@/app/lib/geo-client"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// ── In-process rate limiter ───────────────────────────────────────────────────
const rl = new Map<string, { count: number; resetAt: number }>()
const RL_MAX = 30
const RL_WINDOW = 60_000

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const entry = rl.get(ip)
  if (!entry || now > entry.resetAt) {
    rl.set(ip, { count: 1, resetAt: now + RL_WINDOW })
    return true
  }
  if (entry.count >= RL_MAX) return false
  entry.count++
  return true
}

function getIP(req: NextRequest): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  )
}

const PAGE_SIZE = 20
const PAGE_CACHE_SECONDS = 120

type DiscoverDoc = FirebaseFirestore.QueryDocumentSnapshot

function serialize(doc: DiscoverDoc) {
  const d = doc.data()
  return {
    id: doc.id,
    state: d.state,
    eventName: d.eventName,
    description: d.description,
    host: d.host,
    location: d.location,
    genre: d.genre,
    eventStart: d.eventStart,
    eventEnd: d.eventEnd || null,
    ticketPolicy: d.ticketPolicy,
    ticketTiers: d.ticketPolicy === "listed" ? (d.ticketTiers || []) : null,
    isSpotixEvent: d.isSpotixEvent,
    spotixEventId: d.isSpotixEvent ? d.spotixEventId : null,
    ticketLink: !d.isSpotixEvent ? d.ticketLink : null,
    imageUrl: d.imageUrl,
    postedBy: d.postedBy,
    createdAt: d.createdAt,
  }
}

type DiscoverEvent = ReturnType<typeof serialize>

// Cursor = "<eventStart>|<docId>" of the last event returned. Ordering is
// (eventStart, docId) — the same as Firestore's (eventStart, __name__) index
// order — so it is stable across the per-state subcollections.
const encodeCursor = (e: DiscoverEvent) => `${e.eventStart}|${e.id}`
function parseCursor(raw: string | null | undefined): { start: string; id: string } | null {
  if (!raw) return null
  const i = raw.lastIndexOf("|")
  if (i <= 0 || i === raw.length - 1) return null
  return { start: raw.slice(0, i), id: raw.slice(i + 1) }
}

const compare = (a: DiscoverEvent, b: DiscoverEvent) =>
  String(a.eventStart).localeCompare(String(b.eventStart)) || a.id.localeCompare(b.id)

function stateQuery(
  state: string,
  limit: number,
  cursor: { start: string; id: string } | null,
  genre?: string
) {
  let base = adminDb
    .collection("discover")
    .doc(state)
    .collection("events")
    .where("status", "==", "active")
  // Genre is filtered in the query so only matching docs are read. Needs the
  // composite index (status, genre, eventStart) — see firestore.indexes.json.
  if (genre) base = base.where("genre", "==", genre)
  let q = base
    .where("eventStart", ">", new Date().toISOString()) // future events only
    .orderBy("eventStart", "asc")
    .orderBy(FieldPath.documentId(), "asc") // implicit in the index; explicit so startAfter can use it
  if (cursor) q = q.startAfter(cursor.start, cursor.id)
  return q.limit(limit)
}

/**
 * One page of upcoming events after `cursor`, optionally for a single genre.
 * All-states fans out one capped query per state (same index as the single-state
 * path) and merges. A collection-group query is deliberately avoided: the
 * top-level `events` collection shares the "events" id and would leak in.
 * `hasMore` is conservative: true whenever the page came back full.
 */
async function loadPage(
  state: string | undefined,
  cursor: { start: string; id: string } | null,
  genre?: string
): Promise<{ events: DiscoverEvent[]; hasMore: boolean }> {
  if (state) {
    const snap = await stateQuery(state, PAGE_SIZE, cursor, genre).get()
    return { events: snap.docs.map(serialize), hasMore: snap.size >= PAGE_SIZE }
  }

  const perState = await Promise.all(
    NIGERIAN_STATES.map((st) =>
      stateQuery(st, PAGE_SIZE, cursor, genre)
        .get()
        .then((snap) => snap.docs.map(serialize))
        .catch((err) => {
          console.error(`[/api/v1/discover] ${st} failed:`, err)
          return [] as DiscoverEvent[]
        })
    )
  )
  const merged = perState.flat().sort(compare)
  return { events: merged.slice(0, PAGE_SIZE), hasMore: merged.length >= PAGE_SIZE }
}

/** Page loader; all-states pages are cached so a burst of scrollers shares one fan-out. */
async function getPage(state: string | undefined, cursorRaw: string | null, genre?: string) {
  const cursor = parseCursor(cursorRaw)
  if (state) return loadPage(state, cursor, genre)
  const cached = await getOrSetSingleFlight<{ events: DiscoverEvent[]; hasMore: boolean }>(
    `discover:all:${genre ?? "any"}:${cursorRaw ?? "first"}`,
    PAGE_CACHE_SECONDS,
    () => loadPage(undefined, cursor, genre)
  )
  return cached ?? loadPage(undefined, cursor, genre)
}

export async function GET(request: NextRequest) {
  const ip = getIP(request)
  if (!checkRateLimit(ip)) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment before trying again." },
      { status: 429, headers: { "Retry-After": "60" } }
    )
  }

  try {
    const { searchParams } = new URL(request.url)
    const state = searchParams.get("state")?.trim() || undefined
    const genreParam = searchParams.get("genre")?.trim()
    const genre = genreParam && genreParam !== "All" ? genreParam : undefined
    const cursorRaw = searchParams.get("cursor")?.trim() || null

    const page = await getPage(state, cursorRaw, genre)
    // A cached page may be slightly stale — drop anything that has started since.
    const now = new Date().toISOString()
    const events = page.events.filter((e) => String(e.eventStart) > now)
    // Cursor follows the last event of the raw page (not the filtered list) so paging never repeats or skips.
    const last = page.events[page.events.length - 1]
    const nextCursor = page.hasMore && last ? encodeCursor(last) : null

    return NextResponse.json(
      { success: true, events, total: events.length, nextCursor, hasMore: nextCursor !== null },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      }
    )
  } catch (error) {
    console.error("[/api/v1/discover] Error:", error)
    return NextResponse.json({ error: "Failed to fetch discover events" }, { status: 500 })
  }
}
