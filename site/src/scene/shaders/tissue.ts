export const common = /* glsl */ `
varying vec3 vSoftPos;
varying vec3 vSoftNrm;
float gSoftRough = 0.4;
float gTissueHeight = 0.0;
float gScatter = 0.0;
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
  vec3 col = mix(vec3(0.365, 0.188, 0.158), vec3(0.535, 0.305, 0.255), smoothstep(0.3, 0.76, mott));
  col = mix(col, vec3(0.325, 0.16, 0.13), smoothstep(0.52, 0.88, mott2) * 0.35);
  col *= 0.92 + 0.15 * fine;
  col *= 1.0 - 0.07 * pores;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.52 + 0.07 * (1.0 - mott) + 0.05 * pores, 0.2, 1.0);
  gScatter = 0.07;
}
`

export const cartilage = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 1.7);
  float fine = sFbm(p * 3.3 + 5.2);
  // 低饱和灰米色，略偏冷的中性软骨色，不再使用高饱和蓝或黄。
  vec3 col = mix(vec3(0.455, 0.438, 0.398), vec3(0.612, 0.594, 0.548), smoothstep(0.3, 0.74, mott));
  col *= 0.94 + 0.11 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.47 + 0.05 * (1.0 - mott), 0.2, 1.0);
  gScatter = 0.07;
}
`

export const muscle = /* glsl */ `
{
  // 横向坐标随肌束转向，轮匝肌闭环处无需拼接纹理。远景逐渐淡出细纹。
  vec3 bundle = vBundle * uMusScale.x;
  float grain = sNoise(bundle * 0.68 + 3.7);
  // 两级低频扰动改变肌束粗细与间距；bundleGroup 让相邻肌束成组、深浅不一，避免均匀刻痕。
  float wave = sNoise(bundle * 0.41 + 5.3) - 0.5;
  float bundleGroup = sNoise(vec3(bundle.x * 0.27, 2.6, 1.7));
  float phase = bundle.x * 1.52 + 1.15 * grain + 1.35 * wave;
  float finePhase = 2.37 * phase + 0.7 * sNoise(bundle * 1.73) + 0.45 * wave;
  float visibility = 1.0 - smoothstep(0.22, 0.64, fwidth(phase));
  float fineVisibility = 1.0 - smoothstep(0.18, 0.6, fwidth(finePhase));
  float depthMod = 0.55 + 0.85 * bundleGroup;
  float ridge = cos(6.2831853 * phase) * visibility * depthMod;
  float strand = cos(6.2831853 * finePhase) * fineVisibility * (0.6 + 0.55 * wave + 0.5);
  float fiber = (sNoise(vBundle * uMusScale.y + 11.3) - 0.5) * visibility;
  float sheen = 0.036 * ridge + 0.026 * strand + 0.19 * fiber;
  vec3 tint = uMusBase * uMusTint;
  vec3 belly = tint * (0.86 + 0.30 * grain + 0.10 * wave + sheen);
  // 肌腱用暖灰米白，降低粉橙感；与肌腹的过渡沿纤维方向不规则延伸。
  vec3 tendon = vec3(0.635, 0.566, 0.468) * (0.92 + 0.14 * grain + 0.5 * sheen);
  float insertion = smoothstep(0.04, 1.0, vTendon + 0.2 * fiber + 0.06 * wave);
  diffuseColor.rgb = mix(belly, tendon, insertion * 0.84);
  gSoftRough = clamp(0.60 - 0.03 * insertion + 0.05 * (grain - 0.5) - 0.10 * sheen, 0.34, 0.88);
  // 对周期细纹按相位求导，避免直接差分高频高度时产生 2×2 像素方格。
  gFiberSlope = -6.2831853 * (
    0.010 * visibility * depthMod * sin(6.2831853 * phase) * vec2(dFdx(phase), dFdy(phase)) +
    0.004 * fineVisibility * sin(6.2831853 * finePhase) * vec2(dFdx(finePhase), dFdy(finePhase)));
  gTissueHeight = 0.05 * grain + 0.012 * fiber + 0.03 * wave;
  gScatter = 0.11;
}
`

// 外鼻分件保留皮肤与皮下组织的整体形态。鼻翼外侧用暖米色提示混合组织。
export const nose = /* glsl */ `
{
  float grain = sFbm(vSoftPos * 0.53 + 1.7);
  vec3 p = vec3(abs(vSoftPos.x), -vSoftPos.y, vSoftPos.z);
  float ala = smoothstep(7.0, 16.0, p.x) * smoothstep(32.0, 46.0, p.y);
  // 鼻翼由偏黄改为与周围皮肤更连续的暖肉米色，避免“黄色块”过度突出。
  vec3 color = mix(vec3(0.455, 0.305, 0.235), vec3(0.515, 0.365, 0.275), ala);
  // 鼻前庭内壁向上后方收拢，沿鼻孔长轴加深内壁的遮蔽色。
  float center = 7.8 - 0.16 * (p.z - 108.0);
  vec3 recess = vec3(p.x - center, p.y - 46.0, p.z - 108.0) / vec3(6.6, 11.0, 12.0);
  float shade = smoothstep(0.57, 1.09, length(recess));
  diffuseColor.rgb = color * (0.93 + 0.14 * grain) * mix(vec3(0.045, 0.026, 0.022), vec3(1.0), shade);
  #ifdef ATLAS_PRO
    diffuseColor.rgb *= vec3(0.92, 0.84, 0.79);
  #endif
  gSoftRough = mix(0.92, 0.62 - 0.05 * grain, shade);
  gScatter = 0.08 * shade;
}
`

export const skin = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 6.3);
  float fine = sFbm(p * 3.3 + 2.2);
  vec3 col = mix(vec3(0.43, 0.275, 0.21), vec3(0.59, 0.42, 0.325), smoothstep(0.28, 0.74, mott));
  col *= 0.95 + 0.10 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.54 + 0.05 * (1.0 - mott), 0.25, 1.0);
  gScatter = 0.07;
}
`

