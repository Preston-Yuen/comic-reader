import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import {
  Layers,
  BookOpen,
  Sparkles,
  CheckCheck,
  Search,
  FilePlus2,
  FolderPlus,
  FolderMinus,
  Library,
  ArrowLeft,
  Play,
  Pencil,
  Trash2,
  X,
  Plus,
  Upload
} from 'lucide-react'
import Reader from './components/Reader'
import BookCard from './components/BookCard'
import StatCard from './components/StatCard'
import Sidebar from './components/Sidebar'
import CollectionTile from './components/CollectionTile'
import NameDialog from './components/NameDialog'
import ContextMenu from './components/ContextMenu'

const byTitle = (a, b) =>
  a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })

const SORTS = {
  custom: () => 0, // keeps the collection's saved order (sort is stable)
  title: byTitle,
  added: (a, b) => (b.date_added || '').localeCompare(a.date_added || ''),
  read: (a, b) => (b.last_read || '').localeCompare(a.last_read || ''),
  rating: (a, b) => (b.rating || 0) - (a.rating || 0) || byTitle(a, b)
}

const isFinished = (b) => !!b.last_read && (b.current_page ?? 0) >= b.page_count - 1
const isReading = (b) => !!b.last_read && !isFinished(b)

const FILTERS = {
  all: () => true,
  unread: (b) => !b.last_read,
  reading: isReading,
  finished: isFinished
}

const STATS = [
  { key: 'all', label: 'All comics', icon: Layers, tint: 't-all' },
  { key: 'reading', label: 'In progress', icon: BookOpen, tint: 't-reading' },
  { key: 'unread', label: 'Unread', icon: Sparkles, tint: 't-unread' },
  { key: 'finished', label: 'Finished', icon: CheckCheck, tint: 't-done' }
]

