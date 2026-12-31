/**
 * Session 写入设备主字段、命令、工作台、子设备数和诊断，Realtime 只补状态、上报时间与遥测。
 * 首屏、身份变化、元数据和写后核验启动完整加载。正文与标签回读只替换设备读取，不淘汰后续阶段。
 * 设备读取换代立即唤醒完整管线；只有当前代可以报错或清除补载标记，设备失败同时收回写权限。
 * 停用允许已发设备请求落入本地缓存，未完成的管线留待激活补齐。身份变化或销毁作废两类读取。
 */
import { computed, onScopeDispose, ref, type DeepReadonly } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { DetailWorkspaceStatus } from '@jetlinks-web-core/components'
import type { DeviceInstance } from '@device-manager-ui/views/device/Instance/typings'
import type { IotDevice, IotDeviceCommandDefinition, IotDeviceHealthDiagnosis, IotDeviceWorkbench } from '../types'
import type { DeviceTemplate } from '../services/device-library/types'
import { iotDeviceService } from '../services/iotDevice.service'
import { iotDeviceDetailRealApi } from '../services/iotDeviceDetailReal.service'
import { mapApiDevice } from '../services/adapters/iotDeviceApiAdapter'
import { resolveIotProjectId } from './useIotDeviceRouting'
import { getIotDeviceConnectionStatus } from './useIotDeviceStatus'
import {
  displayDeviceText,
  extractChildDeviceCount,
  formatDeviceTypeText,
  mapDeviceCommandsFromMetadata,
} from './iotDeviceDetailPresentation'

export interface IotDeviceDetailViewProps {
  embedded?: {
    deviceId: string
    deviceDetail?: Partial<DeviceInstance> & { projectId?: string }
    panel: 'thing-model' | 'data' | 'property-rules' | 'alarm' | 'documents'
    updatePermission: boolean
    deletePermission?: boolean
  }
}

export type DetailLoad = Readonly<{ version: number; projectId: string; deviceId: string }>
interface SessionOptions {
  getProductTemplates: () => DeepReadonly<DeviceTemplate[]>
  hasCustomContent: () => boolean
  onBeginLoad: () => void
  isActive: () => boolean
  syncMetadata: (device: IotDevice | null) => void
  reconcileDevice: (incoming: IotDevice, previous: IotDevice | null, afterStatusChange: boolean) => IotDevice
  onDeviceLoaded: (context: DetailLoad) => Promise<void>
}

const detailRoutes = new Set(['iot-user-device-list/Detail', 'iot-user/device/list/Detail'])

async function queryChildCount(deviceId: string) {
  const response = await iotDeviceDetailRealApi.queryChildDevices({
    pageIndex: 0, pageSize: 100, terms: [{ column: 'parentId', value: deviceId, termType: 'eq' }],
  })
  return extractChildDeviceCount(response)
}

function findTemplate(device: IotDevice | null, templates: DeepReadonly<DeviceTemplate[]>) {
  if (!device?.productKey) return null
  // 产品库发布深只读模板，旧详情组件以 DeviceTemplate 声明只读输入。
  return (templates.find(item => item.id === device.productKey)
    ?? templates.find(item => item.name === device.productName) ?? null) as DeviceTemplate | null
}

type EmbeddedDetail = NonNullable<IotDeviceDetailViewProps['embedded']>['deviceDetail']

// 产品详情也使用 :id，路由离开时不能把它当作新设备。
function routeDeviceId(route: ReturnType<typeof useRoute>) {
  const matched = route.matched.some(record => detailRoutes.has(String(record.name || '')))
  return matched ? String(route.params.deviceId ?? route.params.id ?? '') : ''
}

function isNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const record = error as {
    code?: unknown
    status?: unknown
    detail?: { status?: unknown; response?: { status?: unknown } }
    response?: { status?: unknown; data?: { status?: unknown } }
  }
  if (record.code === 'NOT_FOUND') return true
  const statuses = [
    record.status,
    record.detail?.status,
    record.detail?.response?.status,
    record.response?.status,
    record.response?.data?.status,
  ]
  return statuses.some(status => Number(status) === 404)
}

async function readDevice(context: DetailLoad, embedded: IotDeviceDetailViewProps['embedded'],
  stale: EmbeddedDetail): Promise<{ device: IotDevice | null; error?: unknown; notFound?: boolean }> {
  try {
    if (!context.deviceId) return { device: null, notFound: !embedded }
    if (embedded) {
      const definition = embedded.deviceDetail
      // 项目变更与宿主推送新定义可以分两次发生，同 ID 不能证明来源一致。
      if (!definition || definition === stale || definition.id !== context.deviceId
        || (definition.projectId !== undefined && definition.projectId !== context.projectId)) return { device: null, notFound: false }
      return { device: mapApiDevice(definition, context.projectId) }
    }
    const result = await iotDeviceService.getDevice(context.projectId, context.deviceId)
    if (!result.ok) return { device: null, error: result.error, notFound: isNotFoundError(result.error) }
    const matched = result.data?.id === context.deviceId ? result.data : null
    return { device: matched, notFound: !matched }
  } catch (error) { return { device: null, error, notFound: isNotFoundError(error) } }
}

