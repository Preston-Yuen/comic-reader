import { useState, useEffect, useRef, useCallback } from 'react'
import { ArrowLeft } from 'lucide-react'

function Reader({ bookId, onClose }) {
  const [info, setInfo] = useState(null)
  const [page, setPage] = useState(0)
  const [dir, setDir] = useState(0) // 1 = forward, -1 = back, 0 = first load
  const [idle, setIdle] = useState(false)
  const idleTimer = useRef(null)

  // load book info + resume page
  useEffect(() => {
    let alive = true
    window.api.openBook(bookId).then((i) => {
      if (!alive) return
      setInfo(i)
      setPage(i.current_page)
    })
    return () => {
      alive = false
    }
  }, [bookId])

  const go = useCallback(
    (delta) => {
      if (!info) return
      const n = Math.max(0, Math.min(info.page_count - 1, page + delta))
      if (n === page) return
      setDir(delta > 0 ? 1 : -1)
      setPage(n)
    },
    [info, page]
  )

  // save progress + preload the next two pages
  useEffect(() => {
    if (!info) return
    window.api.saveProgress(bookId, page)
    for (const n of [page + 1, page + 2]) {
      if (n < info.page_count) new Image().src = `comic://page/${bookId}/${n}`
    }
  }, [info, page, bookId])

  // keyboard controls
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault()
        go(1)
      } else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose])

  // hide the controls after 2.5s without mouse movement
  useEffect(() => {
    const wake = () => {
      setIdle(false)
      clearTimeout(idleTimer.current)
      idleTimer.current = setTimeout(() => setIdle(true), 2500)
    }
    wake()
    window.addEventListener('mousemove', wake)
    return () => {
      window.removeEventListener('mousemove', wake)
      clearTimeout(idleTimer.current)
    }
  }, [])

  // click left 40% of the screen = back, rest = forward
  const handleClick = (e) => {
    go(e.clientX < window.innerWidth * 0.4 ? -1 : 1)
  }

  return (
    <div className={`reader ${idle ? 'idle' : ''}`} onClick={handleClick}>
      <div className="titlebar" />

      {info && (
        <img
          key={page}
          className={`reader-page ${dir > 0 ? 'next' : dir < 0 ? 'prev' : ''}`}
          src={`comic://page/${bookId}/${page}`}
          alt={`Page ${page + 1}`}
          draggable={false}
        />
      )}

      <button
        className="btn reader-ui reader-back"
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
      >
        <ArrowLeft size={16} /> Library
      </button>

      {info && (
        <>
          <div className="glass reader-ui reader-pill">
            {info.title} · {page + 1} / {info.page_count}
          </div>
          <div
            className="reader-progress"
            style={{ width: `${((page + 1) / info.page_count) * 100}%` }}
          />
        </>
      )}
    </div>
  )
}

export default Reader
