'use strict';
// Offline candidate. Trusted approvals only; no client permission on trees.
const V2=require('./purchase-approved-direct-rules.cjs'),Pause=require('./purchase-commercial-source-pause-rules.cjs'),P=require('./purchase-approved-v3-proof-rules.cjs'),Fence=require('../../cotizador/labor-fence-policy');
const Model=require('../../js/core/operational-read-model'),Closed=require('./purchase-closed-shape-fields.cjs'),Groups=require('./purchase-closed-scalar-groups.cjs'),Material=require('../../cotizador/commercial-models/purchase-material-item-shape.v1.js'),Simulator=require('../../cotizador/commercial-models/purchase-simulator-dto.v1.js');
const SplitBarriers=require('./purchase-split-admission-barriers.cjs');
const Partitions=require('./purchase-finite-regex-partitions.cjs'),LegacyFields=require('./purchase-legacy-journal-rules-fields.cjs');
const ManualIdentityRequest=require('./purchase-manual-row-identity-request-rules.cjs');
const PendingProgressRead=require('./purchase-pending-progress-read-rules.cjs');
const EnCompraLegacy=require('./purchase-en-compra-legacy-invariant-rules.cjs');
const OrderLegacy=require('./purchase-order-legacy-admission-rules.cjs');
const ExteriorClosedLegacy=require('./purchase-exterior-closed-legacy-invariant-rules.cjs');
const ExteriorClosedReceipt=require('./purchase-exterior-closed-receipt-rules.cjs');
const K='[-A-Za-z0-9_]{1,160}',I='(0|[1-9][0-9]{0,3})',at=n=>'newData'+'.parent()'.repeat(n),and=a=>'('+a.join(' && ')+')',eq=(a,b)=>a+'.val() === '+b+'.val()';
const META=['_svReadRevision','_svReadOperation','_svPurchaseOperation'];
const ORDER_HEAD=['numero','origen','listaMaterialesId','listaOrigenId','ventaId','ventaFbKey','cliente','compraVentaReferencia','proveedor','proveedorKey','proveedorFinalResumen','fecha','estado','total','monto','moneda','ts','usuario','recibidoEn','actualizadoEn','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','generacionPendiente','cancelacionPendiente','conciliadoEn','conciliadoPor','anulada','creadoPorUid','descripcion','actualizadoPor',...META];
const ORDER_ITEM=['productoKey','codigo','descripcion','unidad','cantidadOrdenada','cantidadRecibida','cantidadCostoReal','costoRealAcumulado','ultimoCostoReal','proveedorFinal','proveedorFinalKey','costoUnitarioReal','costoUnitario','costoUnitarioPresupuestado','precioOrigenUSD','destino','sourceLine','sourceSaleQty','sourceOriginalUnit','subtotal'];
const LIST_HEAD=['nombre','nombreLista','numero','origen','cliente','estado','desagrupada','ventaId','ventaFbKey','fecha','ts','usuario','ordenadaEn','recibidaEn','cerradaEn','cerradaPor','actualizadoEn','actualizadoPor','aplicacionExteriorId','exteriorCanceladoEn','cancelacionExteriorAplicada','stockExistenteReservado',...META];
const LIST_ITEM=['codigo','productoKey','linea','descripcion','esManoDeObra','cantidadNecesaria','cantidadComprar','cantidadPendiente','incluir','usarExistente','proveedor','proveedorKey','proveedorUrl','costoUnitario'];
const INVENTORY=['codigo','descripcion','unidad','general','reservado','enCompra','consumido','stockFlowRevision',...META];
const STOCK_REFERENCE=['unit','order','number','stamp','receipt','basis'];
const PLANNED_ORDER_HEAD=['fbKey','generacionPendiente','numero','origen','listaMaterialesId','listaOrigenId','ventaId','ventaFbKey','cliente','compraVentaReferencia','proveedor','proveedorKey','fecha','estado','total','monto','moneda','ts','usuario'];
const PLANNED_ORDER_ITEM=['productoKey','codigo','descripcion','unidad','cantidadOrdenada','cantidadRecibida','costoUnitario','costoUnitarioPresupuestado','precioOrigenUSD','destino','sourceLine','sourceSaleQty','sourceOriginalUnit','subtotal'];
const TYPE_RULES=Object.freeze({
 'inventario_operativo/stockFlowRevision':'data.isNumber() && data.val() >= 0 && data.val() % 1 === 0 && data.val() < 9007199254740991 && newData.isNumber() && newData.val() === data.val() + 1',
 'ordenes/conciliadoEn':'newData.isNumber() && newData.val() > 0 && newData.val() % 1 === 0',
 'ordenes/conciliadoPor':'newData.isString() && newData.val() === auth.uid',
 'ordenes/anulada':'newData.isBoolean() && newData.val() === true',
 'ordenes/creadoPorUid':'newData.isString() && newData.val() === auth.uid',
 'ordenes/descripcion':'newData.isString() && newData.val().length <= 160',
 'ordenes/actualizadoPor':'newData.isString() && newData.val().length <= 200',
 'listas_materiales/actualizadoEn':'newData.isNumber() && newData.val() > 0 && newData.val() % 1 === 0',
 'listas_materiales/actualizadoPor':'newData.isString() && newData.val() === auth.uid',
 'listas_materiales/desagrupada':'newData.isBoolean() && newData.val() === true',
 'listas_materiales/compraConfirmacion/estado':"newData.isString() && newData.val() === 'completa'",
 'listas_materiales/compraConfirmacion/fecha':'newData.isNumber() && newData.val() > 0 && newData.val() % 1 === 0',
 'inventario_operativo/asignaciones/$sale/origen':"newData.isString() && newData.val() === 'stock_general'",
 'ordenes/proveedoresFinales/$index':'newData.isString() && newData.val().matches(/^'+K+'$/)',
 'inventario_operativo/costoReferenciaStock/unit':'newData.isNumber() && newData.val() >= 0',
 'inventario_operativo/costoReferenciaStock/order':'newData.isString() && newData.val().matches(/^'+K+'$/)',
 'inventario_operativo/costoReferenciaStock/number':'newData.isString() && newData.val().length <= 160',
 'inventario_operativo/costoReferenciaStock/stamp':'newData.isNumber() && newData.val() > 0 && newData.val() % 1 === 0',
 'inventario_operativo/costoReferenciaStock/receipt':'newData.isString() && newData.val().matches(/^'+K+'$/)',
 'inventario_operativo/costoReferenciaStock/basis':"newData.isString() && newData.val() === 'costo_final_con_gastos'"
});
const ASSIGN=['reservado','consumido','liberado','ventaId','origen'];
const AUDIT=['fecha','ts','usuario','accion','operacionCompra'];
const REQUEST_KINDS=['receipt','order-delete','order-status','order-cancel-received','order-reconcile','manual-order','edit-order','confirm','apply-costs','save-materials','cancel-preparation','discard-preparation','close-purchase','prepare-sale','joint-split','materialize-split','recover-journal','resolve'];
const specs=[];
const add=(domain,parts)=>specs.push({domain,parts});
for(const field of V2.HEAD)add('ventas',[field]);
for(const field of V2.ITEM)add('ventas',['items','$line',field]);
for(const field of V2.PREP)add('ventas',['items','$line','preparacionCompra',field]);
for(const field of V2.EXTERIOR)add('ventas',['items','$line','compraExteriorAplicada',field]);
add('ventas',['ordenesCompraIds','$index']);add('ventas',['recepcionesAplicadas','$operation']);
for(const field of ORDER_HEAD)add('ordenes',[field]);
for(const field of ORDER_ITEM)add('ordenes',['items','$line',field]);
// Manual row identity is verified by the trusted issuer. Moving a preserved
// row may overwrite its old position and delete the former scalar leaves.
// Model.excluded keeps imagenUrl out of summaries; proveedorUrl is retained.
for(const [field,max]of [['imagenUrl',4*1024*1024+64],['proveedorUrl',4096]])specs.push({domain:'ordenes',parts:['items','$line',field],closedTokens:['items',I,field],closedType:Closed.scalarType({type:'string',max}),closedShape:true});
add('ordenes',['proveedoresFinales','$index']);
for(const field of ['id','ts','usuario'])add('ordenes',['recepciones','$receipt',field]);
for(const field of ['index','cantidad','costoUnitarioReal','proveedor','proveedorKey'])add('ordenes',['recepciones','$receipt','items','$line',field]);
for(const field of LIST_HEAD)add('listas_materiales',[field]);
for(const field of LIST_ITEM)add('listas_materiales',['items','$line',field]);
add('listas_materiales',['ordenesIds','$index']);add('listas_materiales',['simuladorParaguay','exteriorAppliedAt']);
for(const field of ['estado','fecha'])add('listas_materiales',['compraConfirmacion',field]);
for(const field of PLANNED_ORDER_HEAD)add('listas_materiales',['compraConfirmacion','ordenes','$index',field]);
for(const field of PLANNED_ORDER_ITEM)add('listas_materiales',['compraConfirmacion','ordenes','$index','items','$line',field]);
specs.push({domain:'listas_materiales',parts:['compraConfirmacion','ordenes','$index','items','$line','proveedorUrl'],closedTokens:['compraConfirmacion','ordenes',I,'items',I,'proveedorUrl'],closedType:Closed.scalarType({type:'string',max:4096}),closedShape:true});
for(const field of INVENTORY)add('inventario_operativo',[field]);
for(const field of STOCK_REFERENCE)add('inventario_operativo',['costoReferenciaStock',field]);
for(const field of ASSIGN)add('inventario_operativo',['asignaciones','$sale',field]);
add('inventario_operativo',['operaciones','$operation']);
for(const domain of ['ventas','ordenes','listas_materiales'])for(const field of AUDIT)add(domain,['audit','$entry',field]);
// Cancellation records the actual local quote for each replaced sale line.
// These are six scalar leaves, not authority on an audit entry or products tree.
for(const field of Closed.collect({type:'object',fields:{codigo:{type:'code',max:256},linea:{type:'integer',min:0,max:9999},proveedor:{type:'string',max:200},proveedorKey:{type:'key',max:160},costoUnitario:{type:'number',min:0},cotizacionFuente:{type:'pattern-string',pattern:'^[a-f0-9]{64}$'}}},['audit','$entry','productos','$line']))specs.push({domain:'ventas',parts:field.parts,closedType:field.type,closedTokens:field.tokens.map((token,index)=>field.parts[index]==='$entry'?K:token),closedShape:true});
const shapeFields=[...Closed.collect({type:'object',fields:Material.fields},['items','$line']),...Closed.collect(Simulator.shape,['simuladorParaguay']),...Closed.collect(Simulator.shape,['preparacionExteriorEliminada','simulador']).map(field=>field.parts.at(-1)==='version'&&field.parts.length===3?{...field,type:'(newData.val() === 5 || newData.val() === 6)'}:field),...Closed.collect({type:'object',fields:{fecha:{type:'stamp'},usuario:{type:'string',max:200}}},['preparacionExteriorEliminada']),...Closed.collect({type:'object',fields:{shippingUSD:{type:'union',options:[{type:'numeric',min:0},{type:'enum',values:['']}]}}},['preparacionExteriorEliminada','simulador','parameters'])];
const splitIndex={type:'enum',values:Array.from({length:20},(_,i)=>String(i))},splitOperation={type:'pattern-string',pattern:'^[A-Za-z0-9_-]{8,120}$'},splitRevision={type:'integer',minimum:2},splitKey={type:'key',max:120};
shapeFields.push(...Closed.collect({type:'object',fields:{schema:{type:'enum',values:[1]},kind:{type:'enum',values:['sale','stock']},jointKey:splitKey,operationId:splitOperation,revision:splitRevision,sourceIndex:splitIndex}},['splitBase']),...Closed.collect({type:'object',fields:{schema:{type:'enum',values:[1]},operationId:splitOperation,revision:splitRevision,stockKey:splitKey}},['splitManifest']),{parts:['splitManifest','children','$splitChild'],tokens:['splitManifest','children',K],type:Closed.scalarType(splitIndex)});
const normalized=parts=>parts.map(p=>p.startsWith('$')?'$':p).join('/');
for(const field of shapeFields){const old=specs.find(s=>s.domain==='listas_materiales'&&normalized(s.parts)===normalized(field.parts));if(old){old.closedType=field.type;old.closedTokens=field.tokens;}else specs.push({domain:'listas_materiales',parts:field.parts,closedType:field.type,closedTokens:field.tokens,closedShape:true});}
for(const row of LegacyFields.fields())if(!specs.some(s=>s.domain===row.domain&&normalized(s.parts)===normalized(row.parts)&&!s.mode))specs.push(row);
for(const field of Closed.collect({type:'object',fields:{fecha:{type:'pattern-string',pattern:'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'},items:{type:'array',index:'$line',items:{type:'object',fields:{codigo:{type:'string',max:4096},costoUnitarioPresupuestado:{type:'number',min:0}}}}}},['recepciones','$receipt']))specs.push({domain:'ordenes',parts:field.parts,closedTokens:field.tokens,closedType:field.parts.at(-1)==='codigo'?'('+field.type+' && newData.val().length > 0)':field.type,closedShape:true});
specs.push({domain:'inventario_operativo',parts:['actualizadoEn'],closedTokens:['actualizadoEn'],closedType:Closed.scalarType({type:'integer',min:1}),closedShape:true});
// Model serializes pending receipt visibility as a summary boolean. No scalar
// grant is added for the original journal object.
specs.push({domain:'ordenes',parts:['recepcionPendiente'],closedTokens:['recepcionPendiente'],closedType:'false',closedShape:true,mode:'delete',summaryOnly:true,oldGuard:'data.val() === true'});
// The list summary stores a boolean, never the original journal object.
specs.push({domain:'listas_materiales',parts:['aplicacionExteriorPendiente'],closedTokens:['aplicacionExteriorPendiente'],closedType:'false',closedShape:true,mode:'delete',summaryOnly:true,oldGuard:'data.val() === true'});
// Splitting/cancelling removes an existing technical link; this lane does not
// create or replace a joint pointer. Its summary follows Model.fields.
specs.push({domain:'listas_materiales',parts:['compraConjuntaId'],closedTokens:['compraConjuntaId'],closedType:'false',closedShape:true,mode:'delete',oldGuard:Groups.technicalPointerOldGuard});
const profile="root.child('sv_chat_roles').child(auth.uid)",permission="root.child('sv_permisos/admin')",reset="root.child('sv_access_resets').child(auth.uid)";
const identity=and(["auth != null","auth.token.svLaborService !== true",profile+".child('activo').val() === true",profile+".child('rol').val() === 'admin'",permission+".child('indiceVersion').val() === 2",...['balancecompra','ordenes','detalle'].map(f=>permission+".child('indiceModulos/"+f+"').val() === true"),permission+".child('acciones/ventas/corregirCosto').val() !== false","auth.token.svPasswordChangeRequired !== true",reset+".child('required').val() !== true",'(!'+reset+".child('version').exists() || auth.token.svAccessVersion === "+reset+".child('version').val())"]);
const manualPermission="root.child('sv_permisos/administrativo')";
const manualIdentity=and(["auth != null","auth.token.svLaborService !== true",profile+".child('activo').val() === true",profile+".child('rol').val() === 'administrativo'",manualPermission+".child('indiceVersion').val() === 2",manualPermission+".child('indiceModulos/ordenes').val() === true",manualPermission+".child('acciones/ordenes/editar').val() === true","auth.token.svPasswordChangeRequired !== true",reset+".child('required').val() !== true",'(!'+reset+".child('version').exists() || auth.token.svAccessVersion === "+reset+".child('version').val())"]);
const commercialIdentity='(('+identity+') || ('+manualIdentity+'))';
const currentPermission="root.child('sv_permisos').child("+profile+".child('rol').val())";
function manualRequest(node){const original="root.child('sv_purchase_requests').child("+node+".child('input/targetOperationId').val())";return '('+node+".child('kind').val() === 'manual-order' || ("+node+".child('kind').val() === 'resolve' && "+original+".child('kind').val() === 'manual-order' && "+original+".child('role').val() === 'administrativo' && "+original+".child('actorUid').val() === auth.uid))";}
function groupedPattern(paths){
 const root={children:new Map(),terminal:false};
 for(const path of paths){let node=root;for(const token of path){if(!node.children.has(token))node.children.set(token,{children:new Map(),terminal:false});node=node.children.get(token);}node.terminal=true;}
 function emit(node){if(node.terminal&&node.children.size)throw Error('Las hojas aprobadas no pueden incluir también su padre.');const branches=[...node.children].map(([token,child])=>token+(child.children.size?'\\/'+emit(child):''));return branches.length===1?branches[0]:'('+branches.join('|')+')';}
 return '^'+emit(root)+'$';
}
const tokens=(s,summary=false)=>['sisventas',...(summary?['compras_resumen']:[]),s.domain,K,...(s.closedTokens||s.parts.map(p=>p.startsWith('$')?(p==='$line'||p==='$index'||p==='$receipt'?I:K):p))];
const summarized=s=>s.domain!=='ventas'&&[Model.revision,Model.operation,...(Model.fields[s.domain]||[]),...(s.domain==='inventario_operativo'?['stockFlowRevision']:[])].includes(s.parts[0])&&!(s.parts.length>1&&Model.booleanOnly.includes(s.parts[0]))&&!(s.domain==='listas_materiales'&&s.parts[0]==='compraConfirmacion'&&s.parts.length>1&&!['estado','fecha'].includes(s.parts[1]))&&!s.parts.some(p=>Model.excluded.includes(p));
const targetPattern=groupedPattern(specs.flatMap(s=>[...(!s.summaryOnly?[tokens(s)]:[]),...(summarized(s)?[tokens(s,true)]:[])]));
// RTDB bounds determinization for each regex. Partition the exact same finite
// language; do not weaken a segment or substitute an open path wildcard.
const targetGroups=new Map();for(const spec of specs)for(const summary of [...(!spec.summaryOnly?[false]:[]),...(summarized(spec)?[true]:[])]){const key=[summary,spec.domain,spec.parts.length===1?'$headers':spec.parts[0]].join('/');if(!targetGroups.has(key))targetGroups.set(key,[]);targetGroups.get(key).push(tokens(spec,summary));}
const finitePatterns=paths=>Partitions.partition(paths,groupedPattern);
const targetPatterns=Object.freeze([...targetGroups.values()].flatMap(finitePatterns));
const conditionExtras='(sv_sale_delete_relations\\/v1\\/(records\\/[a-f0-9]{64}\\/sourceHash|coverage\\/revision)|sisventas\\/(proveedores|productos)\\/'+K+'\\/(activo|nombre|codigo|esManoDeObra|esManoObra|categoria|catId|tipoProducto|descripcion))';
const pathMatches=node=>'('+targetPatterns.map(pattern=>node+'.val().matches(/'+pattern+'/)').join(' || ')+')';
const pathRule=node=>node+'.isString() && '+pathMatches(node);
const absenceConditions='^sisventas\\/inventario_operativo\\/'+K+'\\/(rendicionesOT|asignaciones\\/'+K+'|operaciones\\/existente_plan_'+K+')$';
const quoteConditions='^sisventas\\/config\\/(tipoCambio\\/(oficial|blue|mep|dolarConversion)|preferencias\\/margenProductoDefault)$';
// Read-only scalar CAS inputs emitted by SalePreparationInput and Cancel.plan.
// These patterns never participate in a source write grant.
const catalogProductFields=['activo','fbKey','id','nombre','descripcion','codigo','cod','esManoDeObra','esManoObra','categoria','catId','tipoProducto','unidad','metrosPorPresentacion','cantidadPorPresentacion','contenidoPresentacion','eliminado','estado','codWeb','urlProveedor','url','proveedor','nom_prov','precioArsPublicado','precioGremio','compraARS','compra','monedaOriginal','precioOriginal','moneda','precioUsd','precioUSD','usd','dolarUsado','iva','fechaActualizacionPrecio','precioActualizadoEn','actualizadoEn','sku'];
const catalogLinkFields=['proveedorKey','proveedorFbKey','nombre','proveedor','costoRealArs','precioArsPublicado','precio','sinIva','disponibilidadProveedor','disponibilidad','estadoStock','disponibilidadProveedorTexto','disponibilidadTexto','url','codigoProveedor','codigoProductoProveedor','skuProveedor','codigo','sku','actualizado','pais','monedaPublicada','monedaPrecio','monedaOriginal','precioOriginal','dolarUsado'];
const catalogMasterFields=['activo','nombre','id','fbKey','key','pais','monedaPrecios','url'];
const catalogConditions=groupedPattern([['sisventas','productos',K,'('+catalogProductFields.join('|')+')'],['sisventas','productos',K,'proveedores','(0|[1-9]|[12][0-9])','('+catalogLinkFields.join('|')+')'],['sisventas','proveedores',K,'('+catalogMasterFields.join('|')+')']]);
const conditionRule=node=>node+'.isString() && ('+pathMatches(node)+' || '+node+'.val().matches(/^sv_purchase_exterior_draft_counters\\/'+K+'\\/(revision|operationId)$/) || '+node+'.val().matches(/^'+conditionExtras+'$/) || '+node+'.val().matches(/'+quoteConditions+'/) || '+node+'.val().matches(/'+catalogConditions+'/) || ('+node+".parent().child('present').val() === false && ("+node+'.val().matches(/^sv_purchase_exterior_drafts\\/'+K+'$/) || '+node+'.val().matches(/'+absenceConditions+'/))))';
function build(input){
 const approval=op=>"root.child('sv_purchase_approvals').child("+op+')';
 const out=Pause.protectLegacy(SplitBarriers.protectLegacy(OrderLegacy.protectLegacy(EnCompraLegacy.protectLegacy(ExteriorClosedLegacy.protectLegacy(V2.metadataBase(input)))),{recordException:approvedRecord})),r=out.rules;
 // Complete receipts query sibling orders by this exact foreign key. An index
 // supports the trusted bounded query; it grants neither reads nor writes.
 const orderIndexes=r.sisventas.ordenes['.indexOn'];
 r.sisventas.ordenes['.indexOn']=[...new Set([...(Array.isArray(orderIndexes)?orderIndexes:typeof orderIndexes==='string'?[orderIndexes]:[]),'listaMaterialesId','numero'])];
 function authority(op){const a=approval(op),request="root.child('sv_purchase_requests').child("+op+')';return and([commercialIdentity,'('+profile+".child('rol').val() === 'admin' || ("+request+".child('kind').val() === 'manual-order' && "+request+".child('actorUid').val() === auth.uid && "+a+".child('purpose').val() === 'purchase-order'))",'('+Fence.permissionsIdle+')',"root.child('sv_purchase_protocol/config/schema').val() === 1","root.child('sv_purchase_protocol/config/ready').val() === true","root.child('sv_purchase_protocol/config/approvalSchema').val() === 2",a+".child('schema').val() === 2",a+".child('operationId').val() === "+op,a+".child('actorUid').val() === auth.uid",a+".child('role').val() === "+profile+".child('rol').val()",a+".child('purpose').val().matches(/^purchase-(costs|receipt|order|delete|sale-link)$/)",eq(a+".child('permissionRevision')",currentPermission+".child('indiceRevision')"),'(!'+reset+".child('version').exists() ? !"+a+".child('accessVersion').exists() : "+eq(a+".child('accessVersion')",reset+".child('version')")+')',a+".child('createdAt').isNumber()",a+".child('createdAt').val() <= now",a+".child('expiresAt').isNumber()",a+".child('expiresAt').val() > now",a+".child('expiresAt').val() <= "+a+".child('createdAt').val() + 60000",a+".child('targets/0').exists()",'!'+a+".child('targets/4096').exists()",a+".child('records/0').exists()",'!'+a+".child('records/64').exists()",'!'+a+".child('preconditions/4096').exists()","root.child('sv_sale_delete_relations/config/schema').val() === 2","root.child('sv_sale_delete_relations/config/writerSchema').val() === 1",...['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'].map(p=>"root.child('"+p+"/ready').val() === true")]);}
 function envelope(post,op){const receipt=post+".child('sv_purchase_receipts').child("+op+')',intent=post+".child('sv_purchase_changes').child("+op+')';return and([authority(op),"!root.child('sv_purchase_receipts').child("+op+').exists()',"!root.child('sv_purchase_changes').child("+op+').exists()',"!root.child('sv_purchase_pending').exists()","!root.child('sv_purchase_commercial_active').exists()",op+".matches(/^[A-Za-z0-9_-]{8,160}$/)",receipt+".child('schema').val() === 1",receipt+".child('operationId').val() === "+op,receipt+".child('approvalId').val() === "+op,receipt+".child('actorUid').val() === auth.uid",receipt+".child('committed').val() === true",intent+".child('schema').val() === 3",intent+".child('kind').val() === 'commercial-commit'",intent+".child('operationId').val() === "+op,intent+".child('actorUid').val() === auth.uid",intent+".child('at').val() === now",post+".child('sv_purchase_pending').child("+op+').val() === true',post+".child('sv_purchase_head').val() === "+op,post+".child('sv_purchase_commercial_active').val() === "+op,...['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'].map(p=>post+".child('"+p+"/ready').val() === false")]);}
 function approvedLeafBody(parts){const post=at(parts.length),op=post+".child('sv_purchase_commercial_active').val()",a=approval(op),path=parts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),lookup=a+".child('targetsByPath').child("+path+')',slot=lookup+".child('slot')",target=a+".child('targets').child("+slot+'.val())',domainOffset=parts[1]==='compras_resumen'?1:0,sourceParts=domainOffset?[parts[0],...parts.slice(2,4)]:parts.slice(0,3),sourcePath=sourceParts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),recordSlot=a+".child('recordsByPath').child("+sourcePath+").child('slot')",receipt=post+".child('sv_purchase_receipts').child("+op+')';
  // A NEW positive receipt must pass its own write gate (authority/envelope),
  // and every NEW target proof validates the scalar at its exact physical path.
  // Keep fresh-receipt, path/slot and record-proof bindings here; never rely on
  // a receipt retained from a previous operation or a negative resolution.
  return and(["!root.child('sv_purchase_receipts').child("+op+').exists()',receipt+".child('committed').val() === true",slot+'.isString()',target+".child('path').val() === "+path,receipt+".child('proofs/targets').child("+slot+'.val()).val() === true',receipt+".child('proofs/records').child("+recordSlot+'.val()).val() === true']);
 }
 const approvedLeaf=Groups.withScalarSafety(approvedLeafBody);
 function approvedRecord(parts){const post=at(parts.length),op=post+".child('sv_purchase_commercial_active').val()",a=approval(op),receipt=post+".child('sv_purchase_receipts').child("+op+')',sourceParts=parts[1]==='compras_resumen'?[parts[0],...parts.slice(2,4)]:parts.slice(0,3),source=sourceParts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),slot=a+".child('recordsByPath').child("+source+").child('slot')";return and(["auth != null","!root.child('sv_purchase_receipts').child("+op+').exists()',a+".child('schema').val() === 2",receipt+".child('committed').val() === true",receipt+".child('operationId').val() === "+op,receipt+".child('actorUid').val() === auth.uid",receipt+".child('proofs/records').child("+slot+'.val()).val() === true',post+'.child('+source+").child('_svReadOperation').val() === "+op]);}
 function grant(parts,type){let node=r;const actual=[];for(const p of parts){const name=p.startsWith('$')?(Object.keys(node).find(k=>k.startsWith('$'))||p):p;
  // A new literal source field shadows the previous $other validator. Preserve
  // that validator so the existing joint parent grant cannot rewrite history.
  if(!Object.hasOwn(node,name)&&!p.startsWith('$')&&actual.length===3&&actual[1]!=='compras_resumen'){
   const wildcard=Object.keys(node).find(k=>k.startsWith('$')),fallback=wildcard&&node[wildcard]['.validate'];
   if(fallback!==undefined){if(typeof fallback==='string'&&fallback.includes(wildcard))throw Error('El validador comodín requiere revisión antes de materializar un campo.');node[name]={'.validate':parts.length>4?'('+fallback+') || '+approvedRecord([...actual,name]):fallback};}
  }
  node=node[name]??={};actual.push(name);
 }const gate=type?and([approvedLeaf(actual),'(!newData.exists() || ('+type+'))']):approvedLeaf(actual);node['.write']='('+(node['.write']??'false')+') || '+gate;if(Object.hasOwn(node,'.validate'))node['.validate']='('+node['.validate']+') || '+gate;}
 for(const s of specs.filter(s=>!s.closedShape)){const type=TYPE_RULES[s.domain+'/'+s.parts.join('/')]||s.closedType;grant(['sisventas',s.domain,'$source',...s.parts],type);if(summarized(s))grant(['sisventas','compras_resumen',s.domain,'$source',...s.parts],type);}
 const grouped=specs.filter(s=>s.closedShape).flatMap(s=>[...(!s.summaryOnly?[{parts:['sisventas',s.domain,'$source',...s.parts],tokens:tokens(s),type:s.closedType,mode:s.mode,oldGuard:s.oldGuard}]:[]),...(summarized(s)?[{parts:['sisventas','compras_resumen',s.domain,'$source',...s.parts],tokens:tokens(s,true),type:s.closedType,mode:s.mode,oldGuard:s.oldGuard}]:[])]);
 Groups.install({rules:r,fields:grouped,pattern:groupedPattern,patterns:finitePatterns,leafGate:approvedLeaf,containerGate:approvedRecord});
 // Child validators are skipped on deletion. Existing schema1 SDK lanes must
 // retain the entire audit at the surviving source record, including absence.
 const listRecord=r.sisventas.listas_materiales.$record,listPost=at(3),listIntent=listPost+".child('sv_purchase_changes').child(newData.child('_svReadOperation').val())",retainAudit=and(["auth != null","auth.token.svLaborService !== true","data.exists()",listIntent+".child('schema').val() === 1",listIntent+".child('actorUid').val() === auth.uid"]);
 listRecord['.validate']='('+listRecord['.validate']+') && (!'+retainAudit+" || newData.child('audit').exists() === data.child('audit').exists())";
 listRecord['.validate']='('+listRecord['.validate']+') && (!'+retainAudit+" || newData.child('preparacionExteriorEliminada').exists() === data.child('preparacionExteriorEliminada').exists())";
 // Only a validator exception, never a parent write grant. The old list-edit
 // freeze otherwise vetoes a new confirmation object despite approved leaves.
 // All writes below these containers still need individual approved leaf grants.
 for(const field of ['compraConfirmacion','items','simuladorParaguay','ordenesIds']){
  const container=r.sisventas.listas_materiales.$record[field],cp=at(4),cop=cp+".child('sv_purchase_commercial_active').val()",ca=approval(cop),cr=cp+".child('sv_purchase_receipts').child("+cop+')',recordSlot=ca+".child('recordsByPath/sisventas/listas_materiales').child($record).child('slot')",mirror=cp+".child('sisventas/compras_resumen/listas_materiales').child($record).child('"+field+"')";
  const scope=and(["auth != null","!root.child('sv_purchase_receipts').child("+cop+').exists()',ca+".child('schema').val() === 2",cr+".child('committed').val() === true",cr+".child('operationId').val() === "+cop,cr+".child('actorUid').val() === auth.uid",cr+".child('proofs/records').child("+recordSlot+'.val()).val() === true',cp+".child('sisventas/listas_materiales').child($record).child('_svReadOperation').val() === "+cop,'newData.hasChildren()',mirror+'.hasChildren()',...(field==='compraConfirmacion'?["newData.child('estado').val() === 'completa'"]:[])]);
  container['.validate']='('+container['.validate']+') || '+scope;
 }

 const post=at(2),a=approval('$op'),receipt=post+".child('sv_purchase_receipts').child($op)",complete=and([envelope(post,'$op'),P.endpoints({approval:a,receipt,group:'records',lastField:'lastRecordSlot',pattern:P.RECORD_SLOT}),P.endpoints({approval:a,receipt,group:'targets',lastField:'lastTargetSlot'}),P.endpoints({approval:a,receipt,group:'preconditions',lastField:'lastPreconditionSlot',optional:true})]);
 r.sv_purchase_receipts.$op['.write']=complete;
 const targetEntry=a+".child('targets').child($slot)",targetLookup=a+".child('targetsByPath').child("+targetEntry+".child('path').val())",targetMap=and([eq(targetLookup+".child('present')",targetEntry+".child('present')"),eq(targetLookup+".child('value')",targetEntry+".child('value')"),targetLookup+".child('slot').val() === $slot"]);
 r.sv_purchase_receipts.$op.proofs={records:{$slot:{'.validate':and([P.recordProof({post:at(5),approval:a,receipt:at(3),operationId:'$op'}),SplitBarriers.recordPolicy({path:a+".child('records').child($slot).child('path').val()",post:at(5),operationId:'$op'})])}},targets:{$slot:{'.validate':and([P.scalarProof({post:at(5),approval:a,receipt:at(3),group:'targets',pathRule}),targetMap])}},preconditions:{$slot:{'.validate':P.scalarProof({post:at(5),approval:a,receipt:at(3),group:'preconditions',pathRule:conditionRule})}},$other:{'.validate':false}};
 // A listener starts before the worker creates its result. Absence is readable
 // only through the caller's immutable request, never through a collection read.
 const ownRequest="root.child('sv_purchase_requests').child($op)",ownResultRead=and([commercialIdentity,'('+profile+".child('rol').val() === 'admin' || "+manualRequest(ownRequest)+')',"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","(data.exists() ? data.child('actorUid').val() === auth.uid : ("+ownRequest+".child('schema').val() === 1 && "+ownRequest+".child('operationId').val() === $op && "+ownRequest+".child('actorUid').val() === auth.uid))"]);
 r.sv_purchase_approvals.$op['.read']=ownResultRead;
 r.sv_purchase_receipts.$op['.read']=ownResultRead;
 const change=r.sv_purchase_changes.$op,isV3="newData.child('schema').val() === 3";
 change['.write']='('+change['.write']+') || '+envelope(post,'$op');change['.validate']='('+isV3+' ? ('+envelope(post,'$op')+" && newData.hasChildren(['schema','kind','operationId','actorUid','at','records']) && !newData.child('jointKey').exists()) : ("+change['.validate']+'))';
 change.schema['.validate']='('+change.schema['.validate']+') || newData.val() === 3';change.kind['.validate']='('+change.kind['.validate']+") || (newData.val() === 'commercial-commit' && newData.parent().child('schema').val() === 3)";
 const ref=change.records.$record,old=structuredClone(ref),fields=['kind','path','graphKey','beforeSourceHash','afterSourceHash','beforePresent','beforeRevision','afterRevision','previousSlot'],entry=a+".child('records').child($record)",isRecord="newData.parent().parent().child('schema').val() === 3";
 ref['.validate']='('+isRecord+' ? ('+entry+".exists() && !newData.child('sourceIndex').exists() && "+fields.map(f=>eq("newData.child('"+f+"')",entry+".child('"+f+"')")).join(' && ')+') : ('+old['.validate']+'))';
 for(const f of fields)ref[f]={'.validate':"(newData.parent().parent().parent().child('schema').val() === 3 ? "+eq('newData',entry+".child('"+f+"')")+' : ('+(old[f]?.['.validate']??'false')+'))'};
 const pending=r.sv_purchase_pending.$op;pending['.write']='('+pending['.write']+') || '+envelope(at(2),'$op');pending['.validate']='('+pending['.validate']+') || '+envelope(at(2),'$op');
 r.sv_purchase_head['.write']='('+r.sv_purchase_head['.write']+') || '+envelope(at(1),'newData.val()');r.sv_purchase_commercial_active['.write']=envelope(at(1),'newData.val()');
 for(const [node,depth]of [[r.sv_sale_delete_relations.config.ready,3],[r.sv_commercial_pages_config.ready,2],[r.sv_client_accounts_config.ready,2]])node['.write']='('+node['.write']+') || (newData.val() === false && '+envelope(at(depth),at(depth)+".child('sv_purchase_head').val()")+')';
 PendingProgressRead.install(r,identity);
 r.sv_purchase_pending.$op['.read']='('+r.sv_purchase_pending.$op['.read']+') || '+and([manualIdentity,ownRequest+".child('kind').val() === 'manual-order'",ownRequest+".child('actorUid').val() === auth.uid"]);
 r.sv_purchase_protocol.config['.read']='('+r.sv_purchase_protocol.config['.read']+') || '+manualIdentity;
 installRequests(r);
 return ExteriorClosedReceipt.protect(Pause.protect(out));
}
function installRequests(r){
 if(r.sv_purchase_requests)throw Error('Ya existe una admisión de solicitudes.');
 const op="newData.child('operationId')",requestAuthority=commercialIdentity,gate=and([requestAuthority,'('+profile+".child('rol').val() === 'admin' || "+manualRequest('newData')+')',"root.child('sv_purchase_protocol/config/schema').val() === 1","root.child('sv_purchase_protocol/config/approvalSchema').val() === 2",'!data.exists()','newData.exists()',op+'.val() === $op',"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","newData.child('actorUid').val() === auth.uid","newData.child('role').val() === "+profile+".child('rol').val()",eq("newData.child('permissionRevision')",currentPermission+".child('indiceRevision')"),'(!'+reset+".child('version').exists() ? !newData.child('accessVersion').exists() : "+eq("newData.child('accessVersion')",reset+".child('version')")+')']);
 const row={'.read':and([commercialIdentity,'('+profile+".child('rol').val() === 'admin' || !data.exists() || "+manualRequest('data')+')',"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","(!data.exists() || data.child('actorUid').val() === auth.uid)"]),'.write':gate,'.validate':"newData.hasChildren(['schema','operationId','actorUid','role','permissionRevision','kind','input'])",schema:{'.validate':'newData.val() === 1'},operationId:{'.validate':'newData.val() === $op'},actorUid:{'.validate':'newData.val() === auth.uid'},role:{'.validate':"newData.val() === 'admin' || newData.val() === 'administrativo'"},permissionRevision:{'.validate':'newData.isNumber() && newData.val() >= 0 && newData.val() % 1 === 0'},accessVersion:{'.validate':'newData.isNumber() && newData.val() >= 0 && newData.val() % 1 === 0'},kind:{'.validate':"newData.isString() && newData.val().matches(/^("+REQUEST_KINDS.join('|')+")$/)"},$other:{'.validate':false}};
 const input={'.validate':"newData.parent().child('kind').val() === 'resolve' ? newData.hasChild('targetOperationId') : newData.hasChild('expectedHash')",$other:{'.validate':false},expectedHash:{'.validate':"newData.parent().parent().child('kind').val() !== 'resolve' && newData.isString() && newData.val().matches(/^[a-f0-9]{64}$/)"},targetOperationId:{'.validate':"newData.parent().parent().child('kind').val() === 'resolve' && newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{8,160}$/)"}};
 const normal="newData.parent().parent().child('kind').val() !== 'resolve'";
 for(const f of ['orderKey','saleKey','listKey','providerKey'])input[f]={'.validate':normal+' && newData.isString() && newData.val().matches(/^'+K+'$/)'};
 input.sourceOperation={'.validate':"newData.parent().parent().child('kind').val() === 'materialize-split' && newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{8,120}$/)"};
 input.sourceRevision={'.validate':"newData.parent().parent().child('kind').val() === 'materialize-split' && newData.isNumber() && newData.val() >= 2 && newData.val() % 1 === 0"};
 input.target={'.validate':"newData.parent().parent().child('kind').val() === 'recover-journal' && (newData.val() === 'list' || newData.val() === 'order')"};
 input.key={'.validate':"newData.parent().parent().child('kind').val() === 'recover-journal' && newData.isString() && newData.val().matches(/^"+K+'$/)'};
 for(const f of ['number','date','status'])input[f]={'.validate':normal+' && newData.isString() && newData.val().length <= 160'};
 for(const [group,fields]of Object.entries({lines:['index','quantity','unitCost','providerKey'],changes:['index','unitCost','providerKey'],items:['productKey','quantity','unitCost'],decisions:['index','include','existing','providerKey','unitCost']})){
  const item={'.validate':"$index.matches(/^(0|[1-9][0-9]?)$/) && newData.hasChildren()",$other:{'.validate':false}};
  for(const f of fields)item[f]={'.validate':f==='include'?'newData.isBoolean()':['providerKey','productKey'].includes(f)?'newData.isString() && newData.val().length <= 160':'newData.isNumber() && newData.val() >= 0'+(f==='index'?' && newData.val() % 1 === 0':'')};
  if(group==='items')ManualIdentityRequest.install(item);
  input[group]={'.validate':normal+' && newData.hasChildren()',$index:item};
 }
 row.input=input;r.sv_purchase_requests={'.read':false,'.write':false,$op:row};
}
module.exports=Object.freeze({build,specs,identity,targetPattern,targetPatterns,conditionExtras,installRequests,TYPE_RULES});
