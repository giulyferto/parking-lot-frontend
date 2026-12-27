import { useMemo, useState } from 'react'
import { COLUMN_DEFAULT_RADIUS_M, ELEMENT_LABELS } from '../../../components/FloorMap/floorElementStyles'
import { bboxOfElement } from '../../../components/FloorMap/floorElements'
import { formatMeters, polygonArea, polylineLength, unionBbox } from '../../../components/FloorMap/geometry'
import type { FloorElement, FloorElementKind } from '../../../types'
import { ElementThumb } from './ElementThumb'
import { RemoveButton } from './inspector'

const KIND_ORDER: FloorElementKind[] = ['BOUNDARY', 'ENTRANCE', 'STREET', 'WALL', 'COLUMN', 'LABEL']
const PLURAL: Record<FloorElementKind, string> = {
  BOUNDARY: 'Boundaries',
  ENTRANCE: 'Entrances',
  STREET: 'Streets',
  WALL: 'Walls',
  COLUMN: 'Columns',
  LABEL: 'Labels',
}
/** More of a kind than this start folded, so walls don't bury everything else. */
const FOLD_ABOVE = 3

function measure(el: FloorElement): string {
  const g = el.geometry
  if (g.type === 'Polygon') return `${Math.round(polygonArea(g.coordinates))} m²`
  if (g.type === 'LineString') return formatMeters(polylineLength(g.coordinates))
  return el.kind === 'COLUMN'
    ? formatMeters((el.style?.radiusM ?? COLUMN_DEFAULT_RADIUS_M) * 2)
    : ''
}

export function ElementList({
  elements,
  selectedIds,
  onSelect,
  onDelete,
}: {
  elements: FloorElement[]
  selectedIds: ReadonlySet<string>
  onSelect: (id: string) => void
  onDelete: (id: string) => void
}) {
  const [toggled, setToggled] = useState<ReadonlySet<FloorElementKind>>(new Set())
  const box = useMemo(() => unionBbox(elements.map(bboxOfElement)), [elements])
  const boundary = elements.find((e) => e.kind === 'BOUNDARY')

  if (elements.length === 0 || !box) {
    return (
      <p className="text-sm leading-relaxed text-slate-500">
        Nothing drawn yet. Start with Boundary, in the bar above the plan.
      </p>
    )
  }

  const row = (el: FloorElement) => {
    const name = el.style?.label || ELEMENT_LABELS[el.kind]
    const selected = selectedIds.has(el.id)
    return (
      <li
        key={el.id}
        className={`group flex items-center rounded-md pr-1 transition-colors ${
          selected ? 'bg-blue-50' : 'hover:bg-slate-50'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelect(el.id)}
          aria-pressed={selected}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <ElementThumb element={el} boundary={boundary} box={box} />
          <span
            className={`min-w-0 flex-1 truncate text-sm font-medium ${
              selected ? 'text-blue-800' : 'text-slate-800'
            }`}
          >
            {name}
          </span>
          <span className="shrink-0 translate-y-px font-sign text-sm tabular-nums text-slate-500">{measure(el)}</span>
        </button>
        <RemoveButton label={`Delete ${name.toLowerCase()}`} onClick={() => onDelete(el.id)} />
      </li>
    )
  }

  return (
    <ul className="-mx-2">
      {KIND_ORDER.map((kind) => {
        const group = elements.filter((e) => e.kind === kind)
        if (group.length <= FOLD_ABOVE) return group.map(row)
        const open = toggled.has(kind) || group.some((e) => selectedIds.has(e.id))
        return (
          <li key={kind}>
            <button
              type="button"
              aria-expanded={open}
              onClick={() =>
                setToggled((prev) => {
                  const next = new Set(prev)
                  if (!next.delete(kind)) next.add(kind)
                  return next
                })
              }
              className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 text-left text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"
            >
              <span className="grid w-11 shrink-0 place-items-center">
                <svg
                  viewBox="0 0 12 12"
                  className={`h-3 w-3 text-slate-500 transition-transform ${open ? 'rotate-90' : ''}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.8}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 2l4 4-4 4" />
                </svg>
              </span>
              <span className="flex-1">{PLURAL[kind]}</span>
              <span className="translate-y-px pr-9 font-sign tabular-nums text-slate-500">{group.length}</span>
            </button>
            {open && <ul>{group.map(row)}</ul>}
          </li>
        )
      })}
    </ul>
  )
}
