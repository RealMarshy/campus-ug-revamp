'use strict';
const assert=require('node:assert/strict');

// In these cases the former build saved verification alone. The current build
// also backs each renewed calendar stamp with one time-only month snapshot.
const renewals=Object.freeze({repeat:3,expired:3,twoTabs:3,largeRefresh:3,largeRepeat:3,nextDay:6});

// Serialized by run-browser for page.evaluate. Node controls call this same
// function with a core argument. Never use the product compactor as the oracle.
function verifyJournal({before,after,prefix,origin,months,now=Date.now()},core=globalThis.UGCore){
  const requireThat=(ok,label)=>{if(!ok)throw Error('Historial: '+label);};
  const normalize=v=>Array.isArray(v)?v.map(normalize):v&&typeof v==='object'
    ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,normalize(v[k])])):v;
  const same=(a,b)=>JSON.stringify(normalize(a))===JSON.stringify(normalize(b));
  const journal=prefix+'history', stamps=prefix+'verification';
  const old=before[journal], saved=after[journal];
  requireThat(old?.schema===1&&saved?.schema===1&&Array.isArray(old.changes)&&
    old.changes.length&&Array.isArray(saved.changes),'estructura');
  const {changes:prior,...oldMeta}=old,{changes:actual,...meta}=saved;
  requireThat(same(oldMeta,meta),'metadatos');
  const snapshot=c=>c?.type==='month'&&/^\d{4}-(?:[1-9]|1[0-2])$/.test(c.key)&&
    Array.isArray(c.value?.items)&&Number.isSafeInteger(c.value.t)&&c.value.t>0&&c.value.t<=now;
  const empty=c=>snapshot(c)&&!c.value.items.length&&same(Object.keys(c.value).sort(),['items','t'])&&
    same(Object.keys(c).sort(),['key','type','value']);
  const replay=data=>{
    const {cache,manual,failures}=core.readState(data,prefix,origin,now);
    return {cache,manual,failures};
  };
  const observed=replay(after);
  if(months){
    // The request log is independent of storage. No item, membership change,
    // unrequested month or additional write is allowed in a pure renewal.
    const renewed=new Set(months);
    requireThat(months.length&&renewed.size===months.length,'meses repetidos');
    const retained=prior.filter(c=>!(empty(c)&&renewed.has(c.key)));
    const tail=actual.slice(retained.length);
    requireThat(same(actual.slice(0,retained.length),retained)&&tail.length===months.length,'delta de renovación');
    const expected=replay(before);
    const calendar={...before[stamps].calendar};
    for(const c of tail){
      requireThat(empty(c)&&renewed.delete(c.key)&&c.value.t===now,
        'respaldo mensual inválido');
      const month=expected.cache.months[c.key];
      requireThat(month&&month.t===calendar[c.key]&&month.t<=now,'base sin respaldo');
      calendar[c.key]=month.t=now;
    }
    requireThat(!renewed.size&&same(calendar,after[stamps]?.calendar),'sellos sin respaldo');
    const rest=data=>Object.fromEntries(Object.entries(data).filter(([k])=>k!==journal&&k!==stamps));
    requireThat(same(rest(before),rest(after)),'claves ajenas');
    requireThat(same(observed,expected),'cambió el estado reconstruido');
    return {meses:months.slice().sort(),retiradas:prior.length-retained.length,agregadas:tail.length};
  }

  // A session can append new activity and failure events. Its old prefix must
  // survive in order, except for redundant empty snapshots of the same month.
  let pos=0;
  const removed=[];
  for(const c of prior){
    if(same(c,actual[pos])){pos++;continue;}
    requireThat(empty(c),'pérdida o reordenación de datos previos');
    removed.push(c);
  }
  const appended=actual.slice(pos);
  for(const c of removed){
    requireThat(appended.some(later=>snapshot(later)&&later.key===c.key&&later.value.t>c.value.t),
      'mes retirado sin renovación posterior');
  }
  requireThat(pos>0,'sin historial previo conservado');
  const full={...after,[journal]:{...old,changes:prior.concat(appended)}};
  requireThat(same(replay(full),observed),'reconstrucción distinta al historial sin compactar');
  return {conservadas:pos,retiradas:removed.length,agregadas:appended.length};
}

function compareTraffic(result,prior){
  const expected={...prior};
  for(const [label,count] of Object.entries(renewals)){
    assert.deepEqual(prior[label].writes,['verification'],label+' · referencia de escritura');
    assert.equal(result.samples[label].calendar,count,label+' · meses consultados');
    assert.equal(result.renewals[label].agregadas,count,label+' · renovaciones verificadas');
    expected[label]={...prior[label],writes:['history,verification']};
  }
  // Keep strict equality of fingerprints, physical requests, retries, all
  // remaining writes and the complete sets of scenarios and fields.
  assert.deepEqual(result.traffic,expected);
}

module.exports={verifyJournal,compareTraffic,renewals};
