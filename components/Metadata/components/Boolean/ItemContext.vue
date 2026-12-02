<template>
  <a-form-item-rest>
  <div v-if="inline" class="boolean-mapping">
    <span class="boolean-mapping-label">{{ $t('Metadata.enum.value') }}</span><span /><span class="boolean-mapping-label">{{ $t('Metadata.enum.text') }}</span>
    <template v-for="state in ['true','false']" :key="state">
      <InputEditable mode="form" :text-style="{width:'100%','--input-editable-height':'28px'}" :value="String(formData[`${state}Value`] ?? '')" trigger="text" size="small" :label="$t(`Boolean.Item.${state}Value`)" @update:value="update(`${state}Value`,$event)" />
      <AIcon type="ArrowRightOutlined" class="boolean-mapping-arrow" aria-hidden="true" />
      <InputEditable mode="form" :text-style="{width:'100%','--input-editable-height':'28px'}" :value="String(formData[`${state}Text`] ?? '')" trigger="text" size="small" :label="$t(`Boolean.Item.${state}Text`)" @update:value="update(`${state}Text`,$event)" />
    </template>
  </div>
  <div v-else class="boolean-items">
    <div class="boolean-item boolean-true">
      <div class="boolean-true-text">
        <a-input v-model:value="formData.trueText" @change="valueChange"/>
      </div>
      <span>-</span>
      <div class="boolean-true-value">
        <a-input v-model:value="formData.trueValue" @change="valueChange"/>
      </div>
    </div>
    <div class="boolean-item boolean-false">
      <div class="boolean-false-text">
        <a-input v-model:value="formData.falseText" @change="valueChange"/>
      </div>
      <span>-</span>
      <div class="boolean-false-value">
        <a-input v-model:value="formData.falseValue" @change="valueChange"/>
      </div>
    </div>
  </div>
  </a-form-item-rest>
</template>

<script setup>
import { useI18n } from 'vue-i18n';
import InputEditable from '@jetlinks-web-core/components/Editable/InputEditable.vue'
import { reactive, toRaw, watch } from 'vue'
import { Form } from 'ant-design-vue'

defineOptions({ name: 'BooleanItemContext' })

const { t: $t } = useI18n();
const formItem=Form.useInjectFormItemContext();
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
  formItem.onFieldChange();
}
const update = (key,value) => {formData[key]=value;valueChange()}

watch(() => JSON.stringify(props.value), () => {
  formData.trueText = props.value?.trueText;
  formData.trueValue = props.value?.trueValue;
  formData.falseText = props.value?.falseText;
  formData.falseValue = props.value?.falseValue;
}, { immediate: true})

</script>

<style scoped lang="less">
.boolean-mapping {display:grid;grid-template-columns:minmax(0,1fr) 16px minmax(0,1fr);align-items:start;gap:4px 8px;min-width:0;max-width:480px;font-size:12px;line-height:20px}
.boolean-mapping-label {color:var(--ink-3,#8c8c8c);font-size:12px}
.boolean-mapping-arrow {font-size:12px;line-height:28px;color:var(--ink-3,#8c8c8c)}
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
