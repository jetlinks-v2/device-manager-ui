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

/** Screen-space cells keep the number of painted symbols proportional to the viewport. */
export function clusterMapPoints(points: readonly GeoMapPoint[], project: (point: [number, number]) => number[], cellSize = 44) {
  const cells = new Map<string, MapPointCluster>()
  for (const point of points) {
    const pixel = project(point.coordinates)
    if (!pixel || !Number.isFinite(pixel[0]) || !Number.isFinite(pixel[1])) continue
    const key = `${Math.floor(pixel[0] / cellSize)}:${Math.floor(pixel[1] / cellSize)}`
    const cell = cells.get(key)
    if (cell) {
      const count = cell.points.length
      cell.value = [(cell.value[0] * count + point.coordinates[0]) / (count + 1), (cell.value[1] * count + point.coordinates[1]) / (count + 1)]
      cell.points.push(point)
    } else cells.set(key, { points: [point], value: [...point.coordinates] })
  }
  return [...cells.values()]
}
