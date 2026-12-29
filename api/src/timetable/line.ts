import type { Station, TrainKind } from './timetable.types';

/**
 * The line in order. It is single track throughout: trains can only pass where a
 * station has two or more tracks. Between those, one train holds the staff at a time.
 */
export const STATIONS: readonly Station[] = [
  { code: 'TARN', name: 'Tarnside', km: 0, tracks: 3 },
  { code: 'HOLM', name: 'Holm Bridge', km: 3.2, tracks: 1 },
  { code: 'BECK', name: 'Beckfoot', km: 6.1, tracks: 2 },
  { code: 'ROWA', name: 'Rowan Moor', km: 10.4, tracks: 1 },
  { code: 'GILL', name: 'Gillhead', km: 13, tracks: 2 },
  { code: 'FELL', name: 'Fellgate', km: 17.5, tracks: 2 },
];

export const OPENS = 8 * 60;
export const CLOSES = 19 * 60;

/** Minutes between one train clearing a section and the next one entering it. */
export const CLEARANCE = 1;
/** Minutes a train stands in the platform before its first departure and after its last arrival. */
export const STANDING = 5;
/** Minutes an engine needs between trains, to run round and take water. */
export const TURNAROUND = 15;
export const MAX_HOLD = 60;

export const SPEED_KMH: Record<TrainKind, number> = { steam: 32, diesel: 38, goods: 24 };

const LOOP_STOP = 2;
const HALT_STOP = 1;

export const stationIndex = (code: string) => STATIONS.findIndex((s) => s.code === code);
export const station = (code: string) => STATIONS[stationIndex(code)];
export const isLoop = (code: string) => (station(code)?.tracks ?? 0) >= 2;

export function runMinutes(kind: TrainKind, a: Station, b: Station): number {
  return Math.ceil((Math.abs(a.km - b.km) / SPEED_KMH[kind]) * 60);
}

/** Normal stop on the way: loops change the staff, halts are quick, and goods trains skip halts. */
export function stopMinutes(kind: TrainKind, at: Station): number {
  if (at.tracks >= 2) return LOOP_STOP;
  return kind === 'goods' ? 0 : HALT_STOP;
}

export function clock(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
