(function(root){
 'use strict';
 const allowed=()=>['admin','administrativo'].includes(root.currentRole)&&!root._impersonacionOriginal&&root.permisoModulo?.('stockoficina')===true&&root.tienePermiso?.('stock.lector')===true&&root.tienePermiso?.('stock.ajustar')===true;
 function open({items,valid,apply,detail,saveCount,exterior=false,review=false}){
  if(!allowed())return;
  const uid=root.currentUserUid,role=root.currentRole,auth=root.fbAuth?.currentUser,db=root.fbDB,revision=root.PERMISOS_ROLES?.[role]?.indiceRevision;
  if(!auth||auth.uid!==uid||!db||!valid()||document.querySelector('dialog[data-count-reader]'))return;
  const live=()=>allowed()&&auth===root.fbAuth?.currentUser&&uid===root.currentUserUid&&db===root.fbDB&&role===root.currentRole&&
    revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&!root._impersonacionOriginal&&valid();
  const ref=ean=>root.fbRef(db,'sv_product_ean/'+ean);
  function barcode(value){
   if(!/^(?:[0-9]{8}|[0-9]{12,13})$/.test(value)||/^0+$/.test(value))return null;
   const sum=Array.from(value).reverse().reduce((n,v,i)=>n+Number(v)*(i%2?3:1),0);
   return sum%10?null:value.padStart(value.length===8?8:13,'0');
  }
  let epoch=0,ean=null;
  const product=r=>r.catalogKey||r.key;
  const d=document.createElement('dialog'),prev=document.activeElement;
  d.dataset.countReader='';d.className='sv-dialogo-sistema';
  d.style.cssText='position:fixed;inset:0;margin:auto;border:1px solid #304860;border-radius:23px;background:#101d2e;color:#edf6ff;padding:clamp(16px,4.5vw,26px);width:min(490px,95vw);max-height:94dvh;overflow:auto;overscroll-behavior:contain;box-sizing:border-box';
  d.innerHTML=`<style>
dialog[data-count-reader]{--mint:#58ebc2;--edge:#2b4058;--soft:#a6b9ce;--night:#101d2e;color-scheme:dark;font:14px/1.45 Inter,"Segoe UI",system-ui,sans-serif;letter-spacing:normal;text-align:left;box-shadow:0 26px 96px #0009;overscroll-behavior:contain}
dialog[data-count-reader]::backdrop{background:rgba(3,9,18,.79);backdrop-filter:blur(7px)}
dialog[data-count-reader] *{box-sizing:border-box}
dialog[data-count-reader] [hidden]{display:none!important}
dialog[data-count-reader] :is(button,input,select){min-height:46px;max-width:100%;border-radius:12px;font:inherit;outline-offset:3px}
dialog[data-count-reader] :focus-visible{outline:2px solid var(--mint)}
dialog[data-count-reader] button{display:inline-flex;align-items:center;justify-content:center;gap:9px;padding:0 16px;cursor:pointer;font-weight:650;border:1px solid var(--edge);background:#1c3249;color:#eef6ff}
dialog[data-count-reader] button:hover{filter:brightness(1.12)}
dialog[data-count-reader] :is(input,select){width:100%;background:#0a1524;border:1px solid #344b64;color:#f4f9ff;padding:10px 13px;font-size:16px;min-width:0}
dialog[data-count-reader] input::placeholder{color:#8297af}
dialog[data-count-reader] :is(p,form){margin:0}
dialog[data-count-reader] label{font-size:13px;color:#cad9e9;font-weight:550}
dialog[data-count-reader] header{display:flex;align-items:center;gap:13px;margin-bottom:22px}
dialog[data-count-reader] .cr-brand{display:grid;place-items:center;flex:none;width:46px;height:46px;border-radius:14px;background:#133937;color:var(--mint);border:1px solid #24544f}
dialog[data-count-reader] h2{font-size:clamp(20px,5.8vw,25px);letter-spacing:-.04em;line-height:1.18;margin:2px 0;color:#f6f9fe}
dialog[data-count-reader] .cr-eyebrow{color:var(--mint);font-weight:700;font-size:10px;letter-spacing:.14em;text-transform:uppercase}
dialog[data-count-reader] [data-close]{margin-left:auto;min-height:40px;width:40px;padding:0;background:#18283c;color:#bed0e5;flex:none}
dialog[data-count-reader] .cr-view{position:relative;isolation:isolate;display:grid;place-items:center;overflow:hidden;height:clamp(185px,30vh,260px);border-radius:19px;background:radial-gradient(ellipse at center,#11413f99,transparent 76%),radial-gradient(#294050 1px,transparent 1px) center/15px 15px,#071522;border:1px solid #294558}
.cr-view video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-1}
.cr-box{position:relative;width:72%;height:53%;display:grid;place-items:center;background:#07172480;border-radius:14px}
.cr-box i{position:absolute;height:22px;width:26px;border:3px solid var(--mint);border-width:3px 0 0 3px;top:0;left:0;border-radius:10px 0 0 0}
.cr-box i:nth-child(2){left:auto;right:0;transform:scaleX(-1)}
.cr-box i:nth-child(3){top:auto;bottom:0;transform:scaleY(-1)}
.cr-box i:nth-child(4){top:auto;bottom:0;left:auto;right:0;transform:scale(-1)}
.cr-box:after{content:"";height:2px;position:absolute;left:-4%;right:-4%;top:50%;background:linear-gradient(90deg,transparent,#44efc1 10%,#b6ffeb 50%,#44efc1 90%,transparent);box-shadow:0 0 15px #36efbfaa}
.cr-view.active .cr-box{background:none}
.cr-view.active .cr-box svg{display:none}
.cr-view.active .cr-box:after{animation:cr-sweep 2s ease-in-out infinite alternate}
@keyframes cr-sweep{from{top:10%}to{top:90%}}
@media(prefers-reduced-motion:reduce){.cr-view.active .cr-box:after{animation:none}}

dialog[data-count-reader] [data-result] button{width:100%;background:var(--mint);color:#092726;border:0;min-height:50px;font-size:16px;margin-top:14px}


dialog[data-count-reader] form{display:grid;grid-template-columns:minmax(0,1fr);margin-top:14px}
dialog[data-count-reader] [role=status]:not(:empty){color:#ffda94;margin:14px 0}
dialog[data-count-reader] section :is(input,select){margin:6px 0}
dialog[data-count-reader] [type=checkbox]{width:auto;min-height:0;accent-color:var(--mint)}
dialog[data-count-reader] [data-result]{margin-top:16px;border-top:1px solid var(--edge);padding-top:12px}
dialog[data-count-reader] [data-result] p{font-size:15px;color:var(--mint);margin:10px 0}
dialog[data-count-reader] [data-result] input{margin:6px 0;font-size:21px;font-weight:650}
dialog[data-count-reader] small{color:var(--soft);font-size:12px}



dialog[data-count-reader].found .cr-view{height:105px}
dialog[data-count-reader].found .cr-box{display:none}
.cr-view .cr-ok{display:none}
.found .cr-view .cr-ok{display:inline-flex;color:var(--mint);align-items:center;gap:10px;font-weight:600}
dialog[data-count-reader] .cr-thumb{display:grid;place-items:center;flex:none;width:68px;height:68px;border-radius:12px;overflow:hidden;background:#fff;color:#556c81}
.cr-thumb img{grid-area:1/1;object-fit:contain;width:100%;height:100%;background:#fff}
.cr-thumb svg{grid-area:1/1}
dialog[data-count-reader] [data-retry]{margin-top:12px;width:100%}

dialog[data-count-reader] .cr-mode{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:0;padding:4px;border:1px solid #344b64;border-radius:14px;background:#0a1524;min-width:0}
dialog[data-count-reader] .cr-mode label{position:relative;display:flex;min-width:0}
dialog[data-count-reader] [data-result] .cr-mode input{position:absolute;inset:0;height:100%;margin:0;opacity:0;cursor:pointer}
dialog[data-count-reader] .cr-mode span{width:100%;min-height:46px;display:grid;place-items:center;border-radius:10px;font-size:14px;font-weight:650;text-align:center;color:#c5d5eb;border:1px solid transparent}
dialog[data-count-reader] .cr-mode input:checked+span{color:var(--mint);background:#123932;border-color:var(--mint)}
dialog[data-count-reader] .cr-mode input:focus-visible+span{outline:2px solid white}
dialog[data-count-reader] .cr-count{display:grid;grid-template-columns:1fr 1fr;gap:10px}
dialog[data-count-reader] .cr-count label{min-width:0;display:flex;flex-direction:column;justify-content:space-between;color:var(--soft);font-size:13px}
dialog[data-count-reader] .cr-count input{width:100%;min-width:0;text-align:center;min-height:50px;padding:6px}
dialog[data-count-reader] .cr-count input[readonly]{background:#15253b;color:#d2dfef}
dialog[data-count-reader] .cr-count input[type=number]{border-color:var(--mint);color:var(--mint)}
dialog[data-count-reader] [data-result] button:disabled{opacity:.5;cursor:default}
</style>
<header><span class="cr-brand"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M7 9v6m3-6v6m4-6v6m3-6v6"/></svg></span><div><div class="cr-eyebrow">${exterior?'Compras de exterior':'Stock de oficina'}</div><h2 id="scan-heading">${exterior?'Recibir productos':'Lector de stock'}</h2></div><button data-close aria-label="Cerrar"><svg width="20" height="20" stroke="currentColor" stroke-width="1.8" viewBox="0 0 20 20"><path d="M5 5l10 10M5 15L15 5"/></svg></button></header>
<div data-visor><div class="cr-view"><video muted playsinline hidden></video>
<span class="cr-ok"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m7 12 4 4 6-7"/></svg>Código leído</span><div class="cr-box"><i></i><i></i><i></i><i></i><svg width="70%" height="56%" viewBox="0 0 184 60" preserveAspectRatio="none" fill="#b4d6da">${Array.from({length:46},(_,i)=>'<rect x="'+(4*i)+'" width="'+[2,1,3,1,1,2,3,2,1,3,1][i%11]+'" height="60"/>').join('')}</svg></div>
</div></div>


<form><input aria-label="Código de barras o SKU" placeholder="Código o SKU manual" enterkeyhint="search" maxlength="120" autocomplete="off" required></form>


<p role="status"></p><section hidden><label>Buscar por nombre o código<input type="search"></label><select aria-label="Seleccionar producto"></select>
  <button type="button" data-link hidden style="width:100%;margin-top:12px;background:var(--mint);color:#092726">Vincular código al producto</button></section>
  <div hidden data-result><div style="display:flex;align-items:center;gap:10px;margin:12px 0"><span class="cr-thumb"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="m3 7 9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4l9 5"/></svg><img alt="" hidden></span><strong style="overflow-wrap:anywhere"></strong></div>
  <p></p><label>${exterior?'Total recibido en esta línea':'Total libre contado'}<input type="number" inputmode="decimal" step="any"></label>
  <small>Reemplaza la cantidad anterior. Revisá antes de guardar.</small>
  <button style="margin-top:14px" class="btn btn-primary">Aplicar cantidad</button></div><button data-retry hidden>Escanear otro código</button>`;
  d.setAttribute('aria-labelledby','scan-heading');
  const q=s=>d.querySelector(s),code=q('form input'),status=q('[role=status]'),pick=q('section'),filter=q('[type=search]'),select=q('select'),result=q('[data-result]'),qty=q('[type=number]'),link=q('[data-link]');
  const save=q('[data-result] button'),delta=q('[data-result] small');
  let generation=0,baseline,command,saving=false;
  const fmt=n=>n.toLocaleString('es-AR',{maximumFractionDigits:6});
  let mode;
  const adding=()=>mode?.querySelector('[value=add]').checked;
  function total(){
   const n=qty.valueAsNumber;
   if(!adding()||!Number.isFinite(n))return n;
   const before=baseline?.inventory?.general??0;
   if(!Number.isSafeInteger(Math.round(before*1e6))||Math.abs(before*1e6-Math.round(before*1e6))>1e-5)return NaN;
   return (Math.round(before*1e6)+Math.round(n*1e6))/1e6;
  }
  function compare(){
   const n=total(),ok=baseline&&(!adding()||qty.valueAsNumber>0)&&qty.checkValidity()&&Number.isFinite(n)&&n>=0&&n<=1e9;
   const before=baseline?.inventory?.general;
   save.disabled=saving||!!ean||!ok||n===before;
   delta.textContent=!ok?'':adding()?'Stock final '+fmt(n):before==null?'Primer conteo':n===before?'Sin cambios':'Diferencia '+(n>before?'+':'−')+fmt(Math.abs(n-before));
  }
  if(review){
   const group=document.createElement('div');group.className='cr-count';
   const label=qty.parentElement;label.firstChild.textContent='Nuevo stock verificado';
   mode=document.createElement('fieldset');mode.className='cr-mode';
   mode.setAttribute('aria-label','Operación de stock');
   mode.innerHTML='<label><input type="radio" name="stock-mode" value="verify" checked><span>Verificar stock</span></label><label><input type="radio" name="stock-mode" value="add"><span>Agregar unidades</span></label>';
   mode.style.marginBottom='12px';
   mode.onchange=()=>{label.firstChild.textContent=adding()?'Unidades a agregar':'Nuevo stock verificado';qty.value='';compare();qty.focus()};
   label.before(mode,group);
   group.innerHTML='<label>Disponible actual<input readonly data-before></label>';
   group.append(label);
   qty.oninput=compare;save.textContent='Guardar conteo';
   d.addEventListener('cancel',e=>{if(saving)e.preventDefault()});
  }
  async function loadCount(item){
   const ticket=++generation;
   baseline=command=null;
   const before=q('[data-before]');
   before.value='…';qty.disabled=true;compare();
   try{
    const fresh=await detail(item);
    if(ticket!==generation||!d.open||!live()||selected!==item)return;
    if(!fresh?.expectedHash||fresh.productKey&&fresh.productKey!==item.key)throw Error();
    baseline=fresh;
    before.value=fresh.inventory?.general==null?'Sin registro':fmt(fresh.inventory.general);
    qty.disabled=false;compare();
   }catch{if(ticket===generation&&d.open&&live())status.textContent='No se pudo consultar el disponible. Volvé a escanear.'}
  }
  let selected=null,choices=[],raw='',camera=false;
  const reset=()=>{d.classList.remove('found');selected=null;result.hidden=pick.hidden=true;status.textContent='';epoch++;ean=null;link.hidden=true;};
  function show(item){
   d.classList.toggle('found',!!item);selected=item;save.hidden=false;link.hidden=!(item&&ean);result.hidden=!item;if(!item)return;
   q('[data-result] strong').textContent=item.code+' · '+item.name;
   q('[data-result] p').textContent=review?'':item.info;
   const image=q('img'),src=item.image||root.prodData?.[item.key]?.imagenUrl;
   image.hidden=true;image.removeAttribute('src');
   if(typeof src==='string'&&/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,|\.\/|\/[^/])/i.test(src)){
    image.onload=()=>{image.hidden=false;};image.onerror=()=>{image.hidden=true;};image.src=src;
   }
   qty.min=item.min;qty.step=item.whole?'1':'any';qty.value='';qty.placeholder='Cantidad';if(review){mode.querySelector('[value=verify]').checked=true;mode.disabled=false;qty.parentElement.firstChild.textContent='Nuevo stock verificado';loadCount(item);}if(link.hidden)qty.focus();else link.focus();
  }
  function list(){
   select.replaceChildren(new Option('Elegí el producto',''));
   const needle=filter.value.toLowerCase().trim();
   for(const [i,r] of choices.entries())if((r.code+' '+r.name+' '+r.info).toLowerCase().includes(needle))
     select.add(new Option(r.code+' · '+r.name+' · '+r.info,String(i)));
   show(null);
  }
  async function search(){
   clearTimeout(manual);
   stop();reset();raw=code.value.trim();
   if(!live())return d.close();
   if(!raw||raw.length>120||/[\x00-\x1f]|:\/\//.test(raw)){status.textContent='Revisá el código del modelo.';return;}
   const turn=epoch,id=barcode(raw);
   const current=()=>d.open&&live()&&turn===epoch;
   let saved;
   if(id){
    status.textContent='Buscando producto…';
    try{saved=(await root.fbGet(ref(id))).val();}
    catch{if(current())status.textContent='No se pudo consultar el código. Revisá la conexión y reintentá.';return;}
    if(!current())return;
    status.textContent='';
   }
   let hits=items.filter(r=>saved?product(r)===saved:String(r.code).toUpperCase()===raw.toUpperCase());
   if(!saved&&!hits.length)ean=id;
   if(hits.length===1){show(hits[0]);return;}
   status.textContent=hits.length?'Elegí a qué línea corresponde.':saved?'El producto vinculado no figura en esta lista.':ean?'Código nuevo. Buscá el producto para vincularlo.':'Buscá el producto o escaneá el EAN para vincularlo.';
   if(saved&&!hits.length)return;
   pick.hidden=false;choices=hits.length?hits:items;filter.value='';list();
   link.onclick=async()=>{
    if(!current()||!selected||!ean||link.disabled)return;
    const item=selected,key=product(item);
    link.disabled=true;select.disabled=filter.disabled=code.disabled=true;
    q('[data-retry]').disabled=true;
    status.textContent='Guardando vínculo…';
    try{
     try{await root.fbSet(ref(id),key);}
     catch{
      if(!current())return;
      const existing=(await root.fbGet(ref(id))).val();
      if(!current())return;
      if(existing!==key){
       if(existing)return search();
       throw Error();
      }
     }
     if(current()){ean=null;pick.hidden=link.hidden=true;status.textContent='Código vinculado a '+item.code;if(review)compare();qty.focus();}
    }catch{if(current())status.textContent='No se pudo confirmar el vínculo. Revisá permisos y conexión.';}
    finally{link.disabled=select.disabled=filter.disabled=code.disabled=q('[data-retry]').disabled=false;}
   };
  }
  let manual;
  code.oninput=()=>{stop();reset();clearTimeout(manual);if(code.value.trim())manual=setTimeout(()=>{if(d.open&&live())search()},450);};
  q('form').onsubmit=e=>{e.preventDefault();clearTimeout(manual);search();};
  filter.oninput=list;select.onchange=()=>show(select.value===''?null:choices[+select.value]);
  const video=q('video'),session=root.SVSerialCamera?.embedded?.();
  function stop(){
   camera=false;session?.close();video.pause();video.srcObject=null;video.hidden=true;
   q('.cr-view').classList.remove('active');q('[data-retry]').hidden=false;
  }
  function pause(){if(document.hidden)stop();}
  document.addEventListener('visibilitychange',pause);
  function start(){
   if(saving)return;clearTimeout(manual);code.value='';if(!live())return d.close();
   if(camera)return stop();
   if(!live())return d.close();
   if(!session){status.textContent='Ingresá el código manualmente.';return;}
   reset();camera=true;video.hidden=false;q('.cr-view').classList.add('active');
   q('[data-retry]').hidden=true;
   session.open({video,kind:'ean',onStatus:text=>{
    if(!camera||text.startsWith('Abriendo')||text.startsWith('Buscando')||text.startsWith('Apuntá'))return;
    stop();status.textContent=text;
   },onRead:value=>{
    stop();if(!d.open||!live())return;code.value=value;search();
   }});
  };
  save.onclick=async()=>{
   if(!live())return d.close();
   const n=total();
   if(!selected||code.value.trim()!==raw||!qty.value||!qty.checkValidity()||!Number.isFinite(n)||n>1e9||Math.abs(n*1e6-Math.round(n*1e6))>1e-5){status.textContent='Revisá la cantidad.';return;}
   if(ean){status.textContent='Vinculá primero el código al producto.';return;}
   const item=selected;
   if(review){
    if(!baseline||saving||save.disabled)return;
    const quantity=adding()?String(n):qty.value;
    if(adding()&&Math.abs(qty.valueAsNumber*1e6-Math.round(qty.valueAsNumber*1e6))>1e-5){status.textContent='Revisá los decimales.';return;}
    try{root.SVOfficeStockAdjustment.quantity(quantity)}catch(e){status.textContent=e.message;return;}
    const reason=adding()?'Ingreso por código +'+qty.value:'Conteo por código';
    if(!command||command.quantity!==quantity||command.reason!==reason)command={id:root.crypto.randomUUID(),productKey:item.key,quantity,reason,expectedHash:baseline.expectedHash};
    const controls=[mode,code,qty,select,filter,save,q('[data-close]'),q('[data-retry]')];
    saving=true;controls.forEach(el=>el.disabled=true);save.textContent='Guardando…';
    let done=false;
    try{
     const inventory=await saveCount(command);
     if(!d.open||!live())return;
     if(inventory?.general!==n)throw Error('Revisá el resultado en Stock.');
     done=true;baseline=null;command=null;
     q('[data-before]').value=fmt(n);delta.textContent='Conteo guardado';
     status.textContent='';save.hidden=true;
    }catch(e){
     if(!d.open||!live())return;
     if(['SV_LABOR_CANCELLED','SV_LABOR_REJECTED'].includes(e.code))command=null;
     if(e.code==='SV_OFFICE_STOCK_CONFLICT')baseline=null;
     status.textContent=e.message;
    }finally{
     saving=false;controls.forEach(el=>el.disabled=false);save.textContent='Guardar conteo';
     if(done){mode.disabled=qty.disabled=true;q('[data-retry]').focus()}else compare();
    }
    return;
   }
   try{apply(item,n);}catch(e){status.textContent=e.message;return;}

   start();status.textContent=item.code+' · '+n+' en revisión.';
  };
  const close=()=>d.close(),events=['session-ended','role-changed','permissions-changed','database-changed','page-changed'];
  q('[data-close]').onclick=close;
  for(const e of events)document.addEventListener('sisventas:'+e,close);
  q('[data-retry]').onclick=start;d.onclose=()=>{clearTimeout(manual);stop();document.removeEventListener('visibilitychange',pause);for(const e of events)document.removeEventListener('sisventas:'+e,close);d.remove();if(prev?.isConnected)prev.focus({preventScroll:true});};
  document.body.append(d);d.showModal();start();
 }
 root.SVCountReader={open,allowed};
})(window);
