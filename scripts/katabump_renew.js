// KataBump 自动续期（Loon 版）v0.2.2（$httpClient timeout 单位是毫秒，勿写秒）
// 原理：登录 cookie 抓一次存本地（cf_clearance+kata_t+katabump_s），
// cron 每天 09:30/21:30 带 cookie 打开服务器页读到期日；到续期窗口时
// 解 ALTCHA PoW 后 POST /api-client/renew 提交，到期日延了才报成功。
// 流量走 Loon 规则（与浏览器同一出口），不碰机房 IP、不再登录。
//
// 插件：plugins/katabump_renew.lpx（抓 CK + 表单探针 + cron 09:30）
// cookie 失效时通知重抓：浏览器登录 dashboard 打开服务器页即可。

var STORE_KEY = "katabump_renew_ck";
var SERVER_ID = "418665";
var BASE = "https://dashboard.katabump.com";
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1";

function notify(title, body) { $notification.post(title, "", body || ""); }

function headers(ck, extra) {
  var h = {
    "Cookie": ck,
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh-Hans;q=0.9",
    "Referer": BASE + "/servers/edit?id=" + SERVER_ID,
    "sec-fetch-site": "same-origin",
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate"
  };
  if (extra) for (var k in extra) h[k] = extra[k];
  return h;
}

// ---------- 纯 JS SHA-256（ALTCHA PoW 用） ----------
function sha256Hex(ascii) {
  function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
  var maxWord = Math.pow(2, 32), i, j, result = "";
  var words = [], asciiBitLength = ascii.length * 8;
  var hash = sha256Hex.h = sha256Hex.h || [], k = sha256Hex.k = sha256Hex.k || [];
  var primeCounter = k.length, isComposite = {};
  for (var candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  ascii += "\x80";
  while (ascii.length % 64 - 56) ascii += "\x00";
  for (i = 0; i < ascii.length; i++) {
    j = ascii.charCodeAt(i);
    if (j >> 8) return "";
    words[i >> 2] |= j << ((3 - i) % 4) * 8;
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (j = 0; j < words.length;) {
    var w = words.slice(j, j += 16), oldHash = hash;
    hash = hash.slice(0, 8);
    for (i = 0; i < 64; i++) {
      var w15 = w[i - 15], w2 = w[i - 2];
      var a = hash[0], e = hash[4];
      var temp1 = hash[7]
        + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25))
        + ((e & hash[5]) ^ (~e & hash[6]))
        + k[i]
        + (w[i] = (i < 16) ? w[i] : (
            w[i - 16]
            + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3))
            + w[i - 7]
            + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))
          ) | 0);
      var temp2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22))
        + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      var b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

function b64encode(str) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var out = "", i = 0;
  while (i < str.length) {
    var a = str.charCodeAt(i++), b = i < str.length ? str.charCodeAt(i++) : NaN,
        c = i < str.length ? str.charCodeAt(i++) : NaN;
    out += chars[a >> 2];
    out += chars[((a & 3) << 4) | (b >> 4)];
    out += isNaN(b) ? "=" : chars[((b & 15) << 2) | (c >> 6)];
    out += isNaN(c) ? "=" : chars[c & 63];
  }
  return out;
}

// ---------- 抓 cookie ----------
function pickCookies(cookieHeader) {
  var keep = [], parts = String(cookieHeader || "").split(";");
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
  var h = $request.headers || {};
  var cookie = h["Cookie"] || h["cookie"] || "";
  if (cookie) {
    var picked = pickCookies(cookie);
    var old = $persistentStore.read(STORE_KEY) || "";
    if (picked && picked !== old) {
      $persistentStore.write(picked, STORE_KEY);
      var names = picked.split(";").map(function (s) { return s.split("=")[0].trim(); }).join(",");
      console.log("[katabump] cookie 已更新: " + names);
      notify("KataBump 续期", "登录 cookie 已保存（" + names + "）");
    }
  }
  $done({});
}

// ---------- 页面解析 ----------
function parsePage(body) {
  var dates = body.match(/20\d{2}-\d{2}-\d{2}/g) || [];
  var expiry = dates.length ? dates[dates.length - 1] : "";
  var csrf = "";
  var formM = body.match(/<form[^>]*action="\/api-client\/renew[^"]*"[^>]*>([\s\S]*?)<\/form>/i);
  if (formM) {
    var cm = formM[1].match(/name="csrf"[^>]*value="([^"]*)"/i) ||
             formM[1].match(/value="([^"]*)"[^>]*name="csrf"/i);
    if (cm) csrf = cm[1];
  }
  var cant = /can'?t renew|无法续期|还不能续期|not yet|请等待|wait/i.test(body);
  return { expiry: expiry, csrf: csrf, cantRenew: cant,
           loggedIn: body.indexOf("Login to your account") === -1 };
}

