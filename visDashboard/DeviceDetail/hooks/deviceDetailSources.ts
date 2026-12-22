import type { DashboardSources } from '@jetlinks-web-core/components/DashBoardCanvas/discovery'
import manifest from '../manifest.json'
import metricsThumbnail from '../Metrics/thumbnail.svg?url'

const moduleId = 'device-manager-ui'
const directory = 'visDashboard'
const group = `${directory}/DeviceDetail`
export const deviceDetailGroupId = `${moduleId}/${group}`
const metricsEntryId = `${deviceDetailGroupId}/Metrics`
const loadMetrics = () => import('../Metrics')

/** This default widget must resolve even when a running dev server still has its old glob catalog. */
export function deviceDetailSources(sources: ReadonlyMap<string, DashboardSources>): ReadonlyMap<string, DashboardSources> {
  const module = sources.get(moduleId)
  const source = module?.[group]
  return new Map(sources).set(moduleId, { ...module, [group]: {
    directory, name: manifest.name, sort: 0, ...source,
    entries: { ...source?.entries, [metricsEntryId]: loadMetrics },
    thumbnails: { ...source?.thumbnails, [metricsEntryId]: metricsThumbnail },
  } })
}
