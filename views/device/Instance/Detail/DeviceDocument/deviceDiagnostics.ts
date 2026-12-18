type DiagnosticSubject = {
  kind: 'alarm' | 'metric'
  deviceId: string
  deviceName?: string
  productId?: string
  title: string
  detail?: string
  value?: string
  time?: number
  typeHint?: string
}
export type DiagnosticSnapshot = DiagnosticSubject & {
  relatedOutputs?: { id: string; label: string; snapshot: DiagnosticSubject }[]
}
export type DiagnosticTopic = 'storage' | 'connection' | 'reporting' | 'resource' | 'general'
export type DiagnosticReply = {
  question: string
  answer: string
  next: string
  reference: { title: string; section: string; excerpt: string }
}

export function diagnosticTopic(snapshot: DiagnosticSnapshot): DiagnosticTopic {
  const text = [snapshot.title, snapshot.detail, snapshot.typeHint].filter(Boolean).join(' ')
  if (/disk|storage|iops|磁盘|存储|写盘|ディスク/i.test(text)) return 'storage'
  if (/offline|heartbeat|reconnect|connection|disconnect|离线|掉线|心跳|连接|重连|オフライン/i.test(text)) return 'connection'
  if (/report|timeout|quality|上报|报文|超时|缺数|欠損/i.test(text)) return 'reporting'
  if (/cpu|memory|ram\b|healthScore|运行健康|负载|内存|资源|負荷/i.test(text)) return 'resource'
  return 'general'
}

type Translate = (key: string, params?: Record<string, string>) => string

export function diagnosticQuestion(snapshot: DiagnosticSubject, t: Translate): string {
  if (snapshot.kind === 'alarm') return t('DeviceDiagnostics.alarmQuestion', { title: snapshot.title })
  return snapshot.value
    ? t('DeviceDiagnostics.metricValueQuestion', { title: snapshot.title, value: snapshot.value })
    : t('DeviceDiagnostics.metricQuestion', { title: snapshot.title })
}

export function diagnosticReply(snapshot: DiagnosticSnapshot, question: string, t: Translate, followUp = false): DiagnosticReply {
  const topic = diagnosticTopic(snapshot)
  const topicKey = `DeviceDiagnostics.topic.${topic}`
  const answer = !followUp ? 'first' : /验证|恢复|verify|recover|復旧/i.test(question) ? 'verify' : 'follow'
  return {
    question,
    answer: snapshot.kind === 'metric' && !followUp
      ? t(snapshot.value ? `${topicKey}.metricFirst` : 'DeviceDiagnostics.metricNoReading')
      : t(`${topicKey}.${answer}`),
    next: t(snapshot.kind === 'metric' && !followUp ? 'DeviceDiagnostics.metricNext' : `${topicKey}.next`),
    reference: diagnosticGuideReference(topic, t),
  }
}

const guideTopics: DiagnosticTopic[] = ['storage', 'connection', 'reporting', 'resource', 'general']

function diagnosticGuideReference(topic: DiagnosticTopic, t: Translate): DiagnosticReply['reference'] {
  const key = `DeviceDiagnostics.topic.${topic}`
  return { title: t('DeviceDiagnostics.guide'), section: t(`${key}.section`), excerpt: t(`${key}.excerpt`) }
}

export function searchDiagnosticGuide(keyword: string, t: Translate) {
  const query = keyword.trim().toLowerCase()
  if (!query) return []
  return guideTopics.map(topic => ({ topic, ...diagnosticGuideReference(topic, t) }))
    .filter(({ section, excerpt }) => `${section} ${excerpt}`.toLowerCase().includes(query))
}
