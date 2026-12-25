export const common = /* glsl */ `
varying vec3 vEnamelPos;
uniform vec3 uEnamelSeed;
uniform vec3 uEnamelSpan; // x: 包围盒 minY，y: 1/高度，z: 牙冠朝向（±1）
uniform float uEnamelCej;
float gEnamelMask = 1.0;
float gEnamelGrain = 0.5;
float eHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float eNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(eHash(i), eHash(i + vec3(1,0,0)), f.x),
                 mix(eHash(i + vec3(0,1,0)), eHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(eHash(i + vec3(0,0,1)), eHash(i + vec3(1,0,1)), f.x),
                 mix(eHash(i + vec3(0,1,1)), eHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float eFbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) { s += a * eNoise(p); p = p * 2.07 + 13.7; a *= 0.5; }
  return s / 0.875;
}
`

export const diffuse = /* glsl */ `
{
  vec3 tp = vEnamelPos;
  float rawT = clamp((tp.y - uEnamelSpan.x) * uEnamelSpan.y, 0.0, 1.0);
  float t = uEnamelSpan.z < 0.0 ? 1.0 - rawT : rawT; // 0 根尖 → 1 切缘 / 咬合面
  float grain = eFbm(tp * 1.9 + uEnamelSeed);
  float streak = eFbm(vec3(tp.x * 4.6, tp.y * 0.3, tp.z * 4.6) + uEnamelSeed * 0.7);
  float mott = eFbm(tp * 0.52 + uEnamelSeed * 1.3);
  float enamelMask = smoothstep(uEnamelCej - 0.035, uEnamelCej + 0.035, t);
  float cT = clamp((t - uEnamelCej) / max(1.0 - uEnamelCej, 1e-3), 0.0, 1.0); // 0 牙颈 → 1 切缘
  vec3 enamel = vec3(0.876, 0.816, 0.682);
  enamel = mix(enamel, vec3(0.955, 0.95, 0.932), smoothstep(0.32, 0.78, mott) * 0.4);
  float cervical = (1.0 - smoothstep(0.08, 0.36, cT)) * smoothstep(0.0, 0.06, cT);
  enamel = mix(enamel, vec3(0.86, 0.80, 0.68), cervical * 0.55);
  float incisal = smoothstep(0.74, 1.0, cT);
  enamel = mix(enamel, vec3(0.85, 0.91, 0.96), incisal * 0.34);
  enamel *= 0.955 + 0.07 * (streak - 0.5) + 0.06 * (grain - 0.5);
  vec3 rootCol = mix(vec3(0.47, 0.37, 0.25), vec3(0.66, 0.56, 0.41), grain);
  rootCol *= 0.9 + 0.2 * mott;
  #ifdef ATLAS_PRO
    // 根面略深，朝切缘过渡到透亮的珍珠色。
    rootCol *= vec3(0.91, 0.88, 0.83);
    enamel *= mix(vec3(0.89, 0.90, 0.94), vec3(0.97, 1.0, 1.05), cT);
  #endif
  vec3 col = mix(rootCol, enamel, enamelMask);
  diffuseColor.rgb = col * diffuse;
  gEnamelMask = enamelMask;
  gEnamelGrain = grain;
}
`

export const roughness = /* glsl */ `
float roughnessFactor = clamp(roughness * mix(1.95, 1.0, gEnamelMask) * (0.88 + 0.24 * gEnamelGrain), 0.08, 1.0);
`
