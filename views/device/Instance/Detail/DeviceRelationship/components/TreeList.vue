<template>
  <div class="tree-list">
    <!-- 顶部控制区域 -->
    <div class="tree-header" v-if="showViewToggle || $slots['header-extra']">
      <div class="header-left">
        <!-- 视图切换控制 -->
        <div class="view-controls" v-if="showViewToggle">
          <a-radio-group v-model:value="currentView" button-style="solid" @change="handleViewChange">
            <a-radio-button value="tree">{{ t('DeviceRelationship.TreeList.234567-0') }}</a-radio-button>
            <a-radio-button value="flat">{{ t('DeviceRelationship.TreeList.234567-1') }}</a-radio-button>
          </a-radio-group>
          <a-tooltip :title="t(expandAll ? 'DeviceRelationship.TreeList.collapse' : 'DeviceRelationship.TreeList.expand')">
            <AIcon v-if="currentView === 'tree'" :type="expandAll ? 'MenuFoldOutlined' : 'MenuUnfoldOutlined'" class="list-icon" @click="handleExpandAll"/>
          </a-tooltip>
        </div>
      </div>
      <div class="header-right">
        <!-- 顶部右侧插槽 -->
        <slot name="header-extra"></slot>
      </div>
    </div>

    <!-- 列表内容 -->
    <div class="list-content">
      <!-- 树形视图 -->
      <div v-if="currentView === 'tree'" class="tree-view">
        <AutoTree
          :tree-data="treeNodeData"
          :expanded-keys="expandedKeys"
          :field-names="{ children: 'children', title: 'title', key: 'key' }"
          :show-line="{ showLeafIcon: false }"
          @expand="handleExpand"
          block-node
          :height="400"
        >
          <template #title="{ dataRef }">
            <div class="tree-node-content" :class="{'bind': dataRef.isBind}">
              <span class="node-name">{{ dataRef.title }}</span>
              <div v-if="dataRef.isBind" class="node-actions">
                <slot name="actions" :item="dataRef.originData" :level="dataRef.level"></slot>
              </div>
            </div>
          </template>
        </AutoTree>
      </div>

      <!-- 平铺视图 -->
      <div v-else class="flat-view">
<!--        <div-->
<!--          v-for="item in flatData"-->
<!--          :key="item[keyField]"-->
<!--          class="flat-item"-->
<!--          :class="{ 'sub-sub-item': item.isBind }"-->
<!--        >-->
<!--          <div class="item-content">-->
<!--            <j-ellipsis>-->
<!--              <span class="item-name">{{ item.title }}</span>-->
<!--            </j-ellipsis>-->
<!--          </div>-->
<!--          <div class="item-actions" v-if="item.isBind">-->
<!--            <slot name="actions" :item="item" :level="item.level || 0"></slot>-->
<!--          </div>-->
<!--        </div>-->
        <VirtualScroll :data="flatData" :itemHeight="40">
          <template #renderItem="item">
            <div
                :key="item[keyField]"
                class="flat-item"
                :class="{ 'sub-sub-item': item.isBind }"
            >
              <div class="item-content">
                <j-ellipsis>
                  <span class="item-name">{{ item.title }}</span>
                </j-ellipsis>
              </div>
              <div class="item-actions" v-if="item.isBind">
                <slot name="actions" :item="item" :level="item.level || 0"></slot>
              </div>
            </div>
          </template>
        </VirtualScroll>
      </div>

      <!-- 无数据状态 -->
      <div v-if="!treeData.length && !loading" class="empty-state">
        <slot name="empty">
          <div class="empty-text">{{ t('DeviceRelationship.TreeList.234567-2') }}</div>
        </slot>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">

import { useDeviceRelationshipTree, DeviceRelationshipTreeProps, type DeviceRelationshipTreeEvents } from './useDeviceRelationshipTree'
const props = withDefaults(defineProps<DeviceRelationshipTreeProps>(), {
  loading: false,
  keyField: 'id',
  nameField: 'name',
  showViewToggle: true,
  defaultView: 'tree'
})
const emit = defineEmits<DeviceRelationshipTreeEvents>()
const { t, currentView, expandedKeys, expandAll, treeData, treeNodeData, flatData, handleExpand, handleExpandAll, handleViewChange } = useDeviceRelationshipTree(props, emit)

</script>

<style lang="less" scoped src="./DeviceRelationshipTree.less"></style>
