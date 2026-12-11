"use client"

import React, { useCallback, useEffect, useRef } from "react"
import Link from "next/link"
import { Calendar, ChevronLeft, ChevronRight, Clock, MapPin } from "lucide-react"
import { UPCOMING_AUTOPLAY_MS, UPCOMING_LIMIT } from "../constants"
import { eventHref, formatEventDate, optimizeImage } from "../lib/format"
import type { HomeEvent } from "../types"

interface UpcomingCarouselProps {
  title?: string
  events: HomeEvent[]
  loading: boolean
  emptyText?: string
}

const CARD = "w-[78%] max-w-[18rem] shrink-0 snap-start sm:w-72"

function CardSkeleton() {
  return (
    <div className={`${CARD} animate-pulse`}>
      <div className="aspect-[4/3] rounded-2xl bg-gray-200" />
      <div className="mt-3 space-y-2">
        <div className="h-4 w-3/4 rounded bg-gray-200" />
        <div className="h-4 w-1/2 rounded bg-gray-200" />
      </div>
    </div>
  )
}

function UpcomingCard({ event }: { event: HomeEvent }) {
  const [failed, setFailed] = React.useState(false)
  const isFree = !event.freeOrPaid

  return (
    <Link
      href={eventHref(event.eventId)}
      prefetch={false}
      draggable={false}
      data-slide
      className={`${CARD} group flex flex-col overflow-hidden rounded-3xl border border-gray-200 bg-white transition hover:border-gray-300 hover:shadow-md`}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-gray-100">
        {!failed ? (
          <img
            src={optimizeImage(event.eventImage, 640, 480)}
            alt=""
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-xs text-gray-400">No image</div>
        )}
        <span
          className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-semibold shadow-sm ${
            isFree ? "bg-green-50 text-green-700" : "bg-white/95 text-[#6b2fa5]"
          }`}
        >
          {isFree ? "Free" : "Paid"}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-gray-600">
          <span className="inline-flex items-center gap-1.5">
            <Calendar size={12} aria-hidden="true" />
            {formatEventDate(event.eventStartDate)}
          </span>
          {event.eventStart && (
            <span className="inline-flex items-center gap-1.5">
              <Clock size={12} aria-hidden="true" />
              {event.eventStart}
            </span>
          )}
        </div>
        <h3 className="mt-2 line-clamp-2 text-base font-semibold leading-snug text-gray-900">{event.eventName}</h3>
        <p className="mt-auto flex items-center gap-1.5 pt-2 text-sm text-gray-500">
          <MapPin size={14} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{event.venue}</span>
        </p>
      </div>
    </Link>
  )
}

/**
 * Horizontally sliding row of upcoming events.
 *  - Auto-advances one card at a time, looping back to the start at the end.
 *  - Paused while the pointer hovers it, a finger is on it, or something inside has focus;
 *    resumes when the hover/touch ends.
 *  - Never auto-plays for visitors who prefer reduced motion, or while off-screen.
 * Give it a `key` that changes with the filters so scroll position resets.
 */
const UpcomingCarousel: React.FC<UpcomingCarouselProps> = ({
  title = "Upcoming",
  events,
  loading,
  emptyText = "No upcoming events found.",
}) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const pausedRef = useRef(false)
  const visibleRef = useRef(true)

  const slides = events.slice(0, UPCOMING_LIMIT)

  const step = useCallback((dir: 1 | -1) => {
    const el = trackRef.current
    if (!el) return
    const first = el.querySelector<HTMLElement>("[data-slide]")
    const gap = parseFloat(getComputedStyle(el).columnGap) || 16
    const size = (first?.offsetWidth ?? el.clientWidth * 0.8) + gap
    const atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    const atStart = el.scrollLeft <= 4

    if (dir === 1 && atEnd) el.scrollTo({ left: 0, behavior: "smooth" })
    else if (dir === -1 && atStart) el.scrollTo({ left: el.scrollWidth, behavior: "smooth" })
    else el.scrollBy({ left: dir * size, behavior: "smooth" })
  }, [])

  // Auto-slide. Everything pause-related lives in refs so the timer never restarts.
  useEffect(() => {
    if (loading || slides.length < 2) return
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return

    const id = window.setInterval(() => {
      if (pausedRef.current || !visibleRef.current || document.hidden) return
      step(1)
    }, UPCOMING_AUTOPLAY_MS)
    return () => window.clearInterval(id)
  }, [loading, slides.length, step])

  // Don't animate a carousel nobody can see.
  useEffect(() => {
    const el = trackRef.current
    if (!el || typeof IntersectionObserver === "undefined") return
    const io = new IntersectionObserver(([entry]) => {
      visibleRef.current = entry.isIntersecting
    })
    io.observe(el)
    return () => io.disconnect()
  }, [loading])

  const pause = () => {
    pausedRef.current = true
  }
  const resume = () => {
    pausedRef.current = false
  }

  if (!loading && slides.length === 0) {
    return (
      <section>
        <h2 className="mb-4 text-lg font-semibold text-gray-900">{title}</h2>
        <p className="rounded-3xl border border-dashed border-gray-200 py-10 text-center text-sm text-gray-500">
          {emptyText}
        </p>
      </section>
    )
  }

  return (
    <section>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-baseline gap-2 text-lg font-semibold text-gray-900">
          {title}
          {!loading && <span className="text-sm font-normal text-gray-400">{slides.length}</span>}
        </h2>

        {!loading && slides.length > 1 && (
          <div className="hidden gap-2 sm:flex">
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous events"
              className="grid h-8 w-8 place-items-center rounded-full border border-gray-200 text-gray-600 transition hover:border-[#6b2fa5] hover:text-[#6b2fa5]"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next events"
              className="grid h-8 w-8 place-items-center rounded-full border border-gray-200 text-gray-600 transition hover:border-[#6b2fa5] hover:text-[#6b2fa5]"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        // Pointer events (mouse only): touch taps also fire emulated mouseenter on
        // mobile with no matching mouseleave, which would leave autoplay stuck paused.
        onPointerEnter={(e) => e.pointerType === "mouse" && pause()}
        onPointerLeave={(e) => e.pointerType === "mouse" && resume()}
        onTouchStart={pause}
        onTouchEnd={resume}
        onTouchCancel={resume}
        onFocus={pause}
        onBlur={resume}
        role="region"
        aria-roledescription="carousel"
        aria-label={`${title} events`}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth px-4 pb-2 sm:mx-0 sm:px-0"
      >
        {loading
          ? Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} />)
          : slides.map((e) => <UpcomingCard key={e.eventId} event={e} />)}
      </div>
    </section>
  )
}

export default UpcomingCarousel
