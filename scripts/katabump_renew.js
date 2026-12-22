// diag only
var ck = $persistentStore.read("katabump_renew_ck") || "";
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1";
var tests = [
  { label: "list-servers", url: "https://dashboard.katabump.com/api-client/list-servers", headers: { "Cookie": ck, "User-Agent": UA, "Accept": "application/json" } },
  { label: "edit-gzip", url: "https://dashboard.katabump.com/servers/edit?id=418665", headers: { "Cookie": ck, "User-Agent": UA, "Accept": "text/html", "Accept-Encoding": "gzip" } },
  { label: "example", url: "https://example.com/", headers: { "User-Agent": UA } }
];
var out = [], i = 0;
function next() {
  if (i >= tests.length) {
    $notification.post("KataBump 诊断", "", out.join("\n"));
    $done(); return;
  }
  var t = tests[i++], start = Date.now();
  $httpClient.get({ url: t.url, timeout: 15, headers: t.headers }, function (error, response, data) {
    out.push(t.label + ": " + (error ? "ERR " + String(error).slice(0, 60) : "status=" + response.status + " len=" + (data || "").length) + " " + (Date.now() - start) + "ms");
    console.log(out[out.length - 1]);
    next();
  });
}
next();
