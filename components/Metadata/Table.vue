<template>
  <div :class="{
    'metadata-edit-table-wrapper': true,
    'table-full-screen': isFullscreen,
    'has-groups': openGroup && dataSource.length
  }" ref="tableWrapper">
      <Group
        v-if="dataSource.length && openGroup"
        v-model:activeKey="groupActive.value"
        :options="groupOptions"
        :readonly="readonly"
        :target="target"
        @add="addGroup"
        @delete="groupDelete"
        @edit="groupEdit"
        @change="updateGroupActive"
      />
    <div class="metadata-edit-table-extra">
      <slot name="extra" :isFullscreen="isFullscreen" :fullScreenToggle="toggle"/>
    </div>
    <div ref="tableViewport" class="metadata-edit-table">
      <div class="metadata-edit-table-header" style="height:var(--metadata-table-header-height,50px)" :style="{paddingRight: scrollWidth + 'px'}">
        <Header
          :columns="myColumns"
          :style="{width: tableStyle.width}"
        />
      </div>
      <div class="metadata-edit-table-body" :style="{width: tableStyle.width, height: `${height}px`}">
        <Body
          ref="tableBody"
          :dataSource="bodyDataSource"
          :columns="myColumns"
          :cellHeight="cellHeight"
          :height="height"
          :disableMenu="disableMenu"
          :rowKey="rowKey"
          :groupKey="groupActive.value"
          :openGroup="openGroup"
          :rowSelection="rowSelection"
          :readonly="readonly"
          @scrollDown="onScrollDown"
        >
        <template v-for="(_, name) in slots" #[name]="slotData">
          <slot :name="name" v-bind="slotData || {}"/>
        </template>
        </Body>
        <slot name="bodyExtra"></slot>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { useSlots, type PropType } from 'vue'
import { tableProps } from 'ant-design-vue/lib/table'
import { bodyProps } from './props'
import Header from './header.vue'
import Body from './body.vue'
import Group from './group.vue'
import { useLegacyMetadataTable } from './hooks/useLegacyMetadataTable'
import type { LegacyTableProps } from './legacyTable.types'
import i18n from '@jetlinks-web-core/locales'
defineOptions({ name: 'MetadataBaseTable' })
const props = defineProps({
  ...tableProps(), ...bodyProps(),
  serial: { type: [Object, Boolean] as PropType<LegacyTableProps['serial']>, default: () => ({ width: 66, title: i18n.global.t('MetadataMap.index.130045-25') }) },
  validateRowKey: { type: Boolean, default: false },
  readonly: { type: Boolean, default: false },
  target: { type: String, default: 'product' },
})
const emit = defineEmits(['scrollDown', 'rightMenuClick', 'editChange', 'groupDelete', 'groupEdit'])
const slots = useSlots()
const { groupActive, groupOptions, addGroup, updateGroupActive, myColumns, tableWrapper, tableViewport,
  tableBody, tableStyle, bodyDataSource, scrollWidth, isFullscreen, toggle, groupDelete, groupEdit,
  validate, scrollToByIndex, onScrollDown, scrollToById, getTableWrapperRef, getGroupActive } = useLegacyMetadataTable(props, emit)
defineExpose({ validate, tableWrapper, scrollToById, scrollToByIndex, getTableWrapperRef, getGroupActive })
</script>

<style scoped lang="less">
.metadata-edit-table-wrapper {
  background: var(--jet-theme-bg-container);
  height: 100%;
  position: relative;

  &.has-groups {
    display: grid;
    grid-template-columns: 12rem minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr);
    gap: 0 var(--space-4);
    > .table-group-warp { grid-column: 1; grid-row: 1 / 3; min-width: 0; }
    > .metadata-edit-table-extra { grid-column: 2; min-width: 0; }
    > .metadata-edit-table { grid-column: 2; min-width: 0; }
  }

  &.table-full-screen {
    padding: 24px;
  }

  .metadata-edit-table {
    display: flex;
    flex-direction: column;
    flex-grow: 0;
    flex-shrink: 0;
    background: #fafafa;
    transition: background-color .3s ease;

    .metadata-edit-table-header {
      overflow: hidden;
      width: 100%;
    }

    .metadata-edit-table-body {
      background-color: #fff;
      overflow-y: hidden;
      position: relative;
      height: 100%;
      width: 100%;
      flex: 1 1 auto;
      flex-direction: row;
    }
  }
}
</style>
