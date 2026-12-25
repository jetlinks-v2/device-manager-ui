// 仅编排当前授权下的告警查询、通知资源与设备库还原。规则继承和局部写入由 PropertyRules/service 统一处理。
import { notificationIsConfigured } from './notificationRecipients'
import { deviceAlarmApi } from '../../../api/deviceAlarm'
import i18n from '@jetlinks-web-core/locales'
import { restoreDeviceLibraryAlarms_api } from '@device-manager-ui/api/device-library'
import { detail as getDeviceDetail } from '@device-manager-ui/api/instance'
import { withIotDeviceListDefaultTerms } from '@device-manager-ui/api/deviceListDefaultTerms'
import { isAlarmProperty } from './conditions'
import { queryConfiguredPropertyIds } from '../components/PropertyRules/service'
import { replaceAlarm } from '../components/PropertyRules/codec'
import { localizeDeviceLibraryPreprocessors, resolveI18nText } from './deviceLibraryI18n'
import { normalizeNotification, parseMetadata, propertyIdOf, toDeviceAlarmPageRow } from './utils'
import { fixedNotificationMethods, isFixedNotificationChannel } from './notificationFixedChannels'
import { hasTemplateBinding, verifiedTemplateState, type TemplateState } from './notificationTemplateStatus'
import { alarmRecipientKinds, recipientDirectoryOptions } from './notificationTargets'
import type {
  AlarmLevelOption,
  DeviceAlarmDimensionKind,
  DeviceAlarmNotifyMethod,
  DeviceAlarmNotifyUser,
  DeviceAlarmPageResult,
  DeviceAlarmSource,
  DeviceAlarmTargetOption,
  DeviceAlarmTargetPage,
  DeviceAlarmLibraryTemplate,
  DeviceAlarmRow,
  ThingModelProperty,
  ThingPropertyPreprocess,
} from './types'

type ApiResponse<T> = T | { result?: T; data?: T }
type MarketplaceCapabilityPackage = Record<string, any> & {
  resources?: Record<string, any>[]
}
type ProductAlarmNotificationSnapshot = {
  productId: string
  property: string
  notification: DeviceAlarmRow['notification']
}

const DEVICE_ALARM_NOTIFY_PROVIDER = 'alarm-device'

const unwrapResult = <T>(response: ApiResponse<T>): T => {
  if (response && typeof response === 'object') {
    const envelope = response as { success?: unknown; status?: unknown; message?: unknown }
    if (envelope.success === false || ('status' in envelope && Number(envelope.status) >= 400)) {
      throw new Error(typeof envelope.message === 'string' && envelope.message ? envelope.message : 'DeviceAlarm request failed')
    }
    if ('result' in response) return response.result as T
    if ('data' in response) return response.data as T
  }
  return response as T
}

const unwrapArray = <T>(response: unknown): T[] => {
  const result = unwrapResult<any>(response as ApiResponse<any>)
  if (Array.isArray(result)) return result as T[]
  if (Array.isArray(result?.data)) return result.data as T[]
  if (Array.isArray(result?.records)) return result.records as T[]
  return []
}

// === 1. 告警级别、可见目标与属性分页 ===
export async function queryDefaultAlarmLevels(): Promise<AlarmLevelOption[]> {
  const entity = unwrapResult<any>(await deviceAlarmApi.queryDefaultAlarmLevels())
  const rows = Array.isArray(entity?.levels) ? entity.levels : []
  return rows
    .map((item: Record<string, any>) => {
      const value = Number(item?.level)
      const label = String(item?.title ?? item?.i18nMessages?.zh ?? item?.name ?? value)
      return Number.isInteger(value) ? { label, value } : undefined
    })
    .filter((item: AlarmLevelOption | undefined): item is AlarmLevelOption => Boolean(item))
}

/**
 * 设备详情含独立物模型和产品继承结果，不能回退到不完整的列表字段。
 * 先确认物模型所属目标仍有效，再为新增操作读取本级已配置属性，避免为过期目标追加请求。
 */
