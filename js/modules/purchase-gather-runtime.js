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
        app.SVPurchaseGatherBinding?.create,app.SVPurchaseCommercial?.gatherSources].every(fn=>typeof fn==='function');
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
        async list({kind,preparationKey,cursor,limit,signal}){
          if(!['sale','budget'].includes(kind)||preparationKey!=null&&!key(preparationKey)||
            cursor!=null&&(typeof cursor!=='string'||cursor.length>1024)||!Number.isInteger(limit)||limit<1||limit>25)throw invalid();
          if(kind==='budget'&&app.permisoModulo?.('presupuesto')!==true)throw denied();
          const data=await post('/compras/reunir/fuentes',{kind,...(preparationKey?{preparationKey}:{}),cursor:cursor??null,limit},signal);
          if(!exact(data,['ok','items','nextCursor',...(preparationKey?['preparationHash']:[])])||data.ok!==true||
            !Array.isArray(data.items)||data.items.length>limit||(data.nextCursor!==null&&(typeof data.nextCursor!=='string'||data.nextCursor.length>1024))||
            (preparationKey&&!hash(data.preparationHash))||data.items.some(item=>!exact(item,['source','label','detail','sourceHash'])||
              !exact(item.source,['kind','key'])||item.source.kind!==kind||!key(item.source.key)||!hash(item.sourceHash)||
              typeof item.label!=='string'||typeof item.detail!=='string'))throw invalid();
          const {ok,...result}=data;return result;
        },
        async reuse({source}){
          if(!exact(source,['kind','key','sourceHash'])||source.kind!=='sale'||!key(source.key)||!hash(source.sourceHash))throw invalid();
          const data=await post('/compras/reunir/reutilizar',{source});
          if(!exact(data,['ok','committed','reused','preparationKey','preparationHash'])||data.ok!==true||data.committed!==true||
            data.reused!==true||!key(data.preparationKey)||!hash(data.preparationHash))throw invalid();
          const {ok,...result}=data;return result;
        }
      };
      const binding=app.SVPurchaseGatherBinding.create({remote,commercial:app.SVPurchaseCommercial,current});
      return app.SVPurchaseGatherSources.createClient({...binding,available:current});
    }
    return Object.freeze({available,list:input=>bind().list(input),apply:input=>bind().apply(input)});
  }
  if(typeof module==='object'&&module.exports)module.exports={create};
  else root.SVPurchaseGatherSourceClient=create();
})(typeof window==='object'?window:globalThis);
