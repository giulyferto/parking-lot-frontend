import { useState } from 'react'
import type { FloorPlanEditorBag } from '../../../components/FloorMap/useFloorPlanEditor'
import { formatMeters } from '../../../components/FloorMap/geometry'
import { btn } from '../../../components/styles'
import { Row, Section, UnitInput } from './inspector'

export function CalibratePanel({ editor }: { editor: FloorPlanEditorBag }) {
  const [actualLength, setActualLength] = useState('')
  const drawn = editor.rulerLengthM

  return (
    <Section title="Fix the scale">
      <p className="mb-2 text-sm leading-relaxed text-slate-600">
        {drawn == null
          ? 'Click two points on the plan whose real distance you know.'
          : 'Now enter how far apart those points really are.'}
      </p>
      <Row label="On the plan">
        <span className="font-sign tabular-nums text-slate-900">
          {drawn == null ? 'Not measured' : formatMeters(drawn)}
        </span>
      </Row>
      <Row label="In reality">
        <UnitInput
          unit="m"
          min="0"
          step="0.1"
          value={actualLength}
          onChange={(e) => setActualLength(e.target.value)}
        />
      </Row>
      <button
        type="button"
        disabled={drawn == null || !actualLength}
        onClick={() => {
          editor.commitCalibration(Number(actualLength))
          setActualLength('')
        }}
        className={`${btn.primary} mt-3 w-full`}
      >
        Rescale the floor
      </button>
      <p className="mt-2 text-[13px] leading-snug text-slate-500">
        Everything on this floor changes size, bays included.
      </p>
    </Section>
  )
}
