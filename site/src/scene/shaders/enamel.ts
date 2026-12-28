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
  // 自然牙釉质：偏暖象牙白，切缘只带极轻的透光中性色，避免冷白“陶瓷假牙”。
  vec3 enamel = vec3(0.862, 0.832, 0.762);
  enamel = mix(enamel, vec3(0.93, 0.922, 0.895), smoothstep(0.32, 0.78, mott) * 0.32);
  float cervical = (1.0 - smoothstep(0.08, 0.36, cT)) * smoothstep(0.0, 0.06, cT);
  enamel = mix(enamel, vec3(0.835, 0.80, 0.725), cervical * 0.5);
  float incisal = smoothstep(0.74, 1.0, cT);
  enamel = mix(enamel, vec3(0.875, 0.898, 0.915), incisal * 0.18);
  enamel *= 0.96 + 0.065 * (streak - 0.5) + 0.055 * (grain - 0.5);
  vec3 rootCol = mix(vec3(0.50, 0.415, 0.325), vec3(0.68, 0.595, 0.49), grain);
  rootCol *= 0.92 + 0.16 * mott;
  #ifdef ATLAS_PRO
    // 根面略深，朝切缘过渡到透亮的暖珍珠色。
    rootCol *= vec3(0.93, 0.90, 0.86);
    enamel *= mix(vec3(0.95, 0.945, 0.93), vec3(0.985, 1.0, 1.0), cT);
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
