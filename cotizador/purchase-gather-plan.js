'use strict';
// Trusted purchase approval planner. No writes, reservations or conversion.
const F=require('./sale-financial-dependencies-model');
const Catalog=require('./purchase-catalog-policy');
const Material=require('./commercial-models/purchase-sale-material-item.v1');
const DTO=require('./commercial-models/purchase-simulator-dto.v1');
const DraftView=require('./purchase-gather-draft-view');
const SourceShape=require('./purchase-exterior-source-shape');
const Money=require('./commercial-models/commercial-money.v1');
const COST_VIEW=['qty','cantidad','cant','costoUnitarioAntesPreparacion','costoTotalCompra','costoTotal','costo','costoUnitarioCompra','costoUnitario','costoCompra','compra','precioCompra','precio_compra','costoUnitarioPresupuestado','costoVersion','comisionCostoHistoricoPendiente'];
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const copy=structuredClone,hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fail=(message='Una fuente o la preparación cambió. Volvé a revisar la selección.')=>Object.assign(Error(message),{code:'SV_PURCHASE_GATHER_REVIEW',statusCode:409});
const roots={sale:'sisventas/ventas/',budget:'sisventas/presupuestos/'};
const LIST='sisventas/listas_materiales/';
function input(body){
 if(plain(body))body={...body,preparationKey:body.preparationKey??null,expectedPreparationHash:body.expectedPreparationHash??null};
 if(!plain(body)||Object.keys(body).some(k=>!['preparationKey','expectedPreparationHash','sources'].includes(k))||!(body.preparationKey===null||key(body.preparationKey))||!(body.preparationKey===null?body.expectedPreparationHash===null:hash(body.expectedPreparationHash))||!Array.isArray(body.sources)||!body.sources.length||body.sources.length>20||Object.keys(body.sources).length!==body.sources.length)throw fail();
 const seen=new Set();for(const source of body.sources){if(!plain(source)||Object.keys(source).sort().join(',')!=='key,kind,sourceHash'||!Object.hasOwn(roots,source.kind)||!key(source.key)||!hash(source.sourceHash)||seen.has(source.kind+':'+source.key))throw fail();seen.add(source.kind+':'+source.key);}return body;
}
function editable(list){
 if(!plain(list)||!['venta','conjunta','stock_paraguay'].includes(list.origen)||!['preparacion','borrador'].includes(list.estado)||list.compraConjuntaId||list.splitBase||list.splitManifest||list.desagrupada||list.stockExistenteReservado||list.compraConfirmacion||list.exteriorCanceladoEn||list.preparacionExteriorEliminada||Object.keys(list.ordenesIds||{}).length||['recepcionPendiente','cancelacionPendiente','generacionPendiente','aplicacionExteriorPendiente','cancelacionExteriorPendiente','cancelacionExteriorBloqueo'].some(k=>list[k])||list.simuladorParaguay?.exteriorAppliedAt!=null)throw fail('La preparación ya no admite nuevos orígenes.');
 if(list.simuladorParaguay){if(list.simuladorParaguay.version!==6)throw fail('Abrí y guardá la preparación vigente antes de sumar orígenes.');DTO.validate({...list.simuladorParaguay,parameters:list.simuladorParaguay.parameters??{}});}
}
function productKey(row){const values=['productoKey','productoFbKey','productKey','productoId','pid','fbKeyProducto'].filter(k=>row[k]!=null&&row[k]!=='').map(k=>row[k]);if(!values.length||values.some(v=>!key(v)||v!==values[0]))throw fail('Un producto del presupuesto necesita una referencia técnica inequívoca.');return values[0];}
function quantity(row){const values=['qty','cantidad','cant'].filter(k=>row[k]!==undefined).map(k=>Number(row[k]));if(!values.length||values.some(v=>!Number.isFinite(v)||v<=0||v!==values[0]))throw fail('Una cantidad del presupuesto necesita revisión.');return values[0];}
function budgetReference(sale){const refs=['presupuestoFbKey','pptoFbKey'].map(name=>sale[name]).filter(v=>v!=null&&v!=='');if(refs.some(v=>!key(v))||new Set(refs).size>1)throw fail('La referencia técnica del presupuesto requiere revisión.');return refs[0]??null;}
function validBudget(budget){if(!plain(budget)||budget.eliminado||budget.anulado||budget.anulada||['anulado','anulada','cancelado','cancelada','rechazado','convertido'].includes(String(budget.estado||'').trim().toLowerCase())||['ventaId','ventaFbKey','ventaGeneradaId','ventaGeneradaFbKey'].some(k=>budget[k])||!Array.isArray(budget.items)||!budget.items.length||budget.items.length>200||Object.keys(budget.items).length!==budget.items.length)throw fail('El presupuesto ya no está disponible para anticipación.');}
function simulation(list){return copy(list.simuladorParaguay||{version:6,parameters:{},rows:[],extras:[],complete:false});}
function saleBasis(saleKey,sale,saved){
 const value=v=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v))&&Number(v)>=0;
 const revenue=value(saved.parameters?.revenue)?Number(saved.parameters.revenue):Number(sale.subtotal)>0?Number(sale.subtotal):Number.isFinite(Number(sale.total??sale.totalVenta))?Math.max(0,Number(sale.total??sale.totalVenta)-(sale.conIva===false?0:Number(sale.iva||0))):null;
 const image=SourceShape.image(roots.sale+saleKey,sale),baseline=value(saved.parameters?.baseline)?Number(saved.parameters.baseline):image?.canonicalCostMicro!=null?image.canonicalCostMicro/1e6:null;
 if(!value(revenue)||!value(baseline))throw fail('La venta requiere completar sus valores históricos antes de reunirla.');return{revenue,baseline};
}
async function plan({request,read,query,actor,stamp}){
 if(request?.schema!==1||request.kind!=='gather-sources'||!key(request.operationId)||!key(actor)||!Number.isSafeInteger(stamp)||stamp<=0||typeof read!=='function'||typeof query!=='function')throw fail();
 const body=input(request.input),snapshots=new Map(),records=new Map(),preconditions=[];
 async function get(path){if(!snapshots.has(path)){const value=await read(path);if(value===undefined)throw fail('No se pudo verificar una fuente.');snapshots.set(path,copy(value));}return copy(snapshots.get(path));}
 async function currentSimulator(listKey,list){const draftPath='sv_purchase_exterior_drafts/'+listKey,draftRevision=await get(draftPath+'/revision');let draft=null;if(draftRevision!==null){const names=['schema','flow','status','sourceReadRevision','simulator'],values=await Promise.all(names.map(name=>get(draftPath+'/'+name)));draft={revision:draftRevision,...Object.fromEntries(names.map((name,i)=>[name,values[i]]))};}if(draft!==null){if(draft.schema!==1||draft.flow!=='exterior-direct'||draft.status!=='draft'||!Number.isSafeInteger(draft.revision)||draft.revision<1||!Number.isSafeInteger(draft.sourceReadRevision)||draft.sourceReadRevision>(list._svReadRevision??0))throw fail('El borrador de compra cambió.');preconditions.push({path:'sv_purchase_exterior_drafts/'+listKey+'/revision',present:true,value:draft.revision});}else preconditions.push({path:'sv_purchase_exterior_drafts/'+listKey,present:false});const counter=await get('sv_purchase_exterior_draft_counters/'+listKey);if(counter!==null){if(!Number.isSafeInteger(counter.revision)||draft===null||counter.revision>=draft.revision)throw fail('La preparación fue descartada.');preconditions.push({path:'sv_purchase_exterior_draft_counters/'+listKey+'/revision',present:true,value:counter.revision});}else preconditions.push({path:'sv_purchase_exterior_draft_counters/'+listKey+'/revision',present:false});const result=DraftView.view({list:{...list,_svReadRevision:list._svReadRevision??0},draft});result.simulator.parameters=result.simulator.parameters??{};DTO.validate(result.simulator);return{...result,draft};}
 function record(path,before,after){if(records.has(path))throw fail();records.set(path,{path,before:copy(before),after:copy(after)});}
 const selected=[];for(const reference of body.sources){const path=roots[reference.kind]+reference.key,original=await get(path);if(!plain(original)||F.sourceDigest(original)!==reference.sourceHash)throw fail();selected.push({...reference,path,original});}
 const selectedSales=new Set(selected.filter(s=>s.kind==='sale').map(s=>s.key));
 for(const source of selected)if(source.kind==='budget'){validBudget(source.original);if(selectedSales.has(source.original.ventaFbKey)||selected.some(s=>s.kind==='sale'&&budgetReference(s.original)===source.key))throw fail('La venta y su presupuesto no pueden copiarse dos veces.');}
 let targetKey=body.preparationKey,before=targetKey?await get(LIST+targetKey):null;if(targetKey){if(F.sourceDigest(before)!==body.expectedPreparationHash)throw fail();editable(before);}
 const saleLists=[];
 for(const source of selected.filter(s=>s.kind==='sale')){
  const sale=source.original;budgetReference(sale);if(sale.eliminado||sale.anulado||sale.anulada||['instalado','con_garantia'].includes(String(sale.estadoInst||'').trim().toLowerCase()))throw fail();
  const listKey=sale.listaMaterialesId||'venta_'+source.key;if(!key(listKey))throw fail();const list=await get(LIST+listKey);editable(list);if(list.origen!=='venta'||list.ventaFbKey!==source.key||list.splitBase)throw fail('La venta necesita su preparación individual vigente.');saleLists.push({...source,listKey,list,view:await currentSimulator(listKey,list)});
 }
 if(!targetKey&&selected.length===1&&saleLists.length===1){for(const [path,value]of snapshots)if(F.sourceDigest(await read(path))!==F.sourceDigest(value))throw fail();return{reused:true,preparationKey:saleLists[0].listKey,preparationHash:F.sourceDigest(saleLists[0].list),records:[],preconditions:[],sourceSnapshots:[...snapshots].map(([path,value])=>({path,value}))};}
 if(!targetKey){targetKey=(saleLists.length?'CJ_':'ST_')+request.operationId;if(!key(targetKey)||await get(LIST+targetKey)!==null)throw fail();}
 let next=before?copy(before):{numero:targetKey,origen:saleLists.length?'conjunta':'stock_paraguay',cliente:saleLists.length?'Compra reunida':'Stock general',estado:'preparacion',items:[],ordenesIds:[],fecha:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires'}).format(stamp),ts:stamp,usuario:actor};
 const prior=next.gatherSources??[];if(!Array.isArray(prior)||prior.length>20||prior.some(s=>!plain(s)||!Object.hasOwn(roots,s.kind)||!key(s.key)||!hash(s.sourceHash)))throw fail();
 const knownBudgetKeys=new Set(prior.filter(s=>s.kind==='budget').map(s=>s.key)),knownSaleKeys=new Set([...prior.filter(s=>s.kind==='sale').map(s=>s.key),...(next.ventaFbKey?[next.ventaFbKey]:[]),...(next.sources||[]).map(s=>s.ventaFbKey)]);
 for(const source of selected.filter(s=>s.kind==='sale')){
  if(budgetReference(source.original)&&knownBudgetKeys.has(budgetReference(source.original)))throw fail('Ese presupuesto ya está copiado en la preparación.');
  for(const id of knownBudgetKeys){const budget=await get(roots.budget+id);if(!plain(budget))throw fail('No se pudo verificar el vínculo de un presupuesto ya incluido.');if([budget.ventaFbKey,budget.ventaGeneradaFbKey].includes(source.key))throw fail('La venta proviene de un presupuesto ya incluido.');}
 }
 for(const source of selected.filter(s=>s.kind==='budget'))for(const id of knownSaleKeys){if(!key(id))throw fail();const sale=await get(roots.sale+id);if(!plain(sale))throw fail();if(budgetReference(sale)===source.key||[source.original.ventaFbKey,source.original.ventaGeneradaFbKey].includes(id))throw fail('La venta de ese presupuesto ya está incluida.');}
 const identities=new Set(prior.map(s=>s.kind+':'+s.key));for(const source of selected){if(identities.has(source.kind+':'+source.key))throw fail('Ese origen ya está incluido en la preparación.');identities.add(source.kind+':'+source.key);}if(identities.size>20)throw fail('La preparación admite hasta veinte orígenes.');
 const parentView=before?await currentSimulator(targetKey,before):null;
 let sim=parentView?copy(parentView.simulator):simulation(next);sim.rows=sim.rows||[];sim.extras=sim.extras||[];next.items=next.items||[];
 // Keep the genuine original sale list as the self source. No sale alias rewrite.
 if(saleLists.length&&next.origen==='venta'){
  if(!key(next.ventaFbKey)||saleLists.some(s=>s.key===next.ventaFbKey))throw fail('La venta ya forma parte de esta preparación.');
  const parentSale=await get(roots.sale+next.ventaFbKey);if(!plain(parentSale))throw fail();
  next.sources=[{listId:targetKey,ventaFbKey:next.ventaFbKey,ventaId:next.ventaId||'',cliente:next.cliente||'',...saleBasis(next.ventaFbKey,parentSale,sim)}];
  sim.rows=sim.rows.map(row=>({...row,sourceListId:targetKey,sourceLine:row.sourceLine??String(row.key).split('|')[1]}));
  next.origen='conjunta';
 }
 if(saleLists.length){next.origen='conjunta';next.sources=next.sources||[];if(!Array.isArray(next.sources))throw fail();
  const oldBasis={revenue:sim.parameters?.revenue,baseline:sim.parameters?.baseline},oldSources=[...next.sources];let revenueAdded=0,baselineAdded=0;
  for(const source of saleLists){if(source.listKey===targetKey||next.sources.some(s=>s.ventaFbKey===source.key||s.listId===source.listKey))throw fail('La venta ya está reunida.');
   const list=source.list,saved=copy(source.view.simulator),lineLabel=String(list.ventaId||'');const sourceBasis=saleBasis(source.key,source.original,saved);revenueAdded=Money.sum([revenueAdded,sourceBasis.revenue]);baselineAdded=Money.sum([baselineAdded,sourceBasis.baseline]);next.sources.push({listId:source.listKey,ventaFbKey:source.key,ventaId:list.ventaId||'',cliente:list.cliente||'',...sourceBasis});
   const materialTarget=next.sources.some(s=>s.listId===targetKey)?(next.gatherMaterialItems=next.gatherMaterialItems||[]):next.items;materialTarget.push(...(list.items||[]).map(row=>{const value=copy(row);if(materialTarget===next.gatherMaterialItems&&!plain(value.origenVentaItem)&&Number.isSafeInteger(row.linea)&&plain(source.original.items?.[row.linea]))value.origenVentaItem=copy(source.original.items[row.linea]);if(materialTarget===next.gatherMaterialItems&&plain(value.origenVentaItem))value.origenVentaItem=Object.fromEntries(Object.entries(value.origenVentaItem).filter(([name])=>COST_VIEW.includes(name)));return{...value,linea:source.listKey+':'+row.linea,sourceListId:source.listKey,saleLabel:lineLabel};}));
   sim.rows.push(...(saved.rows||[]).map(row=>({...copy(row),key:[row.productKey||row.code,source.listKey+':'+(row.sourceLine??String(row.key).split('|')[1]),row.providerKey||row.provider].join('|'),sourceListId:source.listKey,saleLabel:lineLabel,sourceLine:row.sourceLine??String(row.key).split('|')[1]})));
   sim.extras.push(...copy(saved.extras||[]));record(LIST+source.listKey,list,{...copy(list),compraConjuntaId:targetKey});
  }if(next.sources.length>20)throw fail();const previousAmount=field=>oldBasis[field]!=null&&oldBasis[field]!==''&&Number.isFinite(Number(oldBasis[field]))?Number(oldBasis[field]):Money.sum(oldSources.map(s=>{if(!Number.isFinite(s[field]))throw fail();return s[field];}));sim.parameters={...sim.parameters,revenue:Money.sum([previousAmount('revenue'),revenueAdded]),baseline:Money.sum([previousAmount('baseline'),baselineAdded])};
 }
 if(selected.filter(s=>s.kind==='budget').reduce((n,s)=>n+s.original.items.length,0)>200)throw fail('La selección supera el límite de renglones.');
 const products=new Map(),providers=new Map();
 for(const source of selected.filter(s=>s.kind==='budget')){
  const lines=[];
  for(const [index,row]of source.original.items.entries()){
   if(!plain(row))throw fail();const qty=quantity(row);if(Catalog.isLabor(row)&&!['productoKey','productoFbKey','productKey','productoId','pid','fbKeyProducto'].some(k=>row[k]))continue;
   const id=productKey(row);if(!products.has(id)){if(products.size>=64)throw fail('La selección supera el límite de productos.');products.set(id,await get('sisventas/productos/'+id));}const product=products.get(id);
   if(!plain(product)||product.activo===false||product.activo===0||product.activo==='false'||['inactivo','eliminado'].includes(String(product.estado||'').trim().toLowerCase()))throw fail('Un producto del presupuesto ya no está activo.');if(Catalog.isLabor(product))continue;
   if(!Array.isArray(product.proveedores)||!product.proveedores.length||product.proveedores.length>30)throw fail('Falta cotizar un proveedor del presupuesto.');
   const masters=[],seen=new Set();for(const link of product.proveedores){if(!plain(link)||!key(link.proveedorKey)||seen.has(link.proveedorKey)||link.proveedorFbKey!=null&&link.proveedorFbKey!==link.proveedorKey)throw fail();seen.add(link.proveedorKey);if(!providers.has(link.proveedorKey)){if(providers.size>=64)throw fail('La selección supera el límite de proveedores.');providers.set(link.proveedorKey,await get('sisventas/proveedores/'+link.proveedorKey));}const master=providers.get(link.proveedorKey);if(!plain(master)||master.activo===false||typeof master.nombre!=='string'||!master.nombre.trim())throw fail();masters.push({...master,fbKey:link.proveedorKey});}
   if(new Set(masters.map(p=>p.nombre.trim().toLowerCase())).size!==masters.length)throw fail();
   const built=Material.build({item:row,index,product:{...product,fbKey:id},providers:masters,stamp,actor});const choice=built.proveedores.find(p=>p.proveedorKey===built.proveedorKey);
   if(!choice||choice.activo===false||!choice.disponible||!Number.isFinite(built.costoUnitario)||built.costoUnitario<=0||choice.exterior&&!(choice.usd>0))throw fail('Un producto del presupuesto necesita cotización válida.');
   const extraKey='budget_'+F.digest([source.key,index]).slice(0,40);if(sim.extras.some(r=>r.key===extraKey))throw fail();
   sim.extras.push({key:extraKey,productKey:id,code:built.codigo,description:built.descripcion,provider:built.proveedor,providerKey:built.proveedorKey,needed:qty,existing:0,qty,requestedQty:qty,include:true,method:choice.exterior?'exterior':'local',destination:'stock',usd:choice.exterior?choice.usd:0,unitCostARS:built.costoUnitario,localUnitARS:built.costoUnitario,reference:built.referenciaCompra,localReference:built.localReference});
   lines.push({sourceLine:index,extraKey,productKey:id,quantity:qty});
  }
  if(!lines.length)throw fail('El presupuesto no contiene productos comprables válidos.');source.lines=lines;
 }
 if(sim.extras.length>100||new Set(sim.extras.map(row=>row.key)).size!==sim.extras.length||sim.rows.length>200||next.items.length+(next.gatherMaterialItems||[]).length>200)throw fail('La preparación supera el límite de renglones.');
 sim.complete=false;delete sim.result;delete sim.chosen;delete sim.previewChoice;DTO.validate(sim);if(parentView?.draft){const revision=(before._svReadRevision??0)+1;if(!Number.isSafeInteger(revision))throw fail();const additions=copy(before.gatherAdditions||[]);if(additions.length>=20)throw fail();const pendingSimulator=copy(sim);delete pendingSimulator.importHistory;pendingSimulator.parameters=Object.fromEntries(['revenue','baseline'].filter(name=>sim.parameters?.[name]!==parentView.simulator.parameters?.[name]).map(name=>[name,sim.parameters[name]]));additions.push({revision,operationId:request.operationId,baseDraftRevision:parentView.draft.revision,simulator:pendingSimulator});next.gatherAdditions=additions;}else next.simuladorParaguay=sim;
 next.gatherSources=[...copy(prior),...selected.map(s=>({kind:s.kind,key:s.key,sourceHash:s.sourceHash,...(s.lines?{lines:s.lines}:{})}))];
 record(LIST+targetKey,before,next);
 // Issuer rechecks every captured original before minting the existing approval.
 // Budget snapshots are historical copies; there is no budget write or conversion.
 for(const [path,value]of snapshots)if(F.sourceDigest(await read(path))!==F.sourceDigest(value))throw fail();
 return{purpose:'purchase-order',preparationKey:targetKey,reused:false,records:[...records.values()],preconditions,sourceSnapshots:[...snapshots].map(([path,value])=>({path,value}))};
}
module.exports=Object.freeze({plan,input,editable,validBudget});
