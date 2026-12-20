'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');

function fixture(){
  const nodes={},feeds=[];
  for(const id of ['oc2-orders','oc2-lists','oc2-general','oc2-buy','oc2-total','oc2-product-searchbar',
    'oc-material-list-modal','oc-material-list-modal-title','oc-material-list-modal-body']){
    nodes[id]={style:{},innerHTML:'',querySelectorAll:()=>[]};
  }
  nodes['page-ordenes']={dataset:{purchaseV2:'1'},classList:{contains:key=>key==='active'}};
  const doc=Object.assign(new EventTarget(),{
    getElementById:id=>nodes[id]||null,querySelector:()=>null,querySelectorAll:()=>[]
  });
  const w={document:doc,allowed:true,currentRole:'administrativo',currentUserUid:'a',
    fbAuth:{currentUser:{uid:'a'}},fbDB:{},PERMISOS_ROLES:{administrativo:{indiceRevision:1}},
    svPuedeLeerDominio:()=>w.allowed,permisoModulo:()=>w.allowed,addEventListener(){},svProgramarTrabajoFondo(){},
    SVOperationalReadModel:{index:'demo',parseIndex:(_,v)=>v},fbRef:(_,p)=>p,
    fbOnValue(path,next){const f={path,next,stops:0};feeds.push(f);return ()=>f.stops++;}};
  w.window=w;
  vm.createContext(w);
  for(const name of ['core/purchase-action-policy.v1','modules/purchase-orders']){
    vm.runInContext(fs.readFileSync(require.resolve('../js/'+name+'.js'),'utf8'),w);
  }
  const api=w.SisVentasCompras;
  api.start();
  const emit=name=>doc.dispatchEvent(new Event(name));
  const sources=()=>{
    const listeners=feeds.slice();
    return (domain,data)=>listeners.findLast(f=>f.path.endsWith('/'+domain)).next({val:()=>data});
  };
  const send=sources();
  const now=new Date(),fecha=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),'01'].join('-');
  send('ordenes',{o:{numero:'OC-A',estado:'enviada',fecha,total:444}});
  send('listas_materiales',{l:{numero:'LM-A',cliente:'Cliente A',items:[]}});
  send('inventario_operativo',{p:{general:2,enCompra:3}});
  w.ocShowTab('lists');
  const list=nodes['oc2-lists'],modal=nodes['oc-material-list-modal'];
  const title=nodes['oc-material-list-modal-title'],body=nodes['oc-material-list-modal-body'];
  api.state.activeList={fbKey:'l'};
  modal.style.display='flex';
  title.innerHTML='LM-A';
  body.innerHTML='Cliente A';
  const metrics=()=>['general','buy','total'].map(k=>nodes['oc2-'+k].textContent);
  assert.match(list.innerHTML,/Cliente A/);
  assert.deepEqual(metrics(),[2,3,'$444']);
  return {w,doc,api,nodes,feeds,emit,send,sources,list,modal,title,body,metrics};
}

for(const change of ['uid','revoked','database','logout','silent','silent-idle']){
  test('Lista nacional y tarjetas se retiran con pestaña oculta / '+change,()=>{
    const {w,doc,api,nodes,feeds,emit,send,sources,list,modal,title,body,metrics}=fixture();
    const count=feeds.length;
    doc.hidden=true;
    if(change!=='silent-idle')send('inventario_operativo',{p:{general:5}});
    if(change==='revoked'){w.allowed=false;emit('sisventas:permissions-changed');}
    if(change==='database'){w.fbDB={};api.reset();}
    if(change==='logout'){w.fbAuth.currentUser=null;emit('sisventas:session-ended');}
    if(change==='uid'||change.startsWith('silent')){
      w.currentUserUid='b';w.fbAuth.currentUser={uid:'b'};
      if(change==='uid')emit('sisventas:session-changed');
      else {doc.hidden=false;emit('visibilitychange');}
    }
    assert.equal(list.innerHTML,'');
    assert.equal(list.style.display,'none');
    assert.equal(modal.style.display,'none');
    assert.equal(title.innerHTML+body.innerHTML,'');
    assert.equal(api.state.activeList,null);
    assert.deepEqual(metrics(),['','','']);
    assert.ok(feeds.slice(0,count).every(f=>f.stops===1));
    assert.equal(feeds.length,change==='uid'?count*2:count);
    doc.hidden=false;
    emit('visibilitychange');
    send('inventario_operativo',{p:{general:99}});
    send('listas_materiales',{l:{cliente:'TARDIO'}});
    assert.equal(list.innerHTML+body.innerHTML,'');
    assert.deepEqual(metrics(),['','','']);
    w.allowed=true;
    w.fbAuth.currentUser??={uid:w.currentUserUid};
    api.start();
    assert.equal(feeds.length,count*2);
    const fresh=sources();
    fresh('ordenes',{b:{numero:'OC-B',estado:'enviada'}});
    fresh('inventario_operativo',{p:{general:8,enCompra:4}});
    fresh('listas_materiales',{b:{numero:'LM-B',cliente:'Cliente B',items:[]}});
    assert.notEqual(nodes['oc2-orders'].style.display,'none');
    assert.match(nodes['oc2-orders'].innerHTML,/OC-B/);
    assert.deepEqual(metrics().slice(0,2),[8,4]);
    w.ocShowTab('lists');
    assert.match(list.innerHTML,/Cliente B/);
    assert.doesNotMatch(list.innerHTML,/Cliente A|TARDIO/);
    assert.equal(modal.style.display,'none');
  });
}
test('Reaviso de sesión idéntica conserva lista abierta y fuentes',()=>{
  const {emit,feeds,modal,list,metrics}=fixture(), count=feeds.length;
  emit('sisventas:session-changed');
  assert.equal(feeds.length,count);
  assert.equal(modal.style.display,'flex');
  assert.match(list.innerHTML,/Cliente A/);
  assert.deepEqual(metrics(),[2,3,'$444']);
});
