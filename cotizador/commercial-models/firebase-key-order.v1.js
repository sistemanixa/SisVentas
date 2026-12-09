(function(root,factory){'use strict';const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SVFirebaseKeyOrder=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
function numericKey(key) {
  const value = Number(key);
  return /^-?0*\d{1,10}$/.test(key) && value >= -2147483648 && value <= 2147483647 ? value : null;
}
function compareKeys(left, right) {
  if (left === right) return 0;
  const a = numericKey(left), b = numericKey(right);
  if (a !== null && b !== null) return a - b || left.length - right.length;
  if (a !== null) return -1;
  if (b !== null) return 1;
  return left < right ? -1 : 1;
}
return Object.freeze({compareKeys});
});
