"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import Image from "next/image"
import { MapPin, Music, Calendar, ChevronDown } from "lucide-react"
import UserHeader from "@/components/UserHeader"
import Footer from "@/components/footer"
import { NIGERIAN_STATES } from "@/app/lib/geo-client"

const GENRES = ["All","Music","Arts & Culture","Technology","Food & Drinks","Sports","Business","Fashion","Comedy","Education","Religious","Social","Other"]

interface TicketTier {
  label: string
  price: string
}

interface DiscoverEvent {
  id: string; state: string; eventName: string; description: string
  host: string; location: string; genre: string; eventStart: string
  eventEnd: string | null; ticketPolicy: string; ticketTiers: TicketTier[] | null
  isSpotixEvent: boolean
  spotixEventId: string | null; ticketLink: string | null
  imageUrl: string; postedBy: string
}

// Lowest price among ticket tiers (for the "From ₦X" summary on the card)
function lowestTierPrice(tiers: TicketTier[] | null): number | null {
  if (!tiers || tiers.length === 0) return null
  const prices = tiers
    .map(t => Number(t.price))
    .filter(p => !Number.isNaN(p) && p >= 0)
  if (prices.length === 0) return null
  return Math.min(...prices)
}

// ── Event card ────────────────────────────────────────────────────────────────
function DiscoverCard({ event, onClick }: { event: DiscoverEvent; onClick: () => void }) {
  const start = new Date(event.eventStart)
  const isSpotix = event.isSpotixEvent

  return (
    <div onClick={onClick}
      className="group bg-white rounded-2xl border border-gray-200 overflow-hidden hover:border-[#6b2fa5]/40 hover:shadow-xl transition-all duration-300 cursor-pointer">
      <div className="relative h-44 overflow-hidden bg-gray-100">
        <img src={event.imageUrl || "/spotix-placeholder.png"} alt={event.eventName}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent" />

        {/* Genre */}
        <span className="absolute top-3 left-3 px-2.5 py-1 text-xs font-semibold bg-black/50 text-white rounded-full backdrop-blur-sm">
          {event.genre || "Event"}
        </span>

        {/* Spotix / External badge */}
        <span className={`absolute top-3 right-3 px-2.5 py-1 text-xs font-bold rounded-full ${isSpotix ? "bg-[#6b2fa5] text-white" : "bg-white/90 text-gray-700"}`}>
          {isSpotix ? "On Spotix" : "External"}
        </span>

        {/* Date chip */}
        <div className="absolute bottom-3 right-3 bg-white rounded-xl shadow p-1.5 text-center min-w-[48px]">
          <p className="text-[10px] font-semibold uppercase" style={{ color: "#6b2fa5" }}>
            {start.toLocaleDateString("en-NG", { month: "short" })}
          </p>
          <p className="text-xl font-bold text-gray-900 leading-none">{start.getDate()}</p>
        </div>
      </div>

      <div className="p-4 space-y-1.5">
        <h3 className="font-bold text-gray-900 line-clamp-1 group-hover:text-[#6b2fa5] transition-colors">{event.eventName}</h3>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <MapPin className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{event.location || event.state}</span>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-gray-500">
          <Calendar className="w-3.5 h-3.5 shrink-0" />
          <span>{start.toLocaleDateString("en-NG", { weekday:"short", day:"numeric", month:"short", year:"numeric" })}</span>
        </div>
        <div className="flex items-center justify-between pt-1 gap-2">
          {event.ticketPolicy === "free" ? (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Free</span>
          ) : event.ticketPolicy === "listed" && event.ticketTiers && event.ticketTiers.length > 0 ? (
            (() => {
              const lowest = lowestTierPrice(event.ticketTiers)
              const singleTier = event.ticketTiers.length === 1
              return (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[#6b2fa5]/10 text-[#6b2fa5]" title={event.ticketTiers.map(t => `${t.label || "Ticket"}: ₦${Number(t.price || 0).toLocaleString("en-NG")}`).join(", ")}>
                  {lowest !== null
                    ? `${singleTier ? "" : "From "}₦${lowest.toLocaleString("en-NG")}${!singleTier ? "" : event.ticketTiers[0].label ? ` · ${event.ticketTiers[0].label}` : ""}`
                    : "Paid"}
                </span>
              )
            })()
          ) : (
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
              {event.ticketPolicy === "tbd" ? "Pricing TBD" : "Paid"}
            </span>
          )}
          {event.host && <span className="text-xs text-gray-400 truncate max-w-[100px]">by {event.host}</span>}
        </div>
      </div>
    </div>
  )
}

// ── Skeleton ──────────────────────────────────────────────────────────────────
function CardSkeleton() {
  return (
    <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden animate-pulse">
      <div className="h-44 bg-gray-200" />
      <div className="p-4 space-y-2">
        <div className="h-4 bg-gray-200 rounded w-3/4" />
        <div className="h-3 bg-gray-200 rounded w-1/2" />
        <div className="h-3 bg-gray-200 rounded w-2/3" />
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────
export default function DiscoverPageClient() {
  const router = useRouter()

  // Empty string = all states. No auto geo-tagging: the page opens with every
  // upcoming event and the visitor narrows it down by state if they want to.
  const [selectedState, setSelectedState] = useState<string>("")
  const [selectedGenre, setSelectedGenre] = useState<string>("All")
  const [events, setEvents] = useState<DiscoverEvent[]>([])
  const [loading, setLoading] = useState(true)          // first page of a (re)filtered list
  const [loadingMore, setLoadingMore] = useState(false) // subsequent pages
  const [error, setError] = useState<string | null>(null)
  const [hasMore, setHasMore] = useState(false)

  const cursorRef = useRef<string | null>(null)
  const busyRef = useRef(false)
  const abortRef = useRef<AbortController | null>(null)
  const sentinelRef = useRef<HTMLDivElement>(null)

  // ── Fetch a page (20 at a time) ──────────────────────────────────────────
  const fetchPage = useCallback(async (state: string, genre: string, reset: boolean) => {
    if (busyRef.current && !reset) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    busyRef.current = true

    if (reset) { setLoading(true); setHasMore(false); cursorRef.current = null }
    else setLoadingMore(true)
    setError(null)

    try {
      const params = new URLSearchParams()
      if (state) params.set("state", state)
      if (genre && genre !== "All") params.set("genre", genre)
      if (!reset && cursorRef.current) params.set("cursor", cursorRef.current)
      const res = await fetch(`/api/v1/discover?${params}`, { signal: controller.signal })
      if (res.status === 429) { setError("Too many requests. Please wait a moment."); setHasMore(false); return }
      const json = await res.json()
      if (!res.ok) throw new Error(json.error)

      const incoming: DiscoverEvent[] = json.events || []
      setEvents(prev => {
        if (reset) return incoming
        const seen = new Set(prev.map(e => `${e.state}-${e.id}`))
        return [...prev, ...incoming.filter(e => !seen.has(`${e.state}-${e.id}`))]
      })
      cursorRef.current = json.nextCursor ?? null
      setHasMore(Boolean(json.hasMore && json.nextCursor))
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return
      setError(e instanceof Error ? e.message : "Failed to load events")
      setHasMore(false)
    } finally {
      if (abortRef.current === controller) {
        busyRef.current = false
        setLoading(false)
        setLoadingMore(false)
      }
    }
  }, [])

  // First page on mount (all states) and again whenever a filter changes.
  useEffect(() => {
    fetchPage(selectedState, selectedGenre, true)
    return () => abortRef.current?.abort()
  }, [selectedState, selectedGenre, fetchPage])

  // Infinite scroll: when the sentinel nears the viewport, fetch the next 20.
  useEffect(() => {
    const el = sentinelRef.current
    if (!el || !hasMore) return
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) fetchPage(selectedState, selectedGenre, false) },
      { rootMargin: "400px 0px" }
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, events.length, selectedState, selectedGenre, fetchPage])

  const handleEventClick = (event: DiscoverEvent) => {
    if (event.isSpotixEvent && event.spotixEventId) {
      router.push(`/event/${event.spotixEventId}`)
    } else {
      router.push(`/discover/${encodeURIComponent(event.state)}/${event.id}`)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-gray-50">
      <UserHeader />

      {/* Hero */}
      <div className="relative h-56 md:h-72 overflow-hidden">
        <Image src="/discover.png" alt="Event Discovery in Nigeria" fill className="object-cover" priority
          onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none" }} />
        <div className="absolute inset-0 bg-gradient-to-b from-[#6b2fa5]/80 to-[#1a0840]/90 flex flex-col items-center justify-center text-center px-4">
          <h1 className="text-3xl md:text-5xl font-extrabold text-white tracking-tight drop-shadow-lg">
            Event Discovery
          </h1>
          <p className="text-white/80 text-lg md:text-xl font-medium mt-2">in Nigeria</p>
          {selectedState && (
            <div className="mt-4 flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full px-4 py-1.5">
              <MapPin className="w-4 h-4 text-white" />
              <span className="text-white text-sm font-semibold">{selectedState}</span>
            </div>
          )}
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          {/* State */}
          <div className="relative flex-1 sm:max-w-xs">
            <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <select value={selectedState} onChange={e => setSelectedState(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 text-sm text-gray-900 bg-white border border-gray-200 rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-[#6b2fa5]/30 focus:border-[#6b2fa5] font-medium">
              <option value="">All States</option>
              {NIGERIAN_STATES.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          </div>

          {/* Genre */}
          <div className="relative flex-1 sm:max-w-xs">
            <Music className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <select value={selectedGenre} onChange={e => setSelectedGenre(e.target.value)}
              className="w-full pl-9 pr-8 py-2.5 text-sm text-gray-900 bg-white border border-gray-200 rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-[#6b2fa5]/30 focus:border-[#6b2fa5] font-medium">
              {GENRES.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
            <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />
          </div>
        </div>

        {/* Events grid */}
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-gray-900 text-lg">
            {selectedState
              ? <>Events in <span style={{ color: "#6b2fa5" }}>{selectedState}</span></>
              : <>All <span style={{ color: "#6b2fa5" }}>upcoming events</span></>}
            {selectedGenre !== "All" && <span className="text-gray-500 font-normal text-base"> · {selectedGenre}</span>}
          </h2>
          {!loading && <span className="text-sm text-gray-500">{events.length}{hasMore ? "+" : ""} event{events.length !== 1 ? "s" : ""}</span>}
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-6">
          {loading
            ? Array.from({ length: 8 }).map((_, i) => <CardSkeleton key={i} />)
            : events.length > 0
              ? events.map(e => <DiscoverCard key={`${e.state}-${e.id}`} event={e} onClick={() => handleEventClick(e)} />)
              : (
                <div className="col-span-full text-center py-16 bg-white rounded-2xl border-2 border-dashed border-gray-200">
                  <Calendar className="w-8 h-8 mx-auto mb-3 text-gray-300" />
                  <p className="text-gray-500 text-sm">
                    No upcoming events found{selectedState ? ` in ${selectedState}` : ""}{selectedGenre !== "All" ? ` for ${selectedGenre}` : ""}.
                  </p>
                </div>
              )
          }
          {loadingMore && Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={`more-${i}`} />)}
        </div>

        {/* Sentinel for infinite scroll */}
        <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      </main>

      <Footer />
    </div>
  )
}