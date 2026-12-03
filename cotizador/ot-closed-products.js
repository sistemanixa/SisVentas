'use strict';
const Rows=require('./ot-material-rows-model'),{closed}=require('./ot-lifecycle-model');
const Corrections=require('./ot-closed-commercial-extras');
const fields=['qty','vendida','cantidad','cant','productoKey','productoFbKey','productKey','punit','precio','precioUnitario','sub','subtotal','disc','descuento','costoUnitarioCompra','costoUnitario','costo','destinoVenta','ventaDestinoFbKey','ventaDestinoId','origen','adicionalOT'];
function signature(ot,canonical){return Rows.view(ot).map(row=>{const out={code:String(row.cod||row.codigo||row.sku||'').trim().toUpperCase(),description:String(row.desc||row.descripcion||row.nombre||''),quantity:Rows.quantity(row)};for(const k of fields)if(row[k]!=null)out[k]=row[k];return canonical(out);}).sort();}
async function validate({actor,lease,patch,raw,get,canonical,beforeCommit}){
 // Only the server-issued capability may delegate its stricter material validation.
 if(require('./ot-lifecycle-policy').token(actor,lease).svOTLifecycleVersion===1)return;
 const roots=['sisventas/ordenes_trabajo','sisventas/ordenesTrabajo'],records=new Set();
 for(const path of Object.keys(patch))for(const root of roots){if(path===root||root.startsWith(path+'/'))throw Object.assign(Error('Los cambios de OT requieren una clave individual.'),{statusCode:400,code:'SV_OT_RECORD_REQUIRED'});else if(path.startsWith(root+'/'))records.add(root+'/'+path.slice(root.length+1).split('/')[0]);}
 for(const path of records){const before=await raw(path),after=await get(path);
  if(before&&after===null&&path.startsWith('sisventas/ordenes_trabajo/')){
   const checklist=await raw('sv_ot_checklists/'+path.split('/').at(-1));
   if(require('./claim-child-documentary-removal').matches({actor,lease,path,before,checklist,patch})){
    beforeCommit(async({readFresh})=>{if(canonical(await readFresh(path))!==canonical(before)||canonical(await readFresh('sv_ot_checklists/'+path.split('/').at(-1)))!==canonical(checklist))throw Object.assign(Error('La OT o su checklist cambió. Volvé a abrirla.'),{statusCode:409,code:'SV_CAS_CONFLICT'});});continue;
   }
  }
  if(before&&path.startsWith('sisventas/ordenes_trabajo/')&&(after===null||canonical(before.checks??null)!==canonical(after?.checks??null))&&await raw('sv_ot_checklists/'+path.split('/').at(-1))!==null)throw Object.assign(Error(after===null?'La OT tiene controles registrados. Conservá su historial.':'El checklist se guarda por separado. Recargá la OT antes de continuar.'),{statusCode:409,code:after===null?'SV_OT_CHECKLIST_ACTIVITY':'SV_OT_CHECKLIST_SEPARATE'});
  if(!closed(before))continue;
  if(require('./ot-installed-product-policy').correctedOT({actor,lease,patch,path,before}))continue;
  if(canonical(signature(before,canonical))!==canonical(signature(after,canonical))||Corrections.differs(before,after,canonical)){
   await Corrections.validate({actor,patch,raw,get,canonical,beforeCommit,path,before,after});continue;
  }
  beforeCommit(async({readFresh})=>{if(canonical(await readFresh(path))!==canonical(before))throw Object.assign(Error('La OT cambió. Volvé a abrirla.'),{statusCode:409,code:'SV_CAS_CONFLICT'});});}
}
module.exports={validate,signature};
