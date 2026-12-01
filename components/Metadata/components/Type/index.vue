<template>
  <div :class="{'select-no-value': !value}">
    <a-select
      ref="select"
      v-bind="omit(props, ['value','onDropdownVisibleChange','drafts'])"
      allow-clear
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
        <AIcon :type="getMetadataTypeIcon(String(typeId ?? ''))" aria-hidden="true" />
        <span>{{ label }}</span>
        <span v-if="['product', 'device'].includes(metadataTarget)" @mousedown.prevent.stop>
          <DocumentHelp code="device/Product" :help-key="`metadata.types.${typeId}`" />
        </span>
        </span>
      </template>
    </a-select>
  </div>
</template>

<script setup>
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { computed, inject, ref, watch } from 'vue'
import { selectProps } from 'ant-design-vue/lib/select';
import defaultOptions from './data';
import { getMetadataTypeIcon } from '../../presentation';
import {useTableWrapper} from "../../context";
import { BooleanValueMap } from "../utils";
import {omit, cloneDeep} from "lodash-es";

defineOptions({ name: 'MetadataType' })

const props = defineProps({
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
defineExpose({focus:()=>select.value?.focus()})

const metadataTarget = inject('_metadataType', undefined)
const myValue = ref(props.value.type)

const options = computed(() => {
  return defaultOptions.filter(item => !props.filter.includes(item.value))
})

const tableWrapperRef = useTableWrapper()
const change = (key) => {
  const drafts=props.drafts
  if (props.value.type) drafts.set(props.value.type, cloneDeep(props.value))
  myValue.value = key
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
  () => props.value,
  (newValue) => {
    myValue.value = newValue.type;
  },
);

</script>

<style scoped>
.metadata-type-option {display:flex;align-items:center;gap:8px;min-width:0}
.metadata-type-option > :nth-child(2) {min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
</style>
