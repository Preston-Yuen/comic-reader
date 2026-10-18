import { useEffect, useRef, useState } from 'react'

function NameDialog({
  title,
  initial = '',
  placeholder = 'Collection name',
  maxLength = 80,
  confirmLabel = 'Save',
  onSubmit,
  onCancel
}) {
  const [value, setValue] = useState(initial)
  const ref = useRef(null)

  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])

  const submit = () => {
    const v = value.trim()
    if (v) onSubmit(v)
  }

  return (
    <div className="scrim" onClick={onCancel}>
      <div className="glass dialog" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        <input
          ref={ref}
          className="field"
          value={value}
          maxLength={maxLength}
          placeholder={placeholder}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            if (e.key === 'Escape') onCancel()
          }}
        />
        <div className="dialog-actions">
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default NameDialog
