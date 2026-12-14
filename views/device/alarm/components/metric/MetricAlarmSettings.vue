<template>
  <a-drawer v-if="scope" :open="true" :width="'min(100vw, 36rem)'" :title="t('DeviceAlarm.metric.settings')"
            :mask-closable="false" :keyboard="!metric.active && !busy" :closable="!busy && !metric.active" @close="close">
    <div class="metric-alarm-settings">
      <header class="metric-alarm-settings__header">
        <div>
          <strong>{{ scope.name || t('DeviceAlarm.metric.unnamedConfig') }}</strong>
          <div class="metric-alarm-settings__device">{{ scope.ownerLabel || scope.ownerId }}</div>
        </div>
        <a-button v-if="canAdd" type="primary" :disabled="busy || loading" @click="edit()">
          {{ t('DeviceAlarm.action.create') }}
        </a-button>
      </header>
      <a-alert v-if="scope.state !== 'enabled'" type="info" show-icon :message="t('DeviceAlarm.metric.inactive')" />
      <a-alert v-if="failed" type="error" show-icon :message="t('DeviceAlarm.workspace.listError')">
        <template #action><a-button size="small" @click="load(pageIndex)">{{ t('DeviceAlarm.workspace.retry') }}</a-button></template>
      </a-alert>
      <a-spin :spinning="loading">
        <div v-if="rows.length" class="metric-alarm-settings__rules">
          <section v-for="rule in rows" :key="rule.id" class="metric-alarm-settings__rule">
            <div class="metric-alarm-settings__summary">
              <strong>{{ rule.name }}</strong>
              <StatusTag :text="ruleState(rule)" :status="rule.enabled && rule.reference === 'ready' ? 'success' : 'disabled'" />
            </div>
            <p>{{ metricRuleSummary(rule, metricAlarmRow(rule, t), t) }}</p>
            <div v-if="writable" class="metric-alarm-settings__actions">
              <a-button v-if="rule.reference === 'ready'" type="link" size="small" :disabled="busy" @click="edit(rule)">
                {{ t('DeviceAlarm.action.edit') }}
              </a-button>
              <a-button v-if="rule.enabled || rule.reference === 'ready'" type="link" size="small" :disabled="busy"
                        @click="mutate(() => changeMetricAlarmState(rule.id, !rule.enabled))">
                {{ t(rule.enabled ? 'DeviceAlarm.metric.disable' : 'DeviceAlarm.metric.enable') }}
              </a-button>
              <a-popconfirm :title="t('DeviceAlarm.confirm.delete', { name: rule.name })" @confirm="mutate(() => deleteMetricAlarm(rule.id))">
                <a-button type="link" size="small" danger :disabled="busy">{{ t('DeviceAlarm.action.delete') }}</a-button>
              </a-popconfirm>
            </div>
          </section>
        </div>
        <CloudEmpty v-else-if="!failed && !loading" :description="t('DeviceAlarm.metric.empty')" />
      </a-spin>
      <a-pagination v-if="total > pageSize" size="small" :current="pageIndex + 1" :page-size="pageSize" :total="total"
                    :disabled="busy || loading" :show-size-changer="false" @change="page => load(page - 1)" />
    </div>
  </a-drawer>
  <DeviceAlarmEditorModal v-if="metric.active" :open="true" :model="metric.form" :saving="metric.saving" :readonly-scope="Boolean(metric.editingId)"
                          :level-options="levelOptions" :property-options="propertyOptions" :target-details="targetDetails"
                          :validation="metric.failure" :notify-methods="notifyMethods" :notify-loading="notifyLoading"
                          :notify-failed="notifyFailed" @retry-methods="loadNotifyResources" @update:open="value => !value && metric.closeEditor()"
                          @save="saveRule">
    <template #target><MetricAlarmTargetForm :alarm="metric" /></template>
  </DeviceAlarmEditorModal>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import type { MetricConfig } from '@rule-engine-manager-ui/metric'
import DeviceAlarmEditorModal from '../DeviceAlarmEditorModal.vue'
import MetricAlarmTargetForm from './MetricAlarmTargetForm.vue'
import { useMetricAlarmEditor, type MetricAlarmConfigTarget } from '../../hooks/useMetricAlarmEditor'
import { useDeviceAlarmPage } from '../../hooks/useDeviceAlarmPage'
import { changeMetricAlarmState, deleteMetricAlarm, queryMetricAlarmCapabilities, queryMetricAlarmRules } from '../../metricAlarmApi'
import { createMetricAlarmForm, matchesMetricAlarmScope, metricAlarmProperty, metricAlarmRow, metricRuleSummary, type MetricAlarmRule } from '../../metricAlarm'

