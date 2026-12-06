'use strict';
const path=require('node:path'),{createRequire}=require('node:module');
const productRoot=path.resolve(process.env.SV_OT_STOCK_BACKEND_ROOT||path.join(__dirname,'../../cotizador'));
module.exports={productRoot,req:createRequire(path.join(productRoot,'index.js'))};
