import { Check } from 'lucide-react'
import { trackGlow } from '../lib/glow'
import Stars from './Stars'

function BookCard({
  book,
  index = 0,
  order,
  selected,
  reorderable,
  dragging,
  dropTarget,
  onClick,
  onContext,
  onRate,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}) {
  const total = Math.max(1, book.page_count - 1)
  const pct = Math.round(((book.current_page ?? 0) / total) * 100)
  const cls = ['card', selected && 'selected', dragging && 'dragging', dropTarget && 'drop-target']
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={cls}
      style={{ '--i': index }}
      draggable={!!reorderable}
      onClick={(e) => onClick(e, book)}
      onContextMenu={(e) => {
        e.preventDefault()
        onContext(e, book)
      }}
      onMouseMove={trackGlow}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        onDragStart?.(book.id)
      }}
      onDragOver={(e) => onDragOver?.(e, book.id)}
      onDrop={(e) => {
        e.preventDefault()
        onDrop?.(book.id)
      }}
      onDragEnd={() => onDragEnd?.()}
    >
      <div className="cover-wrap">
        <img className="cover" src={book.cover_url} alt={book.title} draggable={false} />
        {order != null && <span className="badge">{order}</span>}
        {book.format && book.format !== 'cbz' && (
          <span className="fmt">{book.format.toUpperCase()}</span>
        )}
        {selected && (
          <span className="check">
            <Check size={14} strokeWidth={3} />
          </span>
        )}
        {book.last_read && (
          <div className="bar">
            <span style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="name">{book.title}</div>
      <Stars value={book.rating || 0} onChange={(n) => onRate(book.id, n)} />
      <div className="meta">
        Page {(book.current_page ?? 0) + 1} / {book.page_count}
      </div>
    </div>
  )
}

export default BookCard
