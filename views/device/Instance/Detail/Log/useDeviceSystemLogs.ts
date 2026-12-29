import { computed, h, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Modal, Textarea } from 'ant-design-vue'
import { queryLog, queryLogsType } from '../../../../../api/instance'
import { useInstanceStore } from '../../../../../store/instance'
import dayjs from 'dayjs'

/** 日志查询、筛选与详情弹层归属页面会话，展示组件仅绑定列表状态。 */
export function useDeviceSystemLogs() {
  const { t: $t } = useI18n(),
    instanceStore = useInstanceStore(),
    params = ref<Record<string, unknown>>({})
  const columns = computed(() => [
    {
      title: $t('Log.index.848256-0'),
      dataIndex: 'type',
      key: 'type',
      scopedSlots: true,
      ellipsis: true,
      search: {
        type: 'select',
        options: async () => {
          const response: { result?: { text?: string; value: string }[] } = await queryLogsType()
          return (response.result || []).map((item) => ({ label: item.text || item.value, value: item.value }))
        },
      },
    },
    {
      title: $t('Log.index.848256-1'),
      dataIndex: 'timestamp',
      key: 'timestamp',
      scopedSlots: true,
      ellipsis: true,
      search: { type: 'date' },
    },
    {
      title: $t('Log.index.848256-2'),
      dataIndex: 'content',
      key: 'content',
      scopedSlots: true,
      search: { type: 'string' },
    },
    { title: $t('Log.index.848256-3'), key: 'action', fixed: 'right', width: 250, scopedSlots: true },
  ])
  function queryRecords(query: Record<string, unknown>) {
    return queryLog(instanceStore.current.id, query)
  }
  function getActions(data: { content?: string } | undefined) {
    if (!data) return []
    return [
      {
        key: 'view',
        text: $t('Log.index.848256-4'),
        tooltip: { title: $t('Log.index.848256-4') },
        icon: 'SearchOutlined',
        onClick: () => {
          let content = data.content || ''
          try {
            content = JSON.stringify(JSON.parse(content), null, 2)
          } catch {
            /* 普通文本保持原样。 */
          }
          Modal.info({
            title: $t('Log.index.848256-5'),
            width: 700,
            content: h(Textarea, { bordered: false, rows: 15, value: content, readonly: true }),
          })
        },
      },
    ]
  }
  function handleSearch(query: Record<string, unknown>) {
    params.value = query
  }
  return { $t, columns, params, queryRecords, getActions, handleSearch, dayjs }
}
