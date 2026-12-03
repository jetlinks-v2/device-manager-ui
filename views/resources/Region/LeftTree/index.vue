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
    <a-skeleton v-if="treeLoading" class="directory-state" active />
    <a-result v-else-if="treeFailed" status="warning" :title="$t('Region.weather.regionsUnavailable')">
      <template #extra><a-button @click="handleSearch">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-result>
    <template v-else>
    <a-alert v-if="detailFailed" type="warning" :message="$t('Region.layout.detailUnavailable')">
      <template #action><a-button type="link" @click="retrySelection">{{ $t('Region.weather.retry') }}</a-button></template>
    </a-alert>
    <AutoTree ref="autoTreeRef" v-model:expanded-keys="treeExpandedKeys" class="region-tree" :virtual="true" block-node :show-line="{ showLeafIcon: false }"
      :auto-expand-parent="!!searchValue?.trim()" :selected-keys="selectedKeys" :tree-data="filteredTreeData" :load-data="onLoadData" :draggable="hasPerm && !reordering && !searchValue?.trim()"
      :field-names="{ key: 'id', title: 'name' }" @drop="onDrop" @select="areaSelect">
      <template #title="node">
        <span class="directory-row">
        <a-typography-text class="directory-name" :ellipsis="{ tooltip: displayName(node) }" :content="displayName(node)" />
        <span class="directory-code">{{ node.code }}</span>
        <a-dropdown v-if="hasPerm || canAdd || canDelete" :trigger="['click']">
          <a-button type="text" size="small" :aria-label="$t('Region.layout.actions', { name: displayName(node) })" @click.stop @keydown.stop><AIcon type="MoreOutlined" /></a-button>
          <template #overlay>
            <a-menu @click="onNodeAction($event, node)">
              <a-menu-item v-if="hasPerm" key="edit"><AIcon type="EditOutlined" />{{ $t('LeftTree.index.191696-2') }}</a-menu-item>
              <a-menu-item v-if="canAdd" key="add"><AIcon type="PlusOutlined" />{{ $t('LeftTree.index.191696-3') }}</a-menu-item>
              <a-menu-item v-if="canDelete" key="delete" danger><AIcon type="DeleteOutlined" />{{ $t('LeftTree.index.191696-4') }}</a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
        </span>
      </template>
    </AutoTree>
    </template>
  </SplitterPane>
  <Save v-if="visible" :mode="mode" :data="current" :tree-data="treeData" :area-tree="areaTree" :builtin="builtin" @save="onSave" @close="onClose" />
</template>
<script lang="ts" setup>
import { AutoTree, SplitterPane } from '@jetlinks-web-core/components'
import Save from '../Save/index.vue'
import { useRegionTree } from './useRegionTree'
import { ref, nextTick } from 'vue'
defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ (event: 'select', code?: string, node?: Record<string, any>): void; (event: 'close'): void; (event: 'loading', value: boolean): void }>()
const { builtin, displayName, searchValue, filteredTreeData, treeExpandedKeys, detailFailed, retrySelection, reordering, onAdd, treeData, selectedKeys, onLoadData, onDrop, areaSelect, selectById, visible, mode, current, areaTree, onSave, onClose, openSave, hasPerm, canAdd, canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch } = useRegionTree(emit)
const autoTreeRef = ref<{ scrollTo(options: { key: string }): void }>()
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
.directory-name { flex: 1; min-width: 0; margin: 0; }
</style>
