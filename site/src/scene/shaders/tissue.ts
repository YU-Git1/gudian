export const common = /* glsl */ `
varying vec3 vSoftPos;
varying vec3 vSoftNrm;
float gSoftRough = 0.4;
float gTissueHeight = 0.0;
vec2 gFiberSlope = vec2(0.0);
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
  float ia = (1.0 - smoothstep(5.85, 6.4, rho)) * front;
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
  irisCol *= 0.68 - 0.32 * smoothstep(4.8, 6.1, rho);
  #ifdef ATLAS_PRO
    // 细血管从虹膜外围绕过球面，接近角膜缘处逐渐淡去。
    vec2 direction = v.xy / max(rho, 1.0);
    vec3 path = vec3(8.6 * direction, v.z * 0.24) + 0.86 * sFbm(p * 0.73 + 2.7);
    float vessel = abs(sNoise(path) - 0.51);
    float aa = max(fwidth(vessel), 0.009);
    float veinMask = (1.0 - smoothstep(0.0, 0.032 + aa, vessel)) * (0.038 / (0.038 + aa));
    vec3 warmWhite = mix(sclera, vec3(0.82, 0.63, 0.48), 0.62 * smoothstep(7.0, 12.0, rho));
    sclera = mix(warmWhite, vec3(0.52, 0.131, 0.066), (veinMask * 0.68 + 0.18 * vein) * smoothstep(6.2, 8.3, rho));
    diffuseColor.rgb = mix(sclera * 1.15, irisCol * vec3(0.48, 0.44, 0.4), ia) * diffuse;
  #else
    diffuseColor.rgb = mix(sclera * 0.87, irisCol, ia) * diffuse;
  #endif
  gSoftRough = mix(0.42, 0.31, ia);
}
`

export const cornea = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
  vec3 reflection = reflect(-normalize(vViewPosition), normal);
  float alignment = dot(reflection, directionalLights[0].direction);
  float gleam = smoothstep(0.964, 0.994, alignment);
  vec3 light = directionalLights[0].color;
  float strength = gleam * min(1.0, length(light) * 0.3);
  outgoingLight += light * gleam * 0.54;
  diffuseColor.a = mix(diffuseColor.a, 0.96, strength * smoothstep(0.06, 0.14, opacity));
#endif
#include <opaque_fragment>
`

export const gum = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.17 + 3.1);
  float mott2 = sFbm(p * 0.55 + 7.3);
  float fine = sFbm(p * 1.25 + 9.7);
  float pores = smoothstep(0.52, 0.8, sNoise(p * 3.6));
  vec3 col = mix(vec3(0.339, 0.133, 0.104), vec3(0.532, 0.239, 0.18), smoothstep(0.3, 0.76, mott));
  col = mix(col, vec3(0.30, 0.108, 0.08), smoothstep(0.52, 0.88, mott2) * 0.35);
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
  vec3 col = mix(vec3(0.402, 0.365, 0.293), vec3(0.566, 0.537, 0.452), smoothstep(0.3, 0.74, mott));
  col *= 0.93 + 0.12 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.39 + 0.06 * (1.0 - mott), 0.12, 1.0);
}
`

export const muscle = /* glsl */ `
{
  // 横向坐标随肌束转向，轮匝肌闭环处无需拼接纹理。远景逐渐淡出细纹。
  vec3 bundle = vBundle * uMusScale.x;
  float grain = sNoise(bundle * 0.68 + 3.7);
  float phase = bundle.x * 1.52 + 1.15 * grain;
  float finePhase = 2.37 * phase + sNoise(bundle * 1.73);
  float visibility = 1.0 - smoothstep(0.22, 0.64, fwidth(phase));
  float fineVisibility = 1.0 - smoothstep(0.18, 0.6, fwidth(finePhase));
  float ridge = cos(6.2831853 * phase) * visibility;
  float strand = cos(6.2831853 * finePhase) * fineVisibility;
  float fiber = (sNoise(vBundle * uMusScale.y + 11.3) - 0.5) * visibility;
  float sheen = 0.045 * ridge + 0.036 * strand + 0.24 * fiber;
  vec3 belly = uMusBase * (0.81 + 0.38 * grain + sheen);
  vec3 tendon = vec3(0.61, 0.492, 0.354) * (0.9 + 0.2 * grain + sheen);
  float insertion = smoothstep(0.06, 0.98, vTendon + 0.14 * fiber);
  diffuseColor.rgb = mix(belly, tendon, insertion * 0.86);
  gSoftRough = 0.421 - 0.045 * insertion - 0.4 * sheen;
  // 对周期细纹按相位求导，避免直接差分高频高度时产生 2×2 像素方格。
  gFiberSlope = -6.2831853 * (
    0.014 * visibility * sin(6.2831853 * phase) * vec2(dFdx(phase), dFdy(phase)) +
    0.005 * fineVisibility * sin(6.2831853 * finePhase) * vec2(dFdx(finePhase), dFdy(finePhase)));
  gTissueHeight = 0.06 * grain + 0.012 * fiber;
}
`

