export const cost = 5
export const reward = 12
export const actions = ['種をまく', '水をやる', '育成中', '収穫する']
export function start() {
  return {gold: 20, plots: [0,0,0], growth: [0,0,0], units: [], kills: 0,
    enemy: 6, cooldown: 0, flash: 0, income: 0}
}

export function tend(state, i) {
  switch (state.plots[i]) {
    case 0:
      if (state.gold < cost) return
      state.gold -= cost
      state.plots[i] = 1
      break
    case 1:
      state.plots[i] = 2
      break
    case 3:
      state.units.push({x: 32, hp: 4, cooldown: 0})
      state.plots[i] = state.growth[i] = 0
  }
}

// Fixed 60 Hz simulation. Each round consumes the front fighter.
export function tick(s) {
  for (let i = 0; i < s.plots.length; i++) {
    if (s.plots[i] === 2 && ++s.growth[i] >= 180) s.plots[i] = 3
  }
  if (s.flash) s.flash--
  if (s.income) s.income--
  s.units.forEach((u,i) => {
    u.x = Math.min(266 - i * 26, u.x + 1.25)
  })
  const first = s.units[0]
  if (first?.x !== 266 || s.income) return
  if (s.cooldown-- <= 0) {
    first.hp--
    s.cooldown = 59
  }
  if (first.cooldown-- <= 0) {
    s.enemy -= 2
    s.flash = 10
    first.cooldown = 44
  }
  if (!s.enemy || !first.hp) {
    s.units.shift()
    s.cooldown = 0
    if (!s.enemy) {
      s.kills++
      s.gold += reward
      s.income = 60
      s.enemy = 6
    }
  }
}
