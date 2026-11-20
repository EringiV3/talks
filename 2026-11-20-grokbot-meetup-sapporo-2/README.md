# Grok Bot Meetup Sapporo #2（2026-11-20）

SpaceX SI コミュニティアンバサダーセッション登壇用アセットです。

## 収録アセット

- [`office-seating/`](./office-seating/) — **Live Apps デモ用：オフィス座席表管理アプリ**
  - Node.js + Express + PostgreSQL（`DATABASE_URL` 自動検出・テーブル自動初期化）
  - ローカルでは `DATABASE_URL` なしでもインメモリで即起動可能
  - Cursor Live Apps にデプロイすると、自動プロビジョニングされた PostgreSQL に永続化されます

## Live Apps デプロイ手順（デモ用）

1. Cursor でこのリポジトリを開き、Cloud Agent に以下のように依頼する：
   > `2026-11-20-grokbot-meetup-sapporo-2/office-seating` を Cursor Live Apps としてデプロイして。PostgreSQL を使って `DATABASE_URL` を設定してほしい。
2. セキュリティチェック完了後、Live Apps 画面から公開 URL を発行して動作確認。
3. 画面右上のバッジが **`PostgreSQL 接続中`** になっていること、座席の着席・退席・リロード後に永続化されることを確認。
