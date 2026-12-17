const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readActiveApp } = require('./helpers/active-app');

const source = readActiveApp().source;
const core = source.slice(
  source.indexOf('function _cobroNuevaClave('),
  source.indexOf('function _svMontoPagadoVenta(')
);

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function setup() {
  const db = {
    ventas:{
      v1:{id:'V-1',total:100,totalPagado:0,estadoPago:'pendiente_pago'},
      v2:{id:'V-2',total:200,totalPagado:0,estadoPago:'pendiente_pago'}
    },
    pagos:{}
  };
  const writes = [];
  const parts = path => String(path || '').replace(/^sisventas\/?/,'').split('/').filter(Boolean);
  const get = path => parts(path).reduce((value,key) => value == null ? null : value[key],db);
  const put = (path,value) => {
    const keys=parts(path);
    if (!keys.length) throw new Error('No se reemplaza la raíz en la prueba');
    let target=db;
    for (const key of keys.slice(0,-1)) target=target[key]||(target[key]={});
    if (value===null) delete target[keys.at(-1)];
    else target[keys.at(-1)]=clone(value);
  };
  const window = {
    SisVentas:{carga:{mostrar:()=>()=>{}}},
    fbDB:{},
    fbRef(_db,path){ return String(path || '').replace(/^sisventas\/?/,''); },
    async fbGet(path){ return {val:()=>clone(get(path))}; },
    async fbRunTransaction(path,fn){
      const next=fn(clone(get(path)));
      if (next===undefined) return {committed:false,snapshot:{val:()=>clone(get(path))}};
      put(path,next);
      return {committed:true,snapshot:{val:()=>clone(next)}};
    },
    fbOnDisconnect(){ return {remove:async()=>{},cancel:async()=>{}}; },
    async fbUpdate(_root,updates){
      writes.push(clone(updates));
      Object.entries(updates).forEach(([path,value])=>put(path,value));
    }
  };
  const context=vm.createContext({
    window, Date, Math, Object, Array, Promise, String, Number, parseFloat,
    currentUser:'Admin', _svModeloVentasV3Cache:{},
    ventaValidaParaMetricas:venta=>!venta.anulada,
    _svPagoValido:pago=>!pago.anulado,
    _svRegistroPerteneceVenta:(pago,venta)=>pago.ventaFbKey===venta.fbKey,
    _svResumenPagoLegacyVenta:venta=>Number(venta.totalPagado)||0,
    _svTotalVentaCanonico:venta=>Number(venta.total)||0
  });
  require('./helpers/app-functions.cjs').load(context,[]);
  vm.runInContext(core,context);
  return {context,db,writes,put,window};
}

test('Cobranzas registra pago, saldo y comprobante en una única escritura',async()=>{
  const t=setup();
  const doc={nombre:'pago.pdf',tipo:'application/pdf',data:'data:application/pdf;base64,AA==',ts:10};
  const result=await t.context.registrarCobrosCanonicos({
    grupoPago:'cobro_1',origen:'cobranzas',montoTotal:40,comprobante:doc,
    solicitudes:[{ventaFbKey:'v1',ventaId:'V-1',monto:40,pagoKey:'p1',pago:{fecha:'2026-09-23'}}]
  });
  assert.equal(result.length,1);
  assert.equal(t.writes.length,1);
  assert.equal(t.db.pagos.p1.origen,'cobranzas');
  assert.equal(t.db.pagos.p1.grupoPago,'cobro_1');
  assert.equal(t.db.pagos.p1.comprobanteRef,'cobro_1');
  assert.equal(t.db.pagos.p1.comprobanteAdjunto.data,undefined);
  assert.deepEqual(t.db.cobros_adjuntos.cobro_1,doc);
  assert.equal(t.db.ventas.v1.totalPagado,40);
  assert.equal(t.db.ventas.v1.estadoPago,'seniado');
});

test('Cuenta Corriente imputa un cobro agrupado a varias ventas y guarda un solo archivo',async()=>{
  const t=setup();
  const doc={nombre:'transferencia.jpg',tipo:'image/jpeg',data:'data:image/jpeg;base64,AA==',ts:20};
  await t.context.registrarCobrosCanonicos({
    grupoPago:'cc_1',origen:'cuenta_corriente',montoTotal:150,comprobante:doc,
    solicitudes:[
      {ventaFbKey:'v1',ventaId:'V-1',monto:100,pagoKey:'p1',pago:{}},
      {ventaFbKey:'v2',ventaId:'V-2',monto:50,pagoKey:'p2',pago:{}}
    ]
  });
  assert.equal(Object.keys(t.db.pagos).length,2);
  assert.equal(Object.keys(t.db.cobros_adjuntos).length,1);
  assert.equal(t.db.pagos.p1.comprobanteRef,'cc_1');
  assert.equal(t.db.pagos.p2.comprobanteRef,'cc_1');
  assert.equal(t.db.ventas.v1.estadoPago,'pago_total');
  assert.equal(t.db.ventas.v2.estadoPago,'seniado');
  assert.equal(t.db.ventas.v2.totalPagado,50);
});

