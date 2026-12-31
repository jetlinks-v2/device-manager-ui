<template>
  <DefineIdentity v-slot="{ record }">
    <div class="device-results__identity">
      <div class="device-results__name-row">
        <EntityNameLink
          class="device-results__name"
          :text="record.name"
          :tooltip="[record.name, deviceTime(record.createdAt) && t('UnifiedDeviceList.createdOn', { time: deviceTime(record.createdAt) })].filter(Boolean).join(' · ')"
          data-translate
          @click="openDetail(record)"
        />
        <RegistryComponent page-code="device/Instance" code="name-badges" :record="record" />
        <a-tag v-if="model.showCategory && model.categoryLabels[record.category]" :title="model.categoryLabels[record.category]" :bordered="false">{{ model.categoryLabels[record.category] }}</a-tag>
      </div>
      <small v-if="record.networkAddress || record.identifier" class="device-results__identifier">
        <a-tooltip :title="record.networkAddress || record.identifier"><span>{{ record.networkAddress || record.identifier }}</span></a-tooltip>
        <a-typography-text :copyable="{ text: record.networkAddress || record.identifier }" />
      </small>
    </div>
  </DefineIdentity>
  <DefineProduct v-slot="{ record }">
    <div class="device-results__metadata">
      <a-tooltip :title="[record.productName, deviceBrandModel(record)].filter(Boolean).join(' · ')"><span class="device-results__product-name">{{ record.productName || t('UnifiedDeviceList.notConfigured') }}</span></a-tooltip>
      <Access v-if="!splitAccess" :record="record" />
      <small v-else-if="!splitProduct && deviceBrandModel(record)"><j-ellipsis class="device-results__field">{{ deviceBrandModel(record) }}</j-ellipsis></small>
    </div>
  </DefineProduct>
  <DefineAccess v-slot="{ record }">
    <a-tooltip :title="accessHint(record)"><small class="device-results__access"><AIcon :type="deviceAccess(record).gateway ? 'ApartmentOutlined' : 'ApiOutlined'" /><span>{{ accessText(record) || t('UnifiedDeviceList.notConfigured') }}</span></small></a-tooltip>
  </DefineAccess>
  <DefineScope v-slot="{ record }">
    <div class="device-results__scope">
      <ScopeItem v-if="model.showArea" :record="record" kind="area" />
      <ScopeItem :record="record" kind="group" />
    </div>
  </DefineScope>
  <DefineScopeItem v-slot="{ record, kind }"><IotDeviceScopeCell :kind="kind" :text="kind === 'area' ? deviceArea(record) : deviceGroup(record, locale)" :value="deviceScopeIds(record, kind)" :options="kind === 'area' ? model.scopeEditor.areas : model.scopeEditor.groups" :allowed="model.scopeEditor.allowed" :disabled="model.scopeEditor.disabled" :loading="model.scopeEditor.loading" :load-error="model.scopeEditor.error" :save="ids => model.scopeEditor.save(record, kind, ids)" /></DefineScopeItem>
  <DefineState v-slot="{ record }">
    <div class="device-results__state">
      <div class="device-results__state-summary">
        <j-permission-button
          class="device-results__state-trigger"
          type="text"
          :has-permission="model.stateAction.allowed"
          :disabled="model.stateAction.disabled || !record.connectionStatus"
          :tooltip="{ title: [statusText(record), stateActionText(record)].join(' · ') }"
          :aria-label="`${record.name} · ${statusText(record)} · ${stateActionText(record)}`"
          @click="$emit('toggle', record)"
        >
          <StatusTag class="device-results__state-tag" :status="statusTone(record)" :bordered="false"><span>{{ statusText(record) }}</span></StatusTag>
        </j-permission-button>
        <a-tooltip v-if="connectionTime(record)" :title="connectionHint(record)"><small class="device-results__duration">{{ duration(record) || deviceTime(connectionTime(record), 'MM-DD HH:mm') }}</small></a-tooltip>
      </div>
      <span v-if="!model.runtime[record.id] || model.runtime[record.id].state === 'loading'" class="device-results__activity-skeleton"><SkeletonText :width="112" :height="12" /></span>
      <a-button v-else-if="model.runtime[record.id].state === 'error'" class="device-results__activity-retry" type="link" size="small" :title="t('UnifiedDeviceList.retryActivity')" @click="$emit('retry-details', [record.id])"><AIcon type="ReloadOutlined" />{{ t('UnifiedDeviceList.activityUnavailable') }}</a-button>
      <a-tooltip v-else :title="activityHint(record)"><small class="device-results__activity"><AIcon type="HistoryOutlined" /><span>{{ activityText(record) }}</span></small></a-tooltip>
    </div>
  </DefineState>
  <DefineRowActions v-slot="{ record }">
    <TableActions>
      <template #trigger="{ open }">
        <a-tooltip :title="open ? undefined : t('components.TableActions.more')">
          <a-button type="text" :aria-label="t('components.TableActions.more')" :aria-expanded="open">
            <AIcon type="EllipsisOutlined" />
          </a-button>
        </a-tooltip>
      </template>
      <TableActionsItem common>
        <j-permission-button
          type="link"
          :has-permission="model.rowActions.canEdit(record)"
          :disabled="model.rowActions.disabled"
          :tooltip="{ title: t('IotDeviceList.action.editShort') }"
          :aria-label="t('IotDeviceList.action.editShort')"
          @click="captureReading(); $emit('edit', record)"
        >
          <AIcon type="EditOutlined" />
        </j-permission-button>
      </TableActionsItem>
      <TableActionsItem>
        <j-permission-button
          type="text"
          :has-permission="model.rowActions.canToggle(record)"
          :disabled="model.rowActions.disabled || !record.connectionStatus"
          @click="$emit('toggle', record)"
        >
          <template #icon><AIcon :type="record.connectionStatus === 'disabled' ? 'CheckCircleOutlined' : 'StopOutlined'" /></template>
          {{ stateActionText(record) }}
        </j-permission-button>
      </TableActionsItem>
      <TableActionsItem separated>
        <j-permission-button
          type="text"
          danger
          :has-permission="model.rowActions.canDeletePermission(record)"
          :disabled="model.rowActions.disabled || !model.rowActions.canDelete(record)"
          :tooltip="deleteTooltip(record)"
          @click="$emit('remove', record)"
        >
          <template #icon><AIcon type="DeleteOutlined" /></template>
          {{ t('IotDeviceList.action.deleteShort') }}
        </j-permission-button>
      </TableActionsItem>
    </TableActions>
  </DefineRowActions>
  <DefineChannel v-slot="{ record }">
    <SkeletonText v-if="model.details[record.id] === 'loading' || (model.hasDetailEnrich && !model.details[record.id])" :width="40" :height="14" />
    <a-tooltip v-else-if="model.details[record.id] === 'error'" :title="t('UnifiedDeviceList.retry')">
      <a-button class="device-results__retry" type="link" size="small" :aria-label="t('UnifiedDeviceList.retry')" @click="$emit('retry-details', [record.id])"><AIcon type="ReloadOutlined" /></a-button>
    </a-tooltip>
    <span v-else class="device-results__channel-count">{{ record.channelNumber ?? '—' }}</span>
  </DefineChannel>
  <DefineEmpty>
    <div class="device-results__empty">
      <a-result v-if="model.error" status="error" :title="t(model.activeType === 'gateway' ? 'UnifiedDeviceList.gatewayLoadFailed' : 'UnifiedDeviceList.loadFailed')" :sub-title="model.error"><template #extra><a-button @click="$emit('refresh')">{{ t('UnifiedDeviceList.refresh') }}</a-button></template></a-result>
      <CloudEmpty v-else-if="!model.loading" :search="model.hasSearch" :search-name="model.categoryLabels[model.activeType] || t('UnifiedDeviceList.device')"><template #default><slot name="empty-actions" /></template></CloudEmpty>
    </div>
  </DefineEmpty>
  <SplitterPane class="device-results" :scroll="false" :padding="0">
    <template #header><slot name="header" /></template>
    <a-alert v-if="model.error && model.rows.length" type="error" show-icon :message="model.error"><template #action><a-button type="link" @click="$emit('refresh')">{{ t('UnifiedDeviceList.refresh') }}</a-button></template></a-alert>
    <div ref="viewport" class="device-results__viewport" :class="{ 'is-empty': !model.rows.length }" @scroll.capture="tableScroll">
      <div v-if="compact" class="device-results__cards">
        <div class="device-results__select-loaded" :style="{ height: headerHeight + 'px' }"><a-checkbox :checked="allLoaded" :indeterminate="partlyLoaded" :disabled="!model.rows.length || model.loading" @change="toggleLoaded">{{ t('UnifiedDeviceList.selectLoaded', { count: model.rows.length }) }}</a-checkbox></div>
        <VirtualScroll v-if="model.rows.length" ref="cards" class="device-results__card-scroll" :data="model.rows" :item-height="cardHeight" @range-change="cardRange" @reach-bottom="more">
          <template #renderItem="record">
            <article class="device-results__card" :class="{ 'is-selected': model.selectedIds.includes(record.id) }">
              <div class="device-results__card-heading"><a-checkbox :checked="model.selectedIds.includes(record.id)" :aria-label="t('UnifiedDeviceList.selectDevice', { name: record.name })" @change="selectOne(record.id)" /><Identity :record="record" /><State :record="record" /></div>
              <div class="device-results__card-details"><div class="device-results__card-product"><Product :record="record" /><span v-if="model.showChannel && ['gateway', 'video'].includes(model.activeType)" class="device-results__channel">{{ t('UnifiedDeviceList.channel') }} <Channel :record="record" /></span></div></div>
              <div v-if="model.activeType === 'gateway' && model.monitorCell" class="device-results__card-monitor"><component :is="model.monitorCell" :snapshot="model.monitorMetrics[record.id]" /></div>
              <div v-if="record.latestValues !== undefined" class="device-results__card-monitor device-results__card-latest"><DeviceLatestValues :values="record.latestValues" :now="now" /></div>
              <div class="device-results__card-scope"><Scope :record="record" /></div>
              <footer class="device-results__card-actions"><RowActions :record="record" /></footer>
            </article>
          </template>
        </VirtualScroll>
        <UnifiedDeviceResultsSkeleton
          v-else-if="model.loading"
          compact
          :columns="columns"
          :card-height="cardHeight"
          :header-height="headerHeight"
          :show-monitor="model.activeType === 'gateway' && Boolean(model.monitorCell)"
          :show-area="model.showArea"
        />
        <Empty v-else />
      </div>
      <UnifiedDeviceResultsSkeleton
        v-else-if="model.loading && !model.rows.length"
        :columns="columns"
        :row-height="tableRowHeight"
        :header-height="headerHeight"
        :selection-width="deviceListSelectionWidth"
        :show-monitor="model.activeType === 'gateway' && Boolean(model.monitorCell)"
        :show-area="model.showArea"
      />
      <a-config-provider v-else :theme="tableTheme">
        <VirtualTable :key="tableRowHeight" ref="table" size="middle" row-key="id" :columns="columns" :data-source="model.rows" :pagination="false" :row-selection="rowSelection" :scroll="tableScrollConfig" :virtual="{ itemHeight: tableRowHeight, overscan: 3, threshold: 1 }" :custom-row="() => ({ style: { height: `${tableRowHeight}px` } })" :custom-header-row="() => ({ style: { height: headerHeight + 'px' } })">
          <template #headerCell="{ column }">
            <div class="device-results__heading">
              <span :title="column.title">{{ column.title }}</span>
              <DocumentHelp v-if="column.key === 'status'" code="iot-user-device-list" help-key="list.status" />
            </div>
          </template>
          <template #emptyText><Empty /></template>
          <template #bodyCell="{ column, record }">
            <Identity v-if="column.key === 'name'" :record="record" />
            <State v-else-if="column.key === 'status'" :record="record" />
            <DeviceLatestValues v-else-if="column.key === 'latest'" :values="record.latestValues || []" :now="now" />
            <Product v-else-if="column.key === 'product'" :record="record" />
            <Access v-else-if="column.key === 'access'" :record="record" />
            <j-ellipsis v-else-if="column.key === 'manufacturer' || column.key === 'model'" class="device-results__field" :class="{ 'is-unconfigured': !record[productField[column.key]] }">
              {{ record[productField[column.key]] || t('UnifiedDeviceList.notConfigured') }}
            </j-ellipsis>
            <Scope v-else-if="column.key === 'scope'" :record="record" />
            <ScopeItem v-else-if="column.key === 'area' || column.key === 'group'" :record="record" :kind="column.key === 'area' ? 'area' : 'group'" />
            <component v-else-if="column.key === 'monitor' && model.monitorCell" :is="model.monitorCell" :snapshot="model.monitorMetrics[record.id]" />
            <Channel v-else-if="column.key === 'channel'" :record="record" />
            <RowActions v-else-if="column.key === 'action'" :record="record" />
          </template>
        </VirtualTable>
      </a-config-provider>
    </div>
    <template #footer>
      <div class="device-results__footer" aria-live="polite">
        <span v-if="model.total !== undefined">{{ t('UnifiedDeviceList.loadedCount', { loaded: model.rows.length, total: model.total }) }}</span><SkeletonText v-else-if="model.loading || model.totalLoading" :width="104" /><span v-else />
        <div class="device-results__load-action"><span v-if="model.appendError" role="alert" class="device-results__append-error">{{ t(model.activeType === 'gateway' ? 'UnifiedDeviceList.gatewayLoadFailed' : 'UnifiedDeviceList.loadFailed') }}</span><span v-else-if="model.selectedIds.length" class="device-results__loaded-hint">{{ t('UnifiedDeviceList.loadedOnly') }}</span><span v-else-if="model.total !== undefined && !model.hasMore">{{ t('UnifiedDeviceList.allLoaded') }}</span>
          <a-button v-if="model.hasMore && !model.error" type="link" :loading="model.loadingMore" :disabled="model.loading" @click="$emit('load-more')">{{ t(model.appendError ? 'UnifiedDeviceList.retry' : 'UnifiedDeviceList.loadMore') }}</a-button>
        </div>
      </div>
    </template>
  </SplitterPane>
