'use strict';
const {test}=require('node:test'),a=require('node:assert/strict'),vm=require('node:vm');
const {source}=require('./helpers/active-app').readActiveApp();
const layout=require('../js/core/print-layout.v1.js');
function setup(){
 const buttons=[],calls=[],notes=[],d=new EventTarget(),frameDoc={nodeType:9,querySelectorAll:()=>[],fonts:{ready:Promise.resolve()}};
 function element(tag){
  const e={style:{},tag,attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v},appendChild(x){this.children.push(x);x.parentNode=this;x.isConnected=true},
   removeChild(x){this.children.splice(this.children.indexOf(x),1);x.parentNode=null;x.isConnected=false},
   addEventListener(k,f){this[k]=f},focus(){d.activeElement=this}};
  if(tag==='button')buttons.push(e);
  if(tag==='iframe'){e.contentDocument=frameDoc;e.contentWindow=frameDoc.defaultView={document:frameDoc,focus(){},print(){calls.push('print')}}}
  return e;
 }
 d.createElement=element;d.body=element('body');d.getElementById=id=>d.body.children.find(x=>x.id===id);
 const c=vm.createContext({document:d,notify:s=>notes.push(s),currentUserUid:'fixture',fbAuth:{currentUser:{uid:'fixture'}},currentRole:'admin',fbDB:{},otActualId:'k',SVPrintLayout:layout});
 c.window=c;
 for(const name of ['svCapturarContextoOperacion','abrirVistaPreviaActaOT']){
  const i=source.indexOf('function '+name+'(');a.ok(i>=0);vm.runInContext(source.slice(i,source.indexOf('\n}',i)+2),c);
 }
 const open=()=>c.abrirVistaPreviaActaOT({fbKey:'k',id:'OT-DEMO'});
 const w=open();
 return {c,d,w,open,calls,notes,doc:frameDoc,print:buttons[0],close:buttons[1]};
}
test('Acta OT requiere preparador y permite recuperar al estar disponible',async()=>{
 const f=setup();delete f.c.SVPrintLayout;await f.print.click();
 a.deepEqual(f.calls,[]);a.match(f.notes[0],/actualiz/i);a.equal(f.print.disabled,false);
 f.c.SVPrintLayout=layout;await f.print.click();a.equal(f.calls.length,1);
});
test('Imagen sin cargar no imprime. Corregida admite otro gesto',async()=>{
 const f=setup();f.doc.querySelectorAll=()=>[{complete:true,naturalWidth:0}];await f.print.click();
 a.equal(f.calls.length,0);a.match(f.notes[0],/imagen/);a.equal(f.print.disabled,false);
 f.doc.querySelectorAll=()=>[];await f.print.click();a.equal(f.calls.length,1);
});
for(const mode of ['cancelar','reemplazar','sesión','base','ficha','doble'])test('Acta OT pendiente · '+mode,async()=>{
 const f=setup();let ready,fail;
 f.doc.fonts.ready=new Promise((yes,no)=>{ready=yes;fail=no});
 const job=f.print.click();a.equal(f.print.disabled,true);await f.print.click();
 if(mode==='cancelar')f.close.click();
 if(mode==='reemplazar')f.open();
 if(mode==='sesión')f.c.currentUserUid='otro';
 if(mode==='base')f.c.fbDB={};
 if(mode==='ficha')f.c.otActualId='otra';
 if(['cancelar','reemplazar'].includes(mode))fail(Error('rechazo tardío'));else ready();
 await job;a.deepEqual(f.notes,[]);a.equal(f.calls.length,mode==='doble'?1:0);
 a.equal(f.d.body.children.length,['doble','reemplazar'].includes(mode)?1:0);
 a.equal(f.print.disabled,false);
});
test('Reemplazo y salida liberan las escuchas de la vista',()=>{
 const f=setup(),count=()=>require('node:events').getEventListeners(f.d,'sisventas:page-changed').length;
 f.open();a.equal(count(),1);f.d.dispatchEvent(new Event('sisventas:page-changed'));
 a.equal(count(),0);a.equal(f.d.body.children.length,0);
});
test('Diálogo nativo rechazado o ausente permite recuperar sin reenvío',async()=>{
 const f=setup(),original=f.w.print;
 delete f.w.print;await f.print.click();a.match(f.notes[0],/no disponible/);
 f.w.print=()=>{throw Error('bloqueado')};await f.print.click();a.match(f.notes[1],/bloqueado/);
 a.equal(f.print.attrs['aria-busy'],'false');a.equal(f.print.disabled,false);
 a.deepEqual(f.calls,[]);f.w.print=original;await f.print.click();a.equal(f.calls.length,1);
});
