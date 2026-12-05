'use strict';

const { purchaseNativeBrowser } = require('./purchase-native-browser.cjs');

// Pass the actual RAW dispatcher, already bound to the temporary emulator.
// This function does not create or seed an emulator.
module.exports = function purchaseNativePreview({ native, issuer, dispatcher, sourceRoot, orderKey, masters }) {
  return purchaseNativeBrowser({
    native, issuer, projector: dispatcher, sourceRoot, orderKey, masters,
    uid: 'fixture_admin', launchBrowser: false, holdProject: false, preview: true
  });
};
