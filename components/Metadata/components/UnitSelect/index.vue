<template>
  <Select
    :placeholder="$t('UnitSelect.index.507061-0')"
    style="width: 100%"
    mode="tags"
    :bordered="!inline"
    :class="{'inline-edit-surface':inline}"
    :allow-clear="inline || undefined"
    :show-arrow="inline || undefined"
    v-model:value="myValue"
    :dropdownStyle="{
      zIndex: 1071
    }"
    :getPopupContainer="(node) => tableWrapperRef || node"
    :options="options"
    optionFilterProp="label"
    @change="change"
  >
    <template v-if="inline" #tagRender="{label}"><span class="unit-inline-value">{{ label }}</span></template>
  </Select>
</template>

<script setup>
import { Form, Select } from 'ant-design-vue'
import { ref, watch } from 'vue'
import {useTableWrapper} from "../../context";
import {useGetUnit} from "../../../../views/device/components/Metadata/Base/columns";

defineOptions({ name: 'MetadataUnitSelect' })

const props = defineProps({
  value: {
    type: [String, Number],
    default: undefined
  },
  size: {
    type: String,
    default: 'middle'
  },
  inline: { type: Boolean, default: false },
  name: {
    type: String,
    default: 'maxLength'
  },
  rules: {
    type: Array,
    default: () => []
  }
})

const emit = defineEmits(['update:value', 'change'])

const myValue = ref(props.value)

const options = useGetUnit()

const formItemContext = Form.useInjectFormItemContext();

const tableWrapperRef = useTableWrapper()
const change = (v) => {
  const newValue = v?.[v.length - 1];
  myValue.value = newValue === undefined ? [] : [newValue];
  emit('update:value', newValue);
  emit('change', newValue);
  formItemContext.onFieldChange();
};

const filterOption = (v, option) => {
  return option.label.includes(v)
}

watch(
  () => props.value,
  (newV) => {
    myValue.value = newV === undefined || newV === null || newV === '' ? [] : [newV];
  },
  { immediate: true },
);

</script>

<style scoped>
.unit-inline-value {max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-inline-end:4px}
</style>
