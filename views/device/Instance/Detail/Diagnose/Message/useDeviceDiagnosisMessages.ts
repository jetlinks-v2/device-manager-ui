import { watchEffect } from 'vue'
import { reactive } from 'vue'
import type { MessageType } from './util'
import { messageStatusMap, messageStyleMap } from './util'
import { map } from 'rxjs/operators'
import { useInstanceStore } from '../../../../../../store/instance'
import { wsClient } from '@jetlinks-web/core'
import { randomString } from '@jetlinks-web/utils'
import { cloneDeep } from 'lodash-es'
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { computed } from 'vue'
import { onUnmounted } from 'vue'

/** 管理DeviceDiagnosisMessages的响应式展示状态与交互。 */
export function useDeviceDiagnosisMessages() {
  const { t: $t } = useI18n()
  const message = reactive<MessageType>({
    up: {
      text: $t('Message.index.160269-2'),
      status: 'loading',
    },
    down: {
      text: $t('Message.index.160269-3'),
      status: 'loading',
    },
  })
  const instanceStore = useInstanceStore()
  const allDialogList = ref<Record<string, any>[]>([])
  const dialogList = ref<Record<string, any>[]>([])
  const logList = ref<Record<string, any>[]>([])
  const diagnoseRef = ref()
  const isCollapse = ref(true)
  const isBegin = ref(true)
  const logItem = ref<({ $el?: HTMLElement } | Element | null)[]>([])
  const messageArr = computed(() => {
    const arr = ['up', 'down'] as const
    return arr.map((i) => {
      return { ...message[i], key: i }
    })
  })
  const onCollapse = (flag: boolean) => {
    isCollapse.value = flag
  }
  const scrollToBottom = () => {
    const last = logItem.value[logItem.value.length - 1]
    if (last) {
      if ('$el' in last && last.$el) {
        last.$el.scrollIntoView({ behavior: 'smooth', block: 'end' })
      }
    }
  }
  const onReload = () => {
    logList.value = []
  }
  const onStop = () => {
    if (diagnoseRef.value) {
      diagnoseRef.value.unsubscribe()
    }
  }
  const onAction = () => {
    if (isBegin.value) {
      onStop()
    } else {
      subscribeLog()
    }
    isBegin.value = !isBegin.value
  }
  const subscribeLog = () => {
    const id = `device-debug-${instanceStore.current?.id}`
    const topic = `/debug/device/${instanceStore.current?.id}/trace`
    diagnoseRef.value = wsClient
      .getWebSocket(id, topic, {})
      ?.pipe(map((res: any) => res.payload))
      .subscribe((payload) => {
        if (payload.type === 'log') {
          logList.value.push({
            key: randomString(),
            ...payload,
          })
        } else {
          const data = { key: randomString(), ...payload }
          allDialogList.value.push(data)
          const flag = allDialogList.value
            .filter(
              (i: any) =>
                i.traceId === data.traceId && (data.downstream === i.downstream || data.upstream === i.upstream),
            )
            .every((item: any) => {
              return !item.error
            })
          if (!data.upstream) {
            message.down = {
              text: !flag ? $t('Message.index.160269-4') : $t('Message.index.160269-5'),
              status: !flag ? 'error' : 'success',
            }
          } else {
            message.up = {
              text: !flag ? $t('Message.index.160269-6') : $t('Message.index.160269-7'),
              status: !flag ? 'error' : 'success',
            }
          }
          const list: any[] = cloneDeep(dialogList.value)
          const t = list.find(
            (item) =>
              item.traceId === data.traceId && data.downstream === item.downstream && data.upstream === item.upstream,
          )
          if (t) {
            const arr = list.map((item) => {
              if (item.traceId === data.traceId) {
                item.list.push(data)
              }
              return item
            })
            dialogList.value = cloneDeep(arr)
          } else {
            list.push({
              key: randomString(),
              traceId: data.traceId,
              downstream: data.downstream,
              upstream: data.upstream,
              list: [data],
            })
            dialogList.value = cloneDeep(list)
          }
        }
        const chatBox = document.getElementById('dialog')
        if (chatBox) {
          chatBox.scrollTop = chatBox.scrollHeight
        }
      })
  }
  const topState: any = inject('topState') || ''
  watchEffect(() => {
    if (topState && topState?.value === 'success') {
      subscribeLog()
    }
  })
  onUnmounted(() => {
    onStop()
  })
  return {
    messageStyleMap,
    messageStatusMap,
    $t,
    message,
    dialogList,
    logList,
    isCollapse,
    isBegin,
    logItem,
    messageArr,
    onCollapse,
    scrollToBottom,
    onReload,
    onAction,
  }
}