const props = defineProps<{ ownerId: string; ownerLabel?: string }>()
const { t } = useI18n()
const { levelOptions, loadAlarmLevels, notifyMethods, notifyLoading, notifyFailed, loadNotifyResources, validateNotification } = useDeviceAlarmPage(t)
const scope = ref<MetricAlarmConfigTarget & { state: MetricConfig['state'] }>()
const rows = ref<MetricAlarmRule[]>([])
const loading = ref(false), failed = ref(false), busy = ref(false), writable = ref(false)
const pageSize = 12, pageIndex = ref(0), total = ref(0)
let generation = 0
const canAdd = computed(() => writable.value && scope.value?.state === 'enabled')
const metric = reactive(useMetricAlarmEditor({ canAdd: () => canAdd.value, canUpdate: () => writable.value,
  levels: () => levelOptions.value, validateNotification }))
const propertyOptions = computed(() => metric.output ? [metricAlarmProperty(metric.output)] : [])
const targetDetails = computed(() => ({
  valid: Boolean(metric.output),
  summary: [metric.form.targetName, metric.config?.name].filter(Boolean).join(' / '),
  output: metric.output?.name || t('DeviceAlarm.editor.notSelected'),
  outputLabelKey: 'DeviceAlarm.metric.output',
  targetDescription: t('DeviceAlarm.metric.boundTargetDescription'),
  triggerDescription: t('DeviceAlarm.metric.triggerDescription'),
}))

function close() {
  generation++
  scope.value = undefined
  metric.closeEditor()
  busy.value = false
}
function open(config: MetricConfig) {
  const ownerType = config.ownerType
  if (!config.id || (ownerType !== 'device' && ownerType !== 'product') || !matchesMetricAlarmScope(config, ownerType, props.ownerId)) return
  close()
  scope.value = { id: config.id, name: config.name, ownerType, ownerId: props.ownerId, ownerLabel: props.ownerLabel, state: config.state }
  writable.value = false
  rows.value = []
  total.value = 0
  void load(0)
}
async function load(index: number) {
  const target = scope.value
  if (!target) return
  const current = ++generation
  loading.value = true
  failed.value = false
  writable.value = false
  try {
    const capabilities = await queryMetricAlarmCapabilities()
    if (generation !== current) return
    if (!capabilities.available) throw new Error('Metric alarms unavailable')
    const result = await queryMetricAlarmRules(index, pageSize, '', target.id)
    if (generation !== current) return
    writable.value = capabilities.writable
    if (index > 0 && !result.data.length) return await load(index - 1)
    rows.value = result.data
    pageIndex.value = index
    total.value = result.total
  } catch { if (generation === current) failed.value = true }
  finally { if (generation === current) loading.value = false }
}
function ruleState(rule: MetricAlarmRule) {
  return t(`DeviceAlarm.metric.${rule.reference === 'unavailable' ? 'unavailable' : !rule.enabled ? 'disabled' : rule.reference === 'inactive' ? 'inactive' : 'enabled'}`)
}
function edit(rule?: MetricAlarmRule) {
  if (!scope.value || busy.value) return
  void metric.openForConfig(createMetricAlarmForm(), scope.value, rule)
  void Promise.all([loadAlarmLevels(), loadNotifyResources()])
}
async function mutate(action: () => Promise<unknown>) {
  if (!writable.value || busy.value) return
  const target = scope.value
  busy.value = true
  try {
    await action()
    if (scope.value === target) await load(pageIndex.value)
  } catch { message.error(t('DeviceAlarm.metric.actionFailed')) }
  finally { if (scope.value === target) busy.value = false }
}
async function saveRule() {
  const target = scope.value
  try {
    if (await metric.save() && scope.value === target) {
      message.success(t('DeviceAlarm.message.saveSuccess', { name: metric.form.name }))
      metric.closeEditor()
      await load(0)
    }
  } catch { message.error(t('DeviceAlarm.metric.actionFailed')) }
}
watch(() => props.ownerId, close, { flush: 'sync' })
onBeforeUnmount(close)
defineExpose({ open })
</script>

<style scoped>
.metric-alarm-settings { display: grid; gap: var(--space-4); min-width: 0; }
.metric-alarm-settings__header, .metric-alarm-settings__summary, .metric-alarm-settings__actions {
  display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center;
}
.metric-alarm-settings__header { justify-content: space-between; }
.metric-alarm-settings__header strong, .metric-alarm-settings__summary strong { overflow-wrap: anywhere; }
.metric-alarm-settings__device, .metric-alarm-settings__rule p { color: var(--jet-theme-text-secondary); overflow-wrap: anywhere; }
.metric-alarm-settings__rules { min-width: 0; }
.metric-alarm-settings__rule { padding-block: var(--space-3); border-bottom: 1px solid var(--jet-theme-border-color-1); }
.metric-alarm-settings__rule p { margin: var(--space-1) 0 0; }
.metric-alarm-settings__actions { margin-top: var(--space-1); }
</style>
