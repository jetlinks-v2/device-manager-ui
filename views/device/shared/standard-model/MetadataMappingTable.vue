<template>
<div class="left">
          <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')">
            <template #action><a-button size="small" @click="load">{{ $t('Product.directory.retry') }}</a-button></template>
          </a-alert>
          <a-space style="margin-bottom: 24px">
                <a-select @change="onSearchChange" show-search allow-clear :placeholder="$t(`${labelPrefix}-0`)" style="width: 250px;">
                    <a-select-option :label="item.name" v-for="item in dataSourceCache" :value="item?.id" :key="item?.id">{{item?.name}}</a-select-option>
                </a-select>
                <a-button type="primary" @click="onSearch"><AIcon type="SearchOutlined" /></a-button>
            </a-space>
            <div class="box">
                <j-scrollbar height="100%">
                    <a-table
                        :loading="loading"
                        :columns="columns"
                        :data-source="dataSource"
                        :pagination="false"
                        :scroll="{ x: 'max-content' }"
                        :rowSelection="{
                            selectedRowKeys: selectedKeys,
                            hideSelectAll: true,
                            columnWidth: 0,
                        }"
                        rowKey="id"
                        :customRow="customRow"
                    >
                        <template #headerCell="{ column }">
                            <template v-if="column.dataIndex === 'original'">
                                <div
                                    style="
                                        width: 100%;
                                        display: flex;
                                        justify-content: space-between;
                                        align-items: center;
                                    "
                                >
                                    <span>
                                        {{ $t(`${labelPrefix}-1`) }}<a-tooltip
                                            :title="$t(`${labelPrefix}-2`)"
                                        >
                                            <AIcon
                                                style="margin-left: 10px"
                                                type="QuestionCircleOutlined"
                                            />
                                        </a-tooltip>
                                    </span>
                                    <a-tag
                                        v-if="filterValue !== undefined"
                                        color="#87d068"
                                        closable
                                        @close="onClose"
                                        ><AIcon
                                            type="ArrowUpOutlined"
                                        /><span>{{
                                            filterValue ? $t(`${labelPrefix}-3`) : $t(`${labelPrefix}-4`)
                                        }}</span></a-tag
                                    >
                                    <a-dropdown v-else>
                                        <AIcon type="FilterOutlined" />
                                        <template #overlay>
                                            <a-menu @click="onFilter">
                                                <a-menu-item key="true"
                                                    >{{ $t(`${labelPrefix}-5`) }}</a-menu-item
                                                >
                                                <a-menu-item key="false"
                                                    >{{ $t(`${labelPrefix}-6`) }}</a-menu-item
                                                >
                                            </a-menu>
                                        </template>
                                    </a-dropdown>
                                </div>
                            </template>
                        </template>
                        <template #bodyCell="{ column, text, record }">
                            <template v-if="column.dataIndex === 'name'">
                                <span class="metadata-title">
                                    <j-ellipsis>
                                        {{ text }} ({{ record.id }})
                                    </j-ellipsis>
                                </span>
                            </template>
                            <template v-if="column.dataIndex === 'original'">
                                <span v-if="readonly">{{ pluginOptions.find(item => item.value === record.original)?.label || record.original || '-' }}</span>
                                <a-select v-else
                                    v-model:value="record.original"
                                    :disabled="pendingIds.has(record.id)"
                                    style="width: 100%"
                                    allowClear
                                    @change="(id) => changeMappingById(record.id, id)"
                                >

                                    <a-select-option
                                        v-for="(item, index) in pluginOptions"
                                        :key="index + '_' + item.id"
                                        :value="item.value"
                                        >









                                            {{ item.label }} ({{ item.id }})

                                    </a-select-option
                                    >
                                </a-select>
                            </template>
                        </template>
                    </a-table>
                </j-scrollbar>
            </div>
        </div>
</template>
<script setup lang="ts">
import type { useMetadataMapping } from './useMetadataMapping'
const props = defineProps<{ state: ReturnType<typeof useMetadataMapping>; labelPrefix: string }>()
// 模板解包由 toRefs 保持当前映射会话的响应式属性，组件只转发已有命令。
import { toRefs, reactive } from 'vue'
const { $t, isProject: readonly, dataSourceCache, dataSource, pluginOptions, filterValue, selectedKeys, columns, loading, failed, pendingIds,
  load, customRow, onSearchChange, onSearch, pluginChange: changeMapping, onFilter, onClose } = toRefs(reactive(props.state))
function changeMappingById(key: unknown, value: unknown) {
  const row = dataSourceCache.value.find(item => item.id === key)
  if (row) return changeMapping.value(row, typeof value === 'string' ? value : undefined)
}
</script>
<style scoped lang="less">
.left { flex: 1 1 28rem; min-width: 0; }
.box { height: var(--metadata-mapping-table-height, calc(100vh - 392px)); overflow: hidden; }
.box :deep(.metadata-search-row td) { background: #ffff80 !important; }
.metadata-title { color: #666666; }
:deep(.ant-table-selection-column) { padding: 0; label { display: none; } }
</style>
