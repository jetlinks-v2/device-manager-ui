<script setup lang="ts">
import { TypeSelect, IntegerParams, DoubleParams, StringParams, DateParams, FileParams,
  EnumParams, BooleanParams, ObjectParams, ArrayParams } from './components'
import type { ObjectValueType } from '@jetlinks-web-core/object-capability/types'

/** 纯物模型值类型编辑，不读取设备／产品状态或保存业务配置。 */
defineProps({ disabled: Boolean })
interface LegacyValueType extends ObjectValueType { format?: string }
const value = defineModel<LegacyValueType>('value', { required: true })
</script>
<template>
  <a-space class="model-value-type" :wrap="true">
    <TypeSelect v-model:value="value" :disabled="disabled" style="min-width: 9rem" />
    <IntegerParams v-if="['int','long'].includes(value.type)" v-model:value="value.unit" :disabled="disabled" />
    <DoubleParams v-else-if="['float','double'].includes(value.type)" v-model:value="value" :disabled="disabled" />
    <StringParams v-else-if="['string','password'].includes(value.type)" v-model:value="value" :disabled="disabled" />
    <DateParams v-else-if="value.type === 'date'" v-model:value="value.format" :disabled="disabled" />
    <FileParams v-else-if="value.type === 'file'" v-model:value="value" :disabled="disabled" />
    <EnumParams v-else-if="value.type === 'enum'" v-model:value="value.elements" :disabled="disabled" />
    <BooleanParams v-else-if="value.type === 'boolean'" v-model:false-text="value.falseText" v-model:false-value="value.falseValue" v-model:true-text="value.trueText" v-model:true-value="value.trueValue" :disabled="disabled" />
    <ObjectParams v-else-if="value.type === 'object'" v-model:value="value.properties" :disabled="disabled" />
    <ArrayParams v-else-if="value.type === 'array'" v-model:value="value.elementType" :disabled="disabled" />
  </a-space>
</template>
