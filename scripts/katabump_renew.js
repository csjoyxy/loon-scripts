// KataBump 自动续期（Loon 版）v0.2.4（$httpClient timeout 单位是毫秒，勿写秒）
// v0.2.4：cron 触发先随机延迟 0–240 秒再发请求，避免每天整点固定时刻访问的
// 机器指纹（插件 cron 行带 argument="jitter=1"，手动运行不延迟）。
// v0.2.3：ALTCHA 改单块快速 SHA-256（旧版纯 JS 逐次拼 hex，31 万次要 89 秒，
// cron 后台 120 秒超时被掐、09:30 班续期失败）；插件 timeout 提到 300 秒，
// 窗口日 cron 增加 12:30/15:30 两班容错。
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
// 单块快速 SHA-256：salt+number 长度 <=55 时整条消息只占一个 64B 块，
// 预置常数、Int32Array 复用、整字比对，不拼 hex 字符串。返回 n / -1 无解 / -2 非单块。
var SHA_K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function solveAltchaFast(salt, challengeHex, max) {
  var target = [];
  for (var i = 0; i < 8; i++) target.push(parseInt(challengeHex.substr(i * 8, 8), 16) | 0);
  var w = new Int32Array(64);
  for (var n = 0; n <= max; n++) {
    var msg = salt + n, len = msg.length;
    if (len > 55) return -2;
    for (var j = 0; j < 16; j++) w[j] = 0;
    for (var c = 0; c < len; c++) w[c >> 2] |= msg.charCodeAt(c) << ((3 - (c & 3)) * 8);
    w[len >> 2] |= 0x80 << ((3 - (len & 3)) * 8);
    w[15] = len * 8;
    for (var t = 16; t < 64; t++) {
      var x = w[t - 15], y = w[t - 2];
      w[t] = (w[t - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[t - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0;
    }
    var a=0x6a09e667|0,b=0xbb67ae85|0,cc=0x3c6ef372|0,d=0xa54ff53a|0,e=0x510e527f|0,f=0x9b05688c|0,g=0x1f83d9ab|0,h=0x5be0cd19|0;
    for (var r = 0; r < 64; r++) {
      var S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      var ch = (e & f) ^ (~e & g);
      var t1 = (h + S1 + ch + SHA_K[r] + w[r]) | 0;
      var S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      var maj = (a & b) ^ (a & cc) ^ (b & cc);
      var t2 = (S0 + maj) | 0;
      h=g; g=f; f=e; e=(d+t1)|0; d=cc; cc=b; b=a; a=(t1+t2)|0;
    }
    if (((a + 0x6a09e667) | 0) === target[0] && ((b + 0xbb67ae85) | 0) === target[1] &&
        ((cc + 0x3c6ef372) | 0) === target[2] && ((d + 0xa54ff53a) | 0) === target[3] &&
        ((e + 0x510e527f) | 0) === target[4] && ((f + 0x9b05688c) | 0) === target[5] &&
        ((g + 0x1f83d9ab) | 0) === target[6] && ((h + 0x5be0cd19) | 0) === target[7]) return n;
  }
  return -1;
}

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
    var n = solveAltchaFast(ch.salt, ch.challenge, max);
    if (n === -2) { // salt 太长非单块，回退旧慢速实现
      n = -1;
      for (var m = 0; m <= max; m++) {
        if (sha256Hex(ch.salt + m) === ch.challenge) { n = m; break; }
      }
    }
    if (n >= 0) {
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
} else if (typeof $argument !== "undefined" && String($argument).indexOf("jitter=1") !== -1) {
  var delayMs = Math.floor(Math.random() * 240000);
  console.log("[katabump] cron 随机延迟 " + Math.round(delayMs / 1000) + " 秒");
  setTimeout(cronRenew, delayMs);
} else {
  cronRenew();
}

