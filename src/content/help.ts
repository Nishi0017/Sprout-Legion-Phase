import type { Building } from "./rules";
import type { Job } from "../core/game";
import type { Material } from "../core/materials";

export const buildingHelp: Record<Building, string> = {
  bed: "畑で仲間を育成。強化すると成長が早まります。",
  road: "NPCの移動経路。舗装されたマスでは移動が速くなります。",
  house: "NPCを雇うための住宅。強化すると定員が増えます。",
  store: "運搬した素材の搬入先。敵素材は上限なしで保管できます。",
  ranch: "親マッシュと餌から岩イノシシを育成。強化で育成が早まります。",
  pond: "購入した稚体と餌から泡ウミガメを育成。強化で育成枠が増えます。",
  pier: "釣り具を使って飛び魚や紅蓮鯉を迎えます。",
  mine: "建設後すぐに自動稼働し、採掘のたびに入金。強化すると収益が増え、採掘も早まります。",
  altar: "研究済みの仲間を召喚。強化すると召喚が早まります。",
  workshop: "素材を使って機械の仲間を製造。強化すると製造が早まります。",
  culture: "素材を使って仲間を培養。強化すると培養が早まります。",
  processor:
    "敵素材から餌と釣り具を自動加工。研究後は部品・培養液も作れます。強化で加工が早まります。",
};
export const jobHelp: Record<Job, string> = {
  plant: "空いた畑に種をまきます。",
  water: "種をまいた畑に水をやります。",
  harvest: "育った仲間を収穫します。",
  farmer: "担当の畑で種まき、水やり、収穫を繰り返します。",
  ranch: "牧場で親の確保と餌やりを担当します。",
  pond: "池で稚体の購入と餌やりを担当します。",
  pier: "加工場の釣り具を使って釣りを担当します。",
  altar: "祭壇の生産を繰り返します。",
  workshop: "製造工房の生産を繰り返します。",
  culture: "培養施設の生産を繰り返します。",
  processor: "加工場で部品・培養液の生産を繰り返します。",
};
export const collectorHelp = "台車で戦場の敵素材を拾い、倉庫へ運びます。";
export const materialHelp: Record<Material, string> = {
  stock: "敵を倒すと戦場に落ちます。タップ・回収係の台車で回収できます。",
  feed: "加工場で敵素材から自動生産できます。",
  gear: "加工場で敵素材から自動生産できます。",
  parts: "加工場の部品レシピで加工できます。",
  fluid: "加工場の培養液レシピで加工できます。",
};
