'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),{generate,hash}=require('./compose.cjs'),frame=require('./frame.cjs'),{issue,leaves}=require('./issue.cjs');
test('referencia exacta, determinismo y alcance',{skip:!process.env.SV_ADDR_BASE},()=>{
 const buf=fs.readFileSync(process.env.SV_ADDR_BASE),out=generate(buf);
 a.equal(hash(out),'44efec37162cdef3775f97003bb3098ef167abfae4f277100dfcf8352116809b');
 a.ok(generate(buf).equals(out));a.throws(()=>generate(Buffer.concat([buf,Buffer.from(' ')])));
 let changed=0;
 function compare(old,node,path){
  for(const k of new Set([...Object.keys(old),...Object.keys(node)])){
   const p=path+'/'+k;
   if(p==='/rules/sv_client_address_trial'){a.equal(old[k],undefined);continue}
   if(typeof node[k]==='object'){compare(old[k],node[k],p);continue}
   if(old[k]===node[k])continue;
   a.equal(k,'.write');a.match(p,/^\/rules\/(sisventas\/(listados_resumen\/)?ordenes_trabajo\/\$a\/[^/]+|sv_ot_fields_audit\/\$a\/\$b)\/\.write$/);
   if(old[k])a.ok(node[k].startsWith('('+old[k]+')||('));
   a.ok(node[k].includes('svAddressDemo===1'));changed++;
  }
 }
 compare(JSON.parse(buf),JSON.parse(out),'');a.equal(changed,17);
});
test('lote único por campos equivalente, sin sustituir OT ni resumen',async()=>{
 const f=await frame(),old={...f.before,sv_labor_guard:f.events[0].body};
 const {body}=issue(f,old);a.equal(Object.keys(body).length,62);
 for(const k of ['o','other'])for(const prefix of ['','listados_resumen/'])a.equal(body['sisventas/'+prefix+'ordenes_trabajo/'+k],undefined);
 for(const mutate of [x=>x.sv_chat_roles.u.activo=false,x=>x.sv_permisos.admin.indiceRevision++,x=>x.sisventas.ordenes_trabajo.o.notas='cambio',x=>x.sv_labor_guard.fence='otro']){
  const copy=structuredClone(old);mutate(copy);a.throws(()=>issue(f,copy));
 }
 f.events[1].body['sisventas/ordenes_trabajo/o'].estado='completada';
 a.throws(()=>issue(f,old));
});
test('la validación original de operación exige una transición ajena a domicilio',{skip:!process.env.SV_ADDR_BASE},async()=>{
 const buf=fs.readFileSync(process.env.SV_ADDR_BASE),f=await frame();
 const expression="(newData.val()===newData.parent().parent().parent().parent().child('sisventas/ordenes_trabajo/'+$a).child('stockTransition').child('operationId').val())";
 const patch=issue(f,{...f.before,sv_labor_guard:f.events[0].body}).body;
 for(const image of [buf,generate(buf)]){
  const r=JSON.parse(image).rules;
  a.equal(r.sisventas.ordenes_trabajo.$a._svListOperation['.validate'],expression);
  for(const k of ['o','other']){
   const orig=f.before.sisventas.ordenes_trabajo[k],row=f.after.sisventas.ordenes_trabajo[k];
   a.equal(patch['sisventas/ordenes_trabajo/'+k+'/_svListOperation'],f.ticket.id);
   a.notEqual(orig._svListOperation,row._svListOperation);
   a.equal(row._svListOperation,f.ticket.id);
   a.equal(row.stockTransition?.operationId??null,null);
   a.notEqual(row._svListOperation,row.stockTransition?.operationId??null);
  }
  for(const k of ['venta','presupuesto']){
   a.ok(r.sv_client_history['.write'].includes(".child('indiceModulos/"+k+"').val()===true"));
   a.equal(f.before.sv_permisos.admin.indiceModulos[k],undefined);
  }
 }
});
test('separa el cambio de domicilio de una mutación de materiales o transición',async()=>{
 const {classify}=require('./discriminator.cjs'),f=await frame();a.equal(classify(f),'address-only');
 for(const alter of [
  x=>x.ordenes_trabajo.o.materiales[0].qty++,
  x=>x.ordenes_trabajo.o.stockTransition={operationId:f.ticket.id},
  x=>x.ordenes_trabajo.other.stockFlowRevision=1,
  x=>x.listados_resumen.ordenes_trabajo.o._svOTFieldsRevision++,
  x=>x.ordenes_trabajo.o._svListOperation='otro',
  x=>x.inventario_operativo={p:{general:1}},
  x=>x.compras_resumen={inventario_operativo:{p:{general:1}}}
 ]){
  const t=structuredClone(f);alter(t.after.sisventas);a.throws(()=>classify(t))
 }
 const missing=structuredClone(f);delete missing.after.sv_ot_fields_audit.other[f.ticket.id];a.throws(()=>classify(missing))
});
test('el comprobante actual vincula la fecha previa del evento',{skip:!process.env.SV_ADDR_BASE},async()=>{
 const {digest}=require('../../../cotizador/labor-guard');
 const f=await frame(),id=f.ticket.id,record=f.after.sv_client_address_trial[id];
 const expr=JSON.parse(fs.readFileSync(process.env.SV_ADDR_BASE)).rules.sv_ot_fields_audit.$a.$b['.validate'];
 a.ok(expr.includes(".child('at').val()===now"));
 for(const k of record.scope.orders){
 const e=f.after.sv_ot_fields_audit[k][id];a.equal(e.at,record.at);a.equal(digest(e),record.events[k]);
 a.notEqual(digest({...e,at:{'.sv':'timestamp'}}),record.events[k])
 }
});
