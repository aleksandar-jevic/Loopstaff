/** Times are minutes after midnight: 10:15 is 615. */
export type Minutes = number;

export const TRAIN_KINDS = ['steam', 'diesel', 'goods'] as const;
export type TrainKind = (typeof TRAIN_KINDS)[number];

export interface Station {
  code: string;
  name: string;
  km: number;
  /** Tracks at the station. With one track, trains can call but not pass. */
  tracks: number;
}

export interface Train {
  id: string;
  code: string;
  name: string;
  kind: TrainKind;
  engine: string;
  from: string;
  to: string;
  depart: Minutes;
  /** Extra minutes to wait at a passing loop, on top of the normal stop. */
  holds: Record<string, number>;
  /** Goes up with every change; edits must name the version they started from. */
  version: number;
}

export interface Stop {
  station: string;
  arrive: Minutes | null;
  depart: Minutes | null;
}

export interface TrainView extends Train {
  arrive: Minutes;
  stops: Stop[];
}

/** The part of a train a planner can change. Fixes use the same shape. */
export type TrainChange = Partial<
  Pick<Train, 'code' | 'name' | 'kind' | 'engine' | 'from' | 'to' | 'depart' | 'holds'>
>;

export interface Fix {
  trainId: string;
  label: string;
  delay: number;
  /** Conflicts left in the whole timetable once this is applied. */
  remaining: number;
  /** Send this as the PATCH body, with the train's version. */
  change: TrainChange;
}

export interface Conflict {
  id: string;
  type: 'section' | 'loop' | 'engine';
  trains: string[];
  /** Where on the line, as station codes in line order; the same code twice for a loop. */
  between: [string, string];
  start: Minutes;
  end: Minutes;
  message: string;
  fixes: Fix[];
}

export interface Publication {
  edition: number;
  publishedAt: string;
  trains: TrainView[];
}

export interface TimetableView {
  /** Goes up with every change to the timetable, so clients can ignore old news. */
  revision: number;
  line: {
    stations: Station[];
    opens: Minutes;
    closes: Minutes;
  };
  trains: TrainView[];
  conflicts: Conflict[];
  publication: Publication | null;
  /** Codes of trains that differ from the published edition, including removed ones. */
  unpublished: string[];
}