export async function queryAlarmProperties(target: DeviceAlarmTargetOption, excludeConfigured: boolean, current: () => boolean): Promise<ThingModelProperty[]> {
  let metadata = target.metadata
  if (target.source === 'device') {
    const detail = unwrapResult<{ metadata?: unknown }>(await getDeviceDetail(String(target.deviceId || target.value)))
    metadata = detail?.metadata
  } else if (!parseMetadata(metadata).properties.length && target.productId?.trim()) {
    const detail = unwrapResult<{ metadata?: unknown; deriveMetadata?: unknown; thingModel?: unknown }>(
      await deviceAlarmApi.getProductDetail(target.productId.trim()))
    metadata = detail?.metadata ?? detail?.deriveMetadata ?? detail?.thingModel
  }
  if (!current()) return []
  const configured = excludeConfigured ? await queryConfiguredPropertyIds(target) : undefined
  return parseMetadata(metadata).properties.filter(isAlarmProperty).map(property => ({
    ...property, alarmConfigured: configured?.has(propertyIdOf(property)) ?? false,
  }))
}

export async function queryAlarmTargetPage(
  source: DeviceAlarmSource,
  params: { keyword?: string; pageIndex?: number; pageSize?: number; productId?: string } = {},
): Promise<DeviceAlarmTargetPage> {
  const pageIndex = Math.max(0, Number(params.pageIndex ?? 0))
  const pageSize = Math.max(1, Number(params.pageSize ?? 20))
  const terms = params.keyword
    ? [{ column: 'name', termType: 'like', value: `%${params.keyword}%` }]
    : []
  if (source === 'product') {
    const result = unwrapResult<any>(await deviceAlarmApi.queryProducts({
      pageIndex,
      pageSize,
      sorts: [{ name: 'createTime', order: 'desc' }],
      terms,
    }))
    const page = normalizeAlarmTargetPage(result, pageIndex, pageSize)
    return {
      data: page.data
      .map((item) => ({
        label: String(item?.name ?? item?.id ?? ''),
        value: String(item?.id ?? ''),
        source,
        productId: String(item?.id ?? ''),
        metadata: item?.metadata,
      }))
      .filter((item) => item.value),
      total: page.total,
    }
  }

  const result = unwrapResult<any>(await deviceAlarmApi.queryDevices({
    pageIndex,
    pageSize,
    sorts: [{ name: 'createTime', order: 'desc' }],
    terms: withIotDeviceListDefaultTerms([
      ...(params.productId ? [{ column: 'productId', termType: 'eq', value: params.productId }] : []),
      ...terms,
    ]),
  }))
  const page = normalizeAlarmTargetPage(result, pageIndex, pageSize)
  return {
    data: page.data
    .map((item) => ({
      label: String(item?.name ?? item?.id ?? ''),
      value: String(item?.id ?? ''),
      source,
      productId: String(item?.productId ?? ''),
      deviceId: String(item?.id ?? ''),
      metadata: item?.metadata,
    }))
    .filter((item) => item.value && item.productId),
    total: page.total,
  }
}

function normalizeAlarmTargetPage(value: unknown, pageIndex: number, pageSize: number) {
  const page = isRecord(value) && isRecord(value.result)
    ? value.result
    : isRecord(value) && isRecord(value.data) && !Array.isArray(value.data)
      ? value.data
      : value
  const rows = Array.isArray(page)
    ? page
    : isRecord(page) && Array.isArray(page.data)
      ? page.data
      : isRecord(page) && Array.isArray(page.records)
        ? page.records
        : []
  return {
    data: rows,
    total: Number(isRecord(page) ? page.total ?? page.count ?? page.totalElements ?? pageIndex * pageSize + rows.length : pageIndex * pageSize + rows.length),
  }
}

export async function queryDeviceAlarmPage(data: Record<string, any>): Promise<DeviceAlarmPageResult> {
  const result = unwrapResult<any>(await deviceAlarmApi.queryDeviceAlarmPage(data))
  const rows = Array.isArray(result?.data)
    ? result.data
    : Array.isArray(result?.records)
      ? result.records
      : Array.isArray(result)
        ? result
        : []
  return {
    data: rows
      .map(normalizeDeviceAlarmPageRecord)
      .filter((item: ThingPropertyPreprocess | undefined): item is ThingPropertyPreprocess => Boolean(item)),
    total: Number(result?.total ?? rows.length),
  }
}

// === 2. 通知渠道与接收人 ===
// 仅在用户有权访问的已启用配置中识别渠道。模板不可见时保留可选项，标记状态未知。
export async function queryAlarmRecipientDimensions(kind: DeviceAlarmDimensionKind) {
  const response = await (kind === 'org' ? deviceAlarmApi.queryOrganizations() : deviceAlarmApi.queryRoles())
  return recipientDirectoryOptions(kind, response)
}

