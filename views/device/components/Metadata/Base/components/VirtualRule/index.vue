<template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <a-form ref="formRef" layout="vertical" :model="formData">
        <ReadType
            v-if="source !== 'rule'"
            v-model:value="formData.type"
            :disabled="source !== 'device'"
            :options="typeOptions"
            :formRef="formRef"
        />
        <template v-if="source === 'rule'">
            <a-form-item :name="['virtualRule', 'triggerProperties']" :rules="[{
                required: true,
                message: $t('VirtualRule.index.946602-0')
            }]">
                <template #label>
                    {{ $t('VirtualRule.index.946602-1') }}
                    <a-tooltip>
                        <template #title>
                            <div>
                              {{ $t('VirtualRule.index.946602-2') }}；{{ $t('VirtualRule.index.946602-3') }}
                            </div>
                        </template>
                        <AIcon
                            type="QuestionCircleOutlined"
                            style="margin-left: 2px"
                        />
                    </a-tooltip>
                </template>
                <a-select
                    v-model:value="formData.virtualRule.triggerProperties"
                    mode="multiple"
                    :placeholder="$t('VirtualRule.index.946602-0')"
                    show-search
                    max-tag-count="responsive"
                    :getPopupContainer="(node) => tableWrapperRef || node"
                    :dropdownStyle="{
                          zIndex: 1071
                       }"
                    :virtual="true"
                >
                    <a-select-option
                        :disabled="
                            formData.virtualRule?.triggerProperties?.length &&
                            !formData.virtualRule.triggerProperties?.includes(
                                '*',
                            )
                        "
                        value="*"
                        >{{ $t('VirtualRule.index.946602-4') }}</a-select-option
                    >
                    <a-select-option
                        :disabled="
                            formData.virtualRule?.triggerProperties?.includes(
                                '*',
                            )
                        "
                        v-for="item in options"
                        :key="item?.id"
                        >{{ item?.name }}</a-select-option
                    >
                </a-select>
            </a-form-item>
            <a-form-item
                :name="['virtualRule', 'script']"
                :label="$t('VirtualRule.index.946602-5')"
                required
            >
                <Rule
                    v-model:value="formData.virtualRule.script"
                    :virtualRule="_virtualRule.virtualRule"
                    :propertiesOptions="options"
                    :id="value.id"
                    :aggList="aggList"
                />
            </a-form-item>
            <a-form-item
                :label="$t('VirtualRule.index.946602-6')"
                :name="['virtualRule', 'windowType']"
                :rules="[{
                    required: true,
                    message: $t('VirtualRule.index.946602-7')
                }]"
            >
                <a-select
                    show-search
                    :placeholder="$t('VirtualRule.index.946602-7')"
                    v-model:value="formData.virtualRule.windowType"
                    :options="[
                        { label: $t('VirtualRule.index.946602-8'), value: 'undefined' },
                        { label: $t('VirtualRule.index.946602-9'), value: 'time' },
                        { label: $t('VirtualRule.index.946602-10'), value: 'num' },
                    ]"
                    :getPopupContainer="(node) => tableWrapperRef || node"
                    :dropdownStyle="{
                        zIndex: 1071
                     }"
                    @select="windowTypeChange"
                />
            </a-form-item>
            <template
                v-if="formData.virtualRule?.windowType !== 'undefined'"
            >
                <a-form-item
                    :label="$t('VirtualRule.index.946602-11')"
                    :name="['virtualRule', 'aggType']"
                    :rules="[{
                        required: true,
                        message: $t('VirtualRule.index.946602-12')
                    }]"
                >
                    <a-select
                        :placeholder="$t('VirtualRule.index.946602-12')"
                        v-model:value="formData.virtualRule.aggType"
                        :options="aggList"
                        :getPopupContainer="(node) => tableWrapperRef || node"
                        :dropdownStyle="{
                          zIndex: 1071
                       }"
                    />
                </a-form-item>
                <a-form-item
                    :label="
                        formData.virtualRule?.windowType === 'time'
                            ? $t('VirtualRule.index.946602-13') + '(s)'
                            : `${$t('VirtualRule.index.946602-13')}(${$t('VirtualRule.index.946602-14')})`
                    "
                    :name="['virtualRule', 'window', 'span']"
                    required
                    :rules="[
                        {
                            required: true,
                            message: $t('VirtualRule.index.946602-15'),
                        },
                        {
                            pattern: /^\d+$/,
                            message: $t('VirtualRule.index.946602-16'),
                        },
                    ]"
                >
                    <a-input-number
                        v-model:value="formData.virtualRule.window.span"
                        :max="999999"
                        :min="1"
                        :placeholder="$t('VirtualRule.index.946602-15')"
                        style="width: 100%"
                    />
                </a-form-item>
                <a-form-item
                    :label="
                        formData.virtualRule?.windowType === 'time'
                            ? $t('VirtualRule.index.946602-17') + '(s)'
                            : $t('VirtualRule.index.946602-17') + `(${$t('VirtualRule.index.946602-14')})`
                    "
                    :name="['virtualRule', 'window', 'every']"
                    required
                    :rules="[
                        {
                            required: true,
                            message: $t('VirtualRule.index.946602-18'),
                        },
                        {
                            pattern: /^\d+$/,
                            message: $t('VirtualRule.index.946602-16'),
                        },
                    ]"
                >
                    <a-input-number
                        style="width: 100%"
                        v-model:value="formData.virtualRule.window.every"
                        :placeholder="$t('VirtualRule.index.946602-18')"
                        :max="999999"
                        :min="1"
                    />
                </a-form-item>
            </template>
        </template>
    </a-form>
</template>

<script setup lang="ts">
import Rule from './Rule.vue'
import { ReadType } from '../../../../../../../components/Metadata/components'
import { useVirtualRule, type SourceType } from './useVirtualRule'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
import type { PropType } from 'vue'
defineOptions({ name: 'VirtualRule' })
const props = defineProps({
  value: { type: Object as PropType<MetadataItem>, default: () => ({}) },
  dataSource: { type: Array as PropType<MetadataItem[]>, default: () => [] },
  source: { type: String as PropType<SourceType>, default: 'device' },
  record: { type: Object as PropType<MetadataItem>, default: () => ({}) },
})
const { $t, formRef, formData, tableWrapperRef, aggList, options, typeOptions, _virtualRule,
  loading, error, onSave, windowTypeChange } = useVirtualRule(props)
defineExpose({ onSave })
</script>

<style scoped>
</style>
