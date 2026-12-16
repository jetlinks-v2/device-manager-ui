import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'

const reference = (id: string, ...path: string[]) => ({ type: 'reference', id, path })
const literal = (value: number) => ({ type: 'literal', valueType: 'int', value: String(value) })
const absent = { type: 'literal', valueType: 'null', value: null }
const binary = (operator: string, left: object, right: object) => ({ type: 'binary', operator, left, right })
const any = (...operands: object[]) => ({ type: 'logical', operator: 'or', operands })
const when = (condition: object, whenTrue: object, whenFalse: object) => ({ type: 'conditional', condition, whenTrue, whenFalse })
const tree = (root: object) => ({ version: 1, root })
const param = (id: string) => reference('params', id)
const input = (id: string, presence = 'required') => ({ id, metricId: id, presence })
const schedule = { mode: 'none', timeMode: 'processing', emitPolicy: 'onSchedule', emitInterval: 'PT1M' }

const id = 'official-edge-gateway-health'
const name = 'JetLinks 官方边缘网关健康'
const description = '分别观察网关资源压力与一条周期上报属性的及时性，不判断网关映射或设备连接。'
const notes = '按部署确认阈值；CPU、内存的持续时间与最大断档可在模板中独立调整。数采请选择只用于周期上报的原始属性。首报判定要求普通属性至少可回看 24 小时；超过该范围且查不到样本时显示无法判定。阈值和时间均为示例，不是标准限值。'
const messages: Record<string, { zh: string; en: string }> = {
  name: { zh: name, en: 'JetLinks official edge gateway health' },
  description: { zh: description, en: 'Observe resource pressure and one periodically reported property without assessing gateway mappings or connectivity.' },
  notes: { zh: notes, en: 'Calibrate the thresholds for your deployment. Edit each CPU or memory dwell and gap in the template. Select a raw periodic report property. First-report assessment requires at least 24 hours of property history. An empty result beyond that range is unknown. Thresholds and durations are examples, not standard limits.' },
}
const resourceInputs = [
  ['cpu', 'cpuSystemUsage', '系统 CPU 使用率', 'System CPU usage'],
  ['memory', 'memorySystemUsage', '系统内存使用率', 'System memory usage'],
  ['disk', 'diskUsageRate', '磁盘容量使用率', 'Disk capacity usage'],
] as const
const coverageHours = 24
const maxPeriodSeconds = 12 * 3600
// 给首次超期留出至少两个调度周期，避免合法的上限直接跳到无法判定。
const maxDelaySeconds = coverageHours * 3600 - maxPeriodSeconds - 120
const requiredParameter = (key: string, zh: string, en: string, defaultValue: number, min: number, max: number, unit: string) => {
  messages[`parameter.${key}.name`] = { zh, en }
  return { id: key, name: zh, valueType: { type: 'int', min, max, unit }, expands: { defaultValue, editable: true } }
}
const output = (metricId: string, zh: string, en: string, valueType: string, unit?: string) => {
  messages[`rule.${metricId}.name`] = messages[`output.${metricId}.label`] = { zh, en }
  return { metricId, label: zh, valueType, unit, persist: true, publish: true, options: { explain: true } }
}
const enumType = (labels: [number, string, string][]) => ({
  type: 'enum', valueType: { type: 'int' },
  elements: labels.map(([value, zh, en]) => ({ value, text: zh, textI18n: { zh, en } })),
})

const template: MetricTemplate = {
  id: `iot-${id}`, version: '1', name, enabled: true,
  inputDefinitions: [
    ...resourceInputs.map(([key, , zh, en]) => {
      messages[`input.${key}.name`] = { zh, en }
      return { id: key, name: zh, presence: 'required' as const, valueType: { type: 'double' }, maxAge: key === 'disk' ? 'PT5M' : 'PT2M' }
    }),
    { id: 'collection', name: '子设备周期上报属性', presence: 'optional' },
  ],
  parameterDefinitions: [
    requiredParameter('cpuThreshold', 'CPU 高占用阈值', 'High CPU threshold', 85, 1, 100, '%'),
    requiredParameter('memoryThreshold', '内存高占用阈值', 'High memory threshold', 85, 1, 100, '%'),
    requiredParameter('diskThreshold', '磁盘容量阈值', 'Disk capacity threshold', 90, 1, 100, '%'),
    requiredParameter('periodSeconds', '预期上报周期', 'Expected reporting period', 60, 1, maxPeriodSeconds, 's'),
    requiredParameter('delaySeconds', '允许延迟', 'Allowed delay', 30, 0, maxDelaySeconds, 's'),
  ],
  parameters: {}, definitions: [], outputs: [], options: { description, notes, i18nMessages: messages, simulationEnableAtStart: true },
}
messages['input.collection.name'] = { zh: '子设备周期上报属性', en: 'Periodic property of a child device' }

