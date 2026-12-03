<template>
  <Editable v-if="inline" mode="form" ref="select" :value="myValue" type="select" :component-props="{...attrs,...omit(props,['value','onUpdate:value','inline','allowUnset','trueLabel','falseLabel','trueValue','falseValue']),options,defaultOpen:props.defaultOpen??true}" @change="pick"><template v-if="$slots.option" #option="option"><slot name="option" v-bind="option" /></template></Editable>
  <a-select v-else
    ref="select"
    v-bind="omit(props,['onUpdate:value','onChange','inline','allowUnset','trueLabel','falseLabel','trueValue','falseValue'])"
    v-model:value="myValue"
    style="width: 100%;"
    :options="options"
    :getPopupContainer="(node) => tableWrapperRef || node"
    @change="change"
  >

  </a-select>
</template>

<script setup>
import { computed, ref, watch, useAttrs } from 'vue';
import {useTableWrapper} from "../../context";
import {isBoolean,omit} from "lodash-es";
import { selectProps } from 'ant-design-vue/lib/select'
import i18n from "@jetlinks-web-core/locales";
import Editable from '@jetlinks-web-core/components/Editable/index.vue'

defineOptions({ name: 'BooleanSelect' })

const props = defineProps({
  inline: {type:Boolean,default:false},
  ...selectProps(),
  value: {
    type: [Boolean, Number, String],
    default: undefined
  },
  trueLabel: {
    type: String,
    default: i18n.global.t('Function.InputParams.551013-0'),
  },
  falseLabel: {
    type: String,
    default: i18n.global.t('Function.InputParams.551013-1'),
  },
  trueValue: {
    type: [Boolean, Number, String],
    default: true,
  },
  falseValue: {
    type: [Boolean, Number, String],
    default: false
  },
  allowUnset: { type: Boolean, default: false }
})

const emit = defineEmits(['update:value', 'change'])
const tableWrapperRef = useTableWrapper()

const myValue = ref()
const select = ref()
const attrs = useAttrs()
defineExpose({focus:()=>props.inline?select.value?.edit():select.value?.focus()})
const pick = value => {myValue.value=value;change(value)}

const options = computed(() => {

  const _trueValue = isBoolean(props.trueValue) ? String(props.trueValue) : props.trueValue
  const _falseValue = isBoolean(props.falseValue) ? String(props.falseValue) : props.falseValue
  return [
    {
      label: props.trueLabel,
      value: _trueValue,
      baseValue: props.trueValue
    },
    {
      label: props.falseLabel,
      value: _falseValue,
      baseValue: props.falseValue
    }
    ]
})
const change = (e) => {
  const item = options.value.find(item => item.value === myValue.value)
  if (!item && !props.allowUnset) return
  emit('update:value', item?.baseValue)
  emit('change', item?.baseValue)
}

watch(() => [props.value, options.value], () => {
  const item = options.value.find(item => item.baseValue === props.value)
  myValue.value = item ? item.value : props.allowUnset ? undefined : options.value[0].value

}, { immediate: true })

</script>

<style scoped>

</style>
