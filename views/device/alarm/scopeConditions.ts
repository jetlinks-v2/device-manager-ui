import { isEqual } from 'lodash-es'
import type { ExpressionNode, StructuredExpression } from '@jetlinks-web-core/components/Expression/types'

export const providers = ['device-data', 'device-runtime']

export type Condition = {
  alias?: string
  deviceId?: string
  providerId?: string
  property?: string
  operator: string
  value?: number | boolean
}

type Fact = {
  alias: string
  fixed?: { type: string; id: string }
  member: { objectType: string; providerId: string; kind: string; memberId: string; objectId?: string }
  relation?: unknown
  exists?: boolean
  arguments?: Record<string, unknown>
}
type Conditions = { facts?: Fact[]; trigger?: StructuredExpression; recovery?: StructuredExpression }

export function comparison(id: string, operator: string, value?: number | boolean): ExpressionNode {
  return { type: 'binary', operator, left: { type: 'reference', id, path: [] },
    right: { type: 'literal', valueType: typeof value === 'boolean' ? 'boolean' : 'double', value } }
}

function stateTest(node: ExpressionNode, id: string, expected: boolean) {
  return node.type === 'binary' && node.operator === 'eq' && node.left?.type === 'reference' &&
    node.left.id === id && !node.left.path?.length && node.right?.type === 'literal' &&
    node.right.valueType === 'boolean' && node.right.value === expected
}

export function encodeConditions(inputId: string, rows: Condition[], trigger?: StructuredExpression, recovery?: StructuredExpression): Conditions {
  if (!rows.length) return { trigger, recovery }
  const reserved = new Set([inputId, ...rows.map(row => row.alias)])
  let next = 1
  const facts: Fact[] = []
  const start = [trigger?.root ?? comparison(inputId, 'eq', true)]
  const end = [recovery?.root ?? comparison(inputId, 'eq', false)]
  for (const row of rows) {
    if (!row.providerId || !row.property || row.value == null) throw new Error('Incomplete alarm condition')
    while (reserved.has('condition' + next)) next++
    const alias = row.alias ?? 'condition' + next++
    facts.push({ alias, ...(row.deviceId && { fixed: { type: 'device', id: row.deviceId } }),
      member: { objectType: 'device', providerId: row.providerId, kind: 'property', memberId: row.property } })
    const operand = comparison(alias, row.operator, row.value)
    start.push(operand)
    end.push({ type: 'unary', operator: 'not', operand })
  }
  return { facts, trigger: { version: 1, root: { type: 'logical', operator: 'and', operands: start } },
    recovery: { version: 1, root: { type: 'logical', operator: 'or', operands: end } } }
}

// 只有恢复表达式逐项对应时才允许编辑，保留自定义恢复逻辑的原文。
export function decodeConditions({ input, facts, trigger, recovery }: Conditions & { input: { id: string } }) {
  if (!Array.isArray(facts) || !facts.length || trigger?.version !== 1 || recovery?.version !== 1 ||
    trigger.root?.type !== 'logical' || trigger.root.operator !== 'and' ||
    recovery.root?.type !== 'logical' || recovery.root.operator !== 'or' ||
    !Array.isArray(trigger.root.operands) || !Array.isArray(recovery.root.operands)) return
  const [start, ...tests] = trigger.root.operands
  const [end, ...resets] = recovery.root.operands
  if (!start || !end || tests.length !== facts.length || resets.length !== facts.length) return
  const rows: Condition[] = []
  const used = new Set([input.id])
  for (const [i, fact] of facts.entries()) {
    if (!fact) return
    const { alias, fixed, member } = fact
    const test = tests[i], reset = resets[i]
    if (!alias || used.has(alias) || fact.exists || fact.relation || Object.keys(fact.arguments ?? {}).length ||
      (fixed && (fixed.type !== 'device' || !fixed.id)) || member?.objectType !== 'device' || member.objectId ||
      member.kind !== 'property' || !providers.includes(member.providerId) || !member.memberId ||
      test?.type !== 'binary' || test.left?.type !== 'reference' || test.left.id !== alias || test.left.path?.length ||
      test.right?.type !== 'literal' || reset?.type !== 'unary' || reset.operator !== 'not' || !isEqual(reset.operand, test)) return
    const { value, valueType } = test.right
    if (typeof value === 'boolean') {
      if (valueType !== 'boolean' || !['eq', 'ne'].includes(test.operator)) return
    } else if (typeof value !== 'number' || !Number.isFinite(value) || valueType !== 'double' ||
      !['gt', 'ge', 'lt', 'le', 'eq', 'ne'].includes(test.operator)) return
    used.add(alias)
    rows.push({ alias, deviceId: fixed?.id, providerId: member.providerId, property: member.memberId, operator: test.operator, value })
  }
  const state = stateTest(start, input.id, true) && stateTest(end, input.id, false)
  return { rows, trigger: state ? undefined : { version: 1 as const, root: start }, recovery: state ? undefined : { version: 1 as const, root: end } }
}
