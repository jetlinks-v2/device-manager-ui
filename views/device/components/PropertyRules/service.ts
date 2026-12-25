// 当前登录主体的属性预处理规则。作用域与授权由入口提供，写入失败交给调用方保留草稿，不自动重放。
import { deviceAlarmApi } from '../../../../api/deviceAlarm'
import type { DeviceAlarmFormModel, DeviceAlarmTargetOption, ThingPropertyPreprocess } from '../../alarm/types'
import { isDeviceAlarmPreprocess } from '../../alarm/utils'
import { buildRule, isEmptyRule, parseRule, replaceAlarm, type ParsedRule, type RuleDraft } from './codec'

export interface RuleScope { productId: string; deviceId?: string; name?: string; canUpdate?: boolean }
export interface RuleSnapshot { raw: ThingPropertyPreprocess; hasOverride: boolean }

/** 两路读取任一失败则整个快照未知。先排除被覆盖的产品行，设备即使保存空链也阻断继承。 */
export async function loadRules(scope: RuleScope, property?: string | string[]) {
  const query = { paging: false, terms: property ? [{ column: 'property',
    ...(Array.isArray(property) ? { termType: 'in' } : {}), value: property }] : [] }
  const [product, device] = await Promise.all([
    deviceAlarmApi.queryProductAlarmList(scope.productId, query),
    scope.deviceId ? deviceAlarmApi.queryDeviceAlarmList(scope.productId, scope.deviceId, query) : Promise.resolve([]),
  ])
  const effective = new Map<string, RuleSnapshot>()
  for (const raw of product) if (raw.property) effective.set(raw.property, { raw, hasOverride: false })
  for (const raw of device) if (raw.property) {
    // 详情按未覆盖的产品行、设备行排列，覆盖项沿用设备端顺序。
    effective.delete(raw.property)
    effective.set(raw.property, { raw, hasOverride: true })
  }
  return { product, device, effective }
}

/** 新增只查本级已配置的告警。设备允许覆盖产品，同设备同属性不允许重复新增。 */
export async function queryConfiguredPropertyIds(target: Pick<DeviceAlarmTargetOption, 'source' | 'value' | 'productId' | 'deviceId'>) {
  const rows = target.source === 'product'
    ? await deviceAlarmApi.queryProductAlarmList(String(target.productId || target.value), { paging: false })
    : await deviceAlarmApi.queryDeviceAlarmList(String(target.productId), String(target.deviceId || target.value), { paging: false })
  return new Set(rows.filter(isDeviceAlarmPreprocess).map(row => row.property).filter(Boolean))
}

function assertWriteSuccess(response: unknown, fallbackMessage: string) {
  if (response && typeof response === 'object') {
    const envelope = response as { success?: unknown; status?: unknown; message?: unknown }
    if (envelope.success === false || ('status' in envelope && Number(envelope.status) >= 400)) {
      throw new Error(typeof envelope.message === 'string' && envelope.message ? envelope.message : fallbackMessage)
    }
  }
}

/** 整卡按解析快照编码，告警局部更新则传入已合并的链。仅空产品链使用 DELETE，设备空链仍需 PUT。 */
export async function saveRule(scope: RuleScope, property: string, input: ThingPropertyPreprocess | { parsed: ParsedRule; draft: RuleDraft }) {
  const raw = 'parsed' in input ? buildRule(input.parsed, input.draft) : input
  const response = scope.deviceId
    ? await deviceAlarmApi.saveDeviceAlarm(scope.productId, scope.deviceId, property, raw)
    : isEmptyRule(raw)
      ? await deviceAlarmApi.deleteProductAlarm(scope.productId, property)
      : await deviceAlarmApi.saveProductAlarm(scope.productId, property, raw)
  assertWriteSuccess(response, 'PropertyRules.saveFailed')
  return raw
}

/** 恢复继承只删除设备覆盖，不能删除产品配置。确认框与二次授权校验在编辑会话内完成。 */
export async function restoreRule(scope: RuleScope, property: string) {
  if (!scope.deviceId) throw new Error('Device scope required')
  const response = await deviceAlarmApi.deleteDeviceAlarm(scope.productId, scope.deviceId, property)
  assertWriteSuccess(response, 'PropertyRules.saveFailed')
  return response
}

/**
 * 全局弹窗只编辑告警节点。查重后重读当前生效链，保留其他处理器和扩展字段。
 * 请求等待期间目标或授权可变，写前由调用者再次确认。删除与编辑使用各自按钮授权。
 */
export async function changeAlarmRule(action: 'create' | 'edit' | 'remove', form: DeviceAlarmFormModel, canWrite: () => boolean) {
  const { source, targetId, property } = form
  const productId = String(form.productId || targetId)
  const deviceId = source === 'device' ? String(form.deviceId || targetId) : undefined
  if (action === 'create') {
    const configured = await queryConfiguredPropertyIds({ source, value: targetId, productId, deviceId })
    if (!canWrite()) return 'cancelled'
    if (configured.has(property)) return 'duplicate'
  }
  const scope = { productId, deviceId }
  const { effective } = await loadRules(scope, property)
  if (!canWrite()) return 'cancelled'
  const raw = effective.get(property)?.raw
  if (!parseRule(raw).editable) return 'readonly'
  await saveRule(scope, property, replaceAlarm(raw, action === 'remove' ? undefined : form))
  return 'written'
}
