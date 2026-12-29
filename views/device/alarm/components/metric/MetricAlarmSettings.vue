<template>
  <a-drawer v-if="scope" :open="true" :width="'min(100vw, 36rem)'" :title="t('DeviceAlarm.metric.settings')"
            :mask-closable="false" :keyboard="!metric.active && !busy" :closable="!busy && !metric.active" @close="close">
    <div class="metric-alarm-settings">
      <header class="metric-alarm-settings__header">
        <div>
          <strong>{{ scope.name || t('DeviceAlarm.metric.unnamedConfig') }}</strong>
          <div class="metric-alarm-settings__device">{{ scope.ownerLabel || scope.ownerId }}</div>
        </div>
        <j-permission-button
          v-if="writable"
          type="primary"
          has-permission="iot-user/device/alarm:add"
          :disabled="busy || loading || !canAdd"
          @click="edit()"
        >
          {{ t('DeviceAlarm.action.create') }}
        </j-permission-button>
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
              <j-permission-button
                v-if="rule.reference === 'ready'"
                type="link"
                size="small"
                has-permission="iot-user/device/alarm:update"
                :disabled="busy"
                @click="edit(rule)"
              >
                {{ t('DeviceAlarm.action.edit') }}
              </j-permission-button>
              <j-permission-button
                v-if="rule.enabled || rule.reference === 'ready'"
                type="link"
                size="small"
                has-permission="iot-user/device/alarm:update"
                :disabled="busy"
                @click="mutate(rule, 'toggle')"
              >
                {{ t(rule.enabled ? 'DeviceAlarm.metric.disable' : 'DeviceAlarm.metric.enable') }}
              </j-permission-button>
              <j-permission-button
                type="link"
                size="small"
                danger
                has-permission="iot-user/device/alarm:delete"
                :disabled="busy"
                :popConfirm="{
                  title: t('DeviceAlarm.confirm.delete', { name: rule.name }),
                  onConfirm: () => mutate(rule, 'delete'),
                }"
              >
                {{ t('DeviceAlarm.action.delete') }}
              </j-permission-button>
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
// 外层通过 open 传入指标配置，抽屉与编辑器分持列表和草稿，保存成功后在当前资产下重载。
import { computed, reactive } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import DeviceAlarmEditorModal from '../DeviceAlarmEditorModal.vue'
import MetricAlarmTargetForm from './MetricAlarmTargetForm.vue'
import { useMetricAlarmEditor } from '../../hooks/useMetricAlarmEditor'
import { useDeviceAlarmPage } from '../../hooks/useDeviceAlarmPage'
import { useMetricAlarmSettings } from '../../hooks/useMetricAlarmRuleList'
import { createMetricAlarmForm, metricAlarmProperty, metricAlarmRow, metricRuleSummary, type MetricAlarmRule } from '../../metricAlarm'

const props = defineProps<{ ownerId: string; ownerLabel?: string }>()
const { t } = useI18n()
const { levelOptions, loadAlarmLevels, notifyMethods, notifyLoading, notifyFailed, loadNotifyResources, validateNotification } = useDeviceAlarmPage(t)
const { scope, rows, loading, failed, busy, writable, pageSize, pageIndex, total, canAdd, open, close, load, mutate } =
  useMetricAlarmSettings(props, () => metric.closeEditor())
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

function ruleState(rule: MetricAlarmRule) {
  return t(`DeviceAlarm.metric.${rule.reference === 'unavailable' ? 'unavailable' : !rule.enabled ? 'disabled' : rule.reference === 'inactive' ? 'inactive' : 'enabled'}`)
}
function edit(rule?: MetricAlarmRule) {
  if (!scope.value || busy.value) return
  void metric.openForConfig(createMetricAlarmForm(), scope.value, rule)
  void Promise.all([loadAlarmLevels(), loadNotifyResources()])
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
defineExpose({ open })
</script>

<style scoped lang="less">
.metric-alarm-settings { display: grid; gap: var(--space-4); min-width: 0; }
.metric-alarm-settings__header, .metric-alarm-settings__summary, .metric-alarm-settings__actions {
  display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center;
}
.metric-alarm-settings__header { justify-content: space-between; }
.metric-alarm-settings__header strong, .metric-alarm-settings__summary strong { overflow-wrap: anywhere; }
.metric-alarm-settings__device, .metric-alarm-settings__rule p { color: var(--text-color-secondary); overflow-wrap: anywhere; }
.metric-alarm-settings__rules { min-width: 0; }
.metric-alarm-settings__rule { padding-block: var(--space-3); border-bottom: 1px solid var(--line); }
.metric-alarm-settings__rule p { margin: var(--space-1) 0 0; }
.metric-alarm-settings__actions { margin-top: var(--space-1); }
</style>
