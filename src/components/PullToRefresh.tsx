import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '../i18n'
import { Icon } from './icons'

const MOBILE_QUERY = '(max-width: 900px)'
const MAX_PULL = 132
const THRESHOLD = 72
const RESISTANCE = 0.55
const REFRESH_HOLD = 60
const COLLAPSE_DELAY_MS = 260
const MIN_START_DISTANCE = 4

const IGNORED_SELECTOR =
  '.tabbar, .mobile-top, [role="dialog"], .modal-backdrop, input, textarea, select, button, a, [contenteditable="true"]'

type PullPhase = 'idle' | 'pulling' | 'ready' | 'refreshing'

function scrollTop(): number {
  return (
    window.scrollY ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  )
}

export function PullToRefresh({
  enabled,
  refreshing,
  onRefresh,
}: {
  enabled: boolean
  refreshing: boolean
  onRefresh: () => Promise<void>
}) {
  const { t } = useI18n()
  const [pull, setPull] = useState(0)
  const [phase, setPhase] = useState<PullPhase>('idle')
  const [dragging, setDragging] = useState(false)
  const pullRef = useRef(0)
  const trackingRef = useRef(false)
  const activeRef = useRef(false)
  const pullRefreshingRef = useRef(false)
  const startXRef = useRef(0)
  const startYRef = useRef(0)
  const onRefreshRef = useRef(onRefresh)
  const refreshingRef = useRef(refreshing)
  const collapseTimerRef = useRef<number | null>(null)

  onRefreshRef.current = onRefresh
  refreshingRef.current = refreshing

  useEffect(() => {
    if (!enabled) {
      trackingRef.current = false
      activeRef.current = false
      pullRef.current = 0
      setPull(0)
      setPhase('idle')
      setDragging(false)
      return
    }

    const media = window.matchMedia(MOBILE_QUERY)
    document.documentElement.classList.add('has-pull-refresh')

    const reset = () => {
      trackingRef.current = false
      activeRef.current = false
      pullRef.current = 0
      setPull(0)
      setPhase('idle')
      setDragging(false)
    }

    const triggerRefresh = async () => {
      if (pullRefreshingRef.current || refreshingRef.current) {
        reset()
        return
      }
      pullRefreshingRef.current = true
      pullRef.current = REFRESH_HOLD
      setPull(REFRESH_HOLD)
      setPhase('refreshing')
      setDragging(false)
      try {
        await onRefreshRef.current()
      } finally {
        pullRefreshingRef.current = false
        collapseTimerRef.current = window.setTimeout(() => {
          collapseTimerRef.current = null
          pullRef.current = 0
          setPull(0)
          setPhase('idle')
        }, COLLAPSE_DELAY_MS)
      }
    }

    const onTouchStart = (event: TouchEvent) => {
      if (!media.matches || event.touches.length !== 1) return
      if (pullRefreshingRef.current || refreshingRef.current) return
      if (collapseTimerRef.current !== null) return
      if (event.target instanceof Element && event.target.closest(IGNORED_SELECTOR)) {
        return
      }
      if (scrollTop() > 0) return
      trackingRef.current = true
      activeRef.current = false
      startXRef.current = event.touches[0].clientX
      startYRef.current = event.touches[0].clientY
    }

    const onTouchMove = (event: TouchEvent) => {
      if (!trackingRef.current) return
      if (event.touches.length !== 1) {
        if (activeRef.current) reset()
        else trackingRef.current = false
        return
      }
      const touch = event.touches[0]
      const deltaX = touch.clientX - startXRef.current
      const deltaY = touch.clientY - startYRef.current
      if (!activeRef.current) {
        if (deltaY <= 0) {
          trackingRef.current = false
          return
        }
        if (Math.abs(deltaX) > Math.abs(deltaY)) {
          trackingRef.current = false
          return
        }
        if (deltaY < MIN_START_DISTANCE) return
        if (scrollTop() > 0) {
          trackingRef.current = false
          return
        }
        activeRef.current = true
        setDragging(true)
      }
      if (deltaY <= 0) {
        reset()
        return
      }
      event.preventDefault()
      const next = Math.min(MAX_PULL, deltaY * RESISTANCE)
      pullRef.current = next
      setPull(next)
      setPhase(next >= THRESHOLD ? 'ready' : 'pulling')
    }

    const onTouchEnd = (event: TouchEvent) => {
      if (!trackingRef.current) return
      const wasActive = activeRef.current
      const distance = pullRef.current
      trackingRef.current = false
      activeRef.current = false
      setDragging(false)
      if (event.type === 'touchcancel') {
        if (wasActive) reset()
        return
      }
      if (!wasActive) return
      if (distance >= THRESHOLD) {
        void triggerRefresh()
      } else {
        reset()
      }
    }

    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })

    return () => {
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
      document.documentElement.classList.remove('has-pull-refresh')
      if (collapseTimerRef.current !== null) {
        window.clearTimeout(collapseTimerRef.current)
        collapseTimerRef.current = null
      }
      trackingRef.current = false
      activeRef.current = false
      pullRef.current = 0
      pullRefreshingRef.current = false
    }
  }, [enabled])

  if (!enabled) return null

  const ready = phase === 'ready'
  const isRefreshing = phase === 'refreshing'
  const visible = pull > 0 || isRefreshing
  const progress = Math.min(1, pull / THRESHOLD)
  const label = isRefreshing
    ? t('Refreshing prices…')
    : ready
      ? t('Release to refresh prices')
      : t('Pull down to refresh prices')
  const style = {
    '--pull-offset': `${visible ? pull : 0}px`,
  } as CSSProperties

  return (
    <div
      className={`pull-refresh ${visible ? 'is-visible' : ''} ${
        ready ? 'is-ready' : ''
      } ${isRefreshing ? 'is-refreshing' : ''} ${
        dragging ? 'is-dragging' : ''
      }`.trim()}
      style={style}
      role="status"
      aria-live="polite"
      aria-hidden={!visible}
    >
      <span className="pull-refresh-icon" aria-hidden="true">
        {isRefreshing ? (
          <Icon name="refresh" size={17} />
        ) : (
          <span
            className="pull-refresh-arrow"
            style={{ transform: `rotate(${Math.round(progress * 180)}deg)` }}
          >
            <Icon name="chevronDown" size={17} />
          </span>
        )}
      </span>
      <span className="pull-refresh-label">{label}</span>
    </div>
  )
}