function daysUntil(dateStr) {
  var p = dateStr.split("-");
  var target = new Date(+p[0], +p[1] - 1, +p[2]);
  var now = new Date();
  var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}

function getEditPage(ck, cb) {
  $httpClient.get({
    url: BASE + "/servers/edit?id=" + SERVER_ID,
    timeout: 25000,
    headers: headers(ck)
  }, function (error, response, data) {
    if (error) { cb(error, null); return; }
    cb(null, { status: response.status, body: data || "" });
  });
}

// ---------- ALTCHA 求解 ----------
function solveAltcha(ck, cb) {
  $httpClient.get({
    url: BASE + "/api-client/altcha-challenge",
    timeout: 25000,
    headers: headers(ck, { "Accept": "application/json", "sec-fetch-dest": "empty", "sec-fetch-mode": "cors" })
  }, function (error, response, data) {
    if (error) { cb("altcha challenge 获取失败: " + error); return; }
    var ch;
    try { ch = JSON.parse(data); } catch (e) { cb("altcha challenge 解析失败"); return; }
    var start = Date.now();
    var max = ch.maxNumber || 1000000;
    for (var n = 0; n <= max; n++) {
      if (sha256Hex(ch.salt + n) === ch.challenge) {
        var payload = b64encode(JSON.stringify({
          algorithm: ch.algorithm || "SHA-256",
          challenge: ch.challenge,
          number: n,
          salt: ch.salt,
          signature: ch.signature,
          took: Date.now() - start
        }));
        console.log("[katabump] ALTCHA 解出 number=" + n + " took=" + (Date.now() - start) + "ms");
        cb(null, payload);
        return;
      }
    }
    cb("ALTCHA 在 maxNumber 内无解");
  });
}

// ---------- cron 主流程 ----------
function cronRenew() {
  var ck = $persistentStore.read(STORE_KEY) || "";
  if (!ck) {
    notify("KataBump 续期", "还没有 cookie，先登录 dashboard 打开服务器页抓一次");
    $done(); return;
  }
  getEditPage(ck, function (err, page) {
    if (err) {
      console.log("[katabump] GET 失败: " + err);
      notify("KataBump 续期", "检查失败（网络）: " + err);
      $done(); return;
    }
    var info = parsePage(page.body);
    console.log("[katabump] status=" + page.status + " loggedIn=" + info.loggedIn +
      " expiry=" + info.expiry + " cantRenew=" + info.cantRenew + " csrfLen=" + info.csrf.length);
    if (!info.loggedIn || page.status !== 200) {
      notify("KataBump 续期", "cookie 已失效，请重新登录 dashboard 打开服务器页重抓");
      $done(); return;
    }
    var left = info.expiry ? daysUntil(info.expiry) : 99;
    if (left > 1) {
      console.log("[katabump] 未到窗口，到期 " + info.expiry + "，还剩 " + left + " 天，静默");
      $done(); return;
    }
    if (info.cantRenew) {
      // 已到窗口但页面提示还不能续：照样尝试提交，服务端拒绝会走到期日未变警告，不静默等过期
      console.log("[katabump] 已到窗口（还剩 " + left + " 天）但页面提示不能续，仍尝试提交");
    }
    if (!info.csrf) {
      notify("KataBump 续期", "已到窗口但没解析到 csrf，页面结构可能变了");
      $done(); return;
    }
    solveAltcha(ck, function (aerr, payload) {
      if (aerr) { notify("KataBump 续期", aerr); $done(); return; }
      var body = "csrf=" + encodeURIComponent(info.csrf) +
                 "&altcha=" + encodeURIComponent(payload);
      $httpClient.post({
        url: BASE + "/api-client/renew?id=" + SERVER_ID,
        timeout: 25000,
        headers: headers(ck, {
          "Content-Type": "application/x-www-form-urlencoded",
          "Origin": BASE
        }),
        body: body
      }, function (error, response, data) {
        if (error) {
          notify("KataBump 续期", "提交失败（网络）: " + error);
          $done(); return;
        }
        console.log("[katabump] renew POST status=" + response.status + " len=" + (data || "").length);
        getEditPage(ck, function (err2, page2) {
          if (err2) {
            notify("KataBump 续期", "已提交但复查失败: " + err2);
            $done(); return;
          }
          var info2 = parsePage(page2.body);
          if (info2.expiry && info2.expiry > info.expiry) {
            notify("KataBump 续期", "✅ 续期成功，到期日 " + info.expiry + " → " + info2.expiry);
          } else {
            notify("KataBump 续期", "⚠️ 已提交但到期日没变（仍是 " + (info2.expiry || "未知") + "），可能未到窗口或被拒");
          }
          $done();
        });
      });
    });
  });
}

if (typeof $request !== "undefined" && typeof $response === "undefined") {
  captureCookie();
} else if (typeof $response !== "undefined") {
  $done({});
} else {
  cronRenew();
}
