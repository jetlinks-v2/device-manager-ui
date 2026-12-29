<script setup>
import BooleanSelect from "../BooleanSelect/index.vue";
import { defineAsyncComponent } from 'vue'
import EditTable from '../../Table.vue'
import EditTableFormItem from '../../TableFormItem.vue'
import BooleanParams from '../Boolean/index.vue'
import DateParams from '../Date/index.vue'
import DoubleParams from '../Double/index.vue'
import EnumParams from '../Enum/index.vue'
import FileParams from '../File/index.vue'
import IntegerParams from '../Integer/index.vue'
import StringParams from '../String/index.vue'
import TypeSelect from '../Type/index.vue'
// 仅展开嵌套值时加载递归编辑器，入口不再回引聚合导出。
const ArrayParams = defineAsyncComponent(() => import('../Array/index.vue'))
const ObjectParams = defineAsyncComponent(() => import('./index.vue'))

import {isEqual, cloneDeep} from "lodash-es";
import { handlePureRecord } from '../../utils';
import { useI18n } from 'vue-i18n';
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import { I18nTextEditable } from '@jetlinks-web-core/components/I18n'
import { computed, ref, watch } from 'vue'
import InlineFields from './InlineFields.vue'
import { objectFieldRules } from './rules'

defineOptions({ name: 'ObjectItem' })

const { t: $t, locale } = useI18n();

const props = defineProps({
  inline: { type: Boolean, default: false },
  purpose: { type:String, default:'fields' },
  value: {
    type: Array,
    default: () => {
      return [];
    },
  },
  placement: {
    type: String,
    default: 'top',
  },
  type: {
    type: String,
    default: 'properties',
  },
  level: {
    type: Number,
    default: 1
  }
});

const tableRef = ref();
const inlineRef = ref();
const dataSource = ref([]);
const emit = defineEmits(['update:value','select']);
const cleanRows = () => dataSource.value.map(item => handlePureRecord(cloneDeep(item)));
watch(dataSource, () => {
  if (props.inline) return;
  const value = cleanRows();
  if (!isEqual(value, props.value)) emit('update:value', value);
}, { deep: true });

const rules = objectFieldRules(() => dataSource.value, $t);

const defaultColumns = [
  {
    title: $t('Object.index.371533-7'),
    dataIndex: 'id',
    form: {
      required: true,
      rules: rules.id,
    },
  },
  {
    title: $t('Object.index.371533-11'),
    dataIndex: 'name',
    form: {
      required: true,
      rules: rules.name,
    },
  },
  props.type === 'functions'
    ? {
      title: $t('Object.index.371533-12'),
      dataIndex: 'expands',
      width: 120,
    }
    : null,
  {
    title: $t('Object.index.371533-13'),
    dataIndex: 'valueType',
    width: 240,
    form: {
      required: true,
      rules: rules.valueType,
    },
  },
];

const myColumns = computed(() => {
  return [
    ...defaultColumns.filter((item) => !!item),
    {
      dataIndex: 'action',
      title: $t('Object.index.371533-15'),
      width: locale.value === 'zh' ? 60 : 100,
    },
  ];
});
const tableMinWidth = computed(() => myColumns.value.reduce((width, column) => width + (column.width || 180), 66));

const deleteItem = (index) => {
  dataSource.value.splice(index, 1);
};

const addItem = () => {
  dataSource.value.push({
    id: undefined,
    name: undefined,
    expands: {
      required: false,
    },
    valueType: {
      expands: {},
    },
  });
};

watch(
  () => [props.inline, JSON.stringify(props.value || [])],
  ([inline, val]) => {
    if (inline) return;
    if (isEqual(JSON.parse(val), cleanRows())) return;
    dataSource.value = JSON.parse(val).map(item => {
      item = {
        expands: { required: false, },
        ...item,
      }
      return item
    });
  },
  { immediate: true },
);

const validateFn = () => {
  return props.inline ? inlineRef.value.validate() : tableRef.value.validate();
};

defineExpose({
  validate: validateFn,
  add:()=>inlineRef.value?.add(),
  editAt:index=>inlineRef.value?.editAt(index),
  editPath:(path,placement,focus)=>inlineRef.value?.editPath(path,placement,focus),
  configurePath:(path,trigger)=>inlineRef.value?.configurePath(path,trigger),
  addPath:path=>inlineRef.value?.addPath(path),
})

</script>

