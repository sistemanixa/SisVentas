const {test}=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=p=>fs.readFileSync(require('node:path').join(__dirname,'..',p),'utf8');
const html=read('index.html'),sw=read('sw.js'),app=read(html.match(/src="\.\/(js\/app\.v[\d.]+\.js)"/)[1]);
function fn(name){
 const i=app.indexOf('function '+name+'(');a.ok(i>=0,name);
 return app.slice(i,app.indexOf('\n}',i)+2);
}
for(const page of ['clientes','detalle','presupuesto','venta','proyectos','relevamientos','garantias'])test(page+' tiene una página, entrada y recursos únicos en HTML y precaché',()=>{
 a.equal(html.split('id="page-'+page+'"').length,2);
 a.ok(html.includes("showPage('"+page+"',this)"));
 const assets=['app.v4.0.0.js','app.css','keyboard-actions.js','navigation-back.js','permission-index.js','action-permissions.js',...({proyectos:['projects.js','projects.css'],relevamientos:['surveys.js','surveys.css'],garantias:['garantia-circuito.js']}[page]||[])];
 for(const asset of assets){
  const paths=[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map(m=>m[1]).filter(url=>url.split('?')[0].endsWith('/'+asset));
  a.equal(paths.length,1,asset);a.equal(sw.split("'"+paths[0]+"'").length,2,paths[0]);a.ok(read(paths[0].split('?')[0]).length);
 }
});
test('Clientes respeta permiso, filtro, página inactiva y baja de ambos canales',()=>{
 const calls=[],hooks={},db={},ctx={window:{fbDB:db,fbRef:(d,p)=>{a.equal(d,db);return p},fbOnValue:(p,f)=>{calls.push(p);hooks[p]=f;return ()=>calls.push('off')}},
 svPuedeLeerDominio:d=>d==='clientes_unificados'&&ctx.allowed,_svEsPaginaActiva:p=>p==='clientes'&&ctx.active,
 document:{querySelector:()=>({value:'Ana'})},invalidarCacheClientes:()=>calls.push('cache'),renderTablaClientes:v=>calls.push(v),actualizarStatClientes:()=>calls.push('stat')};
 vm.runInNewContext(fn('_suscribirModuloUnaVez')+'\n'+fn('fbCargarClientesUnificados'),ctx);
 ctx.fbCargarClientesUnificados();a.deepEqual(calls,[]);ctx.allowed=true;ctx.fbCargarClientesUnificados();ctx.fbCargarClientesUnificados();
 const p='sisventas/clientes_unificados';a.deepEqual(calls,[p,p+'_indice']);calls.length=0;
 ctx.active=true;hooks[p]({val:()=>1});ctx.active=false;hooks[p+'_indice']({val:()=>2});
 a.equal(ctx.clientesUnificadosData,1);a.equal(ctx.clientesUnificadosIndice,2);
 Object.values(ctx.window._svModuleListeners).forEach(stop=>stop());hooks[p]({val:()=>3});
 a.deepEqual(calls,['cache','Ana','stat','cache','stat','off','off']);a.equal(ctx.clientesUnificadosData,1);
});
test('Venta y presupuesto alternan detalle de forma independiente',()=>{
 const nodes={},ctx={_ventaImpConDetalle:false,_pptoConDetalle:false,document:{getElementById:id=>nodes[id]??={style:{}}}};
 vm.runInNewContext((app.includes('function _svPintarDetalleImpresion(')?fn('_svPintarDetalleImpresion'):'')+'\n'+fn('toggleVentaDetalle')+'\n'+fn('togglePptoDetalle'),ctx);
 for(const on of [true,false])for(const p of ['venta','ppto']){
  ctx[p==='venta'?'toggleVentaDetalle':'togglePptoDetalle']();
  a.equal(nodes[p+'-detalle-label'].textContent,on?'Con detalle':'Sin detalle');
  a.equal(nodes[p+'-detalle-icon'].className,on?'ti ti-eye':'ti ti-eye-off');
  a.equal(nodes[p+'-detalle-toggle'].style.color,on?'':'var(--amber)');
  a.equal(ctx._ventaImpConDetalle,on);a.equal(ctx._pptoConDetalle,p==='ppto'?on:!on);
 }
});
for(const page of ['clientes','detalle','presupuesto','venta','proyectos','relevamientos','garantias'])test(page+' F8 conserva formulario, F5 repetido no escribe',()=>{
 const handlers=[],calls=[],root={id:'page-'+page,querySelectorAll:()=>[{getClientRects:()=>[1],textContent:'Guardar',click:()=>calls.push('write')}]};
 const ctx={document:{querySelectorAll:()=>[],querySelector:()=>root,addEventListener:(type,fn)=>{if(type==='keydown')handlers.push(fn)}},getComputedStyle:()=>({visibility:'visible'}),Event,dispatchEvent:e=>calls.push(e.type),notify:m=>calls.push(m)};
 ctx.window=ctx;vm.runInNewContext(read('js/modules/keyboard-actions.js'),ctx);a.equal(handlers.length,1);
 const press=(key,repeat)=>handlers[0]({key,repeat,preventDefault(){},stopImmediatePropagation(){}});
 press('F5',true);press('F8',false);
 a.equal(calls.length,2);a.equal(calls[0],'resize');a.match(calls[1],/conserva tus cambios/);
});
