import type { InputHTMLAttributes, ReactNode } from 'react'
import { compactField } from './styles'

/* Building blocks for the floor editor's sidebar. */

const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600'

/** One full-width band of the sidebar, separated from the next by a rule. */
export function Section({
  title,
  action,
  children,
}: {
  title: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="border-b border-slate-200 px-5 py-4 last:border-b-0">
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
        <h2 className="min-w-0 truncate font-sign text-base font-semibold text-slate-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

/** A property: name on the left, its control lined up on the right. */
export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-9 items-center justify-between gap-4 text-sm text-slate-600">
      <span>{label}</span>
      {children}
    </label>
  )
}

/** Same as Row for a group of buttons, which a <label> can't wrap. */
export function GroupRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="py-1.5">
      <p className="mb-1.5 text-sm text-slate-600">{label}</p>
      {children}
    </div>
  )
}

export function UnitInput({
  unit,
  className = 'w-24',
  ...props
}: { unit: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <span className={`relative inline-block ${className}`}>
      <input type="number" {...props} className={`${compactField} w-full pr-7`} />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center pt-1 font-sign text-sm text-slate-400">
        {unit}
      </span>
    </span>
  )
}

export function CheckRow({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-slate-600">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-blue-600"
      />
      {label}
    </label>
  )
}

/** A small pressable option; `pressed` marks the current one. */
export function Option({
  pressed,
  children,
  ...props
}: {
  pressed: boolean
  children: ReactNode
  onClick: () => void
  title?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      {...props}
      className={`inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium transition-colors ${focusRing} ${
        pressed
          ? 'border-blue-600 bg-blue-50 text-blue-800'
          : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
      }`}
    >
      {children}
    </button>
  )
}

export function TextButton({
  tone = 'neutral',
  ...props
}: {
  tone?: 'neutral' | 'danger' | 'accent'
  children: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  const color = {
    neutral: 'text-slate-500 hover:bg-slate-100 hover:text-slate-800',
    accent: 'text-blue-700 hover:bg-blue-50',
    danger: 'text-red-700 hover:bg-red-50',
  }[tone]
  return (
    <button
      type="button"
      {...props}
      className={`-mx-2 shrink-0 rounded-md px-2 py-1 text-[13px] font-medium transition-colors disabled:opacity-40 ${color} ${focusRing}`}
    />
  )
}

export function RemoveButton({
  label,
  onClick,
  className = '',
}: {
  label: string
  onClick: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700 ${focusRing} ${className}`}
    >
      <svg
        viewBox="0 0 20 20"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3.5 5.5h13M8 5.5V3.8h4v1.7M5.2 5.5l.7 10.7h8.2l.7-10.7M8.4 8.6v4.6M11.6 8.6v4.6" />
      </svg>
    </button>
  )
}

export function RotateRow({ onRotate }: { onRotate: (deg: number) => void }) {
  return (
    <GroupRow label="Rotate">
      <div className="flex gap-1.5">
        {[-90, -15, 15, 90].map((deg) => (
          <Option
            key={deg}
            pressed={false}
            onClick={() => onRotate(deg)}
            title={deg === 90 ? 'Shortcut: R' : deg === -90 ? 'Shortcut: Shift + R' : undefined}
          >
            {deg > 0 ? '+' : '−'}
            {Math.abs(deg)}°
          </Option>
        ))}
      </div>
    </GroupRow>
  )
}
