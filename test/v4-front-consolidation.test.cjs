'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {functionSource}=require('./helpers/app-functions.cjs');
function load(names,ctx){
 vm.createContext(ctx);
 for(const name of names.split(' '))vm.runInContext(functionSource(name),ctx);
 return ctx;
}
test('Agenda: agrupar preserva orden, día y semana sin reutilizar la vista anterior',()=>{
 let reads=0;
 const events=['12:00','08:00','16:00','18:00'].map((hora,i)=>({get fecha(){reads++;return '2026-12-16'},hora,titulo:'Evento'+i,tipo:'interno',fbKey:'k'+i}));
 const c=load('agAgruparPorFecha agRenderMes agRenderMesMovil',{AG_CURSOR:new Date(2026,11,16),agEsPantallaMovil:()=>false,agGetTodosEventos:()=>events,svFechaLocalISO:()=> '2026-12-16',escapeHTML:String,AG_COLORES:{interno:{}}});
 const month=c.agRenderMes();assert.match(month,/Evento0/);assert.match(month,/\+1 más/);assert.equal(reads,events.length);
 assert.match(c.agRenderMesMovil(),/Evento0.*Evento1/);events.length=0;assert.doesNotMatch(c.agRenderMes(),/Evento0/);
});
test('Asistente: entrada y pasos comparten límites y protección de precio',()=>{
 const row={qty:2,precio:17.31};let alerts=0,renders=0;
 const c=load('asistCambiarQty asistSetQty asistAplicarCantidad',{asistProductosSel:[row],notify(){alerts++},renderProductosAsistente(){renders++}});
 c.asistCambiarQty(0,1);assert.equal(row.qty,3);c.asistSetQty(0,'301');assert.equal(row.qty,200);
 c.asistSetQty(0,'-1');assert.equal(row.qty,0);assert.equal(row.precio,17.31);
 row.precio=0;c.asistCambiarQty(0,1);c.asistSetQty(0,'10');assert.equal(row.qty,0);assert.equal(alerts,2);assert.equal(renders,4);
});
for(const domain of ['tickets','servicios'])test(domain+' conserva permiso, escucha única y destino vigente',()=>{
 const nodes={'sv-encurso':{},'sv-fin':{}},table={};let allowed=false,updates=0,callback;
 const c=load('svCapturarContextoOperacion spContextoVigente spRetirarDatos fbCargarTickets fbCargarServicios',{currentUserUid:'u',window:{currentUserUid:'u',fbAuth:{currentUser:{uid:'u'}},fbDB:{},tienePermiso:()=>false},document:{getElementById:k=>nodes[k],querySelector:q=>{assert.equal(q,'#page-servicios tbody');return table}},
 svPuedeLeerDominio:k=>allowed&&k===domain,refrescarHistorialClienteLectura(){updates++},escapeHTML:String,nombreClienteVigente:()=>'-',
 _suscribirModuloUnaVez(k,p,fn){assert.equal(k,domain);assert.equal(p,'sisventas/'+k);assert(!callback);callback=fn}});
 c.window.svPuedeLeerDominio=c.svPuedeLeerDominio;
 const open=domain==='tickets'?c.fbCargarTickets:c.fbCargarServicios;
 open();assert(!callback);allowed=true;open();
 callback({val:()=>({a:{estado:'En curso',ts:1},b:{estado:'Finalizado',ts:2}})});
 if(domain==='tickets'){assert.equal(updates,1);assert.equal(c.window._historialTickets[0].fbKey,'b')}
 else{assert.equal(nodes['sv-encurso'].textContent,1);assert.equal(nodes['sv-fin'].textContent,1);assert.doesNotMatch(table.innerHTML,/eliminarRegistro/)}
 callback({val:()=>null});
 if(domain==='tickets')assert.equal(c.window._historialTickets.length,0);
 else assert.equal(nodes['sv-fin'].textContent,0);
});

test('día y semana usan el módulo del shell offline, sin una segunda grilla',()=>{
 const fs=require('node:fs'),layout=require('../js/modules/agenda-time-layout.v1.js');
 const iso=d=>d?d.toISOString().slice(0,10):'2026-12-16';
 const events=[{fecha:iso(),hora:'19:00',tipo:'interno',titulo:'Visita tarde',fbKey:'demo'}];
 const colors={interno:{text:'red',border:'red'}};
 const c=load('agRenderHorario agRenderSemana agRenderDia',{window:{SVAgendaTimeLayout:layout},agGetTodosEventos:()=>events,svFechaLocalISO:iso,AG_COLORES:colors,agEsPantallaMovil:()=>true});
 const dates=Array.from({length:7},(_,i)=>'2026-12-'+(14+i));
 const week=c.agRenderSemana(new Date(2026,11,14,12));
 assert.equal(week,layout.renderWeek(events,dates,{mobile:true,today:iso(),colors}));
 assert.match(week,/Visita tarde/);
 assert.equal(c.agRenderDia(new Date(2026,11,16,12)),layout.renderDay(events,iso(),{today:iso(),colors}));
 delete c.window.SVAgendaTimeLayout;assert.match(c.agRenderDia(new Date()),/vista mensual/);
 for(const path of ['index.html','sw.js']){
  const source=fs.readFileSync(path,'utf8');
  for(const file of ['agenda-time-layout.v1.js','distribuidora-sales-balance.js','notifications.js']){
   const needle='/modules/'+file;
   assert.equal(source.split(needle).length,2,path+' '+file);
  }
 }
 assert.doesNotMatch(fs.readFileSync('css/app.css','utf8'),/\.ag-semana-/);
});
