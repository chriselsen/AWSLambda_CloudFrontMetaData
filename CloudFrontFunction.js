// Returns information about the viewer request as plain text, generated at the edge, no origin involved.
function value(headers, name) {
    var h = headers[name];
    if (!h || !h.value) { return 'unk'; }
    var v = h.value;
    try { v = decodeURIComponent(v); } catch (e) { /* keep the raw value */ }
    // one line, and no "=" so that the key=value lines stay parseable
    v = v.replace(/[\r\n=]+/g, ' ').trim();
    return v === '' ? 'unk' : v;
}

function handler(event) {
    var headers = event.request.headers;
    var ip = event.viewer.ip;
    var ipVersion = ip.indexOf(':') > -1 ? 'IPv6' : 'IPv4';
    var httpVersion = value(headers, 'cloudfront-viewer-http-version').replace(/^http\//i, '');

    var body = 'ipver=' + ipVersion + '\n' +
        'httpver=' + httpVersion + '\n' +
        'sourceIP=' + ip + '\n' +
        'viewercountry=' + value(headers, 'cloudfront-viewer-country') + '\n' +
        'viewercity=' + value(headers, 'cloudfront-viewer-city') + '\n';

    return {
        statusCode: 200,
        statusDescription: 'OK',
        headers: {
            'content-type': { value: 'text/plain; charset=utf-8' },
            'cache-control': { value: 'no-store' }
        },
        body: { encoding: 'text', data: body }
    };
}
