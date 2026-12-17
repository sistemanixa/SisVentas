'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const prep=require('../scripts/lib/client-account-preparation.cjs');
const {rehearse}=require('../scripts/lib/rehearse-collection-cycle.cjs');
const next={generation:'new-account',commercialGeneration:'new-pages'};
async function fixture(){
 const s={id:'V1',total:100,clienteFbKey:'c',responsableUid:'u',fecha:'2026-10-01',presupuestoFbKey:'p'};
 const sources={sales:{ppto_p:s,h:{id:'V0',total:10,clienteFbKey:'c',fecha:s.fecha,responsableUid:'u'}},payments:{pay:{ventaFbKey:'h',ventaId:'V0',monto:2,fecha:s.fecha}},
 budgets:{p:{estado:'convertido',ventaId:'V1',ventaFbKey:'ppto_p'}},customers:{clients:{c:{nombre:'Cliente ficticio'}},index:{},structures:{}},
 users:{u:{uid:'u',rol:'administrativo',activo:true,nombre:'Usuario ficticio'}},identities:{u:{rol:'administrativo',activo:true}},permissions:{}};
 const old=await prep.prepare({accountDestination:null,sources,generation:'old-account',commercialGeneration:'old-pages'});
 s.conversionId='89027ef8-94fb-4bca-baba-b6545ee35fb0';
 s.audit=[{tipo:'conversion_presupuesto_venta',conversionId:s.conversionId,ventaFbKey:'ppto_p',ventaId:'V1',presupuestoFbKey:'p'}];
 sources.budgets.p.audit=structuredClone(s.audit);
 return {sources,previous:old.patch,revision:7,generations:['retired']};
}
test('Reconstruye sin inventar ciclo histórico ni alterar las tres raíces',async()=>{
 const c=await fixture(),before=structuredClone(c),r=await rehearse(c,next);
 a.equal(r.verify(c),true);a.equal(r.rebuilt,1);a.equal(r.historical,1);
 a.deepEqual(r.totals,{totalCents:11000,paidCents:200,balanceCents:10800});
 a.equal(r.patch,undefined);a.equal(r.activation,undefined);a.deepEqual(c,before);
 a.equal((await rehearse(c,next)).patchDigest,r.patchDigest);
});
for(const [field,change] of Object.entries({
 venta:c=>c.sources.sales.ppto_p.total++,presupuesto:c=>c.sources.budgets.p.ventaId='V2',
 pago:c=>c.sources.payments.pay.monto++,permiso:c=>c.sources.permissions.admin={activo:false},
 rol:c=>c.sources.identities.u.activo=false,indice:c=>c.previous['sv_commercial_pages/v1'].coverage.revision++,
 ABA:c=>{c.sources.sales.h.total++;c.sources.sales.h.total--;c.revision++;}
}))test('Conflicto de '+field+' invalida el corte',async()=>{
 const c=await fixture(),r=await rehearse(c,next);
 change(c);a.throws(()=>r.verify(c),/Cambió/);
});
test('Cambio durante preparación y generaciones reutilizadas',async()=>{
 const c=await fixture(),building=rehearse(c,next);c.revision++;await a.rejects(building,/Cambió/);
 for(const generation of ['old-account','old-pages','retired'])await a.rejects(rehearse(c,{...next,generation}),/reutilizada/);
 c.sources.budgets.p.ventaId='V2';await a.rejects(rehearse(c,next),/vínculo/);
});
test('No adivina el ciclo de un pago anterior ni admite evidencia duplicada',async()=>{
 const c=await fixture(),s=c.sources.sales.ppto_p;
 const p=c.sources.payments.other={ventaFbKey:'ppto_p',ventaId:'V1',monto:4,fecha:s.fecha,presupuestoFbKey:'p'};
 await a.rejects(rehearse(c,next),/ciclo del cobro/);
 p.conversionId=s.conversionId;
 a.equal((await rehearse(c,next)).totals.paidCents,600);
 c.sources.budgets.p.audit.push(structuredClone(s.audit[0]));
 await a.rejects(rehearse(c,next),/vínculo/);
});
