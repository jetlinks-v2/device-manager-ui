import type { MetricTemplate, MetricTemplateStarter } from '@rule-engine-manager-ui/metric'
import { text, type Text, ref, param, number, boolean, absent, binary, eq, ne, ge, gt, and, when, tree, input, schedule, now, since } from './healthRuleExpressions'

const id = 'report-freshness'
const name = text('设备上报情况', 'Device reporting', 'デバイスの報告状況')
const description = text('查看属性最近何时上报；周期上报设备可按预期间隔和允许迟到检查超期。',
  'See when a property was last reported; check periodic reports against an expected interval and grace period.',
  'プロパティの最終報告時刻を確認し、定期報告の予定間隔と猶予時間に基づいて期限超過を判定します。')
const notes = text(
  '每分钟读取所选属性的当前观测，不加载历史窗口。按来源保存的真实观测时间判断，不代表平台接收时间。超期检查默认关闭；周期上报时按产品要求设置预期间隔和允许迟到，默认值仅是示例。变化才上报或休眠规律未声明时保持关闭。启用前已有的观测仍可判断新鲜度；缺少观测不能证明从未上报，来源时间晚于计算时间时无法判定。不计算周期完整率或网络丢包率。',
  'Read the selected property’s current observation every minute without a history window. Use its recorded observation time, which is not necessarily platform receipt time. Overdue checks are off by default. For periodic reporting, set the expected interval and grace period for the product; defaults are examples. Leave checks off for change-only reporting or undeclared sleep schedules. Observations from before activation remain usable. Missing evidence does not prove a first report never occurred; future observation times cannot be assessed. This does not calculate reporting completeness or network loss.',
  '毎分、選択したプロパティの現在の観測を読み取り、履歴ウィンドウは取得しません。保存された観測時刻を使用し、プラットフォーム受信時刻とは限りません。期限チェックは初期状態で無効です。定期報告では製品の要件に合わせて予定間隔と猶予時間を設定してください。初期値は例示です。変化時のみの報告や休眠予定が未定義の場合は無効のままにします。有効化前の観測も使用できます。観測がないことは初回報告がなかった証拠ではなく、未来の観測時刻は判定できません。報告完全率やネットワーク損失率は計算しません。',
)
const messages: Record<string, Text> = { name, description, notes }
const label = (key: string, value: Text) => { messages[key] = value; return value.zh }
const point = 'point'
const observed = ref('metricValues', point, 'inputTimeEnd')
const available = and(ne(ref(point), absent), ne(observed, absent), gt(observed, number(0)), ge(now, observed))
const age = since(observed)
const overdue = gt(age, binary('add', param('expectedIntervalSeconds'), param('graceSeconds')))
const stateName = text('上报状态', 'Reporting state', '報告状態')
const ageName = text('距最近上报', 'Time since last report', '最終報告からの経過時間')
const states = [
  text('已有上报记录', 'Report available', '報告記録あり'),
  text('在上报时限内', 'Within the reporting deadline', '報告期限内'),
  text('上报已超期', 'Report overdue', '報告期限超過'),
  text('暂无可用上报记录', 'No report evidence available', '利用可能な報告記録なし'),
  text('上报时间无法判定', 'Report time cannot be assessed', '報告時刻を判定できません'),
]
const template: MetricTemplate = {
  id: `iot-${id}`, version: '2', name: name.zh, thingType: 'device', enabled: true,
  // Only observation time participates; the property value has no type constraint.
  inputDefinitions: [{ id: point, name: label('input.point.name', text('监测的属性', 'Property to monitor', '監視するプロパティ')), presence: 'optional' }],
  parameterDefinitions: [
    { id: 'overdueCheckEnabled', name: label('parameter.overdueCheckEnabled.name', text('检查上报是否超期', 'Check for overdue reports', '報告の期限超過をチェック')),
      valueType: { type: 'boolean' }, expands: { defaultValue: false, editable: true } },
    { id: 'expectedIntervalSeconds', name: label('parameter.expectedIntervalSeconds.name', text('预期上报间隔', 'Expected reporting interval', '予定報告間隔')),
      valueType: { type: 'long', min: 1, unit: 's' }, expands: { defaultValue: 900, editable: true } },
    { id: 'graceSeconds', name: label('parameter.graceSeconds.name', text('允许迟到', 'Allowed lateness', '許容遅延')),
      valueType: { type: 'long', min: 0, unit: 's' }, expands: { defaultValue: 60, editable: true } },
  ],
  parameters: {},
  definitions: [
    { id: 'reportingState', name: label('rule.reportingState.name', stateName), type: 'composite', inputs: [input(point, 'optional')], window: schedule,
      expressionTree: tree(when(and(ne(ref(point), absent), ne(observed, absent)),
        when(available, when(eq(param('overdueCheckEnabled'), boolean(true)), when(overdue, number(2), number(1)), number(0)), number(4)), number(3))),
      resultType: { type: 'enum', valueType: { type: 'int' }, elements: states.map((state, value) => ({
        value, text: label(`rule.reportingState.result.enum.${value}`, state), textI18n: state,
      })) } },
    { id: 'ageSeconds', name: label('rule.ageSeconds.name', ageName), type: 'composite', inputs: [input(point, 'optional')], window: schedule,
      expressionTree: tree(when(available, age, absent)), resultType: { type: 'double', unit: 's' } },
  ],
  outputs: [
    { metricId: 'reportingState', label: label('output.reportingState.label', stateName), valueType: 'enum', metricKind: 'state', persist: true, publish: true,
      history: { mode: 'onChange', deadband: 0, intervalMillis: 0, maxIntervalMillis: 0 }, options: { explain: false } },
    { metricId: 'ageSeconds', label: label('output.ageSeconds.label', ageName), valueType: 'double', unit: 's', persist: false, publish: true },
  ],
  options: { category: 'connectivity', icon: 'ClockCircleOutlined', description: description.zh, notes: notes.zh, i18nMessages: messages,
    inputHints: { point: { sources: ['property'] } },
    presentation: { settings: { primaryOutput: 'reportingState', summaryOutputs: ['ageSeconds'] } },
  },
}
const device = 'example-reporting-device'
const start = 1_794_800_000_000
export const reportFreshness: MetricTemplateStarter = {
  id, name: name.zh, description: description.zh, groupId: 'connectivity', groupName: '通信观察',
  groupNameI18n: text('通信观察', 'Communication observations', '通信観測'), icon: 'ClockCircleOutlined',
  providerName: '通用 IoT 模板', providerNameI18n: text('通用 IoT 模板', 'General IoT templates', '汎用 IoT テンプレート'), template,
  simulation: {
    configuration: { ownerType: 'device', ownerId: device, targetType: 'device', targetId: device, slot: 'example',
      templateId: template.id, templateVersion: template.version, state: 'disabled', revision: 0, enabledAt: start,
      parameters: { overdueCheckEnabled: true, expectedIntervalSeconds: 120, graceSeconds: 60 },
      inputMappings: { point: { kind: 'property', id: 'temperature' } } },
    samples: [0, 60, 420].map((seconds, index) => ({ thingType: 'device', thingId: device, metricId: 'temperature',
      value: 20 + index, eventTime: start + seconds * 1000, ingestTime: start + seconds * 1000,
      processTime: start + seconds * 1000, quality: { valid: true } })),
    endAt: start + 600_000,
  },
}
