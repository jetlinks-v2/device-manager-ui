<template>
  <j-page-container>
    <main class="device-alarm-page">
      <FullPage flex class="alarm-content">
        <EqualHeightColumns left-width="20rem" right-width="1fr">
          <template #left>
            <section class="alarm-rule-list">
              <a-radio-group v-if="canManageScope" v-model:value="scopeTab" button-style="solid">
                <a-radio-button :value="false">{{ $t('DeviceAlarm.workspace.rules') }}</a-radio-button>
                <a-radio-button :value="true">{{ $t('DeviceAlarm.scope.title') }}</a-radio-button>
              </a-radio-group>
              <ScopeAlarmRules v-if="showScope" :levels="levelOptions" :selected="scopeId" @select="id => scopeId = id" />
              <template v-else>
                <header class="alarm-rule-heading">
                  <div class="alarm-rule-heading__content">
                    <strong>{{ $t('DeviceAlarm.workspace.rules') }}</strong>
                    <span :title="$t('DeviceAlarm.workspace.total', { total: total + metricTotal })">{{ $t('DeviceAlarm.workspace.total', { total: total + metricTotal }) }}</span>
                  </div>
                </header>
                <div class="alarm-rule-search">
                  <a-input :value="keyword" allow-clear :placeholder="$t('DeviceAlarm.workspace.keywordSearch')"
                           :aria-label="$t('DeviceAlarm.workspace.keywordSearch')"
                           @update:value="updateKeyword" @press-enter="handleSearch">
                    <template #prefix><AIcon type="icon-gaojingzhongxin-zhinengsousuo-sousuo" /></template>
                  </a-input>
                </div>
                <button class="alarm-all-records" :class="{ 'is-selected': !selected }" type="button"
                        :aria-pressed="!selected" @click="showAllRecords">
                  <span class="alarm-all-records__icon">
                    <AIcon type="AlertOutlined" aria-hidden="true" />
                  </span>
                  <span class="alarm-all-records__content">
                    <span class="alarm-all-records__title">
                      <strong>{{ $t('DeviceAlarm.workspace.allRecords') }}</strong>
                    </span>
                  </span>
                </button>
                <a-alert v-if="statusError" type="warning" show-icon :message="$t('DeviceAlarm.workspace.statusError')"><template #action><a-button type="link" size="small" @click="loadCounts">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template></a-alert>
                <a-alert v-if="listError" type="error" :message="$t('DeviceAlarm.workspace.listError')"><template #action><a-button @click="load()">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template></a-alert>
                <div class="alarm-scroll" @scroll.passive="onRuleScroll">
                  <a-spin :spinning="loading">
                    <DeviceAlarmRuleCard v-for="{ rule, row } in metricRows" :key="row.key" :row="row"
                                         :selected="selected?.id === row.id" :levels="levelOptions" :active-count="activeCounts?.[rule.id]"
                                         :summary-text="metricRuleSummary(rule, row, $t)" :rule-state="metricRuleState(rule)"
                                         :can-edit="canUpdate && rule.reference === 'ready' && metricWritable" :can-remove="canDelete && metricWritable" :busy="busy"
                                         :state-action="metricWritable && canUpdate && (rule.enabled || rule.reference === 'ready') ? (rule.enabled ? 'disable' : 'enable') : undefined"
                                         @select="select" @edit="editMetric(rule)" @remove="confirmRemove(row, rule)" @toggle="toggleMetric(rule)" />
                    <DeviceAlarmRuleCard v-for="row in rows" :key="row.key" :row="row" :selected="selected?.id === row.id"
                                         :can-edit="canUpdate" :can-remove="canDelete" :levels="levelOptions" :active-count="row.id ? activeCounts?.[row.id] : undefined" :busy="busy"
                                         @select="select" @edit="item => run(() => openEdit(item))" @remove="confirmRemove" />
                    <CloudEmpty v-if="!rows.length && !metricRows.length && !loading && !listError" :description="$t('DeviceAlarm.empty')" />
                    <div v-if="rows.length || metricRows.length" class="alarm-rule-more">
                      <a-spin v-if="loadingMore" size="small" />
                      <template v-else-if="loadMoreError">
                        <span>{{ $t('DeviceAlarm.workspace.loadMoreError') }}</span>
                        <a-button type="link" size="small" @click="loadMore">{{ $t('DeviceAlarm.workspace.retry') }}</a-button>
                      </template>
                      <span v-else-if="!hasMore">{{ $t('DeviceAlarm.workspace.loadedAll') }}</span>
                    </div>
                  </a-spin>
                </div>
                <footer class="alarm-rule-footer">
                  <!-- 操作互斥由 create 内的 run 保证，避免编辑时联动禁用样式导致闪烁。 -->
                  <a-button v-if="canAdd" block class="alarm-rule-create" :loading="creating" @click="create">
                    <template #icon><AIcon type="PlusOutlined" /></template>
                    {{ $t('DeviceAlarm.action.create') }}
                  </a-button>
                </footer>
              </template>
            </section>
          </template>
          <template #right>
            <CloudEmpty v-if="showScope && !scopeId" :description="$t('DeviceAlarm.scope.select')" />
            <section v-else class="alarm-record-list">
              <div class="alarm-record-filter">
                <ConditionFilter :fields="recordFields" :modelValue="recordTerms" :placeholder="$t('DeviceAlarm.workspace.recordSearch')"
                                 @update:modelValue="updateRecordTerms" @change="searchRecords" />
                <a-button :aria-label="$t('DeviceAlarm.metric.refreshRecords')" :title="$t('DeviceAlarm.metric.refreshRecords')" @click="refreshRecords">
                  <template #icon><AIcon type="ReloadOutlined" /></template>
                </a-button>
              </div>
              <a-alert v-if="recordsError" type="error" show-icon :message="$t('DeviceAlarm.workspace.summaryError')"><template #action><a-button @click="loadRecords()">{{ $t('DeviceAlarm.workspace.retry') }}</a-button></template></a-alert>
              <JProTable ref="recordTableRef" :key="recordTable.key" class="alarm-record-table" mode="CARD" row-key="id"
                         :request="recordTable.request" :grid-columns="[1, 2, 3, 3]" :alert-show="false" :body-style="{ padding: 0 }">
                <template #card="record">
                  <DeviceAlarmRecordCard :row="record" :levels="levelOptions" :now="now.getTime()" :can-handle="canHandle"
                                         @handle="handling.show" @history="history.show" @device-alarm="openDeviceAlarm" />
                </template>
              </JProTable>
            </section>
          </template>
        </EqualHeightColumns>
      </FullPage>
      <a-modal :open="history.open" :width="1000" :footer="null" :title="$t('DeviceAlarm.workspace.' + history.history.tab)" destroy-on-close @cancel="history.close">
        <p class="alarm-history-caption">{{ history.selectedRecord?.alarmName }} · {{ history.selectedRecord?.sourceName || history.selectedRecord?.targetName }}</p>
        <DeviceAlarmHistory :state="history.history" :range="history.range" :rule-key="history.selectedRecord?.id || ''"
          @tab="history.changeTab" @range="history.changeRange" @page="history.changePage" @retry="history.loadHistory" />
      </a-modal>
      <DeviceAlarmHandleModal v-if="canHandle" :state="handling" @description="value => handling.description = value" @close="handling.close" @submit="handling.submit" />
      <DeviceAlarmEditorModal v-if="metric.editingId ? canUpdate : canSave" v-model:open="editorOpen" :model="metric.active ? metric.form : form"
        :readonly-scope="Boolean(editingRow || metric.editingId)" :saving="saving || metric.saving"
        :level-options="levelOptions" :product-option="selectedProductOption"
        :device-option="selectedDeviceOption" :product-request="requestProducts" :device-request="requestDevices"
        :property-options="metric.active ? metricPropertyOptions : propertyOptions"
        :target-details="metricTargetDetails" :validation="metric.active ? metric.failure : undefined" :notify-methods="notifyMethods" :notify-loading="notifyLoading" :notify-failed="notifyFailed"
        @retry-methods="loadNotifyResources"
        :product-reload-key="productReloadKey" @product-change="onProductChange" @device-change="onDeviceChange"
        @property-change="onPropertyChange" @save="saveRule">
        <template #target-source>
          <a-form-item v-if="metricAvailable && metricWritable && !editingRow && !metric.editingId" :label="$t('DeviceAlarm.metric.source')">
            <a-radio-group :value="metric.active ? 'metric' : 'property'" :aria-label="$t('DeviceAlarm.metric.source')"
              :disabled="Boolean(editingRow || metric.editingId) || saving || metric.saving" @update:value="changeAlarmSource">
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
  </j-page-container>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, watch } from 'vue'
