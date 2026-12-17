'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const ui=require('../js/core/sale-budget-transition.v1'),server=require('../cotizador/commercial-models/sale-budget-transition.v1');
const root={document:{addEventListener(){}},SVCommercialOwnership:{author:()=> 'Autor'}};
vm.runInNewContext(fs.readFileSync('js/modules/commercial-document-controls.js','utf8'),{window:root,document:root.document});
function sample(estado){
 const budget={id:'PP-1',estado,total:121,items:[{qty:1,punit:100}]};
 if(['visto','aceptado'].includes(estado))Object.assign(budget,{vistoPor:'original',vistoEn:'original'});
 if(estado==='aceptado')Object.assign(budget,{aceptadoPor:'original',aceptadoEn:'original'});
 const {venta,event}=structuredClone(root.SVCommercialDocument.conversion(budget,{id:'V-1',presupuestoFbKey:'p'},{nombre:'U',uid:'u'},100));
 const original={vistoEn:'auto',vistoPor:'U',aceptadoEn:'auto',aceptadoPor:'U',...budget,estado:'convertido',ventaFbKey:'s',ventaId:'V-1',audit:[{usuario:'U',fecha:'auto'},structuredClone(event)]};
 return {budget,original,venta};
}
for(const estado of ['aprobado_int','enviado','visto','aceptado'])test('recupera '+estado+' sin fabricar contacto del cliente',()=>{
 const {budget,original,venta}=sample(estado),before=structuredClone({original,venta});
 const out=ui.reopenOriginal(venta,original,'s','u',200);
 a.deepEqual(out,server.reopenOriginal(venta,original,'s','u',200));a.equal(out.estado,estado);
 for(const k of ['vistoEn','vistoPor','aceptadoEn','aceptadoPor','items','total'])a.deepEqual(out[k],budget[k]);
 a.deepEqual(out.audit.slice(0,-1),original.audit);a.deepEqual({original,venta},before);
});
for(const change of [f=>f.original.audit[1].estadoPresupuestoAnterior='aceptado',f=>f.venta.audit[0].ventaId='V-2',f=>f.original.aceptadoPor='Cambio'])test('no restaura ante evidencia contradictoria '+change,()=>{
 const f=sample('aprobado_int');change(f);a.throws(()=>server.reopenOriginal(f.venta,f.original,'s','u',200));
});
