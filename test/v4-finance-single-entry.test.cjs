'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const app=require('./helpers/active-app').readActiveApp().source;
test('Tesorería no deja un cambio de título pendiente al navegar a Caja',()=>{
 const title={textContent:'Tesorería'},events=[],timers=[];
 const document={getElementById:id=>id==='page-title'?title:null,addEventListener:(kind,fn)=>events.push([kind,fn])};
 const ctx={window:{},document,setTimeout:fn=>timers.push(fn)};
 vm.runInNewContext(fs.readFileSync('js/modules/treasury.js','utf8'),ctx);
 assert.match(app,/tesoreria:'Tesorería'/);
 for(const page of ['tesoreria','caja'])for(const [kind,fn] of events)if(kind==='sisventas:page-changed')fn({detail:{page}});
 title.textContent='Caja';
 for(const fn of timers)fn();
 assert.equal(title.textContent,'Caja');
 assert.equal(timers.length,0);
});
test('Carga única de recursos compartidos, menú fiscal y caché offline',()=>{
 const html=fs.readFileSync('index.html','utf8'),sw=fs.readFileSync('sw.js','utf8');
 for(const path of ['modules/treasury.js','modules/finance-details.js','modules/commissions.js','core/expense-state.v1.js','modules/client-account-host.v1.js']){
  const refs=Array.from(html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g),m=>m[1]).filter(p=>p.split('?')[0]==='./js/'+path);
  assert.equal(refs.length,1,path);
  assert.equal(sw.split("'"+refs[0]+"'").length-1,1,path);
 }
 assert.match(html,/id="fact-periodo-select"[^>]+onchange="factSelPeriodo\(this.value\)"/);
 assert.doesNotMatch(app,/\b(?:cf|fv)SelPeriodo\b/);
});
