'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=fs.readFileSync(path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'),
  'js/modules/exterior-preparation.js'),'utf8');
const start=source.indexOf('    function draftSnapshot('),end=source.indexOf('    function close(force)',start);
assert(start>=0&&end>start,'No se encontraron las acciones de la preparación');

function fixture(){
  const log=[],review={complete:true,rows:[],extras:[],parameters:{usd:1000}};
  const context={
    d:{saved:{}},cleanState:'initial',dirty:true,busy:false,status:'',readOnly:false,frozen:false,purchaseClosed:false,reopenRequired:false,
    projectionPending:false,projectionError:false,copy:structuredClone,editState:()=>'edited',owner:'admin',
    current:()=>true,root:{currentUser:'Admin ficticio',svConfirm:async()=>true},
    el:{contains:()=>false},document:{activeElement:null,body:{}},frame:{querySelector:()=>null},
    render:()=>review,calculateDraft:()=>review,refreshSaveState:()=>{},
    close:(force)=>log.push(['close',force]),mayClosePurchase:()=>!context.purchaseClosed,maySeparate:()=>!context.frozen,
    ownRecovery:()=>context.recoveryPending===true&&!context.reopenRequired,
    blocked:()=>context.projectionPending||context.projectionError||context.ownRecovery()||context.reopenRequired,
    ctx:{
      async authorizeConfirm(snapshot){log.push(['authorize',snapshot]);return true;},
      async save(snapshot){log.push(['save',structuredClone(snapshot)]);},
      async confirm(snapshot){log.push(['confirm',snapshot]);return true;},
      async ungroup(){log.push(['separate']);return true;},
      async closePurchase(){log.push(['closePurchase']);return 'Compra cerrada.';},
      async resolvePending(){log.push(['resolve']);context.recoveryPending=false;return {committed:true};}
    }
  };
  vm.createContext(context);
  vm.runInContext(source.slice(start,end),context);
  return {context,log};
}

test('después de aplicar conserva el timestamp confirmado para el siguiente guardado',async()=>{
  const {context:c}=fixture();
  c.ctx.save=async snapshot=>({...structuredClone(snapshot),version:6,exteriorAppliedAt:123456});
  await c.save(false,true);
  assert.equal(c.d.saved.exteriorAppliedAt,123456);
  assert.equal(c.draftSnapshot({complete:true,parameters:{usd:1000}}).exteriorAppliedAt,123456);
  assert.equal(c.dirty,false);
});

test('confirmar solicita autorización antes de guardar y Cancelar mantiene el borrador abierto',async()=>{
  const {context:c,log}=fixture();
  c.ctx.authorizeConfirm=async()=>{log.push(['authorize']);return false;};
  await c.save(true);
  assert.deepEqual(log,[['authorize']]);
  assert.equal(c.dirty,true);
  assert.equal(c.busy,false);
});

test('la confirmación usa el mismo snapshot autorizado y no cierra ante una respuesta de aborto',async()=>{
  const {context:c,log}=fixture();
  c.ctx.confirm=async snapshot=>{log.push(['confirm',snapshot]);return false;};
  await c.save(true);
  assert.deepEqual(log.map(([action])=>action),['authorize','save','confirm']);
  assert.equal(log[0][1],log[2][1]);
  assert.equal(log[1][1].exteriorAppliedBy,'admin');
  assert.equal(c.busy,false);
});

test('cambiar de sesión mientras pide consentimiento evita guardar o confirmar',async()=>{
  const {context:c,log}=fixture();
  let release;
  c.ctx.authorizeConfirm=()=>new Promise(resolve=>{release=resolve;});
  const pending=c.save(true);
  c.current=()=>false;
  release(true);
  await pending;
  assert.deepEqual(log,[]);
});

test('separar preserva los cambios sólo tras aceptar y guarda el borrador sin aplicar costos',async()=>{
  const {context:c,log}=fixture();
  c.root.svConfirm=async()=>false;
  await c.preparationAction('separate');
  assert.equal(c.dirty,true);
  assert.deepEqual(log,[]);
  c.d.saved.exteriorAppliedAt=50;
  c.root.svConfirm=async()=>true;
  await c.preparationAction('separate');
  assert.deepEqual(log.map(([action])=>action),['save','separate','close']);
  assert.equal(log[0][1].exteriorAppliedAt,50);
});

test('el cierre exige vínculos listos y queda bloqueado tras su confirmación',async()=>{
  const {context:c,log}=fixture();
  c.frozen=true;c.projectionPending=true;
  await c.preparationAction('close');
  c.projectionPending=false;
  await c.preparationAction('close');
  await c.preparationAction('close');
  assert.deepEqual(log,[['closePurchase']]);
  assert.equal(c.purchaseClosed,true);
  assert.equal(c.status,'Compra cerrada.');
});

test('verificar el intento propio bloquea reenvíos y conserva el modal para reabrir los datos',async()=>{
  const {context:c,log}=fixture();
  c.projectionPending=true;
  await c.preparationAction('recover');
  assert.deepEqual(log,[]);
  c.recoveryPending=true;
  await c.preparationAction('recover');
  c.projectionPending=false;
  await c.save(true);
  await c.preparationAction('recover');
  assert.deepEqual(log,[['resolve']]);
  assert.equal(c.reopenRequired,true);
  assert.match(c.status,/Guardado confirmado/);
});

test('si el intento no se guardó, conserva las modificaciones para volver a guardar',async()=>{
  const {context:c,log}=fixture();
  c.recoveryPending=true;
  c.ctx.resolvePending=async()=>{log.push(['resolve']);c.recoveryPending=false;return {committed:false};};
  await c.preparationAction('recover');
  assert.deepEqual(log,[['resolve']]);
  assert.equal(c.reopenRequired,false);
  assert.equal(c.dirty,true);
  assert.match(c.status,/No se realizó el guardado/);
});
