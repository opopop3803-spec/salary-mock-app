# 給与検定 模擬試験アプリ

## 概要

給与計算実務能力検定2級の模擬試験をスマホで受けられる一問一答形式のWebアプリです。
模試A/B/Cを `exams.json` で登録制管理しており、今後D/E/Fの追加も容易です。

## 起動方法

### 方法1：ローカルサーバー経由（推奨）

```bash
cd app
npx -y serve .
```

表示されたURL（通常 `http://localhost:3000`）をスマホのブラウザで開きます。
同じWi-Fiに接続していれば、PCのIPアドレス（例：`http://192.168.1.xxx:3000`）でスマホからもアクセスできます。

### 方法2：Pythonサーバー

```bash
cd app
python -m http.server 8000
```

`http://localhost:8000` を開きます。

### 方法3：GitHub Pages（外出先からスマホ利用向け）

リポジトリを GitHub に push するだけで、スマホからどこでも利用できます。

**公開手順：**

1. リポジトリを GitHub に push する（`app/` を含むリポジトリ全体）
2. GitHub リポジトリの **Settings** → **Pages** を開く
3. **Source** で「Deploy from a branch」を選択
4. **Branch** でメインブランチ（`main` または `master`）を選択
5. **Folder** で `/app` を選択（⚠ ルートではなく `/app` を選ぶ）
   - `/app` が選べない場合は `/ (root)` を選び、下記の「代替方法」を参照
6. 「Save」をクリック
7. 数分後に `https://<ユーザー名>.github.io/<リポジトリ名>/` でアクセス可能

**代替方法（`/app` が選べない場合）：**

GitHub Pages の Folder 設定では `/` か `/docs` しか選べない場合があります。
その場合は `app/` を `docs/` にリネームするか、以下の方法を使用してください：

```bash
# app/ の中身をリポジトリのルートに配置する専用ブランチを作成
git subtree push --prefix app origin gh-pages
```

Settings → Pages で Branch を `gh-pages` / Folder を `/ (root)` に設定すれば公開されます。

**公開後の注意点：**

- `units/` や `mock_exams/` はリポジトリに含まれていても Pages では公開されません（`/app` をルートに設定した場合）
- 問題・正答・解説は JSON に含まれるため閲覧可能です（学習用途のため問題なし）
- すべて相対パスで参照しているため、サブパス配下でも正常動作します
- HTTPS で配信されるため、スマホのブラウザで安全に利用できます

> ⚠ `file://` プロトコルでは JSON の fetch が制限されるため、方法1〜3を使用してください。

## 使い方

1. トップ画面で模擬試験A/B/Cから受験する模試を選択
2. 1問ずつ4択で回答
3. 回答後に解説が表示される
4. 「☆ 見直し」ボタンで後で見返したい問題にフラグを付けられる
5. 40問終了後に結果画面が表示される
6. 「📥 JSONエクスポート」で結果をダウンロードできる
7. 「📋 模試選択に戻る」で別の模試を受験できる

## 結果画面で確認できること

- 総合得点・合格判定
- 問題形式別正答率（knowledge / judgement / calculation）
- 単元別正答率
- Trap Point（ひっかけ論点）のミス一覧
- 見直しフラグを付けた問題一覧

## ディレクトリ構成

```
app/
├── index.html                    メイン画面
├── style.css                     スタイルシート
├── app.js                        アプリロジック
├── data/
│   ├── exams.json                模試一覧（登録制マスタ）
│   ├── exams/
│   │   ├── mock_exam_A.json      模擬試験A（40問）
│   │   ├── mock_exam_B.json      模擬試験B（40問）
│   │   └── mock_exam_C.json      模擬試験C（40問）
│   └── bank/
│       └── question_bank.json    問題バンク（A/B/C全120問統合）
└── README.md                     このファイル
```

## データ構造

### exams.json

```json
{
  "exam_id": "mock_A",
  "title": "模擬試験A",
  "description": "基礎確認（全主要単元の基本論点を網羅）",
  "file": "data/exams/mock_exam_A.json",
  "kind": "fixed",
  "version": "1.1.0",
  "question_count": 40,
  "difficulty": "standard"
}
```

### 各模試JSON

```json
{
  "exam_id": "mock_A",
  "version": "1.1.0",
  "title": "模擬試験A",
  "description": "...",
  "time_limit_min": 60,
  "pass_score": 70,
  "questions": [
    {
      "question_id": "A-01",
      "display_no": 1,
      "unit": "01_勤怠項目の計算",
      "type": "knowledge",
      "trap_point": null,
      "difficulty": "easy",
      "question": "問題文...",
      "choices": ["選択肢1", "選択肢2", "選択肢3", "選択肢4"],
      "answer": 3,
      "explanation": "解説文..."
    }
  ]
}
```

### question_bank.json

```json
{
  "question_id": "A-01",
  "source_exam": "mock_A",
  "unit": "01_勤怠項目の計算",
  "type": "knowledge",
  "trap_point": null,
  "difficulty": "easy",
  "question": "問題文...",
  "choices": ["選択肢1", ...],
  "answer": 3,
  "explanation": "解説文..."
}
```

### 結果保存データ（LocalStorage / JSONエクスポート）

- `session_id` — 受験セッションの一意ID
- `exam_id` — 模試ID
- `exam_version` — 模試バージョン
- `score` — 得点
- `correct_count` — 正解数
- `answers[]` — 各問の回答詳細

## 模試Dを追加する手順

1. `data/exams/mock_exam_D.json` を A/B/C と同じ構造で作成
2. `data/exams.json` の `exams` 配列にエントリを追加：
   ```json
   {
     "exam_id": "mock_D",
     "title": "模擬試験D",
     "description": "...",
     "file": "data/exams/mock_exam_D.json",
     "kind": "fixed",
     "version": "1.0.0",
     "question_count": 40,
     "difficulty": "standard"
   }
   ```
3. 必要に応じて `question_bank.json` にD の問題を追加

**アプリ側の変更は不要**です。`exams.json` に追加するだけで自動的に選択画面に表示されます。

## 技術仕様

- 静的HTML / CSS / JavaScript のみ
- フレームワーク不使用
- 外部ライブラリ不使用
- ブラウザの LocalStorage を使用して結果を保存
- JSON形式でのエクスポート機能
- GitHub Pages でそのまま公開可能
