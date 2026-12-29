# Loopstaff

A timetable planner for a single-track heritage railway, on a live 3D model of the line.

![A steam train leaving a station, followed by the camera](docs/follow.jpg)

The timetable hangs above the track as threads, where height is time still to come. As the clock
runs the threads sink, and a train is always where its thread meets the rails. Two trains that
would meet between passing loops show up as a red wall coming down onto the line. The server finds
those conflicts and works out the smallest hold that prevents each one.

| A conflict, and the fix for it | The last train home |
| --- | --- |
| ![The clock stopped just before two trains would meet](docs/conflict.jpg) | ![The whole model at sunset](docs/dusk.jpg) |

## Stack

- **API**: NestJS 11, TypeScript, class-validator, RxJS server-sent events, in-memory store
- **Web**: React 19, Vite, TypeScript, Three.js through React Three Fiber, custom GLSL shaders,
  hand-drawn SVG graph
- No 3D model files or textures: the land, trains, buildings and trees are all made in code

## Features

**The model**

- Run the clock at 30×, 60× or 240×, or drag along the graph to any time of day
- Trains, smoke, semaphore signals and station lamps all follow the timetable, from low morning sun
  to dark
- The clock stops by itself just before a conflict, and carries on once it is fixed
- Look around freely, fly to a station, or follow a train
- Lowers its quality if the frame rate drops, and respects reduced-motion settings
- Everything can still be planned on the graph if a browser can't show 3D

**The timetable**

- Drag a train on the graph, or focus it and use the arrow keys (Shift for 5 minutes)
- Three kinds of conflict: two trains in one single-track section, more trains at a station than
  it has tracks, and an engine that can't be where its next train starts
- Suggested fixes, each tried on a copy of the timetable first and offered only if it leaves fewer
  conflicts than before
- Live updates: every open browser sees a change as it happens
- Edits carry the version they were based on, so two planners can't silently overwrite each other
- Numbered editions, which can only be published once the timetable has no conflicts
- A classic station-by-train table, light and dark themes, and one-step undo

## Architecture

```
 browser A ──PATCH /api/trains/:id──▶ TimetableController
                                            │
                                     TimetableService ── checks version, hours, holds
                                            │
                                        planner.ts ───── stops, conflicts, fixes (pure functions)
                                            │
 browser A ◀──────── response ──────────────┤
 browser B ◀──── SSE /api/timetable/events ─┘
```

Every change returns the whole timetable, and the event stream sends the same shape. It carries a
revision number, so a browser can ignore anything older than what it already shows.

In the browser, one `SimClock` holds the time of day. The 3D scene and the graph's cursor read it
on every frame, while React components hear about whole minutes only, so a running clock doesn't
re-render the page. Moving a thread is a single shader uniform: its geometry is built once and
rebuilt only when that train changes. Three.js loads separately, after the page is up.

## Project layout

```
api/src/timetable/
  line.ts                  stations, speeds and the other rules of the line
  planner.ts               running times, conflicts and fixes
  timetable.service.ts     the draft, versions, editions
  timetable.controller.ts  HTTP and SSE endpoints
  seed.ts                  the example day
web/src/
  simClock.ts              the time of day, shared by the model and the graph
  useTimetable.ts          live state, changes, undo
  TrainGraph.tsx           the draggable graph
  StageLabels.tsx          names over the model, as ordinary buttons
  scene/
    route.ts               the line's path, the hills and where kilometres fall
    Landscape.tsx          land, water, woods, villages, sky
    Railway.tsx            track, viaduct, stations, signals
    stock.ts  Trains.tsx   rolling stock, movement and smoke
    Threads.tsx            time threads and conflict walls (GLSL)
    sky.ts                 light through the day
    Scene.tsx              camera, effects and quality
```

## Setup

Needs Node.js 22 or later.

```bash
npm install --prefix api
npm install --prefix web
```

If the API isn't at `http://localhost:3000`, set its address in `web/.env`:

```
VITE_API_URL=http://localhost:3000
```

## Run

In two terminals:

```bash
npm run dev:api
npm run dev:web
```

Open <http://localhost:5173>. Open it in a second window as well to see changes arrive live.

## API overview

| Method | Path | What it does |
| ------ | ---- | ------------ |
| GET | `/api/timetable` | The draft: line, trains with every stop, conflicts, published edition |
| GET | `/api/timetable/events` | The same, as server-sent events, on every change |
| GET | `/api/timetable/published` | The latest published edition (404 before the first) |
| POST | `/api/timetable/publish` | Publish the draft (409 if it has conflicts or nothing changed) |
| POST | `/api/trains` | Add a train |
| PATCH | `/api/trains/:id` | Change a train; the body must include its `version` |
| DELETE | `/api/trains/:id?version=` | Remove a train |
| GET | `/health` | Health check |

Times are whole minutes after midnight, so 14:05 is `845`.

## Example

```bash
curl -s http://localhost:3000/api/timetable
```

One entry of `conflicts`, shortened:

```json
{
  "type": "section",
  "between": ["BECK", "GILL"],
  "start": 860,
  "end": 866,
  "message": "9D and 10U meet head-on between Beckfoot and Gillhead",
  "fixes": [
    {
      "label": "Hold 10U at Beckfoot until 14:27",
      "delay": 7,
      "remaining": 1,
      "change": { "holds": { "BECK": 7 } }
    }
  ]
}
```

To apply a fix, send its `change` with the train's `version` to `PATCH /api/trains/:id`.

## Seed data

The line and its trains are invented.

| Station | km | Tracks |
| ------- | -- | ------ |
| Tarnside | 0 | 3 |
| Holm Bridge | 3.2 | 1 |
| Beckfoot | 6.1 | 2 |
| Rowan Moor | 10.4 | 1 |
| Gillhead | 13.0 | 2 |
| Fellgate | 17.5 | 2 |

Thirteen trains run between 08:30 and 18:00, with two conflicts left in for you to fix. Data lives
in memory: restarting the API brings the example day back.

## Tests

```bash
npm test
```

The planner is tested directly, and the rest of the API over real HTTP, including the event stream.
The web tests cover the clock, label placement and the route, including that no hillside ever
buries the rails.

## License

[MIT](LICENSE)
