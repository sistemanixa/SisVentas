(function(root){
  'use strict';
  const ERROR_COPY={
    SV_PRODUCT_PICKER_UNAVAILABLE:'El producto o la oferta ya no está disponible. Elegí otra opción.',
    SV_PRODUCT_PICKER_PRICE:'El producto no tiene un precio válido. Revisá el precio o elegí otro.',
    SV_PRODUCT_PICKER_CHANGED:'El producto o la oferta cambió. Volvé a buscar y seleccionarlo.',
    SV_PRODUCT_PICKER_NOT_READY:'La búsqueda de productos se está preparando. Reintentá en un momento.',
    SV_PRODUCT_PICKER_INPUT:'Revisá el texto y los filtros de búsqueda.',
    SV_PRODUCT_PICKER_REVIEW:'La selección necesita revisión. Revisá el precio y la oferta antes de volver a elegir.',
    SV_PRODUCT_PICKER_DENIED:'Cambió tu sesión o permiso. Volvé a abrir el buscador.',
    SV_PRODUCT_PICKER_REMOTE:'El servicio de productos no está disponible. Volvé a intentar.',
    PRODUCT_QUERY_RATE_LIMIT:'Hay demasiadas consultas. Reintentá en un momento.',
    PRODUCT_ADD_UNCONFIRMED:'Revisá si el producto se incorporó al documento.'
  };
  function message(error,fallback,timeout){
    const code=error?.code;
    return code==='PRODUCT_QUERY_TIMEOUT'?timeout:Object.hasOwn(ERROR_COPY,code)?ERROR_COPY[code]:fallback;
  }
  function reviewFacts(consumer,item,review){
    const facts=['Unidad: '+item.unit];
    if(review.current){
      facts.push('Precio verificado: '+review.current.currency+' '+review.current.amount);
      if(review.current.rate!==undefined)facts.push('Cotización: '+review.current.rate);
    }
    const detail=item.incorporation;
    if(consumer==='compra-exterior'&&detail){
      facts.push('Proveedor: '+detail.providerName,detail.method==='exterior'?'Compra exterior':'Compra local');
      const local=detail.localReference;
      facts.push(local?'Referencia local: ARS '+local.amount+' · '+local.providerName:'Referencia local pendiente');
    }
    if(consumer==='distribuidora-comprobante'&&detail?.warranty){
      const warranty=detail.warranty;
      if(warranty.state==='si')facts.push('Garantía: '+warranty.months+' meses desde la '+(warranty.start==='entrega'?'entrega':'instalación'),
        warranty.serialRequired?'Requiere número de serie':'Sin número de serie obligatorio');
      else facts.push(warranty.state==='no'?'Sin garantía':'Garantía sin definir');
    }
    return facts;
  }
  function create({picker,document=root.document,delay=180}){
    let closeActive;
    function openClassicManual({title='Buscar producto',opener=document.activeElement,expanded=false,initialQuery='',advancedFilters=false,disabledProductKeys=[],onClose,...options}){
      closeActive?.();
      const session=picker.openProductPicker(options),disabledKeys=new Set(disabledProductKeys);
      const layer=document.createElement('div');layer.className='sv-manual-product-layer';layer.setAttribute('data-sv-modal-behavior','compact');
      layer.innerHTML='<section class="sv-manual-product-panel" data-sv-modal-behavior="compact" role="dialog" aria-label="Buscar producto" data-sv-escape-owner="true"><header><strong data-title></strong><button class="btn btn-sm btn-icon" type="button" data-close aria-label="Cerrar buscador">×</button></header><div class="sv-manual-product-search"><input type="search" data-query aria-label="Buscar por código o nombre" placeholder="Buscar por código o nombre..." autocomplete="off"><button class="btn btn-sm" type="button" data-expand aria-expanded="false">Búsqueda avanzada</button></div><fieldset data-filters hidden><legend>Filtros de búsqueda</legend><label>Buscar en<select data-field><option value="principales">Búsqueda general</option><option value="descripcion">Descripción</option><option value="todo">Todos los campos</option></select></label><label>Categoría<input data-category type="text" maxlength="100" placeholder="Todas las categorías"></label><label>Marca<input data-brand type="text" maxlength="100" placeholder="Todas las marcas"></label><button class="btn btn-sm" type="button" data-clear>Limpiar filtros</button></fieldset><p role="status" data-status></p><div class="sv-manual-product-results" data-results></div><footer><button class="btn btn-sm" type="button" data-cancel>Cancelar</button><button class="btn btn-sm" type="button" data-more hidden>Ver más</button></footer></section>';
      const find=q=>layer.querySelector(q),panel=find('[role="dialog"]'),input=find('[data-query]'),results=find('[data-results]'),status=find('[data-status]'),more=find('[data-more]'),filtersPanel=find('[data-filters]');
      let timer,sequence=0,closed=false,checking=false,reviewing=false,scrollBaseline=new WeakMap();
      let scrollLocks=[];
      function lockScroll(){if(scrollLocks.length)return;const nodes=new Set([document.documentElement,document.body]);for(let node=opener;node;node=node.parentElement)nodes.add(node);for(const node of nodes){if(!node?.style||layer.contains(node))continue;scrollLocks.push({node,overflow:node.style.overflow||'',overscroll:node.style.overscrollBehavior||'',top:node.scrollTop||0,left:node.scrollLeft||0});node.style.overflow='hidden';node.style.overscrollBehavior='contain';}}
      function unlockScroll(restore=true){const locks=scrollLocks;scrollLocks=[];for(const item of locks){item.node.style.overflow=item.overflow;item.node.style.overscrollBehavior=item.overscroll;if(restore&&item.node.isConnected){item.node.scrollTop=item.top;item.node.scrollLeft=item.left;}}}
      function blockBackgroundScroll(event){if(expanded&&!results.contains(event.target))event.preventDefault();}
      const events=['sisventas:session-ended','sisventas:session-ready','sisventas:session-changed','sisventas:role-changed','sisventas:page-changed','sisventas:foreground-paused'];
      function controls(){input.disabled=checking||reviewing;more.disabled=checking||reviewing;filtersPanel.disabled=checking||reviewing;find('[data-expand]').disabled=checking||reviewing;}
      function close(){if(closed)return;closed=true;clearTimeout(timer);session.close();root.SVProductCodeSearch?.close();for(const event of events)document.removeEventListener(event,close);document.removeEventListener('visibilitychange',hide);document.removeEventListener('mousedown',outside,true);document.removeEventListener('keydown',keys,true);document.removeEventListener('scroll',scroll,true);layer.removeEventListener('wheel',blockBackgroundScroll);layer.removeEventListener('touchmove',blockBackgroundScroll);let restore=true;try{restore=options.captureContext?.().allowed!==false;}catch(_){restore=false;}unlockScroll(restore);layer.remove();if(closeActive===close)closeActive=null;if(restore&&opener?.isConnected)opener.focus({preventScroll:true});root.svSincronizarPilaModales?.();onClose?.();}
      function hide(){if(document.hidden)close();}
      function outside(event){if(event.target!==opener&&!opener?.contains?.(event.target)&&!panel.contains(event.target))close();}
      function scroll(event){if(expanded||layer.contains(event.target))return;const scroller=event.target===document?(document.scrollingElement||document.documentElement||document.body):event.target,prior=scrollBaseline.get(event.target);if(prior&&Number(scroller?.scrollTop||0)===prior.top&&Number(scroller?.scrollLeft||0)===prior.left)return;close();}
      function focusable(){return Array.from(panel.querySelectorAll('button,input,select,[tabindex="0"]')).filter(e=>!e.disabled&&!e.closest('[hidden]')&&e.getClientRects().length);}
      function keys(event){if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation?.();event.stopPropagation();close();return;}if((event.key==='ArrowDown'||event.key==='Enter')&&event.target===input){const first=Array.from(results.querySelectorAll('button')).find(node=>!node.disabled);if(first){event.preventDefault();if(event.key==='Enter')first.click();else first.focus({preventScroll:true});}}if(event.key==='Tab'){const list=focusable(),first=list[0],last=list.at(-1);if(event.shiftKey&&(document.activeElement===first||!panel.contains(document.activeElement))){event.preventDefault();last?.focus({preventScroll:true});}else if(!event.shiftKey&&(document.activeElement===last||!panel.contains(document.activeElement))){event.preventDefault();first?.focus({preventScroll:true});}}}
      function positionCompact(){if(expanded||closed)return;const rect=opener?.getBoundingClientRect?.()||{left:8,bottom:8,top:8},view=document.defaultView||root,width=Math.min(480,(view.innerWidth||800)-16);panel.style.width=width+'px';panel.style.left=Math.max(8,Math.min(rect.left,(view.innerWidth||800)-width-8))+'px';panel.style.top=Math.max(8,Math.min(rect.bottom+4,(view.innerHeight||900)-Math.min(panel.getBoundingClientRect().height||360,(view.innerHeight||900)-16)-8))+'px';}
      function setExpanded(value){expanded=!!value;layer.classList.toggle('is-expanded',expanded);filtersPanel.hidden=!expanded||!advancedFilters;find('[data-title]').textContent=expanded?'Búsqueda avanzada de productos':title;find('[data-expand]').textContent=expanded?'Búsqueda simple':'Búsqueda avanzada';find('[data-expand]').setAttribute('aria-expanded',String(expanded));panel.setAttribute('aria-modal',String(expanded));if(expanded){lockScroll();panel.style.top='';panel.style.left='';panel.style.width='';}else{unlockScroll();scrollBaseline=new WeakMap();for(let node=opener;node;node=node.parentElement)scrollBaseline.set(node,{top:Number(node.scrollTop||0),left:Number(node.scrollLeft||0)});const docScroll=document.scrollingElement||document.documentElement||document.body;scrollBaseline.set(document,{top:Number(docScroll.scrollTop||0),left:Number(docScroll.scrollLeft||0)});positionCompact();}root.svSincronizarPilaModales?.();return expanded;}
      const format=q=>q?q.currency+' '+q.amount:'Precio a verificar';
      function button(text,action){const e=document.createElement('button');e.type='button';e.className='btn';e.textContent=text;e.onclick=action;return e;}
      async function choose(action){if(closed||checking)return;checking=true;reviewing=false;controls();status.textContent='Verificando producto…';try{const output=await action();if(closed)return;if(output.status==='discarded'||output.status==='added'){close();return;}if(output.status==='review'){reviewing=true;results.replaceChildren();const details=document.createElement('div');details.className='sv-manual-product-review';const heading=document.createElement('strong');heading.textContent=output.item.code+' — '+output.item.name;const prior=document.createElement('p');prior.textContent='Anterior: '+format(output.review.prior);const current=document.createElement('p');current.textContent='Vigente: '+format(output.review.current);details.append(heading,prior,current);for(const fact of reviewFacts('compra-manual',output.item,output.review)){const line=document.createElement('p');line.textContent=fact;details.appendChild(line);}results.append(details,button('Aceptar y agregar',()=>choose(()=>session.acceptReview(output.reviewRef))),button('Volver a buscar',()=>{reviewing=false;controls();queue();input.focus({preventScroll:true});}));more.hidden=true;heading.tabIndex=-1;heading.focus({preventScroll:true});status.textContent='Revisá el producto y el costo antes de agregarlo.';return;}status.textContent='';}catch(error){if(!closed)status.textContent=message(error,'No se pudo verificar el producto. Volvé a buscar.','La verificación demoró demasiado. Volvé a intentar.');}finally{checking=false;if(!closed){controls();positionCompact();}}}
      function render(row){const item=button('',()=>choose(()=>session.select(row.resultRef)));item.className='sv-manual-product-item';item.disabled=disabledKeys.has(row.productKey);const photo=document.createElement('span');photo.className='sv-manual-product-photo';photo.textContent='▧';if(typeof row.image==='string'){try{const url=new URL(row.image,document.baseURI);if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password&&!url.hash){const img=document.createElement('img');img.alt='';img.referrerPolicy='no-referrer';img.src=url.href;img.onerror=()=>img.remove();photo.appendChild(img);}}catch(_){}}
        const info=document.createElement('span');info.className='sv-manual-product-info';const code=document.createElement('strong');code.textContent=row.code;const name=document.createElement('span');name.textContent=row.name;info.append(code,name);const price=document.createElement('span');price.className='sv-manual-product-price';price.textContent=item.disabled?'Ya agregado':format(row.indicativeQuote);item.append(photo,info,price);return item;}
      async function page(append,turn){status.textContent='Buscando productos…';more.disabled=true;try{const criteria=advancedFilters?{field:find('[data-field]').value,...(find('[data-category]').value.trim()?{category:find('[data-category]').value.trim()}:{}),...(find('[data-brand]').value.trim()?{brand:find('[data-brand]').value.trim()}:{})}:{};const output=await(append?session.loadMore():session.search(input.value,criteria));if(closed||turn!==sequence)return;if(output.status==='discarded'){close();return;}if(output.status!=='results')return;if(!append)results.replaceChildren();for(const row of output.items)results.appendChild(render(row));more.hidden=!output.hasMore;status.textContent=results.childElementCount?'':'Sin resultados para los filtros seleccionados.';}catch(error){if(!closed&&turn===sequence)status.textContent=message(error,'No se pudo buscar. Volvé a intentar.','La búsqueda demoró demasiado. Volvé a intentar.');}finally{if(!closed&&turn===sequence){more.disabled=false;positionCompact();}}}
      function queue(){const turn=++sequence;clearTimeout(timer);session.clearSearch();results.replaceChildren();more.hidden=true;status.textContent='';const q=input.value.trim();if(!q)return;if([...q].length<3){status.textContent='Escribí al menos 3 caracteres para buscar.';return;}timer=setTimeout(()=>void page(false,turn),delay);}
      input.oninput=queue;find('[data-field]').onchange=queue;find('[data-category]').oninput=queue;find('[data-brand]').oninput=queue;find('[data-clear]').onclick=()=>{input.value='';find('[data-category]').value='';find('[data-brand]').value='';find('[data-field]').value='principales';queue();input.focus({preventScroll:true});};find('[data-close]').onclick=close;find('[data-cancel]').onclick=close;find('[data-expand]').onclick=()=>setExpanded(!expanded);more.onclick=()=>void page(true,sequence);
      for(const event of events)document.addEventListener(event,close);document.addEventListener('visibilitychange',hide);document.addEventListener('mousedown',outside,true);document.addEventListener('keydown',keys,true);document.addEventListener('scroll',scroll,true);layer.addEventListener('wheel',blockBackgroundScroll,{passive:false});layer.addEventListener('touchmove',blockBackgroundScroll,{passive:false});closeActive=close;document.body.appendChild(layer);setExpanded(expanded);input.focus({preventScroll:true});root.SVProductCodeSearch?.attach(input);if(typeof initialQuery==='string'&&initialQuery.trim()){input.value=initialQuery;queue();}return{close,setExpanded};
    }
    function open({title='Buscar producto',opener=document.activeElement,expanded=false,initialQuery='',advancedFilters=false,disabledProductKeys=[],onClose,...options}){
      if(options.consumer==='compra-manual')return openClassicManual({title,opener,expanded,initialQuery,advancedFilters,disabledProductKeys,onClose,...options});
      const disabledKeys=new Set(disabledProductKeys);
      closeActive?.();
      const session=picker.openProductPicker(options);
      const browseOffers=session.targetedOffers===true;
      const dialog=document.createElement('dialog');
      dialog.className='sv-catalog-picker';
      dialog.setAttribute('aria-label',title);
      dialog.setAttribute('data-sv-escape-owner','true');
      dialog.innerHTML='<header><h2></h2><button class="btn" type="button" data-close aria-label="Cerrar buscador">×</button></header><section class="sv-catalog-picker-filters"><label>Buscar producto<input type="search" placeholder="Comenzá por nombre o código"></label><button class="btn" type="button" data-expand>Ampliar búsqueda</button><p role="status" data-status></p></section><div class="sv-catalog-picker-results" data-results></div><footer><button class="btn" type="button" data-cancel>Cancelar</button><button class="btn" type="button" data-more hidden>Ver más</button></footer>';
      const find=selector=>dialog.querySelector(selector);
      const input=find('input'),results=find('[data-results]'),status=find('[data-status]'),more=find('[data-more]'),expand=find('[data-expand]');
      let filtersPanel,field,category,brand;
      if(advancedFilters){
        filtersPanel=document.createElement('fieldset');filtersPanel.innerHTML='<legend>Filtros de búsqueda</legend><label>Buscar en<select><option value="principales">Campos principales</option><option value="todo">Todos los campos</option><option value="nombre">Nombre</option><option value="marca">Marca</option><option value="codigo">Código</option><option value="descripcion">Descripción</option><option value="proveedor">Proveedor</option><option value="categoria">Categoría</option></select></label><label>Categoría<input type="text" maxlength="100"></label><label>Marca<input type="text" maxlength="100"></label>';
        field=filtersPanel.querySelector('select');
        [category,brand]=filtersPanel.querySelectorAll('input');
        find('.sv-catalog-picker-filters').append(filtersPanel);
        field.onchange=queue;category.oninput=queue;brand.oninput=queue;
      }
      const events=['sisventas:session-ended','sisventas:session-ready','sisventas:session-changed','sisventas:role-changed','sisventas:page-changed'];
      let timer,sequence=0,closed=false,checking=false,reviewing=false;
      function hide(){if(document.hidden)close();}
      function syncControls(){
        input.disabled=checking||reviewing;
        more.disabled=checking||reviewing;
        if(filtersPanel)filtersPanel.disabled=checking||reviewing;
      }
      function close(){
        if(closed)return;
        closed=true;clearTimeout(timer);session.close();
        root.SVProductCodeSearch?.close();
        for(const event of events)document.removeEventListener(event,close);
        document.removeEventListener('visibilitychange',hide);
        document.removeEventListener('sisventas:foreground-paused',close);
        dialog.close();dialog.remove();
        if(closeActive===close)closeActive=null;
        if(opener?.isConnected)opener.focus({preventScroll:true});
        onClose?.();
      }
      function setExpanded(value){
        expanded=value;
        dialog.style.width=value?'min(960px, 94vw)':'';
        expand.textContent=value?'Reducir búsqueda':'Ampliar búsqueda';
        expand.setAttribute('aria-pressed',String(value));
        if(filtersPanel)filtersPanel.hidden=!value;
      }
      const format=quote=>quote?quote.currency+' '+quote.amount:'Sin precio disponible';
      function button(label,action){
        const node=document.createElement('button');node.type='button';node.className='btn';node.textContent=label;node.onclick=action;return node;
      }
      async function choose(action){
        if(closed||checking)return;
        checking=true;reviewing=false;syncControls();status.textContent='Verificando producto…';
        try{
          const response=await action();
          if(closed)return;
          if(response.status==='discarded'||response.status==='added'){close();return;}
          if(response.status==='review'){
            reviewing=true;
            results.replaceChildren();
            const review=document.createElement('h3');review.tabIndex=-1;
            review.textContent=(response.review.identityChanged?'Cambió la identificación: ':'')+response.item.code+' · '+response.item.name;
            const details=document.createElement('ul');
            const facts=reviewFacts(options.consumer,response.item,response.review);
            if(response.review.priceChanged&&response.review.prior)facts.unshift('Precio anterior: '+format(response.review.prior));
            for(const fact of facts){const entry=document.createElement('li');entry.textContent=fact;details.append(entry);}
            results.append(review,details,button('Aceptar y agregar',()=>choose(()=>session.acceptReview(response.reviewRef))),button('Volver a buscar',()=>{reviewing=false;syncControls();queue();input.focus({preventScroll:true});}));
            review.focus({preventScroll:true});
            more.hidden=true;
          }
          status.textContent='';
        }catch(error){if(!closed)status.textContent=message(error,'No se pudo verificar el producto. Volvé a buscar.','La verificación demoró demasiado. Volvé a intentar.');}
        finally{checking=false;if(!closed)syncControls();}
      }
      async function page(append,turn){
        status.textContent='Buscando productos…';more.disabled=true;
        try{
          const criteria=filtersPanel?{field:field.value,...(category.value.trim()?{category:category.value.trim()}:{}),...(brand.value.trim()?{brand:brand.value.trim()}:{})}:{};
          const output=await (append?session.loadMore():session.search(input.value,criteria));
          if(closed||turn!==sequence)return;
          if(output.status==='discarded'){close();return;}
          if(output.status!=='results')return;
          if(!append)results.replaceChildren();
          for(const row of output.items){
            const label=[row.code,row.name,row.indicativeQuote&&format(row.indicativeQuote)].filter(Boolean).join(' · ');
            const alreadyAdded=disabledKeys.has(row.productKey);
            const item=alreadyAdded?button(label+' · Ya agregado',null):button(label,()=>choose(()=>session.select(row.resultRef)));
            const caption=document.createElement('span');
            caption.className='sv-catalog-picker-result-caption';caption.textContent=item.textContent;
            item.textContent='';item.append(caption);
            item.disabled=alreadyAdded;
            item.className='btn sv-catalog-picker-item';results.append(item);
          }
          more.hidden=!output.hasMore||(!browseOffers&&!input.value.trim());
          status.textContent=results.childElementCount?'':'Sin resultados.';
        }catch(error){if(!closed&&turn===sequence)status.textContent=message(error,'No se pudo buscar. Volvé a intentar.','La búsqueda demoró demasiado. Volvé a intentar.');}
        finally{if(!closed&&turn===sequence)more.disabled=false;}
      }
      function queue(){
        const turn=++sequence;clearTimeout(timer);
        session.clearSearch();
        results.replaceChildren();more.hidden=true;status.textContent='';
        const query=input.value.trim();
        if(!query&&!browseOffers)return;
        if(!query){void page(false,turn);return;}
        if([...query].length<3){status.textContent='Escribí al menos 3 caracteres para buscar.';return;}
        timer=setTimeout(()=>void page(false,turn),delay);
      }
      find('h2').textContent=title;
      if(browseOffers)input.placeholder='Filtrá las ofertas del producto';
      find('[data-close]').onclick=close;find('[data-cancel]').onclick=close;expand.onclick=()=>setExpanded(!expanded);
      input.oninput=queue;more.onclick=()=>void page(true,sequence);
      dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
      for(const event of events)document.addEventListener(event,close);
      document.addEventListener('visibilitychange',hide);
      document.addEventListener('sisventas:foreground-paused',close);
      closeActive=close;setExpanded(expanded);
      document.body.append(dialog);dialog.showModal();input.focus({preventScroll:true});
      root.SVProductCodeSearch?.attach(input);
      if(typeof initialQuery==='string'&&initialQuery.trim()){input.value=initialQuery;queue();}
      else if(browseOffers)queue();
      return {close,setExpanded};
    }
    return {open,close(){closeActive?.();}};
  }
  const api={create};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVProductPickerHost=api;
})(typeof window==='object'?window:globalThis);
