(function(root){'use strict';
// Explicit adapter only. No Firebase access, timers or implicit writes.
function mount(host,{adapter,session}){
 if(!root.SVInventoryBalanceConsumers?.office)throw Error('Falta el lector compartido de inventario.');
 let rows=[],cursor=null,query='',order='quantity-desc',busy=false,epoch=0,destroyed=false,dialog=null,releasePicker=null,sourceLoaded=false,sourceError=null;
 const initial=session(),authorized=()=>{const s=session();return s?.uid===initial?.uid&&s?.revision===initial?.revision&&s?.active===true&&!s.viewAs&&s.allowed===true&&['admin','administrativo'].includes(s.role);};
 host.innerHTML='<section class="office-stock"><header><h2>Stock de oficina</h2><div class="office-stock-actions"><button type="button" data-add class="office-stock-icon" aria-label="Agregar stock" title="Agregar stock"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg></button><button type="button" data-refresh class="office-stock-icon" aria-label="Actualizar" title="Actualizar"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.5-1L20 9M4 15l2.4 3A7 7 0 0 0 18 17"/></svg></button></div></header><form data-search><div class="office-stock-searchbox"><input type="search" aria-label="Buscar producto" placeholder="Filtrar productos cargados…"><button class="office-stock-icon office-stock-search-submit" aria-label="Buscar" title="Buscar"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button></div><button type="button" data-sort class="office-stock-icon" aria-label="Filtros y orden" title="Filtros y orden" aria-expanded="false"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M7 12h10M10 17h4"/></svg></button></form><label class="office-stock-order" hidden>Ordenar productos cargados <select data-order aria-label="Ordenar productos cargados"><option value="quantity-desc">Mayor cantidad primero</option><option value="quantity-asc">Menor cantidad primero</option><option value="name">Nombre</option></select></label><p data-status role="status" aria-live="polite"></p><button type="button" data-retry hidden>Reintentar</button><p data-review role="status" hidden></p><div data-list></div><button type="button" data-more hidden>Ver más</button></section>';
 const status=host.querySelector('[data-status]'),list=host.querySelector('[data-list]'),search=host.querySelector('input'),more=host.querySelector('[data-more]');
 function balanceRows(source){const reader=root.SVInventoryBalanceConsumers.office({capture:()=>initial,current:()=>!destroyed&&authorized(),allowed:authorized,getPage:()=>({loaded:sourceLoaded,error:sourceError,rows:source,cursor,complete:!cursor})});const values=reader.readMany(source.map(row=>row.productKey||row.key));return source.map((row,index)=>({...row,balance:values[index]}));}
 function render(){const current=balanceRows(adapter.redecorate?adapter.redecorate(rows):rows);const duplicates=new Map();for(const row of current)if(row.productKey)duplicates.set(row.productKey,(duplicates.get(row.productKey)||0)+1);const reviewNotice=host.querySelector('[data-review]'),invalid=current.filter(row=>row.invalid||!row.balance.known);reviewNotice.hidden=!invalid.length;reviewNotice.textContent=invalid.length?'Revisar cantidades: '+invalid.map(row=>row.name+' · '+row.code).join('; ')+'.':'';list.replaceChildren();for(const row of current.filter(r=>!r.balance.known||r.balance.general>0).filter(r=>(globalThis.SVSmartSearch?.contains((r.name+' '+r.code).toLocaleLowerCase(), query.toLocaleLowerCase()) ?? (r.name+' '+r.code).toLocaleLowerCase().includes(query.toLocaleLowerCase()))).sort((a,b)=>order==='name'?a.name.localeCompare(b.name,'es'):(((a.balance.general??-1)-(b.balance.general??-1))*(order==='quantity-desc'?-1:1)||a.name.localeCompare(b.name,'es')))){const el=document.createElement('article'),image=document.createElement('img'),name=document.createElement('span'),amount=document.createElement('strong'),edit=document.createElement('button'),history=document.createElement('button');image.alt='';image.src=row.photo||'';const productName=document.createElement('span'),productCode=document.createElement('small');productName.textContent=row.name;productCode.textContent='Código: '+row.code;name.className='office-stock-product-label';name.append(productName,productCode);const review=row.review||duplicates.get(row.productKey)>1||!row.balance.known;amount.textContent=!row.balance.known?'Disponible por revisar':new Intl.NumberFormat('es-AR',{maximumFractionDigits:20}).format(row.balance.general)+' '+row.unitLabel+(review?' · Producto por identificar':'');if(review)amount.title=duplicates.get(row.productKey)>1?'Hay varios registros de stock vinculados al mismo producto. El ajuste se bloquea para evitar modificar el registro equivocado.':'No se pudo vincular este stock con un único producto activo del catálogo. Hay que revisar el vínculo antes de ajustar.';edit.type=history.type='button';edit.textContent='✎';edit.setAttribute('aria-label','Editar cantidad de '+row.name);edit.disabled=!authorized()||review;history.disabled=edit.disabled;history.textContent='Historial';amount.tabIndex=0;amount.setAttribute('role','button');amount.setAttribute('aria-label','Ver compras y ajustes de '+row.name);amount.onclick=()=>openProvenance(row,review);amount.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();openProvenance(row,review);}};edit.onclick=()=>open(row);history.onclick=()=>openHistory(row);el.append(image,name,amount,edit,history);list.append(el);}more.hidden=!cursor;}
 const retry=host.querySelector('[data-retry]');
 let retryAppend=false;
 retry.onclick=()=>load(retryAppend);
 async function load(append=false){if(busy||destroyed)return;retry.hidden=true;busy=true;const turn=++epoch,before=rows.length;more.disabled=true;more.textContent=append?'Cargando…':'Ver más';host.querySelector('[data-refresh]').disabled=true;status.textContent='Cargando stock…';try{if(!authorized())throw Error('No tenés acceso a Stock de oficina.');const result=await adapter.list({query,cursor:append?cursor:null,limit:50});if(destroyed||turn!==epoch||!authorized())return;rows=Array.from(new Map((append?rows.concat(result.rows):result.rows).map(r=>[r.key,r])).values());cursor=result.cursor||null;sourceLoaded=true;sourceError=null;render();status.textContent=append&&rows.length===before&&cursor?'No se agregaron productos disponibles. Quedan registros por revisar.':balanceRows(adapter.redecorate?adapter.redecorate(rows):rows).some(r=>!r.balance.known)?'Hay saldos por revisar. No se consideran cero.':balanceRows(rows).some(r=>r.balance.known&&r.balance.general>0)?'':cursor?'Quedan registros por revisar. Usá Ver más para continuar.':'Sin stock disponible.';}catch(e){if(!destroyed&&turn===epoch){sourceError=e;sourceLoaded=false;render();status.textContent=e.message;retryAppend=append;retry.hidden=!authorized();}}finally{if(turn===epoch){busy=false;more.disabled=false;more.textContent='Ver más';host.querySelector('[data-refresh]').disabled=false;}}}
 function createDialog(title){if(dialog)return null;const d=document.createElement('dialog');d.className='office-stock-dialog';const h=document.createElement('h3');h.textContent=title;d.append(h);document.body.append(d);dialog=d;const origin=document.activeElement;d.addEventListener('close',()=>{d.remove();if(dialog===d)dialog=null;if(!destroyed&&authorized()&&origin?.isConnected)origin.focus();});d.addEventListener('keydown',e=>e.stopPropagation());return d;}
 if(root.SVCountReader?.allowed()&&authorized()){
  const scan=document.createElement('button');
  scan.type='button';scan.className='office-stock-icon';scan.dataset.countLaunch='';
  scan.title='Lector de stock';scan.setAttribute('aria-label',scan.title);scan.innerHTML='<i class="ti ti-barcode" style="font-size:22px"></i>';
  host.querySelector('.office-stock-actions').prepend(scan);
  scan.onclick=async()=>{
   if(!authorized()||destroyed||!root.SVCountReader.allowed())return;
   scan.disabled=true;
   try{
    const catalog=new Map(),seen=new Set();
    const add=batch=>{for(const r of batch)if(r.productKey&&!r.invalid&&!r.review&&!r.canZero)catalog.set(r.productKey,r);};
    add(adapter.redecorate?adapter.redecorate(rows):rows);
    let next=rows.length?cursor:null;
    if(!root.SVDataReadiness?.status(['productos']).ready&&(next||!rows.length))do{
     if(seen.has(next))throw Error('No se pudo completar el listado.');
     seen.add(next);
     const page=await adapter.list({cursor:next,limit:50,query:''});
     if(!authorized()||destroyed||!root.SVCountReader.allowed())return;
     add(page.rows);next=page.cursor;
    }while(next);
    if(root.SVDataReadiness?.status(['productos']).ready&&root.esProductoManoDeObra){
     for(const p of Object.values(root.prodData||{})){
      if(!p?.fbKey||p.eliminado||p.activo===false||p.estado==='inactivo'||root.esProductoManoDeObra(p)||catalog.has(p.fbKey))continue;
      catalog.set(p.fbKey,{key:p.fbKey,productKey:p.fbKey,code:p.codigo||p.cod||p.fbKey,name:p.nombre||p.descripcion,unitLabel:p.unidad,photo:p.imagenUrl});
     }
    }
    if(!catalog.size)throw Error('No hay productos disponibles para contar.');
    root.SVCountReader.open({review:true,valid:()=>authorized()&&!destroyed&&host.isConnected,
     items:Array.from(catalog.values(),r=>({key:r.productKey,code:r.code,name:r.name,image:r.photo,min:0,whole:/^(unidad|unidades|u|un|ud|uds)$/i.test(r.unitLabel),info:r.inventory?'Libre '+r.inventory.general:'Se verificará el stock al revisar'})),
     detail:item=>adapter.detail(item.key),
     async saveCount(body){
      if(destroyed||!authorized())throw Error('La sesión cambió.');
      const result=await adapter.save(body);
      if(destroyed||!authorized())return;
      if(!result?.inventory||result.committed===false)throw Error('Revisá el resultado del ajuste en Stock.');
      const row=catalog.get(body.productKey);
      row.inventory=result.inventory;
      const previous=rows.find(r=>(r.productKey||r.key)===body.productKey);
      if(previous)previous.inventory=result.inventory;
      else rows.push(row);
      render();
      status.textContent='Cantidad actualizada.';
      return result.inventory;
     }
    });
   }catch(e){if(!destroyed)status.textContent=e.message;}finally{scan.disabled=false;}
  };
 }
 async function open(row,adding=false,counted=null){if(!authorized())return;const d=createDialog(row.name);if(!d)return;const form=document.createElement('form');form.innerHTML='<label>Nueva cantidad<input name="quantity" type="text" inputmode="decimal" required></label><label>Observación<textarea name="reason" maxlength="240" required placeholder="Control de stock interno"></textarea></label><p role="status" aria-live="polite"></p><footer><button type="button" data-cancel>Cancelar</button><button type="submit">Guardar</button></footer>';d.append(form);const qty=form.elements.quantity,reason=form.elements.reason,message=form.querySelector('[role=status]'),save=form.querySelector('[type=submit]');let saving=false,command=null,expectedHash=null,ready=!adapter.detail;root.SVInventoryBalanceConsumers.limitInput(qty);const label=qty.parentElement.firstChild;function prepare(){if(row.canZero&&!adding){label.textContent='Confirmar ajuste a cero';qty.value='0';qty.readOnly=true;return;}label.textContent=adding&&row.inventory?"Cantidad a agregar":"Nueva cantidad disponible";qty.value=adding&&row.inventory?"":(row.inventory?.general==null?"":String(row.inventory.general));}qty.value=(row.inventory?.general==null?'':String(row.inventory.general));form.querySelector('[data-cancel]').onclick=()=>{if(!saving)d.close();};d.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
 form.onsubmit=async e=>{e.preventDefault();if(saving||!ready)return;if(!authorized()){message.textContent='La sesión cambió. Volvé a abrir el módulo.';return;}let quantity=qty.value.trim().replace(',','.');try{const entered=root.SVOfficeStockAdjustment.quantity(quantity);if(adding&&entered<=0)throw Error('Ingresá una cantidad mayor que cero.');if(adding&&row.inventory){const money=root.SVCommercialMoney,left=money.decimal(row.inventory.general),right=money.decimal(entered),sum=money.quantitySum([row.inventory.general,entered]),actual=money.decimal(sum);if(actual.n*left.d*right.d!==(left.n*right.d+right.n*left.d)*actual.d)throw Error('La suma tiene más precisión de la que se puede conservar.');quantity=String(sum);}}catch(error){message.textContent=error.message;return;}if(!command||command.quantity!==quantity||command.reason!==reason.value.trim())command={id:root.crypto.randomUUID(),productKey:row.productKey||row.key,quantity,reason:reason.value.trim(),...(expectedHash?{expectedHash}:{unit:row.unit,expected:structuredClone(row.inventory)})};saving=true;save.disabled=true;qty.disabled=reason.disabled=true;save.textContent='Guardando…';message.textContent='';try{const result=await adapter.save(command);if(destroyed||!authorized())return;const confirmed=result.inventory??(adapter.detail?(await adapter.detail(row.productKey||row.key)).inventory:null);if(destroyed||!authorized())return;if(!confirmed)throw Error('El guardado se confirmó. Actualizá Stock para consultar la cantidad.');row.inventory=confirmed;const previous=rows.find(r=>(r.productKey||r.key)===(row.productKey||row.key));if(previous)row.key=previous.key;if(!rows.some(r=>r.key===row.key))rows.push(row);else rows=rows.map(r=>r.key===row.key?row:r);render();d.close();status.textContent='Cantidad actualizada.';}catch(error){
  // A terminal rejection consumes this ID. An uncertain outcome must keep it.
  const rejected=['SV_LABOR_CANCELLED','SV_LABOR_REJECTED'].includes(error?.code);
  if(rejected)command=null;
  if(!destroyed)message.textContent=rejected?'El ajuste fue rechazado. Revisá el conteo antes de volver a guardar.':error.message;
 }finally{saving=false;if(d.isConnected){save.disabled=false;qty.disabled=reason.disabled=false;save.textContent='Guardar';}}};d.showModal();if(adapter.detail){qty.disabled=reason.disabled=save.disabled=true;message.textContent='Comprobando cantidad…';try{const detail=await adapter.detail(row.productKey||row.key);if(!d.isConnected||destroyed||!authorized())return;row.inventory=detail.inventory;expectedHash=detail.expectedHash;prepare();ready=true;if(counted!==null){qty.value=String(counted);reason.value='Conteo por código';}message.textContent=detail.inventory?(adding?'Disponible actual: '+detail.inventory.general+' '+row.unitLabel+'. Se sumará la cantidad ingresada.':''):'Sin cantidad anterior registrada. Ingresá el conteo inicial verificado.';if(counted!==null)message.textContent='Disponible '+(detail.inventory?.general??0)+' · Contado '+counted;
 qty.disabled=reason.disabled=save.disabled=false;}catch(error){if(d.isConnected)message.textContent=error.message;}}if(ready){qty.focus();qty.select();}}
 function chooseProduct(){
  if(!authorized())return;
  if(!root.SVProductSelector?.openClassicSession){status.textContent='No está disponible el buscador de productos.';return;}
  const d=createDialog('Agregar stock');if(!d)return;
  const input=document.createElement('input'),results=document.createElement('div'),close=document.createElement('button');
  input.type='search';input.placeholder='Nombre o código del producto';input.setAttribute('aria-label','Buscar producto para agregar stock');
  close.type='button';close.textContent='Cancelar';close.onclick=()=>d.close();d.append(input,results,close);
  const turn=epoch;const current=()=>!destroyed&&d.open&&turn===epoch&&authorized();
  d.showModal();
  let picker;
  try{picker=root.SVProductSelector.openClassicSession({consumer:'stock-oficina',
   captureContext:()=>{const s=session();return {allowed:current(),epoch:root._svOperacionesSesionEpoch||0,viewEpoch:turn,uid:s.uid,role:s.role,permissionRevision:root.PERMISOS_ROLES?.[s.role]?.indiceRevision??null};},
   getContext:()=>({documentId:'office-stock'}),
   onAdd:item=>{if(!current())throw Error('El módulo cambió.');const verified={key:item.selection.productKey,productKey:item.selection.productKey,code:item.code,name:item.name,unitLabel:item.unit,photo:'',inventory:null};d.addEventListener('close',()=>{if(!destroyed&&turn===epoch&&authorized())void open(verified,true);},{once:true});d.close();}
  });
  }catch(error){d.close();status.textContent=error.message;return;}
  let revision=0,timer;
  const release=()=>{if(releasePicker!==release)return;releasePicker=null;clearTimeout(timer);picker.close();};
  releasePicker=release;d.addEventListener('close',release,{once:true});
  async function choose(result,stamp){
   try{
    let value=await result;
    while(value?.status==='review'&&current()&&stamp===revision){
     if(!await root.svConfirm('El producto cambió. ¿Querés elegir '+value.item.name+' · '+value.item.code+'?')||!current()||stamp!==revision)return;
     value=await picker.acceptReview(value.reviewRef);
    }
   }catch(error){if(current()&&stamp===revision)results.textContent=error.message;}
  }
  async function render(request,stamp){
   try{
    const page=await request;if(!current()||stamp!==revision||page?.status!=='results')return;
    results.replaceChildren();
    for(const row of page.items){const button=document.createElement('button');button.type='button';button.textContent=row.name+' · '+row.code;button.onclick=()=>void choose(picker.select(row.resultRef),stamp);results.append(button);}
    if(!page.items.length)results.textContent='Sin coincidencias.';
    if(page.hasMore){const more=document.createElement('button');more.type='button';more.textContent='Ver más';more.onclick=()=>{more.disabled=true;void render(picker.loadMore(),stamp);};results.append(more);}
   }catch(error){if(current()&&stamp===revision)results.textContent=error.message;}
  }
  input.oninput=()=>{clearTimeout(timer);picker.clearSearch();const stamp=++revision,query=input.value.trim();
   if(query.length<3){results.textContent='Escribí al menos 3 caracteres.';return;}
   results.textContent='Buscando productos…';
   timer=setTimeout(()=>{if(current()&&stamp===revision)void render(picker.search(query),stamp);},180);
  };
  input.focus();results.textContent='Escribí al menos 3 caracteres.';
 }
 async function openProvenance(row,review){if(!authorized())return;const d=createDialog('Compras y ajustes · '+row.name);if(!d)return;d.classList.add('office-stock-provenance');const content=document.createElement('div'),close=document.createElement('button');content.className='office-stock-provenance-content';close.className='office-stock-provenance-close';close.textContent='Cerrar';close.onclick=()=>d.close();content.textContent=review?'Este registro necesita identificar su producto antes de consultar los vínculos.':'Cargando compras y ajustes…';d.append(content,close);d.showModal();close.focus();if(review)return;try{if(!adapter.provenance)throw Error('El detalle de procedencia todavía no está disponible.');const result=await adapter.provenance(row);if(!d.isConnected||destroyed||!authorized())return;content.replaceChildren();const add=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;content.append(el);};add('p','Disponible: '+new Intl.NumberFormat('es-AR',{maximumFractionDigits:20}).format(row.inventory.general)+' '+row.unitLabel);add('h4','Compras vinculadas');for(const purchase of result.purchases||[]){const line=document.createElement('p'),link=document.createElement('a');link.href='#/ordenes';link.textContent=purchase.number;link.onclick=async event=>{event.preventDefault();if(!authorized())return;try{if(!adapter.openPurchase)throw Error('No está disponible el detalle de la compra.');d.close();await adapter.openPurchase(purchase.key);}catch(error){if(!destroyed&&authorized())status.textContent=error.message;}};line.append(link);if(purchase.provider)line.append(document.createTextNode(' · '+purchase.provider));content.append(line);for(const receipt of purchase.receipts||[])add('p','Recibido: '+receipt.quantity+' '+row.unitLabel+(receipt.date?' · '+receipt.date:''));}if(result.purchaseNotice)add('p',result.purchaseNotice);add('h4','Ajustes de conteo');for(const item of result.adjustments||[])add('p',(item.anterior==null?'Sin conteo anterior':item.anterior)+' → '+item.nueva+' · '+item.usuario+' · '+new Date(item.ts).toLocaleString('es-AR')+' · '+item.observacion);if(!result.adjustments?.length)add('p','Sin ajustes de conteo registrados.');else if(result.adjustments.length===50)add('p','Se muestran los últimos 50 ajustes.');add('p',result.notice||'Los registros vinculados no equivalen a una conciliación completa del saldo.');}catch(error){if(d.isConnected&&authorized())content.textContent=error.message;}}
 async function openHistory(row){if(!authorized())return;const d=createDialog('Historial · '+row.name);if(!d)return;const content=document.createElement('div'),close=document.createElement('button');content.textContent='Cargando historial…';close.textContent='Cerrar';close.onclick=()=>d.close();d.append(content,close);d.showModal();close.focus();try{const result=await adapter.history(row.productKey||row.key,{limit:50});if(!d.isConnected||!authorized())return;content.replaceChildren();for(const item of result){const p=document.createElement('p');p.textContent=(item.anterior==null?'Sin registro':item.anterior)+' → '+item.nueva+' · '+item.usuario+' · '+new Date(item.ts).toLocaleString('es-AR')+' · '+item.observacion;content.append(p);}if(!result.length)content.textContent='Sin ajustes registrados.';}catch(e){if(d.isConnected)content.textContent=e.message;}}
 host.querySelector('[data-sort]').onclick=()=>{const panel=host.querySelector('.office-stock-order'),button=host.querySelector('[data-sort]');panel.hidden=!panel.hidden;button.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)panel.querySelector('select').focus();};host.querySelector('[data-order]').onchange=e=>{order=e.target.value;render();};host.querySelector('[data-add]').onclick=chooseProduct;search.placeholder='Filtrar productos cargados…';host.querySelector('[data-refresh]').onclick=()=>load();host.querySelector('[data-search]').onsubmit=e=>{e.preventDefault();query=search.value.trim();render();};search.oninput=()=>{query=search.value.trim();render();};more.onclick=()=>load(true);load();
 const detach=adapter.onCatalogChange?.(()=>{if(!destroyed&&authorized())render();});return{refresh:()=>load(),sessionChanged(){retry.hidden=true;epoch++;busy=false;rows=[];cursor=null;dialog?.close();render();status.textContent=authorized()?'Actualizá el listado.':'La sesión cambió. Volvé a abrir el módulo.';},destroy(){detach?.();destroyed=true;epoch++;releasePicker?.();const prior=dialog;prior?.close();prior?.remove();host.replaceChildren();}};
}
root.SVOfficeStock=Object.freeze({mount});
})(window);
