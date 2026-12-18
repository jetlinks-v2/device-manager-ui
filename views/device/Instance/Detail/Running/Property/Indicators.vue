<template>
    <a-modal
        :maskClosable="false"
        :open="true"
        :title="$t('Property.Indicators.505585-0')"
        @ok="handleSave"
        @cancel="handleCancel"
        :confirmLoading="loading"
        :okButtonProps="{ disabled: failed || fetching }"
    >
        <a-alert v-if="error" :message="error" type="error" show-icon>
            <template #action><a-button v-if="failed" size="small" @click="reload">{{ $t('device.detail.actions.retry') }}</a-button></template>
        </a-alert>
        <JEmpty v-if="!loading && !error && !modelRef.metrics.length" />
        <a-alert
            :message="$t('Property.Indicators.505585-1')"
            type="warning"
            showIcon
        />
        <a-form
            layout="vertical"
            ref="formRef"
            :model="modelRef"
            style="margin-top: 20px"
        >
            <template v-for="(item, index) in modelRef.metrics" :key="index">
                <a-row type="flex" justify="space-between" :align="'bottom'">
                    <a-col :span="item.range ? 11 : 24">
                        <a-form-item
                            :rules="{
                                required: true,
                                message: $t('Property.Indicators.505585-2', [['date', 'boolean'].includes(data?.valueType?.type || '',) ? $t('Property.Indicators.505585-6'): $t('Property.Indicators.505585-7')]),
                            }"
                            :name="['metrics', index, 'value', 0]"
                        >
                            <template #label>
                                <j-ellipsis>{{ item?.name || $t('Property.Indicators.505585-3') }}</j-ellipsis>
                            </template>
                            <j-value-item
                                v-model:modelValue="item.value[0]"
                                :itemType="data.valueType?.type"
                                style="width: 100%"
                                :options="
                                    data.valueType?.type === 'boolean'
                                        ? [
                                              {
                                                  label: data.valueType
                                                      ?.trueText,
                                                  value: String(
                                                      data.valueType?.trueValue,
                                                  ),
                                              },
                                              {
                                                  label: data.valueType
                                                      ?.falseText,
                                                  value: String(
                                                      data.valueType
                                                          ?.falseValue,
                                                  ),
                                              },
                                          ]
                                        : undefined
                                "
                            />
                        </a-form-item>
                    </a-col>
                    <template v-if="item.range">
                        <a-col><div class="center-icon">~</div></a-col>
                        <a-col :span="11">
                            <a-form-item
                                :name="['metrics', index, 'value', 1]"
                                :rules="{
                                    required: true,
                                    message: $t('Property.Indicators.505585-2', [['date', 'boolean'].includes(data?.valueType?.type || '',) ? $t('Property.Indicators.505585-6'): $t('Property.Indicators.505585-7')]),
                                }"
                            >
                                <j-value-item
                                    v-model:modelValue="item.value[1]"
                                    :itemType="data.valueType?.type"
                                    style="width: 100%"
                                />
                            </a-form-item>
                        </a-col>
                    </template>
                </a-row>
            </template>
        </a-form>
    </a-modal>
</template>

<script lang="ts" setup>
import { usePropertyMetrics } from './usePropertyMetrics'
import type { HistoryProperty } from './Detail/propertyHistoryModel'
const props = withDefaults(defineProps<{ data?: HistoryProperty }>(), { data: () => ({}) })
const emit = defineEmits(['close'])
const { formRef, modelRef, handleSave, handleCancel, reload, failed, fetching, loading, error } = usePropertyMetrics(props, () => emit('close'))
</script>

<style lang="less" scoped>
.center-icon {
    height: 86px;
    display: flex;
    align-items: center;
}
</style>
