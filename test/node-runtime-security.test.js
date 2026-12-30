const { test } = require('node:test');
const assert = require('node:assert/strict');

test('backend tests run on the security-patched Node 24 runtime', () => {
    const [major, minor] = process.versions.node.split('.').map(Number);
    assert.equal(major, 24);
    assert.ok(minor >= 24, `Node ${process.versions.node} predates the December security fixes`);
});
