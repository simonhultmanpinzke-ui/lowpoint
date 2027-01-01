// The few kinds of layer the clubhead finder is made of, on 128-bit vectors. Pictures are kept as rows of pixels, each with its
// channels side by side (a multiple of 8 of them). Built with: clang --target=wasm32 -msimd128 -O3 (tools/clubnet/build.sh)
#include <wasm_simd128.h>
#define EXPORT(n) __attribute__((export_name(#n))) n
#define L(p) wasm_v128_load(p)
#define MA(a, v, w) a = wasm_f32x4_add(a, wasm_f32x4_mul(v, w))

static float zero[2048];

// 1 to 4 pixels at once, 8 channels out: nt places in the picture, cin channels each
#define KERNEL(NAME, P)                                                                                        \
  static void NAME(const float **q, int nt, int cin, const float *w, const float *b, float *o, int os, int relu) { \
    v128_t a[P][2]; for (int p = 0; p < P; p++) { a[p][0] = L(b); a[p][1] = L(b + 4); }                        \
    for (int t = 0; t < nt; t++, q += 4) {                                                                     \
      for (int c = 0; c < cin; c++, w += 8) {                                                                  \
        const v128_t w0 = L(w), w1 = L(w + 4);                                                                 \
        _Pragma("clang loop unroll(full)") for (int p = 0; p < P; p++) { const v128_t v = wasm_v128_load32_splat(q[p] + c); MA(a[p][0], v, w0); MA(a[p][1], v, w1); } \
      }                                                                                                        \
    }                                                                                                          \
    const v128_t z = wasm_f32x4_const_splat(0.f), six = wasm_f32x4_const_splat(6.f);                           \
    for (int p = 0; p < P; p++) {                                                                              \
      if (relu) { a[p][0] = wasm_f32x4_pmax(z, a[p][0]); a[p][1] = wasm_f32x4_pmax(z, a[p][1]); }              \
      if (relu == 6) { a[p][0] = wasm_f32x4_pmin(six, a[p][0]); a[p][1] = wasm_f32x4_pmin(six, a[p][1]); }     \
      wasm_v128_store(o + p * os, a[p][0]); wasm_v128_store(o + p * os + 4, a[p][1]);                          \
    }                                                                                                          \
  }
KERNEL(k4, 4) KERNEL(k3, 3) KERNEL(k2, 2) KERNEL(k1, 1)

// k x k convolution, step s, edges as TensorFlow's SAME. w: per 8 channels out, per place, per channel in, 8 weights
void EXPORT(conv)(const float *in, int h, int wd, int cin, float *out, int cout, int k, int s, const float *w, const float *b, int relu) {
  const int oh = (h + s - 1) / s, ow = (wd + s - 1) / s, ph = ((oh - 1) * s + k - h), pw = ((ow - 1) * s + k - wd), pt = ph > 0 ? ph / 2 : 0, pl = pw > 0 ? pw / 2 : 0, nt = k * k, gs = nt * cin * 8;
  const float *q[9 * 4];
  for (int y = 0; y < oh; y++) for (int x = 0; x < ow; x += 4) {
    const int n = ow - x < 4 ? ow - x : 4;
    for (int t = 0; t < nt; t++) { const int iy = y * s + t / k - pt; for (int p = 0; p < n; p++) { const int ix = (x + p) * s + t % k - pl; q[t * 4 + p] = iy < 0 || ix < 0 || iy >= h || ix >= wd ? zero : in + (iy * wd + ix) * cin; } }
    float *o = out + (y * ow + x) * cout;
    for (int g = 0; g < cout / 8; g++) (n == 4 ? k4 : n == 3 ? k3 : n == 2 ? k2 : k1)(q, nt, cin, w + g * gs, b + g * 8, o + g * 8, cout, relu);
  }
}

// 3 x 3, each channel on its own. w: per place, all channels
void EXPORT(depthwise)(const float *in, int h, int wd, int c, float *out, const float *w, const float *b, int relu) {
  const v128_t z = wasm_f32x4_const_splat(0.f);
  for (int y = 0; y < h; y++) for (int x = 0; x < wd; x++) {
    const float *q[9]; for (int t = 0; t < 9; t++) { const int iy = y + t / 3 - 1, ix = x + t % 3 - 1; q[t] = iy < 0 || ix < 0 || iy >= h || ix >= wd ? zero : in + (iy * wd + ix) * c; }
    float *o = out + (y * wd + x) * c;
    for (int i = 0; i < c; i += 4) { v128_t a = L(b + i); for (int t = 0; t < 9; t++) MA(a, L(q[t] + i), L(w + t * c + i)); wasm_v128_store(o + i, relu ? wasm_f32x4_pmax(z, a) : a); }
  }
}

