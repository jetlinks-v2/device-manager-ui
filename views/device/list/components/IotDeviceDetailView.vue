<template>
  <template v-if="!embedded">
    <PageChrome v-if="device || !initializing">
      <PageBack :label="$t('IotDeviceDetail.common.backToDeviceList')" @back="backToDeviceList" />
    </PageChrome>
    <p v-if="initializing && !device" role="status" aria-busy="true">{{ $t('IotDeviceDetail.common.loading') }}</p>
    <template v-else-if="!initializing && (!device || loadError)">
      <a-alert type="error" show-icon :message="loadError || $t('UnifiedDeviceList.loadFailed')" />
      <a-button class="dd-load-retry" @click="retryLoad?.()">{{ $t('UnifiedDeviceList.retry') }}</a-button>
    </template>
    <IotTodoHandlerDrawer
      v-model:open="todoHandlerOpen"
      :todo="handlingTodo"
      :project-id="projectId"
      :all-devices="workbench?.devices ?? []"
      :busy="todoBusyId === handlingTodo?.id"
      @complete="onCompleteTodo"
      @snooze="onSnoozeTodo"
    />

    <IotDeviceTagEditorModal
      v-model:open="tagEditorOpen"
      :tags="thingModelTags"
      :saving="savingTags"
      @save="saveTags"
    />

    <JlDrawerShell
      :open="ruleInfoOpen"
      :width="440"
      icon="BranchesOutlined"
      :title="ruleInfoTitle"
      :sub="ruleInfoSub"
      @update:open="setRuleInfoOpen"
    >
      <div class="dd-rule-panel">
        <p v-if="activeRuleTodo" class="dd-rule-panel__summary">
          {{ activeRuleTodo.detail }}
        </p>
        <ul v-if="activeRuleRows.length" class="dd-rules">
          <li v-for="rule in activeRuleRows" :key="rule.id">
            <div>
              <strong>{{ rule.name }}</strong>
              <small>{{ rule.trigger }}</small>
            </div>
            <p>{{ rule.action }}</p>
            <IotDeviceStatusPill :label="rule.status" :risk="rule.status === '建议调整' ? 'watch' : 'normal'" />
          </li>
        </ul>
        <CloudEmpty v-else class="dd-empty" :description="$t('IotDeviceDetail.detail.emptyRelatedRule')" />
      </div>
      <template #foot>
        <a-button @click="setRuleInfoOpen(false)">{{ $t('IotDeviceDetail.common.close') }}</a-button>
      </template>
    </JlDrawerShell>
  </template>
  <a-alert v-else-if="!device" type="error" show-icon :message="$t('UnifiedDeviceList.loadFailed')" />

  <!-- 嵌入时外层网关承载页面布局与导航，内部只保留一份页签内容。 -->
  <component v-if="device" :is="embedded ? 'div' : 'main'" :class="embedded ? 'dd-embedded' : 'iot-device-detail'">
    <div :class="!embedded && 'iot-device-detail__content'">
      <template v-if="!embedded">
        <div class="iot-device-detail__summary-card">
          <IotDeviceDetailHeader :summary="summary">
            <template v-if="thingModelTags.length" #tags="{ inline }">
              <DeviceDetailTags :key="`${projectId}:${device.id}`" :state="tagEditor" :trigger="!inline" />
            </template>
          </IotDeviceDetailHeader>
        </div>
        <SlantedTabs
          v-if="!detailContent"
          flush
          size="auto"
          class="iot-device-detail__tabs"
          :active-key="primaryActiveTab"
          :options="tabOptions"
          @change="setPrimaryTab(String($event))"
        >
          <template #tab-extra="{ option }">
            <DocumentHelp v-if="['alarm', 'invalid'].includes(String(option.key))" code="iot-user-device-list" :help-key="`tabs.${option.key}`" />
          </template>
        </SlantedTabs>
      </template>

      <div :class="!embedded && 'iot-device-detail__content-card'">
        <FullPage v-if="!embedded && detailContent" class="iot-device-detail__legacy-content" flex transparent-background>
          <component
            :is="detailContent.component"
            ref="detailContentRef"
            :key="device.id"
            :device-id="device.id"
            v-bind="detailContent.props?.(device)"
            @changed="onDetailContentChanged"
          />
        </FullPage>
        <section v-else class="dd-tab-shell" :aria-label="$t('IotDeviceDetail.detail.contentAria')">
          <DeviceProcessingTabs v-if="!embedded" :sections="processingSections" :active-key="activeTab" @change="setActiveTab" />
          <div class="dd-tab-content">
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
              :device-id="device.id"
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

            <DocumentWorkspace
              v-else-if="activeTab === 'documents'"
              :key="device.id"
              :target="documentTarget"
              :update-permission="embeddedDocumentUpdatePermission"
              :delete-permission="embeddedDocumentDeletePermission"
            />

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
            <!-- 扩展资料保留挂载和离开保护，切换页签时不丢失未保存的编辑。 -->
            <div v-if="!embedded" v-show="activeTab === 'overview'">
              <ObjectExtensionFields ref="extensions" type="device" :id="device.id" :writable="deviceUpdatePermission" />
            </div>
          </div>
        </section>
      </div>
    </div>
  </component>
