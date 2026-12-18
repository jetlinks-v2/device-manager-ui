import type { DashboardGridItem } from '@jetlinks-web-core/components/DashBoardCanvas'
import { kinds, type DeviceDetailKind } from '../shared'

export const detailLayoutMode = (width: number) => width > 0 && width < 560 ? 'compact' : width > 0 && width < 900 ? 'medium' : 'wide'

/**
 * 保留原有 7 个组件的位置与 ID，新指标组件追加在消息趋势下方，兼容已有个人布局。
 * 默认顺序调整为「紧凑指标带 → 属性快照 + 近期告警 → 精简高度消息趋势」，让核心业务数据前置进入首屏。
 */
export function buildDeviceDetailLayout(width: number): Array<{ kind: DeviceDetailKind; grid: DashboardGridItem }> {
  const mode = detailLayoutMode(width), compact = mode === 'compact', stacked = mode !== 'wide'
  const metricHeight = compact ? 6 : 4
  const metricRows = stacked ? metricHeight * 2 : metricHeight
  const focusHeight = 10
  const trendY = metricRows + (stacked ? focusHeight * 2 : focusHeight)

  return kinds.map((kind, index) => {
    if (index < 4) {
      return {
        kind,
        grid: {
          x: stacked ? (index % 2) * 12 : index * 6,
          y: stacked ? Math.floor(index / 2) * metricHeight : 0,
          w: stacked ? 12 : 6,
          h: metricHeight,
          minW: 3,
          minH: 4,
        },
      }
    }
    if (kind === 'Properties') {
      return {
        kind,
        grid: { x: 0, y: metricRows, w: stacked ? 24 : 12, h: focusHeight, minW: 6, minH: 7 },
      }
    }
    if (kind === 'RecentAlarms') {
      return {
        kind,
        grid: {
          x: stacked ? 0 : 12,
          y: stacked ? metricRows + focusHeight : metricRows,
          w: stacked ? 24 : 12,
          h: focusHeight,
          minW: 6,
          minH: 7,
        },
      }
    }
    if (kind === 'Metrics') {
      return { kind, grid: { x: 0, y: trendY + 8, w: 24, h: 10, minW: 8, minH: 5 } }
    }
    return {
      kind,
      grid: { x: 0, y: trendY, w: 24, h: 8, minW: 6, minH: 6 },
    }
  })
}

