'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {lab,path,sku,mirror,get}=require('./helpers/qa-ot-screen.cjs');
const code=fs.readFileSync(require.resolve('../js/modules/ot-material-custody.js'),'utf8');

async function fixture(input){
 const f=input??await lab(2),messages=[],calls=[];
 const snapshot=()=>({...get(f.db,path),fbKey:'ot'});
 const nodes=Object.fromEntries(['ot-materiales','ot-custodia-estado','ot-custodia-resumen'].map(k=>[k,{style:{},querySelectorAll:()=>[]}]));
 const row={dataset:{index:'0',entregada:'3'},querySelector:k=>k==='.ot-ex-return'?{value:'1'}:null};
 const document=Object.assign(new EventTarget(),{getElementById:k=>nodes[k],body:{appendChild:n=>nodes[n.id]=n},
  createElement:()=>({style:{},querySelectorAll:()=>[row],remove(){delete nodes[this.id]}}),documentElement:{scrollTop:0}});

 const uid=f.uid??'actor';
 const w={document,otData:[snapshot()],otActualId:'ot',fbAuth:{currentUser:{uid}},currentRole:'admin',currentUserUid:uid,fbDB:{},
  PERMISOS_ROLES:structuredClone(f.db.sv_permisos),tienePermiso:key=>f.db.sv_permisos.admin.acciones.ot[key.split('.')[1]]===true,
  SVCommercialMoney:require('../js/core/commercial-money.v1'),SVStockCleanOTPatch:require('../js/core/stock-clean-ot-patch.v1'),
  currentUser:f.name??'QA',crypto:f.crypto??crypto,fbApp:{options:{databaseURL:'https://qa.invalid'}},fbUpdate:a.fail,fbRef:a.fail,
  sessionStorage:{getItem:k=>f.storage.get(k)??null,setItem:(k,v)=>f.storage.set(k,v),removeItem:k=>f.storage.delete(k)},
  SVStockCleanOTSession:require('../js/core/stock-clean-ot-session.v1'),
  SVOTDeliverySelection:{choose:async({rows})=>rows.map(({index,pending})=>({index,cantidad:pending}))},
  svConfirm:async()=>true,notify:s=>messages.push(s)};
 w.SVOTLifecycle=require('../js/modules/ot-lifecycle').create(w);
 w.SVOTLifecycle.installDirect({accessVersion:()=>f.version??null,readFresh:f.readFresh??(async p=>get(f.db,p)),isService:f.isService??((_,p)=>p.service),
  joint:async input=>{
   calls.push(input.kind);
   const result=await f.joint(input);
   if(f.loseAck){f.loseAck=false;throw Error('Acuse perdido');}
   return result;
  }});
 vm.runInNewContext(code,{window:w,document,requestAnimationFrame:()=>{}});
 w.otCustodiaRenderMateriales(w.otData[0]);
 return {w,nodes,calls,f,messages,snapshot};
}

