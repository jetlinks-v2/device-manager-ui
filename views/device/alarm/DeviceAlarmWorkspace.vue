<template>
  <main class="device-alarm-page">
    <FullPage flex transparent-background class="alarm-content">
      <ResponsiveSplitter
        ref="splitterRef"
        class="alarm-splitter"
        :default-size="252"
        :min="232"
        :max="340"
        :end-min="580"
        :panel-title="$t('DeviceAlarm.workspace.rules')"
        collapse-on-drag
      >
        <template #start="{ compact, close }">
          <section class="alarm-rule-list">
            <header class="alarm-rule-heading">
              <div class="alarm-rule-heading__content">
                <strong v-if="!compact">{{ $t('DeviceAlarm.workspace.rules') }}</strong>
                <span v-if="ruleTotal === undefined" class="alarm-total-placeholder" aria-hidden="true">
                  <SkeletonText :active="false" width="1.5rem" height="0.75rem" />
                </span>
                <span v-else class="alarm-tabular" :title="$t('DeviceAlarm.workspace.total', { total: ruleTotal })">
                  {{ compact ? $t('DeviceAlarm.workspace.total', { total: ruleTotal }) : ruleTotal }}
                </span>
              </div>
              <PanelCollapseButton
                v-if="!compact"
                :collapsed="false"
                :aria-controls="splitterRef?.startId"
                @toggle="splitterRef?.toggle()"
              />
            </header>
            <div class="alarm-rule-search">
              <a-input
                :value="keyword"
                allow-clear
                :placeholder="$t('DeviceAlarm.workspace.keywordSearch')"
                :aria-label="$t('DeviceAlarm.workspace.keywordSearch')"
                @update:value="updateKeyword"
                @press-enter="handleSearch"
              >
                <template #prefix><AIcon type="icon-gaojingzhongxin-zhinengsousuo-sousuo" /></template>
              </a-input>
            </div>
            <button
              class="alarm-all-records"
              :class="{ 'is-selected': !selected }"
              type="button"
              :aria-pressed="!selected"
              @click="showAllRecords(); if (compact) close()"
            >
              <span class="alarm-all-records__title">{{ $t('DeviceAlarm.workspace.allRecords') }}</span>
            </button>
            <a-alert v-if="statusError" type="warning" show-icon :message="$t('DeviceAlarm.workspace.statusError')">
              <template #action><a-button type="link" size="small" @click="loadCounts">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template>
            </a-alert>
            <a-alert v-if="listError" type="error" :message="$t('DeviceAlarm.workspace.listError')">
              <template #action><a-button @click="load()">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template>
            </a-alert>
            <div class="alarm-scroll" @scroll.passive="onRuleScroll">
              <div v-if="loading && !rows.length && !metricRows.length" role="status" aria-busy="true">
                <div v-for="n in 6" :key="n" class="alarm-rule-skeleton" aria-hidden="true">
                  <div class="alarm-rule-skeleton__top">
                    <SkeletonText :active="false" width="62%" height="0.8125rem" />
                    <SkeletonText :active="false" width="1rem" height="0.75rem" />
                  </div>
                  <div class="alarm-rule-skeleton__bottom">
                    <SkeletonText :active="false" width="52%" height="0.75rem" />
                    <span class="alarm-rule-skeleton__tag" />
                  </div>
                </div>
              </div>
              <template v-else>
                <DeviceAlarmRuleCard
                  v-for="{ rule, row } in metricRows"
                  :key="row.key"
                  :row="row"
                  :selected="selected?.id === row.id"
                  :levels="levelOptions"
                  :active-count="activeCounts?.[rule.id]"
                  :summary-text="metricRuleSummary(rule, row, $t)"
                  :rule-state="metricRuleState(rule)"
                  :edit-disabled="rule.reference !== 'ready' || !metricWritable"
                  :remove-disabled="!metricWritable"
                  :busy="busy"
                  :state-action="metricWritable && (rule.enabled || rule.reference === 'ready') ? (rule.enabled ? 'disable' : 'enable') : undefined"
                  @select="select($event); if (compact) close()"
                  @edit="editMetric(rule)"
                  @remove="confirmRemove(row, rule)"
                  @toggle="toggleMetric(rule)"
                />
                <DeviceAlarmRuleCard
                  v-for="row in rows"
                  :key="row.key"
                  :row="row"
                  :selected="selected?.id === row.id"
                  :levels="levelOptions"
                  :active-count="row.id ? activeCounts?.[row.id] : undefined"
                  :busy="busy"
                  @select="select($event); if (compact) close()"
                  @edit="openEdit"
                  @remove="confirmRemove"
                />
                <CloudEmpty
                  v-if="!rows.length && !metricRows.length && !loading && !listError"
                  :search="submittedKeyword"
                  :search-name="$t('DeviceAlarm.workspace.rules')"
                  :description="$t('DeviceAlarm.empty')"
                />
                <div v-if="rows.length || metricRows.length" class="alarm-rule-more">
                  <a-spin v-if="loadingMore" size="small" />
                  <template v-else-if="loadMoreError">
                    <span>{{ $t('DeviceAlarm.workspace.loadMoreError') }}</span>
                    <a-button type="link" size="small" @click="loadMore">{{ $t('DeviceAlarm.workspace.retry') }}</a-button>
                  </template>
                  <span v-else-if="!hasMore">{{ $t('DeviceAlarm.workspace.loadedAll') }}</span>
                </div>
              </template>
            </div>
            <footer class="alarm-rule-footer">
              <!-- 操作互斥由 create 内的 run 保证，避免编辑时联动禁用样式导致闪烁。 -->
              <j-permission-button
                type="primary"
                block
                class="alarm-rule-create"
                has-permission="iot-user/device/alarm:add"
                :loading="creating"
                @click="create"
              >
                <template #icon><AIcon type="PlusOutlined" /></template>
                {{ $t('DeviceAlarm.action.create') }}
              </j-permission-button>
            </footer>
          </section>
        </template>
        <template #end="{ collapsed, toggle, startId }">
          <section class="alarm-record-list">
            <div class="alarm-record-filter">
              <ResponsiveToolbar :stack-below="0">
                <template #leading>
                  <div class="alarm-record-leading">
                    <PanelCollapseButton
                      v-if="collapsed"
                      :collapsed="true"
                      :aria-controls="startId"
                      @toggle="toggle"
                    />
                    <a-segmented
                      :value="recordStatus"
                      :options="recordStatusOptions"
                      :aria-label="$t('DeviceAlarm.record.status')"
                      @change="value => setRecordStatus(value as AlarmRecordStatusFilter)"
                    >
                      <template #label="{ payload }">
                        <span class="alarm-status-option">
                          <span
                            v-if="payload.dot"
                            class="alarm-status-option__dot"
                            :class="`is-${payload.dot}`"
                            aria-hidden="true"
                          />
                          <span>{{ payload.label }}</span>
                        </span>
                      </template>
                    </a-segmented>
                  </div>
                </template>
                <template #search>
                  <ConditionFilter
                    :fields="recordFields"
                    :modelValue="recordTerms"
                    :placeholder="$t('DeviceAlarm.workspace.recordSearch')"
                    @update:modelValue="updateRecordTerms"
                    @change="searchRecords"
                  />
                </template>
                <template #actions>
                  <a-tooltip :title="$t('DeviceAlarm.metric.refreshRecords')">
                    <a-button
                      type="text"
                      :aria-label="$t('DeviceAlarm.metric.refreshRecords')"
                      @click="refreshRecords"
                    >
                      <template #icon><AIcon type="ReloadOutlined" /></template>
                    </a-button>
                  </a-tooltip>
                </template>
              </ResponsiveToolbar>
            </div>
            <a-alert v-if="recordsError" type="error" show-icon :message="$t('DeviceAlarm.workspace.summaryError')">
              <template #action><a-button @click="loadRecords()">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template>
            </a-alert>
            <DeviceAlarmRecordTable
              ref="recordTableRef"
              device-link
              :table-key="recordTable.key"
              :request="recordTable.request"
              :levels="levelOptions"
              :now="now.getTime()"
              :loaded="recordsLoaded"
              :error="recordsError"
              :submitted-terms="recordSubmitted"
              @handle="handling.show"
              @history="history.show"
              @device-alarm="openDeviceAlarm"
            />
          </section>
        </template>
      </ResponsiveSplitter>
    </FullPage>
    <a-modal
      :open="history.open"
      width="min(960px, calc(100vw - 48px))"
      :footer="null"
      :title="$t('DeviceAlarm.workspace.' + history.history.tab)"
      destroy-on-close
      @cancel="history.close"
    >
      <p class="alarm-history-caption">{{ history.selectedRecord?.alarmName }} · {{ history.selectedRecord?.sourceName || history.selectedRecord?.targetName }}</p>
      <DeviceAlarmHistory
        :state="history.history"
        :range="history.range"
        :rule-key="history.selectedRecord?.id || ''"
        @tab="history.changeTab"
        @range="history.changeRange"
        @page="history.changePage"
        @retry="history.loadHistory"
      />
    </a-modal>
    <DeviceAlarmHandleModal v-if="canHandle" :state="handling" @description="value => handling.description = value" @close="handling.close" @submit="handling.submit" />
    <DeviceAlarmEditorModal
      v-if="metric.editingId ? canUpdate : canSave"
      v-model:open="editorOpen"
      :model="metric.active ? metric.form : form"
      :readonly-scope="Boolean(editingRow || metric.editingId)"
      :saving="saving || metric.saving"
      :level-options="levelOptions"
      :product-option="selectedProductOption"
      :device-option="selectedDeviceOption"
      :product-request="requestProducts"
      :device-request="requestDevices"
      :property-options="metric.active ? metricPropertyOptions : propertyOptions"
      :target-details="metricTargetDetails"
      :validation="metric.active ? metric.failure : undefined"
      :notify-methods="notifyMethods"
      :notify-loading="notifyLoading"
      :notify-failed="notifyFailed"
      :product-reload-key="productReloadKey"
      @retry-methods="loadNotifyResources"
      @product-change="onProductChange"
      @device-change="onDeviceChange"
      @property-change="onPropertyChange"
      @save="saveRule"
    >
      <template #target-source>
        <a-form-item v-if="metricAvailable && metricWritable && !editingRow && !metric.editingId" :label="$t('DeviceAlarm.metric.source')">
          <a-radio-group
            :value="metric.active ? 'metric' : 'property'"
            :aria-label="$t('DeviceAlarm.metric.source')"
            :disabled="Boolean(editingRow || metric.editingId) || saving || metric.saving"
            @update:value="changeAlarmSource"
          >
            <a-radio-button value="property">{{ $t('DeviceAlarm.metric.property') }}</a-radio-button>
            <a-radio-button value="metric">{{ $t('DeviceAlarm.metric.metric') }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
      </template>
      <template v-if="metric.active" #target>
        <MetricAlarmTargetForm :alarm="metric" :product-request="requestProducts" />
      </template>
    </DeviceAlarmEditorModal>
  </main>
</template>

<script setup lang="ts">
// 全局告警入口协调规则列表、透底记录表与共享编辑弹窗。
import { computed, defineAsyncComponent, onActivated, onDeactivated, reactive, ref, watch } from 'vue'
import { useNow } from '@vueuse/core'
import { message, Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { PanelCollapseButton, ResponsiveSplitter } from '@jetlinks-web-core/components'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import ResponsiveToolbar from '@jetlinks-web-core/components/ResponsiveToolbar'
import ConditionFilter, { type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import DeviceAlarmEditorModal from './components/DeviceAlarmEditorModal.vue'
import DeviceAlarmRuleCard from './components/DeviceAlarmRuleCard.vue'
import DeviceAlarmRecordTable from './components/DeviceAlarmRecordTable.vue'
import DeviceAlarmHandleModal from './components/DeviceAlarmHandleModal.vue'
import DeviceAlarmHistory from './components/DeviceAlarmHistory.vue'
import { useDeviceAlarmPage } from './hooks/useDeviceAlarmPage'
import { useDeviceAlarmWorkspace } from './hooks/useDeviceAlarmWorkspace'
import { useDeviceAlarmRecords, type AlarmRecordStatusFilter } from './hooks/useDeviceAlarmRecords'
import { useDeviceAlarmHistory } from './hooks/useDeviceAlarmHistory'
import { useDeviceAlarmHandling } from './hooks/useDeviceAlarmHandling'
import { defaultCondition } from './conditions'
import { useMetricAlarmEditor } from './hooks/useMetricAlarmEditor'
import { metricAlarmRow, metricAlarmProperty, metricRuleSummary, type MetricAlarmRule } from './metricAlarm'
import { alarmDeviceId } from './workspaceUtils'
import { buildIotDeviceDetailPath, resolveIotProjectId } from '../list/hooks/useIotDeviceRouting'
import type { DeviceAlarmRow } from './types'
import type { DeviceAlarmEvent } from './workspaceTypes'

const MetricAlarmTargetForm = defineAsyncComponent(() => import('./components/metric/MetricAlarmTargetForm.vue'))
const { t: $t } = useI18n()
const route = useRoute()
const router = useRouter()
const alarmRouteName = route.name
const splitterRef = ref<{ startId?: string; toggle: () => void }>()
const page = useDeviceAlarmPage($t)
const {
  selected, ruleId, activeCounts, statusError, listError, loading, busy, creating,
  loadingMore, loadMoreError, hasMore, load, loadCounts, loadMore, select, showAllRecords, remove, run, create,
  reloadLoaded, metricAvailable, metricWritable, metricRules, metricTotal, toggleMetricRule, removeMetricRule,
} = useDeviceAlarmWorkspace(page)
const {
  rows, total, keyword, submittedKeyword, levelOptions, propertyOptions,
  selectedProductOption, selectedDeviceOption, notifyMethods, notifyLoading, notifyFailed, loadNotifyResources,
  editorOpen, saving, productReloadKey, canAdd, canUpdate, canDelete, canHandle, canSave, editingRow, form,
  updateKeyword, handleSearch, openEdit: editProperty, requestProducts, requestDevices,
  onProductChange, onDeviceChange, onPropertyChange, save, validateNotification,
} = page
const metric = reactive(useMetricAlarmEditor({
  canAdd: () => canAdd.value && metricWritable.value,
  canUpdate: () => canUpdate.value && metricWritable.value,
  levels: () => levelOptions.value,
  validateNotification,
}))
const metricRows = computed(() => metricRules.value.map(rule => ({ rule, row: metricAlarmRow(rule, $t) })))
// 两类规则都查询成功才更新总数，首次失败保持未知，后续失败保留上次结果。
const ruleTotal = ref<number>()
watch([loading, loadingMore], ([pending, appending]) => {
  if (!pending && !appending && !listError.value && !loadMoreError.value) {
    ruleTotal.value = total.value + metricTotal.value
  }
})
const metricPropertyOptions = computed(() => metric.output ? [metricAlarmProperty(metric.output)] : [])
const metricTargetDetails = computed(() => metric.active ? ({
  valid: Boolean(metric.output),
  summary: [$t('DeviceAlarm.metric.metric'), metric.form.source === 'device' ? metric.form.productName : undefined,
    metric.form.targetName, metric.config?.name].filter(Boolean).join(' / '),
  output: metric.output ? [metric.output.name, metric.output.valueType.unit].filter(Boolean).join(' · ') : $t('DeviceAlarm.editor.notSelected'),
  outputLabelKey: 'DeviceAlarm.metric.output',
  targetDescription: $t('DeviceAlarm.metric.targetDescription'),
  triggerDescription: $t('DeviceAlarm.metric.triggerDescription'),
}) : undefined)
watch(editorOpen, open => { if (!open) metric.closeEditor() })
const {
  tableRef: recordTableRef, table: recordTable, error: recordsError, loaded: recordsLoaded,
  status: recordStatus, setStatus: setRecordStatus,
  fields: recordFields, terms: recordTerms, submitted: recordSubmitted, search: searchRecords, reload: loadRecords,
} = useDeviceAlarmRecords(ruleId, $t, undefined, { includeStatusField: false })
const recordStatusOptions = computed(() => [
  { value: 'all' as const, payload: { label: $t('DeviceAlarm.workspace.all') } },
  { value: 'warning' as const, payload: { label: $t('DeviceAlarm.workspace.warning'), dot: 'danger' } },
  { value: 'normal' as const, payload: { label: $t('DeviceAlarm.workspace.normal'), dot: 'muted' } },
])
const history = reactive(useDeviceAlarmHistory())
const handling = reactive(useDeviceAlarmHandling($t, async record => {
  message.success($t('DeviceAlarm.workspace.handledSuccess', { name: record.alarmName || '—' }))
  await refreshRecords()
}, () => canHandle.value))
const { now, pause: pauseClock, resume: resumeClock } = useNow({ interval: 1000, controls: true })
onDeactivated(() => pauseClock())
onActivated(() => resumeClock())
let routeRecordId = ''

watch([() => route.name === alarmRouteName, () => route.query.recordId], ([active, recordId]) => {
  if (!active) return
  const nextRecordId = typeof recordId === 'string' ? recordId : ''
  if (nextRecordId === routeRecordId) return
  const previousRecordId = routeRecordId
  routeRecordId = nextRecordId
  if (nextRecordId) { showAllRecords(); setRecordStatus('all'); recordTerms.value = [{ column: 'id', termType: 'eq', value: nextRecordId }] }
  else recordTerms.value = recordTerms.value.filter(term => !isRouteRecordTerm(term, previousRecordId))
  searchRecords()
}, { immediate: true })

function openEdit(row: DeviceAlarmRow) { if (!busy.value) { metric.closeEditor(); return run(editProperty, row) } }
function editMetric(rule: MetricAlarmRule) {
  if (!canUpdate.value || !metricWritable.value || rule.reference !== 'ready') return
  return run(async () => { editingRow.value = null; const hydration = metric.edit(rule); editorOpen.value = true; await Promise.all([hydration, loadNotifyResources()]) })
}
function changeAlarmSource(value: unknown) {
  if (editingRow.value || metric.editingId || saving.value || metric.saving) return
  if (value === 'metric' && !metric.active) {
    if (!metric.openEditor(form.value)) return
    void onProductChange()
    Object.assign(form.value, defaultCondition({}), { value: undefined, values: undefined, autoRelieve: false, relieveCondition: undefined, productName: undefined })
  } else if (value === 'property' && metric.active) {
    const { name, level, notification } = metric.form
    Object.assign(form.value, { name, level, notification })
    metric.closeEditor()
  }
}
function reportBusinessError(error: unknown) {
  if (error && typeof error === 'object' && 'isAxiosError' in error) return
  const raw = error instanceof Error ? error.message : ''
  message.error(raw && raw !== 'PropertyRules.saveFailed' ? raw : $t('PropertyRules.saveFailed'))
}
function saveRule() {
  if (busy.value) return
  if (!metric.active) { void save().catch(reportBusinessError); return }
  void run(async () => {
    const id = await metric.save()
    if (!id) return
    editorOpen.value = false
    select({ ...metric.form, id, key: `metric:${id}` })
    updateRecordTerms([])
    searchRecords()
    await Promise.all([reloadLoaded(), loadRecords()])
  })
}
const refreshRecords = () => Promise.all([loadRecords(), loadCounts()])
function metricRuleState(rule: MetricAlarmRule) {
  const key = rule.reference === 'unavailable' ? 'unavailable' : !rule.enabled ? 'disabled' : rule.reference === 'inactive' ? 'inactive' : undefined
  return key ? $t(`DeviceAlarm.metric.${key}`) : undefined
}
function toggleMetric(rule: MetricAlarmRule) { if (canUpdate.value && metricWritable.value) void run(() => toggleMetricRule(rule.id, !rule.enabled)) }
const isRouteRecordTerm = (term: ConditionFilterTerm, recordId: string) => term.column === 'id' && term.termType === 'eq' && term.value === recordId
function updateRecordTerms(value: ConditionFilterTerm[]) {
  recordTerms.value = value
  if (route.name !== alarmRouteName || !routeRecordId || value.some(term => isRouteRecordTerm(term, routeRecordId))) return
  routeRecordId = ''
  const query = { ...route.query }
  delete query.recordId
  void router.replace({ query })
}
function openDeviceAlarm(record: DeviceAlarmEvent) {
  const deviceId = alarmDeviceId(record)
  if (deviceId) void router.push(buildIotDeviceDetailPath(resolveIotProjectId(route), deviceId, { tab: 'alarm' }, route))
}
function onRuleScroll(event: Event) {
  if (loadMoreError.value || loading.value || loadingMore.value || !hasMore.value) return
  const target = event.currentTarget as HTMLElement
  if (target.scrollHeight - target.scrollTop - target.clientHeight <= 48) void loadMore()
}
function confirmRemove(row: DeviceAlarmRow, metricRule?: MetricAlarmRule) {
  if (!canDelete.value || (metricRule && !metricWritable.value)) return
  Modal.confirm({
    title: $t('DeviceAlarm.confirm.delete', { name: row.name }),
    okText: $t('DeviceAlarm.action.delete'),
    okType: 'danger',
    cancelText: $t('DeviceAlarm.action.cancel'),
    onOk: () => run(async () => {
      if (!metricRule) { await remove(row); return }
      await removeMetricRule(metricRule.id)
      await loadRecords()
    }),
  })
}
</script>

<style scoped lang="less" src="./DeviceAlarmWorkspace.less"></style>
