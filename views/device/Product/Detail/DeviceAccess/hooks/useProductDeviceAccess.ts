import { computed, nextTick, onScopeDispose, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Modal, type SelectProps } from 'ant-design-vue'
import { cloneDeep, isEqual, pick } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@jetlinks-web-core/store'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useTabSaveSuccessBack } from '@jetlinks-web-core/hooks'
import { useRegisterDetailLeaveGuard } from '@jetlinks-web-core/components'
import { EventEmitter, onlyMessage } from '@jetlinks-web-core/utils'
import { useProductStore } from '../../../../../../store/product'
import { queryProductAccessProviders, queryProductAccessDetail, getConfigMetadata } from '../../../../../../api/product'
import { getPluginData, getProductByPluginId } from '../../../../../../api/link/plugin'
import { getCompositeProviderDetail } from '../../../../../../api/link/accessConfig'
import { productErrorMessage } from '../../../services/productError'
import type { ConfigMetadata } from '../../../typings'
import type { AccessSelection, AccessSaveData } from '../accessState'
import { reconcileAccessConfiguration } from '../accessState'
import { buildProductAccessPatch, saveProductAccess } from '../accessService'
import { useProductStoragePolicy } from './useProductStoragePolicy'

const metadataKeys = ['functions', 'properties', 'events', 'tags']
const HIDDEN_ACCESS_PROPERTIES = new Set(['stream_mode', 'streamMode'])

function parseJsonObject(value: unknown): Record<string, any> {
  if (!value) return {}
  if (typeof value === 'object' && !Array.isArray(value)) return value as Record<string, any>
  if (typeof value !== 'string') return {}
  try {
    const parsed: unknown = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, any>) : {}
  } catch {
    return {}
  }
}