test('Pantalla OT | entrega, reversión neta, nueva entrega y rendición en una sola base',async()=>{
 const {w,nodes,calls,f,messages,snapshot}=await fixture();
 const stock=n=>{for(const p of [sku,mirror])a.equal(get(f.db,p).general,n)};
 const before=structuredClone(f.db.sisventas);
 f.loseAck=true;
 await Promise.all([w.otCustodiaEntregar(0),w.otCustodiaEntregar(0)]);
 a.equal(f.writes.length,1,messages.join('|'));
 stock(0);
 const id=f.writes[0];
 a.equal(snapshot().remitosEntrega[id].ajustesStock[0].regularizado,1);
 a.ok(nodes['ot-materiales'].innerHTML.includes(id),messages.join('|'));
 await Promise.all([w.otCustodiaDeshacerEntrega(0,id,'ot'),w.otCustodiaDeshacerEntrega(0,id,'ot')]);
 a.equal(f.writes.length,2,messages.join('|'));
 stock(2);
 a.equal(snapshot().audit.at(-1).reintegro,2);
 a.equal(snapshot().materiales[0].entregada,0);
 await w.otCustodiaDeshacerEntrega(0,id,'ot');
 a.equal(f.writes.length,2);
 await w.otCustodiaEntregar(0);
 stock(0);
 const physical=structuredClone(get(f.db,sku));
 f.loseAck=true;
 await w.otCustodiaTodoInstalado();
 a.equal(f.writes.length,4,messages.join('|'));
 a.equal(snapshot().materiales[0].instalada,3);
 a.equal(w.otData[0].materiales[0].instalada,3);
 a.deepEqual(get(f.db,sku),physical);
 await w.otCustodiaDeshacerEntrega(0,f.writes[2],'ot');
 a.deepEqual(calls,['delivery','delivery','delivery','custody']);
 a.equal(f.storage.size,0);
 for(const k of ['ventas','pagos'])a.deepEqual(f.db.sisventas[k],before[k]);
});
for(const [label,change] of Object.entries({
 'revisión de lista':w=>w.otData[0]._svListRevision=10,
 'revisión física':w=>w.otData[0].stockFlowRevision++,
 'sesión':w=>w._svOperacionesSesionEpoch=1,
 'base':w=>w.fbDB={},
 'permiso':w=>w.PERMISOS_ROLES.admin.indiceRevision++,
 'ficha':w=>w.otActualId='otra'
}))test('Entrega abierta cancela al cambiar '+label,async()=>{
 const {w,f,calls}=await fixture(),before=structuredClone(f.db);
 const select=w.SVOTDeliverySelection.choose;
 w.SVOTDeliverySelection.choose=async args=>{change(w);return select(args)};
 await w.otCustodiaEntregar();
 a.deepEqual(calls,[]);
 a.deepEqual(f.writes,[]);
 a.deepEqual(f.db,before);
});
test('Devolución física | acuse perdido, relectura de la misma operación y cero reenvíos',async()=>{
 const {w,calls,f,snapshot,messages}=await fixture();
 await w.otCustodiaEntregar(0);
 await w.otCustodiaAbrirExcepciones();
 await w.otCustodiaGuardarExcepciones();
 a.equal(snapshot().materiales[0].devueltaPendiente,1,messages.join('|'));
 a.equal(snapshot().materiales[0].instalada,2);
 a.equal(get(f.db,sku).general,0);
 f.loseAck=true;
 await w.otCustodiaConfirmarRecepcion();
 a.equal(snapshot().materiales[0].devuelta,1,messages.join('|'));
 a.equal(w.otData[0].materiales[0].devuelta,1,messages.join('|'));
 a.equal(f.storage.size,0);
 a.match(messages.at(-1),/Devolución recibida/);
 await w.otCustodiaConfirmarRecepcion();
 a.deepEqual(calls,['delivery','custody','returnReceived']);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,1);
});

// Laboratorio común de seis propósitos. El proveedor firmado sólo admite entrega y reversión de OT.
test('F8 | pantalla de OT con compra, entrega, reversión, anulación y Clientes en el mismo árbol',async t=>{
 const {generateKeyPairSync}=require('node:crypto');
 const {createLab,endpoint}=require('./helpers/shared-rtdb-lab.cjs');
 const {seed}=require('./helpers/f8-one-tree.cjs');
 const {setup,final}=require('./helpers/client-shared-tree.cjs');
 const {oc}=require('./helpers/v4-oc-signed-tree.cjs');
 const {demo}=require('./helpers/ot-history-exact.cjs');
 const {createObserver}=require('./helpers/shared-tree-consumers.cjs');
 const {isService}=require('../js/core/ot-firebase-read.v1');
 for(const [k,v] of Object.entries({FIREBASE_DATABASE_EMULATOR_HOST:'127.0.0.1:9909',SV_JOINT_EXCLUSIVE:'demo-joint-12345678-4abc'})){
  const old=process.env[k];
  t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old});
  process.env[k]=v;
 }
 let image=null,puts=0;
 async function transport(url,init){
  a.equal(url,endpoint());
  if(init.method==='PUT'){
   a.equal(new Headers(init.headers).get('if-match'),JSON.stringify(String(puts)));
   image=JSON.parse(init.body);
   puts++;
  }else a.equal(init.method??'GET','GET');
  return Response.json(image,{headers:{etag:JSON.stringify(String(puts))}});
 }
 const keys={},publicKeys={};
 for(const k of ['receipt','delivery','undoDelivery','annul','clientAddress','clientDelete']){
  keys[k]=generateKeyPairSync('ed25519');
  publicKeys[k]=keys[k].publicKey;
 }
 const current=()=>({uid:'u',svAccessVersion:1});
 const lab=createLab({current,publicKeys,request:transport});
 const {initial,request}=await seed(t);
 await setup(initial);
 await lab.seed(initial);
 const {observe,finish}=createObserver(lab,{includeInitial:true});
 const check=async(purpose,operationId)=>observe({purpose,operationId,...await lab.read()});
 await check('initial');
 async function purchase(purpose,operationId){
  const result=await oc({purpose,operationId,current,lab,keys:keys[purpose],request:structuredClone(request)});
  a.equal(result.reply.status,200);
  await check(purpose,operationId);
 }
 await purchase('receipt','receipt01');
 const pairs={delivery:keys.delivery,undoDelivery:keys.undoDelivery};
 const port=demo({lab,current,pairs}),storage=new Map();
 const joint=require('../js/core/v4/ot-joint-session').create(intent=>port.execute(intent));
 for(const [purpose,id] of [['delivery','delivery-f8-01'],['undoDelivery','undo-f8-01']]){
  const {data:db}=await lab.read();
  const {w,nodes,calls,messages}=await fixture({db,storage,uid:'u',name:db.sv_chat_directorio.u.nombre,version:1,
   crypto:{randomUUID:()=>id},isService,loseAck:true,joint,readFresh:async p=>get((await lab.read()).data,p)});
  const click=purpose==='delivery'?()=>w.otCustodiaEntregar(0):()=>w.otCustodiaDeshacerEntrega(0,'delivery-f8-01','ot');
  if(purpose==='undoDelivery')a.match(nodes['ot-materiales'].innerHTML,/delivery-f8-01/);
  await Promise.all([click(),click()]);
  a.deepEqual(calls,['delivery'],messages.join('|'));
  a.equal(storage.size,0,messages.join('|'));
  a.equal(w.otData[0].materiales[0].entregada,purpose==='delivery'?2:0,messages.join('|'));
  a.equal((await lab.recover(id)).receipt.result.operationId,id);
  await check(purpose,id);
 }
 await purchase('annul','annul01');
 await final({lab,current,keys:{clientAddress:keys.clientAddress,clientDelete:keys.clientDelete},observe});
 const views=finish();
 a.equal(puts,7);
 t.diagnostic(JSON.stringify(views.map(r=>[r.purpose,r.view.general,r.view.cost,r.view.cents])));
});
async function partialReturn(){
 const screen=await fixture();
 const {w,f,snapshot}=screen;
 w.location={hash:'#ot'};
 await w.otCustodiaEntregar(0);
 await w.otCustodiaAbrirExcepciones();
 await w.otCustodiaGuardarExcepciones();
 a.equal(snapshot().materiales[0].devueltaPendiente,1);
 a.equal(snapshot().materiales[0].instalada,2);
 screen.messages.length=0;
 return {...screen,financial:structuredClone([f.db.sisventas.ventas,f.db.sisventas.pagos])};
}

