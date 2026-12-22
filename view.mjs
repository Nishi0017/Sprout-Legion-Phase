import {start, tick, tend, actions, cost} from './game.mjs'

const state = start()
const field = document.querySelector('#field').getContext('2d')
const palette = {k:'#292342', w:'#fff4dc', d:'#e1bbba', r:'#fa8378',
  g:'#489544', l:'#b2e95e', p:'#8854b5', v:'#d283f6', b:'#573d86', y:'#ffd960'}
const leaves = [
  '..kkk...kkk..',
  '.kllgk.klllk.',
  '.kgllgkglggk.',
  '..kkggggkkk..',
  '....kkgk.....']
const turnip = [...leaves,
  '...kkkkkkk...',
  '..kwwwwwwwk..',
  '.kwwwwwwwwwk.',
  '.kwwkwwwkwwk.',
  '.krwkwwwkwrk.',
  '.kdwwwwwwwdk.',
  '..kdddddddk..',
  '...kkkdkkk...',
  '.....kk......']
const slime = [
  '.....kkkk....',
  '....kvvvpk...',
  '...kvwvvvpk..',
  '..kvvvvvvppk.',
  '.kvkkvvvkkpk.',
  '.kpwykvkywpk.',
  'kppkkpppkkppk',
  'kpppppkpppppk',
  'kbbpppppppbbk',
  '.kkkkkkkkkkk.']
function rect(ctx,x,y,w,h,c) {
  ctx.fillStyle = c
  ctx.fillRect(Math.round(x),Math.round(y),w,h)
}
function sprite(ctx,rows,x,y,size) {
  rows.forEach((row,j)=>[...row].forEach((pixel,i)=>{
    if(pixel!=='.') rect(ctx,x+i*size,y+j*size,size,size,palette[pixel])
  }))
}
const landscape = document.createElement('canvas')
landscape.width = 360
landscape.height = 132
const bg = landscape.getContext('2d')
rect(bg,0,0,360,132,'#85dae6')
for (const [x,y] of [[21,22],[147,11],[193,29],[311,16]]) {
  rect(bg,x,y,38,5,'#fef9db')
  rect(bg,x+6,y-4,23,5,'#fef9db')
  rect(bg,x+11,y-8,11,5,'#fef9db')
}
for (let x=0;x<360;x+=3) {
  rect(bg,x,47+13*Math.cos(x/17),3,50,'#5eb8b5')
  rect(bg,x,61+10*Math.sin(x/24),3,40,'#428e8a')
}
for(let x=0;x<360;x+=9) {
  const y=55+Math.round(9*Math.sin(x*7))
  for(let i=0;i<5;i++) rect(bg,x-2*i,y+i*5,4*i+3,8,i<2?'#468269':'#316757')
}
rect(bg,0,80,360,52,'#92c758')
rect(bg,0,94,360,20,'#e8b479')
for(let i=0;i<200;i++){
  const y=81+i*13%51
  rect(bg,i*137%360,y,4,2,y>=94&&y<112?'#d39a65':i%3?'#75aa4d':'#ffea8f')
}
for(let x=7;x<63;x+=12){
  rect(bg,x,76,4,15,'#884f43')
  rect(bg,x,76,3,13,'#edb979')
}
rect(bg,4,81,62,4,'#ba714e')
rect(bg,24,38,3,45,'#643d3a')
rect(bg,27,39,22,14,'#d85051')
rect(bg,35,42,5,8,'#ffcd65')
function health(x,hp,max,color) {
  rect(field,x,67,26,4,palette.k)
  rect(field,x+1,68,Math.floor(24*hp/max),2,color)
}
function battle(time) {
  field.drawImage(landscape,0,0)
  if (!state.income) {
    rect(field,301,102,27,4,'#b78157')
    sprite(field,slime,301+(state.flash?3:0),83+Math.sin(time/220)*2,2)
    health(301,state.enemy,6,'#ff786e')
  } else {
    field.fillStyle=palette.k
    field.font='bold 12px monospace'
    field.fillText('+12 G',294,68+state.income/3)
  }
  for (const u of state.units) {
    rect(field,u.x,102,24,4,'#b78157')
    sprite(field,turnip,u.x+(u.cooldown>36?5:0),75+Math.sin(time/80+u.x)*2,2)
    health(u.x,u.hp,4,'#9bea73')
  }
}
const plots=state.plots.map((_,i)=>{
  const button=document.createElement('button')
  button.innerHTML='<canvas width="96" height="42"></canvas><span></span>'
  button.onclick=()=>{ tend(state,i); renderPlots() }
  document.querySelector('section').append(button)
  return button
})
function renderPlots(){
  plots.forEach((button,i)=>{
    const stage=state.plots[i]
    const label=actions[stage]+(stage===0?'  5 G':stage===2?' '+Math.ceil((180-state.growth[i])/60)+'秒':'')
    button.disabled=stage===2 || (stage===0 && state.gold<cost)
    if (label===button.textContent) return
    button.dataset.stage=stage
    button.querySelector('span').textContent=label
    button.setAttribute('aria-label', '畑'+(i+1)+' '+label)
    const ctx=button.querySelector('canvas').getContext('2d')
    ctx.clearRect(0,0,96,42)
    rect(ctx,12,29,72,10,'#553633')
    rect(ctx,9,26,78,9,'#9e5e41')
    rect(ctx,14,24,68,7,'#c47e50')
    for(let x=17;x<85;x+=14) rect(ctx,x,28,6,3,'#844640')
    if(stage===1) rect(ctx,45,22,6,5,'#ffde82')
    if(stage===2) sprite(ctx,leaves,35,16,2)
    if(stage===3) sprite(ctx,turnip,35,1,2)
  })
}
let previous=performance.now(), elapsed=0
function frame(now){
  elapsed+=Math.min(250,now-previous)
  previous=now
  while(elapsed>=1000/60){
    tick(state)
    elapsed-=1000/60
  }
  battle(now)
  renderPlots()
  document.querySelector('output').textContent=state.gold+' G'
  document.querySelector('#score').textContent='討伐 '+state.kills
  document.querySelector('#status').textContent=state.income?'討伐成功 ＋12 G':
    state.units.length?'出撃中 '+state.units.length+' 体　敵 HP '+state.enemy+'/6':'収穫すると自動出撃'
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
