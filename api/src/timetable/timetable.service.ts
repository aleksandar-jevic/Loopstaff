import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { BehaviorSubject, type Observable } from 'rxjs';
import type { CreateTrainDto, UpdateTrainDto } from './dto';
import { CLOSES, MAX_HOLD, OPENS, STATIONS, clock, isLoop, station } from './line';
import { arrivalOf, findConflicts, stopsOf } from './planner';
import { SEED_TRAINS } from './seed';
import type { Publication, TimetableView, Train, TrainView } from './timetable.types';

@Injectable()
export class TimetableService implements OnModuleInit, OnModuleDestroy {
  private readonly trains = new Map<string, Train>();
  private publication: Publication | null = null;
  private revision = 0;
  private readonly views = new BehaviorSubject<TimetableView>(this.build());

  onModuleInit() {
    for (const train of SEED_TRAINS) this.insert(train);
    this.changed();
  }

  onModuleDestroy() {
    this.views.complete();
  }

  /** The timetable now, and again after every change. */
  watch(): Observable<TimetableView> {
    return this.views.asObservable();
  }

  view(): TimetableView {
    return this.views.value;
  }

  published(): Publication {
    if (!this.publication) throw new NotFoundException('No edition has been published yet');
    return this.publication;
  }

  create(dto: CreateTrainDto): TimetableView {
    this.insert(dto);
    return this.changed();
  }

  update(id: string, dto: UpdateTrainDto): TimetableView {
    const { version, ...change } = dto;
    const current = this.current(id, version);
    // Leaving a field out keeps it; PartialType fields may arrive as undefined.
    const given = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined));
    this.trains.set(id, this.check({ ...current, ...given, version: version + 1 }));
    return this.changed();
  }

  remove(id: string, version: number): TimetableView {
    this.current(id, version);
    this.trains.delete(id);
    return this.changed();
  }

  publish(): TimetableView {
    const { conflicts, trains, unpublished } = this.view();
    if (conflicts.length > 0) {
      const count = conflicts.length === 1 ? '1 conflict' : `${conflicts.length} conflicts`;
      throw new ConflictException(`Can't publish with ${count}; first: ${conflicts[0].message}`);
    }
    if (trains.length === 0) throw new ConflictException('There are no trains to publish');
    if (this.publication && unpublished.length === 0) {
      throw new ConflictException(`Nothing has changed since edition ${this.publication.edition}`);
    }
    this.publication = {
      edition: (this.publication?.edition ?? 0) + 1,
      publishedAt: new Date().toISOString(),
      trains,
    };
    return this.changed();
  }

  private insert(dto: CreateTrainDto) {
    const id = randomUUID();
    this.trains.set(id, this.check({ ...dto, id, holds: dto.holds ?? {}, version: 1 }));
  }

  /** The train, if nobody has changed it since the caller last saw it. */
  private current(id: string, version: number): Train {
    const train = this.trains.get(id);
    if (!train) throw new NotFoundException('That train has been removed');
    if (train.version !== version) {
      throw new ConflictException(
        `Someone else changed ${train.code} while you were editing it; check the latest times and try again`,
      );
    }
    return train;
  }

  private check(train: Train): Train {
    for (const other of this.trains.values()) {
      if (other.id !== train.id && other.code.toLowerCase() === train.code.toLowerCase()) {
        throw new ConflictException(`There is already a train ${other.code}`);
      }
    }
    if (train.from === train.to) {
      throw new BadRequestException('A train must end at a different station from its start');
    }

    const calls = new Set(
      stopsOf(train)
        .slice(1, -1)
        .map((s) => s.station),
    );
    const holds: Record<string, number> = {};
    for (const [code, minutes] of Object.entries(train.holds)) {
      if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_HOLD) {
        throw new BadRequestException(`Holds are whole minutes from 0 to ${MAX_HOLD}`);
      }
      if (!isLoop(code)) {
        const name = station(code)?.name ?? code;
        throw new BadRequestException(`Trains can't be held at ${name}; it has no passing loop`);
      }
      // A shorter route may no longer pass a loop it used to wait at.
      if (minutes > 0 && calls.has(code)) holds[code] = minutes;
    }

    const checked = { ...train, holds };
    const arrive = arrivalOf(checked);
    if (checked.depart < OPENS || arrive > CLOSES) {
      throw new BadRequestException(
        `${train.code} would run ${clock(checked.depart)}–${clock(arrive)}; the line is open ${clock(OPENS)}–${clock(CLOSES)}`,
      );
    }
    return checked;
  }

  private changed(): TimetableView {
    this.revision += 1;
    this.views.next(this.build());
    return this.view();
  }

  private build(): TimetableView {
    const trains = [...this.trains.values()].sort(
      (a, b) => a.depart - b.depart || a.code.localeCompare(b.code),
    );
    const views = trains.map((t): TrainView => ({ ...t, arrive: arrivalOf(t), stops: stopsOf(t) }));
    return {
      revision: this.revision,
      line: { stations: [...STATIONS], opens: OPENS, closes: CLOSES },
      trains: views,
      conflicts: findConflicts(trains),
      publication: this.publication,
      unpublished: this.unpublished(views),
    };
  }

  private unpublished(trains: TrainView[]): string[] {
    // Compare what the public sees, so moving a train away and back isn't a change.
    const face = (t: TrainView) => JSON.stringify([t.code, t.name, t.kind, t.engine, t.stops]);
    const before = new Map(this.publication?.trains.map((t) => [t.id, t]));
    const changed = trains.filter((t) => {
      const old = before.get(t.id);
      before.delete(t.id);
      return !old || face(old) !== face(t);
    });
    return [...changed, ...before.values()].map((t) => t.code);
  }
}
