// 专业模式的肌束坐标固定在网格上。肌腹、细纤维、腱缘共用相位，张口和旋转时方向一致。
export const muscle = /* glsl */ `
{
  vec3 p = vBundle;
  float grain = sNoise(p * vec3(0.42, 0.36, 0.64) + 4.1);
  float wave = sNoise(p * vec3(0.13, 0.19, 0.32) + 1.7);
  // 肌束间距随纵、横两个方向慢变：相邻肌束粗细不一，不再是等距平行刻痕。
  float spacing = sNoise(p * vec3(0.21, 0.52, 0.36) + 9.4);
  float bundleGroup = sNoise(vec3(p.x * 0.24, 3.1, 0.22 * p.z));
  float phase = p.x * uMusScale.x * (0.72 + 0.56 * spacing) + 0.95 * wave + 0.5 * grain;
  float strand = phase * 2.78 + 0.56 * sNoise(p * 0.87 + 6.8) + 0.32 * sNoise(p * vec3(0.33, 0.21, 0.47) + 2.4);
  float vis = 1.0 - smoothstep(0.21, 0.59, fwidth(phase));
  float fineVis = 1.0 - smoothstep(0.16, 0.55, fwidth(strand));
  float a = 6.2831853 * phase, b = 6.2831853 * strand;
  float groove = pow(0.5 - 0.5 * cos(a), 3.6) * 0.62 + pow(0.5 - 0.5 * cos(a * 0.5 + 1.3), 2.0) * 0.38;
  float fiber = 0.5 - 0.5 * cos(b);
  float depth = 0.3 + 1.05 * sNoise(vec3(p.x * 0.55, 1.3, 0.14 * p.z));
  float amp = 0.62 + 0.72 * bundleGroup;
  float striation = (0.27 - groove) * 0.108 * vis * depth * amp
    + (0.5 - fiber) * 0.058 * fineVis * (0.65 + 0.55 * wave + 0.5);
  float grainFine = sNoise(p * vec3(2.45, 1.8, 1.35) + 11.3) - 0.5;
  // 起、止端的附着区不同。按肌群的原始权重划分腱缘，边界沿纤维有细小的不规则延伸。
  float u = (p.z - uMusScale.y) * uMusScale.z;
  float end = smoothstep(0.26, 0.74, u);
  float threshold = mix(uInsertion.x, uInsertion.y, end);
  float edge = vTendon - threshold;
  float irregularity = 0.095 * (grain - 0.5) + 0.04 * grainFine * vis + 0.05 * (spacing - 0.5);
  // 颞肌上缘薄而内卷，外侧可见的腱带沿颞线的弧度延伸。上方附着区不随下颌移动。
  if (uInsertion.z > 0.5) {
    float arch = length((vSoftPos.yz - vec2(11.0, 1.5)) / vec2(53.3, 53.8));
    float cap = (arch - 0.903) * 3.15 - (1.0 - smoothstep(8.0, 30.0, vSoftPos.y)) * 0.63;
    // 扇面向下逐渐收束，相同的肌束间距在这里对应更长的距离。
    irregularity *= mix(0.38, 1.0, smoothstep(0.5, 0.85, u));
    edge = max(cap, mix(edge, (0.463 - u) * 2.4, 0.73));
  }
  // 更宽的腱缘过渡带，让肌腹到肌腱自然渐变而非生硬分色。
  float feather = max(0.05, 0.8 * fwidth(edge));
  edge += irregularity;
  float tendon = smoothstep(-feather, feather, edge);
  float relief = 1.0 - 0.82 * tendon;
  // 低饱和暖红棕/陶土色肌腹：随肌束群和纵向深浅微变，不再通体同色偏橙。
  vec3 belly = uMusBase * (0.9 + 0.17 * wave + 0.13 * (grain - 0.5) + 0.10 * (bundleGroup - 0.5));
  // 肌腱、腱膜为暖灰米白，保留细腻纤维质感。
  vec3 collagen = vec3(0.735, 0.655, 0.548) * (0.95 + 0.09 * grain + 0.05 * (bundleGroup - 0.5));
  diffuseColor.rgb = diffuse * mix(belly, collagen, tendon)
    * (1.0 + relief * (striation + 0.062 * grainFine * vis));
  gSoftRough = clamp(mix(0.545 - 0.55 * striation + 0.055 * grainFine + uMusRough, 0.655, tendon), 0.3, 0.92);
  // 对各个频率解析求导，在接近一像素时衰减，避免远景出现横纹或闪烁。
  gFiberSlope = -6.2831853 * relief * (
    0.019 * depth * amp * vis * sin(a) * vec2(dFdx(phase), dFdy(phase)) +
    0.006 * fineVis * sin(b) * vec2(dFdx(strand), dFdy(strand)));
  gFiberSlope += 0.010 * vis * vec2(dFdx(grainFine), dFdy(grainFine));
  gTissueHeight = 0.038 * grain + 0.02 * wave;
  gScatter = 0.11;
}
`

export const cartilage = /* glsl */ `
{
  float grain = sFbm(vSoftPos * 0.21 + 1.7);
  // 低饱和灰米色、略偏冷的灰白，替代原先的蓝/绿色调，与暖色骨面和肌肉协调。
  vec3 base = mix(vec3(0.435, 0.432, 0.402), vec3(0.605, 0.598, 0.562), grain);
  diffuseColor.rgb = base * diffuse;
  gSoftRough = 0.52 + 0.05 * grain;
  gScatter = 0.09;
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