for(const lost of [false,true])test('Devolución parcial | salir tras el commit, volver sin segundo ingreso, acuse perdido='+lost,async()=>{
 const {w,f,nodes,calls,messages,snapshot,financial}=await partialReturn();
 const send=f.joint;
 f.loseAck=lost;
 f.joint=async intent=>{
  const result=await send(intent);
  w.location.hash='#caja';
  w.otActualId=null;
  nodes['ot-materiales'].innerHTML='otra vista';
  return result;
 };
 await Promise.all([w.otCustodiaConfirmarRecepcion(),w.otCustodiaConfirmarRecepcion()]);
 a.equal(nodes['ot-materiales'].innerHTML,'otra vista');
 a.deepEqual(messages,[]);
 a.equal(snapshot().materiales[0].devuelta,1);
 a.equal(f.storage.size,0);
 w.location.hash='#ot';
 w.otActualId='ot';
 w.otCustodiaRenderMateriales(w.otData[0]);
 const line=w.otData[0].materiales[0];
 a.deepEqual([line.instalada,line.devuelta,line.devueltaPendiente??0,line.costoUnitarioCompra],[2,1,0,10]);
 await w.otCustodiaConfirmarRecepcion();
 a.deepEqual(calls,['delivery','custody','returnReceived']);
 for(const p of [sku,mirror])a.equal(get(f.db,p).general,1);
 a.deepEqual([f.db.sisventas.ventas,f.db.sisventas.pagos],financial);
});

for(const [label,change] of Object.entries({
 'sesión':w=>w._svOperacionesSesionEpoch=2,
 'base':w=>w.fbDB={},
 'permisos':w=>w.PERMISOS_ROLES.admin.indiceRevision++,
 'cuenta':w=>w.currentUserUid='otro'
}))test('Devolución parcial | sin conciliación ni aviso ajeno tras cambiar '+label,async()=>{
 const {w,f,calls,messages,snapshot,financial}=await partialReturn();
 const send=f.joint;
 f.loseAck=true;
 f.joint=async intent=>{const result=await send(intent);change(w);return result;};
 await w.otCustodiaConfirmarRecepcion();
 a.equal(snapshot().materiales[0].devuelta,1);
 a.equal(w.otData[0].materiales[0].devueltaPendiente,1);
 a.deepEqual(messages,[]);
 a.deepEqual(calls,['delivery','custody','returnReceived']);
 a.deepEqual([f.db.sisventas.ventas,f.db.sisventas.pagos],financial);
 a.equal(f.storage.size,1);
});
