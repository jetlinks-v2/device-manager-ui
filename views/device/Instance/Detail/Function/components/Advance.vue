<template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div class="advance-wrapper">
        <div style="width: 150px">
            <a-tabs
                v-model:activeKey="activeKey"
                tab-position="left"
                :tabBarStyle="{ width: '100%' }"
                :style="{ height: '400px' }"
                @change="onTabChange"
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
                            <div style="max-width: 100px" class="tabTitle">
                                {{ func.name }}
                            </div>
                        </a-tooltip>
                    </template>
                </a-tab-pane>
            </a-tabs>
        </div>
        <div style="flex: 1">
            <a-row :gutter="30">
                <a-col :span="15">
                    <div class="description">
                        <span class="description-title">{{ $t('BasicInfo.indev.028379-7') }}</span>
                        <j-ellipsis style="width: 80%;">{{ current.description || '--' }}</j-ellipsis>
                    </div>
                    <MonacoEditor
                        :ref="`monacoEditor${current.id}`"
                        v-model="current.json"
                        theme="vs-dark"
                        style="height: 400px"
                    />
                    <div class="editor-btn">
                        <a-space>
                            <a-button
                                type="primary"
                                :loading="loading"
                                @click="handleExecute(current)"
                            >
                                {{ $t('components.Advance.648416-0') }}
                            </a-button>
                            <a-button type="default" @click="handleClear()">
                                {{ $t('components.Advance.648416-1') }}
                            </a-button>
                        </a-space>
                    </div>
                </a-col>
                <a-col :span="9">
                    <h4>{{ $t('components.Advance.648416-2') }}</h4>
                    <span class="execute-result">
                        {{ executeResult }}
                    </span>
                </a-col>
            </a-row>
        </div>
    </div>
</template>

<script setup lang="ts">
import { useAdvancedFunctions } from '../hooks/useAdvancedFunctions'
const { $t, activeKey, serchName, filteredFunctions, current, loading, executeResult, error,
  handleExecute, handleClear, onTabChange } = useAdvancedFunctions()
</script>

<style lang="less" scoped>
.advance-wrapper {
    display: flex;
    gap: 12px;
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
