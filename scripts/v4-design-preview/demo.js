'use strict';
const $=s=>document.querySelector(s),body=document.body,view=$('#view'),modal=$('#modal');
const labels=['Dashboard','Productos','Presupuestos','Órdenes de trabajo'];
const icons=['layout-dashboard','package','file-description','clipboard-list'];
const icon=n=>'<i aria-hidden="true" class="ti ti-'+n+'"></i>';
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=n=>privateMode?'••••':'$'+n.toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const clients=['Edificio Los Aromos','Consorcio Plaza Norte','Oficinas del Parque','Estudio Mistral','Torre del Río','Complejo Los Robles','Residencia del Sol','Galería Central'];
const items=['Cerradura inteligente con cámara','Cerradura digital con teclado','Portero para columna exterior','Monitor interior de videoportero','Frente de portero con teclado'];
const docs=[[],[],[],[]];
for(let i=0;i<20;i++){
 const name=clients[i%8],date=String(15-i%14).padStart(2,'0')+'/12/2026';
 docs[1].push({id:'NX-'+(20180+i),name:items[i%5]+(i>=5?' · Serie '+(1+Math.floor(i/5)):''),img:i%5,amount:16029.75+i*67520.23,qty:i%4===3?0:5+i,status:i%4===3?'Sin stock':'En stock',detail:i%5<2?'Control de acceso · Interior y exterior protegido':'Videoportería · Instalación residencial'});
 docs[2].push({id:'PP-'+(102458-i),date,name,author:['Laura Sosa','Martín Díaz'][i%2],amount:254300+i*12247.35,status:['Pendiente','Aprobado','Convertido','Anulado'][i%4]});
 docs[3].push({id:'OT-'+(10325-i),date,name,hour:['09:30','11:45','16:00'][i%3],tech:['Lucas Gómez','Ana Ríos','Matías Vega'][i%3],type:['Instalación de videoportero','Revisión de acceso principal','Visita técnica'][i%3],status:['Programada','En curso','Vencida'][i%3]});
}
let page=0,privateMode=false,favorites=[1,2],query='',filter='',tech='',lastFocus,selectedGroup=true;
const mobile=()=>matchMedia('(max-width:820px)').matches;
const button=(text,action,style='')=>'<button class="'+style+'" data-do="'+action+'">'+text+'</button>';
const navButton=i=>button(icon(icons[i])+labels[i],'go:'+i,i===page?'current':'');
function sidebar(){
 $('#nav').innerHTML='<div class="brand">SisVentas <b>4</b>'+'<button aria-label="Cerrar menú" class="mobile ghost" data-do="closemenu">'+icon('x')+'</button>'+'</div>'+
 '<details open><summary>Favoritos</summary>'+favorites.map(navButton).join('')+'</details>'+
 '<details '+(selectedGroup?'open':'')+' id="group"><summary>Gestión</summary>'+labels.map((_,i)=>navButton(i)).join('')+'</details>'+
 '<footer>Diseño de prueba<br>Datos ficticios · Sin conexión a producción</footer>';
 $('#group').ontoggle=e=>{if(e.target.isConnected)selectedGroup=e.target.open};
 $('#menu').setAttribute('aria-expanded',String(mobile()?body.classList.contains('drawer'):!body.classList.contains('hidden')));
}
function drawer(open){
 body.classList.toggle('drawer',open);$('main').inert=open;
 $('#menu').setAttribute('aria-expanded',String(open));
 if(open)$('#nav button').focus();else $('#menu').focus({preventScroll:true});
}
$('#menu').onclick=()=>{if(mobile())drawer(true);else{body.classList.toggle('hidden');sidebar()}};
$('#shade').onclick=()=>drawer(false);
matchMedia('(max-width:820px)').onchange=()=>{drawer(false);body.classList.remove('hidden');sidebar()};
function dialog(title,html,wide=false){
 if(!modal.open)lastFocus=document.activeElement;
 modal.className=wide?'wide':'';
 modal.innerHTML='<div class="between"><h2 id="dialogTitle">'+esc(title)+'</h2><button class="ghost" aria-label="Cerrar" data-do="close">'+icon('x')+'</button></div>'+html;
 modal.setAttribute('aria-labelledby','dialogTitle');
 if(!modal.open)modal.showModal();
 (modal.querySelector('input')||modal.querySelector('button')).focus();
}
modal.onclose=()=>{if(!modal.open&&lastFocus?.isConnected)lastFocus.focus({preventScroll:true})};
function go(i){
 if(modal.open)modal.close();if(mobile())drawer(false);
 page=i;query=filter=tech='';render();scrollTo(0,0);
}
const row=(title,subtitle,action)=>'<div class="row">'+button('<span>'+title+'<small>'+subtitle+'</small></span>'+icon('chevron-right'),action)+'</div>';
function dashboard(){
 const count=(p,status)=>docs[p].filter(r=>r.status===status).length;
 const agenda=docs[3].filter(r=>r.date==='15/12/2026').sort((a,b)=>a.hour.localeCompare(b.hour)).map(r=>row(esc(r.hour+' · '+r.name),esc(r.status+' · '+r.tech),'detail:3:'+docs[3].indexOf(r))).join('');
 const recent=[[2,'PP-102457'],[3,'OT-10325']].map(([p,id])=>{const i=docs[p].findIndex(r=>r.id===id),r=docs[p][i];return r?row(esc(id+' · '+r.status),esc(r.name),'detail:'+p+':'+i):''}).join('');
 const numbers=[['Ventas de hoy',486250,'3 ventas','shopping-cart'],['Cobrado hoy',325120,'4 cobros','wallet'],['Por cobrar',854770,'Saldo de clientes','receipt'],['Margen bruto',364200,'Diciembre · ventas − costo','trending-up']];
 const chart=[148,240,199,510,186,273,Math.round(numbers[0][1]/1000)];
 return '<div class="actions">'+['Nueva venta','Presupuesto','Nueva OT','Cobro'].map((s,i)=>button(icon(['plus','file-plus','clipboard-plus','cash'][i])+s,'quick:'+i,i?'':'primary')).join('')+'</div>'+
 '<div class="metrics">'+numbers.map(([label,value,note,ico])=>'<section class="card"><div class="between">'+label+icon(ico)+'</div><div class="metric">'+money(value).replace(/,00$/,'')+'</div><small>'+note+'</small></section>').join('')+'</div>'+
 '<div class="grid"><section class="card"><h2>Evolución de ventas</h2><small>Últimos 7 días · 9 al 15 de diciembre · miles de pesos</small><div class="chart">'+chart.map((n,i)=>'<div class="bar">'+(privateMode?'—':n)+'<b style="height:'+(privateMode?5:n*.28)+'px"></b>'+['Mié','Jue','Vie','Sáb','Dom','Lun','Mar'][i]+'</div>').join('')+'</div><div class="between"><small>Mejor día de esta semana · lunes a hoy</small><strong>'+(privateMode?'—':chart[6]>chart[5]?'Martes':'Lunes')+'</strong></div></section>'+
 '<section class="card"><h2>Pendientes</h2>'+row('Órdenes vencidas · '+count(3,'Vencida'),'Revisar las visitas pendientes','late')+row('Presupuestos por confirmar · '+count(2,'Pendiente'),'Ver pendientes de aprobación','budgets')+row('Productos sin stock · '+count(1,'Sin stock'),'Revisar disponibilidad','stock')+'</section></div>'+
 '<div class="grid"><section class="card"><h2>Agenda de hoy</h2>'+agenda+'</section><section class="card"><h2>Actividad reciente</h2>'+recent+'</section></div>';
}
const opts=values=>values.map(s=>'<option>'+esc(s)+'</option>').join('');
const norm=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const matches=(r,q)=>norm([r.id,r.name,r.type,r.tech,r.author].join(' ')).includes(norm(q));
function table(){
 const list=docs[page],rows=list.map((r,i)=>[r,i]).filter(([r])=>matches(r,query)&&(!tech||tech===r.tech)&&(!filter||(filter==='Activos'?['Pendiente','Aprobado'].includes(r.status):r.status===filter)));
 const head=[[],['Producto','Disponible','Precio público',''],['Número y fecha','Cliente','Estado','Importe',''],['Orden y cliente','Fecha y hora','Tipo','Técnico','Estado','']][page];
 $('#count').textContent=rows.length+' de '+list.length;
 $('#clear').hidden=!filter&&!tech&&!query;
 $('#rows').innerHTML='<table><thead><tr>'+head.map(h=>'<th class="'+(['Precio público','Importe'].includes(h)?'right':'')+'">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(([r,i])=>{
 const title=page===2?r.id:r.name;
 const first='<td><div class="flex">'+(page===1?'<img src="/img/'+r.img+'" alt="">':'')+'<div>'+button(esc(title),'detail:'+page+':'+i,'link')+'<small>'+esc(page===2?r.date:r.id)+'</small></div></div></td>';
 const price='<td class="right" data-label="Precio"><strong>'+money(r.amount||0)+'</strong></td>';
 const status='<td><span class="'+(r.status==='Vencida'?'err':r.status==='Aprobado'?'ok':'chip')+'">'+r.status+'</span></td>';
 return '<tr>'+first+(page===1?'<td data-label="Disponible">'+(r.qty?r.qty+' u.':'<strong class="err">Sin stock</strong>')+'</td>'+price:page===2?'<td>'+esc(r.name)+'<small>Creado por '+esc(r.author)+'</small></td>'+status+price:'<td class="nowrap">'+r.date+'<small>'+r.hour+'</small></td><td>'+esc(r.type)+'</td><td>'+esc(r.tech)+'</td>'+status)+'<td><button aria-label="Acciones de '+r.id+'" data-do="more:'+page+':'+i+'" class="ghost">'+icon('dots')+'</button></td></tr>';
 }).join('')+'</tbody></table>'+(!rows.length?'<div class="card">Sin coincidencias. Probá con otro filtro.</div>':'');
}
let night=new URLSearchParams(location.search).get('vista')==='noche';
function trend(){
 const values=[148000,240000,199000,510000,186000,273000,486250];
 const days=['Mié 9','Jue 10','Vie 11','Sáb 12','Dom 13','Lun 14','Mar 15'];
 const pts=values.map((v,i)=>[26+84*i,182-v/3300]);
 const line=pts.map(([x,y],i)=>i?'C'+(x-43)+' '+pts[i-1][1]+' '+(x-41)+' '+y+' '+x+' '+y:'M'+x+' '+y).join(' ');
 const grid=[32,82,132,182].map(y=>'<path d="M12 '+y+'H545" stroke="currentColor" opacity=".10" stroke-dasharray="4 4"/>').join('');
 return '<div class="overline">Ventas · Últimos 7 días</div><div class="sum">'+money(values.reduce((a,v)=>a+v,0)).replace(',00','')+'</div><small>9 al 15 de diciembre · Miles de pesos</small>'+
 (privateMode?'<p class="cover">Importes ocultos</p>':'<svg class="wave" viewBox="0 0 556 216" role="img" aria-label="Ventas del 9 al 15 de diciembre en pesos. '+values.join(', ')+'"><defs><linearGradient id="fill" x2="0%" y2="100%"><stop stop-color="#438bff" stop-opacity=".46"/><stop offset="1" stop-color="#438bff" stop-opacity=".02"/></linearGradient></defs>'+grid+'<path d="'+line+' V182H26Z" fill="url(#fill)"/><path d="'+line+'" fill="none" stroke="var(--curve)" stroke-width="3.5"/>'+pts.map(([x,y],i)=>'<g transform="translate('+x+' '+y+')"><circle r="'+(i===6?11:6)+'" fill="var(--curve)" opacity=".22"/><circle r="4.5" stroke="var(--panel)" stroke-width="2" fill="var(--curve)"/><text y="-14">'+Math.round(values[i]/1000)+'</text><text y="'+(208-y)+'" class="day">'+days[i]+'</text></g>').join('')+'</svg>')+
 '<small class="peak">'+icon('trending-up')+(privateMode?'Resumen privado':'Pico semanal desde el lunes · Martes 15')+'</small>';
}
function setDesign(){
 body.classList.toggle('night',night&&!page);
 if(page)return;
 const toggler=document.createElement('button');
 toggler.id='swap';toggler.innerHTML=icon('switch-horizontal')+(night?'Diseño anterior':'Nuevo diseño');
 toggler.onclick=()=>{night=!night;history.replaceState({},'',night?'?vista=noche':location.pathname);render();$('#swap').focus({preventScroll:true})};
 $('.heading .actions').prepend(toggler);
 if(!night)return;
 const actions=$('#view > .actions');actions.classList.add('shortcuts');
 $('.heading').append(actions);
 const graph=$('.grid .card');graph.innerHTML=trend();
 const queue=graph.nextElementSibling;queue.classList.add('queue');
 queue.querySelectorAll('.row button').forEach((b,i)=>{
 const span=b.querySelector('span'),label=span.firstChild;
 const [name,count]=label.nodeValue.split(' · ');label.nodeValue=name;
 const marker=document.createElement('strong');marker.textContent=count;b.prepend(marker);
 });
}

