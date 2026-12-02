// pdf-polyfills.mjs - what pdf.js 6 needs that older phones lack. Imported before vendor/pdfjs/pdf.mjs by the modules
// that load it (ES modules run their imports in order). iPhones before iOS 17.4 have no Promise.withResolvers.
if (typeof Promise.withResolvers !== 'function') {
  Object.defineProperty(Promise, 'withResolvers', { configurable: true, writable: true, value: function withResolvers() { let resolve, reject; const promise = new this((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; } });
}
