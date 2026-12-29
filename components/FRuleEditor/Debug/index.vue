<template>

    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div v-bind="$attrs" class="debug-container">
        <div class="top">
            <div class="header">
                <a-tabs v-model:activeKey="headerType">
                  <template #rightExtra>
                    <a v-if="virtualRule?.script && isBeginning" @click="beginAction">
                      {{ $t('Debug.index.853800-0') }}
                    </a>
                  </template>
                    <a-tab-pane key="property">
                        <template #tab>
                            <span class="title">
                                {{ $t('Debug.index.853800-1') }}
                            </span>
                        </template>
                    </a-tab-pane>
                    <a-tab-pane key="tag">
                        <template #tab>
                            <span class="title">
                                {{ $t('Debug.index.853800-2') }}
                            </span>
                        </template>
                    </a-tab-pane>
                </a-tabs>
            </div>
            <div class="description">
                {{
                    $t('Debug.index.853800-3', [headerType === 'property' ? $t('Debug.index.853800-19') : $t('Debug.index.853800-20')])
                }}
            </div>
            <RuleDebugInputs :model="inputModel" :get-popup-container="getPopupContainer" @add="addInput" @remove="removeInput" @change="changeInput" />
        </div>
        <div class="bottom">
            <div class="header">
                <div class="title">
                    <div>{{ $t('Debug.index.853800-5') }}</div>
                    <div v-if="virtualRule?.script && !isBeginning">
                        {{ $t('Debug.index.853800-6') }}
                    </div>
                </div>
                <div class="action">
                    <div
                        v-if="!isBeginning && virtualRule?.type === 'window'"
                        class="action"
                        @click="runScriptAgain"
                    >
                        <a>{{ $t('Debug.index.853800-7') }}</a>
                    </div>
                    <div v-if="virtualRule?.script && !isBeginning">



                        <a v-if="!isBeginning" @click="stopAction"> {{ $t('Debug.index.853800-8') }} </a>
                    </div>
                    <div>
                        <a @click="clearAction"> {{ $t('Debug.index.853800-9') }} </a>
                    </div>
                </div>
            </div>
            <div class="log">
                <a-descriptions>
                    <a-descriptions-item
                        v-for="(item, index) in logs"
                        :key="item.time"
                        :span="3"
                    >
                        <template #label>
                            <template
                                v-if="!!runningState(index + 1, item._time)"
                            >
                                {{ runningState(index + 1, item._time) }}
                            </template>
                            <template v-else>{{
                                dayjs(item.time).format('HH:mm:ss')
                            }}</template>
                        </template>
                        <div v-if="!!runningState(index + 1, item._time)">
                            {{ dayjs(item.time).format('HH:mm:ss') }}
                        </div>
                        <a-tooltip placement="top" :title="item.content">
                            {{ item.content }}
                        </a-tooltip>
                    </a-descriptions-item>
                </a-descriptions>
            </div>
        </div>
    </div>
</template>
<script setup lang="ts">
import dayjs from 'dayjs'
import RuleDebugInputs from './RuleDebugInputs.vue'
import { useRuleDebug, type RuleDebugProps } from './useRuleDebug'
defineOptions({ name: 'Debug' })
const props = defineProps<RuleDebugProps>()
const emit = defineEmits<{ success: [value: boolean] }>()
const { $t, headerType, isBeginning, error, logs, inputModel, getPopupContainer, addInput, removeInput,
  changeInput, beginAction, stopAction, clearAction, runScriptAgain, runningState } = useRuleDebug(props, emit)
defineExpose({ beginAction })
</script>
<style lang="less" scoped>
.debug-container {
     display: flex;
  gap: 12px;

    .top {
        height: 350px;
        border: 1px solid lightgray;

        .header {
            width: 100%;
            height: 46px;
            border-bottom: 1px solid lightgray;
            padding: 0 12px;

            .action {
                width: 150px;
                font-size: 14px;
            }
        }

          .description {
              margin-left: 10px;
              font-size: 12px;
          }

        .top-bottom {
            padding: 10px;
        }
    }

    .bottom {
        border: 1px solid lightgray;
        .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            width: 100%;
            height: 40px;
            border-bottom: 1px solid lightgray;

            .title {
                display: flex;

                div {
                    margin: 0 10px;
                }
            }

            .action {
                display: flex;

                div {
                    margin: 0 10px;
                }
            }
        }

        .log {
            height: 300px;
            padding: 5px;
            overflow: auto;
        }
    }
}
</style>
