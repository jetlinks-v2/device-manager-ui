import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Modal } from 'ant-design-vue'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web/utils'
import { deployDevice_api, undeployDevice_api, deleteDevice_api } from '../../../../api/device'
import { useDeviceBatchOperation } from '../hooks/useDeviceBatchOperation'
import { bindDeviceGroupDevices_api, type DeviceGroup } from '../../../../api/deviceGroup'
import { reassignIotDevicesToArea } from '../hooks/iotDeviceAreaGroupBindings'
import { buildIotDeviceDetailPath, getDeviceListRouteContext, resolveIotProjectId } from '../hooks/useIotDeviceRouting'
import type { IotAddDeviceCreatedPayload } from '../hooks/useIotAddDeviceDrawer'
import type { DeviceCreateDrawerOptions, DeviceCreateEntry, DeviceListProvider, UnifiedDevice } from '../../../../deviceListProvider'
import { isSaaS } from '@jetlinks-web-core/utils/consts'

/**
 * 此处持有编辑对象和写入锁。行操作在用户确认后才提交，确认前重新检查授权和批量模式。
 * 抽屉关闭时清空目标，监听随页面作用域释放；成功后由列表刷新并淘汰旧查询结果。
 */
export function useUnifiedDeviceActions(
  rows: Ref<UnifiedDevice[]>,
  selectedIds: Ref<string[]>,
  clearBatchSelection: () => void,
  providerOf: (device: UnifiedDevice) => DeviceListProvider | undefined,
  refresh: () => void,
  activeProvider: Ref<DeviceListProvider | undefined>,
  canDeviceAction: (action: 'add' | 'update' | 'import' | 'enable' | 'delete' | 'syncStatus') => boolean,
  context: { deviceMenuCode: Readonly<Ref<string>>; batchMode: Ref<boolean>; rememberList: () => void },
) {
  const { t } = useI18n()
  const menu = useMenuStore()
  const auth = useAuthStore()
  const route = useRoute()
  const router = useRouter()
  const listRouteName = route.name
  const projectId = computed(() => resolveIotProjectId(route))
  const editing = ref<UnifiedDevice | null>(null)
  const editOpen = ref(false)
  const initialProductId = ref<string>()
  const initialTemplateId = ref<string>()
  const productOnboardingDeviceCreation = ref(false)
  const deviceImportOpen = ref(false)
  const deviceImportProductId = ref<string>()
  const productOnboardingDeviceImport = ref(false)
  const createDrawerOptions = shallowRef<DeviceCreateDrawerOptions>()
  const drawerProvider = shallowRef<DeviceListProvider>()
  // 固定打开时的新增入口，筛选变化不会替换正在填写的表单。
  const createEntry = shallowRef<Extract<DeviceCreateEntry, { component: unknown }>>()
  const guideRequest = ref(0)
  const canCreate = (provider?: DeviceListProvider) => !!provider?.create
    && (provider.id !== 'gateway' || canDeviceAction('add'))
    && (!provider.create.permission || auth.hasPermission(provider.create.permission))
  // 消费一次性创建动作，刷新页面不重开；未提供新增弹层的分类只保留列表。
  watch([
    () => route.query.action, () => route.query.onboarding, () => route.query.productId,
    activeProvider, () => route.query.type, () => route.query.templateId, () => route.name,
  ], async ([action, onboarding, productId, provider, requestedType, templateId, routeName], _, onCleanup) => {
    // 缓存的列表仍能收到其他页面的路由变化，只消费当前列表自己的新增动作。
    if (routeName !== listRouteName) return
    if (action !== 'import' && action !== 'create') return

    const targetCategory = provider?.id === 'gateway' ? 'gateway'
      : requestedType === 'all' ? 'device' : requestedType || (route.path.endsWith('/video') ? 'video' : 'device')

    // 如果需要特定分类但对应 provider 尚未就绪，则等待下一轮 watch 触发
    if (targetCategory !== 'device' && (!provider || provider.id !== targetCategory)) {
      return
    }

    const { action: _action, onboarding: _onboarding, productId: _productId, ...query } = route.query

    // Product creation is intentionally shown as a short, visible sequence: list first, then its dialog.
    if (onboarding === 'product-created') {
      let cancelled = false
      onCleanup(() => { cancelled = true })
      await new Promise<void>((resolve) => window.setTimeout(resolve, 350))
      if (cancelled || route.name !== listRouteName || route.query.action !== action || route.query.onboarding !== onboarding || route.query.productId !== productId) return
    }

    // Legacy batch import is deliberately unavailable in SaaS; do not consume its route intent there.
    if (action === 'import') {
      if (isSaaS || !canDeviceAction('import')) return
      deviceImportProductId.value = typeof productId === 'string' ? productId : undefined
      productOnboardingDeviceImport.value = onboarding === 'product-created'
      deviceImportOpen.value = true
      void router.replace({ query })
      return
    }

    // 设备页兼容旧 type=all 接入链接。
    if (targetCategory === 'device' || !provider || provider.id === 'device') {
      delete query.templateId
      if (!canDeviceAction('add')) {
        if (templateId !== undefined) void router.replace({ query })
        return
      }
      editing.value = null
      createDrawerOptions.value = undefined
      initialProductId.value = typeof productId === 'string' ? productId : undefined
      initialTemplateId.value = !productId && !onboarding && typeof templateId === 'string'
        ? templateId.trim() || undefined
        : undefined
      // 设备创建后的启用和接入配置只属于刚创建产品的引导，不能影响普通“接入设备”。
      productOnboardingDeviceCreation.value = onboarding === 'product-created'
      editOpen.value = true
      void router.replace({ query })
      return
    }

    // 其它扩展分类（如网关、视频等）
    if (canCreate(provider)) {
      if (provider.create && 'drawer' in provider.create) {
        editing.value = null
        drawerProvider.value = provider
        createDrawerOptions.value = provider.create.drawer
        initialProductId.value = typeof productId === 'string' ? productId : undefined
        productOnboardingDeviceCreation.value = onboarding === 'product-created'
        editOpen.value = true
        void router.replace({ query })
      } else if (provider.listGuide) {
        guideRequest.value++
        void router.replace({ query })
      } else if (provider.create?.component) {
        createEntry.value = provider.create
        void router.replace({ query })
      } else if (provider.create) {
        // 路由型新增使用 replace 跳转，避免将中转列表页压入历史栈导致浏览器需要后退两次。
        const targetMenu = menu.getMenu(provider.create.route)
        void router.replace({
          name: targetMenu?.routeName || provider.create.route,
          params: {
            ...provider.create.params,
            ...(projectId.value ? { projectId: projectId.value } : {}),
          },
        })
      }
    }
  }, { immediate: true })
  const detailDevice = ref<UnifiedDevice | null>(null)
  const busy = ref(false)
  const batchOperation = useDeviceBatchOperation(
    completed => { if (completed) clearBatchSelection(); refresh() },
    action => canDeviceAction(action === 'sync' ? 'syncStatus' : action === 'disable' ? 'enable' : action),
  )
  const assignmentError = ref('')
  const assignAreaOpen = ref(false)
  const assignGroupOpen = ref(false)
  watch([assignAreaOpen, assignGroupOpen], () => { assignmentError.value = '' })
  const selected = computed(() => rows.value.filter(device => selectedIds.value.includes(device.id)))
  watch(editOpen, open => {
    if (!open) {
      editing.value = null
      drawerProvider.value = undefined
      initialProductId.value = undefined
      initialTemplateId.value = undefined
      productOnboardingDeviceCreation.value = false
    }
  })
  watch(deviceImportOpen, open => {
    if (!open) {
      deviceImportProductId.value = undefined
      productOnboardingDeviceImport.value = false
    }
  })
  // 旧物联入口没有完整的按钮定义，仅当前入口为旧菜单时允许用其可见性兼容。
  function canWriteDevice(action: 'update' | 'delete' | 'action') {
    const code = context.deviceMenuCode.value
    if (getDeviceListRouteContext(route)) return auth.hasPermission(`${code}:${action}`)
    if (code === 'iot-user-edge-node-list') return auth.hasPermission(`${code}:${action}`)
    if (code === 'iot-user/device/list' && menu.hasMenu(code)) return true
    if (action === 'action') {
      return [code, 'iot-user-device-list', 'device/Instance'].some(menuCode =>
        auth.hasPermission(`${menuCode}:action`) || auth.hasPermission(`${menuCode}:enable`))
    }
    return auth.hasPermission(`${code}:${action}`) || auth.hasPermission(`device/Instance:${action}`)
  }
  // 启停只写设备实例；编辑和删除还要核对当前行所属业务模块的按钮授权。
  function allowed(device: UnifiedDevice, action: 'update' | 'delete') {
    if (!canWriteDevice(action)) return false
    const provider = providerOf(device)
    // 设备列表仍能识别未开放菜单的扩展设备，不能降级到普通设备的编辑或删除入口。
    if (!provider) return device.category === 'device'
    if (provider.id === 'device') return true
    return provider.menuCode === 'iot-user/device/list' || auth.hasPermission(`${provider.menuCode}:${action}`)
  }
  const rowDisabled = computed(() => busy.value || context.batchMode.value)
  const canToggle = computed(() => canWriteDevice('action'))
  const drawerAllowed = computed(() => editing.value
    ? allowed(editing.value, 'update')
    : drawerProvider.value ? canCreate(drawerProvider.value) : canDeviceAction('add'))
  const canEdit = (device: UnifiedDevice) => allowed(device, 'update')
  const canDeletePermission = (device: UnifiedDevice) => allowed(device, 'delete')
  const canDelete = (device: UnifiedDevice) => !!device.connectionStatus && (providerOf(device)?.canDelete?.(device) ?? device.connectionStatus === 'disabled')
  const rowActions = computed(() => ({
    disabled: rowDisabled.value, canEdit, canToggle: () => canToggle.value, canDeletePermission, canDelete,
  }))
  function openCreate(provider?: DeviceListProvider) {
    const entry = provider?.create
    if (!entry || busy.value || !canCreate(provider)) return
    // 私有化网关声明产品新增抽屉时，不能被列表待办引导的扫码入口覆盖。
    if ('drawer' in entry) {
      editing.value = null
      drawerProvider.value = provider
      createDrawerOptions.value = entry.drawer
      editOpen.value = true
      return
    }
    if (provider?.listGuide) {
      guideRequest.value++
    } else if (entry.route !== undefined) {
      // 原新增页通过 query.id 判定编辑；列表上下文由浏览器返回历史保留。
      menu.jumpPage(entry.route, { params: entry.params })
    } else {
      createEntry.value = entry
    }
  }
  function openDetail(device: UnifiedDevice) {
    const provider = providerOf(device)
    if (!provider) return
    if (provider.detailComponent) { detailDevice.value = device; return }
    if (provider.detailPath) {
      void router.push(provider.detailPath(device))
      return
    }
    if (provider.detailRoute) {
      const crossList = provider.id === 'gateway' && context.deviceMenuCode.value !== provider.menuCode
      menu.jumpPage(provider.detailRoute, {
        params: { [provider.detailParam || 'id']: device.id },
        query: {
          ...route.query,
          ...(provider.id === 'gateway' ? { type: undefined } : {}),
          ...(crossList ? { from: context.deviceMenuCode.value } : {}),
        },
      })
    }
  }
  function edit(device: UnifiedDevice) {
    if (rowDisabled.value || !canEdit(device)) return
    const provider = providerOf(device)
    if (provider?.editRoute) {
      context.rememberList()
      const { id: _id, from: _from, ...query } = route.query
      const from = route.query.type === 'video' ? undefined : context.deviceMenuCode.value
      menu.jumpPage(provider.editRoute, {
        params: { id: device.id },
        query: { ...query, id: device.id, ...(from ? { from } : {}) },
      })
      return
    }
    editing.value = device
    editOpen.value = true
  }
  async function execute(work: () => Promise<unknown>, onSuccess?: () => void, inlineError?: Ref<string>) {
    if (busy.value) return
    busy.value = true
    try { await work(); onSuccess?.(); refresh() }
    catch (reason) {
      const message = reason instanceof Error ? reason.message : t('UnifiedDeviceList.actionFailed')
      if (inlineError) inlineError.value = message
      else { onlyMessage(message, 'error'); throw reason }
    }
    finally { busy.value = false }
  }
  function toggle(device: UnifiedDevice) {
    if (rowDisabled.value || !canToggle.value || !device.connectionStatus) return
    const enable = device.connectionStatus === 'disabled'
    Modal.confirm({
      title: t(enable ? 'IotDeviceList.confirm.enableOne' : 'IotDeviceList.confirm.disableOne', { name: device.name }),
      onOk: () => {
        if (rowDisabled.value || !canToggle.value || !device.connectionStatus || enable !== (device.connectionStatus === 'disabled')) return
        return execute(() => enable ? deployDevice_api(device.id) : undeployDevice_api(device.id))
      },
    })
  }
  function remove(device: UnifiedDevice) {
    const unavailable = () => rowDisabled.value || !canDeletePermission(device) || !canDelete(device)
    if (unavailable()) return
    Modal.confirm({
      title: t('IotDeviceList.confirm.deleteOne', { name: device.name }), okButtonProps: { danger: true },
      onOk: () => {
        if (unavailable()) return
        return execute(() => providerOf(device)?.remove?.(device) || deleteDevice_api(device.id))
      },
    })
  }
  function batchToggle(action: 'enable' | 'disable') {
    if (!canDeviceAction('enable')) return
    const ids = selected.value.map(device => device.id)
    if (busy.value || !ids.length || selected.value.some(device => !device.connectionStatus)) return
    batchOperation.open({ action, ids, terms: [{ column: 'id', termType: 'in', value: ids }], scopeLabel: t('DeviceBatch.selectedScope', { count: ids.length }) })
  }
  function batchRemove() {
    if (!canDeviceAction('delete')) return
    const ids = selected.value.map(device => device.id)
    if (busy.value || !ids.length || selected.value.some(device => !device.connectionStatus)) return
    batchOperation.open({ action: 'delete', ids, terms: [{ column: 'id', termType: 'in', value: ids }], scopeLabel: t('DeviceBatch.selectedScope', { count: ids.length }) })
  }
  async function assignArea(areaId: string) {
    if (!canDeviceAction('update')) return
    assignmentError.value = ''
    await execute(async () => {
      await reassignIotDevicesToArea(areaId, selected.value.map(device => ({ id: device.id, name: device.name, productName: device.productName, state: device.status })))
      assignAreaOpen.value = false
    }, clearBatchSelection, assignmentError)
  }
  async function assignGroup(group: DeviceGroup) {
    if (!canDeviceAction('update')) return
    assignmentError.value = ''
    await execute(async () => {
      await bindDeviceGroupDevices_api(group.id, [...selectedIds.value])
      assignGroupOpen.value = false
    }, clearBatchSelection, assignmentError)
  }
  function openDeviceImport(productId?: string) {
    if (isSaaS || !canDeviceAction('import')) return
    deviceImportProductId.value = productId
    productOnboardingDeviceImport.value = false
    deviceImportOpen.value = true
  }

  /** 将引导创建的设备启用后带到接入配置，普通新增设备不调用此流程。 */
  async function enableOnboardedDeviceAndOpenAccess({ deviceId, device }: IotAddDeviceCreatedPayload) {
    if (!canDeviceAction('enable')) throw new Error(t('UnifiedDeviceList.unavailable'))
    await deployDevice_api(deviceId)
    refresh()

    // 普通网关产品不一定是边缘节点，沿用列表 Provider 对接入方式的判断。
    const gateway = device && providerOf({ ...device, category: 'gateway' })
    if (device && gateway?.detailRoute && gateway.matches(device)) {
      await menu.jumpPage(gateway.detailRoute, {
        params: { [gateway.detailParam || 'id']: deviceId },
        query: { tab: 'access' },
      })
      return
    }

    await router.push({
      path: buildIotDeviceDetailPath(projectId.value, deviceId, undefined, route),
      query: { tab: 'access', sub: 'connection' },
    })
  }

  return { projectId, editing, editOpen, drawerAllowed, initialProductId, initialTemplateId, productOnboardingDeviceCreation, createDrawerOptions, createEntry, guideRequest, canCreate, openCreate, detailDevice, busy, selected, rowActions, canToggle, allowed, openDetail, edit, toggle, remove, canDelete, batchToggle, batchRemove, batchOperation, assignmentError, assignAreaOpen, assignGroupOpen, assignArea, assignGroup, deviceImportOpen, deviceImportProductId, productOnboardingDeviceImport, openDeviceImport, enableOnboardedDeviceAndOpenAccess }
}
