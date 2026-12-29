import { computed, getCurrentScope, onScopeDispose, ref } from 'vue'

const fontFamily = "-apple-system, 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif"

/** 白瓷 Tooltip 与轴线的浅/暗兜底。运行时优先读取已定义的 --shell-*。 */
const palette = {
  light: {
    textMuted: '#7c8b9e',
    textPrimary: '#161c24',
    textSecondary: '#4a5568',
    axisLine: '#e9eef3',
    splitLine: '#eef2f6',
    surface: '#ffffff',
    border: '#eef2f6',
    shadow: '0 8px 24px rgba(22, 28, 36, 0.12)',
  },
  dark: {
    textMuted: '#7a8ca3',
    textPrimary: '#edf3f8',
    textSecondary: '#9baac0',
    axisLine: 'rgba(75, 92, 114, 0.42)',
    splitLine: '#1f2935',
    surface: '#131921',
    border: '#1f2935',
    shadow: '0 8px 24px rgba(0, 0, 0, 0.46)',
  },
} as const

function hasDocument() {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

function isDarkTheme() {
  if (!hasDocument()) return false
  const root = document.documentElement
  return root.dataset.themeStyle === 'dark' || root.classList.contains('dark')
}

function cssVar(name: string, fallback: string) {
  if (!hasDocument()) return fallback
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return value || fallback
}

/** 运维中心折线图共用的字体、虚线网格与白瓷 Tooltip。只依赖 Vue，便于在 Node 中直接加载。 */
export function useMonitorChartTheme() {
  const dark = ref(isDarkTheme())
  if (hasDocument()) {
    const observer = new MutationObserver(() => {
      dark.value = isDarkTheme()
    })
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme-style', 'class'],
    })
    if (getCurrentScope()) onScopeDispose(() => observer.disconnect())
  }

  return computed(() => {
    const tone = dark.value ? palette.dark : palette.light
    const textMuted = cssVar('--shell-ink-muted', tone.textMuted)
    const textPrimary = cssVar('--shell-ink-1', tone.textPrimary)
    const textSecondary = cssVar('--shell-ink-2', tone.textSecondary)
    const axisLineColor = cssVar('--shell-divider', tone.axisLine)
    const splitLineColor = cssVar('--shell-border', tone.splitLine)
    const surface = cssVar('--shell-surface-solid', tone.surface)
    const border = cssVar('--shell-border', tone.border)
    const textStyle = { fontFamily, fontSize: 12, fontWeight: 400 as const, color: textMuted }
    return {
      textStyle,
      textPrimary,
      textSecondary,
      axisLine: { show: true, lineStyle: { color: axisLineColor, width: 1 } },
      axisTick: { show: false },
      axisLabel: { color: textMuted, fontSize: 12, fontFamily },
      splitLine: { show: true, lineStyle: { color: splitLineColor, width: 1, type: 'dashed' as const } },
      tooltip: {
        backgroundColor: surface,
        borderColor: border,
        borderWidth: 1,
        borderRadius: 10,
        padding: [10, 12] as [number, number],
        textStyle: { fontFamily, fontSize: 12, fontWeight: 400 as const, color: textPrimary },
        extraCssText: `box-shadow: ${tone.shadow}; max-width: min(360px, calc(100vw - 32px)); white-space: normal; overflow-wrap: anywhere;`,
        axisPointer: {
          type: 'line' as const,
          lineStyle: { color: axisLineColor, width: 1, type: 'dashed' as const },
        },
      },
    }
  })
}
