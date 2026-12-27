import { useEffect } from 'react'
import { COLUMN_DEFAULT_RADIUS_M, ELEMENT_COLORS, ELEMENT_LABELS } from '../../../components/FloorMap/floorElementStyles'
import { streetLanes, streetRadius } from '../../../components/FloorMap/floorElements'
import { minVertices } from '../../../components/FloorMap/geometry'
import type { FloorPlanEditorBag } from '../../../components/FloorMap/useFloorPlanEditor'
import type { FloorElement } from '../../../types'
import { ColumnShapePicker } from './ColumnSetupPopover'
import { GroupRow, RemoveButton, RotateRow, Row, Section, TextButton, UnitInput } from './inspector'
import { LanePicker } from './StreetSetupPopover'
import { compactField } from './styles'

const swatch =
  'h-8 w-12 cursor-pointer rounded-md border border-slate-300 bg-white p-0.5 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600'

/** Everything about the one element being edited. Changes apply as they're made. */
export function ElementEditor({
  editor,
  element,
  onRotate,
}: {
  editor: FloorPlanEditorBag
  element: FloorElement
  /** Left out for elements that turning wouldn't change. */
  onRotate?: (deg: number) => void
}) {
  const { kind, style } = element
  const coords =
    element.geometry.type === 'Point'
      ? [element.geometry.coordinates]
      : element.geometry.coordinates
  const removable = coords.length > minVertices(element.geometry)
  const isStreet = kind === 'STREET'
  const isBoundary = kind === 'BOUNDARY'

  // Closing the panel with the picker still focused doesn't fire its blur.
  const { setStrokePreview } = editor
  useEffect(() => () => setStrokePreview(false), [setStrokePreview])

  return (
    <Section
      title={ELEMENT_LABELS[kind]}
      action={<TextButton onClick={() => editor.selectElement(null)}>Close</TextButton>}
    >
      {(kind === 'LABEL' || kind === 'ENTRANCE') && (
        <Row label={kind === 'ENTRANCE' ? 'Name' : 'Text'}>
          <input
            type="text"
            defaultValue={style?.label ?? ''}
            placeholder={kind === 'ENTRANCE' ? 'Entrance' : undefined}
            onBlur={(e) =>
              e.target.value !== (style?.label ?? '') &&
              editor.updateSelectedStyle({ label: e.target.value })
            }
            className={`${compactField} w-44`}
          />
        </Row>
      )}
      {isStreet && (
        <GroupRow label="Lanes">
          <LanePicker
            value={streetLanes(element)}
            onChange={(lanes) => editor.updateSelectedStyle({ lanes })}
          />
        </GroupRow>
      )}
      {(isStreet || isBoundary) && (
        <Row label={isBoundary ? 'Wall thickness' : 'Width'}>
          <UnitInput
            unit="m"
            min={isBoundary ? '0.1' : '0.5'}
            step={isBoundary ? '0.05' : '0.5'}
            defaultValue={style?.widthM ?? ''}
            placeholder={isBoundary ? '0.3' : '7'}
            onBlur={(e) => {
              const widthM = Number(e.target.value)
              if (widthM > 0 && widthM !== style?.widthM) editor.updateSelectedStyle({ widthM })
            }}
          />
        </Row>
      )}
      {isStreet && coords.length > 2 && (
        <Row label="Curve radius">
          <UnitInput
            key={streetRadius(element)}
            unit="m"
            min="0"
            step="0.5"
            defaultValue={streetRadius(element)}
            onBlur={(e) => {
              const radiusM = Number(e.target.value)
              if (e.target.value && radiusM >= 0 && radiusM !== streetRadius(element)) {
                editor.updateSelectedStyle({ radiusM })
              }
            }}
          />
        </Row>
      )}
      {kind === 'COLUMN' && (
        <>
          <GroupRow label="Shape">
            <ColumnShapePicker
              value={style?.shape ?? 'circle'}
              onChange={(shape) => editor.updateSelectedStyle({ shape })}
            />
          </GroupRow>
          <Row label={style?.shape === 'square' ? 'Side' : 'Diameter'}>
            <UnitInput
              unit="m"
              min="0.1"
              step="0.1"
              defaultValue={(style?.radiusM ?? COLUMN_DEFAULT_RADIUS_M) * 2}
              onBlur={(e) => {
                const radiusM = Number(e.target.value) / 2
                if (radiusM > 0 && radiusM !== (style?.radiusM ?? COLUMN_DEFAULT_RADIUS_M)) {
                  editor.updateSelectedStyle({ radiusM })
                }
              }}
            />
          </Row>
        </>
      )}
      {kind !== 'ENTRANCE' && kind !== 'WALL' && (
        <Row label="Fill color">
          <input
            type="color"
            value={hexOr(style?.fill, hexOr(ELEMENT_COLORS[kind].fill, '#e2e8f0'))}
            onChange={(e) => editor.updateSelectedStyle({ fill: e.target.value })}
            className={swatch}
          />
        </Row>
      )}
      <Row label={kind === 'WALL' || kind === 'ENTRANCE' ? 'Color' : 'Edge color'}>
        <input
          type="color"
          value={hexOr(style?.stroke, hexOr(ELEMENT_COLORS[kind].stroke, '#0f172a'))}
          onClick={(e) => {
            // Safari doesn't focus color inputs on click, and blur ends the preview.
            e.currentTarget.focus()
            setStrokePreview(true)
          }}
          onChange={(e) => {
            setStrokePreview(true)
            editor.updateSelectedStyle({ stroke: e.target.value })
          }}
          onBlur={() => setStrokePreview(false)}
          className={swatch}
        />
      </Row>

      {onRotate && <RotateRow onRotate={onRotate} />}

      <details className="group mt-1 text-sm">
        <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between [&::-webkit-details-marker]:hidden rounded-md text-slate-600 focus-visible:outline-2 focus-visible:outline-blue-600">
          <span className="flex items-center gap-2">
            Position
            <svg
              viewBox="0 0 12 12"
              className="h-2.5 w-2.5 text-slate-500 transition-transform group-open:rotate-90"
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
          <span className="translate-y-px font-sign tabular-nums text-slate-500">
            {coords.length} {coords.length === 1 ? 'point' : 'points'}
          </span>
        </summary>
        <ol className="max-h-48 overflow-y-auto">
          {coords.map((c, i) => (
            <li
              key={i}
              className="flex min-h-8 items-center gap-4 font-sign tabular-nums text-slate-700"
            >
              <span className="w-5 text-right text-slate-400">{i + 1}</span>
              <span className="w-20">x {c[0].toFixed(2)}</span>
              <span className="flex-1">y {c[1].toFixed(2)}</span>
              {removable && (
                <RemoveButton label={`Remove point ${i + 1}`} onClick={() => editor.removeVertex(i)} />
              )}
            </li>
          ))}
        </ol>
      </details>

      <div className="mt-2">
        <TextButton tone="danger" onClick={editor.deleteSelected}>
          Delete {ELEMENT_LABELS[kind].toLowerCase()}
        </TextButton>
      </div>
    </Section>
  )
}

function hexOr(value: string | undefined, fallback: string): string {
  return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback
}
