'use strict';
const test=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const M=require('../js/core/ot-checklist-model'),{create}=require('../js/modules/ot-checklist-direct');
const {source}=require('./helpers/active-app').readActiveApp();
function part(first,last){
 const i=source.indexOf(first),j=source.indexOf(last,i);
 a.ok(i>=0&&j>i,first);return source.slice(i,j);
}
// Sólo los bloques de apertura, checklist y salida de verOT. Sin otros paneles.
const code=[
 part('async function verOT(id)',"  _block('ot-detalle-view');")+"_block('ot-detalle-view');",
 part("  renderChecklist('checklist-preparacion', ot.checks","  actualizarProgreso(ot);")+'actualizarProgreso(ot);',
 part('  aperturaCompleta = true;', 'function otToggleInstalado('),
 part('function normalizarChecklistOT(', 'async function completarOT()'),
 part('function volverListaOT()', 'function _claveInstalacion(')
].join('\n');
async function run(scenario){
 const nodes={},doc=new EventTarget(),alerts=[];
 doc.getElementById=id=>nodes[id]??={style:{},setAttribute(){},removeAttribute(){},classList:{contains:()=>true}};
 doc.querySelectorAll=()=>[];
 const node=doc.getElementById,uid='fixture',row={fbKey:'ot-demo',id:'OT-F',checks:M.checks({}),progreso:0,estado:'en_progreso'};
 const ctx={document:doc,CustomEvent,fbAuth:{currentUser:{uid}},currentUserUid:uid,fbDB:{},currentRole:'demo',
 PERMISOS_ROLES:{demo:{indiceRevision:1}},permisoModulo:()=>true,tienePermiso:()=>true,crypto:require('node:crypto'),
 CHECKLISTS:Object.fromEntries(Object.entries(M.counts).map(([k,n])=>[k,Array(n).fill(k)])),
 otData:[row],otActualId:null,otEstaCerrada:()=>false,notify:text=>alerts.push(text),svCapturarContextoOperacion:()=>()=>true,
 svCambiarBorradorNotaOT(){},escapeHTML:x=>x,otHuellaDetalle:()=>'',renderOTTabla(){},_svRestoreOTListReturn(){},
 _block:id=>node(id).style.display='block',_hide:id=>node(id).style.display='none'};
 ctx.window=ctx;
 let beforeRead,beforeAck;
 let fail=false,state=null,writes=0,watchers=0;
 const api=ctx.SVOTChecklist=create(ctx,M);
 api.install({ref:(db,path)=>{a.equal(path,'sv_ot_checklists/ot-demo');return path;},
 get:async()=>{beforeRead?.();if(fail)throw Error('lectura interrumpida');return{val:()=>structuredClone(state)};},
 onValue:()=>{watchers++;return()=>watchers--;},serverTimestamp:()=>Date.now(),
 update:async(_,p)=>{writes++;state={schema:p.schema,checks:p.checks,lastChange:p.lastChange,revision:p.revision,
 audit:{...state?.audit,[p.lastChange.id]:p.lastChange}};await beforeAck?.();}});
 vm.runInNewContext(code,ctx);
 await ctx.verOT(row.fbKey);
 a.equal(watchers,1);
 if(scenario==='exit'){
  beforeRead=()=>ctx.volverDesdeDetalleOT();
  await ctx.verOT(row.fbKey);
  a.equal(ctx.otActualId,null);
  a.equal(watchers,0);
  a.equal(node('ot-detalle-view').style.display,'none');
  a.equal(writes,0);
  return;
 }
 if(scenario==='focus'){
  const button=node('checklist-preparacion-todos');
  let focused=0,disabled,status;
  button.focus=()=>focused++;
  doc.activeElement=button;doc.body={};
  beforeAck=async()=>{
   ctx.volverDesdeDetalleOT();doc.activeElement=doc.body;
   await ctx.verOT(row.fbKey);
   disabled=button.disabled;status=node('ot-checklist-status').textContent;
  };
  await ctx.toggleChecklistFase('preparacion');
  a.equal(writes,1);a.equal(watchers,1);
  a.equal(status,'Guardando…');a.equal(disabled,true);
  a.equal(focused,0);a.equal(button.disabled,false);
  a.equal(node('ot-checklist-status').textContent,'Guardado');
  return;
 }
 for(const phase of Object.keys(M.counts)){fail=phase==='verificacion';await ctx.toggleChecklistFase(phase);}
 const status=node('ot-checklist-status'),button=node('checklist-verificacion-todos'),panel=node('ot-detalle-view');
 a.match(status.textContent,/reabr/i);a.equal(button.disabled,true);
 ctx.volverDesdeDetalleOT();a.equal(watchers,0);a.equal(ctx.otActualId,null);
 await ctx.verOT(row.fbKey);a.equal(panel.inert,true);a.match(status.textContent,/reabr/i);a.match(alerts.at(-1),/lectura interrumpida/);
 fail=false;await ctx.verOT(row.fbKey);
 a.equal(panel.inert,false);a.equal(panel.style.display,'block');a.equal(watchers,1);
 a.equal(row.checklistHistoryPending,undefined);a.equal(button.disabled,false);
 a.equal(node('ot-progreso-pct').textContent,'100%');
 a.equal(Object.keys(M.counts).reduce((n,k)=>n+node('checklist-'+k).innerHTML.split('type="checkbox" checked').length-1,0),14);
 a.equal(writes,3);a.equal(state.revision,3);
 return status.textContent;
}
test('OT vuelve a lista y recupera 14 controles sin reenvío tras fallar también la primera reapertura',async()=>{await run();});
test('La reapertura correcta retira la instrucción de reabrir',async()=>a.equal(await run(),''));
test('Atrás durante la lectura no reabre la ficha ni reactiva su escucha',()=>run('exit'));
test('Retomar durante guardado bloquea el botón hasta el acuse sin recuperar el foco anterior',()=>run('focus'));

test('Volver a venta conserva el origen al cancelar navegación y libera la marca temporal incluso ante error',()=>{
 const ctx={document:{querySelector:()=>null,getElementById:()=>({classList:{contains:()=>allow}})},
  showPage(){},_otOrigenVentaId:'sale-fixture',_ventaDesdeHistorialOrigen:null,
  verDetalleVenta(id){calls.push(id);throw Error('fallo de apertura ficticio');}};
 let allow=false;const calls=[];ctx.window=ctx;
 const nav=source.slice(source.indexOf('function svNavegarDirecto('));
 vm.runInNewContext(nav.slice(0,nav.indexOf('\n}')+2)+part('function volverDesdeDetalleOT()', 'function _claveInstalacion('),ctx);
 ctx.volverDesdeDetalleOT();
 a.deepEqual(calls,[]);a.equal(ctx._otOrigenVentaId,'sale-fixture');a.equal(ctx._ventaDesdeHistorialOrigen,null);
 allow=true;
 a.throws(()=>ctx.volverDesdeDetalleOT(),/fallo de apertura ficticio/);
 a.deepEqual(calls,['sale-fixture']);a.equal(ctx._ventaDesdeHistorialOrigen,null);
});
