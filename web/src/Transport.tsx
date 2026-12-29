import { type SimClock, SPEEDS, useClock } from './simClock'
import { clock as clockText } from './time'

/** Play, pause and the time of day. */
export function Transport({ clock }: { clock: SimClock }) {
  const { minute, playing, speed } = useClock(clock)
  return (
    <div className="transport">
      <button
        className="play"
        aria-label={playing ? 'Pause the clock' : 'Run the clock'}
        onClick={() => (playing ? clock.pause() : clock.play())}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d={playing ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 3.5v17l14-8.5z'} />
        </svg>
      </button>
      <time className="now">{clockText(minute)}</time>
      <div className="ranges" role="group" aria-label="Clock speed">
        {SPEEDS.map((value) => (
          <button key={value} aria-pressed={value === speed} onClick={() => clock.setSpeed(value)}>
            {value}×
          </button>
        ))}
      </div>
    </div>
  )
}
