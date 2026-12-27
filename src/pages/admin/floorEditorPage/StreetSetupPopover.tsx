import type { FloorPlanEditorBag } from '../../../components/FloorMap/useFloorPlanEditor'
import { Eyebrow } from '../../../components/ui'
import { btn, field } from '../../../components/styles'
import { microLabel } from './styles'

const WIDTH_PRESETS: Array<[string, number]> = [
  ['1 lane', 3.5],
  ['2 lanes', 7],
  ['3 lanes', 10.5],
]

/**
 * The street tool's width, asked up front as a popover anchored to the toolbar
 * button (like ColumnSetupPopover) so the preview on the map is already the
 * real size. Kept for the next street until it's changed.
 */
export function StreetSetupPopover({
  editor,
  onClose,
}: {
  editor: FloorPlanEditorBag
  onClose: () => void
}) {
  const { widthM } = editor.streetSetup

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
          <div className="grid grid-cols-3 gap-2">
            {WIDTH_PRESETS.map(([label, preset]) => {
              const active = widthM === preset
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => editor.setStreetSetup({ widthM: preset })}
                  aria-pressed={active}
                  className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-blue-200 bg-blue-50 text-blue-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                  <span className="block font-mono text-[10px] font-normal">{preset} m</span>
                </button>
              )
            })}
          </div>

          <label className="block">
            <span className={microLabel}>Width (m)</span>
            <input
              type="number"
              min="1"
              step="0.5"
              value={widthM || ''}
              onChange={(e) => editor.setStreetSetup({ widthM: Number(e.target.value) || 0 })}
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
