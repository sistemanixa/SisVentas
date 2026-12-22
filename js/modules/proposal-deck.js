(function(root){
 'use strict';let active=null;
 const M=()=>root.SVProposalDeckModel;
 const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n;};
 const money=n=>'$ '+Number(n).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
 const photo=(r,dto,thumb=false)=>{const value=r.presentacionPortadaUrl||r.imagenPortadaUrl||r.imagenUrl||'';try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{const visual=M().scene(dto);return visual.asset?'./assets/proposal-scenes/'+visual.asset+(thumb?'-thumb':'')+'.jpg'+(visual.asset==='cerradura-camara'?'?scene=20261115-original':''):'';}};
 function close(){const s=active;if(!s)return;active=null;s.closed=true;releaseBusy(s);s.dialog.close();s.dialog.remove();for(const [n,v,p]of s.lock){if(v)n.style.setProperty('overflow',v,p);else n.style.removeProperty('overflow');}if(s.focus?.isConnected)s.focus.focus({preventScroll:true});}
 function valid(s){if(active!==s||s.closed)return false;const c=s.options.context();if(!c?.allowed||JSON.stringify(c)!==s.context){close();return false;}return true;}
 function button(text,fn){const b=node('button','btn',text);b.type='button';b.onclick=fn;return b;}
 function releaseBusy(s){if(s.pdfProgress){s.pdfProgress.element.remove();const actions=s.pdfProgress.actions;while(actions.firstChild)s.footer.insertBefore(actions.firstChild,actions);actions.remove();s.footer.classList.remove('is-exporting');for(const child of s.footer.children)child.inert=false;for(const actions of s.footer.querySelectorAll('.sv-share-inline-actions'))actions.inert=false;}s.pdfProgress=null;s.loadingClose?.();s.loadingClose=null;const moved=s.loadingHost;if(moved&&moved.element.parentNode===s.dialog){if(moved.next?.parentNode===moved.parent)moved.parent.insertBefore(moved.element,moved.next);else moved.parent.appendChild(moved.element);}s.loadingHost=null;}
 function setBusy(s,label){s.busy=!!label;s.status.textContent='';s.body.setAttribute('aria-busy',String(s.busy));if(s.busy){if(s.pdfProgress){s.pdfProgress.text.textContent=label;}else if(s.loadingClose)s.loadingClose.actualizar(label);else{const show=root.SisVentas?.carga?.mostrar;if(typeof show!=='function')throw Error('Recargá la aplicación para usar el indicador de carga.');s.loadingClose=show(label);const element=document.getElementById('sv-cargando');if(element&&element.parentNode!==s.dialog){s.loadingHost={element,parent:element.parentNode,next:element.nextSibling};s.dialog.appendChild(element);}}}else releaseBusy(s);s.body.inert=s.busy&&!!s.pdfProgress;s.footer.inert=false;for(const child of s.footer.children)child.inert=s.busy&&!!s.pdfProgress&&child!==s.pdfProgress.element&&!child.classList.contains('sv-pd-share-action');for(const actions of s.footer.querySelectorAll('.sv-share-inline-actions'))actions.inert=s.busy&&!!s.pdfProgress;for(const b of s.dialog.querySelectorAll('button,input'))b.disabled=s.busy&&!(s.pdfProgress?b.hasAttribute('data-pdf-cancel'):b.hasAttribute('data-pd-close'));}

 function beginPdfProgress(s,total){const element=node('div','sv-pd-pdf-progress'),panel=node('div'),text=node('p','','Preparando PDF…'),bar=node('progress');element.setAttribute('role','status');element.setAttribute('aria-live','polite');bar.max=total;bar.value=0;bar.setAttribute('aria-label','Páginas de PDF completadas');const cancel=button('Cancelar',close);cancel.setAttribute('data-pdf-cancel','');panel.append(text,bar,cancel);element.append(panel);const actions=node('div','sv-pd-export-actions');for(const child of [...s.footer.children])if(!child.classList.contains('sv-pd-share-action'))actions.append(child);s.footer.prepend(actions);s.footer.insertBefore(element,s.footer.querySelector('.sv-pd-share-action'));s.footer.classList.add('is-exporting');s.pdfProgress={element,text,bar,actions,done:0,total};}
 function top(s,title){s.body.parentElement.scrollTop=0;s.body.scrollTop=0;s.body.replaceChildren();s.body.append(node('h2','sv-pd-heading',title));s.footer.replaceChildren();}
 function art(parent,record,dto,a){const src=a?.cover||(a?.images===false?'':photo(record,dto,true));if(src){const img=node('img');img.draggable=false;img.src=src;img.alt='Imagen de la propuesta';img.referrerPolicy='no-referrer';img.loading='lazy';img.decoding='async';parent.append(img);}else parent.append(node('div','sv-pd-cover-art','NIXA'));}
 async function coverData(file,maxLength){
  if(file.size>20*1024*1024)throw Error('Elegí una foto de hasta 20 MB.');
  if(!/^image\/(jpeg|png|webp|heic|heif|avif|jpg)$/i.test(file.type)&&!(!file.type&&/\.(jpe?g|webp|png|heic|heif|avif)$/i.test(file.name)))throw Error('Elegí una foto compatible, por ejemplo JPG o PNG.');
  let pic,url;
  try{if(typeof createImageBitmap==='function')pic=await createImageBitmap(file);}catch{}
  if(!pic){
   url=URL.createObjectURL(file);pic=new Image();
   try{await new Promise((resolve,reject)=>{pic.onload=resolve;pic.onerror=reject;pic.src=url;});}
   catch{URL.revokeObjectURL(url);throw Error('El celular no pudo leer esa foto. Probá con una copia JPG.');}
  }
  try{
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
   for(const limit of [1600,1280,960,720,480]){
    const scale=Math.min(1,limit/Math.max(pic.width,pic.height));
    canvas.width=Math.max(1,Math.round(pic.width*scale));canvas.height=Math.max(1,Math.round(pic.height*scale));
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(pic,0,0,canvas.width,canvas.height);
    for(const quality of [.88,.75,.6]){
     const data=canvas.toDataURL('image/jpeg',quality);
     if(data.startsWith('data:image/jpeg;base64,')&&data.length<=maxLength)return data;
    }
   }
   throw Error('Probá con una imagen más chica.');
  }finally{pic.close?.();if(url)URL.revokeObjectURL(url);}
 }
 function appearancePanel(s,sync,selected){
  const panel=node('div','sv-pd-options'),currency=node('select'),images=node('input'),message=node('small');
  const moneyLabel=node('label','','Moneda'),photoLabel=node('label');
  for(const [value,text] of [['ARS','Pesos (ARS)'],['USD','Dólares (USD)']]){
   const option=node('option','',text);option.value=value;currency.append(option);
  }
  currency.value=s.appearance.currency;currency.onchange=()=>s.appearance.currency=currency.value;
  images.type='checkbox';images.setAttribute('role','switch');images.checked=s.appearance.images;images.onchange=()=>s.appearance.images=images.checked;
  moneyLabel.append(currency);photoLabel.append(images,node('span','','Imágenes automáticas'));
  const slots=node('div','sv-pd-photos'),refreshers=[];
  message.setAttribute('role','status');
  panel.append(moneyLabel,photoLabel,slots,message);
  for(const [field,label,name] of [['cover','Portada','portada'],['page2','Página 2 · La propuesta','imagen de página 2'],['page3','Página 3 · Equipos y servicios','imagen de página 3']]){
   const slot=node('div','sv-pd-photo-slot'),file=node('input'),preview=node('img');
   const upload=node('label','sv-pd-file-target'),caption=node('span'),clear=button('Quitar',()=>save(''));
   file.type='file';file.accept='image/*';upload.append(caption,file);
   preview.alt=label;clear.setAttribute('aria-label','Quitar '+name);

   slot.append(node('strong','',label),upload,preview,clear);slots.append(slot);
   function key(){return 'sv.proposal.'+field+':'+JSON.parse(s.context).uid+':'+JSON.stringify([...selected].sort());}
   function refresh(){
    preview.hidden=clear.hidden=!s.appearance[field];clear.disabled=!!s.readingCover;
    if(s.appearance[field])preview.src=s.appearance[field];else preview.removeAttribute('src');
    caption.textContent=s.appearance[field]?'Cambiar '+name:'Cargar '+name;
    file.setAttribute('aria-label',caption.textContent);file.disabled=!selected.size||!!s.readingCover;
   }
   function save(data){
    s.appearance[field]=data;refresh();message.textContent='';
    try{if(data)localStorage.setItem(key(),data);else localStorage.removeItem(key());}
    catch{message.textContent='El cambio se aplica solo a esta presentación.';}
   }
   let previous;
   refreshers.push(()=>{
    if(previous!==key()){
     previous=key();s.appearance[field]='';message.textContent='';
     try{const data=localStorage.getItem(previous);if(data?.startsWith('data:image/jpeg;base64,'))s.appearance[field]=data;}catch{}
    }
    refresh();

   });
   file.onchange=async()=>{
    const pic=file.files[0],target=key();if(!pic||!valid(s)||s.readingCover)return;
    file.value='';s.readingCover=true;clear.disabled=true;message.textContent='Preparando imagen…';sync();
    try{const data=await coverData(pic,field==='cover'?220000:112000);if(valid(s)&&target===key())save(data);}
    catch(e){if(valid(s)&&target===key())message.textContent=e.name==='Error'?e.message:'No se pudo leer la imagen.';}
    finally{s.readingCover=false;clear.disabled=false;if(valid(s))sync();}
   };

  }
  s.refreshAppearance=()=>{
   slots.hidden=!selected.size;for(const refresh of refreshers)refresh();
   if(!message.textContent)message.textContent=selected.size?'Las fotos se guardan en este navegador para la selección actual y se incluyen en el QR y el PDF.':'Marcá abajo una propuesta para habilitar las fotos de portada y de las páginas 2 y 3.';
  };
  return panel;
 }
 function chooser(s){
  s.appearance??={currency:'ARS',images:true,cover:''};
  if(!valid(s))return;top(s,'Elegí las propuestas que querés presentar');s.deck=null;
  const selected=s.selected||(s.selected=new Set()),tools=node('div','sv-pd-selection-tools'),grid=node('div','sv-pd-grid'),count=node('span','sv-pd-selection-count'),all=button('Seleccionar todas',selectAll),none=button('Deseleccionar',()=>{selected.clear();sync();}),start=button('Presentar propuestas',()=>prepare(s,[...selected]));
  const choices=s.choices||[],checks=[];tools.append(all,none,count);s.body.append(tools,appearancePanel(s,sync,selected),grid);
  function anchor(){const key=[...selected][0];return choices.find(d=>d.record.fbKey===key)?.record|| (choices.length&&choices.every(d=>M().sameClient(choices[0].record,d.record))?choices[0].record:null);}
  function sync(){const base=anchor();for(const item of checks){item.check.checked=selected.has(item.record.fbKey);item.card.classList.toggle('is-selected',item.check.checked);}s.refreshAppearance();start.disabled=!selected.size||!!s.readingCover;none.disabled=!selected.size;all.disabled=!base;all.title=base?'Seleccionar las propuestas del mismo cliente, hasta 12':'Elegí una propuesta para seleccionar las del mismo cliente';count.textContent=selected.size+' seleccionadas · máximo 12 del mismo cliente';}
  function selectAll(){const base=anchor();if(!base)return;const same=choices.filter(d=>M().sameClient(base,d.record));selected.clear();same.slice(0,12).forEach(d=>selected.add(d.record.fbKey));s.status.textContent=same.length>12?'Se seleccionaron 12 propuestas.':'';sync();}
  for(const d of choices){const r=d.record,card=node('label','sv-pd-card sv-pd-choice');art(card,r,d.dto);const body=node('span','sv-pd-card-body'),check=node('input'),info=node('span','sv-pd-choice-info');check.type='checkbox';check.setAttribute('aria-label','Incluir '+(d.dto.number||r.id||r.numero||'presupuesto'));info.append(node('strong','',d.dto.title||M().scene(d.dto).title),node('small','',(d.dto.number||r.id||r.numero||'')+' · '+(d.dto.client||r.cliente||'')));body.append(check,info);card.append(body);grid.append(card);checks.push({record:r,card,check});check.onchange=()=>{const base=anchor();if(check.checked&&base&&selected.size&&!M().sameClient(base,r)){check.checked=false;s.status.textContent='Elegí propuestas del mismo cliente.';}else if(check.checked&&selected.size>=12){check.checked=false;s.status.textContent='Podés seleccionar hasta 12 propuestas.';}else{if(check.checked)selected.add(r.fbKey);else selected.delete(r.fbKey);s.status.textContent='';}sync();};}
  s.footer.append(start);sync();
 }
 async function hydrateChooser(s){
  if(!valid(s)||s.busy)return;top(s,'Elegí las propuestas que querés presentar');setBusy(s,'Cargando propuestas…');
  try{const choices=[],cache=new Map(),records=s.options.records.filter(r=>M().validKey(r.fbKey)&&r.eliminado!==true),keys=new Set();if(records.length>50)throw Error('Filtrá el listado para presentar hasta 50 propuestas visibles.');const fx=s.options.rate();for(let i=0;i<records.length;i++){const key=records[i].fbKey;if(keys.has(key))continue;keys.add(key);setBusy(s,'Cargando propuesta '+(i+1)+' de '+records.length+'…');const record=await read(s,key);if(record._svListSummary||record._svPagedSummary||record.eliminado===true||!record.items)throw Error('No se pudo consultar el presupuesto completo.');const dto=s.options.build(record,fx);cache.set(key,record);choices.push({record,dto});}if(!valid(s))return;s.originals=cache;s.choices=choices;if(choices.length===1)s.selected=new Set([choices[0].record.fbKey]);setBusy(s,'');chooser(s);}
  catch(e){if(valid(s)){setBusy(s,'');s.status.textContent=e.message||'No se pudieron cargar las propuestas.';s.footer.append(button('Reintentar',()=>hydrateChooser(s)));}}
 }
 async function read(s,key){if(!valid(s))throw Error('La sesión cambió.');const record=await s.options.readRecord(key);if(!valid(s))throw Error('La sesión cambió.');if(!record||record.fbKey&&record.fbKey!==key)throw Error('El presupuesto ya no está disponible.');return {...record,fbKey:key};}
 async function prepare(s,keys){
  if(!valid(s)||s.busy||s.readingCover)return;setBusy(s,'Cargando propuestas…');
  try{const records=[];for(let i=0;i<keys.length;i++){setBusy(s,'Cargando propuesta '+(i+1)+' de '+keys.length+'…');records.push(s.originals?.get(keys[i])||await read(s,keys[i]));}M().select(records,keys);const fx=s.options.rate();const decks=[];for(const record of records){const base=s.options.build(record,fx),closing=await root.SVProposalPresentationContext?.forRecord(record,base.number);if(!valid(s))return;const dto={...base,...(closing?{presentationClosing:closing}:{})};decks.push({record,dto,appearance:{...s.appearance},pages:M().pages(dto),signature:JSON.stringify(record)});}if(!valid(s))return;s.decks=decks;menu(s);}
  catch(e){if(valid(s))s.status.textContent=e.message||'No se pudieron preparar las propuestas.';}
  finally{if(valid(s)){const message=s.status.textContent;setBusy(s,'');if(message&&!message.startsWith('Cargando'))s.status.textContent=message;}}
 }
 function menu(s){if(!valid(s))return;top(s,s.decks[0].dto.client);const grid=node('div','sv-pd-grid');s.body.append(grid);s.deck=null;for(const d of s.decks){const card=button('',()=>{s.deck=d;s.page=0;show(s);});card.className='sv-pd-card';art(card,d.record,d.dto,d.appearance);const body=node('span','sv-pd-card-body');body.append(node('strong','',d.dto.title||M().scene(d.dto).title),node('small','',d.dto.number+' · '+d.dto.address),node('small','','Ver propuesta →'));card.append(body);grid.append(card);}s.footer.append(button('Cambiar selección',()=>chooser(s)),button('Descargar todas en PDF',()=>exportAll(s)));if(root.SVProposalShare){const share=node('div','sv-pd-share-action');s.footer.append(share);queueMicrotask(()=>{if(valid(s)&&!s.deck&&share.isConnected)root.SVProposalShare.mount({appearance:s.decks[0].appearance,budgetKeys:s.decks.map(d=>d.record.fbKey),clientName:s.decks[0].dto.client,rate:s.options.rate,context:s.options.context,loading:label=>{if(!valid(s))return()=>{};setBusy(s,label);return()=>{if(valid(s))setBusy(s,'');};}},share);});}}
 function slide(d,p){return root.SVProposalSlide.render({...d,itemsPhoto:p===d.pages[2]?d.appearance?.page3:'',photoURL:(p.kind==='cover'&&d.appearance?.cover)||(p.kind==='intro'&&d.appearance?.page2)||(d.appearance?.images===false?'':photo(d.record,d.dto)),overview:M().overview(d.dto)},p);}
 function show(s){
  if(!valid(s))return;top(s,s.deck.dto.number+' · '+(s.deck.dto.title||'Propuesta'));
  const stage=node('div','sv-pd-stage'),prev=button('‹',()=>{s.page--;show(s);}),next=button('›',()=>{s.page++;show(s);});
  prev.classList.add('sv-pd-page-nav','sv-pd-page-prev');next.classList.add('sv-pd-page-nav','sv-pd-page-next');
  prev.setAttribute('aria-label','← Anterior');next.setAttribute('aria-label','Siguiente →');prev.title='Anterior';next.title='Siguiente';
  prev.disabled=s.page===0;next.disabled=s.page===s.deck.pages.length-1;stage.append(prev,slide(s.deck,s.deck.pages[s.page]),next);s.body.append(stage);root.SVProposalSlide.fit?.(stage.querySelector('.sv-pd-slide'));
  s.footer.append(button('Ver propuestas',()=>menu(s)),node('span','sv-pd-page-count',s.page+1+' / '+s.deck.pages.length),button('Descargar PDF',()=>exportPdf(s)));
  s.body.tabIndex=0;s.body.focus({preventScroll:true});
 }
 let engineTask;
 function engine(){if(root.html2pdf)return Promise.resolve(root.html2pdf);if(!engineTask)engineTask=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';script.onload=()=>root.html2pdf?resolve(root.html2pdf):reject(Error('No se pudo cargar el generador de PDF.'));script.onerror=()=>reject(Error('No se pudo cargar el generador de PDF.'));document.head.append(script);}).catch(e=>{engineTask=null;throw e;});return engineTask;}
 async function pdfBlob(s,d){let stage;try{if(JSON.stringify(await read(s,d.record.fbKey))!==d.signature)throw Error('El presupuesto cambió. Volvé a seleccionar las propuestas para ver los datos actuales.');const run=await engine();if(!valid(s))return;stage=node('div','sv-pd-export');s.dialog.append(stage);const output=await run().set({jsPDF:{unit:'mm',format:[320,180],orientation:'landscape'}}).from(document.createElement('div')).toPdf().get('pdf');
   for(let i=0;i<d.pages.length;i++){if(!valid(s))return;setBusy(s,(s.pdfProgress?.prefix||'')+'Generando página '+(i+1)+' de '+d.pages.length+'…');stage.replaceChildren(slide(d,d.pages[i]));if(typeof root.SVProposalSlide.prepareCapture!=='function')throw Error('Recargá la aplicación para exportar la presentación.');await root.SVProposalSlide.prepareCapture(stage.firstElementChild);if(!valid(s))return;const worker=run().set({margin:0,jsPDF:{unit:'mm',format:[1100*25.4/96,619*25.4/96],orientation:'landscape'},html2canvas:{scale:1.5,useCORS:true,allowTaint:false,backgroundColor:'#101619',width:1100,height:619,scrollX:0,scrollY:0,windowWidth:root.innerWidth,windowHeight:root.innerHeight,onclone:function(doc){root.SVProposalSlide.validateCapture(doc.querySelector('.html2pdf__container .sv-pd-slide'));}}}).from(stage.firstElementChild).toCanvas(),canvas=await worker.get('canvas');if(!canvas?.width)throw Error('No se pudo generar una página.');if(i)output.addPage([320,180],'landscape');output.addImage(canvas.toDataURL('image/png'),'PNG',0,0,320,180,'proposal-page-'+i,'FAST');canvas.width=canvas.height=1;if(s.pdfProgress){s.pdfProgress.bar.value=++s.pdfProgress.done;}}
   if(!valid(s))return;if(JSON.stringify(await read(s,d.record.fbKey))!==d.signature)throw Error('El presupuesto cambió durante la exportación. Volvé a preparar la presentación.');if(!valid(s))return;setBusy(s,'Comprobando y preparando la descarga…');return output.output('blob');}finally{stage?.remove();}}
 function download(blob,name){const url=URL.createObjectURL(blob),link=node('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 function filename(d){return root.SVPresentationFiles.name(d.dto.title||M().scene(d.dto).title,d.dto.number);}
 async function exportPdf(s){if(!valid(s)||s.busy||!s.deck)return;const d=s.deck;beginPdfProgress(s,d.pages.length);setBusy(s,'Preparando PDF…');try{const blob=await pdfBlob(s,d);if(!valid(s)||!blob)return;download(blob,filename(d));s.status.textContent='PDF listo.';}catch(e){if(valid(s))s.status.textContent=e.message||'No se pudo generar el PDF.';}finally{if(valid(s)){const message=s.status.textContent;setBusy(s,'');show(s);s.status.textContent=message;}}}
 async function exportAll(s){if(!valid(s)||s.busy||s.deck||!s.decks?.length)return;beginPdfProgress(s,s.decks.reduce((n,d)=>n+d.pages.length,0));setBusy(s,'Preparando propuestas…');try{const files=[];for(let i=0;i<s.decks.length;i++){if(!valid(s))return;const d=s.decks[i];s.pdfProgress.prefix='Propuesta '+(i+1)+' de '+s.decks.length+' · ';setBusy(s,'Propuesta '+(i+1)+' de '+s.decks.length+'…');const blob=await pdfBlob(s,d);if(!valid(s)||!blob)return;files.push({name:filename(d),blob});}for(const d of s.decks){if(JSON.stringify(await read(s,d.record.fbKey))!==d.signature)throw Error('Un presupuesto cambió. Volvé a preparar la presentación.');}if(!valid(s))return;const zip=await root.SVPresentationFiles.zip(files);if(!valid(s))return;download(zip,'Propuestas.zip');s.status.textContent='Descarga lista: '+files.length+' propuestas en PDF.';}catch(e){if(valid(s))s.status.textContent=e.message||'No se pudieron descargar las propuestas.';}finally{if(valid(s)){const message=s.status.textContent;setBusy(s,'');menu(s);s.status.textContent=message;}}}

 function open(options){
  if(!options?.context?.().allowed||!M()||!Array.isArray(options.records)||typeof options.readRecord!=='function'||typeof options.build!=='function'||typeof options.rate!=='function')return;close();
  const dialog=node('dialog','sv-pd-dialog'),frame=node('div','sv-pd-frame'),header=node('header','sv-pd-header'),brand=node('strong','sv-pd-brand','NIXA'),status=node('p','sv-pd-status'),exit=button('Cerrar',()=>{if(active?.deck&&!active.busy&&valid(active))menu(active);else close();}),body=node('main','sv-pd-body'),footer=node('footer','sv-pd-footer');brand.append(node('small','','Tecnología para tu espacio'));status.setAttribute('role','status');status.setAttribute('aria-live','polite');exit.dataset.pdClose='1';dialog.setAttribute('aria-label','Presentar propuestas');header.append(brand,status,exit);frame.append(header,body,footer);dialog.append(frame);const s={options,dialog,body,footer,status,context:JSON.stringify(options.context()),focus:document.activeElement,lock:[document.documentElement,document.body].map(n=>[n,n.style.getPropertyValue('overflow'),n.style.getPropertyPriority('overflow')])};active=s;
  dialog.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close();});dialog.addEventListener('close',()=>{if(active===s)close();});dialog.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Tab'){const controls=[...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href],[tabindex="0"]')].filter(n=>n.getClientRects().length&&!n.closest('[inert]'));const first=controls[0],last=controls.at(-1);if(e.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){e.preventDefault();first?.focus();}return;}if(!valid(s)||s.busy||!s.deck||e.target.closest('input,select,textarea'))return;if(e.key==='ArrowRight'&&s.page<s.deck.pages.length-1){e.preventDefault();s.page++;show(s);}if(e.key==='ArrowLeft'&&s.page>0){e.preventDefault();s.page--;show(s);}});let touch=null;
  body.addEventListener('wheel',e=>{if(!s.deck||s.busy||!valid(s)||e.ctrlKey||e.metaKey||e.target.closest('input,select,textarea,button,a')||Math.abs(e.deltaX)>Math.abs(e.deltaY))return;e.preventDefault();const now=Date.now();if(s.wheelAt&&now-s.wheelAt<450)return;if(now-(s.wheelEventAt||0)>180)s.wheelDelta=0;s.wheelEventAt=now;s.wheelDelta=(s.wheelDelta||0)+e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?400:1);if(Math.abs(s.wheelDelta)<50)return;const page=Math.max(0,Math.min(s.deck.pages.length-1,s.page+(s.wheelDelta>0?1:-1)));s.wheelDelta=0;s.wheelAt=now;if(page!==s.page){s.page=page;show(s);}},{passive:false});
  body.addEventListener('touchstart',e=>{const touches=e.touches||e.changedTouches;touch=null;if(!s.deck||touches.length!==1||e.target.closest('button,input,select,textarea,a')||root.getSelection?.().toString())return;const t=touches[0];touch={x:t.clientX,y:t.clientY||0};},{passive:true});
  body.addEventListener('touchcancel',()=>{touch=null;},{passive:true});
  body.addEventListener('touchend',e=>{const start=touch;touch=null;if(!start||!valid(s)||s.busy||!s.deck||e.changedTouches.length!==1||root.getSelection?.().toString())return;const t=e.changedTouches[0],dx=t.clientX-start.x,dy=(t.clientY||0)-start.y;if(Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.3){const page=Math.max(0,Math.min(s.deck.pages.length-1,s.page+(dx<0?1:-1)));if(page!==s.page){s.page=page;show(s);}}},{passive:true});for(const name of ['click','pointerdown','pointerup'])dialog.addEventListener(name,e=>e.stopPropagation());document.body.append(dialog);dialog.showModal();s.lock.forEach(([n])=>n.style.setProperty('overflow','hidden'));hydrateChooser(s);exit.focus({preventScroll:true});
 }
 for(const name of ['sisventas:session-ended','sisventas:role-changed','sisventas:page-changed'])document.addEventListener(name,close);root.addEventListener('sisventas:connection-lost',close);
 root.SVProposalDeck=Object.freeze({open,close});
})(window);
