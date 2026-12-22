import { useIotTodoRuleAdjustments } from './useIotTodoRuleAdjustments'
import type { ExtractPropTypes } from 'vue'
import { computed, ref, watch, type PropType } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { buildIotDeviceDiagnosisPath } from '../hooks/useIotDeviceRouting'
import { iotDeviceService } from '../services/iotDevice.service'
import type { IotDevice, IotDeviceTodo } from '../types'

export const IotTodoHandlerDrawerProps = {
  open: {
    type: Boolean,
    required: true,
  },
  todo: {
    type: Object as PropType<IotDeviceTodo | null>,
    default: null,
  },
  allDevices: {
    type: Array as PropType<IotDevice[]>,
    required: true,
  },
  projectId: {
    type: String,
    required: true,
  },
  busy: {
    type: Boolean,
    default: false,
  },
} as const
export type IotTodoHandlerDrawerProps = ExtractPropTypes<typeof IotTodoHandlerDrawerProps>
export type IotTodoHandlerDrawerEvents = {
  (e: 'update:open', value: boolean): void
  (e: 'complete' | 'snooze', todoId: string, action?: string): void
}

/** 管理TodoHandlerDrawer的响应式展示状态与交互。 */
export function useIotTodoHandlerDrawer(props: Readonly<IotTodoHandlerDrawerProps>, emit: IotTodoHandlerDrawerEvents) {
  const router = useRouter()
  const { t: $t } = useI18n()
  const iconName = computed(() => {
    switch (props.todo?.actionKind) {
      case 'verify-alarm':
        return 'AlertOutlined'
      case 'adjust-rule':
        return 'ControlOutlined'
      case 'view-grouping':
        return 'FolderOpenOutlined'
      case 'create-ticket':
        return 'ToolOutlined'
      case 'diagnose':
      default:
        return 'MedicineBoxOutlined'
    }
  })
  const subTitle = computed(() => {
    if (!props.todo) return ''
    return $t('IotDeviceDetail.todoHandler.subtitle', {
      count: props.todo.deviceIds.length,
      owner: props.todo.ownerLabel,
    })
  })
  const selectedActionKey = ref('')
  const actionSelectOptions = computed(() => {
    if (!props.todo) return []
    const options = [{ label: $t('IotDeviceDetail.todoHandler.action.snooze'), value: 'snooze' }]
    if (props.todo.actionKind === 'diagnose')
      options.push({ label: $t('IotDeviceDetail.todoHandler.action.notifyOwner'), value: 'notify' })
    if (props.todo.actionKind === 'verify-alarm')
      options.push({ label: $t('IotDeviceDetail.todoHandler.action.dispatched'), value: 'dispatch' })
    if (props.todo.actionKind === 'adjust-rule')
      options.push({ label: $t('IotDeviceDetail.todoHandler.action.observe'), value: 'observe' })
    options.push({ label: primaryActionLabel.value, value: 'primary' })
    return options
  })
  const targetModule = computed(() => {
    if (!props.todo) return null
    const firstDeviceId = props.todo.deviceIds[0]
    switch (props.todo.actionKind) {
      case 'verify-alarm':
        return { label: $t('IotDeviceDetail.todoHandler.openAlarm'), path: '/alarm' }
      case 'adjust-rule':
        return {
          label: $t('IotDeviceDetail.todoHandler.openRuleConfig'),
          path: '/alarm/rule-assistant?from=iot-workbench',
        }
      case 'view-grouping':
        return {
          label: $t('IotDeviceDetail.todoHandler.openDeviceGroups'),
          path: `/iot/groups?projectId=${props.projectId}`,
        }
      case 'diagnose':
      default:
        return firstDeviceId
          ? {
              label: $t('IotDeviceDetail.todoHandler.openDiagnosis'),
              path: buildIotDeviceDiagnosisPath(props.projectId, firstDeviceId),
            }
          : null
    }
  })
  const primaryActionLabel = computed(() => {
    switch (props.todo?.actionKind) {
      case 'verify-alarm':
        return $t('IotDeviceDetail.todoHandler.action.confirmedNormal')
      /* adjust-rule 主按钮应用的是 *用户当前编辑的值*，不是 hardcode 建议值。
         系统建议只是 advice；用户在 drawer 里有完整的调整权利。 */
      case 'adjust-rule':
        return $t('IotDeviceDetail.todoHandler.action.applyAdjustments')
      case 'view-grouping':
        return $t('IotDeviceDetail.todoHandler.action.acceptGrouping')
      case 'diagnose':
      default:
        return $t('IotDeviceDetail.todoHandler.action.markHandled')
    }
  })
  const primaryActionIcon = computed(() => {
    switch (props.todo?.actionKind) {
      case 'verify-alarm':
        return 'SafetyCertificateOutlined'
      case 'adjust-rule':
        return 'CheckCircleOutlined'
      case 'view-grouping':
        return 'CheckCircleOutlined'
      case 'diagnose':
      default:
        return 'CheckCircleOutlined'
    }
  })
  const relatedDevices = computed<IotDevice[]>(() => {
    if (!props.todo) return []
    const ids = new Set(props.todo.deviceIds)
    return props.allDevices.filter((d) => ids.has(d.id))
  })
  const { ruleAdjustments, ruleForms, applySuggestionToForm, resetForm, isFormDirty } = useIotTodoRuleAdjustments(
    relatedDevices,
    () => props.todo?.actionKind,
  )
  const relatedAlarms = computed(() => {
    /* 告警事件聚合：从关联设备的 alarms 数组扁平化取出 */
    return relatedDevices.value.flatMap((d) => d.alarms.map((a) => ({ ...a, deviceName: d.name })))
  })
  watch(
    () => props.todo?.id,
    () => {
      selectedActionKey.value = ''
    },
    { immediate: true },
  )
  function displayUnit(unit: string) {
    return unit === '分钟' ? $t('IotSceneLinkage.unit.minutes') : unit
  }
  function alarmLevelLabel(level: IotDevice['alarms'][number]['payload']['level']) {
    if (level === '紧急') return $t('IotDeviceDetail.common.level.critical')
    if (level === '重要') return $t('IotDeviceDetail.common.level.major')
    return $t('IotDeviceDetail.common.level.info')
  }
  function onSnooze() {
    if (!props.todo) return
    emit('snooze', props.todo.id, $t('IotDeviceDetail.todoHandler.record.snoozed'))
    emit('update:open', false)
  }
  function onComplete(action = $t('DeviceAlarm.record.handled')) {
    if (!props.todo) return
    emit('complete', props.todo.id, action)
    emit('update:open', false)
  }
  async function onNotifyOwner() {
    if (!props.todo) return
    const firstDeviceId = props.todo.deviceIds[0]
    if (firstDeviceId) {
      await iotDeviceService.notifyOwner(props.projectId, firstDeviceId)
    }
    onComplete($t('IotDeviceDetail.todoHandler.action.notifyOwner'))
  }
  function onMarkDispatched() {
    onComplete($t('IotDeviceDetail.todoHandler.action.dispatched'))
  }
  function onObserve() {
    onComplete($t('IotDeviceDetail.todoHandler.action.observe'))
  }
  function onPrimaryAction() {
    if (!props.todo) return
    const action = (() => {
      switch (props.todo.actionKind) {
        case 'verify-alarm':
          return $t('IotDeviceDetail.todoHandler.record.confirmedNormal')
        case 'adjust-rule':
          return $t('IotDeviceDetail.todoHandler.record.adjustmentsApplied')
        case 'view-grouping':
          return $t('IotDeviceDetail.todoHandler.record.groupingAccepted')
        case 'diagnose':
        default:
          return $t('DeviceAlarm.record.handled')
      }
    })()
    onComplete(action)
  }
  async function onActionMenuSelect({ key }: { key: string }) {
    switch (key) {
      case 'snooze':
        onSnooze()
        return
      case 'notify':
        await onNotifyOwner()
        return
      case 'dispatch':
        onMarkDispatched()
        return
      case 'observe':
        onObserve()
        return
      case 'primary':
      default:
        onPrimaryAction()
    }
  }
  function onActionSelectChange(value: unknown) {
    selectedActionKey.value = String(value ?? '')
  }
  async function onExecuteSelectedAction() {
    if (!selectedActionKey.value) return
    await onActionMenuSelect({ key: selectedActionKey.value })
  }
  function onOpenModule() {
    if (!targetModule.value) return
    router.push(targetModule.value.path)
  }
  return {
    $t,
    iconName,
    subTitle,
    selectedActionKey,
    actionSelectOptions,
    targetModule,
    primaryActionIcon,
    relatedDevices,
    relatedAlarms,
    ruleAdjustments,
    ruleForms,
    applySuggestionToForm,
    resetForm,
    isFormDirty,
    displayUnit,
    alarmLevelLabel,
    onActionSelectChange,
    onExecuteSelectedAction,
    onOpenModule,
  }
}
