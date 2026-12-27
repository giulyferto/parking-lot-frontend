import type { SpotRowToolBag } from '../../../components/FloorMap/useSpotRowTool'
import { btn } from '../../../components/styles'
import { VEHICLE_LABELS } from './constants'
import { CheckRow, GroupRow, Option, Row, Section, TextButton } from './inspector'
import { compactField } from './styles'

export function SpotRowPanel({
  tool,
  onDone,
  onEditSetup,
}: {
  tool: SpotRowToolBag
  onDone: () => void
  onEditSetup: () => void
}) {
  const { params, placements } = tool
  const sinPhi = Math.max(Math.sin((params.angleDeg * Math.PI) / 180), 1e-3)
  const pitch = params.stallWidthM / sinPhi
  const first = placements[0]?.code
  const last = placements[placements.length - 1]?.code
  const num = (raw: string) => (raw === '' ? 0 : Number(raw))

  const status = tool.phase !== 'ready' ? null : tool.busy || !tool.synced ? 'Saving…' : 'Saved'

  return (
    <Section
      title="Parking row"
      action={status && <span className="text-[13px] text-slate-500">{status}</span>}
    >
      {tool.phase === 'idle' ? (
        <p className="mb-2 text-sm leading-relaxed text-slate-600">
          Click where the row starts, then where it ends. The bays go to the side where they fit.
        </p>
      ) : (
        <p className="mb-2 font-sign text-sm tabular-nums text-slate-900">
          {placements.length} {placements.length === 1 ? 'bay' : 'bays'}
          {placements.length > 1 && `, ${first} to ${last}`}
          {placements.length === 1 && `, ${first}`}
          <span className="text-slate-500"> along {(placements.length * pitch).toFixed(1)} m</span>
        </p>
      )}

      <div className="flex min-h-9 items-center justify-between gap-4 text-sm text-slate-600">
        <span>
          {VEHICLE_LABELS[params.vehicleType]}, {params.stallWidthM} × {params.stallDepthM} m at{' '}
          {params.angleDeg}°
        </span>
        <TextButton tone="accent" onClick={onEditSetup}>
          Change
        </TextButton>
      </div>

      {tool.phase !== 'idle' && (
        <>
          <CheckRow
            label="Fill the whole line"
            checked={params.autoFill}
            onChange={(autoFill) => tool.setParams({ autoFill })}
          />
          {params.autoFill ? (
            tool.leftoverM >= 0.05 && (
              <p className="-mt-1 mb-1 pl-6.5 text-[13px] text-slate-500">
                {tool.leftoverM.toFixed(2)} m left over
              </p>
            )
          ) : (
            <Row label="Number of bays">
              <input
                type="number"
                min="1"
                step="1"
                value={params.count}
                onChange={(e) => tool.setParams({ count: num(e.target.value) })}
                className={`${compactField} w-24`}
              />
            </Row>
          )}
          {params.angleDeg !== 90 && (
            <CheckRow
              label="Lean the other way"
              checked={params.flip}
              onChange={(flip) => tool.setParams({ flip })}
            />
          )}
          <div className="py-1.5">
            <Option pressed={false} onClick={tool.switchSide} title="Shortcut: F">
              Switch side
            </Option>
          </div>
        </>
      )}

      <GroupRow label="Numbering">
        <div className="grid grid-cols-3 gap-2 text-[13px] text-slate-500">
          <label>
            Prefix
            <input
              type="text"
              value={params.codePrefix}
              onChange={(e) => tool.setParams({ codePrefix: e.target.value })}
              placeholder="A-"
              className={`${compactField} mt-1 w-full`}
            />
          </label>
          <label>
            From
            <input
              type="number"
              min="0"
              step="1"
              value={params.codeStart ?? ''}
              placeholder={String(tool.startNumber)}
              title="Empty = the first number where the whole row fits"
              onChange={(e) =>
                tool.setParams({ codeStart: e.target.value === '' ? null : Number(e.target.value) })
              }
              className={`${compactField} mt-1 w-full`}
            />
          </label>
          <label>
            Digits
            <input
              type="number"
              min="0"
              step="1"
              value={params.codePad}
              onChange={(e) => tool.setParams({ codePad: num(e.target.value) })}
              className={`${compactField} mt-1 w-full`}
            />
          </label>
        </div>
      </GroupRow>
      {params.codeStart != null && tool.startNumber !== params.codeStart && (
        <p className="text-[13px] leading-snug text-amber-700">
          Numbers from {params.codeStart} are taken, so the row starts at {tool.startNumber}.
        </p>
      )}
      <CheckRow
        label="Number from the other end"
        checked={params.reverseCodes}
        onChange={(reverseCodes) => tool.setParams({ reverseCodes })}
      />

      <div className="mt-3 flex items-center gap-4">
        <button
          type="button"
          disabled={tool.busy}
          onClick={async () => {
            await tool.finish()
            onDone()
          }}
          className={`${btn.primary} flex-1`}
        >
          Done
        </button>
        <TextButton
          tone={tool.committed ? 'danger' : 'neutral'}
          disabled={tool.busy}
          onClick={async () => {
            await tool.cancel()
            onDone()
          }}
        >
          {tool.committed ? 'Delete row' : 'Cancel'}
        </TextButton>
      </div>
    </Section>
  )
}
