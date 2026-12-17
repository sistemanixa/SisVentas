'use strict';
const {load}=require('./app-functions.cjs');
const clone=v=>structuredClone(v),get=(s,p)=>p.split('/').reduce((v,k)=>v?.[k],s)??null;
function fixture(){
 const state={sisventas:{empleados:{e:{nombre:'Persona ficticia',activo:true,cargoId:'cargo'}},ctaemp:{e:{advance:{tipo:'adelanto',monto:30.15,montoPagado:30.15,pagos:{paid:{monto:30.15}}}}},haberes:{e:{'2026_11':{monto:200.15,adelantoCompensado:30.15,pagos:{paid:{monto:50.01}}}}},vacaciones:{prior:{empleadoId:'e',empleadoNombre:'Persona ficticia',desde:'2026-12-20',hasta:'2026-12-22',dias:3}},ordenes_trabajo:{ot:{tecnico:'Persona ficticia',fecha:'2026-12-19'}}}},attempts=[],effects=[],notes=[],nodes={},events=new Map();let allowed=true,confirm=async()=>true,ack=null,held=false;
 const node=id=>nodes[id]??=( {value:'',textContent:'',hidden:false,innerHTML:'',disabled:false,getAttribute(){return null;},setAttribute(){},removeAttribute(){}});
 const c={URL,AbortSignal,AbortController,Date,Object,Array,Promise,Number,String,parseInt,parseFloat,console,currentUserUid:'u',currentRole:'admin',currentUser:'Admin ficticio',PERMISOS_ROLES:{admin:{indiceRevision:1}},_svOperacionesSesionEpoch:1,fbDB:{},fbAuth:{currentUser:{uid:'u',getIdToken:async()=> 'fixture-token'}},empData:{e:{...clone(state.sisventas.empleados.e),fbKey:'e'}},ventasList:[],otData:[],document:{hidden:false,getElementById:node,addEventListener:(n,fn)=>{const list=events.get(n)||[];list.push(fn);events.set(n,list);}},addEventListener(){},location:{hash:'#/empleados'},navigator:{onLine:true},tienePermiso:()=>allowed,svConfirm:(...args)=>confirm(...args),notify:m=>notes.push(m),cerrarModalNuevoGenerico:()=>effects.push('close'),renderModuloVacaciones:()=>effects.push('render'),fbRef:(_db,p)=>({path:p,toString:()=> 'https://fixture.invalid/'+p}),fbGet:async ref=>({val:()=>clone(get(state,ref.path))}),fbRemove:ref=>{attempts.push({kind:'remove',path:ref.path,uid:c.currentUserUid});return Promise.resolve();},fbPush:(_ref,payload)=>{const path='sisventas/vacaciones/new';attempts.push({kind:'push',path,uid:c.currentUserUid});state.sisventas.vacaciones.new=clone(payload);return held?new Promise(r=>ack=r):Promise.resolve();},fbUpdate:(ref,payload)=>{attempts.push({kind:'update',path:ref.path,uid:c.currentUserUid});return Promise.resolve();}};
 c.window=c;load(c,['svCapturarContextoOperacion','eliminarEmpleado','guardarPeriodoVac']);
 Object.assign(c,{TextEncoder,crypto:require('node:crypto').webcrypto,SISVENTAS_FUNCTIONS:{cotizadorProveedor:'https://fixture.invalid'},SVServiceAuth:{headers:async h=>h}});
 c.fetch=async(_,opts)=>{
  const command=JSON.parse(opts.body),path=Object.keys(command.value)[0];
  attempts.push({path,uid:c.currentUserUid,command});
  c.beforeCommit?.();
  for(const [key,hash] of Object.entries(command.expectedHashes)){
   if(await c.SVLaborWrites.hash(get(state,key))!==hash)return {ok:false,status:409,json:async()=>({code:'SV_CAS_CONFLICT'})};
  }
  if(path!=='sisventas/empleados/e'||command.value[path]!==null)throw Error('Unexpected patch');
  delete state.sisventas.empleados.e;
  return {ok:true,status:200,json:async()=>({ok:true,committed:true})};
 };
 require('node:vm').runInContext(require('node:fs').readFileSync('js/core/labor-writes.js','utf8'),c);
 const saved={fbPush:c.fbPush,fbUpdate:c.fbUpdate};
 const unexpected=()=>{throw Error('Unexpected direct SDK write');};
 c.SVLaborWrites.install({sdk:{ref:c.fbRef,get:c.fbGet,set:unexpected,update:unexpected,push:unexpected,remove:unexpected,runTransaction:unexpected}});
 Object.assign(c,saved);
 Object.assign(node('vac-emp-sel'),{value:'e'});node('vac-desde').value='2026-12-21';node('vac-hasta').value='2026-12-24';node('vac-dias').value='4';node('vac-obs').value='Licencia ficticia';
 return {c,state,attempts,effects,notes,node,events,allow:v=>allowed=v,confirm:fn=>confirm=fn,holdAck:()=>held=true,releaseAck:()=>ack(),emit:n=>{for(const fn of events.get(n)||[])fn();}};
}
module.exports={fixture,clone,get};
