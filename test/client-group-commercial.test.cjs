'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const {digest}=require('../cotizador/labor-guard');
const Scope=require('../cotizador/client-scope-plan-v4');
const Mount=require('../cotizador/client-group-commercial-v4'),Authority=require('../cotizador/client-group-authority-v4');
const Controller=require('../js/core/v4/admin-delete-controller');
const install=require('../js/core/v4/client-group-commercial');
const Vault=require('../cotizador/client-group-vault-v4');
function setup(){
 const databaseId='demo-clients',cutId=randomUUID(),databaseURL='https://demo-clients.invalid';
 const clients={p:{nombre:'Norte',dir:'Azul',id:'C101',activo:false},s:{nombre:'Sur',dir:'Roja',id:'C102',activo:false,clientePrincipalFbKey:'p'},
  z:{nombre:'Otro',id:'C303',activo:false}};
 const groups={g1:{esquema:1,principalLegacyFbKey:'p',legacyFbKeys:['p','s'],cantidadSedes:2,sedes:{
  siteP:{legacyFbKey:'p',legacyId:'C101',direccion:'Azul'},siteS:{legacyFbKey:'s',legacyId:'C102',direccion:'Roja'}}},
  g2:{esquema:1,principalLegacyFbKey:'z',legacyFbKeys:['z'],cantidadSedes:0}};
 const index={p:{clienteKey:'g1',sedeKey:'siteP'},s:{clienteKey:'g1',sedeKey:'siteS'},z:{clienteKey:'g2',sinDomicilio:true}};
 const state={sisventas:{clientes:clients,clientes_unificados:groups,clientes_unificados_indice:index,credencialesPorCliente:{p:{demo:{owner:'p'}},z:{demo:{owner:'z'}}},credenciales:{C102:{demo:{owner:'s'}}}},
  sv_chat_roles:{u:{rol:'admin',activo:true}},sv_permisos:{admin:{indiceVersion:2,indiceRevision:1,indiceModulos:{clientes:true},acciones:{clientes:{eliminar:true}}}}};
 const read=path=>structuredClone(path.split('/').reduce((o,k)=>o?.[k],state)??null);
 let revision=1,changes=0,drop=false,broken=false;
 const source={databaseURL,cutId,protocol:'client-group-fenced-v1',
  async snapshot({auth}){return {databaseId,cutId,auth,exclusive:true,revision,read,originals(roots){
   const originals=Object.fromEntries(roots.map(p=>[p,read(p)??{}]));
   for(const root of ['sisventas/credenciales','sisventas/credencialesPorCliente']){
    for(const [alias,rows]of Object.entries(originals[root]))originals[root][alias]={exclusive:true,count:1,owner:rows.demo.owner,revision:digest({root,alias,rows})};
   }
   return {exhaustive:true,manifestSchema:1,credentialOwnersVerified:true,dependenciesVerified:true,revision,originals};
  }};},
  async compareAndCommit({revision:rev,previous,journalPath,patch,auth}){
   a.equal(rev,revision);a.deepEqual(read(journalPath),previous);a.deepEqual(read('sv_permisos/admin'),auth.policy);
   for(const [path,value]of Object.entries(patch)){
    const parts=path.split('/'),k=parts.pop(),row=parts.reduce((n,s)=>n[s]??={},state);
    if(value===null)delete row[k];else row[k]=structuredClone(value);
   }
   if(patch[journalPath].status==='committed'){revision++;changes++;}
   return {id:patch[journalPath].id,committed:true,patchHash:digest(patch)};
  }};
 const files=new Map(),bucket={getMetadata:async()=>[{iamConfiguration:{uniformBucketLevelAccess:{enabled:true},publicAccessPrevention:'enforced'},retentionPolicy:{isLocked:true,retentionPeriod:'60'}}],
  file:name=>({save:async data=>{if(files.has(name))throw Object.assign(Error(),{code:412});files.set(name,data);},download:async()=>[broken?Buffer.from('bad'):files.get(name)]})};
 const storage=Vault.createClientGroupVault({databaseId,cutId,bucket});
 const service=Mount.create({databaseURL,enabled:true,store:{read},authorize:async()=>({uid:'u',claims:{uid:'u',auth_time:1}})});
 service.install({databaseId,cutId,storage,authority:Authority.create({databaseURL,cutId,source})});
 const entries=new Map(),sessionStorage={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)};
 const root={fbDB:{app:{options:{databaseURL}}},fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',
  clientesData:Object.entries(clients).map(([fbKey,c])=>({fbKey,...c})),clientesUnificadosData:groups,clientesUnificadosIndice:index,
  SVAdminDeleteControllerV4:Controller,sessionStorage,SVServiceAuth:{headers:async v=>v},tienePermiso:()=>true,
  SISVENTAS_FUNCTIONS:{clientGroupCommercial:true,cotizadorProveedor:'https://service.invalid'},
  fetch:async(url,options)=>{
   const result=await service.handle({url,method:options.method},JSON.parse(options.body));
   if(drop&&url.endsWith('/confirm')){drop=false;throw Error('Acuse perdido');}
   return {ok:true,json:async()=>result};
  }};
 install(root);
 const open=()=>Controller.create(root.SVClientGroupPort);
 return {state,open,root,read,storage,changes:()=>changes,drop:()=>drop=true,breakVault:()=>broken=true};
}
const group={scope:'grupo',groupKey:'g1'};
for(const k of ['p','s',null])test('Clientes comercial '+(k||'grupo')+' con inactivos y comprobante',async()=>{
 const f=setup(),api=f.open(),other=f.read('sisventas/credencialesPorCliente/z');
 const preview=await api.preview(api.request(k?{...group,scope:'domicilio',clientKey:k}:group));
 a.equal(preview.counts.credenciales,k?1:2);
 f.drop();a.equal((await api.confirm(preview)).status,'unknown');
 const next=f.open(),receipt=await next.resolve(next.pending(),{pendingOnly:true});
 a.equal(receipt.status,'committed');a.equal((await next.backup(receipt)).backupHash,receipt.backupHash);
 const copy=await f.storage.lookup('client_'+receipt.id);a.equal(digest(copy),receipt.backupHash);
 a.deepEqual(copy.before[k==='s'?'sisventas/credenciales/C102':'sisventas/credencialesPorCliente/p'],{demo:{owner:k||'p'}});
 a.equal(f.changes(),1);a.deepEqual(f.read('sisventas/credencialesPorCliente/z'),other);
 a.equal(f.read('sisventas/clientes/z').nombre,'Otro');
 a.equal(!!f.read('sisventas/clientes/s'),k==='p');a.equal(!!f.read('sisventas/clientes/p'),!!k);
 if(k==='p')a.deepEqual(f.read('sisventas/clientes_unificados_indice/p'),{clienteKey:'g1',sinDomicilio:true});
});
test('No retirar si cambia el corte o falla el respaldo',async()=>{
 for(const stale of [true,false]){
  const f=setup(),api=f.open(),preview=await api.preview(api.request(group));
  if(stale)f.state.sisventas.clientes.s.dir='otra';else f.breakVault();
  a.equal((await api.confirm(preview)).status,stale?'stale':'unknown');a.equal(f.changes(),0);
 }
});
