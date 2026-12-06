import type { RegionFeature } from './regionGeoJson'
import type { MapBounds, MapViewport } from '@device-manager-ui/api/geo/map'
export type { MapBounds, MapViewport } from '@device-manager-ui/api/geo/map'
import { regionBounds } from './mapPoints'

export function viewportFromCorners(first: number[], last: number[], width: number, height: number): MapViewport | undefined {
  const bounds: MapBounds = [Math.max(-180, Math.min(first[0], last[0])), Math.max(-90, Math.min(first[1], last[1])),
    Math.min(180, Math.max(first[0], last[0])), Math.min(90, Math.max(first[1], last[1]))]
  if (!bounds.every(Number.isFinite) || bounds[0] >= bounds[2] || bounds[1] >= bounds[3] || width <= 0 || height <= 0) return
  return { bounds, width, height }
}

export function visibleBounds(bounds: readonly number[], view: MapViewport) {
  return bounds[0] <= view.bounds[2] && bounds[2] >= view.bounds[0] && bounds[1] <= view.bounds[3] && bounds[3] >= view.bounds[1]
}

export function detailSize(feature: RegionFeature, view: MapViewport) {
  const bounds = regionBounds([feature])
  if (!bounds || !visibleBounds(bounds, view)) return 0
  return Math.max((bounds[2] - bounds[0]) / (view.bounds[2] - view.bounds[0]) * view.width,
    (bounds[3] - bounds[1]) / (view.bounds[3] - view.bounds[1]) * view.height)
}
