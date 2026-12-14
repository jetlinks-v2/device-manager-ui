import { ge, number, text, when, type Text } from './healthRuleExpressions'

export const healthLevelName = text('健康等级', 'Health level', '健全性レベル')
export const healthLevelHint = text(
  '90–100 分：健康\n80–89 分：需关注\n60–79 分：异常\n0–59 分：严重异常',
  '90–100: Healthy\n80–89: Needs attention\n60–79: Abnormal\n0–59: Critical',
  '90–100 点：健全\n80–89 点：要注意\n60–79 点：異常\n0–59 点：重大な異常',
)
// Match the platform's device-state palette; these icons only affect presentation.
export const healthStatusIcon = {
  normal: 'color:#52c41a',
  attention: 'color:#faad14',
  abnormal: 'color:#fa8c16',
  critical: 'color:#ff4d4f',
  observing: 'color:#1677ff',
  unknown: 'color:#8c8c8c',
} as const
export type HealthStatusTone = keyof typeof healthStatusIcon

const levels = [
  { value: 'healthy', minimum: 90, label: text('健康', 'Healthy', '健全') },
  { value: 'attention', minimum: 80, label: text('需关注', 'Needs attention', '要注意') },
  { value: 'abnormal', minimum: 60, label: text('异常', 'Abnormal', '異常') },
] as const
const critical = { value: 'critical', label: text('严重异常', 'Critical', '重大な異常') } as const
const unknown = { value: 'unknown', label: text('未评估', 'Not assessed', '未評価') } as const
const literal = (value: string) => ({ type: 'literal', valueType: 'string', value })

export function healthLevelType(label: (key: string, value: Text) => string) {
  return { type: 'enum', valueType: { type: 'string' }, elements: [...levels, critical, unknown].map(item => ({
    value: item.value, text: label(`rule.healthLevel.result.enum.${item.value}`, item.label), textI18n: item.label,
    icon: item.value === 'healthy' ? healthStatusIcon.normal : healthStatusIcon[item.value],
  })) }
}

/** 按当轮有效的原始分分级，不能使用公开输出中已取整的分数。 */
export function healthLevelExpression(score: object, valid: object) {
  const level = levels.reduceRight<object>((fallback, item) => when(ge(score, number(item.minimum)), literal(item.value), fallback), literal(critical.value))
  return when(valid, level, literal(unknown.value))
}
