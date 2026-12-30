<template>
  <SplitterPane padding="var(--space-1, 4px) var(--space-4, 16px) var(--space-3, 12px)" :scroll="false">
    <template #header>
      <span v-if="!compact" class="directory-title">{{ $t('Region.layout.directory') }}</span>
      <j-permission-button type="text" hasPermission="system/Region:add" :tooltip="{ title: $t('LeftTree.index.191696-1') }" :aria-label="$t('LeftTree.index.191696-1')" @click="onAdd()"><AIcon type="PlusOutlined" /></j-permission-button>
    </template>
    <template #toolbar>
      <a-input v-model:value="searchValue" allow-clear :aria-label="$t('LeftTree.index.191696-0')" :placeholder="$t('LeftTree.index.191696-0')">
        <template #prefix><AIcon type="SearchOutlined" /></template>
      </a-input>
    </template>
    <a-skeleton v-if="treeLoading && !treeData.length" class="directory-state" active />
    <a-result v-else-if="treeFailed && !treeData.length" status="warning" :title="$t('Region.weather.regionsUnavailable')">
      <template #extra><a-button @click="handleSearch">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-result>
    <template v-else>
      <a-alert v-if="treeFailed" class="directory-alert" type="warning" :message="$t('Region.weather.regionsUnavailable')">
        <template #action><a-button type="link" @click="handleSearch">{{ $t('Region.weather.retry') }}</a-button></template>
      </a-alert>
      <a-alert v-if="detailFailed" class="directory-alert" type="warning" :message="$t('Region.layout.detailUnavailable')">
        <template #action><a-button type="link" @click="retrySelection">{{ $t('Region.weather.retry') }}</a-button></template>
      </a-alert>
      <AutoTree ref="autoTreeRef" v-model:expanded-keys="treeExpandedKeys" class="region-tree" :aria-busy="treeLoading" :virtual="true" block-node :show-line="treeLines"
        :auto-expand-parent="!!searchValue?.trim()" :selected-keys="selectedKeys" :tree-data="filteredTreeData" :draggable="hasPerm && !reordering && !searchValue?.trim()"
        :field-names="treeFields" @drop="onDrop" @select="areaSelect">
        <template #title="node">
          <span class="directory-row">
            <span class="directory-name" :title="displayName(node)">{{ displayName(node) }}</span>
            <span class="directory-code">{{ node.code }}</span>
            <StatusTag v-if="node.state?.value === 'disabled'" status="disabled" appearance="text" :text="node.state.text" />
            <a-dropdown :trigger="['click']">
              <a-button class="directory-action" type="text" size="small" :aria-label="$t('Region.layout.actions', { name: displayName(node) })" @click.stop @keydown.stop><AIcon type="MoreOutlined" /></a-button>
              <template #overlay>
                <a-menu @click="onNodeAction($event, node)">
                  <a-menu-item key="edit" :disabled="!hasPerm" :title="hasPerm ? undefined : $t('SystemActions.noPermission')">
                    <template #icon><AIcon type="EditOutlined" aria-hidden="true" /></template>
                    {{ $t('LeftTree.index.191696-2') }}
                  </a-menu-item>
                  <a-menu-item key="add" :disabled="!canAdd || node.state?.value === 'disabled'"
                    :title="!canAdd ? $t('SystemActions.noPermission') : node.state?.value === 'disabled' ? $t('Region.layout.disabledParent') : undefined">
                    <template #icon><AIcon type="PlusOutlined" aria-hidden="true" /></template>
                    {{ $t('LeftTree.index.191696-3') }}
                  </a-menu-item>
                  <a-menu-item v-if="node.state" key="state" :disabled="!hasPerm || !!changingStateId"
                    :title="hasPerm ? undefined : $t('SystemActions.noPermission')">
                    <template #icon>
                      <AIcon :type="node.state.value === 'disabled' ? 'CheckCircleOutlined' : 'StopOutlined'" aria-hidden="true" />
                    </template>
                    {{ $t(node.state.value === 'disabled' ? 'Region.state.enable' : 'Region.state.disable') }}
                  </a-menu-item>
                  <a-menu-item key="delete" danger :disabled="!canDelete" :title="canDelete ? undefined : $t('SystemActions.noPermission')">
                    <template #icon><AIcon type="DeleteOutlined" aria-hidden="true" /></template>
                    {{ $t('LeftTree.index.191696-4') }}
                  </a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </span>
        </template>
      </AutoTree>
    </template>
  </SplitterPane>
  <Save
    v-if="visible"
    :key="current.id ?? mode"
    :mode="mode"
    :data="current"
    :tree-data="treeData"
    :builtin="builtin"
    :detail-loading="editLoading"
    :detail-failed="editFailed"
    :can-save="mode === 'edit' ? hasPerm : canAdd"
    @retry="retryEdit"
    @save="onSave"
    @close="onClose"
  />
</template>
<script lang="ts" setup>
import { AutoTree, SplitterPane } from '@jetlinks-web-core/components'
import Save from '../Save/index.vue'
import { useRegionTree } from './useRegionTree'
import { ref, nextTick, watch } from 'vue'
defineProps<{ compact?: boolean }>()
defineOptions({ name: 'RegionDirectory' })
const emit = defineEmits<{
  (event: 'select', code?: string, node?: Record<string, any>): void
  (event: 'close'): void
  (event: 'loading', value: boolean): void
  (event: 'directoryState', state: 'loading' | 'failed' | 'detailFailed' | 'ready'): void
}>()
const {
  builtin, displayName, searchValue, filteredTreeData, treeExpandedKeys, detailFailed, retrySelection,
  reordering, changingStateId, onAdd, treeData, selectedKeys, onDrop, areaSelect, selectById, visible,
  mode, current, editLoading, editFailed, retryEdit, onSave, onClose, openSave, hasPerm, canAdd,
  canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch,
} = useRegionTree(emit)

watch([treeLoading, treeFailed, detailFailed, treeData], () => {
  if (!treeData.value.length && treeLoading.value) emit('directoryState', 'loading')
  else if (!treeData.value.length && treeFailed.value) emit('directoryState', 'failed')
  else emit('directoryState', detailFailed.value ? 'detailFailed' : 'ready')
}, { immediate: true })

const autoTreeRef = ref<{ scrollTo(options: { key: string }): void }>()
const treeFields = { key: 'id', title: 'name' }
const treeLines = { showLeafIcon: false }
async function navigateTo(id: string) {
  await selectById(id)
  await nextTick()
  autoTreeRef.value?.scrollTo({ key: id })
}
defineExpose({ handleSearch, retrySelection, openSave, editSelected, selectById: navigateTo })
</script>
<style scoped lang="less">
.directory-title {
  flex: 1;
  font-weight: 600;
}

.directory-state {
  padding: var(--space-2, 8px) 0;
}

.directory-alert {
  flex: none;
  margin-bottom: var(--space-2, 8px);
}

.directory-code {
  flex: none;
  margin-inline-start: var(--space-1, 4px);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
}

.region-tree {
  flex: 1;
  min-height: 0;
  min-width: 0;
}

.directory-row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  white-space: nowrap;
}

.directory-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.directory-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  min-width: 24px;
  padding: 0;
}
</style>
