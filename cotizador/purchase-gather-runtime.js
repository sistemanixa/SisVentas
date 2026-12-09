'use strict';
const Source=require('./purchase-gather-source'),Reader=require('./purchase-gather-reader'),Authority=require('./purchase-commercial-authority'),Own=require('./commercial-ownership');
const PATHS=Object.freeze(['/compras/reunir/fuentes','/compras/reunir/reutilizar']);
const failure=(statusCode=503)=>Object.assign(Error('La reunión de compras no está disponible para esta sesión.'),{statusCode,code:'SV_PURCHASE_GATHER_NOT_READY'});
function create({auth,databaseURL,accessToken,readAuthority,cursorKey,enabled=false,fetchImpl=fetch,now=Date.now}){
 if(enabled!==true||typeof auth?.verifyIdToken!=='function'||typeof readAuthority!=='function'||!Buffer.isBuffer(cursorKey)||cursorKey.length!==32)return Object.freeze({paths:PATHS,enabled:false,handle:async()=>{throw failure();}});
 const reader=Reader.create({databaseURL,accessToken,fetchImpl});
 const source=Source.create({...reader,cursorKey,now,authorize:async(req,kind)=>{req.signal?.throwIfAborted();const bearer=String(req.headers?.authorization||'').match(/^Bearer\s+(\S+)$/i);if(!bearer)throw failure(401);let claims;try{claims=await auth.verifyIdToken(bearer[1],true);}catch{throw failure(401);}if(typeof claims?.uid!=='string')throw failure(403);const profile=await readAuthority('sv_chat_roles/'+claims.uid);if(profile?.rol!=='admin')throw failure(403);const cfg=await readAuthority('sv_permisos/admin');const request={actorUid:claims.uid,role:'admin',kind:'gather-sources',permissionRevision:cfg?.indiceRevision,accessVersion:claims.svAccessVersion??null};const authority=await Authority.readAuthority({read:readAuthority,request});if(kind==='budget'&&!Own.moduleAllowed('admin','presupuesto',{admin:authority.permissions}))throw failure(403);req.signal?.throwIfAborted();return{actor:{uid:claims.uid,claims},authority};}});
 async function handle(req){if(!PATHS.includes(req.path))throw failure(404);if(req.method!=='POST')throw failure(405);if(req.query&&Object.keys(req.query).length)throw failure(400);if(!req.body||Buffer.byteLength(JSON.stringify(req.body))>8192)throw failure(400);return req.path===PATHS[0]?source.list(req,req.body):source.reuse(req,req.body);}
 return Object.freeze({paths:PATHS,enabled:true,handle});
}
module.exports=Object.freeze({create,PATHS});
