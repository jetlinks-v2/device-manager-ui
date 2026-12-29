<template>
  <section class="device-detail-metrics" :aria-label="title">
    <header class="device-detail-metrics__header">
      <h3>{{ title }}</h3>
      <a-button v-if="!isEdit && deviceId" type="link" size="small" @click="openMetrics">{{ t('deviceOverviewVisual.viewAllMetrics') }}</a-button>
    </header>
    <div class="device-detail-metrics__content">
      <DeviceOverviewMetrics v-if="!isEdit && deviceId" :key="identity" :device-id="deviceId" body-only />
      <CloudEmpty v-else-if="!isEdit" :description="t('deviceDetailDashboard.selectDevice')" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, toRef, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import { useDashboardObject } from '@jetlinks-web-core/components/DashBoardCanvas/object-context'
import DeviceOverviewMetrics from '../../../components/DeviceOverview/DeviceOverviewMetrics.vue'
import { useDeviceDetailContext, useDeviceDetailScope } from '../hooks/context'
import { useOverviewConfiguration } from '../hooks/useOverviewConfiguration'
import { settingsOf, titleKeys, type DeviceDetailInfo } from '../shared'

const props = defineProps({ info: Object as PropType<DeviceDetailInfo>, isEdit: Boolean })
const { t } = useI18n()
const host = useDeviceDetailContext()
const scope = host?.scope ?? useDeviceDetailScope()
const object = useDashboardObject()
const settings = computed(() => settingsOf('Metrics', props.info))
const deviceId = computed(() => host?.deviceId.value ?? (settings.value.deviceId || (object?.value?.type === 'device' ? object.value.id : '')))
const title = computed(() => settings.value.title || t(titleKeys.Metrics))
const identity = computed(() => JSON.stringify([scope.value, deviceId.value]))
const { openMetrics } = useOverviewConfiguration(deviceId, toRef(props, 'isEdit'))
</script>

<style scoped>
.device-detail-metrics { display:flex; flex-direction:column; gap:var(--space-2); box-sizing:border-box; width:100%; height:100%; min-height:0; padding:var(--space-4); border:1px solid var(--jet-theme-border-color-1); border-radius:var(--r-3); background:var(--jet-theme-bg-container); color:var(--jet-theme-text); }
.device-detail-metrics__header { flex:none; display:flex; align-items:center; justify-content:space-between; gap:var(--space-2); }
.device-detail-metrics h3 { min-width:0; margin:0; overflow-wrap:anywhere; font-size:var(--fs-16); font-weight:500; }
.device-detail-metrics__header > .ant-btn { flex:none; }
.device-detail-metrics__content { flex:1; min-height:0; overflow:auto; }
</style>
