<template>
  <SplitterPane :padding="0" :scroll="false">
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
    <a-alert v-if="treeFailed" type="warning" :message="$t('Region.weather.regionsUnavailable')">
      <template #action><a-button type="link" @click="handleSearch">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-alert>
    <a-alert v-if="detailFailed" type="warning" :message="$t('Region.layout.detailUnavailable')">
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
        <a-dropdown v-if="hasPerm || canAdd || canDelete" :trigger="['click']">
          <a-button type="text" size="small" :aria-label="$t('Region.layout.actions', { name: displayName(node) })" @click.stop @keydown.stop><AIcon type="MoreOutlined" /></a-button>
          <template #overlay>
            <a-menu @click="onNodeAction($event, node)">
              <a-menu-item v-if="hasPerm" key="edit">
                <template #icon><AIcon type="EditOutlined" aria-hidden="true" /></template>
                {{ $t('LeftTree.index.191696-2') }}
              </a-menu-item>
              <a-menu-item v-if="canAdd" key="add" :disabled="node.state?.value === 'disabled'">
                <template #icon><AIcon type="PlusOutlined" aria-hidden="true" /></template>
                {{ $t('LeftTree.index.191696-3') }}
              </a-menu-item>
              <a-menu-item v-if="hasPerm && node.state" key="state" :disabled="changingStateId === node.id">
                <template #icon>
                  <AIcon :type="node.state.value === 'disabled' ? 'CheckCircleOutlined' : 'StopOutlined'" aria-hidden="true" />
                </template>
                {{ $t(node.state.value === 'disabled' ? 'Region.state.enable' : 'Region.state.disable') }}
              </a-menu-item>
              <a-menu-item v-if="canDelete" key="delete" danger>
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
  <Save v-if="visible" :mode="mode" :data="current" :tree-data="treeData" :builtin="builtin" @save="onSave" @close="onClose" />
</template>
<script lang="ts" setup>
import { AutoTree, SplitterPane } from '@jetlinks-web-core/components'
import Save from '../Save/index.vue'
import { useRegionTree } from './useRegionTree'
import { ref, nextTick } from 'vue'
defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ (event: 'select', code?: string, node?: Record<string, any>): void; (event: 'close'): void; (event: 'loading', value: boolean): void }>()
const { builtin, displayName, searchValue, filteredTreeData, treeExpandedKeys, detailFailed, retrySelection, reordering, changingStateId, onAdd, treeData, selectedKeys, onDrop, areaSelect, selectById, visible, mode, current, onSave, onClose, openSave, hasPerm, canAdd, canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch } = useRegionTree(emit)
const autoTreeRef = ref<{ scrollTo(options: { key: string }): void }>()
const treeFields = { key: 'id', title: 'name' }
const treeLines = { showLeafIcon: false }
async function navigateTo(id: string) {
  await selectById(id)
  await nextTick()
  autoTreeRef.value?.scrollTo({ key: id })
}
defineExpose({ openSave, editSelected, selectById: navigateTo })
</script>
<style scoped>
.directory-title { flex: 1; font-weight: 600; }
.directory-state { padding: var(--space-4, 16px); }
.directory-code { color: var(--ink-2); font-size: var(--fs-12); }
.region-tree { flex: 1; min-height: 0; min-width: 0; }
.directory-row { display: flex; align-items: center; gap: var(--space-1, 4px); min-width: 0; white-space: nowrap; }
.directory-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
</style>
