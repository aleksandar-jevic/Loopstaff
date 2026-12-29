import {
  CLEARANCE,
  CLOSES,
  STANDING,
  STATIONS,
  TURNAROUND,
  clock,
  isLoop,
  runMinutes,
  station,
  stationIndex,
  stopMinutes,
} from './line';
import type { Conflict, Fix, Minutes, Stop, Train, TrainChange } from './timetable.types';

/** Every call from the first station to the last, worked out from the departure time. */
export function stopsOf(train: Train): Stop[] {
  const from = stationIndex(train.from);
  const to = stationIndex(train.to);
  const step = from < to ? 1 : -1;
  const stops: Stop[] = [{ station: train.from, arrive: null, depart: train.depart }];

  let time = train.depart;
  for (let i = from + step; i !== to + step; i += step) {
    const here = STATIONS[i];
    const arrive = time + runMinutes(train.kind, STATIONS[i - step], here);
    const last = i === to;
    time = arrive + stopMinutes(train.kind, here) + (train.holds[here.code] ?? 0);
    stops.push({ station: here.code, arrive, depart: last ? null : time });
  }
  return stops;
}

export function arrivalOf(train: Train): Minutes {
  return stopsOf(train).at(-1)!.arrive!;
}

/** A train's time in one section, from leaving a loop to reaching the next. */
interface Run {
  train: Train;
  from: string;
  to: string;
  enter: Minutes;
  leave: Minutes;
}

function runsOf(train: Train): Run[] {
  const loops = stopsOf(train).filter((s) => isLoop(s.station));
  return loops.slice(1).map((stop, i) => ({
    train,
    from: loops[i].station,
    to: stop.station,
    enter: loops[i].depart!,
    leave: stop.arrive!,
  }));
}

/** A train's time standing at a loop. */
interface Stand {
  train: Train;
  at: string;
  start: Minutes;
  end: Minutes;
}

function standsOf(train: Train): Stand[] {
  return stopsOf(train)
    .filter((s) => isLoop(s.station))
    .map((s) => ({
      train,
      at: s.station,
      start: s.arrive ?? s.depart! - STANDING,
      end: s.depart ?? s.arrive! + STANDING,
    }));
}

type Found = Omit<Conflict, 'fixes'>;

/** Two trains in one section at once: a head-on meet, or one catching up the other. */
function sectionConflicts(trains: Train[]): Found[] {
  const runs = trains.flatMap(runsOf);
  const found: Found[] = [];
  for (const [i, a] of runs.entries()) {
    for (const b of runs.slice(i + 1)) {
      if (a.train.id === b.train.id) continue;
      const between = inLineOrder(a.from, a.to);
      if (between.join() !== inLineOrder(b.from, b.to).join()) continue;
      if (a.leave + CLEARANCE <= b.enter || b.leave + CLEARANCE <= a.enter) continue;

      const where = `between ${station(between[0]).name} and ${station(between[1]).name}`;
      const [first, second] = a.enter <= b.enter ? [a, b] : [b, a];
      const [one, two] = [first.train.code, second.train.code];
      const message =
        second.enter >= first.leave
          ? `${two} enters at ${clock(second.enter)}, before ${one} has cleared the section ${where}`
          : first.from !== second.from
            ? `${one} and ${two} meet head-on ${where}`
            : `${two} runs into the back of ${one} ${where}`;
      found.push({
        id: `section:${between.join('-')}:${pairKey(a.train, b.train)}`,
        type: 'section',
        trains: [first.train.id, second.train.id],
        between,
        start: second.enter,
        end: Math.max(second.enter + 1, Math.min(a.leave, b.leave)),
        message,
      });
    }
  }
  return found;
}

/** More trains standing at a station than it has tracks. */
function loopConflicts(trains: Train[]): Found[] {
  const stands = trains.flatMap(standsOf);
  const found = new Map<string, Found>();
  for (const arriving of stands) {
    const { name, tracks } = station(arriving.at);
    const there = stands.filter(
      (s) => s.at === arriving.at && s.start <= arriving.start && arriving.start < s.end,
    );
    if (there.length <= tracks) continue;
    const ids = there.map((s) => s.train.id);
    const id = `loop:${arriving.at}:${[...ids].sort().join('+')}`;
    found.set(id, {
      id,
      type: 'loop',
      // The latest to arrive goes last: it is the one to hold back.
      trains: [...ids.filter((t) => t !== arriving.train.id), arriving.train.id],
      between: [arriving.at, arriving.at],
      start: arriving.start,
      end: Math.min(...there.map((s) => s.end)),
      message: `${there.length} trains at ${name}, which has ${tracks} tracks: ${there
        .map((s) => s.train.code)
        .join(', ')}`,
    });
  }
  return [...found.values()];
}