<template>
  <InlineFields v-if="inline" ref="inlineRef" :value="value" :type="type" :level="level" :purpose="purpose==='inputs'?'inputs':'fields'" @update:value="emit('update:value',$event)" @select="emit('select',$event)" />
  <div v-else class="metadata-object-editor">
    <div :style="{ minWidth: `${tableMinWidth}px` }">
    <EditTable
      v-show="dataSource.length"
      ref="tableRef"
      :validateRowKey="true"
      :columns="myColumns"
      :dataSource="dataSource"
      :pagination="false"
      :cell-height="40"
      :height="Math.min(200,Math.max(1,dataSource.length)*40)"
    >
      <template #id="{ record, index }">
        <EditTableFormItem :name="[index, 'id']">
          <InputEditable v-if="inline" mode="form" v-model:value="record.id" trigger="text" :max-length="64" :label="$t('Object.index.371533-0')" :placeholder="$t('Object.index.371533-0')" :text-style="{width:'100%'}" />
          <a-input v-else
            v-model:value="record.id"
            :placeholder="$t('Object.index.371533-0')"
          />
        </EditTableFormItem>
      </template>
      <template #name="{ record, index }">
        <EditTableFormItem :name="[index, 'name']">
          <I18nTextEditable v-if="inline" mode="form" v-model:value="record.name" v-model:i18n-messages="record.expands.i18nMessages" field="name" :label="$t('Object.index.371533-1')" :i18n-max-length="64" :text-style="{width:'100%'}" />
          <a-input v-else
            v-model:value="record.name"
            :placeholder="$t('Object.index.371533-1')"
          />
        </EditTableFormItem>
      </template>
      <template #expands="{ record }">
        <BooleanSelect
          :inline="inline"
          v-model:value="record.expands.required"
        />
      </template>
      <template #valueType="{ record, index }">
        <EditTableFormItem :name="[index, 'valueType']">
          <div
            style="
                                      display: flex;
                                      gap: 12px;
                                      align-items: center;
                                  "
          >
            <TypeSelect
              :inline="inline"
              v-model:value="record.valueType"
              style="flex: 1 1 0; min-width: 0"
              :filter="level <= 2 ? [] : ['object', 'array']"
            />
            <IntegerParams
                v-if="['int', 'long'].includes(record.valueType.type)"
                v-model:value="record.valueType.unit"
            />
            <DoubleParams
              v-else-if="
                  ['float', 'double'].includes(
                      record.valueType.type,
                  )
              "
              v-model:value="record.valueType"
              placement="topRight"
            />
            <StringParams
              v-else-if="['string', 'password'].includes(record.valueType.type)"
              v-model:value="record.valueType"
              placement="topRight"
            />
            <DateParams
              v-else-if="record.valueType.type === 'date'"
              v-model:value="record.valueType.format"
              placement="topRight"
            />
            <FileParams
              v-else-if="record.valueType.type === 'file'"
              v-model:value="record.valueType"
              placement="topRight"
            />
            <EnumParams
              v-else-if="record.valueType.type === 'enum'"
              v-model:value="record.valueType.elements"
              placement="topRight"
            />
            <BooleanParams
              v-else-if="record.valueType.type === 'boolean'"
              v-model:falseText="record.valueType.falseText"
              v-model:falseValue="record.valueType.falseValue"
              v-model:trueText="record.valueType.trueText"
              v-model:trueValue="record.valueType.trueValue"
              placement="topRight"
            />
            <ArrayParams
              v-else-if="record.valueType.type === 'array'"
              v-model:value="record.valueType.elementType"
              placement="topRight"
              :level="level + 1"
            />
            <ObjectParams
                v-else-if="record.valueType.type === 'object'"
                v-model:value="record.valueType.properties"
                placement="topRight"
                :level="level + 1"
            />
          </div>
        </EditTableFormItem>
      </template>
      <template #action="{ index }">
        <a-button
          danger
          type="link"
          style="padding: 0 5px"
          @click="() => deleteItem(index)"
        >
          <template #icon>
            <AIcon type="DeleteOutlined" />
          </template>
        </a-button>
      </template>
    </EditTable>
    </div>
    <a-button style="width: 100%; margin-top: 4px" @click="addItem">
      <template #icon><AIcon type="PlusOutlined" /></template>
      {{ $t('Object.index.371533-2') }}
    </a-button>
  </div>
</template>

<style scoped lang="less">
.metadata-object-editor {min-width:0;overflow-x:auto}
</style>
