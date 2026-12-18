import type { DashboardGridItem } from '@jetlinks-web-core/components/DashBoardCanvas'
import type { DeviceDetailKind } from '../shared'

export const detailLayoutMode = (width: number) => width > 0 && width < 560 ? 'compact' : width > 0 && width < 900 ? 'medium' : 'wide'

/** 默认布局只有内容坐标；拖动、缩放及个人缓存仍交给原画布。 */
export function buildDeviceDetailLayout(width: number): Array<{ kind: DeviceDetailKind; grid: DashboardGridItem }> {
  const detailsParallel = width >= 640
  const detailsHeight = detailsParallel ? 12 : 24
  const details = ['Properties', 'RecentAlarms'] as const
  const trafficHeight = detailsParallel ? 6 : 11
  const communication = ['Upstream', 'Downstream', 'Traffic'] as const
  return [
    ...details.map((kind, index) => ({ kind, grid: { x: detailsParallel ? index * 12 : 0,
      y: detailsParallel ? 0 : index * 12, w: detailsParallel ? 12 : 24, h: 12, minW: 6, minH: 8 } })),
    ...communication.map((kind, index) => ({ kind, grid: {
      x: detailsParallel ? index * 8 : index < 2 ? index * 12 : 0,
      y: detailsHeight + (!detailsParallel && index === 2 ? 7 : 0),
      w: detailsParallel ? 8 : index === 2 ? 24 : 12, h: detailsParallel ? 6 : index === 2 ? 4 : 7, minW: 3, minH: 4,
    } })),
    { kind: 'MessageTrend', grid: { x: 0, y: detailsHeight + trafficHeight, w: 24, h: 11, minW: 6, minH: 8 } },
    { kind: 'ActiveDuration', grid: { x: 0, y: detailsHeight + trafficHeight + 11, w: 24, h: 4, minW: 3, minH: 4 } },
    { kind: 'Metrics', grid: { x: 0, y: detailsHeight + trafficHeight + 15, w: 24, h: 10, minW: 8, minH: 5 } },
  ]
}

