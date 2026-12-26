import { potionIds, potions, type Potion } from "../content/potions";
import type { State } from "../core/game";

export const remainingSeconds = (s: State, id: Potion, now: number) =>
  Math.max(0, Math.ceil(((s.shop.expires[id] ?? 0) - now) / 1000));

export function PotionShop({
  s,
  now,
  buy,
  use,
  missions,
}: {
  s: State;
  now: number;
  buy: (id: Potion) => void;
  use: (id: Potion) => void;
  missions: () => void;
}) {
  return (
    <>
      <h2 id="shop-heading">芽吹きショップ</h2>
      <p aria-live="polite">芽吹きメダル {s.shop.medals}枚</p>
      <button onClick={missions}>ミッションへ</button>
      {potionIds.map((id) => {
        const item = potions[id];
        const owned = s.shop.owned[id] ?? 0;
        const seconds = remainingSeconds(s, id, now);
        return (
          <section key={id} className="economy-card">
            <h3>{item.name}</h3>
            <p>
              {item.effect} +{item.percent}%・{item.durationMs / 60_000}分
            </p>
            <p>
              所持 {owned}個　
              {seconds
                ? `効果中・残り ${Math.floor(seconds / 60)}分${seconds % 60}秒`
                : "効果なし"}
            </p>
            <div className="economy-navigation">
              <button
                aria-label={`${item.name}を購入 ${item.price}枚`}
                disabled={s.shop.medals < item.price}
                data-tip={`${item.effect} +${item.percent}% · ${item.durationMs / 60_000}分。購入後は所持欄で使用できます。`}
                onClick={() => buy(id)}
              >
                購入 {item.price}枚
              </button>
              <button
                aria-label={`${item.name}を使用`}
                disabled={!owned}
                onClick={() => use(id)}
              >
                {seconds ? "使用して延長" : "使用"}
              </button>
            </div>
          </section>
        );
      })}
    </>
  );
}
