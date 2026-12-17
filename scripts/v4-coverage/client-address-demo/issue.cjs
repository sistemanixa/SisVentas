'use strict';
const a=require('node:assert/strict'),{digest}=require('../../../cotizador/labor-guard'),{fields}=require('./compose.cjs');
function leaves(tree,p='',out={}){
 if(tree==null)return out;
 if(typeof tree!=='object')out[p]=tree;
 else for(const [k,v]of Object.entries(tree))leaves(v,p+'/'+k,out);
 return out
}
function apply(tree,batch){
 const t=structuredClone(tree);
 for(const [p,v]of Object.entries(batch)){
 const ks=p.split('/'),key=ks.pop(),parent=ks.reduce((b,k)=>b[k]??={},t);
 if(v===null)delete parent[key];else parent[key]=structuredClone(v)
 }
 return t
}
function issue(frame,locked){
 const {before,after,events:[ac,co],ticket}=frame;
 a.deepEqual(leaves(locked),leaves({...before,sv_labor_guard:ac.body}));
 a.ok(ac.body.expiresAt>Date.now());a.equal(co.identity.uid,'u');
 const id=ticket.id,token=co.identity.token;
 a.equal(token.opId,id);a.equal(token.actorUid,'u');a.equal(token.mode,'commit');a.equal(token.svLaborService,true);
 a.equal(ac.body.fence,token.fence);a.equal(ac.body.digest,token.digest);
 const b=co.body,record=b['sv_client_address_trial/'+id],receipt=b['sv_labor_receipts/'+id];
 a.equal(record.uid,'u');a.equal(record.permissionRevision,1);a.equal(record.source,digest(before));
 a.equal(receipt.result.recordHash,digest(record));a.equal(b.sv_labor_guard,null);a.equal(Object.keys(b).length,34);
 a.deepEqual(record.scope,{clientKey:'c',group:'g',office:'sede_c',from:'Uno',address:'Nueva',orders:['o','other']});
 const patch={...b};
 for(const key of record.scope.orders)for(const family of ['ordenes_trabajo','listados_resumen/ordenes_trabajo']){
 const p='sisventas/'+family+'/'+key,old=p.split('/').reduce((v,k)=>v[k],before),row=b[p];
 const untouched=structuredClone(old);delete patch[p];
 for(const k of fields){
 a.ok(Object.hasOwn(row,k));patch[p+'/'+k]=row[k];untouched[k]=row[k];
 }
 a.deepEqual(leaves(untouched),leaves(row));
 }
 a.equal(Object.keys(patch).length,62);
 a.deepEqual(leaves(apply(locked,patch)),leaves(after));
 return {body:patch,identity:{uid:'u',token:{...token,svAddressDemo:1,svAddressAt:record.at,svAddressRecordHash:receipt.result.recordHash,svAddressSource:record.source,svAddressO:record.events.o,svAddressOther:record.events.other}}};
}
module.exports={leaves,issue};
