'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {isDeepStrictEqual}=require('node:util');
const {review,recheck}=require('../scripts/lib/budget-sale-coverage-offline.cjs');
const M=require('../cotizador/commercial-pages-model');
const P=require('../cotizador/commercial-pages-projections');
const forward=['presupuestoFbKey','pptoFbKey','presupuestoId','pptoOrigen','presupuestoOrigen','pptoId'];
const sample=(v={},p={},options={})=>({ventas:{s:{id:'V-1',total:300,responsableUid:'v',fecha:'2026-11-04',...v}},presupuestos:{b:{id:'#PP-01',...p}},complete:true,pass:false,...options});
const exact={presupuestoFbKey:'b'};
const pair=(second,p={},pass=false)=>{
 const item=sample(exact,p,{pass});
 item.ventas.t={...sample().ventas.s,id:'V-2',...second};
 return item;
};
const cases=[
 pair({},{ventaFbKey:'s'},true),
 pair(exact),pair({},{ventaFbKey:'t'}),pair({id:'V-1'},{ventaId:'V-1'}),

 sample(exact,{ventaId:'v-1'},{pass:true}),sample({}, {},{pass:true}),
 sample({...exact,pptoId:' pp-01 '},{},{pass:true}),
 ...forward.slice(1).map(k=>sample({[k]:k==='pptoFbKey'?' b ':' pp-01 '})),
 sample({presupuestoFbKey:' b '}),sample({pptoId:'ausente'}),
 sample({presupuestoId:'PP-01'},{},{presupuestos:{b:{id:'PP-01'},c:{nro:'#pp-01'}}}),
 sample({...exact,pptoOrigen:'PP-02'},{},{presupuestos:{b:{id:'PP-01'},c:{numero:'#pp-02'}}}),
 sample({},{ventaGeneradaId:'#V-1'}),sample({},{ventaFbKey:'ausente'}),
 sample(exact,{},{alter:(m,p)=>m.delete(p('b','s'))}),
 sample(exact,{},{alter:(m,p)=>m.set(p('b','s'),false)}),
 sample({},{},{alter:(m,p)=>m.set(p('b','s'),true)}),
 sample(exact,{},{complete:false})
];

async function fixture({ventas,presupuestos,alter,complete}){
 const generation='fixture-generation-1';
 const plan=await P.prepare({sales:ventas,generation});
 const prefix=M.ROOT+'/budgetSales/';
 const rows=new Map(Object.entries(plan.patch).filter(([key])=>key.startsWith(prefix)));
 const links=rows.size;
 if(alter)alter(rows,(b,s)=>prefix+M.hash(b)+'/'+s);
 const budgetSales={};
 for(const [key,v] of rows){
  const [hash,id]=key.slice(prefix.length).split('/');
  (budgetSales[hash]??={})[id]=v;
 }
 return {synthetic:true,ventas,presupuestos,budgetSales,manifest:{complete,generation,indexGeneration:generation,
  revision:1,indexRevision:1,sales:Object.keys(ventas).length,budgets:Object.keys(presupuestos).length,links,emptyVerified:links===0}};
}
function totalsOnly(report){
 a.deepEqual(Object.keys(report),['covered','totals']);
 a.ok(Object.values(report.totals).every(Number.isSafeInteger));
 a.ok(Object.isFrozen(report)&&Object.isFrozen(report.totals));
}
for(const [i,item] of cases.entries())test('cobertura sintética '+(i+1),async()=>{
 const input=await fixture(item),copy=structuredClone(input);
 const report=review(input);
 totalsOnly(report);a.equal(report.covered,item.pass);
 a.ok(isDeepStrictEqual(input,copy));
 const result=recheck(report,input);
 totalsOnly(result);a.equal(result.covered,item.pass);
 a.ok(isDeepStrictEqual(input,copy));
 a.equal(recheck(report,input).covered,false);
});
test('vacío sin acreditación, faltante y corte no sintético',async()=>{
 const input=await fixture(sample());
 delete input.manifest.emptyVerified;
 a.equal(review(input).covered,false);
 input.manifest.emptyVerified=true;
 input.synthetic=false;
 a.equal(review(input).covered,false);
 input.synthetic=true;
 delete input.budgetSales;
 a.equal(review(input).covered,false);
});
test('cambio después del corte, sustitución del informe y reuso',async()=>{
 for(const mutate of [
  x=>x.manifest.revision++,x=>x.manifest.indexGeneration='changed',
  x=>x.ventas.s.total++,x=>x.ventas.s.pptoId='PP-01',
  x=>x.presupuestos.b.numero='PP-01',x=>x.budgetSales={},
  x=>x.manifest.complete=false
 ]){
  const input=await fixture(sample(exact)),prior=structuredClone(input),report=review(input);
  a.ok(report.covered);
  a.equal(recheck(structuredClone(report),input).covered,false);
  mutate(input);const changed=structuredClone(input);
  a.equal(recheck(report,input).covered,false);
  a.ok(isDeepStrictEqual(input,changed));
  a.equal(recheck(report,prior).covered,false);
 }
});
test('vínculo oculto por índice vacío y corte incompleto',async()=>{
 for(const input of [await fixture(sample({pptoId:'PP-01'})),await fixture(sample({},{estado:'convertido'})),await fixture(sample({},{conversionEnCurso:true}))]){
  a.equal(review(input).covered,false);
 }
 for(const item of [null,{}, {synthetic:true,manifest:{complete:true}}])a.equal(review(item).covered,false);
});