export async function queryDeviceAlarmNotifyMethods(): Promise<DeviceAlarmNotifyMethod[]> {
  const [types, providers]: [unknown[], unknown[]] = await Promise.all([
    deviceAlarmApi.queryNotifyTypes().then(unwrapNotifyList), deviceAlarmApi.queryNotifyChannels().then(unwrapNotifyList),
  ])
  const methodIds = new Set(types.filter(isRecord).map(type => stringify(type.id)))
  const candidates = providers.filter(isRecord).filter(provider =>
    ['alarm-device', 'alarm-device-relieve'].includes(stringify(provider.provider)) && isEnabledState(provider.state)
    && stringify(provider.id) && normalizeRecords(provider.channels).some(channel =>
      channel.channelProvider !== 'inside-mail' && methodIds.has(stringify(channel.channelProvider))
      && isEnabledState(channel.state) && hasTemplateBinding(channel)))
  const details = new Map<string, unknown>()
  await Promise.all(candidates.map(async provider => {
    try {
      const response = await deviceAlarmApi.queryNotifyTemplates(stringify(provider.id))
      if (isRecord(response) && (response.success === false || Number(response.status) >= 400)) return
      details.set(stringify(provider.id), unwrapResult(response))
    } catch {
      // An unavailable or forbidden template lookup is unknown, not configured or an empty picker.
      details.set(stringify(provider.id), undefined)
    }
  }))
  const notifierIds = [...new Set(candidates.flatMap(provider => normalizeRecords(provider.channels))
    .filter(channel => /dingtalk|weixin/i.test(stringify(channel.channelProvider)) && hasTemplateBinding(channel))
    .map(channel => stringify(channel.channelConfiguration?.notifierId)).filter(Boolean))]
  const notifiers = new Map<string, Record<string, any>>()
  await Promise.all(notifierIds.map(async id => {
    try {
      const response = await deviceAlarmApi.queryNotifier(id)
      if (isRecord(response) && (response.success === false || Number(response.status) >= 400)) throw new Error('Unable to load notifier configuration')
      const config = unwrapResult(response)
      if (!isRecord(config) || !config.provider) throw new Error('Invalid notifier configuration')
      notifiers.set(id, config)
    } catch (error) {
      // 钉钉分类失败仍阻止误将机器人当作人员渠道；企微未知配置保留普通人员入口。
      if (candidates.some(provider => normalizeRecords(provider.channels).some(channel =>
        /dingtalk/i.test(stringify(channel.channelProvider)) && stringify(channel.channelConfiguration?.notifierId) === id))) throw error
    }
  }))
  return toNotifyMethods(types, providers, details, notifiers)
}

function unwrapNotifyList(response: unknown): unknown[] {
  const result = unwrapResult(response as ApiResponse<unknown>)
  if (!Array.isArray(result) || isRecord(response) && (response.success === false || Number(response.status) >= 400)) {
    throw new Error('Unable to load notification configuration')
  }
  return result
}

