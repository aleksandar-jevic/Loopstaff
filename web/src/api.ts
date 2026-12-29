import type { Timetable, TrainFields } from './types'

export const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

async function request(method: string, path: string, body?: unknown): Promise<Timetable> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Error(`Can't reach the API at ${API_BASE}`)
  }
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    const message: string | string[] | undefined = data?.message
    throw new Error([message ?? `Request failed (${response.status})`].flat().join(', '))
  }
  return data as Timetable
}

/** Every change answers with the whole timetable, conflicts included. */
export const api = {
  create: (train: TrainFields) => request('POST', '/api/trains', train),
  update: (id: string, version: number, change: Partial<TrainFields>) =>
    request('PATCH', `/api/trains/${id}`, { ...change, version }),
  remove: (id: string, version: number) =>
    request('DELETE', `/api/trains/${id}?version=${version}`),
  publish: () => request('POST', '/api/timetable/publish'),
}
