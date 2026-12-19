'use strict';
// Pure checked transformations over reviewed native source. No filesystem/network.
function once(source,anchor,replacement,label){if(typeof source!=='string'||source.split(anchor).length!==2)throw Error('Anchor nativo incompatible: '+label);return source.replace(anchor,replacement);}
function store(source){return adaptStore(source,['const api={read,acquire,commit,abort,','const api={read,readQuery,acquire,commit,abort,']);}
function adaptStore(source,anchors){
 if(typeof source!=='string'||source.includes('employeeResourcesCommitVersion')||source.includes("require('./employee-resources-policy')"))throw Error('Store laboral ya integrado o incompatible.');
 const matches=anchors.filter(a=>source.includes(a));
 if(matches.length!==1||source.split(matches[0]).length!==2)throw Error('Anchor nativo incompatible: store readiness');
 source=once(source,"const override=service('commit',lease,actor);","const override=service('commit',lease,actor);Object.assign(override.token,require('./employee-resources-policy').reserved(actor?.claims));if(actor?.employeeResources||actor.operation?.startsWith('employee-resources-')){Object.assign(override.token,require('./employee-resources-policy').validate(actor,lease,patch));}",'store commit');
 source=once(source,matches[0],matches[0].replace('const api={','const api={employeeResourcesCommitVersion:1,'),'store readiness');return source;
}
function index(source){
 return route(once(source,"const employeeAvailability = require('./employee-availability')","const employeeResources=require('./employee-resources').create({authorize:laborWriteGateway.authorize,store:laborRuntime.store,guard:laborRuntime.guard,enabled:laborScopedEnabled&&process.env.EMPLOYEE_RESOURCES_ENABLED==='true'});\nconst employeeResourcesHTTP=require('./employee-resources-http').create({service:employeeResources,readBody,send});\nconst employeeAvailability = require('./employee-availability')",'index service'));
}
function route(source){if(source.includes('await employeeResourcesHTTP(req,res)'))throw Error('Ruta laboral ya integrada.');const anchor='  const pathname = requestUrl.pathname;';return once(source,anchor,anchor+"\n  if(req.method!=='OPTIONS'&&await employeeResourcesHTTP(req,res))return;",'index route');}

// V4 is a separate offline package. Never infer a compatible store by substring
// alone. The fingerprint binds the 21 account files, 5 resources and 4 host files.
function assembleV4(read){
 const {ACCOUNTS,CLOTHING,DERIVED}=require('../stage-combined-runtime.cjs');
 const names=[...ACCOUNTS,...CLOTHING,...DERIVED].sort();
 const entries=names.map(n=>[n,read(n).toString('utf8').replace(/\r\n/g,'\n')]);
 const sha=require('node:crypto').createHash('sha256').update(JSON.stringify(entries)).digest('hex');
 if(sha!=='5b12c832f0516be6b8d6fd0c69d6e204f2e2702b51b06774322a3ebc4c4071e8')throw Error('Fuentes V4 sin verificar');
 const files=Object.fromEntries(entries);
 const anchor="const api={createSaleDeletePreparationReader:";
 files['labor-rtdb-store.js']=adaptStore(files['labor-rtdb-store.js'],[anchor]);
 files['index.js']=index(files['index.js']);
 return {files,sourceFingerprint:sha,activation:false};
}
module.exports={store,index,route,assembleV4};
