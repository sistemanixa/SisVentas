'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(file){
 const source=fs.readFileSync(require.resolve('./'+file),'utf8');
 const end=source.search(/^test\('/m);
 a.ok(end>0);
 return vm.compileFunction(source.slice(0,end)+'\nreturn fixture();',['require'])(require);
}
const ids=['dash-ultimas-ventas','dash-ventas-mobile-lista'];
function setup(){
 const privacy=fixture('dashboard-privacy.test.cjs'),{c,node}=fixture('dashboard-card-audit.test.cjs');
 const rows=ids.map(id=>{
  const el=privacy.root.document.createElement('div');el.id=id;privacy.page.append(el);
  Object.defineProperty(el,'textContent',{set(v){this.innerHTML=v},get(){return this.innerHTML}});
  return el;
 });
 c.document.getElementById=id=>rows.find(el=>el.id===id)||node(id);
 const sales=Array.from({length:6},(_,i)=>({id:'DEMO-'+i,cliente:'Ficticio',total:42,fecha:'',_svPageRow:{status:'pendiente'}}));
 const flags={widget:true,domain:true,module:true,loading:false};
 const host=c.SVCommercialPagesHost,state=host.financialState;
 host.financialState=()=>flags.loading?null:{...state(),recent:sales};
 Object.assign(c,{tienePermiso:k=>k==='ventas.verDashboard'?flags.widget:k!=='dashboard.rentabilidad',
  permisoModulo:k=>k==='dashboard'&&flags.module,svPuedeLeerDominio:k=>k==='ventas'&&flags.domain,
  _fechaEsDia:()=>false,_svTotalVentaCanonico:v=>v.total,escapeHTML:String,nombreClienteVigente:v=>v.cliente,_mostrarFecha:String});
 const empty=()=>rows.forEach(el=>a.equal(el.innerHTML,''));
 const visible=()=>rows.forEach(el=>{a.match(el.innerHTML,/DEMO-4/);a.doesNotMatch(el.innerHTML,/DEMO-5/);});
 c.renderKPIsDashboard(true);visible();
 return {c,flags,rows,empty,visible,privacy};
}
for(const flag of ['widget','domain','module'])test('retiro y repintado de ventas recientes por '+flag,()=>{
 const {c,flags,empty,visible,privacy}=setup();
 flags[flag]=false;c.currentRole=privacy.root.currentRole='tecnico';
 privacy.event('sisventas:role-changed');empty();
 c.renderKPIsDashboard(true);empty();
 flags[flag]=true;c.currentRole=privacy.root.currentRole='admin';
 c.renderKPIsDashboard(true);visible();
});
for(const loading of [true,false])test('retiro sin cambio de revisión, carga='+loading,()=>{
 const {c,flags,empty}=setup();
 flags.widget=false;flags.loading=loading;
 c.renderKPIsDashboard(false);empty();
});
test('fuente local con permiso, sin permiso y sin filas',()=>{
 const {c,flags,empty,visible,rows}=setup();
 const sales=c.SVCommercialPagesHost.financialState().recent;
 c.SVCommercialPagesHost.activeRoute=()=>false;
 c.obtenerVentasActivasSisVentas=()=>sales;
 c.renderKPIsDashboard(true);visible();
 flags.widget=false;c.renderKPIsDashboard(true);empty();
 flags.widget=true;c.obtenerVentasActivasSisVentas=()=>[];
 c.renderKPIsDashboard(true);
 rows.forEach(el=>a.match(el.innerHTML,/Sin ventas recientes/));
});
