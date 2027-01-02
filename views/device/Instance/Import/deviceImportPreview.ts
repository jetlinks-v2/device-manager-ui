import type { TablePreviewSelection } from '@jetlinks-web-core/components/TablePreviewMapping/mapping'
import type { HomeAgentCapabilityProvider } from '@jetlinks-web-core/layout/components/AiChat/homeAgentContracts'
import { queryDeviceDirectory } from '../../../../api/instance'

// 这些是产品模板的真实列名。接入身份和插件映射不能当作平台设备 ID 查询。
const identityHeaders = { id: '设备ID', identifier: '身份标识', externalId: '第三方设备ID' }
type IdentityKind = keyof typeof identityHeaders
export function deviceIdentityKind(header: string[], plugin: boolean) {
  const keys = (Object.keys(identityHeaders) as IdentityKind[]).filter(key => header.includes(identityHeaders[key]))
  if (keys.length !== 1 || (keys[0] === 'externalId') !== plugin) return
  if (header.filter(value => value === identityHeaders[keys[0]]).length !== 1
    || header.filter(value => value === '设备名称').length !== 1) return
  return keys[0]
}

export function deviceImportColumns(header: string[], plugin: boolean) {
  const kind = deviceIdentityKind(header, plugin)
  if (!kind) return []
  return [
    { key: 'identity', label: identityHeaders[kind], required: true,
      aliases: kind === 'id' ? ['设备编号', 'deviceId', 'id'] : [kind] },
    { key: 'name', label: '设备名称', aliases: ['名称', 'deviceName', 'name'], required: true },
    { key: 'productId', label: '产品ID', aliases: ['产品标识', 'productId'] },
  ]
}

export interface DeviceImportPreview {
  kind: IdentityKind
  rows: Array<{
    line: number
    identity: string
    name: string
    productId: string
    missing: boolean
    wrongProduct: boolean
    duplicate: boolean
    existing: boolean
  }>
}

/** 逐行核对，仅返回当前授权目录中确切命中的 ID。未命中、未知和产品不符均不判断可导入。 */
export async function previewDeviceImport(
  selection: TablePreviewSelection, productId: string, kind: IdentityKind, signal?: AbortSignal,
): Promise<DeviceImportPreview> {
  const { mapping, table } = selection
  const [identity] = mapping.identity, [name] = mapping.name, [product] = mapping.productId ?? []
  const counts = new Map<string, number>()
  const rows = table.rows.flatMap((cells, index) => {
    if (!cells.some(cell => cell?.trim())) return []
    const value = cells[identity] ?? ''
    const label = cells[name] ?? ''
    const selected = product === undefined ? productId : cells[product] ?? ''
    if (value.trim()) counts.set(value, (counts.get(value) ?? 0) + 1)
    return [{
      line: index + 2, identity: value, name: label, productId: selected,
      missing: !value.trim() || !label.trim() || !selected.trim(),
      wrongProduct: Boolean(selected.trim()) && selected !== productId,
      duplicate: false, existing: false,
    }]
  })
  const existing = new Set<string>()
  if (kind === 'id') {
    const ids = [...new Set(rows.filter(row => !row.missing && !row.wrongProduct).map(row => row.identity))]
    // _directory 每页最多 100 条，按唯一设备 ID 分批，不查详情或身份凭证。
    for (let index = 0; index < ids.length; index += 100) {
      signal?.throwIfAborted()
      const batch = ids.slice(index, index + 100)
      const response = await queryDeviceDirectory({
        paging: true, pageIndex: 0, pageSize: batch.length,
        terms: [{ column: 'id', termType: 'in', value: batch }],
      }, signal).catch(() => undefined)
      signal?.throwIfAborted()
      const data = response?.result?.data
      if (!response?.success || !Array.isArray(data)) {
        existing.clear()
        break
      }
      for (const item of data) if (batch.includes(item?.id)) existing.add(item.id)
    }
  }
  for (const row of rows) {
    row.duplicate = (counts.get(row.identity) ?? 0) > 1
    row.existing = !row.wrongProduct && existing.has(row.identity)
  }
  return { kind, rows }
}

export function devicePreviewFacts(selection: TablePreviewSelection, preview?: DeviceImportPreview) {
  // 只提供列对应关系和原文件行号，不传设备、产品、文件名或样本单元格。
  const column = (key: string) => selection.table.header[selection.mapping[key]?.[0]]?.slice(0, 80) ?? null
  const columns = {
    previewOnly: true, businessValidated: false, importStarted: false,
    identityColumn: column('identity'), nameColumn: column('name'), productColumn: column('productId'),
  }
  if (!preview) return columns
  const lines = (include: (row: DeviceImportPreview['rows'][number]) => boolean) =>
    preview.rows.filter(include).slice(0, 20).map(row => row.line).join(',')
  return {
    ...columns, identityKind: preview.kind, rowCount: preview.rows.length, maxExamplesPerIssue: 20,
    duplicateRows: lines(row => row.duplicate), existingRows: lines(row => row.existing),
    wrongProductRows: lines(row => row.wrongProduct), missingRows: lines(row => row.missing),
    uncheckedRows: lines(row => !row.existing),
  }
}

export function deviceImportPreviewProvider(
  menu: string, current: () => Record<string, string | number | boolean | null> | undefined,
): HomeAgentCapabilityProvider {
  return {
    id: 'device-file-preview',
    async getPageFacts(context) {
      if (!menu || context.findCurrentMenu?.(menu)?.code !== menu) return
      return current()
    },
  }
}