test('reintentar el mismo grupo no duplica pagos ni vuelve a escribir',async()=>{
  const t=setup();
  const options={grupoPago:'reintento_1',origen:'venta',montoTotal:25,solicitudes:[{ventaFbKey:'v1',ventaId:'V-1',monto:25,pagoKey:'p1',pago:{}}]};
  await t.context.registrarCobrosCanonicos(options);
  const again=await t.context.registrarCobrosCanonicos(options);
  assert.equal(again.length,1);
  assert.equal(Object.keys(t.db.pagos).length,1);
  assert.equal(t.writes.length,1);
  assert.equal(t.db.ventas.v1.totalPagado,25);
});

test('un saldo modificado aborta pagos, venta, grupo y comprobante',async()=>{
  const t=setup();
  t.put('pagos/anterior',{ventaFbKey:'v1',monto:90});
  await assert.rejects(t.context.registrarCobrosCanonicos({
    grupoPago:'invalido_1',origen:'cuenta_corriente',montoTotal:20,
    comprobante:{nombre:'x.pdf',data:'data:application/pdf;base64,AA=='},
    solicitudes:[{ventaFbKey:'v1',ventaId:'V-1',monto:20,pagoKey:'p1',pago:{}}]
  }),/saldo/);
  assert.equal(t.writes.length,0);
  assert.equal(t.db.pagos.p1,undefined);
  assert.equal(t.db.cobros_grupos,undefined);
  assert.equal(t.db.cobros_adjuntos,undefined);
  assert.equal(t.db.ventas.v1.totalPagado,0);
  assert.equal(t.db.control_cobros,undefined);
});

test('la lectura conserva compatibilidad con las dos rutas históricas',()=>{
  const start=source.indexOf('function _cobroRutasComprobante(');
  const end=source.indexOf('async function verOAdjuntarDocumentoCobro(',start);
  const context=vm.createContext({});
  require('./helpers/app-functions.cjs').load(context,[]);
  vm.runInContext(source.slice(start,end),context);
  assert.deepEqual(Array.from(context._cobroRutasComprobante({fbKey:'p1'},'p1')),['sisventas/cobros_adjuntos/p1']);
  assert.deepEqual(Array.from(context._cobroRutasComprobante({fbKey:'p2',comprobanteCuenta:true,pagoCuentaGrupo:'cc_viejo'},'p2')),[
    'sisventas/cobros_adjuntos/p2','sisventas/cobros_cuenta_adjuntos/cc_viejo'
  ]);
  assert.deepEqual(Array.from(context._cobroRutasComprobante({fbKey:'p3',comprobanteRef:'grupo_nuevo'},'p3')),[
    'sisventas/cobros_adjuntos/grupo_nuevo','sisventas/cobros_adjuntos/p3'
  ]);
  assert.deepEqual(Array.from(context._cobroRutasComprobante(null,'cc_viejo')),[
    'sisventas/cobros_adjuntos/cc_viejo','sisventas/cobros_cuenta_adjuntos/cc_viejo'
  ]);
});

test('los pagos históricos de Cuenta Corriente muestran un comprobante compartido en Cobranzas',()=>{
  const start=source.indexOf('function _cobroPagoPorKey(');
  const end=source.indexOf('function _cobroMetaComprobante(',start);
  const context=vm.createContext({window:{_historialPagosCompleto:[]}});
  require('./helpers/app-functions.cjs').load(context,[]);
  vm.runInContext(source.slice(start,end),context);
  const rutasStart=source.indexOf('function _cobroRutasComprobante(');
  const rutasEnd=source.indexOf('async function verOAdjuntarDocumentoCobro(',rutasStart);
  vm.runInContext(source.slice(rutasStart,rutasEnd),context);
  const grupo='cc_1789994996945_v8cryr';
  const pagoVenta113={fbKey:'pago-113',venta:'#V-910113',origen:'cuenta_corriente',pagoCuentaGrupo:grupo,comprobanteCuenta:true};
  const pagoVenta123={fbKey:'pago-123',venta:'#V-910123',origen:'cuenta_corriente',pagoCuentaGrupo:grupo,comprobanteCuenta:true};
  assert.equal(context._cobroTieneComprobante(pagoVenta113),true);
  assert.equal(context._cobroTieneComprobante(pagoVenta123),true);
  const ruta113=Array.from(context._cobroRutasComprobante(pagoVenta113,pagoVenta113.fbKey));
  const ruta123=Array.from(context._cobroRutasComprobante(pagoVenta123,pagoVenta123.fbKey));
  assert.ok(ruta113.includes('sisventas/cobros_cuenta_adjuntos/'+grupo));
  assert.ok(ruta123.includes('sisventas/cobros_cuenta_adjuntos/'+grupo));
});

