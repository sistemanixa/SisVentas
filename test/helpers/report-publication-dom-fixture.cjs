'use strict';
const fs=require('node:fs'),vm=require('node:vm'),{webcrypto}=require('node:crypto'),assert=require('node:assert/strict');
const Read=require('../../js/core/commercial-report-read.v1'),P=require('../../cotizador/commercial-pages-projections');
async function fixture(){
 const source=fs.readFileSync(require.resolve('../commercial-report-read.test.cjs'),'utf8').replace(/\r\n/g,'\n'),start=source.indexOf('async function fixture('),end=source.indexOf("\ntest(",start);if(start<0||end<=start)throw Error('Report fixture boundary missing');
 const f=await vm.runInNewContext(source.slice(start,end)+';fixture(1);',{create:Read.create,P,structuredClone,webcrypto,assert});const r=f.r,events=new EventTarget(),watches=[],nodes=new Map();
 class Node{constructor(tag='div',id=''){this.tagName=tag.toUpperCase();this.id=id;this.dataset={};this.style={};this.attrs={};this.children=[];this.value='';this._text='';this.hidden=false;this.isConnected=true;}
  set textContent(v){this._text=String(v);this.children=[];}get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
  append(...items){for(const n of items){n.parentElement=this;this.children.push(n);}}prepend(n){n.parentElement=this;this.children.unshift(n);}replaceChildren(...items){this.children=[];this._text='';this.append(...items);}
  setAttribute(k,v){this.attrs[k]=String(v);}removeAttribute(k){delete this.attrs[k];}
  querySelector(s){if(s==='[data-commercial-report-status]')return this.children.find(n=>Object.hasOwn(n.dataset,'commercialReportStatus'))||null;return null;}
  querySelectorAll(s){if(s.startsWith('.metric'))return this.metrics||[];if(s.startsWith('tbody'))return this.tables||[];if(s==='[id]')return this.children.filter(n=>n.id);if(s.startsWith('#'))return(this.labels||[]).filter(n=>s.split(',').includes('#'+n.id));return [];}
 }
 for(const page of ['reportes','estadisticas','rentabilidad']){const n=new Node('section','page-'+page),metric=new Node(),table=new Node('tbody'),label=new Node('span',page==='reportes'?'rep-total-sub':page==='estadisticas'?'est-commission-scope':'rent-ingresos-sub');n.metrics=[metric];n.tables=[table];n.labels=[label];n.append(metric,table,label);nodes.set(n.id,n);}
 const period=new Node('select','rent-periodo');period.value='mes_actual';nodes.set(period.id,period);
 const document={hidden:false,getElementById:id=>nodes.get(id)||null,createElement:tag=>new Node(tag),addEventListener:events.addEventListener.bind(events),removeEventListener:events.removeEventListener.bind(events),dispatchEvent:events.dispatchEvent.bind(events)};
 r.document=document;r.window=r;r.location={hash:'#/reportes'};r.svFechaLocalISO=d=>{if(!d)return '2026-11-30';return d.toISOString().slice(0,10);};r._periodoActualReportes=()=> '2026-11';r._rangoFechasPeriodo=()=>({desde:new Date('2026-11-01T12:00:00Z'),hasta:new Date('2026-11-30T12:00:00Z')});r.addEventListener=()=>{};
 r.SVCommercialReportRead=Read;r.SVPurchaseProjectionAvailability=require('../../js/core/purchase-projection-availability.v1');f.data.sv_client_accounts_config={schema:1,ready:true,generation:'accounts-fixture'};f.data['sisventas/empleados']={};
 const snapshot=p=>structuredClone(f.data[p]??null);
 r.fbOnValue=(ref,next,error)=>{const path=typeof ref==='string'?ref:ref.path,watch={path,next,error,active:true};watches.push(watch);queueMicrotask(()=>{if(watch.active)next({val:()=>snapshot(path)});});return()=>{watch.active=false;};};
 const render=page=>{const data=r.SVCommercialReportHost.current(page);assert.ok(data,'host must verify its source before rendering');const node=nodes.get('page-'+page);node.metrics[0].textContent=String(data.sales.find(s=>s.fbKey==='s0')?.total);for(const label of node.labels)label.textContent='Resumen anterior '+node.metrics[0].textContent;const row=new Node('tr');row.textContent='VENTA-FICTICIA '+node.metrics[0].textContent;node.tables[0].replaceChildren(row);};
 r.renderReportes=()=>render('reportes');r.renderEstadisticas=()=>render('estadisticas');r.calcRentabilidad=()=>render('rentabilidad');
 vm.runInNewContext(fs.readFileSync(require.resolve('../../js/modules/commercial-report-host.v1'),'utf8'),r);
 const emit=path=>{for(const watch of [...watches])if(watch.active&&watch.path===path)watch.next({val:()=>snapshot(path)});};
 async function recover(){const sales=Object.fromEntries(Object.entries(f.data).filter(([p])=>p.startsWith('sisventas/ventas/')).map(([p,s])=>[p.split('/').at(-1),structuredClone(s)]));sales.s0.total=222.02;f.data['sisventas/ventas/s0']=sales.s0;
  const built=await P.prepare({sales,payments:{p0:{ventaFbKey:'s0',fecha:'2026-11-03',monto:50.01}},owner:()=> 'u',generation:'reports-recovered'});Object.assign(f.data,built.patch);f.data.sv_commercial_pages_config={schema:1,ready:true,generation:'reports-recovered'};f.data.sv_client_accounts_config={schema:1,ready:true,generation:'accounts-fixture'};emit('sv_commercial_pages_config');emit('sv_client_accounts_config');emit('sv_commercial_pages/v1/coverage');
 }
 async function settle(check){for(let i=0;i<30;i++){if(check())return;await new Promise(setImmediate);}assert.ok(check(),'expected state after finite promise/event completion');}
 return {...f,r,watches,nodes,emit,recover,settle,page:()=>nodes.get('page-reportes'),status:()=>nodes.get('page-reportes').querySelector('[data-commercial-report-status]')?.textContent||'',event(name){document.dispatchEvent(new Event(name));},error(path){for(const w of [...watches])if(w.active&&w.path===path)w.error(Error('Synthetic availability denied'));}};
}
module.exports={fixture};
