'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const code=fs.readFileSync(path.join(__dirname,'../js/modules/distribuidora-sales-balance.js'),'utf8');
function setup(){
 const els={},host={querySelector:key=>els[key]??={value:({'[data-order]':'profit','[data-state]':'all'})[key]||''},querySelectorAll:()=>[]};
 const reads=[],wait=[],listeners=new Set(),doc={querySelector:()=>null,addEventListener(){},removeEventListener(){}};
 const w={currentUserUid:'u0',currentRole:'admin',fbDB:{},SVUserDirectory:{read:()=>new Promise(resolve=>wait.push(resolve))},
 fbRef:(db,key)=>key,fbGet:async key=>{reads.push(key);return{val:()=>({k:{nombre:'Lista'}})}},
 fbOnValue:(_,cb)=>{listeners.add(cb);return()=>listeners.delete(cb)},SVParaguayPortal:{listSavings:()=>({included:1,omitted:0,usd:1})}};
 vm.runInNewContext(code,{window:w,document:doc});
 const deliver=async()=>{wait.shift()({val:()=>Array.from({length:20},(_,i)=>({uid:'u'+i,nombre:'Test'}))});await new Promise(resolve=>setImmediate(resolve))};
 return {w,reads,deliver,els,listeners,mount:()=>w.SVSalesBalance.mount(host,()=>{})};
}
for(const reason of ['retirada','usuario','rol','base','época','perfil','auth','remontaje'])test('Balance descarta directorio tras '+reason,async()=>{
 const t=setup();t.mount();
 if(reason==='retirada')t.w.SVSalesBalance.reset();
 if(reason==='usuario')t.w.currentUserUid='nuevo';
 if(reason==='rol')t.w.currentRole='vendedor';
 if(reason==='época')t.w._svOperacionesSesionEpoch=2;
 if(reason==='perfil')t.w.PERMISOS_ROLES={admin:{indiceRevision:2}};
 if(reason==='auth')t.w.fbAuth={currentUser:{uid:'u0'}};
 if(reason==='base')t.w.fbDB={};
 if(reason==='remontaje')t.mount();
 await t.deliver();a.equal(t.reads.length,0);
 if(reason==='remontaje'){await t.deliver();a.equal(t.reads.length,20);a.equal(t.listeners.size,1)}
});
test('Balance carga una vez por UID, filtra y cambia moneda en memoria',async()=>{
 const t=setup();t.mount();await t.deliver();
 a.equal(t.els['[data-total]'].textContent,'20 listas');
 a.equal(t.reads.length,20);a.equal(new Set(t.reads).size,20);
 t.els['[data-search]'].value='ausente';t.els['[data-search]'].oninput();
 a.equal(t.els['[data-count]'].textContent,'0 resultados');
 t.els['[data-clear]'].onclick();for(const cb of t.listeners)cb();
 a.equal(t.els['[data-count]'].textContent,'20 resultados');a.equal(t.reads.length,20);
 t.w.SVSalesBalance.reset();a.equal(t.listeners.size,0);
});