export const eyelid = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.155 + 4.4);
  float fine = sFbm(p * 3.3 + 8.1);
  vec3 col = mix(vec3(0.36, 0.215, 0.165), vec3(0.495, 0.335, 0.26), smoothstep(0.28, 0.74, mott));
  col *= 0.95 + 0.10 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.54 + 0.05 * (1.0 - mott), 0.25, 1.0);
  gScatter = 0.08;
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
  // 自然肉棕色唇红，避免鲜红与湿亮；专业模式略压暗，保持与黏膜的区分。
  vec3 col = mix(vec3(0.405, 0.235, 0.19), vec3(0.555, 0.37, 0.305), smoothstep(0.28, 0.74, mott));
  col *= 0.95 + 0.10 * smoothstep(0.25, 0.75, crease);
  diffuseColor.rgb = col * diffuse;
  #ifdef ATLAS_PRO
    diffuseColor.rgb *= vec3(0.84, 0.79, 0.76);
    gTissueHeight = 0.05 * crease + 0.014 * sNoise(p * 4.5);
  #endif
  gSoftRough = 0.58 + 0.05 * (1.0 - crease);
  gScatter = 0.09;
}
`

export const tarsus = /* glsl */ `
{
  vec3 p = vSoftPos;
  float mott = sFbm(p * 0.4 + 3.8);
  float fine = sFbm(p * 1.7 + 1.4);
  vec3 col = mix(vec3(0.53, 0.42, 0.32), vec3(0.72, 0.62, 0.49), smoothstep(0.3, 0.74, mott));
  col *= 0.93 + 0.12 * fine;
  diffuseColor.rgb = col * diffuse;
  gSoftRough = clamp(0.5 + 0.05 * (1.0 - mott), 0.25, 1.0);
  gScatter = 0.05;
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
    // 分叶只保留柔和起伏：降低凹凸幅度与明暗差，避免块状“装甲”与海绵感。
    #ifdef ATLAS_PRO
    // 柔和奶黄/浅麦黄，只保留极轻的暖色差，不再使用高饱和橙黄。
    vec3 cream = mix(vec3(0.795, 0.715, 0.555), vec3(0.865, 0.80, 0.665), 0.35 + 0.55 * grain);
    diffuseColor.rgb = cream * (0.90 + 0.08 * lobe + 0.05 * (grain - 0.5));
    gSoftRough = 0.58 - 0.045 * lobe + 0.03 * (grain - 0.5);
    gTissueHeight = 0.045 * lobe + 0.026 * grain;
    #else
    vec3 straw = mix(vec3(0.745, 0.675, 0.545), vec3(0.83, 0.775, 0.665), 0.35 + 0.55 * grain);
    diffuseColor.rgb = straw * (0.93 + 0.045 * lobe + 0.06 * (grain - 0.5));
    gSoftRough = 0.66 - 0.035 * lobe;
    gTissueHeight = 0.02 * lobe + 0.022 * grain;
    #endif
    gScatter = 0.17;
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
    diffuseColor.rgb = uTissue * diffuse * mix(0.94, 1.06, flecks);
    #ifdef ATLAS_PRO
      diffuseColor.rgb *= vec3(1.34, 1.24, 1.16);
      gTissueHeight = 0.026 * tissueGrain;
    #endif
    gSoftRough = clamp(roughness + .02 * (.5 - flecks), 0.35, 0.9);
    gScatter = ${kind === 'parotid' ? '0.10' : '0.05'};
  }`
}

export const scatter = /* glsl */ `
{
  vec3 scN = normalize(normal);
  vec3 scV = normalize(vViewPosition);
  float rim = pow(1.0 - clamp(dot(scN, scV), 0.0, 1.0), 2.4);
  // 暖色软组织前向散射：柔化轮廓、减轻眼眶与肌肉缝隙的纯黑死区。
  vec3 scatterColor = diffuseColor.rgb * vec3(0.80, 0.62, 0.52) + vec3(0.055, 0.03, 0.02);
  outgoingLight += scatterColor * (gScatter * rim);
}
`
