import { useEffect, useRef, useState, type RefObject } from 'react'
import { formatNumber } from '../lib/format'

/**
 * Motion helpers. Everything here degrades to a static page when the user prefers
 * reduced motion or when the print view (`#/print`, used for PDF export) is showing.
 */
export function motionEnabled() {
  if (typeof window === 'undefined') return false
  if (window.location.hash.startsWith('#/print')) return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t))

/** Counts from the previously shown value to the new one. */
export function AnimatedNumber({
  value,
  format = formatNumber,
  duration = 1100,
}: {
  value: number
  format?: (value: number) => string
  duration?: number
}) {
  const [shown, setShown] = useState(() => (motionEnabled() ? 0 : value))
  const shownRef = useRef(shown)

  useEffect(() => {
    if (!motionEnabled() || !Number.isFinite(value)) {
      shownRef.current = value
      setShown(value)
      return
    }
    const from = shownRef.current
    if (from === value) return
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const next = from + (value - from) * easeOutExpo(progress)
      shownRef.current = progress >= 1 ? value : next
      setShown(shownRef.current)
      if (progress < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value, duration])

  return <span className="animated-number">{format(shown)}</span>
}

const REVEAL_SELECTOR = [
  '.metric-card',
  '.panel',
  '.summary-card',
  '.hero-banner',
  '.timeline-item',
  '.insight-strip',
  '.import-stepper',
  '.import-complete-bar',
].join(',')

/**
 * Fades blocks in as they scroll into view. Elements are tagged with `data-reveal`
 * (an attribute React never touches), so re-renders don't undo the state.
 */
export function useScrollReveal(containerRef: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const container = containerRef.current
    if (!container || !enabled || !motionEnabled() || !('IntersectionObserver' in window)) return

    const observer = new IntersectionObserver(
      (entries) => {
        const entering = entries.filter((entry) => entry.isIntersecting)
        entering
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left)
          .forEach((entry, index) => {
            const element = entry.target as HTMLElement
            element.style.setProperty('--reveal-delay', `${Math.min(index, 8) * 70}ms`)
            element.dataset.reveal = 'in'
            observer.unobserve(element)
          })
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    )

    const tag = () => {
      container.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((element) => {
        if (element.dataset.reveal) return
        // nested blocks (a panel inside a timeline item) reveal with their parent
        if (element.parentElement?.closest('[data-reveal]')) return
        element.dataset.reveal = 'pending'
        observer.observe(element)
      })
    }
    tag()
    const mutations = new MutationObserver(tag)
    mutations.observe(container, { childList: true, subtree: true })

    return () => {
      observer.disconnect()
      mutations.disconnect()
      container.querySelectorAll<HTMLElement>('[data-reveal]').forEach((element) => {
        delete element.dataset.reveal
      })
    }
  }, [containerRef, enabled])
}

/** A soft light that follows the pointer across cards (`--mx` / `--my` drive a CSS gradient). */
export function usePointerGlow(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !motionEnabled() || !window.matchMedia?.('(hover: hover)').matches) return
    let current: HTMLElement | null = null
    let frame = 0
    const clear = () => {
      current?.style.removeProperty('--mx')
      current?.style.removeProperty('--my')
      current = null
    }
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const card = (event.target as Element | null)?.closest?.<HTMLElement>('.metric-card, .panel, .summary-card')
        if (card !== current) clear()
        if (!card) return
        current = card
        const rect = card.getBoundingClientRect()
        card.style.setProperty('--mx', `${event.clientX - rect.left}px`)
        card.style.setProperty('--my', `${event.clientY - rect.top}px`)
      })
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerleave', clear)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerleave', clear)
      clear()
    }
  }, [enabled])
}

/** True once the page has been scrolled a little; used to lift the sticky top bar. */
export function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [threshold])
  return scrolled
}
