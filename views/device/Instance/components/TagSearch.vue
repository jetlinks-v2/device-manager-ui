<template>
    <a-button style="width: 100%" @click="show">
        <div style="width: 100%;white-space: normal;">
            <j-ellipsis >
                {{ searchText }}
            </j-ellipsis>
        </div>
    </a-button>
    <a-modal
        v-model:open="visible"
        :title="$t('components.TagSearch.396210-0')"
        :width="600"
        :keyboard="false"
        @cancel="visible = false"
        @ok="submitSearch"
    >
        <div class="header">
            <a-space :size="16">
                <span class="title">{{ $t('components.TagSearch.396210-1') }}</span>
                <AIcon type="ReloadOutlined" @click="onInit" />
            </a-space>
        </div>
        <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="loadOptions">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
        <div class="tags-list">
            <a-form ref="formRef" :model="formData">
                <a-form-item name="list" :rules="rules" validateStatus="success">
                    <div class="tags-item" v-for="(item, index) in formData.list" :key="item.id">
                        <div class="action">
                            <a-button danger @click="onDelete(index)" :disabled="formData.list.length === 1">
                                <template #icon>
                                    <AIcon type="DeleteOutlined"/>
                                </template>
                            </a-button>
                        </div>
                        <div style="width: 200px">
                            <a-select
                                v-model:value="item.key"
                                allow-clear
                                show-search
                                :options="options"
                                :loading="loading"
                                :field-names="{
                                    label: 'fullName',
                                    value: 'key'
                                }"
                                :filter-option="filterOption"
                                :placeholder="$t('components.TagSearch.396210-2')"
                                style="width: 100%"
                                @change="(key, option) => onTermsChange(key, option, index)"
                            />
                        </div>
                        <div class="value" style="flex: 1 1 0;min-width: 0">
                            <a-input allow-clear :value="item.value == null ? undefined : String(item.value)" @update:value="item.value = $event" :placeholder="$t('components.TagSearch.396210-3')" :maxLength="200" />
                        </div>
                        <div class="type">
                            <a-button v-if="index === formData.list.length -1" :disabled="formData.list.length >= 10" @click="onAdd">
                                <template #icon>
                                    <AIcon type="PlusOutlined"/>
                                </template>
                            </a-button>
                            <a-select
                                v-else
                                v-model:value="item.type"
                                :options="[
                                    { label: $t('components.TagSearch.396210-4'), value: 'and'},
                                    { label: $t('components.TagSearch.396210-5'), value: 'or'},
                                ]"
                            />
                        </div>
                    </div>
                </a-form-item>
            </a-form>
        </div>

    </a-modal>
</template>
<script setup lang="ts">
import { useDeviceTagSearch, type DeviceTagTerm, type DeviceTagSearchEvents } from './useDeviceTagSearch'
const props = withDefaults(defineProps<{ value?: DeviceTagTerm[] }>(), { value: () => [] })
const emit = defineEmits<DeviceTagSearchEvents>()
const { $t, formData, formRef, visible, options, loading, failed, rules, searchText, show, onAdd, onDelete, onInit, filterOption, onTermsChange, submitSearch, loadOptions } = useDeviceTagSearch(props, emit)
</script>
<style lang="less" scoped>
.header {
    padding-bottom: 8px;
}
.tags-item {
    display: flex;
    gap: 16px;

    &:not(:last-child) {
        margin-bottom: 12px;
    }

    .type {
        width: 72px;
    }
}

.tags-list {
    :deep(.ant-form-item-explain-success) {
        color: @error-color;
        margin-top: 8px;
    }
}
</style>
