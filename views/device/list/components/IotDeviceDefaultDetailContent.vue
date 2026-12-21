<template>
  <template v-if="device">
    <section class="dd-tab-shell" :aria-label="$t('IotDeviceDetail.detail.contentAria')">
      <DeviceProcessingTabs v-if="!embedded" :sections="processingSections" :active-key="activeTab" @change="setActiveTab" />
      <div class="dd-tab-content">
        <div v-if="!embedded" v-show="activeTab === 'overview'">
          <ObjectExtensionFields ref="extensions" type="device" :id="device.id" :writable="deviceUpdatePermission" />
        </div>
        <IotDeviceOverviewTab
          v-if="activeTab === 'overview'"
          :device="device"
          :properties="overviewRealtimeProperties"
        />

        <IotDeviceAccessDetailTab
          v-else-if="activeTab === 'access'"
          :device="device"
          :product-template="productTemplate"
          :properties="realtimeProperties"
          :commands="deviceCommands"
          @config-saved="onDetailContentChanged"
        />

        <LegacyMetadata
          v-else-if="activeTab === 'thing-model'"
          :key="`${device.id}:${device.independentMetadata ? 'independent' : 'inherited'}`"
          type="device"
          :update-permission="deviceUpdatePermission"
        />

        <IotDeviceCommandCenterTab
          v-else-if="activeTab === 'commands'"
          :device-id="device.id"
          :properties="realtimeProperties"
          :commands="deviceCommands"
          :logs="device.logs"
          :result="commandExecution"
          :busy="commandBusy"
          @property-value="mergeRealtimePropertyValue"
          @execute="onExecuteDeviceCommand"
        />

        <IotDeviceDataTableTab
          v-else-if="activeTab === 'data'"
          :device-id="device.id"
          :properties="realtimeProperties"
          :events="realtimeEvents"
          @property-value="mergeRealtimePropertyValue"
          @visible-keys-change="setPropertyPageRealtimeKeys"
        />

        <PropertyRulesPanel
          v-else-if="activeTab === 'property-rules'"
          :scope="ruleScope"
          :properties="device.thingModelMetadata?.properties ?? []"
          presentation="detail"
        />

        <IotDeviceAlarmWorkspace
          v-else-if="activeTab === 'alarm'"
          :key="device.id"
          :device="device"
        />

        <DocumentWorkspace v-else-if="activeTab === 'documents'" :key="device.id" :target="documentTarget" />

        <IotDeviceInvalidDataTab
          v-else-if="activeTab === 'invalid'"
          :device="device"
        />

        <component
          v-else-if="activeExtension"
          :is="activeExtension.component"
          :key="`${device.id}:${activeExtension.key}`"
          :device-id="device.id"
          v-bind="activeExtension.props?.(device)"
        />

        <IotDeviceLogsSearchTableTab
          v-else
          :device="device"
          :logs="device.logs"
        />
      </div>
    </section>
  </template>
</template>

<script setup lang="ts">
// 统一详情按当前页签挂载业务内容。宿主会话提供设备、权限与扩展区域，规则面板持有草稿，
// 记录工作区独立管理查询和处理。仅独立路由注册扩展表单离开守卫，嵌入模式交由宿主协调。
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import ObjectExtensionFields from '@jetlinks-web-core/entity-form/ObjectExtensionFields.vue'
import { computed, defineAsyncComponent, ref, toRefs, type PropType } from 'vue'
import IotDeviceAccessDetailTab from './device-detail/IotDeviceAccessDetailTab.vue'
import IotDeviceCommandCenterTab from './device-detail/IotDeviceCommandCenterTab.vue'
import IotDeviceDataTableTab from './device-detail/IotDeviceDataTableTab.vue'
import PropertyRulesPanel from '../../components/PropertyRules/PropertyRulesPanel.vue'
import DeviceProcessingTabs from '../../components/DeviceProcessingTabs.vue'
import IotDeviceAlarmWorkspace from './device-detail/IotDeviceAlarmWorkspace.vue'
import IotDeviceInvalidDataTab from './device-detail/IotDeviceInvalidDataTab.vue'
import IotDeviceLogsSearchTableTab from './device-detail/IotDeviceLogsSearchTableTab.vue'
import IotDeviceOverviewTab from './device-detail/IotDeviceOverviewTab.vue'
import LegacyMetadata from '@device-manager-ui/views/device/components/Metadata/index.vue'
import type { DocumentTarget } from '@device-manager-ui/api/deviceDocuments'
import type { IotDeviceDetailViewState } from '../hooks/useIotDeviceDetailView'

// 详情宿主通过 state 管理设备、主页签及保存后的刷新，嵌入模式沿用外层导航。
// 只有选中接入页时才创建凭证与配置会话，切出即由 Vue 卸载整棵接入子树。
const props = defineProps({ state: { type: Object as PropType<IotDeviceDetailViewState>, required: true }, embedded: Boolean })
const {
  $t,
  device,
  deviceCommands,
  commandExecution,
  commandBusy,
  deviceUpdatePermission,
  activeTab,
  setActiveTab,
  processingSections,
  productTemplate,
  realtimeProperties,
  overviewRealtimeProperties,
  realtimeEvents,
  mergeRealtimePropertyValue,
  onExecuteDeviceCommand,
  setPropertyPageRealtimeKeys,
  activeExtension,
  onDetailContentChanged,
} = toRefs(props.state)
// 嵌入网关沿用宿主授权。规则只认真实 productId，记录工作区以设备 ID 重建分页和处理会话。
const ruleScope = computed(() => ({
  productId: String(device.value?.productId ?? ''),
  deviceId: device.value?.id,
  name: device.value?.name,
  canUpdate: deviceUpdatePermission.value,
}))
const extensions = ref<InstanceType<typeof ObjectExtensionFields>>()
if (!props.embedded) {
  onBeforeRouteLeave(() => extensions.value?.beforeLeave() ?? true)
  onBeforeRouteUpdate((to, from) => to.path === from.path || (extensions.value?.beforeLeave() ?? true))
}
const DocumentWorkspace = defineAsyncComponent(() => import('../../Instance/Detail/DeviceDocument/DocumentWorkspace.vue'))
const documentTarget = computed<DocumentTarget>(() => ({ kind: 'instance', id: device.value?.id || '', productId: device.value?.productId || device.value?.productKey }))
</script>

<style scoped src="../styles/IotDeviceDetailView.css"></style>
