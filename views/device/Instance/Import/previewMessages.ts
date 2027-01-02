export const messages = {
  zh: {
    hint: '只核对当前产品的编号与名称。接入配置、标签和导入资格仍需核实。未选择产品列时，按当前产品整理。',
    existing: '当前可见目录已存在', unchecked: '身份未核实', missing: '缺少必填值', duplicate: '表内编号重复',
    wrong: '与所选产品不符', line: '原行号', note: '核对结果', failed: '无法核实当前产品、权限或模板。请返回重新选择。',
    download: '下载整理表', incomplete: '整理表保留全部数据行和问题标记，不包含未映射列。请勿直接导入。',
  },
  'zh-TW': {
    hint: '僅核對目前產品的編號與名稱。接入設定、標籤和匯入資格仍需核實。未選取產品欄時按目前產品整理。',
    existing: '目前可見目錄已存在', unchecked: '身分未核實', missing: '缺少必填值', duplicate: '表內編號重複',
    wrong: '與所選產品不符', line: '原列號', note: '核對結果', failed: '無法核實目前產品、權限或範本。請返回重新選擇。',
    download: '下載整理表', incomplete: '整理表保留全部資料列和問題標記，不含未對應欄位。請勿直接匯入。',
  },
  en: {
    hint: 'Review IDs and names for the selected product. Settings, tags and eligibility still need checking. Unmapped product IDs use the selected product.',
    existing: 'Found in the visible directory', unchecked: 'Identity unverified', missing: 'Required value missing', duplicate: 'Duplicate ID in file',
    wrong: 'Different product', line: 'Source row', note: 'Review', failed: 'Could not verify the product, permissions or template. Go back and select again.',
    download: 'Download review sheet', incomplete: 'Includes all data rows and issues. Unmapped columns are excluded. Do not import this sheet directly.',
  },
  ja: {
    hint: '選択した製品の ID と名前のみ確認します。接続設定、タグ、インポート可否は未確認です。製品列を指定しない場合は選択中の製品を使います。',
    existing: '表示可能な一覧に登録済み', unchecked: '識別情報未確認', missing: '必須値がありません', duplicate: 'ファイル内の ID が重複',
    wrong: '選択した製品と不一致', line: '元の行番号', note: '確認結果', failed: '製品、権限またはテンプレートを確認できません。戻って選択し直してください。',
    download: '確認表をダウンロード', incomplete: '全データ行と指摘事項を含みます。未割り当ての列は除外されます。このままインポートしないでください。',
  },
}
