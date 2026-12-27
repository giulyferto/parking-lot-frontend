import type { FloorPlanEditorBag } from '../../../components/FloorMap/useFloorPlanEditor'
import { streetSetupWidth } from '../../../components/FloorMap/floorPlanEditor/types'
import { Eyebrow } from '../../../components/ui'
import { btn, field } from '../../../components/styles'
import { microLabel } from './styles'

const LANE_OPTIONS = [1, 2, 3]

export function LanePicker({
  value,
  onChange,
}: {
  value: number
  onChange: (lanes: number) => void
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {LANE_OPTIONS.map((lanes) => {
        const active = value === lanes
        return (
          <button
            key={lanes}
            type="button"
            onClick={() => onChange(lanes)}
            aria-pressed={active}
            className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
              active
                ? 'border-blue-600 bg-blue-50 text-blue-800'
                : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
            }`}
          >
            {lanes} {lanes === 1 ? 'lane' : 'lanes'}
          </button>
        )
      })}
    </div>
  )
}

/**
 * The street tool's lanes, width and curve radius, asked up front as a popover
 * anchored to the toolbar button (like ColumnSetupPopover) so the preview on
 * the map is already the real size. Kept for the next street until changed.
 */
export function StreetSetupPopover({
  editor,
  onClose,
}: {
  editor: FloorPlanEditorBag
  onClose: () => void
}) {
  const { lanes, widthM, radiusM } = editor.streetSetup
  // An empty field means "auto"; its placeholder shows the value that will be used.
  const parse = (raw: string) => (raw === '' ? null : Math.max(0, Number(raw)))

  return (
    <>
      <div className="fixed inset-0 z-20" onClick={onClose} />
      <div className="absolute left-0 top-full z-30 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-4 text-left shadow-lg">
        <div className="mb-3 flex items-center justify-between">
          <Eyebrow>Set up the street</Eyebrow>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-slate-400 hover:text-slate-600"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 text-sm text-slate-600">
          <div>
            <span className={microLabel}>Lanes</span>
            <LanePicker value={lanes} onChange={(n) => editor.setStreetSetup({ lanes: n })} />
          </div>

          <label className="block">
            <span className={microLabel}>Total width (m)</span>
            <input
              type="number"
              min="0.5"
              step="0.5"
              value={widthM ?? ''}
              placeholder={`Auto (${streetSetupWidth({ lanes, widthM: null, radiusM })})`}
              onChange={(e) => editor.setStreetSetup({ widthM: parse(e.target.value) })}
              className={`${field} px-2 py-1.5`}
            />
          </label>

          <label className="block">
            <span className={microLabel}>Curve radius (m)</span>
            <input
              type="number"
              min="0"
              step="0.5"
              value={radiusM ?? ''}
              placeholder={`Auto (${streetSetupWidth(editor.streetSetup)})`}
              onChange={(e) => editor.setStreetSetup({ radiusM: parse(e.target.value) })}
              className={`${field} px-2 py-1.5`}
            />
          </label>
        </div>

        <button type="button" onClick={onClose} className={`${btn.primary} mt-4 w-full`}>
          Start placing →
        </button>
      </div>
    </>
  )
}
