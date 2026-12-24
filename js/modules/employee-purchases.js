'use strict';
// Los importes del plan se guardan en centavos. La única fuente del descuento es el haber.
const SVComprasPersonal = (() => {
  const error = msg => {throw new Error(msg)};
  const mes = x => /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(x);
  const entero = x => Number.isSafeInteger(x) && x > 0;
  function importe(s) {
    if(!/^\d+(?:[.,]\d{1,2})?$/.test(s)) error('Usá pesos sin separador de miles y hasta dos decimales.');
    const n=Math.round(Number(s.replace(',','.'))*100);
    if(!entero(n)) error('Revisá el importe.');
    return n;
  }
  function siguienteMes(){
    const [y,m]=_habMesActualLocal().split('-').map(Number);
    return (m===12?y+1:y)+'-'+String(m%12+1).padStart(2,'0');
  }
  function financiar(precio,valor){
    const entrega=!valor||/^0+([.,]0{1,2})?$/.test(valor)?0:importe(valor);
    if(entrega>=precio)error('El primer pago debe ser menor que el precio.');
    return precio-entrega;
  }
  function validar(p) {
    if(!p.producto?.trim() || !entero(p.precio) || !entero(p.inicial) || p.inicial>p.precio ||
       !entero(p.cuotas) || p.cuotas>p.inicial || !mes(p.inicio)) error('Revisá el producto, precio, saldo, cuotas y primer mes.');
  }
  function planes(cuenta) {
    const result=[];
    for(const [id,p] of Object.entries(cuenta)){
      if(p?.tipo!=='compraCuotas') continue;
      validar(p);
      const pagos=Object.values(p.extras||{}).map(x=>({fecha:x.fecha,valor:x.valor,tipo:'Extra'}));
      for(const [key,m] of Object.entries(cuenta)){
        const item=m?.comprasAplicadas?.[id];
        if(!item) continue;
        if(!mes(m.mes)||key!=='haber_'+m.mes.replace('-','_')||m.tipo!=='sueldo') error('Revisá la imputación del sueldo.');
        pagos.push({fecha:m.mes,valor:item.valor,tipo:'Sueldo'});
      }
      let saldo=p.inicial;
      for(const x of pagos){
        if(!entero(x.valor)||x.valor>saldo) error('Revisá los pagos de la compra.');
        saldo-=x.valor;
      }
      const cuota=Math.round(p.inicial/p.cuotas);
      result.push({id,p,saldo,cuota,pagos});
    }
    return result.sort((a,b)=>a.p.inicio.localeCompare(b.p.inicio)||a.id.localeCompare(b.id));
  }
  function calcular(cuenta,periodo,neto) {
    const disponible=Math.round(neto*100);
    let libre=disponible;
    const detalle={};
    if(!mes(periodo)||!Number.isSafeInteger(libre)||libre<0) error('Revisá el período y el sueldo.');
    if(!cuenta['haber_'+periodo.replace('-','_')]) for(const {id,p,saldo,cuota,pagos} of planes(cuenta)){
      if(!saldo||periodo<p.inicio||!libre) continue;
      const ultima=pagos.filter(x=>x.tipo==='Sueldo').length>=p.cuotas-1 && saldo<=cuota+Math.max(0,p.inicial-cuota*p.cuotas);
      const valor=Math.min(saldo,ultima?saldo:cuota,libre);
      detalle[id]={producto:p.producto,valor};
      libre-=valor;
    }
    return {detalle,total:(disponible-libre)/100,neto:libre/100};
  }
  const pesos=n=>n.toLocaleString('es-AR',{style:'currency',currency:'ARS'});
  function abrir(){
    const db=window.fbDB, uid=currentUserUid, vigente=svCapturarContextoOperacion();
    const permitido=()=>vigente()&&db===window.fbDB&&!window._impersonacionOriginal&&esAdmin()&&
      window.tienePermiso('empleados.gestionarAdelantos')&&window.tienePermiso('empleados.verCuentas');
    if(!permitido())return notify('Se requiere administración de adelantos y acceso a las cuentas.');
    if(document.querySelector('dialog[data-cuotas-personal][open]'))return;
    const d=document.createElement('dialog'),prev=document.activeElement;
    d.dataset.cuotasPersonal='';
    d.className='sv-dialogo-sistema';
    d.style.cssText='position:fixed;inset:0;margin:auto;box-sizing:border-box;font:inherit;background:var(--bg2);color:var(--text);border:1px solid var(--border2);border-radius:var(--radius-xl,16px);width:min(620px,94vw);max-height:90dvh;overflow:auto;overscroll-behavior:contain;padding:clamp(16px,4vw,28px)';
    d.setAttribute('aria-labelledby','cuotas-personal-titulo');
    d.innerHTML='<div class="modal-head"><div><span class="modal-title" id="cuotas-personal-titulo"><i class="ti ti-credit-card" style="color:var(--amber)"></i> Compras en cuotas</span><div style="font-size:13px;color:var(--text2);margin-top:5px">Elegí un empleado para ver su saldo y registrar compras o pagos.</div></div><button class="icon-btn" type="button" aria-label="Cerrar"><i class="ti ti-x"></i></button></div><div class="fg" data-current hidden><label for="cuotas-personal-emp">Empleado</label><select id="cuotas-personal-emp" style="width:100%;min-height:44px;font-size:15px"><option value="">Elegí un empleado</option></select></div><div data-options></div><section></section><p role="status"></p>';
    const sel=d.querySelector('select'),box=d.querySelector('section'),status=d.querySelector('p');
    const choices=d.querySelector('[data-options]'),current=d.querySelector('[data-current]');
    for(const e of Object.values(empData||{}).filter(x=>x.activo!==false&&x.fbKey&&String(x.estado||'').toLowerCase()!=='inactivo').sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'))){
      sel.add(new Option(e.nombre,e.fbKey));
      const btn=document.createElement('button');
      btn.type='button';btn.className='btn';btn.textContent=e.nombre;
      btn.onclick=()=>{sel.value=e.fbKey;cargar();sel.focus({preventScroll:true})};
      choices.append(btn);
    }
    if(!choices.childElementCount)status.textContent='No hay empleados activos.';
    const close=()=>d.close(),events=['session-changed','role-changed','permissions-changed','database-changed','session-ended','page-changed'];
    const watch=()=>{if(!permitido())close()};
    for(const ev of events)document.addEventListener('sisventas:'+ev,close);
    document.addEventListener('visibilitychange',watch);
    d.onclose=()=>{
      for(const ev of events)document.removeEventListener('sisventas:'+ev,close);
      document.removeEventListener('visibilitychange',watch);
      d.remove();if(prev?.isConnected)prev.focus({preventScroll:true});
    };
    d.querySelector('button').onclick=close;
    document.body.append(d);d.showModal();choices.querySelector('button')?.focus();
    let seq=0,busy=false;
    async function cargar(){
      const turno=++seq,key=sel.value,path='sisventas/ctaemp/'+key,emp='sisventas/empleados/'+key;
      const actual=()=>turno===seq&&d.open&&permitido()&&sel.value===key;
      box.replaceChildren();status.textContent='';choices.hidden=!!key;current.hidden=!key;
      if(!key||!actual())return;
      status.textContent='Consultando saldo…';
      try{
        const cuenta=(await window.fbGet(window.fbRef(db,path))).val()||{};
        if(!actual())return;
        status.textContent='';
        const lista=planes(cuenta);
        const filas=lista.map(({p,id,saldo,cuota,pagos})=>
          '<article style="padding:12px 0;border-top:1px solid var(--border);overflow-wrap:anywhere"><strong>'+escapeHTML(p.producto)+' · '+(saldo?pesos(saldo/100)+' pendientes':'Cancelada')+'</strong><div>Precio '+pesos(p.precio/100)+(p.precio>p.inicial?' · Primer pago '+pesos((p.precio-p.inicial)/100):'')+' · A financiar '+pesos(p.inicial/100)+'</div><div>'+p.cuotas+' cuotas desde '+p.inicio+' · cuota base '+pesos(cuota/100)+'</div>'+
          '<button type="button" class="btn btn-sm" style="margin:8px 0" data-edit="'+escapeHTML(id)+'">Editar compra</button>'+
          (pagos.length?'<details><summary>Ver pagos</summary>'+pagos.map(x=>'<div>'+x.tipo+' · '+escapeHTML(x.fecha)+' · '+pesos(x.valor/100)+'</div>').join('')+'</details>':'')+
          (saldo?'<form style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px" data-plan="'+escapeHTML(id)+'"><input name="extra" type="number" min="0.01" step="0.01" max="'+saldo/100+'" required placeholder="Importe en pesos" aria-label="Pago extra en pesos"><button class="btn btn-sm">Registrar pago extra</button></form>':'')+'</article>').join('');
        box.innerHTML='<strong style="display:block;margin:22px 0 14px">Saldo total '+pesos(lista.reduce((s,x)=>s+x.saldo,0)/100)+'</strong>'+filas+
          '<p style="font-size:13px;color:var(--text2);margin:12px 0">'+(lista.some(x=>x.saldo)?'Los pagos extra reducen las últimas cuotas sin mover Caja.':'Para registrar un pago extra, primero guardá una compra con saldo pendiente.')+'</p><details data-editor '+(!lista.length?'open':'')+'><summary>Nueva compra</summary><form style="display:grid;gap:10px;margin-top:12px">'+
          [['producto','Producto','text','maxlength="120"'],['precio','Precio en pesos','number','min="0.01" step="0.01"'],['entrega','Primer pago (opcional)','number','min="0" step="0.01"'],['cuotas','Cuotas restantes','number','min="1" step="1"'],['inicio','Primer mes de descuento','month','value="'+siguienteMes()+'"']].map(([k,l,t,a])=>'<label style="display:grid;gap:4px">'+l+'<input name="'+k+'" type="'+t+'" '+a+(k==='entrega'?'':' required')+'>'+(k==='entrega'?'<output data-saldo style="margin-top:6px;color:var(--text2)"></output>':'')+'</label>').join('')+'<div data-note style="font-size:13px;color:var(--text2)"></div><button class="btn btn-primary">Guardar compra</button><button type="button" class="btn" data-cancel hidden>Cancelar edición</button></form></details>';
        for(const el of d.querySelectorAll('input'))el.style.cssText='border:1px solid var(--border);color:var(--text);background:var(--bg);padding:10px;min-width:0;border-radius:8px;color-scheme:dark';
        const editor=box.querySelector('[data-editor]'),form=editor.querySelector('form');
        const cancel=form.querySelector('[data-cancel]');
        function resumen(){
          const {precio,entrega,cuotas}=form.elements,out=form.querySelector('[data-saldo]');
          out.textContent='';
          if(!precio.value)return;
          try{
            const saldo=financiar(importe(precio.value),entrega.value),n=Number(cuotas.value);
            out.textContent='Falta pagar '+pesos(saldo/100);
            if(entero(n)&&n<=saldo)out.textContent+=' · Cuota base '+pesos(Math.round(saldo/n)/100);
          }catch(e){out.textContent=e.message}
        }
        form.addEventListener('input',resumen);
        const editing=plan=>{
          if(busy||!actual())return;
          form.reset();
          form.dataset.editing=plan?.id||'';
          const locked=!!plan?.pagos.length;
          editor.open=true;
          editor.querySelector('summary').textContent=plan?'Editar compra':'Nueva compra';
          for(const k of ['precio','entrega','cuotas','inicio'])form.elements[k].disabled=locked;
          if(plan){
            const p=plan.p;
            form.elements.producto.value=p.producto;
            form.elements.precio.value=(p.precio/100).toFixed(2);
            form.elements.entrega.value=((p.precio-p.inicial)/100).toFixed(2);
            form.elements.cuotas.value=p.cuotas;
            form.elements.inicio.value=p.inicio;
          }
          resumen();
          form.querySelector('[data-note]').textContent=locked?'Ya hay pagos registrados. Podés corregir el nombre sin cambiar importes ni cuotas.':'';
          form.querySelector('.btn-primary').textContent=plan?'Guardar cambios':'Guardar compra';
          cancel.hidden=!plan;
          form.elements.producto.focus();
        };
        cancel.onclick=()=>editing(null);
        for(const b of box.querySelectorAll('[data-edit]'))b.onclick=()=>editing(lista.find(x=>x.id===b.dataset.edit));
        box.onsubmit=async ev=>{
          ev.preventDefault();
          if(busy||!actual())return;
          busy=true;sel.disabled=true;
          try{
            const f=ev.target,v=Object.fromEntries(new FormData(f)),id=f.dataset.plan;
            const ts=Date.now(),fecha=new Date(ts).toLocaleDateString('sv-SE'),stamp={fecha,ts,actorUid:uid};
            const op=window.fbPush(window.fbRef(db,path)).key;
            let destino,registro;
            if(id){
              const valor=importe(v.extra),plan=lista.find(x=>x.id===id);
              if(!plan||valor>plan.saldo)error('El pago supera el saldo.');
              destino=path+'/'+id+'/extras/'+op;registro={...stamp,valor};
              if(!window.confirm('¿Registrar '+pesos(valor/100)+' ya recibidos por '+plan.p.producto+' de '+sel.selectedOptions[0].text+'?'))return;
            }else if(f.dataset.editing){
              const plan=lista.find(x=>x.id===f.dataset.editing);
              if(!plan)error('Volvé a consultar la cuenta.');
              const original=plan.p;
              registro={...original,producto:v.producto.trim()};
              if(!plan.pagos.length){
                const precio=importe(v.precio);
                Object.assign(registro,{precio,inicial:financiar(precio,v.entrega),cuotas:Number(v.cuotas),inicio:v.inicio});
              }
              validar(registro);
              const previo={};
              for(const k of ['producto','precio','inicial','cuotas','inicio'])if(registro[k]!==original[k])previo[k]=original[k];
              if(!Object.keys(previo).length)error('No hay cambios para guardar.');
              registro.ediciones={...original.ediciones,[op]:{...stamp,previo}};
              destino=path+'/'+plan.id;
              if(!window.confirm('¿Guardar cambios de '+registro.producto+' para '+sel.selectedOptions[0].text+'?'))return;
            }else{
              const precio=importe(v.precio);
              registro={...stamp,tipo:'compraCuotas',empleadoId:key,producto:v.producto.trim(),precio,inicial:financiar(precio,v.entrega),cuotas:Number(v.cuotas),inicio:v.inicio,monto:0};
              validar(registro);destino=path+'/'+op;
              if(!window.confirm((precio>registro.inicial?'Primer pago '+pesos((precio-registro.inicial)/100)+'. ':'')+'¿Financiar '+pesos(registro.inicial/100)+' por '+registro.producto+' en '+registro.cuotas+' cuotas para '+sel.selectedOptions[0].text+'?'))return;
            }
            const writes=window.SVLaborWrites;
            const res=await writes.atomic({paths:[path,emp],build(values){
              if(!actual()||!values[emp]||values[emp].activo===false||values[emp].nombre!==sel.selectedOptions[0].text||
                 writes.canonical(values[path]||{})!==writes.canonical(cuenta))error('La cuenta cambió. Volvé a elegir el empleado.');
              return {[destino]:registro};
            }});
            if(!res?.committed)error('Verificá el guardado antes de volver a cargar.');
            if(actual())await cargar();
          }catch(e){if(actual())status.textContent=e.message}
          finally{busy=false;sel.disabled=false}
        };
      }catch(e){if(actual())status.textContent=e.message}
    }
    sel.onchange=cargar;
  }
  return {abrir,calcular,planes,importe,validar,pesos};
})();

