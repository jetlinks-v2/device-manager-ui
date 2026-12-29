import type { RealtimePropertyRow } from '../shared'

export interface PropertySnapshotGroup { id: string; name: string; rows: RealtimePropertyRow[] }

/** Keep every selected group intact, including groups with more stars than the page capacity. */
export function propertySnapshotPages(rows: readonly RealtimePropertyRow[], pageSize: number, defaultName: string): PropertySnapshotGroup[][] {
  const groups = new Map<string, PropertySnapshotGroup>()
  for (const row of rows) {
    const id = row.groupId || '__default__'
    const group = groups.get(id) || { id, name: id === '__default__' ? defaultName : row.groupName || id, rows: [] }
    group.rows.push(row)
    groups.set(id, group)
  }
  const pages: PropertySnapshotGroup[][] = []
  let current: PropertySnapshotGroup[] = [], size = 0
  for (const group of groups.values()) {
    if (current.length && size + group.rows.length > pageSize) {
      pages.push(current); current = []; size = 0
    }
    current.push(group); size += group.rows.length
  }
  if (current.length) pages.push(current)
  return pages
}
