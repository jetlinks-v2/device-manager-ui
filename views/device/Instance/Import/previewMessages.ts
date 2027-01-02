export const messages = {
  zh: {
    reviewCount: '共 {rows} 行，{issues} 行需核对。同一行有多项问题只计一次。仅目录未见不计入问题行，也不代表可以新增。',
    hint: '第 1 行是表头。未映射产品列时按当前产品整理。目录中未见的编号仍需核实，接入配置、标签和导入资格待查。',
    existing: '当前可见目录已存在', notSeen: '当前可见目录未见', unchecked: '身份未核实', missing: '缺少必填值', duplicate: '表内编号重复',
    wrong: '产品 ID 与所选产品不符', line: '原行号', note: '核对结果', failed: '无法核实当前产品、权限或模板。请返回重新选择。',
    download: '下载整理表', incomplete: '整理表保留全部数据行和问题标记，不包含未映射列。请勿直接导入。',
  },
  'zh-TW': {
    reviewCount: '共 {rows} 列，{issues} 列需核對。同一列有多項問題只計一次。僅目錄未見不計入問題列，也不代表可以新增。',
    hint: '第 1 列是標題。未對應產品欄時按目前產品整理。目錄中未見的編號仍需核實，接入設定、標籤和匯入資格待查。',
    existing: '目前可見目錄已存在', notSeen: '目前可見目錄未見', unchecked: '身分未核實', missing: '缺少必填值', duplicate: '表內編號重複',
    wrong: '產品 ID 與所選產品不符', line: '原列號', note: '核對結果', failed: '無法核實目前產品、權限或範本。請返回重新選擇。',
    download: '下載整理表', incomplete: '整理表保留全部資料列和問題標記，不含未對應欄位。請勿直接匯入。',
  },
  en: {
    reviewCount: '{issues} of {rows} rows need review. Each row counts once. A directory miss alone is neither an issue nor proof that a device can be added.',
    hint: 'Row 1 is the header. An unmapped product column uses the selected product. Verify unmatched IDs, settings, tags and import eligibility separately.',
    existing: 'Found in the visible directory', notSeen: 'Not found in the visible directory', unchecked: 'Identity unverified', missing: 'Required value missing', duplicate: 'Duplicate ID in file',
    wrong: 'Product ID differs from the selected product', line: 'Source row', note: 'Review', failed: 'Could not verify the product, permissions or template. Go back and select again.',
    download: 'Download review sheet', incomplete: 'Includes all data rows and issues. Unmapped columns are excluded. Do not import this sheet directly.',
  },
  ja: {
    reviewCount: '全 {rows} 行のうち {issues} 行は確認が必要です。複数の問題があっても 1 行として数えます。一覧にないだけでは問題に含めず、新規登録の可否も判断できません。',
    hint: '1 行目は見出しです。製品列を指定しない場合は選択中の製品を使います。一覧にない ID、接続設定、タグ、インポート可否は別途確認が必要です。',
    existing: '表示可能な一覧に登録済み', notSeen: '表示可能な一覧に該当なし', unchecked: '識別情報未確認', missing: '必須値がありません', duplicate: 'ファイル内の ID が重複',
    wrong: '製品 ID が選択した製品と不一致', line: '元の行番号', note: '確認結果', failed: '製品、権限またはテンプレートを確認できません。戻って選択し直してください。',
    download: '確認表をダウンロード', incomplete: '全データ行と指摘事項を含みます。未割り当ての列は除外されます。このままインポートしないでください。',
  },
}
