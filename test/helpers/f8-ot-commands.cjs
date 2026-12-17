'use strict';
const a=require('node:assert/strict');
const Command=require('../../cotizador/ot-sale-create-command');
const Checklist=require('../../cotizador/ot-checklist-model');
const Lists=require('../../cotizador/record-list-model');
const {digest}=require('../../cotizador/labor-guard');
const {apply}=require('./labor-ui-flow.cjs');

async function create(f,k){
 const index=await require('../../scripts/lib/record-list-activation.cjs').scan(async(p,o)=>o?.shallow?
  Object.fromEntries(Object.keys(f.get(p)||{}).map(id=>[id,true])):f.get(p));
 apply(f.state,{[Lists.index]:index.indexes,sv_record_list_config:{schema:1,ready:true}});
 const verifyActor=async expected=>{
  const fresh=await f.gateway.authorize({method:'POST',url:'/laboral/escritura',headers:{authorization:'Bearer fixture-token'}});
  a.deepEqual(fresh,expected);
 };
 let reserved=0;
 const service=Command.create({store:f.store,guard:f.guard,verifyActor,enabled:true,
  reserveNumber:async max=>{reserved++;return max+1;}});
 const body={id:'f8-create-linked-ot',saleKey:k.sale},count=f.commits.length;
 const result=await service.execute(f.actor,body);
 a.equal(result.created,true);a.equal(reserved,1);
 const before=structuredClone(f.state);
 a.equal((await service.execute(f.actor,body)).key,result.key);
 a.deepEqual(f.state,before);a.equal(reserved,1);a.equal(f.commits.length,count+1);
 a.equal(f.get('sisventas/ventas/'+k.sale+'/otId'),result.key);
 a.equal(f.get('sisventas/ventas/'+k.sale+'/otNumero'),result.record.id);
 a.equal(f.get('sisventas/listados_resumen/ordenes_trabajo/'+result.key+'/id'),result.record.id);
 return result.key;
}
async function finish(f,k){
 const otPath='sisventas/ordenes_trabajo/'+k.ot,source=f.get(otPath);
 const id='f8-actual-ot-close',body={id,otKey:k.ot,kind:'close',expectedOTHash:digest(source),
  changes:{conformidadCliente:'conforme'},action:'Cierre de servicio verificado'};
 const count=f.commits.length,old=structuredClone(f.state);
 await a.rejects(f.lifecycle.execute(f.actor,body),/checklist|tareas|verificaci|complet/i);
 a.deepEqual(f.state,old);a.equal(f.commits.length,count);
 const path=Checklist.path+'/'+k.ot;
 for(const phase of Object.keys(Checklist.counts)){
  const previous=f.get(path);
  const check=Checklist.plan(previous,source,{id:'f8-check-'+phase,phase,index:null,value:true,uid:f.actor.uid,at:Date.now()});
  apply(f.state,{[path]:check});
 }
 const effective=Checklist.effective(source,f.get(path));a.equal(effective.progreso,100);
 const stale=structuredClone(f.state);
 await a.rejects(f.lifecycle.execute(f.actor,{...body,id:'f8-close-stale',expectedOTHash:digest(null)}),{statusCode:409});
 a.deepEqual(f.state,stale);
 const result=await f.lifecycle.execute(f.actor,body);
 a.equal(result.committed,true);a.equal(f.commits.length,count+1);
 const final=structuredClone(f.state);
 a.equal((await f.lifecycle.execute(f.actor,body)).committed,true);
 a.equal(f.commits.length,count+1);a.deepEqual(f.state,final);
 const ot=f.get(otPath),sale=f.get('sisventas/ventas/'+k.sale);
 a.equal(ot.estado,'completada');a.equal(sale.estadoInst,'instalado');
 a.deepEqual(ot.materiales,source.materiales);a.deepEqual(ot.remitosEntrega,source.remitosEntrega);
 a.deepEqual(f.get(Lists.index+'/ordenes_trabajo/'+k.ot),Lists.summary('ordenes_trabajo',ot));
 return {ot,sale};
}
module.exports={create,finish};
