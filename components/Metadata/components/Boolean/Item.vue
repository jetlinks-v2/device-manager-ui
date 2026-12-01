<template>
  <a-form-item
    :label="$t('Boolean.Item.779470-0')"
    required
    :name="name"
    :rules="rules"
    :validate-first="true"
  >
    <Content
      v-model:value="myValue"
      :inline="inline"
      @change="change"
    />
  </a-form-item>
</template>

<script setup>
import Content from './ItemContext.vue'
import { useI18n } from 'vue-i18n';

defineOptions({ name: 'MetadataBooleanItem' })

const { t: $t } = useI18n();

const emits = defineEmits([
  'update:value',
  'change'
])

const props = defineProps({
  inline: { type: Boolean, default: false },
  value: {
    type: Object,
    default: () => ({}),
  },
  name: {
    type: String,
    default: 'value',
  },
});

const myValue = ref(props.value)

const rules = [{
  validator(_, v) {
    const isMax = Object.values(v).some(
      (item) => String(item ?? '').length > 64,
    );
    const isNull = Object.values(v || {}).some((item) => item === undefined || item === null || item === '');
    if (isMax) {
      return Promise.reject($t('Boolean.Item.779470-1'));
    }

    if (isNull) {
      return Promise.reject($t('Boolean.Item.779470-2'));
    }

    return Promise.resolve();
  }
}]

const change = () => {
  emits(`update:value`, myValue.value)
  emits(`change`, myValue.value)
}

watch(() => JSON.stringify(props.value), () => {
  myValue.value = props.value
})
</script>

<style scoped>

</style>