</template>
<script setup lang="ts">
import TableActions, { TableActionsItem } from '@jetlinks-web-core/components/TableActions'
import JPermissionButton from '@jetlinks-web-core/components/PermissionButton'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { computed, h, toRef } from 'vue'
import { Checkbox } from 'ant-design-vue'
import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context'
import { createReusableTemplate, useNow } from '@vueuse/core'
import { formatDeviceSessionDuration, formatDeviceSessionTimestamp } from '@jetlinks-web-core/components/RuntimeDiagnostics'
import { useI18n } from 'vue-i18n'
import { EntityNameLink, SplitterPane, VirtualScroll, VirtualTable } from '@jetlinks-web-core/components'
import type { UnifiedDevice } from '../../../../deviceListProvider'
import { deviceAccess, deviceArea, deviceBrandModel, deviceConnectionTime, deviceGroup, deviceListColumns, deviceListSelectionWidth, deviceListTableWidth, deviceScopeIds, deviceTime, type UnifiedDeviceResultsModel } from './deviceListPresentation'
import { useDeviceListViewport } from './useDeviceListViewport'
import IotDeviceScopeCell from '../../../../components/IotDeviceScopeCell.vue'
import DeviceLatestValues from '../components/DeviceLatestValues.vue'
import UnifiedDeviceResultsSkeleton from './UnifiedDeviceResultsSkeleton.vue'
import SkeletonText from '@jetlinks-web-core/components/SkeletonText'
import StatusTag, { type StatusTagStatus } from '@jetlinks-web-core/components/StatusTag/index.vue'
import type { DeviceScopeKind } from './deviceListPresentation'

