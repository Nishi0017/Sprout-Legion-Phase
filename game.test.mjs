import test from 'node:test'
import assert from 'node:assert/strict'
import {start, tick, tend} from './game.mjs'

function advance(s, frames){
  for(let i=0;i<frames;i++) tick(s)
}

test('水やり前は育たず、成長途中の操作でも収穫されない',()=>{
  const s=start()
  tend(s,0)
  advance(s,360)
  assert.equal(s.plots[0],1)
  tend(s,0)
  advance(s,179)
  tend(s,0)
  assert.equal(s.units.length,0)
  advance(s,1)
  assert.equal(s.plots[0],3)
  assert.equal(s.gold,15)
})

test('3区画の同時収穫で順番に戦闘し、報酬は各1回',()=>{
  const s=start()
  for(const i of [0,1,2]){
    tend(s,i)
    tend(s,i)
  }
  advance(s,180)
  for(const i of [0,1,2]) tend(s,i)
  assert.equal(s.units.length,3)
  advance(s,200)
  assert.equal(s.enemy,4)
  assert.equal(s.units[0].hp,3)
  assert.equal(s.gold,5)
  advance(s,1200)
  assert.equal(s.kills,3)
  assert.equal(s.gold,41)
  assert.equal(s.units.length,0)
  tend(s,0)
  assert.equal(s.gold,36)
})

test('資金不足のときは種を買えない',()=>{
  const s=start()
  s.gold=4
  tend(s,0)
  assert.equal(s.gold,4)
  assert.equal(s.plots[0],0)
})
