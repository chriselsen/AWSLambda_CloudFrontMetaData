# CloudFrontMetaData
Shows meta data about a visitor request when the site is served by Amazon CloudFront: IP version, HTTP version, the viewer's IP address, country and city. The result is plain text in `key=value` format.

```
ipver=IPv6
httpver=3.0
sourceIP=2001:db8:1234:5678::1
viewercountry=US
viewercity=Dallas
```

There are two implementations. Use the CloudFront Function.

| | CloudFront Function (recommended) | Lambda + API Gateway (legacy) |
|---|---|---|
| Runs | on the CloudFront edge, generates the response | Lambda behind an edge optimized API Gateway |
| Country and city of the viewer | yes (`CloudFront-Viewer-Country`, `-City`) | **no**, see below |
| Viewer IP, IP version, HTTP version | yes | yes |
| CloudFront edge location | no | only a best effort reverse DNS lookup, mostly `unk` |
| Needs | one function, one cache behavior | Lambda, API Gateway, IAM role, extra origin |

**Why not Lambda + API Gateway:** an edge optimized API Gateway has its own CloudFront distribution in front of it. That second CloudFront layer replaces the `CloudFront-Viewer-*` headers with values for the previous hop, which is your own distribution. A viewer on a Google Cloud address was reported with ASN 16509 (Amazon) and the country of the CloudFront address, not of the viewer. The edge location is not available either: `x-amz-cf-pop` is a response header that CloudFront adds on the way back to the viewer, and AWS' list of headers that CloudFront sends to an origin has no edge location.

## CloudFront Function (recommended)
[CloudFrontFunction.js](CloudFrontFunction.js) is a viewer request function (runtime `cloudfront-js-2.0`). It generates the response itself, the origin of the behavior is never contacted.

1. Create and publish the function:
   ```
   aws cloudfront create-function --name edge-info --function-config '{"Comment":"Info about the viewer request","Runtime":"cloudfront-js-2.0"}' --function-code fileb://CloudFrontFunction.js
   aws cloudfront publish-function --name edge-info --if-match <ETag from the previous command>
   ```
2. Create an origin request policy that forwards the three headers the function reads. Without the policy the headers are not visible to the function.
   ```
   aws cloudfront create-origin-request-policy --origin-request-policy-config '{"Name":"EdgeInfo-ViewerGeo","HeadersConfig":{"HeaderBehavior":"whitelist","Headers":{"Quantity":3,"Items":["CloudFront-Viewer-Country","CloudFront-Viewer-City","CloudFront-Viewer-Http-Version"]}},"CookiesConfig":{"CookieBehavior":"none"},"QueryStringsConfig":{"QueryStringBehavior":"none"}}'
   ```
3. Add a cache behavior for a path you do not use otherwise, for example `/cdn-cgi/edge-info`, with any origin, the `CachingDisabled` cache policy, the origin request policy from step 2, and the function as **Viewer request** function association.

Missing values are shown as `unk`. The city is not available for every IP address (for example not for viewers on AWS addresses). CloudFront sets the headers itself, a client can not supply them. A header value can not add lines or keys to the output.

To see which edge location served a request, read the `x-amz-cf-pop` response header (browser developer tools, or `curl -i`).

## Lambda + API Gateway (legacy)
The Lambda function in [CloudFrontMetaData.nodejs](CloudFrontMetaData.nodejs) is kept for reference. Output:
```
ipver=IPv4
httpver=2.0
edgeloc=sfo
sourceIP=203.0.113.5
```
`ipver`, `httpver` and `sourceIP` are correct. `edgeloc` is derived from the reverse DNS name of the CloudFront edge address in `X-Forwarded-For` (for example `server-70-132-61-135.sfo5.r.cloudfront.net`). Only some CloudFront address ranges have such a record, otherwise the value is `unk`.

### AWS Lambda Setup
1. Go to the AWS Console and click on the Lambda link.
2. Click on the Create function button and name the function "CloudFrontMetaData".
3. Choose a current Node.js runtime (tested with `nodejs24.x`).
4. Save `CloudFrontMetaData.nodejs` as `index.js` and upload it as a .zip file (or paste it into the code editor). Keep the Handler as `index.handler`.
5. Create an execution role that is only allowed to write to the function's own CloudWatch Logs log group. The function needs no other permissions.

The handler is an `async` function and returns the text, there is no `callback`. Missing headers do not cause an error and the reverse DNS lookup times out after 3 seconds.

### API Gateway Setup
Create a REST API with a `{proxy+}` resource and method `ANY` that uses the Lambda function as integration, deploy it to a stage and add the API as an origin and a path pattern (for example `/cdn-cgi/edge-info`) to your CloudFront distribution, see https://www.edge-cloud.net/2016/10/24/cloudfront-metadata-google-analytics/.

## Tests
`node --test` runs the tests of both implementations (Node.js 20 or later).

## Google Analytics
The following JavaScript pushes the values into Google Analytics (Universal Analytics, which Google has shut down) as custom dimensions for each visit. It reads `edgeloc`, which only the legacy Lambda provides. With the CloudFront Function read the response header `x-amz-cf-pop` of the request instead (`client.getResponseHeader("x-amz-cf-pop")`).

```javascript
ga('create', 'UA-12345678-1', 'auto');
	function processData(x) {
		var y = {};
		for (var i = 0; i < x.length-1; i++) {
			var split = x[i].split('=');
			y[split[0].trim()] = split[1].trim();
		} 
		return y;
	} 

	function objData(x) { 
		return obj[x]; 
	} 

	var data;
	var obj;
	var client = new XMLHttpRequest();
	client.open("GET", "/ipver.php", false);
	client.onreadystatechange =
		function () {
			if(client.readyState === 4){
				if(client.status === 200 || client.status == 0){
					data = client.responseText.split("\n");
				}
			}
		};
	client.send(null);
	obj= processData(data);

	__gaTracker('set','dimension1',objData('edgeloc'));
	__gaTracker('set','dimension2',objData('ipver'));
	__gaTracker('set','dimension3',objData('httpver'));
	
  	ga('send', 'pageview');
```

