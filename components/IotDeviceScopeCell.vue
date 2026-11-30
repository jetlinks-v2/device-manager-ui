<template>
  <InlineEditSurface :open="open && allowed" :label="label">
    <template #display="{ contentId }">
      <button v-bind="$attrs" class="device-scope-cell inline-edit-trigger" :class="{ 'is-missing': !text, 'is-editable': allowed }" type="button" :disabled="!allowed || disabled || saving" :aria-label="`${label} · ${text || placeholder}`" :aria-controls="contentId" :aria-expanded="open" @click="changeOpen(true)"><AIcon v-if="showIcon" :type="detailMetaIcons[kind === 'area' ? 'space' : 'group']" /><j-ellipsis class="device-scope-cell__text" :tooltip="{ mouseEnterDelay: 0.5 }">{{ text || placeholder }}</j-ellipsis><span v-if="allowed && !open" class="device-scope-cell__feedback"><SaveFeedback v-if="feedback" :state="feedback" /><AIcon v-else type="EditOutlined" class="inline-edit-trigger__icon" aria-hidden="true" /></span></button>
    </template>
    <template #default="{ ready = true }">
    <span v-if="open" class="device-scope-cell__editor inline-edit-surface" :style="{ fontSize: text ? undefined : '12px' }">
    <AIcon v-if="showIcon" :type="detailMetaIcons[kind === 'area' ? 'space' : 'group']" class="device-scope-cell__prefix" aria-hidden="true" />
    <span class="device-scope-cell__value" :aria-busy="loading">
    <a-tree-select v-if="open" class="device-scope-cell__select" :class="{ 'is-loading': loading }" :value="kind === 'group' ? draft : draft[0]" :open="dropdownOpen && ready" :tree-data="options" :multiple="kind === 'group'" :tree-checkable="kind === 'group'" :tree-check-strictly="kind === 'group'" :max-tag-count="0" :max-tag-placeholder="selectionSummary" :bordered="false" size="small" :show-search="false" :search-value="keyword" tree-default-expand-all tree-node-filter-prop="title" :placeholder="placeholder" :aria-label="label" :disabled="saving || disabled" :loading="loading" :show-arrow="false" :transition-name="''" :choice-transition-name="''" :list-height="224" :dropdown-match-select-width="false" :dropdown-render="renderDropdown" :dropdown-style="{ minWidth: 'min(280px, calc(100vw - 32px))', maxWidth: 'calc(100vw - 32px)' }" @change="selectDraft" @dropdown-visible-change="changeDropdownOpen" @keydown.esc.stop.prevent="changeOpen(false)" @keydown.ctrl.enter.stop.prevent="submit" @keydown.meta.enter.stop.prevent="submit">
    </a-tree-select>
    <span v-if="loading" class="device-scope-cell__loading-value" aria-hidden="true">{{ text || placeholder }}</span>
    </span>
      <span class="device-scope-cell__editor-feedback"><SaveFeedback v-if="feedback" :state="feedback" /></span>
    </span>
    </template>
  </InlineEditSurface>
      <DefineDropdown v-slot="{ menuNode }">
        <div class="device-scope-cell__dropdown">
          <a-input class="device-scope-cell__search" :value="keyword" allow-clear :placeholder="t(kind === 'area' ? 'IotDeviceList.scope.searchArea' : 'IotDeviceList.scope.searchGroup')" :aria-label="t(kind === 'area' ? 'IotDeviceList.scope.searchArea' : 'IotDeviceList.scope.searchGroup')" :disabled="saving" @update:value="changeKeyword" @keydown.esc.stop.prevent="changeOpen(false)" @keydown.ctrl.enter.stop.prevent="submit" @keydown.meta.enter.stop.prevent="submit"><template #prefix><AIcon type="SearchOutlined" /></template></a-input>
          <a-skeleton v-if="loading" active :title="false" :paragraph="{ rows: 3 }" />
          <a-alert v-else-if="loadError" type="error" :message="loadError" />
          <div v-else class="device-scope-cell__options"><component :is="menuNode" /></div>
          <a-typography-text v-if="failure" type="danger" role="alert">{{ failure }}</a-typography-text>
          <div class="device-scope-cell__actions" @mousedown.prevent><a-button v-if="kind === 'group'" class="device-scope-cell__clear" type="text" size="small" :disabled="saving || disabled || loading || !!loadError || !draft.length" @click="selectDraft([])">{{ t('UnifiedDeviceList.clearGroups') }}</a-button><a-button size="small" :disabled="saving" @click="changeOpen(false)">{{ t('Editable.cancel') }}</a-button><a-button v-if="kind === 'group' || failure" type="primary" size="small" :loading="saving" :disabled="!allowed || disabled || loading || !!loadError" @click="submit">{{ t('Editable.save') }}</a-button></div>
        </div>
      </DefineDropdown>
