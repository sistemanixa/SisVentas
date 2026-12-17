'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 const events={},removed=[],seen=[],records={a:{fbKey:'A'},b:{fbKey:'B'}};
 const node=tag=>({tag,dataset:{},style:{getPropertyValue(){},getPropertyPriority(){},setProperty(){},removeProperty(){}},
 append(){},addEventListener(){},setAttribute(){},showModal(){this.open=true},focus(){},close(){this.open=false},remove(){removed.push(tag)}});
 const gate=Promise.withResolvers();
 const c={window:null,document:{readyState:'loading',documentElement:node(),body:node(),createElement:node,
 getElementById:id=>id==='dash-dolar-valor'?{textContent:'$100'}:null,addEventListener:(k,fn)=>events[k]=fn},
 fbAuth:{currentUser:{uid:'u'}},currentUserUid:'u',currentRole:'admin',isAuthenticated:true,permisoModulo:()=>true,
 fbDB:{},pptoActualId:'a',buscarPptoPorRef:id=>records[id],addEventListener(){},MutationObserver:class{},scrollTo(){},
 fbRef:(_db,path)=>path,fbGet:path=>{seen.push(path);return gate.promise},SVBudgetPresentationModel:{build(){throw Error('fin de lectura')}}};
 c.window=c;
 vm.runInNewContext(fs.readFileSync('js/modules/project-presentation-trial.js','utf8'),c);
 return {c,events,removed,seen,records,finish(){gate.resolve({val(){seen.push('consumido');return {}}})}};
}
for(const change of ['proyecto','base','sesión','clave','eliminado','permiso','vigente']){
 test('V4-60 lectura demorada '+change,async()=>{
  const f=fixture(),p=f.c.SVProjectPresentationTrial.open();
  assert.deepEqual(f.seen,['sisventas/presupuestos/A']);
  if(change==='proyecto')f.c.pptoActualId='b';
  if(change==='base')f.c.fbDB={};
  if(change==='sesión')f.c._svOperacionesSesionEpoch=2;
  if(change==='clave')f.records.a.fbKey='B';
  if(change==='eliminado')f.records.a.eliminado=true;
  if(change==='permiso')f.c.permisoModulo=()=>false;
  f.finish();await p;
  assert.equal(f.seen.includes('consumido'),change==='vigente');
  assert.equal(f.removed.includes('dialog'),change!=='vigente');
 });
}
test('V4-60 la solicitud anterior no retira la presentación nueva',async()=>{
 const f=fixture(),first=f.c.SVProjectPresentationTrial.open();f.c.pptoActualId='b';
 const second=f.c.SVProjectPresentationTrial.open();f.finish();await Promise.all([first,second]);
 assert.deepEqual(f.removed,['dialog']);assert.equal(f.seen.filter(x=>x==='consumido').length,1);
});
