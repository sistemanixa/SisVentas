const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('js/modules/purchase-orders.js', 'utf8');

function loadModule() {
  const products = [
    { fbKey:'prod-a', codigo:'A', nombre:'Producto A', proveedores:[{nombre:'Proveedor Uno', proveedorKey:'p1', precio:100, sinIva:true, url:'https://proveedor.test/a'}] },
    { fbKey:'prod-b', codigo:'B', nombre:'Producto B', proveedores:[{nombre:'Proveedor Dos', proveedorKey:'p2', precio:200, sinIva:true, url:'https://proveedor.test/b'}] },
    { fbKey:'servicio', codigo:'MO', nombre:'Instalación y configuración remota', categoria:'Mano de obra', proveedores:[] }
  ];
  const window = {
    prodData:Object.fromEntries(products.map(product => [product.fbKey, product])),
    proveedoresData:[{fbKey:'p1',nombre:'Proveedor Uno'},{fbKey:'p2',nombre:'Proveedor Dos'}],
    proveedoresVinculadosProducto:product => product.proveedores,
    esProductoManoDeObra:() => false
  };
  const sandbox = {
    window,
    document:{addEventListener(){}},
    console,
    Date,
    Object,
    Array,
    String,
    Number,
    Math,
    JSON,
    Promise,
    setTimeout
  };
  vm.runInNewContext(source, sandbox);
  return window.SisVentasCompras;
}

