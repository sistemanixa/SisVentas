(function(root){
  'use strict';
  const key=value=>typeof value==='string'&&/^[-A-Za-z0-9_]{1,160}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
  const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
  const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
  const denied=()=>Error('Cambió tu sesión o permiso. Volvé a abrir Compras.');
  const invalid=()=>Error('El servicio no confirmó los orígenes. Volvé a consultar.');

  function create({root:app=root,fetchImpl=app.fetch?.bind(app),requestMs=20000}={}){
    if(!Number.isInteger(requestMs)||requestMs<1||requestMs>20000)throw TypeError('Plazo del servicio inválido.');
    const encoder=new TextEncoder();
    let direct;
    function directReader(){return direct||(direct=app.SVPurchaseGatherDirectSource.create({root:app,fetchImpl,requestMs}));}
    function session(){
      const user=app.fbAuth?.currentUser,uid=app.currentUserUid,role=app.currentRole,epoch=app._svOperacionesSesionEpoch??0;
      const revision=app.PERMISOS_ROLES?.[role]?.indiceRevision;
      if(!user||user.uid!==uid||!key(uid)||role!=='admin'||app._impersonacionOriginal||app.permisoModulo?.('balancecompra')!==true||
        !Number.isSafeInteger(epoch)||!Number.isSafeInteger(revision))return null;
      return {user,uid,epoch,revision};
    }
    function baseUrl(){
      try{
        const base=new URL(app.SISVENTAS_FUNCTIONS?.cotizadorProveedor);
        if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)return null;
        return base.href.replace(/\/$/,'');
      }catch(_){return null;}
    }
    function available(){
      return !!session()&&!!baseUrl()&&[fetchImpl,app.SVServiceAuth?.headers,app.SVPurchaseGatherSources?.createClient,
        app.SVPurchaseGatherBinding?.create,app.SVPurchaseCommercial?.gatherSources,app.SVPurchaseGatherDirectSource?.create].every(fn=>typeof fn==='function');
    }
    function bind(){
      if(!available())throw denied();
      const before=session(),base=baseUrl(),guard=app.svCapturarContextoOperacion?.();
      const current=()=>{
        const next=session();
        return !!next&&base===baseUrl()&&next.user===before.user&&next.uid===before.uid&&next.epoch===before.epoch&&
          next.revision===before.revision&&(!guard||guard());
      };
      async function post(route,payload,callerSignal){
        const body=JSON.stringify(payload);
        if(encoder.encode(body).byteLength>8192)throw invalid();
        if(!current())throw denied();
        const deadline=new AbortController();
        const signal=callerSignal?AbortSignal.any([callerSignal,deadline.signal]):deadline.signal;
        signal.throwIfAborted();
        const timer=setTimeout(()=>deadline.abort(Error('La consulta de Compras demoró demasiado. Volvé a intentar.')),requestMs);
        let reader,rejectAbort;
        const aborted=new Promise((_resolve,reject)=>{rejectAbort=()=>reject(signal.reason);});
        signal.addEventListener('abort',rejectAbort,{once:true});
        function check(){signal.throwIfAborted();if(!current())throw denied();}
        try{
          const headers=await Promise.race([app.SVServiceAuth.headers({'Content-Type':'application/json'}),aborted]);
          check();
          const response=await Promise.race([fetchImpl(base+route,{method:'POST',headers,body,signal,cache:'no-store',redirect:'error',credentials:'omit'}),aborted]);
          check();
          if(!response.ok||response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json'||
            Number(response.headers.get('content-length'))>256*1024||!response.body){
            void response.body?.cancel().catch(()=>{});
            if(response.status===401||response.status===403)throw denied();
            throw invalid();
          }
          reader=response.body.getReader();
          const decoder=new TextDecoder('utf-8',{fatal:true});
          let bytes=0,json='';
          for(;;){
            const chunk=await Promise.race([reader.read(),aborted]);check();
            if(chunk.done)break;
            bytes+=chunk.value.byteLength;
            if(bytes>256*1024)throw invalid();
            json+=decoder.decode(chunk.value,{stream:true});
          }
          try{return JSON.parse(json+decoder.decode());}catch(_){throw invalid();}
        }finally{clearTimeout(timer);signal.removeEventListener('abort',rejectAbort);void reader?.cancel().catch(()=>{});}
      }
      const remote={
        async list(input){
          if(!current())throw denied();
          const page=await directReader().list(input);
          if(!current())throw denied();
          return page;
        },
        async reuse({source}){
          if(!exact(source,['kind','key','sourceHash'])||source.kind!=='sale'||!key(source.key)||!hash(source.sourceHash))throw invalid();
          const data=await post('/compras/reunir/reutilizar',{source});
          if(!exact(data,['ok','committed','reused','preparationKey','preparationHash'])||data.ok!==true||data.committed!==true||
            data.reused!==true||!key(data.preparationKey)||!hash(data.preparationHash))throw invalid();
          const {ok,...result}=data;return result;
        }
      };
      async function prepareSources(input){
        const validKey=value=>key(value)&&value.length<=120;
        if(!exact(input,['preparationKey','expectedPreparationHash','sources'])||!(input.preparationKey===null||validKey(input.preparationKey))||!(input.preparationKey===null?input.expectedPreparationHash===null:hash(input.expectedPreparationHash))||!Array.isArray(input.sources)||input.sources.length<1||input.sources.length>20||Object.keys(input.sources).length!==input.sources.length)throw invalid();
        const identities=new Set();for(const source of input.sources){if(!exact(source,['kind','key','sourceHash'])||!['sale','budget'].includes(source.kind)||!validKey(source.key)||!hash(source.sourceHash)||identities.has(source.kind+':'+source.key))throw invalid();identities.add(source.kind+':'+source.key);}
        const api=app.SVPurchaseCommercial,sales=input.sources.filter(source=>source.kind==='sale'),tickets=new Map();
        if(sales.length&&[api?.capture,api?.execute,app.SVPurchaseSourceSnapshot?.digest].some(fn=>typeof fn!=='function'))throw invalid();
        if(sales.length&&input.preparationKey!==null){if(typeof api?.capture!=='function')throw invalid();const parent=await api.capture('sisventas/listas_materiales/'+input.preparationKey);if(!current())throw denied();if(parent.expectedHash!==input.expectedPreparationHash)throw Error('La preparación cambió. Volvé a consultar los orígenes.');}
        // Capture every selected sale before issuing the first explicit command.
        for(const source of sales){const ticket=await api.capture('sisventas/ventas/'+source.key);if(!current())throw denied();if(ticket.expectedHash!==source.sourceHash)throw Error('La venta cambió. Volvé a consultar los orígenes.');tickets.set(source.key,ticket);}
        if(sales.length&&api.hasPending?.())throw Error('Hay una compra pendiente. Verificá el mismo intento antes de continuar.');
        const sources=input.sources.map(source=>({...source}));
        for(const source of sources.filter(source=>source.kind==='sale')){
          if(!current())throw denied();
          const before=tickets.get(source.key),original=before.value;
          if(!original||original.eliminado||original.anulado||original.anulada||['instalado','con_garantia'].includes(String(original.estadoInst||'').toLowerCase()))throw invalid();
          if(!original.listaMaterialesId){
            const receipt=await api.execute('prepare-sale',{saleKey:source.key},before);if(!current())throw denied();
            if(receipt?.committed!==true||!key(receipt.operationId))throw Error('La preparación sigue pendiente. Verificá el mismo intento.');
            const after=await api.capture('sisventas/ventas/'+source.key);if(!current())throw denied();
            const expected={...original,listaMaterialesId:'venta_'+source.key,compraEstado:'preparacion',_svPurchaseOperation:receipt.operationId};
            const expectedHash=await app.SVPurchaseSourceSnapshot.digest(expected);if(!current())throw denied();
            if(after.expectedHash!==expectedHash)throw Error('La venta cambió durante la preparación. Volvé a consultar los orígenes.');
            source.sourceHash=after.expectedHash;
          }
        }
        // No business change, even on an already prepared sibling sale, is silently accepted.
        for(const source of sources.filter(source=>source.kind==='sale')){const fresh=await api.capture('sisventas/ventas/'+source.key);if(!current())throw denied();if(fresh.expectedHash!==source.sourceHash)throw Error('La venta cambió. Volvé a consultar los orígenes.');}
        return {...input,sources};
      }
      const binding=app.SVPurchaseGatherBinding.create({remote,commercial:app.SVPurchaseCommercial,current,prepareSources,maxEmptyPages:3});
      return app.SVPurchaseGatherSources.createClient({...binding,available:current});
    }
    async function list(input){
      const controller=new AbortController(),caller=input?.signal,abort=()=>controller.abort(caller.reason);
      if(caller?.aborted)abort();else caller?.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(()=>controller.abort(Error('La consulta de Compras demoró demasiado. Volvé a intentar.')),requestMs);
      try{return await bind().list({...input,signal:controller.signal});}finally{clearTimeout(timer);caller?.removeEventListener('abort',abort);}
    }
    return Object.freeze({available,list,apply:input=>bind().apply(input)});
  }
  if(typeof module==='object'&&module.exports)module.exports={create};
  else root.SVPurchaseGatherSourceClient=create();
})(typeof window==='object'?window:globalThis);
