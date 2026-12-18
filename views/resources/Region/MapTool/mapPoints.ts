import type { GeoMapPoint } from '@device-manager-ui/api/geo/map'
import type { RegionFeature } from './regionGeoJson'

export function regionBounds(features: readonly RegionFeature[]) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity]
  const visit = (value: unknown) => {
    if (!Array.isArray(value)) return
    if (typeof value[0] === 'number' && typeof value[1] === 'number') {
      bounds[0] = Math.min(bounds[0], value[0]); bounds[1] = Math.min(bounds[1], value[1])
      bounds[2] = Math.max(bounds[2], value[0]); bounds[3] = Math.max(bounds[3], value[1])
    } else value.forEach(visit)
  }
  features.forEach(feature => visit(feature.geometry.coordinates))
  return bounds.every(Number.isFinite) ? bounds : undefined
}

export interface MapPointCluster {
  points: GeoMapPoint[]
  value: [number, number]
}

export function pointBounds(points: readonly GeoMapPoint[]) {
  if (!points.length) return undefined
  return points.reduce((bounds, point) => [Math.min(bounds[0], point.coordinates[0]), Math.min(bounds[1], point.coordinates[1]),
    Math.max(bounds[2], point.coordinates[0]), Math.max(bounds[3], point.coordinates[1])], [Infinity, Infinity, -Infinity, -Infinity])
}

export function filterMapPoints(points: readonly GeoMapPoint[], keyword: string) {
  const search = keyword.trim().toLocaleLowerCase()
  return search ? points.filter(point => point.name.toLocaleLowerCase().includes(search) || point.objectId.toLocaleLowerCase().includes(search)) : points
}

export function mapClusterSize(count: number) {
  return count === 1 ? 22 : 24 + Math.min(12, Math.log2(count) * 2)
}

/** Anchor screen-sized cells geographically so panning does not reshuffle their members. */
export function clusterMapPoints(points: readonly GeoMapPoint[], project: (point: [number, number]) => number[], cellSize = 44) {
  const cells = new Map<string, MapPointCluster>()
  const origin = project([0, 0])
  if (!origin || !origin.every(Number.isFinite)) return []
  for (const point of points) {
    const pixel = project(point.coordinates)
    if (!pixel || !Number.isFinite(pixel[0]) || !Number.isFinite(pixel[1])) continue
    const key = `${Math.floor((pixel[0] - origin[0]) / cellSize)}:${Math.floor((pixel[1] - origin[1]) / cellSize)}`
    const cell = cells.get(key)
    if (cell) {
      const count = cell.points.length
      cell.value = [(cell.value[0] * count + point.coordinates[0]) / (count + 1), (cell.value[1] * count + point.coordinates[1]) / (count + 1)]
      cell.points.push(point)
    } else cells.set(key, { points: [point], value: [...point.coordinates] })
  }
  return [...cells.values()]
}
