import { computed, ref, watch } from 'vue'
import { componentsRegistry } from '@jetlinks-web-core/utils/components-registry'
import { recoveryCondition, validCondition, validateAlarmConditions } from '../../conditions'
import { formatRelieveText, formatTriggerText, propertyIdOf, validateNotificationMessage, hasNotificationRecipients } from '../../utils'
import { removeNotificationRecipient, notificationRecipientGroups, recipientGroupKey, notificationIsConfigured, withNotificationRecipientGroups, groupHasRecipients } from '../../notificationRecipients'
import type { AlarmLevelOption, DeviceAlarmFormModel, DeviceAlarmNotifyMethod, DeviceAlarmTargetOption, ThingModelProperty, DeviceAlarmRecipientSelection } from '../../types'

export type EditorPanel = 'level' | 'target' | 'trigger' | 'notification'
export interface EditorTargetDetails {
  valid: boolean
  summary: string
  output: string
  outputLabelKey: string
  targetDescription?: string
  triggerDescription?: string
}
type ConfigState = 'complete' | 'pending' | 'off'
interface EditorProps {
  open: boolean
  saving: boolean
  model: DeviceAlarmFormModel
  levelOptions: AlarmLevelOption[]
  propertyOptions: ThingModelProperty[]
  notifyMethods?: DeviceAlarmNotifyMethod[]
  productOption?: DeviceAlarmTargetOption
  deviceOption?: DeviceAlarmTargetOption
  targetDetails?: EditorTargetDetails
  notificationPreview?: string
}

const editorPanels = [
  { key: 'level', icon: 'NotificationOutlined', labelKey: 'DeviceAlarm.editor.level', titleKey: 'DeviceAlarm.editor.levelTitle', descriptionKey: 'DeviceAlarm.editor.levelDescription' },
  { key: 'target', icon: 'AppstoreOutlined', labelKey: 'DeviceAlarm.editor.target', titleKey: 'DeviceAlarm.editor.targetTitle', descriptionKey: 'DeviceAlarm.editor.targetDescription' },
  { key: 'trigger', icon: 'ThunderboltOutlined', labelKey: 'DeviceAlarm.editor.trigger', titleKey: 'DeviceAlarm.editor.trigger', descriptionKey: 'DeviceAlarm.editor.triggerDescription' },
  { key: 'notification', icon: 'BellOutlined', labelKey: 'DeviceAlarm.editor.notification', titleKey: 'DeviceAlarm.editor.notificationTitle', descriptionKey: 'DeviceAlarm.editor.notificationDescription' },
] as const

