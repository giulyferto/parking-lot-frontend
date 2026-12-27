import { useState } from 'react'
import type { FormEvent } from 'react'
import { createSpot, deleteSpot, updateSpotLayout, updateSpotStatus } from '../../../api/spots'
import type { SpotInput, SpotLayoutInput } from '../../../api/spots'
import { ELEMENT_LABELS } from '../../../components/FloorMap/floorElementStyles'
import { SPOT_COLORS } from '../../../components/FloorMap/spotColors'
import { ANGLE_PRESETS_DEG, STALL_PRESETS } from '../../../components/FloorMap/spotDimensions'
import { btn } from '../../../components/styles'
import type { FloorElement, FloorElementKind, Spot, SpotStatus, VehicleType } from '../../../types'
import type { UndoCommand } from '../useUndoStack'
import { VEHICLE_LABELS, VEHICLE_TYPES } from './constants'
import { GroupRow, Option, RotateRow, Row, Section, TextButton, UnitInput } from './inspector'
import { compactField } from './styles'

export function AddSpotForm({ onCreate }: { onCreate: (input: SpotInput) => Promise<void> }) {
  const [code, setCode] = useState('')
  const [vehicleType, setVehicleType] = useState<VehicleType>('CAR')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    try {
      await onCreate({ code, vehicleType })
      setCode('')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
      <input
        required
        aria-label="Bay number"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="A-01"
        className={`${compactField} min-w-0 flex-1`}
      />
      <select
        aria-label="Vehicle type"
        value={vehicleType}
        onChange={(e) => setVehicleType(e.target.value as VehicleType)}
        className={`${compactField} w-28`}
      >
        {VEHICLE_TYPES.map((t) => (
          <option key={t} value={t}>
            {VEHICLE_LABELS[t]}
          </option>
        ))}
      </select>
      <button
        type="submit"
        disabled={submitting}
        className="min-h-8 rounded-md border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 disabled:opacity-50"
      >
        Add bay
      </button>
    </form>
  )
}

const STATUS_OPTIONS: Array<[SpotStatus, string]> = [
  ['AVAILABLE', 'Open'],
  ['MAINTENANCE', 'Maintenance'],
  ['DISABLED', 'Out of service'],
]

function StatusPicker({
  value,
  onChange,
}: {
  value?: SpotStatus
  onChange: (status: SpotStatus) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {STATUS_OPTIONS.map(([status, label]) => (
        <Option
          key={status}
          pressed={value === status}
          onClick={() => value !== status && onChange(status)}
        >
          <span
            className="inline-block h-3.5 w-2.5 rounded-[2px]"
            style={{ backgroundColor: SPOT_COLORS[status] }}
          />
          {label}
        </Option>
      ))}
    </div>
  )
}

export function SelectionPanel({
  spots,
  elements,
  onClose,
  onSetStatus,
  onRotate,
  onDelete,
}: {
  spots: Spot[]
  elements: FloorElement[]
  onClose: () => void
  onSetStatus: (status: SpotStatus) => void
  onRotate: (deg: number) => void
  onDelete: () => void
}) {
  const anyOccupied = spots.some((s) => s.status === 'OCCUPIED')
  const total = spots.length + elements.length
  const kindCounts = new Map<FloorElementKind, number>()
  for (const e of elements) kindCounts.set(e.kind, (kindCounts.get(e.kind) ?? 0) + 1)
  const title = [
    spots.length > 0 && `${spots.length} ${spots.length === 1 ? 'bay' : 'bays'}`,
    elements.length > 0 && `${elements.length} ${elements.length === 1 ? 'element' : 'elements'}`,
  ]
    .filter(Boolean)
    .join(' + ')

  return (
    <Section title={`${title} selected`} action={<TextButton onClick={onClose}>Close</TextButton>}>
      {spots.length > 0 && (
        <p className="mb-2 font-sign text-sm leading-relaxed tabular-nums text-slate-600">
          {spots.map((s) => s.code).join(', ')}
        </p>
      )}
      {elements.length > 0 && (
        <p className="mb-2 text-sm text-slate-600">
          {[...kindCounts].map(([kind, n]) => `${n} × ${ELEMENT_LABELS[kind]}`).join(', ')}
        </p>
      )}

      {spots.length > 0 && (
        <GroupRow label="Set status">
          <StatusPicker onChange={onSetStatus} />
          {anyOccupied && (
            <p className="mt-1.5 text-[13px] leading-snug text-slate-500">
              Bays with a car keep their status. Check the car out from the live map first.
            </p>
          )}
        </GroupRow>
      )}

      <RotateRow onRotate={onRotate} />
      <p className="my-2 text-[13px] leading-snug text-slate-500">
        On the plan, drag any of them to move them together, or the round handle to rotate.
      </p>
      <TextButton tone="danger" onClick={onDelete}>
        Delete {total} {total === 1 ? 'item' : 'items'}
      </TextButton>
    </Section>
  )
}

