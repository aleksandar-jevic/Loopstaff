import { clock } from './time'
import type { Station, Train } from './types'

interface Props {
  trains: Train[]
  stations: Station[]
  selectedId: string | null
  onSelect: (id: string) => void
}

/** The same trains as the graph, in the form passengers know. */
export function TimetableTables({ trains, stations, selectedId, onSelect }: Props) {
  const index = (code: string) => stations.findIndex((s) => s.code === code)
  const outward = trains.filter((t) => index(t.from) < index(t.to))
  const inward = trains.filter((t) => index(t.from) > index(t.to))
  const [first, last] = [stations[0].name, stations[stations.length - 1].name]

  const table = (title: string, group: Train[], rows: Station[]) => (
    <div className="table-scroll">
      <table>
        <caption>{title}</caption>
        <thead>
          <tr>
            <th scope="col">Train</th>
            {group.map((t) => (
              <th
                key={t.id}
                scope="col"
                className={t.id === selectedId ? 'selected' : undefined}
                title={`${t.name}, ${t.engine}`}
              >
                <button className="quiet" onClick={() => onSelect(t.id)}>
                  <i className={`key ${t.kind}`} />
                  {t.code}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.code}>
              <th scope="row">{s.name}</th>
              {group.map((t) => {
                const stop = t.stops.find((x) => x.station === s.code)
                const time = stop && (stop.depart ?? stop.arrive)
                return (
                  <td key={t.id} className={t.id === selectedId ? 'selected' : undefined}>
                    {!stop || time == null ? '·' : stop.arrive === stop.depart ? '|' : clock(time)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div className="tables">
      {outward.length > 0 && table(`${first} to ${last}`, outward, stations)}
      {inward.length > 0 && table(`${last} to ${first}`, inward, [...stations].reverse())}
      <p className="hint">
        Times are departures, or arrivals at a train's last stop. A bar means it passes without
        stopping; a dot means it doesn't go there.
      </p>
    </div>
  )
}