for (const [key, , zh, en] of resourceInputs.slice(0, 2)) {
  const metricId = `${key}Pressure`
  template.definitions.push({
    id: metricId, name: `${zh}持续偏高`, type: 'feature', inputs: [input(key)], window: schedule,
    temporalCondition: {
      dwell: 'PT3M', recovery: 'PT0S', maxNoData: 'PT2M',
      enterTree: tree(binary('ge', reference(key), param(`${key}Threshold`))),
      exitTree: tree(binary('lt', reference(key), param(`${key}Threshold`))),
    },
  })
  template.outputs.push(output(metricId, `${zh}持续偏高`, `Sustained high ${en.toLowerCase()}`, 'boolean'))
}

template.definitions.push({
  id: 'diskPressure', name: '磁盘容量偏高', type: 'composite', inputs: [input('disk')], window: schedule,
  expressionTree: tree(binary('ge', reference('disk'), param('diskThreshold'))),
})
template.outputs.push(output('diskPressure', '磁盘容量偏高', 'High disk capacity usage', 'boolean'))

const now = reference('sample', 'processTime')
const enabledAt = reference('sample', 'tags', 'enabledAt')
const reportedAt = reference('metricValues', 'collection', 'inputTimeEnd')
const secondsSince = (time: object) => binary('divide', binary('subtract', now, time), { type: 'literal', valueType: 'double', value: '1000' })
const limit = binary('add', param('periodSeconds'), param('delaySeconds'))
const invalidActivation = any(binary('eq', enabledAt, absent), binary('le', enabledAt, literal(0)), binary('lt', now, enabledAt))
const afterActivation = { type: 'logical', operator: 'and', operands: [
  binary('ne', reference('collection'), absent), binary('ge', reportedAt, enabledAt),
] }
// 只有查询窗口覆盖启用时间、且历史读取成功时，没有样本才等价于尚未首报。
const incompleteHistory = binary('gt', secondsSince(enabledAt), literal(coverageHours * 3600))
const state = when(invalidActivation, literal(4), when(afterActivation,
  when(binary('gt', secondsSince(reportedAt), limit), literal(3), literal(2)),
  when(incompleteHistory, literal(4), when(binary('gt', secondsSince(enabledAt), limit), literal(1), literal(0)))))
const collectionLabels: [number, string, string][] = [
  [0, '等待首次上报', 'Waiting for first report'], [1, '首次上报超期', 'First report overdue'],
  [2, '按期上报', 'Reporting on time'], [3, '上报超期', 'Report overdue'], [4, '无法判定', 'Unknown'],
]
for (const [code, zh, en] of collectionLabels) messages[`rule.collectionState.result.enum.${code}`] = { zh, en }
template.definitions.push({
  id: 'collectionState', name: '属性上报及时性', type: 'composite', inputs: [input('collection', 'optional')],
  window: schedule, expressionTree: tree(state), resultType: enumType(collectionLabels),
}, {
  id: 'collectionAgeSeconds', name: '未上报时长', type: 'composite', inputs: [input('collection', 'optional')],
  window: schedule,
  expressionTree: tree(when(invalidActivation, absent, when(afterActivation, secondsSince(reportedAt),
    when(incompleteHistory, absent, secondsSince(enabledAt))))),
})
template.outputs.push(output('collectionState', '属性上报及时性', 'Property reporting timeliness', 'enum'),
  output('collectionAgeSeconds', '未上报时长', 'Elapsed time without report', 'double', 's'))

const start = 1_794_800_000_000
const gateway = 'example-gateway'
const child = 'example-child'
const sample = (thingId: string, metricId: string, value: number, seconds: number) => {
  const time = start + seconds * 1000
  return { thingType: 'device', thingId, metricId, value, eventTime: time, ingestTime: time, processTime: time, quality: { valid: true } }
}

export const gatewayHealthStarter: MetricTemplateStarter = {
  id, name, description, groupId: 'condition', icon: 'FundOutlined',
  providerName: '通用 IoT 模板', providerNameI18n: { zh: '通用 IoT 模板', en: 'General IoT templates' },
  groupName: '条件与观察', groupNameI18n: { zh: '条件与观察', en: 'Conditions and observations' }, template,
  simulation: {
    configuration: {
      ownerType: 'device', ownerId: gateway, targetType: 'device', targetId: gateway, slot: 'example',
      templateId: template.id, templateVersion: '1', state: 'disabled', revision: 0, parameters: {},
      inputMappings: {
        ...Object.fromEntries(resourceInputs.map(([key, property]) => [key, { kind: 'property' as const, id: property }])),
        collection: { kind: 'property', thingType: 'device', thingId: child, id: 'pressure' },
      },
    },
    samples: [
      ...[0, 60, 120, 180, 240, 300, 360].flatMap(seconds => [
        sample(gateway, 'cpuSystemUsage', seconds === 0 || seconds >= 120 ? 91 : 45, seconds),
        sample(gateway, 'memorySystemUsage', 58, seconds),
      ]),
      sample(gateway, 'diskUsageRate', 92, 0),
      sample(child, 'pressure', 56, 150), sample(child, 'pressure', 58, 360),
    ],
    endAt: start + 390_000,
  },
}
