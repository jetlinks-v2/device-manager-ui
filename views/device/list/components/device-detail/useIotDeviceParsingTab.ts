import type { DeviceCodecSnapshot } from '@device-manager-ui/views/device/Instance/Detail/Parsing/modbus/types'
import type ModbusMapping from '@device-manager-ui/views/device/Instance/Detail/Parsing/ModbusMapping.vue'
import type IotDeviceScriptTransparentCodec from './IotDeviceScriptTransparentCodec.vue'
import type { ExtractPropTypes } from 'vue'
import { computed, getCurrentInstance, nextTick, onActivated, onDeactivated, onScopeDispose, type PropType, ref, shallowRef, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { iotDeviceDetailRealApi } from '@device-manager-ui/api/deviceDetail'
import { loadDeviceCodecTypes, selectDeviceCodecType, type DeviceRuleType } from '../../../components/deviceCodecTypes'
import type { IotDevice } from '../../types'

export const IotDeviceParsingTabProps = {
  device: { type: Object as PropType<IotDevice>, required: true },
  productId: { type: String, default: undefined },
} as const
export type IotDeviceParsingTabProps = ExtractPropTypes<typeof IotDeviceParsingTabProps>

/**
 * 解析页签拥有解析器选择和已读配置，编辑器各自保管未保存草稿。首次进入和切换设备先读能力，再按产品及设备读配置。
 * 重载时同步刷新可用解析器。请求和离开确认都绑定当前代次，停用或卸载后不能写入新会话或解除新锁。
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
  const ruleType = ref<DeviceRuleType>()
  const codecState = ref<DeviceCodecSnapshot['codec']>(null)
  const initialDeviceCodec = shallowRef<DeviceCodecSnapshot>()
  const saving = computed(() => {
    if (ruleType.value === 'modbus') return Boolean(modbusMappingRef.value?.saving)
    return Boolean(scriptCodecRef.value?.savingConfig)
  })
  const availableTypes = ref<DeviceRuleType[]>([])
  const codecMenuItems = computed(() =>
    availableTypes.value.map(ruleKey => ({ ruleKey, label: typeLabel(ruleKey) })),
  )
  const currentTypeDesc = computed(() => ruleType.value ? typeDesc(ruleType.value) : '')
  function typeLabel(type: DeviceRuleType) {
    return type === 'modbus' ? $t('IotDeviceDetail.parsing.modbusLabel') : $t('IotDeviceDetail.parsing.javascriptLabel')
  }
  function typeDesc(type: DeviceRuleType) {
    return type === 'modbus' ? $t('IotDeviceDetail.parsing.modbusDesc') : $t('IotDeviceDetail.parsing.javascriptDesc')
  }

  async function loadDeviceCodec(mode: 'initial' | 'reload' | 'updated' = 'updated') {
    if (!active) {
      initializing.value = true
      return false
    }
    const request = ++generation
    const deviceId = props.device.id
    const productId = props.productId
    const previousType = ruleType.value
    const current = () => active && request === generation && props.device.id === deviceId && props.productId === productId
    initializing.value = mode === 'initial'
    reloading.value = mode !== 'initial'
    failed.value = false
    try {
      if (mode === 'initial') {
        codecState.value = null
        initialDeviceCodec.value = undefined
        ruleType.value = undefined
        availableTypes.value = []
      }
      if (!productId || !deviceId) return false
      const types = await loadDeviceCodecTypes(iotDeviceDetailRealApi.getTransparentCodecSupports)
      if (!current()) return false
      const res: { status?: number; success?: boolean; result?: DeviceCodecSnapshot['codec'] } =
        await iotDeviceDetailRealApi.getDeviceTransparentCodec(productId, deviceId)
      if (!current()) return false
      availableTypes.value = types
      if (res.status !== 200 || res.success === false) throw new Error('Failed to load device codec')
      codecState.value = res.result ?? null
      ruleType.value = selectDeviceCodecType(res.result?.provider, types)
      // 选择解析器和填充点位共享本次读取，避免同一 GET 的两次响应覆盖彼此。
      initialDeviceCodec.value = ruleType.value === 'modbus'
        ? { productId, thingId: deviceId, codec: res.result ?? null }
        : undefined
      if (mode !== 'initial') {
        await nextTick()
        if (!current()) return false
        // 切入 Modbus 时新实例会自行加载，只有复用原实例才需要主动重载。
        if (ruleType.value === 'javascript') scriptCodecRef.value?.reloadCodec()
        else if (ruleType.value === 'modbus' && previousType === 'modbus') await modbusMappingRef.value?.loadConfig(initialDeviceCodec.value)
        if (!current() || modbusMappingRef.value?.failed) return false
        message.success($t(mode === 'reload' ? 'deviceDetailOptimization.reloaded' : 'IotDeviceDetail.accessDetail.resetSuccess'))
      }
      return true
    } catch {
      if (current()) failed.value = true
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
    if (!ruleType.value || failed.value || reloading.value || saving.value) return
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
    if (initializing.value || failed.value || reloading.value || saving.value) return
    const next = availableTypes.value.find(type => type === info.key)
    if (next && next !== ruleType.value && (await confirmLeave())) {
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
    if (reloading.value) initializing.value = true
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
