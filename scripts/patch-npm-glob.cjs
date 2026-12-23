// Upstream backports for the package versions bundled in npm 11.21.2.
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { execFileSync } = require('node:child_process');
const verify = require('./verify-npm-glob.cjs');
const globBackport = {
    name: 'glob', original: '13.0.6', version: '13.0.7', report: 'note-security-patches.json',
    integrity: 'sha512-wfsFgXQ8A3SEI9XGf7Nl3Y9l7ffSrGh7SUCT7vU/2CzYPep9kjxAn1S40F9OPKxAMGCVl7HtNlJhrCJUeUq83g=='
};
const tarBackport = {
    name: 'tar', original: '7.5.22', version: '7.5.24', report: 'note-security-tar.json',
    integrity: 'sha512-to/OxuCk5DeVONcjjODT7aeoRq5NIPPlfPc0tNML+wLlnf6u5BcJz97Uukv3pT3jzorkFhUevylkAiBr+ZmV2w=='
};
const parserBackport = {
    name: 'postcss-selector-parser', original: '7.1.6', version: '7.1.8', report: 'note-security-parser.json',
    integrity: 'sha512-4CrD1SdKVx3bWOXG6Mh5YI9s/NTEgMq4T+O0T4wj2JqGhxbi8BAPc8BJYDVrVOqXBbWGX7YMO3f3ldOSscdCew=='
};
const readJson = async file => JSON.parse(await fs.readFile(file, 'utf8'));
function child(parent, name) {
    const result = path.resolve(parent, name);
    assert.equal(path.dirname(result), parent, 'Only direct children of the verified directory may be changed');
    return result;
}
async function removeOwned(parent, name) {
    const target = child(parent, name);
    assert.equal(await fs.realpath(path.dirname(target)), parent);
    await fs.rm(target, { recursive: true, force: true });
}
async function installBackport(npmRoot, { name, original, version, report, integrity }) {
    const fromNpm = createRequire(path.join(npmRoot, 'package.json'));
    const npm = await readJson(path.join(npmRoot, 'package.json'));
    assert.equal(npm.name, 'npm'); assert.equal(npm.version, '11.21.2', 'Reassess this backport when updating npm');
    const modules = await fs.realpath(path.join(npmRoot, 'node_modules'));
    const destination = child(modules, name);
    assert.equal(await fs.realpath(destination), destination, 'Refusing a linked package directory');
    assert.equal(fromNpm.resolve(name + '/package.json'), path.join(destination, 'package.json'));
    const before = await readJson(path.join(destination, 'package.json'));
    assert.equal(before.name, name);
    assert.ok([original, version].includes(before.version), 'Unexpected bundled ' + name + '; review before replacing');
    const url = 'https://registry.npmjs.org/' + name + '/-/' + name + '-' + version + '.tgz';
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
    assert.equal(response.status, 200);
    let size = 0; const chunks = [];
    for await (const chunk of response.body) { size += chunk.length; assert.ok(size <= 8000000, 'Package exceeds size limit'); chunks.push(chunk); }
    const archive = Buffer.concat(chunks);
    assert.equal('sha512-' + crypto.createHash('sha512').update(archive).digest('base64'), integrity, 'Package integrity mismatch');
    const suffix = crypto.randomBytes(6).toString('hex');
    const staged = child(modules, '.note-' + name + '-new-' + suffix);
    const rollback = child(modules, '.note-' + name + '-old-' + suffix);
    await fs.mkdir(staged);
    let moved = false, activated = false;
    try {
        const tar = fromNpm('tar');
        await new Promise((resolve, reject) => {
            const extraction = tar.x({ cwd: staged, strip: 1, strict: true, preservePaths: false,
                filter: (file, entry) => {
                    assert.ok(file.startsWith('package/') && !file.split(/[\\/]/).includes('..'), 'Unexpected archive path');
                    assert.ok(['File', 'Directory'].includes(entry.type), 'Links are not permitted in the backport');
                    return true;
                } });
            extraction.on('error', reject); extraction.on('close', resolve); extraction.end(archive);
        });
        const after = await readJson(path.join(staged, 'package.json'));
        assert.equal(after.name, name);
        assert.equal(after.version, version);
        if (name === 'postcss-selector-parser') {
            // 7.1.8 removes cssesc. No new dependency or range change is allowed.
            const expected = { 'util-deprecate': '^1.0.2' };
            assert.deepEqual(before.dependencies, before.version === original ? { ...expected, cssesc: '^3.0.0' } : expected);
            assert.deepEqual(after.dependencies, expected);
        } else {
            assert.deepEqual(after.dependencies, before.dependencies, 'The backport must not change dependency ranges');
        }
        const semver = fromNpm('semver');
        for (const [name, range] of Object.entries(after.dependencies)) assert.ok(semver.satisfies(fromNpm(name + '/package.json').version, range), name + ' does not meet the backport requirements');
        // Both rename targets are direct children of the verified npm node_modules.
        await fs.rename(destination, rollback); moved = true;
        await fs.rename(staged, destination); activated = true;
        const verifier = path.join(__dirname, 'verify-npm-' + name + '.cjs');
        const checks = JSON.parse(execFileSync(process.execPath, [verifier], { cwd: npmRoot, encoding: 'utf8', windowsHide: true, timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }));
        const evidence = { npm: npm.version, package: name, before: before.version, after: after.version, integrity, checkedAt: new Date().toISOString(), checks };
        await fs.writeFile(path.join(npmRoot, report), JSON.stringify(evidence, null, 2));
        moved = false; // Verified installation is committed; cleanup failure must not undo it.
        await removeOwned(modules, path.basename(rollback));
        return evidence;
    } catch (error) {
        if (moved) {
            if (activated) await removeOwned(modules, name);
            await fs.rename(rollback, destination);
        }
        throw error;
    } finally { await removeOwned(modules, path.basename(staged)); }
}
async function patch(npmRoot) {
    const result = await installBackport(npmRoot, globBackport);
    return { status: 'patched', npm: result.npm, previousGlob: result.before, glob: result.after, checks: result.checks };
}
const patchTar = npmRoot => installBackport(npmRoot, tarBackport);
const patchParser = npmRoot => installBackport(npmRoot, parserBackport);
if (require.main === module) (async () => {
    // Only the npm bundled with the running Node distribution is a CLI target.
    // CI and Cloudflare first install the pinned npm into that private prefix.
    const target = process.platform === 'win32'
        ? path.join(path.dirname(process.execPath), 'node_modules/npm')
        : path.resolve(path.dirname(process.execPath), '../lib/node_modules/npm');
    const npmRoot = await fs.realpath(target);
    const glob = await patch(npmRoot);
    const tar = await patchTar(npmRoot);
    const parser = await patchParser(npmRoot);
    console.log(JSON.stringify({ ...glob, tar, parser }));
})().catch(error => { console.error(JSON.stringify({ name: error.name, code: error.code, message: error.message, actual: error.actual, expected: error.expected })); process.exitCode = 1; });
module.exports = { patch, patchTar, patchParser, verify };
