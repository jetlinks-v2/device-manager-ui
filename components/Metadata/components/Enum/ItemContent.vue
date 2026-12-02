<template>
  <div class="metadata-enum-editor" :class="{'is-inline':inline}">
    <EditTable
      v-show="dataSource.length"
      ref="tableRef"
      :class="{'enum-inline-table':inline}"
      :serial="inline ? false : undefined"
      :style="inline?{'--metadata-table-header-height':'32px'}:undefined"
      rowKey="value"
      :columns="columns"
      :dataSource="dataSource"
      :pagination="false"
      :cell-height="inline?36:40"
      :height="Math.min(200,Math.max(1,dataSource.length)*(inline?36:40))"
      :disableMenu="false"
      :validateRowKey="true"
    >
      <template #value="{ record, index }">
        <EditTableFormItem
          :name="[index, 'value']"
        >
          <InputEditable v-if="inline" mode="form" :value="String(record.value ?? '')" trigger="text" size="small" :max-length="64" :label="$t('Metadata.enum.value')" :placeholder="$t('Metadata.enum.value')" :text-style="{width:'100%','--input-editable-height':'28px'}" @update:value="record.value=$event;valueChange()" />
          <a-input v-else v-model:value="record.value" @change="valueChange"/>
        </EditTableFormItem>
      </template>
      <template #text="{ record, index }">
        <EditTableFormItem
          :name="[index, 'text']"
        >
          <InputEditable v-if="inline" mode="form" :value="String(record.text ?? '')" trigger="text" size="small" :max-length="64" :label="$t('Metadata.enum.text')" :placeholder="$t('Metadata.enum.text')" :text-style="{width:'100%','--input-editable-height':'28px'}" @update:value="record.text=$event;valueChange()" />
          <a-input v-else v-model:value="record.text" @change="valueChange"/>
        </EditTableFormItem>
      </template>
      <template #action="{ index }">
        <a-button danger :type="inline?'text':'link'" :aria-label="$t('Metadata.enum.remove')" @click="() => deleteItem(index)">
          <template #icon>
            <AIcon type="DeleteOutlined" />
          </template>
        </a-button>
      </template>
    </EditTable>
    <a-button class="enum-table-add" :type="inline?'text':'default'" @click="addItem">
      <template #icon><AIcon type="PlusOutlined" /></template>
      {{ $t('Enum.ItemContent.497554-0') }}
    </a-button>
  </div>
</template>

<script setup>
import EditTable from '../../Table.vue'
import EditTableFormItem from '../../TableFormItem.vue'
import { Form } from "ant-design-vue";
import { useI18n } from 'vue-i18n';
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import {enumElementRules} from '../../validation'
import {computed,ref,watch} from 'vue'
import {cloneDeep,isEqual} from 'lodash-es'
import {handlePureRecord} from '../../utils'

defineOptions({ name: 'EnumItemContent' })

const { t: $t } = useI18n();

const emit = defineEmits(['update:value', 'change'])
const props = defineProps({
  inline: { type: Boolean, default: false },
  value: {
    type: Array,
    default: () => [],
  },
});

const formItemContext = Form.useInjectFormItemContext();

const dataSource = ref(cloneDeep(props.value || []))
const clean = () => dataSource.value.map(handlePureRecord)
const tableRef = ref()
const elementRules=enumElementRules(()=>dataSource.value,$t)

const columns = computed(()=>[{
  title: $t('Metadata.enum.value'),
  dataIndex: 'value',
  form: {
    rules:elementRules.value,
  },
},
  {
    title: $t('Metadata.enum.text'),
    dataIndex: 'text',
    width: props.inline ? undefined : 150,
    form: {
    rules:elementRules.text,
    }
  },
  {
    title: $t('Enum.ItemContent.497554-5'),
    dataIndex: 'action',
    width: 60,
  },
])

const deleteItem = (index) => {
  dataSource.value.splice(index, 1)
  valueChange()
}

const addItem = () => {
  dataSource.value.push({
    value: undefined,
    text: undefined
  })
  valueChange()
}

const valueChange = () => {
  const value=cloneDeep(clean())
  emit('update:value', value)
  emit('change', value)
  formItemContext.onFieldChange()
}

const validate = async () => {
  const res = await tableRef.value?.validate()
  return res
}

defineExpose({
  validate
})

watch(()=>props.value,value=>{
  if(!isEqual(value||[],clean()))dataSource.value=cloneDeep(value||[])
},{deep:true})
</script>

<style scoped>
.metadata-enum-editor {min-width:0;max-width:100%}
.metadata-enum-editor.is-inline {overflow-x:auto}
/* Two 48px inputs, table cell padding and the action column remain usable at any nesting depth. */
.enum-inline-table {min-width:204px}
.enum-table-add {
  width: 100%;
  margin-top: 4px;
}
.is-inline > .enum-table-add {width:auto;height:28px;padding-inline:8px;font-size:12px}
</style>
