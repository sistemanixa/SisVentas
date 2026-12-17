'use strict';
const a=require('node:assert/strict');
const {webcrypto}=require('node:crypto');
const {load}=require('./app-functions.cjs');
const {source}=require('./active-app').readActiveApp();
const {create}=require('./cash-storage.cjs');
const day='2026-11-04',base='sisventas/caja/'+day;
const user='Integrante sintético 0';

// Sandbox rollback only. No deletion provider or real storage.
function start(t,current){
 const initial=current().state;
 a.ok(!initial.sisventas.caja);
 initial.sisventas.caja={[day]:{Otro:{apertura:20.05,ingresos:5,egresos:1}},'2026-11-03':{Otro:{apertura:47}}};
 const original=structuredClone(initial);
 t.after(()=>{
  const f=current(),data=f.state.sisventas;
  try{
   a.deepEqual(data.clientes.other,original.sisventas.clientes.other);
   a.deepEqual(data.caja[day].Otro,original.sisventas.caja[day].Otro);
   a.deepEqual(data.caja['2026-11-03'],original.sisventas.caja['2026-11-03']);
  }finally{
   for(const key of Object.keys(f.state))delete f.state[key];
   Object.assign(f.state,structuredClone(original));
   a.deepEqual(f.state,original);
   a.deepEqual(f.get('sisventas/caja'),original.sisventas.caja);
   t.diagnostic('Árbol RAM restaurado a la imagen anterior al alta, con cliente y caja ajenos.');
  }
 });
}

async function close(t,f,k){
 const tree=f.state,s=tree.sisventas,original=structuredClone(tree);
 const sessionStorage=create(),localStorage=create(),writes=[],reads=[],prompts=[];
 const fields={'cm-tipo':{value:'Ingreso'},'cm-monto':{},'cm-medio':{value:'Efectivo'},'cm-concepto':{}};
 const messages=[];
 const helpers=Array.from(source.matchAll(/^(?:async )?function (_caja\w+)\(/gm),m=>m[1]);
 let lose='movement';
 function open(){
  const c={Date,Promise,URL,TextEncoder,crypto:webcrypto,sessionStorage,localStorage,
   currentUser:user,currentUserUid:'u',currentRole:'admin',isAuthenticated:true,fbAuth:{currentUser:{uid:'u'}},
   fbDB:{app:{options:{databaseURL:'https://f8.invalid'}}},PERMISOS_ROLES:{admin:{indiceRevision:1}},
   location:{hash:'#/caja'},navigator:{onLine:true},svFechaLocalISO:()=>day,
   SVCommercialMoney:require('../../js/core/commercial-money.v1'),
   document:{querySelector:()=>({id:'page-caja'}),getElementById:key=>fields[key]},
   permisoModulo:k=>k==='caja',svPuedeLeerDominio:k=>k==='caja',ventasPuedeVerTodas:()=>true,
   getMontoRaw:field=>field.value,_setMontoInput:(field,value)=>{field.value=value;},
   _hide(){},fbCargarCaja(){},notify:m=>messages.push(m),
   svPrompt:async message=>{prompts.push(message);return '324,05';},
   fbRef:(_,path)=>({path}),fbGet:async({path})=>{
    reads.push(path);const value=structuredClone(f.get(path));return {val:()=>value};
   },
   fbRunTransaction:async({path},transform)=>{
    a.equal(path,base);
    const next=transform(structuredClone(s.caja[day]));
    a.ok(next);s.caja[day]=structuredClone(next);
    const kind=next.cierres?'closure':'movement';
    writes.push(kind);
    if(lose===kind){lose=null;throw Error('Acuse perdido tras aplicar en RAM');}
    return {committed:true,snapshot:{val:()=>structuredClone(next)}};
   }};
  c.window=c;
  load(c,['svCapturarContextoOperacion',...helpers,'_registrarMovimientoCajaAtomico','registrarMovCaja','cerrarCaja']);
  return c;
 }
 const balance=()=>s.caja[day],moves=()=>balance()[user+'_movs'];
 let c=open();
 const payments=Object.entries(s.pagos).sort(([x],[y])=>x.localeCompare(y));
 a.equal(payments.length,2);
 for(const [key,p] of payments){
  a.equal(p.ventaFbKey,k.sale);a.equal(p.fecha,day);a.equal(p.medio,'Efectivo');
  fields['cm-monto'].value=p.monto;fields['cm-concepto'].value=key;
  const pending=c.registrarMovCaja();a.equal(c.registrarMovCaja(),pending);
  if(key==='pago-1'){
   a.equal(await pending,false);a.equal(writes.length,1,messages.join(' '));
   const image=structuredClone(tree),id=c._cajaIntentos.movimiento.id;
   c=open();a.equal(await c.registrarMovCaja(),true,messages.join(' '));
   a.equal(reads.at(-1),base+'/'+user+'_movs/'+id);a.deepEqual(tree,image);
  }else a.equal(await pending,true,messages.join(' '));
 }
 a.deepEqual(Object.values(moves()).map(m=>[m.concepto,m.monto]),[['pago-1',100],['pago-2',200]]);
 a.equal(balance()[user].ingresos,300);
 lose='closure';
 const closing=c.cerrarCaja();a.equal(c.cerrarCaja(),closing);
 a.equal(await closing,false);
 a.deepEqual(writes,['movement','movement','closure'],messages.join(' '));
 const settled=structuredClone(tree);
 const ids=Object.keys(balance().cierres);a.equal(ids.length,1);
 const entry=balance().cierres[ids[0]];
 a.deepEqual([entry.saldoCalculado,entry.saldoReal,entry.diferencia],[324.05,324.05,0]);
 c=open();a.equal(await c.cerrarCaja(),true,messages.join(' '));
 a.equal(reads.at(-1),base+'/cierres/'+ids[0]);a.equal(prompts.length,1);
 a.equal(writes.length,3);a.deepEqual(tree,settled);
 a.equal(sessionStorage.length,0);a.equal(localStorage.length,0);
 a.deepEqual({...tree,sisventas:{...s,caja:original.sisventas.caja}},original);
 t.diagnostic('Caja manual ARS 100 + 200 y saldo ajeno 24,05. Dos movimientos, un arqueo, diferencia cero.');
}
module.exports={start,close};