/** Only the current user's enabled device-alarm configuration grants selectable delivery types. */
export function toNotifyMethods(types: unknown[], providers?: unknown[], details: ReadonlyMap<string, unknown> = new Map(), notifiers: ReadonlyMap<string, Record<string, any>> = new Map()): DeviceAlarmNotifyMethod[] {
  const available = (providers ?? []).filter(isRecord).filter(provider => isEnabledState(provider.state))
  if (!available.some(provider => provider.provider === DEVICE_ALARM_NOTIFY_PROVIDER)) return []
  const fixed = fixedNotificationMethods(available, details, notifiers)
  const fixedIds = new Set(available.flatMap(provider => normalizeRecords(provider.channels))
    .filter(channel => isFixedNotificationChannel(channel, notifiers)).map(channel => stringify(channel.id)))
  // 固定地址只保留具名实例，避免 WebHook 同时被当作人员类型选择并要求接收人。
  const ordinary = types.filter(isRecord).flatMap(type => {
    const id = stringify(type.id)
    if (!id) return []
    const key = notifyMethodKey(id)
    const channels = (topic: string) => available.filter(provider => provider.provider === topic)
      .flatMap(provider => normalizeRecords(provider.channels))
      .filter(channel => channel.channelProvider === id && isEnabledState(channel.state) && !fixedIds.has(stringify(channel.id)))
    const status = (topic: string): NonNullable<DeviceAlarmNotifyMethod['templates']>['trigger'] => {
      if (id === 'inside-mail') return 'unneeded'
      const states: TemplateState[] = available.filter(provider => provider.provider === topic).flatMap(provider =>
        normalizeRecords(provider.channels).filter(channel => channel.channelProvider === id && isEnabledState(channel.state) && !fixedIds.has(stringify(channel.id)))
          .map(channel => !hasTemplateBinding(channel) ? 'missing' : verifiedTemplateState(details.get(stringify(provider.id)), channel)))
      return states.includes('ready') ? 'ready' : states.includes('unknown') ? 'unknown' : 'missing'
    }
    const templates = { trigger: status(DEVICE_ALARM_NOTIFY_PROVIDER), relieve: status('alarm-device-relieve') }
    if (id !== 'inside-mail' && !channels(DEVICE_ALARM_NOTIFY_PROVIDER).some(hasTemplateBinding)) return []
    return [{
      id, providerId: id, key, label: key === 'dingtalk' ? i18n.global.t('DeviceAlarm.notification.dingTalkWork') : stringify(type.name) || id,
      desc: '', icon: notifyMethodIcon(key),
      recipientKinds: alarmRecipientKinds(channels(DEVICE_ALARM_NOTIFY_PROVIDER), notifiers),
      channelIds: channels(DEVICE_ALARM_NOTIFY_PROVIDER).map(channel => stringify(channel.id)).filter(Boolean),
      ...(key === 'dingtalk' && notifiers.size ? { personnelChannels: { providerId: id,
        trigger: channels(DEVICE_ALARM_NOTIFY_PROVIDER).map(channel => stringify(channel.id)).filter(Boolean),
        relieve: channels('alarm-device-relieve').map(channel => stringify(channel.id)).filter(Boolean),
      } } : {}),
      templates,
    }]
  })
  return [...ordinary, ...fixed]
}

export async function queryDeviceAlarmNotifyUsers(
  params: { pageIndex?: number; pageSize?: number; paging?: boolean; userIds?: string[]; keyword?: string } = {},
): Promise<{ data: DeviceAlarmNotifyUser[]; total: number }> {
  const pageIndex = Math.max(0, Number(params.pageIndex ?? 0))
  const pageSize = Math.max(1, Number(params.pageSize ?? 20))
  const page = normalizeAlarmTargetPage(
    await deviceAlarmApi.queryNotifyUsers({ ...params, pageIndex, pageSize }),
    pageIndex,
    pageSize,
  )
  return {
    data: page.data
    .map((user) => {
      const id = stringify(user.id ?? user.userId)
      if (!id) return undefined
      const name = stringify(user.name ?? user.username ?? id)
      const orgName = firstText(user.orgName, user.departmentName, collectOrgNames(user))
      const contact = maskMobile(firstText(user.telephone, user.phone, user.mobile)) || firstText(user.email)
      return {
        id,
        name,
        username: stringify(user.username),
        desc: [orgName, contact].filter(Boolean).join(' · '),
        tag: firstText(user.positionName, user.position, user.title),
      }
    })
    .filter((item): item is DeviceAlarmNotifyUser => Boolean(item)),
    total: page.total,
  }
}

function normalizeRecords(input: unknown): Record<string, any>[] {
  if (Array.isArray(input)) return input.filter(isRecord)
  if (isRecord(input) && Array.isArray(input.data)) return input.data.filter(isRecord)
  return []
}

// === 3. 设备库模板与通知快照恢复 ===
export async function queryInstalledDeviceAlarmLibraries(): Promise<DeviceAlarmLibraryTemplate[]> {
  return unwrapArray<Record<string, any>>(await deviceAlarmApi.queryDeviceLibraryResources())
    .map(normalizeDeviceAlarmLibraryResource)
    .filter((item): item is DeviceAlarmLibraryTemplate => Boolean(item))
}

export async function queryDeviceAlarmLibraryDetail(library: DeviceAlarmLibraryTemplate): Promise<DeviceAlarmLibraryTemplate | undefined> {
  const capabilityId = stringify(library.id)
  if (!capabilityId) return undefined
  const installed = await queryInstalledDeviceAlarmLibraryRecord(capabilityId)
  if (!installed) return { ...library, propertyPreprocessors: [] }
  const version = firstText(installed.version, installed.data?.version, installed.result?.version, library.version)
  return queryDeviceAlarmLibraryPackageDetail({
    ...library,
    version,
    productId: installedDeviceLibraryProductId(installed),
    resourceId: firstText(installed.resourceId, installed.data?.resourceId, installed.result?.resourceId, library.resourceId),
  })
}

