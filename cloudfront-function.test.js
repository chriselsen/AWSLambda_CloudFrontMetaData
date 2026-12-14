// Run with: node --test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// CloudFront Functions have no module system, the file is a plain function declaration.
const handler = new Function(fs.readFileSync(path.join(__dirname, 'CloudFrontFunction.js'), 'utf8') + '; return handler;')();

const event = (ip, headers = {}) => ({
  version: '1.0',
  context: { eventType: 'viewer-request' },
  viewer: { ip },
  request: {
    method: 'GET', uri: '/cdn-cgi/edge-info', cookies: {}, querystring: {},
    headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k, { value: v }])),
  },
});
const lines = (r) => Object.fromEntries(r.body.data.trim().split('\n').map((l) => l.split('=')));

test('IPv6 viewer over HTTP/3 with country and city', () => {
  const r = handler(event('2600:1700:2800:6380::1', {
    'cloudfront-viewer-country': 'US', 'cloudfront-viewer-city': 'Dallas', 'cloudfront-viewer-http-version': '3.0' }));
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(r.headers['content-type'].value, 'text/plain; charset=utf-8');
  assert.strictEqual(r.headers['cache-control'].value, 'no-store');
  assert.deepStrictEqual(lines(r), { ipver: 'IPv6', httpver: '3.0', sourceIP: '2600:1700:2800:6380::1', viewercountry: 'US', viewercity: 'Dallas' });
});

test('IPv4 viewer, percent-encoded city and an HTTP/ prefix', () => {
  const r = handler(event('203.0.113.5', {
    'cloudfront-viewer-country': 'BR', 'cloudfront-viewer-city': 'S%C3%A3o%20Paulo', 'cloudfront-viewer-http-version': 'HTTP/2.0' }));
  assert.deepStrictEqual(lines(r), { ipver: 'IPv4', httpver: '2.0', sourceIP: '203.0.113.5', viewercountry: 'BR', viewercity: 'São Paulo' });
});

test('missing headers are shown as unk', () => {
  assert.deepStrictEqual(lines(handler(event('198.51.100.7'))),
    { ipver: 'IPv4', httpver: 'unk', sourceIP: '198.51.100.7', viewercountry: 'unk', viewercity: 'unk' });
});

test('a header value can not add lines or keys', () => {
  const r = handler(event('203.0.113.9', { 'cloudfront-viewer-city': 'Bad%0Aviewercountry=XX', 'cloudfront-viewer-country': '%' }));
  assert.strictEqual(r.body.data.trim().split('\n').length, 5);
  assert.strictEqual(lines(r).viewercountry, '%');
});
