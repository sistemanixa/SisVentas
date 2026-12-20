const {fixture}=require('./helpers/commercial-ownership-fixtures.cjs'),P=require('../cotizador/commercial-pages-projections'),R=require('../js/core/commercial-pages-reader.v1'),V=require('../js/core/postventa-demand-proposal'),a=require('assert/strict'),test=require('node:test');
const {owner,moduleAllowed}=require('../cotizador/commercial-ownership'),policy=require('../js/core/domain-read-policy');const original={id:'V-1',fecha:'2026-01-01',cliente:'Demo',total:20,subtotal:20,creadaPorUid:'a',responsableUid:'b'};
// Expected bits in order: point service, payment service, Support render, SDK history opening.
const History=require('../js/core/sale-payment-history.v1');
for(const [name,uid,assigned,expected] of [
 ['creator','a','a','1111'],['former','a','b','0000'],['assigned','b','b','1111'],
 ['admin','admin','b','1111'],['other','other','b','0000'],['technician','tech','tech','0000'],
 ['detailOnlyRevoked','b','b','1100'],['late','b','b','1110'],
 ['staleSummary','b','b','1101'],['legacy','a',null,'1110']
])test('Support and payment history '+name,async t=>{
const f=fixture(),db=f.db.root,input={...original,totalPagado:0};
if(assigned)input.responsableUid=assigned;else delete input.responsableUid;
db.sisventas.ventas.s=input;
db.sv_chat_roles.other={...db.sv_chat_roles.a};db.sv_usuarios.other={...db.sv_usuarios.a,uid:'other',nombre:'Otra'};db.sv_chat_directorio.other={nombre:'Otra'};
const role=db.sv_chat_roles[uid].rol,cfg=db.sv_permisos[role];cfg.indiceRevision=1;
function revoke(){cfg.indiceRevision++;cfg.indiceModulos.detalle=false;cfg.bloqueados=['detalle'];}
if(name==='detailOnlyRevoked')revoke();
const generation='fixture-coverage-v1',{patch}=await P.prepare({sales:{s:name==='staleSummary'?{...input,responsableUid:'a'}:input},payments:{},owner:s=>owner(s,"ventas",[]),generation});
patch.sv_commercial_pages_config={schema:1,ready:true,generation};patch['sisventas/ventas/s']=input;
const scope=require('../cotizador/commercial-ownership').createCommercialOwnership({
 db:f.db,enabled:true,auth:{verifyIdToken:async uid=>({uid})},scopedReads:true,
 queryReader:async (p,k,v)=>Object.fromEntries(Object.entries(db[p]).filter(([,r])=>r[k]===v)),
 readAsUser:async path=>structuredClone(path.split('/').reduce((o,k)=>o[k],db))
});
const auth=()=>scope.authorize({headers:{authorization:'Bearer '+uid}},'ventas');
const service=async()=>scope.assertRecord(await auth(),'ventas','s');
const status=async fn=>{try{await fn();return 'OK'}catch(e){return e.statusCode||e.message}};
const sdk={ref:(_,p)=>p,get:async p=>({val:()=>structuredClone(patch[p]??null)})};
const c={uid,role,db:{},auth:{uid},permissionRevision:1};
let page='soporte',render=0,notice='',calls=0;
const root={document:{querySelector:()=>({id:'page-'+page})},fbDB:c.db,fbAuth:{currentUser:c.auth},currentRole:role,currentUserUid:uid,PERMISOS_ROLES:db.sv_permisos,fbRef:sdk.ref,fbGet:sdk.get,SVCommercialPagesReader:R,SVCommercialOwnership:{request:async()=>{calls++;const record=await service();return{record}}},notify:x=>notice=x,permisoModulo:m=>moduleAllowed(role,m,db.sv_permisos),svPuedeLeerDominio:d=>policy.allows(d,role,m=>moduleAllowed(role,m,db.sv_permisos),()=>false),svNavegarDirecto:(p,fn)=>{page=p;fn();return true},verVenta:()=>render++};
const serviceStatus=await status(service);
const http=await status(async()=>{
 const actor=await auth();
 const records=await scope.readAuthorizedRecordsByIds(actor,'ventas',['s']);
 if(!records.s)throw Error('excluded');
 const index=require('../cotizador/payment-membership-index');
 const entries=index.buildIndex({},{generation:'parity-fixture',ready:true}).patch;
 for(const [path,value] of Object.entries(entries)){
  const keys=path.split('/');let node=db;
  for(const part of keys.slice(0,-1))node=node[part]??={};
  node[keys.at(-1)]=value;
 }
 const read=async path=>structuredClone(path.split('/').reduce((o,k)=>o?.[k],db)??null);
 const payments=require('../cotizador/commercial-sale-payments').create({ownership:scope,store:{read,readAsUser:read}});
 const response=await payments.load({req:{headers:{authorization:'Bearer '+uid}},actor,saleKey:'s',record:records.s});
 a.equal(response.paymentHistory.payments.length,0);
});
const opened=await V.create(root).open({ventaFbKey:'s',ventaId:'V-1'});
a.equal(render,+opened);
const marker={complete:true,saleId:input.id,revision:1,generation:'g'};
const prefix='sv_sale_payment_history/v1/';
patch[prefix+'current/s']=marker;
patch[prefix+'records/s']={...marker,schema:1,saleKey:'s',paymentHistory:{schema:1,complete:true,source:'global',count:0,paidAmount:0}};
const detail={style:{}},app={},callsSDK=[];
const api=History.create({...root,SVSalePaymentHistorySDK:true,fbDB:{app},fbAuth:{app,currentUser:c.auth},
 document:Object.assign(new EventTarget(),{hidden:false,getElementById:()=>detail}),location:{hash:'#/detalle'},
 fbGet:async p=>{callsSDK.push(p);if(name==='late'&&p===prefix+'current/s')revoke();return sdk.get(p);}});
const result=await status(()=>api.opening(()=>true).read('s'));
api.dispose();
t.diagnostic(JSON.stringify({name,serviceStatus,http,opened,result,reads:callsSDK.length}));
a.equal([serviceStatus==='OK',http==='OK',opened,result==='OK'].map(Number).join(''),expected);
if(name==='late')a.equal(callsSDK.length,3);
if(name==='technician'||name==='detailOnlyRevoked')a.equal(callsSDK.length,0);
if(name==='technician'){a.equal(serviceStatus,403);a.equal(http,403);}
if(name==='former'||name==='other'){a.equal(serviceStatus,404);a.equal(http,'excluded');}
});
