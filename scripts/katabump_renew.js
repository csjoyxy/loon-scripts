// KataBump 自动续期（Loon 版）v0.1 探针期
// 思路：手机在家里 WiFi 时 Loon 直连出口就是家庭宽带住宅 IP，
// 登录态 cookie 抓一次存本地，cron 每天带 cookie 打开服务器页，
// 到窗口日解 ALTCHA（PoW）后提交续期表单，全程不碰机房 IP。
//
// v0.1 只做两件事，不提交任何续期请求：
//   1. request 脚本：抓 dashboard.katabump.com 的登录 cookie 存本地（变化才通知）
//   2. response 脚本：打开服务器详情页时把续期表单结构打进日志（不含 cookie 值）
//   3. cron 脚本：带 cookie GET 服务器页，验证 cookie 是否还有效、读到期日
// 表单结构确认后 v0.2 再加 ALTCHA 求解 + 提交续期。
//
// Loon 插件：plugins/katabump_renew.lpx
// [Script]
// request  if ${url} ~= /^https:\/\/dashboard\.katabump\.com\//i then script(".../katabump_renew.js") with tag="KataBump 抓 CK", requires_body=false, timeout=10
// response if ${url} ~= /^https:\/\/dashboard\.katabump\.com\/servers\/edit/i then script(".../katabump_renew.js") with tag="KataBump 表单探针", requires_body=true, timeout=10
// cron "30 9 * * *" then script(".../katabump_renew.js") with tag="KataBump 续期检查", timeout=120
// [Mitm]
// hostname = dashboard.katabump.com

var STORE_KEY = "katabump_renew_ck";
var SERVER_ID = "418665";
var BASE = "https://dashboard.katabump.com";
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1";

function notify(title, body) {
  $notification.post(title, "", body || "");
}

// 只留会话类 cookie，丢追踪类（最小凭证抓取）
function pickCookies(cookieHeader) {
  var keep = [];
  var parts = String(cookieHeader || "").split(";");
  for (var i = 0; i < parts.length; i++) {
    var p = parts[i].trim();
    if (!p) continue;
    var name = p.split("=")[0].trim().toLowerCase();
    if (/(_ga|_gid|_gat|_fbp|_gcl|_hj|_pk|matomo)/.test(name)) continue;
    keep.push(p);
  }
  return keep.join("; ");
}

function captureCookie() {
  var headers = $request.headers || {};
  var cookie = headers["Cookie"] || headers["cookie"] || "";
  if (!cookie) { $done({}); return; }
  var picked = pickCookies(cookie);
  if (!picked) { $done({}); return; }
  var old = $persistentStore.read(STORE_KEY) || "";
  if (picked !== old) {
    $persistentStore.write(picked, STORE_KEY);
    var names = picked.split(";").map(function (s) { return s.split("=")[0].trim(); }).join(",");
    console.log("[katabump] cookie 已更新，字段: " + names);
    notify("KataBump 续期", "登录 cookie 已保存（" + names + "）");
  }
  $done({});
}

function probeForm() {
  var body = $response.body || "";
  var out = [];
  out.push("[katabump-probe] status=" + $response.status + " len=" + body.length);
  // 所有 form 的 action/method 与内部 input name/type
  var formRe = /<form[^>]*>/gi, m;
  while ((m = formRe.exec(body)) !== null) out.push("FORM " + m[0].slice(0, 300));
  var inputRe = /<input[^>]*>/gi;
  while ((m = inputRe.exec(body)) !== null) {
    var tag = m[0];
    // 只打 name/type，value 脱敏（csrf 只报长度）
    var name = (tag.match(/name\s*=\s*"([^"]*)"/i) || [])[1] || "";
    var type = (tag.match(/type\s*=\s*"([^"]*)"/i) || [])[1] || "";
    var val = (tag.match(/value\s*=\s*"([^"]*)"/i) || [])[1] || "";
    out.push("INPUT name=" + name + " type=" + type + " valueLen=" + val.length);
  }
  var altRe = /<altcha-widget[^>]*>/gi;
  while ((m = altRe.exec(body)) !== null) out.push("ALTCHA " + m[0].slice(0, 500));
  var btnRe = /<button[^>]*>[^<]*<\/button>/gi;
  while ((m = btnRe.exec(body)) !== null) out.push("BUTTON " + m[0].slice(0, 300));
  var dates = body.match(/20\d{2}-\d{2}-\d{2}/g) || [];
  out.push("DATES " + dates.join(","));
  var alerts = body.match(/<div[^>]*class="[^"]*alert[^"]*"[^>]*>[\s\S]{0,200}?<\/div>/gi) || [];
  for (var i = 0; i < alerts.length; i++) {
    out.push("ALERT " + alerts[i].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200));
  }
  console.log(out.join("\n"));
  notify("KataBump 表单探针", out.join("\n").slice(0, 900));
  $done({});
}

function cronCheck() {
  var ck = $persistentStore.read(STORE_KEY) || "";
  if (!ck) {
    notify("KataBump 续期", "还没有 cookie，先在浏览器登录 dashboard.katabump.com 打开服务器页抓一次");
    $done();
    return;
  }
  var url = BASE + "/servers/edit?id=" + SERVER_ID;
  $httpClient.get({
    url: url,
    headers: { "Cookie": ck, "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", "Accept-Language": "zh-CN,zh-Hans;q=0.9", "Referer": BASE + "/dashboard", "sec-fetch-site": "same-origin", "sec-fetch-dest": "document", "sec-fetch-mode": "navigate" }, timeout: 25
  }, function (error, response, data) {
    if (error) {
      console.log("[katabump] GET 失败: " + error);
      notify("KataBump 续期", "检查失败（网络）: " + error);
      $done();
      return;
    }
    var body = data || "";
    var loggedIn = body.indexOf("Login to your account") === -1 && response.status === 200;
    var dates = body.match(/20\d{2}-\d{2}-\d{2}/g) || [];
    var expiry = dates.length ? dates[dates.length - 1] : "未知";
    var cantRenew = /can'?t renew|not yet|wait/i.test(body);
    console.log("[katabump] status=" + response.status + " loggedIn=" + loggedIn +
      " expiry=" + expiry + " cantRenew=" + cantRenew + " len=" + body.length);
    if (!loggedIn) {
      notify("KataBump 续期", "cookie 已失效，请重新登录 dashboard 抓一次");
    } else {
      notify("KataBump 续期", "cookie 有效，到期日 " + expiry + (cantRenew ? "（未到窗口）" : "（可能已到窗口）"));
    }
    $done();
  });
}

if (typeof $request !== "undefined" && typeof $response === "undefined") {
  captureCookie();
} else if (typeof $response !== "undefined") {
  probeForm();
} else {
  cronCheck();
}
