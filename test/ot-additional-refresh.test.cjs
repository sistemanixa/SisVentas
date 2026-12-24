const vm=require('node:vm'),fs=require('node:fs'),test=require('node:test'),a=require('node:assert/strict');
const {source:s,index}=require('./helpers/active-app').readActiveApp(),{functionSource}=require('./helpers/app-functions.cjs');
const origin=require('../js/core/ot-sale-origin.v1'),money=require('../js/core/commercial-money.v1');
const service={cod:'SRV',desc:'Mano de obra',qty:1,punit:100,sub:100,costoUnitarioCompra:37};
function db(){return {ot:{id:'OT1',estado:'completada',ventaId:'V1',ventaFbKey:'sale',tecnico:'A'},sale:{id:'V1',items:[structuredClone(service)],total:100,subtotal:100,conIva:false},commits:0}}
function part(l,r){let i=s.indexOf(l),j=s.indexOf(r,i+1);a.ok(i>=0&&j>i);return s.slice(i,j)}
const paint='var otCerrada=otEstaCerrada(ot);'+part('var agregarProductosOT =','var conformidadGuardada =')+part('var materiales = [];\n    var materialesDerivados = false;', '    otRenderProductosAdicionales(');
async function setup(b,role='admin',allowed=true){
 const ot={...structuredClone(b.ot),fbKey:'ot'},el={},events={},notes=[],reads=[],openings=[];
 for(const id of ['page-ordentrabajo','ot-detalle-view','ot-materiales','ot-btn-agregar-productos','ot-btn-venta-original','ot-btn-venta-nueva','ot-selector-prod-modal','ot-productos-cerrada-aviso','ot-sel-prod-carrito','ot-btn-entregar-materiales','ot-adicional-instalado-opcion'])el[id]={style:{},isConnected:true,classList:{contains:()=>true}};
 const c={ot,otData:[ot],otActualId:'ot',origenOT:'venta',prodData:{srv:{codigo:'SRV',esManoDeObra:true},p:{fbKey:'p',codigo:'P',nombre:'Camara',unidad:'Unidad'}},currentUser:'Ficticio',currentUserUid:'u',currentRole:role,PERMISOS_ROLES:{[role]:{indiceRevision:1}},fbAuth:{currentUser:{uid:'u'}},fbDB:{},FB_PATHS:{ordenesTrabajo:'sisventas/ordenes_trabajo'},crypto:require('node:crypto').webcrypto,
 document:{hidden:false,getElementById:k=>el[k],addEventListener:(k,f)=>(events[k]??=[]).push(f)},svPuedeLeerDominio:()=>allowed,fbRef:(_,p)=>p,fbGet:async p=>{reads.push(p);a.ok(['sisventas/ordenes_trabajo/ot','sisventas/ventas/sale'].includes(p),p);return {val:()=>structuredClone(p.endsWith('/ot')?b.ot:b.sale)}},
 tienePermiso:k=>['ot.corregirMateriales','ventas.editar','ot.entregarMateriales'].includes(k),permisoModulo:k=>['ordentrabajo','venta'].includes(k),_buscarVentaCanonicaReclamo:()=>null,SVCommercialMoney:money,
 notify:m=>notes.push(m),_otCarritoAdicional:[],_otGuardandoDestinoAdicional:false,_svProductSelectionSequence:0,escapeHTML:String,imagenProductoItemHTML:()=>'',setTimeout(){},_svCargarCatalogoSelectorAnterior(){},otFiltrarSelectorProductos(){},precioVentaCanonicoProducto:()=>({precioARS:999}),verificarSeleccionProductoClasico:async o=>{a.equal(o.consumer,'ot-adicional');a.equal(o.getContext().otKey,'ot');o.onAdd({selection:{productKey:'p'},code:'P',name:'Camara',unit:'Unidad',quote:{amount:25,currency:'ARS',basis:'unit-sale'},checkedAt:1})},
 _redondearPrecioActual:n=>Math.round(n*100)/100,svFechaLocalISO:()=> '2026-12-16',_svMontoPagadoVenta:v=>v.totalPagado||0,SisVentas:{carga:{mostrar:()=>()=>{}}},verOT:key=>openings.push(key),
 SVSaleWriter:{async commit(x){a.equal(x.key,'sale');a.deepEqual(x.baseline,b.sale);a.deepEqual(x.relatedBaselines['sisventas/ordenes_trabajo/ot'],b.ot);
 const update=structuredClone(x.related);a.deepEqual(Object.keys(update).sort(),['sisventas/ordenes_trabajo/ot/audit','sisventas/ordenes_trabajo/ot/materiales']);
 for(const [k,v] of Object.entries(update))b.ot[k.split('/').at(-1)]=v;Object.assign(b.sale,structuredClone(x.record));b.commits++}}};
 c.window=c;vm.createContext(c);
 for(const n of ['otEstadoNormalizado','otEstaCerrada','otPuedeCorregirProductos','otBuscarVentaOrigen','otNormalizarMateriales','otAbrirSelectorProductos','otCargarVentaDestinoAdicional','otActualizarAccionesDestinoAdicional','otCerrarSelectorProductos','otAgregarAlCarrito','otRenderCarritoAdicional','otCarritoCant','otItemsCorreccionCerrada','otMaterialesConAdicionales','otDetalleCarritoAdicional','otFinalizarCargaAdicional','otGuardarCorreccionProductos','otOriginalesDeConfirmacion','_svCargaOperacion_otGuardarCorreccionProductos','otConfirmarProductosAdicionales','_svCargaOperacion_otConfirmarProductosAdicionales','spVentaTieneDefinicionComercial','_svProductSelectionScope','svCapturarContextoOperacion','_svVerifiedQuote'])vm.runInContext(functionSource(n),c);
 for(const f of ['ot-material-rows.v1','ot-material-custody'])vm.runInContext(fs.readFileSync('js/modules/'+f+'.js','utf8'),c);
 c.SVOTSaleOrigin=origin.create(c);await c.SVOTSaleOrigin.open(ot);
 const draw=()=>vm.runInContext(paint,c);draw();
 return {c,ot,el,notes,reads,openings,draw,refresh:()=>events['sisventas:data-state-changed'].forEach(f=>f())};
}
test('completada: botón, carrito, venta original, reapertura y nueva sesión',async()=>{
 const b=db(),{c,el,ot,notes,draw,refresh,openings}=await setup(b);
 a.equal(el['ot-btn-agregar-productos'].style.display,'');a.equal(ot.materiales,undefined);refresh();draw();a.equal(ot.materiales,undefined);
 c.otAbrirSelectorProductos();a.equal(el['ot-btn-venta-nueva'].style.display,'none');a.equal(el['ot-btn-venta-original'].disabled,false);
 await c.otAgregarAlCarrito('p');c.otCarritoCant(0,2);a.match(el['ot-sel-prod-carrito'].innerHTML,/\$50/);
 await c.otConfirmarProductosAdicionales();a.equal(b.commits,1,notes.join('|'));a.deepEqual(openings,['ot']);a.equal(c._otCarritoAdicional.length,0);
 a.equal(el['ot-selector-prod-modal'].style.display,'none');a.equal(b.ot.estado,'completada');a.equal(b.ot.materiales.length,1);a.equal(b.ot.materiales[0].entregada,0);a.equal(b.ot.materiales[0].instalada,0);
 a.equal(b.sale.total,150);a.deepEqual(b.sale.items[0],service);
 const after=structuredClone(b),again=await setup(b);again.refresh();again.draw();a.match(again.el['ot-materiales'].innerHTML,/Camara/);a.deepEqual(b,after);
});
test('origen restringido y técnico',async()=>{const b=db(),f=await setup(b,'admin',false);f.c.otAbrirSelectorProductos();a.equal(f.el['ot-btn-venta-original'].disabled,true);a.equal(f.reads.length,0);const g=await setup(b,'tecnico',false);a.equal(g.el['ot-btn-agregar-productos'].style.display,'none');g.c.otAbrirSelectorProductos();a.notEqual(g.el['ot-selector-prod-modal'].style.display,'flex');a.equal(b.commits,0)});
test('fila física derivada permanece tras data-state-changed',async()=>{const b=db();b.sale.items.push({cod:'P',desc:'Camara',qty:1,punit:25,sub:25});const f=await setup(b);a.match(f.el['ot-materiales'].innerHTML,/Camara/);f.refresh();a.match(f.el['ot-materiales'].innerHTML,/Camara/);});
