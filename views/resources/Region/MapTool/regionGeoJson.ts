export interface RegionPolygon { type: 'Polygon'; coordinates: number[][][] }
export interface RegionMultiPolygon { type: 'MultiPolygon'; coordinates: number[][][][] }
export interface RegionFeature {
  type: 'Feature'
  properties: Record<string, unknown> & { name?: string }
  geometry: RegionPolygon | RegionMultiPolygon
}
export interface RegionFeatureCollection { type: 'FeatureCollection'; features: RegionFeature[] }

function position(value: unknown): number[] | undefined {
  const point = Array.isArray(value) ? value : value && typeof value === 'object'
    ? [(value as Record<string, unknown>).lng, (value as Record<string, unknown>).lat] : []
  return typeof point[0] === 'number' && typeof point[1] === 'number' && Number.isFinite(point[0]) && Number.isFinite(point[1])
    && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? [point[0], point[1]] : undefined
}

/** The map editor uses two corners; persisted rectangles use a Polygon ring. */
export function regionRectangleBounds(value: unknown): number[][] | undefined {
  if (!Array.isArray(value)) return
  const vertices = value.length === 1 ? value[0] : value
  if (!Array.isArray(vertices) || (vertices.length !== 2 && vertices.length !== 5)) return
  const points = vertices.map(position)
  if (points.some(point => !point)) return
  const xs = points.map(point => point![0]), ys = points.map(point => point![1])
  const west = Math.min(...xs), south = Math.min(...ys), east = Math.max(...xs), north = Math.max(...ys)
  if (west === east || south === north) return
  return [[west, south], [east, north]]
}

function ring(value: unknown): number[][] | undefined {
  if (!Array.isArray(value)) return
  const points = value.map(position)
  if (points.length < 3 || points.some(point => !point) || new Set(points.map(point => point?.join(','))).size < 3) return
  const result = points as number[][]
  if (result[0][0] !== result.at(-1)![0] || result[0][1] !== result.at(-1)![1]) result.push([...result[0]])
  return result
}

function polygon(value: unknown): number[][][] | undefined {
  if (!Array.isArray(value)) return
  const rings = value.map(ring)
  return rings.length && rings.every(Boolean) ? rings as number[][][] : undefined
}

/** Standard polygon GeoJSON plus the existing region editor's features wrapper and LngLat coordinates. */
export function regionGeoJson(input: unknown, name = ''): RegionFeatureCollection | undefined {
  if (typeof input === 'string') {
    try { input = JSON.parse(input) } catch { return }
  }
  if (!input || typeof input !== 'object') return
  const value = input as Record<string, unknown>
  if (Array.isArray(value.features)) {
    const parts = value.features.map(feature => regionGeoJson(feature, name))
    return parts.length && parts.every(Boolean) ? { type: 'FeatureCollection', features: parts.flatMap(part => part!.features) } : undefined
  }
  const shape = value.geometry && typeof value.geometry === 'object' ? value.geometry as Record<string, unknown> : value
  let geometry: RegionFeature['geometry'] | undefined
  if (shape.type === 'Polygon') {
    const coordinates = polygon(shape.coordinates)
    if (coordinates) geometry = { type: 'Polygon', coordinates }
  } else if (shape.type === 'MultiPolygon' && Array.isArray(shape.coordinates)) {
    const coordinates = shape.coordinates.map(polygon)
    if (coordinates.length && coordinates.every(Boolean)) geometry = { type: 'MultiPolygon', coordinates: coordinates as number[][][][] }
  }
  if (!geometry) return
  const properties = value.properties && typeof value.properties === 'object' ? value.properties as Record<string, unknown> : {}
  return { type: 'FeatureCollection', features: [{ type: 'Feature', geometry, properties: { ...properties, name: typeof properties.name === 'string' ? properties.name : name } }] }
}
