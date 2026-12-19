(function(root,factory){'use strict';if(typeof module==='object'&&module.exports)module.exports=factory();else root.SVOTOriginalProductCorrection=factory().create(root);})(typeof window==='object'?window:globalThis,function(){
'use strict';
const closedStates=['completada','completado','finalizada','finalizado','con_observaciones','cerrada','cerrado','terminada','terminado'];
const key=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
const number=value=>typeof value==='number'&&Number.isFinite(value);
function sold(row){return row?.vendida??row?.qty??row?.cantidad;}
function physicalRow(row){
 if(!row||typeof row!=='object'||row._recuperado||row.esManoDeObra===true||typeof (row.cod||row.codigo)!=='string'||!(row.cod||row.codigo).trim())return false;
 const q=sold(row),installed=row.instalada??row.cantidadInstalada;
 return number(q)&&q>0&&row.entregada===q&&number(installed)&&(installed===0||installed===q)&&row.custodiaActiva===true&&row.stockPendiente!==true&&['devueltaPendiente','devuelta','recibida','danada','faltante'].every(field=>row[field]===undefined||row[field]===0)&&(row.enTecnico===undefined||row.enTecnico===0||installed===0&&row.enTecnico===q);
}
function quantity(text){
 const normalized=String(text).trim().replace(',','.');
 if(!/^\d+(?:\.\d+)?$/.test(normalized))throw Error('Ingresá una cantidad positiva, sin separadores de miles.');
 const value=Number(normalized);if(!Number.isFinite(value)||value<=0)throw Error('Ingresá una cantidad mayor que cero.');return value;
}
function create(root){
 let current=null;
 function allowed(){return root.currentRole==='admin'&&!!root.currentUserUid&&root.fbAuth?.currentUser?.uid===root.currentUserUid&&!root._impersonacionOriginal&&root.permisoModulo?.('ordentrabajo')===true&&root.permisoModulo?.('venta')===true&&root.tienePermiso?.('ot.corregirMateriales')===true&&root.tienePermiso?.('ventas.editar')===true;}
 function canEdit(ot,row,index){return allowed()&&key(ot?.fbKey)&&Number.isSafeInteger(index)&&index>=0&&closedStates.includes(String(ot.estado||'').toLowerCase())&&physicalRow(row)&&typeof root.SVFinancialCommands?.correctOTProduct==='function';}
 function open({ot,sale,rowIndex,reference,valid:callerValid}={}){
  const row=ot?.materiales?.[rowIndex];
  if(current)return Promise.reject(Error('Ya hay una corrección de producto abierta.'));
  if(!canEdit(ot,row,rowIndex)||!key(sale?.fbKey)||!key(reference?.originalProductKey))return Promise.reject(Error('No se puede corregir este material. Revisá su entrega y los permisos.'));
  const doc=root.document,previous=doc.activeElement,host=doc.body,overflow=host.style.overflow;
  const uid=root.currentUserUid,user=root.fbAuth.currentUser,role=root.currentRole,db=root.fbDB,epoch=root._svOperacionesSesionEpoch,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,route=root.location?.hash;
  const valid=()=>allowed()&&!doc.hidden&&uid===root.currentUserUid&&user===root.fbAuth.currentUser&&role===root.currentRole&&db===root.fbDB&&epoch===root._svOperacionesSesionEpoch&&revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&route===root.location?.hash&&(!callerValid||callerValid()===true);
  if(!valid())return Promise.reject(Error('La sesión o la OT cambiaron. Volvé a abrirla.'));
  return new Promise((resolve,reject)=>{
   const dialog=doc.createElement('dialog');current=dialog;dialog.className='sv-ot-original-product-correction';dialog.setAttribute('aria-labelledby','sv-ot-product-title');dialog.style.cssText='padding:0;border:1px solid var(--border);border-radius:16px;background:var(--bg2);color:var(--text);width:min(760px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:hidden';
   const form=doc.createElement('form');form.style.cssText='display:flex;flex-direction:column;max-height:calc(100dvh - 26px);min-height:0';dialog.appendChild(form);
   const header=doc.createElement('header');header.style.cssText='padding:18px 20px;background:var(--bg2);border-bottom:1px solid var(--border);flex-shrink:0';
   const title=doc.createElement('h2');title.id='sv-ot-product-title';title.textContent='Corregir producto de la OT';title.style.cssText='font-size:18px;margin:0 0 6px';
   const subtitle=doc.createElement('p');subtitle.textContent='Se actualizan esta OT, su venta y los movimientos de stock en una sola operación.';subtitle.style.cssText='margin:0;font-size:12px;color:var(--text2)';header.append(title,subtitle);form.appendChild(header);
   const body=doc.createElement('div');body.style.cssText='padding:16px 20px;overflow:auto;overscroll-behavior:contain;min-height:0';form.appendChild(body);
   const original=doc.createElement('section');original.style.cssText='padding:12px;background:var(--bg3);border:1px solid var(--border);border-radius:10px;margin-bottom:16px';
   const originalLabel=doc.createElement('small');originalLabel.textContent='PRODUCTO REGISTRADO';originalLabel.style.cssText='color:var(--text2);font-size:10px';const originalName=doc.createElement('strong');originalName.textContent=(row.cod||row.codigo)+' · '+(row.desc||row.descripcion||row.nombre||'Producto');originalName.style.cssText='display:block;margin:6px 0;overflow-wrap:anywhere';
   const originalQty=doc.createElement('p');originalQty.textContent='Cantidad: '+sold(row)+' · Entregada: '+row.entregada+' · Instalada: '+(row.instalada??row.cantidadInstalada);originalQty.style.cssText='margin:0;color:var(--text2);font-size:12px';original.append(originalLabel,originalName,originalQty);body.appendChild(original);
   const searchLabel=doc.createElement('label');searchLabel.textContent='Producto correcto';searchLabel.style.cssText='display:block;font-size:12px;margin-bottom:6px';const search=doc.createElement('input');search.type='search';search.placeholder='Buscar por nombre o código';search.setAttribute('aria-label','Buscar producto correcto');search.className='search-input';search.style.cssText='width:100%;box-sizing:border-box;min-height:44px';searchLabel.appendChild(search);body.appendChild(searchLabel);
   const list=doc.createElement('div');list.setAttribute('aria-label','Productos del catálogo');list.style.cssText='max-height:220px;overflow:auto;overscroll-behavior:contain;border:1px solid var(--border);border-radius:8px;margin-bottom:14px';body.appendChild(list);
   const selection=doc.createElement('p');selection.setAttribute('aria-live','polite');selection.style.cssText='margin:10px 0;font-size:13px;overflow-wrap:anywhere';body.appendChild(selection);
   const qtyLabel=doc.createElement('label');qtyLabel.textContent='Cantidad correcta';qtyLabel.style.cssText='display:block;font-size:12px;margin-top:12px';const qty=doc.createElement('input');qty.type='text';qty.inputMode='decimal';qty.value=String(sold(row));qty.setAttribute('aria-label','Cantidad correcta');qty.className='search-input';qty.style.cssText='display:block;width:140px;max-width:100%;min-height:44px;box-sizing:border-box;margin-top:6px';qtyLabel.appendChild(qty);body.appendChild(qtyLabel);
   const price=doc.createElement('p');price.style.cssText='color:var(--text2);font-size:12px;margin:10px 0 0';body.appendChild(price);
   const footer=doc.createElement('footer');footer.style.cssText='padding:14px 20px;background:var(--bg2);border-top:1px solid var(--border);flex-shrink:0';const error=doc.createElement('p');error.setAttribute('role','alert');error.style.cssText='margin:0 0 10px;color:var(--red);font-size:12px';error.hidden=true;footer.appendChild(error);
   const actions=doc.createElement('div');actions.style.cssText='display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap';const cancel=doc.createElement('button');cancel.type='button';cancel.className='btn';cancel.textContent='Cancelar';cancel.style.cssText='min-height:44px';const accept=doc.createElement('button');accept.type='submit';accept.className='btn btn-primary';accept.textContent='Confirmar corrección';accept.style.cssText='min-height:44px';actions.append(cancel,accept);footer.appendChild(actions);form.appendChild(footer);
   let selected=null,selectedQuote=null,settled=false,busy=false,observer=null,pickerHandle=null;
   function fail(reason){error.textContent=reason instanceof Error?reason.message:String(reason);error.hidden=false;}
   function unitPrice(product){if(product?.fbKey===reference.originalProductKey){const value=row.punit;return number(value)&&value>=0?value:null;}const value=selectedQuote&&selectedQuote.selection.productKey===product?.fbKey&&selectedQuote.quote?.currency==='ARS'&&selectedQuote.quote?.basis==='unit-sale'?Number(selectedQuote.quote.amount):null;return number(value)&&value>=0?value:null;}
   function update(){
    const value=selected&&unitPrice(selected);selection.textContent=selected?'Seleccionado: '+(selected.codigo||selected.cod||'')+' · '+(selected.nombre||selected.desc||'Producto'):'Elegí el producto que debe quedar registrado.';
    price.textContent=value===null||value===false?'No se pudo obtener el precio de referencia. Volvé a cargar el producto.':selected?.fbKey===reference.originalProductKey?'Se conserva el precio unitario registrado: $ '+value.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2}):'Precio unitario de referencia: $ '+value.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
    let q=null;try{q=quantity(qty.value);}catch(_){}
    accept.disabled=busy||!selected||value===null||q===null||(selected.fbKey===reference.originalProductKey&&q===sold(row));
   }
   function catalog(){const data=Array.isArray(root.prodData)?root.prodData:Object.values(root.prodData||{});return data.filter(p=>p&&key(p.fbKey)&&p.esManoDeObra!==true&&!root.esProductoManoDeObra?.(p)&&(typeof root.productoEstaActivo==='function'?root.productoEstaActivo(p):p.activo!==false&&p.inactivo!==true));}
   function showProducts(){
    const term=search.value.trim().toLocaleLowerCase('es'),matches=catalog().filter(p=>!term||(globalThis.SVSmartSearch?.contains(String(p.codigo||p.cod||'').toLocaleLowerCase('es'), term) ?? String(p.codigo||p.cod||'').toLocaleLowerCase('es').includes(term))||(globalThis.SVSmartSearch?.contains(String(p.nombre||p.desc||'').toLocaleLowerCase('es'), term) ?? String(p.nombre||p.desc||'').toLocaleLowerCase('es').includes(term))).slice(0,30);list.replaceChildren();
    for(const product of matches){const button=doc.createElement('button');button.type='button';button.style.cssText='display:block;width:100%;text-align:left;padding:11px 12px;min-height:44px;border:0;border-bottom:1px solid var(--border);background:transparent;color:var(--text);font:inherit;cursor:pointer;overflow-wrap:anywhere';button.textContent=(product.codigo||product.cod||'')+' · '+(product.nombre||product.desc||'Producto');button.onclick=()=>{void chooseProduct(product);};list.appendChild(button);}
    if(!matches.length){const empty=doc.createElement('p');empty.textContent='Sin productos coincidentes';empty.style.cssText='padding:8px 12px;color:var(--text2);font-size:12px';list.appendChild(empty);}
   }
   async function chooseProduct(product){
    if(busy||pickerHandle||!valid())return;
    if(typeof root.verificarSeleccionProductoClasico!=='function'){fail(Error('No se pudo verificar el producto.'));return;}
    const quantityAtOpen=qty.value,attempt={close(){attempt.active=false;},active:true};pickerHandle=attempt;
    const captureContext=()=>({allowed:attempt.active&&!settled&&!busy&&valid()&&qty.value===quantityAtOpen,epoch:epoch||0,uid,role,permissionRevision:revision,documentKey:ot.fbKey,rowIndex});
    try{await root.verificarSeleccionProductoClasico({consumer:'ot-correccion',captureContext,
      candidate:{productKey:product.fbKey,code:String(product.codigo||product.cod||''),name:String(product.nombre||product.desc||'Producto'),unit:String(product.unidad||'Unidad'),indicativeQuote:null},
      getContext:()=>({documentId:ot.fbKey,currency:'ARS',otKey:ot.fbKey,rowIndex}),
      onAdd:item=>{
       if(!captureContext().allowed)throw Error('La OT o la cantidad cambiaron. Volvé a elegir.');
       if(!key(item?.selection?.productKey)||typeof item.code!=='string'||typeof item.name!=='string'||item.quote?.currency!=='ARS'||item.quote?.basis!=='unit-sale'||!number(Number(item.quote.amount))||Number(item.quote.amount)<0)throw Error('No se pudo verificar el producto y su precio.');
       selected={fbKey:item.selection.productKey,codigo:item.code,nombre:item.name,unidad:item.unit};selectedQuote=item;error.hidden=true;update();
      }
    });}catch(reason){if(captureContext().allowed)fail(reason);}
    finally{attempt.close();if(pickerHandle===attempt)pickerHandle=null;}
   }
   const catalogRead=new AbortController();
   function cleanup(){catalogRead.abort();pickerHandle?.close();pickerHandle=null;observer?.disconnect();for(const type of ['visibilitychange','sisventas:session-ended','sisventas:session-changed','sisventas:role-changed','sisventas:permissions-changed','sisventas:page-changed'])doc.removeEventListener(type,contextChanged);root.removeEventListener?.('hashchange',contextChanged);}
   function finish(value,reason){
    if(settled)return;settled=true;cleanup();try{if(dialog.open)dialog.close();}catch(_){}dialog.remove();current=null;host.style.overflow=overflow;try{root.svSincronizarPilaModales?.();}catch(_){}
    if(previous?.isConnected&&!previous.closest('[inert]')&&previous.getClientRects().length)previous.focus({preventScroll:true});if(reason)reject(reason);else resolve(value);
   }
   function contextChanged(){if(!valid()){if(busy){search.disabled=true;qty.disabled=true;accept.disabled=true;return;}finish(null);}}
   cancel.onclick=()=>{if(!busy)finish(null);};dialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)finish(null);});dialog.addEventListener('close',()=>{if(!settled&&!busy)finish(null);});
   dialog.addEventListener('keydown',event=>{if(event.key==='Enter'&&event.target===search){event.preventDefault();event.stopPropagation();}});
   search.addEventListener('input',()=>{if(!busy&&!pickerHandle&&root.SVDataReadiness?.status(['productos']).ready)showProducts();});
   root.SVProductCodeSearch?.attach?.(search);qty.addEventListener('input',()=>{error.hidden=true;update();});
   form.onsubmit=async event=>{
    event.preventDefault();if(busy)return;
    try{
     if(!valid())throw Error('La sesión o la OT cambiaron. Volvé a abrirla.');
     if(!selected||!key(selected.fbKey))throw Error('Elegí un producto verificado.');
     const q=quantity(qty.value),expectedUnitPrice=unitPrice(selected);if(expectedUnitPrice===null)throw Error('No se pudo verificar el precio de referencia.');
     if(selected.fbKey===reference.originalProductKey&&q===sold(row))throw Error('Elegí otro producto o cambiá la cantidad.');
     busy=true;cancel.disabled=true;search.disabled=true;qty.disabled=true;accept.disabled=true;accept.textContent='Guardando…';accept.setAttribute('aria-busy','true');
     const ack=await root.SVFinancialCommands.correctOTProduct({ot,sale,product:selected,rowIndex,quantity:q,expectedUnitPrice,reference});
     if(ack?.ok!==true||ack.committed!==true)throw Error('La corrección no quedó confirmada. Revisá el estado antes de volver a intentar.');
     finish(ack);
    }catch(reason){busy=false;cancel.disabled=false;search.disabled=false;qty.disabled=false;accept.textContent='Confirmar corrección';accept.removeAttribute('aria-busy');if(!valid()){finish(null);return;}fail(reason);update();}
   };
   try{
    selected={fbKey:reference.originalProductKey,codigo:row.cod||row.codigo,nombre:row.desc||row.descripcion||row.nombre||'Producto',unidad:row.unidad};update();
    if(root.SVDataReadiness?.status(['productos']).ready)showProducts();
    else{list.textContent='Cargando productos…';Promise.resolve().then(()=>root.svEsperarCatalogoSelectorAnterior(catalogRead.signal)).then(()=>{if(!settled&&valid())showProducts();},()=>{if(!settled&&valid())list.textContent='No se pudieron cargar los productos.';});}host.appendChild(dialog);
    if(root.MutationObserver){observer=new root.MutationObserver(()=>{if(!dialog.isConnected&&!busy)finish(null);});observer.observe(doc.documentElement||host,{childList:true,subtree:true});}
    for(const type of ['visibilitychange','sisventas:session-ended','sisventas:session-changed','sisventas:role-changed','sisventas:permissions-changed','sisventas:page-changed'])doc.addEventListener(type,contextChanged);root.addEventListener?.('hashchange',contextChanged);
    dialog.showModal();host.style.overflow='hidden';root.svSincronizarPilaModales?.();search.focus({preventScroll:true});
   }catch(reason){finish(null,reason);}
  });
 }
 return Object.freeze({open,canEdit});
}
return Object.freeze({create,physicalRow,quantity});
});
