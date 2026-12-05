(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVPurchaseSplitModel=api;})(typeof window==='object'?window:globalThis,function(){
 'use strict';
 const tickets=new WeakMap(),copy=v=>JSON.parse(JSON.stringify(v)),plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
 const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
 const fail=()=>Object.assign(Error('La separación requiere revisar sus fuentes antes de continuar.'),{code:'SV_PURCHASE_SPLIT_REVIEW'});
 function revision(row){if(!plain(row)||!Number.isSafeInteger(row._svReadRevision)||row._svReadRevision<1||typeof row._svReadOperation!=='string'||!/^[A-Za-z0-9_-]{8,160}$/.test(row._svReadOperation))throw fail();return row._svReadRevision;}
 function dense(value){if(!Array.isArray(value)||Object.keys(value).length!==value.length||value.some(v=>!plain(v)))throw fail();return value;}
 function available(row){return plain(row)&&['preparacion','borrador'].includes(row.estado)&&!row.compraConjuntaId&&!row.desagrupada&&!row.stockExistenteReservado&&!row.compraConfirmacion&&!(row.ordenesIds||[]).length&&!row.aplicacionExteriorPendiente&&!row.cancelacionExteriorPendiente&&!row.cancelacionExteriorBloqueo&&!row.splitBase&&!row.splitManifest;}
 function sources(joint){const values=dense(joint.sources);if(values.length<2||values.length>20||new Set(values.map(s=>s.listId)).size!==values.length||new Set(values.map(s=>s.ventaFbKey)).size!==values.length||values.some(s=>!key(s.listId)||!key(s.ventaFbKey)))throw fail();return values;}
 function base(jointKey,operationId,rev,index){return {schema:1,jointKey,operationId,revision:rev,kind:index===null?'stock':'sale',...(index===null?{}:{sourceIndex:String(index)})};}
 function plan({jointKey,joint,children,operationId}){
  if(!key(jointKey)||!key(operationId)||operationId.length<8||!available(joint)||joint.origen!=='conjunta'||!plain(children))throw fail();
  const rev=revision(joint)+1,refs=sources(joint),expectedKeys=refs.map(s=>s.listId).sort();if(Object.keys(children).sort().join(',')!==expectedKeys.join(','))throw fail();
  const patches={},manifest={schema:1,operationId,revision:rev,children:{}},path='sisventas/listas_materiales/';
  refs.forEach((source,index)=>{const child=children[source.listId];if(!plain(child)||child.compraConjuntaId!==jointKey||child.ventaFbKey!==source.ventaFbKey||!available({...child,compraConjuntaId:null}))throw fail();revision(child);manifest.children[source.listId]=String(index);patches[path+source.listId+'/compraConjuntaId']=null;patches[path+source.listId+'/splitBase']=base(jointKey,operationId,rev,index);});
  const extras=joint.simuladorParaguay?.extras??[];dense(extras);if(extras.length){manifest.stockKey='ST_'+operationId;if(!key(manifest.stockKey))throw fail();}
  patches[path+jointKey+'/estado']='cancelada';patches[path+jointKey+'/desagrupada']=true;patches[path+jointKey+'/splitManifest']=manifest;
  return {patches,manifest,stockBase:extras.length?base(jointKey,operationId,rev,null):null};
 }
 function validateBase(b){if(!plain(b)||!key(b.jointKey)||!key(b.operationId)||b.operationId.length<8||b.schema!==1||!Number.isSafeInteger(b.revision)||b.revision<2||!['sale','stock'].includes(b.kind)||Object.keys(b).sort().join(',')!==(b.kind==='sale'?'jointKey,kind,operationId,revision,schema,sourceIndex':'jointKey,kind,operationId,revision,schema')||b.kind==='sale'&&(typeof b.sourceIndex!=='string'||!/^(?:[0-9]|1[0-9])$/.test(b.sourceIndex)))throw fail();return b;}
 function resolve({childKey,child,joint}){
  if(!key(childKey)||!plain(child)||!child.splitBase)throw fail();const b=validateBase(child.splitBase),manifest=joint?.splitManifest;revision(child);
  if(!plain(joint)||revision(joint)!==b.revision||joint._svReadOperation!==b.operationId||joint.origen!=='conjunta'||joint.estado!=='cancelada'||joint.desagrupada!==true||!plain(manifest)||manifest.schema!==1||manifest.operationId!==b.operationId||manifest.revision!==b.revision||!plain(manifest.children)||child.compraConjuntaId||child.desagrupada)throw fail();
  const refs=sources(joint);if(Object.keys(manifest.children).sort().join(',')!==refs.map(s=>s.listId).sort().join(',')||refs.some((s,i)=>manifest.children[s.listId]!==String(i)))throw fail();
  const sim=joint.simuladorParaguay;if(!plain(sim)||![5,6].includes(sim.version)||!plain(sim.parameters))throw fail();
  const parameters={retained:'',expensesInitialized:false,remoteTotalARS:''};for(const field of ['usd','usdt','usdMode','usdtExchange'])if(Object.hasOwn(sim.parameters,field))parameters[field]=copy(sim.parameters[field]);
  let rows=[],extras=[],source=null;
  if(b.kind==='sale'){
   source=refs[Number(b.sourceIndex)];if(!source||source.listId!==childKey||manifest.children[childKey]!==b.sourceIndex||child.ventaFbKey!==source.ventaFbKey||!Number.isFinite(source.revenue)||!Number.isFinite(source.baseline))throw fail();parameters.revenue=source.revenue;parameters.baseline=source.baseline;
   const childItems=dense(child.items||[]),identities=childItems.map(item=>[item.productoKey||item.codigo,item.linea,item.proveedorKey||item.proveedor].join('|'));
   rows=dense(sim.rows||[]).filter(row=>row.sourceListId===childKey).map(row=>{const parts=String(row.key||'').split('|'),prefix=childKey+':';if(parts.length!==3||!parts[1].startsWith(prefix)||parts[1].length===prefix.length)throw fail();const line=parts[1].slice(prefix.length),original=[parts[0],line,parts[2]].join('|');if(identities.filter(k=>k===original).length!==1)throw fail();const r=copy(row);r.key=original;if(r.sourceLine!==undefined){if(String(r.sourceLine)!==parts[1]&&String(r.sourceLine)!==line)throw fail();r.sourceLine=line;}delete r.sourceListId;delete r.saleLabel;delete r.expenseExcluded;return r;});
   if(new Set(rows.map(r=>r.key)).size!==rows.length)throw fail();
  }else{
   if(manifest.stockKey!==childKey||childKey!=='ST_'+b.operationId||child.origen!=='stock_paraguay'||child.ventaFbKey||child.ventaId||(child.items||[]).length)throw fail();extras=copy(dense(sim.extras||[]));parameters.revenue=0;parameters.baseline=0;
  }
  const value=copy(child);value.simuladorParaguay={version:6,parameters,rows,extras,complete:false,materializedSplitBaseId:b.operationId,materializedSplitBaseRevision:b.revision};
  if(child.simuladorParaguay?.exteriorAppliedAt!==undefined)value.simuladorParaguay.exteriorAppliedAt=copy(child.simuladorParaguay.exteriorAppliedAt);
  const expected=[{path:'sisventas/listas_materiales/'+childKey,revision:child._svReadRevision,operation:child._svReadOperation},{path:'sisventas/listas_materiales/'+b.jointKey,revision:b.revision,operation:b.operationId}];
  const result={value,expected,source:copy(b)};tickets.set(result,copy(result));return result;
 }
 function consume(result){const data=tickets.get(result);if(!data)throw fail();tickets.delete(result);return copy(data);}
 function dependents(joint){const m=joint?.splitManifest;if(!m)return [];if(!plain(m)||m.schema!==1||!plain(m.children))throw fail();const ids=Object.keys(m.children);if(ids.length<2||ids.length>20||ids.some(id=>!key(id))||m.stockKey!==undefined&&!key(m.stockKey))throw fail();return ids.concat(m.stockKey?[m.stockKey]:[]);}
 return Object.freeze({plan,resolve,consume,dependents,validateBase});
});
