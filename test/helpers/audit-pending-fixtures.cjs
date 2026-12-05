'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {memoryDB}=require('./private-finance-fixtures.cjs'),{createCommissionEvent}=require('../../cotizador/commission-event');
const tick=()=>new Promise(setImmediate);
function commercial(){const listeners={},calls=[],c={currentUserUid:'u',currentRole:'administrativo',fbAuth:{currentUser:{uid:'u',getIdToken:async()=>'FICTICIO'}},SISVENTAS_FUNCTIONS:{cotizadorProveedor:'http://fixture.invalid'},navigator:{onLine:true},AbortSignal,AbortController,queueMicrotask,document:{hidden:false,querySelector:()=>({id:c.page}),addEventListener:(e,fn)=>listeners[e]=fn},addEventListener:(e,fn)=>listeners[e]=fn,fetch:async url=>{calls.push(url);return {ok:true,status:200,headers:{get:()=>''},json:async()=>({ok:true,records:{one:{total:1,responsableUid:'u'}}})};},setInterval:()=>assert.fail('No reloj')};c.window=c;vm.runInNewContext(fs.readFileSync('js/core/commercial-ownership.js','utf8'),c);return {c,calls,listeners};}

function event(sale){const db=memoryDB({sisventas:{ventas:{sale},pagos:{p:{ventaFbKey:'sale'}}}}),phases=[],identity={email:'ficticio@example.invalid',email_verified:true,iss:'https://accounts.google.com',aud:'https://fixture.invalid'},calls=[];const req={method:'POST',headers:{authorization:'Bearer FICTICIO','ce-specversion':'1.0','ce-type':'google.firebase.database.ref.v1.written','ce-instance':'demo','ce-id':'event-a','ce-source':'//firebasedatabase.googleapis.com/projects/demo/locations/us-central1/instances/demo','ce-ref':'sisventas/pagos/p/monto'}};const api=createCommissionEvent({db,commissions:{systemGenerate:async id=>{calls.push(id);return {status:'generada'};}},verifyToken:async()=>identity,audience:identity.aud,caller:identity.email,instance:'demo',enabled:true,coordinate:async(e,fn)=>{phases.push(e.phase);return fn();}});return {db,api,req,phases,calls};}

// Current canonical all-record purchase pipeline; no frontend source extraction.
async function receipt(){
  const Flow=require('./purchase-planned-flow.cjs'),F=require('../../cotizador/sale-financial-dependencies-model');
  const flow=await Flow({ordenes:{o:{estado:'enviada',ventaFbKey:'v',ventaId:'V-FICTICIA',items:[{productoKey:'p',codigo:'P',cantidadOrdenada:1,cantidadRecibida:0,costoUnitario:40}]}},ventas:{v:{id:'V-FICTICIA',responsableUid:'fixture_admin',subtotal:100,total:100,items:[{codigo:'P',qty:1,punit:100,sub:100,costoUnitarioCompra:40,costoTotalCompra:40}]}},inventario_operativo:{p:{general:0,enCompra:1,reservado:0}},proveedores:{supplier:{activo:true,nombre:'Proveedor ficticio'}}});
  const originalHash=F.sourceDigest(flow.get('sisventas/ordenes/o')),notes=[];
  const operationId='audit_receipt_fixture_001';
  const body={orderKey:'o',expectedHash:originalHash,lines:[{index:0,quantity:1,unitCost:30,providerKey:'supplier'}]};
  let pending=false,failure=null;
  async function receive(){
    pending=true;
    const options={operationId,...(failure==='before'?{failBefore:true}:{}),...(failure==='ack'?{loseAckBeforeProjection:true}:{})};failure=null;
    const result=await flow.commit('receipt',body,options);
    assert.equal(flow.get('sv_purchase_pending/'+operationId),null);
    pending=false;notes.push('Recepción registrada');return result;
  }
  return {flow,notes,receive,operationId,get pending(){return pending;},
    rejectBeforeCommit:()=>{failure='before';},loseAckBeforeProjection:()=>{failure='ack';}};
}

module.exports={commercial,event,receipt,tick};
