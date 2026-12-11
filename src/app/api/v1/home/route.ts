import { NextResponse } from "next/server"
import { adminDb } from "@/app/lib/firebase-admin"

export const revalidate = 60

interface HomeEvent {
  eventId: string
  eventName: string
  venue: string
  eventType: string
  eventStartDate: string
  eventStart?: string
  freeOrPaid: boolean
  eventImage: string
}

interface EventCollection {
  collectionId: string
  collectionName: string
  creatorId: string
  eventImage: string
}

interface CategorizedEvents {
  today: HomeEvent[]
  upcoming: HomeEvent[]
  past: HomeEvent[]
}

function getTodayDateString(): string {
  return new Date().toISOString().split("T")[0]
}

function categorizeEvents(events: HomeEvent[]): CategorizedEvents {
  const now = new Date()
  const todayStr = getTodayDateString()

  const today: HomeEvent[] = []
  const upcoming: HomeEvent[] = []
  const past: HomeEvent[] = []

  for (const event of events) {
    if (!event.eventStartDate) continue

    const eventDate = new Date(event.eventStartDate)
    const eventDateStr = eventDate.toISOString().split("T")[0]

    if (eventDateStr === todayStr) {
      today.push(event)
    } else if (eventDate >= now) {
      upcoming.push(event)
    } else {
      past.push(event)
    }
  }

  today.sort((a, b) => new Date(a.eventStartDate).getTime() - new Date(b.eventStartDate).getTime())
  upcoming.sort((a, b) => new Date(a.eventStartDate).getTime() - new Date(b.eventStartDate).getTime())
  past.sort((a, b) => new Date(b.eventStartDate).getTime() - new Date(a.eventStartDate).getTime())

  return { today, upcoming, past }
}

const UPCOMING_LIMIT = 15
const TODAY_LIMIT = 15
const PAST_LIMIT = 15
// Over-fetch so docs dropped by the visibility rules below (groups, inactive,
// cancelled, suspended) can't leave us short of UPCOMING_LIMIT.
const FUTURE_FETCH = 60
const PAST_FETCH = 30

const EVENT_FIELDS = [
  "eventName",
  "eventVenue",
  "eventType",
  "eventDate",
  "eventStart",
  "isFree",
  "eventImage",
  "status",
  "suspended",
  "eventGroup",
] as const

function toHomeEvents(snapshot: FirebaseFirestore.QuerySnapshot): HomeEvent[] {
  const events: HomeEvent[] = []

  snapshot.forEach((doc) => {
    const data = doc.data()

    if (data.eventGroup === true) return

    const status = data.status ?? "active"
    if (status === "inactive" || status === "cancelled") return

    if (data.suspended === true) return

    events.push({
      eventId: doc.id,
      eventName: data.eventName ?? "",
      venue: data.eventVenue ?? "",
      eventType: data.eventType ?? "",
      eventStartDate: data.eventDate ?? "",
      eventStart: data.eventStart ?? "",
      freeOrPaid: data.isFree === false,
      eventImage: data.eventImage ?? "",
    })
  })

  return events
}

export async function GET() {
  try {
    const todayStr = getTodayDateString()

    // Query by date instead of grabbing an arbitrary slice of the collection.
    // Previously a single unordered `.limit(15)` was split into today/upcoming/past
    // afterwards, so upcoming events were usually crowded out by older ones.
    // Same assumption as /api/v1/home/calendar: `eventDate` sorts lexicographically
    // ("YYYY-MM-DD", or an ISO timestamp). Single-field range + orderBy needs no
    // composite index.
    const [futureSnapshot, pastSnapshot] = await Promise.all([
      adminDb
        .collection("events")
        .where("eventDate", ">=", todayStr)
        .orderBy("eventDate", "asc")
        .select(...EVENT_FIELDS)
        .limit(FUTURE_FETCH)
        .get(),
      adminDb
        .collection("events")
        .where("eventDate", "<", todayStr)
        .orderBy("eventDate", "desc")
        .select(...EVENT_FIELDS)
        .limit(PAST_FETCH)
        .get(),
    ])

    const events: HomeEvent[] = [...toHomeEvents(futureSnapshot), ...toHomeEvents(pastSnapshot)]

    // console.log(`[home] Events after filtering: ${events.length}`)

    const categorized = categorizeEvents(events)
    categorized.today = categorized.today.slice(0, TODAY_LIMIT)
    // The first 15 upcoming events, soonest first.
    categorized.upcoming = categorized.upcoming.slice(0, UPCOMING_LIMIT)
    categorized.past = categorized.past.slice(0, PAST_LIMIT)

    // console.log(`[home] today: ${categorized.today.length} | upcoming: ${categorized.upcoming.length} | past: ${categorized.past.length}`)

    // Only fetch the fields we need from collections
    const collectionsSnapshot = await adminDb
      .collection("EventCollections")
      .select("collectionName", "creatorId", "eventImage", "status", "suspended")
      .limit(15)
      .get()

    // console.log(`[home] EventCollections docs scanned: ${collectionsSnapshot.size}`)

    const collections: EventCollection[] = []

    collectionsSnapshot.forEach((doc) => {
      const data = doc.data()

      if (data.suspended === true) return
      if (data.status === "inactive") return

      collections.push({
        collectionId: doc.id,
        collectionName: data.collectionName ?? "",
        creatorId: data.creatorId ?? "",
        eventImage: data.eventImage ?? "",
      })
    })

    // console.log(`[home] Collections after filtering: ${collections.length}`)

    return NextResponse.json(
      {
        success: true,
        data: {
          events: categorized,
          collections,
        },
        _dev: "spotix-user-v1",
      },
      {
        headers: {
          "Cache-Control": "s-maxage=60, stale-while-revalidate=300",
        },
      }
    )
  } catch (error) {
    console.error("[/api/v1/home] Error:", error)
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch home data",
        _dev: "spotix-user-v1",
      },
      { status: 500 }
    )
  }
}