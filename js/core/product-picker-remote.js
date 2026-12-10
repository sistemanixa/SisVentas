(function(root){
  'use strict';
  const MAX_RESPONSE_BYTES=256*1024;
  const ERROR_STATUS={
    SV_PRODUCT_PICKER_UNAVAILABLE:[404,409,410],
    SV_PRODUCT_PICKER_PRICE:[400,409,422],
    SV_PRODUCT_PICKER_CHANGED:[409,412],
    SV_PRODUCT_PICKER_PROVIDER_MISSING:[409],
    SV_PRODUCT_PICKER_NOT_READY:[409,503],
    SV_PRODUCT_PICKER_INPUT:[400,422],
    SV_PRODUCT_PICKER_REVIEW:[409,422],
    SV_PRODUCT_PICKER_DENIED:[401,403],
    SV_PRODUCT_PICKER_REMOTE:[500,502,503,504]
  };
  function responseError(status,data){
    let code=data?.code;
    if(typeof code!=='string'||!Object.hasOwn(ERROR_STATUS,code)||!ERROR_STATUS[code].includes(status)){
      code=status===401||status===403?'SV_PRODUCT_PICKER_DENIED':status===429?'PRODUCT_QUERY_RATE_LIMIT':'SV_PRODUCT_PICKER_REMOTE';
    }
    return Object.assign(new Error(code==='SV_PRODUCT_PICKER_DENIED'?'La consulta autorizada de productos no está disponible.':'No se pudo completar la consulta de productos.'),{code});
  }
  function combineSignals(signals){
    if(typeof AbortSignal.any==='function')return{signal:AbortSignal.any(signals),dispose(){}};
    const controller=new AbortController(),listeners=[];
    for(const signal of signals){if(controller.signal.aborted)break;if(signal.aborted){controller.abort(signal.reason);break;}const abort=()=>controller.abort(signal.reason);signal.addEventListener('abort',abort,{once:true});listeners.push([signal,abort]);}
    return{signal:controller.signal,dispose(){for(const [signal,abort]of listeners)signal.removeEventListener('abort',abort);listeners.length=0;}};
  }
  function create({baseUrl,searchPath='/productos/selector/buscar',verifyPath='/productos/selector/verificar',referenceOTPath='/productos/selector/referencia-ot',projectContext,requestMs=20000,fetchImpl=root.fetch?.bind(root),headers=root.SVServiceAuth?.headers?.bind(root.SVServiceAuth)}){
    const base=new URL(baseUrl);
    if(!['http:','https:'].includes(base.protocol)||base.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(base.hostname)||
      base.username||base.password||base.search||base.hash||typeof fetchImpl!=='function'||typeof headers!=='function'||typeof projectContext!=='function')throw new TypeError('Fuente remota no configurada.');
    function endpoint(route){
      if(typeof route!=='string'||!/^\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(route))throw new TypeError('Ruta del selector inválida.');
      return base.href.replace(/\/$/,'')+route;
    }
    const searchUrl=endpoint(searchPath),verifyUrl=endpoint(verifyPath),referenceOTUrl=endpoint(referenceOTPath);
    if(new Set([searchUrl,verifyUrl,referenceOTUrl]).size!==3)throw new TypeError('Rutas del selector inválidas.');
    if(!Number.isInteger(requestMs)||requestMs<1||requestMs>20000)throw new TypeError('Plazo del selector inválido.');
    async function request(url,body,callerSignal){
      const deadline=new AbortController();
      const composed=callerSignal?combineSignals([callerSignal,deadline.signal]):null;
      const signal=composed?composed.signal:deadline.signal;
      signal.throwIfAborted();
      const timer=setTimeout(()=>deadline.abort(Object.assign(new Error('La consulta de productos demoró demasiado. Volvé a intentar.'),{code:'PRODUCT_QUERY_TIMEOUT'})),requestMs);
      let rejectAbort,reader;
      const aborted=new Promise((_resolve,reject)=>{rejectAbort=()=>reject(signal.reason);});
      signal.addEventListener('abort',rejectAbort,{once:true});
      try{
        const auth=await Promise.race([headers({'Content-Type':'application/json'}),aborted]);
        signal.throwIfAborted();
        const response=await Promise.race([fetchImpl(url,{method:'POST',headers:auth,body:JSON.stringify(body),cache:'no-store',redirect:'error',credentials:'omit',signal}),aborted]);
        signal.throwIfAborted();
        if(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||
          Number(response.headers.get('content-length'))>MAX_RESPONSE_BYTES||!response.body){
          void response.body?.cancel().catch(()=>{});
          if(!response.ok)throw responseError(response.status);
          throw new Error('La respuesta del servicio de productos no es válida.');
        }
        reader=response.body.getReader();
        const decoder=new TextDecoder('utf-8',{fatal:true});
        let bytes=0,json='';
        for(;;){
          const chunk=await Promise.race([reader.read(),aborted]);
          signal.throwIfAborted();
          if(chunk.done)break;
          bytes+=chunk.value.byteLength;
          if(bytes>MAX_RESPONSE_BYTES)throw new Error('La respuesta de productos supera el tamaño permitido.');
          json+=decoder.decode(chunk.value,{stream:true});
        }
        let data;
        try{data=JSON.parse(json+decoder.decode());}catch(_){
          if(!response.ok)throw responseError(response.status);
          throw new Error('La respuesta del servicio de productos no es válida.');
        }
        if(!response.ok)throw responseError(response.status,data);
        if(!data||Array.isArray(data)||data.ok!==true)throw new Error('El servidor no confirmó la consulta de productos.');
        const {ok,...result}=data;
        return result;
      }finally{
        clearTimeout(timer);
        signal.removeEventListener('abort',rejectAbort);
        composed?.dispose();
        void reader?.cancel().catch(()=>{});
      }
    }
    return {
      search({consumer,context,query,cursor,limit,filters={},signal}){
        return request(searchUrl,{consumer,context:projectContext(consumer,{...context.options,...filters}),query,cursor,limit},signal);
      },
      verify({consumer,context,productKey,offerKey,signal}){
        return request(verifyUrl,{consumer,context:projectContext(consumer,context.options),productKey,...(offerKey?{offerKey}:{})},signal);
      },
      async referenceOT({otKey,rowIndex,signal}){
        if(typeof otKey!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(otKey)||['__proto__','constructor','prototype'].includes(otKey)||
          !Number.isSafeInteger(rowIndex)||rowIndex<0)throw new TypeError('Referencia de OT inválida.');
        const result=await request(referenceOTUrl,{otKey,rowIndex},signal);
        signal?.throwIfAborted();
        if(result.otKey!==otKey||result.rowIndex!==rowIndex)throw new Error('La referencia recibida no corresponde al renglón de OT.');
        return result;
      }
    };
  }
  const api={create};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SVProductPickerRemote=api;
})(typeof window==='object'?window:globalThis);
