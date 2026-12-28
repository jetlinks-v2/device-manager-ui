import type ModbusMapping from './ModbusMapping.vue'
import type ScriptTransparentCodec from './ScriptTransparentCodec.vue'
import type { DeviceScriptCodecConfiguration } from './useDeviceScriptCodec'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '../../../../../store/instance'
import { deviceCode, getTransparentCodecSupports } from '../../../../../api/instance'
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { loadDeviceCodecTypes, selectDeviceCodecType, type DeviceRuleType } from '../../../components/deviceCodecTypes'
import { useDeviceRequestSession } from '../../../list/hooks/useDeviceRequestSession'

interface CodecResponse<T> {
  status?: number
  success?: boolean
  result?: T
  message?: string
}

/** 配置读取绑定设备和产品快照，旧加载、刷新和缓存页响应不能覆盖当前编辑器。 */
export function useDeviceParsingPage() {
  const instanceStore = useInstanceStore()
  const { t } = useI18n()
  const request = useDeviceRequestSession(() => t('AgentMapping.loadFailed'))
  const modbusMappingRef = ref<InstanceType<typeof ModbusMapping> | null>(null)
  const scriptCodecRef = ref<InstanceType<typeof ScriptTransparentCodec> | null>(null)
  const parsingReloading = ref(false)
  const initialized = ref(false)
  const parsingInitializing = computed(() => !initialized.value && request.loading.value)
  const ruleType = ref<DeviceRuleType>()
  const codecState = ref<DeviceScriptCodecConfiguration | null>(null)
  const availableTypes = ref<DeviceRuleType[]>([])
  const descriptions = computed(() => ({
    javascript: t('ModbusMapping.ui.javascriptDescription'),
    modbus: t('ModbusMapping.ui.modbusDescription'),
  }))
  const labels = computed(() => ({
    javascript: t('ModbusMapping.ui.javascriptLabel'),
    modbus: t('ModbusMapping.ui.modbusLabel'),
  }))
  const parsingCodecMenuItems = computed(() =>
    availableTypes.value.map(ruleKey => ({ ruleKey, label: labels.value[ruleKey] })),
  )
  const currentTypeLabel = computed(() => ruleType.value ? labels.value[ruleType.value] : codecState.value?.provider)
  const currentTypeDesc = computed(() => ruleType.value ? descriptions.value[ruleType.value] : '')
  let active = true

  async function readCode(productId: string, deviceId: string) {
    const response: CodecResponse<DeviceScriptCodecConfiguration | null> = await deviceCode(productId, deviceId)
    if (response.status !== 200 || response.success === false)
      throw new Error(response.message || `HTTP ${response.status || 500}`)
    return response.result || null
  }
  async function getDeviceCode() {
    const { productId, id } = instanceStore.current
    if (!productId || !id) {
      request.invalidate()
      codecState.value = null
      return
    }
    await request.run(
      () => readCode(productId, id),
      (codec) => {
        codecState.value = codec
        ruleType.value = selectDeviceCodecType(codec?.provider, availableTypes.value)
      },
    )
  }
  async function loadParsingConfig() {
    const { productId, id } = instanceStore.current
    initialized.value = false
    availableTypes.value = []
    ruleType.value = undefined
    if (!productId || !id) {
      request.invalidate()
      codecState.value = null
      return
    }
    await request.run(
      async (signal) => {
        const supports = await loadDeviceCodecTypes(getTransparentCodecSupports).catch(() => {
          throw new Error(t('Product.codec.loadFailed'))
        })
        signal.throwIfAborted()
        const codec = await readCode(productId, id)
        return { supports, codec }
      },
      ({ supports, codec }) => {
        availableTypes.value = supports
        codecState.value = codec
        ruleType.value = selectDeviceCodecType(codec?.provider, supports)
        initialized.value = true
      },
    )
  }
  async function onTopReload() {
    if (parsingReloading.value || scriptCodecRef.value?.savingConfig || modbusMappingRef.value?.saving) return
    const deviceId = instanceStore.current.id
    parsingReloading.value = true
    try {
      await loadParsingConfig()
    } finally {
      if (instanceStore.current.id === deviceId) parsingReloading.value = false
    }
  }
  function onModbusSave() {
    if (ruleType.value === 'modbus') void modbusMappingRef.value?.saveConfig()
  }
  function onScriptSave() {
    if (ruleType.value === 'javascript') void scriptCodecRef.value?.saveCodec()
  }
  function onRuleTypeMenuClick(info: { key: string | number }) {
    const next = availableTypes.value.find(type => type === info.key)
    if (next && !parsingReloading.value && !scriptCodecRef.value?.savingConfig) ruleType.value = next
  }
  watch(
    [() => instanceStore.current.id, () => instanceStore.current.productId],
    () => {
      request.invalidate()
      request.error.value = ''
      codecState.value = null
      parsingReloading.value = false
      void loadParsingConfig()
    },
    { immediate: true, flush: 'sync' },
  )
  onDeactivated(() => {
    active = false
  })
  onActivated(() => {
    if (!active) {
      active = true
      void loadParsingConfig()
    }
  })
  return {
    instanceStore,
    t,
    modbusMappingRef,
    scriptCodecRef,
    parsingReloading,
    parsingInitializing,
    onTopReload,
    onModbusSave,
    onScriptSave,
    ruleType,
    codecState,
    parsingCodecMenuItems,
    currentTypeLabel,
    currentTypeDesc,
    onRuleTypeMenuClick,
    getDeviceCode,
    error: request.error,
    retry: loadParsingConfig,
  }
}
