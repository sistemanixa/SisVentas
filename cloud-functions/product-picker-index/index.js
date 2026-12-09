'use strict';
const { onValueWritten } = require('firebase-functions/v2/database');
const { applicationDefault } = require('firebase-admin/app');
const Projector = require('./projector');
const Store = require('./store');
const M = require('./product-picker-search-model');
const { MASTER, PUBLIC_CATALOG } = require('./lanes');

const { databaseURL, instance, region, serviceAccount } = require('./deployment-config');

const credential = applicationDefault();
const projectors = Object.fromEntries(['internal','public'].map(laneId => [laneId, Projector.create({
  laneId, store: Store.create({ laneId, databaseURL,
    accessToken: async () => (await credential.getAccessToken()).access_token })
})]));

function signal(path, lanes) {
  return onValueWritten({
    ref: '/' + path + '/{productKey}', instance,
    region, serviceAccount,
    retry: true, minInstances: 0, maxInstances: 2, concurrency: 4, timeoutSeconds: 30
  }, event => processSignal(event, lanes));
}

async function processSignal(event, lanes) {
  if (event.instance !== instance || !M.key(event.params?.productKey) ||
      typeof event.id !== 'string' || !event.id || event.id.length > 512) {
    console.warn(JSON.stringify({ kind: 'product_picker_projection', status: 'review', code: 'INVALID_SIGNAL' }));
    return;
  }
  const results = await Promise.allSettled(lanes.map(async laneId => {
    try {
      const result = await projectors[laneId].project({ productKey: event.params.productKey, eventId: event.id });
      console.info(JSON.stringify({ kind: 'product_picker_projection', lane: laneId, ...result }));
    } catch (error) {
      if (!['SV_PRODUCT_PICKER_PROJECTION_INVALID','SV_PRODUCT_PICKER_DATA_BUDGET'].includes(error.code)) throw error;
      console.warn(JSON.stringify({ kind: 'product_picker_projection', lane: laneId, status: 'review', code: error.code }));
    }
  }));
  if (results.some(result => result.status === 'rejected')) {
    throw Object.assign(Error('No se confirmó una proyección de catálogo.'), { code: 'SV_PRODUCT_PICKER_SIGNAL_RETRY' });
  }
}

exports.projectProductPickerIndex = signal(MASTER, ['internal','public']);
exports.projectPublicProductPickerIndex = signal(PUBLIC_CATALOG, ['public']);
