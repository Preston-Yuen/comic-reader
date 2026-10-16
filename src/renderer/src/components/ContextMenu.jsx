import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'

function ContextMenu({ x, y, above, items, onClose }) {
  const ref = useRef(null)
  const [pos, setPos] = useState({ left: x, top: y })

  // keep the menu inside the window
  useLayoutEffect(() => {
    const r = ref.current.getBoundingClientRect()
    const top = above ? y - r.height : y
    setPos({
      left: Math.max(8, Math.min(x, window.innerWidth - r.width - 8)),
      top: Math.max(8, Math.min(top, window.innerHeight - r.height - 8))
    })
  }, [x, y, above])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    const onScroll = (e) => {
      if (!ref.current?.contains(e.target)) onClose()
    }
    window.addEventListener('mousedown', onClose)
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('mousedown', onClose)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  return (
    <div
      ref={ref}
      className="glass menu"
      style={pos}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it, i) => {
        if (it.divider) return <div key={i} className="menu-sep" />
        if (it.header)
          return (
            <div key={i} className="menu-head">
              {it.label}
            </div>
          )
        return (
          <button
            key={i}
            className="menu-item"
            onClick={() => {
              it.onClick()
              onClose()
            }}
          >
            <span className="menu-check">{it.checked && <Check size={15} />}</span>
            <span className="menu-label">{it.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export default ContextMenu
