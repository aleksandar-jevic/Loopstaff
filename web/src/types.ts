export type TrainKind = 'steam' | 'diesel' | 'goods'

export interface Station {
  code: string
  name: string
  km: number
  tracks: number
}

export interface Stop {
  station: string
  arrive: number | null
  depart: number | null
}

export interface TrainFields {
  code: string
  name: string
  kind: TrainKind
  engine: string
  from: string
  to: string
  depart: number
  holds: Record<string, number>
}

export interface Train extends TrainFields {
  id: string
  version: number
  arrive: number
  stops: Stop[]
}

export interface Fix {
  trainId: string
  label: string
  delay: number
  remaining: number
  change: Partial<TrainFields>
}

export interface Conflict {
  id: string
  type: 'section' | 'loop' | 'engine'
  trains: string[]
  between: [string, string]
  start: number
  end: number
  message: string
  fixes: Fix[]
}

export interface Timetable {
  revision: number
  line: { stations: Station[]; opens: number; closes: number }
  trains: Train[]
  conflicts: Conflict[]
  publication: { edition: number; publishedAt: string; trains: Train[] } | null
  unpublished: string[]
}
