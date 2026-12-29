<template>
    <a-space>
        <a-radio-group
            :value="radioValue"
            button-style="solid"
            @change="onRadioChange"
        >
            <a-radio-button value="today">{{$t('IotCard.index.369962-21-1')}}</a-radio-button>
            <a-radio-button value="week">{{$t('IotCard.index.369962-22')}}</a-radio-button>
            <a-radio-button value="month">{{$t('IotCard.index.369962-23')}}</a-radio-button>
        </a-radio-group>
        <a-range-picker
            show-time
            v-model:value="dateValue"
            :placeholder="[$t('Detail.TimeComponent.778589-0'), $t('Detail.TimeComponent.778589-1')]"
            @change="onRangeChange"
            :allowClear="false"
        />
    </a-space>
</template>

<script lang="ts" setup>
import { usePropertyHistoryTime, type HistoryTimeRange } from './usePropertyHistoryTime'
const props = defineProps<{ modelValue?: HistoryTimeRange }>()
const emit = defineEmits<{ 'update:modelValue': [value: HistoryTimeRange] }>()
const { radioValue, dateValue, onRangeChange, onRadioChange } = usePropertyHistoryTime(props, emit)
</script>