export function SpotEditor({
  spot,
  onClose,
  onChanged,
  pushUndo,
}: {
  spot: Spot
  onClose: () => void
  onChanged: () => void
  pushUndo: (command: UndoCommand) => void
}) {
  const [width, setWidth] = useState(String(spot.width))
  const [height, setHeight] = useState(String(spot.height))
  const [rotation, setRotation] = useState(String(spot.rotation))
  const [saving, setSaving] = useState(false)

  async function handleSaveGeometry(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      const before: SpotLayoutInput = {
        posX: spot.posX,
        posY: spot.posY,
        width: spot.width,
        height: spot.height,
        rotation: spot.rotation,
      }
      const after: SpotLayoutInput = {
        ...before,
        width: Number(width),
        height: Number(height),
        rotation: Number(rotation),
      }
      await updateSpotLayout(spot.id, after)
      pushUndo({
        undo: async () => {
          await updateSpotLayout(spot.id, before)
          onChanged()
        },
        redo: async () => {
          await updateSpotLayout(spot.id, after)
          onChanged()
        },
      })
      onChanged()
    } finally {
      setSaving(false)
    }
  }

  async function handleSetStatus(status: SpotStatus) {
    await updateSpotStatus(spot.id, status)
    onChanged()
  }

  async function handleDelete() {
    const snapshot: SpotInput & { layout: SpotLayoutInput } = {
      code: spot.code,
      vehicleType: spot.vehicleType,
      layout: {
        posX: spot.posX,
        posY: spot.posY,
        width: spot.width,
        height: spot.height,
        rotation: spot.rotation,
      },
    }
    await deleteSpot(spot.id)
    let currentId: string | null = null
    pushUndo({
      undo: async () => {
        const recreated = await createSpot(spot.floorId, {
          code: snapshot.code,
          vehicleType: snapshot.vehicleType,
        })
        currentId = recreated.id
        await updateSpotLayout(currentId, snapshot.layout)
        onChanged()
      },
      redo: async () => {
        if (!currentId) return
        await deleteSpot(currentId)
        currentId = null
        onChanged()
      },
    })
    onClose()
    onChanged()
  }

  const sizeChanged =
    Number(width) !== spot.width ||
    Number(height) !== spot.height ||
    Number(rotation) !== spot.rotation

  return (
    <Section title={`Bay ${spot.code}`} action={<TextButton onClick={onClose}>Close</TextButton>}>
      {spot.status !== 'OCCUPIED' ? (
        <GroupRow label="Status">
          <StatusPicker value={spot.status} onChange={(status) => void handleSetStatus(status)} />
        </GroupRow>
      ) : (
        <p className="mb-2 text-sm leading-relaxed text-slate-600">
          There's a car here. Check it out from the live map to free the bay.
        </p>
      )}

      <form onSubmit={handleSaveGeometry}>
        <GroupRow label="Size">
          <div className="flex flex-wrap gap-1.5">
            {STALL_PRESETS.map((p) => (
              <Option
                key={p.id}
                title={p.note}
                pressed={Number(width) === p.size.width && Number(height) === p.size.height}
                onClick={() => {
                  setWidth(String(p.size.width))
                  setHeight(String(p.size.height))
                }}
              >
                {p.label}
              </Option>
            ))}
          </div>
        </GroupRow>
        <Row label="Width">
          <UnitInput unit="m" step="0.1" min="0.5" value={width} onChange={(e) => setWidth(e.target.value)} />
        </Row>
        <Row label="Depth">
          <UnitInput unit="m" step="0.1" min="0.5" value={height} onChange={(e) => setHeight(e.target.value)} />
        </Row>
        <GroupRow label="Angle">
          <div className="flex items-center gap-1.5">
            {ANGLE_PRESETS_DEG.map((deg) => (
              <Option
                key={deg}
                pressed={Number(rotation) === deg}
                onClick={() => setRotation(String(deg))}
              >
                {deg}°
              </Option>
            ))}
            <UnitInput
              unit="°"
              step="any"
              aria-label="Angle in degrees"
              className="ml-auto w-20"
              value={rotation}
              onChange={(e) => setRotation(e.target.value)}
            />
          </div>
        </GroupRow>
        {sizeChanged && (
          <button type="submit" disabled={saving} className={`${btn.primary} my-2 w-full`}>
            Save size and angle
          </button>
        )}
      </form>

      <div className="mt-2">
        <TextButton tone="danger" onClick={() => void handleDelete()}>
          Delete bay
        </TextButton>
      </div>
    </Section>
  )
}
