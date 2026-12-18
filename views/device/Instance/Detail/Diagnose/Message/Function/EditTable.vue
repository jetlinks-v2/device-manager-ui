<template>
    <a-form ref="formRef" :model="modelRef">
        <a-table
            :columns="columns"
            :data-source="modelRef.dataSource"
            :pagination="false"
        >
            <template #bodyCell="{ column, text, record, index }">
                <div>
                    <template
                        v-if="column.dataIndex === 'name'"
                    >
                        <span>{{ text }}</span>
                    </template>
                    <template v-else-if="column.dataIndex === 'valueType'">
                        <span>{{ text.type }}</span>
                    </template>
                    <template v-else>
                        <a-form-item
                            :name="['dataSource', index, 'value']"
                            :rules="[
                                {
                                    required: !!record.required,
                                    message: $t('Function.EditTable.273732-0'),
                                },
                            ]"
                        >
                            <j-value-item
                                v-model:modelValue="record.value"
                                :itemType="record.valueType.type"
                                style="width: 100%"
                                :options="diagnosisInputOptions(record.valueType,$t)"
                            />
                        </a-form-item>
                    </template>
                </div>
            </template>
        </a-table>
    </a-form>
</template>

<script setup lang="ts">
import {computed,reactive,ref,watch} from 'vue'
import {cloneDeep} from 'lodash-es'
import type {FormInstance} from 'ant-design-vue'
import {useI18n} from 'vue-i18n'
import {diagnosisInputOptions,type DiagnosisInput} from './diagnosisCommandModel'
const {t:$t}=useI18n()
const props=withDefaults(defineProps<{modelValue?:DiagnosisInput[]}>(),{modelValue:()=>[]})
const emit=defineEmits<{'update:modelValue':[value:DiagnosisInput[]]}>()
const columns=computed(()=>[{title:$t('Function.EditTable.273732-3'),dataIndex:'name',width:'33%'},{title:$t('Function.EditTable.273732-4'),dataIndex:'valueType',width:'33%'},{title:$t('Function.EditTable.273732-5'),dataIndex:'value',width:'34%'}])
const modelRef=reactive<{dataSource:DiagnosisInput[]}>({dataSource:[]}),formRef=ref<FormInstance>()
watch(()=>props.modelValue,value=>{modelRef.dataSource=cloneDeep(value);formRef.value?.clearValidate()},{deep:true,immediate:true})
async function onSave(){await formRef.value?.validate();emit('update:modelValue',cloneDeep(modelRef.dataSource));return true}
defineExpose({onSave})
</script>

<style lang="less" scoped>
:deep(.ant-form-item) {
    margin: 0 !important;
    height: 38px;
}
</style>