// 外鼻分件保留皮肤与皮下组织的整体形态。鼻翼外侧用暖米色提示混合组织。
export const nose = /* glsl */ `
{
  float grain = sFbm(vSoftPos * 0.53 + 1.7);
  vec3 p = vec3(abs(vSoftPos.x), -vSoftPos.y, vSoftPos.z);
  float ala = smoothstep(7.0, 16.0, p.x) * smoothstep(32.0, 46.0, p.y);
  vec3 color = mix(vec3(0.425, 0.237, 0.148), vec3(0.54, 0.327, 0.121), ala);
  // 鼻前庭内壁向上后方收拢，沿鼻孔长轴加深内壁的遮蔽色。
  float center = 7.8 - 0.16 * (p.z - 108.0);
  vec3 recess = vec3(p.x - center, p.y - 46.0, p.z - 108.0) / vec3(6.6, 11.0, 12.0);
  float shade = smoothstep(0.57, 1.09, length(recess));
  diffuseColor.rgb = color * (0.93 + 0.14 * grain) * mix(vec3(0.034, 0.018, 0.016), vec3(1.0), shade);
  #ifdef ATLAS_PRO
    diffuseColor.rgb *= vec3(0.86, 0.67, 0.61);
  #endif
  gSoftRough = mix(0.92, 0.62 - 0.06 * grain, shade);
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
  vec3 col = mix(vec3(0.324, 0.134, 0.087), vec3(0.447, 0.21, 0.125), smoothstep(0.28, 0.74, mott));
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
  vec2 slope = vec2(dFdx(hb), dFdy(hb)) + gFiberSlope;
  vec3 gr = sign(det) * (slope.x * r1 + slope.y * r2);
  normal = normalize(max(abs(det), 1e-9) * normal - gr);
}
`

export const lip = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 1.2);
  float crease = sFbm(vec3(p.x * 3.3, p.y * 0.6, p.z * 3.3) + 5.0);
  vec3 col = mix(vec3(0.334, 0.117, 0.079), vec3(0.473, 0.204, 0.138), smoothstep(0.28, 0.74, mott));
  col *= 0.94 + 0.12 * smoothstep(0.25, 0.75, crease);
  diffuseColor.rgb = col * diffuse;
  #ifdef ATLAS_PRO
    diffuseColor.rgb *= vec3(0.8, 0.74, 0.71);
    gTissueHeight = 0.055 * crease + 0.016 * sNoise(p * 4.5);
  #endif
  gSoftRough = 0.48 + 0.06 * (1.0 - crease);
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

export function tissue(kind: string, pro = false) {
  if (isFat(kind) || (pro && kind === 'parotid')) return `{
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
    #ifdef ATLAS_PRO
    vec3 honey = mix(uTissue, vec3(0.79, 0.5, 0.197), 0.5);
    diffuseColor.rgb = honey * (0.74 + 0.25 * lobe + 0.18 * grain);
    gSoftRough = 0.5 - 0.105 * lobe;
    gTissueHeight = 0.11 * lobe + 0.05 * grain;
    #else
    vec3 straw = mix(uTissue, vec3(0.49, 0.372, 0.218), 0.8);
    diffuseColor.rgb = straw * (0.87 + 0.09 * lobe + 0.14 * grain);
    gSoftRough = 0.60 - 0.07 * lobe;
    gTissueHeight = 0.035 * lobe + 0.038 * grain;
    #endif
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
    #ifdef ATLAS_PRO
      diffuseColor.rgb *= vec3(1.45, 1.29, 1.18);
      gTissueHeight = 0.028 * tissueGrain;
    #endif
    gSoftRough = roughness + .018 * (.5 - flecks);
  }`
}
