'use strict';
const test=require('node:test'),a=require('node:assert/strict');
const {create}=require('./helpers/sale-delete-native-http-lab.cjs');
const {PATH}=require('../cotizador/sale-delete-http-adapter');
const refs='sv_labor_indexes/paymentRefs_v1/',pages='sv_commercial_pages/v1/';
async function lab(t,mode='targeted'){
 t.mock.method(require('node:http'),'createServer',()=>({listen:(_p,_h,done)=>done(),address:()=>({port:0})}));
 const f=await create({mode,input:{pagos:{},ordenes_trabajo:{}}});
 const req={method:'POST',url:PATH,headers:{authorization:'Bearer FICTITIOUS_DELETE_LAB'}},body=f.body();
 let active=0,peak=0;
 const groups=[],hooks={};
 f.control.beforeRead=async p=>{
  if(!active)groups.push([]);
  groups.at(-1).push(p);active++;peak=Math.max(peak,active);
  try{await hooks.check?.(p);}finally{active--;}
 };
 return {f,hooks,groups,stats:()=>({active,peak}),run:()=>f.adapter.handle(req,body)};
}
for(const mode of ['targeted','indexed'])test('simple deletion '+mode,async t=>{
 const {f,groups,stats,run}=await lab(t,mode);
 const r=await run();a.equal(r.statusCode,200);a.equal(f.commits.length,1);
 a.equal(f.get('sisventas/ventas/sale'),null);
 a.equal(f.get('sisventas/presupuestos/budget/estado'),'anulado');
 const count=predicate=>groups.filter(group=>group.some(predicate)).length;
 const expected=mode==='targeted'?1:4;
 a.equal(count(p=>p.startsWith(refs)),mode==='targeted'?1:5);
 a.equal(count(p=>p.startsWith(pages+'totals/')||p.startsWith(pages+'clients/')),expected);
 a.ok(stats().peak<=6);a.equal(stats().active,0);
 await run();a.equal(f.commits.length,1);
});
for(const fault of ['refs','totals','revoked','denied','sale']){
 test('no commit or pending reads on '+fault,async t=>{
  const {f,groups,stats,hooks,run}=await lab(t);
  const tree=f.get('sisventas');
  let hit=false;
  if(fault==='denied')f.set('sv_permisos/admin/acciones/ventas/eliminar',false);
  hooks.check=async p=>{
   if(fault==='refs'&&p.startsWith(refs)||fault==='totals'&&p.startsWith(pages+'totals/')){
    if(!hit){hit=true;throw Object.assign(Error('fixture unavailable'),{statusCode:503});}

   }
   if(!hit&&p.startsWith(pages+'clients/')){
    if(fault==='revoked'){hit=true;f.set('sv_permisos/admin/acciones/ventas/eliminar',false);}
    if(fault==='sale'){hit=true;f.set('sisventas/ventas/sale/total',130);tree.ventas.sale.total=130;}
   }
  };
  await a.rejects(run(),e=>[403,409,503].includes(e.statusCode));
  if(fault==='denied')a.ok(!groups.flat().some(p=>p.startsWith(refs)||p.startsWith(pages)));else a.ok(hit);
  a.equal(stats().active,0);a.equal(f.commits.length,0);a.deepEqual(f.get('sisventas'),tree);
 });
}
