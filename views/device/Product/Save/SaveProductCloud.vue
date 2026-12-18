<template>
  <a-modal
    open
    centered
    title="选择云端产品"
    :maskClosable="false"
    :width="1200"
    @cancel="emits('close')"
  >
    <template #footer>
      <a-button @click="emits('close')">取消</a-button>
      <a-button
        @click="
          emits('submit', {
            masterProductId: selectedRowKeys?.[0],
            edgeMasterId: northCurrent!.id,
            productName: productCurrent!.name,
            metadata: productCurrent!.metadata,
          })
        "
        :disabled="!selectedRowKeys.length || !productCurrent || !northCurrent"
        type="primary"
        >确定</a-button
      >
    </template>
    <a-alert v-if="failed" type="error" :message="$t('Product.directory.loadFailed')" show-icon />
    <div class="container body_height_60">
      <div class="container_left">
        <template v-if="northList.length">
          <div
            v-for="i in northList"
            class="northItem"
            :class="{ selected: northCurrent?.id === i.id }"
            :key="i.id"
            @click="() => selectNorth(i)"
          >
            <j-ellipsis>{{ i.name || "--" }}</j-ellipsis>
          </div>
        </template>
        <j-empty v-else style="margin-top: 50%"> </j-empty>
      </div>
      <div class="container_right">
        <pro-search
          :columns="columns"
          type="simple"
          target="device-product-cloud"
          @search="handleSearch"
        ></pro-search>
        <div style="height: calc(100% - 3rem);">
          <j-pro-table
            mode="TABLE"
            :request="queryProduct"
            :params="params"
            :columns="columns"
            :showAlert="false"
            :defaultParams="{
              sorts: [{ name: 'createTime', order: 'desc' }],
              terms: [
                { column: 'deviceType', value: 'childrenDevice', type: 'and' },
                { column: 'state', value: 1 },
              ],
            }"
            :imageStyle="{
              width: '2.5rem',
              height: '2.5rem',
            }"
            :rowSelection="{
              selectedRowKeys,
              onSelect,
              onSelectNone,
              type: 'radio',
            }"
            ref="tableRef"
            style="box-sizing: border-box;"
            >
              <template #state="record">
                <j-badge-status
                  :status="record.state"
                  :statusNames="{
                    0: 'error',
                    1: 'success'
                  }"
                  :text="record.state === 1 ? '正常' : '禁用'"
                >
                </j-badge-status>
              </template>
          </j-pro-table>
        </div>
      </div>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { useProductCloudSelection } from './useProductCloudSelection'
const emits = defineEmits<{ close: []; submit: [value: { masterProductId: string; edgeMasterId: string; productName: string; metadata: string }] }>()
const { northList, northCurrent, productCurrent, selectedRowKeys, tableRef, params, columns, onSelect, onSelectNone,
  queryProduct, selectNorth, handleSearch, failed } = useProductCloudSelection()
</script>
<style lang="less" scoped>
.container {
  display: flex;
  gap: 16px;

  .container_left {
    width: 300px;
    padding: 0.25rem;
    overflow: auto;
    .northItem {
      //text-align: center;
      padding: 0.3125rem;
      border-radius: 1rem;
      cursor: pointer;
      border: 0.125rem solid transparent;
    }
    .northItem:hover {
      background-color: #f2f2f2;
    }
    .selected {
      border: 0.125rem solid #797979;
    }
  }
  .container_right {
    flex: 1;
    min-width: 0;
    //padding: 1rem;
    height: 100%;
  }
}
.titleContainer {
  position: relative;
  .modalTitle {
    position: absolute;
    left: 50%;
    transform: translateX(-50%);
    top: 10%;
  }
}
</style>
