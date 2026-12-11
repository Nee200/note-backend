const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pipeline } = require('node:stream/promises');

async function verify() {
    const npmRoot = await fs.realpath(process.cwd());
    const manifest = path.join(npmRoot, 'package.json');
    const fromNpm = createRequire(manifest);
    const version = fromNpm('tar/package.json').version;
    assert.equal(version, '7.5.24');
    const tar = fromNpm('tar');
    const entries = [];
    await pipeline(
        tar.c({ cwd: npmRoot, portable: true }, ['package.json']),
        tar.t({ strict: true, onentry: entry => entries.push({ name: entry.path, size: entry.size }) })
    );
    assert.deepEqual(entries, [{ name: 'package.json', size: (await fs.stat(manifest)).size }]);
    return { version, archiveEntries: entries.length };
}

if (require.main === module) verify().then(result => console.log(JSON.stringify(result))).catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