/** An engine booked on a train it can't be there for. */
function engineConflicts(trains: Train[]): Found[] {
  const byEngine = Map.groupBy(
    [...trains].sort((a, b) => a.depart - b.depart),
    (t) => t.engine.toLowerCase(),
  );
  const found: Found[] = [];
  for (const turns of byEngine.values()) {
    for (const [i, next] of turns.slice(1).entries()) {
      const previous = turns[i];
      const free = arrivalOf(previous);
      const base = {
        id: `engine:${pairKey(previous, next)}`,
        type: 'engine' as const,
        trains: [previous.id, next.id],
        between: [next.from, next.from] as [string, string],
        start: next.depart,
        end: Math.max(next.depart + 1, free + TURNAROUND),
      };
      if (previous.to !== next.from) {
        found.push({
          ...base,
          end: next.depart + 1,
          message: `${next.engine} ends ${previous.code} at ${station(previous.to).name}, but ${next.code} starts from ${station(next.from).name}`,
        });
      } else if (next.depart < free + TURNAROUND) {
        found.push({
          ...base,
          message: `${next.engine} arrives on ${previous.code} at ${clock(free)} and needs ${TURNAROUND} minutes before ${next.code} at ${clock(next.depart)}`,
        });
      }
    }
  }
  return found;
}

function detect(trains: Train[]): Found[] {
  return [...sectionConflicts(trains), ...loopConflicts(trains), ...engineConflicts(trains)].sort(
    (a, b) => a.start - b.start || a.id.localeCompare(b.id),
  );
}

/** Everything wrong with a timetable, in time order, each with fixes that really help. */
export function findConflicts(trains: Train[]): Conflict[] {
  const found = detect(trains);
  return found.map((conflict) => ({
    ...conflict,
    fixes: suggestFixes(conflict, trains, found.length),
  }));
}

/**
 * Smallest delays that would clear a conflict. Each one is tried on a copy of the
 * timetable and offered only if fewer conflicts are left afterwards.
 */
function suggestFixes(conflict: Found, trains: Train[], current: number): Fix[] {
  const [a, b] = conflict.trains.map((id) => trains.find((t) => t.id === id)!);
  const delays: { train: Train; at: string; delay: number }[] = [];

  if (conflict.type === 'section') {
    const inSection = (t: Train) =>
      runsOf(t).find((r) => inLineOrder(r.from, r.to).join() === conflict.between.join())!;
    for (const [held, other] of [
      [b, a],
      [a, b],
    ]) {
      const run = inSection(held);
      delays.push({
        train: held,
        at: run.from,
        delay: inSection(other).leave + CLEARANCE - run.enter,
      });
    }
  } else if (conflict.type === 'engine') {
    delays.push({ train: b, at: b.from, delay: arrivalOf(a) + TURNAROUND - b.depart });
  } else {
    // Hold the last arrival one loop back until a track is free.
    const last = trains.find((t) => t.id === conflict.trains.at(-1))!;
    const loops = stopsOf(last).filter((s) => isLoop(s.station));
    const here = loops.findIndex((s) => s.station === conflict.between[0]);
    delays.push({
      train: last,
      at: loops[Math.max(0, here - 1)].station,
      delay: conflict.end - conflict.start,
    });
  }

  return delays
    .filter(({ delay }) => delay > 0)
    .map(({ train, at, delay }) => {
      const change = delayedAt(train, at, delay);
      const changed = { ...train, ...change };
      return {
        trainId: train.id,
        label:
          at === train.from
            ? `Start ${train.code} at ${clock(changed.depart)}`
            : `Hold ${train.code} at ${station(at).name} until ${clock(departureFrom(changed, at))}`,
        delay,
        remaining: detect(trains.map((t) => (t.id === train.id ? changed : t))).length,
        change,
        fits: arrivalOf(changed) <= CLOSES,
      };
    })
    .filter((fix) => fix.fits && fix.remaining < current)
    .sort((x, y) => x.remaining - y.remaining || x.delay - y.delay)
    .map(({ fits: _fits, ...fix }) => fix);
}

function delayedAt(train: Train, at: string, delay: number): TrainChange {
  if (at === train.from) return { depart: train.depart + delay };
  return { holds: { ...train.holds, [at]: (train.holds[at] ?? 0) + delay } };
}

const departureFrom = (train: Train, code: string) =>
  stopsOf(train).find((s) => s.station === code)!.depart!;

const inLineOrder = (a: string, b: string): [string, string] =>
  stationIndex(a) < stationIndex(b) ? [a, b] : [b, a];

const pairKey = (a: Train, b: Train) => [a.id, b.id].sort().join('+');