/** 弹窗内的导航、配置状态与预览共用同一草稿；只派生展示，不改变保存校验或请求资源。 */
export function useDeviceAlarmEditor(props: EditorProps, t: (key: string) => string) {
  // 导航与预览共用表单扩展的隐藏规则，避免仍能进入被隐藏的配置。
  const actions = componentsRegistry.getRegistry('device/alarm:alarm-editor')
  const panels = editorPanels.filter(panel => !actions.some(item => item.mode === 'hide' && item.target === panel.key))
  const activePanel = ref<EditorPanel>('level')
  const notificationChannel = ref<string>()
  watch(() => props.open, (open) => {
    if (open) { activePanel.value = 'level'; notificationChannel.value = undefined }
  })
  const activePanelMeta = computed(() => panels.find(panel => panel.key === activePanel.value) ?? editorPanels[0])
  const selectedProperty = computed(() => props.propertyOptions.find(property => propertyIdOf(property) === props.model.property)
    ?? { valueType: { type: typeof props.model.value === 'string' ? 'string' : typeof props.model.value === 'boolean' ? 'boolean' : 'double' } })
  const empty = computed(() => t('DeviceAlarm.editor.notSelected'))
  const pending = computed(() => t('DeviceAlarm.editor.pending'))
  const level = computed(() => props.levelOptions.find(option => option.value === props.model.level))
  const targetReady = computed(() => props.targetDetails?.valid ?? Boolean(props.model.targetId && props.model.property))
  const triggerReady = computed(() => Boolean(props.targetDetails?.valid !== false && props.model.property && validCondition(props.model, selectedProperty.value)))
  const relieveReady = computed(() => triggerReady.value
    && validCondition(recoveryCondition(props.model), selectedProperty.value)
    && !validateAlarmConditions(props.model, selectedProperty.value))

  // 与保存入口保持相同的通道、接收人与自定义消息完整性口径；关闭通知不算缺少必填项。
  const notificationReady = computed(() => {
    const notification = props.model.notification
    return props.notificationPreview !== undefined || Boolean(notificationIsConfigured(notification)
      && hasNotificationRecipients(notification)
      && (props.model.source !== 'device' || !validateNotificationMessage(notification)))
  })
  const panelStates = computed<Record<EditorPanel, ConfigState>>(() => ({
    level: level.value ? 'complete' : 'pending',
    target: targetReady.value ? 'complete' : 'pending',
    trigger: triggerReady.value && (!props.model.autoRelieve || relieveReady.value) ? 'complete' : 'pending',
    notification: !props.model.notification.enabled ? 'off' : notificationReady.value ? 'complete' : 'pending',
  }))

  // 值未完整时不拼接带占位符的条件，避免把尚未配置的草稿误读为生效规则。
  const previewText = computed(() => triggerReady.value
    ? formatTriggerText(props.model, selectedProperty.value, t) : pending.value)
  const relievePreviewText = computed(() => relieveReady.value
    ? formatRelieveText(props.model, selectedProperty.value, t) : pending.value)
  const targetSummary = computed(() => props.targetDetails?.summary ?? [
    props.model.productName || props.productOption?.label || empty.value,
    props.model.source === 'device'
      ? props.model.targetName || props.deviceOption?.label || empty.value
      : t('DeviceAlarm.deviceRange.all'),
  ].join(' / '))
  const propertySummary = computed(() => props.targetDetails?.output ?? (props.model.propertyName || props.model.property || empty.value))
  const notificationSummary = computed(() => props.notificationPreview ?? t(!props.model.notification.enabled
    ? 'DeviceAlarm.editor.off'
    : notificationReady.value ? 'DeviceAlarm.notification.configured' : 'DeviceAlarm.editor.pending'))

  const summaryItems = computed(() => [
    { key: 'level', panel: 'level' as const, labelKey: 'DeviceAlarm.editor.level', value: level.value?.label || empty.value, state: panelStates.value.level },
    { key: 'target', panel: 'target' as const, labelKey: 'DeviceAlarm.editor.target', value: targetSummary.value,
      state: props.targetDetails ? panelStates.value.target : props.model.targetId ? 'complete' : 'pending' },
    { key: 'property', panel: 'target' as const, labelKey: props.targetDetails?.outputLabelKey ?? 'DeviceAlarm.form.property', value: propertySummary.value,
      state: props.targetDetails ? panelStates.value.target : props.model.property ? 'complete' : 'pending' },
    { key: 'trigger', panel: 'trigger' as const, labelKey: 'DeviceAlarm.column.trigger', value: previewText.value,
      state: triggerReady.value ? 'complete' : 'pending' },
    { key: 'relieve', panel: 'trigger' as const, labelKey: 'DeviceAlarm.editor.relieve',
      value: props.model.autoRelieve ? relievePreviewText.value : t('DeviceAlarm.editor.off'),
      state: !props.model.autoRelieve ? 'off' : relieveReady.value ? 'complete' : 'pending' },
    { key: 'notification', panel: 'notification' as const, labelKey: 'DeviceAlarm.editor.notification',
      value: notificationSummary.value, state: panelStates.value.notification },
  ].filter(item => panels.some(panel => panel.key === item.panel)))

  function selectPanel(panel: EditorPanel) {
    if (!props.saving && panels.some(item => item.key === panel)) activePanel.value = panel
  }

  function editNotificationChannel(id: string) {
    if (props.saving) return
    notificationChannel.value = id
    selectPanel('notification')
  }
  function removeNotificationSelection(selection: DeviceAlarmRecipientSelection) {
    if (props.saving) return
    const removed = removeNotificationRecipient(props.model.notification, selection, props.notifyMethods)
    const next = withNotificationRecipientGroups(removed, notificationRecipientGroups(removed, props.notifyMethods)
      .filter(group => recipientGroupKey(group) !== selection.channelId || groupHasRecipients(group)))
    next.enabled = Boolean(next.channelRecipients?.length || next.fixedReceiverChannels?.length)
    props.model.notification = next
    if (!notificationRecipientGroups(props.model.notification).some(group => recipientGroupKey(group) === notificationChannel.value)
      && !props.model.notification.fixedReceiverChannels?.some(channel => channel.channelId === notificationChannel.value)) notificationChannel.value = undefined
  }
  return { notificationChannel, editNotificationChannel, removeNotificationSelection, panels, activePanel, activePanelMeta, panelStates, selectedProperty, previewText, relievePreviewText, summaryItems, selectPanel }
}
