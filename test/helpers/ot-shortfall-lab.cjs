'use strict';
// Demo only. The SDK still enforces the pinned OT rules at commit.
const a=require('node:assert/strict');
const pin='9958cfbc869769b2b1ad77ec7a47bd618f6af6b4a3b25a0c7cb343bb65502b28';
function authorize({sha,ns,before,actor,patch,id,initial,qty,undo}){
 a.equal(sha,pin);a.match(ns,/^demo-[a-z0-9-]+$/);
 const user=before.sv_chat_roles[actor.uid],role=before.sv_permisos.admin;
 a.equal(user.activo,true);a.equal(user.rol,'admin');a.equal(actor.role,user.rol);
 a.equal(role.indiceVersion,2);a.equal(role.indiceRevision,actor.permissionRevision);
 a.equal(role.indiceModulos.ordentrabajo,true);a.equal(role.acciones.ot.entregarMateriales,true);
 const data=before.sisventas,key='sisventas/ordenes_trabajo/ot/',ot=data.ordenes_trabajo.ot;
 const stock=data.inventario_operativo?.p??null,mirror=data.compras_resumen?.inventario_operativo?.p??null;
 const old=initial??0,net=Math.min(old,qty),adjustment=qty-net,balance=old-net;
 a.ok(Number.isSafeInteger(old)&&old>=0&&Number.isSafeInteger(qty)&&qty>0);
 a.equal(stock===null,!undo&&initial===null);a.equal(mirror===null,stock===null);
 const cert=patch[key+'stockTransition'];
 a.equal(cert.operationId,id);a.equal(cert.otKey,'ot');a.equal(cert.kind,undo?'undoDelivery':'delivery');
 a.equal(cert.beforeOTRevision,ot.stockFlowRevision);a.equal(cert.afterOTRevision,ot.stockFlowRevision+1);
 a.equal(cert.groups.length,1);a.equal(cert.lines.length,1);
 const group=cert.groups[0],s=group.stock;
 a.equal(group.productKey,'p');a.equal(group.total,qty);a.equal(group.denominator,1);
 a.equal(s.beforeGeneral,undo?balance:old);a.equal(s.afterGeneral,undo?old:balance);
 for(const row of [stock,mirror]){
  a.equal(row?.general??0,s.beforeGeneral);a.equal(row?.stockFlowRevision??0,s.beforeRevision);
 }
 a.equal(s.afterRevision,s.beforeRevision+1);
 for(const prefix of ['sisventas/','sisventas/compras_resumen/']){
  const root=prefix+'inventario_operativo/p/';
  a.equal(patch[root+'general'],s.afterGeneral);a.equal(patch[root+'stockFlowRevision'],s.afterRevision);
  a.equal(patch[root+'_svReadOperation'],id);
 }
 const source=undo?cert.undoDelivery:id;
 const receipt=undo?ot.remitosEntrega[source]:patch[key+'remitosEntrega/'+source];
 a.equal(receipt.id,source);a.equal(receipt.entregadoPorUid,actor.uid);
 a.deepEqual(receipt.ajustesStock??[],adjustment?[{productoKey:'p',disponible:old,regularizado:adjustment,entregado:qty,saldo:balance,sinRegistro:initial===null}]:[]);
 if(undo){
  a.equal(ot.audit??null,null);a.equal(data.listados_resumen.ordenes_trabajo.ot.audit??null,null);
  a.equal(patch[key+'remitosEntrega/'+source],null);
  const audit=patch[key+'audit'];a.equal(audit.length,1);
  const event=audit[0];a.equal(event.actorUid,actor.uid);a.equal(event.operationId,id);
  a.equal(event.ajusteAnulado,adjustment);a.equal(event.reintegro,net);
  a.equal(event.movimientos[0].transfer,net);a.equal(event.movimientos[0].adjustment,adjustment);
  a.deepEqual(event.remito,receipt);
 }else a.equal(s.regularized??0,adjustment);
 return {id,undo,net,adjustment,balance:s.afterGeneral};
}
module.exports={authorize,pin};
