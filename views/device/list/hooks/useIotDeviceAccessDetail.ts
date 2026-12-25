/**
 * 接入面板按设备持有详情、配置草稿、凭证及各操作的忙碌状态。首次进入、切设备和保存成功后并行加载，
 * 用户确认时才提交配置或重置凭证。新批次、重置和卸载使旧回执失效，避免跨设备展示敏感数据。
 * 缓存页停用时由本 Hook 清空会话，恢复时只重查当前设备；卸载由作用域释放请求写入权。
 */
import { computed, getCurrentInstance, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import useClipboard from 'vue-clipboard3'
import { onlyMessage } from '@jetlinks-web/utils'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'

import { iotDeviceDetailRealApi, type DeviceAccessDetail } from '../services/iotDeviceDetailReal.service'
import type { IotDevice } from '../types'
import { useIotDeviceAccessGuideDocument } from './useIotDeviceAccessGuideDocument'

type AccessAddress = {
  address: string
  health?: number
}

type ConfigProperty = {
  property: string
  name: string
  description?: string
  type?: {
    type?: string
    elements?: Array<{ text: string; value: any }>
    trueText?: string
    trueValue?: any
    falseText?: string
    falseValue?: any
  }
}

type ConfigGroup = {
  name: string
  properties: ConfigProperty[]
}

type PrincipalRecord = {
  id: string
  metadata?: { name?: string; description?: string; type?: string }
  identity?: { type?: string; identifier?: string }
  credential?: {
    type?: string
    content?: {
      token?: string
      username?: string
      password?: string
    }
  }
}

export type IotDeviceAccessDetailProps = {
  device: IotDevice
}

export function useIotDeviceAccessDetail(props: Readonly<IotDeviceAccessDetailProps>, onConfigSaved: (deviceId: string) => void) {
  const { t: $t } = useI18n()
  const { toClipboard } = useClipboard()
  const accessLoading = ref(false)
  const accessDetail = ref<DeviceAccessDetail>({})
  const configView = ref<Record<string, any>>({})
  const deviceConfiguration = ref<Record<string, any>>({})
  // 保存和切设备后的配置以详情宿主为准，不在 Tab 挂载时重复查询。
  watch(() => props.device.configuration, value => {
    deviceConfiguration.value = { ...value }
  }, { immediate: true })
  const deviceConfigGroups = ref<ConfigGroup[]>([])
  const principalList = ref<PrincipalRecord[]>([])
  const configEditorOpen = ref(false)
  const savingConfig = ref(false)
  const resettingPrincipal = ref(false)
  const configDraft = ref<Record<string, any>>({})
  const showAccessGuide = !isPrivateDeployment()
  const {
    accessGuideDocument,
    accessGuideLoadFailed,
    accessGuideLoading,
    loadAccessGuideDocument,
    resetAccessGuideDocument,
  } = useIotDeviceAccessGuideDocument(props)

  // === 1. 一轮加载共享设备快照，保存和重置在同批内各自只接受最后一次提交 ===
  let version = 0
  let saveVersion = 0
  let resetVersion = 0
  let principalVersion = 0
  let disposed = false
  let inactive = false

  function captureRequest() {
    const deviceId = props.device.id
    const currentVersion = version
    return {
      deviceId,
      current: () => !disposed && !inactive && currentVersion === version && deviceId === props.device.id,
    }
  }

  type AccessRequest = ReturnType<typeof captureRequest>

  function invalidateRequests(loading = false) {
    version++
    accessLoading.value = loading
    savingConfig.value = false
    resettingPrincipal.value = false
  }

  onScopeDispose(() => {
    disposed = true
    invalidateRequests()
  })
  if (getCurrentInstance()) {
    onDeactivated(() => {
      inactive = true
      resetAccessState()
    })
    onActivated(() => {
      if (!inactive) return
      inactive = false
      void loadAll()
    })
  }

  // === 2. 从本设备已接受的响应派生展示值，凭证只在当前面板内展开 ===
  const providerDescription = computed(() => accessDetail.value?.providerDetail?.description || '')
  const configGroups = computed<ConfigGroup[]>(() =>
    deviceConfigGroups.value.length ? deviceConfigGroups.value : configView.value?.allConfig || [],
  )
  const addressRows = computed<AccessAddress[]>(() => accessDetail.value?.channelInfo?.addresses || [])

  const principalRows = computed(() => principalList.value.map((item, index) => {
    const credentialType = String(item.credential?.type || '').toLowerCase()
    const fields = [
      {
        label: $t('IotDeviceDetail.connection.field.identifier'),
        value: item.identity?.identifier || '--',
        copyValue: item.identity?.identifier,
        sensitive: false,
        mono: true,
      },
    ]

    if (credentialType === 'token') {
      fields.push({
        label: 'Token',
        value: item.credential?.content?.token || '--',
        copyValue: item.credential?.content?.token,
        sensitive: true,
        mono: true,
      })
    } else if (credentialType === 'password') {
      fields.push({
        label: $t('IotDeviceDetail.accessDetail.username'),
        value: item.credential?.content?.username || '--',
        copyValue: item.credential?.content?.username,
        sensitive: true,
        mono: true,
      })
      fields.push({
        label: $t('IotDeviceDetail.accessDetail.password'),
        value: item.credential?.content?.password || '--',
        copyValue: item.credential?.content?.password,
        sensitive: true,
        mono: true,
      })
    }

    return {
      id: item.id || `${index}`,
      name: item.metadata?.name || $t('IotDeviceDetail.accessDetail.deviceAuth'),
      description: item.metadata?.description || '',
      authenticationType: item.metadata?.type,
      type: item.credential?.type || item.identity?.type || $t('IotDeviceDetail.accessDetail.defaultAuth'),
      fields,
    }
  }))

  const protocolDocument = computed(() => {
    const raw = configView.value?.document
    if (!raw) return ''
    return String(raw)
  })

  const connectionRows = computed(() => {
    const session = accessDetail.value?.sessionInfo || {}
    const addresses = addressRows.value.map((item) => item.address).join(' / ')
    return [
      { label: $t('IotDeviceDetail.connection.field.address'), value: addresses || accessDetail.value?.channelInfo?.address || '--' },
      { label: $t('IotHealthPage.detail.field.protocol'), value: accessDetail.value?.protocolDetail?.name || accessDetail.value?.protocolId || '--' },
      { label: $t('IotDeviceDetail.accessDetail.transport'), value: accessDetail.value?.transport || '--' },
      { label: $t('IotDeviceDetail.connection.field.gateway'), value: accessDetail.value?.name || '--' },
      { label: $t('IotDeviceDetail.connection.field.lastCommunication'), value: session.lastPingTime || props.device.lastSeen || '--' },
    ]
  })

  function isEmptyConfigValue(value: unknown) {
    return value === undefined || value === null || value === ''
  }

  function renderConfigValue(item: ConfigProperty) {
    const value = getConfigValue(item)
    if (item.type?.type === 'enum') {
      const matched = item.type.elements?.find((element) => `${element.value}` === `${value}`)?.text
      if (!isEmptyConfigValue(matched)) return matched
      return isEmptyConfigValue(value) ? '--' : value
    }
    if (item.type?.type === 'boolean') {
      if (`${value}` === `${item.type.trueValue}`) return item.type.trueText || $t('IotDeviceDetail.common.yes')
      if (`${value}` === `${item.type.falseValue}`) return item.type.falseText || $t('IotDeviceDetail.common.no')
    }
    if (item.type?.type === 'password') {
      return isEmptyConfigValue(value) ? '--' : '******'
    }
    return isEmptyConfigValue(value) ? '--' : value
  }

  function getConfigValue(item: ConfigProperty) {
    return props.device ? deviceConfiguration.value?.[item.property] ?? '' : ''
  }

  function openConfigEditor() {
    configDraft.value = { ...deviceConfiguration.value }
    configEditorOpen.value = true
  }

  // 保存期间允许编辑器继续响应输入，回显以实际提交快照和服务端修正值为准。
  async function saveConfig() {
    if (savingConfig.value) return
    const { deviceId, current } = captureRequest()
    if (!deviceId || !current()) return
    const submission = ++saveVersion
    const canApply = () => current() && submission === saveVersion
    const configuration = { ...configDraft.value }
    savingConfig.value = true
    try {
      const resp: any = await iotDeviceDetailRealApi.saveDeviceConfig(deviceId, { id: deviceId, configuration })
      if (!canApply()) return
      if (resp?.success === false || resp?.status !== 200) {
        onlyMessage(resp?.message || $t('IotDeviceDetail.accessDetail.saveFailed'), 'error')
        return
      }
      onConfigSaved(deviceId)
      if (!canApply()) return
      onlyMessage($t('IotDeviceDetail.detail.saveSuccess'))
      deviceConfiguration.value = { ...configuration, ...resp.result?.configuration }
      configEditorOpen.value = false
      await loadAll()
    } catch (error) {
      if (canApply()) {
        onlyMessage(error instanceof Error ? error.message : $t('IotDeviceDetail.accessDetail.saveFailed'), 'error')
      }
    } finally {
      if (canApply()) savingConfig.value = false
    }
  }

  async function copyText(value?: string) {
    if (!value) return
    await toClipboard(value)
    onlyMessage($t('IotDeviceDetail.accessDetail.copied'))
  }

  function onProtocolDocClick(event: MouseEvent) {
    const target = event.target
    if (!(target instanceof Element)) return
    const el = target.closest('[data-copy], [copy-content]')
    if (!el) return
    event.preventDefault()
    const value = el.getAttribute('data-copy') || el.getAttribute('copy-content') || el.textContent || ''
    void copyText(value.trim())
  }

  // === 3. 各分支独立回写，凭证支持查询过期后不能再以新设备 ID 续查 ===
  async function loadAccessDetail({ deviceId, current }: AccessRequest) {
    const accessResp = await iotDeviceDetailRealApi.getDeviceAccessDetail(deviceId)
    if (!current()) return
    const access = accessResp?.result
    accessDetail.value = access || {}
    configView.value = access?.transportDetail || {}
  }

  async function loadDeviceConfiguration({ deviceId, current }: AccessRequest) {
    const configResp = await iotDeviceDetailRealApi.queryDeviceConfig(deviceId).catch(() => undefined)
    if (!current()) return
    deviceConfigGroups.value = Array.isArray(configResp?.result) ? configResp.result : []
  }

  async function loadPrincipal({ deviceId, current }: AccessRequest) {
    // 重置成功后的凭证重读优先于同一批次里尚未结束的初始查询。
    const read = ++principalVersion
    const supportResp = await iotDeviceDetailRealApi.existsDevicePrincipalSupport()
    if (!current() || read !== principalVersion) return
    if (supportResp?.status === 200 && supportResp?.result) {
      const principalResp = await iotDeviceDetailRealApi.getDevicePrincipal(deviceId)
      if (!current() || read !== principalVersion) return
      principalList.value = principalResp?.result || []
    } else {
      principalList.value = []
    }
  }

  async function resetPrincipal() {
    if (resettingPrincipal.value) return
    const { deviceId, current } = captureRequest()
    if (!deviceId || !current()) return
    const submission = ++resetVersion
    const canApply = () => current() && submission === resetVersion
    resettingPrincipal.value = true
    try {
      const resp: any = await iotDeviceDetailRealApi.resetDevicePrincipal(deviceId)
      if (!canApply()) return
      if (resp?.success === false || resp?.status !== 200) {
        onlyMessage(resp?.message || $t('IotDeviceDetail.accessDetail.resetFailed'), 'error')
        return
      }
      onlyMessage($t('IotDeviceDetail.accessDetail.resetSuccess'))
      await loadPrincipal({ deviceId, current: canApply })
    } catch (error) {
      if (canApply()) {
        onlyMessage(error instanceof Error ? error.message : $t('IotDeviceDetail.accessDetail.resetFailed'), 'error')
      }
    } finally {
      if (canApply()) resettingPrincipal.value = false
    }
  }

  async function loadAll() {
    if (disposed || inactive) return
    invalidateRequests(Boolean(props.device.id))
    const request = captureRequest()
    if (!request.deviceId) return
    try {
      await Promise.allSettled([
        loadAccessDetail(request),
        loadDeviceConfiguration(request),
        loadPrincipal(request),
        ...(showAccessGuide ? [loadAccessGuideDocument()] : []),
      ])
    } finally {
      if (request.current()) accessLoading.value = false
    }
  }

  function resetAccessState() {
    invalidateRequests()
    configEditorOpen.value = false
    configDraft.value = {}
    accessDetail.value = {}
    configView.value = {}
    deviceConfiguration.value = { ...props.device.configuration }
    deviceConfigGroups.value = []
    principalList.value = []
    resetAccessGuideDocument()
  }

  return {
    accessLoading,
    accessDetail,
    accessGuideDocument,
    accessGuideLoadFailed,
    accessGuideLoading,
    addressRows,
    configDraft,
    configEditorOpen,
    configGroups,
    connectionRows,
    copyText,
    loadAll,
    onProtocolDocClick,
    openConfigEditor,
    principalRows,
    protocolDocument,
    providerDescription,
    getConfigValue,
    renderConfigValue,
    resetAccessState,
    resetPrincipal,
    resettingPrincipal,
    saveConfig,
    savingConfig,
  }
}
