<template>
  <div class="boolean-items">
    <div class="boolean-item boolean-true">
      <div class="boolean-true-text">
        <a-input v-model:value="formData.trueText" :bordered="!inline" :class="{'inline-edit-surface':inline}" @change="valueChange"/>
      </div>
      <span>-</span>
      <div class="boolean-true-value">
        <a-input v-model:value="formData.trueValue" :bordered="!inline" :class="{'inline-edit-surface':inline}" @change="valueChange"/>
      </div>
    </div>
    <div class="boolean-item boolean-false">
      <div class="boolean-false-text">
        <a-input v-model:value="formData.falseText" :bordered="!inline" :class="{'inline-edit-surface':inline}" @change="valueChange"/>
      </div>
      <span>-</span>
      <div class="boolean-false-value">
        <a-input v-model:value="formData.falseValue" :bordered="!inline" :class="{'inline-edit-surface':inline}" @change="valueChange"/>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from 'vue-i18n';

defineOptions({ name: 'BooleanItemContext' })

const { t: $t } = useI18n();
const emits = defineEmits([
  'update:value',
  'change'
])

const props = defineProps({
  inline: { type: Boolean, default: false },
  value: {
    type: Object,
    default: {}
  }
})

const formData = reactive({
  trueText: props.value?.trueText || $t('Array.index.399995-3'),
  trueValue: props.value?.trueValue || 'true',
  falseText: props.value?.falseText || $t('Array.index.399995-4'),
  falseValue: props.value?.falseValue || 'false',
});

const valueChange = () => {
  emits(`update:value`, toRaw(formData))
  emits(`change`, toRaw(formData))
}

watch(() => JSON.stringify(props.value), () => {
  formData.trueText = props.value?.trueText;
  formData.trueValue = props.value?.trueValue;
  formData.falseText = props.value?.falseText;
  formData.falseValue = props.value?.falseValue;
}, { immediate: true})

</script>

<style scoped lang="less">
.boolean-items {
  .boolean-item {
    display: flex;
    gap: 4px;
    align-items: center;

    > div {
      flex: 1;
      min-width: 0;
    }
  }

  .boolean-true {
    margin-bottom: 8px;
  }
}
</style>
