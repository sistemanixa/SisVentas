(function(root,factory){
  'use strict';
  const api=factory(typeof module==='object'&&module.exports?require('./commercial-money.v1'):root.SVCommercialMoney);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVProductPicker=api;
})(typeof window==='object'?window:null,function(money){
  'use strict';
  const displayName=value=>typeof value==='string'&&value.trim().length>0&&value.length<=512;
  const key=value=>typeof value==='string'&&value.length>0&&value.length<=256;
  const technical=value=>key(value)&&/^[A-Za-z0-9_-]+$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
  const fields=(value,names)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(name=>names.includes(name));
  const copy=value=>structuredClone(value);
  function fingerprint(value){
    if(value===null||typeof value==='string'||typeof value==='boolean'||Number.isFinite(value))return JSON.stringify(value);
    if(Array.isArray(value))return '['+value.map(fingerprint).join(',')+']';
    if(value&&typeof value==='object'&&[null,Object.prototype].includes(Object.getPrototypeOf(value))){
      return '{'+Object.keys(value).sort().map(name=>JSON.stringify(name)+':'+fingerprint(value[name])).join(',')+'}';
    }
    throw new TypeError('El contexto debe contener datos comparables.');
  }
  function decimal(value){
    if(typeof value!=='string'&&typeof value!=='number')throw new TypeError('Importe inválido.');
    return money.decimal(value);
  }
  function quote(value,policy){
    if(!fields(value,['amount','currency','basis','rate','rateKind'])||!policy.currencies?.includes(value.currency)||!policy.bases?.includes(value.basis)||
      (value.rate!==undefined)!==(value.rateKind!==undefined)||
      (value.rate!==undefined&&(!policy.rateKinds?.includes(value.rateKind)||decimal(value.rate).n<=0n))||
      decimal(value.amount).n<0n)throw new TypeError('La cotización no es válida.');
    return copy(value);
  }
  function identity(row){return JSON.stringify([row.productKey,row.offerKey??null]);}
  function displayed(row,policy){
    let price=null;
    if(policy.quotePolicy!=='none'&&row.indicativeQuote!=null)try{price=quote(row.indicativeQuote,policy);}catch(_){/* Sin importe indicativo verificable. */}
    return {unit:key(row.unit)?row.unit:null,quote:price,code:row.code,name:row.offerKey?null:row.name};
  }
  function sameDecimal(a,b){const x=decimal(a),y=decimal(b);return x.n*y.d===y.n*x.d;}
  function samePrice(a,b){
    const x=a.quote,y=b.quote;
    return a.unit===b.unit&&(x===null||y===null?x===y:
      x.currency===y.currency&&x.basis===y.basis&&x.rateKind===y.rateKind&&sameDecimal(x.amount,y.amount)&&
      (x.rate===undefined?y.rate===undefined:y.rate!==undefined&&sameDecimal(x.rate,y.rate)));
  }

  function createProductPicker({source,quotePolicyByConsumer,incorporationByConsumer={},pageSize=25}){
    if(typeof source?.search!=='function'||typeof source.verify!=='function'||!Number.isInteger(pageSize)||pageSize<1||pageSize>50||
      !quotePolicyByConsumer||typeof quotePolicyByConsumer!=='object')throw new TypeError('Fuente o política de productos inválida.');
    const quotePolicies=new Map(Object.entries(copy(quotePolicyByConsumer)));
    const bindings=new Map(Object.entries(incorporationByConsumer));
    if([...bindings].some(([consumer,validate])=>!quotePolicies.has(consumer)||typeof validate!=='function'))throw new TypeError('Contrato de incorporación inválido.');
    if(!quotePolicies.size||[...quotePolicies].some(([consumer,policy])=>!['required','none','optional'].includes(policy?.quotePolicy)||(policy.quotePolicy==='optional'&&consumer!=='compra-manual')||
      (policy.quotePolicy!=='none'&&[policy.bases,policy.currencies].some(values=>!Array.isArray(values)||!values.length||!values.every(key)))||
      (policy.rateKinds!==undefined&&(!Array.isArray(policy.rateKinds)||!policy.rateKinds.every(key)))))throw new TypeError('Política de cotización inválida.');
    return {openProductPicker};

    function openProductPicker({consumer,captureContext,getContext,onAdd}){
      if(!key(consumer)||typeof captureContext!=='function'||typeof getContext!=='function'||typeof onAdd!=='function')throw new TypeError('Selector inválido.');
      if(Object.prototype.toString.call(onAdd)==='[object AsyncFunction]')throw new TypeError('La incorporación debe ser síncrona.');
      const quotePolicy=quotePolicies.get(consumer);
      const binding=bindings.get(consumer);
      if(!quotePolicy)throw new TypeError('Consumidor sin política de cotización.');
      function capture(){
        const authority=captureContext(),options=getContext();
        if(!authority||authority.allowed!==true||!Number.isSafeInteger(authority.epoch)||authority.epoch<0||!options)throw new Error('El contexto de selección dejó de estar disponible.');
        return copy({authority,options});
      }
      const context=capture(),scope=fingerprint(context),offers=new Map(),references=new Map(),cursors=new Set();
      const {productKey,method}=context.options;
      const targetedOffers=consumer==='compra-exterior'&&technical(productKey)&&['local','exterior'].includes(method);
      const providerCatalog=consumer==='compra-manual'&&technical(context.options.providerKey);
      let closed=false,query='',filters={},searchTask=null,nextCursor=null,selection=null;
      function close(){
        if(closed)return;
        closed=true;searchTask?.abort();selection?.controller?.abort();
        offers.clear();references.clear();cursors.clear();searchTask=null;selection=null;nextCursor=null;
      }
      function current(){
        if(closed)return false;
        try{if(fingerprint(capture())===scope)return true;}catch(_){/* Contexto retirado. */}
        close();return false;
      }
      async function page(cursor){
        const task=new AbortController();searchTask=task;
        const active=()=>searchTask===task&&current();
        const limit=query? pageSize : Math.min(pageSize,25);
        try{
          const result=await source.search({consumer,context:copy(context),query,cursor,limit,filters:copy(filters),signal:task.signal});
          if(!active())return {status:'discarded'};
          if(!Array.isArray(result?.items)||result.items.length>limit||
            (result.nextCursor!=null&&(!key(result.nextCursor)||cursors.has(result.nextCursor))))throw new TypeError('La página de productos no es válida.');
          const items=result.items.map(row=>{
            if(!fields(row,['productKey','code','name','image','offerKey','unit','indicativeQuote'])||!technical(row.productKey)||!key(row.code)||!displayName(row.name)||(row.offerKey!=null&&!technical(row.offerKey)))throw new TypeError('Producto inválido.');
            if(targetedOffers&&(row.productKey!==productKey||!technical(row.offerKey)))throw new TypeError('La oferta no corresponde al producto.');
            return copy(row);
          });
          const identities=items.map(identity);
          if(new Set(identities).size!==identities.length||identities.some(id=>offers.has(id)))throw new TypeError('La página repite productos ya visibles.');
          nextCursor=result.nextCursor??null;
          if(nextCursor)cursors.add(nextCursor);
          for(const row of items){
            const resultRef=Object.freeze({}),id=identity(row);
            const baseline=displayed(row,quotePolicy);
            row.indicativeQuote=copy(baseline.quote);
            offers.set(id,baseline);references.set(resultRef,{id,productKey:row.productKey,offerKey:row.offerKey??null});row.resultRef=resultRef;
          }
          return {status:'results',items,hasMore:nextCursor!==null};
        }catch(error){if(!active())return {status:'discarded'};throw error;}
        finally{if(searchTask===task)searchTask=null;}
      }
      function search(input,criteria={}){
        if(!current())return Promise.resolve({status:'discarded'});
        if(typeof input!=='string'||input.length>160)throw new TypeError('Búsqueda inválida.');
        if(!fields(criteria,['field','category','brand'])||
          (criteria.field!==undefined&&!['principales','todo','nombre','marca','codigo','descripcion','proveedor','categoria'].includes(criteria.field))||
          ['category','brand'].some(name=>criteria[name]!==undefined&&(!key(criteria[name])||criteria[name].length>100)))throw new TypeError('Filtros de búsqueda inválidos.');
        clearSearch();
        filters=copy(criteria);query=input.trim();
        return page(null);
      }
      function loadMore(){
        if(!current())return Promise.resolve({status:'discarded'});
        if((!query&&!targetedOffers&&!providerCatalog)||searchTask||nextCursor===null)return Promise.resolve({status:'ignored'});
        return page(nextCursor);
      }
      async function verify(attempt,baseline){
        const task=new AbortController();attempt.controller=task;attempt.review=null;
        const active=()=>selection===attempt&&current();
        try{
          const {productKey,offerKey}=attempt;
          const row=await source.verify({consumer,context:copy(context),productKey,...(offerKey?{offerKey}:{}),signal:task.signal});
          if(!active())return {status:'discarded'};
          const allowed=['selection','code','name','unit','quote','checkedAt'];
          if(binding)allowed.push('incorporation');
          if(!fields(row,allowed)||!fields(row.selection,['productKey','offerKey'])||
            row.selection.productKey!==productKey||(offerKey&&(row.selection.offerKey??null)!==offerKey)||!key(row.code)||!key(row.name)||!key(row.unit)||
            (row.selection.offerKey!=null&&!technical(row.selection.offerKey))||row.quote===undefined||
            !Number.isSafeInteger(row.checkedAt)||row.checkedAt<=0)throw new Error('La selección ya no está disponible.');
          if(quotePolicy.quotePolicy==='required'&&row.quote===null)throw new Error('No hay un precio verificado para este producto.');
          if(quotePolicy.quotePolicy==='none'&&row.quote!==null)throw new Error('Este flujo no admite una cotización.');
          const price={unit:row.unit,quote:row.quote===null?null:quote(row.quote,quotePolicy)};
          const dto=copy(row),verifiedOffer=row.selection.offerKey??null;
          const line=binding?binding(dto,dto.incorporation,copy(context.options)):undefined;
          const bindingStamp=binding?fingerprint(line):null;
          const priceChanged=(baseline.unit!==null&&baseline.unit!==price.unit)||!samePrice({...baseline,unit:baseline.unit??price.unit},price);
          const detailsChanged=(baseline.offerKey??null)!==verifiedOffer||(baseline.bindingStamp!==undefined&&baseline.bindingStamp!==bindingStamp);
          const identityChanged=baseline.code!==row.code||(baseline.name!==null&&baseline.name!==row.name);
          if(priceChanged||detailsChanged||identityChanged){
            const reviewRef=Object.freeze({});
            attempt.review={...price,code:row.code,name:row.name,offerKey:verifiedOffer,bindingStamp,reviewRef};attempt.offerKey=verifiedOffer;
            return {status:'review',item:dto,reviewRef,review:{selection:dto.selection,prior:copy(baseline.quote),current:copy(price.quote),checkedAt:dto.checkedAt,priceChanged,detailsChanged,identityChanged}};
          }
          attempt.adding=true;
          searchTask?.abort();searchTask=null;
          offers.clear();references.clear();cursors.clear();nextCursor=null;
          try{
            const result=onAdd(dto,line);
            if(result&&typeof result.then==='function'){
              Promise.resolve(result).catch(()=>{});
              throw new TypeError('La incorporación debe ser síncrona.');
            }
          }
          catch(cause){throw Object.assign(new Error('No se pudo confirmar si el producto se incorporó. Revisá el documento.',{cause}),{code:'PRODUCT_ADD_UNCONFIRMED'});}
          return {status:'added'};
        }catch(error){if(!attempt.adding&&!active())return {status:'discarded'};throw error;}
        finally{if(selection===attempt&&!attempt.review)selection=null;}
      }
      function select(resultRef){
        if(!current())return Promise.resolve({status:'discarded'});
        if(selection)return Promise.resolve({status:'ignored'});
        const item=references.get(resultRef),baseline=item&&offers.get(item.id);
        if(!baseline)throw new Error('Elegí un producto de los resultados vigentes.');
        const {productKey,offerKey}=item;
        selection={productKey,offerKey};
        return verify(selection,{...baseline,offerKey,...(quotePolicy.quotePolicy==='none'?{quote:null}:{})});
      }
      function acceptReview(reviewRef){
        if(!current())return Promise.resolve({status:'discarded'});
        if(!selection?.review||selection.review.reviewRef!==reviewRef)return Promise.resolve({status:'ignored'});
        return verify(selection,selection.review);
      }
      function cancelSelection(){if(selection?.adding)return;selection?.controller?.abort();selection=null;}
      function clearSearch(){
        cancelSelection();searchTask?.abort();searchTask=null;
        offers.clear();references.clear();cursors.clear();nextCursor=null;query='';filters={};
      }
      return {search,loadMore,select,acceptReview,cancelSelection,clearSearch,close,targetedOffers};
    }
  }
  return {createProductPicker};
});
