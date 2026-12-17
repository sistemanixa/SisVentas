'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){
 const output=[],seen=[],removed=[],gates={},links=[],revoked=[];
 let amount=12;
 const events={};
 function node(tag){
  const handlers={};
  return {tag,dataset:{},style:{getPropertyValue(){},getPropertyPriority(){},setProperty(){},removeProperty(){}},
   append(){},setAttribute(){},addEventListener(k,f){handlers[k]=f},after(a){links.push(a)},querySelectorAll:()=>[],
   showModal(){this.open=true},close(){this.open=false},focus(){},replaceChildren(){},cloneNode(){return node('page')},
   remove(){removed.push(tag)},click(){let prevented=false;handlers.click?.({preventDefault(){prevented=true}});if(!prevented)output.push(this.download)}};
 }
 const pdf={addImage(){seen.push('image')},output(){seen.push('blob');return {}}};
 const canvas={width:1,height:1,toDataURL(){return 'fixture'}};
 const engine={set(){return this},from(){return this},toPdf(){return this},toCanvas(){return this},async get(name){if(gates[name])await gates[name].promise;return name==='pdf'?pdf:canvas}};
 const c={window:null,document:{readyState:'loading',documentElement:node(),body:node(),createElement:node,
  getElementById:id=>id==='dash-dolar-valor'?{textContent:'$100'}:null,addEventListener:(k,f)=>events[k]=f},
  fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',isAuthenticated:true,permisoModulo:()=>true,
  fbDB:{},pptoActualId:'A',buscarPptoPorRef:fbKey=>({fbKey}),addEventListener(){},MutationObserver:class{},scrollTo(){},
  fbRef:(_db,path)=>path,fbGet:async path=>{seen.push(path);if(seen.filter(x=>x===path).length===3&&gates.last)await gates.last.promise;return {val:()=>({items:[],amount})}},
  SVBudgetPresentationModel:{build(b,fx){return {number:'demo',items:[],status:'READY',amount:b.amount,exchange:{rate:fx.exchangeRate,label:fx.exchangeLabel}}}},
  crypto:require('node:crypto').webcrypto,TextEncoder,SVPrintLayout:{ready:async()=>{}},html2pdf:()=>engine,
  URL:{createObjectURL:()=> 'blob:demo',revokeObjectURL:id=>revoked.push(id)}};
 c.window=c;
 // Únicamente se reemplaza el dibujo visual y se expone la acción privada en la VM de prueba.
 const src=fs.readFileSync('js/modules/project-presentation-trial.js','utf8').replace(' root.SVProjectPresentationTrial=Object.freeze',
  " draw=s=>{s.pages=[document.createElement('page')];};root.exportActive=()=>exportPdf(active);root.SVProjectPresentationTrial=Object.freeze");
 vm.runInNewContext(src,c);
 return {c,api:c.SVProjectPresentationTrial,output,seen,removed,links,revoked,gates,events,change(){amount++}};
}
for(const step of ['pdf','canvas','last']){
 for(const change of ['proyecto','permiso','base','actor','cierre']){
  test('V4-60 exportación caduca durante '+step+' por '+change,async()=>{
   const f=setup();await f.api.open();
   const gate=f.gates[step]=Promise.withResolvers(),entered=Promise.withResolvers();
   const promise=gate.promise;Object.defineProperty(gate,'promise',{get(){entered.resolve();return promise}});
   const p=f.c.exportActive();await entered.promise;
   if(change==='proyecto')f.c.pptoActualId='B';
   if(change==='permiso')f.c.permisoModulo=()=>false;
   if(change==='base')f.c.fbDB={};
   if(change==='actor')f.c.fbAuth.currentUser={uid:'b'};
   if(change==='cierre')f.api.close();
   gate.resolve();await p;
   assert.deepEqual(f.output,[]);assert.deepEqual(f.links,[]);
   assert.equal(f.seen.includes('blob'),false);assert.ok(f.removed.includes('dialog'));
   if(step!=='last')assert.equal(f.seen.includes('image'),false);
  });
 }
}
test('V4-60 doble exportación produce un archivo y se retira el enlace al revocar',async()=>{
 const f=setup();await f.api.open();await Promise.all([f.c.exportActive(),f.c.exportActive()]);
 assert.deepEqual(f.output,['demo-Presentacion.pdf']);assert.equal(f.seen.filter(x=>x==='sisventas/presupuestos/A').length,3);
 f.events['sisventas:permissions-changed']();f.links[0].click();assert.deepEqual(f.revoked,['blob:demo']);assert.equal(f.output.length,1);
});
test('V4-60 importe diferente antes de generar obliga a revisar y confirmar nuevamente',async()=>{
 const f=setup();await f.api.open();f.change();await f.c.exportActive();assert.deepEqual(f.output,[]);
 await f.c.exportActive();assert.deepEqual(f.output,['demo-Presentacion.pdf']);
});
test('V4-60 cambio del monto al finalizar evita generar el archivo',async()=>{
 const f=setup();await f.api.open();const gate=f.gates.last=Promise.withResolvers(),entered=Promise.withResolvers();
 const promise=gate.promise;Object.defineProperty(gate,'promise',{get(){entered.resolve();return promise}});
 const p=f.c.exportActive();await entered.promise;f.change();gate.resolve();await p;
 assert.deepEqual(f.output,[]);assert.equal(f.seen.includes('blob'),false);
});
