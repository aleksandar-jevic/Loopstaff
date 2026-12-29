import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../app.module';
import type { TimetableView, TrainView } from './timetable.types';

let app: INestApplication;
let base: string;

beforeEach(async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.listen(0, '127.0.0.1');
  base = await app.getUrl();
});

afterEach(() => app.close());

async function call(method: string, path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

const view = async () => (await call('GET', '/api/timetable')).body as TimetableView;
const find = (v: TimetableView, code: string): TrainView => v.trains.find((t) => t.code === code)!;

const NEW_TRAIN = {
  code: '14U',
  name: 'Evening Special',
  kind: 'steam',
  engine: 'No. 3 Sorrel',
  from: 'TARN',
  to: 'FELL',
  depart: 16 * 60 + 45,
};

/** Apply suggested fixes until there is nothing left to fix. */
async function clearConflicts() {
  let current = await view();
  while (current.conflicts.length > 0) {
    const [fix] = current.conflicts[0].fixes;
    const { version } = current.trains.find((t) => t.id === fix.trainId)!;
    const result = await call('PATCH', `/api/trains/${fix.trainId}`, { ...fix.change, version });
    expect(result.status).toBe(200);
    current = result.body;
  }
  return current;
}

it('starts with a day that has two conflicts, both fixable', async () => {
  const { trains, conflicts, publication, unpublished } = await view();
  expect(trains).toHaveLength(13);
  expect(conflicts.map((c) => [c.type, c.between.join('-'), c.fixes[0].label])).toEqual([
    ['section', 'BECK-GILL', 'Hold 7U at Beckfoot until 12:17'],
    ['section', 'BECK-GILL', 'Hold 10U at Beckfoot until 14:27'],
  ]);
  expect(publication).toBeNull();
  expect(unpublished).toHaveLength(13);
});

it('publishes only once the conflicts are gone', async () => {
  const refused = await call('POST', '/api/timetable/publish');
  expect(refused.status).toBe(409);
  expect(refused.body.message).toMatch(/^Can't publish with 2 conflicts; first: /);
  expect((await call('GET', '/api/timetable/published')).status).toBe(404);

  await clearConflicts();
  const published = (await call('POST', '/api/timetable/publish')).body as TimetableView;
  expect(published.publication?.edition).toBe(1);
  expect(published.unpublished).toEqual([]);
  expect((await call('POST', '/api/timetable/publish')).body.message).toBe(
    'Nothing has changed since edition 1',
  );

  // Edits don't touch the published edition, and undoing them leaves nothing to publish.
  const last = find(published, '13D');
  const moved = (
    await call('PATCH', `/api/trains/${last.id}`, { depart: 1040, version: last.version })
  ).body as TimetableView;
  expect(moved.unpublished).toEqual(['13D']);
  const edition = (await call('GET', '/api/timetable/published')).body;
  expect(edition.trains.find((t: TrainView) => t.code === '13D').depart).toBe(last.depart);
  const undone = await call('PATCH', `/api/trains/${last.id}`, {
    depart: last.depart,
    version: last.version + 1,
  });
  expect(undone.body.unpublished).toEqual([]);

  const removed = await call('DELETE', `/api/trains/${last.id}?version=${last.version + 2}`);
  expect(removed.body.unpublished).toEqual(['13D']);
});

it('refuses an edit based on an old version', async () => {
  const train = find(await view(), '1U');
  const mine = { depart: train.depart + 5, version: train.version };
  expect((await call('PATCH', `/api/trains/${train.id}`, mine)).status).toBe(200);

  const theirs = await call('PATCH', `/api/trains/${train.id}`, { depart: 540, version: 1 });
  expect(theirs.status).toBe(409);
  expect(theirs.body.message).toContain('Someone else changed 1U');
  expect((await call('DELETE', `/api/trains/${train.id}?version=1`)).status).toBe(409);
  expect(find(await view(), '1U').depart).toBe(train.depart + 5);
});

it('adds a train and drops holds its route no longer passes', async () => {
  const added = await call('POST', '/api/trains', { ...NEW_TRAIN, holds: { GILL: 4, BECK: 0 } });
  expect(added.status).toBe(201);
  const train = find(added.body, '14U');
  expect(train.holds).toEqual({ GILL: 4 });
  expect(train.arrive).toBe(NEW_TRAIN.depart + 45);

  const shorter = await call('PATCH', `/api/trains/${train.id}`, { to: 'BECK', version: 1 });
  expect(find(shorter.body, '14U').holds).toEqual({});
});

it.each([
  ['a taken code', { code: '1u' }, 409, 'There is already a train 1U'],
  ['nowhere to go', { to: 'TARN' }, 400, 'must end at a different station'],
  ['a halt as its end', { to: 'ROWA' }, 400, 'to must be one of'],
  [
    'a run past closing',
    { depart: 1110 },
    400,
    '14U would run 18:30–19:11; the line is open 08:00–19:00',
  ],
  ['a hold at a halt', { holds: { HOLM: 3 } }, 400, "can't be held at Holm Bridge"],
  ['a hold somewhere unknown', { holds: { XXXX: 3 } }, 400, "can't be held at XXXX"],
  ['a hold that is not a number', { holds: { BECK: 'long' } }, 400, 'whole minutes'],
  ['an unknown kind', { kind: 'maglev' }, 400, 'kind must be one of'],
  ['fields it should not set', { version: 9 }, 400, 'version should not exist'],
])('refuses %s', async (_name, change, status, message) => {
  const { status: got, body } = await call('POST', '/api/trains', { ...NEW_TRAIN, ...change });
  expect(got).toBe(status);
  expect([body.message].flat().join()).toContain(message);
  expect((await view()).trains).toHaveLength(13);
});

it('tells every open client about a change', async () => {
  const stop = new AbortController();
  const response = await fetch(`${base}/api/timetable/events`, { signal: stop.signal });
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();

  let buffer = '';
  const nextView = async (): Promise<TimetableView> => {
    for (;;) {
      const data = /^data: (\{.*\})\n/m.exec(buffer);
      if (data) {
        buffer = buffer.slice(data.index + data[0].length);
        return JSON.parse(data[1]);
      }
      const { value, done } = await reader.read();
      if (done) throw new Error('The stream ended');
      buffer += value;
    }
  };

  const first = await nextView();
  expect(first.trains).toHaveLength(13);
  await call('POST', '/api/trains', NEW_TRAIN);
  const second = await nextView();
  expect(second.revision).toBe(first.revision + 1);
  expect(find(second, '14U').name).toBe('Evening Special');

  await reader.cancel().catch(() => undefined);
  stop.abort();
});
