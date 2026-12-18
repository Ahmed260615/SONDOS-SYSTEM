// Minimal client for window.SondosNative on the bundled pages.
var __n = 0, __p = {};
window.__sondosCb = function (id, ok, data) {
  var f = __p[id]; delete __p[id]; if (!f) return;
  var v = data; try { v = JSON.parse(data); } catch (e) {}
  f(ok, v);
};
function native(method, args, cb) {
  var id = ++__n; __p[id] = cb || function () {};
  SondosNative.call(id, method, JSON.stringify(args || {}));
}
