// 彩云天气去会员促销弹窗：清空 home_activity 配置响应里的 popups 数组
// fail-open：任何异常都原样放行
(function () {
  try {
    var body = $response.body;
    if (!body) return $done({});
    var obj = JSON.parse(body);
    if (obj && Array.isArray(obj.popups) && obj.popups.length > 0) {
      obj.popups = [];
      return $done({ body: JSON.stringify(obj) });
    }
    return $done({});
  } catch (e) {
    return $done({});
  }
})();
