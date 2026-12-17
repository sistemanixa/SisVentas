(function(root,factory){'use strict';const api=typeof module==='object'&&module.exports?factory(require('./session'),require('../ot-firebase-read.v1')):factory(root.SVV4Session,root.SVOTFirebaseRead);if(typeof module==='object'&&module.exports)module.exports=api;else root.SVEquipmentCreateSessionV4=api;})(globalThis,function(Session,Reader){
 'use strict';
 const bindings=new WeakMap(),fields=['categoria','modelo','descripcion','serie','serie2','cliente','dir','tecnico','fechaInstalacion','garantiaMeses','estado','venta','obs','ts'];
 const fail=(code,message)=>Object.assign(Error(message||'El alta del equipo requiere verificación. No se reenvió.'),{code});
 const normalized=value=>String(value==null?'':value).trim().toUpperCase();
 const copy=value=>JSON.parse(JSON.stringify(value));
 function bind(root){
  if(bindings.has(root))return bindings.get(root);
  const session=Session.bind(root);let active=null;
  function scope(guard){
   const actor=session.capture(),user=root.fbAuth?.currentUser,db=root.fbDB,app=root.fbApp,storage=root.sessionStorage,writer=root.SVLaborWrites,recovery=root.SVLaborWriteRecovery;
   let url;try{url=new URL(app?.options?.databaseURL);}catch{throw fail('SV_EQUIPMENT_SESSION');}
   if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!storage||['getItem','setItem','removeItem'].some(k=>typeof storage[k]!=='function')||[writer?.hash,writer?.createEquipment,recovery?.checkReference,recovery?.assertAvailable,Reader?.createEquipment].some(fn=>typeof fn!=='function'))throw fail('SV_EQUIPMENT_NOT_READY');
   const database=url.origin,slot='sv.equipment.create.v1:'+database+':'+encodeURIComponent(actor.uid);
   function check(){if(!session.current(actor)||actor.viewing||user!==root.fbAuth?.currentUser||db!==root.fbDB||app!==root.fbApp||storage!==root.sessionStorage||writer!==root.SVLaborWrites||recovery!==root.SVLaborWriteRecovery||root.fbApp?.options?.databaseURL!==url.href&&root.fbApp?.options?.databaseURL!==url.href.slice(0,-1)||!session.canOpen(actor,'equipos')||!session.canRead(actor,'equipos')||guard&&guard()!==true)throw fail('SV_EQUIPMENT_SESSION','La sesión o la ficha cambió. Volvé a verificar el equipo.');}
   check();return{actor,user,db,storage,writer,recovery,database,slot,check,url:url.href};
  }
  function load(s){s.check();let raw;try{raw=s.storage.getItem(s.slot);}catch{throw fail('SV_EQUIPMENT_STORAGE');}if(raw===null)return null;let m;try{m=JSON.parse(raw);}catch{throw fail('SV_EQUIPMENT_STORAGE');}
   if(!m||Object.keys(m).sort().join(',')!=='database,digest,inputHash,key,operationId,recordHash,schema,uid'||m.schema!==1||m.database!==s.database||m.uid!==s.actor.uid||!/^eqserie_[a-f0-9]{64}$/.test(m.key)||!/^[A-Za-z0-9_-]{8,160}$/.test(m.operationId)||!['digest','inputHash','recordHash'].every(k=>/^[a-f0-9]{64}$/.test(m[k])))throw fail('SV_EQUIPMENT_STORAGE');return m;
  }
  function store(s,m){s.check();try{if(load(s)!==null)throw Error();const raw=JSON.stringify(m);s.storage.setItem(s.slot,raw);if(s.storage.getItem(s.slot)!==raw)throw Error();}catch{throw fail('SV_EQUIPMENT_STORAGE','No se pudo conservar la identidad del alta. No se envió.');}}
  function clear(s,m){s.check();try{if(JSON.stringify(load(s))!==JSON.stringify(m))throw Error();s.storage.removeItem(s.slot);if(s.storage.getItem(s.slot)!==null)throw Error();return true;}catch{return false;}}
  function input(record){const value=copy(record);delete value.ts;value.serie=normalized(value.serie);return value;}
  function shape(record){
   if(!record||typeof record!=='object'||Array.isArray(record)||fields.some(field=>!Object.hasOwn(record,field)||(field==='ts'?(!Number.isSafeInteger(record[field])||record[field]<1):typeof record[field]!=='string')))throw fail('SV_EQUIPMENT_INPUT');
   const value=Object.fromEntries(fields.map(field=>[field,record[field]]));
   if(Object.hasOwn(record,'fotos'))value.fotos=copy(record.fotos);
   return value;
  }
  async function reconcile(s,m){
   s.check();const status=await s.recovery.checkReference({id:m.operationId,digest:m.digest});s.check();
   if(status?.status==='rejected'){if(!clear(s,m))throw fail('SV_EQUIPMENT_STORAGE');throw fail('SV_EQUIPMENT_REJECTED','El intento anterior fue rechazado. No se reenvió.');}
   if(status?.status!=='confirmed')return{status:'unknown',key:m.key};
   const actor=Object.freeze({...s.actor,user:s.user}),reader=Reader.createEquipment({databaseURL:s.url,capture:()=>actor,current:()=>{try{s.check();return true;}catch{return false;}},fetch:root.fetch.bind(root)});
   await reader.refreshAccess();s.check();const record=await reader.readFresh('sisventas/equipos/'+m.key);s.check();
   const view=shape(record),key='eqserie_'+await s.writer.hash(['equipo-serie',normalized(view.serie)]);s.check();if(key!==m.key)throw fail('SV_EQUIPMENT_UNCONFIRMED','El alta está confirmada pero su ficha necesita revisión. No se reenvió.');
   const changed=await s.writer.hash(view)!==m.recordHash;s.check();const cleaned=clear(s,m);return{status:'committed',fbKey:m.key,record:copy(record),recovered:true,changed,pendingCleanup:!cleaned};
  }
  function run(kind,record,guard,fn){
   if(active){if(active.kind===kind&&(kind==='resolve'||active.record===record))return active.promise;return Promise.reject(fail('SV_EQUIPMENT_PENDING'));}
   let s;try{s=scope(guard);}catch(error){return Promise.reject(error);}
   const entry={kind,record,promise:null};active=entry;entry.promise=Promise.resolve().then(()=>{s.check();return fn(s);}).finally(()=>{if(active===entry)active=null;});return entry.promise;
  }
  function save(record,{current}={}){return run('save',record,current,async s=>{
   const value=shape(record);if(Object.keys(record).length!==Object.keys(value).length||!normalized(value.serie))throw fail('SV_EQUIPMENT_INPUT');
   const inputHash=await s.writer.hash(input(value)),key='eqserie_'+await s.writer.hash(['equipo-serie',normalized(value.serie)]);s.check();
   const existing=load(s);if(existing){if(existing.key!==key||existing.inputHash!==inputHash)throw fail('SV_EQUIPMENT_PENDING','Hay un alta anterior con otros datos. Verificá ese intento antes de continuar.');const result=await reconcile(s,existing);if(result.status!=='committed')throw fail('SV_EQUIPMENT_UNCONFIRMED');return result;}
   s.recovery.assertAvailable();s.check();
   if(typeof root.crypto?.randomUUID!=='function')throw fail('SV_EQUIPMENT_NOT_READY');const operationId=root.crypto.randomUUID();if(!/^[A-Za-z0-9_-]{8,160}$/.test(operationId))throw fail('SV_EQUIPMENT_INPUT');
   const recordHash=await s.writer.hash(value);s.check();let m=null;
   try{const result=await s.writer.createEquipment({key,value,operationId,onPlan:async command=>{
     s.check();if(command.id!==operationId||command.kind!=='compare'||command.path!=='sisventas/equipos/'+key||command.expectedHash!==await s.writer.hash(null)||await s.writer.hash(command.value)!==recordHash)throw fail('SV_EQUIPMENT_INPUT');
     const digest=await s.writer.hash(command);s.check();const next={schema:1,database:s.database,uid:s.actor.uid,key,operationId,digest,inputHash,recordHash};
     if(!m){store(s,next);m=next;}else if(JSON.stringify(next)!==JSON.stringify(m))throw fail('SV_EQUIPMENT_PENDING');
    }});s.check();if(!result?.committed){if(m&&!clear(s,m))throw fail('SV_EQUIPMENT_STORAGE');throw fail('SV_EQUIPMENT_EXISTS','La serie ya existe. Su ficha se conservó.');}
    const confirmed=result.snapshot?.val();if(!confirmed||await s.writer.hash(shape(confirmed))!==recordHash)throw fail('SV_EQUIPMENT_UNCONFIRMED');s.check();
    return{status:'committed',fbKey:key,record:copy(confirmed),recovered:false,changed:false,pendingCleanup:m?!clear(s,m):false};
   }catch(error){if(m&&(error?.svLaborAttempted===false||error?.code==='SV_LABOR_REJECTED'||[400,401,403].includes(error?.statusCode)||error?.statusCode===409&&error?.code==='SV_CAS_CONFLICT')){s.check();clear(s,m);}throw error;}
  });}
  function resolve({current}={}){return run('resolve',null,current,async s=>{const m=load(s);return m?reconcile(s,m):{status:'none'};});}
  function pending(){return !!load(scope());}
  const api=Object.freeze({save,resolve,pending});bindings.set(root,api);return api;
 }
 return Object.freeze({bind});
});
