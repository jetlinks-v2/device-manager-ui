<template>
  <FullPage class="instance-device-access" :class="{ 'instance-device-access--config': innerTab === 'access', 'instance-device-access--parsing': innerTab === 'parsing' }"
    :fixed="innerTab !== 'parsing'" :margin="innerTab === 'parsing' ? '0' : undefined" :padding="0" flex>
    <DeviceDetailTabs
      :active-key="innerTab"
      @change="changeInnerTab"
      class="device-access-tabs"
      :destroy-inactive-tab-pane="destroyInactiveTabPane"
    >
      <a-tab-pane
        key="access"
        class="device-access-tab-pane device-access-tab-pane--access"
        :tab="$t('IotDeviceDetail.accessDetail.tab.config')"
      >
        <div class="tab-pane-inner tab-pane-inner--access">
          <IotDeviceAccessGuidePane
            :device="device"
            :product-template="productTemplate"
            @access-detail-change="accessDetail = $event"
            @config-saved="emit('configSaved', $event)"
          />
        </div>
      </a-tab-pane>

      <a-tab-pane
        v-if="traceEnabled"
        key="trace"
        class="device-access-tab-pane device-access-tab-pane--trace"
      >
        <template #tab>
          <span class="trace-tab-label">
            <span>{{ $t('IotDeviceDetail.accessDetail.tab.trace') }}</span>
          </span>
        </template>
        <div class="tab-pane-inner tab-pane-inner--trace">
          <IotDeviceTraceTab
            :device="device"
            :properties="properties"
            :commands="commands"
            hide-session
          />
        </div>
      </a-tab-pane>

      <a-tab-pane v-if="mediaPlaybackComponent && traceEnabled" key="media-playback" class="device-access-tab-pane" :tab="$t('IotDeviceDetail.accessDetail.tab.mediaPlayback')">
        <component v-if="innerTab === 'media-playback'" :is="mediaPlaybackComponent" :device-id="device.id" />
      </a-tab-pane>

      <a-tab-pane v-if="simulatorSupported" key="simulator" class="device-access-tab-pane" :tab="$t('InstanceDeviceAccess.codecDebug.title')">
        <div class="tab-pane-inner tab-pane-inner--simulator">
          <CodecSimulatorPanel v-if="innerTab === 'simulator'" :key="device.id" :device-id="device.id"
            :metadata="device.deviceThingModelMetadata" :product-metadata="device.productThingModelMetadata ?? device.thingModelMetadata" :transport="device.transport" />
        </div>
      </a-tab-pane>

      <a-tab-pane
        v-if="hasTransparentCodec"
        key="parsing"
        class="device-access-tab-pane device-access-tab-pane--parsing"
        :tab="$t('IotDeviceDetail.accessDetail.tab.parsing')"
      >
        <div class="tab-pane-inner tab-pane-inner--parsing">
          <IotDeviceParsingTab
            ref="parsingRef"
            :device="device"
            :product-id="device.productKey"
          />
        </div>
      </a-tab-pane>

      <a-tab-pane
        v-if="canShowChildren"
        key="children"
        class="device-access-tab-pane device-access-tab-pane--children"
        :tab="$t('IotDeviceDetail.accessDetail.tab.children')"
      >
        <div class="tab-pane-inner tab-pane-inner--children">
          <IotDeviceChildrenTab :device="device" />
        </div>
      </a-tab-pane>
    </DeviceDetailTabs>
  </FullPage>
</template>

