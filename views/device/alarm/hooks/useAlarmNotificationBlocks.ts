import { computed, nextTick, onBeforeUnmount, onDeactivated, onActivated, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { notificationRecipientGroups, recipientGroupKey, removeNotificationRecipient, withNotificationRecipientGroups } from '../notificationRecipients'
import { useAlarmDimensionOptions } from './useAlarmDimensionOptions'
import { alarmRecipientKind, alarmRecipientTargets, withAlarmRecipientTargets, type AlarmRecipientKind } from '../notificationTargets'
import type { DeviceAlarmDimensionKind, DeviceAlarmFormModel, DeviceAlarmNotifyMethod, DeviceAlarmChannelRecipients, DeviceAlarmRecipientSelection } from '../types'

type Kind = AlarmRecipientKind
interface Block { key: number; channelId?: string; kind?: Kind }
export interface AlarmNotificationBlocksProps {
  model: DeviceAlarmFormModel
  methods: DeviceAlarmNotifyMethod[]
  disabled?: boolean
  loading?: boolean
  failed?: boolean
  revealChannel?: string
  layout?: 'inline' | 'form'
  reveal?: boolean
}

/**
 * 只持有本次打开的空行、选择类型、浮层和滚动锚点，已选渠道与接收人只写父级通知草稿。
 * 仅在可见且选择部门/角色时读取目录。关闭、切对象或停用会使目录旧响应与待滚动任务失效，
 * 卸载由本会话释放锚点和开合状态，重新激活只恢复有业务值的行。
 */
export function useAlarmNotificationBlocks(props: AlarmNotificationBlocksProps, openChanged?: (open: boolean) => void) {
  const { t } = useI18n()
  const active = ref(true)
  const compact = computed(() => props.layout === 'inline')
  const visible = computed(() => active.value && (!compact.value || props.model.notification.enabled))
  const blocks = ref<Block[]>([])
  const recipientKey = ref<number>()
  let sequence = 0
  let writing = false
  const elements = new Map<number, HTMLElement>()
  const scopeKey = computed(() => `${props.model.source}:${props.model.targetId}:${props.model.property}`)
  const draft = computed(() => compact.value || props.model.notification.enabled ? props.model.notification : {
    ...props.model.notification, userIds: [], dimensions: [], channelProviders: [], notifyChannelIds: [], channelRecipients: [], fixedReceiverChannels: [], personnelChannels: [],
  })
  const groups = computed(() => notificationRecipientGroups(draft.value, props.methods))
  const selectedIds = computed(() => [...groups.value.map(recipientGroupKey), ...(draft.value.fixedReceiverChannels ?? []).map(item => item.channelId)])
  const groupFor = (block: Block) => groups.value.find(group => recipientGroupKey(group) === block.channelId)
  const methodFor = (block: Block) => props.methods.find(method => method.id === block.channelId)
  function kindFor(block: Block): Kind {
    return alarmRecipientKind(groupFor(block), block.kind)
  }
  const dimensionOptions = useAlarmDimensionOptions(reactive({
    get scopeKey() { return visible.value ? scopeKey.value : '' },
    get kinds() { return !visible.value ? [] : [...new Set(blocks.value.filter(block => block.channelId && !methodFor(block)?.fixedReceiver)
      .map(kindFor).filter((kind): kind is DeviceAlarmDimensionKind => kind !== 'people'))] },
  }))
  function sync() {
    if (writing) return
    blocks.value = blocks.value.filter(block => !block.channelId || selectedIds.value.includes(block.channelId))
    for (const id of selectedIds.value) if (!blocks.value.some(block => block.channelId === id)) blocks.value.push({ key: ++sequence, channelId: id })
    if (!blocks.value.length) blocks.value.push({ key: ++sequence })
  }
  // 原渠道子树随 v-if 销毁。合并后显式丢弃空占位与 DOM 引用，保留父级未保存的业务字段。
  const blocked = () => !visible.value || props.disabled || props.loading || props.failed
  function release() {
    elements.clear()
    if (recipientKey.value === undefined) openChanged?.(false)
    else recipientKey.value = undefined
  }
  watch([() => props.model, scopeKey, visible], (_, previous) => {
    if (previous?.[2]) release()
    blocks.value = []
    sync()
  }, { immediate: true, flush: 'sync' })
  watch(recipientKey, key => openChanged?.(key !== undefined), { flush: 'sync' })
  onDeactivated(() => { active.value = false })
  onActivated(() => { active.value = true })
  onBeforeUnmount(() => { if (visible.value) release() })
  watch(() => selectedIds.value.join('\u0000'), sync, { flush: 'sync' })
  // 权限、加载和失败态都会禁用子选择器，父级必须同步收起，避免重试后第一次点击失效。
  watch(() => props.disabled || props.loading || props.failed, value => {
    if (value) recipientKey.value = undefined
  }, { flush: 'sync' })

  function commit(nextGroups: DeviceAlarmChannelRecipients[], fixed = draft.value.fixedReceiverChannels ?? [], method?: DeviceAlarmNotifyMethod) {
    const next = withNotificationRecipientGroups({ ...draft.value, fixedReceiverChannels: fixed }, nextGroups)
    // 行内开关独立于渠道；表单保留尚未选人的渠道，让保存校验明确提示缺少接收人。
    next.enabled = compact.value ? props.model.notification.enabled : Boolean(nextGroups.length || fixed.length)
    if (method?.personnelChannels) next.personnelChannels = [
      ...(next.personnelChannels ?? []).filter(binding => binding.providerId !== method.providerId), method.personnelChannels,
    ]
    writing = true
    try { props.model.notification = next } finally { writing = false }
  }
  function add() { if (!blocked()) blocks.value.push({ key: ++sequence }) }
  function remove(key: number) {
    if (blocked()) return
    const block = blocks.value.find(item => item.key === key)
    if (!block) return
    if (recipientKey.value === key) recipientKey.value = undefined
    if (block.channelId) commit(groups.value.filter(group => recipientGroupKey(group) !== block.channelId),
      draft.value.fixedReceiverChannels?.filter(item => item.channelId !== block.channelId))
    blocks.value = blocks.value.filter(item => item.key !== key)
    sync()
  }
  function removeRecipient(selection: DeviceAlarmRecipientSelection) {
    if (blocked()) return
    const next = removeNotificationRecipient(draft.value, selection, props.methods)
    commit(notificationRecipientGroups(next, props.methods), next.fixedReceiverChannels)
  }
  function selectChannel(key: number, id: unknown) {
    if (blocked() || typeof id !== 'string') return
    const block = blocks.value.find(item => item.key === key)
    const method = props.methods.find(item => item.id === id)
    if (!block || !method || block.channelId === id || blocks.value.some(item => item.key !== key && item.channelId === id)) return
    recipientKey.value = undefined
    const nextGroups = groups.value.filter(group => recipientGroupKey(group) !== block.channelId)
    const fixed = (draft.value.fixedReceiverChannels ?? []).filter(item => item.channelId !== block.channelId)
    if (method.fixedReceiver) fixed.push({ ...method.fixedReceiver })
    else nextGroups.push({ providerId: method.providerId, userIds: [] })
    block.channelId = id
    block.kind = undefined
    commit(nextGroups, fixed, method)
  }
  function setTargets(key: number, kind: Kind, value: unknown) {
    if (blocked() || !Array.isArray(value)) return
    const block = blocks.value.find(item => item.key === key)
    if (!block || !block.channelId || methodFor(block)?.fixedReceiver) return
    const group = groupFor(block)
    if (!group || !items.value.find(item => item.key === key)?.kinds.includes(kind)) return
    const updated = withAlarmRecipientTargets(group, kind, value)
    block.kind = kind
    commit(groups.value.map(item => recipientGroupKey(item) === block.channelId ? updated : item), undefined, methodFor(block))
  }
  function setKind(key: number, value: unknown) {
    if (value !== 'people' && value !== 'org' && value !== 'role') return
    const view = items.value.find(item => item.key === key)
    if (blocked() || !view?.kinds.includes(value)) return
    const block = blocks.value.find(item => item.key === key)
    if (block) { recipientKey.value = undefined; block.kind = value }
  }
  const items = computed(() => blocks.value.map(block => {
    const method = methodFor(block)
    const group = groupFor(block)
    const kind = kindFor(block)
    const directory = kind === 'people' ? undefined : dimensionOptions.entries[kind]
    const targets = alarmRecipientTargets(group, method, kind, directory)
    const channelOptions = props.methods.map(item => ({ value: item.id, label: item.label,
      disabled: blocks.value.some(other => other.key !== block.key && other.channelId === item.id) }))
    if (block.channelId && !method) channelOptions.push({ value: block.channelId, label: t('DeviceAlarm.notification.unavailableChannel'), disabled: true })
    return { ...block, ...targets, channelOptions, method,
      templates: method?.templates ? { ...method.templates, relieve: props.model.notification.relieveTopicProvider === 'alarm-device' ? method.templates.trigger : method.templates.relieve } : undefined,
      fixed: Boolean(method?.fixedReceiver || draft.value.fixedReceiverChannels?.some(item => item.channelId === block.channelId)),
      unavailable: Boolean(block.channelId && !method) }
  }))
  // 摘要定位可能随首帧到达，必须先建立行视图，再寻找可编辑的人员渠道。
  watch(() => visible.value && compact.value && props.reveal, value => {
    if (!value) { recipientKey.value = undefined; return }
    const block = items.value.find(item => item.channelId && !item.fixed && !item.unavailable)
    if (block && props.model.notification.enabled && !blocked()) recipientKey.value = block.key
  }, { immediate: true })
  watch(() => props.revealChannel, async id => {
    if (!visible.value || !id) return
    const block = blocks.value.find(item => item.channelId === id)
    if (!block) return
    await nextTick()
    if (visible.value && props.revealChannel === id) elements.get(block.key)?.scrollIntoView({ block: 'nearest' })
  })
  function setRecipientOpen(key: number, open: boolean) {
    if (open ? blocked() || !blocks.value.some(item => item.key === key) : recipientKey.value !== key) return
    recipientKey.value = open ? key : undefined
  }
  return { visible, items, scopeKey, recipientKey, setRecipientOpen, add, remove, removeRecipient, selectChannel, setKind, setTargets, retry: dimensionOptions.retry,
    setElement: (key: number, element: unknown) => { if (element instanceof HTMLElement) elements.set(key, element); else elements.delete(key) } }
}
