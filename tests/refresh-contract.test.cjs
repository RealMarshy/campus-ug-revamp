'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const core=require('../core.js');
const {verifyJournal,compareTraffic,renewals}=require('./refresh-contract.cjs');
const origin='http://127.0.0.1:8765',prefix='ugr2:'+origin+':42:',key='2026-11';
const now=Date.UTC(2026,10,11,15),history=prefix+'history',verification=prefix+'verification';
const month=t=>({type:'month',key,value:{t,items:[]}});
function cycle(){
  const mark={type:'manual',key:'assign:7',value:{participation:'yes',t:now-2000}};
  const snapshot=(stamp,changes)=>({
    [history]:{schema:1,changes},[verification]:{schema:1,calendar:{[key]:stamp},records:{}},
    [prefix+'presentation']:{schema:1,autoRefreshMinutes:0}
  });
  const before=snapshot(now-1000,[month(now-1000),mark]);
  const after=snapshot(now,[structuredClone(mark),month(now)]);
  return {before,after,origin,prefix,now};
}
const session=(x,c=core)=>verifyJournal(x,c);
const refresh=x=>verifyJournal({...x,months:[key]},core);
test('session conserva el prefijo útil al retirar solo el respaldo vacío y reproduce el estado',()=>{
  const x=cycle();
  assert.deepEqual(session(x),{conservadas:1,retiradas:1,agregadas:1});
  const unmodified=structuredClone(x);
  unmodified.after=unmodified.before;
  assert.equal(session(unmodified).retiradas,0);
  assert.deepEqual(refresh(x),{meses:[key],retiradas:1,agregadas:1});
  assert.deepEqual(x,cycle());
});
test('session detecta divergencia de la reproducción aunque se conserve la secuencia',()=>{
  const divergent={readState(...args){
    const state=core.readState(...args);
    if(state.history.changes.length===3)state.manual['assign:7']='no';
    return state;
  }};
  assert.throws(()=>session(cycle(),divergent),/reconstrucción/);
});
for(const [name,alter] of [
  ['mes con elementos',(a)=>a[0].value.items.push({id:'8'})],
  ['membresía explícita vacía',(a)=>a[0].value.activeIds=[]],
  ['metadato ajeno',(a)=>a[0].extra=1],
  ['sello nulo',(a)=>a[0].value.t=0],
  ['marca perdida',(_,b)=>b.shift()],
  ['orden alterado',(_,b)=>b.reverse()],
  ['valor cambiado',(_,b)=>b[0].value.participation='no'],
  ['sin sucesor',(_,b)=>b.pop()],
  ['otro mes',(_,b)=>b[1].key='2026-12'],
  ['sello regresivo',(_,b)=>b[1].value.t-=2000],
  ['sello futuro',(_,b)=>b[1].value.t++]
]){
  test('session y renovación rechazan '+name,()=>{
    const x=cycle();alter(x.before[history].changes,x.after[history].changes);
    assert.throws(()=>session(x),/Historial/);
    assert.throws(()=>refresh(x),/Historial/);
  });
}
test('renovación rechaza sellos huérfanos, meses extra, cambios de miembros o de otra cuenta',()=>{
  for(const alter of [
    x=>x.before[verification].calendar[key]++,
    x=>x.after[verification].calendar[key]--,
    x=>x.after[history].changes.push(month(now)),
    x=>x.after[history].changes[1].value.activeIds=[],
    x=>x.after[history].changes[1].value.items.push({id:'9'}),
    x=>x.after[prefix+'presentation'].autoRefreshMinutes=5,
    x=>x.after['ugr2:'+origin+':99:history']={schema:1,changes:[]}
  ]){
    const x=cycle();alter(x);assert.throws(()=>refresh(x),/Historial/);
  }
  assert.throws(()=>verifyJournal({...cycle(),months:[key,key]},core),/repetidos/);
});
test('smart-refresh exige las seis renovaciones y conserva la comparación estricta del resto',()=>{
  const labels=['repeat','expired','twoTabs','largeRefresh','largeRepeat','nextDay'];
  assert.deepEqual(Object.keys(renewals),labels);
  const prior={},result={traffic:{},samples:{},renewals:{}};
  for(const label of [...labels,'warm']){
    const n=label==='nextDay'?6:3;
    prior[label]={physical:4,retries:0,fingerprint:'fixture',writes:label==='warm'?[]:['verification']};
    result.traffic[label]={...prior[label],writes:label==='warm'?[]:['history,verification']};
    result.samples[label]={calendar:n};
    result.renewals[label]={agregadas:n};
  }
  const saved=structuredClone(prior);compareTraffic(result,prior);
  for(const alter of [
    x=>x.traffic.repeat.physical++,x=>x.traffic.expired.retries++,
    x=>x.traffic.twoTabs.fingerprint='otra',x=>x.traffic.largeRefresh.writes=['verification'],
    x=>x.traffic.largeRepeat.writes.push('history'),x=>x.traffic.nextDay.writes=['history,manual,verification'],
    x=>x.traffic.warm.writes=['history,verification'],x=>x.renewals.repeat.agregadas--,
    x=>x.samples.expired.calendar++,x=>delete x.traffic.warm
  ]){
    const mutant=structuredClone(result);alter(mutant);assert.throws(()=>compareTraffic(mutant,prior),assert.AssertionError);
  }
  const bad=structuredClone(prior);bad.repeat.writes=[];
  assert.throws(()=>compareTraffic(result,bad),assert.AssertionError);
  assert.deepEqual(prior,saved);
});