function render(){
 body.classList.remove("night");
 sidebar();
 $('#privacy').setAttribute('aria-label',privateMode?'Mostrar importes':'Ocultar importes');$('#privacy').innerHTML=icon(privateMode?'eye-off':'eye');$('#theme').innerHTML=icon(body.classList.contains('light')?'moon':'sun');
 view.innerHTML='<div class="heading"><div><h1>'+labels[page]+'</h1><small>'+(page?'<span id="count"></span> · Datos ficticios':'Martes 15 de diciembre · Datos ficticios')+'</small></div><div class="actions"><button class="ghost" aria-label="Cambiar favorito" data-do="favorite">'+icon(favorites.includes(page)?'star-filled':'star')+'</button>'+(page?button(icon('plus')+['','Producto','Presupuesto','Orden de trabajo'][page],'new:'+page,'primary'):'')+'</div></div>';
 if(!page){view.insertAdjacentHTML('beforeend',dashboard());setDesign();return}
 view.insertAdjacentHTML('beforeend','<div class="tools">'+(page===1?'<details><summary>Resumen de inventario</summary><div class="row">'+docs[1].length+' productos · '+docs[1].filter(r=>r.qty===0).length+' sin stock</div></details>':'')+
 '<input type="search" id="query" aria-label="Buscar" placeholder="Buscar por '+['','nombre o código','número o cliente','orden, cliente o técnico'][page]+'"><select id="status" aria-label="Filtrar por estado"><option value="">Todos los estados</option>'+opts([[],['En stock','Sin stock'],['Activos','Pendiente','Aprobado','Convertido','Anulado'],['Programada','En curso','Vencida']][page])+'</select>'+
 (page===3?'<select id="tech" aria-label="Técnico"><option value="">Todos los técnicos</option>'+opts([...new Set(docs[3].map(r=>r.tech))])+'</select>':'')+'<button id="clear" data-do="clear" class="chip">Limpiar ×</button></div><div class="tablewrap" id="rows"></div>');
 $('#query').value=query;$('#query').oninput=e=>{query=e.target.value;table()};$('#status').value=filter;$('#status').onchange=e=>{filter=e.target.value;table()};if($('#tech')){$('#tech').value=tech;$('#tech').onchange=e=>{tech=e.target.value;table()}}table();
}
function search(){
 dialog('Buscar en SisVentas','<input id="find" type="search" aria-label="Módulo o documento" placeholder="Nombre, número o cliente"><div id="results"></div>');
 const f=$('#find');
 f.oninput=()=>{const q=f.value.trim();$('#results').innerHTML=labels.map((l,p)=>norm(l).includes(norm(q))?navButton(p):'').join('')+(q?docs.map((arr,p)=>arr.map((r,i)=>matches(r,q)?button(esc(r.id+' · '+r.name),'detail:'+p+':'+i):'').join('')).join(''):'')||'Sin resultados'};
 f.onkeydown=e=>{if(e.key==='Enter')$('#results button')?.click()};f.oninput();
}
$('#search').onclick=search;
document.onkeydown=e=>{
 if(e.key==='Escape'&&!modal.open&&body.classList.contains('drawer'))drawer(false);
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!modal.open){e.preventDefault();if(mobile())drawer(false);search()}
};
$('#theme').onclick=()=>{body.classList.toggle('light');render()};
$('#privacy').onclick=()=>{privateMode=!privateMode;$('#compare').disabled=privateMode;render()};
$('#compare').onclick=()=>{
 const w=innerWidth<820?390:innerWidth<1200?1130:1280;
 dialog(labels[page]+' · Vista anterior',button('Anterior','prev:0')+button('Integración parcial','prev:1')+'<p>Captura a '+w+' px con otro conjunto de datos ficticios. Cerrá para volver al diseño nuevo.</p><img alt="Vista anterior" src="/before/'+page+'-'+w+'.png">',true)
};
let seq=100;
function edit(p,r){
 const title=['','Producto','Presupuesto','Orden de trabajo'][p];
 dialog(title+' · Simulación','<form><label>'+(p===1?'Producto':'Cliente')+'<input required maxlength="70" name="nombre" value="'+esc(r?.name||'')+'"></label>'+(p===3||privateMode?'':'<label>Importe en pesos<input required name="precio" type="number" min="0" step="0.01" value="'+(r?.amount?.toFixed(2)||0)+'"></label>')+'<button class="primary">Guardar en la vista</button></form>');
 modal.querySelector('form').onsubmit=e=>{e.preventDefault();const f=e.target.elements;
 const item=r||{...docs[p][0],id:['','NX','PP','OT'][p]+'-DEMO-'+seq++};
 item.name=f.nombre.value;if(f.precio)item.amount=Number(f.precio.value);
 if(!r)docs[p].push(item);go(p);query=item.id;render()};
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(!b)return;
 const [a,x,y]=b.dataset.do.split(':'),p=Number(x),i=Number(y),r=docs[p]?.[i];
 if(a==='prev'){const img=modal.querySelector('img');img.src=img.src.replace(/\/(before|modules)\//,p?'/modules/':'/before/');img.alt=p?'Integración parcial':'Vista anterior';$('#dialogTitle').textContent=labels[page]+' · '+img.alt;modal.querySelectorAll('[data-do^=prev]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));return}
 if(a==='close')return modal.close();
 if(a==='closemenu')return drawer(false);
 if(a==='go')return go(p);
 if(a==='favorite'){favorites=favorites.includes(page)?favorites.filter(n=>n!==page):favorites.concat(page);render();return}
 if(a==='clear'){query=tech=filter='';render();return}
 if(['late','budgets','stock'].includes(a)){go({late:3,budgets:2,stock:1}[a]);filter={late:'Vencida',budgets:'Pendiente',stock:'Sin stock'}[a];render();return}
 if(a==='quick'){
 if(p===1||p===2)return edit(p+1);
 return dialog(p?'Registrar un cobro':'Nueva venta','<p>Vista de diseño. Este acceso requiere el circuito comercial de V4.</p>'+button('Cerrar','close'))}
 if(a==='new'||a==='edit')return edit(p,r);
 if(!r)return;
 const suffix=':'+p+':'+i;
 if(a==='detail')dialog(r.id,[r.name,r.detail,r.date,r.hour,r.tech,r.type,r.author,r.status,r.amount!=null?money(r.amount):''].filter(Boolean).map(v=>'<p>'+esc(v)+'</p>').join('')+button('Más acciones','more'+suffix));
 if(a==='more')dialog(r.id,button('Ver detalle','detail'+suffix)+button('Editar','edit'+suffix)+(p===2?button('Duplicar','copy'+suffix)+'<hr>'+button('Anular','annul'+suffix)+button('Eliminar','delete'+suffix,'err'):''));
 if(a==='copy'){docs[p].push({...r,id:'PP-DEMO-'+seq++,status:'Pendiente'});go(p);query=docs[p].at(-1).id;render()}
 if(a==='annul'||a==='delete')dialog((a==='annul'?'Anular ':'Eliminar ')+r.id+' de la simulación',button('Cancelar','close')+button('Confirmar','ok'+a+suffix));
 if(a==='okannul'||a==='okdelete'){if(a==='okannul')r.status='Anulado';else docs[p].splice(i,1);modal.close();render()}
});
render();
