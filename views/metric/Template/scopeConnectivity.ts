import { scenario } from './starterScenario'

const ref = (id: string, path: string[] = []) => ({ type: 'reference', id, path })
const literal = (value: number) => ({ type: 'literal', valueType: 'double', value: String(value) })
const binary = (operator: string, left: object, right: object) => ({ type: 'binary', operator, left, right })
const tree = (root: object) => ({ version: 1, root })
const fields = [
  ['total', '设备总数', 'Total devices'], ['online', '在线设备数', 'Online devices'],
  ['offline', '离线设备数', 'Offline devices'], ['notActive', '禁用设备数', 'Disabled devices'],
  ['unknown', '状态未知设备数', 'Devices with unknown state'],
] as const

/** 一次绑定业务来源的状态摘要；成员范围与数据权限仍由原查询控制。 */
export const scopeConnectivity = scenario({
  id: 'scope-connectivity', version: '3', name: ['范围设备在线统计', 'Device connectivity in a scope'], group: 'scope', icon: 'ClusterOutlined',
  description: ['一次读取同一范围的设备状态数量和在线率。', 'Read state counts and online ratio for the same scope in one query.'],
  notes: ['绑定当前产品、分组或空间的「查询设备状态数量」完整摘要；在来源中选择是否包含下级。无需分别绑定总数、在线和离线数量。每分钟更新；零设备时在线率不适用，禁用和未知状态单独展示，不把总数减在线数当作离线数。仅在线率保留历史。',
    'Bind the complete device-state summary of the current product, group or space and choose whether to include descendants in the source. No separate count bindings are needed. Update every minute. Online ratio is not applicable for an empty scope. Show disabled and unknown separately; total minus online is not the offline count. Only online ratio is retained.'],
  inputs: [{ id: 'summary', name: ['设备状态摘要', 'Device state summary'], maxAge: 'PT2M', valueType: { type: 'object',
    properties: fields.map(([id, name]) => ({ id, name, valueType: { type: 'long' } })) } }],
  rules: [
    ...fields.map(([id, zh, en]) => ({ id, name: [zh, en] as [string, string], type: 'composite', dependsOn: ['summary'],
      window: { mode: 'none', emitPolicy: 'onSchedule', emitInterval: 'PT1M' }, expressionTree: tree(ref('summary', [id])) })),
    { id: 'onlineRatio', name: ['设备在线率', 'Device online ratio'], type: 'composite', dependsOn: ['summary'],
      window: { mode: 'none', emitPolicy: 'onSchedule', emitInterval: 'PT1M' },
      applicabilityTree: tree(binary('gt', ref('summary', ['total']), literal(0))),
      expressionTree: tree(binary('divide', binary('multiply', ref('summary', ['online']), literal(100)), ref('summary', ['total']))) },
  ],
  outputs: [
    { metricId: 'onlineRatio', name: ['设备在线率', 'Device online ratio'], valueType: 'double', unit: '%', persist: true },
    ...fields.map(([metricId, zh, en]) => ({ metricId, name: [zh, en] as [string, string], valueType: 'long', persist: false })),
  ],
  samples: [
    { metricId: 'summary', value: { total: 10, online: 6, offline: 2, notActive: 1, unknown: 1 }, offsetSeconds: 0 },
    { metricId: 'summary', value: { total: 0, online: 0, offline: 0, notActive: 0, unknown: 0 }, offsetSeconds: 60 },
  ],
  reference: { name: 'Azure IoT Hub: Device identities and connection state', url: 'https://learn.microsoft.com/en-us/azure/iot-hub/iot-hub-devguide-identity-registry' },
})
Object.assign(scopeConnectivity.template.options!.i18nMessages!, Object.fromEntries(fields.map(([id, zh, en]) =>
  [`input.summary.field.${id}.name`, { zh, en }])))