</template>
<script setup lang="ts">
import { computed, h, type VNodeChild } from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import type { TreeSelectProps } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import InlineEditSurface from '@jetlinks-web-core/components/InlineEditSurface'
import SaveFeedback from '@jetlinks-web-core/components/Editable/SaveFeedback.vue'
import { detailMetaIcons } from '@jetlinks-web-core/components/DetailMetaItem'
import { useDeviceScopeCellEditing } from './useDeviceScopeCellEditing'
import type { DeviceScopeKind, DeviceScopeOption } from './deviceScopeTypes'
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ kind: DeviceScopeKind; text: string; value: string[]; options: DeviceScopeOption[]; allowed: boolean; disabled: boolean; loading: boolean; loadError: string; save: (ids: string[]) => Promise<void>; showIcon?: boolean }>(), { showIcon: true })
const emit = defineEmits<{ (event: 'open-change', value: boolean): void }>()
const { t } = useI18n()
const placeholder = computed(() => t(props.kind === 'area' ? 'IotDeviceList.scope.unboundArea' : 'IotDeviceList.scope.unassignedGroup'))
const label = computed(() => t(props.kind === 'area' ? 'UnifiedDeviceList.changeArea' : 'UnifiedDeviceList.changeGroups'))
const selectionSummary = (values: { label?: string }[]) => values.map(item => item.label).join(' / ')
const { open, dropdownOpen, draft, keyword, saving, failure, feedback, changeOpen, changeDropdownOpen, changeKeyword, selectDraft, submit } = useDeviceScopeCellEditing(props, value => emit('open-change', value))
const [DefineDropdown, ScopeDropdown] = createReusableTemplate<{ menuNode?: VNodeChild }>()
const renderDropdown: TreeSelectProps['dropdownRender'] = options => h(ScopeDropdown, { menuNode: options?.menuNode })
</script>
<style scoped>
.device-scope-cell { position:relative; display:flex; align-items:center; gap:calc(var(--space-3)/2); width:100%; min-width:6em; padding:0; border:0; background:transparent; font:inherit; color:inherit; text-align:start; line-height:var(--device-scope-line-height, 20px); }
.device-scope-cell__text { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.device-scope-cell.is-editable { padding-inline-end:var(--space-6,24px); }
.device-scope-cell__feedback { position:absolute; inset-inline-end:2px; }
.device-scope-cell > .anticon { flex:none; font-size:12px; color:var(--jet-theme-text-secondary); }
.device-scope-cell.is-missing { color:var(--jet-theme-text-secondary); font-size:12px; }
.device-scope-cell.is-editable:not(:disabled) { cursor:pointer; }
.device-scope-cell:focus-visible { outline:2px solid var(--jet-theme-primary); outline-offset:3px; }
.device-scope-cell__editor { position:relative; display:flex; align-items:center; gap:calc(var(--space-3)/2); box-sizing:border-box; width:var(--inline-edit-anchor-width, 6em); max-width:calc(100vw - 52px); padding-inline-end:24px; line-height:var(--device-scope-line-height, 20px); }
.device-scope-cell__prefix { flex:none; font-size:12px; color:var(--jet-theme-text-secondary); }
.device-scope-cell__value { position:relative; flex:1; min-width:0; }
.device-scope-cell__select { width:100%; min-width:0; font:inherit; transition:none; }
.device-scope-cell__select.is-loading { opacity:0; }
.device-scope-cell__loading-value { position:absolute; inset:0; display:flex; align-items:center; overflow:hidden; white-space:nowrap; pointer-events:none; }
.device-scope-cell__editor .device-scope-cell__select :deep(.ant-select-selector), .device-scope-cell__editor .device-scope-cell__select :deep(.ant-select-selection-overflow), .device-scope-cell__editor .device-scope-cell__select :deep(.ant-select-selection-overflow-item), .device-scope-cell__editor .device-scope-cell__select :deep(.ant-select-selection-item), .device-scope-cell__editor .device-scope-cell__select :deep(.ant-select-selection-item-content) { font:inherit; transition:none; }
.device-scope-cell__editor .device-scope-cell__select :deep(.ant-select-selector) { height:var(--device-scope-line-height, 20px); padding:0; border:0; }
.device-scope-cell__select :deep(.ant-select-selection-item) { height:auto; margin:0; padding:0; border:0; background:transparent; }
.device-scope-cell__select :deep(.ant-select-selection-item-content) { margin-inline-end:0; }
.device-scope-cell__select :deep(.ant-select-selection-overflow) { flex-wrap:nowrap; }
.device-scope-cell__select :deep(.ant-select-selection-overflow-item-rest) { flex:1; min-width:0; max-width:100%; }
.device-scope-cell__select :deep(.ant-select-selection-overflow-item-suffix) { flex:0 0 0; min-width:0; overflow:hidden; }
.device-scope-cell__select :deep(.ant-select-selection-item),.device-scope-cell__select :deep(.ant-select-selection-placeholder) { padding-inline-end:0; font:inherit; }
.device-scope-cell__editor-feedback { position:absolute; inset-inline-end:2px; top:0; bottom:0; margin-block:auto; height:16px; display:inline-flex; align-items:center; color:var(--jet-theme-text-secondary); font-size:12px; pointer-events:none; }
.device-scope-cell__dropdown { display:flex; flex-direction:column; gap:var(--space-2); max-height:calc(100dvh - 32px); }
.device-scope-cell__search { flex:none; width:calc(100% - var(--space-4)); margin:var(--space-2) var(--space-2) 0; }
.device-scope-cell__options { min-height:0; overflow:auto; }
.device-scope-cell__dropdown > :is(.ant-skeleton,.ant-alert) { padding:var(--space-2); }
.device-scope-cell__actions { display:flex; flex:none; justify-content:flex-end; gap:var(--space-2); padding:var(--space-2); border-top:1px solid var(--line); }
.device-scope-cell__clear { margin-inline-end:auto; }
</style>