/** 产品接入草稿以加载版本隔离，保存和覆盖弹窗只使用冻结的数据快照。 */
export function useProductDeviceAccess() {
  const { t: $t } = useI18n()
  const route = useRoute()
  const router = useRouter()
  const productStore = useProductStore()
  const permissionStore = useAuthStore()
  const writable = () => permissionStore.hasPermission('device/Product:update') && (!isProjectRuntime() || isPrivateDeployment())
  const { onBack } = useTabSaveSuccessBack()
  const formRef = ref()
  const pluginFormRef = ref()
  const visible = ref(false)
  const access = ref<Record<string, any>>({})
  const accessId = ref('')
  const protocolDocument = computed(() => {
    const document = access.value.transportDetail?.document
    return document ? String(document) : ''
  })
  const metadata = ref<ConfigMetadata[]>([])
  const dataSource = ref<{ id: string; description?: string }[]>([])
  const activeKey = ref<string[]>([])
  const form = reactive({ storePolicy: productStore.current.storePolicy || undefined })
  const storage = useProductStoragePolicy(form)
  const formData = reactive({ data: {} as Record<string, unknown> })
  const productTypes = ref<Record<string, any>[]>([])
  const productData = reactive({ id: undefined as string | undefined, metadata: {} as Record<string, any> })
  const parameterBaseline = ref<Record<string, unknown>>({})
  const initialProductType = ref<string>()
  const parametersEditing = ref(false)
  const metadataVisible = ref(false)
  const metadataModalCacheData = ref<AccessSaveData>()
  const submitLoading = ref(false)
  const accessLoading = ref(false)
  const accessError = ref(false)
  const parametersDirty = computed(() => {
    if (accessLoading.value || accessError.value) return false
    return (
      !isEqual(formData.data, parameterBaseline.value) ||
      String(access.value.id || '') !== String(productStore.current.accessId || '') ||
      productData.id !== initialProductType.value
    )
  })
  let accessLoadVersion = 0
  let disposed = false
  let leaveDiscarded = false
  let leavePending: Promise<boolean> | undefined
  let leaveSettle: ((accepted: boolean) => void) | undefined
  let leaveDialog: ReturnType<typeof Modal.confirm> | undefined
  let configurationLoad: Promise<ConfigMetadata[]> = Promise.resolve([])
  const isCurrentAccessLoad = (version: number) => !disposed && version === accessLoadVersion

  /** 打开选择器不清空当前草稿，取消选择后可继续编辑原网关。 */
  const showDevice = () => { if (writable() && !submitLoading.value && !metadataVisible.value) visible.value = true }
  const showModal = showDevice

  /** 复合网关先取得子网关详情，所有字段与主网关一起提交给状态层。 */
  async function loadGateway(gateway: Record<string, any>) {
    const result = cloneDeep(gateway)
    if (result.provider === 'composite-device-gateway') {
      const response = await getCompositeProviderDetail(result.configuration?.gateways || [])
      if (!response.success) throw new Error('复合网关配置加载失败')
      result.configuration = { ...result.configuration, gateways: response.result || [] }
    }
    return result
  }

  /** 合并普通协议和复合子网关字段，用完整定义清理旧协议字段。 */
  function allConfig(groups: ConfigMetadata[], gateway: Record<string, any>): ConfigMetadata[] {
    return [...groups, ...(gateway.configuration?.gateways || []).flatMap((item: Record<string, any>) => item.transportDetail?.allConfig || [])]
  }

  /** 同步一整份选择，隐藏的流传输模式仍保留在配置定义快照中。 */
  function applyAccess(data: AccessSelection) {
    access.value = cloneDeep(data.access)
    accessId.value = data.access.id || ''
    metadata.value = cloneDeep(data.metadata).map(group => ({
      ...group,
      properties: (group.properties || []).filter(item => {
        if (!HIDDEN_ACCESS_PROPERTIES.has(item.property)) return true
        if (formData.data[item.property] === undefined) formData.data[item.property] = item.type.expands?.defaultValue
        return false
      }),
    }))
    productTypes.value = (data.productTypes || []).map(item => ({ ...item, label: item.name, value: item.id }))
    productData.id = undefined
    productData.metadata = data.access.transportDetail?.metadata
      ? pick(parseJsonObject(data.access.transportDetail.metadata), metadataKeys) : {}
    activeKey.value = access.value.configuration?.gateways?.[0]?.id ? [access.value.configuration.gateways[0].id] : []
  }

  /** 改选立即废弃旧请求；旧字段定义未返回时等待它，仅用于清理旧协议配置。 */
  async function checkAccess(data: AccessSelection) {
    if (disposed || submitLoading.value || metadataVisible.value) return
    leaveDiscarded = false
    const version = ++accessLoadVersion
    const selected = cloneDeep(data)
    visible.value = false
    accessLoading.value = true
    accessError.value = false
    try {
      const [previous, gateway] = await Promise.all([configurationLoad, loadGateway(selected.access)])
      if (!isCurrentAccessLoad(version)) return
      selected.access = gateway as AccessSelection['access']
      const next = allConfig(selected.metadata, gateway)
      formData.data = reconcileAccessConfiguration(formData.data, previous, next)
      applyAccess(selected)
      parameterBaseline.value = cloneDeep(formData.data)
      configurationLoad = Promise.resolve(cloneDeep(next))
    } catch {
      if (isCurrentAccessLoad(version)) accessError.value = true
    } finally {
      if (isCurrentAccessLoad(version)) accessLoading.value = false
    }
  }

  /** 初始化从独立草稿开始，产品切换和所有请求结束时都核验版本。 */
  async function getData() {
    leaveDiscarded = false
    const version = ++accessLoadVersion
    const product = cloneDeep(productStore.current)
    access.value = {}
    accessId.value = ''
    metadata.value = []
    activeKey.value = []
    productTypes.value = []
    productData.id = undefined
    productData.metadata = {}
    visible.value = false
    metadataVisible.value = false
    metadataModalCacheData.value = undefined
    parametersEditing.value = false
    formData.data = cloneDeep(product.configuration || {})
    parameterBaseline.value = cloneDeep(formData.data)
    initialProductType.value = undefined
    form.storePolicy = product.storePolicy || undefined
    accessError.value = false
    accessLoading.value = !!product.id
    if (!product.id) { configurationLoad = Promise.resolve([]); return }
    const gatewayLoad = product.accessId ? queryProductAccessDetail(product.id)
      .then((response: { success: boolean; result?: Record<string, any> }): Record<string, any> => {
        if (!response.success) throw new Error('接入方式加载失败')
        const detail = response.result || {}
        // 接入摘要只包含子网关摘要，不返回网关配置。
        return { ...detail, protocol: detail.protocolId, configuration: { gateways: detail.gateways || [] } }
      }) : Promise.resolve({} as Record<string, any>)
    configurationLoad = Promise.all([getConfigMetadata(product.id), gatewayLoad]).then(([response, gateway]) => {
      if (!response.success) throw new Error('产品接入配置加载失败')
      return cloneDeep(allConfig((response.result || []) as ConfigMetadata[], gateway))
    })
    try {
      const [groups, gateway] = await Promise.all([configurationLoad, gatewayLoad])
      if (!isCurrentAccessLoad(version)) return
      applyAccess({ access: gateway as AccessSelection['access'], metadata: groups })
      parameterBaseline.value = cloneDeep(formData.data)
      if (product.accessProvider === 'plugin_gateway' && product.accessId) {
        if (!gateway.channelId) return
        const [binding, types] = await Promise.all([
          getPluginData('product', product.accessId, product.id),
          getProductByPluginId(gateway.channelId),
        ])
        if (!isCurrentAccessLoad(version)) return
        productTypes.value = (types.result || []).map((item: Record<string, any>) => ({ ...item, label: item.name, value: item.id }))
        const selected = productTypes.value.find(item => item.id === binding.result?.externalId)
        productData.id = selected?.id
        initialProductType.value = productData.id
        productData.metadata = selected?.metadata ? pick(selected.metadata, metadataKeys) : productData.metadata
      }
    } catch {
      if (isCurrentAccessLoad(version)) accessError.value = true
    } finally {
      if (isCurrentAccessLoad(version)) accessLoading.value = false
    }
  }

  /** 插件产品类型变更时同步该类型的物模型。 */
  const productTypeChange: NonNullable<SelectProps['onChange']> = (_id, item) => {
    leaveDiscarded = false
    const option = Array.isArray(item) ? item[0] : item
    productData.metadata = option?.metadata ? pick(option.metadata, metadataKeys) : {}
  }

  /** 冻结经校验的完整草稿，覆盖弹窗与直接保存共用同一保存服务。 */
  async function submitDevice(): Promise<boolean> {
    if (!writable() || accessLoading.value || accessError.value || submitLoading.value || metadataVisible.value || !access.value.id) return false
    submitLoading.value = true
    const version = accessLoadVersion
    try {
      await pluginFormRef.value?.validate()
      const forms = Array.isArray(formRef.value) ? formRef.value : [formRef.value]
      const validated = await Promise.all(forms.filter(Boolean).map(item => item.validate()))
      if (!isCurrentAccessLoad(version)) return false
      validated.forEach(values => { if (values && typeof values === 'object') Object.assign(formData.data, values) })
      const snapshot: AccessSaveData = cloneDeep({
        id: productStore.current.id, product: productStore.current,
        access: { ...access.value, id: access.value.id },
        values: { ...formData.data },
        metadata: access.value.id !== productStore.current.accessId || access.value.protocol !== productStore.current.messageProtocol || productData.id !== initialProductType.value ? productData.metadata : {}, productTypeId: productData.id,
      })
      const original = parseJsonObject(snapshot.product.metadata)
      const hasMetadata = (value: Record<string, any>) => metadataKeys.some(key => value[key]?.length)
      if (hasMetadata(original) && hasMetadata(snapshot.metadata)) {
        metadataModalCacheData.value = snapshot
        metadataVisible.value = true
        return false
      }
      const target = snapshot.product.metadata || (hasMetadata(snapshot.metadata) ? JSON.stringify(snapshot.metadata) : '')
      const response = await saveProductAccess(snapshot, target)
      if (!response || response.success === false || (response.status !== undefined && response.status !== 200)) {
        if (isCurrentAccessLoad(version)) {
          onlyMessage(productErrorMessage(response, $t('Product.index.660348-19')), 'error')
        }
        return false
      }
      if (!isCurrentAccessLoad(version)) return false
      productStore.setCurrent({ ...productStore.current, ...buildProductAccessPatch(snapshot, target) })
      parameterBaseline.value = cloneDeep(formData.data)
      initialProductType.value = productData.id
      parametersEditing.value = false
      onlyMessage($t('DeviceAccess.index.594346-30'))
      EventEmitter.emit('ProductAccessConfigured', { id: snapshot.id })
      const isTabBack = await onBack(response)
      if (!isTabBack && isCurrentAccessLoad(version)) {
        try { await productStore.getDetail(snapshot.id) } catch { /* 已确认的参数保留，正常刷新可补齐服务端展示字段。 */ }
        if (isCurrentAccessLoad(version)) metadataVisible.value = false
      }
      return true
    } catch (error: any) {
      if (!error?.errorFields && isCurrentAccessLoad(version)) {
        onlyMessage(productErrorMessage(error, $t('Product.index.660348-19')), 'error')
      }
      return false
    } finally {
      submitLoading.value = false
    }
  }

  /** 保存完成后关闭处理弹窗并通过路由切换到物模型页签。 */
  function MetaDataModalSubmit() {
    metadataVisible.value = false
    parametersEditing.value = false
    parameterBaseline.value = cloneDeep(formData.data)
    initialProductType.value = productData.id
    if (router && route) {
      void router.replace({ query: { ...route.query, tab: 'Metadata' } })
    }
  }

  async function cancelParameters() {
    formData.data = cloneDeep(parameterBaseline.value)
    productData.id = initialProductType.value
    await nextTick()
    const forms = Array.isArray(formRef.value) ? formRef.value : [formRef.value]
    forms.filter(Boolean).forEach(item => item.reset?.())
    parametersEditing.value = false
  }
  function beginParameters() { if (writable()) { leaveDiscarded = false; parametersEditing.value = true } }
  function editParameters() {
    beginParameters()
    const first = Array.isArray(formRef.value) ? formRef.value[0] : formRef.value
    first?.edit?.()
  }
  function updateParameters(values: Record<string, unknown>) { beginParameters(); Object.assign(formData.data, cloneDeep(values)) }

  /** 未保存接入配置离开时沿用解析配置同款保存/不保存/继续编辑确认。 */
  function confirmParametersLeave(): Promise<boolean> {
    if (leavePending) return leavePending
    if (submitLoading.value || metadataVisible.value) return Promise.resolve(false)
    if (leaveDiscarded || !writable() || !parametersDirty.value) return Promise.resolve(true)
    leavePending = new Promise(resolve => { leaveSettle = resolve })
    const current = leavePending
    const finish = (accepted: boolean) => {
      if (leavePending !== current) return
      leavePending = undefined
      leaveSettle?.(accepted)
      leaveSettle = undefined
      leaveDialog = undefined
    }
    leaveDialog = Modal.confirm({
      content: $t('Base.Base.640395-18'),
      okText: $t('Base.Base.640395-6'),
      cancelText: $t('Base.Base.640395-19'),
      zIndex: 1400,
      closable: true,
      maskClosable: false,
      onOk: (close: () => void) => {
        if (submitLoading.value) return
        const currentDialog = leaveDialog
        currentDialog?.update({ okButtonProps: { loading: true }, cancelButtonProps: { disabled: true }, closable: false, keyboard: false })
        void submitDevice().then(saved => {
          if (saved && !parametersDirty.value) {
            finish(true)
            close()
            return
          }
          if (metadataVisible.value) {
            finish(false)
            close()
          }
        }).catch(() => {}).finally(() => {
          currentDialog?.update({ okButtonProps: { loading: false }, cancelButtonProps: { disabled: false }, closable: true, keyboard: true })
        })
      },
      onCancel: (...args: unknown[]) => {
        if (args.length) {
          finish(false)
          return
        }
        leaveDiscarded = true
        void cancelParameters()
        finish(true)
      },
      afterClose: () => finish(false),
    })
    return current
  }

  useRegisterDetailLeaveGuard(confirmParametersLeave)

  const tooltip = computed(() => (productStore.current.count || 0) > 0
    ? $t('DeviceAccess.index.594346-31') : productStore.current.state === 1 ? $t('DeviceAccess.index.594346-32') : '')
  const checkDisabled = computed(() => submitLoading.value || metadataVisible.value || (productStore.current.count || 0) > 0 || productStore.current.state === 1)

  // 辅助选项与当前网关无关，切换网关不会丢弃存储策略列表。
  void queryProductAccessProviders().then((response: { success: boolean; result: { id: string; description?: string }[] }) => { if (!disposed && response.success) dataSource.value = response.result || [] })
  watch(() => productStore.current.id, () => { void getData() }, { immediate: true })
  onScopeDispose(() => {
    disposed = true
    accessLoadVersion += 1
    leaveSettle?.(false)
    leavePending = undefined
    leaveDialog?.destroy()
  })
  return {
    productStore, permissionStore, formRef, visible, access, accessId, metadata, dataSource, protocolDocument,
    storage, activeKey, form, formData, productTypes, productData, pluginFormRef, parametersDirty, parametersEditing, beginParameters, cancelParameters, editParameters, updateParameters,
    metadataVisible, metadataModalCacheData, submitLoading, accessLoading, accessError, getData,
    showModal, showDevice, checkAccess, productTypeChange, submitDevice, MetaDataModalSubmit, tooltip, checkDisabled,
  }
}
