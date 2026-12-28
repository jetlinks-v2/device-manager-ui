import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { input, text, type Text } from './healthRuleExpressions'

const snapshotId = 'operationalResultFacts'
const diagnostics = [
  { key: 'ioWait', property: 'cpuIoWaitUsage', name: text('CPU I/O 等待', 'CPU I/O wait', 'CPU I/O 待機'), unit: '%' },
  { key: 'heap', property: 'memoryJvmHeapUsageRate', name: text('JVM 堆使用率', 'JVM heap usage', 'JVM ヒープ使用率'), unit: '%' },
  { key: 'receive', property: 'networkReceiveSpeed', name: text('接收速率', 'Receive throughput', '受信速度'), unit: 'Mbps' },
  { key: 'send', property: 'networkSendSpeed', name: text('发送速率', 'Send throughput', '送信速度'), unit: 'Mbps' },
] as const

type Deduction = { id: string; weight: string; name: Text }
type Reading = { key: string; name: Text; unit: string; threshold: string }
const metric = (key: string) => `metrics['${key}']`
const factTime = (key: string) => `metricValues['${key}'].getInputTimeEnd()`
const now = "#root.getReference('sample','processTime')"
const sameRound = (key: string) => `${metric(key)} != null && metricValues['${key}'].getEvaluationTime() == ${now}`
const range = (key: string, max?: number) => `${metric(key)} != null && ${metric(key)} >= 0${max === undefined ? '' : ` && ${metric(key)} <= ${max}`}`

