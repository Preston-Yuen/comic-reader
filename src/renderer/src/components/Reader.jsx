import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react'
import {
  ArrowLeft,
  Maximize,
  MoveHorizontal,
  MoveVertical,
  Columns2,
  ZoomIn,
  ZoomOut,
  Expand
} from 'lucide-react'
import Stars from './Stars'

const FIT_MODES = ['page', 'width', 'height']
const FIT_META = {
  page: { label: 'Fit page', Icon: Maximize },
  width: { label: 'Fit width', Icon: MoveHorizontal },
  height: { label: 'Fit height', Icon: MoveVertical }
}

const pageSrc = (bookId, idx) => `comic://page/${bookId}/${idx}`
const isLandscape = (s) => s.w > s.h * 1.05
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

const load = (key, fallback) => {
  try {
    const v = localStorage.getItem(key)
    return v === null ? fallback : v
  } catch {
    return fallback
  }
}
const store = (key, value) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // ignore
  }
}

function Reader({ bookId, book, nextBook, onNext, onRate, onClose }) {
  const [info, setInfo] = useState(null)
  const [start, setStart] = useState(0) // first page of the spread we want to show
  const [view, setView] = useState(null) // the spread actually on screen
  const [dir, setDir] = useState(0) // 1 = went forward, -1 = went back, 0 = just opened
  const [rtl, setRtl] = useState(false)
  const [fit, setFit] = useState(() => {
    const saved = load('reader.fit', 'page')
    return FIT_MODES.includes(saved) ? saved : 'page'
  })
  const [double, setDouble] = useState(() => load('reader.double', '0') === '1')
  const [zoom, setZoom] = useState(1)
  const [idle, setIdle] = useState(false)
  const [scrub, setScrub] = useState(null)
  const [ended, setEnded] = useState(false)
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight })

  const stageRef = useRef(null)
  const sizes = useRef(new Map()) // page index -> { w, h }
  const history = useRef([]) // spread starts we came from, so "back" lands on the same spread
  const dragRef = useRef(null)
  const idleTimer = useRef(null)
  const lastWheel = useRef(0)
  const firstView = useRef(true)
  const act = useRef({}) // always points at the latest handlers (for the global listeners)

  // ---------- load the book ----------
  useEffect(() => {
    let alive = true
    window.api.openBook(bookId).then((i) => {
      if (!alive) return
      setInfo(i)
      setRtl(!!i.rtl)
      setStart(i.current_page)
    })
    return () => {
      alive = false
    }
  }, [bookId])

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // natural size of a page (loaded once, which also warms the page cache)
  const loadSize = useCallback(
    (idx) => {
      const known = sizes.current.get(idx)
      if (known) return Promise.resolve(known)
      return new Promise((resolve) => {
        const img = new Image()
        img.onload = () => {
          const s = { w: img.naturalWidth || 2, h: img.naturalHeight || 3 }
          sizes.current.set(idx, s)
          resolve(s)
        }
        img.onerror = () => resolve({ w: 2, h: 3 })
        img.src = pageSrc(bookId, idx)
      })
    },
    [bookId]
  )

  // ---------- decide what's on screen: one page or a two-page spread ----------
  useEffect(() => {
    if (!info) return
    let alive = true
    ;(async () => {
      const first = await loadSize(start)
      let idxs = [start]
      // the cover and wide pages (already a spread) always stand alone
      if (double && start > 0 && !isLandscape(first) && start + 1 < info.page_count) {
        const second = await loadSize(start + 1)
        if (!isLandscape(second)) idxs = [start, start + 1]
      }
      if (!alive) return
      setView({
        start,
        pages: idxs.map((idx) => ({ idx, src: pageSrc(bookId, idx), ...sizes.current.get(idx) }))
      })
    })()
    return () => {
      alive = false
    }
  }, [info, start, double, bookId, loadSize])

  // ---------- size the pages ----------
  const layout = useMemo(() => {
    if (!view) return null
    const refH = Math.max(...view.pages.map((p) => p.h))
    const pages = view.pages.map((p) => ({ ...p, sw: p.w * (refH / p.h) })) // same height
    const natW = pages.reduce((sum, p) => sum + p.sw, 0)
    const base =
      fit === 'width'
        ? vp.w / natW
        : fit === 'height'
          ? vp.h / refH
          : Math.min(vp.w / natW, vp.h / refH)
    const k = base * zoom
    return pages.map((p) => ({ ...p, dw: Math.round(p.sw * k), dh: Math.round(refH * k) }))
  }, [view, fit, zoom, vp])

  // new page: jump back to the top (and the right edge for right-to-left)
  useLayoutEffect(() => {
    const el = stageRef.current
    if (!el || !view) return
    el.scrollTop = 0
    el.scrollLeft = rtl ? el.scrollWidth : 0
  }, [view?.start, view?.pages.length]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- save progress + warm up the next pages ----------
  useEffect(() => {
    if (!view || !info) return
    const last = view.pages[view.pages.length - 1].idx

    // opening a comic shouldn't change its progress; only turning pages does
    if (firstView.current) firstView.current = false
    else
      window.api.saveProgress(
        bookId,
        last >= info.page_count - 1 ? info.page_count - 1 : view.start
      )

    for (let n = last + 1; n <= last + 3; n++) if (n < info.page_count) loadSize(n)
  }, [view]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- navigation ----------
  const goNext = () => {
    if (!view || !info || view.start !== start) return
    if (ended) {
      if (nextBook) onNext()
      return
    }
    const last = view.pages[view.pages.length - 1].idx
    if (last >= info.page_count - 1) {
      setEnded(true)
      return
    }
    history.current.push(view.start)
    setDir(1)
    setStart(last + 1)
  }

  const goPrev = () => {
    if (!view || !info || view.start !== start) return
    if (ended) {
      setEnded(false)
      return
    }
    if (view.start <= 0) return
    let target = history.current.pop()
    if (target === undefined || target >= view.start) {
      // no history (resumed mid-book or jumped): best guess
      target = view.start - 1
      if (double && target - 1 >= 1) {
        const a = sizes.current.get(target - 1)
        const b = sizes.current.get(target)
        if (!(a && isLandscape(a)) && !(b && isLandscape(b))) target -= 1
      }
    }
    setDir(-1)
    setStart(Math.max(0, target))
  }

  const jump = (n) => {
    if (!info) return
    const target = clamp(n, 0, info.page_count - 1)
    history.current = []
    setEnded(false)
    setDir(target >= start ? 1 : -1)
    setStart(target)
  }

  const commitScrub = () => {
    if (scrub !== null) {
      jump(scrub)
      setScrub(null)
    }
    document.activeElement?.blur?.()
  }

  // ---------- view options ----------
  const wake = useCallback(() => {
    setIdle(false)
    clearTimeout(idleTimer.current)
    idleTimer.current = setTimeout(() => setIdle(true), 2500)
  }, [])

  const zoomBy = (d) => setZoom((z) => clamp(Math.round((z + d) * 100) / 100, 0.5, 4))
  const resetZoom = () => setZoom(1)

  const cycleFit = () => {
    const next = FIT_MODES[(FIT_MODES.indexOf(fit) + 1) % FIT_MODES.length]
    setFit(next)
    setZoom(1)
    store('reader.fit', next)
    wake()
  }

  const toggleDouble = () => {
    const next = !double
    history.current = []
    setDouble(next)
    store('reader.double', next ? '1' : '0')
    wake()
  }

  const toggleRtl = () => {
    const next = !rtl
    setRtl(next)
    window.api.updateBook(bookId, { rtl: next }) // remembered for this comic
    wake()
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    else document.documentElement.requestFullscreen?.()
  }

  const handleClose = () => {
    if (document.fullscreenElement) document.exitFullscreen()
    onClose()
  }

  act.current = {
    goNext,
    goPrev,
    jump,
    zoomBy,
    resetZoom,
    cycleFit,
    toggleDouble,
    toggleRtl,
    toggleFullscreen,
    handleClose,
    wake,
    rtl,
    info,
    ended,
    nextBook,
    onNext
  }

  // ---------- global listeners ----------
  useEffect(() => {
    wake()
    window.addEventListener('mousemove', wake)
    return () => {
      window.removeEventListener('mousemove', wake)
      clearTimeout(idleTimer.current)
    }
  }, [wake])

  useEffect(() => {
    const onKey = (e) => {
      const a = act.current
      if (e.key === 'Escape') return a.handleClose()
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.target?.tagName === 'INPUT') return // typing in the slider

      switch (e.key) {
        case 'ArrowRight':
          e.preventDefault()
          return a.rtl ? a.goPrev() : a.goNext()
        case 'ArrowLeft':
          e.preventDefault()
          return a.rtl ? a.goNext() : a.goPrev()
        case ' ':
          e.preventDefault()
          return e.shiftKey ? a.goPrev() : a.goNext()
        case 'PageDown':
          return a.goNext()
        case 'PageUp':
          return a.goPrev()
        case 'Enter':
          if (a.ended && a.nextBook) a.onNext()
          return
        case 'Home':
          return a.jump(0)
        case 'End':
          return a.jump(a.info ? a.info.page_count - 1 : 0)
        case 'ArrowDown':
          e.preventDefault()
          return stageRef.current?.scrollBy({ top: 160, behavior: 'smooth' })
        case 'ArrowUp':
          e.preventDefault()
          return stageRef.current?.scrollBy({ top: -160, behavior: 'smooth' })
        case '+':
        case '=':
          return a.zoomBy(0.25)
        case '-':
        case '_':
          return a.zoomBy(-0.25)
        case '0':
          return a.resetZoom()
        case 'f':
        case 'F':
          return a.toggleFullscreen()
        case 'w':
        case 'W':
          return a.cycleFit()
        case 'd':
        case 'D':
          return a.toggleDouble()
        case 'r':
        case 'R':
          return a.toggleRtl()
        default:
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // wheel: Ctrl+wheel zooms, plain wheel turns pages (or scrolls, if the page is bigger than the screen)
  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e) => {
      const a = act.current
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        a.zoomBy(e.deltaY < 0 ? 0.25 : -0.25)
        return
      }
      const overflows = el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2
      if (overflows) return
      e.preventDefault()
      const now = Date.now()
      if (now - lastWheel.current < 280) return
      lastWheel.current = now
      if (e.deltaY > 0) a.goNext()
      else if (e.deltaY < 0) a.goPrev()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  // ---------- mouse: click to turn, drag to pan ----------
  const onPointerDown = (e) => {
    if (e.button !== 0) return
    const el = stageRef.current
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      sl: el.scrollLeft,
      st: el.scrollTop,
      moved: false
    }
  }

  const onPointerMove = (e) => {
    const d = dragRef.current
    if (!d || e.buttons !== 1) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) > 6) d.moved = true
    if (d.moved) {
      stageRef.current.scrollLeft = d.sl - dx
      stageRef.current.scrollTop = d.st - dy
    }
  }

  const onStageClick = (e) => {
    const moved = dragRef.current?.moved
    dragRef.current = null
    if (moved) return
    const leftSide = e.clientX < window.innerWidth * 0.4
    const forward = rtl ? leftSide : !leftSide
    if (forward) goNext()
    else goPrev()
  }

  // ---------- render ----------
  const shown = scrub ?? (view ? view.start : start)
  const pct = info ? (shown / Math.max(1, info.page_count - 1)) * 100 : 0
  const pageLabel =
    scrub === null && view && view.pages.length > 1
      ? `${view.pages[0].idx + 1}–${view.pages[1].idx + 1}`
      : `${shown + 1}`
  const FitIcon = FIT_META[fit].Icon
  const from = dir === 0 ? '' : dir > 0 !== rtl ? 'from-right' : 'from-left'

  return (
    <div className={`reader ${idle ? 'idle' : ''}`}>
      <div className="titlebar" />

      <div
        ref={stageRef}
        className={`stage ${zoom > 1 || fit !== 'page' ? 'pannable' : ''}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onClick={onStageClick}
      >
        {layout && (
          <div
            key={`${view.start}:${view.pages.length}`}
            className={`spread ${rtl ? 'rtl' : ''} ${from}`}
          >
            {layout.map((p) => (
              <img
                key={p.idx}
                className="pg"
                src={p.src}
                alt={`Page ${p.idx + 1}`}
                style={{ width: p.dw, height: p.dh }}
                draggable={false}
              />
            ))}
          </div>
        )}
      </div>

      <button className="btn reader-ui reader-back" onClick={handleClose}>
        <ArrowLeft size={16} /> Library
      </button>

      {info && (
        <div className="glass reader-ui rbar">
          <div className="rbar-top">
            <span className="rbar-title">{info.title}</span>
            <span className="rbar-count">
              {pageLabel} / {info.page_count}
            </span>
          </div>

          <input
            className={`rbar-slider ${rtl ? 'rtl' : ''}`}
            type="range"
            min={0}
            max={Math.max(0, info.page_count - 1)}
            value={shown}
            style={{ '--p': `${pct}%` }}
            onChange={(e) => setScrub(Number(e.target.value))}
            onPointerUp={commitScrub}
            onKeyUp={commitScrub}
          />

          <div className="rbar-tools">
            <button className="tool" title="Fit mode (W)" onClick={cycleFit}>
              <FitIcon size={15} /> {FIT_META[fit].label}
            </button>
            <button
              className={`tool ${double ? 'on' : ''}`}
              title="Two-page spreads (D)"
              onClick={toggleDouble}
            >
              <Columns2 size={15} /> Two-page
            </button>
            <button
              className={`tool ${rtl ? 'on' : ''}`}
              title="Reading direction (R) - right-to-left is for manga"
              onClick={toggleRtl}
            >
              {rtl ? 'Right → Left' : 'Left → Right'}
            </button>
            <span className="tool-sep" />
            <button className="tool" title="Zoom out (-)" onClick={() => zoomBy(-0.25)}>
              <ZoomOut size={15} />
            </button>
            <span className="zoom-val">{Math.round(zoom * 100)}%</span>
            <button className="tool" title="Zoom in (+)" onClick={() => zoomBy(0.25)}>
              <ZoomIn size={15} />
            </button>
            <span className="tool-sep" />
            <button className="tool" title="Fullscreen (F)" onClick={toggleFullscreen}>
              <Expand size={15} />
            </button>
          </div>
        </div>
      )}

      {ended && info && (
        <div className="end-scrim" onClick={() => setEnded(false)}>
          <div className="glass end-card" onClick={(e) => e.stopPropagation()}>
            <h3>{nextBook ? 'Issue finished' : "You've reached the end"}</h3>
            <p>{info.title}</p>
            <Stars value={book?.rating || 0} onChange={(n) => onRate(bookId, n)} size={24} />
            {nextBook && (
              <button className="btn btn-primary end-next" onClick={onNext}>
                {nextBook.cover_url && (
                  <img className="end-cover" src={nextBook.cover_url} alt="" />
                )}
                <span>
                  <small>Up next</small>
                  <br />
                  {nextBook.title}
                </span>
              </button>
            )}
            <button className="btn" onClick={handleClose}>
              Back to library
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default Reader
