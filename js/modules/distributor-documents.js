(function(root){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const amount=(n,c)=> (c==='USD'?'US$ ':'ARS $ ')+Number(n||0).toLocaleString('es-AR',{minimumFractionDigits:c==='USD'?0:2,maximumFractionDigits:c==='USD'?0:2});
 const total=items=>Math.round(items.reduce((n,i)=>n+Math.round(i.qty*i.unitPrice*100)/100,0)*100)/100;
 function warrantyLabel(w){return w?.state==='si'?w.months+' meses · Desde '+(w.start==='entrega'?'la entrega confirmada':'la instalación confirmada'):w?.state==='no'?'Configurado sin garantía':'Garantía sin definir';}
 function warrantyIssues(d){
  if(!d.warrantyReport)return [];
  if(d.type!=='remito')return ['El informe acompaña al remito de entrega.'];
  if(d.items.reduce((n,i)=>n+i.qty,0)>100)return ['El informe admite hasta 100 unidades por remito.'];
  return d.items.flatMap(i=>{if(!i.warranty||i.warranty.state==='sin_definir')return ['Falta configurar la garantía de '+i.name];const serials=(i.serials||[]).slice(0,i.qty);if(i.warranty.serialRequired&&(serials.length!==i.qty||serials.some(s=>!String(s).trim())))return ['Completá las series de '+i.name];if(new Set(serials.filter(Boolean)).size!==serials.filter(Boolean).length)return ['Hay series repetidas en '+i.name];return [];});
 }
 function warrantyBody(d){return '<section class="dd-warranty-sheet" style="break-before:page;page-break-before:always;margin-top:40px;border-top:2px solid #183e38;padding-top:24px"><h1>Informe de garantía</h1><p>'+esc(d.company?.nombre||'Distribuidora')+' · '+esc(d.company?.dir||'')+'</p><p>Remito: '+esc(d.number||'VISTA PREVIA · SIN EMITIR')+'<br>Cliente: '+esc(d.client?.name)+'<br>Emisión: '+new Date(d.createdAt||Date.now()).toLocaleDateString('es-AR')+'</p>'+(d.status==='anulado'?'<h2>COMPROBANTE ANULADO</h2>':'')+d.items.map(i=>'<section style="border-bottom:1px solid #ddd;padding:16px 0;break-inside:avoid"><h3>'+esc(i.name)+'</h3><p>Código: '+esc(i.code||'—')+' · Cantidad: '+esc(i.qty)+'</p><p>'+esc(warrantyLabel(i.warranty))+'</p>'+((i.serials||[]).filter(Boolean).length?'<p>Series: '+i.serials.filter(Boolean).map(esc).join(' · ')+'</p>':'')+'</section>').join('')+'<p><small>Condiciones guardadas al emitir este remito. La emisión del informe no registra una instalación ni reinicia una cobertura anterior.</small></p><div class="sign">Recibí el informe · Firma y aclaración</div></section>';}
 function printLayoutMarkup(){return root.SVPrintLayout?'<style>'+root.SVPrintLayout.css()+'</style><script>'+root.SVPrintLayout.source()+'</script>':'';}
 function printable(d){return '<!doctype html><html lang="es"><meta charset="utf-8"><title>'+esc(d.number||'Vista previa')+'</title><style>body{font:14px system-ui;color:#172238;max-width:850px;margin:35px auto;padding:20px}header{display:flex;justify-content:space-between;border-bottom:3px solid #183e38;padding-bottom:20px}h1{font-size:30px;margin:0}small{color:#596575}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:28px 0}td,th{padding:12px 6px;border-bottom:1px solid #ddd;text-align:left}td:last-child,th:last-child{text-align:right}.total{text-align:right;font-size:24px}p{white-space:pre-wrap}.sign{margin-top:70px;border-top:1px solid #aaa;width:250px;padding-top:10px}*{box-sizing:border-box}header>div{min-width:0}h1,h2,h3,p,td,th{overflow-wrap:anywhere}h1,h2,h3{break-after:avoid-page}p{orphans:3;widows:3}.dd-warranty-sheet>p:last-of-type{break-after:avoid-page;page-break-after:avoid}thead{display:table-header-group}tfoot{display:table-row-group}tr,.total,.sign{break-inside:avoid;page-break-inside:avoid}@page{size:A4;margin:12mm}@media print{button{display:none}body{margin:0;padding:0;max-width:none}.dd-warranty-sheet{margin-top:0!important}}</style>'+printLayoutMarkup()+'<header><div><h2>'+esc(d.company?.nombre||'Distribuidora')+'</h2>'+esc(d.company?.dir||'')+'<br>'+esc([d.company?.cuit,d.company?.tel].filter(Boolean).join(' · '))+'</div><div><h1>'+ (d.type==='recibo'?'RECIBO':'REMITO')+'</h1><p>'+esc(d.number||'VISTA PREVIA · SIN EMITIR')+'<br>'+new Date(d.createdAt||Date.now()).toLocaleDateString('es-AR')+'</p></div></header><h3>'+esc(d.client?.name||'Cliente')+'</h3><p>'+esc([d.client?.address,d.client?.contact].filter(Boolean).join('\n'))+'</p>'+(d.status==='anulado'?'<h2>ANULADO</h2><p>'+esc(d.cancelReason)+'</p>':'')+'<table><colgroup><col style="width:49%"><col style="width:11%"><col style="width:20%"><col style="width:20%"></colgroup><thead><tr><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Importe</th></tr></thead><tbody>'+d.items.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+i.qty+'</td><td>'+amount(i.unitPrice,d.currency)+'</td><td>'+amount(i.total??i.qty*i.unitPrice,d.currency)+'</td></tr>').join('')+'</tbody></table><p class="total"><strong>'+ (d.type==='recibo'?'Importe recibido: ':'Total: ')+amount(d.total,d.currency)+'</strong></p>'+(d.type==='recibo'?'<p>Medio: '+esc(d.method)+'</p>':'')+'<p>'+esc(d.notes||'')+'</p><p><small>Comprobante interno · No reemplaza la factura.</small></p><div class="sign">'+(d.type==='recibo'?'Firma de quien recibe el dinero':'Recibí conforme · Firma y aclaración')+'</div>'+(d.warrantyReport?warrantyBody(d):'')+'<p><button onclick="imprimirComprobante(this)">Imprimir / Guardar como PDF</button></p><script>async function imprimirComprobante(button){button.disabled=true;try{if(window.SVPrintLayout)await window.SVPrintLayout.ready(document);window.focus();window.print()}catch(error){alert(error.message||error)}finally{button.disabled=false}}</script></html>';}
 function quoteRefresh(record,result){
  const prices=new Map(),currency=record.currency.toLowerCase();
  const bindings=typeof module!=='undefined' && module.exports ? require('../core/product-picker-bindings') : root.SVProductPickerBindings;
  for(const p of result.products){
   if(!p?.id||prices.has(p.id))throw Error('El catálogo tiene referencias ambiguas.');
   prices.set(p.id,p);
  }
  return record.items.map(item=>{
   const product=prices.get(item.id),unitPrice=product?.[currency];
   if(!Number.isFinite(unitPrice)||unitPrice<=0)throw Error('Falta un precio vigente. Se conservaron los importes anteriores.');
   if(!item.warranty && product.warranty===undefined)return {unitPrice};
   if(!bindings?.documentWarranty)throw Error('No se pudo validar la garantía. Recargá la aplicación.');
   try{return {unitPrice,warranty:bindings.documentWarranty(product.warranty)};}
   catch(_){throw Error('Revisá la garantía de '+(item.name||item.code||'este producto')+'. Se conservaron los precios y condiciones anteriores.');}
  });
 }
 function createUI(send){
  let mounted=null;
  async function transport(path,body){
   const valid=mounted;
   if(!valid?.())throw Error('La sesión cambió');
   const result=await send(path,body);
   if(!valid())throw Error('La sesión cambió');
   return result;
  }
  let host=null,epoch=0,owner='',draft=null,options=null,documents=[],saving=false,closeLoading=null,productPicker=null;
  const context=()=>{
   const session=root._svOperacionesSesionEpoch,db=root.fbDB,user=root.fbAuth?.currentUser,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
   return ()=>session===root._svOperacionesSesionEpoch&&db===root.fbDB&&user===root.fbAuth?.currentUser&&role===root.currentRole&&revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&allowed();
  };
  const agreedPrices=new WeakMap();
  function capturePrice(item,currency,rate){agreedPrices.set(item,{amount:item.unitPrice,currency,rate:Number(rate)});}
  function changeCurrency(record,currency,rate){
    const next=record.items.map(item=>{
      if(!agreedPrices.has(item))capturePrice(item,record.currency,rate);
      const base=agreedPrices.get(item);
      if(currency===base.currency)return base.amount;
      if(!Number.isFinite(base.rate)||base.rate<=0)throw Error('Falta una cotización para cambiar la moneda.');
      const amount=currency==='USD'?base.amount/base.rate:base.amount*base.rate;
      if(!Number.isFinite(amount)||amount<=0)throw Error('No se pudo convertir el importe acordado.');
      return amount;
    });
    record.items.forEach((item,index)=>{item.unitPrice=next[index];});
    record.currency=currency;
  }
  function closeProductPicker(){productPicker?.close();productPicker=null;}
  const allowed=()=>root.currentRole==='admin'||root.SVDistribuidora?.allowed('comprobantes')||root.PERMISOS_ROLES?.[root.currentRole]?.distribuidora===true&&root.PERMISOS_ROLES?.[root.currentRole]?.acciones?.distribuidora?.comprobantes===true;
  function canLeave(){return !saving&&(!draft||!dirty()||root.confirm('Tenés un comprobante sin emitir. ¿Salir y descartar estos cambios?'));}
  function dirty(){return !!(draft&&(draft.items.length||draft.client.name||draft.client.address||draft.client.contact||draft.notes));}
  function reset(){mounted=null;if(closeLoading)closeLoading();closeProductPicker();root.SVSerialCamera?.close();epoch++;host=null;draft=null;options=null;documents=[];saving=false;root.removeEventListener?.('beforeunload',beforeUnload);}
  function beforeUnload(e){if(dirty()||saving){e.preventDefault();e.returnValue='';}}
  async function mount(target){reset();host=target;owner=root.currentUserUid;const current=epoch,actor=owner,centered=!!root.SVScreenLoading?.start;host.innerHTML='<section class="card"><h3>Comprobantes</h3>'+(centered?'':'<p role="status">Cargando comprobantes…</p>')+'</section>';root.addEventListener?.('beforeunload',beforeUnload);
   const close=root.SVScreenLoading?.start(target,'Cargando comprobantes…',{container:target.closest?.('#screen-paraguay')||undefined});let finished=false;
   const finishLoading=()=>{if(finished)return;finished=true;close?.();if(closeLoading===finishLoading)closeLoading=null;};closeLoading=finishLoading;
   const access=context(),valid=()=>current===epoch&&actor===root.currentUserUid&&host===target&&access();
   mounted=valid;
   if(!valid()){finishLoading();host.textContent='Sin acceso a comprobantes.';return;}
   try{const [o,list]=await Promise.all([transport('/opciones'),transport('')]);if(!valid())return;options=o;documents=list.documents;renderList();}catch(e){if(!valid())return;host.innerHTML='<section class="card"><h3>Comprobantes</h3><p role="alert">'+esc(e.message)+'</p><button class="btn" data-retry>Reintentar</button></section>';host.querySelector('[data-retry]')?.addEventListener('click',()=>{if(valid())return mount(target);});}finally{finishLoading();}
  }
  const style='<style>.dd-wrap [hidden]{display:none!important}.dd-wrap{max-width:1180px;margin:auto}.dd-head{display:flex;justify-content:space-between;gap:16px;align-items:center;margin-bottom:24px;flex-wrap:wrap}.dd-head h2{margin:0;font-size:25px}.dd-muted{font-size:12px;color:var(--text3);line-height:1.6}.dd-grid>*{min-width:0}.dd-fields>*{min-width:0}.dd-wrap .card{min-width:0}.dd-grid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:20px;align-items:start}.dd-fields{display:grid;grid-template-columns:1fr 1fr;gap:16px}.dd-label{display:flex;flex-direction:column;gap:7px;color:var(--text3);font-size:12px}.dd-label input,.dd-label select,.dd-label textarea{width:100%;box-sizing:border-box;background:var(--surface2,#1c2942);color:var(--text);border:1px solid var(--border);border-radius:9px;padding:12px;font:inherit;font-size:14px;min-height:44px}.dd-wrap .card{margin-bottom:18px}.dd-wrap th,.dd-wrap td{padding:12px 8px}.dd-wrap table{width:100%}.dd-summary{position:sticky;top:16px;background:var(--surface,#111e30)}.dd-summary strong{display:block;font-size:30px;margin:12px 0;color:var(--green)}.dd-actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:24px;padding-top:18px;border-top:1px solid var(--border)}.dd-list-row{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:16px 0;border-bottom:1px solid var(--border);flex-wrap:wrap}.dd-chip{border:1px solid var(--border);border-radius:20px;padding:5px 10px;font-size:11px}.dd-notice{padding:12px;border-left:3px solid var(--green);background:rgba(70,190,138,.07);border-radius:7px;line-height:1.6;font-size:12px}.dd-preview{width:100%;height:65vh;background:white;border:0;border-radius:10px}.dd-msg{color:var(--yellow);font-size:13px;white-space:pre-wrap}.dd-number{max-width:100%;overflow-wrap:anywhere}.dd-row-qty{width:68px;padding:10px;background:var(--surface2);color:var(--text);border:1px solid var(--border);border-radius:8px}@media(max-width:720px){.dd-grid,.dd-fields{grid-template-columns:minmax(0,1fr)}.dd-summary{position:static}.dd-head h2{font-size:22px}.dd-table{overflow:auto}.dd-actions .btn{flex:1}.dd-wrap .card{padding:16px}}@media(min-width:601px) and (max-width:1100px) and (orientation:portrait){.dd-grid{grid-template-columns:minmax(0,1fr)}.dd-summary{position:static}.dd-fields{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}}</style>';
  function renderList(){closeProductPicker();root.SVSerialCamera?.close();draft=null;host.innerHTML=style+'<div class="dd-wrap"><div class="dd-head"><div><span class="dd-muted">DISTRIBUIDORA / CLIENTES</span><h2>Comprobantes</h2><p class="dd-muted">Entregas y recibos, con los precios guardados al emitir.</p></div><button class="btn btn-primary" data-new>＋ Nuevo comprobante</button></div><section class="card"><div class="dd-fields"><label class="dd-label">Buscar<input data-search placeholder="Cliente o comprobante…"></label><label class="dd-label">Tipo<select data-filter><option value="">Todos los comprobantes</option><option value="remito">Remitos</option><option value="recibo">Recibos</option></select></label></div><div data-documents></div><p class="dd-muted">Cada usuario consulta los comprobantes que emitió.</p></section></div>';
   const draw=()=>{const search=host.querySelector('[data-search]').value.toLowerCase(),type=host.querySelector('[data-filter]').value;const rows=documents.filter(d=>(!type||d.type===type)&&(d.client.name+' '+d.number).toLowerCase().includes(search));host.querySelector('[data-documents]').innerHTML=rows.length?rows.map(d=>'<div class="dd-list-row"><div><b>'+esc(d.client.name)+'</b><p class="dd-muted dd-number">'+esc(d.number)+' · '+new Date(d.createdAt).toLocaleDateString('es-AR')+'</p><span class="dd-chip">'+(d.type==='remito'?'Remito':'Recibo')+' · '+esc(d.status)+'</span></div><div><b>'+amount(d.total,d.currency)+'</b> <button class="btn btn-sm" data-open="'+esc(d.id)+'">Ver comprobante</button></div></div>').join(''):'<p class="dd-muted" style="padding:36px 0;text-align:center">'+(documents.length?'No hay comprobantes con ese filtro.':'Todavía no emitiste comprobantes. Creá el primero cuando lo necesites.')+'</p>';host.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>showDocument(documents.find(d=>d.id===b.dataset.open)));};host.querySelector('[data-search]').oninput=draw;host.querySelector('[data-filter]').onchange=draw;draw();host.querySelector('[data-new]').onclick=newDraft;
  }
  function newDraft(){draft={id:root.crypto.randomUUID(),type:'remito',currency:'USD',client:{name:'',address:'',contact:''},items:[],method:'efectivo',notes:'',warrantyReport:false};renderForm();}
  function read(){host.querySelectorAll('[data-bind]').forEach(e=>{const parts=e.dataset.bind.split('.');if(parts.length===2)draft[parts[0]][parts[1]]=e.value;else if(parts[0]!=='currency')draft[parts[0]]=e.value;});draft.warrantyReport=draft.type==='remito'&&!!host.querySelector('[data-warranty-check]')?.checked;}
  function renderForm(){closeProductPicker();root.SVSerialCamera?.close();host.innerHTML=style+'<div class="dd-wrap"><div class="dd-head"><div><span class="dd-muted">COMPROBANTES / NUEVO</span><h2>Preparar comprobante</h2><p class="dd-muted">Elegí qué entregás o qué importe recibís.</p></div><button class="btn" data-back>← Volver al listado</button></div><div class="dd-grid"><div><section class="card"><h3>1. Comprobante y cliente</h3><div class="dd-fields"><label class="dd-label">Tipo<select data-bind="type"><option value="remito">Remito de entrega</option><option value="recibo">Recibo de dinero</option></select></label><label class="dd-label">Moneda<select data-bind="currency"><option value="USD">Dólares · USD</option><option value="ARS">Pesos · ARS</option></select></label><label class="dd-label">Nombre del cliente<input data-bind="client.name" maxlength="160" placeholder="Nombre o razón social" required></label><label class="dd-label">Teléfono o correo<input data-bind="client.contact" maxlength="160" placeholder="Contacto del cliente"></label><label class="dd-label" style="grid-column:1/-1">Dirección de entrega<input data-bind="client.address" maxlength="240" placeholder="Calle, altura y localidad"></label><label class="dd-label" data-method hidden>Medio de pago<select data-bind="method"><option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option><option value="tarjeta">Tarjeta</option><option value="otro">Otro</option></select></label></div></section><section class="card"><h3>2. Productos</h3><p class="dd-muted">Buscá con foto, código o nombre entre los productos del catálogo de Distribuidora.</p><button type="button" class="btn" data-add style="margin:16px 0">＋ Buscar y agregar producto</button><div class="dd-table"><table><thead><tr><th>Producto</th><th>Cant.</th><th>Venta unitaria</th><th>Subtotal</th><th></th></tr></thead><tbody data-lines></tbody></table></div><button class="btn btn-sm" data-refresh style="margin-top:16px">↻ Actualizar precios del catálogo</button></section><section class="card" data-warranty-section><h3>3. Informe de garantía</h3><label style="display:flex;align-items:center;gap:10px"><input type="checkbox" data-warranty-check> Entregar informe de garantía del producto</label><p class="dd-muted" style="margin-top:10px">Se agrega una hoja al remito con las condiciones guardadas y las series que correspondan.</p><div data-warranty-lines></div><p class="dd-msg" data-warranty-status role="status"></p></section><section class="card"><h3>4. Observaciones</h3><label class="dd-label">Detalle para el cliente<textarea data-bind="notes" maxlength="1500" rows="3" placeholder="Condiciones de entrega, aclaraciones…"></textarea></label></section></div><aside class="card dd-summary"><span class="dd-muted">RESUMEN DEL COMPROBANTE</span><h3 data-type-label>Remito de entrega</h3><span class="dd-muted" data-count>Sin productos</span><strong data-total>'+amount(0,draft.currency)+'</strong><p class="dd-muted" data-rate></p><div class="dd-notice">Al emitir quedan fijos los precios, la cotización y los datos de este comprobante.</div><p class="dd-muted">Comprobante interno. No reemplaza la factura. La emisión no mueve stock ni registra un cobro en Caja.</p><p class="dd-msg" data-message role="status"></p><div class="dd-actions"><button class="btn btn-primary" data-preview style="width:100%">Vista previa y emitir →</button></div></aside></div></div>';
   host.querySelectorAll('[data-bind]').forEach(e=>{const p=e.dataset.bind.split('.');e.value=p.length===2?draft[p[0]][p[1]]:draft[p[0]];if(e.dataset.bind!=='currency')e.oninput=()=>{read();update();};});
   host.querySelector('[data-warranty-check]').checked=!!draft.warrantyReport;host.querySelector('[data-warranty-check]').onchange=()=>{read();renderWarranty();update();};host.querySelector('[data-bind="type"]').onchange=()=>{read();renderWarranty();update();};
   host.querySelector('[data-bind="currency"]').onchange=event=>{
    const input=event.currentTarget,message=host.querySelector('[data-message]');
    try{changeCurrency(draft,input.value,options.rate);}catch(error){input.value=draft.currency;message.textContent=error.message;return;}
    closeProductPicker();read();message.textContent='';renderLines();update();
   };
   host.querySelector('[data-back]').onclick=()=>{read();if(!dirty()){renderList();return;}const box=host.querySelector('[data-message]');box.innerHTML='Hay cambios sin emitir. <button class="btn btn-sm" data-discard>Descartar y volver</button>';box.querySelector('[data-discard]').onclick=renderList;};
   host.querySelector('[data-add]').onclick=event=>{
    if(!root.SVCatalogProductPicker||!root.verificarSeleccionProductoClasico){host.querySelector('[data-message]').textContent='No se pudo abrir el buscador de productos. Recargá y reintentá.';return;}
    const stamp=epoch,record=draft,opener=event.currentTarget,guard=root.svCapturarContextoOperacion?.();
    const isCurrent=()=>stamp===epoch&&owner===root.currentUserUid&&draft===record&&opener.isConnected&&!saving&&
      (!guard||guard())&&root.SVDistribuidora?.allowed('comprobantes')===true;
    let pending=false;
    const originalCurrency=record.currency;
    root.SVCatalogProductPicker.open({currency:originalCurrency,products:options.products.map(p=>({...p,image:p.image||root.prodData?.[p.id]?.imagenUrl||''})),onSelect:async id=>{
      const product=options.products.find(p=>p.id===id);if(!product||pending||!isCurrent()||record.currency!==originalCurrency)return;
      pending=true;const amount=product[originalCurrency.toLowerCase()];
      try{await root.verificarSeleccionProductoClasico({consumer:'distribuidora-comprobante',
      candidate:{productKey:id,code:String(product.code||''),name:String(product.name||'Producto'),unit:String(product.unit||'Unidad'),indicativeQuote:Number.isFinite(amount)&&amount>0?{amount,currency:originalCurrency,basis:'unit-sale'}:null},
      captureContext:()=>({allowed:isCurrent()&&record.currency===originalCurrency,epoch:root._svOperacionesSesionEpoch||0,viewEpoch:stamp,uid:root.currentUserUid}),
      getContext:()=>({documentId:record.id,currency:record.currency}),
      onAdd:(_item,line)=>{
        if(!isCurrent()||!line)throw new Error('El comprobante cambió.');
        const previous=record.items.find(item=>item.id===line.id);
        if(previous)previous.qty=Math.min(999,previous.qty+1);
        else if(record.items.length<50){capturePrice(line,record.currency,options.rate);record.items.push(line);}
        else{host.querySelector('[data-message]').textContent='El comprobante admite hasta 50 productos diferentes.';return;}
        renderLines();update();
      }
      });}catch(error){if(isCurrent())host.querySelector('[data-message]').textContent=error.message;}finally{pending=false;}
    }});
    productPicker={close:()=>root.SVCatalogProductPicker.close()};
   };
   const refresh=host.querySelector('[data-refresh]');
   refresh.onclick=async()=>{
    if(refresh.disabled||saving||!draft)return;
    const stamp=epoch,record=draft,access=context(),snapshot=JSON.stringify(record.items),currency=record.currency;
    const valid=()=>stamp===epoch&&owner===root.currentUserUid&&record===draft&&access()&&!saving&&host.querySelector('[data-refresh]')===refresh;
    if(!valid())return;
    refresh.disabled=true;
    try{
     const result=await transport('/opciones');
     if(!valid())return;
     if(currency!==record.currency||snapshot!==JSON.stringify(record.items))throw Error('El borrador cambió. Volvé a actualizar.');
     const next=quoteRefresh(record,result);
     options=result;
     record.items.forEach((item,i)=>{Object.assign(item,next[i]);capturePrice(item,currency,result.rate);});
     renderLines();update();host.querySelector('[data-message]').textContent='Precios actualizados. Revisá el total antes de emitir.';
    }catch(e){if(valid())host.querySelector('[data-message]').textContent=e.message;}
    finally{refresh.disabled=false;}
   };
   host.querySelector('[data-preview]').onclick=()=>{read();const issues=warrantyIssues(draft);if(issues.length){host.querySelector('[data-message]').textContent=issues.join(' · ');return;}if(!draft.client.name.trim()||!draft.items.length||draft.items.some(i=>!Number.isInteger(i.qty)||i.qty<1||i.qty>999||!(i.unitPrice>0))){host.querySelector('[data-message]').textContent='Completá el cliente y revisá productos, cantidades y precios.';return;}showDocument({...draft,total:total(draft.items),company:options.company,rate:options.rate},true);};renderLines();update();
  }
  function renderLines(){host.querySelector('[data-lines]').innerHTML=draft.items.length?draft.items.map((i,n)=>'<tr><td><b>'+esc(i.name)+'</b><div class="dd-muted">'+esc(i.code)+'</div></td><td><input class="dd-row-qty" type="number" inputmode="numeric" min="1" max="999" step="1" data-qty="'+n+'" aria-label="Cantidad de '+esc(i.name)+'" value="'+i.qty+'"></td><td>'+amount(i.unitPrice,draft.currency)+'</td><td data-subtotal="'+n+'">'+amount(i.qty*i.unitPrice,draft.currency)+'</td><td><button class="btn btn-sm" data-remove="'+n+'" aria-label="Quitar '+esc(i.name)+'">×</button></td></tr>').join(''):'<tr><td colspan="5" class="dd-muted">Buscá y agregá los productos de este comprobante.</td></tr>';host.querySelectorAll('[data-qty]').forEach(e=>e.oninput=()=>{const i=draft.items[Number(e.dataset.qty)];i.qty=Number(e.value);host.querySelector('[data-subtotal="'+e.dataset.qty+'"]').textContent=amount(i.qty*i.unitPrice,draft.currency);renderWarranty();update();});host.querySelectorAll('[data-remove]').forEach(e=>e.onclick=()=>{draft.items.splice(Number(e.dataset.remove),1);renderLines();update();});renderWarranty();}
  function renderWarranty(){
   root.SVSerialCamera?.close();
   const box=host.querySelector('[data-warranty-lines]'),status=host.querySelector('[data-warranty-status]');if(!box)return;
   if(!draft.warrantyReport){box.replaceChildren();status.textContent='';return;}
   if(draft.items.reduce((n,i)=>n+i.qty,0)>100){box.replaceChildren();status.textContent='El informe admite hasta 100 unidades por remito.';return;}
   box.innerHTML=draft.items.map((i,index)=>{const qty=Number.isInteger(i.qty)&&i.qty>0?i.qty:0;i.serials=Array.from({length:qty},(_,n)=>String(i.serials?.[n]||''));return '<section style="border-top:1px solid var(--border);padding-top:14px;margin-top:14px"><b>'+esc(i.name)+'</b><p class="dd-muted">'+esc(warrantyLabel(i.warranty))+'</p>'+(i.warranty?.state==='si'?'<div class="dd-fields">'+i.serials.map((s,n)=>'<label class="dd-label">Serie · Unidad '+(n+1)+(i.warranty.serialRequired?' (obligatoria)':' (opcional)')+'<input maxlength="120" data-serial="'+index+'|'+n+'" aria-label="Serie de '+esc(i.name)+' · Unidad '+(n+1)+'" value="'+esc(s)+'"><button type="button" class="btn btn-sm" data-scan="'+index+'|'+n+'" aria-label="Escanear serie de '+esc(i.name)+' · Unidad '+(n+1)+'">▣ Escanear con cámara</button></label>').join('')+'</div>':'')+'</section>';}).join('');
   const notice=()=>{status.textContent=warrantyIssues(draft).join(' · ');};box.querySelectorAll('[data-serial]').forEach(e=>e.oninput=()=>{const [i,n]=e.dataset.serial.split('|').map(Number);draft.items[i].serials[n]=e.value;notice();});box.querySelectorAll('[data-scan]').forEach(b=>b.onclick=()=>{const target=box.querySelector('[data-serial="'+b.dataset.scan+'"]');if(!root.SVSerialCamera){status.textContent='El lector no está disponible. Podés escribir la serie.';return;}root.SVSerialCamera.open({label:target.getAttribute('aria-label'),onRead:value=>{if(!target.isConnected)return;target.value=value;target.oninput();status.textContent=warrantyIssues(draft).join(' · ')||'Serie leída. Revisala antes de emitir.';}});});notice();
  }
  function update(){host.querySelector('[data-warranty-section]').hidden=draft.type!=='remito';host.querySelector('[data-warranty-check]').checked=!!draft.warrantyReport;host.querySelector('[data-total]').textContent=amount(total(draft.items),draft.currency);host.querySelector('[data-count]').textContent=draft.items.length+(draft.items.length===1?' producto · ':' productos · ')+draft.items.reduce((n,i)=>n+i.qty,0)+(draft.items.reduce((n,i)=>n+i.qty,0)===1?' unidad':' unidades');host.querySelector('[data-type-label]').textContent=draft.type==='remito'?'Remito de entrega':'Recibo de dinero';host.querySelector('[data-method]').hidden=draft.type!=='recibo';host.querySelector('[data-rate]').textContent=options.rate>0?'Cotización al preparar: ARS $ '+options.rate.toLocaleString('es-AR')+' por USD':'Cotización no disponible';}
  function showDocument(d,preview=false){
   root.SVSerialCamera?.close();const documentHtml=printable(d);host.innerHTML=style+'<div class="dd-wrap"><div class="dd-head"><div><span class="dd-muted">'+(preview?'REVISIÓN ANTES DE EMITIR':'COMPROBANTE GUARDADO')+'</span><h2>'+(preview?'Vista previa':d.type==='remito'?'Remito de entrega':'Recibo de dinero')+'</h2></div><button class="btn" data-return>← '+(preview?'Seguir editando':'Volver al listado')+'</button></div><section class="card"><iframe class="dd-preview" title="Vista previa del comprobante" sandbox="allow-same-origin allow-scripts allow-modals"></iframe><p class="dd-msg" role="status" data-result></p><div class="dd-actions"><button class="btn btn-primary" data-final>'+(preview?'Confirmar emisión':'Imprimir / Guardar PDF')+'</button>'+(!preview&&d.status!=='anulado'?'<button class="btn" data-cancel>Anular comprobante</button>':'')+'</div></section></div>';
   const frame=host.querySelector('iframe'),frameLoaded=new Promise(resolve=>{frame.onload=resolve;});frame.srcdoc=documentHtml;
   host.querySelector('[data-return]').onclick=()=>preview?renderForm():renderList();
   host.querySelector('[data-final]').onclick=async()=>{if(!preview){const button=host.querySelector('[data-final]'),stamp=epoch;button.disabled=true;try{await frameLoaded;if(root.SVPrintLayout)await root.SVPrintLayout.ready(frame.contentDocument||frame.contentWindow.document);if(stamp!==epoch||owner!==root.currentUserUid||frame.isConnected===false)return;frame.contentWindow.focus();frame.contentWindow.print();}catch(error){if(stamp===epoch)host.querySelector('[data-result]').textContent=error.message||String(error);}finally{button.disabled=false;}return;}if(saving)return;saving=true;host.querySelector('[data-result]').textContent='Emitiendo comprobante…';host.querySelectorAll('button').forEach(b=>b.disabled=true);const stamp=epoch;try{const result=await transport('/emitir',{...draft,items:draft.items.map(i=>({id:i.id,qty:i.qty,price:i.unitPrice,warranty:i.warranty,serials:(i.serials||[]).slice(0,i.qty)}))});if(stamp!==epoch||owner!==root.currentUserUid)return;draft=null;documents=[result.document,...documents.filter(r=>r.id!==result.document.id)];showDocument(result.document);}catch(e){if(stamp===epoch){host.querySelector('[data-result]').textContent=e.message;host.querySelectorAll('button').forEach(b=>b.disabled=false);}}finally{if(stamp===epoch)saving=false;}};
   host.querySelector('[data-cancel]')?.addEventListener('click',()=>{const form=document.createElement('div');form.innerHTML='<p>El comprobante se conservará con su motivo de anulación.</p><label class="dd-label">Motivo<input maxlength="500" data-reason></label><div class="dd-actions"><button class="btn" data-confirm-cancel>Confirmar anulación</button><button class="btn" data-dismiss>Cancelar</button></div>';host.querySelector('.card').appendChild(form);host.querySelector('[data-cancel]').disabled=true;form.querySelector('[data-dismiss]').onclick=()=>showDocument(d);form.querySelector('[data-confirm-cancel]').onclick=async()=>{const reason=form.querySelector('[data-reason]').value.trim();if(!reason)return;const stamp=epoch;saving=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);try{const result=await transport('/anular',{id:d.id,reason});if(stamp!==epoch||owner!==root.currentUserUid)return;documents=documents.map(r=>r.id===d.id?result.document:r);showDocument(result.document);}catch(e){if(stamp===epoch){host.querySelector('[data-result]').textContent=e.message;form.querySelectorAll('button').forEach(b=>b.disabled=false);}}finally{if(stamp===epoch)saving=false;}};});
  }
  return {mount,reset,canLeave,allowed};
 }
 async function request(path,body){const user=root.fbAuth?.currentUser,uid=root.currentUserUid;if(!user||user.uid!==uid)throw Error('Ingresá con tu cuenta para emitir comprobantes');const base=root.SISVENTAS_FUNCTIONS.cotizadorProveedor,db=root.fbDB,role=root.currentRole,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
  function check(){
   if(root.fbAuth?.currentUser!==user||uid!==root.currentUserUid||role!==root.currentRole||db!==root.fbDB||
      revision!==root.PERMISOS_ROLES?.[role]?.indiceRevision||base!==root.SISVENTAS_FUNCTIONS.cotizadorProveedor||
      !root.SVDistributorDocuments.allowed())throw Error('La sesión cambió');
  }
  check();const token=await user.getIdToken();check();
  const r=await fetch(base+'/distribuidora/comprobantes'+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(60000)});check();const result=await r.json();check();if(!r.ok||!result.ok)throw Error(result.mensaje||'No se pudo confirmar el comprobante');return result;}
 const api={createUI,printable,total,warrantyBody,warrantyIssues,quoteRefresh};if(typeof module!=='undefined')module.exports=api;
 root.SVDistributorDocumentsFactory=api;
 if(root.document){root.SVDistributorDocuments=createUI(request);document.addEventListener('sisventas:session-ended',()=>root.SVDistributorDocuments.reset());}
})(typeof window==='undefined'?{}:window);
