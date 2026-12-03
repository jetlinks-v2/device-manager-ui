<template>
  <a-form-item
    :label="$t('Double.ScaleItem.628033-0')"
    :name="name"
  >
    <Editable v-if="inline" mode="form" v-model:value="scale" type="number" :component-props="{precision:0,min:0,max:99,'aria-label':$t('Double.ScaleItem.628033-0'),placeholder:$t('Double.ScaleItem.628033-1')}" @change="change" />
    <a-input-number v-else
      v-model:value="scale"
      :bordered="!inline"
      :class="{'inline-edit-surface':inline}"
      style="width: 100%"
      :precision="0"
      :min="0"
      :max="99"
      :placeholder="$t('Double.ScaleItem.628033-1')"
      @change="change"
    />
  </a-form-item>
</template>

<script setup>
import Editable from '@jetlinks-web-core/components/Editable/index.vue'

defineOptions({ name: 'MetadataScaleItem' })

const emit = defineEmits(['update:value']);

const props = defineProps({
  inline: { type: Boolean, default: false },
  value: {
    type: Number,
    default: 0,
  },
  name: {
    type: String,
    default: 'scale',
  },
});

const scale = ref(props.value);

const change = () => {
  emit('update:value', scale.value);
};

watch(
  () => props.value,
  () => {
    scale.value = props.value;
  });

</script>

<style scoped>

</style>
