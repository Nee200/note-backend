const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

test('Mongoose query helpers and schema virtuals reject prototype paths without polluting objects', () => {
    const instance = new mongoose.Mongoose();
    const schema = new instance.Schema({ amount: Number });
    const Model = instance.model('SyntheticQueryGuard', schema);
    for (const path of ['__proto__', 'constructor', 'prototype']) {
        assert.throws(() => Model.find().where(path).gt(1));
        assert.throws(() => Model.find().gt(path, 1));
        assert.throws(() => schema.virtual(`${path}.securityProbe`));
    }
    assert.equal(Object.hasOwn(Object.prototype, '$gt'), false);
    assert.equal(Object.hasOwn(Object.prototype, 'securityProbe'), false);
    assert.deepEqual(Model.find().where('amount').gt(1).getFilter(), { amount: { $gt: 1 } });
});

test('Mongoose uses the patched 9.x release and retains explicit query and aggregate options', () => {
    const [major, minor, patch] = mongoose.version.split('.').map(Number);
    assert.equal(major, 9);
    assert.ok(minor > 13 || (minor === 13 && patch >= 5), 'GHSA-5cx5-32j5-vrmm requires Mongoose 9.13.5 or later');
    const instance = new mongoose.Mongoose();
    const Model = instance.model('SyntheticOptions', new instance.Schema({ amount: Number }));
    const options = Object.freeze({ maxTimeMS: 1500 });
    const query = Model.find().setOptions(options);
    const aggregate = Model.aggregate().option(options);
    assert.equal(query.getOptions().maxTimeMS, 1500);
    assert.equal(aggregate.options.maxTimeMS, 1500);
    assert.equal(Model.find().getOptions().maxTimeMS, undefined);
});