/**
 * 先读取当前项目可见的产品通知，再还原模板，最后只对还原结果中同产品同属性的行写回通知。
 * 快照读取失败沿用空集降级。模板失败不发起回填，回填失败向上传递，已落库的模板不回滚或自动重放。
 */
export async function restoreDeviceLibraryAlarms(
  library: DeviceAlarmLibraryTemplate,
  configs: ThingPropertyPreprocess[],
  clearDeviceConfig = false,
) {
  const properties = configs
    .map((item) => stringify(item.property))
    .filter(Boolean)
  const notifications = await queryProductAlarmNotificationSnapshots(properties)
  const result = await restoreDeviceLibraryAlarms_api({
    templateId: library.id,
    version: library.version,
    properties,
    clearDeviceConfig,
  })
  await restoreProductAlarmNotifications(stringify(result.productId), notifications)
  return result
}

async function queryDeviceAlarmLibraryPackageDetail(library: DeviceAlarmLibraryTemplate) {
  const capabilityId = stringify(library.id)
  const version = stringify(library.version)
  if (!capabilityId || !version) return { ...library, propertyPreprocessors: [] }
  const capabilityPackage = unwrapResult<MarketplaceCapabilityPackage>(
    await deviceAlarmApi.queryCapabilityPackage(capabilityId, version).catch(() => ({})),
  )
  return normalizeInstalledDeviceAlarmLibraryPackage(library, capabilityPackage)
}

async function queryProductAlarmNotificationSnapshots(properties: string[]) {
  if (!properties.length) return []
  const page = await queryDeviceAlarmPage({
    paging: false,
    terms: [
      { column: 'property', termType: 'in', value: properties },
    ],
  }).catch(() => ({ data: [], total: 0 }))
  return page.data
    .map(row => toDeviceAlarmPageRow(row))
    .filter((row): row is DeviceAlarmRow => Boolean(row))
    .filter((row) => row.source === 'product' && row.notificationConfigured)
    .map((row) => ({
      productId: row.productId || row.targetId,
      property: row.property,
      notification: normalizeNotification(row.notification),
    }))
    .filter((item) => item.productId && item.property)
}

async function queryRestoredProductAlarmRows(productId: string, properties: string[]) {
  if (!productId || !properties.length) return []
  const page = await queryDeviceAlarmPage({
    paging: false,
    terms: [
      { column: 'property', termType: 'in', value: properties },
    ],
  }).catch(() => ({ data: [], total: 0 }))
  return page.data
    .map(row => toDeviceAlarmPageRow(row))
    .filter((row): row is DeviceAlarmRow => Boolean(row))
    .filter((row) => row.source === 'product' && (row.productId || row.targetId) === productId)
}

async function restoreProductAlarmNotifications(productId: string, snapshots: ProductAlarmNotificationSnapshot[]) {
  if (!productId) return
  const matchedSnapshots = snapshots.filter((item) => item.productId === productId)
  if (!matchedSnapshots.length) return
  const restoredRows = await queryRestoredProductAlarmRows(
    productId,
    matchedSnapshots.map((item) => item.property),
  )
  await Promise.all(matchedSnapshots.map(async (snapshot) => {
    const row = restoredRows.find((item) => item.property === snapshot.property)
    if (!row) return
    // 设备库模板不维护通知链路；还原阈值后，只基于当前项目可见的产品告警行写回原通知配置。
    await deviceAlarmApi.saveProductAlarm(productId, snapshot.property, replaceAlarm(row.raw, {
      ...row,
      notification: snapshot.notification,
    }))
  }))
}

// === 4. 兼容平铺和嵌套的历史响应 ===
function normalizeDeviceAlarmPageRecord(input: unknown): ThingPropertyPreprocess | undefined {
  if (!isRecord(input)) return undefined
  if (!isRecord(input.alarm)) return input as ThingPropertyPreprocess
  return {
    ...input.alarm,
    productId: stringify(input.productId) || stringify(input.alarm.templateId),
    productName: stringify(input.productName),
    deviceId: stringify(input.deviceId) || stringify(input.alarm.thingId),
    deviceName: stringify(input.deviceName),
    targetId: stringify(input.targetId),
    targetName: stringify(input.targetName),
    propertyName: stringify(input.propertyName),
    notifyConfig: isRecord(input.notifyConfig) ? input.notifyConfig : undefined,
    notificationConfigured: notificationIsConfigured(input.notifyConfig),
    notificationEnabled: isNotificationEnabled(input.notifyConfig),
  } as ThingPropertyPreprocess
}

