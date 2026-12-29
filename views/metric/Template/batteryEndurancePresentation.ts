import { text } from './healthRuleExpressions'

export const batteryFactsId = 'enduranceResultFacts'

export const estimateIssue = {
  parameters: 1,
  batteryMissing: 2,
  batteryRange: 3,
  batteryExpired: 4,
  activityMissing: 5,
  activityZero: 6,
  temperatureConfig: 7,
  temperatureMissing: 8,
  temperatureExpired: 9,
} as const

const issueLabels = {
  [estimateIssue.parameters]: text('本轮续航估算参数无效。', 'Endurance parameters are invalid for this evaluation.', '今回の稼働時間推定パラメーターが無効です。'),
  [estimateIssue.batteryMissing]: text('本轮未取得有效的电量读数。', 'No usable battery reading this evaluation.', '今回は有効な電池残量を取得できませんでした。'),
  [estimateIssue.batteryRange]: text('电量读数不在 0% 至 100% 范围内。', 'The battery reading is outside 0% to 100%.', '電池残量の観測値が 0% から 100% の範囲外です。'),
  [estimateIssue.batteryExpired]: text('电量读数已过期，未用于本轮估算。', 'The battery reading expired and was not used.', '電池残量の観測値が期限切れのため、今回の推定には使いません。'),
  [estimateIssue.activityMissing]: text('本轮未取得活动量历史样本数。', 'The activity history count was unavailable this evaluation.', '今回は活動量の履歴サンプル数を取得できませんでした。'),
  [estimateIssue.activityZero]: text('统计周期内活动量样本数为 0，无法估算耗电速率。', 'No activity samples were found in the period, so the consumption rate cannot be estimated.', '集計期間内の活動量サンプルが 0 件のため、消費速度を推定できません。'),
  [estimateIssue.temperatureConfig]: text('温度修正已启用，但修正参数无效。', 'Temperature correction is enabled, but its settings are invalid.', '温度補正は有効ですが、補正設定が無効です。'),
  [estimateIssue.temperatureMissing]: text('温度修正已启用，但未取得有效的温度读数。', 'Temperature correction is enabled, but no usable temperature reading was found.', '温度補正は有効ですが、有効な温度観測値を取得できませんでした。'),
  [estimateIssue.temperatureExpired]: text('温度修正已启用，但温度读数已过期。', 'Temperature correction is enabled, but the temperature reading expired.', '温度補正は有効ですが、温度観測値が期限切れです。'),
}

const inside = text('温度读数处于参考范围，不修正耗电。',
  'The temperature is within the reference range, so no correction is needed.', '温度は基準範囲内のため、消費量を補正しません。')
const outside = text('温度读数超出参考范围。', 'The temperature is outside the reference range.', '温度の観測値が基準範囲外です。')
const outsideWithReading = text('温度 {temperature}，超出 {lower} 至 {upper} 的参考范围。',
  'Temperature {temperature} is outside the reference range of {lower} to {upper}.', '温度 {temperature} は基準範囲（{lower} ～ {upper}）外です。')
const applied = text('温度读数超出参考范围，本次已按 {factor} 倍耗电修正。',
  'The temperature is outside the reference range. This estimate uses a {factor}× consumption factor.', '温度が基準範囲外のため、今回の推定には消費倍率 {factor} を適用しました。')
const temperatureField = (key: string) => ({ key, unitKey: 'temperatureUnit' })

export const batteryEndurancePresentation = {
  enduranceState: {
    noteFacts: {
      recommended: { key: 'recommended' }, urgent: { key: 'urgent' },
      battery: { key: 'battery', format: 'percent' }, reserve: { key: 'reserve', format: 'percent' },
      issue: { key: 'issue', labels: issueLabels },
    },
    noteOutputs: { days: 'remainingDays' },
    stateNotes: {
      0: [text('预计剩余 {days} 天，尚未进入建议换电窗口（提前 {recommended} 天）。',
        'An estimated {days} days remain. The replacement window has not opened ({recommended}-day lead time).',
        '推定残り日数は {days} 日で、交換推奨期間（{recommended} 日前）には入っていません。'),
        text('预计续航尚未进入建议换电窗口。', 'The estimate is outside the replacement window.', '推定稼働時間は交換推奨期間の範囲外です。')],
      1: [text('预计剩余 {days} 天，已进入建议换电窗口（提前 {recommended} 天）。',
        'An estimated {days} days remain, within the {recommended}-day replacement window.',
        '推定残り日数は {days} 日で、交換推奨期間（{recommended} 日前）に入っています。'),
        text('预计续航已进入建议换电窗口。', 'The estimate is within the replacement window.', '推定稼働時間は交換推奨期間内です。')],
      2: [text('预计剩余 {days} 天，已进入紧急换电窗口（提前 {urgent} 天）。',
        'An estimated {days} days remain, within the {urgent}-day urgent replacement window.',
        '推定残り日数は {days} 日で、緊急交換期間（{urgent} 日前）に入っています。'),
        text('预计续航已进入紧急换电窗口。', 'The estimate is within the urgent replacement window.', '推定稼働時間は緊急交換期間内です。')],
      3: [text('剩余电量 {battery}，已达到或低于安全余量 {reserve}。',
        'The remaining charge of {battery} is at or below the {reserve} safety reserve.', '残量 {battery} は安全残量 {reserve} 以下です。'),
        text('有效电量已达到或低于安全余量。', 'The valid charge reading is at or below the safety reserve.', '有効な残量観測値が安全残量以下になりました。')],
      4: [text('{issue}', '{issue}', '{issue}'),
        text('本轮没有足够依据估算到达安全余量的时间。',
          'There is insufficient evidence to estimate the time until the safety reserve.', '安全残量に達するまでの時間を推定できる情報が不足しています。')],
    },
    note: text('电池续航状态由本轮有效数据计算。',
      'Battery endurance status is calculated from the valid data in this evaluation.', 'バッテリー稼働状態は今回の有効データから算出されます。'),
  },
  temperatureAdjustment: {
    noteFacts: { temperature: temperatureField('temperature'), lower: temperatureField('lower'), upper: temperatureField('upper'),
      factor: { key: 'appliedFactor' }, age: { key: 'temperatureAge', format: 'duration' } },
    stateNotes: {
      0: text('温度不参与本轮估算。', 'Temperature is not used for this estimate.', '今回の推定に温度は使いません。'),
      1: [text('温度 {temperature}，处于 {lower} 至 {upper} 的参考范围内，不修正耗电。',
        'Temperature {temperature} is within the reference range of {lower} to {upper}, so no correction is needed.',
        '温度 {temperature} は基準範囲（{lower} ～ {upper}）内のため、消費量を補正しません。'), inside],
      2: [text(`${outsideWithReading.zh}本次已按 {factor} 倍耗电修正。`,
        `${outsideWithReading.en} This estimate uses a {factor}× consumption factor.`, `${outsideWithReading.ja} 今回の推定には消費倍率 {factor} を適用しました。`),
        applied, outsideWithReading, outside],
      3: [text('最近一次温度上报距今 {age}，读数已过期。',
        'The last temperature report was {age} ago and has expired.', '最新の温度報告から {age} が経過し、観測値が期限切れです。'),
        text('本轮未取得可用于修正的温度读数。', 'No temperature reading was available for correction.', '今回は補正に使える温度観測値がありません。')],
      4: issueLabels[estimateIssue.temperatureConfig],
    },
  },
}
