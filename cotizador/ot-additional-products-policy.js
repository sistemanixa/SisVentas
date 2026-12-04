'use strict';
const {digest}=require('./labor-guard');
const {isDeepStrictEqual:same}=require('node:util');
const {closed}=require('./ot-lifecycle-model');
const Money=require('./commercial-models/commercial-money');
const Economics=require('./commercial-models/sale-economics-model.v1.js');
const PURPOSE='ot-additional-products',issued=new WeakMap();
const saleFields=['items','subtotal','iva','total','descuento','audit'];
const key=x=>typeof x==='string'&&/^[-A-Za-z0-9_]{1,128}$/.test(x)&&!['constructor','prototype','__proto__'].includes(x);
const fail=()=>Object.assign(Error('Los adicionales requieren verificar la OT y su venta vinculada.'),{statusCode:403,code:'SV_OT_ADDITIONAL_PRODUCTS'});
const equal=(a,b)=>same(a,b);
function describe(body){
 if(body?.purpose!==PURPOSE||body.kind!=='atomic'||body.path!==''||!body.value||!body.expectedHashes)throw fail();
 const roots=Object.keys(body.expectedHashes),ot=roots.find(p=>/^sisventas\/ordenes_trabajo\/[-A-Za-z0-9_]+$/.test(p)),sale=roots.find(p=>/^sisventas\/ventas\/[-A-Za-z0-9_]+$/.test(p));
 if(roots.length!==2||!ot||!sale||!key(ot.split('/').at(-1))||!key(sale.split('/').at(-1)))throw fail();
 const paths=[ot+'/materiales',ot+'/audit',...saleFields.map(f=>sale+'/'+f)];
 if(Object.keys(body.value).length!==paths.length||paths.some(p=>!Object.hasOwn(body.value,p))||roots.some(p=>!/^[a-f0-9]{64}$/.test(body.expectedHashes[p])))throw fail();
 return {ot,sale};
}
async function authority(read,actor){
 if(!key(actor?.uid)||actor.claims?.uid!==actor.uid)throw fail();
 const profile=await read('sv_chat_roles/'+actor.uid),role=profile?.rol,cfg=await read('sv_permisos/'+role),reset=await read('sv_access_resets/'+actor.uid);
 const action=(group,name)=>typeof cfg?.acciones?.[group]?.[name]==='boolean'?cfg.acciones[group][name]:role==='admin';
 if(profile?.activo!==true||!['admin','administrativo'].includes(role)||cfg?.indiceVersion!==2||!Number.isSafeInteger(cfg.indiceRevision)||['ordentrabajo','venta'].some(m=>cfg.indiceModulos?.[m]!==true||Object.values(cfg.bloqueados||{}).includes(m))||!action('ot','corregirMateriales')||!action('ventas','editar')||actor.claims.svPasswordChangeRequired===true||reset?.required===true||reset?.version!=null&&reset.version!==actor.claims.svAccessVersion)throw fail();
 return {role,permissionDigest:digest(cfg),permissionRevision:cfg.indiceRevision,seal:digest({profile,cfg,reset})};
}
async function linked(read,readAsUser,actor,plan){
 const ot=await readAsUser(plan.ot,actor),sale=await read(plan.sale),saleKey=plan.sale.split('/').at(-1),otKey=plan.ot.split('/').at(-1),claimKey=ot?.reclamoKey||ot?.reclamoFbKey;
 if(!ot||!sale||closed(ot)||ot.origen!=='reclamo'||!key(claimKey)||ot.ventaFbKey!==saleKey||ot.ventaKey&&ot.ventaKey!==saleKey||ot.ventaId&&ot.ventaId!==sale.id)throw fail();
 const claimPath='sisventas/reclamos/'+claimKey,claim=await readAsUser(claimPath,actor);
 if(!claim||(claim.ventaFbKey||claim.ventaKey)!==saleKey||claim.otKey!==otKey||(sale.reclamoKey||sale.reclamoFbKey)!==claimKey)throw fail();
 const aliases=(row,fields,expected)=>fields.every(k=>row[k]==null||row[k]===''||row[k]===expected);
 if(!aliases(ot,['fbKey'],otKey)||!aliases(sale,['fbKey'],saleKey)||!aliases(claim,['fbKey'],claimKey)||!aliases(ot,['reclamoKey','reclamoFbKey'],claimKey)||!aliases(claim,['ventaFbKey','ventaKey'],saleKey)||!aliases(sale,['reclamoKey','reclamoFbKey'],claimKey)||!aliases(claim,['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey'],otKey)||!aliases(sale,['otKey','otFbKey','ordenTrabajoKey','ordenTrabajoFbKey'],otKey))throw fail();
 if(sale.factura||sale.totalPagado>0||Object.keys(sale.pagos||{}).length||['pago_total','seniado','señado','sin_cargo','anulada','anulado','cancelada','cancelado'].includes(sale.estadoPago)||['anulada','anulado','cancelada','cancelado'].includes(sale.estado))throw fail();
 if(Number(sale.descuentoGeneral||0)>0||Object.values(sale.items||{}).some(row=>Number(row.disc||0)>0))throw fail();
 // A matching payment candidate stays outside this narrow append-only lane,
 // even when a historical header has not yet reflected its amount.
 const Membership=require('./payment-membership-index');Membership.validateCoverage(await read(Membership.COVERAGE_PATH));
 for(const path of Membership.queryPaths({...sale,fbKey:saleKey})){const bucket=await read(path);if(bucket!==null&&(!bucket||typeof bucket!=='object'||Object.entries(bucket).some(([k,v])=>v!==null||!Array.isArray(bucket))))throw fail();}
 return {ot,sale,claim,claimPath};
}
const code=row=>String(row?.cod||row?.codigo||'').trim();
const qty=row=>Number(row?.qty??row?.vendida??row?.cantidad??0);
const amount=(q,p)=>Money.line(q,p,0)/100;
function appendAudit(before,after){return Array.isArray(after)&&after.length===(before||[]).length+1&&(before||[]).every((r,i)=>equal(r,after[i]))&&after.at(-1)&&Object.keys(after.at(-1)).sort().join(',')==='accion,fecha,usuario'&&Object.values(after.at(-1)).every(v=>typeof v==='string'&&v.length<=2000);}
function validateEconomics(before,after){
 // Use the deployed Money/model closure. Older effective images do not contain
 // the newer sale-economics-validation module from the source checkout.
 const Costs=require('./sale-cost-correction'),numeric=v=>['number','string'].includes(typeof v)&&!(typeof v==='string'&&!v.trim())&&Number.isFinite(Number(v));
 const rows=Object.values(after.items||{});if(!rows.length||rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)))throw fail();
 for(const row of rows){
  const price=row.punit??row.precio??row.precioUnitario,quantity=row.qty??row.cantidad??1,discount=row.disc??row.descuento??0;
  if(!numeric(price)||!numeric(quantity)||Number(quantity)<=0||!numeric(discount)||Number(discount)<0||Number(discount)>100)throw fail();Money.line(quantity,price,discount);
  const confirmed=Object.fromEntries(Costs.costFields.filter(k=>numeric(row[k])&&Number(row[k])>=0).map(k=>[k,row[k]])),unit=Costs.unit({...confirmed,qty:Number(quantity)});
  if(row.comisionCostoHistoricoPendiente===true||!Object.keys(confirmed).length||!Number.isFinite(unit)||unit<0)throw fail();
 }
 const canonical=Economics.calculate(after,before),sameAmount=(a,b)=>Money.isAmount(a)&&Money.isAmount(b)&&Money.cents(Money.decimal(a))===Money.cents(Money.decimal(b));
 for(const field of ['subtotal','iva','total','descuento'])if(!sameAmount(after[field],canonical[field]))throw fail();
 for(const [i,row]of Object.entries(after.items))for(const field of ['sub','subtotal','totalItem','importe','total'])if((field==='sub'||Object.hasOwn(row,field))&&!sameAmount(row[field],canonical.items[i].sub))throw fail();
}
function validateDelta(plan,before,patch){
 const old=before.ot.materiales||[],next=patch[plan.ot+'/materiales'],oldItems=before.sale.items||[],items=patch[plan.sale+'/items'];
 if(!Array.isArray(old)||!Array.isArray(next)||next.length<old.length||!Array.isArray(oldItems)||!Array.isArray(items)||items.length<=oldItems.length||!oldItems.every((r,i)=>equal(r,items[i]))||!appendAudit(before.ot.audit,patch[plan.ot+'/audit'])||!appendAudit(before.sale.audit,patch[plan.sale+'/audit']))throw fail();
 const deltas=new Map(),add=(row,n)=>{if(!code(row)||!(n>0)||!Number.isFinite(n)||!Number.isFinite(row.punit)||row.punit<0)throw fail();const c=code(row),prior=deltas.get(c);if(prior&&prior.price!==row.punit)throw fail();deltas.set(c,{quantity:(prior?.quantity||0)+n,price:row.punit,description:row.desc||code(row)});};
 const documentary=row=>row.adicionalOT===true&&row.origen==='adicional_ot'&&row.destinoVenta==='original'&&row.ventaDestinoFbKey===plan.sale.split('/').at(-1)&&row.ventaDestinoId===String(before.sale.id||before.sale.numero||'')&&row.vendida===row.qty&&row.cantidad===row.qty&&row.custodiaActiva===false&&row.custodiaClasificada===false&&row.entregada===0&&row.instalada===0&&Number.isFinite(row.qty)&&row.qty>0&&row.sub===amount(row.qty,row.punit);
 if(!old.every((row,i)=>equal(row,next[i])))throw fail();
 const zeros=['devueltaPendiente','devuelta','enTecnico','danada','faltante'];
 const fields=new Set(['cod','desc','productoKey','vendida','qty','cantidad','instalada','entregada','custodiaActiva','custodiaClasificada','punit','sub','adicionalOT','origen','destinoVenta','ventaDestinoFbKey','ventaDestinoId','agregadoEn','agregadoPor',...zeros]);
 for(const row of next.slice(old.length)){if(!row||Object.keys(row).some(k=>!fields.has(k))||!key(row.productoKey)||zeros.some(k=>row[k]!==0)||!documentary(row)||typeof row.agregadoEn!=='string'||typeof row.agregadoPor!=='string')throw fail();add(row,row.qty);}
 const expected=new Map();
 for(const [c,delta]of deltas){const base=next.filter(r=>code(r)===c).reduce((n,r)=>n+qty(r)-(r.adicionalOT&&r.custodiaActiva?Number(r.devuelta||0):0),0),included=oldItems.filter(r=>code(r)===c).reduce((n,r)=>n+qty(r),0),missing=Math.max(0,base-included);if(missing!==delta.quantity)throw fail();expected.set(c,{...delta,quantity:missing});}
 const seen=new Set();
 const itemFields=new Set(['cod','desc','qty','punit','disc','sub','adicionalOT','origenOTKey','imagenUrl','productoFbKey','esManoDeObra',...require('./sale-cost-correction').costFields,'comisionCostoHistoricoPendiente','costoCapturadoEn','costoOrigen','costoVersion','costoStockReferencia']);
 for(const row of items.slice(oldItems.length)){
  if(Object.keys(row).some(k=>!itemFields.has(k)))throw fail();
  if(Object.hasOwn(row,'esManoDeObra')&&typeof row.esManoDeObra!=='boolean')throw fail();
  const Costs=require('./sale-cost-correction'),unit=Costs.unit(row),totalCosts=new Set(['costoTotalCompra','costoTotal','costo']);
  if(!Number.isFinite(unit)||unit<0||Costs.costFields.some(k=>Object.hasOwn(row,k)&&(!['number','string'].includes(typeof row[k])||String(row[k]).trim()===''||!Number.isFinite(Number(row[k]))||Number(row[k])<0||Number(row[k])!==(totalCosts.has(k)?amount(row.qty,unit):unit))))throw fail();
  const c=code(row),d=expected.get(c);if(!d||seen.has(c)||row.qty!==d.quantity||row.punit!==d.price||row.sub!==amount(row.qty,row.punit)||(row.disc??0)!==0||row.adicionalOT!==true||row.origenOTKey!==plan.ot.split('/').at(-1)||row.desc!==d.description)throw fail();
  // New sales rows may contain captured costs; never physical stock movements.
  if(Object.keys(row).some(k=>/^(?:entreg|instal|devuelt|custodia|stock|inventari|recib|enTecnico|danada|faltante)/i.test(k)))throw fail();seen.add(c);
 }
 if(seen.size!==expected.size)throw fail();
 validateEconomics(before.sale,{...before.sale,...Object.fromEntries(saleFields.map(f=>[f,patch[plan.sale+'/'+f]]))});
}
async function issue({actor,body,read,readAsUser}){
 const plan=describe(body),access=await authority(read,actor),before=await linked(read,readAsUser,actor,plan);
 if(digest(before.ot)!==body.expectedHashes[plan.ot]||digest(before.sale)!==body.expectedHashes[plan.sale])throw fail();validateDelta(plan,before,body.value);
 const proof=Object.freeze({});issued.set(proof,{plan,before,access,uid:actor.uid,bodyDigest:digest(body)});return {proof,role:access.role,permissionDigest:access.permissionDigest,permissionRevision:access.permissionRevision};
}
async function verify({proof,actor,body,scope,readAsUser}){
 const p=issued.get(proof);issued.delete(proof);if(!p||p.uid!==actor.uid||p.bodyDigest!==digest(body))throw fail();
 const read=path=>scope.get(path),access=await authority(read,actor),fresh=await linked(read,readAsUser,actor,p.plan);
 if(access.seal!==p.access.seal||digest(fresh.ot)!==digest(p.before.ot)||digest(fresh.sale)!==digest(p.before.sale)||digest(fresh.claim)!==digest(p.before.claim))throw fail();validateDelta(p.plan,fresh,body.value);
 scope.beforeCommit(async({readFresh,readFreshAsUser})=>{const a=await authority(readFresh,actor),b=await linked(readFresh,readFreshAsUser,actor,p.plan);if(a.seal!==access.seal||digest(b.ot)!==digest(fresh.ot)||digest(b.sale)!==digest(fresh.sale)||digest(b.claim)!==digest(fresh.claim))throw fail();});
 return {salePath:p.plan.sale,sale:fresh.sale,otPath:p.plan.ot,ot:fresh.ot};
}
module.exports={PURPOSE,describe,issue,verify,validateDelta};
