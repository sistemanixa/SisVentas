'use strict';
// Offline candidate. Trusted approvals only; no client permission on trees.
const V2=require('./purchase-approved-direct-rules.cjs'),Pause=require('./purchase-commercial-source-pause-rules.cjs'),P=require('./purchase-approved-v3-proof-rules.cjs'),Fence=require('../../cotizador/labor-fence-policy');
const K='[-A-Za-z0-9_]{1,160}',I='(0|[1-9][0-9]{0,3})',at=n=>'newData'+'.parent()'.repeat(n),and=a=>'('+a.join(' && ')+')',eq=(a,b)=>a+'.val() === '+b+'.val()';
const META=['_svReadRevision','_svReadOperation','_svPurchaseOperation'];
const ORDER_HEAD=['numero','origen','listaMaterialesId','listaOrigenId','ventaId','ventaFbKey','cliente','compraVentaReferencia','proveedor','proveedorKey','proveedorFinalResumen','fecha','estado','total','monto','moneda','ts','usuario','recibidoEn','actualizadoEn','totalRealRecibido','totalPresupuestadoRecibido','diferenciaCompra','generacionPendiente','cancelacionPendiente','conciliadoEn','conciliadoPor','anulada','creadoPorUid','descripcion','actualizadoPor',...META];
const ORDER_ITEM=['productoKey','codigo','descripcion','unidad','cantidadOrdenada','cantidadRecibida','cantidadCostoReal','costoRealAcumulado','ultimoCostoReal','proveedorFinal','proveedorFinalKey','costoUnitarioReal','costoUnitario','costoUnitarioPresupuestado','precioOrigenUSD','destino','sourceLine','sourceSaleQty','sourceOriginalUnit','subtotal'];
const LIST_HEAD=['nombre','nombreLista','numero','origen','cliente','estado','ventaId','ventaFbKey','fecha','ts','usuario','ordenadaEn','recibidaEn','cerradaEn','cerradaPor','actualizadoEn','actualizadoPor','aplicacionExteriorId','exteriorCanceladoEn','cancelacionExteriorAplicada','stockExistenteReservado',...META];
const LIST_ITEM=['codigo','productoKey','linea','descripcion','esManoDeObra','cantidadNecesaria','cantidadComprar','cantidadPendiente','incluir','usarExistente','proveedor','proveedorKey','proveedorUrl','costoUnitario'];
const INVENTORY=['codigo','descripcion','unidad','general','reservado','enCompra','consumido',...META];
const STOCK_REFERENCE=['unit','order','number','stamp','receipt','basis'];
const PLANNED_ORDER_HEAD=['fbKey','generacionPendiente','numero','origen','listaMaterialesId','listaOrigenId','ventaId','ventaFbKey','cliente','compraVentaReferencia','proveedor','proveedorKey','fecha','estado','total','monto','moneda','ts','usuario'];
const PLANNED_ORDER_ITEM=['productoKey','codigo','descripcion','unidad','cantidadOrdenada','cantidadRecibida','costoUnitario','costoUnitarioPresupuestado','precioOrigenUSD','destino','sourceLine','sourceSaleQty','sourceOriginalUnit','subtotal'];
const TYPE_RULES=Object.freeze({
 'ordenes/conciliadoEn':'newData.isNumber() && newData.val() > 0 && newData.val() % 1 === 0',
 'ordenes/conciliadoPor':'newData.isString() && newData.val() === auth.uid',
 'ordenes/anulada':'newData.isBoolean() && newData.val() === true',
 'ordenes/creadoPorUid':'newData.isString() && newData.val() === auth.uid',
 'ordenes/descripcion':'newData.isString() && newData.val().length <= 160',
 'ordenes/actualizadoPor':'newData.isString() && newData.val().length <= 200',
 'listas_materiales/actualizadoEn':'newData.isNumber() && newData.val() > 0 && newData.val() % 1 === 0',
 'listas_materiales/actualizadoPor':'newData.isString() && newData.val() === auth.uid',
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
const REQUEST_KINDS=['receipt','order-delete','order-status','order-cancel-received','order-reconcile','manual-order','edit-order','confirm','apply-costs','save-materials','cancel-preparation','close-purchase','prepare-sale','resolve'];
const specs=[];
const add=(domain,parts)=>specs.push({domain,parts});
for(const field of V2.HEAD)add('ventas',[field]);
for(const field of V2.ITEM)add('ventas',['items','$line',field]);
for(const field of V2.PREP)add('ventas',['items','$line','preparacionCompra',field]);
for(const field of V2.EXTERIOR)add('ventas',['items','$line','compraExteriorAplicada',field]);
add('ventas',['ordenesCompraIds','$index']);add('ventas',['recepcionesAplicadas','$operation']);
for(const field of ORDER_HEAD)add('ordenes',[field]);
for(const field of ORDER_ITEM)add('ordenes',['items','$line',field]);
add('ordenes',['proveedoresFinales','$index']);
for(const field of ['id','ts','usuario'])add('ordenes',['recepciones','$receipt',field]);
for(const field of ['index','cantidad','costoUnitarioReal','proveedor','proveedorKey'])add('ordenes',['recepciones','$receipt','items','$line',field]);
for(const field of LIST_HEAD)add('listas_materiales',[field]);
for(const field of LIST_ITEM)add('listas_materiales',['items','$line',field]);
add('listas_materiales',['ordenesIds','$index']);add('listas_materiales',['simuladorParaguay','exteriorAppliedAt']);
for(const field of ['estado','fecha'])add('listas_materiales',['compraConfirmacion',field]);
for(const field of PLANNED_ORDER_HEAD)add('listas_materiales',['compraConfirmacion','ordenes','$index',field]);
for(const field of PLANNED_ORDER_ITEM)add('listas_materiales',['compraConfirmacion','ordenes','$index','items','$line',field]);
for(const field of INVENTORY)add('inventario_operativo',[field]);
for(const field of STOCK_REFERENCE)add('inventario_operativo',['costoReferenciaStock',field]);
for(const field of ASSIGN)add('inventario_operativo',['asignaciones','$sale',field]);
add('inventario_operativo',['operaciones','$operation']);
for(const domain of ['ventas','ordenes','listas_materiales'])for(const field of AUDIT)add(domain,['audit','$entry',field]);
const profile="root.child('sv_chat_roles').child(auth.uid)",permission="root.child('sv_permisos/admin')",reset="root.child('sv_access_resets').child(auth.uid)";
const identity=and(["auth != null","auth.token.svLaborService !== true",profile+".child('activo').val() === true",profile+".child('rol').val() === 'admin'",permission+".child('indiceVersion').val() === 2",...['balancecompra','ordenes','detalle'].map(f=>permission+".child('indiceModulos/"+f+"').val() === true"),permission+".child('acciones/ventas/corregirCosto').val() !== false","auth.token.svPasswordChangeRequired !== true",reset+".child('required').val() !== true",'(!'+reset+".child('version').exists() || auth.token.svAccessVersion === "+reset+".child('version').val())"]);
function groupedPattern(paths){
 const root={children:new Map(),terminal:false};
 for(const path of paths){let node=root;for(const token of path){if(!node.children.has(token))node.children.set(token,{children:new Map(),terminal:false});node=node.children.get(token);}node.terminal=true;}
 function emit(node){if(node.terminal&&node.children.size)throw Error('Las hojas aprobadas no pueden incluir también su padre.');const branches=[...node.children].map(([token,child])=>token+(child.children.size?'\\/'+emit(child):''));return branches.length===1?branches[0]:'('+branches.join('|')+')';}
 return '^'+emit(root)+'$';
}
const tokens=(s,summary=false)=>['sisventas',...(summary?['compras_resumen']:[]),s.domain,K,...s.parts.map(p=>p.startsWith('$')?(p==='$line'||p==='$index'||p==='$receipt'?I:K):p)];
const summarized=s=>s.domain!=='ventas'&&s.parts[0]!=='_svPurchaseOperation'&&!['audit','recepciones','asignaciones','operaciones'].includes(s.parts[0])&&!(s.domain==='ordenes'&&['conciliadoEn','conciliadoPor','anulada','creadoPorUid','descripcion','actualizadoPor'].includes(s.parts[0]))&&!(s.domain==='listas_materiales'&&['actualizadoEn','actualizadoPor'].includes(s.parts[0]));
const targetPattern=groupedPattern(specs.flatMap(s=>[tokens(s),...(summarized(s)?[tokens(s,true)]:[])]));
const conditionExtras='(sv_sale_delete_relations\\/v1\\/(records\\/[a-f0-9]{64}\\/sourceHash|coverage\\/revision)|sisventas\\/(proveedores|productos)\\/'+K+'\\/(activo|nombre|codigo|esManoDeObra|esManoObra|categoria|catId|tipoProducto|descripcion))';
const pathRule=node=>node+'.isString() && '+node+'.val().matches(/'+targetPattern+'/)';
const conditionRule=node=>node+'.isString() && ('+node+'.val().matches(/'+targetPattern+'/) || '+node+'.val().matches(/^'+conditionExtras+'$/))';
function build(input){
 const out=Pause.protectLegacy(V2.metadataBase(input)),r=out.rules;
 // Complete receipts query sibling orders by this exact foreign key. An index
 // supports the trusted bounded query; it grants neither reads nor writes.
 const orderIndexes=r.sisventas.ordenes['.indexOn'];
 r.sisventas.ordenes['.indexOn']=[...new Set([...(Array.isArray(orderIndexes)?orderIndexes:typeof orderIndexes==='string'?[orderIndexes]:[]),'listaMaterialesId','numero'])];
 const approval=op=>"root.child('sv_purchase_approvals').child("+op+')';
 function authority(op){const a=approval(op);return and([identity,'('+Fence.permissionsIdle+')',"root.child('sv_purchase_protocol/config/schema').val() === 1","root.child('sv_purchase_protocol/config/ready').val() === true","root.child('sv_purchase_protocol/config/approvalSchema').val() === 2",a+".child('schema').val() === 2",a+".child('operationId').val() === "+op,a+".child('actorUid').val() === auth.uid",a+".child('role').val() === 'admin'",a+".child('purpose').val().matches(/^purchase-(costs|receipt|order|delete|sale-link)$/)",eq(a+".child('permissionRevision')",permission+".child('indiceRevision')"),'(!'+reset+".child('version').exists() ? !"+a+".child('accessVersion').exists() : "+eq(a+".child('accessVersion')",reset+".child('version')")+')',a+".child('createdAt').isNumber()",a+".child('createdAt').val() <= now",a+".child('expiresAt').isNumber()",a+".child('expiresAt').val() > now",a+".child('expiresAt').val() <= "+a+".child('createdAt').val() + 60000",a+".child('targets/0').exists()",'!'+a+".child('targets/4096').exists()",a+".child('records/0').exists()",'!'+a+".child('records/64').exists()",'!'+a+".child('preconditions/4096').exists()","root.child('sv_sale_delete_relations/config/schema').val() === 2","root.child('sv_sale_delete_relations/config/writerSchema').val() === 1",...['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'].map(p=>"root.child('"+p+"/ready').val() === true")]);}
 function envelope(post,op){const receipt=post+".child('sv_purchase_receipts').child("+op+')',intent=post+".child('sv_purchase_changes').child("+op+')';return and([authority(op),"!root.child('sv_purchase_receipts').child("+op+').exists()',"!root.child('sv_purchase_changes').child("+op+').exists()',"!root.child('sv_purchase_pending').exists()","!root.child('sv_purchase_commercial_active').exists()",op+".matches(/^[A-Za-z0-9_-]{8,160}$/)",receipt+".child('schema').val() === 1",receipt+".child('operationId').val() === "+op,receipt+".child('approvalId').val() === "+op,receipt+".child('actorUid').val() === auth.uid",receipt+".child('committed').val() === true",intent+".child('schema').val() === 3",intent+".child('kind').val() === 'commercial-commit'",intent+".child('operationId').val() === "+op,intent+".child('actorUid').val() === auth.uid",intent+".child('at').val() === now",post+".child('sv_purchase_pending').child("+op+').val() === true',post+".child('sv_purchase_head').val() === "+op,post+".child('sv_purchase_commercial_active').val() === "+op,...['sv_sale_delete_relations/config','sv_commercial_pages_config','sv_client_accounts_config'].map(p=>post+".child('"+p+"/ready').val() === false")]);}
 function approvedLeaf(parts){const post=at(parts.length),op=post+".child('sv_purchase_commercial_active').val()",a=approval(op),path=parts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),lookup=a+".child('targetsByPath').child("+path+')',slot=lookup+".child('slot')",target=a+".child('targets').child("+slot+'.val())',domainOffset=parts[1]==='compras_resumen'?1:0,sourceParts=domainOffset?[parts[0],...parts.slice(2,4)]:parts.slice(0,3),sourcePath=sourceParts.map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),recordSlot=a+".child('recordsByPath').child("+sourcePath+").child('slot')",receipt=post+".child('sv_purchase_receipts').child("+op+')';
  return and(["auth != null","!root.child('sv_purchase_receipts').child("+op+').exists()',a+".child('schema').val() === 2",receipt+".child('committed').val() === true",receipt+".child('operationId').val() === "+op,receipt+".child('actorUid').val() === auth.uid",slot+'.isString()',target+".child('path').val() === "+path,receipt+".child('proofs/targets').child("+slot+'.val()).val() === true',receipt+".child('proofs/records').child("+recordSlot+'.val()).val() === true',eq(lookup+".child('present')",target+".child('present')"),'('+target+".child('present').val() === true ? (newData.exists() && !newData.hasChildren() && "+eq('newData',target+".child('value')")+' && '+eq(lookup+".child('value')",target+".child('value')")+') : (!newData.exists() && '+target+".child('present').val() === false))"]);
 }
 function approvedRecord(parts){const post=at(parts.length),op=post+".child('sv_purchase_commercial_active').val()",a=approval(op),receipt=post+".child('sv_purchase_receipts').child("+op+')',source=parts.slice(0,3).map(p=>p.startsWith('$')?p:JSON.stringify(p)).join(" + '/' + "),slot=a+".child('recordsByPath').child("+source+").child('slot')";return and(["auth != null","!root.child('sv_purchase_receipts').child("+op+').exists()',a+".child('schema').val() === 2",receipt+".child('committed').val() === true",receipt+".child('operationId').val() === "+op,receipt+".child('actorUid').val() === auth.uid",receipt+".child('proofs/records').child("+slot+'.val()).val() === true']);}
 function grant(parts,type){let node=r;const actual=[];for(const p of parts){const name=p.startsWith('$')?(Object.keys(node).find(k=>k.startsWith('$'))||p):p;
  // A new literal source field shadows the previous $other validator. Preserve
  // that validator so the existing joint parent grant cannot rewrite history.
  if(!Object.hasOwn(node,name)&&!p.startsWith('$')&&actual.length===3&&actual[1]!=='compras_resumen'){
   const wildcard=Object.keys(node).find(k=>k.startsWith('$')),fallback=wildcard&&node[wildcard]['.validate'];
   if(fallback!==undefined){if(typeof fallback==='string'&&fallback.includes(wildcard))throw Error('El validador comodín requiere revisión antes de materializar un campo.');node[name]={'.validate':parts.length>4?'('+fallback+') || '+approvedRecord([...actual,name]):fallback};}
  }
  node=node[name]??={};actual.push(name);
 }const gate=type?and([approvedLeaf(actual),'(!newData.exists() || ('+type+'))']):approvedLeaf(actual);node['.write']='('+(node['.write']??'false')+') || '+gate;if(Object.hasOwn(node,'.validate'))node['.validate']='('+node['.validate']+') || '+gate;}
 for(const s of specs){const type=TYPE_RULES[s.domain+'/'+s.parts.join('/')];grant(['sisventas',s.domain,'$source',...s.parts],type);if(summarized(s))grant(['sisventas','compras_resumen',s.domain,'$source',...s.parts],type);}
 // Child validators are skipped on deletion. Existing schema1 SDK lanes must
 // retain the entire audit at the surviving source record, including absence.
 const listRecord=r.sisventas.listas_materiales.$record,listPost=at(3),listIntent=listPost+".child('sv_purchase_changes').child(newData.child('_svReadOperation').val())",retainAudit=and(["auth != null","auth.token.svLaborService !== true","data.exists()",listIntent+".child('schema').val() === 1",listIntent+".child('actorUid').val() === auth.uid"]);
 listRecord['.validate']='('+listRecord['.validate']+') && (!'+retainAudit+" || newData.child('audit').exists() === data.child('audit').exists())";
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
 r.sv_purchase_receipts.$op.proofs={records:{$slot:{'.validate':P.recordProof({post:at(5),approval:a,receipt:at(3),operationId:'$op'})}},targets:{$slot:{'.validate':P.scalarProof({post:at(5),approval:a,receipt:at(3),group:'targets',pathRule})}},preconditions:{$slot:{'.validate':P.scalarProof({post:at(5),approval:a,receipt:at(3),group:'preconditions',pathRule:conditionRule})}},$other:{'.validate':false}};
 // A listener starts before the worker creates its result. Absence is readable
 // only through the caller's immutable request, never through a collection read.
 const ownRequest="root.child('sv_purchase_requests').child($op)",ownResultRead=and([identity,"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","(data.exists() ? data.child('actorUid').val() === auth.uid : ("+ownRequest+".child('schema').val() === 1 && "+ownRequest+".child('operationId').val() === $op && "+ownRequest+".child('actorUid').val() === auth.uid))"]);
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
 installRequests(r);
 return Pause.protect(out);
}
function installRequests(r){
 if(r.sv_purchase_requests)throw Error('Ya existe una admisión de solicitudes.');
 const op="newData.child('operationId')",requestAuthority=identity,gate=and([requestAuthority,"root.child('sv_purchase_protocol/config/schema').val() === 1","root.child('sv_purchase_protocol/config/approvalSchema').val() === 2",'!data.exists()','newData.exists()',op+'.val() === $op',"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","newData.child('actorUid').val() === auth.uid","newData.child('role').val() === 'admin'",eq("newData.child('permissionRevision')",permission+".child('indiceRevision')"),'(!'+reset+".child('version').exists() ? !newData.child('accessVersion').exists() : "+eq("newData.child('accessVersion')",reset+".child('version')")+')']);
 const row={'.read':and([identity,"$op.matches(/^[A-Za-z0-9_-]{8,160}$/)","(!data.exists() || data.child('actorUid').val() === auth.uid)"]),'.write':gate,'.validate':"newData.hasChildren(['schema','operationId','actorUid','role','permissionRevision','kind','input'])",schema:{'.validate':'newData.val() === 1'},operationId:{'.validate':'newData.val() === $op'},actorUid:{'.validate':'newData.val() === auth.uid'},role:{'.validate':"newData.val() === 'admin'"},permissionRevision:{'.validate':'newData.isNumber() && newData.val() >= 0 && newData.val() % 1 === 0'},accessVersion:{'.validate':'newData.isNumber() && newData.val() >= 0 && newData.val() % 1 === 0'},kind:{'.validate':"newData.isString() && newData.val().matches(/^("+REQUEST_KINDS.join('|')+")$/)"},$other:{'.validate':false}};
 const input={'.validate':"newData.parent().child('kind').val() === 'resolve' ? newData.hasChild('targetOperationId') : newData.hasChild('expectedHash')",$other:{'.validate':false},expectedHash:{'.validate':"newData.parent().parent().child('kind').val() !== 'resolve' && newData.isString() && newData.val().matches(/^[a-f0-9]{64}$/)"},targetOperationId:{'.validate':"newData.parent().parent().child('kind').val() === 'resolve' && newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{8,160}$/)"}};
 const normal="newData.parent().parent().child('kind').val() !== 'resolve'";
 for(const f of ['orderKey','saleKey','listKey','providerKey'])input[f]={'.validate':normal+' && newData.isString() && newData.val().matches(/^'+K+'$/)'};
 for(const f of ['number','date','status'])input[f]={'.validate':normal+' && newData.isString() && newData.val().length <= 160'};
 for(const [group,fields]of Object.entries({lines:['index','quantity','unitCost','providerKey'],changes:['index','unitCost','providerKey'],items:['productKey','quantity','unitCost'],decisions:['index','include','existing','providerKey','unitCost']})){
  const item={'.validate':"$index.matches(/^(0|[1-9][0-9]?)$/) && newData.hasChildren()",$other:{'.validate':false}};
  for(const f of fields)item[f]={'.validate':f==='include'?'newData.isBoolean()':['providerKey','productKey'].includes(f)?'newData.isString() && newData.val().length <= 160':'newData.isNumber() && newData.val() >= 0'+(f==='index'?' && newData.val() % 1 === 0':'')};
  input[group]={'.validate':normal+' && newData.hasChildren()',$index:item};
 }
 row.input=input;r.sv_purchase_requests={'.read':false,'.write':false,$op:row};
}
module.exports=Object.freeze({build,specs,identity,targetPattern,conditionExtras,installRequests,TYPE_RULES});
