const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const js=fs.readFileSync('js/modules/notifications.js','utf8');
test('Dashboard aloja siete avisos en flujo, conserva acciones y pendientes al volver',()=>{
 const ids=new Map(),actions=[];
 function node(){
  const controls=new Map();
  return {dataset:{},style:{},children:[],setAttribute(k,v){this[k]=v},
   appendChild(child){this.children.push(child);child.parent=this;ids.set(child.id,child)},
   prepend(child){this.appendChild(child);this.children.unshift(this.children.pop())},
   remove(){this.parent.children=this.parent.children.filter(x=>x!==this);this.children.forEach(x=>ids.delete(x.id));ids.delete(this.id)},
   querySelector(k){if(!controls.has(k))controls.set(k,new EventTarget());return controls.get(k)}};
 }
 const dash=node(),body=node(),link=node();dash.id='page-dashboard';link.id='dash-agenda-card';dash.appendChild(link);
 const row=node();row.id='dash-row2-admin';dash.appendChild(row);
 let page=dash;
 const pending=Array.from({length:7},(_,i)=>({id:'demo'+i,urgente:true,titulo:'Aviso '+i,accion:{label:'Abrir'}}));
 const ctx={document:{body,createElement:node,getElementById:k=>ids.get(k),querySelector:()=>page},
 sessionContext:()=>({usuario:'demo',rol:'admin'}),avisosCriticosPendientes:()=>pending,avisosCriticosActuales:{},
 getN:()=>({}),nKey:String,svEsc:String,accionNotificacion:Boolean,capturarSesionNotif:()=>()=>true,notifSyncEpoch:1,
 window:{notifAvisoCriticoAbrir:id=>actions.push(['abrir',id]),notifAvisoCriticoEntendido:id=>actions.push(['leer',id])}};
 vm.runInNewContext(js.slice(js.indexOf('function avisoCriticoCardId'),js.indexOf('var syncCurrent')),ctx);
 const render=ctx.mostrarAvisoCriticoPresupuesto;
 render();render();
 const stack=dash.children[2];
 assert.equal(stack.id,'sv-important-alert-stack');assert.equal(stack.style.position,'static');
 assert.equal(stack.tabIndex,0);assert.equal(stack['aria-live'],'assertive');
 assert.equal(stack.children.length,7);assert.equal(body.children.length,0);assert.equal(dash.children[0],link);assert.equal(dash.children[1],row);
 const open=stack.children[3].querySelector('.sv-important-alert-open');
 page={id:'page-agenda'};render();assert.equal(dash.children[0],link);
 page=dash;render();open.dispatchEvent(new Event('click'));assert.deepEqual(actions,[]);
 assert.equal(dash.children[0],link);assert.equal(dash.children[1],row);
 const cards=dash.children[2].children;assert.equal(cards.length,7);
 cards.forEach((c,i)=>assert.ok(c.innerHTML.includes('Aviso '+i)));
 cards[4].querySelector('.sv-important-alert-open').dispatchEvent(new Event('click'));
 cards[2].querySelector('.sv-action-alert-close').dispatchEvent(new Event('click'));
 assert.deepEqual(actions,[['abrir','demo4'],['leer','demo2']]);
});
