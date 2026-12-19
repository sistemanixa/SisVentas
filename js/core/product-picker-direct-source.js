(function(root){
  'use strict';
  const INTERNAL='sv_product_picker_search/v1';
  const DIRECT=new Set(['venta','presupuesto','asistente','kits','ot-adicional','ot-correccion','stock-oficina']);
  const PROJECTED=new Set(['compra-manual','compra-exterior','distribuidora-comprobante','distribuidora-lista','relevamientos']);
  const FIELDS=['principales','todo','nombre','marca','codigo','descripcion','proveedor','categoria'];
  const STOP=/^(de|del|la|las|el|los|con|y|para|un|una)$/;
  const MAX_BYTES=256*1024;
  const key=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)&&!['__proto__','prototype','constructor'].includes(value);
  const normalize=value=>String(value??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ').trim();
  function fail(code,message){return Object.assign(Error(message),{code:'SV_PRODUCT_PICKER_'+code});}
  function stable(value){
    if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
    if(value&&typeof value==='object')return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
    return JSON.stringify(value);
  }
  function query(value){
    if(typeof value!=='string'||value.length>160||/[\u0000-\u001f\u007f]/.test(value))throw fail('INPUT','Búsqueda inválida.');
    const terms=normalize(value).split(' ').filter(word=>word&&!STOP.test(word));
    const anchor=terms.find(word=>word.length>=3);
    if(terms.length&&!anchor)throw fail('INPUT','Escribí al menos 3 caracteres.');
    const gram=anchor?Array.from(new TextEncoder().encode(anchor.slice(0,3)),byte=>byte.toString(16).padStart(2,'0')).join(''):null;
    return {terms,gram};
  }
  function eligible(row,consumer,options){
    return row?.active===true&&(!['ot-adicional','ot-correccion','stock-oficina'].includes(consumer)||row.labor===false)&&
      (!options.itemType||options.itemType==='all'||options.itemType===(row.labor?'labor':'product'));
  }
  function matches(row,q,filters,identityOnly){
    const {field='principales',category='',brand=''}=filters;
    if(!FIELDS.includes(field)||[category,brand].some(value=>typeof value!=='string'||value.length>160))throw fail('INPUT','Filtros inválidos.');
    const fields=identityOnly?{principales:normalize(row.code+' '+row.name),codigo:normalize(row.code),nombre:normalize(row.name)}:row.fields;
    if(typeof fields?.[field]!=='string')throw fail('INPUT','Campo de búsqueda inválido.');
    return (!category||row.category===category.trim().toUpperCase())&&(!brand||row.brand===brand.trim().toUpperCase())&&q.terms.every(word=>(globalThis.SVSmartSearch?.contains(fields[field], word) ?? fields[field].includes(word)));
  }
  function combineSignals(signals){
    if(typeof AbortSignal.any==='function')return{signal:AbortSignal.any(signals),dispose(){}};
    const controller=new AbortController(),listeners=[];
    for(const signal of signals){if(controller.signal.aborted)break;if(signal.aborted){controller.abort(signal.reason);break;}const abort=()=>controller.abort(signal.reason);signal.addEventListener('abort',abort,{once:true});listeners.push([signal,abort]);}
    return{signal:controller.signal,dispose(){for(const [signal,abort]of listeners)signal.removeEventListener('abort',abort);listeners.length=0;}};
  }
  function create({firebase,capture,verifyProduct,remote,compareKeys,modelHashes,now=Date.now,newCursor=()=>root.crypto.randomUUID(),requestMs=20000}){
    if([firebase?.get,capture,verifyProduct,compareKeys,newCursor].some(fn=>typeof fn!=='function')||
      !/^[a-f0-9]{64}$/.test(modelHashes?.internal??'')||!Number.isInteger(requestMs)||requestMs<1||requestMs>20000)throw TypeError('Fuente directa incompleta.');
    const cursors=new Map();
    async function withRequest(signal,task,verify){
      const deadline=new AbortController(),composed=signal?combineSignals([signal,deadline.signal]):null,combined=composed?composed.signal:deadline.signal;
      combined.throwIfAborted();
      const timer=setTimeout(()=>deadline.abort(Object.assign(Error('La consulta demoró demasiado.'),{code:'PRODUCT_QUERY_TIMEOUT'})),requestMs);
      let cancel;
      const interrupted=new Promise((_resolve,reject)=>{cancel=()=>reject(combined.reason);});
      combined.addEventListener('abort',cancel,{once:true});
      let bytes=0,originals=0;
      async function read(path,options={}){
        combined.throwIfAborted();
        const result=await firebase.get(path,{...options,signal:combined});
        combined.throwIfAborted();
        if(!Number.isSafeInteger(result?.bytes)||result.bytes<0)throw fail('REVIEW','No se pudo validar el tamaño de la respuesta.');
        // Selection reads the original twice and at most one identity alias.
        // Retain the REST limit per record, independently of the index page.
        if(verify&&path.startsWith('sisventas/productos/')){
          if(++originals>3||result.bytes>1048576)throw fail('REVIEW','La ficha del producto excede el tamaño permitido.');
        }else if((bytes+=result.bytes)>MAX_BYTES)throw fail('REVIEW','La consulta supera el límite de lectura.');
        return result;
      }
      read.remaining=()=>MAX_BYTES-bytes;
      try{return await Promise.race([task(read,combined),interrupted]);}
      finally{clearTimeout(timer);combined.removeEventListener('abort',cancel);composed?.dispose();}
    }
    async function contextFor(request,read,signal){
      const scope=await capture({consumer:request.consumer,context:request.context,read,signal});
      signal.throwIfAborted();
      if(!key(scope?.uid)||!scope.options||typeof scope.snapshot!=='string')throw fail('DENIED','La sesión cambió.');
      return scope;
    }
    async function assertCurrent(request,before,read,signal){
      if(stable(await contextFor(request,read,signal))!==stable(before))throw fail('CHANGED','La sesión o el formulario cambió.');
    }
    async function index(read){
      const {value}=await read(INTERNAL+'/config');
      if(value?.schema!==1||value.ready!==true||!key(value.generation)||value.modelHash!==modelHashes.internal)throw fail('NOT_READY','La búsqueda todavía no está lista.');
      return value;
    }
    function remember(binding,last){
      for(const [id,item] of cursors)if(item.expires<=now()||cursors.size>=64)cursors.delete(id);
      const id=newCursor();
      if(!key(id)||cursors.has(id))throw fail('REVIEW','Volvé a iniciar la búsqueda.');
      cursors.set(id,{binding,last,expires:now()+300000});
      return id;
    }
    async function directSearch(request,read,signal){
      const {consumer,limit,cursor,filters={}}=request,q=query(request.query);
      if(!Number.isInteger(limit)||limit<1||limit>50)throw fail('INPUT','Límite de búsqueda inválido.');
      const scope=await contextFor(request,read,signal);
      const options={...scope.options,...filters},config=await index(read);
      const reserve=MAX_BYTES-read.remaining(); // repeat scope and config before returning
      const binding=stable([consumer,request.context,request.query,filters,limit,scope,config.generation]);
      const prior=cursor==null?null:cursors.get(cursor);
      if(cursor!=null&&(!prior||prior.expires<=now()||prior.binding!==binding))throw fail('CHANGED','Volvé a iniciar la búsqueda.');
      const last=prior?.last, count=Math.min(limit,q.gram?50:25);
      const path=q.gram?INTERNAL+'/grams/'+q.gram:INTERNAL+'/rows';
      const fetchLimit=q.gram?Math.min(52,count+1+(last?1:0)):Math.min(25,count+1+(last?1:0));
      const {value}=await read(path,{query:{limitToFirst:fetchLimit,...(last?{startAt:last}:{})}});
      const keys=Object.keys(value||{}).sort(compareKeys).filter(k=>!last||compareKeys(k,last)>0);
      if(keys.some(k=>!key(k)||q.gram&&value[k]!==true))throw fail('REVIEW','La búsqueda requiere revisión.');
      const candidates=keys.slice(0,count);
      const rows=q.gram?[]:candidates.map(k=>value[k]);
      if(q.gram){
        while(rows.length<candidates.length){
          const from=rows.length;
          // Leave room for full index rows and the final authority checks.
          const room=Math.floor((read.remaining()-reserve)/(32*1024));
          if(from&&room<1)break;
          const width=Math.max(1,Math.min(6,room));
          const batch=await Promise.all(candidates.slice(from,from+width).map(k=>read(INTERNAL+'/rows/'+k)));
          rows.push(...batch.map(item=>item.value));
        }
      }
      const items=[];
      rows.forEach((row,i)=>{
        if(row==null)return;
        if(row.schema!==1||row.productKey!==candidates[i])throw fail('REVIEW','La búsqueda requiere revisión.');
        if(!eligible(row,consumer,options)||!matches(row,q,options,scope.identityOnly===true))return;
        items.push({productKey:row.productKey,code:row.code,name:row.name,unit:row.unit});
      });
      await assertCurrent(request,scope,read,signal);
      if(stable(await index(read))!==stable(config))throw fail('CHANGED','La búsqueda cambió.');
      if(prior)cursors.delete(cursor);
      return {items,nextCursor:q.gram&&keys.length>rows.length?remember(binding,candidates[rows.length-1]):null};
    }
    async function directVerify(request,read,signal){
      const {consumer,productKey,offerKey}=request;
      if(!key(productKey)||offerKey!=null)throw fail('INPUT','Selección inválida.');
      const scope=await contextFor(request,read,signal);
      const original=await read('sisventas/productos/'+productKey);
      if(original.value==null)throw fail('UNAVAILABLE','El producto ya no está disponible.');
      const dto=await verifyProduct({consumer,scope,productKey,original:original.value,checkedAt:original.checkedAt,read,signal});
      signal.throwIfAborted();
      if(dto?.selection?.productKey!==productKey)throw fail('REVIEW','La identidad del producto requiere revisión.');
      await assertCurrent(request,scope,read,signal);
      const latest=await read('sisventas/productos/'+productKey);
      if(stable(latest.value)!==stable(original.value))throw fail('CHANGED','El producto cambió. Volvé a seleccionarlo.');
      return {...dto,checkedAt:latest.checkedAt};
    }
    function dispatch(action,request){
      if(DIRECT.has(request.consumer))return withRequest(request.signal,(read,signal)=>
        action==='search'?directSearch(request,read,signal):directVerify(request,read,signal),action==='verify');
      if(PROJECTED.has(request.consumer)&&typeof remote?.[action]==='function')return remote[action](request);
      throw fail('DENIED','Este flujo no está disponible.');
    }
    return Object.freeze({search:request=>dispatch('search',request),verify:request=>dispatch('verify',request),
      referenceOT(request){if(typeof remote?.referenceOT!=='function')throw fail('DENIED','La referencia de OT no está disponible.');return remote.referenceOT(request);}});
  }
  if(typeof module==='object'&&module.exports)module.exports={create};
  else root.SVProductPickerDirectSource={create};
})(typeof globalThis==='object'?globalThis:this);
