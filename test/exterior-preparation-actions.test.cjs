'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.resolve(process.env.SV_PURCHASE_SOURCE_ROOT||path.join(__dirname,'..'),'js/modules/exterior-preparation.js'),'utf8');
const start=source.indexOf('    function draftSnapshot('),end=source.indexOf('    function close(force)',start);assert(start>=0&&end>start,'No se encontraron las acciones de la preparación');
function fixture(){
 const log=[],consents=[],review={version:6,complete:true,rows:[{productKey:'P',qty:1,needed:1,existing:0,method:'local',providerKey:'L',agreed:100}],extras:[],parameters:{usd:1000,revenue:200,baseline:50},chosen:'remote',result:{orderTotal:100,extraTotal:0}};
 const context={d:{saved:{}},cleanState:'initial',dirty:true,busy:false,gatherPending:false,status:'',readOnly:false,frozen:false,purchaseClosed:false,reopenRequired:false,projectionPending:false,projectionError:false,copy:structuredClone,editState:()=>'edited',owner:'admin',money:String,num:value=>Number(value)||0,current:()=>true,root:{currentUser:'Admin ficticio',svConfirm:async message=>{consents.push(message);return true;}},el:{contains:()=>false},document:{activeElement:null,body:{}},frame:{querySelector:()=>null},render:()=>review,calculateDraft:()=>review,refreshSaveState:()=>{},
 close:force=>{log.push(['close',force]);context.current=()=>false;},mayClosePurchase:()=>!context.purchaseClosed,maySeparate:()=>!context.frozen,ownRecovery:()=>context.recoveryPending===true&&!context.reopenRequired,recoveryUnavailable:()=>false,blocked:()=>context.projectionPending||context.projectionError||context.ownRecovery()||context.reopenRequired,
 ctx:{direct:true,reviewClose:()=>({records:5,maxRecords:64,overLimit:false}),saveDraft:async snapshot=>{log.push(['saveDraft',structuredClone(snapshot)]);return structuredClone(snapshot);},closeExteriorPurchase:async snapshot=>{log.push(['closeExteriorPurchase',snapshot]);return{committed:true,projected:true,operationId:'fixture_operation',kind:'exterior-close',listKey:'L',draftRevision:1};},ungroup:async()=>{log.push(['separate']);return true;},resolvePending:async()=>{log.push(['resolve']);context.recoveryPending=false;return{committed:true,projected:true,operationId:'fixture_operation',kind:'exterior-draft-save',listKey:'L',draftRevision:1,simulator:structuredClone(review)};}}};
 vm.createContext(context);vm.runInContext(source.slice(start,end),context);return{context,log,consents,review};
}
test('guardar conserva el borrador confirmado sin crear timestamp de aplicación ni ejecutar un cierre',async()=>{
 const {context:c,log}=fixture();await c.save(false);assert.equal(c.d.saved.version,6);assert.equal(c.d.saved.exteriorAppliedAt,undefined);assert.equal(c.d.saved.exteriorAppliedBy,undefined);assert.equal(c.dirty,false);assert.deepEqual(log.map(([action])=>action),['saveDraft']);await c.save(false);assert.equal(log.length,1,'sin cambios no genera otro guardado');
});
test('cerrar pide consentimiento antes de cualquier escritura y Cancelar mantiene el borrador abierto',async()=>{
 const {context:c,log,consents}=fixture();c.root.svConfirm=async message=>{consents.push(message);return false;};await c.save(true);assert.equal(consents.length,1);assert.match(consents[0],/100/);assert.deepEqual(log,[]);assert.equal(c.dirty,true);assert.equal(c.busy,false);
});
test('el cierre usa la preparación revisada sin save previo y no cierra ante una respuesta de aborto',async()=>{
 const {context:c,log,review}=fixture();c.ctx.closeExteriorPurchase=async snapshot=>{log.push(['closeExteriorPurchase',snapshot]);return false;};await c.save(true);assert.deepEqual(log.map(([action])=>action),['closeExteriorPurchase']);assert.equal(log[0][1].rows,review.rows);assert.equal(log[0][1].result.orderTotal,100);assert.equal(log[0][1].exteriorAppliedAt,undefined);assert.equal(c.busy,false);assert.equal(c.dirty,true);
});
test('cambiar de sesión mientras pide consentimiento evita guardar o cerrar',async()=>{
 const {context:c,log}=fixture();let release;c.root.svConfirm=()=>new Promise(resolve=>{release=resolve;});const pending=c.save(true);c.current=()=>false;release(true);await pending;assert.deepEqual(log,[]);
});
test('separar preserva cambios sólo tras aceptar y guarda el borrador sin aplicar costos',async()=>{
 const {context:c,log}=fixture();c.root.svConfirm=async()=>false;await c.preparationAction('separate');assert.equal(c.dirty,true);assert.deepEqual(log,[]);c.root.svConfirm=async()=>true;await c.preparationAction('separate');assert.deepEqual(log.map(([action])=>action),['saveDraft','separate','close']);assert.equal(log[0][1].exteriorAppliedAt,undefined);assert.equal(log[0][1].rows[0].agreed,100);
});
test('el cierre exige vínculos listos y una respuesta proyectada antes de cerrar el formulario',async()=>{
 const {context:c,log}=fixture();c.projectionPending=true;await c.save(true);assert.deepEqual(log,[]);c.projectionPending=false;await c.save(true);await c.save(true);assert.deepEqual(log.map(([action])=>action),['closeExteriorPurchase','close']);assert.equal(c.busy,false);
});
test('un histórico ya aplicado conserva todos sus marcadores y no se vuelve a guardar',async()=>{
 const {context:c,log}=fixture();c.frozen=true;c.d.saved={version:6,exteriorAppliedAt:123456,exteriorAppliedBy:'original',parameters:{usd:900}};const before=structuredClone(c.d.saved);await c.save(false);await c.save(true);assert.deepEqual(c.d.saved,before);assert.deepEqual(log,[]);
});
test('verificar el intento propio bloquea reenvíos y restaura el borrador confirmado sin otro save',async()=>{
 const {context:c,log}=fixture();c.projectionPending=true;await c.preparationAction('recover');assert.deepEqual(log,[]);c.recoveryPending=true;await c.save(true);assert.deepEqual(log,[]);await c.preparationAction('recover');assert.deepEqual(log,[['resolve']]);assert.equal(c.reopenRequired,false);assert.equal(c.dirty,false);assert.equal(c.d.saved.version,6);assert.match(c.status,/guardada y verificada/);
});
test('si verificar falla conserva las modificaciones y el intento pendiente, sin permitir otro ID',async()=>{
 const {context:c,log}=fixture();c.recoveryPending=true;c.ctx.resolvePending=async()=>{log.push(['resolve']);throw Error('El intento sigue sin confirmar');};await c.preparationAction('recover');await c.save(false);assert.deepEqual(log,[['resolve']]);assert.equal(c.recoveryPending,true);assert.equal(c.reopenRequired,false);assert.equal(c.dirty,true);assert.match(c.status,/sin confirmar/);
});
