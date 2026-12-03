import type { RuleItem } from 'async-validator'
import type { RuleObject } from 'ant-design-vue/es/form/interface'
import type { MetadataItem } from '../../../../views/device/Product/typings'

/** 表格和原位字段共用模型校验，避免切换展示方式改变可保存的数据。 */
export function objectFieldRules(rows: () => MetadataItem[], t: (key: string) => string, current?: MetadataItem): Record<'id' | 'name' | 'valueType', (RuleItem & RuleObject)[]> {
  return {
    id: [
      {
        asyncValidator(_rule, value, _callback, _source, options) {
          if (!value) return Promise.reject(t('Object.index.371533-0'))
          const self = current || rows()[(options as { index?: number }).index ?? -1]
          if (rows().some(item => item !== self && item.id === value)) return Promise.reject(t('Object.index.371533-8'))
          return Promise.resolve()
        },
      },
      { max: 64, message: t('Object.index.371533-9') },
      { pattern: /^[a-zA-Z0-9_]+$/, message: t('Object.index.371533-10') },
    ],
    name: [
      { required: true, message: t('Object.index.371533-1') },
      { max: 64, message: t('Object.index.371533-9') },
    ],
    valueType: [{
      asyncValidator(_rule, value) {
        if (!value?.type) return Promise.reject(t('Object.index.371533-14'))
        if (value.type === 'enum' && !value.elements?.length) return Promise.reject(t('Object.index.371533-3'))
        if (value.type === 'array' && !value.elementType?.type) return Promise.reject(t('Object.index.371533-4'))
        if (value.type === 'object' && !value.properties?.length) return Promise.reject(t('Metadata.field.atLeastOne'))
        if (value.type === 'date' && !value.format) return Promise.reject(t('Object.index.371533-5'))
        if (value.type === 'file' && (!value.bodyType || typeof value.bodyType === 'object' && !Object.keys(value.bodyType).length)) return Promise.reject(t('Object.index.371533-6'))
        return Promise.resolve()
      },
    }],
  }
}
