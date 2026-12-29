import { useState } from 'react'
import type { FormEvent } from 'react'
import { clock, parseClock } from './time'
import type { Station, Train, TrainFields, TrainKind } from './types'

interface Props {
  /** The train to edit, or null to add one. Give the form a key so it restarts with the train. */
  train: Train | null
  stations: Station[]
  busy: boolean
  onSave: (fields: TrainFields) => void
  onRemove?: () => void
  onClose: () => void
}

const KINDS: { value: TrainKind; label: string }[] = [
  { value: 'steam', label: 'Steam' },
  { value: 'diesel', label: 'Diesel' },
  { value: 'goods', label: 'Goods' },
]

export function TrainForm({ train, stations, busy, onSave, onRemove, onClose }: Props) {
  const loops = stations.filter((s) => s.tracks > 1)
  const [fields, setFields] = useState<TrainFields>(() =>
    train
      ? {
          code: train.code,
          name: train.name,
          kind: train.kind,
          engine: train.engine,
          from: train.from,
          to: train.to,
          depart: train.depart,
          holds: train.holds,
        }
      : {
          code: '',
          name: '',
          kind: 'steam',
          engine: '',
          from: loops[0].code,
          to: loops[loops.length - 1].code,
          depart: 16 * 60 + 45,
          holds: {},
        },
  )
  const [removing, setRemoving] = useState(false)

  const set = <K extends keyof TrainFields>(key: K, value: TrainFields[K]) =>
    setFields((current) => ({ ...current, [key]: value }))

  const ends = [fields.from, fields.to].map((code) => stations.findIndex((s) => s.code === code))
  const passed = loops.filter((s) => {
    const index = stations.indexOf(s)
    return index > Math.min(...ends) && index < Math.max(...ends)
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSave(fields)
  }

  const endPicker = (key: 'from' | 'to', label: string) => (
    <label>
      {label}
      <select value={fields[key]} onChange={(e) => set(key, e.target.value)}>
        {loops.map((s) => (
          <option key={s.code} value={s.code}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  )

  return (
    <form className="train-form" onSubmit={submit}>
      <header>
        <h2>{train ? `Train ${train.code}` : 'New train'}</h2>
        <button type="button" className="quiet" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="pair narrow-first">
        <label>
          Code
          <input
            required
            maxLength={8}
            value={fields.code}
            onChange={(e) => set('code', e.target.value)}
          />
        </label>
        <label>
          Name
          <input
            required
            maxLength={60}
            value={fields.name}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>
      </div>
      <div className="pair">
        <label>
          Kind
          <select value={fields.kind} onChange={(e) => set('kind', e.target.value as TrainKind)}>
            {KINDS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Leaves
          <input
            type="time"
            required
            value={clock(fields.depart)}
            onChange={(e) => set('depart', parseClock(e.target.value) ?? fields.depart)}
          />
        </label>
      </div>
      <label>
        Engine
        <input
          required
          maxLength={40}
          value={fields.engine}
          onChange={(e) => set('engine', e.target.value)}
        />
      </label>
      <div className="pair">
        {endPicker('from', 'From')}
        {endPicker('to', 'To')}
      </div>
      {passed.length > 0 && (
        <fieldset>
          <legend>Extra wait at loops, in minutes</legend>
          <div className="pair">
            {passed.map((s) => (
              <label key={s.code}>
                {s.name}
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={fields.holds[s.code] ?? 0}
                  onChange={(e) =>
                    set('holds', { ...fields.holds, [s.code]: Number(e.target.value) })
                  }
                />
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <footer>
        <button type="submit" className="primary" disabled={busy}>
          {train ? 'Save changes' : 'Add train'}
        </button>
        {onRemove && (
          <button
            type="button"
            className={removing ? 'danger' : 'quiet'}
            disabled={busy}
            onBlur={() => setRemoving(false)}
            onClick={() => (removing ? onRemove() : setRemoving(true))}
          >
            {removing ? `Remove ${train?.code} for good` : 'Remove'}
          </button>
        )}
      </footer>
    </form>
  )
}
