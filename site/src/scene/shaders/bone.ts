export const common = /* glsl */ `
varying vec3 vBonePos;
varying vec3 vBoneNrm;
uniform sampler2D uBoneTex;
uniform vec3 uBoneSeed;
uniform mat3 normalMatrix;
vec3 gBoneSlope = vec3(0.0);
float gBoneRough = 1.0;
vec4 boneSurface(vec2 uv) {
  const vec2 zeroSlope = vec2(128.0 / 255.0);
  const mat2 turn = mat2(0.8, 0.6, -0.6, 0.8);
  vec4 base = texture2D(uBoneTex, uv);
  vec4 fine = texture2D(uBoneTex, turn * uv * 3.17);
  // 交错两种尺度，细纹的坡度要转回原投影方向才能相加。
  base.ga = base.ga - zeroSlope + 0.55 * ((fine.ga - zeroSlope) * turn);
  base.r += 0.23 * (fine.r - 0.8);
  return base;
}
float bHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float bNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(bHash(i), bHash(i + vec3(1,0,0)), f.x),
                 mix(bHash(i + vec3(0,1,0)), bHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(bHash(i + vec3(0,0,1)), bHash(i + vec3(1,0,1)), f.x),
                 mix(bHash(i + vec3(0,1,1)), bHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float bFbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 3; i++) { s += a * bNoise(p); p = p * 2.07 + 13.7; a *= 0.5; }
  return s / 0.875;
}
`

export const diffuse = /* glsl */ `
{
  vec3 bp = vBonePos + uBoneSeed * 9.0;
  vec3 bn = normalize(vBoneNrm);
  vec3 bw = pow(abs(bn), vec3(3.5));
  bw /= max(bw.x + bw.y + bw.z, 1e-4);
  float S = 0.022;
  vec4 tx = boneSurface(bp.zy * S);
  vec4 ty = boneSurface(bp.xz * S + vec2(0.37, 0.19));
  vec4 tz = boneSurface(bp.xy * S + vec2(0.71, 0.53));
  vec2 tone = tx.rb * bw.x + ty.rb * bw.y + tz.rb * bw.z;
  vec3 slope = vec3(0.0, tx.a, tx.g) * bw.x
             + vec3(ty.g, 0.0, ty.a) * bw.y
             + vec3(tz.ga, 0.0) * bw.z;
  gBoneSlope = slope - bn * dot(bn, slope);
  float macro = bFbm(bp * 0.017 + 1.7);
  float mott = bFbm(bp * 0.055 + 5.3);
  #ifdef ATLAS_PRO
  // 同一张骨面贴图提供暗孔、粗糙度与坡度。主光移动时，浅色骨质上的细粒随之起伏。
  float pores = smoothstep(0.35, 0.88, tone.y);
  // 自然象牙色：骨面偏暖而不发黄，保留细微骨质孔隙与色差。
  vec3 col = mix(vec3(0.485, 0.45, 0.365), vec3(0.665, 0.628, 0.545), smoothstep(0.22, 0.78, macro));
  col *= (1.0 + 1.0 * (tone.x - 0.78) + 0.24 * (mott - 0.5)) * (1.0 - 0.12 * pores);
  // 颅穹隆较浅，面颅与下颌骨色更深。以模型自身坐标采样，旋转后不改变分区。
  col *= mix(vec3(0.80, 0.775, 0.725), vec3(1.02), smoothstep(-43.0, 48.0, vBonePos.y));
  gBoneRough = 0.93 + 0.25 * tone.y + 0.12 * (0.5 - macro);
  gBoneSlope *= 7.2;
  #else
  vec3 ivory = vec3(0.655, 0.595, 0.50);
  vec3 pale = vec3(0.80, 0.75, 0.66);
  vec3 aged = vec3(0.40, 0.315, 0.225);
  vec3 col = mix(ivory, pale, smoothstep(0.3, 0.72, macro));
  col = mix(col, aged, clamp(tone.y * 0.36 + smoothstep(0.52, 0.86, mott) * 0.22, 0.0, 0.62));
  col *= 0.72 + 0.40 * tone.x;
  gBoneRough = clamp(1.0 + 0.28 * (0.8 - tone.x) + 0.22 * (1.0 - macro), 0.76, 1.4);
  #endif
  diffuseColor.rgb = col * diffuse;
}
`

export const roughness = /* glsl */ `
float roughnessFactor = clamp(roughness * gBoneRough, 0.12, 1.0);
`

export const normal = /* glsl */ `
normal = normalize(normal - 0.58 * (normalMatrix * gBoneSlope));
`
