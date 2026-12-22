<template>
    <div class="function">
        <a-alert v-if="error" type="error" show-icon :message="error" />
        <a-form :layout="'vertical'" ref="formRef" :model="modelRef">
            <a-row :gutter="24">
                <a-col :span="6">
                    <a-form-item
                        name="type"
                        :rules="{
                            required: true,
                            message: $t('DeviceAccess.index.594346-12'),
                        }"
                    >
                        <a-select
                            :placeholder="$t('DeviceAccess.index.594346-12')"
                            v-model:value="modelRef.type"
                            show-search
                            :filter-option="filterOption"
                            @change='onChange'
                        >
                            <a-select-option value="READ_PROPERTY"
                                >{{ $t('Function.index.125063-0') }}</a-select-option
                            >
                            <a-select-option value="WRITE_PROPERTY"
                                >{{ $t('Function.index.125063-1') }}</a-select-option
                            >
                            <a-select-option value="INVOKE_FUNCTION"
                                >{{ $t('Function.index.125063-2') }}</a-select-option
                            >
                        </a-select>
                    </a-form-item>
                </a-col>
                <a-col
                    :span="6"
                    v-if="
                        ['READ_PROPERTY', 'WRITE_PROPERTY'].includes(
                            modelRef?.type || '',
                        )
                    "
                >
                    <a-form-item
                        name="properties"
                        :rules="{
                            required: true,
                            message: $t('Function.index.125063-3'),
                        }"
                    >
                        <a-select
                            :placeholder="$t('Function.index.125063-3')"
                            v-model:value="modelRef.properties"
                            show-search
                            :filter-option="filterOption"
                        >
                            <a-select-option
                                v-for="i in metadata?.properties || []"
                                :key="i.id"
                                :value="i.id"
                                :label="i.name"
                                >{{ i.name }}</a-select-option
                            >
                        </a-select>
                    </a-form-item>
                </a-col>
                <a-col :span="6" v-if="modelRef.type === 'WRITE_PROPERTY'">
                    <a-form-item
                        name="propertyValue"
                        :rules="{
                            required: true,
                            message: $t('Function.index.125063-4'),
                        }"
                    >
                        <a-input v-model:value="modelRef.propertyValue" />
                    </a-form-item>
                </a-col>
                <a-col :span="6" v-if="modelRef.type === 'INVOKE_FUNCTION'">
                    <a-form-item
                        name="function"
                        :rules="{
                            required: true,
                            message: $t('Function.index.125063-5'),
                        }"
                    >
                        <a-select
                            :placeholder="$t('Function.index.125063-5')"
                            v-model:value="modelRef.function"
                            show-search
                            :filter-option="filterOption"
                            @change="funcChange"
                        >
                            <a-select-option
                                v-for="i in _properties"
                                :key="i.id"
                                :value="i.id"
                                :label="i.name"
                                >{{ i.name }}</a-select-option
                            >
                        </a-select>
                    </a-form-item>
                </a-col>
                <a-col :span="4">
                    <a-button type="primary" @click="saveBtn">{{ $t('Function.index.125063-6') }}</a-button>
                </a-col>
                <a-col
                    :span="24"
                    v-if="
                        modelRef.type === 'INVOKE_FUNCTION' &&
                        modelRef.function &&
                        modelRef.inputs.length
                    "
                >
                    <!-- <a-form-item
                        name="inputs"
                        :label="$t('Function.index.125063-7')"
                        :rules="{
                            required: true,
                            message: '请输入参数列表',
                        }"
                    >
                        <EditTable v-model="modelRef.inputs" />
                    </a-form-item> -->
                    <div>{{ $t('Function.index.125063-7') }}</div>
                    <EditTable v-model="modelRef.inputs" ref="inputsRef" />
                </a-col>
            </a-row>
        </a-form>
    </div>
</template>

<script setup lang="ts">
import EditTable from './EditTable.vue';
import { useDeviceDiagnosisFunction, type DeviceDiagnosisFunctionEvents } from './useDeviceDiagnosisFunction'

const emit = defineEmits<DeviceDiagnosisFunctionEvents>()
const { error,saving,$t, formRef, filterOption, inputsRef, modelRef, metadata, _properties, onChange, funcChange, saveBtn } = useDeviceDiagnosisFunction(emit)
defineExpose({ saveBtn })
</script>

<style lang="less" scoped src="./DeviceDiagnosisFunction.less"></style>
