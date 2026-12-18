<template>
  <RemoteComponent :key="context.ownerType + ':' + context.ownerId" remote-name="rule-engine-manager-ui" component-name="MetricScopePanel" :component-props="{ context: panelContext, compactToolbar: true }">
    <template v-if="alarmSettings" #configuration-action="{ configuration }">
      <a-menu-item v-if="alarmAction?.supports(configuration, context.ownerId)" key="metric-alarm-settings" @click="alarmSettings.open(configuration)">
        <template #icon><AIcon type="AlertOutlined" /></template>
        {{ t('DeviceAlarm.metric.settings') }}
      </a-menu-item>
    </template>
  </RemoteComponent>
  <component v-if="alarmAction" :is="alarmAction.panel" :key="context.ownerId"
             ref="alarmSettings" :owner-id="context.ownerId" :owner-label="context.label" />
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { MetricCardResult, MetricConfig, MetricContext } from '@rule-engine-manager-ui/metric'
import RemoteComponent from '@jetlinks-web-core/components/RemoteComponent/index.vue'
import { knowledgePreviewEnabled } from '../Instance/Detail/DeviceDocument/useDeviceDocuments'
import { useDeviceDiagnosticsPanel } from '../Instance/Detail/DeviceDocument/useDeviceDiagnosticsPanel'
import { metricDiagnosticSnapshot } from './metricDiagnostics'
import metricDimensions from '../../../metricDimensions'

const alarmSettings = ref<{ open: (configuration: MetricConfig) => void }>()

const props = defineProps<{ context: MetricContext; productId?: string }>()
const alarmAction = computed(() => props.context.ownerType === 'device' ? metricDimensions.device.configurationAction
  : props.context.ownerType === 'product' ? metricDimensions.product.configurationAction : undefined)
const { t } = useI18n()
const { open } = useDeviceDiagnosticsPanel()

function cardResultAction(result: MetricCardResult) {
  const snapshot = metricDiagnosticSnapshot(props.context, result, t('DeviceDiagnostics.metric'), props.productId)
  if (snapshot) return { label: t('DeviceDiagnostics.action'), icon: 'BulbOutlined', run: () => open(snapshot) }
}

const panelContext = computed(() => ({ ...props.context,
  ...(knowledgePreviewEnabled && props.context.ownerType === 'device' ? { cardResultAction } : {}),
  readScopes: props.context.readScopes || (props.context.ownerType === 'product' ? metricDimensions.product.readScopes() : props.context.ownerType === 'deviceGroup' ? metricDimensions.deviceGroup.readScopes() : undefined),
  ...(props.context.ownerType === 'product' ? { inheritance: metricDimensions.product.inheritance() } : {}),
}))
</script>