/** 依据单独快照化，不挂到评分、枚举或计算过程上；只为同一周期的结果提供文案。 */
export function addGatewayResultFacts(
  template: MetricTemplate,
  simulation: NonNullable<MetricTemplateStarter['simulation']>,
  readings: readonly Reading[],
  maxAge: string,
  window: object,
  label: (key: string, name: Text) => string,
  deductions: readonly Deduction[],
  onlineRecoverySeconds: number,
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
    const seen = factTime(last)
    const stopped = `(${stage} == 3 || ${stage} == 6)`
    const knownReport = `${metric(last)} != null && ${activationTime} != null && ${seen} >= ${activationTime}`
    return [`'${threshold}': params['${threshold}']`,
      `'${status}': ${sameRound(status)} ? (${stage} == 5 ? 2 : (${stage} == 6 ? 3 : ${stage})) : null`,
      `'${last}': ${stopped} && ${knownReport} ? ${seen} : null`]
  }))
  const totalWeight = deductions.map(({ weight }) => `params['${weight}']`).join(' + ')
  entries.push(...deductions.map(({ id, weight }) =>
    `'${id}': ${sameRound(id)} && ${sameRound('rawHealthScore')} ? ${metric(id)} * 1.0 * params['${weight}'] / (${totalWeight}) : null`))
  entries.push(`'connection': ${sameRound('connection')} ? ${metric('connection')} : null`,
    `'disconnects': ${sameRound('connectionStatistics')} ? ${metric('connectionStatistics')}['inactiveCount'] : null`,
    `'connectionSeconds': ${sameRound('connectionDuration')} ? ${metric('connectionDuration')} : null`,
    `'recoverySeconds': ${onlineRecoverySeconds}`,
    `'enabledAt': ${activationTime}`,
    `'offlineAge': ${sameRound('offlineReportingAge')} ? ${metric('offlineReportingAge')} : null`,
    "'cd': params['cd']")
  const name = text('运行详情', 'Operating status details', '稼働状況の詳細')
  template.definitions.push({ id: snapshotId, name: label(`rule.${snapshotId}.name`, name), type: 'composite', window,
    inputs: [...facts.map(({ key }) => input(key, 'optional', maxAge)),
      ...readings.flatMap(({ key }) => [input(`${key}Reporting`, 'optional'), { ...input(key, 'optional'), id: `last_${key}` }]),
      ...['connection', 'connectionStatistics', 'connectionDuration', 'offlineReportingAge', 'rawHealthScore', ...deductions.map(({ id }) => id)]
        .map(key => input(key, 'optional'))],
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
    connectionDuration: { kind: 'connectionDuration', state: 'connection', stateOutput: 'connection' },
    cpuState: { kind: 'readings', readings: [reading('cpu', [1]), reading('ioWait', [1])] },
    memoryState: { kind: 'readings', readings: [reading('memory', [1]), reading('heap', [1])] },
    diskState: { kind: 'readings', readings: [reading('capacity', [1, 3], true), reading('busy', [2, 3]), reading('queue', [2, 3])] },
    networkState: { kind: 'readings', readings: [reading('drops', [1]), reading('receive', [1]), reading('send', [1])] },
    connectionHealth: { kind: 'readings', readings: [{ key: 'disconnects', states: [2], name: text('近 1 小时掉线', 'Disconnects in the last hour', '直近 1 時間の切断'), threshold: 'cd', showThreshold: true }] },
    monitoringState: { kind: 'reporting', enabledAt: 'enabledAt', offlineAge: 'offlineAge',
      sources: readings.map(({ key, name }) => ({ name, state: `${key}Reporting`, last: `last_${key}` })) },
  }
  const noReading = text('本轮缺少可用于判定的有效监测数据。',
    'No usable monitoring data for this evaluation.', '今回の判定に使える監視データがありません。')
  const evidence = (note: Text) => [text(`{summary}。${note.zh}`, `{summary}. ${note.en}`, `{summary}。${note.ja}`), note]
  const withReadings = (rule: string, normal: Text, active: Text) => ({
    noteRuleDurations: { dwell: { rule, field: 'dwell' }, recovery: { rule, field: 'recovery' } },
    stateNotes: { 0: normal, 1: evidence(active), 2: noReading },
  })
  const ioExplanation = text('两项 I/O 读数需同时达到各自阈值并持续 {dwell} 才确认压力；任一项低于阈值持续 {recovery} 后恢复。',
    'Both I/O readings must reach their thresholds for {dwell} to confirm pressure; it clears after either reading stays below its threshold for {recovery}.',
    '両方の I/O 観測値がしきい値以上で {dwell} 続くと負荷を確認し、どちらかがしきい値未満で {recovery} 続くと復旧します。')
  const lowSpace = text('有效容量使用率达到阈值即判为空间不足。',
    'Low space is detected when valid capacity utilization reaches its threshold.', '有効なディスク使用率がしきい値に達すると、空き容量不足と判定します。')
  const cardReadings: Record<string, object> = {
    healthScore: { levelOutput: 'healthLevel', levelHintFromOutput: true, levelFirst: true,
      noteDeductions: {
        items: deductions.map(({ id, name }) => ({ key: id, name })),
        line: text('{name} 扣 {points} 分', '{name}: −{points} points', '{name}：{points} 点減点'),
        none: text('本轮各项均未扣分。', 'No deductions this evaluation.', '今回の減点はありません。'),
      },
      note: text('按资源运行、必需属性上报和平台连接情况加权扣分。',
        'Weighted deductions reflect resource operation, required reporting, and platform connectivity.', 'リソースの稼働状況、必須属性の報告状況、プラットフォーム接続状況を重み付けして減点します。'),
    },
    healthLevel: {
      stateNotes: { unknown: text('本轮未得到有效的健康度评分。', 'No valid health score was produced this evaluation.', '今回は有効な健全性スコアを算出できませんでした。') },
      note: text('按取整前评分判定：90 分及以上为健康，80 至不足 90 分为需关注，60 至不足 80 分为异常，低于 60 分为严重异常。',
        'Uses the unrounded score: Healthy ≥90; Needs attention ≥80 and <90; Abnormal ≥60 and <80; Critical <60.',
        '丸め前のスコアで判定します。90 点以上：健全、80 点以上 90 点未満：要注意、60 点以上 80 点未満：異常、60 点未満：重大な異常。'),
    },
    cpuState: { percent: 'cpu', states: [0, 1], ...withReadings('cpuAbnormal',
      text('未判定为 CPU 持续高占用。', 'Sustained high CPU usage was not confirmed.', 'CPU 高使用率の継続は確認されていません。'),
      text('占用率达到阈值持续 {dwell} 后确认异常，低于阈值持续 {recovery} 后恢复。',
        'Confirms high usage after {dwell} at or above the threshold; clears after {recovery} below it.',
        '使用率がしきい値以上で {dwell} 続くと異常を確認し、未満で {recovery} 続くと復旧します。')) },
    memoryState: withReadings('memoryAbnormal',
      text('未判定为内存持续高占用。', 'Sustained high memory usage was not confirmed.', 'メモリー高使用率の継続は確認されていません。'),
      text('占用率达到阈值持续 {dwell} 后确认异常，低于阈值持续 {recovery} 后恢复。',
        'Confirms high usage after {dwell} at or above the threshold; clears after {recovery} below it.',
        '使用率がしきい値以上で {dwell} 続くと異常を確認し、未満で {recovery} 続くと復旧します。')),
    networkState: withReadings('networkAbnormal',
      text('未判定为网络持续丢包。', 'Sustained receive discards were not confirmed.', 'ネットワーク受信破棄の継続は確認されていません。'),
      text('接收丢包率达到阈值持续 {dwell} 后确认异常，低于阈值持续 {recovery} 后恢复。',
        'Confirms sustained discards after {dwell} at or above the threshold; clears after {recovery} below it.',
        '受信破棄率がしきい値以上で {dwell} 続くと異常を確認し、未満で {recovery} 続くと復旧します。')),
    diskState: {
      noteRuleDurations: { dwell: { rule: 'diskIoAbnormal', field: 'dwell' }, recovery: { rule: 'diskIoAbnormal', field: 'recovery' } },
      stateNotes: {
        0: text('未判定为空间不足或 I/O 持续压力。', 'Neither low space nor sustained I/O pressure was confirmed.', '空き容量不足も I/O 負荷の継続も確認されていません。'),
        1: evidence(lowSpace), 2: evidence(ioExplanation),
        3: evidence(text(`${lowSpace.zh}${ioExplanation.zh}`, `${lowSpace.en} ${ioExplanation.en}`, `${lowSpace.ja}${ioExplanation.ja}`)),
        4: text('缺少有效的容量读数或同次 I/O 繁忙率、队列读数，无法完成判定。',
          'Disk capacity data or paired I/O busy rate and queue data are unavailable.', '有効な容量データ、または同時刻の I/O 稼働率とキュー長がなく、判定できません。'),
      },
    },
    monitoringState: { noteFromSummary: true, stateNotes: {
      0: text('仍在等待资源属性首次上报，尚未超出等待时长。', 'Still waiting for an initial resource report within the grace period.', 'リソース属性の初回報告を待機中で、猶予時間内です。'),
      1: text('必需资源属性均在允许时长内有上报。', 'All required resource properties have reported within the allowed time.', 'すべての必須リソース属性が許容時間内に報告されています。'),
      2: text('有必需资源属性的首报等待已超时。', 'An initial report is overdue for a required resource property.', '必須リソース属性の初回報告が猶予時間を超えました。'),
      3: text('有必需资源属性的停报时长已超限。', 'A required resource property has stopped reporting beyond the allowed time.', '必須リソース属性の報告停止が許容時間を超えました。'),
      4: text('本轮没有足够依据确认上报状态。', 'There is not enough evidence to confirm reporting status.', '今回の報告状態を確認できる情報が不足しています。'),
    } },
    connectionHealth: {
      noteFacts: { disconnects: { key: 'disconnects' }, threshold: { key: 'cd' },
        connected: { key: 'connectionSeconds', format: 'duration' }, recovery: { key: 'recoverySeconds', format: 'duration' } },
      stateNotes: {
        0: text('本轮确认节点处于离线状态。', 'The node is confirmed offline.', 'ノードがオフラインであることを確認しました。'),
        1: text('已确认连续在线，近 1 小时的已知掉线未达到异常阈值，且有足够的在线或历史记录。',
          'Continuous connectivity is confirmed, known disconnects in the last hour are below the threshold, and connection history is sufficient.', '連続オンラインを確認でき、直近 1 時間の確認済み切断回数はしきい値未満で、接続履歴も十分です。'),
        2: [text('节点当前在线，近 1 小时确认掉线 {disconnects} 次，已达到异常阈值（{threshold} 次）。',
          'The node is online, but {disconnects} confirmed disconnects in the last hour meet the threshold ({threshold}).',
          '現在オンラインですが、直近 1 時間の確認済み切断 {disconnects} 回はしきい値（{threshold} 回）に達しています。'),
          text('节点当前在线，近 1 小时确认的掉线次数已达到异常阈值。', 'The node is online, but confirmed hourly disconnects meet the threshold.', '現在オンラインですが、直近 1 時間の確認済み切断回数がしきい値に達しています。')],
        3: text('本轮没有可用的平台连接状态。', 'No usable platform connection state this evaluation.', '今回、プラットフォーム接続状態を取得できませんでした。'),
        4: text('节点当前在线，但上线起点未知或近 1 小时的历史覆盖不足，暂不能判定稳定性。',
          'The node is online, but the start time is unknown or the past hour lacks sufficient history to judge stability.', '現在オンラインですが、接続開始時刻が不明か、直近 1 時間の履歴が不足しているため、接続の安定性は判定できません。'),
        5: [text('已连续在线 {connected}，未满恢复观察时长 {recovery}。', 'Online for {connected}, shorter than the {recovery} recovery period.', '連続オンラインは {connected} で、復旧確認時間の {recovery} に達していません。'),
          text('已恢复在线，尚未达到恢复观察时长。', 'The node is back online, but the recovery period has not elapsed.', 'オンラインに戻りましたが、まだ復旧確認時間に達していません。')],
      },
    },
    connectionDuration: { note: text('从本次上线或离线开始计算，不是累计时长。',
      'Time since the current online or offline period began, not cumulative time.', '今回のオンラインまたはオフラインが始まってからの時間です。累積時間ではありません。') },
  }
  for (const output of template.outputs) {
    if (summaries[output.metricId]) output.options = { ...output.options, resultSummary: summaries[output.metricId] }
    if (cardReadings[output.metricId]) output.options = { ...output.options, cardReading: cardReadings[output.metricId] }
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
