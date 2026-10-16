import { Library, FilePlus2, FolderPlus, Settings } from 'lucide-react'

function Sidebar({ busy, onHome, onImportFiles, onImportFolder }) {
  return (
    <aside className="glass sidebar">
      <div className="logo">C</div>
      <button className="nav-btn active" data-tip="Library" onClick={onHome}>
        <Library size={22} />
      </button>
      <button className="nav-btn" data-tip="Import files" disabled={busy} onClick={onImportFiles}>
        <FilePlus2 size={22} />
      </button>
      <button className="nav-btn" data-tip="Import folder" disabled={busy} onClick={onImportFolder}>
        <FolderPlus size={22} />
      </button>
      <div className="spacer" />
      <button className="nav-btn" data-tip="Settings (soon)" disabled>
        <Settings size={22} />
      </button>
    </aside>
  )
}

export default Sidebar
