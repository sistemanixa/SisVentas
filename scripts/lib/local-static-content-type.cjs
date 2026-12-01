'use strict';
const path=require('node:path');
// Local previews must serve ES modules as JavaScript: PDF.js and its worker
// reject application/octet-stream before any document evidence can be read.
const types=Object.freeze({'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'});
module.exports=Object.freeze({contentType:name=>types[path.extname(name).toLowerCase()]||'application/octet-stream'});
