import { Option, UnitInput } from './inspector'

/** How the plan is shown and what the pointer sticks to: always at hand, one line. */
export function CanvasControls({
  showGrid,
  onShowGrid,
  snapEnabled,
  onSnapEnabled,
  showScaleBar,
  onShowScaleBar,
  gridStepM,
  onGridStepM,
}: {
  showGrid: boolean
  onShowGrid: (on: boolean) => void
  snapEnabled: boolean
  onSnapEnabled: (on: boolean) => void
  showScaleBar: boolean
  onShowScaleBar: (on: boolean) => void
  gridStepM: number
  onGridStepM: (stepM: number) => void
}) {
  return (
    <div className="flex items-center gap-1.5 border-b border-slate-200 px-5 py-3">
      <Option pressed={showGrid} onClick={() => onShowGrid(!showGrid)} title="Show the grid">
        Grid
      </Option>
      <Option
        pressed={snapEnabled}
        onClick={() => onSnapEnabled(!snapEnabled)}
        title="Snap to the grid while drawing and dragging"
      >
        Snap
      </Option>
      <label className="ml-1 flex items-center gap-2 text-[13px] text-slate-500">
        every
        <UnitInput
          unit="m"
          className="w-20"
          min="0.25"
          step="0.25"
          aria-label="Grid size in meters"
          value={gridStepM}
          onChange={(e) => onGridStepM(Math.max(Number(e.target.value) || 0, 0.25))}
        />
      </label>
      <span className="ml-auto" />
      <Option
        pressed={showScaleBar}
        onClick={() => onShowScaleBar(!showScaleBar)}
        title="Show the scale bar"
      >
        Scale
      </Option>
    </div>
  )
}
