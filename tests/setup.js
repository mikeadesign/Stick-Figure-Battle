// The game draws its textures on a canvas. The rules don't care what they look
// like, so outside a browser every drawing call does nothing.
const context = new Proxy({}, {
  get: (t, key) => {
    if (key in t) return t[key];
    if (String(key).endsWith('Gradient')) return () => ({ addColorStop() {} });
    if (key === 'createImageData' || key === 'getImageData') return (...a) => { const [w, h] = a.slice(-2); return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
    return () => {};
  },
  set: (t, key, value) => { t[key] = value; return true; },
});
globalThis.document = { createElement: () => ({ width: 1, height: 1, style: {}, getContext: () => context }) };
