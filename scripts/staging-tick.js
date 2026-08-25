'use strict';

const { runTick } = require('../src/main');

runTick().then(result => {
  console.log(JSON.stringify({ event: 'staging-tick', skipped: Boolean(result.skipped), reason: result.reason, dataStatus: result.dataStatus, generatedAt: result.generatedAt }, null, 2));
}).catch(error => { console.error(error); process.exitCode = 1; });
