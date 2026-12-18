<template>
    <Editable v-if="inline" mode="form" ref="inlineEditor" v-model:value="inlineValue" :type="editorType" :component-props="editorProps" @change="change" />
    <a-input
        v-else-if="type === 'string'"
        v-model:value="myValue"
        :placeholder="$t('DeviceAccess.index.594346-13')"
        @change="change"
    />
    <a-input-number
        v-else-if="type === 'int'"
        v-model:value="myValue"
        :precision="0"
        :max="2147483647"
        :min="-2147483648"
        style="width: 100%"
        :placeholder="$t('DeviceAccess.index.594346-13')"
        @change="change"
    />
    <a-input-number
        v-else-if="type === 'long'"
        v-model:value="myValue"
        :max="999999999999999"
        :min="-999999999999999"
        :precision="0"
        :placeholder="$t('DeviceAccess.index.594346-13')"
        style="width: 100%"
        @change="change"
    />
    <a-input-number
        v-else-if="['float', 'double'].includes(type)"
        v-model:value="myValue"
        :max="999999999999999"
        :min="-999999999999999"
        :placeholder="$t('DeviceAccess.index.594346-13')"
        style="width: 100%"
        @change="change"
    />
    <a-select
        v-else-if="type === 'boolean'"
        :placeholder="$t('DeviceAccess.index.594346-12')"
        v-model:value="myValue"
        style="width: 100%"
        :dropdownStyle="{
          zIndex: 1071
        }"
        :options="options"
        :get-popup-container="(node) => tableWrapperRef || node"
        @change="change"
    />
    <a-date-picker
        v-else-if="type === 'date' "
        v-model:value="myValue"
        show-time
        format="YYYY-MM-DD HH:mm:ss"
        style="width: 100%;z-index: 1071"
        :popupStyle="{ zIndex: 1072}"
        :placeholder="$t('DeviceAccess.index.594346-12')"
        :get-popup-container="(node) => tableWrapperRef || node"
        valueFormat="YYYY-MM-DD HH:mm:ss"
        @change="change"
    />
</template>
<script setup>
import { Form } from 'ant-design-vue'
import { computed, inject, ref, unref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import {useTableWrapper} from "../../../../../../../../components/Metadata/context";

defineOptions({ name: 'MetricValueItem' })

const props = defineProps({
    inline: {type:Boolean,default:false},
    label: String,
    value: {
        type: [String, Number, Array, Boolean],
        default: undefined
    },
    options: {
      type: Array,
      default: () => []
    }
})

const emit = defineEmits(['update:value'])
const inlineEditor = ref()
defineExpose({edit:()=>inlineEditor.value?.edit()})
const formItemContext = Form.useInjectFormItemContext();

const metadataType = inject('metricsType')
const type = computed(()=>unref(metadataType))
const myValue = ref(props.value)
const tableWrapperRef = useTableWrapper()
const {t}=useI18n()
const inlineOptions = computed(()=>props.options.map(option=>({...option,value:typeof option.value==='boolean'?String(option.value):option.value})))
const inlineValue = computed({get:()=>typeof myValue.value==='boolean'?String(myValue.value):myValue.value,set:value=>{myValue.value=type.value==='boolean'?(props.options.find(option=>(typeof option.value==='boolean'?String(option.value):option.value)===value)?.value ?? value):value}})
const editorType = computed(()=>type.value==='boolean'?'select':type.value==='date'?'date':['int','long','float','double'].includes(type.value)?'number':'string')
const editorProps = computed(()=>({
  'aria-label':props.label || t('ThingModelEditor.conditionValue'),
  placeholder:props.label || t('ThingModelEditor.enterConditionValue'),
  options:inlineOptions.value,
  defaultOpen:type.value==='boolean',
  ...(type.value==='int'?{precision:0,min:-2147483648,max:2147483647}:type.value==='long'?{precision:0,min:-999999999999999,max:999999999999999}:{}),
  ...(type.value==='date'?{showTime:true,format:'YYYY-MM-DD HH:mm:ss',valueFormat:'YYYY-MM-DD HH:mm:ss'}:{}),
}))

const change = () => {
    emit('update:value', myValue.value)
    formItemContext.onFieldChange()
}

watch(() => props.value, () => {
    myValue.value = props.value
})

</script>
