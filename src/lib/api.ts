// Migration shim (V6.28.0) - replaces backend generated api refs with string keys.
export const api: any = new Proxy({}, {
  get(_t, mod) {
    return new Proxy({}, { get(_t2, fn) { return `${String(mod)}:${String(fn)}`; } });
  }
});
export default api;
