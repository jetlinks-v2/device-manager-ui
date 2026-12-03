<template>
  <SplitterPane :padding="0" :scroll="false">
    <template #header>
      <strong v-if="!compact" class="directory-title">{{ $t('Region.layout.directory') }}</strong>
      <j-permission-button hasPermission="system/Region:add" @click="onAdd()"><AIcon type="PlusOutlined" />{{ $t('LeftTree.index.191696-1') }}</j-permission-button>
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
    <NavigationTree v-else v-model:expanded-keys="expandedKeys" :search-value="searchValue" :get-search-text="node => `${displayName(node)} ${node.name} ${node.code}`"
      :selected-keys="selectedKeys" :tree-data="treeData" :load-data="onLoadData" :draggable="hasPerm"
      :field-names="{ key: 'id', title: 'name' }" @update:search-value="searchValue = $event" @drop="onDrop" @select="areaSelect">
      <template #title="node">{{ displayName(node) }}</template>
      <template #node-meta="node"><span class="directory-code">{{ node.code }}</span></template>
      <template #node-suffix="node">
        <a-dropdown v-if="hasPerm || canAdd || canDelete" :trigger="['click']">
          <a-button type="text" size="small" :aria-label="$t('Region.layout.actions', { name: displayName(node) })"><AIcon type="MoreOutlined" /></a-button>
          <template #overlay>
            <a-menu @click="onNodeAction($event, node)">
              <a-menu-item v-if="hasPerm" key="edit"><AIcon type="EditOutlined" />{{ $t('LeftTree.index.191696-2') }}</a-menu-item>
              <a-menu-item v-if="canAdd" key="add"><AIcon type="PlusOutlined" />{{ $t('LeftTree.index.191696-3') }}</a-menu-item>
              <a-menu-item v-if="canDelete" key="delete" danger><AIcon type="DeleteOutlined" />{{ $t('LeftTree.index.191696-4') }}</a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
      </template>
    </NavigationTree>
  </SplitterPane>
  <Save v-if="visible" :mode="mode" :data="current" :tree-data="treeData" :area-tree="areaTree" :builtin="builtin" @save="onSave" @close="onClose" />
</template>
<script lang="ts" setup>
import { NavigationTree, SplitterPane } from '@jetlinks-web-core/components'
import Save from '../Save/index.vue'
import { useRegionTree } from './useRegionTree'
defineProps<{ compact?: boolean }>()
const emit = defineEmits(['select', 'close'])
const { builtin, displayName, searchValue, onAdd, treeData, expandedKeys, selectedKeys, onLoadData, onDrop, areaSelect, visible, mode, current, areaTree, onSave, onClose, openSave, hasPerm, canAdd, canDelete, onNodeAction, editSelected, treeLoading, treeFailed, handleSearch } = useRegionTree(emit)
defineExpose({ openSave, editSelected })
</script>
<style scoped>
.directory-title { flex: 1; }
.directory-state { padding: var(--space-4, 16px); }
.directory-code { color: var(--ink-2); font-size: var(--fs-12); }
</style>
