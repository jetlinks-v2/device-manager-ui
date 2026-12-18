<template>
  <div
    v-if="dataSource.length"
    class="metadata-edit-table-body-viewport" :style="{ ...style, height: height + 'px'}" ref="viewScrollRef" @scroll="onScroll">
    <div :style="{position: 'relative'}">
      <div class="metadata-edit-scrollbar" :style="containerStyle"> </div>
      <div class="metadata-edit-table-center" :style="centerStyle" ref="tableCenterRef" >
        <div
            v-if="virtualData.length"
            v-for="(item, index) in virtualData"
            :class="{
              'metadata-edit-table-row': true,
              'metadata-edit-table-row-selected': selectedRowKeys?.includes(item[rowKey] ?? virtualRang.start + index + 1)
            }"
            :key="`record_${rowIdentity(item)}`"
            :style="{height: `${cellHeight}px`,}"
            :data-row-key="item[rowKey] ?? virtualRang.start + index + 1"
            @contextmenu="(e) => showContextMenu(e,item, virtualRang.start + index)"
            @click.stop="() => rowClick(item)"
        >
          <div
              v-for="(column, __index) in columns"
              class="metadata-edit-table-cell"
              :style="{
                width: `${column.width}px`,
                left: `${column.left || 200 * __index}px`,
              }"
          >
            <div v-if="column.dataIndex === '__serial'" class="body-cell-box">
              <slot name="serial" :record="item" :index="item.__dataIndex" :column="column" >
                {{ virtualRang.start + index + 1 }}
              </slot>
            </div>
            <div v-else class="body-cell-box">
              <slot v-if="readonly && $slots.readonly" name="readonly" :record="item" :column="column" />
              <slot v-else :name="column.dataIndex" :record="item" :index="item.__dataIndex" :column="column" >
                {{ item[column.dataIndex] }}
              </slot>
            </div>
          </div>
        </div>
        <div class="readonly-mask" v-if="readonly && !$slots.readonly"></div>
      </div>
    </div>
  </div>
  <template v-else>
    <slot name="empty">
      <div class="metadata-edit-table-body-empty">
        <j-empty />
      </div>
    </slot>
  </template>
</template>

<script setup lang="ts">
import { bodyProps } from './props'
import { useLegacyTableViewport } from './hooks/useLegacyTableViewport'
defineOptions({ name: 'MetadataBaseTableBody' })
const props = defineProps({ ...bodyProps(),
  groupKey: { type: [String, Number], default: undefined },
  readonly: { type: Boolean, default: false },
})
const emit = defineEmits(['update:dataSource', 'scrollDown'])
const { viewScrollRef, tableCenterRef, virtualRang, virtualData, containerStyle, centerStyle,
  selectedRowKeys, rowIdentity, onScroll, scrollTo, showContextMenu, rowClick, updateSelectedKeys } = useLegacyTableViewport(props, emit)
defineExpose({ scrollTo, updateSelectedKeys })
</script>

<style scoped lang="less">
.metadata-edit-table-body-viewport {
  max-height: 100%;
  width: 100%;
  overflow: hidden auto;
  position: relative;

  .metadata-edit-scrollbar {
    position: absolute;
    left: 0;
    top: 0;
    right: 0;
    z-index: -1;
  }

  .metadata-edit-table-body-container {
    overflow: hidden;
    height: 100%;
  }

  .metadata-edit-table-center {
    position: relative;
    flex: 1 1 auto;
    min-width: 0;
    height: 100%;

    .metadata-edit-table-row {
      width: 100%;
      display: flex;
      align-items: center;
      //position: absolute;
      transition: top .2s, height .2s, background-color .1s;
      border-bottom: 1px solid #ebebeb;
      .metadata-edit-table-cell{
        position:absolute;
        min-width: 0;;
      }
      &:hover {
        background-color: rgb(248, 248, 248);
      }

      &.metadata-edit-table-row-selected {
        background-color: var(--ant-primary-1);
      }

      .body-cell-box {
        padding: 0 12px;
        position: relative;
      }
    }

    .readonly-mask {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: 4;
    }
  }
}
.metadata-edit-table-body-empty {
  display: flex;
  width: 100%;
  justify-content: center;
  padding-top: 24px;
}
</style>
