'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Provider=require('../../cotizador/local-admin-delete-sqlite-v4');
const {openLocalHost}=require('../../cotizador/local-admin-delete-host-v4');

// A complete fictional source is copied once. Never infer missing production evidence.
async function checkBlockedRemoval(b,saleKey){
 const before=structuredClone(b.state);
 const originals=Object.fromEntries(Provider.roots.map(k=>[k,b.get(k)??{}]));
 const sale=originals['sisventas/ventas'][saleKey],ot=originals['sisventas/ordenes_trabajo'][sale.otId];
 a.equal(ot.custodiaRendida,true);a.equal(ot.estado,'completada');a.equal(ot.materiales[0].instalada,2);
 a.equal(originals['sisventas/ordenes'][sale.ordenesCompraIds[0]].estado,'recibida');
 a.equal(originals['sisventas/inventario_operativo'].p0.general,0);
 const role=b.get('sv_chat_roles/'+b.actor.uid+'/rol');a.equal(role,'admin');
 const actor={uid:b.actor.uid,role,impersonating:false,permissionRevision:b.get('sv_permisos/'+role+'/indiceRevision'),
  canDeleteSale:true,canDeleteClient:true,canDeleteOT:true};
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'f8-cleanup-'));
 const settings={mode:'v4-fictional',directory,authority:()=>actor,session:()=>actor};
 let host,observer;
 try{
  host=await openLocalHost({...settings,seed:{kind:'v4-fictional',originals}});
  observer=await Provider.open(settings);
  const image=observer.inspect();
  a.deepEqual(image.raw,originals);
  const memory=new Map();
  for(const reverse of [false,true]){
   const api=host.connect({getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)});
   const intent=api.request({scope:'venta',saleKey},{reverseSales:reverse?[saleKey]:[]});
   const request=api.preview(intent);a.equal(api.preview(intent),request);
   await a.rejects(request,reverse?{code:'SV_SALE_DELETE_STOCK_REVIEW'}:{code:'SV_SALE_DELETE_ACTIVITY',message:/ordenes/});
   a.equal(api.pending(),null);a.equal(memory.size,0);api.dispose();
   a.deepEqual(observer.inspect(),image);a.deepEqual(b.state,before);
  }
  observer.close();observer=null;host.close();host=null;
  observer=await Provider.open(settings);
  a.deepEqual(observer.inspect(),image);
 }finally{
  observer?.close();host?.close();
  if(path.dirname(directory)===path.resolve(os.tmpdir())&&path.basename(directory).startsWith('f8-cleanup-'))fs.rmSync(directory,{recursive:true});
 }
}
module.exports={checkBlockedRemoval};
