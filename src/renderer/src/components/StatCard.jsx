import { useEffect, useRef, useState } from 'react'
import { trackGlow } from '../lib/glow'

// animates a number from its previous value to the new one
function useCountUp(target, ms = 700) {
  const [value, setValue] = useState(0)
  const prev = useRef(0)

  useEffect(() => {
    const from = prev.current
    let raf
    let start = null
    const tick = (t) => {
      if (start === null) start = t
      const k = Math.min(1, (t - start) / ms)
      const eased = 1 - Math.pow(1 - k, 3)
      setValue(Math.round(from + (target - from) * eased))
      if (k < 1) raf = requestAnimationFrame(tick)
      else prev.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])

  return value
}

function StatCard({ label, value, icon: Icon, tint, active, onClick, index }) {
  const n = useCountUp(value)
  return (
    <button
      className={`glass stat ${tint} ${active ? 'active' : ''}`}
      style={{ '--i': index }}
      onClick={onClick}
      onMouseMove={trackGlow}
    >
      <i className="shape s1" />
      <i className="shape s2" />
      <span className="stat-icon">
        <Icon size={17} />
      </span>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{n}</span>
    </button>
  )
}

export default StatCard
