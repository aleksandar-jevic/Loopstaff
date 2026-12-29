import { arrivalOf, findConflicts, stopsOf } from './planner';
import type { Train } from './timetable.types';

let next = 0;
function train(from: string, to: string, depart: number, extra: Partial<Train> = {}): Train {
  const id = `t${++next}`;
  return {
    id,
    code: id,
    name: id,
    kind: 'steam',
    engine: `engine ${id}`,
    from,
    to,
    depart,
    holds: {},
    version: 1,
    ...extra,
  };
}

const at = (hours: number, minutes: number) => hours * 60 + minutes;
const apply = (trains: Train[], fix: { trainId: string; change: object }) =>
  trains.map((t) => (t.id === fix.trainId ? { ...t, ...fix.change } : t));

describe('running times', () => {
  it('works out every stop from the departure', () => {
    const stops = stopsOf(train('TARN', 'FELL', at(10, 0)));
    expect(stops.map((s) => s.station)).toEqual(['TARN', 'HOLM', 'BECK', 'ROWA', 'GILL', 'FELL']);
    expect(stops[0]).toEqual({ station: 'TARN', arrive: null, depart: at(10, 0) });
    expect(stops[2]).toEqual({ station: 'BECK', arrive: at(10, 13), depart: at(10, 15) });
    expect(stops[5]).toEqual({ station: 'FELL', arrive: at(10, 41), depart: null });
  });

  it('takes as long in both directions, and longer for goods', () => {
    const arrive = (from: string, to: string, extra?: Partial<Train>) =>
      arrivalOf(train(from, to, 600, extra)) - 600;
    expect(arrive('FELL', 'TARN')).toBe(41);
    expect(arrive('TARN', 'FELL')).toBe(41);
    expect(arrive('TARN', 'FELL', { kind: 'goods' })).toBe(50);
    expect(arrive('TARN', 'FELL', { kind: 'diesel' })).toBe(37);
  });

  it('passes a hold on to every later stop', () => {
    const stops = stopsOf(train('TARN', 'FELL', at(10, 0), { holds: { BECK: 5 } }));
    expect(stops[2].arrive).toBe(at(10, 13));
    expect(stops[2].depart).toBe(at(10, 20));
    expect(stops[5].arrive).toBe(at(10, 46));
  });
});

describe('section conflicts', () => {
  it('lets trains pass at a loop', () => {
    // Up leaves Gillhead 10:32; down arrives there 10:30.
    expect(
      findConflicts([train('TARN', 'FELL', at(10, 0)), train('FELL', 'TARN', at(10, 21))]),
    ).toEqual([]);
  });

  it('finds a head-on meet and the smallest hold that clears it', () => {
    const up = train('TARN', 'FELL', at(14, 5));
    const down = train('FELL', 'TARN', at(14, 0));
    const [conflict, ...others] = findConflicts([up, down]);
    expect(others).toEqual([]);
    expect(conflict).toMatchObject({
      type: 'section',
      between: ['BECK', 'GILL'],
      trains: [down.id, up.id],
      start: at(14, 20),
      end: at(14, 26),
      message: `${down.code} and ${up.code} meet head-on between Beckfoot and Gillhead`,
    });

    const [fix] = conflict.fixes;
    expect(fix).toMatchObject({
      trainId: up.id,
      delay: 7,
      remaining: 0,
      label: `Hold ${up.code} at Beckfoot until 14:27`,
      change: { holds: { BECK: 7 } },
    });
    expect(findConflicts(apply([up, down], fix))).toEqual([]);
    // One minute less isn't enough.
    expect(findConflicts([{ ...up, holds: { BECK: 6 } }, down])).toHaveLength(1);
  });

  it('keeps following trains a section apart', () => {
    const slow = train('TARN', 'BECK', at(10, 0), { kind: 'goods' });
    const [conflict] = findConflicts([slow, train('TARN', 'BECK', at(10, 10))]);
    expect(conflict.message).toContain('runs into the back of');
    expect(conflict.fixes[0].change).toEqual({ depart: at(10, 17) });
    expect(findConflicts([slow, train('TARN', 'BECK', at(10, 17))])).toEqual([]);
  });

  it('needs a minute between trains, and says so rather than calling it a crash', () => {
    const slow = train('TARN', 'BECK', at(10, 0), { kind: 'goods' }); // clears at 10:16
    const [conflict] = findConflicts([slow, train('BECK', 'TARN', at(10, 16))]);
    expect(conflict.message).toContain('before');
    expect(conflict.message).not.toContain('head-on');
    expect(conflict.end).toBeGreaterThan(conflict.start);
  });

  it('ignores trains in different sections', () => {
    expect(findConflicts([train('TARN', 'BECK', 600), train('GILL', 'FELL', 600)])).toEqual([]);
  });
});

describe('loop conflicts', () => {
  it('counts the trains standing at a station against its tracks', () => {
    const trains = [
      train('TARN', 'BECK', at(10, 0)), // stands at Beckfoot 10:13–10:18
      train('GILL', 'BECK', at(10, 0)), // arrives 10:15, stands to 10:20
      train('BECK', 'TARN', at(10, 21)), // in the platform from 10:16
    ];
    const [conflict] = findConflicts(trains);
    expect(conflict).toMatchObject({ type: 'loop', between: ['BECK', 'BECK'], start: at(10, 16) });
    expect(conflict.message).toContain('3 trains at Beckfoot, which has 2 tracks');
    expect(conflict.fixes[0].change).toEqual({ depart: at(10, 23) });
    expect(findConflicts(apply(trains, conflict.fixes[0]))).toEqual([]);
  });
});

describe('engine conflicts', () => {
  const engine = 'No. 7 Rowena';

  it('needs time to turn round', () => {
    const out = train('TARN', 'FELL', at(10, 0), { engine }); // arrives 10:41
    const back = train('FELL', 'TARN', at(10, 50), { engine: 'no. 7 rowena' });
    const [conflict] = findConflicts([out, back]);
    expect(conflict.type).toBe('engine');
    expect(conflict.fixes).toMatchObject([{ change: { depart: at(10, 56) }, remaining: 0 }]);
  });

  it('has to be at the right end of the line, which no delay can fix', () => {
    const [conflict] = findConflicts([
      train('TARN', 'FELL', at(10, 0), { engine }),
      train('TARN', 'FELL', at(12, 0), { engine }),
    ]);
    expect(conflict.message).toContain('starts from Tarnside');
    expect(conflict.fixes).toEqual([]);
  });
});

describe('fixes', () => {
  it('are left out when they would only move the problem', () => {
    const up = train('TARN', 'FELL', at(14, 5));
    const down = train('FELL', 'TARN', at(14, 0));
    // A third train stands in the way of holding the up train at Beckfoot.
    const blocker = train('FELL', 'TARN', at(14, 12), { kind: 'diesel' });
    const trains = [up, down, blocker];
    const before = findConflicts(trains);
    for (const conflict of before) {
      for (const fix of conflict.fixes) {
        const after = findConflicts(apply(trains, fix));
        expect(after).toHaveLength(fix.remaining);
        expect(after.length).toBeLessThan(before.length);
      }
    }
  });

  it('never run past closing time', () => {
    const up = train('TARN', 'FELL', at(18, 15)); // arrives 18:56
    const down = train('FELL', 'TARN', at(18, 10));
    for (const { fixes } of findConflicts([up, down])) {
      for (const fix of fixes) {
        const changed = apply([up, down], fix).find((t) => t.id === fix.trainId)!;
        expect(arrivalOf(changed)).toBeLessThanOrEqual(at(19, 0));
      }
    }
  });
});
