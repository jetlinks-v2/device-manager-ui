import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { input, text, type Text } from './healthRuleExpressions'

const snapshotId = 'operationalResultFacts'
const diagnostics = [
  { key: 'ioWait', property: 'cpuIoWaitUsage', name: text('CPU I/O 等待', 'CPU I/O wait', 'CPU I/O 待機'), unit: '%' },
  { key: 'heap', property: 'memoryJvmHeapUsageRate', name: text('JVM 堆使用率', 'JVM heap usage', 'JVM ヒープ使用率'), unit: '%' },
  { key: 'receive', property: 'networkReceiveSpeed', name: text('接收速率', 'Receive throughput', '受信速度'), unit: 'Mbps' },
  { key: 'send', property: 'networkSendSpeed', name: text('发送速率', 'Send throughput', '送信速度'), unit: 'Mbps' },
] as const

type Reading = { key: string; name: Text; unit: string; threshold: string }
const metric = (key: string) => `metrics['${key}']`
const factTime = (key: string) => `metricValues['${key}'].getInputTimeEnd()`
const range = (key: string, max?: number) => `${metric(key)} != null && ${metric(key)} >= 0${max === undefined ? '' : ` && ${metric(key)} <= ${max}`}`

/** 依据单独快照化，不挂到评分、枚举或计算过程上；只为同一周期的结果提供文案。 */
export function addGatewayResultFacts(
  template: MetricTemplate,
  simulation: NonNullable<MetricTemplateStarter['simulation']>,
  readings: readonly Reading[],
  maxAge: string,
  window: object,
  label: (key: string, name: Text) => string,
) {
  const facts = [...readings, ...diagnostics]
  for (const { key, property, name } of diagnostics) {
    template.inputDefinitions.push({ id: key, name: label(`input.${key}.name`, name), presence: 'optional', valueType: { type: 'double' } })
    simulation.configuration.inputMappings[key] = { kind: 'property', id: property }
  }
  // 磁盘 I/O 判定使用联合观测；证据也不展示不同步的忙率与队列组合。
  const ioAligned = `${range('busy', 100)} && ${range('queue')} && ${factTime('busy')} > 0 && ${factTime('queue')} > 0 && `
    + `${factTime('busy')} - ${factTime('queue')} <= 30000 && ${factTime('queue')} - ${factTime('busy')} <= 30000`
  const entries = facts.map(({ key, unit }) => `'${key}': (${key === 'busy' || key === 'queue' ? ioAligned : range(key, unit === '%' ? 100 : undefined)}) ? ${metric(key)} : null`)
  const activationTime = "#root.getReference('sample','tags','enabledAt')"
  entries.push(...readings.flatMap(({ key, threshold }) => {
    const status = `${key}Reporting`
    const last = `last_${key}`
    const stage = metric(status)
    return [`'${threshold}': params['${threshold}']`,
      `'${status}': ${stage} == 5 ? 2 : (${stage} == 6 ? 3 : ${stage})`,
      `'${last}': (${stage} == 3 || ${stage} == 6) && ${metric(last)} != null && ${activationTime} != null && ${factTime(last)} >= ${activationTime} ? ${factTime(last)} : null`]
  }))
  entries.push(`'connection': ${metric('connection')}`,
    `'disconnects': ${metric('connectionStatistics')} != null ? ${metric('connectionStatistics')}['inactiveCount'] : null`,
    "'cd': params['cd']")
  const name = text('运行详情', 'Operating status details', '稼働状況の詳細')
  template.definitions.push({ id: snapshotId, name: label(`rule.${snapshotId}.name`, name), type: 'composite', window,
    inputs: [...facts.map(({ key }) => input(key, 'optional', maxAge)),
      ...readings.flatMap(({ key }) => [input(`${key}Reporting`, 'optional'), { ...input(key, 'optional'), id: `last_${key}` }]),
      input('connection', 'optional'), input('connectionStatistics', 'optional')],
    // 现有结构化表达式不支持构造对象；此只读投影使用 SpEL map，不修改原判定规则。
    language: 'spel', expression: `{${entries.join(', ')}}`, resultType: { type: 'object' },
  })
  template.outputs.push({ metricId: snapshotId, label: label(`output.${snapshotId}.label`, name), valueType: 'object', persist: false, publish: false })
  template.options!.presentation!.settings!.resultFactsOutput = snapshotId
  const reading = (key: string, states: number[], showThreshold = false) => {
    const item = facts.find(fact => fact.key === key)!
    return { key, states, name: item.name, unit: item.unit, ...('threshold' in item ? { threshold: item.threshold, showThreshold } : {}) }
  }
  const summaries: Record<string, object> = {
    connectionDuration: { kind: 'connectionDuration', state: 'connection' },
    cpuState: { kind: 'readings', readings: [reading('cpu', [1]), reading('ioWait', [1])] },
    memoryState: { kind: 'readings', readings: [reading('memory', [1]), reading('heap', [1])] },
    diskState: { kind: 'readings', readings: [reading('capacity', [1, 3], true), reading('busy', [2, 3]), reading('queue', [2, 3])] },
    networkState: { kind: 'readings', readings: [reading('drops', [1]), reading('receive', [1]), reading('send', [1])] },
    connectionHealth: { kind: 'readings', readings: [{ key: 'disconnects', states: [2], name: text('近 1 小时掉线', 'Disconnects in the last hour', '直近 1 時間の切断'), threshold: 'cd', showThreshold: true }] },
    monitoringState: { kind: 'reporting', sources: readings.map(({ key, name }) => ({ name, state: `${key}Reporting`, last: `last_${key}` })) },
  }
  for (const output of template.outputs) {
    if (summaries[output.metricId]) output.options = { ...output.options, resultSummary: summaries[output.metricId] }
  }

  // 试算覆盖异常、恢复和缺少辅助样本；不改变六项原始评分输入的样本。
  const start = Number(simulation.configuration.enabledAt)
  for (let minute = 2; minute <= 20; minute += 4) {
    const time = start + minute * 60_000
    for (const [index, { key, property }] of diagnostics.entries()) {
      if (key === 'send' && minute >= 14) continue
      simulation.samples.push({ thingType: 'device', thingId: simulation.configuration.ownerId!, metricId: property,
        sampleId: `${key}-${minute}`, value: [18, 76, 80, 20][index], eventTime: time, ingestTime: time, processTime: time, quality: { valid: true } })
    }
  }
}