</template>

<script setup lang="ts">
// 统一详情宿主只创建一份设备会话。独立模式组织摘要、导航、弹层和扩展表单，网关按 embedded.panel 复用内容。
// 只有进入接入页才创建配置与凭证会话。动态 Provider 接管正文时，不挂默认页签或注册额外助手。
import { computed, defineAsyncComponent, reactive, ref, type PropType } from 'vue'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import SlantedTabs from '@jetlinks-web-core/components/SlantedTabs'
import PageBack from '@jetlinks-web-core/components/PageBack/index.vue'
import IotDeviceDetailHeader from './device-detail/IotDeviceDetailHeader.vue'
import DeviceDetailTags from './device-detail/tags/DeviceDetailTags.vue'
import JlDrawerShell from '@jetlinks-web-core/components/JlDrawerShell/index.vue'
import IotDeviceTagEditorModal from './IotDeviceTagEditorModal.vue'
import IotDeviceStatusPill from './IotDeviceStatusPill.vue'
import IotTodoHandlerDrawer from './IotTodoHandlerDrawer.vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import ObjectExtensionFields from '@jetlinks-web-core/entity-form/ObjectExtensionFields.vue'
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
import { useDeviceDetailAgent } from '../agent/useDeviceDetailAgent'
import { useIotDeviceDetailView, type IotDeviceDetailViewProps } from '../hooks/useIotDeviceDetailView'
import { provideDeviceConnectionObservation } from '../../../../deviceDetailConnection'
import { useDeviceDetailScope } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/context'

const props = defineProps({
  embedded: Object as PropType<IotDeviceDetailViewProps['embedded']>,
})
const emit = defineEmits<{ 'metadata-changed': [] }>()
const session = useIotDeviceDetailView(props, () => emit('metadata-changed'))
const {
  $t, projectId, device, loadError, initializing, retryLoad, deviceUpdatePermission, detailContent, detailContentRef, onDetailContentChanged,
  backToDeviceList, primaryActiveTab, setPrimaryTab, tabOptions, activeTab, setActiveTab, processingSections,
  deviceCommands, commandExecution, commandBusy, productTemplate, realtimeProperties, overviewRealtimeProperties,
  realtimeEvents, mergeRealtimePropertyValue, onExecuteDeviceCommand, setPropertyPageRealtimeKeys, activeExtension,
  workbench, todoHandlerOpen, handlingTodo, todoBusyId, onCompleteTodo, onSnoozeTodo, ruleInfoOpen,
  activeRuleTodo, activeRuleRows, ruleInfoTitle, ruleInfoSub, tagEditorOpen, thingModelTags, savingTags, saveTags,
} = session