test('la lista vuelve al orden vigente de la venta y conserva decisiones por producto', () => {
  const purchases = loadModule();
  const list = {
    estado:'preparacion',
    ordenesIds:[],
    items:[
      {productoKey:'prod-b',codigo:'B',descripcion:'Producto B',cantidadNecesaria:1,incluir:true,usarExistente:0,cantidadComprar:1,proveedor:'Proveedor Dos',proveedorKey:'p2',costoUnitario:242},
      {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',cantidadNecesaria:1,incluir:true,usarExistente:1,cantidadComprar:0,proveedor:'Proveedor Uno',proveedorKey:'p1',costoUnitario:121}
    ]
  };
  const sale = {items:[{productoKey:'prod-a',cod:'A',desc:'Producto A',qty:3},{productoKey:'prod-b',cod:'B',desc:'Producto B',qty:2}]};
  assert.equal(purchases.syncListItemsWithSale(list, sale), true);
  assert.deepEqual(list.items.map(item => item.codigo), ['A','B']);
  assert.equal(list.items[0].usarExistente, 1);
  assert.equal(list.items[0].cantidadComprar, 2);
  assert.equal(list.items[0].proveedorKey, 'p1');
  assert.equal(list.items[0].proveedorUrl, 'https://proveedor.test/a');
});

test('la interfaz permite agrupar sin reemplazar el orden y exporta un xlsx con hipervínculos', () => {
  assert.match(source, /Agrupar por proveedor/);
  assert.match(source, /Desagrupar/);
  assert.match(source, /Exportar Excel/);
  assert.match(source, /window\.XLSX\.utils\.aoa_to_sheet/);
  assert.match(source, /linkCell\.l = \{ Target: linkCell\.v/);
  assert.match(source, /window\.SisVentas\.prepareResizablePage\(body\)/);
  assert.match(source, /\.xlsx'/);
});

test('cada proveedor seleccionado conserva su URL en la lista y en la orden generada', () => {
  const Materials = require('../cotizador/purchase-material-decisions-plan');
  const Local = require('../cotizador/purchase-local-order-generation-plan');
  const Confirm = require('../cotizador/purchase-confirmation-plan');
  const Read = require('../cotizador/operational-read-model');
  const originalUrl = '  https://proveedor.test/oferta-historica  ';
  const alternateUrl = 'https://proveedor.test/oferta-b';
  const list = {fbKey:'list',estado:'preparacion',ventaFbKey:'sale',ventaId:'V1',items:[
    {linea:0,productoKey:'prod-a',codigo:'A',cantidadNecesaria:1,proveedorKey:'p1',proveedor:'Uno',
      proveedorUrl:originalUrl,proveedores:[{proveedorKey:'p1',url:'https://proveedor.test/oferta-mas-nueva'}]},
    {linea:1,productoKey:'prod-b',codigo:'B',cantidadNecesaria:2,proveedorKey:'p1',proveedor:'Uno',
      proveedorUrl:'https://proveedor.test/oferta-anterior',proveedores:[{proveedorKey:'p2',url:alternateUrl}]}
  ]};
  const providers = {p1:{nombre:'Uno'},p2:{nombre:'Dos'},p3:{nombre:'Tres'}};
  const decisions = list.items.map((_,index)=>({index,include:true,existing:0,providerKey:index?'p2':'p1',unitCost:index?10.125:19}));
  const saved = Materials.plan({list,decisions,providers,stamp:100,actor:'admin'});
  const read = Read.summary('listas_materiales',saved);
  assert.deepEqual(read.items.map(row=>[row.proveedorKey,row.proveedorUrl,row.costoUnitario]), [
    ['p1',originalUrl,19],['p2',alternateUrl,10.125]
  ]);
  const purchases = loadModule();
  purchases.state.groupMaterialsByProvider = false;
  const exported = purchases.buildMaterialExportRows(read).rows;
  assert.deepEqual(Array.from(exported).slice(1).map(row=>[row[2],row[10]]), [['A',originalUrl.trim()],['B',alternateUrl]]);
  const context = {stamp:100,date:'2026-12-05',actor:'admin'};
  const keys = Object.fromEntries(Local.plan(saved,context).map(order=>[order.fbKey,null]));
  const confirmed = Confirm.plan({...context,operationId:'operation',listKey:'list',list:saved,orders:keys,
    sales:{sale:{id:'V1',items:[{cod:'A',qty:1,punit:20,sub:20},{cod:'B',qty:2,punit:20,sub:40}],total:60}},
    inventory:{'prod-a':null,'prod-b':null}});
  const readOrders = Object.values(confirmed.orders).map(order=>Read.summary('ordenes',order));
  assert.deepEqual(readOrders.map(order=>[order.proveedorKey,order.items[0].proveedorUrl]),[['p1',originalUrl],['p2',alternateUrl]]);
  assert.deepEqual(confirmed.list.compraConfirmacion.ordenes.map(order=>order.items[0].proveedorUrl),[originalUrl,alternateUrl]);
  assert.equal(list.items[1].proveedorKey,'p1');

  const opaqueHistorical = {...list.items[0],proveedorUrl:'enlace histórico sin formato web'};
  const opaqueList = {...list,items:[opaqueHistorical,list.items[1]]};
  const preserved = Materials.plan({list:opaqueList,decisions,providers,stamp:100,actor:'admin'});
  assert.equal(preserved.items[0].proveedorUrl,opaqueHistorical.proveedorUrl);
  assert.equal(Local.plan(preserved,context)[0].items[0].proveedorUrl,opaqueHistorical.proveedorUrl);
  assert.equal(purchases.buildMaterialExportRows(preserved).rows.find(row=>row[2]==='A')[10],'');
  for (const malformed of [null,{url:originalUrl},'x'.repeat(4097)]) {
    const malformedList = {...list,items:[{...opaqueHistorical,proveedorUrl:malformed},list.items[1]]};
    assert.throws(()=>Materials.plan({list:malformedList,decisions,providers,stamp:100,actor:'admin'}),{code:'SV_PURCHASE_MATERIALS_REVIEW'});
    assert.throws(()=>Local.plan({...saved,items:[{...saved.items[0],proveedorUrl:malformed},saved.items[1]]},context),{code:'SV_PURCHASE_MATERIALS_REVIEW'});
    assert.equal(malformedList.items[0].proveedorUrl,malformed);
  }

  decisions[1].providerKey='p3';
  const unlinked = Materials.plan({list,decisions,providers,stamp:100,actor:'admin'});
  assert.equal(unlinked.items[1].proveedorUrl,'');
  assert.equal(Local.plan(unlinked,context).find(order=>order.proveedorKey==='p3').items[0].proveedorUrl,undefined);
  decisions[1].proveedorUrl='https://otra-oferta.test/ajena';
  assert.throws(()=>Materials.plan({list,decisions,providers,stamp:100,actor:'admin'}),{code:'SV_PURCHASE_MATERIALS_REVIEW'});
  assert.match(source, /Abrir link de compra/);
});

test('puede volver a aplicar el proveedor recomendado actual a toda la lista', () => {
  const purchases = loadModule();
  const list = {items:[
    {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',incluir:false,cantidadComprar:0,proveedor:'Proveedor Dos',proveedorKey:'p2',proveedorUrl:'https://proveedor.test/b',costoUnitario:242},
    {productoKey:'prod-b',codigo:'B',descripcion:'Producto B',incluir:true,cantidadComprar:2,proveedor:'Proveedor Uno',proveedorKey:'p1',proveedorUrl:'https://proveedor.test/a',costoUnitario:121},
    {productoKey:'servicio',codigo:'MO',descripcion:'Instalación remota',esManoDeObra:true,incluir:false,cantidadComprar:0,proveedor:'',costoUnitario:0}
  ]};
  const result = purchases.applyRecommendedProviders(list);
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {reviewed:2,applied:2,changed:2,unavailable:0});
  assert.equal(list.items[0].proveedorKey, 'p1');
  assert.equal(list.items[0].proveedorUrl, 'https://proveedor.test/a');
  assert.equal(list.items[0].costoUnitario, 121);
  assert.equal(list.items[0].incluir, false);
  assert.equal(list.items[0].cantidadComprar, 0);
  assert.equal(list.items[1].proveedorKey, 'p2');
  assert.equal(list.items[2].proveedor, '');
  assert.match(source, /Poner todos en recomendado/);
  assert.match(source, /Guardando recomendados/);
  assert.match(source, /saveCurrentList\(true\)\.then/);
  assert.match(source, /Proveedor recomendado aplicado y guardado/);
});

test('la mano de obra se excluye de la lista aun cuando estaba guardada anteriormente', () => {
  const purchases = loadModule();
  const list = {
    estado:'preparacion',
    ordenesIds:[],
    items:[
      {productoKey:'servicio',codigo:'MO',descripcion:'Instalación y configuración remota',cantidadNecesaria:1,incluir:true,cantidadComprar:1},
      {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',cantidadNecesaria:2,incluir:true,cantidadComprar:2,proveedor:'Proveedor Uno',proveedorKey:'p1'}
    ]
  };
  const sale = {items:[
    {productoKey:'servicio',cod:'MO',desc:'Instalación y configuración remota',qty:1},
    {productoKey:'prod-a',cod:'A',desc:'Producto A',qty:2}
  ]};
  assert.equal(purchases.syncListItemsWithSale(list, sale), true);
  assert.deepEqual(Array.from(list.items, item => item.codigo), ['A']);
  assert.equal(purchases.isPurchasableMaterialItem({productoKey:'servicio',codigo:'MO',descripcion:'Instalación y configuración remota'}), false);
});

test('la exportación agrupada replica los grupos visibles y mantiene el orden original dentro de cada proveedor', () => {
  const purchases = loadModule();
  purchases.state.groupMaterialsByProvider = true;
  const list = {items:[
    {linea:0,productoKey:'prod-b',codigo:'B',descripcion:'Producto B',cantidadNecesaria:1,incluir:true,cantidadComprar:1,proveedor:'Proveedor Dos',proveedorKey:'p2',costoUnitario:242},
    {linea:1,productoKey:'servicio',codigo:'MO',descripcion:'Instalación remota',cantidadNecesaria:1,incluir:true,cantidadComprar:1},
    {linea:2,productoKey:'prod-a',codigo:'A',descripcion:'Producto A',cantidadNecesaria:1,incluir:true,cantidadComprar:1,proveedor:'Proveedor Uno',proveedorKey:'p1',costoUnitario:121}
  ]};
  const exported = purchases.buildMaterialExportRows(list);
  assert.deepEqual(Array.from(exported.rows, row => row[0]), ['Orden venta','Proveedor: Proveedor Dos',1,'Proveedor: Proveedor Uno',3]);
  assert.deepEqual(Array.from(exported.groupRows), [2,4]);
  assert.equal(exported.rows.some(row => row.includes('MO')), false);
});

test('el pedido para WhatsApp conserva negritas, enlaces y crea un bloque por proveedor', () => {
  const purchases = loadModule();
  const text = purchases.buildWhatsAppOrderText({items:[
    {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',incluir:true,cantidadComprar:1,proveedor:'Proveedor Uno',proveedorKey:'p1',proveedorUrl:'https://proveedor.test/a'},
    {productoKey:'prod-b',codigo:'B',descripcion:'Producto B',incluir:true,cantidadComprar:2,proveedor:'Proveedor Dos',proveedorKey:'p2',proveedorUrl:'https://proveedor.test/b'},
    {productoKey:'prod-a',codigo:'A2',descripcion:'Producto A dos',incluir:true,cantidadComprar:3,proveedor:'Proveedor Uno',proveedorKey:'p1',proveedorUrl:'https://proveedor.test/a2'},
    {productoKey:'servicio',codigo:'MO',descripcion:'Instalación remota',incluir:true,cantidadComprar:1,proveedor:'Proveedor Uno',proveedorUrl:'https://proveedor.test/mo'}
  ]});
  assert.equal(text,
    '*PEDIDO – PROVEEDOR UNO*\n\n' +
    '*1 x A*\nProducto A\nhttps://proveedor.test/a\n\n' +
    '*3 x A2*\nProducto A dos\nhttps://proveedor.test/a2\n\n\n' +
    '*PEDIDO – PROVEEDOR DOS*\n\n' +
    '*2 x B*\nProducto B\nhttps://proveedor.test/b'
  );
  assert.doesNotMatch(text, /Instalación remota|\/mo/);
  assert.equal(purchases.buildWhatsAppOrderText({items:[
    {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',incluir:true,cantidadComprar:1,proveedor:'Proveedor Uno',proveedorKey:'p1',proveedorUrl:'https://proveedor.test/a'},
    {productoKey:'prod-b',codigo:'B',descripcion:'Producto B',incluir:true,cantidadComprar:2,proveedor:'Proveedor Dos',proveedorKey:'p2',proveedorUrl:'https://proveedor.test/b'}
  ]}, 'p2'), '*PEDIDO – PROVEEDOR DOS*\n\n*2 x B*\nProducto B\nhttps://proveedor.test/b');
  assert.match(source, /Copiar pedido para WhatsApp/);
  assert.match(source, /Copiar para WhatsApp/);
  assert.match(source, /Pedido para WhatsApp copiado/);
});

test('el encabezado agrupado calcula productos, unidades y total de cada proveedor', () => {
  const purchases = loadModule();
  const list = {items:[
    {productoKey:'prod-a',codigo:'A',incluir:true,cantidadComprar:2,proveedor:'Proveedor Uno',proveedorKey:'p1',costoUnitario:100},
    {productoKey:'prod-a',codigo:'A2',incluir:true,cantidadComprar:3,proveedor:'Proveedor Uno',proveedorKey:'p1',costoUnitario:50},
    {productoKey:'prod-b',codigo:'B',incluir:true,cantidadComprar:4,proveedor:'Proveedor Dos',proveedorKey:'p2',costoUnitario:200},
    {productoKey:'servicio',codigo:'MO',incluir:true,cantidadComprar:8,proveedor:'Proveedor Uno',proveedorKey:'p1',costoUnitario:999}
  ]};
  assert.deepEqual(JSON.parse(JSON.stringify(purchases.purchaseSummaryForProvider(list, 'p1'))), {items:2,units:5,total:350});
  assert.match(source, /productos · .* unidades · Total/);
  assert.match(source, /oc-material-table/);
  assert.match(source, /data-label="Proveedor"/);
  assert.match(source, /data-sv-mobile-cards="off"/);
});

test('el pedido para WhatsApp exige proveedor y URL en cada material seleccionado', () => {
  const purchases = loadModule();
  assert.throws(() => purchases.buildWhatsAppOrderText({items:[
    {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',incluir:true,cantidadComprar:1,proveedor:'',proveedorUrl:''}
  ]}), /Elegí un proveedor/);
  assert.throws(() => purchases.buildWhatsAppOrderText({items:[
    {productoKey:'prod-a',codigo:'A',descripcion:'Producto A',incluir:true,cantidadComprar:1,proveedor:'Proveedor Uno',proveedorUrl:''}
  ]}), /Falta el link de compra de A/);
});

test('los extras se agrupan en el pedido y Excel, incluso si repiten un producto de la venta', () => {
  const purchases = loadModule();
  const list = {items:[
    {productoKey:'prod-a',codigo:'A',descripcion:'Para la venta',incluir:true,cantidadComprar:1,cantidadNecesaria:1,proveedor:'Proveedor Uno',proveedorKey:'p1',proveedorUrl:'https://proveedor.test/a',costoUnitario:100}
  ],simuladorParaguay:{chosen:'remote',parameters:{usd:1000,usdt:1100,extraLogisticsUSD:10},extras:[
    {productKey:'prod-a',code:'A',description:'Extra del mismo producto',provider:'Proveedor Uno',providerKey:'p1',qty:3,usd:8},
    {productKey:'prod-b',code:'B',description:'Extra de otro proveedor',provider:'Proveedor Dos',providerKey:'p2',providerUrl:'https://proveedor.test/b-negociado',qty:2,usd:5}
  ]}};
  const before = JSON.stringify(list);
  const extras = purchases.extraMaterialItems(list);
  assert.equal(extras.length,2);
  assert.equal(extras[0].destino,'stock');
  assert.equal(extras[0].cantidadComprar,3);
  assert.equal(Object.hasOwn(extras[0],'proveedorUrl'),false);
  assert.equal(extras[1].proveedorUrl,'https://proveedor.test/b-negociado');
  assert.equal(extras.reduce((s,i)=>s+i.cantidadComprar*i.costoUnitario,0),47400);
  const text = purchases.buildWhatsAppOrderText(list);
  assert.match(text,/\*1 x A\*\nPara la venta/);
  assert.match(text,/\*Extras · stock general\*\n\n\*3 x A\*\nExtra del mismo producto\nhttps:\/\/proveedor.test\/a/);
  assert.match(text,/\*2 x B\*\nExtra de otro proveedor\nhttps:\/\/proveedor.test\/b-negociado/);
  assert.doesNotMatch(purchases.buildWhatsAppOrderText(list,'p2'), /Para la venta|Extra del mismo producto/);
  for (const grouped of [true,false]) {
    purchases.state.groupMaterialsByProvider=grouped;
    const exported=purchases.buildMaterialExportRows(list);
    const header=exported.rows.findIndex(row=>row[0]==='Extras · stock general');
    assert.ok(header>0);
    assert.ok(exported.groupRows.includes(header+1));
    assert.deepEqual(Array.from(exported.rows.slice(header+1),row=>[row[0],row[2],row[6]]),[['Extra','A',3],['Extra','B',2]]);
    assert.equal(exported.rows[header+1][10],'https://proveedor.test/a');
  }
  assert.equal(JSON.stringify(list),before,'Mostrar/exportar no modifica la venta, la simulación ni el stock');
});

test('una lista sólo de extras conserva sus productos, costos y enlaces al reabrirla', () => {
  const purchases=loadModule();
  const list=JSON.parse(JSON.stringify({items:[],simuladorParaguay:{chosen:'onsite',parameters:{usd:1000,usdt:1100,extraLogisticsUSD:2},extras:[
    {productKey:'prod-a',code:'A',description:'Stock',provider:'Proveedor Uno',providerKey:'p1',qty:2,usd:10}
  ]}}));
  assert.equal(purchases.extraMaterialItems(list)[0].costoUnitario,11000);
  assert.match(purchases.buildWhatsAppOrderText(list),/Extras · stock general/);
  assert.equal(purchases.buildMaterialExportRows(list).rows.length,3);
  list.simuladorParaguay.extras=[];
  assert.equal(purchases.buildMaterialExportRows(list).rows.length,1);
  assert.throws(()=>purchases.buildWhatsAppOrderText(list),/No hay materiales/);
});
