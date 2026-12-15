'use strict';
// SDK transport only. The direct writer, DTO, digest and journal are real.
const path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
module.exports=function createFixture(sourceRoot,{simulator,documents={},loseAck=false,revision=1}={}){
 const load=p=>require(path.join(sourceRoot,p)),{create}=load('js/core/purchase-exterior-direct.js');
 const Snapshot=load('js/core/purchase-source-snapshot.v1.js'),Simulator=load('js/core/purchase-simulator-dto.v1.js');
 const clone=structuredClone,storage=new Map(),patches=[],reads=[];let resolves=0,failReceipt=false;
 const business={listas_materiales:{list:{estado:'preparacion',_svReadRevision:3}},ventas:{sale:{total:242,pagos:[{monto:20}]}},inventario_operativo:{P:{general:7}}};
 const tree={sisventas:clone(business),sv_purchase_protocol:{config:{schema:1,ready:true,exteriorDirectSchema:1}},sv_purchase_exterior_drafts:{list:{schema:1,flow:'exterior-direct',status:'draft',revision,simulator:clone(simulator),documents:clone(documents)}}};
 const original=clone(tree.sisventas);
 function get(p){let v=tree;for(const k of p.split('/').filter(Boolean)){if(v==null||!Object.hasOwn(v,k))return null;v=v[k];}return clone(v);}
 function put(p,value){const keys=p.split('/');let v=tree;for(const k of keys.slice(0,-1))v=v[k]??={};v[keys.at(-1)]=clone(value);}
 function timestamps(v){if(v&&typeof v==='object'){if(v['.sv']==='timestamp')return 123456;for(const k of Object.keys(v))v[k]=timestamps(v[k]);}return v;}
 const root={crypto,document:new EventTarget(),CustomEvent,fbDB:{fixture:true},currentRole:'admin',currentUserUid:'fixture_admin',fbAuth:{currentUser:{uid:'fixture_admin',getIdTokenResult:async()=>({claims:{}})}},PERMISOS_ROLES:{admin:{indiceRevision:1}},sessionStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}};
 const app={options:{databaseURL:'https://pdf-draft-synthetic.fixture.invalid/'}};root.fbApp=root.fbDB.app=root.fbAuth.app=app;
 const api=create(root,{snapshot:Snapshot,simulator:Simulator});
 api.install({ref:(_db,p='')=>({path:p}),onValue:()=>()=>{},get:async ref=>{reads.push(ref.path);if(failReceipt&&ref.path.startsWith('sv_purchase_exterior_draft_ops/')){failReceipt=false;throw Error('ACK ficticio perdido: lectura del recibo interrumpida');}const value=get(ref.path);return{val:()=>value};},update:async(_ref,patch)=>{patches.push(clone(patch));for(const[p,v]of Object.entries(patch)){assert(/^sv_purchase_exterior_(drafts|draft_ops)\//.test(p),'No business writes');put(p,timestamps(clone(v)));}if(loseAck&&patches.length===1){failReceipt=true;throw Error('ACK ficticio perdido tras commit');}}});
 return {api,read:()=>get('sv_purchase_exterior_drafts/list'),business:()=>get('sisventas'),original,patches,reads,pending:()=>api.hasPending(),stats:()=>({updates:patches.length,resolves}),async resolve(){resolves++;const pending=JSON.parse([...storage.values()][0]);const result=await api.resolvePending();assert.equal(result.operationId,pending.operationId);return result;},async save(snapshot,expectedRevision){const clean=clone(snapshot),doc=clean.pdfImport;delete clean.pdfImport;return api.saveDraft({listKey:'list',expectedRevision,snapshot:clean,...(doc?{documents:{[doc.id]:doc}}:{})});}};
};