test('anular conserva el comprobante y recalcula pago y venta en una sola escritura',async()=>{
  const start=source.indexOf('var _cobrosAnulando =');
  assert.ok(start>=0);
  const end=source.indexOf('var _cobFiltroActual',start);
  const updates=[];
  let finishWrite,writeStarted,confirmaciones=0;
  const committed=new Promise(resolve=>{finishWrite=resolve;});
  const started=new Promise(resolve=>{writeStarted=resolve;});
  const atributos=new Map();
  const boton={dataset:{anularPago:'p1'},setAttribute:(name,value)=>atributos.set(name,value),removeAttribute:name=>atributos.delete(name)};
  const pago={fbKey:'p1',ventaFbKey:'v1',monto:40,comprobanteRef:'grupo_1'};
  const otro={fbKey:'p2',ventaFbKey:'v1',monto:10};
  const venta={fbKey:'v1',id:'V-1',total:100};
  const context=vm.createContext({
    window:{
      fbDB:{},_historialPagosCompleto:[pago,otro],
      tienePermiso:()=>true,
      fbRef:(_db,path)=>path,
      fbUpdate:async(_path,data)=>{updates.push(clone(data));writeStarted();await committed;}
    },
    Date,Object,currentUser:'Admin',_svModeloVentasV3Cache:{},
    document:{querySelectorAll:selector=>{assert.equal(selector,'#pagos-tbody [data-anular-pago]');return [boton];}},
    svConfirm:async()=>{confirmaciones++;return true;},svPrompt:async()=>'',notify:()=>{},
    _svResolverVentaRegistro:()=>venta,
    _svResumenPagoVentaDesdeLista:(_venta,pagos)=>{
      const pagado=pagos.filter(item=>!item.anulado).reduce((total,item)=>total+item.monto,0);
      return {pagado,estadoPago:pagado?'seniado':'pendiente_pago'};
    }
  });
  require('./helpers/app-functions.cjs').load(context,[]);
  vm.runInContext(source.slice(start,end),context);
  const anular=context.anularPago('p1');
  await Promise.race([started,anular]);
  const duplicado=context.anularPago('p1');
  try {
    assert.equal(boton.disabled,true);
    assert.equal(atributos.get('aria-busy'),'true');
    assert.match(boton.innerHTML,/sv-operation-spinner/);
  } finally {
    finishWrite();
    await Promise.all([anular,duplicado]);
  }
  assert.equal(confirmaciones,1);
  assert.equal(boton.disabled,false);
  assert.equal(atributos.has('aria-busy'),false);
  assert.match(boton.innerHTML,/ti-ban/);
  assert.equal(updates.length,1);
  assert.equal(updates[0]['pagos/p1/anulado'],true);
  assert.equal(updates[0]['pagos/p1/estado'],'anulado');
  assert.equal(updates[0]['ventas/v1/totalPagado'],10);
  assert.equal(updates[0]['ventas/v1/estadoPago'],'seniado');
  assert.equal(Object.keys(updates[0]).some(path=>path.includes('cobros_adjuntos')),false);
});