function normalizeDeviceAlarmLibraryResource(resource: Record<string, any>): DeviceAlarmLibraryTemplate | undefined {
  const capabilityId = firstText(resource.id, resource.code)
  if (!capabilityId) return undefined
  const metadata = isRecord(resource.metadata) ? resource.metadata : {}
  const template = isRecord(metadata.template) ? metadata.template : {}
  return {
    id: capabilityId,
    name: resolveI18nText(resource.i18nMessages,
                          'name',
                          firstMeaningfulName(resource.name, template.name, resource.code, capabilityId)),
    manufacturer: resolveI18nText(template.i18nMessages, 'manufacturer', firstText(template.manufacturer)),
    model: resolveI18nText(template.i18nMessages, 'model', firstText(template.model)),
    propertyPreprocessors: [],
  }
}

async function queryInstalledDeviceAlarmLibraryRecord(capabilityId: string): Promise<Record<string, any> | undefined> {
  const rows = unwrapArray<Record<string, any>>(
    await deviceAlarmApi.queryInstalledDeviceLibrary(capabilityId).catch(() => []),
  )
  return rows
    .filter(isInstalledDeviceTemplate)
    .find((item) => firstText(item.capabilityId, item.resourceId, item.resourcesId, capabilityId) === capabilityId)
}

function installedDeviceLibraryProductId(item: Record<string, any>) {
  return stringify(item.dataId)
}

function normalizeInstalledDeviceAlarmLibraryPackage(library: DeviceAlarmLibraryTemplate,
                                                    capabilityPackage: MarketplaceCapabilityPackage): DeviceAlarmLibraryTemplate | undefined {
  const resources = capabilityPackageResources(capabilityPackage)
  const templateResource = resolveTemplateResource({ resourceId: library.resourceId }, resources)
  const preprocessorResource = resolvePreprocessorResource(templateResource, resources)
  const metadata = isRecord(templateResource?.metadata) ? templateResource.metadata : {}
  const template = isRecord(metadata.template) ? metadata.template : {}
  const preprocessorMetadata = isRecord(preprocessorResource?.metadata) ? preprocessorResource.metadata : {}
  const propertyPreprocessors = Array.isArray(preprocessorMetadata.propertyPreprocessors)
    ? preprocessorMetadata.propertyPreprocessors.filter(isRecord) as ThingPropertyPreprocess[]
    : []
  return {
    ...library,
    resourceId: stringify(templateResource?.id) || library.resourceId,
    name: resolveI18nText(template.i18nMessages,
                          'name',
                          firstMeaningfulName(library.name,
                                              deviceLibraryName(library, capabilityPackage, templateResource, template, library.id))),
    manufacturer: resolveI18nText(template.i18nMessages,
                                  'manufacturer',
                                  firstText(template.manufacturer) || library.manufacturer || ''),
    model: resolveI18nText(template.i18nMessages, 'model', firstText(template.model) || library.model || ''),
    propertyPreprocessors: localizeDeviceLibraryPreprocessors(propertyPreprocessors, template),
  }
}

function deviceLibraryName(installed: Record<string, any>,
                           capabilityPackage: MarketplaceCapabilityPackage,
                           templateResource: Record<string, any> | undefined,
                           template: Record<string, any>,
                           capabilityId: string) {
  const capability = isRecord(capabilityPackage.capability) ? capabilityPackage.capability : {}
  const info = isRecord(capabilityPackage.info) ? capabilityPackage.info : {}
  const pkg = isRecord(capabilityPackage.pkg) ? capabilityPackage.pkg : {}
  const packageInfo = isRecord(capabilityPackage.packageInfo) ? capabilityPackage.packageInfo : {}
  return firstMeaningfulName(
    template.name,
    templateResource?.name,
    info.name,
    capabilityPackage.name,
    packageInfo.name,
    pkg.name,
    capability.name,
    installed.capability?.name,
    installed.data?.name,
    installed.result?.name,
    installed.extra?.name,
    installed.name,
    capabilityId,
  )
}

