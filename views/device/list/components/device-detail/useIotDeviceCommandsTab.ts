import type { ExtractPropTypes, SetupContext } from 'vue'
import { computed, ref, watch } from 'vue'
import type { PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { getIotDeviceCommandCategoryMeta, getIotDeviceCommandStatusMeta } from '../../hooks/useIotDeviceCommandMeta'
import type {
  IotDevice,
  IotDeviceCommandCategory,
  IotDeviceCommandDefinition,
  IotDeviceCommandExecution,
  IotDeviceCommandParamType,
} from '../../types'

type CategoryFilter = 'all' | IotDeviceCommandCategory
export const IotDeviceCommandsTabProps = {
  device: {
    type: Object as PropType<IotDevice>,
    required: true,
  },
  commands: {
    type: Array as PropType<IotDeviceCommandDefinition[]>,
    default: () => [],
  },
  result: {
    type: Object as PropType<IotDeviceCommandExecution | null>,
    default: null,
  },
  busy: {
    type: Boolean,
    default: false,
  },
} as const
export type IotDeviceCommandsTabProps = ExtractPropTypes<typeof IotDeviceCommandsTabProps>
export type IotDeviceCommandsTabEvents = {
  execute: [commandId: string, params: Record<string, unknown>]
}

/** 管理设备CommandsTab的响应式展示状态与交互。 */
export function useIotDeviceCommandsTab(
  props: Readonly<IotDeviceCommandsTabProps>,
  emit: SetupContext<IotDeviceCommandsTabEvents>['emit'],
) {
  const { t: $t } = useI18n()
  const keyword = ref('')
  const activeCategory = ref<CategoryFilter>('all')
  const selectedCommandId = ref('')
  const commandParams = ref<Record<string, unknown>>({})
  const inputMode = ref<'form' | 'json'>('form')
  const commandJson = ref('{}')
  const executeError = ref('')
  const selectedCommand = computed(
    () => props.commands.find((item) => item.id === selectedCommandId.value) ?? props.commands[0],
  )
  const categoryOptions = computed(() => {
    const categories: CategoryFilter[] = ['all', 'control', 'security', 'query', 'maintenance']
    return categories.map((key) => ({
      key,
      label: key === 'all' ? $t('IotDeviceDetail.common.all') : categoryMeta(key).label,
      count: key === 'all' ? props.commands.length : props.commands.filter((item) => item.category === key).length,
    }))
  })
  const filteredCommands = computed(() => {
    const value = keyword.value.trim().toLowerCase()
    return props.commands.filter((command) => {
      const matchesCategory = activeCategory.value === 'all' || command.category === activeCategory.value
      const matchesKeyword =
        !value || [command.name, command.identifier, command.description].join(' ').toLowerCase().includes(value)
      return matchesCategory && matchesKeyword
    })
  })
  const canExecute = computed(() => {
    if (!selectedCommand.value) return false
    if (props.busy) return false
    return true
  })
  watch(
    () => props.commands,
    (commands) => {
      if (!commands.length) {
        selectedCommandId.value = ''
        commandParams.value = {}
        return
      }
      if (!commands.some((item) => item.id === selectedCommandId.value)) {
        selectedCommandId.value = commands[0].id
      }
    },
    { immediate: true },
  )
  watch(selectedCommand, () => {
    resetParams()
    inputMode.value = 'form'
    executeError.value = ''
  })
  function categoryMeta(value: IotDeviceCommandCategory | CategoryFilter) {
    return getIotDeviceCommandCategoryMeta(value)
  }
  function statusMeta(value: IotDeviceCommandExecution['status']) {
    return getIotDeviceCommandStatusMeta(value)
  }
  function selectCommand(commandId: string) {
    selectedCommandId.value = commandId
  }
  function setParamValue(key: string, value: unknown) {
    commandParams.value = {
      ...commandParams.value,
      [key]: value,
    }
    syncCommandJsonFromParams()
    executeError.value = ''
  }
  function selectParamValue(key: string): string | number | undefined {
    const value = commandParams.value[key]
    return typeof value === 'string' || typeof value === 'number' ? value : undefined
  }
  function textParamValue(key: string): string | number | undefined {
    const value = commandParams.value[key]
    return typeof value === 'boolean'
      ? String(value)
      : typeof value === 'string' || typeof value === 'number'
        ? value
        : undefined
  }
  function jsonParamValue(key: string): string {
    const value = commandParams.value[key]
    if (typeof value === 'string') return value
    try {
      return JSON.stringify(value ?? '', null, 2)
    } catch {
      return String(value ?? '')
    }
  }
  function resetParams() {
    const command = selectedCommand.value
    if (!command) {
      commandParams.value = {}
      return
    }
    commandParams.value = Object.fromEntries(
      command.inputParams.map((param) => [param.key, param.defaultValue ?? defaultValueForParam(param)]),
    )
    syncCommandJsonFromParams()
  }
  function defaultValueForParam(param: IotDeviceCommandDefinition['inputParams'][number]) {
    if (param.type === 'number') return 0
    if (param.type === 'boolean') return param.options?.[1]?.value ?? false
    if (param.type === 'enum') return param.options?.[0]?.value ?? ''
    if (param.type === 'array') return []
    if (param.type === 'object') return {}
    return ''
  }
  function syncCommandJsonFromParams() {
    const payload = buildParamsFromForm(false)
    commandJson.value = JSON.stringify(payload, null, 2)
  }
  function buildParamsFromForm(includeEmpty: boolean) {
    const payload: Record<string, unknown> = {}
    for (const param of selectedCommand.value?.inputParams ?? []) {
      const raw = commandParams.value[param.key]
      if (!includeEmpty && (raw === undefined || raw === null || raw === '')) continue
      if ((param.type === 'object' || param.type === 'array') && typeof raw === 'string') {
        if (!raw.trim()) continue
        payload[param.key] = JSON.parse(raw)
      } else {
        payload[param.key] = raw
      }
    }
    return payload
  }
  function paramTypeLabel(type: IotDeviceCommandParamType) {
    const map: Record<IotDeviceCommandParamType, string> = {
      string: $t('IotDeviceDetail.commands.paramTypeText.string'),
      number: $t('IotDeviceDetail.commands.paramTypeText.number'),
      boolean: $t('IotDeviceDetail.commands.paramTypeText.boolean'),
      enum: $t('IotDeviceDetail.commands.paramTypeText.enum'),
      datetime: $t('IotDeviceDetail.commands.paramTypeText.datetime'),
      object: $t('IotDeviceDetail.commands.paramTypeText.object'),
      array: $t('IotDeviceDetail.commands.paramTypeText.array'),
    }
    return map[type]
  }
  function executeSelectedCommand() {
    const command = selectedCommand.value
    if (!command || !canExecute.value) return
    let payload: Record<string, unknown>
    try {
      payload = inputMode.value === 'json' ? JSON.parse(commandJson.value.trim() || '{}') : buildParamsFromForm(false)
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        throw new Error('invalid')
      }
    } catch {
      executeError.value =
        inputMode.value === 'json'
          ? $t('IotDeviceDetail.commands.validation.jsonObject')
          : $t('IotDeviceDetail.commands.validation.objectOrArrayJson')
      return
    }

    if (inputMode.value === 'form') {
      const missing = command.inputParams.filter((param) => {
        if (!param.required) return false
        const value = payload[param.key]
        return value === undefined || value === null || value === ''
      })
      if (missing.length) {
        executeError.value = $t('IotDeviceDetail.commands.validation.requiredParams', {
          names: missing.map((param) => param.name).join('、'),
        })
        return
      }
    }
    emit('execute', command.id, payload)
  }
  return {
    $t,
    keyword,
    selectedCommandId,
    commandParams,
    inputMode,
    commandJson,
    executeError,
    selectedCommand,
    filteredCommands,
    canExecute,
    categoryMeta,
    statusMeta,
    selectCommand,
    setParamValue,
    selectParamValue,
    textParamValue,
    jsonParamValue,
    resetParams,
    paramTypeLabel,
    executeSelectedCommand,
  }
}
