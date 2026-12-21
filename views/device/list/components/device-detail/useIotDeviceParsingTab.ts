import type { DeviceCodecSnapshot } from '@device-manager-ui/views/device/Instance/Detail/Parsing/modbus/types'
import type ModbusMapping from '@device-manager-ui/views/device/Instance/Detail/Parsing/ModbusMapping.vue'
import type IotDeviceScriptTransparentCodec from './IotDeviceScriptTransparentCodec.vue'
import type { ExtractPropTypes } from 'vue'
import { computed, getCurrentInstance, nextTick, onActivated, onDeactivated, onScopeDispose, type PropType, ref, shallowRef, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '@device-manager-ui/api/deviceDetail'
import type { IotDevice } from '../../types'

type RuleType = 'javascript' | 'modbus'
export const IotDeviceParsingTabProps = {
  device: { type: Object as PropType<IotDevice>, required: true },
  productId: { type: String, default: undefined },
} as const
export type IotDeviceParsingTabProps = ExtractPropTypes<typeof IotDeviceParsingTabProps>

/**
 * 解析页签拥有解析器选择和已读配置，编辑器各自保管未保存草稿。首次进入和切换设备先读能力，再按产品及设备读配置。
 * 重载或脚本更新只重读配置。请求和离开确认都绑定当前代次，停用或卸载后不能写入新会话或解除新锁。
 * 缓存页恢复只补未完成的初始化，避免覆盖用户留在当前编辑器的草稿。
 */
export function useIotDeviceParsingTab(props: Readonly<IotDeviceParsingTabProps>) {
  const { t: $t } = useI18n()
  const modbusMappingRef = ref<InstanceType<typeof ModbusMapping> | null>(null)
  const scriptCodecRef = ref<InstanceType<typeof IotDeviceScriptTransparentCodec> | null>(null)
  const reloading = ref(false)
  const initializing = ref(true)
  const failed = ref(false)
  let active = true
  let generation = 0
  const ruleType = ref<RuleType>('javascript')
  const codecState = ref<DeviceCodecSnapshot['codec']>(null)
  const initialDeviceCodec = shallowRef<DeviceCodecSnapshot>()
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
      if (filtered.length) return filtered
    } catch {
      // 旧服务可能未暴露能力列表，沿用两种内置解析器。
    }
    return [{ id: 'jsr223' }, { id: 'modbus' }]
  }

  async function loadDeviceCodec(mode: 'initial' | 'reload' | 'updated' = 'updated') {
    if (!active) return false
    const request = ++generation
    const deviceId = props.device.id
    const productId = props.productId
    const previousType = ruleType.value
    const current = () => active && request === generation && props.device.id === deviceId && props.productId === productId
    initializing.value = mode === 'initial'
    reloading.value = mode === 'reload'
    failed.value = false
    try {
      if (mode === 'initial') {
        codecState.value = null
        initialDeviceCodec.value = undefined
        ruleType.value = 'javascript'
        if (productId && deviceId) {
          const supports = await loadCodecSupports()
          if (!current()) return false
          codecSupports.value = supports
        }
      }
      if (!productId || !deviceId) return false
      const res: { status?: number; result?: DeviceCodecSnapshot['codec'] } =
        await iotDeviceDetailRealApi.getDeviceTransparentCodec(productId, deviceId)
      if (!current()) return false
      if (res.status !== 200) throw new Error('Failed to load device codec')
      codecState.value = res.result ?? null
      ruleType.value = pickRuleTypeFromProvider(res.result?.provider, codecSupports.value)
      // 选择解析器和填充点位共享本次读取，避免同一 GET 的两次响应覆盖彼此。
      initialDeviceCodec.value = ruleType.value === 'modbus'
        ? { productId, thingId: deviceId, codec: res.result ?? null }
        : undefined
      if (mode === 'reload') {
        await nextTick()
        if (!current()) return false
        // 切入 Modbus 时新实例会自行加载，只有复用原实例才需要主动重载。
        if (ruleType.value === 'javascript') scriptCodecRef.value?.reloadCodec()
        else if (previousType === 'modbus') await modbusMappingRef.value?.loadConfig(initialDeviceCodec.value)
        if (!current() || modbusMappingRef.value?.failed) return false
        message.success($t('deviceDetailOptimization.reloaded'))
      }
      return true
    } catch {
      if (current()) {
        if (mode === 'initial') failed.value = true
        else message.error($t('Product.codec.loadFailed'))
      }
      return false
    } finally {
      if (current()) {
        initializing.value = false
        reloading.value = false
      }
    }
  }

  function reload() {
    if (initializing.value || reloading.value || saving.value || scriptCodecRef.value?.resettingConfig) return
    return loadDeviceCodec(failed.value ? 'initial' : 'reload')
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
    const request = generation
    const editor = ruleType.value === 'javascript' ? scriptCodecRef.value : modbusMappingRef.value
    const accepted = await editor?.confirmLeave()
    return active && request === generation && (accepted ?? true)
  }
  async function onRuleTypeMenuClick(info: { key: string | number }) {
    if (reloading.value || saving.value) return
    const next = String(info.key)
    if (next !== ruleType.value && (next === 'javascript' || next === 'modbus') && (await confirmLeave())) {
      generation++
      // 另一编辑器可能已保存，手动切回后不能再使用首次进入时的映射。
      initialDeviceCodec.value = undefined
      ruleType.value = next
    }
  }

  watch([() => props.device.id, () => props.productId], () => {
    if (active) void loadDeviceCodec('initial')
    else initializing.value = true
  }, { immediate: true })

  function suspend() {
    active = false
    generation++
    reloading.value = false
  }
  if (getCurrentInstance()) {
    onDeactivated(suspend)
    onActivated(() => {
      if (active) return
      active = true
      if (initializing.value) void loadDeviceCodec('initial')
    })
  }
  onScopeDispose(suspend)

  return {
    confirmLeave,
    failed,
    $t,
    modbusMappingRef,
    scriptCodecRef,
    reloading,
    initializing,
    ruleType,
    codecState,
    initialDeviceCodec,
    saving,
    codecMenuItems,
    currentTypeDesc,
    loadDeviceCodec,
    reload,
    save,
    onRuleTypeMenuClick,
  }
}
