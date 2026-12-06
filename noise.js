/**
 * 輕量級 2D Value Noise + FBM（碎形布朗運動），用於生成平滑自然的體素地形。
 */
export class Noise2D {
  constructor(seed = Math.random() * 10000) {
    this.seed = seed;
  }

  hash(x, y) {
    const h = Math.sin(x * 127.1 + y * 311.7 + this.seed * 74.7) * 43758.5453123;
    return h - Math.floor(h);
  }

  smoothstep(t) {
    return t * t * (3 - 2 * t);
  }

  noise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;

    const u = this.smoothstep(xf);
    const v = this.smoothstep(yf);

    const a = this.hash(xi, yi);
    const b = this.hash(xi + 1, yi);
    const c = this.hash(xi, yi + 1);
    const d = this.hash(xi + 1, yi + 1);

    const x1 = a + (b - a) * u;
    const x2 = c + (d - c) * u;
    return x1 + (x2 - x1) * v;
  }

  fbm(x, y, octaves = 3) {
    let value = 0;
    let amplitude = 0.5;
    let frequency = 1;
    let maxAmp = 0;

    for (let i = 0; i < octaves; i++) {
      value += this.noise(x * frequency, y * frequency) * amplitude;
      maxAmp += amplitude;
      amplitude *= 0.5;
      frequency *= 2.05;
    }

    return value / maxAmp;
  }
}
