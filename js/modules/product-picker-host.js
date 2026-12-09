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
    function open({title='Buscar producto',opener=document.activeElement,expanded=false,initialQuery='',advancedFilters=false,disabledProductKeys=[],onClose,...options}){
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
