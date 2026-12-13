'use strict';
const fs=require('node:fs'),crypto=require('node:crypto');
const {capture}=require('../../test/helpers/v4-oc-plan-measure.fixture.cjs'),{get}=require('../../test/helpers/purchase-order-receipt-persistence.fixture.cjs');
const G='sv_sale_delete_relations/v1/coverage',P='sv_labor_indexes/paymentRefs_v1/coverage',C='sv_commercial_pages/v1/coverage',A='sv_client_accounts/v1/coverage/all';
function classify(path){
 if(/^sisventas\/(ordenes|inventario_operativo)\//.test(path)||/^sisventas\/compras_resumen\/(ordenes|inventario_operativo)\//.test(path))return{family:path.includes('/inventario_operativo/')?'sku-operational':'order-operational',candidates:[path+'/_svReadRevision',path+'/_svReadOperation',...(path.includes('/inventario_operativo/')?[path+'/stockFlowRevision']:[])],gap:'requiere todos los writers e incarnation no reutilizable al recrear'};
 if(path.startsWith('sisventas/ventas/'))return{family:'sale-source',candidates:[path+'/_svReadRevision',path+'/_svReadOperation',G+'/generation',G+'/revision'],gap:'La recepción y conciliación marcan ventas modificadas. Otros escritores y recreación requieren contrato propio.'};
 if(path.startsWith('sisventas/pagos/'))return{family:'payment-source',candidates:[P+'/generation',P+'/sequence',G+'/generation',G+'/revision'],gap:'hash de relaciones no cubre monto; generación/secuencia requieren toda mutación y rebuild sin ABA'};
 if(path.startsWith('sv_sale_delete_relations/v1/financial/'))return{family:'financial-graph',candidates:['sv_sale_delete_relations/v1/financial/v1/coverage/generation','sv_sale_delete_relations/v1/financial/v1/coverage/revision'],gap:'sin revisión local universal; cubrir altas/bajas/buckets y rebuild por generación nueva'};
 if(path.startsWith('sv_sale_delete_relations/v1/'))return{family:'graph',candidates:[G+'/generation',G+'/revision'],gap:'global puede cubrir ausencia/bucket sólo si ningún writer cambia sin bump'};
 if(path.startsWith('sv_labor_indexes/paymentRefs_v1/'))return{family:'payment-membership',candidates:[P+'/generation',P+'/sequence'],gap:'buckets booleanos sin contador local; mantener secuencia en todo pago y rebuild'};
 if(path.startsWith('sv_commercial_pages/v1/'))return{family:'commercial-pages',candidates:[C+'/generation',C+'/revision'],gap:'borrados/recreación y cada derivado deben ligar cobertura en mismo commit'};
 if(path.startsWith('sv_client_accounts/v1/'))return{family:'client-accounts',candidates:[A+'/generation',A+'/revision'],gap:'sources/dependents sin revisión local; cobertura all necesaria para membresía/ausencia'};
 if(path.startsWith('sv_purchase_exterior_source_shapes/'))return{family:'source-shape',candidates:[path+'/sourceRevision',path+'/sourceHash',G+'/generation',G+'/revision'],gap:'La recepción actual incrementa sourceRevision. Verificar todos los productores y generaciones.'};
 if(path.startsWith('sv_permisos/'))return{family:'permission-config',candidates:[path+'/indiceRevision'],gap:'normalizar conserva revisión; exigir incremento en cualquier cambio de autoridad y no ABA'};
 if(path.startsWith('sv_chat_roles/'))return{family:'actor-profile',candidates:[path+'/activo',path+'/rol'],gap:'no epoch universal; comparar autoridad actual o introducir contrato revisado, no cubrir cuerpo arbitrario por esos dos campos'};
 if(path.startsWith('sv_access_resets/'))return{family:'access-reset',candidates:[path+'/version',path+'/required'],gap:'ausencia/borrado/recreación requiere regla de epoch durable; versión sola no cubre required'};
 return{family:'configuration',candidates:[path+'/generation',path+'/ready',path+'/schema',...(path==='sisventas/config/stockFlow'?[path+'/cutId']:[])],gap:'sin revisión universal; flags de política deben ligarse completos y writes/rebuild deben respetar epoch'};
}
(async()=>{
 const report={base:'7549df24 + modelo de trabajo',planBasis:'OC conjunta',admission:false,cases:[],sourcePins:[]};
 for(const kind of ['standalone','linked','annul']){
  const f=await capture(kind),reads=Object.keys(f.plan.preconditions),writes=Object.keys(f.plan.patch),union=[...new Set([...reads,...writes])],overlap=(a,b)=>a===b||a.startsWith(b+'/')||b.startsWith(a+'/');
  const rows=union.map(path=>{const c=classify(path),v=get(f.before,path);return{path,read:reads.includes(path),write:writes.includes(path),beforeAbsent:v===null,deleted:writes.includes(path)&&f.plan.patch[path]===null&&v!==null,nullTarget:writes.includes(path)&&f.plan.patch[path]===null,...c,candidates:c.candidates.map(p=>({path:p,present:get(f.before,p)!==null,readByPlan:reads.some(r=>p===r||p.startsWith(r+'/'))}))};});
  report.cases.push({kind,reads:reads.length,writes:writes.length,exactReadOnly:reads.filter(p=>!writes.includes(p)).length,nonOverlappingReadOnly:reads.filter(p=>!writes.some(w=>overlap(w,p))).length,writeOnlyWithoutExactPoint: writes.filter(p=>!reads.includes(p)).length,rows});
 }
 const paths=['cotizador/operational-read-model.js','cotizador/sale-delete-target-index.js','cotizador/sale-delete-target-index-delta.js','cotizador/payment-membership-index.js','cotizador/commercial-pages-projections.js','cotizador/client-account-projections.js','cotizador/client-account-projection.js','cotizador/purchase-exterior-source-shape.js','cotizador/labor-guard.js','js/core/purchase-order-models.v1.js','js/core/purchase-order-receipt-adapter.v1.js'];
 for(const path of paths){
  const raw=fs.readFileSync(require('node:path').resolve(__dirname,'../..',path));
  report.sourcePins.push({path,sha256:crypto.createHash('sha256').update(raw).digest('hex')});
 }
 process.stdout.write(JSON.stringify(report,null,2)+'\n');
})();