const props = defineProps<{ model: UnifiedDeviceResultsModel }>()
const emit = defineEmits<{
  'selection-change': [ids: string[]]; 'visible-change': [ids: string[]]; 'reading-change': [index: number, offset: number]
  'load-more': []; refresh: []; detail: [device: UnifiedDevice]; 'retry-details': [ids: string[]]
  edit: [device: UnifiedDevice]; toggle: [device: UnifiedDevice]; remove: [device: UnifiedDevice]
}>()
const { t, locale } = useI18n()
const now = useNow({ interval: 60000 })
const more = () => { if (!props.model.appendError) emit('load-more') }
const { viewport, table, cards, compact, availableWidth, tableRowHeight, cardHeight, headerHeight, bodyHeight, tableScroll, cardRange, captureReading } = useDeviceListViewport(toRef(props, 'model'), {
  visible: ids => emit('visible-change', ids), reading: (index, offset) => emit('reading-change', index, offset), more,
})
function openDetail(record: UnifiedDevice) { captureReading(); emit('detail', record) }
const columns = computed(() => deviceListColumns(props.model, t, availableWidth.value))
const productField: Record<string, keyof UnifiedDevice> = { manufacturer: 'productManufacturer', model: 'productModel' }
const splitProduct = computed(() => columns.value.some(column => column.key === 'manufacturer'))
const splitAccess = computed(() => !compact.value && columns.value.some(column => column.key === 'access'))
const tableWidth = computed(() => deviceListTableWidth(columns.value))
const tableScrollConfig = computed(() => (props.model.rows.length ? { x: tableWidth.value, y: bodyHeight.value } : undefined))
const tableTheme: ThemeConfig = { components: { Table: { borderRadiusLG: 0, colorBorderSecondary: 'var(--line)' } } }
const allLoaded = computed(() => !!props.model.rows.length && props.model.rows.every(row => props.model.selectedIds.includes(row.id)))
const partlyLoaded = computed(() => !allLoaded.value && props.model.selectedIds.length > 0)
function toggleLoaded() { emit('selection-change', allLoaded.value ? [] : props.model.rows.map(row => row.id)) }
function selectOne(id: string) { emit('selection-change', props.model.selectedIds.includes(id) ? props.model.selectedIds.filter(key => key !== id) : [...props.model.selectedIds, id]) }
const rowSelection = computed(() => ({
  selectedRowKeys: props.model.selectedIds, preserveSelectedRowKeys: true, columnWidth: deviceListSelectionWidth,
  columnTitle: h(Checkbox, { checked: allLoaded.value, indeterminate: partlyLoaded.value, disabled: !props.model.rows.length || props.model.loading,
    'aria-label': t('UnifiedDeviceList.selectLoaded', { count: props.model.rows.length }), onChange: toggleLoaded }),
  onChange: (keys: Array<string | number>) => emit('selection-change', keys.map(String)),
}))
const statusText = (row: UnifiedDevice) => row.connectionStatusText || (row.connectionStatus ? t(`UnifiedDeviceList.${row.connectionStatus}`) : '—')
const statusTone = (row: UnifiedDevice): StatusTagStatus => (
  row.connectionStatus === 'online'
    ? 'success'
    : row.connectionStatus === 'offline'
      ? 'error'
      : row.connectionStatus === 'disabled'
        ? 'disabled'
        : 'default'
)
const stateActionText = (row: UnifiedDevice) => !row.connectionStatus ? t('UnifiedDeviceList.unavailable') : t(row.connectionStatus === 'disabled' ? 'IotDeviceList.action.enableShort' : 'IotDeviceList.action.disableShort')
function deleteTooltip(record: UnifiedDevice) {
  const actions = props.model.rowActions
  // 只有设备状态阻止删除时才解释前置条件，无权限提示由权限按钮负责。
  if (actions.disabled || !actions.canDeletePermission(record) || actions.canDelete(record)) return undefined
  if (!record.connectionStatus) return { title: t('UnifiedDeviceList.unavailable') }
  // 提示向下展开，避免遮挡菜单上方的启停按钮。
  return { title: t('IotDeviceList.message.deleteDisabledOnly'), placement: 'bottomRight' as const }
}
const connectionTime = (row: UnifiedDevice) => deviceConnectionTime(row, props.model.runtime[row.id])
const duration = (row: UnifiedDevice) => formatDeviceSessionDuration(connectionTime(row), now.value.getTime(), String(locale.value), true)
const connectionHint = (row: UnifiedDevice) => [duration(row) && t(`IotDeviceDetail.connectionHealth.segment.${row.connectionStatus === 'online' ? 'onlineDuration' : 'offlineDuration'}`, { duration: duration(row) }), t(row.connectionStatus === 'online' ? 'UnifiedDeviceList.connectedAt' : 'UnifiedDeviceList.disconnectedAt', { time: deviceTime(connectionTime(row)) })].filter(Boolean).join(' · ')
const activityHint = (row: UnifiedDevice) => {
  const time = formatDeviceSessionTimestamp(props.model.runtime[row.id]?.lastActivityAt, String(locale.value))
  return time ? `${t('UnifiedDeviceList.recentActivity')} · ${time}` : t('UnifiedDeviceList.activityUnknown')
}
const activityText = (row: UnifiedDevice) => {
  const time = props.model.runtime[row.id]?.lastActivityAt
  const elapsed = time ? formatDeviceSessionDuration(time, now.value.getTime(), String(locale.value), true) : undefined
  return elapsed ? t('UnifiedDeviceList.activeAgo', { duration: elapsed }) : time ? deviceTime(time, 'MM-DD HH:mm') : t('UnifiedDeviceList.activityUnknown')
}
const accessText = (row: UnifiedDevice) => deviceAccess(row).gateway ? t('UnifiedDeviceList.viaGateway', { name: deviceAccess(row).gateway }) : deviceAccess(row).text
const accessHint = (row: UnifiedDevice) => [accessText(row), deviceAccess(row).gateway && deviceAccess(row).detail, deviceBrandModel(row)].filter(Boolean).join(' · ')
const [DefineIdentity, Identity] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineProduct, Product] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineAccess, Access] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineScope, Scope] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineScopeItem, ScopeItem] = createReusableTemplate<{ record: UnifiedDevice; kind: DeviceScopeKind }>()
const [DefineState, State] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineRowActions, RowActions] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineChannel, Channel] = createReusableTemplate<{ record: UnifiedDevice }>()
const [DefineEmpty, Empty] = createReusableTemplate()
</script>
<style scoped lang="less">
.device-results {
  --splitter-pane-header-padding: 0 0 12px 0;
  --splitter-pane-footer-padding: 12px 0 0 0;
}
.device-results__viewport { flex:1; min-width:0; min-height:0; overflow:hidden; }
.device-results__viewport.is-empty { overflow-y:auto; }
.device-results :deep(.ant-table-body), .device-results__card-scroll { overscroll-behavior:contain; }
// 空态占位以表体实际可视宽度为上限，避免滚动条宽度估算造成假溢出。
.device-results :deep(.ant-table-empty .ant-table-body) { container-type:inline-size; }
.device-results :deep(.ant-table-placeholder .ant-table-expanded-row-fixed) { max-inline-size:100cqi; }
.device-results :deep(.ant-table-wrapper .ant-table-thead > tr > :is(th, td)) {
  padding: 0 12px;
  background: var(--shell-table-head-bg, transparent);
  color: var(--shell-table-head-ink, var(--shell-ink-muted, #8f959e));
  font-size: 12.5px;
  font-weight: 500;
  line-height: 1.4;
  border-bottom: 1px solid var(--shell-divider, #eff0f1);
}
.device-results :deep(.ant-table-thead > tr > :is(.ant-table-cell-fix-left, .ant-table-cell-fix-right)) { background:var(--shell-surface-solid, var(--jet-theme-bg-container)); }
.device-results :deep(.ant-table-thead > tr > :is(th, td)::before) { display:none; }
.device-results__heading { display:flex; align-items:center; gap:4px; }
.device-results__heading > span:first-child, .device-results__identifier > span:first-child, .device-results__state-tag > span {
  min-width:0;
  overflow:hidden;
  text-overflow:ellipsis;
  white-space:nowrap;
}
/* 只处理数据行，不给虚拟占位行、测量行和空态添加间距。 */
.device-results :deep(.ant-table-wrapper .ant-table-tbody > tr:where(.ant-table-row) > td) {
  padding: 14px 12px;
  font-size: 14px;
  line-height: 1.5;
  border-bottom: 1px solid var(--shell-control-bg, #f2f3f5);
}
.device-results :deep(.ant-table-wrapper .ant-table-tbody > tr.ant-table-row:last-child > td) { border-bottom:0; }
.device-results :deep(.ant-table-wrapper .ant-table-tbody > tr.ant-table-row:hover > td),
.device-results :deep(.ant-table-wrapper .ant-table-tbody > tr.ant-table-row > td.ant-table-cell-row-hover) { background:var(--shell-table-row-hover, #fafbfc); }
.device-results :deep(.ant-table-wrapper .ant-table-tbody > tr.ant-table-row.ant-table-row-selected > td),
.device-results__card.is-selected { background:var(--shell-table-row-selected, #f7faff); }
/* 多行内容靠行高居中，保留虚拟行的固定尺寸。 */
.device-results :deep(.ant-table-wrapper .ant-table-tbody > tr.ant-table-row > td:has(.device-results__identity, .device-results__state, .device-latest-values)) { padding-block:10px; }
.device-results :deep(.ant-table-wrapper .ant-table tr > .ant-table-selection-column) { padding-inline-start:4px; text-align:start; }
.device-results :deep(.ant-table-wrapper .ant-table tr > .ant-table-cell-fix-right) { padding-inline:6px; }
.device-results :deep(.table-actions) { gap:4px; }
.device-results :deep(.table-actions .ant-btn), .device-results__retry.ant-btn {
  display:inline-flex;
  align-items:center;
  justify-content:center;
  width:32px;
  height:32px;
  padding:0;
  border-radius:50%;
}
.device-results :deep(.table-actions .ant-btn-text:not(:disabled)) { color:var(--shell-ink-2, #4a5568); background:transparent; }
.device-results :deep(.table-actions .ant-btn-text:not(:disabled):hover) { background:var(--shell-control-bg, #eff3f7); }
.device-results :deep(.table-actions .ant-btn-link:not(.ant-btn-dangerous):not(:disabled):is(:hover, :focus-visible)) { background:var(--shell-accent-sky-bg, #edf8fe); color:var(--shell-accent-sky-ink-hover, #035f94); }
.device-results__cards { display:flex; flex-direction:column; height:100%; min-height:0; container:device-cards / inline-size; }
.device-results__select-loaded { flex:none; display:flex; align-items:center; font-variant-numeric:tabular-nums; }
.device-results__select-loaded > .ant-checkbox-wrapper { align-items:center; min-height:44px; }
.device-results__card-scroll { flex:1 1 0; min-height:0; }
.device-results__card {
  height:100%;
  box-sizing:border-box;
  padding:8px 4px;
  border-bottom:1px solid var(--shell-divider, #eff0f1);
  display:flex;
  flex-direction:column;
  gap:6px;
  font-size:14px;
  line-height:1.5;
}
.device-results__card-heading { display:grid; grid-template-columns:44px minmax(0, 1fr) minmax(0, 42%); gap:6px; align-items:start; min-width:0; }
.device-results__card-heading > .ant-checkbox-wrapper { display:flex; justify-content:center; align-items:center; height:44px; }
.device-results__card-heading > .device-results__state { text-align:end; min-width:0; }
.device-results__card-details, .device-results__card-scope, .device-results__card-monitor { margin-inline-start:50px; min-width:0; }
.device-results__card-scope { margin-top:auto; }
.device-results__card-actions { display:flex; justify-content:flex-end; align-items:center; flex:0 0 44px; }
.device-results__card-scope > .device-results__scope { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; align-items:center; }
.device-results__card-scope :deep(.inline-edit-surface__anchor) { width:100%; }
.device-results__card :deep(.device-scope-cell), .device-results__card .device-results__name, .device-results__card :deep(.device-results__state-trigger) { min-height:44px; }
.device-results__card-actions :deep(.table-actions .ant-btn), .device-results__card .device-results__retry { width:44px; height:44px; }
.device-results__identity { min-width:0; width:100%; }
.device-results__name-row { display:flex; align-items:center; gap:6px; min-width:0; }
.device-results__name { min-width:0; }
.device-results__name-row :deep(.ant-tag) { flex-shrink:0; max-width:45%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; margin-inline-end:0; font-size:12px; border-radius:6px; background:var(--shell-control-bg, #f2f2f2); color:var(--shell-ink-2, var(--jet-theme-text-secondary)); }
.device-results__metadata { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-results small { display:block; margin-top:3px; line-height:1.5; color:var(--jet-theme-text-secondary); font-size:12px; font-weight:400; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-results small.device-results__identifier {
  display: flex;
  align-items: center;
  overflow: visible;
  font-family: var(--font-mono, monospace);
  font-variant-numeric: tabular-nums;
  color: var(--shell-ink-muted, var(--jet-theme-text-secondary));
}
.device-results__identifier :deep(.ant-typography) { flex:none; font:inherit; }
.device-results__card .device-results__identity:has(.device-results__identifier) { position:relative; box-sizing:border-box; padding-inline-end:44px; }
.device-results__card .device-results__identifier :deep(.ant-typography-copy) {
  position:absolute;
  inset-inline-end:0;
  inset-block-end:0;
  display:grid;
  place-items:center;
  width:44px;
  height:44px;
  margin:0;
}
@media (hover:hover) and (pointer:fine) {
  .device-results__identity:not(:hover):not(:focus-within) :deep(.ant-typography-copy:not(.ant-typography-copy-success)) { opacity:0; }
}
.device-results__metadata > span { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-results__product-name { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-results__field { min-width:0; max-width:100%; white-space:normal; }
.device-results__field.is-unconfigured { color:var(--jet-theme-text-secondary); }
.device-results small.device-results__access, .device-results small.device-results__activity { display:flex; align-items:center; gap:5px; }
.device-results__activity-skeleton { display:flex; align-items:center; height:18px; margin-top:3px; }
.device-results__card .device-results__activity-skeleton { justify-content:flex-end; }
.device-results__access > .anticon, .device-results__activity > .anticon { flex:none; }
.device-results__access > span:last-child, .device-results__activity > span:last-child { min-width:0; overflow:hidden; text-overflow:ellipsis; }
.device-results__card-product { display:flex; align-items:center; gap:8px; min-width:0; color:var(--jet-theme-text); }
.device-results__card-product > .device-results__metadata { flex:1; }
.device-results__channel-count { font-variant-numeric:tabular-nums; }
.device-results__channel { display:flex; align-items:center; gap:4px; white-space:nowrap; flex-shrink:0; font-size:12px; color:var(--jet-theme-text-secondary); }
.device-results__card-monitor { flex:none; padding-top:4px; }
.device-results__card-latest { flex:1 1 auto; min-height:0; overflow:auto; overscroll-behavior:contain; }
.device-results__scope { display:flex; flex-direction:column; gap:3px; min-width:0; }
.device-results__state-summary { display:flex; align-items:center; gap:8px; min-width:0; }
.device-results__state-tag { min-width:0; max-width:100%; }
/* PermissionButton 在启用提示或禁用时可能由 Tooltip 包装。 */
.device-results__state-summary :deep(.device-results__state-trigger.ant-btn) {
  display:inline-flex;
  min-width:0;
  max-width:100%;
  height:auto;
  align-items:center;
  padding:0;
  border:0;
  border-radius:var(--r-pill, 999px);
  background:transparent;
  transition:filter var(--duration-fast, 160ms) var(--ease-out, ease);
}
.device-results__state-summary :deep(> :first-child) { flex:none; min-width:0; max-width:100%; }
.device-results__state-summary:has(.device-results__duration) :deep(> :first-child) { max-width:65%; }
.device-results__state-summary :deep(.device-results__state-trigger:not(:disabled):hover) { filter:brightness(0.95); }
.device-results small.device-results__duration { margin-top:0; }
.device-results__activity-retry { display:flex; align-items:center; gap:4px; min-width:0; max-width:100%; height:20px; padding:0; overflow:hidden; font-size:12px; color:var(--jet-theme-text-secondary); }
.device-results__activity-retry > .anticon { flex:none; }
.device-results :deep(:is(.ant-btn, .ant-typography-copy):focus-visible) { outline:2px solid var(--shell-input-focus-border, #111113); outline-offset:2px; }
@media (prefers-reduced-motion:reduce) {
  .device-results__state-summary :deep(.device-results__state-trigger.ant-btn) { transition:none; }
}
.device-results__state small { font-variant-numeric:tabular-nums; }
.device-results__card .device-results__activity-retry { margin-inline-start:auto; }
.device-results__activity-retry :deep(> span:last-child) { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-results__card-latest :deep(.device-latest-values__time),
.device-results__card-latest :deep(.device-latest-values > .ant-btn) { min-height:44px; align-items:center; }
.device-results__card-heading .device-results__state-summary { justify-content:flex-end; }
@container device-cards (max-width:420px) {
  .device-results__card-heading { grid-template-columns:44px minmax(0, 1fr); }
  .device-results__card-heading > .device-results__state { grid-column:2; display:grid; grid-template-columns:minmax(0, 52%) minmax(0, 1fr); align-items:center; gap:8px; text-align:start; }
  .device-results__card-heading .device-results__state-summary { justify-content:flex-start; }
  .device-results__card .device-results__activity-retry { height:44px; }
  .device-results__card .device-results__state > small { margin-top:0; justify-content:flex-end; }
}
.device-results__empty { box-sizing:border-box; width:100%; padding:32px 16px; min-height:200px; }
.device-results__footer { width:100%; min-height:32px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; font-size:12px; color:var(--jet-theme-text-secondary); font-variant-numeric:tabular-nums; }
.device-results__load-action { display:flex; align-items:center; gap:8px; min-width:0; margin-inline-start:auto; }
.device-results__load-action > span { overflow-wrap:anywhere; }
.device-results__load-action > .ant-btn { flex:none; padding-inline:0; font-size:12px; }
.device-results__append-error { color:var(--jet-theme-color-error, var(--err)); }
@media(max-width:600px) {
  .device-results__loaded-hint { display:none; }
  .device-results__load-action > .ant-btn { min-height:44px; }
}
</style>
