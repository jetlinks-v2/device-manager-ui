export const deviceProcessingEntry = { key: 'data-processing', labelKey: 'Product.detail.processing', icon: 'ControlOutlined' }

export function getDeviceProcessingSections(ruleKey: string, showRules: boolean, showMetrics: boolean) {
  return [
    ...(showRules ? [{ key: ruleKey, labelKey: 'PropertyRules.title', icon: 'ControlOutlined' }] : []),
    ...(showMetrics ? [{ key: 'metrics', labelKey: 'Product.detail.metricCalculation', icon: 'LineChartOutlined' }] : []),
  ]
}

export type DeviceProcessingSection = ReturnType<typeof getDeviceProcessingSections>[number]

/** 分组只用于显示；URL 和内容继续使用既有规则、指标叶子键。 */
export function deviceProcessingEntryKey(key: string, sections: readonly DeviceProcessingSection[]) {
  return sections.some(section => section.key === key) ? deviceProcessingEntry.key : key
}

export function resolveDeviceProcessingEntry(key: string, sections: readonly DeviceProcessingSection[]) {
  return key === deviceProcessingEntry.key ? sections[0]?.key : key
}
