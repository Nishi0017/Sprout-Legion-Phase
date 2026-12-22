# Sprout Legion — Phase 1

- 仮版を TypeScript / Vite / React / Phaser 3 に移行。4マス栽培、門への移動、有限の待機列、Wave 1〜3、周回、敗北、緊急種を実装。操作手順と暫定値は README 参照。
- Node 24 で typecheck、Vitest 7件、build、Playwright 3件成功。Chromium で PC とスマホ相当のタップ・カメラ操作、初勝利と再購入、敗北と再挑戦を確認。
- 未検証は実機、Safari、Firefox。Vite は Phaser を含む約1.50 MBのチャンクに警告。管理先は Nishi0017/Sprout-Legion-Phase。ゲームは未公開。
- Phase 2 は未着手。NPC 作業は src/core/game.ts の command を共用し、予約後の手動操作と容量変化を再検証する。保存は未実装。
