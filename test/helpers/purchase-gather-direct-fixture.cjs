'use strict';
const {create}=require('../../js/core/purchase-exterior-direct'),Simulator=require('../../js/core/purchase-simulator-dto.v1'),Snapshot=require('../../js/core/purchase-source-snapshot.v1');
function fixture(options={}){
 let subscribed;const reached=new Promise(resolve=>{subscribed=resolve;});
 const state=new Map([['sisventas/listas_materiales/list',{estado:'preparacion',origen:'venta',ventaFbKey:'sale'}],['sv_purchase_protocol/config',{schema:1,ready:true,exteriorDirectSchema:1}]]),storage=new Map(),listeners=new Map(),calls={updates:0,builds:0,reads:[],patches:[],inspections:0},user={uid:'admin',getIdTokenResult:async()=>({claims:{svAccessVersion:2}})};
 const root={fbDB:{},fbAuth:{currentUser:user},currentUserUid:'admin',currentRole:'admin',PERMISOS_ROLES:{admin:{indiceRevision:3}},_svOperacionesSesionEpoch:1,crypto:{randomUUID:()=> '12345678-1234-1234-1234-123456789abc'},document:new EventTarget(),CustomEvent,sessionStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}};
 const app={options:{databaseURL:'https://draft-synthetic.fixture.invalid/'}};if(options.dbOnly)root.fbDB.app={options:{databaseURL:'https://fixture-a.firebaseio.com'}};
 else root.fbApp=root.fbDB.app=root.fbAuth.app=app;
 const snapshot=path=>({val(){calls.inspections++;return structuredClone(state.get(path)??null);}});
 const sdk={ref:(_db,path='')=>path,get:async path=>{calls.reads.push(path);if(options.onRead)await options.onRead(path,root);return snapshot(path);},onValue(path,callback){listeners.set(path,callback);subscribed();queueMicrotask(()=>{if(listeners.get(path)===callback)callback(snapshot(path));});return()=>{if(listeners.get(path)===callback)listeners.delete(path);};},async update(_ref,patch){calls.updates++;calls.patches.push(structuredClone(patch));if(options.deny)throw Object.assign(Error('denied'),{code:'PERMISSION_DENIED'});if(options.dropBeforeCommit)throw Error('connection lost before commit');for(const[path,value]of Object.entries(patch)){const m=path.match(/^(sv_purchase_exterior_drafts\/[^/]+)\/(.+)$/);if(m){const doc=structuredClone(state.get(m[1])||{});let node=doc;const parts=m[2].split('/');for(const k of parts.slice(0,-1))node=node[k]??={};node[parts.at(-1)]=structuredClone(value);state.set(m[1],doc);}else state.set(path,structuredClone(value));}if(!options.hold)for(const path of state.keys())if(path.startsWith('sv_purchase_pending/'))state.set(path,null);if(options.loseAck)throw Error('lost acknowledgement');}};
 Object.assign(sdk,{
  orderByChild:field=>field,equalTo:value=>value,limitToFirst:n=>n,
  query(path,field,id,n){
   if(path!=='sisventas/ordenes'||field!=='listaMaterialesId'||n!==1)throw Error('consulta inesperada');
   return 'order-query/'+id;
  }
 });
 const plan={async build({kind,input,operationId,inputHash,actor}){calls.builds++;if(options.build)await options.build(root);return{patch:{['sv_purchase_changes/'+operationId]:{schema:kind==='exterior-close'?4:1,flow:'exterior-direct',kind,operationId,inputHash,actorUid:actor.uid,listKey:input.listKey,draft:{beforeRevision:input.expectedRevision,afterRevision:input.expectedRevision+1}},['sv_purchase_pending/'+operationId]:true}};}};
 const api=create(root,{plan,snapshot:Snapshot,simulator:Simulator,timeoutMs:options.timeoutMs??100});api.install(sdk);
 return{api,root,state,storage,calls,listeners,reached,project(){for(const[path,callback]of listeners)if(path.startsWith('sv_purchase_pending/')){state.set(path,null);callback(snapshot(path));}}};
}

module.exports=fixture;