function errorText(error: unknown, fallback: string) {
  const message = error && typeof error === 'object' && 'message' in error ? error.message : error
  return typeof message === 'string' && message.trim() ? message : fallback
}

// 每个会话只有一个设备读取位置。换代时解除旧等待，传输仍自行结束，旧结果由版本和完整加载身份共同淘汰。
function createDeviceReads() {
  let version = 0
  let latest: Promise<void> | undefined
  let wake: (() => void) | undefined
  function invalidate() {
    version++
    wake?.()
    wake = latest = undefined
  }
  function start(load: (current: () => boolean) => Promise<void>) {
    invalidate()
    const token = version
    const current = () => token === version
    const replaced = new Promise<void>(resolve => { wake = resolve })
    latest = Promise.race([load(current), replaced])
    return { done: latest, current }
  }
  async function waitForLatest(valid: () => boolean) {
    while (valid() && latest) {
      const read = latest
      await read
      if (read === latest) return
    }
  }
  return { invalidate, start, waitForLatest }
}

export function useIotDeviceDetailSession(props: IotDeviceDetailViewProps, options: SessionOptions) {
  const route = useRoute()
  const { t } = useI18n()
  const projectId = computed(() => resolveIotProjectId(route))
  const deviceId = computed(() => props.embedded?.deviceId ?? routeDeviceId(route))
  const standaloneDeviceId = props.embedded ? undefined : deviceId.value
  const device = ref<IotDevice | null>(null)
  const initializing = ref(true), awaitingDevice = ref(false), loadError = ref(''), notFound = ref(false)
  const detailContentRef = ref<{ refresh?: () => Promise<void> }>()
  const workbench = ref<IotDeviceWorkbench | null>(null)
  const healthDiagnosis = ref<IotDeviceHealthDiagnosis | null>(null)
  const childDeviceCount = ref(0)
  const deviceCommands = ref<IotDeviceCommandDefinition[]>([])
  let acceptedLoadIdentity: DetailLoad | undefined
  let pendingStatusRead: DetailLoad | undefined
  let loadVersion = 0, workbenchVersion = 0
  let pendingFullReload = false, disposed = false
  const reads = createDeviceReads()
  let staleEmbeddedDetail: EmbeddedDetail

  const currentLoad = (): DetailLoad => ({ version: loadVersion, projectId: projectId.value, deviceId: deviceId.value })
  const sameIdentity = (context?: DetailLoad) => context?.projectId === projectId.value && context.deviceId === deviceId.value
  // Suspense 切换时旧实例仍可能存活，只能加载最初绑定的独立设备。
  const isCurrentIdentity = (context: DetailLoad) => !disposed && sameIdentity(context)
    && (Boolean(props.embedded) || context.deviceId === standaloneDeviceId)
  const isCurrentLoad = (context: DetailLoad) => context.version === loadVersion && isCurrentIdentity(context)
  const isSameAcceptedIdentity = () => !!acceptedLoadIdentity && isCurrentIdentity(acceptedLoadIdentity)
    && device.value?.id === acceptedLoadIdentity.deviceId
  const markPendingFullReload = () => { pendingFullReload = true }
  function invalidateAcceptedIdentity() {
    acceptedLoadIdentity = pendingStatusRead = undefined
    loadVersion++
    reads.invalidate()
    awaitingDevice.value = false
    markPendingFullReload()
  }
  function clearActiveDeviceForReload(oldDefinition?: EmbeddedDetail) {
    if (oldDefinition) staleEmbeddedDetail = oldDefinition
    loadError.value = ''
    notFound.value = false
    invalidateAcceptedIdentity()
    device.value = null
    workbench.value = healthDiagnosis.value = null
    deviceCommands.value = []
    options.syncMetadata(null)
  }
  function canContinue(context: DetailLoad) {
    if (!isCurrentLoad(context)) return false
    if (options.isActive()) return isSameAcceptedIdentity()
    markPendingFullReload()
    return false
  }
  onScopeDispose(() => {
    disposed = true
    invalidateAcceptedIdentity()
  })

  const productTemplate = computed(() => findTemplate(device.value, options.getProductTemplates()))
  const deviceNameText = computed(() => displayDeviceText(device.value?.name))
  const deviceSnText = computed(() => displayDeviceText(device.value?.identifier || device.value?.id))
  const productNameText = computed(() => displayDeviceText(productTemplate.value?.name || device.value?.productName))
  const deviceTypeText = computed(() => formatDeviceTypeText(device.value, t))
  const isDeviceDisabled = computed(() => !!device.value && getIotDeviceConnectionStatus(device.value) === 'disabled')
  const detailStatus = computed<DetailWorkspaceStatus>(() => {
    if (initializing.value || awaitingDevice.value) return 'loading'
    if (device.value) return 'ready'
    if (notFound.value) return 'not-found'
    return 'error'
  })

  function failLoad(context: DetailLoad, error: unknown) {
    if (!isCurrentLoad(context)) return
    markPendingFullReload()
    notFound.value = false
    if (options.isActive()) loadError.value = errorText(error, t('UnifiedDeviceList.loadFailed'))
  }

  async function loadDevice(context: DetailLoad, current: () => boolean) {
    awaitingDevice.value = !device.value
    const { device: incoming, error, notFound: missing } = await readDevice(context, props.embedded, staleEmbeddedDetail)
    if (!current() || !isCurrentLoad(context)) return
    awaitingDevice.value = false
    // 先发布已验收的物模型再开放正文。失败时反序关闭正文，再按引用释放 Store。
    const afterStatusChange = !!pendingStatusRead && isCurrentIdentity(pendingStatusRead)
    const next = incoming && options.reconcileDevice(incoming, device.value, afterStatusChange)
    if (next) pendingStatusRead = undefined
    acceptedLoadIdentity = next ? context : undefined
    if (next) {
      if (options.isActive()) options.syncMetadata(next)
      loadError.value = ''
      notFound.value = false
      // 直接从已加载设备物模型派生指令定义，避免首屏重复请求设备详情接口。
      deviceCommands.value = mapDeviceCommandsFromMetadata(next.thingModelMetadata, t)
    } else {
      deviceCommands.value = []
      if (missing) {
        notFound.value = true
        loadError.value = ''
        markPendingFullReload()
      } else {
        failLoad(context, error)
      }
    }
    device.value = next
    if (!options.isActive()) return markPendingFullReload()
    if (!next) options.syncMetadata(null)
    await options.onDeviceLoaded(context)
  }

  async function reloadDeviceOnly(refreshContent = false) {
    const context = currentLoad()
    if (!isCurrentIdentity(context)) return
    if (!options.isActive()) return markPendingFullReload()
    const read = reads.start(current => loadDevice(context, current))
    await read.done
    if (refreshContent && read.current() && canContinue(context) && options.hasCustomContent()) {
      await detailContentRef.value?.refresh?.()
    }
  }

  async function loadWorkbench(context: DetailLoad) {
    if (!canContinue(context)) return
    const version = ++workbenchVersion
    const result = await iotDeviceService.getWorkbench({
      projectId: context.projectId, keyword: '', connectionStatus: 'all', businessStatus: 'all',
      risk: 'all', area: 'all', productName: 'all', owner: 'all',
    })
    if (canContinue(context) && version === workbenchVersion) workbench.value = result.ok ? result.data : null
  }

  async function loadAll() {
    if (!isCurrentIdentity(currentLoad())) return
    markPendingFullReload()
    if (!options.isActive()) return
    loadVersion++
    options.onBeginLoad()
    const context = currentLoad()
    try {
      reads.start(current => loadDevice(context, current))
      await reads.waitForLatest(() => isCurrentLoad(context) && options.isActive())
      if (!canContinue(context)) return
      if (!props.embedded && options.hasCustomContent()) {
        await detailContentRef.value?.refresh?.()
      } else if (!props.embedded) {
        const count = device.value?.deviceTypeValue === 'gateway' ? await queryChildCount(context.deviceId) : 0
        if (!canContinue(context)) return
        childDeviceCount.value = count
        const diagnosis = await iotDeviceService.getDeviceHealthDiagnosis(context.projectId, context.deviceId)
        if (canContinue(context)) healthDiagnosis.value = diagnosis.ok ? diagnosis.data : null
      }
      if (canContinue(context)) pendingFullReload = false
    } catch (error) { failLoad(context, error) }
  }

  function reloadAfterStatusChange() {
    // 记录到首个成功回读，避免随后发起的同设备刷新抢占本次回读而失去启停状态。
    pendingStatusRead = currentLoad()
    return loadAll()
  }

  // 正文已经写入，禁止 refresh 再次触发 changed。
  async function onDetailContentChanged(id: string) {
    if (id === deviceId.value) await reloadDeviceOnly()
  }

  return {
    view: { projectId, device, initializing: computed(() => initializing.value || awaitingDevice.value), loadError, notFound, detailStatus, retryLoad: loadAll,
      detailContentRef, workbench, deviceCommands, productTemplate, deviceNameText,
      deviceSnText, productNameText, deviceTypeText, isDeviceDisabled, onDetailContentChanged },
    deviceId, initializing, currentLoad, isCurrentLoad, isCurrentIdentity, reloadDeviceOnly, loadWorkbench, loadAll, reloadAfterStatusChange,
    isSameAcceptedIdentity, invalidateAcceptedIdentity, clearActiveDeviceForReload, isDisposed: () => disposed,
    markPendingFullReload, hasPendingFullReload: () => pendingFullReload,
  }
}
