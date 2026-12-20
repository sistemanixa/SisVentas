'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
function ui(){
 const list={},card={style:{}};
 const c={document:{getElementById:id=>id==='ppto-acciones-lista'?list:card},currentRole:'admin',tienePermiso:()=>true,escapeHTML:String,_pptoEliminacionEnCurso:()=>false,pptoEstaVencidoParaActualizar:()=>false};
 c.window=c;vm.createContext(c);
 for(const token of ['var ACCIONES_CONFIG =','var PPTO_ACCIONES =','function mostrarMenuPptoFlotante(','function renderAcciones(','function renderPptoAccionesTabla(','function pptoAccionPermitidaParaRol(']){
  const start=source.indexOf(token);assert.ok(start>=0);
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),c);
 }
 return p=>{
  const items=[];
  c.document.body={appendChild(){}};
  c.document.createElement=()=>({style:{},querySelector:()=>({}),appendChild(el){if(el.className==='ppto-menu-item')items.push(el.innerHTML)},setAttribute(){},addEventListener(){}});
  Object.assign(c,{buscarPptoPorRef:()=>p,cerrarMenuPptoGlobal(){},puedeEditarPresupuestoPermiso:()=>false});
  c.mostrarMenuPptoFlotante(p.fbKey,{getBoundingClientRect:()=>({right:80,bottom:10})});
  c.renderAcciones(p);return [c.renderPptoAccionesTabla(p),list.innerHTML,c.pptoAccionPermitidaParaRol(p,'convertir_venta'),items.join('')]};
}
const base={estado:'aprobado_int',fbKey:'demo'};
test('Tabla evita ofrecer eliminación vetada y conserva duplicar y visualizar',()=>{
 const render=ui();
 for(const link of [{estado:'convertido'},{ventaId:'V'},{ventaGeneradaId:'V'},{ventaFbKey:'v'},{ventaGeneradaFbKey:'v'}]){
  const [row,,,menu]=render({...base,...link});
  assert.doesNotMatch(menu,/Eliminar/);assert.doesNotMatch(row,/data-ppto-action="eliminar"/);assert.match(row,/data-budget-view/);assert.match(row,/data-ppto-action="duplicar"/);
 }
});
test('Detalle y ejecución no ofrecen reconvertir una venta identificada sólo por número generado',()=>{
 const [,html,allowed]=ui()({...base,ventaGeneradaId:'V'});
 assert.equal(allowed,false);assert.doesNotMatch(html,/convertir_venta/);
});
test('El origen histórico sin vínculo activo conserva las acciones autorizadas',()=>{
 const [row,html,allowed,menu]=ui()({...base,ventaOrigenFbKey:'historica'});
 assert.match(menu,/Eliminar/);assert.match(row,/data-ppto-action="eliminar"/);assert.equal(allowed,true);assert.match(html,/convertir_venta/);
});
