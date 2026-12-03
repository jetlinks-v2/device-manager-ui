<template>
  <a-form-item
    :label="$t('Date.Item.884272-0')"
    required
    :name="name"
    :rules="[
      {
        required: true,
        message: $t('Date.Item.884272-1'),
      },
    ]"
  >
    <Editable v-if="inline" mode="form" :value="date" type="select" allow-custom :component-props="{options,placeholder:$t('Date.Item.884272-1'),'aria-label':$t('Date.Item.884272-0')}" @change="value=>{date=value;change()}"><template #default>{{ date || $t('Date.Item.884272-1') }}</template></Editable>
    <j-auto-complete v-else
      v-model:value="date"
      :bordered="!inline"
      :class="{'inline-edit-surface':inline}"
      :options="options"
      :placeholder="$t('Date.Item.884272-1')"
      :dropdownStyle="{ zIndex: 1072 }"
      :getPopupContainer="(node) => tableWrapperRef || node"
      @change="change"
      :multiple='false'
    />
  </a-form-item>
</template>

<script setup>
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import { useTableWrapper } from "../../context";

defineOptions({ name: 'MetadataDateItem' })

const props = defineProps({
  inline: { type: Boolean, default: false },
  value: {
    type: String,
    default: undefined,
  },
  name: {
    type: String,
    default: "format",
  },
});

const emit = defineEmits(["update:value"]);

const options = [
  { label: "yyyy-MM-dd HH:mm:ss", value: "yyyy-MM-dd HH:mm:ss" },
  { label: "yyyy-MM-dd", value: "yyyy-MM-dd" },
  { label: "HH:mm:ss", value: "HH:mm:ss" },
];

const date = ref(props.value);

const tableWrapperRef = useTableWrapper();
const change = () => {
  emit("update:value", date.value);
};

watch(
  () => props.value,
  () => {
    date.value = props.value;
  }
);
</script>

<style scoped></style>