// the same with step s, edges as TensorFlow's SAME, and relu 6 for one that stops at 6
void EXPORT(dws)(const float *in, int h, int wd, int c, float *out, int s, const float *w, const float *b, int relu) {
  const v128_t z = wasm_f32x4_const_splat(0.f), six = wasm_f32x4_const_splat(6.f); const int oh = (h + s - 1) / s, ow = (wd + s - 1) / s, pt = ((oh - 1) * s + 3 - h) / 2, pl = ((ow - 1) * s + 3 - wd) / 2;
  for (int y = 0; y < oh; y++) for (int x = 0; x < ow; x++) {
    const float *q[9]; for (int t = 0; t < 9; t++) { const int iy = y * s + t / 3 - pt, ix = x * s + t % 3 - pl; q[t] = iy < 0 || ix < 0 || iy >= h || ix >= wd ? zero : in + (iy * wd + ix) * c; }
    float *o = out + (y * ow + x) * c;
    for (int i = 0; i < c; i += 4) { v128_t a = L(b + i); for (int t = 0; t < 9; t++) MA(a, L(q[t] + i), L(w + t * c + i)); if (relu) a = wasm_f32x4_pmax(z, a); if (relu == 6) a = wasm_f32x4_pmin(six, a); wasm_v128_store(o + i, a); }
  }
}

void EXPORT(add)(const float *a, const float *b, float *o, int n, int relu) {
  const v128_t z = wasm_f32x4_const_splat(0.f);
  for (int i = 0; i < n; i += 4) { v128_t v = wasm_f32x4_add(L(a + i), L(b + i)); wasm_v128_store(o + i, relu ? wasm_f32x4_pmax(z, v) : v); }
}

// twice as large, between the pixels' middles
void EXPORT(up2)(const float *in, int h, int w, int c, float *out) {
  const v128_t A = wasm_f32x4_const_splat(.75f), B = wasm_f32x4_const_splat(.25f);
  for (int y = 0; y < 2 * h; y++) {
    int y0 = y >> 1, y1 = y & 1 ? y0 + 1 : y0 - 1; if (y1 < 0) y1 = 0; if (y1 >= h) y1 = h - 1;
    for (int x = 0; x < 2 * w; x++) {
      int x0 = x >> 1, x1 = x & 1 ? x0 + 1 : x0 - 1; if (x1 < 0) x1 = 0; if (x1 >= w) x1 = w - 1;
      const float *a = in + (y0 * w + x0) * c, *b = in + (y0 * w + x1) * c, *d = in + (y1 * w + x0) * c, *e = in + (y1 * w + x1) * c; float *o = out + (y * 2 * w + x) * c;
      for (int i = 0; i < c; i += 4) { const v128_t p = wasm_f32x4_add(wasm_f32x4_mul(L(a + i), A), wasm_f32x4_mul(L(b + i), B)), q = wasm_f32x4_add(wasm_f32x4_mul(L(d + i), A), wasm_f32x4_mul(L(e + i), B)); wasm_v128_store(o + i, wasm_f32x4_add(wasm_f32x4_mul(p, A), wasm_f32x4_mul(q, B))); }
    }
  }
}

void EXPORT(concat)(const float *a, int ca, const float *b, int cb, float *o, int n) {
  for (int i = 0; i < n; i++) { for (int c = 0; c < ca; c += 4) wasm_v128_store(o + c, L(a + c)); for (int c = 0; c < cb; c += 4) wasm_v128_store(o + ca + c, L(b + c)); a += ca; b += cb; o += ca + cb; }
}

void EXPORT(mean)(const float *in, int n, int c, float *o) {
  for (int i = 0; i < c; i++) o[i] = 0; for (int p = 0; p < n; p++) for (int i = 0; i < c; i++) o[i] += in[p * c + i]; for (int i = 0; i < c; i++) o[i] /= n;
}
extern unsigned char __heap_base; int EXPORT(base)(void) { return (int)&__heap_base; }
