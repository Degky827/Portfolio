import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function PasswordInput({
  label,
  value,
  onChange,
  error,
  disabled = false,
  required = false,
  autoComplete = 'current-password',
  placeholder = '',
  hint,
}) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  const errorId = `${id}-error`
  const hintId = `${id}-hint`

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          disabled={disabled}
          required={required}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={`w-full rounded-xl border bg-white px-4 py-3 pr-12 text-gray-900 focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50 dark:bg-slate-800 dark:text-white ${
            error ? 'border-red-500' : 'border-gray-300 dark:border-slate-700'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((previous) => !previous)}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
      {error && <p id={errorId} className="mt-1 text-xs text-red-500">{error}</p>}
      {!error && hint && <p id={hintId} className="mt-1 text-xs text-gray-500 dark:text-gray-400">{hint}</p>}
    </div>
  )
}
