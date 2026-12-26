import { request } from '@jetlinks-web/core';
import { postRuntimeNdJson } from '@jetlinks-web-core/utils/ndjson-precision';
import { bufferTime, firstValueFrom, fromEvent, lastValueFrom, takeUntil, tap } from 'rxjs';

export interface RegionStatus { value: 'enabled' | 'disabled'; text: string }
export interface RegionDirectoryRow { id: string; parentId?: string; name: string; fullName?: string; state?: RegionStatus; code?: string; level: number; sortIndex?: number; i18nMessages?: Record<string, Record<string, string>> }
const directoryFields = ['id', 'parentId', 'name', 'state', 'fullName', 'i18nMessages', 'code', 'sortIndex', 'level'];

const BATCH_INTERVAL_MS = 50
const DIRECTORY_BATCH_SIZE = 128
const BUILTIN_BATCH_SIZE = 32

/** 项目目录与内置区划共用平台 NDJSON 传输，取消订阅时释放正在读取的响应。 */
async function streamRegionRows<T extends RegionDirectoryRow>(
  url: string, query: Record<string, unknown>, onBatch: (rows: T[]) => void, signal: AbortSignal, batchSize: number,
): Promise<void> {
  signal.throwIfAborted()
  await lastValueFrom(postRuntimeNdJson<T>(url, query).pipe(
    bufferTime(BATCH_INTERVAL_MS, undefined, batchSize),
    takeUntil(fromEvent(signal, 'abort')),
    tap(rows => {
      if (!rows.length) return
      if (rows.some(row => !row || typeof row.id !== 'string' || typeof row.name !== 'string' || typeof row.level !== 'number'))
        throw new Error('Invalid region directory row')
      onBatch(rows)
    }),
  ), { defaultValue: undefined })
  signal.throwIfAborted()
}

export function streamRegionList(data: Record<string, unknown>, onBatch: (rows: RegionDirectoryRow[]) => void, signal: AbortSignal): Promise<void> {
  return streamRegionRows('/area/_query/no-paging', { ...data, paging: false, includes: directoryFields }, onBatch, signal, DIRECTORY_BATCH_SIZE)
}

// 获取全部地区(树结构)
export const getRegionTree = (data?: any): Promise<any> => request.post(`/area/_all/tree`, data);

// 校验名称是否存在
export const validateName = (name: string, id?: string): Promise<any> => request.get(`/area/name/_validate?name=${name}${id ? `&id=${id}` : ''}`);

//校验行政区划代码是否存在
export const validateCode = (code: string, id?: string): Promise<any> => request.get(`/area/code/_validate?code=${code}${id ? `&id=${id}` : ''}`);

// 删除
export const delRegion = (id: string): Promise<any> => request.remove(`/area/${id}`);

// 保存
export const saveRegion = (data: any): Promise<any> => request.post(`/area`, data);

// 启停走按 ID 局部更新，避免提交整份地区资料。
export const updateRegionState = (id: string, state: RegionStatus['value']) =>
  request.put(`/area/${encodeURIComponent(id)}`, { state })

// 更新
export const updateRegion = (data: any, options?: { hiddenError: boolean }): Promise<any> =>
  request.patch('/area', data, options)

export interface BuiltinRegion {
  id: string
  name: string
  fullName?: string
  code: string
  level: number
}

const builtinQueryUrl = '/area/builtin/_query/no-paging'
const builtinFields = ['id', 'code', 'name', 'level']
const enabledArea = { column: 'state', value: 'enabled' }

export function streamBuiltinOptions(
  { parentId, keyword, pageIndex, pageSize }: { parentId?: string; keyword?: string; pageIndex: number; pageSize: number },
  onBatch: (rows: BuiltinRegion[]) => void, signal: AbortSignal,
): Promise<void> {
  const filter = keyword
    ? { terms: [
        { column: 'name', termType: 'like', value: `%${keyword}%` },
        { column: 'code', termType: 'like', type: 'or', value: `%${keyword}%` },
      ] }
    : parentId ? { column: 'parentId', value: parentId } : { column: 'level', value: 1 }
  return streamRegionRows<BuiltinRegion>(builtinQueryUrl, {
    terms: [enabledArea, filter], pageIndex, pageSize, paging: true,
    sorts: [{ name: 'sortIndex', order: 'asc' }, { name: 'id', order: 'asc' }],
    includes: keyword ? [...builtinFields, 'fullName'] : builtinFields,
  }, onBatch, signal, BUILTIN_BATCH_SIZE)
}

/** 选中未展开的区划时只判断是否存在启用下级。 */
export async function hasBuiltinChildren(parentId: string, signal: AbortSignal): Promise<boolean> {
  signal.throwIfAborted()
  const children = postRuntimeNdJson<Pick<BuiltinRegion, 'id'>>(builtinQueryUrl, {
    terms: [enabledArea, { column: 'parentId', value: parentId }],
    includes: ['id'], paging: true, pageIndex: 0, pageSize: 1,
  }).pipe(takeUntil(fromEvent(signal, 'abort')))
  const child = await firstValueFrom(children, { defaultValue: undefined })
  signal.throwIfAborted()
  return !!child
}

export const importBuiltinRegion = (data: Record<string, unknown>, recursive: boolean):
  Promise<{ success: boolean; status: number }> =>
  request.patch(`/area/builtin/_import?recursive=${recursive}`, data, { hiddenError: true })

export const initializeBuiltinRegions = (): Promise<any> => request.post('/area/builtin/_initialize', {}, { hiddenError: true, timeout: 5 * 60 * 1000 });

export const getBuiltinGeography = (code: string, signal?: AbortSignal): Promise<{ success: boolean; result: unknown; status?: number }> =>
  request.get(`/area/builtin/${encodeURIComponent(code)}/geojson`, {}, { hiddenError: true, signal });

//获取指定树节点的父节点树(包含本身)
export const getParentRegionTree = (idList: any[]): Promise<any> => request.post(`/area/parent/tree`, idList);

//获取指定树节点的子节点树(包含本身)
export const getRegion = (data: any, signal?: AbortSignal): Promise<any> => request.post(`/area/_query/no-paging`, data, signal ? { signal, hiddenError: true } : undefined);

/** Directory reads exclude geometry and business configuration; detail/edit reads use the original entity endpoint. */
export const getRegionList = (data: Record<string, unknown>): Promise<any> => getRegion({
  ...data, includes: directoryFields,
});
export const getRegionDetail = (id: string): Promise<any> => request.get(`/area/${encodeURIComponent(id)}`);

export const updateRegionOrder = (rows: { id: string; parentId: string; sortIndex: number }[]): Promise<any> =>
  request.patch('/area/_sort', rows);
