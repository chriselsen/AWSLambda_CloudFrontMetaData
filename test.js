// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const dns = require('dns').promises;
const { handler } = require('./CloudFrontMetaData.nodejs');

const ptr = { '70.132.61.135': ['server-70-132-61-135.sfo5.r.cloudfront.net'] };
dns.reverse = async (ip) => {
  if (ip === '1.1.1.1') return new Promise(() => {});          // never answers
  if (ptr[ip]) return ptr[ip];
  const e = new Error('not found'); e.code = 'ENOTFOUND'; throw e;
};

const lines = (s) => Object.fromEntries(s.trim().split('\n').map((l) => l.split('=')));

test('IPv6 viewer, HTTP/2, edge found on the second hop', async () => {
  const out = await handler({ headers: {
    'X-Forwarded-For': '2600:1f14::1, 15.158.0.116, 70.132.61.135',
    'Via': '2.0 abc.cloudfront.net (CloudFront)' } });
  assert.deepStrictEqual(lines(out), { ipver: 'IPv6', httpver: '2.0', edgeloc: 'sfo', sourceIP: '2600:1f14::1', viewercountry: 'unk', viewercity: 'unk' });
  assert.ok(out.endsWith('\n'));
});

test('IPv4 viewer, no PTR record gives unk', async () => {
  const out = await handler({ headers: { 'x-forwarded-for': '203.0.113.5, 15.158.231.99', via: '1.1 abc.cloudfront.net (CloudFront)' } });
  assert.deepStrictEqual(lines(out), { ipver: 'IPv4', httpver: '1.1', edgeloc: 'unk', sourceIP: '203.0.113.5', viewercountry: 'unk', viewercity: 'unk' });
});

test('HTTPS prefix is removed from the HTTP version', async () => {
  const out = await handler({ headers: { 'X-Forwarded-For': '203.0.113.5', 'Via': 'HTTPS/1.1 abc' } });
  assert.strictEqual(lines(out).httpver, '1.1');
});

test('missing headers do not crash', async () => {
  assert.deepStrictEqual(lines(await handler({})), { ipver: 'IPv4', httpver: 'unk', edgeloc: 'unk', sourceIP: 'unk', viewercountry: 'unk', viewercity: 'unk' });
});

test('a lookup that never answers times out', async () => {
  const start = Date.now();
  const out = await handler({ headers: { 'X-Forwarded-For': '203.0.113.5, 1.1.1.1' } });
  assert.strictEqual(lines(out).edgeloc, 'unk');
  assert.ok(Date.now() - start < 5000);
});

test('viewer country and city are returned, percent-decoded', async () => {
  const out = await handler({ headers: { 'X-Forwarded-For': '203.0.113.5',
    'cloudfront-viewer-country': 'BR', 'CloudFront-Viewer-City': 'S%C3%A3o%20Paulo' } });
  assert.strictEqual(lines(out).viewercountry, 'BR');
  assert.strictEqual(lines(out).viewercity, 'São Paulo');
});

test('empty or malformed location headers do not break the output', async () => {
  const out = await handler({ headers: { 'X-Forwarded-For': '203.0.113.5',
    'CloudFront-Viewer-Country': '', 'CloudFront-Viewer-City': '100%\nevil=1' } });
  assert.strictEqual(lines(out).viewercountry, 'unk');
  assert.strictEqual(out.trim().split('\n').length, 6);          // a header value can not add lines
});
