<template>
  <!-- 返回入口属于「面板外页面头部」，由布局壳层预留的插槽位承载。 -->
  <PageChrome v-if="!embedded && device">
    <PageBack :label="state.$t('IotDeviceDetail.common.backToDeviceList')" @back="state.backToDeviceList" />
  </PageChrome>

  <!-- 嵌入网关的物模型、规则与数据面板由外层详情承载导航。 -->
	<IotDeviceDefaultDetailContent v-if="embedded && device" :state="state" embedded />
	<a-alert v-else-if="embedded" type="error" show-icon :message="state.$t('UnifiedDeviceList.loadFailed')" />
	<IotDeviceDetailOverlays v-if="!embedded" :state="state" />
	<main v-if="!embedded && device" class="iot-device-detail">
		<div class="iot-device-detail__content">
				<div class="iot-device-detail__summary-card">
					<IotDeviceDetailHeader :state="state" />
				</div>
				<SlantedTabs
					flush
					size="auto"
					class="iot-device-detail__tabs"
					v-if="!detailContent"
					:active-key="state.primaryActiveTab"
					:options="state.tabOptions"
					:keyboard="false"
					@change="state.setPrimaryTab(String($event))"
				>
                    <template #tab-extra="{ option }">
                        <DocumentHelp v-if="['alarm', 'invalid'].includes(String(option.key))" code="iot-user-device-list" :help-key="`tabs.${option.key}`" />
                    </template>
                </SlantedTabs>
			
			
			<div class="iot-device-detail__content-card" :padding="0">
				<FullPage v-if="detailContent" class="iot-device-detail__legacy-content" flex transparent-background>
					<component
						:is="detailContent.component"
						ref="detailContentRef"
						:key="device.id"
						:device-id="device.id"
						v-bind="detailContent.props?.(device)"
						@changed="onDetailContentChanged"
					/>
				</FullPage>
				<IotDeviceDefaultDetailContent v-else :state="state" />
			</div>
		</div>
	</main>
</template>

<script setup lang="ts">
import { reactive, toRefs, type PropType } from 'vue'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import SlantedTabs from '@jetlinks-web-core/components/SlantedTabs'
import PageBack from '@jetlinks-web-core/components/PageBack/index.vue'
import IotDeviceDetailHeader from './device-detail/IotDeviceDetailHeader.vue'
import IotDeviceDetailOverlays from './device-detail/IotDeviceDetailOverlays.vue'
import IotDeviceDefaultDetailContent from './IotDeviceDefaultDetailContent.vue'
import { useDeviceDetailAgent } from '../agent/useDeviceDetailAgent'
import { useIotDeviceDetailView, type IotDeviceDetailViewProps } from '../hooks/useIotDeviceDetailView'
import { provideDeviceConnectionObservation } from '../../../../deviceDetailConnection'
import { useDeviceDetailScope } from '@device-manager-ui/visDashboard/DeviceDetail/hooks/context'

// 统一头部负责设备摘要；业务 Provider 决定下方内容。助手挂在详情页宿主，自定义内容区仍切换气泡。
// 网关详情嵌入时由页面级 DeviceDetailAgentHost 持有助手，避免切离物模型/数据页签时 release。
const props = defineProps({
  embedded: Object as PropType<IotDeviceDetailViewProps['embedded']>,
})
const emit = defineEmits<{ 'metadata-changed': [] }>()
const state = reactive(useIotDeviceDetailView(props, () => emit('metadata-changed')))
const { device, detailContent, detailContentRef, onDetailContentChanged } = toRefs(state)
const deviceDetailScope = useDeviceDetailScope()
provideDeviceConnectionObservation({
  get deviceId() { return device.value?.id || '' },
  get projectId() { return state.projectId },
  get scope() { return deviceDetailScope.value },
  get status() { return device.value?.connectionStatus || device.value?.status || 'disabled' },
  get observe() { return state.activeTab === 'overview' },
})
useDeviceDetailAgent({
  device,
  // 详情宿主已加载设备，助手不得在路由切换期间重新读取另一个页面的 :id。
  deviceId: () => device.value?.id,
  enabled: () => !props.embedded,
})
await state.ready
</script>

<style scoped src="../styles/IotDeviceDetailView.css"></style>
