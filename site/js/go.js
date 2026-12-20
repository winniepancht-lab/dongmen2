// 短路徑轉址：reurl 縮網址指到 …/dongmen2/q 這類短路徑，再轉到真正的頁面。
// 網站搬家時只改 BASE（例如 'https://新網址/'），所有已經發出去的縮網址都不用重做。
(function () {
  var BASE = '../';
  var MAP = { h: '', q: 'issues.html', w: 'ask-week.html', l: 'lunch.html', d: 'digest.html', s: 'subscribe.html' };
  var k = location.pathname.replace(/\/(?:index\.html)?$/, '').split('/').pop();
  var to = BASE + (MAP[k] != null ? MAP[k] : '') + location.search + location.hash;
  location.replace(to);
})();
