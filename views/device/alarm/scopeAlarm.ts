import { request, type Request } from '@jetlinks-web/core'
import { isNumberProperty } from './utils'
import { comparison, decodeConditions, encodeConditions, providers, type Condition } from './scopeConditions'
import { canEditActions, type ScopeActions } from './scopeProcesses'
import type { StructuredExpression } from '@jetlinks-web-core/components/Expression/types'
import type { ThingModelValueType } from './types'
import type { IotAlarmTargetSelectQuery as Query } from './components/IotAlarmTargetSelect.vue'

export const rootTypes = ['product', 'device', 'deviceGroup', 'space'] as const
export type RootType = typeof rootTypes[number]
export type Root = { objectType: RootType; objectId: string }
export type Target = 'self' | 'fixed' | 'resolved'
export type Operator = 'gt' | 'ge' | 'lt' | 'le'
export type Threshold = { operator: Operator; value?: number }
export type Form = {
  id?: string; revision?: number; description?: string; name: string; level?: number; roots: Root[]
  providerId?: string; stateInput?: boolean
  property?: string; sourceId?: string; inputId?: string; targetMode: Target; targetId?: string; targetType: 'device' | 'space'
  trigger: Threshold; recovery: Threshold
  conditions: Condition[]; actions?: ScopeActions
}
export type Property = { id: string; name: string; unit?: string; valueType?: ThingModelValueType; providerId: string }
const paths = {
  product: { relationId: 'product', direction: 'in' },
  deviceGroup: { relationId: 'members', direction: 'out' },
  space: { relationId: 'contains', direction: 'out' },
} as const
const urls = { device: '/device-instance', product: '/device/product', deviceGroup: '/device/group', space: '/space' }
const http: Pick<Request, 'post'> = request
const base = '/alarm/config'
export const propertyKey = (providerId = providers[0], property?: string) => property ? JSON.stringify([providerId, property]) : undefined
const subjectType = 'device'
export const operators = { gt: '>', ge: '≥', lt: '<', le: '≤' }
export const complements = { gt: 'le', ge: 'lt', lt: 'ge', le: 'gt' } as const

export function newScopeAlarm(level?: number): Form {
  return { name: '', level, roots: [], conditions: [], targetMode: 'self', targetType: 'device',
    trigger: { operator: 'gt' }, recovery: { operator: 'le' } }
}

export const singleDevice = (roots: Root[]) => roots.length === 1 && roots[0].objectType === 'device'

function scope({ objectType, objectId }: Root) {
  return objectType === 'device' ? { objectType, objectId, kind: 'direct' }
    : { objectType, objectId, kind: 'members', ...paths[objectType] }
}

export const alarmTargetType = (form: Form) =>
  form.targetMode === 'fixed' ? form.targetType : form.targetMode === 'resolved' ? 'space' : 'device'

export function scopePayload(form: Form) {
  const { id, revision, name, description, level, targetMode, sourceId, property, inputId = 'value' } = form
  const condition = ({ operator, value }: Threshold): StructuredExpression | undefined =>
    form.stateInput ? undefined : { version: 1, root: comparison(inputId, operator, value) }
  return { id, revision, name: name.trim(), description, level, subjectType, scopes: form.roots.map(scope), targetMode,
    targetType: alarmTargetType(form),
    targetId: targetMode === 'fixed' ? form.targetId : undefined,
    targetBinding: targetMode === 'resolved' ? { from: 'subject', path: [
      { relationId: 'contains', direction: 'in', objectType: 'space' },
    ] } : undefined,
    evaluation: { input: { id: inputId, source: { provider: 'objects', sourceType: 'property',
      configuration: { providerId: form.providerId ?? providers[0], property }, subject: sourceId ? { type: subjectType, id: sourceId } : undefined } },
      ...encodeConditions(inputId, form.conditions, condition(form.trigger), condition(form.recovery)),
      ...(form.actions && { actions: form.actions }) } }
}

export type Rule = ReturnType<typeof scopePayload> & {
  id: string; revision: number; detailReadable?: boolean; state: string | { value: string }
  evaluation: { activePeriod?: unknown; actions?: unknown; facts?: unknown[]; applicableWhen?: unknown }
}
export const enabled = (row: Rule) => (typeof row.state === 'string' ? row.state : row.state?.value) === 'enabled'

