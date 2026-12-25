export const common = /* glsl */ `
varying vec3 vSoftPos;
varying vec3 vSoftNrm;
float gSoftRough = 0.4;
float gTissueHeight = 0.0;
float sHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float sNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sHash(i), sHash(i + vec3(1,0,0)), f.x),
                 mix(sHash(i + vec3(0,1,0)), sHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(sHash(i + vec3(0,0,1)), sHash(i + vec3(1,0,1)), f.x),
                 mix(sHash(i + vec3(0,1,1)), sHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float sFbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) { s += a * sNoise(p); p = p * 2.07 + 13.7; a *= 0.5; }
  return s / 0.875;
}
`

export const eye = /* glsl */ `
{
  vec3 v = vSoftPos - uEyeC;
  float rho = length(v.xy);
  float front = smoothstep(8.4, 9.7, v.z);
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.5 + 2.3);
  vec3 sclera = mix(vec3(0.72, 0.685, 0.63), vec3(0.84, 0.81, 0.76), smoothstep(0.32, 0.76, mott));
  float limb = (1.0 - smoothstep(5.4, 9.0, rho)) * front;
  sclera = mix(sclera, vec3(0.60, 0.50, 0.44), limb * 0.42);
  float vein = smoothstep(0.60, 0.86, sFbm(vec3(p.x * 1.1, p.y * 1.1, p.z * 0.45) + 11.0));
  sclera = mix(sclera, vec3(0.68, 0.48, 0.44), vein * 0.22 * front * smoothstep(6.6, 9.2, rho));
  float ia = smoothstep(6.85, 5.95, rho) * front;
  vec3 irisCol;
  if (uIrisOn > 0.5) {
    vec2 iuv = v.xy / 14.0 + 0.5;
    irisCol = pow(texture2D(uIrisTex, iuv).rgb, vec3(2.2));
  } else {
    float ang = atan(v.y, v.x);
    float t = clamp((rho - 1.94) / 4.05, 0.0, 1.0);
    float fib = 0.5 + 0.5 * sin(ang * 46.0 + 7.0 * sNoise(vec3(v.xy * 0.9, 2.0)));
    irisCol = mix(vec3(0.34, 0.16, 0.06), vec3(0.12, 0.05, 0.022), smoothstep(0.2, 0.95, t)) * (0.72 + 0.56 * fib);
    irisCol = mix(irisCol, vec3(0.004, 0.003, 0.003), 1.0 - smoothstep(1.86, 2.04, rho));
  }
  diffuseColor.rgb = mix(sclera, irisCol, ia) * diffuse;
  gSoftRough = mix(0.44, 0.66, ia);
}
`

export const gum = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.17 + 3.1);
  float mott2 = sFbm(p * 0.55 + 7.3);
  float fine = sFbm(p * 1.25 + 9.7);
  float pores = smoothstep(0.52, 0.8, sNoise(p * 3.6));
  vec3 col = mix(vec3(0.34, 0.087, 0.073), vec3(0.615, 0.228, 0.204), smoothstep(0.3, 0.76, mott));
  col = mix(col, vec3(0.30, 0.07, 0.06), smoothstep(0.52, 0.88, mott2) * 0.35);
  col *= 0.9 + 0.18 * fine;
  col *= 1.0 - 0.08 * pores;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.46 + 0.08 * (1.0 - mott) + 0.06 * pores, 0.12, 1.0);
}
`

export const cartilage = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 1.7);
  float fine = sFbm(p * 3.3 + 5.2);
  vec3 col = mix(vec3(0.445, 0.555, 0.51), vec3(0.70, 0.776, 0.719), smoothstep(0.3, 0.74, mott));
  col *= 0.93 + 0.12 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.39 + 0.06 * (1.0 - mott), 0.12, 1.0);
}
`

export const muscle = /* glsl */ `
{
  // 横向坐标随肌束转向，轮匝肌闭环处无需拼接纹理。远景逐渐淡出细纹。
  float grain = sFbm(vBundle * uMusScale.x + 3.7);
  float detail = sNoise(vBundle * uMusScale.y + 11.3);
  float phase = vBundle.x * uMusScale.x * 1.46 + 1.35 * grain;
  float visibility = 1.0 - smoothstep(0.24, 0.65, fwidth(phase));
  float ridge = visibility * cos(6.2831853 * phase);
  float fiber = (detail - 0.5) * visibility;
  vec3 belly = uMusBase * (0.58 + 0.79 * grain + 0.32 * fiber + 0.052 * ridge);
  vec3 tendon = vec3(0.64, 0.48, 0.33) * (0.91 + 0.18 * grain + 0.14 * fiber);
  diffuseColor.rgb = mix(belly, tendon, clamp(vTendon * (0.73 + 0.38 * grain), 0.0, 1.0));
  gSoftRough = 0.52 - 0.07 * vTendon - 0.04 * ridge;
  gTissueHeight = 0.125 * grain + 0.028 * fiber + 0.013 * ridge;
}
`

