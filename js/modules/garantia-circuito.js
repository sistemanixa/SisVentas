(function(){
'use strict';
const esc=v=>escapeHTML(String(v||''));
const producto=i=>Object.values(prodData||{}).find(p=>(i.productoFbKey&&p.fbKey===i.productoFbKey)||(i.cod||i.codigo)&&p.codigo===(i.cod||i.codigo));
window.garantiaCargarFormulario=function(p){const c=p.garantiaConfig||{};for(const [id,v] of Object.entries({estado:c.estado||'sin_definir',meses:c.meses||12,inicio:c.inicio||'instalacion'}))document.getElementById('pf-garantia-'+id).value=v;for(const k of ['equipo','serie'])document.getElementById('pf-garantia-'+k).checked=!!c[k];document.querySelectorAll('#pf-garantia-config input,#pf-garantia-config select').forEach(e=>e.disabled=!tienePermiso('productos.configurarGarantia'));};
window.garantiaLeerFormulario=function(){if(!tienePermiso('productos.configurarGarantia')){const p=Object.values(prodData||{}).find(p=>p.fbKey===editingProdId);return p&&p.garantiaConfig||{estado:'sin_definir'};}const get=k=>document.getElementById('pf-garantia-'+k);const c={estado:get('estado').value,meses:Number(get('meses').value),inicio:get('inicio').value,equipo:get('equipo').checked,serie:get('serie').checked};if(c.estado==='si'&&(!Number.isInteger(c.meses)||c.meses<1||c.meses>120)){notify('La garantía debe tener entre 1 y 120 meses');return false;}return c;};
window.garantiaSnapshotVenta=function(v){const anterior=(ventasList||[]).find(a=>a.fbKey===v.fbKey);Object.values(v.items||{}).forEach(i=>{if(i.garantiaLinea===undefined)delete i.garantiaLinea;if(i.garantiaConfig)return;const candidatos=Object.values(anterior&&anterior.items||{}).filter(a=>(a.cod||a.codigo)===(i.cod||i.codigo));const previo=candidatos.length===1?candidatos[0]:null;if(previo&&previo.garantiaConfig){i.garantiaConfig=JSON.parse(JSON.stringify(previo.garantiaConfig));if(previo.garantiaLinea!==undefined&&previo.garantiaLinea!==null&&previo.garantiaLinea!==''){i.garantiaLinea=previo.garantiaLinea;}else{delete i.garantiaLinea;}return;}if(v.fbKey){i.garantiaConfig={estado:'sin_definir'};return;}const p=producto(i);i.garantiaConfig=JSON.parse(JSON.stringify(p&&p.garantiaConfig||{estado:'sin_definir'}));i.garantiaLinea=crypto.randomUUID();});};
window.garantiaPrepararVenta=function(key){return window.SVPostventaDemand.perform(async lectura=>{const v=await lectura.byKey(key);lectura.assertCurrent();garantiaAbrirUnidades(v,null);});};
let contexto=null;
window.garantiaPrepararOT=function(){const key=otActualId,ot=(otData||[]).find(o=>o.id===key||o.fbKey===key);if(!ot)return;return window.SVPostventaDemand.perform(async lectura=>{const venta=await lectura.sale({},ot);lectura.assertCurrent();if(otActualId!==key)return;if(!venta)throw Error('La OT necesita una venta vinculada');garantiaAbrirUnidades(venta,ot);});};
window.garantiaAbrirUnidades=function(venta,ot,opciones){
  const automatica=!!(opciones&&opciones.automatica);
  const esReclamo=ot&&(String(ot.origen||'').toLowerCase()==='reclamo'||ot.reclamoKey||ot.reclamoFbKey||ot.reclamoId);
  if(automatica&&esReclamo)return;
  if(!tienePermiso('equipos.confirmarInstalacion')){notify('Tu rol no permite confirmar equipos');return;}
  retirarUnidades();
  const unidades=[],pendientes=[];
  Object.values(venta.items||{}).forEach(i=>{
    const c=i.garantiaConfig;
    if(!c||c.estado==='sin_definir'){pendientes.push(i);return;}
    if(!c.equipo&&c.estado!=='si')return;
    const cantidad=Number(i.qty??i.cantidad??1);
    if(!Number.isSafeInteger(cantidad)||cantidad<1||!i.garantiaLinea){pendientes.push(i);return;}
    for(let n=0;n<cantidad;n++)unidades.push({item:i,config:c,n,key:venta.fbKey+'_'+i.garantiaLinea+'_'+n});
  });
  if(automatica&&!unidades.length)return;
  contexto={venta,ot,unidades};
  const modal=document.createElement('div');modal.id='garantia-unidades-modal';modal.className='modal-overlay';modal.style.cssText='display:flex;z-index:10000';
  const cerrar='garantiaCerrarUnidades()';
  modal.innerHTML='<div class="modal garantia-unidades-panel"><div class="modal-head"><div class="modal-title">Confirmar entrega / instalación</div><button class="icon-btn" aria-label="Cerrar" onclick="'+cerrar+'"><i class="ti ti-x"></i></button></div>'+
    '<p class="garantia-unidades-ayuda">'+(unidades.length?'Seleccioná las unidades entregadas o instaladas.':'No hay unidades disponibles para confirmar.')+'</p>'+
    (pendientes.length?'<div class="garantia-unidades-aviso">'+pendientes.length+' '+(pendientes.length===1?'renglón requiere':'renglones requieren')+' revisión de sus condiciones: '+pendientes.map(i=>esc(i.desc||i.nombre||i.cod||'Sin descripción')).join(', ')+'. No se genera garantía automáticamente.</div>':'')+
    (unidades.length?'<label class="garantia-fecha-label">Fecha efectiva<input class="search-input" id="garantia-fecha" type="date" value="'+svFechaLocalISO()+'"></label>'+unidades.map((u,j)=>'<div class="garantia-unidad"><label class="garantia-unidad-seleccion"><input id="garantia-u-'+j+'" type="checkbox" onchange="garantiaActualizarSeleccion()"> '+esc(u.item.desc||u.item.nombre||u.item.cod)+' · Unidad '+(u.n+1)+'</label><div class="garantia-unidad-campos"><input class="search-input" id="garantia-s-'+j+'" aria-label="Serie de unidad '+(j+1)+'" placeholder="Número de serie'+(u.config.serie?' (obligatorio)':'')+'"><input class="search-input" id="garantia-l-'+j+'" aria-label="Ubicación de unidad '+(j+1)+'" placeholder="Ubicación instalada"></div></div>').join(''):'')+
    '<div class="garantia-unidades-actions"><button class="btn" onclick="'+cerrar+'">Cerrar</button>'+(unidades.length?'<button class="btn btn-primary" id="garantia-confirmar" disabled onclick="garantiaConfirmarUnidades()">Seleccioná una unidad</button>':'')+'</div></div>';
  document.body.appendChild(modal);
};
window.garantiaActualizarSeleccion=function(){
  if(!contexto||contexto.guardando)return;
  const cantidad=contexto.unidades.filter((u,j)=>document.getElementById('garantia-u-'+j)?.checked).length;
  const btn=document.getElementById('garantia-confirmar');if(btn){btn.disabled=!cantidad;btn.textContent=cantidad?'Confirmar '+cantidad+' '+(cantidad===1?'unidad':'unidades'):'Seleccioná una unidad';}
};
function retirarUnidades(){
  contexto=null;
  document.getElementById('garantia-unidades-modal')?.remove();
}
window.garantiaCerrarUnidades=retirarUnidades;
if(typeof document!=='undefined')for(const event of ['session-ended','session-changed','role-changed','permissions-changed','database-changed','page-changed']){
  document.addEventListener?.('sisventas:'+event,retirarUnidades);
}
function mismaCobertura(actual,base){
  if(!actual)return false;
  return ['origen','ventaFbKey','otFbKey','productoFbKey','serie','fechaInst','meses','fechaVenc','dir'].every(k=>actual[k]===base[k]) &&
    (!actual.clienteFbKey||actual.clienteFbKey===base.clienteFbKey) && condicionesIguales(actual.condiciones,base.condiciones);
}
function condicionesIguales(a,b){
  return !!a&&!!b&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&a[k]===b[k]);
}
window.garantiaConfirmarUnidades=async function(){
  const permiso=()=>!window._impersonacionOriginal&&tienePermiso('equipos.confirmarInstalacion');
  const modal=document.getElementById('garantia-unidades-modal'),btn=document.getElementById('garantia-confirmar');
  if(!contexto||!modal||!btn||contexto.guardando||!permiso())return;
  const confirmacion=contexto,db=window.fbDB,v=contexto.venta,o=contexto.ot;
  const value=id=>document.getElementById('garantia-'+id)?.value?.trim();
  const fecha=value('fecha'),vencimiento=new Date(fecha+'T12:00:00');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha)||!Number.isFinite(vencimiento.getTime())||svFechaLocalISO(vencimiento)!==fecha||fecha>svFechaLocalISO()){
    notify('Ingresá una fecha efectiva válida, no futura');return;
  }
  const elegir=()=>confirmacion.unidades.flatMap((u,j)=>document.getElementById('garantia-u-'+j)?.checked?
    [{...u,j,serie:value('s-'+j),dir:value('l-'+j)}]:[]);
  const seleccion=elegir();
  if(!seleccion.length){notify('Seleccioná una unidad');return;}
  const series=new Set();
  for(const u of seleccion){
    const serie=u.serie?.toUpperCase();
    if(serie&&series.has(serie)){notify('Revisá las series repetidas antes de confirmar.');return;}
    if(serie)series.add(serie);
    if((u.config.inicio==='instalacion'||u.config.equipo)&&!o){notify('La instalación debe confirmarse desde su OT');return;}
    if(u.config.serie&&!u.serie){notify('Completá las series obligatorias');return;}
  }
  const vigente=()=>contexto===confirmacion&&document.getElementById('garantia-unidades-modal')===modal&&db===window.fbDB&&permiso();
  const mismosCampos=()=>{
    const current=elegir();
    return fecha===value('fecha')&&current.length===seleccion.length&&current.every((u,i)=>u.j===seleccion[i].j&&u.serie===seleccion[i].serie&&u.dir===seleccion[i].dir);
  };
  confirmacion.guardando=true;btn.disabled=true;
  try{
    const lectura=window.SVPostventaDemand.begin(vigente);
    const actual=await lectura.byKey(contexto.venta.fbKey);
    lectura.assertCurrent();
    if(!actual||ventaEstaAnulada(actual))throw Error('La venta ya no está disponible');
    const cambio=()=>{throw Error('La venta cambió. Cerrá y volvé a preparar las unidades');};
    if(actual.clienteFbKey!==v.clienteFbKey||(!v.clienteFbKey&&actual.cliente&&actual.cliente!==v.cliente))cambio();
    const items=Object.values(actual.items||{});
    for(const u of seleccion){
      const matches=items.filter(i=>i?.garantiaLinea===u.item.garantiaLinea),item=matches[0];
      const cantidad=Number(item?.qty??item?.cantidad??1);
      if(matches.length!==1||!Number.isSafeInteger(cantidad)||cantidad<=u.n||
         item.productoFbKey!==u.item.productoFbKey||(item.cod||item.codigo)!==(u.item.cod||u.item.codigo)||
         !condicionesIguales(item.garantiaConfig,u.config))cambio();
    }
    for(const u of seleccion){
      lectura.assertCurrent();
      if(!mismosCampos())throw Error('Cambió la selección. Revisá las unidades.');
      const path=u.config.equipo?'equipos':'garantias';
      const meses=u.config.estado==='si'?u.config.meses:0;
      const descripcion=u.item.desc||u.item.nombre||u.item.cod||'';
      const base={origen:'venta_ot',ventaFbKey:v.fbKey,venta:v.id||v.numero||'',otFbKey:o?.fbKey||'',productoFbKey:u.item.productoFbKey||'',
        cliente:v.cliente||o?.cliente||'',serie:u.serie,fechaInstalacion:fecha,fechaInst:fecha,garantiaMeses:meses,meses,descripcion,equipo:descripcion,
        dir:u.dir,tecnico:o?.tecnico||'',estado:u.config.equipo?'Instalado':'Vigente',condiciones:u.config,ts:Date.now(),usuario:currentUser};
      if(v.clienteFbKey)base.clienteFbKey=v.clienteFbKey;
      const venc=meses?_garantiaVencimientoEquipo(base):vencimiento;
      if(!venc)throw Error('Revisá la duración de la garantía');
      base.fechaVenc=svFechaLocalISO(venc);
      const result=await window.fbRunTransaction(window.fbRef(db,'sisventas/'+path+'/unidad_'+u.key),old=>{
        if(old===null&&lectura.current()&&mismosCampos())return base;
      },{applyLocally:false});
      lectura.assertCurrent();
      if(!result?.committed&&!mismaCobertura(result?.snapshot?.val(),base))throw Error('Revisá la unidad. No se confirmó la misma cobertura.');
      if(!mismosCampos())throw Error('Cambió la selección. Revisá las unidades.');
    }
    notify('Unidades registradas; los registros existentes se conservaron sin reiniciar cobertura');
    retirarUnidades();
  }catch(e){
    if(e.name!=='AbortError'&&vigente())notify('No se completó el registro. Podés reintentar sin duplicar: '+e.message);
  }finally{confirmacion.guardando=false;btn.disabled=false;}
};
})();
