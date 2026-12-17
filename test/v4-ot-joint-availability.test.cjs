'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const Joint=require('../js/core/v4/ot-joint-session');
const Adapter=require('../js/core/stock-clean-ot-adapter.v1');
const {lab,get,sku,mirror,path}=require('./helpers/qa-ot-screen.cjs');
const cases=['delivery','shortage','absentStock','undoDelivery','undoRegularized','undoAudit'];
function fixture(){
 const actor={uid:'ficticio',permissionRevision:3},app={options:{databaseURL:'https://demo.invalid'}};
 const f={installed:0,sends:0,live:true,hash:'a'.repeat(64),cases:Object.fromEntries(cases.map(k=>[k,true]))};
 const root={fbApp:app,fbDB:{app},fbAuth:{app,currentUser:{uid:actor.uid,getIdTokenResult:a.fail}},
  currentUserUid:actor.uid,currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:3}},
  crypto:{randomUUID:a.fail},fetch:a.fail,fbRef:a.fail,fbUpdate:a.fail,
  sessionStorage:{getItem:a.fail,setItem:a.fail,removeItem:a.fail},
  SVOTDirectHost:require('../js/core/ot-direct-host.v1'),
  SVOTFirebaseRead:{create:()=>({refreshAccess:async()=>{},readFresh:async()=>({schema:1,ready:true,cutId:'trial'})})},
  SVOTLifecycle:{installDirect:port=>{f.installed++;f.port=port;}},
  SVStockCleanOTSession:{create:a.fail},
  SVV4Session:{bind:()=>({capture:()=>actor,current:x=>x===actor&&f.live,canOpen:()=>true,canRead:()=>true})}};
 const provider={otMaterials:()=>async input=>{f.sends++;if(f.noAck)return {};return {committed:true,operationId:input.operationId};}};
 f.options={provider,cutId:'trial',confirmCut:async()=>true,verifyCoverage:async context=>({
  ...context,schema:1,contractHash:f.hash,cases:f.cases,...f.override})};
 f.install=()=>Joint.install(root,f.options);
 return f;
}
const unavailable={code:'SV_OT_JOINT_UNAVAILABLE'};
for(const k of cases)test('no selecciona proveedor sin '+k,async()=>{
 const f=fixture();delete f.cases[k];
 await a.rejects(f.install(),unavailable);a.equal(f.installed,0);a.equal(f.sends,0);
});
for(const k of ['database','actor','provider','cutId','contractHash'])test('rechaza evidencia ajena o inválida de '+k,async()=>{
 const f=fixture();f.override={[k]:{}};
 await a.rejects(f.install(),unavailable);a.equal(f.installed,0);
});
test('ni atomicStock ni la presencia del escritor acreditan cobertura',async()=>{
 const f=fixture();f.options.provider.atomicStock=true;delete f.options.verifyCoverage;
 await a.rejects(f.install(),unavailable);a.equal(f.installed,0);
});
test('consulta fallida y cambio de contrato durante el corte no instalan',async()=>{
 const f=fixture(),g=fixture();
 f.options.verifyCoverage=async()=>{throw Error('consulta fallida');};
 g.options.confirmCut=async()=>{g.hash='b'.repeat(64);return true;};
 await a.rejects(f.install(),/consulta fallida/);await a.rejects(g.install(),unavailable);
 a.equal(f.installed+g.installed,0);
});
test('selección completa y retiro de cobertura antes del envío',async()=>{
 const f=fixture();await f.install();a.equal(f.installed,1);
 const input={operationId:'operacion1',cutId:'trial',expectedPatch:{x:1}};
 a.equal((await f.port.joint(input)).committed,true);
 f.cases.undoAudit=false;
 await a.rejects(f.port.joint({...input,operationId:'operacion2'}),{code:'VALIDATION_FAILED'});
 a.equal(f.sends,1);
});
for(const failing of [sku,mirror])test('error de lectura nunca equivale a existencia cero en '+failing,async()=>{
 const f=await lab(null),actor={uid:'actor',role:'admin',permissionRevision:1,name:'QA',accessVersion:null};
 const adapter=Adapter.create({capture:()=>actor,current:()=>true,operationId:()=>'operacion1',
  isService:()=>false,joint:a.fail,update:a.fail,readFresh:async p=>{
   if(p===failing)throw Error('consulta denegada');
   return get(f.db,p);
  }});
 const h=await adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:1});
 await a.rejects(adapter.save(h,[{rowKey:'0',productKey:'p',quantity:3}]),/consulta denegada/);
 a.deepEqual(f.writes,[]);
});
for(const n of [5,2,0,null])test('proveedor ficticio coordinado entrega y revierte con saldo '+n,async()=>{
 const f=await lab(n);
 await f.save('delivery-test',{entregas:[{index:0,qty:3}]});
 a.equal(get(f.db,sku).general,Math.max(0,n-3));
 await f.save('reverse-test',{undoDelivery:'delivery-test'});
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,n??0);
 a.equal(get(f.db,path).audit.at(-1).tipo,'entrega_deshecha');
 a.deepEqual(f.writes,['delivery-test','reverse-test']);
});

test('rechazo previo libera el intento y acuse incierto impide repetir',async()=>{
 const f=fixture(),data=await lab(5),actor={uid:'actor',role:'admin',permissionRevision:1,name:'QA',accessVersion:null};
 await f.install();
 const adapter=Adapter.create({capture:()=>actor,current:()=>true,operationId:()=>'operacion1',
  isService:()=>false,joint:f.port.joint,update:a.fail,readFresh:async p=>get(data.db,p)});
 const prepare=()=>adapter.prepare({otKey:'ot',kind:'delivery',expectedRevision:1});
 const save=async()=>adapter.save(await prepare(),[{rowKey:'0',productKey:'p',quantity:3}]);
 f.cases.shortage=false;
 await a.rejects(save(),{code:'SV_STOCK_WRITE_REJECTED'});
 a.equal(f.sends,0);
 f.cases.shortage=true;f.noAck=true;
 await a.rejects(save(),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 await a.rejects(prepare(),{code:'SV_STOCK_WRITE_UNCONFIRMED'});
 a.equal(f.sends,1);
});
