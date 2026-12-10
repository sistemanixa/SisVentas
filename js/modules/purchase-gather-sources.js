(function(root){
  'use strict';
  const kinds=new Set(['sale','budget']);
  const key=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
  const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
  const identity=({kind,key})=>kind+':'+key;
  function createClient({list,apply,available}){
    if([list,apply,available].some(fn=>typeof fn!=='function'))throw TypeError('Servicio de orígenes incompleto.');
    return {
      available:()=>available()===true,
      list(input){if(available()!==true)throw Error('La consulta de orígenes no está disponible.');return list(input);},
      apply(input){if(available()!==true)throw Object.assign(Error('La preparación no está disponible.'),{outcome:'rejected'});return apply(input);}
    };
  }
  function create({source,current,preparationKey=null,maxSources=20}){
    if(!source||typeof source.list!=='function'||typeof source.apply!=='function'||typeof current!=='function'||
      (preparationKey!==null&&!key(preparationKey)))throw TypeError('Falta el servicio para reunir preparaciones.');
    const selected=new Map(),visible=new Map();
    let listing=null,closed=false,applying=false,committed=false,unknown=false,expectedPreparationHash=null;
    function active(){return !closed&&current();}
    function close(){closed=true;listing?.abort();selected.clear();visible.clear();}
    async function list(kind,cursor=null){
      if(!kinds.has(kind))throw TypeError('Tipo de origen inválido.');
      if(!active()||applying)return null;
      listing?.abort();
      const controller=new AbortController();listing=controller;
      try{
        const page=await source.list({kind,preparationKey,cursor,limit:25,signal:controller.signal});
        if(!active()||listing!==controller)return null;
        if(!Array.isArray(page.items)||page.items.length>25||(page.nextCursor!=null&&typeof page.nextCursor!=='string')||
          (preparationKey!==null&&!hash(page.preparationHash)))throw Error('Volvé a consultar los orígenes de la preparación.');
        if(expectedPreparationHash!==null&&page.preparationHash!==expectedPreparationHash){visible.clear();selected.clear();throw Error('La preparación cambió. Volvé a abrirla.');}
        if(preparationKey!==null)expectedPreparationHash=page.preparationHash;
        const items=page.items.map(item=>{
          if(item.source?.kind!==kind||!key(item.source.key)||!hash(item.sourceHash)||
            typeof item.label!=='string'||typeof item.detail!=='string')throw Error('Origen de compra inválido.');
          const products=item.products??[];
          if(!Array.isArray(products)||products.length>200||products.some(product=>typeof product?.name!=='string'||!product.name.trim()||product.name.length>160||
            product.quantity!==null&&(!Number.isFinite(product.quantity)||product.quantity<=0)))throw Error('El detalle de productos no está disponible.');
          return {kind,key:item.source.key,sourceHash:item.sourceHash,label:item.label,detail:item.detail,
            products:products.map(({name,quantity})=>({name,quantity}))};
        });
        if(new Set(items.map(identity)).size!==items.length)throw Error('La consulta repitió orígenes de compra.');
        visible.clear();
        for(const item of items)visible.set(identity(item),item);
        return {items,nextCursor:page.nextCursor??null};
      }catch(error){if(!active()||listing!==controller)return null;throw error;}
    }
    function choose(item,checked){
      if(!active()||applying||committed||unknown)return false;
      const id=identity(item),candidate=visible.get(id);
      if(candidate!==item)return false;
      if(checked){
        if(!selected.has(id)&&selected.size>=maxSources)throw Error('Alcanzaste el máximo de orígenes por preparación.');
        selected.set(id,candidate);
      }else selected.delete(id);
      return true;
    }
    async function apply(){
      if(!active()||applying||committed)return null;
      if(unknown)throw Object.assign(Error('Revisá la preparación antes de repetir.'),{outcome:'unknown'});
      if(!selected.size)throw Error('Elegí al menos un origen.');
      applying=true;listing?.abort();listing=null;
      try{
        const sources=[...selected.values()].map(({kind,key,sourceHash})=>({kind,key,sourceHash}));
        const saved=await source.apply({preparationKey,expectedPreparationHash,sources});
        if(saved?.committed!==true||!key(saved.preparationKey)||(preparationKey&&saved.preparationKey!==preparationKey)){
          throw Object.assign(Error('No se pudo confirmar el guardado. Revisá la preparación antes de repetir.'),{outcome:'unknown'});
        }
        committed=true;
        return active()?saved:null;
      }catch(error){if(error?.outcome!=='rejected')unknown=true;throw error;}
      finally{applying=false;}
    }
    function has(item){return selected.has(identity(item));}
    return {list,choose,apply,close,has,count:()=>selected.size};
  }
  function open({source,current,preparationKey=null,onSaved,document=root.document}){
    const session=create({source,current,preparationKey});
    const dialog=document.createElement('dialog'),opener=document.activeElement;
    dialog.className='sv-catalog-picker sv-purchase-gather';
    dialog.setAttribute('data-purchase-gather','');
    dialog.setAttribute('aria-label',preparationKey?'Sumar a la preparación':'Reunir para comprar');
    dialog.innerHTML='<header><h2></h2><button type="button" class="btn" data-close>Cerrar</button></header><nav aria-label="Origen de compra"><button type="button" class="btn" data-sale>Detalle de ventas</button><button type="button" class="btn" data-budget>Presupuestos</button></nav><p data-hint></p><div class="sv-catalog-picker-results" data-results></div><button type="button" class="btn" data-more hidden>Ver más</button><p role="status"></p><footer><button type="button" class="btn" data-cancel>Cancelar</button><button type="button" class="btn btn-primary" data-save></button></footer>';
    const find=selector=>dialog.querySelector(selector),results=find('[data-results]'),status=find('[role=status]');
    const save=find('[data-save]'),more=find('[data-more]'),sale=find('[data-sale]'),budget=find('[data-budget]');
    const events=['sisventas:session-ended','sisventas:session-changed','sisventas:role-changed','sisventas:page-changed'];
    let kind,turn=0,cursor=null,closed=false,saving=false;
    function updateAction(){
      save.textContent=preparationKey?'Sumar a la preparación':session.count()>1?'Reunir para comprar':'Preparar compra';
    }
    function close(){
      if(closed)return;
      closed=true;session.close();
      for(const event of events)document.removeEventListener(event,close);
      dialog.close();dialog.remove();
      if(opener?.isConnected)opener.focus({preventScroll:true});
    }
    async function show(next,after=null){
      if(closed||saving)return;
      const generation=++turn;kind=next;cursor=null;
      sale.setAttribute('aria-pressed',String(kind==='sale'));budget.setAttribute('aria-pressed',String(kind==='budget'));
      find('[data-hint]').textContent=kind==='budget'?'Los productos de presupuestos se compran para stock general.':'Elegí las ventas que querés preparar juntas.';
      results.replaceChildren();more.hidden=true;status.textContent='Consultando orígenes…';
      try{
        const page=await session.list(kind,after);
        if(!page||closed||generation!==turn)return;
        cursor=page.nextCursor;more.hidden=!cursor;
        for(const [index,item] of page.items.entries()){
          const row=document.createElement('div');row.className='sv-gather-candidate';
          const label=document.createElement('label'),check=document.createElement('input');
          check.type='checkbox';check.checked=session.has(item);
          check.onchange=()=>{try{if(!session.choose(item,check.checked))check.checked=session.has(item);updateAction();status.textContent=session.count()+' seleccionados';}
            catch(error){check.checked=session.has(item);status.textContent=error.message;}};
          const text=document.createElement('span');text.textContent=item.label+' · '+item.detail;label.append(check,text);
          const info=document.createElement('button'),preview=document.createElement('div');
          info.type='button';info.className='btn btn-icon';info.textContent='ⓘ';
          preview.className='sv-gather-products';
          info.setAttribute('aria-label','Ver productos de '+item.label);
          const previewId='purchase-gather-products-'+generation+'-'+index;
          preview.setAttribute('id',previewId);
          info.setAttribute('aria-controls',previewId);
          const lines=document.createElement('ul');
          for(const product of item.products){
            const line=document.createElement('li');
            line.textContent=product.name+(product.quantity===null?'':' × '+product.quantity);
            lines.append(line);
          }
          if(item.products.length)preview.append(lines);
          else preview.textContent='Este origen no tiene productos para mostrar.';
          let pinned=false,hovered=false,focused=false;
          function reveal(){const visible=pinned||hovered||focused;preview.hidden=!visible;info.setAttribute('aria-expanded',String(visible));}
          info.onpointerenter=event=>{if(event.pointerType==='mouse'){hovered=true;reveal();}};
          info.onpointerleave=()=>{hovered=false;reveal();};
          info.onfocus=()=>{if(info.matches(':focus-visible')){focused=true;reveal();}};
          info.onblur=()=>{focused=false;reveal();};
          info.onclick=()=>{pinned=!pinned;if(!pinned){hovered=false;focused=false;}reveal();};
          info.onkeydown=event=>{if(event.key==='Escape'&&!preview.hidden){event.preventDefault();event.stopPropagation();pinned=hovered=focused=false;reveal();}};
          reveal();
          row.append(label,info,preview);results.append(row);
        }
        status.textContent=page.items.length?session.count()+' seleccionados':page.nextCursor?'No hay orígenes disponibles en esta página. Usá Ver más.':'No hay orígenes disponibles.';
      }catch(error){if(!closed&&generation===turn)status.textContent=error.message;}
    }
    find('h2').textContent=dialog.getAttribute('aria-label');
    find('[data-close]').onclick=close;find('[data-cancel]').onclick=close;
    sale.onclick=()=>void show('sale');budget.onclick=()=>void show('budget');more.onclick=()=>void show(kind,cursor);
    updateAction();
    save.onclick=async()=>{
      if(saving||closed)return;
      saving=true;save.disabled=true;status.textContent='Guardando selección…';
      let saved;
      try{saved=await session.apply();}
      catch(error){if(!closed)status.textContent=error.outcome==='unknown'?'No se pudo confirmar el guardado. Verificá la preparación antes de repetir.':error.message;}
      finally{saving=false;if(!closed)save.disabled=false;}
      if(saved&&!closed){close();try{await onSaved(saved);}catch(_){root.notify?.('La preparación se guardó. Volvé a abrirla desde Compras.');}}
    };
    dialog.addEventListener('keydown',event=>{
      if(event.key!=='Tab')return;
      const focusable=[...dialog.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')].filter(node=>!node.disabled&&node.getAttribute('tabindex')!=='-1'&&node.getClientRects().length&&!node.closest('[hidden],[inert]'));
      if(!focusable.length){event.preventDefault();return;}
      const first=focusable[0],last=focusable[focusable.length-1],active=document.activeElement;
      if(event.shiftKey&&(active===first||!dialog.contains(active))){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&(active===last||!dialog.contains(active))){event.preventDefault();first.focus();}
    });
    dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
    for(const event of events)document.addEventListener(event,close);
    document.body.append(dialog);dialog.showModal();void show('sale');
    return {close};
  }
  if(typeof module==='object'&&module.exports)module.exports={create,createClient,open};
  else root.SVPurchaseGatherSources={create,createClient,open};
})(typeof window==='object'?window:globalThis);