<script lang="ts" setup>
import DeviceDetailTabs from '@device-manager-ui/views/device/components/DeviceDetailTabs.vue'
import { useRegisterDetailLeaveGuard } from '@jetlinks-web-core/components'
import type { PropType } from 'vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useMediaPlaybackComponent } from '../../hooks/useDeviceDetailTabs'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import type { DeviceTemplate } from '../../services/device-library/types'
import type { IotDevice, IotDeviceCommandDefinition } from '../../types'
import type { RealtimePropertyRow } from './iotDeviceDetail.types'
import IotDeviceAccessGuidePane from './IotDeviceAccessGuidePane.vue'
import IotDeviceChildrenTab from './IotDeviceChildrenTab.vue'
import IotDeviceParsingTab from './IotDeviceParsingTab.vue'
import IotDeviceTraceTab from './IotDeviceTraceTab.vue'
import CodecSimulatorPanel from '../../../Instance/Detail/DeviceAccess/CodecSimulatorPanel.vue'
import { useDeviceSimulatorSupport } from './useDeviceSimulatorSupport'
import { useIotDeviceAccessSessions } from './useIotDeviceAccessSessions'

type DeviceAccessInnerTab = 'access' | 'trace' | 'parsing' | 'children' | 'simulator' | 'media-playback'

/**
 * register.ts 公开此入口供 edge-master-ui 的网关详情嵌入。设备、产品模板、属性和指令由宿主提供，
 * 默认页签、会话、通信链路、子设备及销毁策略须保留独立开关，网关可隐藏已有入口并禁用会话。
 * 配置草稿留在接入面板，保存成功仅通过 configSaved 回传设备 ID，宿主据此刷新。
 */
const props = defineProps({
  device: { type: Object as PropType<IotDevice>, required: true },
  productTemplate: { type: Object as PropType<DeviceTemplate | null>, default: null },
  properties: { type: Array as PropType<RealtimePropertyRow[]>, required: true },
  commands: { type: Array as PropType<IotDeviceCommandDefinition[]>, required: true },
  sessionEnabled: { type: Boolean, default: true },
  traceEnabled: { type: Boolean, default: true },
  showChildren: { type: Boolean, default: true },
  destroyInactiveTabPane: { type: Boolean, default: false },
  defaultTab: { type: String as PropType<DeviceAccessInnerTab>, default: undefined },
})

const { t: $t } = useI18n()
const emit = defineEmits<{ configSaved: [deviceId: string] }>()
const route = useRoute()
const accessDetail = ref<Record<string, any>>({})
const deviceId = computed(() => props.device.id || undefined)
const simulatorSupported = useDeviceSimulatorSupport(deviceId, computed(() => props.device.transport), computed(() => props.traceEnabled))
const isOnline = computed(() => props.device.status === 'online')
const mediaPlaybackComponent = useMediaPlaybackComponent(() => props.traceEnabled ? props.device : undefined)
// 跨模块可关闭重复的子设备入口；默认值保持设备详情现有行为。
const canShowChildren = computed(() => props.showChildren && props.device.deviceTypeValue === 'gateway')
const hasTransparentCodec = computed(() =>
  Boolean(props.device.features?.some((item) => item?.id === 'transparentCodec')),
)
// 兼容旧版高级配置链接：高级配置内层页签现在落到设备接入内。
const legacyParsingRequested = computed(() =>
  (route.query.tab === 'access' || route.query.tab === 'advanced') && route.query.sub === 'parsing',
)
const legacyChildrenRequested = computed(() =>
  route.query.tab === 'children'
  || ((route.query.tab === 'access' || route.query.tab === 'advanced') && route.query.sub === 'children'),
)
// 跨模块嵌入时没有设备详情路由参数，由调用方显式指定首次展示的内层页签。
const accessConfigRequested = computed(() =>
  props.defaultTab === 'access'
  || (route.query.tab === 'access' && (route.query.sub === 'connection' || route.query.sub === 'access')),
)

function getDefaultInnerTab(): DeviceAccessInnerTab {
  if (accessConfigRequested.value) return 'access'
  if (mediaPlaybackComponent.value && (route.query.sub === 'media-playback' || props.defaultTab === 'media-playback')) return 'media-playback'
  if (route.query.sub === 'simulator' && simulatorSupported.value) return 'simulator'
  if (legacyChildrenRequested.value && canShowChildren.value) return 'children'
  if (legacyParsingRequested.value && hasTransparentCodec.value) return 'parsing'
  if (props.defaultTab === 'children' && canShowChildren.value) return 'children'
  if (props.defaultTab === 'parsing' && hasTransparentCodec.value) return 'parsing'
  if (props.defaultTab === 'trace' && props.traceEnabled) return 'trace'
  if (!props.traceEnabled) return 'access'
  return isOnline.value ? 'trace' : 'access'
}

