// 专业模式的肌束坐标固定在网格上。肌腹、细纤维、腱缘共用相位，张口和旋转时方向一致。
export const muscle = /* glsl */ `
{
  vec3 p = vBundle;
  float grain = sNoise(p * vec3(0.42, 0.36, 0.64) + 4.1);
  float wave = sNoise(p * vec3(0.13, 0.19, 0.32) + 1.7);
  float phase = p.x * uMusScale.x + 0.69 * wave + 0.37 * grain;
  float strand = phase * 2.78 + 0.34 * sNoise(p * 0.87 + 6.8);
  float vis = 1.0 - smoothstep(0.21, 0.59, fwidth(phase));
  float fineVis = 1.0 - smoothstep(0.16, 0.55, fwidth(strand));
  float a = 6.2831853 * phase, b = 6.2831853 * strand;
  float groove = pow(0.5 - 0.5 * cos(a), 5.0);
  float fiber = 0.5 - 0.5 * cos(b);
  float depth = 0.25 + 1.18 * sNoise(vec3(p.x * 0.55, 1.3, 0.14 * p.z));
  float striation = (0.25 - groove) * 0.172 * vis * depth + (0.5 - fiber) * 0.115 * fineVis;
  float grainFine = sNoise(p * vec3(2.45, 1.8, 1.35) + 11.3) - 0.5;
  // 起、止端的附着区不同。按肌群的原始权重划分腱缘，边界沿纤维有细小的不规则延伸。
  float u = (p.z - uMusScale.y) * uMusScale.z;
  float end = smoothstep(0.26, 0.74, u);
  float threshold = mix(uInsertion.x, uInsertion.y, end);
  float edge = vTendon - threshold;
  float irregularity = 0.078 * (grain - 0.5) + 0.035 * grainFine * vis;
  // 颞肌上缘薄而内卷，外侧可见的腱带沿颞线的弧度延伸。上方附着区不随下颌移动。
  if (uInsertion.z > 0.5) {
    float arch = length((vSoftPos.yz - vec2(11.0, 1.5)) / vec2(53.3, 53.8));
    float cap = (arch - 0.903) * 3.15 - (1.0 - smoothstep(8.0, 30.0, vSoftPos.y)) * 0.63;
    // 扇面向下逐渐收束，相同的肌束间距在这里对应更长的距离。
    irregularity *= mix(0.38, 1.0, smoothstep(0.5, 0.85, u));
    edge = max(cap, mix(edge, (0.463 - u) * 2.4, 0.73));
  }
  float feather = max(0.036, 0.55 * fwidth(edge));
  edge += irregularity;
  float tendon = smoothstep(-feather, feather, edge);
  float relief = 1.0 - 0.87 * tendon;
  vec3 belly = uMusBase * (0.9 + 0.2 * wave + 0.16 * (grain - 0.5));
  vec3 collagen = vec3(0.89, 0.68, 0.526) * (0.96 + 0.08 * grain);
  diffuseColor.rgb = diffuse * mix(belly, collagen, tendon) * (1.0 + relief * (striation + 0.095 * grainFine * vis));
  gSoftRough = mix(0.37 - 0.89 * striation + 0.064 * grainFine, 0.52, tendon);
  // 对各个频率解析求导，在接近一像素时衰减，避免远景出现横纹或闪烁。
  gFiberSlope = -6.2831853 * relief * (
    0.027 * depth * vis * sin(a) * vec2(dFdx(phase), dFdy(phase)) +
    0.008 * fineVis * sin(b) * vec2(dFdx(strand), dFdy(strand)));
  gFiberSlope += 0.012 * vis * vec2(dFdx(grainFine), dFdy(grainFine));
  gTissueHeight = 0.043 * grain;
}
`

export const cartilage = /* glsl */ `
{
  float grain = sFbm(vSoftPos * 0.21 + 1.7);
  diffuseColor.rgb = mix(vec3(0.244, 0.323, 0.251), vec3(0.396, 0.507, 0.389), grain) * diffuse;
  gSoftRough = 0.38 + 0.055 * grain;
}
`

export const ear = /* glsl */ `
{
  float mott = sFbm(vSoftPos * 0.18 + 4.4);
  float fine = sNoise(vSoftPos * 3.4 + 2.2);
  diffuseColor.rgb = mix(vec3(0.235, 0.089, 0.056), vec3(0.373, 0.144, 0.086), mott) * (0.92 + 0.16 * fine) * diffuse;
  gSoftRough = 0.49 + 0.045 * fine;
  gTissueHeight = 0.032 * fine;
}
`

// 角膜只覆盖虹膜。斜看眼球时，让眼白也能映出同一盏主光的柔亮反射。
export const eyeReflection = /* glsl */ `
#if NUM_DIR_LIGHTS > 0
  vec3 ray = reflect(-normalize(vViewPosition), normal);
  vec3 lightDir = directionalLights[0].direction;
  vec3 v = vSoftPos - uEyeC;
  float r = length(v.xy);
  // 按透明角膜穹顶的曲率补上斜视时虹膜内的反光。偏转由眼球局部坐标和当前视角共同决定。
  vec3 dome = normalize(normalMatrix * vec3(v.xy, sqrt(max(0.1, 47.6 - r * r))));
  vec3 viewDir = normalize(vViewPosition);
  vec3 axis = normalize(normalMatrix[2]);
  float facing = max(0.0, dot(axis, viewDir));
  vec3 halfDir = normalize(viewDir + lightDir + axis * (1.0 - facing) * 3.1);
  float iris = smoothstep(8.6, 10.0, v.z) * (1.0 - smoothstep(5.3, 6.0, r));
  float lens = smoothstep(0.987, 0.996, dot(halfDir, dome));
  float sheen = smoothstep(0.936, 0.976, dot(ray, lightDir));
  outgoingLight += directionalLights[0].color * mix(1.24 * sheen, 1.12 * lens, iris);
#endif
#include <opaque_fragment>
`
