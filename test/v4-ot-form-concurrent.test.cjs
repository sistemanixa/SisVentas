'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
function form(){
 const row={fbKey:'ot',id:'OT-1',descripcion:'editada',materiales:[],checks:{},progreso:0,notasTecnico:{},adjuntos:{},archivos:{},fotos:[],firmaClienteUrl:'anterior',firmaTecnicoUrl:'vieja',remitosEntrega:{},stockFlowRevision:1,stockTransition:{},custodiaIniciada:false,custodiaRendida:false,eliminado:false};
 const server={...row,descripcion:'anterior',materiales:[{productoKey:'P',entregada:2}],checks:{preparacion:[true]},progreso:7,notasTecnico:{n:'nota'},adjuntos:{a:'a'},archivos:{b:'b'},fotos:['foto'],firmaClienteUrl:'nueva',firmaTecnicoUrl:'nueva t',remitosEntrega:{r:{id:'r'}},stockFlowRevision:2,stockTransition:{operationId:'r'},custodiaIniciada:true};
 const writes=[],c={currentUserUid:'u',currentRole:'admin',fbAuth:{currentUser:{uid:'u'}},otData:[row],fbDB:{},fbRef:(_,p)=>p,fbPush(){a.fail()},FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},fbUpdate:async(p,patch)=>{writes.push(p);Object.assign(server,patch)}};
 c.window=c;vm.runInNewContext(['svCapturarContextoOperacion','otV3Invocar','otPersistirGuardar','fbGuardarOT'].map(functionSource).join('\n'),c);
 return {row,server,writes,c};
}
test('V4-07 ficha edita descripción sin retroceder checklist, firmas, custodia, remitos o adjuntos',async()=>{
 const {row,server,writes,c}=form(),expected=structuredClone(server);expected.descripcion='editada';
 await c.fbGuardarOT(row);a.deepEqual(writes,['sisventas/ordenes_trabajo/ot']);a.deepEqual(server,expected);
});
test('V4-07 ficha vieja no reabre OT archivada recibida por el listener',async()=>{
 const {row,server,writes,c}=form();server.eliminado=true;c.otData=[structuredClone(server)];
 await a.rejects(c.fbGuardarOT(row),/archivada/);a.equal(writes.length,0);
});
test('V4-07 archivo o cambio de sesión antes de despachar impide enviar',async()=>{
 for(const archivar of [true,false]){
  const {row,c,writes}=form(),saving=c.fbGuardarOT(row);
  if(archivar)c.otData=[{...row,eliminado:true}];else c.currentUserUid='otro';
  await a.rejects(saving);a.equal(writes.length,0);
 }
});
test('V4-07 una respuesta tardía no sustituye la instantánea del cierre de una nueva ficha',async()=>{
 const {row,c,writes}=form(),snapshots=[];
 c.SVOTLifecycle={rememberSnapshot:ot=>snapshots.push(ot)};
 c.fbUpdate=async()=>{writes.push(1);c.otData=[{...row,remitosEntrega:{r:{}}}]};
 await c.fbGuardarOT(row);a.equal(writes.length,1);a.equal(snapshots.length,0);
});
