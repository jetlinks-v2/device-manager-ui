import type ModbusMapping from './ModbusMapping.vue'
import type ScriptTransparentCodec from './ScriptTransparentCodec.vue'
import type { DeviceScriptCodecConfiguration } from './useDeviceScriptCodec'
import { useI18n } from 'vue-i18n'
import { useInstanceStore } from '../../../../../store/instance'
import { deviceCode, getTransparentCodecSupports } from '../../../../../api/instance'
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useDeviceRequestSession } from '../../../list/hooks/useDeviceRequestSession'

interface CodecResponse<T> {
  status?: number
  success?: boolean
  result?: T
  message?: string
}
const PROVIDER_UI_RULE: Record<string, 'javascript' | 'modbus'> = { jsr223: 'javascript', modbus: 'modbus' }
const DEFAULT_SUPPORTS = [{ id: 'jsr223' }, { id: 'modbus' }]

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
  const ruleType = ref<'javascript' | 'modbus'>('javascript')
  const codecState = ref<DeviceScriptCodecConfiguration | null>(null)
  const parsingCodecSupports = ref<{ id: string }[]>([])
  const descriptions = computed(() => ({
    javascript: t('ModbusMapping.ui.javascriptDescription'),
    modbus: t('ModbusMapping.ui.modbusDescription'),
  }))
  const labels = computed(() => ({
    javascript: t('ModbusMapping.ui.javascriptLabel'),
    modbus: t('ModbusMapping.ui.modbusLabel'),
  }))
  const parsingCodecMenuItems = computed(() =>
    parsingCodecSupports.value.map((support) => {
      const ruleKey = PROVIDER_UI_RULE[support.id]!
      return { ruleKey, label: labels.value[ruleKey] }
    }),
  )
  const currentTypeLabel = computed(() => labels.value[ruleType.value])
  const currentTypeDesc = computed(() => descriptions.value[ruleType.value])
  let active = true

  function pickRuleType(provider: string | undefined, supports: { id: string }[]): 'javascript' | 'modbus' {
    const preferred = provider === 'modbus' ? 'modbus' : 'jsr223'
    return (
      PROVIDER_UI_RULE[supports.find((support) => support.id === preferred)?.id || supports[0]?.id || 'jsr223'] ||
      'javascript'
    )
  }
  async function readSupports(): Promise<{ id: string }[]> {
    try {
      const response: CodecResponse<{ id?: string }[]> = await getTransparentCodecSupports()
      const supports =
        response.status === 200
          ? (response.result || [])
              .filter((support) => support.id && PROVIDER_UI_RULE[support.id])
              .map((support) => ({ id: support.id! }))
          : []
      return supports.length ? supports : DEFAULT_SUPPORTS
    } catch {
      return DEFAULT_SUPPORTS
    }
  }
  async function readCode(productId: string, deviceId: string) {
    const response: CodecResponse<DeviceScriptCodecConfiguration | null> = await deviceCode(productId, deviceId)
    if (response.status !== 200 && !response.success)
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
        ruleType.value = pickRuleType(codec?.provider, parsingCodecSupports.value)
      },
    )
  }
  async function loadParsingConfig() {
    const { productId, id } = instanceStore.current
    initialized.value = false
    if (!productId || !id) {
      request.invalidate()
      codecState.value = null
      ruleType.value = 'javascript'
      return
    }
    await request.run(
      async (signal) => {
        const supports = await readSupports()
        signal.throwIfAborted()
        const codec = await readCode(productId, id)
        return { supports, codec }
      },
      ({ supports, codec }) => {
        parsingCodecSupports.value = supports
        codecState.value = codec
        ruleType.value = pickRuleType(codec?.provider, supports)
        initialized.value = true
      },
    )
  }
  async function onTopReload() {
    if (parsingReloading.value) return
    const deviceId = instanceStore.current.id
    parsingReloading.value = true
    try {
      if (ruleType.value === 'modbus') await modbusMappingRef.value?.loadConfig()
      else await getDeviceCode()
    } finally {
      if (instanceStore.current.id === deviceId) parsingReloading.value = false
    }
  }
  function onModbusSave() {
    void modbusMappingRef.value?.saveConfig()
  }
  function onScriptSave() {
    void scriptCodecRef.value?.saveCodec()
  }
  function onRuleTypeMenuClick(info: { key: string | number }) {
    const key = String(info.key)
    if (key === 'javascript' || key === 'modbus') ruleType.value = key
  }
  watch(
    () => [instanceStore.current.id, instanceStore.current.productId],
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