// 外鼻分件保留皮肤与皮下组织的整体形态。鼻翼外侧用暖米色提示混合组织。
export const nose = /* glsl */ `
{
  float grain = sFbm(vSoftPos * 0.53 + 1.7);
  float ala = smoothstep(7.0, 16.0, abs(vSoftPos.x))
    * smoothstep(32.0, 46.0, -vSoftPos.y);
  vec3 color = mix(vec3(0.56, 0.37, 0.265), vec3(0.61, 0.423, 0.209), ala);
  // 鼻孔缘以内的凹面略压暗，避免仰视时与受光外表面连成一片。
  vec3 recess = (vec3(abs(vSoftPos.x), vSoftPos.yz) - vec3(7.2, -51.5, 105.0))
    / vec3(6.0, 6.5, 12.0);
  float shade = smoothstep(0.28, 1.12, length(recess));
  diffuseColor.rgb = color * (0.93 + 0.14 * grain) * mix(0.22, 1.0, shade);
  gSoftRough = 0.62 - 0.06 * grain;
}
`

export const skin = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 6.3);
  float fine = sFbm(p * 3.3 + 2.2);
  vec3 col = mix(vec3(0.45, 0.19, 0.119), vec3(0.68, 0.353, 0.208), smoothstep(0.28, 0.74, mott));
  col *= 0.95 + 0.10 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.485 + 0.06 * (1.0 - mott), 0.2, 1.0);
}
`

export const eyelid = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 4.4);
  float fine = sFbm(p * 3.3 + 8.1);
  vec3 col = mix(vec3(0.469, 0.182, 0.132), vec3(0.655, 0.331, 0.219), smoothstep(0.28, 0.74, mott));
  col *= 0.95 + 0.10 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.46 + 0.06 * (1.0 - mott), 0.2, 1.0);
}
`

export const tissueBump = /* glsl */ `
{
  float hb = gTissueHeight;
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, normal);
  vec3 r2 = cross(normal, sx);
  float det = dot(sx, r1);
  vec3 gr = sign(det) * (dFdx(hb) * r1 + dFdy(hb) * r2);
  normal = normalize(max(abs(det), 1e-9) * normal - gr);
}
`

export const lip = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 1.2);
  float crease = sFbm(vec3(p.x * 3.3, p.y * 0.6, p.z * 3.3) + 5.0);
  vec3 col = mix(vec3(0.386, 0.071, 0.066), vec3(0.594, 0.183, 0.16), smoothstep(0.28, 0.74, mott));
  col *= 0.88 + 0.22 * smoothstep(0.25, 0.75, crease);
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.40 + 0.08 * (1.0 - crease), 0.12, 1.0);
}
`

export const tarsus = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.4 + 3.8);
  float fine = sFbm(p * 1.7 + 1.4);
  vec3 col = mix(vec3(0.52, 0.374, 0.254), vec3(0.79, 0.67, 0.491), smoothstep(0.3, 0.74, mott));
  col *= 0.92 + 0.14 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.44 + 0.05 * (1.0 - mott), 0.18, 1.0);
}
`

export function isFat(kind: string) {
  return kind === 'superficialFat' || kind === 'deepFat'
}

export function tissue(kind: string) {
  if (isFat(kind)) return `{
    // 在模型空间取相邻八个偏移球心，细小分叶仅作用于表面着色。
    vec3 p = vSoftPos * 0.57;
    float grain = sNoise(p * 0.7 + 2.6);
    p += vec3(grain, sNoise(p * 0.64), sNoise(p * 0.75 + 7.2)) * 0.86;
    float dist2 = 1.0;
    for (int i = 0; i < 8; i++) {
      vec3 cell = floor(p) + vec3(i & 1, (i >> 1) & 1, i >> 2);
      vec3 offset = vec3(sHash(cell), sHash(cell + 3.7), sHash(cell + 8.1));
      vec3 delta = p - cell - (offset - 0.5) * 0.64;
      dist2 = min(dist2, dot(delta, delta));
    }
    float lobe = 1.0 - smoothstep(0.02, 0.45, dist2);
    vec3 straw = mix(uTissue, vec3(0.52, 0.41, 0.205), 0.68);
    diffuseColor.rgb = straw * (0.8 + 0.13 * lobe + 0.19 * grain);
    gSoftRough = 0.60 - 0.07 * lobe;
    gTissueHeight = 0.051 * lobe + 0.05 * grain;
  }`
  const fibrous = kind === 'aponeurosis' || kind === 'fascia';
  const scale =
    kind === 'aponeurosis'
      ? 'vec3(1.6, .16, .09)'
      : fibrous
        ? 'vec3(.4, .11, 1.2)'
        : kind === 'parotid'
          ? 'vec3(.65)'
          : 'vec3(.37)'
  return `{
    vec3 tissuePos = vSoftPos * ${scale};
    float tissueGrain = sFbm(tissuePos + 2.6);
    float tissueDetail = sFbm(tissuePos * 2.45 + 1.1);
    float flecks = smoothstep(0.24, 0.74, mix(tissueGrain, tissueDetail, .32));
    diffuseColor.rgb = uTissue * diffuse * mix(0.93, 1.07, flecks);
    gSoftRough = roughness + .018 * (.5 - flecks);
  }`
}
