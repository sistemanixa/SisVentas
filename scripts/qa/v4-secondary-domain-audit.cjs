'use strict';
const fs=require('node:fs'),path=require('node:path');
function audit(root=path.resolve(__dirname,'../..')){
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),app=require(path.join(root,'test/helpers/active-app')).readActiveApp().source;
 const Policy=require(path.join(root,'js/core/domain-read-policy'));
 return ['procesos','tareas'].map(domain=>({domain,policy:Policy.domains[domain],pagePresent:new RegExp('id=["\']page-'+domain+'["\']').test(html),
  processReader:domain==='procesos'&&app.includes("'sisventas/procesos/cotizador/' + jobId")&&app.includes('window.fbOnValue(progresoRef'),
  status:domain==='procesos'?'EMBEDDED_PRICE_UPDATER_PROGRESS':'NO_IMPLEMENTED_READER_IDENTIFIED',accepted:false}));
}
if(require.main===module)console.log(JSON.stringify(audit(),null,2));
module.exports={audit};
