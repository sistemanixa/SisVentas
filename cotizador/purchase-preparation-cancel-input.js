'use strict';
const Cancel=require('./purchase-preparation-cancel-plan'),Graph=require('./sale-delete-target-index'),F=require('./sale-financial-dependencies-model');
const key=v=>typeof v==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(v)&&!['__proto__','constructor','prototype'].includes(v);
const fail=()=>Object.assign(Error('Revisá las referencias de producto y proveedor antes de cancelar la preparación.'),{code:'SV_PURCHASE_CANCEL_INPUT',statusCode:409});
async function plan({listKey,list,read,query,operationId,actor,stamp}){
 if(!key(listKey)||!list||typeof read!=='function'||typeof query!=='function')throw fail();const sources=list.origen==='conjunta'?list.sources:list.ventaFbKey?[{listId:listKey,ventaFbKey:list.ventaFbKey}]:[],children={},sales={},products={},providers={},orders={},inventory={};if(!Array.isArray(sources)||sources.length>20)throw fail();
 const {pool}=require('./payment-snapshot');
 const paths=new Set();
 for(const source of sources){
  if(!key(source.listId)||!key(source.ventaFbKey))throw fail();
  if(source.listId!==listKey)paths.add('sisventas/listas_materiales/'+source.listId);
  paths.add('sisventas/ventas/'+source.ventaFbKey);
 }
 const values=await pool([...paths],read),byPath=new Map([...paths].map((p,i)=>[p,values[i]]));
 for(const source of sources){
  children[source.listId]=source.listId===listKey?list:byPath.get('sisventas/listas_materiales/'+source.listId);
  sales[source.ventaFbKey]=byPath.get('sisventas/ventas/'+source.ventaFbKey);
 }
 const coverage=await read(Graph.ROOT+'/coverage');Graph.validateCoverage(coverage);
 for(const id of new Set([listKey,...sources.map(s=>s.listId)])){
  const rows=await query('sisventas/ordenes','listaMaterialesId',id);
  if(rows===undefined||rows!==null&&(typeof rows!=='object'||Array.isArray(rows)||Object.entries(rows).some(([k,row])=>!key(k)||!row||typeof row!=='object'||Array.isArray(row)||row.listaMaterialesId!==id)))throw fail();
  Object.assign(orders,rows);
 }
 if(F.digest(Graph.validateCoverage(await read(Graph.ROOT+'/coverage')))!==F.digest(coverage))throw fail();
 const stockChoices=Cancel.stockChoices({listKey,list,sources,children});
 async function load(ids,domain,target){
  const keys=[...new Set(ids)];
  if(!keys.every(key))throw fail();
  const records=await pool(keys,id=>read('sisventas/'+domain+'/'+id));
  keys.forEach((id,index)=>{target[id]=records[index];});
 }
 const required=[];
 for(const child of Object.values(children))for(const item of child?.items||[]){
  if(item.esManoDeObra!==true&&item.incluir!==false)required.push(item.productoKey);
 }
 await load(required,'productos',products);
 const links=[];
 for(const product of Object.values(products)){
  if(!product||!Array.isArray(product.proveedores)||!product.proveedores.length)throw fail();
  for(const link of product.proveedores)links.push(link.proveedorKey);
 }
 await load(links,'proveedores',providers);
 await load(stockChoices.flatMap(choice=>[...choice.products]),'inventario_operativo',inventory);
 const [tipoCambioConfig,margenProductoDefault]=await pool(['sisventas/config/tipoCambio','sisventas/config/preferencias/margenProductoDefault'],read);
 return Cancel.plan({listKey,list,children,sales,products,providers,inventory,context:{operationId,ordersComplete:true,orders,graphCoverageRevision:coverage.revision,tipoCambioConfig,preferences:{margenProductoDefault}},actor,stamp});
}
module.exports=Object.freeze({plan});