function firstMeaningfulName(...values: unknown[]) {
  return values
    .map(stringify)
    .find((value) => Boolean(value) && !isResourceTypeName(value)) || ''
}

function isResourceTypeName(value: string) {
  return ['device-template', 'thing-property-preprocessor'].includes(value.toLowerCase())
}

function isInstalledDeviceTemplate(installed: Record<string, any>) {
  const type = stringify(installed.type)
  return !type || type === 'device-template'
}

function capabilityPackageResources(capabilityPackage: MarketplaceCapabilityPackage | undefined) {
  if (!isRecord(capabilityPackage)) return []
  if (Array.isArray(capabilityPackage.resources)) return capabilityPackage.resources.filter(isRecord)
  const pkg = isRecord(capabilityPackage.pkg) ? capabilityPackage.pkg : {}
  if (Array.isArray(pkg.resources)) return pkg.resources.filter(isRecord)
  const capability = isRecord(capabilityPackage.capabilityPackage) ? capabilityPackage.capabilityPackage : {}
  return Array.isArray(capability.resources) ? capability.resources.filter(isRecord) : []
}

function resolveTemplateResource(installed: Record<string, any>, resources: Record<string, any>[]) {
  const installedResourceId = firstText(installed.resourceId, installed.data?.resourceId, installed.result?.resourceId)
  return resources.find((resource) =>
    stringify(resource.type) === 'device-template' && stringify(resource.id) === installedResourceId,
  ) ?? resources.find((resource) => stringify(resource.type) === 'device-template')
}

function resolvePreprocessorResource(templateResource: Record<string, any> | undefined,
                                     resources: Record<string, any>[]) {
  const templateResourceId = stringify(templateResource?.id)
  return resources
    .filter((resource) => stringify(resource.type) === 'thing-property-preprocessor')
    .find((resource) => {
      const metadata = isRecord(resource.metadata) ? resource.metadata : {}
      const linkedTemplate = isRecord(metadata.templateResource) ? metadata.templateResource : {}
      return firstText(metadata.templateResourceId, linkedTemplate.id) === templateResourceId
    }) ?? resources.find((resource) => stringify(resource.type) === 'thing-property-preprocessor')
}

function isNotificationEnabled(config: unknown) {
  if (!isRecord(config) || !notificationIsConfigured(config)) return false
  return config.enabled === undefined ? true : Boolean(config.enabled)
}

function notifyMethodKey(providerId: string): DeviceAlarmNotifyMethod['key'] {
  const id = providerId.toLowerCase()
  if (id.includes('email')) return 'email'
  if (id.includes('sms')) return 'sms'
  if (id.includes('voice') || id.includes('phone')) return 'phone'
  if (id.includes('webhook')) return 'webhook'
  if (id.includes('dingtalk')) return 'dingtalk'
  if (id.includes('weixin') || id.includes('wechat')) return 'wechat'
  return 'inbox'
}

function notifyMethodIcon(key: DeviceAlarmNotifyMethod['key']) {
  const iconMap: Record<DeviceAlarmNotifyMethod['key'], string> = {
    inbox: 'InboxOutlined',
    sms: 'MessageOutlined',
    email: 'MailOutlined',
    wechat: 'WechatOutlined',
    dingtalk: 'DingdingOutlined',
    phone: 'PhoneOutlined',
    webhook: 'ApiOutlined',
  }
  return iconMap[key]
}

function isEnabledState(value: unknown) {
  if (!isRecord(value)) return !value || stringify(value) === 'enabled'
  return stringify(value.value ?? value.id ?? value.text ?? value.name) === 'enabled'
}

function firstText(...values: unknown[]) {
  return values.map(stringify).find(Boolean) || ''
}

function collectOrgNames(user: Record<string, any>) {
  const names: string[] = []
  ;['orgList', 'parentOrgList', 'childrenOrgList'].forEach((key) => {
    const values = user[key]
    if (!Array.isArray(values)) return
    values.forEach((item) => {
      if (isRecord(item)) {
        const name = stringify(item.name)
        if (name) names.push(name)
      }
    })
  })
  return names.join(' / ')
}

function maskMobile(value: string) {
  return /^\d{11}$/.test(value) ? `${value.slice(0, 3)}****${value.slice(7)}` : value
}

function stringify(value: unknown) {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return ''
}

function isRecord(value: unknown): value is Record<string, any> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