(() => {
  if(typeof document==='undefined')return;
  const menu=document.getElementById?.('emp-acciones'),btn=document.getElementById?.('emp-acciones-btn');
  if(!menu?.addEventListener||!btn)return;
  if(typeof menu.showPopover!=='function'){
    btn.hidden=true;
    menu.removeAttribute('popover');
    menu.removeAttribute('id');
    return;
  }
  const cerrar=()=>{if(menu.matches(':popover-open'))menu.hidePopover()};
  const ubicar=()=>{
    const r=btn.getBoundingClientRect(),w=Math.min(440,innerWidth-24);
    menu.style.left=Math.max(8,Math.min(innerWidth-w-8,r.right-w))+'px';
    menu.style.top=(r.bottom+7)+'px';
    menu.style.maxHeight=Math.max(80,innerHeight-r.bottom-18)+'px';
  };
  menu.addEventListener('beforetoggle',e=>{if(e.newState==='open')ubicar()});
  menu.addEventListener('click',e=>{if(e.target.closest('button'))cerrar()},true);
  window.addEventListener('resize',cerrar);
  document.addEventListener('scroll',e=>{if(!menu.contains(e.target))cerrar()},true);
  for(const ev of ['session-changed','role-changed','permissions-changed','database-changed','session-ended','page-changed'])document.addEventListener('sisventas:'+ev,cerrar);
})();
