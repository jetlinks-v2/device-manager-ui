import { findStoredTag, getTagKey, hasTagValue, type DeviceTag } from '../components/device-detail/tags/tagEditor'

interface TagBatch {
  deviceId: string
  tags: DeviceTag[]
  stored: DeviceTag[]
  saveTags: (deviceId: string, writes: DeviceTag[]) => Promise<unknown>
  deleteTag: (deviceId: string, recordId: string) => Promise<unknown>
  canDelete: () => boolean
}

/**
 * 对提交时的实例记录做快照，只允许清除已存标签，不能用产品定义 ID 代替记录 ID。
 * 写入完成后再授权删除。所有已发删除都结束后返回部分成功信息，由会话决定何时回读。
 */
export async function submitDeviceTags({ deviceId, tags, stored, saveTags, deleteTag, canDelete }: TagBatch) {
  const writes = tags.filter(tag => getTagKey(tag) && hasTagValue(tag.value))
  const deletes = tags.filter(tag => getTagKey(tag) && !hasTagValue(tag.value))
    .map(tag => findStoredTag(stored, tag)?.id).filter((id): id is string => !!id)
  if (writes.length) await saveTags(deviceId, writes)
  if (deletes.length && !canDelete()) {
    return { changed: writes.length > 0, abortedBeforeDelete: true, failure: undefined }
  }
  const results = await Promise.allSettled(deletes.map(async id => deleteTag(deviceId, id)))
  return {
    changed: writes.length > 0 || results.some(result => result.status === 'fulfilled'),
    abortedBeforeDelete: false,
    failure: results.find((result): result is PromiseRejectedResult => result.status === 'rejected'),
  }
}
