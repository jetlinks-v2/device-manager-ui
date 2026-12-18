<template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div class="simple-wrapper">
        <div class="tips">
            <a-space>
                <AIcon type="QuestionCircleOutlined" />
                <span>{{ $t('components.Simple.448047-0') }}</span>
            </a-space>
        </div>
        <a-tabs
            v-model:activeKey="activeKey"
            tab-position="left"
            :style="{ height: '400px' }"
            @change="onTabChange"
            :destroyInactiveTabPane="true"
        >
            <template #leftExtra>
                <a-input-search v-model:value="serchName" allow-clear :placeholder="$t('Base.Base.640395-10')"></a-input-search>
            </template>
            <a-tab-pane v-for="func in filteredFunctions" :key="func.id">
                <template #tab>
                    <a-tooltip>
                        <template #title>
                            {{ func.name }}
                        </template>
                        <div style="max-width: 150px" class="tabTitle">
                            {{ func.name }}
                        </div>
                    </a-tooltip>
                </template>
                <a-row :gutter="30">
                    <a-col :span="15">
                        <div class="description">
                            <span class="description-title">{{ $t('BasicInfo.indev.028379-7') }}</span>
                            <j-ellipsis style="width: 80%;">{{ func.description || '--' }}</j-ellipsis>
                        </div>
                        <a-form :ref="(el) => setRefMap(el, func)" :model="func">
                            <a-table
                                :columns="columns"
                                :data-source="func.table"
                                :pagination="false"
                                :scroll="{y: '400px'}"
                                rowKey="id"
                            >
                                <template #bodyCell="{ column, record, index }">
                                    <template v-if="column.dataIndex === 'name'">
                                        <span>{{ record.name }}</span>
                                        <a-tooltip v-if="record.description" :title="record.description" :trigger="['hover','focus']"><button type="button" class="parameter-help" :aria-label="record.description"><AIcon type="InfoCircleOutlined" /></button></a-tooltip>
                                    </template>
                                    <template
                                        v-if="column.dataIndex === 'type'"
                                    >
                                        <span>{{ record.type }}</span>
                                        <a-tooltip
                                            v-if="['object', 'array'].includes(record.type)"
                                        >
                                            <template #title>
                                                {{ $t('components.Simple.448047-1') }}
                                            </template>

                                            <AIcon
                                                type="QuestionCircleOutlined"
                                                :style="{
                                                    marginLeft: '5px',
                                                    cursor: 'help',
                                                }"
                                            />
                                        </a-tooltip>
                                    </template>
                                    <template
                                        v-if="column.dataIndex === 'value'"
                                    >
                                        <a-form-item
                                            :name="['table', index, 'value']"
                                            :rules="{
                                                required: record.required,
                                                message: $t('components.Simple.448047-2'),
                                            }"
                                        >
                                            <SelectAMap
                                                v-if="record.type === 'geoPoint'"
                                                v-model:point="record.value"
                                            />
                                            <j-value-item
                                                v-else
                                                :ref="`valueItemRef${record.id}`"
                                                v-model:modelValue="
                                                    record.value
                                                "
                                                valueFormat="YYYY-MM-DD HH:mm:ss"
                                                :itemType="record.type === 'array' ? 'object' : (record.type === 'file' ? 'string' : record.type)"
                                                :options="
                                                    (record?.options || []).map((item: {text?: string; value: unknown}) => ({
                                                        label: item.text,
                                                        value: item.value,
                                                    }))
                                                "
                                                :extraProps="{
                                                      style: {
                                                        zIndex: 999,
                                                        width: '100%'
                                                      }
                                                }"
                                            />
                                        </a-form-item>
                                    </template>
                                </template>
                            </a-table>
                        </a-form>
                        <div class="editor-btn">
                            <a-space>
                                <a-button
                                    type="primary"
                                    :loading="loading"
                                    @click="handleExecute(func)"
                                >
                                    {{ $t('components.Simple.448047-3') }}
                                </a-button>
                                <a-button
                                    type="default"
                                    @click="handleClear(func)"
                                >
                                    {{ $t('components.Simple.448047-4') }}
                                </a-button>
                            </a-space>
                        </div>
                    </a-col>
                    <a-col :span="9">
                        <h4>{{ $t('components.Simple.448047-5') }}</h4>
                        <span
                            :ref="`result${func.id}Ref`"
                            class="execute-result"
                        >
                            {{ executeResult || '' }}
                        </span>
                    </a-col>
                </a-row>
            </a-tab-pane>
        </a-tabs>
    </div>
</template>

<script setup lang="ts">
import { useSimpleFunctions } from '../hooks/useSimpleFunctions'
const { $t, activeKey, serchName, filteredFunctions, columns, loading, executeResult, error,
  handleExecute, handleClear, onTabChange, getPopupContainer, setRefMap } = useSimpleFunctions()
</script>

<style lang="less" scoped>
.parameter-help {width:24px;height:24px;margin-inline-start:4px;padding:0;border:0;background:none;color:var(--ink-2,#595959);vertical-align:middle;cursor:help}
:deep(.ant-table-cell .ant-form-item) {
    margin-bottom: 0;
}
:deep(.ant-form-item-with-help .ant-form-item-explain) {
    min-height: 0;
}
.simple-wrapper {
    .tips {
        margin-bottom: 10px;
    }
    .editor-btn {
        display: flex;
        justify-content: flex-end;
        margin-top: 10px;
    }
    .execute-result {
        display: inline-block;
        border: 1px solid #d9d9d9;
        border-radius: 2px;
        padding: 4px 11px;
        min-height: 140px;
        width: 100%;
        max-height: 450px;
        overflow: auto;
    }
    .description {
        margin-bottom: 10px;
        padding: 8px 11px;
        border: 1px solid #d9d9d9;
        border-radius: 2px;
        display: flex;
        .description-title {
            color: #777777;
            margin-right: 24px;
        }
    }
}
.tabTitle {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
</style>
