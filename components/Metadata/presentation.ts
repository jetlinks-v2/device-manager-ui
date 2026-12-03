const typeIcons = new Map([
  ['int', 'NumberOutlined'], ['long', 'NumberOutlined'],
  ['float', 'NumberOutlined'], ['double', 'NumberOutlined'],
  ['string', 'FontSizeOutlined'], ['boolean', 'CheckCircleOutlined'],
  ['enum', 'UnorderedListOutlined'], ['date', 'CalendarOutlined'],
  ['file', 'FileOutlined'], ['array', 'BarsOutlined'],
  ['object', 'ProfileOutlined'], ['geoPoint', 'EnvironmentOutlined'],
  ['password', 'LockOutlined'],
])
const sourceIcons = new Map([
  ['device', 'ApiOutlined'], ['manual', 'EditOutlined'], ['rule', 'FunctionOutlined'],
])

export const getMetadataTypeIcon = (type?: string): string => typeIcons.get(type || '') || 'QuestionCircleOutlined'
export const getMetadataSourceIcon = (source?: string): string => sourceIcons.get(source || '') || 'QuestionCircleOutlined'
export function getMetadataTypeLabel(type: string | undefined, t: (key: string) => string): string {
  if (!type) return t('ThingModelEditor.typeUnset')
  const key = ['int','long','float','double'].includes(type || '') ? 'number' : typeIcons.has(type || '') ? type : 'unknown'
  return t(`PropertyRules.metadata.type.${key}`)
}
