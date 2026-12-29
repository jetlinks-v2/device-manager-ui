import type { ConditionFilterField } from '@jetlinks-web-core/components/ConditionFilter'
/** 告警记录列配置随语言与设备/产品目标变化，操作流程留在业务会话。 */
export function alarmRecordColumns($t: (key: string) => string, type: string): ConditionFilterField[] {
  return type === 'device'
          ? [
            {
              title: $t('Alarm.index.101383-3'),
              dataIndex: 'alarmTime',
              key: 'alarmTime',
              search: {
                type: 'date',
              },
              scopedSlots: true,
              width: 180
            },
            {
              title: $t('Alarm.index.101383-4'),
              dataIndex: 'duration',
              key: 'duration',
              scopedSlots: true,
              ellipsis: true
            },
            {
              title: $t('Alarm.index.101383-5'),
              dataIndex: 'triggerDesc',
              key: 'triggerDesc',
              ellipsis: true
            },
            {
              title: $t('Alarm.index.101383-6'),
              dataIndex: 'actualDesc',
              key: 'actualDesc',
              ellipsis: true
            },
            {
              title: $t('Alarm.index.101383-7'),
              dataIndex: 'handleTime',
              key: 'handleTime',
              search: {
                type: 'date',
              },
              scopedSlots: true,
              width: 180
            },

            {
              title: $t('Alarm.index.101383-8'),
              dataIndex: 'handleType',
              key: 'handleType',
              search: {
                type: 'select',
                options: [
                  {
                    label: $t('Alarm.index.101383-9'),
                    value: 'user',
                  },
                  {
                    label: $t('Alarm.index.101383-10'),
                    value: 'system',
                  },
                ],
              },
              scopedSlots: true,
            },
            {
              title: $t('Alarm.index.101383-11'),
              dataIndex: 'state',
              key: 'state',
              search: {
                type: 'select',
                options: [
                  {
                    label: $t('Alarm.index.101383-1'),
                    value: 'normal',
                  },
                  {
                    label: $t('Alarm.index.101383-2'),
                    value: 'warning',
                  },
                ],
              },
              scopedSlots: true,
            },
            {
              title: $t('Alarm.index.101383-12'),
              dataIndex: 'actions',
              key: 'actions',
              scopedSlots: true,
              fixed: 'right',
              width: 160,
            },
          ]
          : [
            {
              title: $t('Alarm.index.101383-3'),
              dataIndex: 'alarmTime',
              key: 'alarmTime',
              search: {
                type: 'date',
              },
              width: 180,
              scopedSlots: true,
            },
            {
              title: $t('Alarm.index.101383-4'),
              dataIndex: 'duration',
              key: 'duration',
              ellipsis: true,
              width: 100,
              scopedSlots: true,
            },
            {
              title: $t('Detail.index.478940-18'),
              dataIndex: 'alarmName',
              key: 'alarmName',
              width: 100,
              ellipsis: true,
            },
            {
              title: $t('Detail.index.478940-19'),
              dataIndex: 'level',
              key: 'level',
              width: 100,
              ellipsis: true,
              scopedSlots: true,
            },
            {
              title: $t('Alarm.index.101383-5'),
              dataIndex: 'triggerDesc',
              key: 'triggerDesc',
              ellipsis: true
            },
            {
              title: $t('Alarm.index.101383-13'),
              dataIndex: 'sourceName',
              key: 'sourceName',
              scopedSlots: true,
              width: 250,
              search: {
                type: 'string',
              },
            },
            {
              title: $t('Alarm.index.101383-6'),
              dataIndex: 'actualDesc',
              key: 'actualDesc',
              ellipsis: true
            },
            {
              title: $t('Alarm.index.101383-7'),
              dataIndex: 'handleTime',
              key: 'handleTime',
              search: {
                type: 'date',
              },
              scopedSlots: true,
              width: 180
            },
            {
              title: $t('Alarm.index.101383-8'),
              dataIndex: 'handleType',
              key: 'handleType',
              width: 100,
              search: {
                type: 'select',
                options: [
                  {
                    label: $t('Alarm.index.101383-9'),
                    value: 'user',
                  },
                  {
                    label: $t('Alarm.index.101383-10'),
                    value: 'system',
                  },
                ],
              },
              scopedSlots: true,
            },
            {
              title: $t('Alarm.index.101383-11'),
              dataIndex: 'state',
              key: 'state',
              width: 130,
              search: {
                type: 'select',
                options: [
                  {
                    label: $t('Alarm.index.101383-1'),
                    value: 'normal',
                  },
                  {
                    label: $t('Alarm.index.101383-2'),
                    value: 'warning',
                  },
                ],
              },
              scopedSlots: true,
            },
            {
              title: $t('Alarm.index.101383-12'),
              dataIndex: 'actions',
              key: 'actions',
              fixed: 'right',
              width: 160,
              scopedSlots: true,
            },
          ];
}