const innerTab = ref<DeviceAccessInnerTab>(getDefaultInnerTab())
const parsingRef = ref<InstanceType<typeof IotDeviceParsingTab> | null>(null)
useRegisterDetailLeaveGuard(async () => {
  if (innerTab.value !== 'parsing') return true
  return (await parsingRef.value?.confirmLeave()) ?? true
})
async function changeInnerTab(key: string | number) {
  if (innerTab.value === 'parsing' && !await parsingRef.value?.confirmLeave()) return
  innerTab.value = String(key) as DeviceAccessInnerTab
}
watch(mediaPlaybackComponent, component => {
  if (!component && innerTab.value === 'media-playback') innerTab.value = 'access'
})
watch(simulatorSupported, supported => {
  if (supported && (route.query.sub === 'simulator' || props.defaultTab === 'simulator')) innerTab.value = 'simulator'
  else if (!supported && innerTab.value === 'simulator') innerTab.value = 'access'
})

// 网关禁用会话时仍需按真实在线状态选择页签，故仅对会话 Hook 合并开关和在线状态。
const sessionOnline = computed(() => props.sessionEnabled && isOnline.value)
const { loadSessions } = useIotDeviceAccessSessions(deviceId, sessionOnline)

onMounted(() => {
  if (props.traceEnabled && isOnline.value && !accessConfigRequested.value && innerTab.value !== 'parsing' && innerTab.value !== 'children' && innerTab.value !== 'simulator' && innerTab.value !== 'media-playback') {
    innerTab.value = 'trace'
    if (props.sessionEnabled) void loadSessions()
  }
})

// 设备与状态可能由同一个详情响应一起更新，合并监听避免上线时发出两轮会话查询。
watch([deviceId, sessionOnline], ([id, online]) => {
  if (id && online) void loadSessions()
})

watch(isOnline, online => {
  if (online && props.traceEnabled && !accessConfigRequested.value && innerTab.value !== 'parsing' && innerTab.value !== 'children' && innerTab.value !== 'simulator' && innerTab.value !== 'media-playback') {
    innerTab.value = 'trace'
  }
})

watch(
  accessConfigRequested,
  (requested) => {
    if (requested) innerTab.value = 'access'
  },
  { immediate: true },
)

watch(
  legacyParsingRequested,
  (requested) => {
    if (requested && hasTransparentCodec.value) {
      innerTab.value = 'parsing'
    }
  },
  { immediate: true },
)

watch(
  legacyChildrenRequested,
  (requested) => {
    if (requested && canShowChildren.value) {
      innerTab.value = 'children'
    }
  },
  { immediate: true },
)

watch(hasTransparentCodec, (supported) => {
  if (!supported && innerTab.value === 'parsing') {
    innerTab.value = props.traceEnabled && isOnline.value ? 'trace' : 'access'
  }
})

watch(canShowChildren, (supported) => {
  if (supported && legacyChildrenRequested.value) {
    innerTab.value = 'children'
  } else if (!supported && innerTab.value === 'children') {
    innerTab.value = props.traceEnabled && isOnline.value ? 'trace' : 'access'
  }
})

watch(
  () => props.traceEnabled,
  (enabled) => {
    // 宿主关闭通信链路时回退到可见页签，避免保留不可访问的订阅入口。
    if (!enabled && innerTab.value === 'trace') {
      innerTab.value = 'access'
    }
  },
  { immediate: true },
)
</script>

<style scoped src="./IotDeviceAccessDetailTab.css"></style>
