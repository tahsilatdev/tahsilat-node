'use strict';

const childProcess = require('child_process');
const path = require('path');

const ESM_MINIMUM = [12, 20];

function supportsEsModules() {
  const parts = process.versions.node.split('.').map(Number);

  return parts[0] > ESM_MINIMUM[0] || (parts[0] === ESM_MINIMUM[0] && parts[1] >= ESM_MINIMUM[1]);
}

require('./smoke.cjs')
  .then(function () {
    if (!supportsEsModules()) {
      console.log('ES module smoke test skipped on Node ' + process.version);
      return;
    }

    const result = childProcess.spawnSync(process.execPath, [path.join(__dirname, 'smoke.mjs')], {
      stdio: 'inherit',
    });

    if (result.status !== 0) {
      process.exit(result.status === null ? 1 : result.status);
    }
  })
  .catch(function (error) {
    console.error(error);
    process.exit(1);
  });