// 只允许回写该编辑器能完整表示的策略，不能把复杂表达式或其他关系静默改成简单阈值。
export function editScopeAlarm(row: Rule): Form | undefined {
  const e = row.evaluation
  const input = e?.input
  const source = input?.source
  const path = row.targetBinding?.path
  if (row.detailReadable === false || !row.scopes?.length || !row.revision || row.subjectType !== subjectType ||
    !input?.id || e.activePeriod || !canEditActions(e.actions) || e.applicableWhen ||
    source?.provider !== 'objects' || source.sourceType !== 'property' ||
    !providers.includes(source.configuration?.providerId) || !source.configuration.property || 'parameters' in source.configuration ||
    (source.subject && source.subject.type !== subjectType) ||
    (!singleDevice(row.scopes) && (source.subject || row.targetMode !== 'self')) ||
    !['self', 'fixed', 'resolved'].includes(row.targetMode) || !['device', 'space'].includes(row.targetType) ||
    (row.targetMode === 'resolved' && (path?.length !== 1 || path[0].relationId !== 'contains' ||
      path[0].direction !== 'in' || path[0].objectType !== 'space')) ||
    !row.scopes.every(item => rootTypes.includes(item.objectType) &&
      Object.entries(scope(item)).every(([key, value]) => item[key as keyof typeof item] === value))) return
  function parse(expr?: StructuredExpression): Threshold | undefined {
    const node = expr?.root
    if (expr?.version !== 1 || node?.type !== 'binary' || !Object.hasOwn(operators, node.operator) || node.left?.type !== 'reference' ||
      node.left.id !== input.id || node.left.path?.length || node.right?.type !== 'literal' || !Number.isFinite(node.right.value) ||
      typeof node.right.value !== 'number' || !['int', 'double'].includes(node.right.valueType)) return
    return { operator: node.operator as Operator, value: node.right.value }
  }
  const decoded = e.facts?.length ? decodeConditions(e) : { rows: [], trigger: e.trigger, recovery: e.recovery }
  if (!decoded) return
  const stateInput = decoded.trigger == null && decoded.recovery == null
  const { trigger, recovery } = stateInput ? newScopeAlarm() : { trigger: parse(decoded.trigger), recovery: parse(decoded.recovery) }
  if (!trigger || !recovery) return
  return { id: row.id, revision: row.revision, name: row.name, description: row.description, level: row.level,
    roots: row.scopes.map(({ objectType, objectId }) => ({ objectType, objectId })),
    conditions: decoded.rows, actions: e.actions ?? undefined,
    providerId: source.configuration.providerId, stateInput, inputId: input.id, property: source.configuration.property, sourceId: source.subject?.id, targetMode: row.targetMode,
    targetType: row.targetType === 'space' ? 'space' : 'device', targetId: row.targetId, trigger, recovery }
}

export function thresholdOverlap(a: Threshold, b: Threshold) {
  if (a.value == null || b.value == null) return false
  const high = a.operator === 'gt' || a.operator === 'ge'
  return high === (b.operator === 'gt' || b.operator === 'ge') ||
    (high ? a.value < b.value : a.value > b.value) ||
    (a.value === b.value && ['le', 'ge'].includes(a.operator) && ['le', 'ge'].includes(b.operator))
}

async function post<T>(url: string, body: object) {
  const response = await http.post<T>(url, body)
  if (response.success === false || (response.status ?? 200) >= 400) throw new Error('Alarm request failed (' + response.status + ')')
  return response.result
}

export async function scopeOptions(type: RootType, { keyword, pageIndex, pageSize }: Query, ids?: string[]) {
  const terms = ids ? [{ column: 'id', termType: 'in', value: ids }]
    : keyword ? [{ column: 'name', termType: 'like', value: '%' + keyword + '%' }] : []
  const page = await post<{ data: { id: string; name?: string }[] }>(urls[type] + '/_query', { pageIndex, pageSize, terms })
  return { data: page.data.map(item => ({ label: item.name || item.id, value: item.id })) }
}

export async function commonProperties(roots: Root[]) {
  const scopes = roots.map(scope)
  const responses = await Promise.allSettled(providers.map(async providerId => {
    const fields = await post<Property[]>(base + '/properties/_query', { subjectType, scopes, providerId })
    return fields.filter(field => !field.valueType || isNumberProperty(field) || field.valueType.type === 'boolean')
      .map(field => ({ ...field, providerId }))
  }))
  const options = responses.flatMap(result => result.status === 'fulfilled' ? result.value : [])
  const failed = responses.find(result => result.status === 'rejected')
  if (!options.length && failed) throw failed.reason
  return options
}
export function scopeRules(pageIndex: number, keyword: string) {
  const terms = [{ column: 'subjectType', termType: 'eq', value: subjectType }]
  if (keyword.trim()) terms.push({ column: 'name', termType: 'like', value: '%' + keyword.trim() + '%' })
  return post<{ data: Rule[]; total: number }>(base + '/detail/_query', {
    pageIndex, pageSize: 10, terms, sorts: [{ name: 'modifyTime', order: 'desc' }, { name: 'id', order: 'desc' }],
  })
}
export const toggleRule = (row: Rule) => post<void>(base + '/' + encodeURIComponent(row.id) + (enabled(row) ? '/_disable' : '/_enable'), {})
export const validate = (form: Form) => post(base + '/_validate', scopePayload(form))
export const saveRule = (form: Form) => post<Rule>(base + '/detail/_save', scopePayload(form))
export const simulate = (form: Form, value: number | boolean, deviceId?: string) =>
  post<'enter' | 'hold' | 'clear' | 'unknown'>(base + '/_simulate', { policy: scopePayload(form), value,
    ...(deviceId && { subject: { type: subjectType, id: deviceId } }) })
