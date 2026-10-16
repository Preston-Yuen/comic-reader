import { FolderOpen } from 'lucide-react'
import { trackGlow } from '../lib/glow'

function CollectionTile({ name, count, covers, index = 0, onOpen }) {
  return (
    <div className="glass ctile" style={{ '--i': index }} onClick={onOpen} onMouseMove={trackGlow}>
      <div className="stack">
        {covers.length === 0 && <FolderOpen size={36} style={{ opacity: 0.7 }} />}
        {covers.map((src, i) => (
          <img key={i} className={`stack-img s${i}`} src={src} alt="" draggable={false} />
        ))}
      </div>
      <div className="cname">{name}</div>
      <div className="meta">
        {count} comic{count === 1 ? '' : 's'}
      </div>
    </div>
  )
}

export default CollectionTile
