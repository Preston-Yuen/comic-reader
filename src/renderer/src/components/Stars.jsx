import { useState } from 'react'
import { Star } from 'lucide-react'

function Stars({ value = 0, onChange, size = 14 }) {
  const [hover, setHover] = useState(0)
  const shown = hover || value

  return (
    <div
      className={`stars ${value ? 'rated' : ''}`}
      onMouseLeave={() => setHover(0)}
      onClick={(e) => e.stopPropagation()}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          className={`star ${n <= shown ? 'on' : ''}`}
          aria-label={`${n} star${n > 1 ? 's' : ''}`}
          onMouseEnter={() => setHover(n)}
          onClick={(e) => {
            e.stopPropagation()
            onChange(n === value ? 0 : n) // clicking your current rating clears it
          }}
        >
          <Star size={size} />
        </button>
      ))}
    </div>
  )
}

export default Stars
