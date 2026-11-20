CREATE TABLE IF NOT EXISTS seats (
  stage TEXT NOT NULL DEFAULT 'production' CHECK (stage IN ('production', 'preview')),
  code TEXT NOT NULL,
  zone TEXT NOT NULL,
  occupant_name TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('occupied', 'meeting', 'away', 'available')),
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (stage, code)
);

INSERT INTO seats (stage, code, zone, occupant_name, department, status, note)
VALUES
  ('production', 'A-1', '窓際エリア', 'まめ太郎', 'Engineering', 'occupied', '登壇資料の最終確認中'),
  ('production', 'A-2', '窓際エリア', '佐藤 美咲', 'Design', 'occupied', 'UIデザインレビュー対応'),
  ('production', 'A-3', '窓際エリア', '', '', 'available', ''),
  ('production', 'A-4', '窓際エリア', '高橋 健太', 'Engineering', 'meeting', '15:00まで定例MTG'),
  ('production', 'B-1', '中央エリア', '鈴木 陽子', 'Product', 'occupied', 'Q4ロードマップ整理'),
  ('production', 'B-2', '中央エリア', '', '', 'available', ''),
  ('production', 'B-3', '中央エリア', '伊藤 大輔', 'Sales', 'away', '外出中（16:30戻り予定）'),
  ('production', 'B-4', '中央エリア', '渡辺 彩', 'Operations', 'occupied', 'イベント準備中'),
  ('production', 'C-1', '集中ブース', '中村 陸', 'Engineering', 'occupied', 'リリース作業中（話しかけNG）'),
  ('production', 'C-2', '集中ブース', '', '', 'available', ''),
  ('production', 'C-3', '集中ブース', '小林 花', 'Design', 'meeting', 'ユーザーインタビュー中'),
  ('production', 'C-4', '集中ブース', '', '', 'available', ''),
  ('preview', 'A-1', '窓際エリア', 'まめ太郎', 'Engineering', 'occupied', '登壇資料の最終確認中'),
  ('preview', 'A-2', '窓際エリア', '佐藤 美咲', 'Design', 'occupied', 'UIデザインレビュー対応'),
  ('preview', 'A-3', '窓際エリア', '', '', 'available', ''),
  ('preview', 'A-4', '窓際エリア', '高橋 健太', 'Engineering', 'meeting', '15:00まで定例MTG'),
  ('preview', 'B-1', '中央エリア', '鈴木 陽子', 'Product', 'occupied', 'Q4ロードマップ整理'),
  ('preview', 'B-2', '中央エリア', '', '', 'available', ''),
  ('preview', 'B-3', '中央エリア', '伊藤 大輔', 'Sales', 'away', '外出中（16:30戻り予定）'),
  ('preview', 'B-4', '中央エリア', '渡辺 彩', 'Operations', 'occupied', 'イベント準備中'),
  ('preview', 'C-1', '集中ブース', '中村 陸', 'Engineering', 'occupied', 'リリース作業中（話しかけNG）'),
  ('preview', 'C-2', '集中ブース', '', '', 'available', ''),
  ('preview', 'C-3', '集中ブース', '小林 花', 'Design', 'meeting', 'ユーザーインタビュー中'),
  ('preview', 'C-4', '集中ブース', '', '', 'available', '')
ON CONFLICT (stage, code) DO NOTHING;