// 只把各区实际使用的引用交给子组件。reactive 解包原会话的 ref，标签容器 ref 仍回写同一测量点。
const summary = reactive({
  $t, projectId, device, onDetailContentChanged,
  deviceNameText: session.deviceNameText,
  deviceSnText: session.deviceSnText,
  deviceTypeText: session.deviceTypeText,
  productNameText: session.productNameText,
  actionBusyId: session.actionBusyId,
  actionKind: session.actionKind,
  isDeviceDisabled: session.isDeviceDisabled,
  canDeviceAction: session.canDeviceAction,
  canInlineEditDeviceMetadata: session.canInlineEditDeviceMetadata,
  canOpenProductDetail: session.canOpenProductDetail,
  parentDeviceId: session.parentDeviceId,
  parentDeviceName: session.parentDeviceName,
  openParentDevice: session.openParentDevice,
  openProductDetail: session.openProductDetail,
  copyDeviceId: session.copyDeviceId,
  openEditDrawer: session.openEditDrawer,
  toggleDeviceEnabled: session.toggleDeviceEnabled,
  confirmDeleteDevice: session.confirmDeleteDevice,
})
const tagEditor = reactive({
  $t, thingModelTags, savingTags, saveTags,
  tagsListRef: session.tagsListRef,
  tagsExpanded: session.tagsExpanded,
  tagsOverflow: session.tagsOverflow,
  toggleTagsExpanded: session.toggleTagsExpanded,
  removeTag: session.removeTag,
  canRemoveTag: session.canRemoveTag,
  canDeviceAction: session.canDeviceAction,
  formatTagTooltipValueOnly: session.formatTagTooltipValueOnly,
})

function setRuleInfoOpen(open: boolean) {
  ruleInfoOpen.value = open
  if (!open) activeRuleTodo.value = null
}

// 嵌入网关沿用宿主授权。规则只认真实 productId，记录工作区以设备 ID 重建分页和处理会话。
const ruleScope = computed(() => ({
  productId: String(device.value?.productId ?? ''),
  deviceId: device.value?.id,
  name: device.value?.name,
  canUpdate: deviceUpdatePermission.value,
}))
// 只有独立路由可以阻止离开。切换同路径查询参数不触发确认，自定义正文没有扩展表单。
const extensions = ref<InstanceType<typeof ObjectExtensionFields>>()
if (!props.embedded) {
  onBeforeRouteLeave(() => extensions.value?.beforeLeave() ?? true)
  onBeforeRouteUpdate((to, from) => to.path === from.path || (extensions.value?.beforeLeave() ?? true))
}
const DocumentWorkspace = defineAsyncComponent(() => import('../../Instance/Detail/DeviceDocument/DocumentWorkspace.vue'))
const documentTarget = computed<DocumentTarget>(() => ({ kind: 'instance', id: device.value?.id || '', productId: device.value?.productId || device.value?.productKey }))
const embeddedDocumentUpdatePermission = computed(() => props.embedded ? Boolean(props.embedded.updatePermission) : undefined)
const embeddedDocumentDeletePermission = computed(() => props.embedded ? Boolean(props.embedded.deletePermission) : undefined)

// 连接观察和助手在异步加载前绑定宿主，设备切换时只跟随当前会话，嵌入时由网关页负责助手。
const deviceDetailScope = useDeviceDetailScope()
provideDeviceConnectionObservation({
  get deviceId() { return device.value?.id || '' },
  get projectId() { return projectId.value },
  get scope() { return deviceDetailScope.value },
  get status() { return device.value?.connectionStatus || device.value?.status || 'disabled' },
  get observe() { return activeTab.value === 'overview' },
})
useDeviceDetailAgent({
  device,
  // 详情宿主已加载设备，助手不得在路由切换期间重新读取另一个页面的 :id。
  deviceId: () => device.value?.id,
  enabled: () => !props.embedded,
})
await session.ready
</script>

<style scoped src="../styles/IotDeviceDetailView.css"></style>
