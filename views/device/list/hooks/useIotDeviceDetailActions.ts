/**
 * 本实例持有头部互斥锁、单槽命令结果、逐条待办锁和抽屉目标，仅由用户操作发起写请求。
 * 完整加载淘汰命令与待办。头部写入按成员、项目、设备与动作代次验收，同设备读取不解锁。
 * 旧成员成功仅触发同目标的静默重核，跨项目、设备或卸载后不再干预。写后读取异常由 Session 接收。
 * 停用保留在途锁，完成仅标记激活补载，不提示或跳转。身份变化及作用域销毁重置锁并作废迟到结果。
 */
import { computed, onScopeDispose, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import useClipboard from 'vue-clipboard3'
import { useAuthStore, useMenuStore } from '@jetlinks-web-core/store'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { deleteDevice_api, deployDevice_api, undeployDevice_api } from '@device-manager-ui/api/device'
import type { IotDevice, IotDeviceCommandExecution, IotDeviceTodo } from '../types'
import { iotDeviceService } from '../services/iotDevice.service'
import { buildIotDeviceListPath, getIotDeviceListMenuCode, resolveDeviceDetailBackMenuCode, stripDeviceDetailQuery } from './useIotDeviceRouting'
import { isRuleNeedsAdjust } from './iotDeviceDetailPresentation'
import type { DetailLoad } from './useIotDeviceDetailSession'

interface ActionOptions {
  device: Ref<IotDevice | null>
  isDeviceDisabled: Ref<boolean>
  getEditRoute: () => string | undefined
  canDeviceAction: (action: 'enable' | 'disable' | 'delete' | 'update') => boolean
  currentLoad: () => DetailLoad
  isCurrentLoad: (context: DetailLoad) => boolean
  isCurrentIdentity: (context: DetailLoad) => boolean
  isSameAcceptedIdentity: () => boolean
  isActive: () => boolean
  markPendingFullReload: () => void
  recheckMember: () => void
  reloadAfterStatusChange: () => Promise<void>
  loadWorkbench: (context: DetailLoad) => Promise<void>
  hasWorkbench?: () => boolean
}

function relatedRules(device: IotDevice | null, todo: IotDeviceTodo | null) {
  if (!device || !todo) return []
  if (todo.actionKind === 'verify-alarm') return device.rules
  if (todo.actionKind !== 'adjust-rule') return []
  const suggested = device.rules.filter(isRuleNeedsAdjust)
  return suggested.length ? suggested : device.rules
}

export function useIotDeviceDetailActions(options: ActionOptions) {
  const { device, isDeviceDisabled, canDeviceAction, currentLoad, isCurrentLoad } = options
  const canWrite = () => options.isActive() && options.isSameAcceptedIdentity()
  const route = useRoute(), router = useRouter()
  const deviceMenu = useMenuStore(), auth = useAuthStore()
  const { t } = useI18n()
  const { toClipboard } = useClipboard()
  const actionBusyId = ref(''), actionKind = ref<'toggle' | 'delete' | ''>(''), actionError = ref('')
  const commandExecution = ref<IotDeviceCommandExecution | null>(null)
  const commandBusy = ref(false)
  const todoHandlerOpen = ref(false), handlingTodo = ref<IotDeviceTodo | null>(null), todoBusyId = ref('')
  const ruleInfoOpen = ref(false), activeRuleTodo = ref<IotDeviceTodo | null>(null)
  const pendingTodos = new Map<string, number>()
  let identityVersion = 0, targetVersion = 0, actionVersion = 0, todoVersion = 0, commandExecutionVersion = 0

  const activeRuleRows = computed(() => relatedRules(device.value, activeRuleTodo.value))
  const ruleInfoTitle = computed(() => activeRuleTodo.value ? t('IotDeviceDetail.detail.relatedRules') : t('IotDeviceDetail.detail.ruleInfo'))
  const ruleInfoSub = computed(() => activeRuleTodo.value?.title ?? '')
  function ensureWorkbenchLoaded() {
    if (options.hasWorkbench?.()) return
    void options.loadWorkbench(currentLoad())
  }
  function openRelatedRules(todo: IotDeviceTodo) {
    activeRuleTodo.value = todo
    ruleInfoOpen.value = true
    ensureWorkbenchLoaded()
  }
  function openTodoHandler(todo: IotDeviceTodo) {
    handlingTodo.value = todo
    todoHandlerOpen.value = true
    ensureWorkbenchLoaded()
  }
  function openEditDrawer() {
    if (!canWrite() || !canDeviceAction('update')) return
    actionError.value = ''
    const editRoute = options.getEditRoute(), id = device.value?.id
    // 媒体等业务设备沿用 Provider 的编辑页，保留其专有接入配置与列表来源。
    if (editRoute && id) {
      const query = stripDeviceDetailQuery(route.query)
      const from = resolveDeviceDetailBackMenuCode(route)
        ?? (route.query.type === 'video' ? undefined : getIotDeviceListMenuCode(route))
      deviceMenu.jumpPage(editRoute, { params: { id }, query: { ...query, id, ...(from ? { from } : {}) } })
    }
  }
  const resolvedBackMenu = computed(() => {
    const from = resolveDeviceDetailBackMenuCode(route)
    return from && deviceMenu.hasMenu?.(from) ? from : undefined
  })
  const backLabel = computed(() => {
    const toVideo = resolvedBackMenu.value === 'video/resources'
      || (!resolvedBackMenu.value && route.query.type === 'video')
    return t(toVideo ? 'IotDeviceDetail.common.backToVideoList' : 'IotDeviceDetail.common.backToDeviceList')
  })
  function backToDeviceList() {
    const query = stripDeviceDetailQuery(route.query)
    if (resolvedBackMenu.value) {
      deviceMenu.jumpPage(resolvedBackMenu.value, { query })
      return
    }
    void router.push({ path: buildIotDeviceListPath(currentLoad().projectId, route), query })
  }
  const canOpenProductDetail = computed(() => Boolean(device.value?.productId || device.value?.productKey)
    && auth.hasPermission('device/Product:view'))
  function openProductDetail() {
    const id = device.value?.productId || device.value?.productKey
    if (id && canOpenProductDetail.value) deviceMenu.jumpPage('device/Product/Detail', { params: { id } })
  }
  async function copyDeviceId() {
    if (!device.value?.id || !canWrite()) return
    const context = currentLoad(), version = identityVersion
    await toClipboard(device.value.id)
    if (version === identityVersion && options.isCurrentIdentity(context) && options.isActive()) onlyMessage(t('IotDeviceDetail.accessDetail.copied'))
  }
  function invalidateActions() {
    pendingTodos.clear()
    todoBusyId.value = ''
    commandExecutionVersion++
    commandBusy.value = false
  }
  function resetOnIdentityChange(memberOnly = false) {
    if (!memberOnly) targetVersion++
    invalidateActions()
    identityVersion++
    actionVersion++
    actionBusyId.value = actionKind.value = actionError.value = ''
    commandExecution.value = null
    handlingTodo.value = activeRuleTodo.value = null
    todoHandlerOpen.value = ruleInfoOpen.value = false
  }
  onScopeDispose(resetOnIdentityChange)
  async function submitHeader(kind: 'toggle' | 'delete') {
    const current = device.value, context = currentLoad()
    const disabled = isDeviceDisabled.value, deleting = kind === 'delete'
    if (actionBusyId.value || !current?.id || !canWrite()) return
    if (!canDeviceAction(deleting ? 'delete' : disabled ? 'enable' : 'disable')) return
    if (deleting && !disabled) {
      actionError.value = t('IotDeviceDetail.detail.disableBeforeDelete')
      return
    }
    const version = ++actionVersion, target = targetVersion
    const currentAction = () => version === actionVersion && options.isCurrentIdentity(context)
    actionError.value = ''
    actionBusyId.value = current.id
    actionKind.value = kind
    try {
      const submit = deleting ? deleteDevice_api : disabled ? deployDevice_api : undeployDevice_api
      const resp: any = await submit(current.id)
      if (target !== targetVersion || !options.isCurrentIdentity(context)) return
      if (version !== actionVersion) return options.recheckMember()
      if (!options.isActive()) return options.markPendingFullReload()
      if (resp?.success === false || (resp?.status !== undefined && resp.status !== 200)) {
        actionError.value = resp?.message
          || t(deleting ? 'IotDeviceDetail.detail.deleteFailed' : 'IotDeviceDetail.detail.updateStatusFailed')
        onlyMessage(actionError.value, 'error')
        return
      }
      const message = deleting ? 'IotDeviceDetail.detail.deletedMessage'
        : disabled ? 'IotDeviceDetail.detail.enabledMessage' : 'IotDeviceDetail.detail.disabledMessage'
      onlyMessage(t(message, { name: current.name }))
      if (deleting) backToDeviceList()
      else await options.reloadAfterStatusChange()
    } catch (error) {
      if (!currentAction()) return
      if (!options.isActive()) return options.markPendingFullReload()
      actionError.value = error instanceof Error ? error.message
        : t(deleting ? 'IotDeviceDetail.detail.deleteFailed' : 'IotDeviceDetail.detail.updateStatusFailed')
      onlyMessage(actionError.value, 'error')
    } finally {
      if (version === actionVersion) actionBusyId.value = actionKind.value = ''
    }
  }

  // 完成与稍后处理共享条目锁。较早请求结束时，抽屉应继续反映尚未完成的最近一项。
  async function submitTodo(method: 'completeTodo' | 'snoozeTodo', todoId: string, action?: string) {
    const context = currentLoad()
    if (!canWrite() || pendingTodos.has(todoId)) return
    const version = ++todoVersion
    pendingTodos.set(todoId, version)
    todoBusyId.value = todoId
    try {
      await iotDeviceService[method](context.projectId, todoId, action)
      if (pendingTodos.get(todoId) !== version || !options.isCurrentIdentity(context)) return
      if (!options.isActive()) return options.markPendingFullReload()
      if (isCurrentLoad(context)) await options.loadWorkbench(context)
    } finally {
      if (pendingTodos.get(todoId) === version) {
        pendingTodos.delete(todoId)
        if (todoBusyId.value === todoId) todoBusyId.value = [...pendingTodos.keys()].pop() ?? ''
      }
    }
  }

  async function onExecuteDeviceCommand(commandId: string, params: Record<string, unknown>) {
    const context = currentLoad()
    if (!canWrite() || commandBusy.value) return
    const version = ++commandExecutionVersion
    commandBusy.value = true
    try {
      const result = await iotDeviceService.executeDeviceCommand({
        projectId: context.projectId, deviceId: context.deviceId, commandId, params,
      })
      if (version === commandExecutionVersion && isCurrentLoad(context)) {
        if (result.ok) {
          commandExecution.value = result.data
        } else if (options.isActive()) {
          onlyMessage(result.error?.message || t('IotDeviceApiAdapter.error.execute'), 'error')
        }
      }
    } finally {
      if (version === commandExecutionVersion) commandBusy.value = false
    }
  }

  return {
    invalidateActions, resetOnIdentityChange,
    view: {
      actionBusyId, actionKind, canOpenProductDetail, openEditDrawer, openProductDetail, backLabel, backToDeviceList, copyDeviceId,
      toggleDeviceEnabled: () => submitHeader('toggle'), confirmDeleteDevice: () => submitHeader('delete'),
      todoHandlerOpen, handlingTodo, todoBusyId, ruleInfoOpen, activeRuleTodo, activeRuleRows,
      ruleInfoTitle, ruleInfoSub, openRelatedRules, openTodoHandler, commandExecution, commandBusy, onExecuteDeviceCommand,
      onCompleteTodo: (id: string, action?: string) => submitTodo('completeTodo', id, action),
      onSnoozeTodo: (id: string, action?: string) => submitTodo('snoozeTodo', id, action),
    },
  }
}
