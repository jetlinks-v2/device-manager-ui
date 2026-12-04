export const text = (zh: string, en: string, ja: string) => ({ zh, en, ja })
export type Text = ReturnType<typeof text>
export const ref = (id: string, ...path: string[]) => ({ type: 'reference', id, path })
export const param = (key: string) => ref('params', key)
export const number = (value: number) => ({ type: 'literal', valueType: Number.isInteger(value) ? 'int' : 'double', value: String(value) })
export const boolean = (value: boolean) => ({ type: 'literal', valueType: 'boolean', value })
export const absent = { type: 'literal', valueType: 'null', value: null }
export const binary = (operator: string, left: object, right: object) => ({ type: 'binary', operator, left, right })
export const eq = (a: object, b: object) => binary('eq', a, b)
export const ne = (a: object, b: object) => binary('ne', a, b)
export const ge = (a: object, b: object) => binary('ge', a, b)
export const le = (a: object, b: object) => binary('le', a, b)
export const lt = (a: object, b: object) => binary('lt', a, b)
export const gt = (a: object, b: object) => binary('gt', a, b)
const logical = (operator: string, operands: object[]) => operands.length === 1 ? operands[0] : ({ type: 'logical', operator, operands })
export const and = (...operands: object[]) => logical('and', operands)
export const or = (...operands: object[]) => logical('or', operands)
export const when = (condition: object, whenTrue: object, whenFalse: object) => ({ type: 'conditional', condition, whenTrue, whenFalse })
export const tree = (root: object) => ({ version: 1, root })
export const input = (key: string, presence: 'optional' | 'required' = 'required', maxAge?: string) => ({
  id: key, metricId: key, presence, ...(maxAge && { maxAge }),
})
export const schedule = { mode: 'none', timeMode: 'processing', emitPolicy: 'onSchedule', emitInterval: 'PT1M' }
export const now = ref('sample', 'processTime')
export const enabledAt = ref('sample', 'tags', 'enabledAt')
export const seconds = (milliseconds: object) => binary('divide', milliseconds, { type: 'literal', valueType: 'double', value: '1000.0' })
export const since = (time: object) => seconds(binary('subtract', now, time))
export const knownActivation = and(ne(enabledAt, absent), gt(enabledAt, number(0)), ge(now, enabledAt))
export const monitoring = [text('等待数据', 'Waiting for reports', 'データ待ち'), text('监测正常', 'Monitoring operational', '監視正常'),
  text('首次上报超时', 'First report overdue', '初回報告遅延'), text('持续停报', 'Reporting stopped', '報告停止'), text('无法判定', 'Unable to assess', '評価不能')]
