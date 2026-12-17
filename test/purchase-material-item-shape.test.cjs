'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const Shape=require('../cotizador/commercial-models/purchase-material-item-shape.v1.js');
const sourceRoot=process.env.SV_PURCHASE_MATERIAL_SOURCE_ROOT||path.resolve(__dirname,'..'),builderFile=path.join(sourceRoot,'cotizador/commercial-models/purchase-sale-material-item.v1.js');
const original={cod:'P',productoKey:'p',qty:'2.5',punit:'100.12345',sub:'250.308625',costoUnitarioCompra:0,costoTotalCompra:'0',costoUnitarioUSD:'0'};
function material(){return {linea:0,productoKey:'p',codigo:'P',descripcion:'Producto ficticio',unidad:'Unidad',cantidadNecesaria:2.5,usarExistente:0,cantidadComprar:2.5,incluir:true,esManoDeObra:false,proveedor:'Proveedor ficticio',proveedorKey:'provider',proveedorUrl:'',costoUnitario:12.35,proveedores:[{nombre:'Proveedor ficticio',proveedorKey:'provider',proveedorRegistrado:true,costo:12.35,disponible:true,estado:'Disponible',url:'',codigoProveedor:'PX-1',actualizado:'2020-01-02',exterior:false,activo:true,usd:0,usdConverted:true}],localReference:{amount:12.35,currency:'ARS',basis:'current',capturedAt:100,capturedBy:'admin_fixture',providerKey:'provider',provider:'Proveedor ficticio',priceDate:'2020-01-02'},referenciaCompra:{amount:12.35,currency:'ARS',provider:'Proveedor ficticio',providerKey:'provider',date:'2020-01-02'},origenVentaItem:structuredClone(original)};}
const review=fn=>assert.throws(fn,e=>e.code==='SV_PURCHASE_MATERIAL_REVIEW'&&typeof e.path==='string');
test('material conserva referencias históricas, ceros, precisión y tipos RAW sin normalizarlos',()=>{
 const item=material(),before=structuredClone(item),raw=structuredClone(original);assert.equal(Shape.validateMaterial(item,{originalSaleItem:raw}),item);assert.deepEqual(item,before);assert.deepEqual(raw,original);assert.equal(item.origenVentaItem.qty,'2.5');assert.equal(item.origenVentaItem.costoUnitarioCompra,0);
});
test('snapshot debe coincidir íntegro con el original, incluidos tipos y campos ausentes',()=>{
 for(const mutate of [s=>s.punit='100.12',s=>s.qty=2.5,s=>delete s.costoUnitarioUSD,s=>s.observaciones='nueva']){const raw=structuredClone(original);mutate(raw);review(()=>Shape.validateMaterial(material(),{originalSaleItem:raw}));}
});
test('alias histórico observacion se conserva explícitamente sin habilitar nombres parecidos',()=>{
 const item=material();item.origenVentaItem.observacion='Snapshot histórico';const before=structuredClone(item);Shape.validateMaterial(item,{originalSaleItem:structuredClone(item.origenVentaItem)});assert.deepEqual(item,before);item.origenVentaItem.observacionExtra='No admitida';review(()=>Shape.validateMaterial(item));
});
test('campos desconocidos no se eliminan ni se aceptan en ningún nivel',()=>{
 for(const mutate of [m=>m.arbitrary=true,m=>m.proveedores[0].token='no',m=>m.localReference.arbitrary=1,m=>m.referenciaCompra.arbitrary=1,m=>m.origenVentaItem.garantiaConfig={unknown:1},m=>m.origenVentaItem.preparacionCompra={arbitrary:1}]){const item=material();mutate(item);const before=structuredClone(item);review(()=>Shape.validateMaterial(item));assert.deepEqual(item,before);}
});
test('proveedores es un array denso con máximo30, sin propiedades laterales',()=>{
 const item=material();item.proveedores=Array.from({length:30},()=>structuredClone(item.proveedores[0]));Shape.validateMaterial(item);item.proveedores.push(structuredClone(item.proveedores[0]));review(()=>Shape.validateMaterial(item));item.proveedores=material().proveedores;item.proveedores.length=2;review(()=>Shape.validateMaterial(item));item.proveedores=material().proveedores;item.proveedores.extra=true;review(()=>Shape.validateMaterial(item));
});
test('tipos falsos, no finitos, referencias cambiadas y prototipos ajenos se rechazan',()=>{
 for(const mutate of [m=>m.costoUnitario=NaN,m=>m.cantidadComprar=-1,m=>m.proveedores[0].disponible='true',m=>m.proveedores[0].costo=Infinity,m=>m.localReference.currency='USD',m=>m.localReference.basis='estimated',m=>m.linea=1.5,m=>m.origenVentaItem.qty='not-a-number',m=>m.origenVentaItem=Object.create({cod:'P'})]){const item=material();mutate(item);review(()=>Shape.validateMaterial(item));}
 const proto=JSON.parse('{"__proto__":{"polluted":true}}');const item=material();Object.assign(item,proto);review(()=>Shape.validateMaterial(item));assert.equal({}.polluted,undefined);
});
test('referencias opcionales null o ausentes conservan su forma',()=>{
 const item=material();item.localReference=null;delete item.referenciaCompra;const before=structuredClone(item);Shape.validateMaterial(item);assert.deepEqual(item,before);
});
test('garantía canónica conserva sus cinco campos y línea sin admitir configuraciones arbitrarias',()=>{
 for(const config of [{estado:'sin_definir'},{estado:'si',meses:12,inicio:'instalacion',equipo:true,serie:false},{estado:'no',meses:0,inicio:'entrega',equipo:false,serie:true}]){const item=material();Object.assign(item.origenVentaItem,{garantiaConfig:config,garantiaLinea:'linea-historica-ficticia'});const before=structuredClone(item);Shape.validateMaterial(item,{originalSaleItem:structuredClone(item.origenVentaItem)});assert.deepEqual(item,before);}
 for(const config of [{estado:'si',meses:0},{estado:'si',meses:121},{estado:'si'},{estado:'sin_definir',extra:true},{estado:'no',inicio:'venta'},{estado:'si',meses:12,serie:'true'}]){const item=material();item.origenVentaItem.garantiaConfig=config;review(()=>Shape.validateMaterial(item));}
});
test('garantiaSnapshotVenta REAL se conserva como snapshot, sin heredar cambios actuales del catálogo',()=>{
 const vm=require('node:vm'),context={window:{},prodData:{p:{codigo:'P',garantiaConfig:{estado:'si',meses:12,inicio:'instalacion',equipo:true,serie:true}}},ventasList:[],crypto:{randomUUID:()=> 'linea-ficticia-historica'}};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../js/modules/garantia-circuito.js'),'utf8'),context);
 const sale={items:[structuredClone(original)]};context.window.garantiaSnapshotVenta(sale);const raw=JSON.parse(JSON.stringify(sale.items[0])),item=material();item.origenVentaItem=structuredClone(raw);context.prodData.p.garantiaConfig.meses=24;Shape.validateMaterial(item,{originalSaleItem:raw});assert.equal(item.origenVentaItem.garantiaConfig.meses,12);assert.equal(item.origenVentaItem.garantiaLinea,'linea-ficticia-historica');assert.equal(raw.punit,original.punit);
});
test('las rutas exportadas sólo son hojas finitas, sin comodín arbitrario ni grants de contenedor',()=>{
 const leaves=Shape.scalarPaths(),seen=new Set();for(const leaf of leaves){const p=leaf.parts.join('/');assert(!seen.has(p));seen.add(p);assert(!['object','array'].includes(leaf.schema.type));assert(!leaf.parts.some(v=>v==='$any'||v==='$other'));assert(Object.isFrozen(leaf.parts));}
 for(const parent of ['proveedores','localReference','referenciaCompra','origenVentaItem'])assert(!seen.has(parent));assert(seen.has('proveedores/$provider/codigoProveedor'));assert(seen.has('origenVentaItem/costoUnitarioCompra'));
});
test('constructor REAL genera un material admitido sin alterar producto, proveedor ni venta',{skip:!fs.existsSync(builderFile)},()=>{
 const Builder=require(builderFile),args={item:structuredClone(original),index:0,product:{fbKey:'p',codigo:'P',nombre:'Producto ficticio',unidad:'Unidad',proveedores:[{nombre:'Proveedor ficticio',proveedorKey:'provider',precio:12.345,disponibilidad:'disponible',actualizado:'2020-01-02'}]},providers:[{fbKey:'provider',nombre:'Proveedor ficticio',activo:true,pais:'Argentina'}],stamp:100,actor:'admin_fixture'},before=structuredClone(args),item=Builder.build(args);
 assert.equal(Shape.validateMaterial(item,{originalSaleItem:args.item}),item);assert.deepEqual(args,before);assert.deepEqual(item.origenVentaItem,original);assert.equal(item.proveedores[0].costo,12.35);
});
const dtoFile=process.env.SV_PURCHASE_MATERIAL_DTO_FIXTURE;
test('manifiesto Business→Materializer→Wire REAL conserva el snapshot original',{skip:!dtoFile},()=>{
 const fixture=JSON.parse(fs.readFileSync(dtoFile)),entry=Object.entries(fixture.patch).find(([p])=>/^sisventas\/ventas\/[^/]+\/listaMaterialesId$/.test(p));assert(entry);const saleKey=entry[0].split('/')[2],listKey=entry[1],prefix='sisventas/listas_materiales/'+listKey+'/items/0/',item={};
 for(const [p,value]of Object.entries(fixture.patch)){if(!p.startsWith(prefix))continue;const parts=p.slice(prefix.length).split('/');let node=item;for(let i=0;i<parts.length-1;i++)node=node[parts[i]]??=(/^\d+$/.test(parts[i+1])?[]:{});node[parts.at(-1)]=structuredClone(value);}
 const before=structuredClone(item);assert.equal(Shape.validateMaterial(item,{originalSaleItem:fixture.initial.ventas[saleKey].items[item.linea]}),item);assert.deepEqual(item,before);
 const patterns=Shape.scalarPaths().map(x=>new RegExp('^'+x.parts.map(p=>p.startsWith('$')?'[0-9]+':p).join('/')+'$'));for(const p of Object.keys(fixture.patch).filter(p=>p.startsWith(prefix)))assert(patterns.some(re=>re.test(p.slice(prefix.length))),p);
});
test('todos los campos públicos de SVSaleCosts tienen forma explícita y stock sólo seis hojas conocidas',()=>{
 const Costs=require('../js/core/sale-costs.v1.js');for(const field of Costs.fields)assert(Object.hasOwn(Shape.snapshot,field),field);
 assert.deepEqual(Object.keys(Shape.snapshot.costoStockReferencia.fields),['orden','numero','fecha','cantidad','costoUnitario','cantidadFueraStock']);
 const item=material();item.origenVentaItem.costoStockReferencia={orden:'order',numero:'OC-1',fecha:123,cantidad:1,costoUnitario:0,cantidadFueraStock:1.5};Shape.validateMaterial(item);item.origenVentaItem.costoStockReferencia.arbitrary=1;review(()=>Shape.validateMaterial(item));
});
test('identidad mfix exige pareja completa y conserva ambos identificadores RAW',()=>{
 const item=material();Object.assign(item.origenVentaItem,{correccionMaterialId:'mfix_'+'a'.repeat(32),correccionMaterialOTKey:'ot_fixture'});const before=structuredClone(item);Shape.validateMaterial(item,{originalSaleItem:structuredClone(item.origenVentaItem)});assert.deepEqual(item,before);
 for(const mutate of [m=>delete m.origenVentaItem.correccionMaterialOTKey,m=>m.origenVentaItem.correccionMaterialOTKey='',m=>m.origenVentaItem.correccionMaterialId='mfix_invalid']){const next=structuredClone(before);mutate(next);review(()=>Shape.validateMaterial(next));}
});
const saleFixturesFile=process.env.SV_PURCHASE_SALE_FIXTURES||path.join(__dirname,'helpers/purchase-real-sale-item-fixtures.cjs');
test('SaleWriter/SaleCosts/Stock/garantía/corrección OT REALES producen snapshots admitidos íntegros',{skip:!fs.existsSync(saleFixturesFile)},()=>{
 const fixtures=require(saleFixturesFile).createFixtures(path.resolve(__dirname,'..'));assert.deepEqual(Object.keys(fixtures),['local','stock','corrected']);
 for(const [kind,raw]of Object.entries(fixtures)){const item=material();item.cantidadNecesaria=Number(raw.qty);item.cantidadComprar=Number(raw.qty);item.origenVentaItem=structuredClone(raw);const before=structuredClone(item);Shape.validateMaterial(item,{originalSaleItem:raw});assert.deepEqual(item,before,kind);assert.deepEqual(item.origenVentaItem,raw,kind);}
 assert.equal(fixtures.stock.costoStockReferencia.cantidad,1);assert.equal(fixtures.stock.costoStockReferencia.cantidadFueraStock,1);assert.equal(fixtures.stock.garantiaConfig.meses,12);assert.match(fixtures.corrected.correccionMaterialId,/^mfix_[a-f0-9]{32}$/);
});
test('la imagen del renglón se conserva como texto acotado y no sustituye la identidad',()=>{
 for(const imagenUrl of ['', 'https://example.invalid/foto.jpg', 'data:image/png;base64,iVBORw0KGgo=']){
  const item=material(),sale={...original,imagenUrl};
  item.origenVentaItem.imagenUrl=imagenUrl;
  const before=structuredClone(item);
  Shape.validateMaterial(item,{originalSaleItem:sale});
  assert.deepEqual(item,before);
  review(()=>Shape.validateMaterial(item,{originalSaleItem:{...sale,imagenUrl:imagenUrl+'cambio'}}));
 }
 for(const value of [{url:'a'},true,123,'a'.repeat(1048577)]){
  const item=material();item.origenVentaItem.imagenUrl=value;
  review(()=>Shape.validateMaterial(item,{originalSaleItem:structuredClone(item.origenVentaItem)}));
 }
});
test('metadatos del presupuesto convertido exigen igualdad con la venta',()=>{
 const fields={orden:1,precioActualizadoEn:0,precioVigencia:'sin_verificar',descripcionPersonalizada:'Cable',porcentajeVentaCompra:null};
 const item=material(),sale={...original,...fields};
 item.origenVentaItem=structuredClone(sale);
 Shape.validateMaterial(item,{originalSaleItem:sale});
 for(const [k,v] of Object.entries({orden:0,precioActualizadoEn:-1,precioVigencia:1,descripcionPersonalizada:{},porcentajeVentaCompra:false})){
  const invalid={...sale,[k]:v};
  review(()=>Shape.validateMaterial({...item,origenVentaItem:invalid},{originalSaleItem:invalid}));
  const missing={...sale};delete missing[k];
  review(()=>Shape.validateMaterial(item,{originalSaleItem:missing}));
 }
});
test('conversión preserva moneda y cotización originales incluidas referencias sin cotizar',()=>{
 for(const data of [{monedaOriginal:'ARS',precioUsdOriginal:0,cotizacionUsada:0,cotizacionTipo:''},
   {monedaOriginal:'USD',precioUsdOriginal:15.125,cotizacionUsada:1350.12,cotizacionTipo:'oficial'}]){
  const item=material(),sale={...original,...data};
  item.origenVentaItem=structuredClone(sale);
  Shape.validateMaterial(item,{originalSaleItem:sale});
  review(()=>Shape.validateMaterial(item,{originalSaleItem:{...sale,cotizacionUsada:1}}));
  for(const [field,bad] of Object.entries({monedaOriginal:{},precioUsdOriginal:-1,cotizacionUsada:'1500',cotizacionTipo:false})){
   const altered={...sale,[field]:bad};
   review(()=>Shape.validateMaterial({...item,origenVentaItem:altered},{originalSaleItem:altered}));
  }
 }
});
