import type ModbusMapping from '../common/ModbusMapping.vue'
import type IotDeviceScriptTransparentCodec from './IotDeviceScriptTransparentCodec.vue'
import type { ExtractPropTypes } from 'vue'
import { computed, nextTick, type PropType, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '../../services/iotDeviceDetailReal.service'
import type { IotDevice } from '../../types'

type RuleType = 'javascript' | 'modbus'
export const IotDeviceParsingTabProps = {
  device: { type: Object as PropType<IotDevice>, required: true },
  productId: { type: String, default: undefined },
} as const
export type IotDeviceParsingTabProps = ExtractPropTypes<typeof IotDeviceParsingTabProps>

/** 管理设备ParsingTab的响应式展示状态与交互。 */
export function useIotDeviceParsingTab(props: Readonly<IotDeviceParsingTabProps>) {
  const { t: $t } = useI18n()
  const modbusMappingRef = ref<InstanceType<typeof ModbusMapping> | null>(null)
  const scriptCodecRef = ref<InstanceType<typeof IotDeviceScriptTransparentCodec> | null>(null)
  const reloading = ref(false)
  const initializing = ref(true)
  const ruleType = ref<RuleType>('javascript')
  const codecState = ref<{ provider?: string; configuration?: Record<string, unknown> } | null>(null)
  const saving = computed(() => {
    if (ruleType.value === 'modbus') return Boolean(modbusMappingRef.value?.saving)
    return Boolean(scriptCodecRef.value?.savingConfig)
  })
  const PROVIDER_UI_RULE: Record<string, RuleType> = {
    jsr223: 'javascript',
    modbus: 'modbus',
  }
  const codecSupports = ref<Array<{ id: string }>>([])
  const codecMenuItems = computed(() =>
    codecSupports.value
      .map((support) => {
        const ruleKey = PROVIDER_UI_RULE[support.id || '']
        return {
          ruleKey,
          label: typeLabel(ruleKey),
        }
      })
      .filter((item) => item.ruleKey),
  )
  const currentTypeDesc = computed(() => typeDesc(ruleType.value))
  function typeLabel(type: RuleType) {
    return type === 'modbus' ? $t('IotDeviceDetail.parsing.modbusLabel') : $t('IotDeviceDetail.parsing.javascriptLabel')
  }
  function typeDesc(type: RuleType) {
    return type === 'modbus' ? $t('IotDeviceDetail.parsing.modbusDesc') : $t('IotDeviceDetail.parsing.javascriptDesc')
  }
  function providerToRuleType(provider?: string): RuleType {
    return provider === 'modbus' ? 'modbus' : 'javascript'
  }
  function pickRuleTypeFromProvider(provider: string | undefined, supports: Array<{ id: string }>): RuleType {
    const preferred = providerToRuleType(provider)
    const allowedIds = new Set(supports.map((support) => support.id))
    const preferredProvider = preferred === 'modbus' ? 'modbus' : 'jsr223'
    if (allowedIds.has(preferredProvider)) return preferred

    const first = supports[0]?.id
    if (first && PROVIDER_UI_RULE[first]) return PROVIDER_UI_RULE[first]
    return 'javascript'
  }
  async function loadCodecSupports() {
    try {
      const res: { status?: number; result?: { id?: string }[] } =
        await iotDeviceDetailRealApi.getTransparentCodecSupports()
      const raw = res.status === 200 && Array.isArray(res.result) ? res.result : []
      const filtered = raw
        .filter((support) => support?.id && PROVIDER_UI_RULE[support.id || ''])
        .map((support) => ({ id: String(support.id) }))
      codecSupports.value = filtered.length ? filtered : [{ id: 'jsr223' }, { id: 'modbus' }]
    } catch {
      codecSupports.value = [{ id: 'jsr223' }, { id: 'modbus' }]
    }
  }
  async function loadDeviceCodec() {
    if (!props.productId || !props.device.id) {
      codecState.value = null
      ruleType.value = pickRuleTypeFromProvider(undefined, codecSupports.value)
      return
    }

    const res: { status?: number; result?: { provider?: string; configuration?: Record<string, unknown> } } =
      await iotDeviceDetailRealApi.getDeviceTransparentCodec(props.productId, props.device.id)
    if (res.status === 200) {
      codecState.value = res.result ?? null
      ruleType.value = pickRuleTypeFromProvider(res.result?.provider, codecSupports.value)
      return true
    }
    return false
  }
  async function loadParsingConfig() {
    if (!props.device.id || !props.productId) {
      codecState.value = null
      ruleType.value = 'javascript'
      initializing.value = false
      return
    }

    initializing.value = true
    try {
      await loadCodecSupports()
      await loadDeviceCodec()
    } finally {
      initializing.value = false
    }
  }
  async function reload() {
    if (reloading.value || saving.value || scriptCodecRef.value?.resettingConfig) return
    reloading.value = true
    try {
      const previousType = ruleType.value
      if (!(await loadDeviceCodec())) return
      await nextTick()
      if (ruleType.value === 'javascript') scriptCodecRef.value?.reloadCodec()
      else if (previousType === 'modbus') await modbusMappingRef.value?.loadConfig?.()
      message.success($t('deviceDetailOptimization.reloaded'))
    } finally {
      reloading.value = false
    }
  }
  function save() {
    if (reloading.value || saving.value) return
    if (ruleType.value === 'modbus') {
      modbusMappingRef.value?.saveConfig?.()
      return
    }
    scriptCodecRef.value?.saveCodec?.()
  }
  async function confirmLeave() {
    if (ruleType.value === 'javascript') return (await scriptCodecRef.value?.confirmLeave()) ?? true
    return (await modbusMappingRef.value?.confirmLeave()) ?? true
  }
  async function onRuleTypeMenuClick(info: { key: string | number }) {
    if (reloading.value || saving.value) return
    const next = String(info.key)
    if (next !== ruleType.value && (next === 'javascript' || next === 'modbus') && (await confirmLeave())) {
      ruleType.value = next
    }
  }
  watch([() => props.device.id, () => props.productId], loadParsingConfig, { immediate: true })

  return {
    confirmLeave,
    ref,
    $t,
    modbusMappingRef,
    scriptCodecRef,
    reloading,
    initializing,
    ruleType,
    codecState,
    saving,
    codecMenuItems,
    currentTypeDesc,
    loadDeviceCodec,
    reload,
    save,
    onRuleTypeMenuClick,
  }
}
