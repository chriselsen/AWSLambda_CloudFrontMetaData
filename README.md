# CloudFrontMetaData 
A simple AWS Lambda (http://aws.amazon.com/lambda) function that in combination with Amazon API Gateway (https://aws.amazon.com/api-gateway/) can extract meta data (IP Version, HTTP Version, and AWS CloudFront Edge Location) from visitor requests, when placed behind CloudFront.

## Setup
To run this skill you need to do two things. The first is to deploy the code in lambda, and the second is to configure API Gateway.

### AWS Lambda Setup
1. Go to the AWS Console and click on the Lambda link.
2. Click on the Create function button and name the function "CloudFrontMetaData".
3. Choose a current Node.js runtime (tested with `nodejs24.x`).
4. Save `CloudFrontMetaData.nodejs` as `index.js` and upload it as a .zip file (or paste it into the code editor). Keep the Handler as `index.handler`.
5. Create an execution role that is only allowed to write to the function's own CloudWatch Logs log group. The function needs no other permissions.

The handler is an `async` function and returns the text, there is no `callback`. Missing headers do not cause an error and the reverse DNS lookup of the edge location times out after 3 seconds.

To run the tests: `node --test`

### API Gateway Setup
1. 

## Usage
When visiting the API Gateway URL via CloudFront you will see the following output:

```
ipver=IPv4
httpver=2.0
edgeloc=sfo
sourceIP=203.0.113.5
viewercountry=US
viewercity=San Francisco
```
`viewercountry` and `viewercity` are taken from the `CloudFront-Viewer-Country` and `CloudFront-Viewer-City` request headers (percent-decoded). CloudFront only sends them if the behavior forwards them. Add an origin request policy that forwards these two headers (and nothing else is needed) to the cache behavior of the API Gateway origin, for example:
```
aws cloudfront create-origin-request-policy --origin-request-policy-config '{"Name":"EdgeInfo-ViewerGeo","HeadersConfig":{"HeaderBehavior":"whitelist","Headers":{"Quantity":2,"Items":["CloudFront-Viewer-Country","CloudFront-Viewer-City"]}},"CookiesConfig":{"CookieBehavior":"none"},"QueryStringsConfig":{"QueryStringBehavior":"none"}}'
```
Missing values are shown as `unk`. The city is not available for every IP address (for example not for viewers on AWS addresses). CloudFront sets these headers itself, a client cannot supply them.

`edgeloc` is derived from the reverse DNS name of the CloudFront edge address (for example `server-70-132-61-135.sfo5.r.cloudfront.net`). Not every CloudFront address has such a record, in which case the value is `unk`. The origin never receives the edge location: `x-amz-cf-pop` is a response header that CloudFront adds on the way back to the viewer, so it can not be part of this text. If you need the edge location reliably, read the `x-amz-cf-pop` response header of the request instead (for example in the browser's developer tools).

You can now use the following Javascript code for Google Analytics to push the information into Google Analytics as custom dimension for each visit:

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