function App() {
  const [books, setBooks] = useState([])
  const [collections, setCollections] = useState([])
  const [items, setItems] = useState([]) // { collection_id, book_id, position }
  const [view, setView] = useState(null) // null = whole library, otherwise a collection id
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(null) // { done, total, name } while importing
  const [dropping, setDropping] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [queue, setQueue] = useState(null) // ordered book ids to continue through (collections)

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('title')
  const [filter, setFilter] = useState('all')

  const [selected, setSelected] = useState(() => new Set())
  const [menu, setMenu] = useState(null) // { x, y, above, bookIds }
  const [dialog, setDialog] = useState(null) // { mode: 'create' | 'rename' | 'rename-book', bookIds?, bookId? }
  const [dragId, setDragId] = useState(null)
  const [overId, setOverId] = useState(null)

  const dragDepth = useRef(0)
  const latest = useRef({}) // newest versions of functions, for the window-level listeners

  const refresh = useCallback(async () => {
    const [b, c] = await Promise.all([window.api.listBooks(), window.api.listCollections()])
    setBooks(b)
    setCollections(c.collections)
    setItems(c.items)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  // live import progress from the main process
  useEffect(
    () =>
      window.api.onImportProgress((p) => {
        if (p.done >= p.total) {
          setProgress(null)
          return
        }
        setProgress(p)
        setStatus(`Importing ${p.done + 1} / ${p.total} · ${p.name}`)
      }),
    []
  )

  // ---------- derived data ----------
  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books])

  const { byCollection, membership } = useMemo(() => {
    const byCollection = new Map() // collection id -> ordered book ids
    const membership = new Map() // book id -> Set of collection ids
    for (const it of [...items].sort((a, b) => a.position - b.position)) {
      if (!byCollection.has(it.collection_id)) byCollection.set(it.collection_id, [])
      byCollection.get(it.collection_id).push(it.book_id)
      if (!membership.has(it.book_id)) membership.set(it.book_id, new Set())
      membership.get(it.book_id).add(it.collection_id)
    }
    return { byCollection, membership }
  }, [items])

  const collection = collections.find((c) => c.id === view)

  // the pool of comics we're looking at: one collection (in order) or the whole library
  const scoped = useMemo(() => {
    if (view === null) return books
    return (byCollection.get(view) ?? []).map((id) => booksById.get(id)).filter(Boolean)
  }, [view, books, byCollection, booksById])

  const counts = useMemo(
    () => ({
      all: scoped.length,
      reading: scoped.filter(isReading).length,
      unread: scoped.filter(FILTERS.unread).length,
      finished: scoped.filter(isFinished).length
    }),
    [scoped]
  )

  const recent = useMemo(() => books.filter(isReading).sort(SORTS.read).slice(0, 8), [books])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return scoped
      .filter((b) => FILTERS[filter](b))
      .filter((b) => !q || b.title.toLowerCase().includes(q))
      .sort(SORTS[sort])
  }, [scoped, query, sort, filter])

  // dragging only makes sense when we're showing the whole collection in its own order
  const canReorder = view !== null && sort === 'custom' && filter === 'all' && !query.trim()
  const atTop = view === null && filter === 'all' && !query.trim()

  // ---------- reading: which comic comes next? ----------
  // inside a collection we continue through it; from the main library a comic that
  // lives in exactly one collection continues through that one
  const queueFor = (id) => {
    if (view !== null) return scoped.map((b) => b.id)
    const m = membership.get(id)
    return m && m.size === 1 ? byCollection.get([...m][0]) : null
  }

  const openReader = (id, q = queueFor(id)) => {
    setQueue(q)
    setOpenId(id)
  }

  const nextUp = view !== null ? scoped.find((b) => !isFinished(b)) : null

  const nextBook = useMemo(() => {
    if (openId === null || !queue) return null
    const i = queue.indexOf(openId)
    return i >= 0 ? (booksById.get(queue[i + 1]) ?? null) : null
  }, [openId, queue, booksById])

  const closeReader = () => {
    setOpenId(null)
    setQueue(null)
    refresh()
  }

  // ---------- navigation ----------
  const clearSelection = useCallback(() => setSelected(new Set()), [])

  const openCollection = (id) => {
    setView(id)
    setSort('custom')
    setFilter('all')
    setQuery('')
    clearSelection()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const closeCollection = useCallback(() => {
    setView(null)
    setSort('title')
    setFilter('all')
    setQuery('')
    setSelected(new Set())
  }, [])

  const goHome = () => {
    closeCollection()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // ---------- actions ----------
  const run = async (fn) => {
    setBusy(true)
    setStatus('Importing...')
    try {
      const r = await fn()
      const parts = [`Added ${r.added} book(s)`]
      if (r.collections) parts.push(`${r.collections} collection(s) updated`)
      if (r.skipped) parts.push(`${r.skipped} skipped`)
      setStatus(parts.join(' · '))
      await refresh()
    } catch (err) {
      console.error(err)
      setStatus(`Error: ${err.message}`)
    } finally {
      setProgress(null)
      setBusy(false)
    }
  }
  const importFiles = () => run(window.api.importFiles)
  const importFolder = () => run(window.api.importFolder)

  const addTo = async (cid, ids) => {
    await window.api.addToCollection(cid, ids)
    const name = collections.find((c) => c.id === cid)?.name
    setStatus(`Added ${ids.length} to "${name}"`)
    clearSelection()
    await refresh()
  }

  const removeFrom = async (cid, ids) => {
    await window.api.removeFromCollection(cid, ids)
    clearSelection()
    await refresh()
  }

  const deleteBooks = async (ids) => {
    if (!ids.length) return
    const what =
      ids.length === 1
        ? `"${booksById.get(ids[0])?.title ?? 'this comic'}"`
        : `${ids.length} comics`
    const ok = window.confirm(
      `Delete ${what} from your library?\n\nThe app's copy is removed, along with its progress, rating and collections. The original files you imported stay where they are.`
    )
    if (!ok) return
    const r = await window.api.deleteBooks(ids)
    setStatus(`Deleted ${r.removed} comic(s)`)
    clearSelection()
    await refresh()
  }

  const submitDialog = async (name) => {
    const d = dialog
    setDialog(null)
    if (d.mode === 'create') {
      const r = await window.api.createCollection(name)
      if (r.error) return setStatus(r.error)
      if (d.bookIds?.length) {
        await window.api.addToCollection(r.id, d.bookIds)
        setStatus(`Added ${d.bookIds.length} to "${name}"`)
        clearSelection()
      } else {
        setStatus(`Created "${name}"`)
      }
    } else if (d.mode === 'rename-book') {
      const r = await window.api.updateBook(d.bookId, { title: name })
      if (r.error) setStatus(r.error)
    } else {
      const r = await window.api.renameCollection(view, name)
      if (r.error) setStatus(r.error)
    }
    await refresh()
  }

  const deleteCollection = async () => {
    if (!collection) return
    if (!window.confirm(`Delete "${collection.name}"? The comics stay in your library.`)) return
    await window.api.deleteCollection(collection.id)
    closeCollection()
    await refresh()
  }

  const rate = async (id, n) => {
    setBooks((bs) => bs.map((b) => (b.id === id ? { ...b, rating: n } : b)))
    await window.api.rateBook(id, n)
  }

  latest.current = { run, deleteBooks }

  // ---------- keyboard: Esc backs out, Delete removes the selection ----------
  useEffect(() => {
    const onKey = (e) => {
      if (openId !== null || dialog || menu) return
      if (e.key === 'Escape') {
        if (selected.size > 0) clearSelection()
        else if (view !== null) closeCollection()
      } else if (e.key === 'Delete' && selected.size > 0 && e.target?.tagName !== 'INPUT') {
        latest.current.deleteBooks([...selected])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openId, dialog, menu, selected, view, clearSelection, closeCollection])

  // ---------- drag files / folders onto the window to import them ----------
  useEffect(() => {
    const hasFiles = (e) => e.dataTransfer?.types?.includes('Files')

    const onEnter = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth.current++
      setDropping(true)
    }
    const onOver = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
    const onLeave = (e) => {
      if (!hasFiles(e)) return
      dragDepth.current = Math.max(0, dragDepth.current - 1)
      if (dragDepth.current === 0) setDropping(false)
    }
    const onDrop = (e) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      dragDepth.current = 0
      setDropping(false)
      const paths = Array.from(e.dataTransfer.files)
        .map((f) => window.api.getPathForFile(f))
        .filter(Boolean)
      if (paths.length) latest.current.run(() => window.api.importPaths(paths))
    }

    window.addEventListener('dragenter', onEnter)
    window.addEventListener('dragover', onOver)
    window.addEventListener('dragleave', onLeave)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragenter', onEnter)
      window.removeEventListener('dragover', onOver)
      window.removeEventListener('dragleave', onLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [])

  // ---------- selection + context menu ----------
  const handleCardClick = (e, book) => {
    if (e.ctrlKey || e.metaKey || selected.size > 0) {
      setSelected((prev) => {
        const next = new Set(prev)
        if (next.has(book.id)) next.delete(book.id)
        else next.add(book.id)
        return next
      })
    } else {
      openReader(book.id)
    }
  }

  const handleContext = (e, book) => {
    const ids = selected.has(book.id) ? [...selected] : [book.id]
    setMenu({ x: e.clientX, y: e.clientY, bookIds: ids })
  }

  const openSelectionMenu = (e) => {
    const r = e.currentTarget.getBoundingClientRect()
    setMenu({ x: r.left, y: r.top - 8, above: true, bookIds: [...selected] })
  }

  const menuItems = (bookIds) => {
    const list = [{ header: true, label: 'Add to collection' }]
    for (const c of collections) {
      const all = bookIds.every((id) => membership.get(id)?.has(c.id))
      list.push({
        label: c.name,
        checked: all,
        onClick: () => (all ? removeFrom(c.id, bookIds) : addTo(c.id, bookIds))
      })
    }
    list.push({ label: 'New collection…', onClick: () => setDialog({ mode: 'create', bookIds }) })
    if (view !== null) {
      list.push({ divider: true })
      list.push({ label: 'Remove from this collection', onClick: () => removeFrom(view, bookIds) })
    }
    list.push({ divider: true })
    if (bookIds.length === 1) {
      list.push({
        label: 'Rename…',
        onClick: () => setDialog({ mode: 'rename-book', bookId: bookIds[0] })
      })
    }
    list.push({
      label: bookIds.length > 1 ? `Delete ${bookIds.length} from library…` : 'Delete from library…',
      onClick: () => deleteBooks(bookIds)
    })
    return list
  }

  // ---------- drag to reorder ----------
  const handleDrop = async (targetId) => {
    const from = dragId
    setDragId(null)
    setOverId(null)
    if (from === null || from === targetId) return

    const ids = scoped.map((b) => b.id)
    const a = ids.indexOf(from)
    const b = ids.indexOf(targetId)
    if (a < 0 || b < 0) return
    ids.splice(b, 0, ids.splice(a, 1)[0])

    // update the screen immediately, then save
    setItems((prev) =>
      prev.map((it) =>
        it.collection_id === view ? { ...it, position: ids.indexOf(it.book_id) } : it
      )
    )
    try {
      await window.api.reorderCollection(view, ids)
    } catch (err) {
      console.error(err)
      refresh()
    }
  }

  const renderCard = (b, i, { ordered = false } = {}) => (
    <BookCard
      key={b.id}
      book={b}
      index={i}
      order={ordered ? i + 1 : undefined}
      selected={selected.has(b.id)}
      reorderable={ordered}
      dragging={dragId === b.id}
      dropTarget={ordered && dragId !== null && dragId !== b.id && overId === b.id}
      onClick={handleCardClick}
      onContext={handleContext}
      onRate={rate}
      onDragStart={setDragId}
      onDragOver={(e, id) => {
        if (dragId !== null) {
          e.preventDefault()
          setOverId(id)
        }
      }}
      onDrop={handleDrop}
      onDragEnd={() => {
        setDragId(null)
        setOverId(null)
      }}
    />
  )

  const activeLabel = STATS.find((s) => s.key === filter).label
  const closeMenu = useCallback(() => setMenu(null), [])
  const importPct = progress ? Math.round((progress.done / progress.total) * 100) : 0

  return (
    <div className={`shell ${openId !== null ? 'paused' : ''}`}>
      <div className="bg">
        <i className="blob b1" />
        <i className="blob b2" />
        <i className="blob b3" />
      </div>
      <div className="titlebar" />

      <Sidebar
        busy={busy}
        onHome={goHome}
        onImportFiles={importFiles}
        onImportFolder={importFolder}
      />

      <main className="main">
        <header className="glass topbar">
          <h1>Library</h1>
          <div className="search">
            <Search size={18} />
            <input
              className="field"
              type="text"
              placeholder="Search titles..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select className="field" value={sort} onChange={(e) => setSort(e.target.value)}>
            {view !== null && <option value="custom">Your order</option>}
            <option value="title">Title (A-Z)</option>
            <option value="added">Recently added</option>
            <option value="read">Recently read</option>
            <option value="rating">Highest rated</option>
          </select>
          <span className={`status ${busy && !progress ? 'busy' : ''}`}>{status}</span>
          {progress && (
            <div className="import-bar">
              <span style={{ width: `${importPct}%` }} />
            </div>
          )}
        </header>

        {view !== null && collection && (
          <div className="glass hero">
            <button className="btn" onClick={closeCollection}>
              <ArrowLeft size={16} /> Library
            </button>
            <div className="hero-text">
              <h2>{collection.name}</h2>
              <span>
                {scoped.length} comic{scoped.length === 1 ? '' : 's'} · {counts.finished} finished
              </span>
            </div>
            <div className="hero-actions">
              {nextUp && (
                <button className="btn btn-primary" onClick={() => openReader(nextUp.id)}>
                  <Play size={16} /> {nextUp.last_read ? 'Continue' : 'Start reading'}
                </button>
              )}
              <button className="btn" title="Rename" onClick={() => setDialog({ mode: 'rename' })}>
                <Pencil size={16} />
              </button>
              <button className="btn" title="Delete collection" onClick={deleteCollection}>
                <Trash2 size={16} />
              </button>
            </div>
          </div>
        )}

        <section className="stats">
          {STATS.map((s, i) => (
            <StatCard
              key={s.key}
              index={i}
              label={s.label}
              icon={s.icon}
              tint={s.tint}
              value={counts[s.key]}
              active={filter === s.key}
              onClick={() => setFilter(s.key)}
            />
          ))}
        </section>

        {atTop && books.length > 0 && (
          <>
            <div className="section-head">
              <h2>Collections</h2>
              <span>{collections.length}</span>
            </div>
            <div className="row">
              {collections.map((c, i) => {
                const ids = byCollection.get(c.id) ?? []
                const covers = ids
                  .slice(0, 3)
                  .map((id) => booksById.get(id)?.cover_url)
                  .filter(Boolean)
                return (
                  <CollectionTile
                    key={c.id}
                    index={i}
                    name={c.name}
                    count={ids.length}
                    covers={covers}
                    onOpen={() => openCollection(c.id)}
                  />
                )
              })}
              <div className="glass ctile new" onClick={() => setDialog({ mode: 'create' })}>
                <Plus size={30} />
                <span>New collection</span>
              </div>
            </div>
          </>
        )}

        {atTop && recent.length > 0 && (
          <>
            <div className="section-head">
              <h2>Continue reading</h2>
            </div>
            <div className="row">{recent.map((b, i) => renderCard(b, i))}</div>
          </>
        )}

        <div className="section-head">
          <h2>{canReorder ? 'Reading order' : activeLabel}</h2>
          <span>
            {canReorder
              ? 'Drag to reorder · Ctrl+click to select · Right-click for more'
              : `${visible.length} of ${scoped.length}`}
          </span>
        </div>

        {books.length === 0 ? (
          <div className="glass empty">
            <Library size={44} />
            <h3>Your library is empty</h3>
            <p>
              Drop comics or folders onto this window, or use the buttons below. A folder becomes a
              collection.
            </p>
            <div className="actions">
              <button className="btn btn-primary" onClick={importFiles}>
                <FilePlus2 size={16} /> Import files
              </button>
              <button className="btn" onClick={importFolder}>
                <FolderPlus size={16} /> Import folder
              </button>
            </div>
          </div>
        ) : scoped.length === 0 ? (
          <div className="glass empty">
            <FolderPlus size={44} />
            <h3>This collection is empty</h3>
            <p>
              Go back to the library, then right-click a comic (or Ctrl+click several) to add them.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <p style={{ color: 'var(--text-dim)' }}>No comics match.</p>
        ) : (
          <div className="grid">
            {visible.map((b, i) => renderCard(b, i, { ordered: canReorder }))}
          </div>
        )}
      </main>

      {selected.size > 0 && (
        <div className="glass selbar">
          <span>{selected.size} selected</span>
          <button className="btn" onClick={openSelectionMenu}>
            <FolderPlus size={16} /> Add to collection
          </button>
          {view !== null && (
            <button className="btn" onClick={() => removeFrom(view, [...selected])}>
              <FolderMinus size={16} /> Remove
            </button>
          )}
          <button
            className="btn"
            title="Delete from library"
            onClick={() => deleteBooks([...selected])}
          >
            <Trash2 size={16} />
          </button>
          <button className="btn" title="Clear selection" onClick={clearSelection}>
            <X size={16} />
          </button>
        </div>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          above={menu.above}
          items={menuItems(menu.bookIds)}
          onClose={closeMenu}
        />
      )}

      {dialog && (
        <NameDialog
          title={
            dialog.mode === 'create'
              ? 'New collection'
              : dialog.mode === 'rename-book'
                ? 'Rename comic'
                : 'Rename collection'
          }
          initial={
            dialog.mode === 'rename-book'
              ? (booksById.get(dialog.bookId)?.title ?? '')
              : dialog.mode === 'rename'
                ? (collection?.name ?? '')
                : ''
          }
          placeholder={dialog.mode === 'rename-book' ? 'Title' : 'Collection name'}
          maxLength={dialog.mode === 'rename-book' ? 200 : 80}
          confirmLabel={dialog.mode === 'create' ? 'Create' : 'Rename'}
          onSubmit={submitDialog}
          onCancel={() => setDialog(null)}
        />
      )}

      {dropping && (
        <div className="dropzone">
          <div className="glass dropzone-card">
            <Upload size={44} />
            <h3>Drop to import</h3>
            <p>Comics, PDFs and EPUBs. A dropped folder becomes a collection.</p>
          </div>
        </div>
      )}

      {openId !== null && (
        <Reader
          key={openId}
          bookId={openId}
          book={booksById.get(openId)}
          nextBook={nextBook}
          onNext={() => nextBook && setOpenId(nextBook.id)}
          onRate={rate}
          onClose={closeReader}
        />
      )}
    </div>
  )
}

export default App
