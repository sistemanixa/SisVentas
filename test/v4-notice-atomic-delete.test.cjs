'use strict';
const test=require('node:test'),a=require('node:assert/strict'),{load}=require('./helpers/app-functions.cjs');
function fixture(){
 const state={permitted:true,asks:0,remove:0,calls:[],notices:[],paint:0};
 const data={comunicados:{n:{titulo:'Ficticio'},keep:{titulo:'Otro'}},comunicados_lecturas:{n:{u:true},keep:{k:true}}};
 let confirm;
 const answer=new Promise(r=>{confirm=r});
 const ctx={COMUNICADOS_DATA:Object.entries(data.comunicados).map(([fbKey,row])=>({fbKey,...row})),
 COMUNICADOS_LECTURAS:structuredClone(data.comunicados_lecturas),
 fbAuth:{currentUser:{uid:'admin'}},fbDB:{},currentRole:'admin',currentUserUid:'admin',
 _svOperacionesSesionEpoch:1,PERMISOS_ROLES:{admin:{indiceRevision:2}},
 fbRef:(db,path)=>({db,path}),tienePermiso:p=>state.permitted&&p==='notificaciones.comunicados',
 fbRemove:async()=>{state.remove++;},svConfirm:()=>{state.asks++;return answer;},
 fbUpdate:async(ref,patch)=>{
  state.calls.push([ref.path,structuredClone(patch)]);
  if(state.reject)throw Error('PERMISSION_DENIED');
  if(state.after)state.after();
  for(const p of Object.keys(patch)){const [root,id]=p.split('/');delete data[root][id];}
 },renderHistorialComunicados:()=>state.paint++,notify:t=>state.notices.push(t)};
 ctx.window=ctx;load(ctx,['eliminarComunicado']);return {ctx,data,state,confirm};
}
test('un solo envío para comunicado y confirmaciones, aun con doble clic',async()=>{
 const {ctx,data,state,confirm}=fixture();
 const jobs=[ctx.eliminarComunicado('n'),ctx.eliminarComunicado('n')];confirm(true);await Promise.all(jobs);
 a.equal(state.asks,1);a.equal(state.remove,0);
 a.deepEqual(state.calls,[['sisventas',{'comunicados/n':null,'comunicados_lecturas/n':null}]]);
 a.deepEqual(data,{comunicados:{keep:{titulo:'Otro'}},comunicados_lecturas:{keep:{k:true}}});
 a.equal(state.paint,1);a.deepEqual(ctx.COMUNICADOS_LECTURAS,{keep:{k:true}});
});
for(const [reason,change] of Object.entries({
 cancel:()=>{},perm:f=>f.state.permitted=false,rev:f=>f.ctx.PERMISOS_ROLES.admin.indiceRevision++,
 db:f=>f.ctx.fbDB={},uid:f=>f.ctx.currentUserUid='other',auth:f=>f.ctx.fbAuth.currentUser={uid:'admin'},
 edit:f=>f.ctx.COMUNICADOS_DATA[0].titulo='nuevo',remove:f=>f.ctx.COMUNICADOS_DATA.shift()
}))test('sin envío al cambiar '+reason,async()=>{
 const f=fixture(),job=f.ctx.eliminarComunicado('n');change(f);f.confirm(reason!=='cancel');await job;
 a.equal(f.state.calls.length+f.state.remove,0);a.equal(f.state.paint,0);a.ok(f.data.comunicados.n);
});
test('rechazo completo no quita el original ni lecturas locales',async()=>{
 const f=fixture(),before=structuredClone(f.data);f.state.reject=true;f.confirm(true);await f.ctx.eliminarComunicado('n');
 a.equal(f.state.calls.length,1);a.equal(f.state.paint,0);a.deepEqual(f.data,before);a.equal(f.ctx.COMUNICADOS_DATA.length,2);a.ok(f.ctx.COMUNICADOS_LECTURAS.n);
});
test('acuse tardío no borra otra sesión en pantalla',async()=>{
 const f=fixture();f.state.after=()=>f.ctx.fbDB={};f.confirm(true);await f.ctx.eliminarComunicado('n');
 a.equal(f.state.calls.length,1);a.equal(f.state.paint,0);a.equal(f.ctx.COMUNICADOS_DATA.length,2);a.ok(f.ctx.COMUNICADOS_LECTURAS.n);
});
test('sin referencia inequívoca no se consulta al operador',async()=>{
 const f=fixture();f.confirm(true);for(const k of ['n/otro','constructor','missing'])await f.ctx.eliminarComunicado(k);
 a.equal(f.state.asks,0);a.equal(f.state.calls.length+f.state.remove,0);
});
