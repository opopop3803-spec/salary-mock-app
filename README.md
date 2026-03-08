# 給与検定 模擬試験アプリ

## 概要

給与計算実務能力検定2級の模擬試験をスマホで受けられるWebアプリです。

- **フル模試** — 40問 / 100点満点の通し演習
- **短問演習** — 5〜7問 / 毎回違う問題セットで集中ドリル

## 起動方法

```bash
cd app && npx -y serve .
```

GitHub Pages: Settings → Pages → `/app` で公開可能。

## 使い方

### フル模試
📋 フル模試 → A/B/C 選択 → 40問回答 → 詳細結果

### 短問演習
⚡ 短問演習 → family をタップ → 自動抽出で即開始

**generated family** は毎回 question_bank から問題をランダム抽出。直近出題した問題を避ける repeat_policy 付き。
**fixed family** は問題プール不足のため固定バリアントで提供（展開して選択）。

## Drill の2方式

| | Generated（抽出型） | Fixed（固定型） |
|---|---|---|
| 出題方式 | question_bank からランダム抽出 | 固定 JSON から読み込み |
| 問題の変化 | **毎回違う** | 同じバリアントは同じ問題 |
| repeat_policy | ✅ 直近出題を自動回避 | ❌ なし |
| 適用 family | jsi, tm, jt, yeb, psi, mixed_easy | ca, cd |
| 移行条件 | プール16問以上 | プール15問以下 |

## Family 一覧

| family_id | 方式 | プール | 問数/回 | repeat_policy |
|---|---|---|---|---|
| judgement_social_insurance | 🔄 generated | 26問 | 5問 | cooldown 2回, 履歴20件 |
| trap_mixed | 🔄 generated | 38問 | 7問 | cooldown 2回, 履歴28件 |
| judgement_tax | 🔄 generated | 18問 | 5問 | cooldown 2回, 履歴15件 |
| year_end_basic | 🔄 generated | 22問 | 6問 | cooldown 2回, 履歴18件 |
| procedure_social_insurance | 🔄 generated | 16問 | 5問 | cooldown 2回, 履歴12件 |
| mixed_easy | 🔄 generated | 120問 | 6問 | cooldown 2回, 履歴40件 |
| calc_attendance | 📌 fixed | 14問 | 5問 | — |
| calc_deduction | 📌 fixed | 15問 | 5問 | — |

## repeat_policy の仕組み

1. generated drill 完了時に、出題した question_id のリストを localStorage に保存
2. 次回同じ family を選択すると、直近 `cooldown_sessions` 回分の出題問題を「回避リスト」に入れる
3. プールから回避リスト外の問題を優先的に抽出
4. プール全体を使い切った場合は、最も古い問題から再出題を許可

## 結果JSON構造（generated drill）

```json
{
  "mode": "drill",
  "session_id": "uuid",
  "family_id": "trap_mixed",
  "drill_mode": "generated",
  "generated_at": "2026-03-08T...",
  "question_ids": ["A-03", "B-10", "C-04", ...],
  "started_at": "...",
  "completed_at": "...",
  "question_count": 7,
  "score": 5,
  "correct_count": 5,
  "answers": [...]
}
```

## ディレクトリ構成

```
app/
├── index.html / app.js / style.css
├── data/
│   ├── exams.json              フル模試一覧
│   ├── exams/                  模試JSON（A/B/C）
│   ├── drills.json             ドリル family 定義
│   ├── drills/                 固定ドリルJSON（legacy）
│   └── bank/question_bank.json 問題バンク（抽出元）
└── README.md
```

## 追加手順

### generated family を追加
1. question_bank.json に問題が存在することを確認
2. drills.json の `families[]` に family 定義を追加（mode: "generated"）
3. コード変更不要

### fixed → generated へ移行
1. 問題プールが16問以上に増えたら mode を "generated" に変更
2. selection_rules と repeat_policy を追加
3. 固定 JSON は残しても削除してもよい