test('Detalle, Cobranzas y Cuenta Corriente muestran el comprobante mediante el lector común',()=>{
  assert.match(source,/verOAdjuntarDocumentoCobro\(\\'\'\+escapeHTML\(p\.fbKey\)/);
  assert.match(source,/function _ccBotonesComprobantes[\s\S]*verOAdjuntarDocumentoCobro/);
  assert.match(source,/var comprobantePagoBtn = p\.fbKey[\s\S]*verOAdjuntarDocumentoCobro/);
});

test('el origen identifica Detalle, Cobranzas y Cuenta Corriente sin cambiar el modelo',()=>{
  assert.match(source,/irACobranzasConVenta\(this\.dataset\.vid,\\'venta\\'\)/);
  const nodes={},sale={fbKey:'ppto_42',id:'V-42',cliente:'Elegido',total:100,totalPagado:10};
  const c={ventasList:[{...sale,fbKey:'otro42',id:'VF-42'},sale],currentUserUid:'a',fbAuth:{currentUser:{uid:'a'}},fbDB:{},
    document:{querySelector:()=>null,getElementById:id=>nodes[id]??={value:'',style:{},focus(){}}},
    showPage(){},_svEsPaginaActiva:id=>id==='cobranzas',_hide(){},_setMontoInput(){},iniciarMonedaCobranza(){},
    _cobroReiniciarIntento(){},_svTotalVentaCanonico:v=>v.total,_svMontoPagadoVenta:v=>v.totalPagado,svFechaLocalISO:()=>'2026-12-17'};
  c.window=c;
  require('./helpers/app-functions.cjs').load(c,['svCapturarContextoOperacion','irACobranzasConVenta','selVentaCob']);
  c.irACobranzasConVenta(sale.id,'venta');
  assert.equal(c._cobOrigenVentaId,sale.fbKey);
  assert.equal(c._svVueltaCobro.key,sale.fbKey);
  assert.equal(nodes['cob-venta']._svCobroOrigen.key,sale.fbKey);
  assert.equal(nodes['cob-venta'].value,sale.id);
  c.irACobranzasConVenta(sale.fbKey,'cobranzas');
  assert.equal(c._cobOrigenVentaId,null);
  assert.equal(c._svVueltaCobro,null);
  assert.equal(nodes['cob-venta']._svCobroOrigen.key,sale.fbKey);
  assert.match(source,/origen:\s+window\._cobOrigenVentaId \? 'venta' : 'cobranzas'/);
  assert.match(source,/origen:'cuenta_corriente'/);
});

test('dos cobros consecutivos saldan incluso los cuarenta centavos restantes',async()=>{
 const t=setup();
 for (const [grupo,monto] of [['primero',99.6],['segundo',0.4]]) {
  await t.context.registrarCobrosCanonicos({grupoPago:grupo,solicitudes:[{ventaFbKey:'v1',monto,pagoKey:grupo}]});
  assert.equal(t.db.control_cobros,undefined);
 }
 assert.equal(t.db.ventas.v1.totalPagado,100);
 assert.equal(t.db.ventas.v1.estadoPago,'pago_total');
 assert.equal(Object.keys(t.db.pagos).length,2);
 assert.ok(t.writes.every(write=>write.control_cobros===null));
});

test('un error de cancelacion de desconexion no deja bloqueado un pago confirmado',async()=>{
 const t=setup();
 t.window.fbOnDisconnect=()=>({remove:async()=>{},cancel:async()=>{throw Error('desconexion');}});
 const options={grupoPago:'confirmado',solicitudes:[{ventaFbKey:'v1',monto:40,pagoKey:'p1'}]};
 await assert.rejects(t.context.registrarCobrosCanonicos(options),/desconexion/);
 assert.equal(t.db.control_cobros,undefined);
 await t.context.registrarCobrosCanonicos(options);
 assert.equal(Object.keys(t.db.pagos).length,1);
});

test('libera tras un fallo aunque la transaccion comience con cache vacia',async()=>{
 const t=setup(); const tx=t.window.fbRunTransaction;
 let calls=0;
 t.window.fbRunTransaction=async(path,fn)=>{
  if(++calls===2) assert.equal(fn(null),null,'debe consultar al servidor, no abortar');
  return tx(path,fn);
 };
 await assert.rejects(t.context.registrarCobrosCanonicos({grupoPago:'fallido',solicitudes:[{ventaFbKey:'v1',monto:101}]}),/saldo/);
 assert.equal(t.db.control_cobros,undefined);
});

test('no borra el bloqueo de otra operacion activa',async()=>{
 const t=setup();
 t.window.fbUpdate=async()=>{t.put('control_cobros',{token:'otro',ts:Date.now()});throw Error('conexion');};
 await assert.rejects(t.context.registrarCobrosCanonicos({grupoPago:'propio',solicitudes:[{ventaFbKey:'v1',monto:40}]}),/conexion/);
 assert.equal(t.db.control_cobros.token,'otro');
 await assert.rejects(t.context.registrarCobrosCanonicos({grupoPago:'siguiente',solicitudes:[{ventaFbKey:'v1',monto:40}]}),/otro cobro/);
 assert.equal(Object.keys(t.db.pagos).length,0);
});
