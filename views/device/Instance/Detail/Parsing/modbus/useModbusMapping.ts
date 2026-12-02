import { reactive, onMounted, onUnmounted, watch, nextTick, computed } from 'vue'
import { useEditorDismiss } from '@jetlinks-web-core/components/InlineEditSurface'
import { useI18n } from 'vue-i18n'
import type { ModbusMappingProps } from './types'
import { createAddressHelpers } from './protocol/address'
import { createCodecHelpers } from './protocol/codecs'
import { createLayoutHelpers } from './protocol/layout'
import { createMappingRules } from './protocol/mapping'
import { createPayloadHelpers } from './protocol/payload'
import { createFrameHelpers } from './protocol/frames'
import { createSimulationHelpers } from './protocol/simulation'
import { createVisualizationHelpers } from './protocol/visualization'
import { useMappingConfiguration } from './mapping/useMappingConfiguration'
import { useMappingProperties } from './mapping/useMappingProperties'
import { useMappingEditor } from './mapping/useMappingEditor'
import { useDebugState } from './debug/useDebugState'
import { useDecodeSimulation } from './debug/useDecodeSimulation'
import { useDebugDraft } from './debug/useDebugDraft'
import { useDecode } from './debug/useDecode'
import { useDecodeVisualization } from './debug/useDecodeVisualization'
import { useEncode } from './debug/useEncode'
import { useFillMapping } from './debug/useFillMapping'
import { useSplitLayout } from './useSplitLayout'
import { useCodecLeaveGuard } from '../../../../components/useCodecLeaveGuard'

/** 仅组合搬迁后的规则与状态，生命周期和 watch 均沿用原组件。 */
export function useModbusMapping(props: ModbusMappingProps) {
  const { t } = useI18n()
  const addressHelpers = createAddressHelpers(t)
  const codecHelpers = createCodecHelpers(t, addressHelpers)
  const layoutHelpers = createLayoutHelpers(t, addressHelpers)
  const mappingRules = createMappingRules(addressHelpers, codecHelpers, layoutHelpers)
  const payloadHelpers = createPayloadHelpers(t)
  const frameHelpers = createFrameHelpers(t, payloadHelpers)
  const simulationHelpers = createSimulationHelpers(addressHelpers, frameHelpers, payloadHelpers)
  const visualizationHelpers = createVisualizationHelpers(t, addressHelpers)
  const configuration = useMappingConfiguration(
    t,
    props,
    addressHelpers,
    layoutHelpers,
    codecHelpers,
    mappingRules
  )
  // 产品页统一管理解析器切换和草稿，避免同一次离开重复确认。
  const { confirmLeave } = props.target === 'product' ? { confirmLeave: async () => true } : useCodecLeaveGuard({
    dirty: () => configuration.isDirty.value,
    busy: () => configuration.loading.value || configuration.saving.value,
    save: configuration.saveConfig,
    discard: configuration.discardChanges,
  })
  const mappingConfiguration = { ...configuration, confirmLeave }
  const mappingProperties = useMappingProperties(mappingConfiguration, addressHelpers)
  const mappingEditor = useMappingEditor(mappingConfiguration, mappingRules, addressHelpers, codecHelpers)
  useEditorDismiss({ active: computed(() => !!mappingEditor.editingCell.value), panel: mappingEditor.cellPanel,
    anchor: () => mappingEditor.cellTrigger.value, dismiss: mappingEditor.closeCell })
  const debugState = useDebugState()
  const decodeSimulation = useDecodeSimulation(
    t,
    debugState,
    addressHelpers,
    simulationHelpers,
    mappingConfiguration,
    payloadHelpers
  )
  const debugDraft = useDebugDraft(props, mappingConfiguration, debugState, decodeSimulation)
  const decode = useDecode(t, payloadHelpers, debugState, frameHelpers, mappingConfiguration)
  const decodeVisualization = useDecodeVisualization(
    t,
    debugState,
    visualizationHelpers,
    decode,
    frameHelpers,
    mappingConfiguration
  )
  const encode = useEncode(t, debugState, mappingConfiguration, payloadHelpers, frameHelpers)
  const fillMapping = useFillMapping(t, decode, addressHelpers, mappingRules, mappingConfiguration)
  const splitLayout = useSplitLayout()

  const mappingView = reactive({
    ...mappingEditor,
    ...mappingProperties,
    ...addressHelpers,
    ...codecHelpers,
    ...layoutHelpers,
    mappings: mappingConfiguration.mappings,
    loading: mappingConfiguration.loading,
    canFillToMapping: fillMapping.canFillToMapping,
    openFillMappingModal: fillMapping.openFillMappingModal,
    modbusLinkType: mappingConfiguration.modbusLinkType,
    setLinkType: (value: unknown) => { mappingConfiguration.modbusLinkType.value = mappingConfiguration.normalizeModbusLinkType(value) }
  })
  const decodeView = reactive({
    getPropNameById: mappingProperties.getPropNameById,
    ...debugState,
    ...decodeSimulation,
    ...decodeVisualization,
    decodeInputNormalized: decode.decodeInputNormalized,
    decodeFrameAnalysis: decode.decodeFrameAnalysis,
    bytesToHexSpaced: payloadHelpers.bytesToHexSpaced,
    decodeBitValueClass: visualizationHelpers.decodeBitValueClass,
    decodeSegmentRangeLabel: visualizationHelpers.decodeSegmentRangeLabel,
    formatDecodePropValue: visualizationHelpers.formatDecodePropValue,
    FC_NAMES: frameHelpers.FC_NAMES,
  })
  const encodeView = reactive({
    encodeInputs: debugState.encodeInputs,
    encoding: debugState.encoding,
    encodeResult: debugState.encodeResult,
    encodeDebugMode: debugState.encodeDebugMode,
    readEncodeProps: debugState.readEncodeProps,
    ...encode,
    encodePropertyOptions: mappingProperties.encodePropertyOptions,
    filterEncodeReadPropOption: mappingProperties.filterEncodeReadPropOption
  })
  const fillView = reactive(fillMapping)

  onMounted(() => {
    splitLayout.loadMmSplitFromStorage()
    debugDraft.restoreModbusDebugDraft()
    mappingConfiguration.loadConfig()
    nextTick(() => {
      decode.scheduleAutoDecode()
    })
  })
  onUnmounted(() => {
    debugDraft.stopDebugDraftTimers()
    decode.stopAutoDecodeTimer()
    debugDraft.persistModbusDebugDraft()
  })
  watch(
    () => props.thingId,
    () => {
      debugDraft.restoreModbusDebugDraft()
    }
  )
  watch(
    () => mappingConfiguration.scopeKey.value,
    (id) => {
      if (id) {
        debugDraft.restoreModbusDebugDraft()
        debugState.decodeResult.value = null
        debugState.encodeResult.value = null
        mappingConfiguration.loadConfig()
      }
    }
  )
  watch(mappingConfiguration.modbusLinkType, () => {
    decodeSimulation.regenerateDecodeSimFrame()
  })
  async function reloadConfig() {
    await mappingConfiguration.loadConfig()
    debugState.decodeResult.value = null
    debugState.encodeResult.value = null
  }
  return { mappingView, decodeView, encodeView, fillView, splitLayout, mappingConfiguration, mappingEditor, reloadConfig }
}
export type ModbusMappingView = ReturnType<typeof useModbusMapping>['mappingView']
export type ModbusDecodeView = ReturnType<typeof useModbusMapping>['decodeView']
export type ModbusEncodeView = ReturnType<typeof useModbusMapping>['encodeView']
export type ModbusFillView = ReturnType<typeof useModbusMapping>['fillView']
