/** 设备详情和摘要按告警目标查询。旧属性、指标规则的设备明细仍按触发来源查询。 */
export function deviceAlarmTerms(id: string, field: 'targetId' | 'sourceId' | 'productId' = 'targetId') {
  return [
    field === 'productId'
      ? { column: 'targetId$dev-instance', value: [{ column: field, value: id, termType: 'eq' }] }
      : { column: field, value: id, termType: 'eq' },
    { column: 'targetType', value: 'device', termType: 'eq' },
  ]
}
