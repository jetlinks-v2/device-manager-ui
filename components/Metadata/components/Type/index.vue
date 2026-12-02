<template>
  <div :class="{'select-no-value': !value}">
    <Editable v-if="inline" mode="form" ref="select" :value="myValue" type="select" style="width:100%;--editable-field-height:28px" :component-props="{...attrs,...omit(props,['value','onUpdate:value','onDropdownVisibleChange','drafts','inline','filter','emptyLabel']),options,optionLabelProp:'displayLabel',allowClear:props.allowClear ?? !emptyLabel,showSearch:true,optionFilterProp:'label',defaultOpen:true,placeholder:props.placeholder || $t('Metadata.field.chooseType')}" @change="change">
      <template #default>{{ options.find(option=>option.value===myValue)?.displayLabel || props.placeholder || $t('Metadata.field.chooseType') }}</template>
      <template #option="{label,value:typeId}"><span class="metadata-type-option"><SelectOption :label="label" :icon="typeId===''?'MinusOutlined':getMetadataTypeIcon(String(typeId ?? ''))" /><span v-if="typeId && ['product','device'].includes(metadataTarget)" @mousedown.prevent.stop><DocumentHelp code="device/Product" :help-key="`metadata.types.${typeId}`" /></span></span></template>
    </Editable>
    <a-select
      v-else
      ref="select"
      v-bind="omit(props, ['value','onUpdate:value','onDropdownVisibleChange','drafts','inline','emptyLabel'])"
      :allow-clear="props.allowClear ?? !emptyLabel"
      :value="myValue"
      style="width: 100%"
      :placeholder="$t('Type.index.270840-0')"
      :dropdownStyle="{
        zIndex: 1071
      }"
      :options="options"
      :getPopupContainer="(node) => tableWrapperRef || node"
      @change="change"
      @dropdownVisibleChange="emit('dropdownVisibleChange',$event)"
    >
      <template #option="{ label, value: typeId }">
        <span class="metadata-type-option">
        <AIcon :type="typeId===''?'MinusOutlined':getMetadataTypeIcon(String(typeId ?? ''))" aria-hidden="true" />
        <span>{{ label }}</span>
        <span v-if="typeId && ['product', 'device'].includes(metadataTarget)" @mousedown.prevent.stop>
          <DocumentHelp code="device/Product" :help-key="`metadata.types.${typeId}`" />
        </span>
        </span>
      </template>
    </a-select>
  </div>
</template>

<script setup>
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import { computed, inject, ref, watch, useAttrs } from 'vue'
import {useI18n} from 'vue-i18n'
import { selectProps } from 'ant-design-vue/lib/select';
import defaultOptions,{getTypeMap} from './data';
import { getMetadataTypeIcon } from '../../presentation';
import {useTableWrapper} from "../../context";
import { BooleanValueMap } from "../utils";
import {omit, cloneDeep} from "lodash-es";

defineOptions({ name: 'MetadataType' })

const props = defineProps({
  inline: {type:Boolean,default:false},
  emptyLabel: {type:String,default:undefined},
  ...selectProps(),
  drafts:{type:Map,default:()=>new Map()},
  filter: {
    type: Array,
    default: () => [],
  },
  value: {
    type: Object,
    default: () => ({
      type: undefined
    })
  },
});

const emit = defineEmits(['update:value', 'valueChange', 'dropdownVisibleChange']);
const select=ref()
const {t}=useI18n()
const attrs=useAttrs()
defineExpose({focus:()=>props.inline?select.value?.edit():select.value?.focus()})

const metadataTarget = inject('_metadataType', undefined)
const myValue = ref(props.value.type ?? (props.emptyLabel ? '' : undefined))

const options = computed(() => {
  const names=getTypeMap(t)
  const types=defaultOptions.filter(item => !props.filter.includes(item.value)).map(item=>({...item,label:names[item.value]||item.label}))
  return (props.emptyLabel ? [{value:'',label:props.emptyLabel},...types] : types).map(option=>({...option,title:option.label,displayLabel:option.value===''?option.label:option.value}))
})

const tableWrapperRef = useTableWrapper()
const change = (key) => {
  if (props.emptyLabel && key === '') key = undefined
  const drafts=props.drafts
  if (props.value.type) drafts.set(props.value.type, cloneDeep(props.value))
  myValue.value = key ?? (props.emptyLabel ? '' : undefined)
  const extra = {}
  let newValueType = drafts.has(key) ? cloneDeep(drafts.get(key)) : {type: key, expands: {}}

  if (key === 'boolean') {
    const BooleanDefaultValue = BooleanValueMap()
    Object.keys(BooleanDefaultValue).forEach(key => {
      if (newValueType[key] === undefined || newValueType[key] === null) {
        extra[key] = BooleanDefaultValue[key]
      }
    })
    newValueType = Object.assign(newValueType, extra)
  }
  if (key === 'object') newValueType.properties ??= []
  if (key === 'array') newValueType.elementType ??= {}
  if (key === 'enum') newValueType.elements ??= []
  if (['float','double'].includes(key) && !drafts.has(key)) newValueType.scale ??= 2
  emit('update:value', newValueType)
  emit('valueChange', newValueType)
}

watch(
  [() => props.value, () => props.emptyLabel],
  ([newValue]) => {
    myValue.value = newValue.type ?? (props.emptyLabel ? '' : undefined);
  },
);

</script>

<style scoped>
.metadata-type-option {display:flex;align-items:center;gap:8px;min-width:0}
.metadata-type-option > :nth-child(2) {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
