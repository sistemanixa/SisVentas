'use strict';
// Test-only: instala el SDK ficticio existente en el lector REAL. No reemplaza
// detail, permisos, readiness, originales ni comprobación de pertenencia.
async function installOTPointReader(page){
 await page.evaluate(()=>{
  if(!window.SVRecordLists?.install)throw Error('Falta el lector real de originales');
  const saved={fbGet:window.fbGet,fbOnValue:window.fbOnValue,fbQuery:window.fbQuery};
  if(typeof saved.fbGet!=='function'||typeof window.fbRef!=='function')throw Error('Falta SDK ficticio de lectura');
  // El fixture comercial ya provee listados y sus gates; mantener ese puerto.
  // detail usa el mismo get puntual auditado y original completo de su backend.
  window.SVRecordLists.install({sdk:{ref:window.fbRef,get:saved.fbGet,onValue:saved.fbOnValue,query:saved.fbQuery}});
  Object.assign(window,saved);
 });
}
module.exports={installOTPointReader};