import { useNow } from '@vueuse/core'
import { message, Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import ConditionFilter, { type ConditionFilterTerm } from '@jetlinks-web-core/components/ConditionFilter'
import DeviceAlarmEditorModal from './components/DeviceAlarmEditorModal.vue'
import DeviceAlarmRuleCard from './components/DeviceAlarmRuleCard.vue'
import DeviceAlarmRecordCard from './components/DeviceAlarmRecordCard.vue'
import DeviceAlarmHandleModal from './components/DeviceAlarmHandleModal.vue'
import DeviceAlarmHistory from './components/DeviceAlarmHistory.vue'
import { useDeviceAlarmWorkspace } from './hooks/useDeviceAlarmWorkspace'
import { useDeviceAlarmRecords } from './hooks/useDeviceAlarmRecords'
import { useDeviceAlarmHistory } from './hooks/useDeviceAlarmHistory'
import { useDeviceAlarmHandling } from './hooks/useDeviceAlarmHandling'
import { defaultCondition } from './conditions'
import { useMetricAlarmEditor } from './hooks/useMetricAlarmEditor'
import { metricAlarmRow, metricAlarmProperty, metricRuleSummary, type MetricAlarmRule } from './metricAlarm'
import { alarmDeviceId } from './workspaceUtils'
import { buildIotDeviceDetailPath, resolveIotProjectId } from '../list/hooks/useIotDeviceRouting'
import type { DeviceAlarmRow } from './types'
import type { DeviceAlarmEvent } from './workspaceTypes'
const ScopeAlarmRules = defineAsyncComponent(() => import('./components/ScopeAlarmRules.vue'))
const MetricAlarmTargetForm = defineAsyncComponent(() => import('./components/metric/MetricAlarmTargetForm.vue'))
const { t: $t } = useI18n()
const route = useRoute()
const router = useRouter()
const alarmRouteName = route.name
const { page, selected, ruleId, activeCounts, statusError, listError, loading, busy, creating,
  loadingMore, loadMoreError, hasMore, load, loadCounts, loadMore, select, showAllRecords, remove, run, create,
  reloadLoaded, metricAvailable, metricWritable, metricRules, metricTotal, toggleMetricRule, removeMetricRule } = useDeviceAlarmWorkspace($t)
const { rows, total, keyword, levelOptions, propertyOptions,
  selectedProductOption, selectedDeviceOption, notifyMethods, notifyLoading, notifyFailed, loadNotifyResources, editorOpen, saving, productReloadKey,
  canAdd, canUpdate, canDelete, canHandle, canSave, canManageScope, editingRow, form, updateKeyword, handleSearch, openEdit: editProperty, requestProducts, requestDevices,
  onProductChange, onDeviceChange, onPropertyChange, save, validateNotification } = page
const metric = reactive(useMetricAlarmEditor({
  canAdd: () => canAdd.value && metricWritable.value, canUpdate: () => canUpdate.value && metricWritable.value,
  levels: () => levelOptions.value, validateNotification,
}))
const metricRows = computed(() => metricRules.value.map(rule => ({ rule, row: metricAlarmRow(rule, $t) })))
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
const scopeTab = ref(false)
const scopeId = ref<string>()
const showScope = computed(() => scopeTab.value && canManageScope.value)
const activeRule = computed(() => showScope.value ? scopeId.value : ruleId.value)
const { tableRef: recordTableRef, table: recordTable, error: recordsError, fields: recordFields, terms: recordTerms,
  search: searchRecords, reload: loadRecords } = useDeviceAlarmRecords(activeRule, $t, undefined, showScope)
const history = reactive(useDeviceAlarmHistory())
const handling = reactive(useDeviceAlarmHandling($t, async record => {
  message.success($t('DeviceAlarm.workspace.handledSuccess', { name: record.alarmName || '—' }))
  await refreshRecords()
}, () => canHandle.value))
const now = useNow({ interval: 1000 })
let routeRecordId = ''

// 新记录定位清除旧范围；普通入口只移除先前由路由注入的 ID，保留用户其他筛选。
watch([
  () => route.name === alarmRouteName,
  () => route.query.recordId,
], ([active, recordId]) => {
  if (!active) return
  const nextRecordId = typeof recordId === 'string' ? recordId : ''
  if (nextRecordId === routeRecordId) return
  if (nextRecordId) scopeTab.value = false
  const previousRecordId = routeRecordId
  routeRecordId = nextRecordId
  if (nextRecordId) {
    showAllRecords()
    recordTerms.value = [{ column: 'id', termType: 'eq', value: nextRecordId }]
  } else {
    recordTerms.value = recordTerms.value.filter(term => !isRouteRecordTerm(term, previousRecordId))
  }
  searchRecords()
}, { immediate: true })

function openEdit(row: DeviceAlarmRow) {
  metric.closeEditor()
  return editProperty(row)
}
function editMetric(rule: MetricAlarmRule) {
  if (!canUpdate.value || !metricWritable.value || rule.reference !== 'ready') return
  return run(async () => {
    editingRow.value = null
    const hydration = metric.edit(rule)
    editorOpen.value = true
    await Promise.all([hydration, loadNotifyResources()])
  })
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
function saveRule() {
  if (!metric.active) { void run(save); return }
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

function refreshRecords() { return Promise.all([loadRecords(), loadCounts()]) }

function metricRuleState(rule: MetricAlarmRule) {
  const key = rule.reference === 'unavailable' ? 'unavailable' : !rule.enabled ? 'disabled'
    : rule.reference === 'inactive' ? 'inactive' : undefined
  return key ? $t(`DeviceAlarm.metric.${key}`) : undefined
}

function toggleMetric(rule: MetricAlarmRule) {
  if (!canUpdate.value || !metricWritable.value) return
  void run(() => toggleMetricRule(rule.id, !rule.enabled))
}

function isRouteRecordTerm(term: ConditionFilterTerm, recordId: string) {
  return term.column === 'id' && term.termType === 'eq' && term.value === recordId
}

function updateRecordTerms(value: ConditionFilterTerm[]) {
  recordTerms.value = value
  if (route.name !== alarmRouteName || !routeRecordId || value.some(term => isRouteRecordTerm(term, routeRecordId))) return
  // 删除或改写定位条件后同步移除 URL 参数，避免缓存页返回时再次注入。
  routeRecordId = ''
  const query = { ...route.query }
  delete query.recordId
  void router.replace({ query })
}

// 沿用当前设备列表入口的详情路由，并直接落到设备告警页签。
function openDeviceAlarm(record: DeviceAlarmEvent) {
  const deviceId = alarmDeviceId(record)
  if (!deviceId) return
  void router.push(buildIotDeviceDetailPath(resolveIotProjectId(route), deviceId, { tab: 'alarm' }, route))
}

function onRuleScroll(event: Event) {
  // 失败后停止自动加载，改由页脚重试，避免同一滚动位置反复触发失败请求。
  if (loadMoreError.value || loading.value || loadingMore.value || !hasMore.value) return
  const target = event.currentTarget as HTMLElement
  if (target.scrollHeight - target.scrollTop - target.clientHeight > 48) return
  void loadMore()
}

function confirmRemove(row: DeviceAlarmRow, metricRule?: MetricAlarmRule) {
  if (!canDelete.value || (metricRule && !metricWritable.value)) return
  Modal.confirm({
    title: $t('DeviceAlarm.confirm.delete', { name: row.name }),
    okText: $t('DeviceAlarm.action.delete'),
    okType: 'danger',
    cancelText: $t('DeviceAlarm.action.cancel'),
    onOk: () => run(async () => {
      if (!metricRule) {
        await remove(row)
        return
      }
      await removeMetricRule(metricRule.id)
      await loadRecords()
    }),
  })
}
</script>

<style scoped lang="less" src="./DeviceAlarmWorkspace.less"></style>
