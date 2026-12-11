import { request } from '@jetlinks-web/core'
import type { RegionStatus } from './region'
import { TOKEN_KEY } from '@jetlinks-web/constants'
import { getToken } from '@jetlinks-web/utils'
import { getBaseApi } from '@jetlinks-web-core/utils'

export type MapBounds = [number, number, number, number]
export interface MapViewport { bounds: MapBounds; width: number; height: number }

export interface MapArea {
  id: string
  parentId?: string
  code?: string
  name: string
  state?: RegionStatus
  level?: number
  catalogLevel?: number
  i18nMessages?: Record<string, Record<string, string>>
  geoJson?: unknown
  builtin?: boolean
}
export interface GeoMapPoint {
  objectId: string
  objectType: string
  name: string
  coordinates: [number, number]
  timestamp?: number
  coordinateSystem?: string
  demo?: boolean
}
export interface AreaMapResponse {
  area: MapArea
  boundary: unknown
  children: unknown
  unavailable: MapArea[]
  scope?: { areaId: string }
}
export const MAP_OBJECT_LIMIT = 2000
export const getAreaMap = (id: string, width: number, signal: AbortSignal, options?: { boundary?: boolean; children?: boolean; bounds?: MapBounds }): Promise<{ success: boolean; status?: number; result: AreaMapResponse }> => request.get(
  `/area/${encodeURIComponent(id)}/map`, { width, display: true, ...options, bounds: options?.bounds?.join(',') }, { signal, hiddenError: true })
export const getGeoProvider = (signal: AbortSignal): Promise<{ success: boolean; result: { supportsRangeSearch?: boolean; supportsRangeAggregation: boolean } }> => request.get(
  '/geo/object/_provider', {}, { signal, hiddenError: true })

/** SSE frames may be split at any byte, including inside UTF-8 names and CRLF separators. */
export class GeoStreamDecoder {
  private buffer = ''
  private decoder = new TextDecoder()
  private event = ''
  private data: string[] = []
  constructor(private onEvent: (event: string, data: unknown) => void) { }
  push(bytes?: Uint8Array) {
    this.buffer += bytes ? this.decoder.decode(bytes, { stream: true }) : this.decoder.decode()
    let end: number
    while ((end = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, end).replace(/\r$/, '')
      this.buffer = this.buffer.slice(end + 1)
      if (!line) {
        if (this.data.length) this.onEvent(this.event || 'message', JSON.parse(this.data.join('\n')))
        this.event = ''; this.data = []
      } else if (line.startsWith('event:')) this.event = line.slice(6).trim()
      else if (line.startsWith('data:')) this.data.push(line.slice(5).replace(/^ /, ''))
    }
  }
}

export function geoMapPoints(payload: unknown): GeoMapPoint[] {
  const features = (payload as { features?: unknown[] })?.features
  if (!Array.isArray(features)) throw new Error('Invalid geographic stream')
  return features.flatMap(value => {
    const feature = value as { geometry?: { type?: string; coordinates?: unknown }; properties?: Record<string, unknown> }
    const point = feature.geometry?.coordinates, properties = feature.properties
    if (feature.geometry?.type !== 'Point' || !Array.isArray(point) || point.length < 2 || !properties
      || typeof properties.objectId !== 'string' || typeof properties.objectType !== 'string'
      || typeof point[0] !== 'number' || typeof point[1] !== 'number' || !Number.isFinite(point[0]) || !Number.isFinite(point[1])
      || Math.abs(point[0]) > 180 || Math.abs(point[1]) > 90) return []
    return [{ objectId: properties.objectId, objectType: properties.objectType,
      name: String(properties.deviceName || properties.name || properties.objectId), coordinates: [point[0], point[1]] as [number, number],
      timestamp: typeof properties.timestamp === 'number' ? properties.timestamp : undefined,
      coordinateSystem: typeof properties.coordinateSystem === 'string' ? properties.coordinateSystem : undefined,
      demo: properties.demo === true }]
  })
}

export async function streamMapObjects(shape: unknown, signal: AbortSignal,
  onBatch: (points: GeoMapPoint[]) => void, onComplete: (truncated: boolean) => void, viewport?: MapViewport) {
  const bounds = viewport?.bounds
  const areaId = (shape as { areaId?: string } | undefined)?.areaId
  const clip = bounds ? { left: `${bounds[0]},${bounds[3]}`, right: `${bounds[2]},${bounds[1]}` } : undefined
  const response = await fetch(`${getBaseApi()}/geo/object/device/_search/geo.json?limit=${MAP_OBJECT_LIMIT}`, {
    method: 'POST', signal, credentials: 'same-origin',
    headers: { Accept: 'text/event-stream', 'Content-Type': 'application/json', [TOKEN_KEY]: getToken() || '' },
    body: JSON.stringify({ areaId, shape: areaId ? (clip ? { clip } : undefined) : clip ? { ...shape as object, clip } : shape,
      filter: { paging: false, sorts: [{ name: 'timestamp', order: 'desc' }, { name: 'objectId', order: 'asc' }],
      terms: [{ column: 'shapeType', termType: 'eq', value: 'Point' }] } }),
  })
  if (!response.ok || !response.headers.get('content-type')?.includes('text/event-stream') || !response.body)
    throw new Error(`Geographic stream unavailable: ${response.status}`)
  let completed = false
  const decoder = new GeoStreamDecoder((event, payload) => {
    signal.throwIfAborted()
    if (event === 'complete') {
      if (typeof (payload as { truncated?: unknown })?.truncated !== 'boolean') throw new Error('Invalid stream completion')
      completed = true; onComplete((payload as { truncated: boolean }).truncated)
    } else if (event === 'message') onBatch(geoMapPoints(payload))
    else if (event === 'error') throw new Error('Geographic stream failed')
  })
  const reader = response.body.getReader()
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      decoder.push(value)
    }
    decoder.push()
    if (!completed) throw new Error('Geographic stream interrupted')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
