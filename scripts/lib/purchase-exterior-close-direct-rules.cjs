'use strict';
// Closed S4 DTO installation only. Every semantic predicate comes from the
// reviewed compiler; receipt booleans do not implement arithmetic authority.
const Closed=require('./purchase-closed-shape-fields.cjs');
const Groups=require('./purchase-closed-scalar-groups.cjs');
const V3=require('./purchase-approved-direct-v3-rules.cjs');
const Operational=require('../../js/core/operational-read-model');
const P=require('./purchase-approved-v3-proof-rules.cjs');
const Partition=require('./purchase-finite-regex-partitions.cjs');
const OrderQuery=require('./purchase-exterior-order-query-read-rules.cjs');
const MAX=9007199254740991,RECEIPTS='sv_purchase_exterior_receipts';
const and=xs=>'('+xs.map(x=>'('+x+')').join(' && ')+')',or=xs=>'('+xs.map(x=>'('+x+')').join(' || ')+')';
const child=(n,k)=>n+'.child('+JSON.stringify(k)+')',val=(n,k)=>child(n,k)+'.val()',at=n=>'newData'+'.parent()'.repeat(n);
const index=(n,i)=>n+'.child(('+i+") + '')";
const I=(min=0,max=MAX)=>({type:'integer',minimum:min,maximum:max}),S=max=>({type:'string',max}),B={type:'boolean'},K={type:'key',max:160},H={type:'pattern-string',pattern:'^[a-f0-9]{64}$'};
const E=(...values)=>({type:'enum',values}),O=(fields,required=Object.keys(fields))=>({type:'object',fields,required});
const A=(item,binding,pattern=Closed.INDEX)=>({type:'array',item,binding,pattern}),M=(item,binding,pattern)=>({type:'map',item,binding,pattern});
const KEY='[-A-Za-z0-9_]{1,160}',DEC=O({n:I(),d:I(1,1000000)}),SCALAR={type:'union',options:[S(4096),{type:'number'},B]};
const target=O({targetSlot:I(0,4095),path:S(4096),summary:B,present:B,oldPresent:B,value:SCALAR,oldValue:SCALAR,assignmentSlot:I(0,63),lineSlot:I(0,4095)},['targetSlot','path','summary','present','oldPresent']);
const record=O({slot:I(0,63),path:S(512),domain:E('ventas','listas_materiales','ordenes','inventario_operativo'),key:K,beforePresent:B,beforeRevision:I(),afterRevision:I(1),targets:A(target,'$targetSlot',P.LEAF_SLOT),graphKey:H,beforeSourceHash:H,lastTargetSlot:I(0,4095),targetPrefix:I(1,6144),saleSlot:I(0,63),listSlot:I(0,63),orderSlot:I(0,63),inventorySlot:I(0,63)},['slot','path','domain','key','beforePresent','beforeRevision','afterRevision','targets','lastTargetSlot','targetPrefix']);
const prefix={slot:I(0,4095),previousSlot:I(0,4095)};
const price=O({slot:I(0,4095),actorUid:K,index:I(0,9999),sourceListId:K,ventaKey:K,lineIndex:I(0,999),productKey:K,excluded:B,existing:{type:'number',min:0},received:{type:'number',min:0},existingDecimal:DEC,receivedDecimal:DEC,neededDecimal:DEC,originalUnitDecimal:DEC,stockCostCents:I(),groupKey:S(4096),quoteSlot:I(0,4095),lotCents:I(),extraIndex:I(0,9999),sourceIndex:I(0,999),materialIndex:I(0,999),materialListSlot:I(0,63),saleSlot:I(0,63),saleTouchedSlot:I(0,4095),inventorySlot:I(0,63),inventoryLineSlot:I(0,4095),assignmentSlot:I(0,63),assignmentLineSlot:I(0,4095),orderSlot:I(0,63),orderItemIndex:I(0,999),providerChoiceIndex:I(0,9999)},['slot','actorUid','productKey']);
const saleLine=O({...prefix,priceSlot:I(0,4095),lineIndex:I(0,999),oldContributionMicro:I(),newContributionCents:I(),prefixOldMicro:I(),prefixNewCents:I()},['slot','priceSlot','lineIndex','oldContributionMicro','newContributionCents','prefixOldMicro','prefixNewCents']);
const sale=O({slot:I(0,63),recordSlot:I(0,63),saleKey:K,path:S(512),graphKey:H,sourceListId:K,itemsCount:I(1,1000),sourceHash:H,costPolicy:E('sale-cost-micro-v1'),baselineMicro:I(),costChanged:B,oldTouchedMicro:I(),newTouchedCents:I(),newMicro:I(),headerCents:I(),base:O({subtotalMicro:I(),grossMicro:I(),taxMicro:I()}),baseMicro:I(),marginPct:{type:'number'},priceSlots:A(I(0,4095),'$priceIndex'),lines:A(saleLine,'$saleLineSlot',P.LEAF_SLOT),lastLineSlot:I(-1,4095)},['slot','recordSlot','saleKey','path','graphKey','sourceListId','itemsCount','sourceHash','costPolicy','baselineMicro','costChanged','oldTouchedMicro','newTouchedCents','newMicro','headerCents','base','baseMicro','marginPct','lastLineSlot']);
const sourceLink=O({slot:I(0,19),sourceIndex:I(0,19),listSlot:I(0,63),saleSlot:I(0,63)});
const list=O({slot:I(0,63),recordSlot:I(0,63),listKey:K,path:S(512),graphKey:H,sourceHash:H,itemsCount:I(0,1000),sourcesCount:I(0,20),materialSource:B,sources:A(sourceLink,'$sourceSlot'),lastSourceSlot:I(-1,19),parentListSlot:I(0,63),parentSourceSlot:I(0,19)},['slot','recordSlot','listKey','path','graphKey','sourceHash','itemsCount','sourcesCount','materialSource','lastSourceSlot']);
const inventoryLine=O({...prefix,priceSlot:I(0,4095),prefixExistingMicro:I(),prefixSaleReceivedMicro:I(),prefixExtraReceivedMicro:I(),prefixReferenceQuantityMicro:I(),prefixReferenceLotCents:I()},['slot','priceSlot','prefixExistingMicro','prefixSaleReceivedMicro','prefixExtraReceivedMicro','prefixReferenceQuantityMicro','prefixReferenceLotCents']);
const assignmentLine=O({...prefix,priceSlot:I(0,4095),quantityMicro:I(),prefixQuantityMicro:I()},['slot','priceSlot','quantityMicro','prefixQuantityMicro']);
const pointer=O({slot:I(0,4095)});
const assignment=O({slot:I(0,63),saleKey:K,quantityMicro:I(),lines:A(assignmentLine,'$assignmentLineSlot',P.LEAF_SLOT),lastLineSlot:I(0,4095)});
const inventory=O({slot:I(0,63),recordSlot:I(0,63),productKey:K,path:S(512),beforeGeneralMicro:I(),beforeReservedMicro:I(),afterGeneralMicro:I(),afterReservedMicro:I(),existingMicro:I(),saleReceivedMicro:I(),extraReceivedMicro:I(),lines:A(inventoryLine,'$inventoryLineSlot',P.LEAF_SLOT),lastLineSlot:I(0,4095),lastExtraLineSlot:I(-1,4095),referenceOrderSlot:I(0,63),referenceQuantityMicro:I(),referenceLotCents:I(),assignments:A(assignment,'$assignmentSlot'),assignmentBySale:M(pointer,'$assignmentSale',KEY)},['slot','recordSlot','productKey','path','beforeGeneralMicro','beforeReservedMicro','afterGeneralMicro','afterReservedMicro','existingMicro','saleReceivedMicro','extraReceivedMicro','lines','lastLineSlot','lastExtraLineSlot']);
const orderLine=O({...prefix,priceSlot:I(0,4095),orderItemIndex:I(0,999),prefixQuantityMicro:I(),prefixLotCents:I()},['slot','priceSlot','orderItemIndex','prefixQuantityMicro','prefixLotCents']);
const order=O({slot:I(0,63),recordSlot:I(0,63),orderKey:K,path:S(512),providerKey:K,itemsCount:I(1,1000),quantityMicro:I(),lotCents:I(),lines:A(orderLine,'$orderLineSlot',P.LEAF_SLOT),lastLineSlot:I(0,4095),sourceListOrderIndex:I(0,63)},['slot','recordSlot','orderKey','path','providerKey','itemsCount','quantityMicro','lotCents','lines','lastLineSlot']);
const sourceDomains=Object.fromEntries(['ventas','listas_materiales','ordenes','inventario_operativo'].map(name=>[name,M(O({slot:I(0,63)}),'$pathRecord',KEY)]));
const receiptSchema=O({schema:E(1),flow:E('exterior-direct'),kind:E('exterior-close'),operationId:K,actorUid:K,listKey:K,inputHash:H,beforeRevision:I(),afterRevision:I(1),at:I(),stamp:I(),committed:E(true),costAuthority:E('declared-landed-lot-admin'),reason:E('Cierre de compra con importes finales confirmados'),closingPrices:A(price,'$priceSlot',P.LEAF_SLOT),priceByLine:M(M(pointer,'$saleIndex',Closed.INDEX),'$priceSale',KEY),priceByMaterial:M(M(pointer,'$materialIndex',Closed.INDEX),'$materialList',KEY),lists:A(list,'$listSlot',P.RECORD_SLOT),sales:A(sale,'$saleSlot',P.RECORD_SLOT),inventory:A(inventory,'$inventorySlot',P.RECORD_SLOT),orders:A(order,'$orderSlot',P.RECORD_SLOT),records:A(record,'$recordSlot',P.RECORD_SLOT),lastRecordSlot:I(0,63),recordsByPath:O({sisventas:O(sourceDomains,[])}),targetsByPath:O({},[]),proofs:O({records:M(E(true),'$proofRecordSlot',P.RECORD_SLOT),targets:M(M(E(true),'$proofTargetSlot',P.LEAF_SLOT),'$proofTargetRecord',P.RECORD_SLOT),materials:M(M(I(0,999),'$materialIndex',Closed.INDEX),'$materialListSlot',P.RECORD_SLOT)},['records','targets'])},['schema','flow','kind','operationId','actorUid','listKey','inputHash','beforeRevision','afterRevision','at','stamp','committed','costAuthority','reason','closingPrices','lists','inventory','records','lastRecordSlot','recordsByPath','targetsByPath','proofs']);
const headerSchema=O({schema:E(4),flow:E('exterior-direct'),kind:E('exterior-close'),operationId:K,actorUid:K,listKey:K,inputHash:H,permissionRevision:I(),accessVersion:{type:'union',options:[I(),S(48)],format:'access-version'},at:I(),draft:O({beforeRevision:I(),afterRevision:I(1)})},['schema','flow','kind','operationId','actorUid','listKey','inputHash','permissionRevision','at','draft']);
function shapeTree(spec){
 if(spec.type==='object')return Object.assign({'.validate':spec.required.length?'newData.hasChildren('+JSON.stringify(spec.required)+')':'newData.hasChildren()'},Object.fromEntries(Object.entries(spec.fields).map(([name,value])=>[name,shapeTree(value)])),{$other:{'.validate':false}});
 if(spec.type==='array'||spec.type==='map'){
  const item=shapeTree(spec.item),binding=spec.binding;item['.validate']=and([binding+'.matches(/^'+spec.pattern+'$/)',...(!spec.pattern.includes('A-Za-z')?[]:['__proto__','constructor','prototype'].map(value=>binding+' !== '+JSON.stringify(value))),item['.validate']]);
  if(spec.type==='array'&&spec.item.type==='object'&&spec.item.fields.slot){const slot=val('newData','slot');combine(item,and([binding+' === '+slot+" + ''",or([slot+' === 0',"newData.parent().child(("+slot+" - 1) + '').exists()"]),...(spec.item.fields.previousSlot?[or([and([slot+' === 0',"!newData.child('previousSlot').exists()"]),and([slot+' > 0',val('newData','previousSlot')+' === '+slot+' - 1'])])]:[])]));}
  return{'.validate':'newData.hasChildren()',[binding]:item};
 }
 return{'.validate':and([Closed.scalarType(spec),...(spec.type==='key'?['newData.val().length > 0']:[]),...(spec.format==='access-version'?[or(['newData.isNumber()',"newData.val().matches(/^[a-f0-9]{48}$/)"])]:[])])};
}
function context(depth,operationId='$op'){const post=at(depth);return{post,operationId,depth,intent:child(post,'sv_purchase_changes')+'.child('+operationId+')',receipt:child(post,RECEIPTS)+'.child('+operationId+')'};}
function contextReceipt(depth){if(!Number.isSafeInteger(depth)||depth<2)throw Error('Invalid receipt depth');return{...context(depth),receipt:at(depth-2)};}
function bound(expression,name){if(typeof expression!=='string'||!expression.trim()||/^[\s()]*true[\s()]*$/.test(expression)||/^[\s()]*1[\s()]*$/.test(expression))throw TypeError('Missing bound S4 predicate: '+name);return expression;}
function combine(node,expression){node['.validate']=and([node['.validate']||'false',expression]);}
function fresh(ctx){return and(['auth != null && auth.token.svLaborService !== true','!root.child('+JSON.stringify(RECEIPTS)+').child('+ctx.operationId+').exists()',ctx.receipt+'.exists()',val(ctx.receipt,'committed')+' === true',val(ctx.receipt,'operationId')+' === '+ctx.operationId,val(ctx.receipt,'actorUid')+' === auth.uid',val(ctx.intent,'schema')+' === 4',val(ctx.intent,'operationId')+' === '+ctx.operationId]);}
function append(node,field,expression){const old=node[field];if(old!==undefined&&!['string','boolean'].includes(typeof old))throw TypeError('Invalid existing Rules predicate');node[field]=or([old===undefined?'false':String(old),expression]);}
function groupContext(ctx,group){const record=index(child(ctx.receipt,'records'),val(group,'recordSlot'));return{...ctx,group,record,sourceOld:'root.child('+val(record,'path')+')',sourceNew:ctx.post+'.child('+val(record,'path')+')'};}
function orderContext(ctx,group){const x=groupContext(ctx,group);return{...x,groupExpression:group,target:'newData',relative:"''",domain:val(x.record,'domain'),key:val(x.record,'key')};}
function finitePattern(paths){const trie={children:new Map(),terminal:false};for(const path of paths){let node=trie;for(const token of path){if(!node.children.has(token))node.children.set(token,{children:new Map(),terminal:false});node=node.children.get(token);}node.terminal=true;}function emit(node){if(node.terminal&&node.children.size)throw Error('Scalar source cannot also be a container');const branches=[...node.children].map(([token,next])=>token+(next.children.size?'\\/'+emit(next):''));return branches.length===1?branches[0]:'('+branches.join('|')+')';}return'^'+emit(trie)+'$';}
function sourceFields(){
 const fields=[],N={type:'number',min:0};
 function add(domain,prefix,names,type){for(const name of names.split('|'))fields.push({domain,parts:[...prefix,name],type:Closed.scalarType(type)});}
 add('ventas',[],'costoTotal|conciliacionCompraActualizadaEn',N);add('ventas',[],'margenPct',{type:'number'});add('ventas',[],'conciliacionCompraActualizadaPor',S(4096));
 add('ventas',['items','$line'],'costoTotalCompra|costoUnitarioCompra|costoVersion|cantidadCompraReal|costoRealCompraAcumulado|ultimoCostoCompraReal|precioAcordadoCompra|cotizacionCompra',N);
 add('ventas',['items','$line'],'costoUnitarioAntesPreparacion',{type:'union',options:[N,S(64)]});
 add('ventas',['items','$line'],'proveedorCompra|proveedorCompraKey|proveedorCompraReal|proveedorCompraRealKey|origenCompra|monedaCompra',S(4096));
 add('ventas',['items','$line','preparacionCompra'],'cantidadStock|costoStockUnitario|cantidadComprar|costoCompraUnitario',N);
 add('ventas',['items','$line','compraExteriorAplicada'],'origen|proveedor|proveedorKey',S(4096));add('ventas',['items','$line','compraExteriorAplicada'],'cantidad|cantidadStock|cantidadPendiente|precioUnitarioUSD|cotizacion',N);
 add('inventario_operativo',[],'general|reservado|enCompra|consumido',N);add('inventario_operativo',['asignaciones','$sale'],'reservado|consumido|liberado',N);add('inventario_operativo',['asignaciones','$sale'],'ventaId',{type:'union',options:[N,S(4096)]});add('inventario_operativo',['operaciones'],'$operation',N);
 add('inventario_operativo',['costoReferenciaStock'],'unit|stamp',N);add('inventario_operativo',['costoReferenciaStock'],'order|number|receipt|basis',S(4096));
 add('ordenes',[],'numero|origen|listaMaterialesId|proveedorKey|proveedor|estado|fecha|usuario|moneda|ventaFbKey|cliente|listaOrigenId|proveedorFinalResumen',S(4096));add('ordenes',[],'ventaId',{type:'union',options:[N,S(4096)]});add('ordenes',[],'ts|recibidoEn|total|monto|totalRealRecibido|totalPresupuestadoRecibido|diferenciaCompra',N);
 add('ordenes',['items','$line'],'productoKey|codigo|descripcion|unidad|proveedorFinal|proveedorFinalKey|destino|proveedorUrl',S(4096));add('ordenes',['items','$line'],'cantidadOrdenada|cantidadRecibida|cantidadCostoReal|costoUnitario|costoUnitarioPresupuestado|costoRealAcumulado|costoUnitarioReal|ultimoCostoReal|subtotal|sourceLine|sourceSaleQty|sourceOriginalUnit',N);
 add('ordenes',['recepciones','$receipt'],'id|usuario',S(4096));add('ordenes',['recepciones','$receipt'],'ts',N);add('ordenes',['recepciones','$receipt','items','$line'],'index|cantidad|costoUnitarioReal',N);add('ordenes',['recepciones','$receipt','items','$line'],'proveedor|proveedorKey',S(4096));
 for(const domain of ['ventas','listas_materiales']){add(domain,[],'compraEstado|estado|cerradaPor|exteriorCloseOperationId|listaMaterialesId',S(4096));add(domain,[],'cerradaEn',N);add(domain,['ordenesCompraIds'],'$index',K);add(domain,['ordenesIds'],'$index',K);add(domain,['recepcionesAplicadas'],'$operation',N);}
 for(const domain of ['ventas','listas_materiales','ordenes','inventario_operativo']){add(domain,[],'_svReadRevision',I(1));add(domain,[],'_svReadOperation|_svPurchaseOperation',K);}
 const result=[];for(const spec of fields){const tokens=spec.parts.map(p=>p.startsWith('$')?(['$line','$index','$receipt'].includes(p)?Closed.INDEX:KEY):p);const row=summary=>({parts:['sisventas',...(summary?['compras_resumen']:[]),spec.domain,'$source',...spec.parts],tokens:['sisventas',...(summary?['compras_resumen']:[]),spec.domain,KEY,...tokens],type:spec.type});result.push(row(false));if(spec.domain!=='ventas'&&[Operational.revision,Operational.operation,...Operational.fields[spec.domain]].includes(spec.parts[0])&&!spec.parts.some(p=>Operational.excluded.includes(p)))result.push(row(true));}return result;
}
function installSources(r,api){
 const fields=sourceFields();
 return Groups.install({rules:r,fields,pattern:finitePattern,patterns:paths=>Partition.partition(paths,finitePattern),leafGate:Groups.withScalarSafety(parts=>bound(api.sourceLeaf({parts}),'sourceLeaf')),containerGate:parts=>bound(api.sourceContainer({parts}),'sourceContainer')});
}
function targetPointerSchema(){
 const tree={};for(const field of sourceFields()){let n=tree;for(let i=0;i<field.parts.length;i++){const part=field.parts[i],name=part.startsWith('$')?'$pointer'+i:part;n[name]??={};n=n[name];if(part.startsWith('$'))n.pattern=field.tokens[i];}n.leaf=true;}
 function schema(n){if(n.leaf)return O({recordSlot:I(0,63),targetSlot:I(0,4095)});const names=Object.keys(n).filter(k=>k!=='pattern'),wild=names.filter(k=>k.startsWith('$'));if(wild.length){if(names.length!==1)throw Error('Mixed target pointer namespace');return M(schema(n[wild[0]]),wild[0],n[wild[0]].pattern);}return O(Object.fromEntries(names.map(k=>[k,schema(n[k])])),[]);}
 return schema(tree);
}
receiptSchema.fields.targetsByPath=targetPointerSchema();
function targetPointerTree(){
 const tree={};
 for(const field of sourceFields()){
  let node=tree;const actual=[];
  for(let i=0;i<field.parts.length;i++){
   const part=field.parts[i],name=part.startsWith('$')?'$pointer'+i:part;actual.push(name);node[name]??={};node=node[name];
   if(part.startsWith('$'))node['.validate']=and([name+'.matches(/^'+field.tokens[i]+'$/)','newData.hasChildren()']);
  }
  const shape=shapeTree(O({recordSlot:I(0,63),targetSlot:I(0,4095)})),binding=node['.validate'];Object.assign(node,shape);if(binding)combine(node,binding);
  const ctx=contextReceipt(field.parts.length+3),record=index(child(ctx.receipt,'records'),val('newData','recordSlot')),target=index(child(record,'targets'),val('newData','targetSlot'));
  const summary=field.parts[1]==='compras_resumen',source=summary?[actual[0],actual[2],actual[3]]:actual.slice(0,3),relative=actual.slice(summary?4:3);
  combine(node,and([record+'.exists()',target+'.exists()',val(target,'summary')+' === '+summary,val(record,'path')+' === '+Groups.pathValue(source),val(target,'path')+' === '+Groups.pathValue(relative)]));
 }
 function close(node){if(node.recordSlot)return;node['.validate']??='newData.hasChildren()';for(const [key,value]of Object.entries(node))if(!key.startsWith('.'))close(value);if(!Object.keys(node).some(k=>k.startsWith('$')))node.$other={'.validate':false};}
 close(tree);return tree;
}
function build(input){
 if(!input?.rules||input.rules['.write']!==undefined&&input.rules['.write']!==false&&input.rules['.write']!=='false'||input.rules[RECEIPTS])throw Error('Expected a reviewed closed base without S4 receipt grants');
 const Admission=require('./purchase-exterior-close-admission-policy.cjs');
 if(typeof Admission?.create!=='function')throw TypeError('Missing S4 admission factory');
 const api=Admission.create({identity:V3.identity,pointerPathsValidated:true});
 for(const name of ['envelope','record','target','price','sale','saleLine','list','sourceLink','material','sourceLeaf','sourceContainer','projection'])if(typeof api?.[name]!=='function')throw TypeError('Missing S4 semantic callback: '+name);
 for(const [name,callbacks]of Object.entries({ports:['saleLine','saleTotal','inventory','order','listLinks'],inventory:['group','line','assignment','assignmentLine','priceLinks'],order:['group','line','leafReference']}))for(const callback of callbacks)if(typeof api[name]?.[callback]!=='function')throw TypeError('Missing S4 compiler: '+name+'.'+callback);
 const out=structuredClone(input),r=out.rules;
 for(const domain of ['ventas','listas_materiales','ordenes','inventario_operativo'])if(!r.sisventas?.[domain])throw Error('Missing reviewed source domain: '+domain);
 for(const name of ['sv_purchase_changes','sv_purchase_pending','sv_purchase_head','sv_purchase_commercial_active','sv_purchase_exterior_drafts'])if(!r[name])throw Error('Missing reviewed protocol namespace: '+name);
 const receipt=shapeTree(receiptSchema),base=contextReceipt(2);receipt.targetsByPath=targetPointerTree();receipt['.read']=and([V3.identity,'$op.matches(/^[A-Za-z0-9_-]{8,160}$/)',"(!data.exists() || data.child('actorUid').val() === auth.uid)"]);receipt['.write']=bound(api.envelope(base),'envelope');
 const rec=receipt.records.$recordSlot;combine(rec,bound(api.record({...contextReceipt(4),record:'newData',recordSlot:'$recordSlot'}),'record'));
 combine(rec.targets.$targetSlot,bound(api.target({...contextReceipt(6),record:at(2),target:'newData',recordSlot:'$recordSlot',targetSlot:'$targetSlot'}),'target'));
 combine(receipt.closingPrices.$priceSlot,bound(api.price({...contextReceipt(4),price:'newData',priceSlot:'$priceSlot'}),'price'));
 combine(receipt.sales.$saleSlot,bound(api.sale({...contextReceipt(4),sale:'newData',saleSlot:'$saleSlot'}),'sale'));
 combine(receipt.sales.$saleSlot.lines.$saleLineSlot,bound(api.saleLine({...contextReceipt(6),sale:at(2),saleLine:'newData',saleSlot:'$saleSlot',lineSlot:'$saleLineSlot'}),'saleLine'));
 combine(receipt.lists.$listSlot,bound(api.list({...contextReceipt(4),list:'newData',listSlot:'$listSlot'}),'list'));
 combine(receipt.lists.$listSlot.sources.$sourceSlot,bound(api.sourceLink({...contextReceipt(6),list:at(2),sourceLink:'newData',listSlot:'$listSlot',sourceSlot:'$sourceSlot'}),'sourceLink'));
 const inv=receipt.inventory.$inventorySlot;combine(inv,bound(api.inventory.group(groupContext(contextReceipt(4),'newData')),'inventory.group'));
 combine(inv.lines.$inventoryLineSlot,bound(api.inventory.line({...contextReceipt(6),group:at(2),line:'newData'}),'inventory.line'));
 combine(inv.assignments.$assignmentSlot,bound(api.inventory.assignment({...groupContext(contextReceipt(6),at(2)),assignment:'newData'}),'inventory.assignment'));
 combine(inv.assignments.$assignmentSlot.lines.$assignmentLineSlot,bound(api.inventory.assignmentLine({...contextReceipt(8),group:at(4),assignment:at(2),line:'newData'}),'inventory.assignmentLine'));
 combine(receipt.orders.$orderSlot,bound(api.order.group(orderContext(contextReceipt(4),'newData')),'order.group'));
 combine(receipt.orders.$orderSlot.lines.$orderLineSlot,bound(api.order.line(orderContext(contextReceipt(6),at(2)),index(child(contextReceipt(6).receipt,'closingPrices'),val('newData','priceSlot'))),'order.line'));
 const proofRecord=receipt.proofs.records.$proofRecordSlot;combine(proofRecord,child(contextReceipt(5).receipt,'records')+'.child($proofRecordSlot).exists()');
 const proofTarget=receipt.proofs.targets.$proofTargetRecord.$proofTargetSlot;combine(proofTarget,child(contextReceipt(6).receipt,'records')+".child($proofTargetRecord).child('targets').child($proofTargetSlot).exists()");
 const material=receipt.proofs.materials.$materialListSlot.$materialIndex;combine(material,bound(api.material({...contextReceipt(6),list:child(contextReceipt(6).receipt,'lists')+'.child($materialListSlot)',material:'newData',listSlot:'$materialListSlot',materialIndex:'$materialIndex'}),'material'));
 r[RECEIPTS]={'.read':false,'.write':false,$op:receipt};
 installSources(r,api);
 const change=r.sv_purchase_changes.$op;if(!change)throw Error('Missing reviewed event row');
 append(change,'.write',fresh(context(2)));
 const closedHeader=shapeTree(headerSchema);change['.validate']='('+val('newData','schema')+' === 4 ? '+closedHeader['.validate']+' : ('+String(change['.validate']??false)+'))';
 function mergeHeader(target,spec,depth){for(const [name,node]of Object.entries(target)){if(name.startsWith('.'))continue;const old=node['.validate']??true;if(!Object.hasOwn(spec,name))node['.validate']=and([val(at(depth-1),'schema')+' !== 4',String(old)]);}for(const [name,node]of Object.entries(spec)){if(name==='.validate')continue;if(name.startsWith('.'))throw Error('Unexpected header grant');target[name]??={};const old=target[name]['.validate']??false;target[name]['.validate']=or([and([val(at(depth-1),'schema')+' !== 4',String(old)]),and([fresh(context(depth+1)),String(node['.validate'])])]);if(name!=='$other')mergeHeader(target[name],node,depth+1);}}
 mergeHeader(change,closedHeader,2);
 for(const [node,depth,opExpr,valueRule]of [[r.sv_purchase_pending.$op,2,'$op','newData.val() === true'],[r.sv_purchase_head,1,'newData.val()','newData.isString()'],[r.sv_purchase_commercial_active,1,'newData.val()','newData.isString()']]){if(!node)throw Error('Missing reviewed pending/active node');const gate=and([valueRule,fresh(context(depth,opExpr))]);append(node,'.write',gate);append(node,'.validate',gate);}
 for(const path of [['sv_sale_delete_relations','config','ready'],['sv_commercial_pages_config','ready'],['sv_client_accounts_config','ready']]){let node=r;for(const part of path){if(!node[part])throw Error('Missing reviewed readiness scalar');node=node[part];}const clientCtx=context(path.length,at(path.length)+".child('sv_purchase_commercial_active').val()"),workerCtx=context(path.length,'auth.token.svPurchaseCommercialProjectionOperationId');append(node,'.write',or([and(['newData.val() === false',fresh(clientCtx)]),bound(api.projection({...workerCtx,path,depth:path.length}),'projection')]));}
 for(const name of ['sv_sale_delete_relations','sv_commercial_pages','sv_client_accounts']){if(!r[name])throw Error('Missing reviewed projection namespace: '+name);append(r[name],'.write',bound(api.projection(context(1,'auth.token.svPurchaseCommercialProjectionOperationId')),'projection.'+name));}
 append(r.sv_purchase_pending.$op,'.write',and(['!newData.exists()',bound(api.projection(context(2,'$op')),'projection.pending')]));
 append(r.sv_purchase_commercial_active,'.write',and(['!newData.exists()',bound(api.projection(context(1,'data.val()')),'projection.active')]));
 const draft=r.sv_purchase_exterior_drafts.$listKey;if(!draft)throw Error('Missing reviewed standalone draft row');
 for(const name of ['schema','flow','status','revision','operationId','actorUid','updatedAt','sourceReadRevision','simulator']){const node=draft[name];if(!node)throw Error('Missing reviewed draft field: '+name);const ctx=context(3,at(3)+".child('sv_purchase_commercial_active').val()");append(node,'.write',and([fresh(ctx),val(ctx.intent,'listKey')+' === $listKey',val(child(ctx.post,'sv_purchase_exterior_drafts')+'.child($listKey)','status')+" === 'committed'"]));}
 if(typeof OrderQuery.install!=='function')throw TypeError('Missing bounded exterior order query installer');
 OrderQuery.install(r,{identity:V3.identity});
 return out;
}
module.exports=Object.freeze({build,receiptSchema,headerSchema,shapeTree,sourceFields,targetPointerTree});
