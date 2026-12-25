# Sprout Legion 開発引き継ぎ

Phase 7-B と追加調整まで実装済み。7-C は仕様確定と依頼待ち。範囲は [ROADMAP.md](ROADMAP.md) の該当項目で確認する。

## 直近のゲーム変更（5e5c03e）

- 増設・雇用・研究費を指数化。第3章から敵の数と強さが上がり、範囲攻撃が加わる。敵は最大64体、味方は行進中の個体を優先して最大120体描画する。
- 保存は v6。旧セーブの交戦中の後半Waveは終了まで旧ルールを使う。
- 型チェック、ビルド、コア79件、負荷・長時間2件、Chromium関連7件が合格。実機と第7章以降の長時間手動プレイは未検証。

## 作業箇所の早見表

章番号は [ゲーム仕様](GAME_DESIGN.md) と [設計](ARCHITECTURE.md) に対応。パスは src/ 以下。

| 対象 | 仕様 | 設計 | 主なファイル |
| --- | --- | --- | --- |
| 栽培・NPC・施設 | 3、4、7 | 5 | core/game.ts、core/workers.ts、core/village.ts、core/estate.ts |
| 戦闘・寿命 | 5 | 6 | content/enemies.ts、content/rules.ts、core/game.ts、core/allies.ts |
| 価格・研究 | 8、9 | 4 | core/estate.ts、core/frontier.ts、content/skills.ts |
| 保存・離席 | 10 | 7 | persistence/save.ts、persistence/away.ts |
| 操作・描画 | 11 | 8 | ui/main.tsx、rendering/map.ts、rendering/visibleAllies.ts |

[過去の記録](docs/HANDOFF_HISTORY.md) は旧挙動を調べるときに参照する。

## スマホのカメラ位置

- ブラウザの表示領域が変わっても、カメラの中心を維持する。拡大率は新しい画面サイズの下限に達した場合だけ調整する。
- スマホ相当のChromiumで、ドラッグ後の画面高さ変更を検証した。スマホ実機は未検証。

## スキルツリーの魂消費

- 有料スキルは資金と指定種の魂で解放。費用は src/content/skills.ts に定義し、カードに魂の所持数と必要数を表示する。
- 型チェック、ビルド、コア80件、長時間進行1件、Chromium関連6件が合格。公開試遊ページはカメラ修正版。
