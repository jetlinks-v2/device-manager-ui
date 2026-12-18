<template>
  <div class="message-box">
    <div class="message-left">
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 24px; margin-bottom: 16px">
        <div v-for="item in messageArr" :key="item.key">
          <div
              :style="messageStyleMap.get(item.status)"
              class="message-status"
          >
            <a-badge
                :status="messageStatusMap.get(item.status)"
                style="margin-right: 5px"
            />
            <span>{{ item.text }}</span>
          </div>
        </div>
      </div>
      <div>
        <TitleComponent :data="$t('Message.index.160269-0')"/>
        <div class="content">
          <div class="dialog" id="dialog">
            <template v-for="item in dialogList" :key="item.key">
              <Dialog :data="item"/>
            </template>
          </div>
        </div>
        <div>
          <Function/>
        </div>
      </div>
    </div>
    <div class="right-log">
      <div style="display:flex; justify-content: space-between; align-items: center">
        <TitleComponent :data="$t('Message.index.160269-1')">
          <template #extra>
            <a-space  v-if="logList.length > 0">
              <a-tooltip>
                <a-button type="text" size="small" @click="onCollapse(!isCollapse)">
                    <AIcon :type="isCollapse ? 'NodeExpandOutlined' : 'NodeCollapseOutlined'"/>
                </a-button>
                <template #title>
                  {{`${$t('Save.SelectDevices.386303-14')}${isCollapse ? $t('Apply.List.326977-12') : $t('Apply.List.326977-11')}`}}
                </template>
              </a-tooltip>
              <a-tooltip>
                <a-button type="text" size="small" @click="scrollToBottom">
                  <AIcon type="VerticalAlignBottomOutlined"/>
                </a-button>
                <template #title>
                  {{ $t('Diagnose.util.952397-6') }}
                </template>
              </a-tooltip>
            </a-space>
          </template>
        </TitleComponent>
        <a-space>
          <j-permission-button
              :disabled="logList.length === 0"
              :popConfirm="{
                title: $t('Metadata.index.838029-0'),
                onConfirm: () => {
                  onReload();
                }
              }"
              size="small"
          >
            <AIcon type="ReloadOutlined"/>
            {{$t('components.Source.418270-2')}}
          </j-permission-button>
          <a-button type="primary" size="small" @click="onAction">
            <AIcon :type="isBegin ? 'PauseOutlined' : 'PlayCircleOutlined'"/>
            {{ isBegin ? $t('Apply.installing.6794613-12') : $t('Apply.installing.6794613-13') }}
          </a-button>
        </a-space>
      </div>
      <div class="right-log-box">
        <template v-if="logList.length">
          <Log
              v-for="(item, index) in logList"
              :data="item"
              :key="item.key"
              :isCollapse="isCollapse"
              :ref="el => logItem[index] = el"
          />
        </template>
        <div v-else class="right-log-box-empty">
          <j-empty />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import Dialog from './Dialog/index.vue';
import Function from './Function/index.vue';
import Log from './Log/index.vue';
import { useDeviceDiagnosisMessages } from './useDeviceDiagnosisMessages'


const { messageStyleMap, messageStatusMap, $t, message, dialogList, logList, isCollapse, isBegin, logItem, messageArr, onCollapse, scrollToBottom, onReload, onAction } = useDeviceDiagnosisMessages()
</script>

<style lang="less" scoped src="./DeviceDiagnosisMessages.less"></style>
