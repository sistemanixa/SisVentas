(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root?.document)root.SVNFCReader=api.createUI(root);})(typeof window==='object'?window:null,function(){
 'use strict';
 function decode(value){
  if(typeof value!=='string')throw Error('Ingresá el código hexadecimal de la llave.');
  const raw=value.trim().replace(/^0x/i,'');let bytes;
  if(/[\s:-]/.test(raw)){const parts=raw.split(/[\s:-]+/);if(parts.some(part=>!/^[a-f0-9]{2}$/i.test(part)))throw Error('Revisá el código: cada grupo debe tener dos caracteres hexadecimales.');bytes=parts.map(part=>part.toUpperCase());}
  else{if(!/^(?:[a-f0-9]{2}){1,32}$/i.test(raw))throw Error('Ingresá un código hexadecimal completo, de a dos caracteres.');bytes=raw.toUpperCase().match(/../g);}
  if(!bytes.length||bytes.length>32)throw Error('El código de la llave no tiene una longitud válida.');
  const reversed=[...bytes].reverse();return Object.freeze({original:bytes.join(':'),inverted:reversed.join(':'),decimal:BigInt('0x'+reversed.join('')).toString()});
 }
 function createReader(env){
  let generation=0,controller=null,reader=null,timer=null;
  const later=env.setTimeout||setTimeout,cancel=env.clearTimeout||clearTimeout;
  function stop(){generation++;cancel(timer);timer=null;const pending=controller;controller=null;if(reader){reader.onreading=null;reader.onreadingerror=null;reader=null;}pending?.abort();}
  async function start(){
   stop();const turn=generation;
   if(!env.isSecureContext||typeof env.NDEFReader!=='function'){env.onStatus('Este navegador no permite leer NFC. Abrí SisVentas en Chrome para Android.','unavailable');return false;}
   controller=new env.AbortController();const active=controller;
   try{
    reader=new env.NDEFReader();const scanner=reader;env.onStatus('Preparando lector…','starting');
    scanner.onreading=event=>{if(generation!==turn)return;try{const result=decode(event.serialNumber);stop();env.onRead(result);env.onStatus('Llave leída.','read');}catch(_){stop();env.onStatus('No se pudo obtener el identificador de esta llave. Algunas requieren la app Android.','error');}};
    scanner.onreadingerror=()=>{if(generation!==turn)return;stop();env.onStatus('No se pudo leer esta llave. Volvé a acercarla; algunas requieren la app Android.','error');};
    await scanner.scan({signal:active.signal});if(generation!==turn)return false;timer=later(()=>{if(generation!==turn)return;stop();env.onStatus('No se detectó una etiqueta compatible. Volvé a intentar; algunas llaves requieren la app Android.','error');},30000);env.onStatus('Acercá la llave a la parte trasera del equipo.','scanning');return true;
   }catch(error){if(generation!==turn)return false;stop();env.onStatus(error.name==='NotAllowedError'?'No se permitió usar NFC. Habilitá el permiso y volvé a intentar.':error.name==='NotSupportedError'?'El equipo o esta llave no permiten la lectura desde la web.':error.name==='NotReadableError'?'No se pudo acceder al NFC. Verificá que esté activado.':'No se pudo iniciar el lector. Verificá el NFC y volvé a intentar.','error');return false;}
  }
  return Object.freeze({start,stop});
 }
 function createUI(env){
  const document=env.document;let current=null;
  function close(restoreFocus=true){const session=current;if(!session)return;current=null;session.reader.stop();if(session.dialog.open)session.dialog.close();session.dialog.remove();document.body.style.overflow=session.overflow;env.svSincronizarPilaModales?.();if(restoreFocus!==false)env.requestAnimationFrame(()=>{if(!current&&session.focus?.isConnected&&session.focus.getClientRects().length&&!session.focus.closest('[inert]'))session.focus.focus({preventScroll:true});});}
  function open(options={}){
   if(current){current.dialog.focus();return;}
   const dialog=document.createElement('dialog'),session={dialog,focus:options.returnFocus||document.activeElement,overflow:document.body.style.overflow,value:null,scanning:false};current=session;
   dialog.className='sv-nfc-reader';dialog.setAttribute('aria-labelledby','sv-nfc-title');dialog.setAttribute('data-sv-escape-owner','true');dialog.style.cssText='position:fixed;inset:0;margin:auto;box-sizing:border-box;width:min(560px,calc(100% - 24px));max-height:90dvh;overflow:auto;overscroll-behavior:contain;border:1px solid var(--border,#34445c);border-radius:16px;padding:0;background:var(--bg2,#111e30);color:var(--text,#e5edf7)';
   dialog.innerHTML='<style>.sv-nfc-reader::backdrop{background:rgba(0,0,0,.65)}.sv-nfc-reader button.btn{min-height:44px!important}.sv-nfc-head{position:sticky;top:0;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 20px;background:var(--bg2,#111e30);border-bottom:1px solid var(--border,#34445c)}.sv-nfc-head h3{margin:0;font-size:17px}.sv-nfc-body{padding:20px}.sv-nfc-body p{color:var(--text2);line-height:1.5}.sv-nfc-result{padding:18px;border:1px solid var(--border);border-radius:12px;background:var(--bg);margin:18px 0}.sv-nfc-result small,.sv-nfc-codes dt{color:var(--text3);font-size:11px}.sv-nfc-result output{display:block;font-size:clamp(22px,5.5vw,32px);font-weight:700;overflow-wrap:anywhere;user-select:text;margin:8px 0 16px;line-height:1.3;font-variant-numeric:tabular-nums}.sv-nfc-codes{display:grid;gap:12px;margin:16px 0 0}.sv-nfc-codes dd{margin:4px 0 0;overflow-wrap:anywhere;font-family:monospace;font-size:14px;user-select:text}.sv-nfc-manual{margin-top:18px}.sv-nfc-manual summary{cursor:pointer;min-height:36px;align-content:center;color:var(--text2)}.sv-nfc-manual label{display:block;font-size:12px;margin:12px 0 6px;color:var(--text2)}.sv-nfc-manual input{box-sizing:border-box;width:100%;min-height:44px}.sv-nfc-manual button{margin-top:10px}.sv-nfc-note{font-size:12px;margin:14px 0 0}.sv-nfc-body [role=status]{min-height:42px;margin:12px 0 0;font-size:13px}.sv-nfc-reader [data-read]{width:100%}</style><header class="sv-nfc-head"><h3 id="sv-nfc-title"><i class="ti ti-nfc" aria-hidden="true"></i> Lector NFC</h3><button class="btn btn-sm btn-icon" type="button" data-close aria-label="Cerrar lector NFC" style="width:44px;min-width:44px;font-size:24px;line-height:1"><span aria-hidden="true">×</span></button></header><section class="sv-nfc-body"><p>Leé el identificador de la llave y copiá su número decimal.</p><button class="btn btn-primary" type="button" data-read><i class="ti ti-nfc" aria-hidden="true"></i> Leer llave NFC</button><p role="status" aria-live="polite"></p><div class="sv-nfc-result"><small>NÚMERO DECIMAL</small><output data-decimal>—</output><button class="btn btn-sm" type="button" data-copy disabled><i class="ti ti-copy" aria-hidden="true"></i> Copiar decimal</button><dl class="sv-nfc-codes"><div><dt>Original · hexadecimal</dt><dd data-original>—</dd></div><div><dt>Invertido · hexadecimal</dt><dd data-inverted>—</dd></div></dl></div><details class="sv-nfc-manual"><summary>Ingresar un código de la app</summary><form><label for="sv-nfc-hex">Código hexadecimal original</label><input id="sv-nfc-hex" class="search-input" type="text" placeholder="04:A1:B2:C3" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="96"><button class="btn btn-sm" type="submit">Convertir código</button></form></details><p class="sv-nfc-note">La lectura web funciona con etiquetas NFC compatibles. Algunos llaveros requieren la app Android.</p></section>';
   const button=dialog.querySelector('[data-read]'),copy=dialog.querySelector('[data-copy]'),status=dialog.querySelector('[role=status]');
   const active=()=>current===session;
   function show(result){if(!active())return;session.value=result;dialog.querySelector('[data-decimal]').textContent=result?.decimal||'—';dialog.querySelector('[data-original]').textContent=result?.original||'—';dialog.querySelector('[data-inverted]').textContent=result?.inverted||'—';copy.disabled=!result;}
   function message(text,state){if(!active())return;session.scanning=state==='scanning';button.disabled=state==='starting';button.textContent=session.scanning?'Detener lectura':session.value?'Leer otra llave':'Leer llave NFC';status.textContent=text;}
   session.reader=createReader({NDEFReader:env.NDEFReader,isSecureContext:env.isSecureContext,AbortController:env.AbortController,onRead:show,onStatus:message});
   button.onclick=()=>{if(session.scanning){session.reader.stop();message('Lectura detenida.','stopped');return;}show(null);session.reader.start();};
   dialog.addEventListener('keydown',event=>{if(event.key!=='Tab')return;const controls=[...dialog.querySelectorAll('button,input,summary,[tabindex]')].filter(el=>{const hiddenDetails=el.closest('details:not([open])');return !el.disabled&&el.tabIndex>=0&&el.getClientRects().length&&(!hiddenDetails||el.tagName==='SUMMARY'&&el.parentElement===hiddenDetails);});if(!controls.length){event.preventDefault();return;}const first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first||!event.shiftKey&&document.activeElement===last){event.preventDefault();event.stopPropagation();(event.shiftKey?last:first).focus({preventScroll:true});}});
   dialog.querySelector('[data-close]').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});dialog.addEventListener('close',()=>{if(active())close();});
   dialog.querySelector('form').onsubmit=event=>{event.preventDefault();session.reader.stop();try{show(decode(dialog.querySelector('input').value));message('Código convertido.','read');}catch(error){show(null);message(error.message,'error');}};
   copy.onclick=async()=>{if(!session.value)return;const value=session.value.decimal;try{await env.navigator.clipboard.writeText(value);if(active())message('Número decimal copiado.','copied');}catch(_){if(active())message('No se pudo copiar. Mantené presionado el número para copiarlo.','error');}};
   document.body.append(dialog);document.body.style.overflow='hidden';dialog.showModal();
   if(typeof env.NDEFReader!=='function'||!env.isSecureContext){button.disabled=true;status.textContent='Este navegador no permite leer NFC. Abrí SisVentas en Chrome para Android o ingresá un código de la app.';}
   (button.disabled?dialog.querySelector('[data-close]'):button).focus({preventScroll:true});
  }
  env.addEventListener('pagehide',()=>close(false));document.addEventListener('visibilitychange',()=>{if(document.hidden)close(false);});document.addEventListener('sisventas:session-ended',()=>close(false));document.addEventListener('sisventas:page-changed',()=>close(false));
  return Object.freeze({open,close});
 }
 return Object.freeze({decode,createReader,createUI});
});
