(function(root) {
  'use strict';
  const currencyMoney=typeof require==='function'?require('../core/distribuidora-money'):root.SVDistribuidoraMoney;
  const CATEGORY = 'COMPRAS PARAGUAY';
  const eligible = p => !!p && p.categoria === CATEGORY && p.estado !== 'Inactivo' && p.activo !== false && !p.esManoDeObra;
  const quote = (p, selectedProvider='') => {
    const rows=(p.proveedores||[]).filter(r=>r.activo!==false);
    const cp=r=>{try{return /^(?:www\.|mobile\.)?(?:comprasparaguai\.com\.br|comprasparaguay\.com\.ar)$/.test(new URL(r.url).hostname);}catch(_){return false;}};
    const row=rows.find(r=>selectedProvider&&r.nombre===selectedProvider)||rows.find(r=>root.proveedorProductoEsFavorito?.(r,p))||rows.find(cp)||rows.find(r=>r.nombre===p.proveedor)||rows.find(r=>r.monedaOriginal==='USD');
    const usd=row?(String(row.monedaOriginal).toUpperCase()==='USD'?Number(row.precioOriginal)||0:Number(row.precioUsdReferencia)||0):Number(p.precioUsdReferencia||p.compraUSD)||0;
    const store=row?.tiendaOrigen||(!row||cp(row)?'':row.nombre)||'';
    return {usd,ars:Number(row&&(row.costoRealArs||row.precio)||p.compraARS||p.compra)||0,url:row&&(row.urlOferta||row.url)||p.codWeb||'',store};
  };
  root.SVParaguayQuote=quote;
  const hasVAT = p => p.iva == null || Number(p.iva) > 0;
  function subscribeExchangeRate(api, valid, refresh, fail) {
    return api.fbOnValue(api.fbRef(api.fbDB,'sisventas/config/tipoCambio'), snap => {
      if (!valid()) return;
      api.TIPO_CAMBIO_CONFIG = snap.val() || {};
      refresh();
    }, error => { if (valid()) fail(error); });
  }
  function salePrice(p, pricing = root.precioVentaCanonicoProducto) {
    const net = typeof pricing === 'function' ? Number(pricing(p).precioARS) : Number(p.ventaARS || (p.moneda !== 'USD' && p.venta) || 0);
    const iva = p.iva == null ? 21 : Number(p.iva);
    return Number.isFinite(net) && net > 0 && Number.isFinite(iva) && iva >= 0 ? Math.round(net * (1 + iva / 100) * 100) / 100 : 0;
  }
  function saleAmounts(p, rate, pricing = root.precioVentaCanonicoProducto) {
    const price=typeof pricing==='function'?pricing(p):String(p.moneda||'').toUpperCase()==='USD'?{monedaOrigen:'USD',precioOrigen:Number(p.venta)||0}:{precioARS:Number(p.ventaARS||p.venta)||0};
    return currencyMoney.saleAmounts(price,p.iva,rate);
  }

  function filterBalanceRows(rows,filters={}){
    const query=String(filters.search||'').trim().toLowerCase();
    const result=rows.filter(r=>(globalThis.SVSmartSearch?.contains([r.p.nombre,r.p.codigo].join(' ').toLowerCase(), query) ?? [r.p.nombre,r.p.codigo].join(' ').toLowerCase().includes(query)))
      .filter(r=>filters.shipping==='missing'?!(r.shipping>0):filters.shipping==='loaded'?r.shipping>0:true)
      .filter(r=>filters.review==='vat'?Number(r.p.iva)!==0:filters.review==='markup'?!(Number(r.p.margenDeseado)>0):filters.review==='loss'?r.cost>0&&r.profit<=0:filters.review==='cost'?!(r.cost>0):true);
    const margin=r=>r.sale>0&&r.cost>0?r.profit/r.sale:-Infinity;
    result.sort((a,b)=>filters.order==='name'?String(a.p.nombre).localeCompare(String(b.p.nombre),'es'):filters.order==='profit-asc'?a.profit-b.profit:filters.order==='margin-desc'?margin(b)-margin(a):filters.order==='sale-desc'?b.sale-a.sale:b.profit-a.profit);
    return result;
  }

  function listSession(){
    const db=root.fbDB,auth=root.fbAuth,user=auth?.currentUser,role=root.currentRole,actor=root.currentUserUid;
    const revision=root.PERMISOS_ROLES?.[role]?.indiceRevision,epoch=root._svOperacionesSesionEpoch;
    return ()=>!!actor&&root.currentUserUid===actor&&role===root.currentRole&&!!db&&root.fbDB===db&&
      auth===root.fbAuth&&user===auth?.currentUser&&user?.uid===actor&&!root._impersonacionOriginal&&
      revision===root.PERMISOS_ROLES?.[role]?.indiceRevision&&epoch===root._svOperacionesSesionEpoch;
  }
  async function removeShoppingList(ownerUid, key, name) {
    const actor=root.currentUserUid, role=root.currentRole, current=listSession();
    const allowed=()=>current()&&
      ((role==='admin'&&(root.permisoModulo?.('balancecompra')||root.permisoModulo?.('distribuidora')))||((['compras_paraguay','distribuidora'].includes(role)||root.permisoModulo?.('distribuidora'))&&ownerUid===actor));
    if(!allowed()||![ownerUid,key].every(v=>typeof v==='string'&&v.length&&!/[.#$\[\]\/]/.test(v)))throw Error('Sin permiso para eliminar esta lista.');
    if(!root.confirm('¿Eliminar la lista «'+name+'»? Esta acción no modifica productos, stock ni órdenes de compra.'))return false;
    if(!allowed())throw Error('La sesión cambió. Volvé a ingresar.');
    await root.fbSet(root.fbRef(root.fbDB,'sv_listas_paraguay/'+ownerUid+'/'+key),null);
    return true;
  }
  const purchaseStates = {pendiente:'Pendiente',pedido:'Pedido',comprado:'Comprado'};
  const csvCell = v => '"' + String(v ?? '').replace(/^[=+@-]/, "'$&").replace(/"/g, '""') + '"';
  function mlComparison(p, price, unitCost = root.costoUnitarioProveedorProducto, includeAll = false) {
    const refs = (p.proveedores || []).filter(pv=>{
      if (!pv || pv.disponibilidadProveedor==='sin_stock' || pv.activo===false) return false;
      let host='';try {host=new URL(pv.url).hostname.toLowerCase();} catch (_) {}
      return /(^|\.)mercadolibre\.com\.ar$/.test(host) || host==='meli.la' || /^mercado\s*libre$/i.test(String(pv.nombre||'').trim());
    }).map(pv=>typeof unitCost==='function'?Number(unitCost(p,pv)):Number(pv.costoRealArs || (Number(pv.precioArsPublicado || pv.precio)*(pv.sinIva?1+Number(pv.iva??p.iva??21)/100:1)))).filter(n=>Number.isFinite(n)&&n>0);
    if (!refs.length || !(price>0)) return null;
    const reference=Math.min(...refs), saving=Math.round((reference-price)*100)/100;
    if (saving<=0 && !includeAll) return null;
    return {reference,saving,percent:Math.floor(saving/reference*1000)/10};
  }
  function pdfComparisonText(comparison, rate = 0) {
    if (!comparison) return 'Sin referencia de Mercado Libre';
    if (comparison.saving === 0) return 'Mismo precio que Mercado Libre';
    const percent=Math.abs(comparison.saving/comparison.reference*100);
    return (percent<0.01?'Menos de 0,01':percent.toLocaleString('es-AR',{maximumFractionDigits:2}))+'% '+(comparison.saving>0?'menos':'más')+' que Mercado Libre · '+(comparison.saving>0?'Ahorrás ':'Diferencia ')+(rate>0?'US$ ':'ARS $ ')+Math.abs(comparison.saving/(rate>0?rate:1)).toLocaleString('es-AR',{minimumFractionDigits:rate>0?0:2,maximumFractionDigits:rate>0?0:2})+' por unidad';
  }
  function pdfEntries(entries, pricing=root.precioVentaCanonicoProducto, unitCost=root.costoUnitarioProveedorProducto) {
    const brand=p=>String(p.marca||'').trim().replace(/\s+/g,' ').toLocaleUpperCase('es')||'SIN MARCA';
    return entries.map(entry=>{
      const price=salePrice(entry.p,pricing),comparison=mlComparison(entry.p,price,unitCost,true);
      const featured=!!comparison&&price<comparison.reference*0.7;
      return {...entry,featured,comparison,group:featured?'Destacados':brand(entry.p)};
    }).sort((a,b)=>Number(b.featured)-Number(a.featured)||(a.featured?(b.comparison.saving/b.comparison.reference-a.comparison.saving/a.comparison.reference):a.group==='SIN MARCA'?Number(b.group!=='SIN MARCA'):b.group==='SIN MARCA'?-1:a.group.localeCompare(b.group,'es'))||String(a.p.nombre||a.p.descripcion||'').localeCompare(String(b.p.nombre||b.p.descripcion||''),'es'));
  }

  function listHistory(previous,items,purchases,now=Date.now()) {
    const result={fechasProductos:{}};
    if(previous?.creadoEn)result.creadoEn=previous.creadoEn;else if(!previous)result.creadoEn=now;
    for(const key of Object.keys(items)){
      const history={...(previous?.fechasProductos?.[key]||{})};
      if(!previous?.productos?.[key])history.agregadoEn=now;
      if(purchases[key]?.estado==='comprado'&&previous?.comprasFinales?.[key]?.estado!=='comprado'&&!history.compradoEn)history.compradoEn=now;
      if(Object.keys(history).length)result.fechasProductos[key]=history;
    }
    if(!Object.keys(result.fechasProductos).length)result.fechasProductos=null;
    return result;
  }
  function localPriceReference(product,unitCost=root.costoUnitarioProveedorProducto) {
    const refs=(product.proveedores||[]).filter(pv=>{
      if(!pv||pv.activo===false||pv.disponibilidadProveedor==='sin_stock')return false;
      let host='';try{host=new URL(pv.url).hostname.toLowerCase();}catch(_){}
      const ml=/(^|\.)mercadolibre\.com\.ar$/.test(host)||host==='meli.la'||/^mercado\s*libre$/i.test(String(pv.nombre||'').trim());
      if(ml)return true;
      if(pv.exterior===true||/paraguay|flytec|nissei|cellshop|shopping china/i.test(String(pv.nombre||''))||/\.(py|br)$/.test(host))return false;
      if(typeof root.origenProveedorProducto==='function')return !root.origenProveedorProducto(pv).exterior;
      return pv.exterior===false||/^(argentina|ar|arg)$/i.test(String(pv.pais||''))||/\.com\.ar$/.test(host);
    }).map(pv=>typeof unitCost==='function'?Number(unitCost(product,pv)):Number(pv.costoRealArs||Number(pv.precioArsPublicado||pv.precio)*(pv.sinIva?1+Number(pv.iva??product.iva??21)/100:1))).filter(n=>Number.isFinite(n)&&n>0);
    return refs.length?Math.min(...refs):null;
  }
  function localReferenceHTML(product) {
    const reference=localPriceReference(product);
    return reference===null?'':'<small class="py-local-reference" style="display:block;margin-top:8px;color:var(--green)">Referencia local / ML: ARS $ '+reference.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2})+'</small>';
  }
  function itemProfit(actual,rate) {
    if(actual?.compraPersonal===true)return {unitUsd:0,usd:0,ars:rate>0?0:null,personal:true};
    if(!Number.isFinite(actual?.precioVentaUnitarioUSD)||actual.precioVentaUnitarioUSD<0)return {reason:'sale'};
    if(actual.estado!=='comprado'||!(actual.cantidad>0)||!Number.isFinite(actual.precioUnitario)||actual.precioUnitario<0)return {reason:'purchase'};
    const cost=(actual.moneda||'USD')==='USD'?actual.precioUnitario:actual.moneda==='ARS'&&rate>0?actual.precioUnitario/rate:null;
    if(cost===null)return {reason:'currency'};
    const unitUsd=Math.round((actual.precioVentaUnitarioUSD-cost-(Number(actual.costoEnvioUnitarioUSD)||0))*100)/100;
    const usd=Math.round(unitUsd*actual.cantidad*100)/100;
    return {unitUsd,usd,ars:rate>0?Math.round(usd*rate*100)/100:null};
  }
  function listSavings(list,products,rate) {
    let usd=0,included=0,units=0,missingSale=0,pendingFinal=0;
    const keys=Object.keys(list.productos||{});
    for(const key of keys){
      const actual=list.comprasFinales?.[key],profit=itemProfit(actual,rate);
      if(profit.reason){if(profit.reason==='sale')missingSale++;else pendingFinal++;continue;}
      usd+=profit.usd;included++;units+=actual.cantidad;
    }
    usd=Math.round(usd*100)/100;
    return {ars:rate>0?Math.round(usd*rate*100)/100:null,usd,included,omitted:keys.length-included,units,missingSale,pendingFinal};
  }
  function captureAgreedSale(actual,product,rate,isNew) {
    if(isNew&&actual.precioProveedorInicialUSD==null){const price=quote(product,actual.proveedor).usd;if(price>0){actual.precioProveedorInicialUSD=price;if(actual.precioUnitario==null){actual.precioUnitario=price;actual.moneda='USD';}}}
    if(isNew&&actual.precioVentaUnitarioUSD==null){const price=saleAmounts(product,rate).usd;if(price>0)actual.precioVentaUnitarioUSD=price;}
    if(actual.costoEnvioUnitarioUSD==null&&rate>0&&product?.proveedores?.length){const rows=product?.proveedores||[],provider=rows.find(pv=>actual.proveedor&&pv.nombre===actual.proveedor)||rows.find(pv=>root.proveedorProductoEsFavorito?.(pv,product))||rows[0];actual.costoEnvioUnitarioUSD=Number.isFinite(provider?.costoEnvioUSD)?provider.costoEnvioUSD:(Number(provider?.costoEnvioArs)||0)/rate;}
    return actual;
  }
  const historyDate=value=>Number(value)>0?new Date(Number(value)).toLocaleDateString('es-AR'):'Sin fecha registrada';

  function pdfPages(entries) {
    const groups=new Map(),pages=[];
    entries.forEach(entry=>{const key=entry.featured?'__featured__':'__regular__'; if(!groups.has(key))groups.set(key,[]);groups.get(key).push(entry);});
    for(const section of groups.values())for(let i=0;i<section.length;i+=5)pages.push(section.slice(i,i+5));
    return pages;
  }
  // Editorial pages are already A4 canvases: measure their cards before capture,
  // keeping the original sections instead of passing them to a continuous cutter.
  function paginateOfferSheets(doc) {
    const originals=Array.from(doc.querySelectorAll('.preview-page'));
    if(!originals.length||originals.every(wrapper=>wrapper.dataset.offerPaginated==='1'))return originals;
    const created=[];
    function appendPage(original) {
      const wrapper=original.cloneNode(true),sheet=wrapper.querySelector('.sheet'),cards=sheet.querySelector('.cards');
      cards.replaceChildren();sheet.querySelector('.total')?.remove();
      wrapper.dataset.offerPaginated='1';original.parentNode.insertBefore(wrapper,original);created.push(wrapper);
      return {wrapper,sheet,cards};
    }
    function fits(page) {
      const footer=page.sheet.querySelector('footer'),total=page.sheet.querySelector('.total');
      const bottom=total?total.offsetTop+total.offsetHeight:page.cards.offsetTop+page.cards.offsetHeight;
      return Number.isFinite(bottom)&&footer.offsetTop>0&&bottom<=footer.offsetTop-12;
    }
    function addCard(page,card) {
      const previous=page.cards.lastElementChild,heading=card.querySelector('.group-heading');
      heading.textContent=!previous||previous.dataset.group!==card.dataset.group?card.dataset.group||'':'';
      page.cards.appendChild(card);
    }
    try {
      for(const original of originals) {
        const source=original.querySelector('.sheet'),items=Array.from(source.querySelectorAll('.pdf-item'));
        const total=source.querySelector('.total');let page=appendPage(original);
        for(const sourceCard of items) {
          const card=sourceCard.cloneNode(true);addCard(page,card);
          if(!fits(page)&&page.cards.children.length>1){card.remove();page=appendPage(original);addCard(page,card);}
          if(!fits(page))throw Error('No se pudo preparar una página completa: el detalle de un producto es demasiado extenso. Revisá su marca o código antes de descargar.');
        }
        if(total){
          const copy=total.cloneNode(true);page.sheet.insertBefore(copy,page.sheet.querySelector('footer'));
          if(!fits(page)){copy.remove();page=appendPage(original);page.sheet.insertBefore(copy,page.sheet.querySelector('footer'));}
          if(!fits(page))throw Error('No se pudo ubicar el total completo en la página. Revisá el nombre de la lista antes de descargar.');
        }
      }
      created.forEach((wrapper,index)=>{wrapper.querySelector('footer b').textContent=(index+1)+' / '+created.length;});
      originals.forEach(wrapper=>wrapper.remove());return created;
    }catch(error){created.forEach(wrapper=>wrapper.remove());throw error;}
  }
  function orderForExport(items,products,purchases={},title='Pedido de compra') {
    const rows=Object.entries(items).map(([key,quantity])=>{
      const p=products[key],actual=purchases[key]||{};
      if(!eligible(p))throw Error('Revisá el producto '+key+' antes de preparar el pedido.');
      const q=quote(p,actual.proveedor),agreed=actual.precioUnitario!==null&&actual.precioUnitario!==undefined&&actual.precioUnitario!=='';
      const provider=actual.proveedor||q.store||p.proveedor||'',linked=(p.proveedores||[]).filter(row=>row.activo!==false&&(row.nombre===provider||row.tiendaOrigen===provider));
      const productUrl=linked.length===1?(linked[0].urlOferta||linked[0].url||''):'';
      return {code:p.codigo||key,name:p.nombre||p.descripcion||'',productUrl,quantity,provider,currency:agreed?(actual.moneda||'USD'):'USD',unitPrice:agreed?actual.precioUnitario:q.usd>0?q.usd:null,priceKind:agreed?'agreed':'reference'};
    });
    return {title,usdDecimals:0,rows};
  }
  const csv = (items, products, purchases = {}) => '\uFEFF' + [['Código','Producto','Cantidad','USD unitario','Costo ARS unitario con envío','URL','Cantidad comprada','Precio unitario acordado','Moneda','Proveedor','Estado','Local'], ...Object.entries(items).map(([key, qty]) => {
    const p = products[key]; if (!eligible(p)) return null;
    const q = quote(p,purchases[key]?.proveedor); return [p.codigo || '', p.nombre || p.descripcion || '', qty, q.usd || '', q.ars || '', q.url, purchases[key]?.cantidad ?? '', purchases[key]?.precioUnitario ?? '', purchases[key]?.moneda || '', purchases[key]?.proveedor || '', purchaseStates[purchases[key]?.estado] || 'Pendiente',q.store||'Por identificar'];
  }).filter(Boolean)].map(row => row.map(csvCell).join(';')).join('\r\n');
  if (typeof module !== 'undefined') module.exports = {orderForExport,filterBalanceRows,eligible, quote, csv, salePrice, saleAmounts, mlComparison, removeShoppingList, pdfEntries, pdfPages, paginateOfferSheets, providerSelection, subscribeExchangeRate, pdfComparisonText, listHistory, listSavings, listCostSummary, itemProfit, captureAgreedSale};
  if (!root.document) return;
  let orderTools=null,portalActive=null;
  let adminListOptions=[], detailModal, pdfPreview, purchases = {}, panel, stops = [], products = {}, lists = {}, selected = {}, listKey = '', listBaseline = null, busy = false, generation = 0;
  let openListProductPicker;
  let cartDraft = {productos:{}, comprasFinales:{}, nombre:''};
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const amount = n => currencyMoney.amount(n,'ARS');
  const usdAmount = n => currencyMoney.amount(n,'USD');
  const exchangeRate = () => Number(root.obtenerDolarReferenciaProducto?.().valor)||0;
  let balanceRefresh=null;
  let displayCurrency='USD';
  try{displayCurrency=root.localStorage.getItem('sv-public-currency')==='ARS'?'ARS':'USD';}catch(_){}
  const displayMoney=ars=>displayCurrency==='ARS'?'ARS $ '+amount(ars):exchangeRate()>0?'US$ '+usdAmount(ars/exchangeRate()):'Sin cotización';
  function renderExchangeReference() {
    if(!panel)return;
    let node=panel.querySelector('[data-dollar-reference]');
    if(!node){
      node=document.createElement('div');
      node.className='topbar-dolar';
      node.dataset.dollarReference='';
      node.setAttribute('role','status');
      node.setAttribute('aria-label','Cotización del dólar');
      node.style.cssText='cursor:default;line-height:1.3;flex-wrap:wrap;justify-content:center';
      node.innerHTML='<span class="topbar-dolar-label">USD</span><strong data-dollar-value style="color:var(--blue)"></strong><span data-dollar-type></span>';
      panel.querySelector('[data-exchange-toolbar]').appendChild(node);
    }
    const reference=root.obtenerDolarReferenciaProducto?.()||{},cfg=root.TIPO_CAMBIO_CONFIG||{};
    const type=Number(cfg[reference.tipo])>0?reference.tipo:(['oficial','blue','mep'].find(key=>Number(cfg[key])>0)||reference.tipo||'referencia');
    const label=({oficial:'Oficial',blue:'Blue',mep:'MEP',ccl:'CCL',tarjeta:'Tarjeta',venta:'Venta',referencia:'Referencia'})[type]||type;
    node.querySelector('[data-dollar-value]').textContent=Number(reference.valor)>0?'$ '+amount(reference.valor):'Sin cotización';
    node.querySelector('[data-dollar-type]').textContent=label;
    if(!panel.querySelector('[data-display-currency]')){
      const selector=document.createElement('select');selector.dataset.displayCurrency='';selector.className='search-input';selector.setAttribute('aria-label','Moneda de precios');selector.innerHTML='<option value="USD">Dólares</option><option value="ARS">Pesos</option>';selector.value=displayCurrency;
      selector.onchange=()=>{displayCurrency=selector.value;try{root.localStorage.setItem('sv-public-currency',displayCurrency);}catch(_){}renderProducts();refreshOpenDetail();};panel.querySelector('[data-exchange-toolbar]').appendChild(selector);
    }
    node.title='Dólar de referencia del catálogo · '+label+' · Pesos argentinos por USD';
  }
  function salePriceHTML(p) {
    const reference=root.obtenerDolarReferenciaProducto?.()||{}, values=saleAmounts(p,reference.valor);
    const cfg=root.TIPO_CAMBIO_CONFIG||{};
    const type=Number(cfg[reference.tipo])>0?reference.tipo:([reference.tipo==='venta'?'venta':null,...['oficial','blue','mep'].filter(key=>Number(cfg[key])>0)].find(Boolean)||reference.tipo||'referencia');
    const label=({oficial:'Dólar oficial',blue:'Dólar blue',mep:'Dólar MEP',ccl:'Dólar CCL',tarjeta:'Dólar tarjeta',venta:'Dólar venta',referencia:'Dólar de referencia'})[type]||('Dólar '+type);
    return '<strong style="font-size:19px;color:var(--green)">'+(displayCurrency==='USD'&&values.usd>0?'US$ '+usdAmount(values.usd):displayMoney(values.ars))+(hasVAT(p)?' <small style="font-size:10px">con IVA</small>':'')+'</strong>';
  }
  function mlBadge(p, price) {
    const comparison=mlComparison(p,price,root.costoUnitarioProveedorProducto,true);if(!comparison)return '';
    const text=comparison.saving>0?(comparison.percent>0?comparison.percent.toLocaleString('es-AR')+'% menos que ML':'Menos que ML'):comparison.saving===0?'Mismo precio que ML':Math.abs(comparison.saving/comparison.reference*100).toLocaleString('es-AR',{maximumFractionDigits:2})+'% más que Mercado Libre';
    return '<span class="py-ml-saving" style="display:flex;flex-wrap:wrap;gap:4px 8px;margin:9px 0;color:var(--'+(comparison.saving>0?'green':'text2')+');font-size:12px;line-height:1.4"><b>'+text+'</b>'+(comparison.saving!==0?'<span>'+(comparison.saving>0?'Ahorrás ':'Diferencia ')+displayMoney(Math.abs(comparison.saving))+'</span>':'')+'<small style="flex-basis:100%;color:var(--text3);font-size:10px">ML: '+displayMoney(comparison.reference)+' · referencia registrada</small></span>';
  }
  let productSheet=null;
  function returnFromProduct(restore=true) {
    if(!productSheet)return false;
    const context=productSheet;productSheet=null;
    root.prodData=context.products;
    root.removeEventListener('popstate',context.back,true);root.removeEventListener('hashchange',context.back,true);
    context.nodes.forEach(({node,marker,style})=>{marker.replaceWith(node);if(style===null)node.removeAttribute('style');else node.setAttribute('style',style);});
    context.labels.forEach(({node,html})=>{node.innerHTML=html;});
    context.host.remove();
    if(panel){panel.style.display=context.panelDisplay;panel.style.removeProperty('visibility');}
    if(detailModal)detailModal.style.display=context.fromList?'none':'flex';
    if(restore&&panel&&context.session===generation){renderProducts();if(!context.balance&&!context.fromList)showDetail(context.key);}
    return true;
  }
  function openProductSheet(key) {
    if(root.currentRole==='distribuidora'){root.SVDistribuidora?.detail(key,products[key]);return;}
    if(productSheet||root.currentRole!=='admin'||!root.permisoModulo?.('productos')||!eligible(products[key]))return;
    const views=['prod-detail-view','prod-form-view'].map(id=>document.getElementById(id));
    if(views.some(node=>!node)||typeof root.verProducto!=='function'){root.alert('No se pudo abrir la ficha del producto.');return;}
    const host=document.createElement('section');host.id='sv-exterior-product-sheet';host.setAttribute('role','dialog');host.setAttribute('aria-modal','true');host.setAttribute('aria-label','Ficha detallada del producto');
    host.style.cssText='position:fixed;inset:0;z-index:9999;overflow:auto;background:var(--bg);color:var(--text);padding:20px;box-sizing:border-box';
    host.innerHTML='<style>#sv-exterior-product-sheet #pf-anterior,#sv-exterior-product-sheet #pf-siguiente{display:none!important}#sv-exterior-product-sheet>div{max-width:1400px;margin:auto}#sv-exterior-product-sheet .pf-editor-header{top:0} @media(max-width:600px){#sv-exterior-product-sheet{padding:12px!important}}</style>';
    const nodes=views.map(node=>{const marker=document.createComment('ficha exterior');node.before(marker);const style=node.getAttribute('style');host.appendChild(node);return {node,marker,style};});
    const labels=Array.from(host.querySelectorAll('button[onclick="cerrarFormProducto()"],button[onclick="cerrarDetalleProducto()"]')).map(node=>({node,html:node.innerHTML}));labels.forEach(({node})=>{if(node.textContent.includes('Volver'))node.innerHTML='<i class="ti ti-arrow-left" aria-hidden="true"></i> '+(panel.querySelector('[data-nav="balance"]')?.classList.contains('active')?'Volver al balance':panel.querySelector('[data-nav="lists"]')?.classList.contains('active')?'Volver a la lista':'Volver a Ofertas');});
    const context={host,nodes,labels,key,session:generation,panelDisplay:panel.style.display,url:root.location.href,products:root.prodData,fromList:panel.querySelector('[data-nav="lists"]')?.classList.contains('active'),balance:panel.querySelector('[data-nav="balance"]')?.classList.contains('active')};productSheet=context;
    root.prodData=[...Object.values(root.prodData||{}).filter(p=>String(p.fbKey)!==String(key)),{...products[key],fbKey:key}];
    const leave=()=>{if(views[1].style.display!=='none')root.cerrarFormProducto();else returnFromProduct();};
    context.back=e=>{e.stopImmediatePropagation();root.history.replaceState(root.history.state,'',context.url);leave();};
    root.addEventListener('popstate',context.back,true);root.addEventListener('hashchange',context.back,true);
    host.onkeydown=e=>{if(e.key==='Escape'){e.stopImmediatePropagation();e.preventDefault();leave();}};
    panel.style.setProperty('display','none','important');if(detailModal)detailModal.style.display='none';document.body.appendChild(host);
    try{root.verProducto(key,'ofertas');if(host.querySelector('#pd-codigo-lbl')?.textContent!==String(products[key].codigo||''))throw Error('Producto pendiente de cargar');host.querySelector('button')?.focus();}catch(e){returnFromProduct();root.alert('No se pudo abrir la ficha del producto.');}
  }
  function close() {
    portalActive=null;
    orderTools=null;
    root.SVDistributorDocuments?.reset();
    balanceRefresh=null;
    returnFromProduct(false);
    pdfPreview?.remove();pdfPreview=null;
    detailModal?.remove(); detailModal=null; purchases={};
    generation++;
    stops.forEach(stop => stop()); stops = [];
    cartDraft = {productos:{}, comprasFinales:{}, nombre:''};
    panel?.remove(); panel = null; products = {}; lists = {}; selected = {}; listKey = ''; listBaseline = null; busy = false;
  }
  function renderProducts() {
    balanceRefresh?.();
    const search = panel.querySelector('[data-search]').value.toLowerCase();
    const rows = Object.entries(products).filter(([,p]) => eligible(p) && (globalThis.SVSmartSearch?.contains([p.nombre,p.descripcion,p.codigo,p.marca].join(' ').toLowerCase(), search) ?? [p.nombre,p.descripcion,p.codigo,p.marca].join(' ').toLowerCase().includes(search)));
    panel.querySelector('[data-count]').textContent = rows.length + (rows.length === 1 ? ' producto' : ' productos');
    const grouped = panel.querySelector('[data-group-brand]').checked;
    const brand = p => String(p.marca || '').trim().replace(/\s+/g,' ').toLocaleUpperCase('es') || 'SIN MARCA';
    const counts = new Map();
    if (grouped) {
      rows.forEach(([,p])=>counts.set(brand(p),(counts.get(brand(p))||0)+1));
      rows.sort(([,a],[,b])=>brand(a)===brand(b)?0:brand(a)==='SIN MARCA'?1:brand(b)==='SIN MARCA'?-1:brand(a).localeCompare(brand(b),'es'));
    }
    panel.querySelector('[data-products]').innerHTML = rows.map(([key,p]) => {
      const price = salePrice(p), qty = Number(selected[key]) || 0;
      // Misma estructura y clases que renderCatalogo: tarjeta y controles hermanos.
      return '<article class="catalogo-tarjeta"><button type="button" class="catalogo-card" data-detail="'+esc(key)+'" aria-label="Ver '+esc(p.nombre || p.descripcion)+'"><div class="catalogo-card-imagen">'+root.imagenCatalogoHTML(p,'catalogo-card-img')+'</div><div class="catalogo-card-body"><span class="catalogo-card-cat">Ofertas</span><h3>'+esc(p.nombre || p.descripcion)+'</h3>'+(p.marca?'<div class="catalogo-card-marca">'+esc(p.marca)+'</div>':'')+'<p>Local: '+esc(quote(p).store||'Por identificar')+'</p><p>'+esc(p.catalogoDescripcion || p.descripcion || '')+'</p>'+salePriceHTML(p)+mlBadge(p,price)+'<span class="catalogo-card-footer"><span class="catalogo-ver">Ver detalle <i class="ti ti-arrow-right"></i></span></span></div></button><button type="button" class="catalogo-agregar-carrito catalogo-carrito-tarjeta '+(qty?'seleccionado':'')+'" data-add="'+esc(key)+'" aria-label="Agregar '+esc(p.nombre || p.codigo)+' al carrito"><i class="ti ti-shopping-cart-plus" aria-hidden="true"></i><span class="catalogo-producto-contador" '+(qty?'':'hidden')+'>'+qty+'</span></button><button type="button" class="catalogo-restar catalogo-restar-tarjeta" data-subtract="'+esc(key)+'" aria-label="Quitar una unidad" '+(qty?'':'hidden')+'><i class="ti ti-minus" aria-hidden="true"></i></button></article>';

    }).map((card,index)=>{
      const name=brand(rows[index][1]);
      return (grouped && (index===0 || name!==brand(rows[index-1][1])) ? '<h3 class="py-brand-heading">'+esc(name)+' <small>'+counts.get(name)+(counts.get(name)===1?' producto':' productos')+'</small></h3>' : '')+card;
    }).join('') || '<div class="catalogo-vacio" style="display:flex;grid-column:1/-1"><strong>No hay productos para mostrar</strong><span>Probá otra búsqueda.</span></div>';
    renderSummary();
    orderTools?.refresh();
    refreshOpenDetail();
  }
  function refreshOpenDetail() {
    if (!detailModal?.isConnected) return;
    const p=products[detailModal.dataset.productKey];
    if (!eligible(p)) {detailModal.remove();detailModal=null;return;}
    const title=detailModal.querySelector('h2'); if(title)title.textContent=p.nombre||p.descripcion||'';
    const brand=detailModal.querySelector('.catalogo-modal-marca'); if(brand)brand.textContent=(p.marca||'')+' · '+(p.codigo||'');
    const description=detailModal.querySelector('.catalogo-modal-info > p'); if(description)description.textContent=p.catalogoDescripcion||p.descripcion||'Sin descripción adicional';
    const photo=detailModal.querySelector('.catalogo-modal-imagen');
    const photoKey=JSON.stringify([p.imagenUrl,p.imagen,p.imagenes,p.foto]);
    if(photo && detailModal.dataset.photoKey!==photoKey){photo.innerHTML=root.imagenCatalogoHTML(p,'catalogo-modal-img');detailModal.dataset.photoKey=photoKey;}
    detailModal.setAttribute('aria-label',p.nombre||p.descripcion||'Producto');
    const price=detailModal.querySelector('[data-detail-price]');
    const html=salePriceHTML(p)+mlBadge(p,salePrice(p));
    if(price && price.innerHTML!==html)price.innerHTML=html;
    detailModal.querySelector('[data-modal-qty]').textContent=(selected[detailModal.dataset.productKey]||0)+' unidades en tu lista';
  }
  function showDetail(key) {
    const p = products[key]; if (!eligible(p)) return;
    detailModal?.remove();
    const previous = document.activeElement, price = salePrice(p);
    const sourceUrl = [p.codWeb,p.urlProveedor,...(p.proveedores||[]).map(row=>row.url)].map(value=>{
      try {const url=new URL(String(value||''));return /^https?:$/.test(url.protocol)?url.href:'';} catch (_) {return '';}
    }).find(Boolean);
    const modal = document.createElement('div');
    modal.dataset.svModalBehavior='compact';modal.className='catalogo-modal';modal.dataset.detailModal='';modal.dataset.productKey=key;modal.style.cssText='display:flex;z-index:100100';
    modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label',p.nombre || p.descripcion);
    modal.innerHTML='<div class="catalogo-modal-card"><button class="catalogo-modal-close" data-close-detail aria-label="Cerrar detalle">×</button><div class="catalogo-modal-imagen">'+root.imagenCatalogoHTML(p,'catalogo-modal-img')+'</div><div class="catalogo-modal-info"><span class="catalogo-card-cat">Ofertas</span><h2>'+esc(p.nombre || p.descripcion)+'</h2><div class="catalogo-modal-marca">'+esc(p.marca)+' · '+esc(p.codigo)+'</div><p style="white-space:pre-wrap">'+esc(p.catalogoDescripcion || p.descripcion || 'Sin descripción adicional')+'</p><div data-detail-price aria-live="polite">'+salePriceHTML(p)+mlBadge(p,price)+'</div><div style="display:flex;align-items:center;gap:8px;margin-top:18px"><button class="catalogo-restar" style="margin:0" data-modal-subtract aria-label="Quitar una unidad"><i class="ti ti-minus" aria-hidden="true"></i></button><button class="catalogo-agregar-carrito" data-modal-add aria-label="Agregar al carrito"><i class="ti ti-shopping-cart-plus" aria-hidden="true"></i><span class="catalogo-producto-contador" data-modal-count hidden></span></button></div><p data-modal-qty aria-live="polite"></p></div></div>';
    if(root.SVPublicCatalog&&['admin','distribuidora'].includes(root.currentRole)){
      const share=document.createElement('button');share.type='button';share.className='catalogo-share';share.setAttribute('aria-label','Compartir producto');share.title='Compartir producto';
      share.innerHTML='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4M8.6 13.5l6.8 4"/></svg>';
      share.style.cssText='position:absolute;right:20px;bottom:20px;width:48px;height:48px;border:0;border-radius:50%;background:var(--green,#7fda91);color:var(--bg,#0b1320);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:0 3px 12px #0003';
      const card=modal.querySelector('.catalogo-modal-card');card.style.position='relative';modal.querySelector('.catalogo-modal-info').style.paddingBottom='84px';
      const owner=portalActive;
      share.onclick=()=>root.SVPublicCatalog.share(key,products,share,()=>owner===portalActive&&owner?.());
      card.appendChild(share);
    }
    const detailKeys=Object.entries(products).filter(([,product])=>eligible(product)&&(globalThis.SVSmartSearch?.contains([product.nombre,product.descripcion,product.codigo,product.marca].join(' ').toLowerCase(), panel.querySelector('[data-search]').value.toLowerCase()) ?? [product.nombre,product.descripcion,product.codigo,product.marca].join(' ').toLowerCase().includes(panel.querySelector('[data-search]').value.toLowerCase()))).map(([id])=>id);
    if(sourceUrl){
      const link=document.createElement('a');link.href=sourceUrl;link.target='_blank';link.rel='noopener noreferrer';link.className='btn btn-primary';link.textContent='Ver producto ↗';link.title='Abrir la página original del producto';link.style.cssText='display:inline-flex;align-self:flex-start;margin-top:14px;text-decoration:none';
      modal.querySelector('[data-modal-qty]').after(link);
    }
    if((root.currentRole==='admin'&&root.permisoModulo?.('productos'))||root.currentRole==='distribuidora'&&root.SVDistribuidora?.allowed('detalle')){
      const sheetButton=document.createElement('button');sheetButton.type='button';sheetButton.className='btn';sheetButton.textContent='Ver ficha detallada del producto';sheetButton.dataset.productSheet='';sheetButton.style.cssText='display:inline-flex;align-self:flex-start;margin-top:10px';sheetButton.onclick=()=>openProductSheet(key);modal.querySelector('.catalogo-modal-info').appendChild(sheetButton);
    }
    const move=delta=>showDetail(detailKeys[(detailKeys.indexOf(key)+delta+detailKeys.length)%detailKeys.length]);
    if(detailKeys.length>1){
      modal.insertAdjacentHTML('beforeend','<button class="catalogo-modal-nav catalogo-modal-prev" aria-label="Producto anterior">‹</button><button class="catalogo-modal-nav catalogo-modal-next" aria-label="Producto siguiente">›</button>');
      modal.querySelector('.catalogo-modal-prev').onclick=()=>move(-1);modal.querySelector('.catalogo-modal-next').onclick=()=>move(1);
    }
    const refresh = () => {const qty=Number(selected[key])||0;modal.querySelector('[data-modal-qty]').textContent=qty+' unidades en tu lista';modal.querySelector('[data-modal-subtract]').hidden=!qty;modal.querySelector('[data-modal-count]').textContent=qty;modal.querySelector('[data-modal-count]').hidden=!qty;modal.querySelector('[data-modal-add]').classList.toggle('seleccionado',!!qty);};
    const dismiss = () => {modal.remove();if(previous?.isConnected)previous.focus();};
    modal.querySelector('[data-close-detail]').onclick=dismiss;
    modal.onclick=e=>{if(e.target===modal)dismiss();};
    modal.onkeydown=e=>{if(detailKeys.length>1 && (e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();move(e.key==='ArrowLeft'?-1:1);return;}if(e.key==='Escape'){e.stopPropagation();dismiss();}if(e.key==='Tab'){const focusable=Array.from(modal.querySelectorAll('button,a[href]'));const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
    modal.querySelector('[data-modal-subtract]').onclick=()=>{if(selected[key]>1)selected[key]--;else{delete selected[key];delete purchases[key];}renderProducts();refresh();};
    modal.querySelector('[data-modal-add]').onclick=event=>{
      if(!selected[key]){openListProductPicker?.(event.currentTarget,key,undefined,refresh);return;}
      selected[key]=Math.min(9999,Number(selected[key])+1);renderProducts();refresh();
    };
    document.body.appendChild(modal);detailModal=modal;refresh();modal.querySelector('[data-close-detail]').focus();
  }
  function exportPDF(onlySelected) {
    const search=panel.querySelector('[data-search]').value.toLowerCase();
    let entries=onlySelected?Object.entries(selected).filter(([key])=>eligible(products[key])).map(([key,qty])=>({p:products[key],qty})):Object.values(products).filter(p=>eligible(p)&&(globalThis.SVSmartSearch?.contains([p.nombre,p.descripcion,p.codigo,p.marca].join(' ').toLowerCase(), search) ?? [p.nombre,p.descripcion,p.codigo,p.marca].join(' ').toLowerCase().includes(search))).map(p=>({p,qty:1}));
    if(!entries.length){root.alert('No hay productos para exportar.');return;}
    entries=pdfEntries(entries);
    pdfPreview?.remove();pdfPreview=document.createElement('div');
    pdfPreview.dataset.svModalBehavior='compact';pdfPreview.setAttribute('role','dialog');pdfPreview.setAttribute('aria-label','Vista previa PDF');pdfPreview.setAttribute('aria-modal','true');
    pdfPreview.style.cssText='position:fixed;inset:0;z-index:100110;background:#e8eef5;display:flex;flex-direction:column';
    const back=document.createElement('button');back.innerHTML='<i class="ti ti-arrow-left" aria-hidden="true"></i> Volver al catálogo';back.className='btn btn-sm';back.style.cssText='flex-shrink:0;align-self:flex-start;margin:8px';
    const previous=document.activeElement;back.onclick=()=>{pdfPreview.remove();pdfPreview=null;previous?.focus();};
    const frame=document.createElement('iframe');frame.title='PDF de productos';frame.style.cssText='flex:1;width:100%;border:0;background:#e8eef5';
    pdfPreview.append(back,frame);document.body.appendChild(pdfPreview);back.focus();
    const win=frame.contentWindow;
    const title=onlySelected?(panel.querySelector('[data-name]').value.trim()||'Mi lista de productos'):'Catálogo de Productos';
    const date=new Date().toLocaleDateString('es-AR');
    const rate=exchangeRate();if(!(rate>0)){pdfPreview.remove();pdfPreview=null;root.alert('Falta la cotización del dólar para generar el PDF.');return;}
    const money=n=>'US$ '+usdAmount(n);
    const total=entries.reduce((s,{p,qty})=>s+saleAmounts(p,rate).usd*qty,0);
    const pages=[], pageEntries=pdfPages(entries);
    for(let pageIndex=0;pageIndex<pageEntries.length;pageIndex++){
      const pageRows=pageEntries[pageIndex];
      const cards=pageRows.map(({p,qty,featured,comparison,group},offset)=>{
        const price=saleAmounts(p,rate).usd;
        let src='';try{if(p.imagenUrl){const u=new URL(p.imagenUrl,root.location.href);if(/^https?:$/.test(u.protocol)||/^data:image\/(png|jpeg|webp);base64,/.test(p.imagenUrl))src=u.href;if(src&&/^https?:/.test(src)&&typeof root.urlImagenProductoParaArchivo==='function')src=root.urlImagenProductoParaArchivo(src);}}catch(_){}
        const groupHeading=offset===0||pageRows[offset-1].group!==group?esc(group):'';
        return '<div class="pdf-item" data-group="'+esc(group)+'"><div class="group-heading '+(featured?'featured-heading':'')+'">'+groupHeading+'</div><article class="'+(featured?'featured':'')+'"><div class="photo">'+(src?'<img src="'+esc(src)+'" alt="">':'')+'</div><div class="info"><div class="brand">'+esc(p.marca||'Ofertas')+' <span>'+esc(p.codigo||'')+'</span></div><h2>'+esc(p.nombre||p.descripcion||'Producto')+'</h2><p>'+esc(String(p.catalogoDescripcion||p.descripcion||'').slice(0,240))+'</p><div class="price">'+(price?money(price):'Consultar precio')+(price&&hasVAT(p)?' <small>con IVA</small>':'')+'</div>'+'<div class="saving"'+(!comparison||comparison.saving<=0?' style="color:#54677e"':'')+'>'+esc(pdfComparisonText(comparison,rate))+'</div>'+(onlySelected?'<div class="quantity">Cantidad: '+qty+' · Subtotal: '+(price?money(price*qty):'A consultar')+'</div>':'')+'</div></article></div>';
      }).join('');
      pages.push('<section class="sheet"><header><div class="logo">SisVentas<span>powered by Nixa</span></div><div class="edition">OFERTAS<br><small>'+esc(date)+'</small></div></header><div class="heading"><h1>'+esc(title)+'</h1><span>'+entries.length+' productos'+(onlySelected?' · '+entries.reduce((s,e)=>s+Number(e.qty),0)+' unidades':'')+'</span></div><div class="cards">'+cards+'</div>'+(onlySelected&&pageIndex===pageEntries.length-1?'<div class="total">Total a precio de venta <strong>'+money(total)+'</strong></div>':'')+'<footer><span>Precios de venta registrados · Sujetos a disponibilidad'+(entries.some(e=>!salePrice(e.p))?' · Hay productos con precio a consultar':'')+'</span><b>'+(pageIndex+1)+' / '+pageEntries.length+'</b></footer></section>');
    }
    win.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · SisVentas</title><style>
      #screen-paraguay [data-view-back][hidden]{display:none!important}
      *{box-sizing:border-box}body{margin:0;background:#e8eef5;color:#15243a;font-family:Arial,sans-serif}.toolbar{position:sticky;top:0;z-index:5;background:#112239;color:white;padding:14px;display:flex;justify-content:center;align-items:center;gap:14px;flex-wrap:wrap}.toolbar button{background:#78d68a;color:#102b1a;border:0;border-radius:9px;padding:12px 22px;font-weight:bold;cursor:pointer}.toolbar button:disabled{opacity:.6}.sheet{position:relative;width:794px;height:1122px;padding:24px 32px;margin:24px auto;background:white;overflow:hidden}header{display:flex;justify-content:space-between;align-items:center;background:#142b48;color:white;padding:8px 16px;border-radius:10px;border-bottom:4px solid #73d28c}.logo{font-size:22px;font-weight:800}.logo span{display:block;font-size:10px;font-weight:400;letter-spacing:1px;margin-top:2px;color:#b8cbe2}.edition{text-align:right;color:#8ce8a4;font-weight:bold;letter-spacing:2px}.edition small{color:white;font-size:11px;letter-spacing:0}.heading{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0 8px}.heading h1{font-size:17px;margin:0;max-width:490px;overflow-wrap:anywhere}.heading span{font-size:11px;color:#58718f;white-space:nowrap}.pdf-item{min-height:178px;padding-bottom:8px}.group-heading{min-height:20px;overflow-wrap:anywhere;font-size:11px;line-height:18px;font-weight:bold;color:#326598}.featured-heading{color:#14613c;font-size:16px;font-weight:800;letter-spacing:.5px;text-transform:uppercase}.featured{border-left-color:#24a35b;background:#effaf2}article{display:flex;min-height:150px;border:1px solid #dce5ee;border-left:5px solid #73d28c;border-radius:12px;margin-bottom:0;background:#f6f9fc}.photo{width:126px;flex-shrink:0;background:white;display:flex;align-items:center;justify-content:center;padding:12px}.photo img{max-width:100%;max-height:124px;object-fit:contain}.info{padding:8px 12px;min-width:0;flex:1}.brand{display:flex;justify-content:space-between;gap:4px 8px;flex-wrap:wrap;overflow-wrap:anywhere;color:#326598;font-size:10px;font-weight:bold;text-transform:uppercase}.brand span{max-width:100%;color:#73869d}h2{font-size:13px;line-height:1.3;margin:5px 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.info p{font-size:10px;line-height:1.35;color:#54677e;margin:4px 0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.price{font-size:18px;font-weight:bold;color:#177e49;margin-top:4px}.price small{font-size:9px}.quantity{font-size:10px;margin-top:4px}.saving{color:#17653c;font-weight:bold;font-size:10px;margin-top:3px}.saving small{display:block;font-size:8px;margin-top:2px}.total{padding:7px 14px;background:#142b48;border-radius:10px;color:#fff;display:flex;justify-content:space-between;font-size:13px}.total strong{color:#8ce8a4;font-size:18px}footer{position:absolute;bottom:18px;left:32px;right:32px;border-top:1px solid #dce5ee;padding-top:10px;display:flex;justify-content:space-between;font-size:9px;color:#647b95}@media print{@page{size:A4;margin:0}.toolbar{display:none}body{background:white}.sheet{margin:0;page-break-after:always;print-color-adjust:exact;-webkit-print-color-adjust:exact}.sheet:last-child{page-break-after:auto}}
      .preview-page{width:calc(794px * var(--preview-scale,1));height:calc(1122px * var(--preview-scale,1));margin:16px auto}.preview-page>.sheet{margin:0;transform:scale(var(--preview-scale,1));transform-origin:top left}@media print{.preview-page{width:794px;height:1122px;margin:0}.preview-page>.sheet{transform:none}}
      </style><script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script><script src="https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js"><\/script></head><body><div class="toolbar"><button id="download" aria-live="polite">Descargar PDF</button><span id="layout-status" role="status" style="max-width:700px;font-size:12px"></span></div>${pages.map(page=>'<div class="preview-page">'+page+'</div>').join('')}<script>
      const fitPreview=()=>document.documentElement.style.setProperty('--preview-scale',Math.min(1,(document.documentElement.clientWidth-16)/794));fitPreview();window.addEventListener('resize',fitPreview);
      const paginateOfferSheets=${paginateOfferSheets.toString()};
      try{paginateOfferSheets(document);}catch(error){document.getElementById('layout-status').textContent=error.message;}
      document.getElementById('download').onclick=async function(){const b=this,s=b;b.disabled=true;b.textContent='Generando PDF…';let stage;try{
        if(typeof html2pdf!=='function')throw Error('No se pudo cargar el generador. Revisá la conexión e intentá nuevamente.');
        paginateOfferSheets(document);document.getElementById('layout-status').textContent='';
        // Embed the bytes before cloning: a visible remote image is not necessarily canvas-safe.
        const imageData=new Map();
        await Promise.all(Array.from(document.querySelectorAll('.sheet img')).map(async img=>{
          const src=img.getAttribute('src');
          if(!imageData.has(src))imageData.set(src,(async()=>{
            if(src.startsWith('data:image/'))return src;
            const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
            try{
              const response=await fetch(src,{mode:'cors',credentials:'omit',signal:controller.signal});
              if(!response.ok)throw Error('Imagen no disponible');
              const blob=await response.blob();
              if(!blob.type.startsWith('image/'))throw Error('Respuesta sin imagen');
              return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
            }finally{clearTimeout(timeout);}
          })());
          try{img.src=await imageData.get(src);await img.decode();}
          catch(_){throw Error('No se pudo incorporar la foto de '+(img.closest('article').querySelector('h2')?.textContent||'un producto')+'. Intentá descargar nuevamente.');}
        }));
        const pdf=await html2pdf().set({jsPDF:{unit:'mm',format:'a4',orientation:'portrait'}}).from(document.createElement('div')).toPdf().get('pdf');
        stage=document.createElement('div');stage.style.cssText='position:absolute;left:0;top:0;width:794px;z-index:-1;background:white';document.body.appendChild(stage);
        const sheets=Array.from(document.querySelectorAll('.sheet'));
        for(let i=0;i<sheets.length;i++){const clone=sheets[i].cloneNode(true);clone.style.margin='0';stage.replaceChildren(clone);const canvas=await html2canvas(clone,{x:0,y:0,scale:2,useCORS:true,backgroundColor:'#fff',scrollX:0,scrollY:0,windowWidth:794,width:794,height:1122});if(i)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',.97),'JPEG',0,0,210,297);s.textContent='Página '+(i+1)+' de '+sheets.length;}
        const now=new Date(),pad=n=>String(n).padStart(2,'0');
        const filename='SisVentas-Ofertas-'+now.getFullYear()+'-'+pad(now.getMonth()+1)+'-'+pad(now.getDate())+'_'+pad(now.getHours())+'-'+pad(now.getMinutes())+'-'+pad(now.getSeconds())+'.pdf';
        const link=document.createElement('a');link.href=pdf.output('datauristring');link.download=filename;link.hidden=true;document.body.appendChild(link);link.click();setTimeout(()=>link.remove(),60000);b.textContent='Descarga iniciada';await new Promise(resolve=>setTimeout(resolve,1200));
      }catch(e){alert(e.message||'No se pudo generar el PDF');}finally{stage?.remove();b.textContent='Descargar PDF';b.disabled=false;}};
      <\/script></body></html>`);
    win.document.close();
  }
  function providerSelection(product, saved, catalog, master) {
    const exterior=pv=>pv&&pv.activo!==false&&(typeof root.origenProveedorProducto==='function'?root.origenProveedorProducto(pv).exterior:!!String(pv.pais||'').trim()&&!/^(argentina|ar|arg)$/i.test(pv.pais)||/paraguay|flytec|nissei/i.test(pv.nombre||''));
    const attached=(product.proveedores||[]).filter(exterior);
    const initial=attached.find(pv=>root.proveedorProductoEsFavorito?.(pv,product))||attached[0];
    const chosen=saved||initial?.nombre||product.proveedor||'';
    const options=new Map();
    [...master,...catalog.flatMap(p=>p.proveedores||[]),...attached].filter(exterior).forEach(pv=>{const name=String(pv.nombre||'').trim();if(name)options.set(name.toUpperCase(),name);});
    if(chosen)options.set(chosen.toUpperCase(),chosen);
    return {chosen,options:Array.from(options.values()).sort((a,b)=>a.localeCompare(b,'es'))};
  }
  const editingPurchases=new Set(),explicitPurchaseEdits=new Set();
  function refreshPurchaseRows() {
    panel.querySelectorAll('[data-cart-items] tr[data-item-state]').forEach(row=>{
      const field=row.querySelector('[data-purchase="precioUnitario"]'),key=field?.dataset.key;if(!key)return;
      const actual=purchases[key]||{},edit=editingPurchases.has(key),p=products[key],q=quote(p,actual.proveedor);
      let badge=row.querySelector('[data-purchase-badge]');
      if(!badge){badge=document.createElement('small');badge.dataset.purchaseBadge='';row.querySelector('.py-list-product').after(badge);badge.style.cssText='display:block;color:var(--green);margin:6px 0;white-space:nowrap';}
      badge.textContent=purchaseStates[actual.estado||'pendiente'];
      let dates=row.querySelector('[data-item-dates]');if(!dates){dates=document.createElement('small');dates.dataset.itemDates='';dates.style.cssText='display:block;margin:8px 0;color:var(--text3)';row.querySelector('td').appendChild(dates);}
      const history=listBaseline?.fechasProductos?.[key]||{},created=listBaseline?.creadoEn;
      dates.textContent='Agregado: '+historyDate(history.agregadoEn)+' · Compra: '+historyDate(history.compradoEn)+(created&&history.compradoEn>=created?' · '+Math.floor((history.compradoEn-created)/86400000)+' días desde la creación':'');
      const state=row.querySelector('[data-purchase="estado"]');if(state)state.closest('label').hidden=!explicitPurchaseEdits.has(key);
      row.querySelectorAll('input,select').forEach(input=>input.disabled=!edit);
      let button=row.querySelector('[data-edit-purchase]');if(!button){button=document.createElement('button');button.type='button';button.className='btn btn-sm py-edit-item';button.dataset.editPurchase=key;button.title='Editar ítem';button.setAttribute('aria-label','Editar '+p.nombre);button.innerHTML='<i class="ti ti-pencil" aria-hidden="true"></i>';row.querySelector('td').appendChild(button);}
      button.title=edit?'Terminar edición':'Editar ítem';button.setAttribute('aria-label',(edit?'Terminar edición de ':'Editar ')+p.nombre);button.innerHTML=edit?'<i class="ti ti-check" aria-hidden="true"></i>':'<i class="ti ti-pencil" aria-hidden="true"></i>';button.style.color=edit?'var(--green)':'';
      let personal=row.querySelector('[data-personal-purchase]');if(!personal){personal=document.createElement('button');personal.type='button';personal.className='btn btn-sm';personal.dataset.personalPurchase=key;personal.style.cssText='display:inline-flex;align-items:center;gap:6px;padding:6px 10px;font-size:12px;border-color:var(--green);';}personal.textContent=(actual.compraPersonal===true?'✓ ':'')+'Compra personal';personal.setAttribute('aria-label','Compra personal '+p.nombre);personal.setAttribute('aria-pressed',String(actual.compraPersonal===true));personal.style.color='var(--green)';personal.style.background=actual.compraPersonal===true?'var(--green-bg)':'';
      let supplier=row.querySelector('[data-purchase-reference]');if(!supplier){supplier=document.createElement('small');supplier.dataset.purchaseReference='';supplier.style.cssText='display:block;margin-top:6px;color:var(--text3)';field.after(supplier);}supplier.textContent=q.usd>0?'Proveedor: US$ '+usdAmount(actual.precioProveedorInicialUSD??q.usd):'Proveedor: sin precio registrado';
      let saving=row.querySelector('[data-purchase-saving]');if(!saving){const footer=document.createElement('td');footer.className='py-item-profit';const title=document.createElement('small');title.textContent='Ganancias';title.className='py-note';footer.appendChild(title);saving=document.createElement('div');saving.dataset.purchaseSaving='';saving.setAttribute('aria-live','polite');footer.appendChild(saving);row.appendChild(footer);}
      saving.closest('.py-item-profit').appendChild(personal);
      const profit=itemProfit(actual,exchangeRate());

      saving.style.cssText='display:block;margin-top:8px;color:var(--green);font-size:14px;font-weight:700';
      saving.style.color=profit.reason?'var(--text3)':profit.usd<0?'var(--red)':'var(--green)';
      const paired=(ars,usd)=>displayCurrency==='ARS'?'ARS $ '+amount(ars)+' (US$ '+usdAmount(usd)+')':'US$ '+usdAmount(usd)+' (ARS $ '+amount(ars)+')';
      saving.textContent=profit.personal?'Compra personal · '+paired(0,0):profit.reason==='sale'?'Falta precio de venta acordado':profit.reason==='purchase'?'Ganancia pendiente de compra':profit.reason?'Falta conversión de moneda':(profit.ars!==null?paired(profit.ars,profit.usd):'US$ '+usdAmount(profit.usd));
      let costs=row.querySelector('[data-profit-costs]');if(!costs){costs=document.createElement('div');costs.dataset.profitCosts='';costs.style.cssText='font-size:14px;color:var(--text3);line-height:1.35;margin-top:3px';saving.after(costs);}
      const provider=(p.proveedores||[]).find(pv=>actual.proveedor&&pv.nombre===actual.proveedor)||(p.proveedores||[]).find(pv=>root.proveedorProductoEsFavorito?.(pv,p));
      const rate=exchangeRate(),shipping=actual.costoEnvioUnitarioUSD!=null?Number(actual.costoEnvioUnitarioUSD)*rate:Number(provider?.costoEnvioArs)||0,reference=localPriceReference(p);
      costs.replaceChildren();for(const text of ['Envío: '+(shipping>0&&rate>0?paired(shipping,shipping/rate):shipping>0?'ARS $ '+amount(shipping):'Sin cargar'),'Local / ML: '+(reference!==null&&rate>0?paired(reference,reference/rate):reference!==null?'ARS $ '+amount(reference):'Sin referencia')]){const line=document.createElement('div');line.textContent=text;costs.appendChild(line);}

    });
    renderListProfit();filterListItems();
  }
  function filterListItems() {
    if(!panel)return;const query=String(panel.querySelector('[data-list-search]')?.value||'').trim().toLocaleLowerCase('es');
    panel.querySelectorAll('[data-cart-items] tr[data-item-state]').forEach(row=>{const key=row.querySelector('[data-purchase]')?.dataset.key,p=products[key]||{};row.hidden=query&&!(globalThis.SVSmartSearch?.contains(String((p.nombre||p.descripcion||'')+' '+(p.codigo||'')+' '+(p.marca||'')).toLocaleLowerCase('es'), query) ?? String((p.nombre||p.descripcion||'')+' '+(p.codigo||'')+' '+(p.marca||'')).toLocaleLowerCase('es').includes(query));});
  }
  function listCostSummary(list,rate,productSnapshot={}) {
    let shipping=0,initial=0,real=0,savings=0,missingInitial=0,missingPaid=0,referencesCurrent=0;
    for(const [key,requested] of Object.entries(list.productos||{})){
      const a=list.comprasFinales?.[key]||{},qty=Math.max(0,Number(a.cantidad??requested)||0);
      shipping+=(Number(a.costoEnvioUnitarioUSD)||0)*qty;
      const paid=Number.isFinite(a.precioUnitario)?(a.moneda||'USD')==='USD'?a.precioUnitario:a.moneda==='ARS'&&rate>0?a.precioUnitario/rate:null:null;
      if(paid!==null)real+=paid*qty;
      let reference=a.precioProveedorInicialUSD;
      if(!Number.isFinite(reference)){const product=productSnapshot[key];reference=product?quote(product,a.proveedor).usd:null;if(!(reference>0)){missingInitial++;continue;}referencesCurrent++;}
      initial+=reference*qty;
      if(paid===null){missingPaid++;continue;}savings+=(reference-paid)*qty;
    }
    return {shipping:Math.round(shipping*100)/100,initial:Math.round(initial*100)/100,real:Math.round(real*100)/100,savings:Math.round(savings*100)/100,missingInitial,missingPaid,referencesCurrent};
  }
  function renderListProfit() {
    if(!panel)return;const rate=exchangeRate(),total=listSavings({productos:selected,comprasFinales:purchases},products,rate);
    const value=displayCurrency==='ARS'&&total.ars!==null?'ARS $ '+amount(total.ars)+' (US$ '+usdAmount(total.usd)+')':'US$ '+usdAmount(total.usd)+(total.ars!==null?' (ARS $ '+amount(total.ars)+')':'');
    const box=panel.querySelector('[data-summary]'),cost=listCostSummary({productos:selected,comprasFinales:purchases},rate,products);
    const money=n=>displayCurrency==='ARS'&&rate>0?'ARS $ '+amount(n*rate)+' (US$ '+usdAmount(n)+')':'US$ '+usdAmount(n)+(rate>0?' (ARS $ '+amount(n*rate)+')':'');
    const reasons={sale:'Falta el precio de venta',purchase:'Compra pendiente, cantidad o precio pagado incompletos',currency:'Moneda sin conversión disponible'};
    const pending=Object.keys(selected).map(key=>{const result=itemProfit(purchases[key],rate);return result.reason?(products[key]?.nombre||key)+' — '+reasons[result.reason]:null;}).filter(Boolean).join('\n');
    const pendingHTML=total.omitted?' · <span tabindex="0" title="'+esc(pending)+'" aria-label="'+esc(pending)+'" style="cursor:help;border-bottom:1px dotted currentColor">'+total.omitted+' '+(total.omitted===1?'ítem pendiente':'ítems pendientes')+' de cálculo</span>':'';
    const referenceNote=[cost.missingInitial?cost.missingInitial+' sin precio inicial':'',cost.referencesCurrent?cost.referencesCurrent+' productos con referencia actual':''].filter(Boolean).join(' · ');
    box.innerHTML='<div>Ganancia total: '+esc(value)+' · '+total.included+' de '+(total.included+total.omitted)+' ítems calculados'+pendingHTML+'</div><div style="color:var(--text2);font-size:14px;font-weight:500;line-height:1.5;margin-top:6px">Costo total de productos: '+esc(money(cost.initial))+'<br>Ahorro de compras: '+esc(money(cost.savings))+((cost.missingInitial+cost.missingPaid)?' · '+(cost.missingInitial+cost.missingPaid)+' pendientes de comparación':'')+'<br>Envío total: '+esc(money(cost.shipping))+(referenceNote?'<br><small>'+esc(referenceNote)+'</small>':'')+'</div>';box.style.cssText='padding:12px 14px;border:1px solid var(--border);border-radius:10px;background:var(--bg2);color:'+(total.usd<0?'var(--red)':'var(--green)')+';font-size:16px;font-weight:700;margin-top:16px';
  }
  function renderSummary() {
    const dates=panel.querySelector('[data-list-dates]');if(dates)dates.textContent='Creada: '+(listKey?historyDate(listBaseline?.creadoEn):'Se registrará al guardar')+' · Última actualización: '+historyDate(listBaseline?.actualizadoEn);

    const entries = Object.entries(selected).filter(([key]) => eligible(products[key]));
    panel.querySelector('[data-cart-items]').innerHTML = entries.length ? '<div class="table-wrap"><table class="sv-no-resize"><thead><tr><th>Producto / proveedor</th><th>Solicitado</th><th>Venta acordada por unidad · USD</th><th>Cantidad comprada</th><th>Precio pagado por unidad</th><th>Envío por unidad · USD</th><th>Moneda</th><th>Ganancias</th></tr></thead><tbody>'+entries.map(([key,qty]) => {
      const p=products[key],q=quote(p,purchases[key]?.proveedor),actual=purchases[key]||{},provider=providerSelection(p,actual.proveedor,Object.values(products),typeof proveedoresData==='undefined'?[]:proveedoresData||[]);let url='';try{if(/^https?:$/.test(new URL(q.url).protocol))url=q.url;}catch(_){}
      return '<tr data-item-state="'+esc(actual.estado||'pendiente')+'"><td><button type="button" class="btn btn-sm py-remove-item" data-remove="'+esc(key)+'" aria-label="Eliminar '+esc(p.nombre||p.codigo)+' de la lista" title="Eliminar de la lista"><i class="ti ti-trash" aria-hidden="true"></i></button><div class="py-list-product" style="display:flex;align-items:center;gap:10px"><span style="display:block;width:52px;height:52px;flex:0 0 52px;background:white;border-radius:8px;overflow:hidden">'+root.imagenCatalogoHTML(p,'py-list-photo')+'</span><button type="button" data-list-product="'+esc(key)+'" style="border:0;background:none;color:inherit;font:inherit;font-weight:700;text-align:left;padding:0;cursor:pointer" title="Abrir ficha del producto">'+esc(p.nombre || p.descripcion)+'</button></div><small class="py-note">Local: '+esc(q.store||'Por identificar')+'</small>'+(url?'<br><a class="py-provider-link" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Corroborar en proveedor ↗</a>':'')+'<label class="py-provider-choice"><span>Proveedor</span><select aria-label="Proveedor '+esc(p.codigo)+'" data-purchase="proveedor" data-key="'+esc(key)+'">'+(!provider.chosen?'<option value="">Elegir proveedor</option>':'')+provider.options.map(name=>'<option value="'+esc(name)+'" '+(name===provider.chosen?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label><label class="py-provider-choice"><span>Estado de la compra</span><select aria-label="Estado '+esc(p.codigo)+'" data-purchase="estado" data-key="'+esc(key)+'">'+Object.entries(purchaseStates).map(([value,label])=>'<option value="'+value+'" '+((actual.estado||'pendiente')===value?'selected':'')+'>'+label+'</option>').join('')+'</select></label></td><td data-label="Solicitado"><input aria-label="Cantidad solicitada '+esc(p.codigo)+'" type="number" min="1" max="9999" step="1" data-requested="'+esc(key)+'" value="'+qty+'"></td><td data-label="Venta acordada por unidad · USD"><input aria-label="Precio de venta acordado '+esc(p.codigo)+'" data-purchase="precioVentaUnitarioUSD" data-key="'+esc(key)+'" type="number" min="0" max="1000000000" step="1" value="'+esc(actual.precioVentaUnitarioUSD==null?'':Math.round(actual.precioVentaUnitarioUSD))+'" placeholder="Falta precio histórico"></td><td data-label="Cantidad comprada"><input aria-label="Cantidad comprada '+esc(p.codigo)+'" data-purchase="cantidad" data-key="'+esc(key)+'" type="number" min="0" max="9999" step="1" value="'+esc(actual.cantidad??qty)+'" placeholder="Pendiente"></td><td data-label="Precio pagado por unidad"><input aria-label="Precio real '+esc(p.codigo)+'" data-purchase="precioUnitario" data-key="'+esc(key)+'" type="number" min="0" max="1000000000" step="'+((actual.moneda||'USD')==='USD'?'1':'0.01')+'" value="'+esc(actual.precioUnitario==null?'':(actual.moneda||'USD')==='USD'?Math.round(actual.precioUnitario):actual.precioUnitario)+'" placeholder="Pendiente"></td><td data-label="Envío por unidad · USD"><input aria-label="Costo de envío '+esc(p.codigo)+'" data-purchase="costoEnvioUnitarioUSD" data-key="'+esc(key)+'" type="number" min="0" max="1000000000" step="1" value="'+esc(Math.round(actual.costoEnvioUnitarioUSD??0))+'"></td><td data-label="Moneda"><select aria-label="Moneda '+esc(p.codigo)+'" data-purchase="moneda" data-key="'+esc(key)+'">'+['USD','ARS','PYG'].map(c=>'<option '+((actual.moneda||'USD')===c?'selected':'')+'>'+c+'</option>').join('')+'</select></td></tr>';
    }).join('')+'</tbody></table></div>' : '<p class="py-note">Tu lista está vacía. Agregá productos desde Ofertas.</p>';
    refreshPurchaseRows();renderPurchaseProgress();
    const missingItems=Object.entries(selected).filter(([key])=>!eligible(products[key]));
    if(missingItems.length)panel.querySelector('[data-cart-items]').insertAdjacentHTML('beforeend',missingItems.map(([key,qty])=>'<div class="py-note py-missing-item">Producto no disponible: '+esc(products[key]?.nombre||key)+' × '+qty+' <button type="button" class="btn btn-sm py-remove-item" data-remove="'+esc(key)+'" aria-label="Eliminar producto no disponible de la lista" title="Eliminar de la lista"><i class="ti ti-trash" aria-hidden="true"></i></button></div>').join(''));
    const usd = entries.reduce((s,[key,qty]) => s+quote(products[key],purchases[key]?.proveedor).usd*qty,0);
    const ars = entries.reduce((s,[key,qty]) => s+quote(products[key],purchases[key]?.proveedor).ars*qty,0);
    const missing = entries.filter(([key]) => !quote(products[key]).usd).length;
    panel.querySelector('[data-total-products]').textContent = entries.length;
    const units = entries.reduce((s,[,q])=>s+q,0);
    panel.querySelector('[data-total-qty]').textContent = units;
    const cartEntries=Object.entries(listKey?cartDraft.productos:selected).filter(([key])=>eligible(products[key]));
    const cartUnits=cartEntries.reduce((sum,[,qty])=>sum+Number(qty),0);
    panel.querySelector('[data-cart-count]').textContent = cartUnits;
    panel.querySelector('[data-cart]').setAttribute('aria-label','Ver carrito: '+cartUnits+' unidades');
    panel.querySelector('[data-cart-iva]').hidden = !cartEntries.some(([key])=>hasVAT(products[key]));
    panel.querySelector('[data-cart-amount]').textContent = displayCurrency==='USD'?'US$ '+usdAmount(cartEntries.reduce((s,[key,qty])=>s+saleAmounts(products[key],exchangeRate()).usd*qty,0)):displayMoney(cartEntries.reduce((s,[key,qty])=>s+salePrice(products[key])*qty,0));
    panel.querySelector('[data-total-usd]').textContent = 'US$ '+usdAmount(usd);
    panel.querySelector('[data-total-ars]').textContent = '$ '+amount(ars);
    renderListProfit();
    if (!panel.querySelector('[data-list-card]').hidden) root.SisVentas?.prepareResizablePage?.(panel.querySelector('[data-cart-items]'));
  }
  function renderPurchaseProgress() {
    updateSaveButton();
    const counts={pendiente:0,pedido:0,comprado:0};
    Object.keys(selected).filter(key=>eligible(products[key])).forEach(key=>counts[purchases[key]?.estado||'pendiente']++);
    panel.querySelector('[data-progress]').textContent=counts.pendiente+' pendientes · '+counts.pedido+' pedidos · '+counts.comprado+' comprados. Guardá la lista para conservar los cambios.';
  }
  function updateSaveButton() {
    if(!panel)return;
    const canonical=(items,details,name)=>JSON.stringify({name:String(name||'').trim(),items:Object.entries(items||{}).sort(([a],[b])=>a.localeCompare(b)),details:Object.keys(items||{}).sort().map(key=>{const v=details?.[key]||{};return [key,{proveedor:v.proveedor||'',moneda:v.moneda||'USD',estado:v.estado||'pendiente',cantidad:v.cantidad??null,precioUnitario:v.precioUnitario??null,precioVentaUnitarioUSD:v.precioVentaUnitarioUSD??null,compraPersonal:v.compraPersonal===true,precioProveedorInicialUSD:v.precioProveedorInicialUSD??null,costoEnvioUnitarioUSD:v.costoEnvioUnitarioUSD??null}];})});
    const current=canonical(selected,purchases,panel.querySelector('[data-name]').value),previous=canonical(listBaseline?.productos,listBaseline?.comprasFinales,listBaseline?.nombre);
    const dirty=current!==previous;const button=panel.querySelector('[data-save]');button.disabled=busy||!dirty;button.classList.toggle('py-save-pending',dirty&&!busy);button.title=dirty?'Guardar cambios pendientes':'Sin cambios pendientes';
  }
  function renderLists() {
    updateSaveButton();
    panel.querySelector('[data-delete-list]').disabled=busy||!listKey||!lists[listKey];
    panel.querySelector('[data-lists]').innerHTML = '<option value="">Nueva lista</option>'+(panel.querySelector('[data-all-lists]')?.checked?adminListOptions:[]).map(item=>'<option value="'+esc(item.value)+'">'+esc(item.label)+'</option>').join('')+Object.entries(lists).map(([key,list])=>'<option value="'+esc(key)+'"'+(key===listKey?' selected':'')+'>'+esc(list.nombre)+'</option>').join('');
  }
  function status(text) { if(panel){panel.querySelectorAll('[data-status],[data-save-feedback]').forEach(el=>el.textContent=text);updateSaveButton();} }
  async function open(nombre, options = {}) {
    close();adminListOptions=[];editingPurchases.clear();explicitPurchaseEdits.clear();
    const internal=options.internal===true&&!!root.permisoModulo?.('distribuidora');
    const admin = internal || root.currentRole === 'admin' && root.permisoModulo?.('balancecompra');
    if ((!admin && !['compras_paraguay','distribuidora'].includes(root.currentRole)) || !root.currentUserUid) return;
    const actor = root.currentUserUid, role = root.currentRole, session = generation;
    const uid = root.currentRole==='admin' && options.ownerUid || actor;
    const current=listSession();
    const valid=()=>generation===session&&current()&&(!internal||root.permisoModulo?.('distribuidora'))&&
      (role!=='admin'||internal||root.permisoModulo?.('balancecompra'));
    if(!valid())return;
    portalActive=valid;
    const roleQuery = root.fbRef(root.fbDB, 'sv_chat_roles/'+actor);
    const identity = (await root.fbGet(roleQuery)).val();
    if (!valid()) return;
    if (!identity || identity.rol !== role || identity.activo !== true) throw new Error('No se pudo verificar el acceso a Ofertas');
    const viewHistory=[];let currentView='',returningView=false,backButton=null;
    function rememberView(next){if(next===currentView)return;if(currentView&&!returningView)viewHistory.push(currentView);currentView=next;if(backButton)backButton.hidden=!viewHistory.some(view=>view!==currentView);}
    panel = document.createElement('main'); panel.id = 'screen-paraguay';
    panel.innerHTML = `
      <style>
      #screen-paraguay [data-view-back][hidden]{display:none!important}
      #screen-paraguay .py-add-context{position:sticky;top:0;z-index:5;background:var(--bg2);padding:12px;border:1px solid var(--border);border-radius:10px;display:flex;flex-wrap:wrap;gap:10px;align-items:center}#screen-paraguay .py-add-actions{display:flex;gap:10px;align-items:center;justify-content:flex-end;flex-wrap:wrap;margin-left:auto}#screen-paraguay .py-add-actions [data-confirm-products]{background:var(--green-bg);color:var(--green);border:1px solid var(--green)}#screen-paraguay .py-add-context[hidden]{display:none}#screen-paraguay .py-edit-item{position:absolute;right:12px;top:60px;width:44px;height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;color:var(--blue);z-index:2}#screen-paraguay [data-purchase-saving]{display:block;margin-top:6px;color:var(--green);font-size:11px}#screen-paraguay .py-list-photo{width:100%;height:100%;object-fit:contain}
      #screen-paraguay [data-cart-items] table{min-width:1100px;table-layout:auto}
      #screen-paraguay [data-cart-items] th:first-child,#screen-paraguay [data-cart-items] td:first-child{width:320px!important;min-width:320px;white-space:normal!important}
      #screen-paraguay .py-list-product strong{white-space:normal;overflow-wrap:anywhere;line-height:1.4;min-width:0}
      #screen-paraguay [data-cart-items] input,#screen-paraguay [data-cart-items] select{max-width:100%;box-sizing:border-box}
      #screen-paraguay [data-cart-items] input[type=number]{width:100px}
      #screen-paraguay .py-provider-choice{display:flex;flex-direction:column;gap:5px;margin-top:10px}
      #screen-paraguay .py-provider-choice>span{font-size:10px;color:var(--text3)}
      #screen-paraguay [data-cart-items] select{padding:8px 10px;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:8px;min-height:34px}
      #screen-paraguay .py-provider-choice select{width:100%;max-width:300px}
      #screen-paraguay [data-cart-items] td{padding:14px 10px;vertical-align:middle}
      #screen-paraguay .py-provider-link{display:inline-block;margin-top:7px}
      #screen-paraguay [data-save].py-save-pending{background:var(--green-bg);color:var(--green);border-color:var(--green)}
        #screen-paraguay{display:flex;height:100dvh;overflow:hidden;flex-direction:column;background:var(--bg);color:var(--text)}
        #screen-paraguay>.app{flex:1;min-height:0;width:100%;overflow:hidden}
        #screen-paraguay .main{min-height:0;min-width:0}
        #screen-paraguay .topbar{flex-shrink:0}
        #screen-paraguay .topbar{height:auto!important;min-height:74px;display:flex!important;flex-wrap:wrap;align-items:center;gap:10px 18px;padding:14px 24px!important;background:var(--bg2);border-bottom:1px solid var(--border)}
        #screen-paraguay .topbar>div:first-child{flex:1;min-width:0}
        #screen-paraguay .topbar-center{display:none}
        #screen-paraguay .topbar-right{position:static!important;display:flex!important;align-items:center;gap:12px;margin:0!important;flex-wrap:wrap}
        #screen-paraguay .py-exchange-toolbar{flex:1 0 100%;display:flex;align-items:center;justify-content:flex-end;gap:12px;padding-top:10px;border-top:1px solid var(--border)}
        #screen-paraguay .py-exchange-toolbar select{width:120px;min-height:32px;padding:5px 10px;margin:0}
        #screen-paraguay .py-exchange-toolbar .topbar-dolar{background:transparent;border:0;padding:0;font-size:12px}
        @media(max-width:600px){#screen-paraguay .topbar{padding:12px!important;gap:12px}#screen-paraguay .topbar-right{width:100%;justify-content:space-between;gap:8px}#screen-paraguay .py-exchange-toolbar{justify-content:space-between;gap:8px}#screen-paraguay .page-title{font-size:15px}#screen-paraguay .content{padding:16px 12px}}
        #screen-paraguay .nav-item{width:100%;font-family:inherit;text-align:left;background:transparent}
        #screen-paraguay .nav-item.active{background:var(--bg3)}
        #screen-paraguay .py-list-fields{display:grid;grid-template-columns:minmax(180px,1fr) minmax(220px,2fr);gap:14px}
        #screen-paraguay .py-note{font-size:12px;color:var(--text3);line-height:1.5;margin:10px 0 0}
        #screen-paraguay .py-provider-link{display:inline-flex;align-items:center;gap:4px;color:var(--blue);font-size:11px;margin-top:5px;text-decoration:none}
        #screen-paraguay .py-provider-link:hover{text-decoration:underline}
        #screen-paraguay .m-value{font-size:20px;overflow-wrap:anywhere}
        #screen-paraguay .py-actions{display:flex;gap:8px;flex-wrap:wrap}
        #screen-paraguay .py-menu{display:none}
        #screen-paraguay .content{flex:1;min-height:0;overflow-y:auto;padding-bottom:65px;overscroll-behavior-y:contain}
        #screen-paraguay .catalogo-precio{gap:5px;align-items:baseline}
        #screen-paraguay .py-view-switch{display:flex;gap:6px}
        #screen-paraguay .py-catalog-controls{display:flex;align-items:center;gap:16px;flex-wrap:wrap}
        #screen-paraguay .py-group-label{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--text2);cursor:pointer}
        #screen-paraguay .py-brand-heading{grid-column:1/-1;display:flex;align-items:baseline;gap:10px;margin:8px 0 0;padding-bottom:10px;border-bottom:1px solid var(--border);font-size:14px;color:var(--blue)}
        #screen-paraguay .py-brand-heading small{font-size:11px;font-weight:400;color:var(--text3)}
        #screen-paraguay .py-view-switch [aria-pressed="true"]{background:var(--bg3);color:var(--blue);border-color:var(--blue)}
        #screen-paraguay [data-products-card]>.card-head{flex-wrap:wrap;gap:12px}
        #screen-paraguay .py-catalog-list{grid-template-columns:minmax(0,1fr);gap:10px}
        #screen-paraguay .py-catalog-list .catalogo-card{display:flex;align-items:stretch}
        #screen-paraguay .py-catalog-list .catalogo-card-imagen{width:120px;min-height:150px;height:auto;flex-shrink:0}
        #screen-paraguay .py-catalog-list .catalogo-card-body{flex:1;min-width:0;padding:14px 124px 14px 18px}
        #screen-paraguay .py-catalog-list .catalogo-card h3{font-size:14px;margin-top:5px}
        #screen-paraguay .py-catalog-list .catalogo-card p{min-height:0;margin:6px 0;-webkit-line-clamp:1}
        #screen-paraguay .py-catalog-list .catalogo-card-footer{min-height:0;padding:8px 0 0}
        @media(max-width:600px){#screen-paraguay .py-catalog-list .catalogo-card-imagen{width:82px;min-height:160px}#screen-paraguay .py-catalog-list .catalogo-card-body{padding:12px 12px 64px}#screen-paraguay .py-catalog-list .catalogo-card h3{font-size:12px}#screen-paraguay .py-catalog-list .catalogo-card-img{padding:6px}}
        #screen-paraguay [hidden]{display:none!important}#screen-paraguay .catalogo-restar:disabled{opacity:.35;cursor:default}
        #screen-paraguay [data-cart-items] input{width:100%;min-width:75px;max-width:160px;padding:7px;background:var(--bg3);color:var(--text);border:1px solid var(--border);border-radius:6px}
        #screen-paraguay .table-wrap{overflow:auto}
        #screen-paraguay table{min-width:680px}
        #screen-paraguay [data-status]:empty{display:none}
        #screen-paraguay [data-status]{font-size:12px;color:var(--blue);margin-top:12px}
        @media(max-width:1100px){#screen-paraguay .py-menu{display:inline-flex}}
        @media(max-width:768px){#screen-paraguay .py-menu{display:inline-flex}#screen-paraguay .py-list-fields{grid-template-columns:1fr}#screen-paraguay .topbar{grid-template-columns:minmax(0,1fr) auto}#screen-paraguay .topbar-center{display:none}#screen-paraguay .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}

        #screen-paraguay [data-item-state="comprado"]{box-shadow:inset 4px 0 var(--green)}
        #screen-paraguay [data-item-state="pedido"]{box-shadow:inset 4px 0 var(--blue)}
        /* The shopping list uses its available container, including tablet split views. */
        #screen-paraguay .content{min-width:0;width:100%;max-width:none;box-sizing:border-box}
        #screen-paraguay [data-list-card]{min-width:0;container-type:inline-size}
        #screen-paraguay [data-list-card]>.card-head{flex-wrap:wrap;gap:12px}
        #screen-paraguay .py-actions{margin-left:auto}
        #screen-paraguay .py-list-fields>*{min-width:0}
        #screen-paraguay .py-list-fields input,#screen-paraguay .py-list-fields select{width:100%;min-height:44px;box-sizing:border-box}
        #screen-paraguay [data-cart-items] table{width:100%!important;min-width:0;table-layout:fixed}
        #screen-paraguay [data-cart-items] th:first-child,#screen-paraguay [data-cart-items] td:first-child{width:30%!important;min-width:0}
        #screen-paraguay [data-cart-items] th,#screen-paraguay [data-cart-items] td{white-space:normal;overflow-wrap:anywhere}
        #screen-paraguay [data-cart-items] input[type=number],#screen-paraguay [data-cart-items] select{width:100%;max-width:none;min-width:0;min-height:44px;font-size:16px}
        #screen-paraguay [data-list-card] .btn,#screen-paraguay .py-add-context .btn{min-height:44px}
        #screen-paraguay .py-add-context{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px;margin-bottom:12px;border:1px solid var(--green);border-radius:10px}
        #screen-paraguay .metrics{grid-template-columns:repeat(4,minmax(0,1fr));min-width:0}
        #screen-paraguay [data-cart-items] tbody tr,#screen-paraguay .py-missing-item{position:relative}
        #screen-paraguay [data-cart-items] .py-remove-item{position:absolute;top:12px;right:12px;width:44px;height:44px;min-height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center;color:var(--red);z-index:2}
        #screen-paraguay .py-remove-item i{font-size:18px;line-height:1;flex:none}
        #screen-paraguay .py-missing-item{padding:18px 64px 18px 14px}
        #screen-paraguay [data-cart-items] tbody td:last-child{padding-right:66px}

#screen-paraguay [data-cart-items] table,#screen-paraguay [data-cart-items] tbody{display:block}
#screen-paraguay [data-cart-items] thead{display:none}
#screen-paraguay [data-cart-items] tr[hidden]{display:none!important}
#screen-paraguay [data-cart-items] tr{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));grid-template-areas:"identity identity identity identity identity identity" "requested bought sale sale currency currency" "cost cost cost shipping shipping shipping" "profit profit profit profit profit profit";gap:18px 16px;padding:20px;margin:16px 0;border:1px solid var(--border);border-radius:14px;background:var(--bg)}
#screen-paraguay [data-cart-items] td{display:block;padding:0;border:0;min-width:0}
#screen-paraguay [data-cart-items] td:first-child{grid-area:identity;width:auto!important;padding:0 58px 16px 0;border-bottom:1px solid var(--border)}
#screen-paraguay [data-cart-items] td[data-label="Solicitado"]{grid-area:requested}
#screen-paraguay [data-cart-items] td[data-label="Cantidad comprada"]{grid-area:bought}
#screen-paraguay [data-cart-items] td[data-label="Venta acordada por unidad · USD"]{grid-area:sale}
#screen-paraguay [data-cart-items] td[data-label="Precio pagado por unidad"]{grid-area:cost}
#screen-paraguay [data-cart-items] td[data-label="Moneda"]{grid-area:currency}
#screen-paraguay [data-cart-items] td[data-label="Envío por unidad · USD"]{grid-area:shipping}
#screen-paraguay [data-cart-items] td.py-item-profit{grid-area:profit;position:relative;padding:8px 150px 8px 12px;background:var(--bg2);border:1px solid var(--border);border-radius:10px;text-align:left}
#screen-paraguay [data-cart-items] [data-purchase-saving]{margin:0!important;font-size:15px;line-height:1.35}
#screen-paraguay [data-cart-items] td.py-item-reference{grid-area:reference;border-top:1px solid var(--border);padding-top:12px;color:var(--text3);font-size:12px}
#screen-paraguay [data-cart-items] td.py-item-profit>.py-note{font-size:14px}
#screen-paraguay .py-item-profit [data-personal-purchase]{position:absolute;right:12px;top:50%;transform:translateY(-50%)}
@container(max-width:400px){#screen-paraguay [data-cart-items] td.py-item-profit{padding-right:12px}#screen-paraguay .py-item-profit [data-personal-purchase]{position:static;transform:none;margin-top:6px}}
#screen-paraguay [data-cart-items] td.py-item-reference:before,#screen-paraguay [data-cart-items] td.py-item-profit:before{display:none!important}
#screen-paraguay .py-item-reference summary{cursor:pointer;font-weight:600}
#screen-paraguay .py-reference-values{padding-top:10px;line-height:1.7}
#screen-paraguay [data-cart-items] td[data-label]:before{content:attr(data-label);display:block;min-height:18px;margin-bottom:8px;font-size:12px;color:var(--text3)}
#screen-paraguay [data-cart-items] td[data-label] input,#screen-paraguay [data-cart-items] td[data-label] select{height:44px;box-sizing:border-box}
#screen-paraguay [data-cart-items] tbody td:last-child{padding-right:14px}
#screen-paraguay .py-provider-choice select{max-width:none}
@container(max-width:540px){#screen-paraguay [data-cart-items] tr{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-areas:"identity identity" "requested bought" "sale currency" "cost shipping" "profit profit";padding:14px;gap:14px}#screen-paraguay .py-list-fields{grid-template-columns:minmax(0,1fr)}}
        @media(max-width:1100px){#screen-paraguay .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}}
#screen-paraguay [data-cart-items].py-items-compact tr{grid-template-areas:"identity identity identity identity identity identity";padding:12px;margin:8px 0;gap:0}
#screen-paraguay [data-cart-items].py-items-compact tr>td:not(:first-child){display:none}
#screen-paraguay [data-cart-items].py-items-compact tr>td:first-child{padding:0 58px 0 0;border-bottom:0}
#screen-paraguay [data-cart-items].py-items-compact tr>td:first-child> :not(.py-list-product):not(.py-remove-item):not(.py-edit-item){display:none}
#screen-paraguay [data-cart-items].py-items-compact .py-list-product>span{width:32px!important;height:32px!important;flex-basis:32px!important}
#screen-paraguay [data-cart-items].py-items-compact .py-edit-item{top:8px;right:54px}
#screen-paraguay [data-cart-items].py-items-compact .py-remove-item{top:8px}
@container(max-width:540px){#screen-paraguay [data-cart-items].py-items-compact tr{grid-template-columns:repeat(2,minmax(0,1fr));grid-template-areas:"identity identity"}}
      </style>
      <div class="app">
        <aside class="sidebar" aria-label="Navegación de Ofertas">
          <div class="s-logo"><div class="s-brand">SisVentas</div><div class="s-sub">powered by Nixa</div></div>
          <nav class="s-nav"><div class="s-section">Compras</div><button class="nav-item active" data-nav="products"><i class="ti ti-package" aria-hidden="true"></i> Ofertas</button><button class="nav-item" data-nav="lists"><i class="ti ti-list-check" aria-hidden="true"></i> Mis listas de compra</button><button class="nav-item" data-nav="requests"><i class="ti ti-inbox" aria-hidden="true"></i> Solicitudes de compra</button></nav>
          <div class="s-foot"><div class="s-user"><div class="s-avatar admin">${esc(nombre.slice(0,2).toUpperCase())}</div><div style="min-width:0"><div class="s-uname">${esc(nombre)}</div><div class="s-urole">${role === 'distribuidora' ? 'Distribuidora' : 'Ofertas'}</div></div></div><button class="btn btn-sm" data-logout style="width:100%;justify-content:center;margin-top:8px"><i class="ti ti-logout" aria-hidden="true"></i> Cerrar sesión</button></div>
        </aside>
        <div class="main">
          <header class="topbar"><div style="display:flex;align-items:center;gap:10px"><button class="btn btn-icon py-menu" data-menu aria-label="Abrir menú" aria-expanded="false"><i class="ti ti-menu-2" aria-hidden="true"></i></button><span class="page-title">Ofertas</span></div><div class="topbar-center"><span class="topbar-date">${esc(new Date().toLocaleDateString('es-AR',{weekday:'short',day:'numeric',month:'short',year:'numeric'}))}</span></div><div class="topbar-right"><a class="btn btn-sm" data-public-catalog href="./catalogo.html" target="_blank" rel="noopener noreferrer" style="background:var(--green);color:var(--bg);border-color:var(--green);font-weight:700"><i class="ti ti-external-link" aria-hidden="true"></i> Catálogo público</a><span class="catalogo-carrito-indicador"><i class="ti ti-shopping-cart" aria-hidden="true"></i> <button type="button" class="catalogo-carrito-contador" style="border:0;cursor:pointer;color:var(--bg);font:inherit;font-weight:700" data-cart aria-label="Ver carrito"><span data-cart-count aria-live="polite">0</span></button><span class="catalogo-carrito-importe"><span data-cart-amount></span> <small data-cart-iva hidden>con IVA</small></span></span><button class="icon-btn" data-appearance aria-label="Aspecto visual" title="Aspecto visual"><i class="ti ti-settings" aria-hidden="true"></i></button></div><div class="py-exchange-toolbar" data-exchange-toolbar aria-label="Moneda y cotización"></div></header>
          <div class="content">
            <div class="metrics" aria-label="Resumen de la lista">
              <div class="metric"><div class="m-label">Productos seleccionados</div><div class="m-value" data-total-products>0</div><div class="m-sub">en tu lista de compra</div></div>
              <div class="metric"><div class="m-label">Unidades a comprar</div><div class="m-value" data-total-qty>0</div><div class="m-sub">cantidad total</div></div>
              <div class="metric"><div class="m-label">Precio página USD</div><div class="m-value" data-total-usd style="color:var(--blue)">US$ 0,00</div><div class="m-sub">total de productos</div></div>
              <div class="metric"><div class="m-label">Costo total ARS</div><div class="m-value" data-total-ars style="color:var(--amber)">$ 0,00</div><div class="m-sub">incluye envío registrado</div></div>
            </div>
            <section class="card" data-list-card aria-label="Lista de compra">
              <div class="card-head"><span class="card-title">Lista de compra</span><div class="py-actions"><button class="btn btn-sm" data-add-products>＋ Agregar productos</button><button class="btn btn-sm" data-delete-list disabled style="color:var(--red,#ef8585)"><i class="ti ti-trash" aria-hidden="true"></i> Eliminar lista</button><button class="btn btn-sm btn-primary" data-save><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar lista</button></div></div>
              <div data-order-tools style="padding:12px 0"></div>
              <div data-status role="status" aria-live="polite" style="min-height:20px;margin:6px 0 10px;font-size:12px;line-height:20px;overflow-wrap:anywhere"></div><div class="py-list-fields"><div class="fg"><label for="py-mis-listas">Mis listas</label><select id="py-mis-listas" data-lists><option value="">Nueva lista</option></select></div><div class="fg"><label for="py-lista-nombre">Nombre de la lista</label><input id="py-lista-nombre" data-name maxlength="120" placeholder="Ej. Próximo viaje"></div></div>
              <p class="py-note" data-list-dates></p><p class="py-note" data-progress role="status"></p><div style="display:flex;align-items:center;gap:12px;margin:8px 0"><input class="search-input" data-list-search aria-label="Buscar producto en la lista" placeholder="Buscar producto en la lista…" style="flex:1;min-width:0"><button type="button" class="btn btn-sm" data-collapse-items aria-expanded="false">Expandir todo</button></div><div data-cart-items class="py-items-compact" aria-label="Productos del carrito"></div><p class="py-note" data-summary></p>
            </section>
            <section class="card" data-products-card aria-label="Catálogo de Productos">
              <div class="card-head"><span class="card-title">Catálogo de Productos</span><div class="py-catalog-controls"><button type="button" class="btn btn-sm" data-pdf-catalog><i class="ti ti-file-type-pdf" aria-hidden="true"></i> Exportar PDF</button><label class="py-group-label"><input type="checkbox" data-group-brand> Agrupar por marca</label><div class="py-view-switch" role="group" aria-label="Vista del catálogo"><button type="button" class="btn btn-sm" data-layout="grid" aria-pressed="true"><i class="ti ti-layout-grid" aria-hidden="true"></i> Cuadrícula</button><button type="button" class="btn btn-sm" data-layout="list" aria-pressed="false"><i class="ti ti-list" aria-hidden="true"></i> Lista</button></div></div></div>
              <div class="py-add-context" data-add-context hidden><strong data-add-title></strong><div class="py-add-actions"><button class="btn" data-return-list>Revisar lista</button><button class="btn btn-primary" data-confirm-products>Confirmar productos en la lista</button></div></div><input class="search-input" data-search aria-label="Buscar producto" placeholder="Buscar por nombre, código o marca…" style="width:100%">
              <p class="py-note" data-count style="margin-bottom:16px"></p>
              <div class="catalogo-grid" data-products></div>
              <p class="py-note">Los precios corresponden a la última información registrada.</p>
            </section>
          </div>
        </div>
      </div>`;
    document.body.appendChild(panel);
    renderExchangeReference();
    if(role==='distribuidora'||role==='admin'){
      if(!root.SVDistribuidora)await root.SVSessionAssets.load('distribuidora');
      if(!valid())return;
      const create=document.createElement('button');create.className='btn btn-primary';create.textContent='Nuevo producto';create.onclick=()=>root.SVDistribuidora.edit(null,null);panel.querySelector('[data-products-card] .card-head').appendChild(create);
      const refreshPermissions=()=>{create.hidden=!root.SVDistribuidora.allowed('crear');if(detailModal)detailModal.remove();};refreshPermissions();document.addEventListener('sisventas:distribuidora-permissions',refreshPermissions);stops.push(()=>document.removeEventListener('sisventas:distribuidora-permissions',refreshPermissions));
    }
    panel.querySelector('[data-pdf-catalog]').onclick=()=>exportPDF(false);
    if(root.SVPurchaseOrderExport)orderTools=root.SVPurchaseOrderExport.mount(panel.querySelector('[data-order-tools]'),{isCurrent:()=>valid()&&!busy,getOrder:()=>orderForExport(selected,products,purchases,panel.querySelector('[data-name]').value.trim()||'Pedido de compra')});
    const groupBrand = panel.querySelector('[data-group-brand]');
    try {groupBrand.checked=root.localStorage.getItem('sv_ofertas_group_brand')==='true';} catch (_) {}
    groupBrand.onchange=()=>{try {root.localStorage.setItem('sv_ofertas_group_brand',String(groupBrand.checked));} catch (_) {} renderProducts();};
    const setLayout = layout => {
      panel.querySelector('[data-products]').classList.toggle('py-catalog-list',layout==='list');
      panel.querySelectorAll('[data-layout]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.layout===layout)));
    };
    try {setLayout(root.localStorage.getItem('sv_ofertas_layout')==='list'?'list':'grid');} catch (_) {setLayout('grid');}
    panel.querySelectorAll('[data-layout]').forEach(button=>button.onclick=()=>{
      setLayout(button.dataset.layout);
      try {root.localStorage.setItem('sv_ofertas_layout',button.dataset.layout);} catch (_) {}
    });
    if (admin) {
      panel.style.cssText = 'position:fixed;inset:0;z-index:10000';
      panel.querySelector('.s-urole').textContent = internal?'Distribuidora':'Administrador · Ofertas';
      panel.querySelector('[data-logout]').textContent = ['compras_paraguay','distribuidora'].includes(role)?'Cerrar sesión':internal?'Volver a SisVentas':'Volver a Compras de exterior';
      const back = document.createElement('button');
      backButton=back;back.hidden=true;back.dataset.viewBack="";
      back.className = 'btn btn-sm';back.textContent = '← Volver';back.setAttribute('aria-label','Volver a la vista anterior');
      back.onclick = () => {
        if(busy)return;
        if(currentView==='documents'&&!root.SVDistributorDocuments.canLeave())return;
        const previous=viewHistory.pop();
        if(!previous)return;
        returningView=true;
        try{if(previous==='documents')panel.querySelector('[data-nav="documents"]').click();else if(previous==='promotions')panel.querySelector('[data-nav="promotions"]').click();else if(previous==='requests')showRequests();else if(previous==='balance')showBalance();else if(previous==='salesbalance')showSalesBalance();else showView(previous==='lists');}
        finally{returningView=false;back.hidden=!viewHistory.some(view=>view!==currentView);}
      };
      panel.querySelector('.topbar > div').appendChild(back);
      panel.querySelector('.page-title').textContent = 'Ofertas · ' + (options.ownerName || 'Mis listas');
      const ownerNote = document.createElement('p');
      ownerNote.className = 'py-note';
      ownerNote.textContent = 'Listas de: ' + (options.ownerName || nombre) + '. Los cambios se guardan para este usuario.';
      panel.querySelector('[data-list-card]').prepend(ownerNote);
    }
    const promotionsView=document.createElement('section');promotionsView.hidden=true;panel.querySelector('.content').append(promotionsView);
    if(role==='admin'){const nav=document.createElement('button');nav.className='nav-item';nav.dataset.nav='promotions';nav.innerHTML='<i class="ti ti-settings" aria-hidden="true"></i> Configuración';const dock=document.createElement('div');dock.style.cssText='flex-shrink:0;padding:8px 12px';dock.appendChild(nav);panel.querySelector('.s-foot').before(dock);}
    stops.push(()=>root.SVCatalogPromotionsConfig?.reset());
    const requestsView=document.createElement('section');requestsView.hidden=true;requestsView.setAttribute('aria-label','Solicitudes de compra');panel.querySelector('.content').appendChild(requestsView);
    const requestsButton=panel.querySelector('[data-nav="requests"]');requestsButton.hidden=!admin&&role!=='distribuidora';
    const balanceView=document.createElement('section');balanceView.hidden=true;balanceView.setAttribute('aria-label','Balance de productos');panel.querySelector('.content').appendChild(balanceView);
    if(admin){const nav=document.createElement('button');nav.className='nav-item';nav.dataset.nav='balance';nav.innerHTML='<i class="ti ti-chart-bar" aria-hidden="true"></i> Balance de productos';requestsButton.after(nav);}
    function renderBalance(){
      if(balanceView.hidden)return;
      const search=balanceView.querySelector('[data-balance-search]')?.value||'';
      const rows=Object.entries(products).filter(([,p])=>eligible(p)).map(([key,p])=>{const favorite=(p.proveedores||[]).find(r=>root.proveedorProductoEsFavorito?.(r,p));const cost=Number(root.precioGremioARSDesdeProducto?.(p))||0,sale=salePrice(p),shipping=Number(favorite?.costoEnvioArs)||0;return {key,p,cost,sale,shipping,profit:sale-cost};}).sort((a,b)=>b.profit-a.profit);
      if(!balanceView.querySelector('[data-balance-search]'))balanceView.innerHTML='<style>.py-balance-table{width:100%;border-collapse:collapse}.py-balance-table td,.py-balance-table th{padding:14px 12px;border-bottom:1px solid var(--border);text-align:left}.py-balance-table th{font-size:11px;color:var(--text3);font-weight:500}.py-balance-table td:not(:first-child){white-space:nowrap}.py-balance-table td:first-child{min-width:240px}</style><div class="card"><div class="card-head"><h3 class="card-title">Balance de productos</h3><span data-balance-count class="badge b-green"></span></div><p class="py-note">Ganancia estimada por unidad: venta al público menos costo del proveedor favorito y envío registrado.</p><div style="display:flex;align-items:center;gap:12px;margin:18px 0;flex-wrap:wrap"><input data-balance-search data-sv-own-counter="1" class="search-input" placeholder="Buscar producto…" aria-label="Buscar en balance de productos" style="flex:1;min-width:200px"><span data-balance-visible style="font-size:12px;color:var(--text3);white-space:nowrap" aria-live="polite"></span></div><div data-balance-filters style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px"><label style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text3)">Ordenar<select data-balance-order aria-label="Ordenar balance" class="search-input" style="min-width:170px"><option value="profit-desc">Mayor ganancia</option><option value="profit-asc">Menor ganancia</option><option value="margin-desc">Mayor margen %</option><option value="sale-desc">Mayor precio público</option><option value="name">Nombre A–Z</option></select></label><label style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text3)">Envío<select data-balance-shipping aria-label="Envío balance" class="search-input" style="min-width:170px"><option value="all">Todos</option><option value="missing">Sin envío</option><option value="loaded">Con envío</option></select></label><label style="display:flex;flex-direction:column;gap:6px;font-size:12px;color:var(--text3)">Revisión<select data-balance-review aria-label="Revisión balance" class="search-input" style="min-width:170px"><option value="all">Todos</option><option value="vat">IVA no exento</option><option value="markup">Sin valor agregado</option><option value="loss">Ganancia cero o negativa</option><option value="cost">Sin costo</option></select></label></div><div class="sv-search-filter-notice" data-balance-notice role="status" hidden><span data-balance-notice-text></span><button class="btn btn-sm" data-balance-clear>Quitar filtros</button></div><p data-balance-audit class="py-note"></p><div class="table-wrap" style="overflow:auto"><table id="py-balance-table" class="py-balance-table"><thead><tr><th>Producto</th><th>Costo + envío</th><th>Venta pública</th><th>Ganancia / unidad</th><th>Margen</th></tr></thead><tbody data-balance-rows></tbody></table></div></div>';
      balanceView.querySelector('[data-balance-count]').textContent=rows.length+' productos';
      balanceView.querySelector('[data-balance-audit]').textContent=rows.filter(r=>r.shipping<=0).length+' sin envío registrado · '+rows.filter(r=>Number(r.p.iva)!==0).length+' sin IVA exento · '+rows.filter(r=>!(Number(r.p.margenDeseado)>0)).length+' sin valor agregado positivo';
      balanceView.querySelector('[data-balance-rows]').innerHTML=filterBalanceRows(rows,{search,order:balanceView.querySelector('[data-balance-order]').value,shipping:balanceView.querySelector('[data-balance-shipping]').value,review:balanceView.querySelector('[data-balance-review]').value}).map(r=>'<tr><td><button class="py-balance-product" type="button" data-balance-product="'+esc(r.key)+'" style="font:inherit;font-weight:700;color:var(--blue);border:0;background:transparent;text-align:left;padding:0;cursor:pointer;white-space:normal;overflow-wrap:anywhere;max-width:100%">'+esc(r.p.nombre)+'</button><small style="display:block;color:var(--text3);margin-top:6px">'+esc(r.p.codigo)+(r.shipping<=0?' · Envío pendiente':'')+'</small></td><td>'+displayMoney(r.cost)+'</td><td>'+displayMoney(r.sale)+'</td><td style="color:var(--'+(r.profit>=0?'green':'red')+');font-weight:700">'+(r.cost>0?displayMoney(r.profit):'Falta costo')+'</td><td>'+(r.sale>0&&r.cost>0?amount(r.profit/r.sale*100)+'%':'—')+'</td></tr>').join('');
      balanceView.querySelector('[data-balance-search]').oninput=renderBalance;
      balanceView.querySelectorAll('[data-balance-filters] select').forEach(select=>select.onchange=renderBalance);
      balanceView.querySelector('[data-balance-clear]').onclick=()=>{balanceView.querySelector('[data-balance-search]').value='';balanceView.querySelector('[data-balance-order]').value='profit-desc';balanceView.querySelector('[data-balance-shipping]').value='all';balanceView.querySelector('[data-balance-review]').value='all';renderBalance();};
      const applied=[];
      if(search.trim())applied.push('«'+search.trim()+'»');
      for(const kind of ['shipping','review']){const select=balanceView.querySelector('[data-balance-'+kind+']');if(select.value!=='all')applied.push(select.options[select.selectedIndex].textContent);}
      const order=balanceView.querySelector('[data-balance-order]');if(order.value!=='profit-desc')applied.push('Orden: '+order.options[order.selectedIndex].textContent);
      balanceView.querySelector('[data-balance-notice]').hidden=!applied.length;
      balanceView.querySelector('[data-balance-notice-text]').textContent='Filtro aplicado: '+applied.join(' · ')+'. Puede haber registros ocultos.';
      balanceView.querySelector('[data-balance-visible]').textContent=balanceView.querySelectorAll('[data-balance-rows] tr').length+' '+(balanceView.querySelectorAll('[data-balance-rows] tr').length===1?'resultado':'resultados');
      root.SisVentas?.prepareResizablePage?.(balanceView);
      balanceView.querySelectorAll('[data-balance-product]').forEach(button=>button.onclick=()=>openProductSheet(button.dataset.balanceProduct));
    }
    balanceRefresh=renderBalance;
    function showBalance(){if(!admin)return;hideSalesBalance();rememberView('balance');promotionsView.hidden=true;root.SVCatalogPromotionsConfig?.reset();requestsView.hidden=true;root.SVCatalogRequests?.reset();panel.querySelector('[data-products-card]').hidden=true;panel.querySelector('[data-list-card]').hidden=true;panel.querySelector('.metrics').hidden=true;balanceView.hidden=false;panel.querySelector('.page-title').textContent='Balance de productos';panel.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav==='balance'));panel.querySelector('.sidebar').classList.remove('open');panel.querySelector('[data-menu]').setAttribute('aria-expanded','false');renderBalance();panel.querySelector('.content').scrollTop=0;}
    const salesBalanceView=document.createElement('section');salesBalanceView.hidden=true;panel.querySelector('.content').appendChild(salesBalanceView);
    if(admin){const nav=document.createElement('button');nav.className='nav-item';nav.dataset.nav='salesbalance';nav.innerHTML='<i class="ti ti-chart-line" aria-hidden="true"></i> Balance de ventas';panel.querySelector('[data-nav="balance"]').after(nav);}
    function showSalesBalance(){if(!admin)return;rememberView('salesbalance');balanceView.hidden=true;promotionsView.hidden=true;root.SVCatalogPromotionsConfig?.reset();requestsView.hidden=true;root.SVCatalogRequests?.reset();panel.querySelector('[data-products-card]').hidden=true;panel.querySelector('[data-list-card]').hidden=true;panel.querySelector('.metrics').hidden=true;salesBalanceView.hidden=false;panel.querySelector('.page-title').textContent='Balance de ventas';panel.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav==='salesbalance'));panel.querySelector('.sidebar').classList.remove('open');root.SVSalesBalance.mount(salesBalanceView,r=>open(nombre,{internal:true,ownerUid:r.uid,ownerName:r.name,listKey:r.key,fromSalesBalance:true}));}
    stops.push(()=>root.SVSalesBalance?.reset());
    const documentsView=document.createElement('section');documentsView.hidden=true;panel.querySelector('.content').appendChild(documentsView);
    if(root.SVDistributorDocuments?.allowed()){const nav=document.createElement('button');nav.className='nav-item';nav.dataset.nav='documents';nav.innerHTML='<i class="ti ti-file-invoice" aria-hidden="true"></i> Comprobantes';panel.querySelector('.s-nav').appendChild(nav);}
    stops.push(()=>root.SVDistributorDocuments?.reset());
    function hideSalesBalance(){salesBalanceView.hidden=true;root.SVSalesBalance?.reset();documentsView.hidden=true;root.SVDistributorDocuments?.reset();}
    function showRequests(){hideSalesBalance();balanceView.hidden=true;
      rememberView('requests');
      promotionsView.hidden=true;root.SVCatalogPromotionsConfig?.reset();
      panel.querySelector('[data-products-card]').hidden=true;panel.querySelector('[data-list-card]').hidden=true;panel.querySelector('.metrics').hidden=true;requestsView.hidden=false;
      panel.querySelector('.page-title').textContent='Solicitudes de compra';
      panel.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav==='requests'));
      panel.querySelector('.sidebar').classList.remove('open');panel.querySelector('[data-menu]').setAttribute('aria-expanded','false');
      if(admin||root.SVDistribuidora?.allowed('solicitudes')){requestsView.replaceChildren();root.SVCatalogRequests?.reset();root.SVCatalogRequests?.mount(requestsView);}
      else {requestsView.textContent='Solicitudes de compra: Administración debe habilitar el permiso para consultar los datos de contacto y atender las solicitudes del catálogo público.';}
      panel.querySelector('.content').scrollTop=0;
    }
    const refreshRequests=()=>{if(!requestsView.hidden)showRequests();};document.addEventListener('sisventas:distribuidora-permissions',refreshRequests);stops.push(()=>{document.removeEventListener('sisventas:distribuidora-permissions',refreshRequests);root.SVCatalogRequests?.reset();});
    function collapseListItems(){panel.querySelector('[data-cart-items]').classList.add('py-items-compact');const button=panel.querySelector('[data-collapse-items]');button.textContent='Expandir todo';button.setAttribute('aria-expanded','false');}
    function showView(listsView) {
      if(listsView)collapseListItems();
      hideSalesBalance();
      balanceView.hidden=true;
      rememberView(listsView?'lists':'products');
      promotionsView.hidden=true;root.SVCatalogPromotionsConfig?.reset();
      requestsView.hidden=true;root.SVCatalogRequests?.reset();
      panel.querySelector('[data-products-card]').hidden=listsView;
      panel.querySelector('[data-list-card]').hidden=!listsView;
      panel.querySelector('.metrics').hidden=!listsView;
      panel.querySelector('.page-title').textContent=listsView?'Mis listas de compra':'Ofertas';
      panel.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b.dataset.nav===(listsView?'lists':'products')));
      panel.querySelector('.sidebar').classList.remove('open');
      panel.querySelector('[data-menu]').setAttribute('aria-expanded','false');
      panel.querySelector('.content').scrollTop=0;
      // El portal no navega con showPage: al quitar hidden hay que reactivar
      // las tablas que se prepararon mientras el catálogo estaba visible.
      if (listsView) root.SisVentas?.prepareResizablePage?.(panel.querySelector('[data-cart-items]'));
    }
    showView(!!options.listKey);
    if(role==='admin'){
      const allListsLabel=document.createElement('label');allListsLabel.style.cssText='display:inline-flex;align-items:center;gap:6px;margin-bottom:8px;font-size:12px;cursor:pointer';allListsLabel.innerHTML='<input type="checkbox" data-all-lists> Ver todas';panel.querySelector('.py-list-fields').before(allListsLabel);const allListsToggle=allListsLabel.querySelector('input');allListsToggle.checked=!!options.viewAllLists;allListsToggle.onchange=()=>{if(!allListsToggle.checked&&uid!==actor){if(panel.querySelector('[data-save]').classList.contains('py-save-pending')&&!root.confirm('Hay cambios sin guardar. ¿Volver a tus listas y descartarlos?')){allListsToggle.checked=true;return;}open(nombre,{...options,ownerUid:actor,ownerName:nombre,listKey:'',showLists:true,viewAllLists:false});return;}renderLists();};
      root.SVUserDirectory.read().then(async snap=>{
        if(!valid()||!panel)return;
        const owners=new Map();Object.values(snap.val()||{}).forEach(user=>{if(user.uid&&user.uid!==uid)owners.set(user.uid,user);});if(uid!==actor)owners.set(actor,{nombre:nombre||root.currentUser});
        const groups=await Promise.all([...owners].map(async([owner,user])=>{const snapshot=await root.fbGet(root.fbRef(root.fbDB,'sv_listas_paraguay/'+owner));return Object.entries(snapshot.val()||{}).map(([key,list])=>({value:'owner:'+owner+':'+key,uid:owner,key,name:user.nombre||user.usuario||'Usuario',label:list.nombre+' ('+(user.nombre||user.usuario||'Usuario')+')'}));}));
        if(!valid()||!panel)return;adminListOptions=groups.flat().sort((a,b)=>a.label.localeCompare(b.label,'es'));renderLists();
      }).catch(()=>{if(valid())status('No se pudieron cargar las listas de otros usuarios.');});
    }
    if(options.showLists)showView(true);
    if(options.fromSalesBalance){viewHistory.push('salesbalance');if(backButton)backButton.hidden=false;}
    const preferences = document.createElement('div');
    preferences.hidden = true;
    preferences.setAttribute('role','dialog'); preferences.setAttribute('aria-label','Configuración de cuenta');
    preferences.style.cssText = 'position:fixed;right:12px;top:60px;z-index:999999;width:min(280px,calc(100vw - 24px));padding:18px;border:1px solid var(--border);border-radius:14px;background:var(--bg2);box-shadow:0 8px 24px #0003';
    preferences.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><strong>Configuración</strong><button class="btn btn-sm" data-close-appearance aria-label="Cerrar apariencia">×</button></div><label style="display:flex;align-items:center;justify-content:space-between;margin-top:18px">Modo oscuro<input type="checkbox" data-dark></label>';
    const logoutRight=document.createElement('button');logoutRight.type='button';logoutRight.className='btn';logoutRight.dataset.logoutRight='';logoutRight.textContent='Cerrar sesión';logoutRight.style.cssText='width:100%;justify-content:center;min-height:44px;margin-top:20px';logoutRight.onclick=()=>root.doLogout();preferences.appendChild(logoutRight);
    preferences.style.maxHeight='calc(100dvh - 84px)';preferences.style.overflowY='auto';
    panel.appendChild(preferences);
    const publicCatalogLink = panel.querySelector('[data-public-catalog]');
    const preparePublicCatalog = () => { publicCatalogLink.href = root.SVPublicCatalogEntry?.createHref() || './catalogo.html'; };
    publicCatalogLink.addEventListener('click', preparePublicCatalog);
    publicCatalogLink.addEventListener('auxclick', e => { if (e.button === 1) preparePublicCatalog(); });
    panel.querySelector('[data-appearance]').onclick = () => {preferences.hidden = !preferences.hidden;preferences.querySelector('[data-dark]').checked=document.body.classList.contains('dark-mode');};
    preferences.querySelector('[data-close-appearance]').onclick = () => {preferences.hidden=true;panel.querySelector('[data-appearance]').focus();};
    preferences.onkeydown = e => {if(e.key==='Escape'){preferences.hidden=true;panel.querySelector('[data-appearance]').focus();}};
    preferences.querySelector('[data-dark]').onchange = e => root.toggleDarkMode(e.target.checked);

    panel.querySelector('[data-menu]').onclick = () => {
      const expanded = panel.querySelector('.sidebar').classList.toggle('open');
      panel.querySelector('[data-menu]').setAttribute('aria-expanded', String(expanded));
    };
    function rememberCart() {
      if(!listKey)cartDraft={productos:{...selected},comprasFinales:structuredClone(purchases),nombre:panel.querySelector('[data-name]').value};
    }
    function openCart() {
      if(busy)return;
      if(listKey){listKey='';listBaseline=null;selected={...cartDraft.productos};purchases=structuredClone(cartDraft.comprasFinales);panel.querySelector('[data-name]').value=cartDraft.nombre;}
      panel.querySelector('[data-add-context]').hidden=true;renderLists();renderProducts();
    }
    let verifyingListProduct=false;
    openListProductPicker=async function(opener,requestedKey,quantity,afterAdd){
      if(!valid()||busy||verifyingListProduct)return;
      if(!root.verificarSeleccionProductoClasico){root.notify?.('No se pudo abrir el buscador de productos.');return;}
      const rows=selected,details=purchases,documentId=listKey||'new';
      const current=()=>valid()&&!busy&&selected===rows&&purchases===details&&(listKey||'new')===documentId;
      const product=products[requestedKey];if(!eligible(product))return;
      const agreed=saleAmounts(product,exchangeRate()).usd;
      verifyingListProduct=true;
      try{await root.verificarSeleccionProductoClasico({consumer:'distribuidora-lista',
        candidate:{productKey:requestedKey,code:String(product.codigo||requestedKey),name:String(product.nombre||'Producto'),unit:'Unidad',indicativeQuote:Number.isFinite(agreed)&&agreed>0?{amount:agreed,currency:'USD',basis:'unit-sale'}:null},
        captureContext:()=>({allowed:current(),epoch:root._svOperacionesSesionEpoch||0,viewEpoch:session,uid:actor,role}),
        getContext:()=>({documentId,currency:'USD'}),
        onAdd:(_item,line)=>{
          if(!current()||!line||!eligible(products[line.productKey])||(requestedKey&&line.productKey!==requestedKey))throw Error('El producto o la lista cambió.');
          const key=line.productKey,reference=line.providerReference;
          if(!rows[key]){
            details[key]={precioVentaUnitarioUSD:line.agreedPublicPrice.amount};
            if(reference){
              Object.assign(details[key],{proveedor:reference.providerName,precioProveedorInicialUSD:reference.amount,moneda:'USD'});
            }
          }
          rows[key]=quantity??Math.min(9999,(Number(rows[key])||0)+1);
          renderProducts();afterAdd?.();
        }
      });}catch(error){if(current())root.notify?.(error.message);}finally{verifyingListProduct=false;}
    };
    panel.querySelector('[data-add-products]').onclick=()=>{
      panel.querySelector('[data-add-context]').hidden=false;
      panel.querySelector('[data-add-title]').textContent='Agregando productos a: '+(panel.querySelector('[data-name]').value||'Nueva lista');
      showView(false);panel.querySelector('[data-search]').focus();
    };
    panel.querySelector('[data-return-list]').onclick=()=>showView(true);
    panel.querySelector('[data-confirm-products]').onclick=async()=>{if(busy)return;showView(true);await panel.querySelector('[data-save]').onclick();};
    panel.querySelectorAll('[data-nav]').forEach(button => button.onclick = () => {
      if(!documentsView.hidden&&!root.SVDistributorDocuments.canLeave())return;
      if(button.dataset.nav==='documents'){
        if(!root.SVDistributorDocuments?.allowed())return;
        hideSalesBalance();rememberView('documents');balanceView.hidden=true;promotionsView.hidden=true;root.SVCatalogPromotionsConfig?.reset();requestsView.hidden=true;root.SVCatalogRequests?.reset();panel.querySelector('[data-products-card]').hidden=true;panel.querySelector('[data-list-card]').hidden=true;panel.querySelector('.metrics').hidden=true;documentsView.hidden=false;panel.querySelector('.page-title').textContent='Comprobantes';panel.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b===button));panel.querySelector('.sidebar').classList.remove('open');panel.querySelector('[data-menu]').setAttribute('aria-expanded','false');root.SVDistributorDocuments.mount(documentsView);panel.querySelector('.content').scrollTop=0;return;
      }
      panel.querySelector('.sidebar').classList.remove('open');panel.querySelector('[data-menu]').setAttribute('aria-expanded','false');
      if(button.dataset.nav==='salesbalance'){showSalesBalance();return;}hideSalesBalance();
      if(button.dataset.nav==='balance'){showBalance();return;}balanceView.hidden=true;
      if(button.dataset.nav==='promotions'){rememberView('promotions');requestsView.hidden=true;root.SVCatalogRequests?.reset();panel.querySelector('[data-products-card]').hidden=true;panel.querySelector('[data-list-card]').hidden=true;panel.querySelector('.metrics').hidden=true;promotionsView.hidden=false;panel.querySelector('.page-title').textContent='Configuración';panel.querySelectorAll('[data-nav]').forEach(b=>b.classList.toggle('active',b===button));root.SVCatalogPromotionsConfig.mount(promotionsView);return;}
      if(button.dataset.nav==='requests'){showRequests();return;}
      if(button.dataset.nav!=='lists')openCart();
      showView(button.dataset.nav === 'lists');
    });
    panel.querySelector('[data-logout]').onclick = () => {if(!documentsView.hidden&&!root.SVDistributorDocuments.canLeave())return;if(admin&&!['compras_paraguay','distribuidora'].includes(root.currentRole)){if(!busy){close();options.onClose?.();}}else root.doLogout();};
    panel.addEventListener('input',updateSaveButton);panel.addEventListener('change',updateSaveButton);
    panel.querySelector('[data-list-search]').oninput=filterListItems;
    panel.querySelector('[data-collapse-items]').onclick=()=>{const compact=panel.querySelector('[data-cart-items]').classList.toggle('py-items-compact');const button=panel.querySelector('[data-collapse-items]');button.textContent=compact?'Expandir todo':'Colapsar todo';button.setAttribute('aria-expanded',String(!compact));};
    panel.querySelector('[data-search]').oninput = renderProducts;root.SVProductCodeSearch?.attach(panel.querySelector('[data-search]'));root.SVProductCodeSearch?.attach(panel.querySelector('[data-list-search]'));
    panel.querySelector('[data-cart-items]').onclick = e => {const product=e.target.closest('[data-list-product]');if(product){if(!busy)openProductSheet(product.dataset.listProduct);return;}const personal=e.target.closest('[data-personal-purchase]');if(personal){if(busy)return;const key=personal.dataset.personalPurchase;purchases[key]||={};purchases[key].compraPersonal=purchases[key].compraPersonal!==true;refreshPurchaseRows();status('Guardá la lista para conservar el cambio.');return;}const edit=e.target.closest('[data-edit-purchase]');if(edit){panel.querySelector('[data-cart-items]').classList.remove('py-items-compact');panel.querySelector('[data-collapse-items]').textContent='Colapsar todo';panel.querySelector('[data-collapse-items]').setAttribute('aria-expanded','true');const key=edit.dataset.editPurchase;if(editingPurchases.has(key)){const row=edit.closest('tr');for(const input of row.querySelectorAll('input,select'))if(!input.reportValidity())return;row.querySelectorAll('[data-purchase]').forEach(input=>capturePurchase(input));editingPurchases.delete(key);explicitPurchaseEdits.delete(key);}else{editingPurchases.add(key);explicitPurchaseEdits.add(key);}renderSummary();updateSaveButton();requestAnimationFrame(()=>{if(!panel)return;const target=Array.from(panel.querySelectorAll('[data-edit-purchase]')).find(button=>button.dataset.editPurchase===key)?.closest('tr');if(target){target.style.scrollMarginTop=((panel.querySelector('.topbar')?.getBoundingClientRect().height||0)+12)+'px';target.scrollIntoView({block:'start',behavior:'auto'});}});return;}const button=e.target.closest('[data-remove]');if(button){delete selected[button.dataset.remove];delete purchases[button.dataset.remove];renderProducts();}};
    function capturePurchase(input,edited=false) {
      const field=input.dataset.purchase,key=input.dataset.key;if(!field||!key)return;
      purchases[key]||={};const original=purchases[key][field],usd=field==='precioVentaUnitarioUSD'||field==='precioUnitario'&&(purchases[key].moneda||'USD')==='USD';if(!edited&&input.value!==''&&usd&&Number.isFinite(original)&&Number(input.value)===Math.round(original))return;if(field==='cantidad'&&purchases[key].cantidad==null&&!Number.isFinite(purchases[key].precioUnitario)&&input.value===String(selected[key]))return;if(input.value==='')delete purchases[key][field];else purchases[key][field]=['cantidad','precioUnitario','precioVentaUnitarioUSD','costoEnvioUnitarioUSD'].includes(field)?Number(input.value):input.value;
    }
    panel.querySelector('[data-cart-items]').oninput=e=>{
      const t=e.target;if(t.dataset.purchase==='estado')return;capturePurchase(t,true);
      if(t.dataset.purchase==='precioUnitario'&&t.value!==''&&t.checkValidity()){
        const item=purchases[t.dataset.key];item.cantidad=item.cantidad??Number(selected[t.dataset.key]);item.estado=item.cantidad>0?'comprado':'pendiente';editingPurchases.add(t.dataset.key);
        const row=t.closest('tr');row.querySelector('[data-purchase="cantidad"]').value=item.cantidad;row.querySelector('[data-purchase="estado"]').value=item.estado;row.dataset.itemState=item.estado;
      }
      refreshPurchaseRows();renderPurchaseProgress();
    };
    panel.querySelector('[data-cart-items]').onchange=e=>{
      if(e.target.dataset.requested){const qty=Number(e.target.value);if(!e.target.reportValidity())return;selected[e.target.dataset.requested]=qty;renderProducts();return;}
      if(e.target.dataset.purchase==='estado'&&e.target.value==='comprado'){
        const item=purchases[e.target.dataset.key]||{};
        if(!(item.cantidad>0)||!Number.isFinite(item.precioUnitario)){
          e.target.value=item.estado||'pendiente';status('Para marcar como comprado, completá la cantidad comprada y el precio unitario final (puede ser 0).');return;
        }
      }
      capturePurchase(e.target);
      if(e.target.dataset.purchase==='estado'){e.target.closest('tr').dataset.itemState=e.target.value;renderPurchaseProgress();}
    };
    panel.querySelector('[data-cart]').onclick = () => {if(panel.querySelector('[data-add-context]').hidden)openCart();showView(true);};
    panel.querySelector('[data-products]').onclick = e => {
      const minus=e.target.closest('[data-subtract]');if(minus){const key=minus.dataset.subtract;if(selected[key]>1)selected[key]--;else {delete selected[key];delete purchases[key];}renderProducts();return;}
      const button = e.target.closest('[data-add]'); if (!button) {if(!e.target.closest('input,label,a')){const card=e.target.closest('[data-detail]');if(card)showDetail(card.dataset.detail);}return;}
      const key = button.dataset.add; if (!eligible(products[key])) return;
      if(!selected[key]){openListProductPicker(button,key);return;}
      selected[key]=Math.min(9999,Number(selected[key])+1);renderProducts();
    };
    panel.querySelector('[data-products]').onkeydown = e => {if(e.target.matches('[data-detail]') && (e.key==='Enter'||e.key===' ')){e.preventDefault();showDetail(e.target.dataset.detail);}};
    panel.querySelector('[data-products]').oninput = e => {
      const key = e.target.dataset.product; if (!key) return;
      const qty = Number(e.target.value);
      e.target.setCustomValidity(Number.isInteger(qty) && qty >= 0 && qty <= 9999 ? '' : 'Ingresá una cantidad entera entre 0 y 9999');
      if (!e.target.checkValidity()) return;
      if(qty>0&&!selected[key]){e.target.value=0;openListProductPicker(e.target,key,qty);return;}
      if (qty) selected[key] = qty; else delete selected[key]; renderSummary();
    };
    panel.querySelector('[data-lists]').onchange = e => {
      if (busy) return;
      const external=adminListOptions.find(item=>item.value===e.target.value);if(external){if(panel.querySelector('[data-save]').classList.contains('py-save-pending')&&!root.confirm('Hay cambios sin guardar. ¿Cambiar de lista y descartarlos?')){renderLists();return;}open(nombre,{...options,ownerUid:external.uid,ownerName:external.name,listKey:external.key,showLists:true,viewAllLists:true});return;}
      rememberCart();
      if(!e.target.value){openCart();return;}
      listKey = e.target.value; const list = lists[listKey] || {}; listBaseline=listKey?structuredClone(list):null;
      selected = Object.assign({}, list.productos || {}); purchases=structuredClone(list.comprasFinales||{}); panel.querySelector('[data-name]').value = list.nombre || '';
      editingPurchases.clear();explicitPurchaseEdits.clear();
      collapseListItems();status(''); renderLists();renderProducts();
    };
    panel.querySelector('[data-delete-list]').onclick = async () => {
      if(busy||!valid()||!listKey||!lists[listKey])return;
      const key=listKey, name=lists[key].nombre;
      busy=true;panel.querySelector('[data-save]').disabled=true;panel.querySelector('[data-lists]').disabled=true;renderLists();
      try {
        const removed=await removeShoppingList(uid,key,name);
        if(removed&&valid()&&panel){delete lists[key];listKey='';listBaseline=null;selected={};purchases={};panel.querySelector('[data-name]').value='';renderProducts();status('Lista eliminada.');}
      } catch(e){if(valid())status('No se pudo eliminar la lista. Revisá la conexión y el acceso.');}
      finally{if(valid()&&panel){busy=false;panel.querySelector('[data-save]').disabled=false;panel.querySelector('[data-lists]').disabled=false;renderLists();}}
    };
    panel.querySelector('[data-save]').onclick = async () => {
      if (busy || !valid()) return;
      const name = panel.querySelector('[data-name]').value.trim();
      const items = Object.fromEntries(Object.entries(selected).filter(([key])=>eligible(products[key])));
      if (Object.keys(selected).some(key=>!eligible(products[key]))) {status('La lista contiene productos que ya no están disponibles. Quitalos de la lista antes de guardar.');return;}
      if (!name || !Object.keys(items).length) { status('Completá el nombre y elegí al menos un producto con cantidad.'); return; }
      for (const input of panel.querySelectorAll('[data-requested],[data-purchase]')) if (!input.reportValidity()) {status('Revisá '+(input.getAttribute('aria-label')||'los valores ingresados')+'. La lista todavía no se guardó.');return;}
      panel.querySelectorAll('[data-purchase]').forEach(input=>capturePurchase(input));
      const actualItems={};
      for(const [productKey,value] of Object.entries(purchases)) {
        if(!items[productKey])continue;
        const state=value.estado||'pendiente';
        if(!purchaseStates[state]||(state==='comprado'&&(!(value.cantidad>0)||!Number.isFinite(value.precioUnitario)))){status('Revisá cantidad y precio final de los productos marcados como comprados.');return;}
        if(value.cantidad==null && value.precioUnitario==null){actualItems[productKey]={proveedor:value.proveedor||'',moneda:value.moneda||'USD',estado:state};continue;}
        if(!Number.isInteger(value.cantidad)||value.cantidad<0||value.cantidad>9999||!Number.isFinite(value.precioUnitario)||value.precioUnitario<0||value.precioUnitario>1e9||!['USD','ARS','PYG'].includes(value.moneda||'USD')){status('Completá cantidad comprada y precio real de cada producto revisado.');return;}
        actualItems[productKey]={estado:state,cantidad:value.cantidad,precioUnitario:value.precioUnitario,moneda:value.moneda||'USD',proveedor:value.proveedor||''};
      }
      for(const key of Object.keys(actualItems)) {
        const initialPrice=purchases[key]?.precioProveedorInicialUSD;if(initialPrice!=null){if(!Number.isFinite(initialPrice)||initialPrice<0||initialPrice>1e9){status('Revisá el precio inicial del proveedor.');return;}actualItems[key].precioProveedorInicialUSD=initialPrice;}
        const shipping=purchases[key]?.costoEnvioUnitarioUSD;if(shipping!=null){if(!Number.isFinite(shipping)||shipping<0||shipping>1e9){status('Revisá el costo de envío.');return;}actualItems[key].costoEnvioUnitarioUSD=shipping;}
        if(purchases[key]?.compraPersonal===true)actualItems[key].compraPersonal=true;
        const sale=purchases[key]?.precioVentaUnitarioUSD;
        if(sale!=null){if(!Number.isFinite(sale)||sale<0||sale>1e9){status('Revisá el precio de venta acordado.');return;}actualItems[key].precioVentaUnitarioUSD=sale;}
      }
      busy = true; status('Guardando lista…');panel.querySelector('[data-save]').textContent='Guardando…';panel.querySelector('[data-save]').setAttribute('aria-busy','true'); panel.querySelector('[data-delete-list]').disabled=true; panel.querySelector('[data-save]').disabled = true; panel.querySelector('[data-lists]').disabled = true;
      const key = listKey || root.fbPush(root.fbRef(root.fbDB,'sv_listas_paraguay/'+uid)).key;
      try {
        const path='sv_listas_paraguay/'+uid+'/'+key;
        const data={nombre:name,productos:items,actualizadoEn:root.fbServerTimestamp(),comprasFinales:Object.keys(actualItems).length?actualItems:null,...listHistory(listKey?listBaseline:null,items,actualItems)};
        let saved;
        if(listKey){
          if(!listBaseline||!root.SVGuardedWrites)throw new Error('Volvé a abrir la lista antes de guardar.');
          saved=await root.SVGuardedWrites.save(path,listBaseline,data,true,{ignoreUpdatedTimestamp:true});
        }else{
          await root.fbSet(root.fbRef(root.fbDB,path),data);
          if(!valid())return;
          saved=(await root.fbGet(root.fbRef(root.fbDB,path))).val();
        }
        if(valid())listBaseline=structuredClone(saved);
        if(valid()&&panel){editingPurchases.clear();explicitPurchaseEdits.clear();if(!listKey)cartDraft={productos:{},comprasFinales:{},nombre:''};lists[key]=structuredClone(saved);listKey=key;panel.querySelector('[data-add-context]').hidden=true;showView(true);renderLists();renderProducts();status('');}
      } catch (e) {if(valid())status(e.code==='SV_CONFLICT'?'La versión guardada de esta lista cambió desde que la abriste, posiblemente en otra ventana. Tus cambios siguen aquí; revisá la lista antes de reintentar.':(e.message||'No se pudo guardar la lista. Revisá la conexión y el acceso.'));}
      finally {if(valid()){busy=false;if(panel){panel.querySelector('[data-save]').textContent='Guardar lista';panel.querySelector('[data-save]').setAttribute('aria-busy','false');panel.querySelector('[data-save]').disabled=false;panel.querySelector('[data-lists]').disabled=false;renderLists();}}}
    };
    const query = root.fbQuery(root.fbRef(root.fbDB,'sisventas/productos'),root.fbOrderByChild('categoria'),root.fbEqualTo(CATEGORY));
    stops.push(subscribeExchangeRate(root,valid,()=>{if(panel){renderExchangeReference();renderProducts();}},()=>status('No se pudo cargar la cotización. Revisá la conexión y volvé a ingresar.')));
    stops.push(root.fbOnValue(query,snap=>{if(!valid())return;products=snap.val()||{};if(panel)renderProducts();},()=>status('No se pudo cargar el catálogo autorizado.')));
    let initialList = options.listKey || '';
    stops.push(root.fbOnValue(root.fbRef(root.fbDB,'sv_listas_paraguay/'+uid),snap=>{if(!valid())return;lists=snap.val()||{};if(panel){if(initialList){listKey=initialList;initialList='';const list=lists[listKey]||{};listBaseline=structuredClone(list);selected={...list.productos};purchases=structuredClone(list.comprasFinales||{});panel.querySelector('[data-name]').value=list.nombre||'';renderProducts();}else if(listKey&&lists[listKey]&&JSON.stringify(lists[listKey])!==JSON.stringify(listBaseline)){if(!busy&&!editingPurchases.size&&!panel.querySelector('[data-save]').classList.contains('py-save-pending')){const list=lists[listKey];listBaseline=structuredClone(list);selected={...list.productos};purchases=structuredClone(list.comprasFinales||{});panel.querySelector('[data-name]').value=list.nombre||'';renderProducts();}else if(!busy)status('La lista recibió cambios externos. Tus cambios pendientes se conservan.');}renderLists();}},()=>status('No se pudieron cargar tus listas.')));
    stops.push(root.fbOnValue(roleQuery,snap=>{if(!valid())return;const identity=snap.val();if(!identity||identity.activo!==true||identity.rol!==role){close();root.doLogout();}}));
    renderProducts();
  }
  const originalRoles = root._renderTablaRolesUI;
  if (typeof originalRoles === 'function') root._renderTablaRolesUI = function() {
    originalRoles.apply(this,arguments);
    const container = document.getElementById('cfg-roles-tabla');
    if(container)root.SVDistribuidora?.renderSettings(container);
    if (container) container.insertAdjacentHTML('afterbegin','<section class="card" aria-label="Rol Compras Paraguay"><div class="card-head"><span class="card-title">Compras Paraguay</span><span class="badge">Acceso limitado</span></div><p>Catálogo exclusivo de la categoría COMPRAS PARAGUAY, listas de compra propias y ajustes de apariencia.</p><p style="font-size:12px;color:var(--text3)">Este rol se asigna desde Usuarios. No tiene acceso a los módulos generales ni modifica productos.</p></section>');
  };
  document.addEventListener('sisventas:session-ended',close);
  for(const event of ['session-changed','database-changed','permissions-changed','role-changed']){
    document.addEventListener('sisventas:'+event,()=>{if(portalActive&&!portalActive())close();});
  }
  root.SVParaguayPortal = {listCostSummary,listSavings,open,close,removeList:removeShoppingList,returnFromProduct,isProductSheetOpen:()=>!!productSheet};
})(typeof window === 'undefined' ? {} : window);
