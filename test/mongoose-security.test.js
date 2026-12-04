const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

test('Mongoose rejects untrusted internal operators and protects hidden fields', async t => {
    const database = await MongoMemoryServer.create({ binary: { version: '8.0.38' }, instance: { ip: '127.0.0.1', dbName: 'note-test-mongoose-security' }, spawn: { windowsHide: true } });
    t.after(async () => { await mongoose.disconnect(); await database.stop(); });
    await mongoose.connect(database.getUri('note-test-mongoose-security'));
    const User = mongoose.model('MongooseSecurityProbe', new mongoose.Schema({
        name: String, password: { type: String, select: false },
        profile: { bio: String, secret: { type: String, select: false } }
    }));
    await User.create({ name: 'synthetic', password: 'synthetic-private', profile: { bio: 'public', secret: 'synthetic-private' } });

    await assert.rejects(User.findOne({ $_internalSchemaXor: [{ name: { $ne: null } }] }).setOptions({ sanitizeFilter: true }).exec(), /sanitizeFilter|not allowed/i);
    for (const projection of ['-name +password', '-+password', { name: { $concat: ['$password'] } }, 'profile']) {
        const result = await User.findOne({ name: 'synthetic' }).sanitizeProjection(true).select(projection).lean();
        assert.ok(result);
        assert.equal(JSON.stringify(result).includes('synthetic-private'), false, `private field leaked for ${JSON.stringify(projection)}`);
    }
    const nestedExclusion = await User.findOne({ name: 'synthetic' }).select({ profile: { bio: 0 } }).lean();
    assert.ok(nestedExclusion);
    assert.equal(JSON.stringify(nestedExclusion).includes('synthetic-private'), false, 'schema-hidden fields remain hidden without sanitizeProjection');
    const trusted = await User.findOne({ name: 'synthetic' }).select('+password').lean();
    assert.equal(trusted.password, 'synthetic-private', 'explicit trusted internal selection continues to work');
});
