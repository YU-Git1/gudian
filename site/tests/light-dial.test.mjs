import assert from 'node:assert/strict'
import test from 'node:test'
import { createDialControls, projectDial } from '../src/lighting/dial.ts'
import { lightMatches, presetLight, presets } from '../src/lighting/light.ts'

function createDial(initial = {}, width = 100) {
  const light = {az: 0, el: 0, bright: 164, temp: 0, ambient: 31, ...initial}
  const dot = projectDial(light)
  const captures = new Set()
  const dial = {
    focus() {},
    getBoundingClientRect: () => ({width, height: width, left: 0, top: 0}),
    setPointerCapture: id => captures.add(id),
    hasPointerCapture: id => captures.has(id),
    releasePointerCapture: id => captures.delete(id)
  }
  const calls = {renders: 0, saves: 0}
  const {start, move, end, keydown} = createDialControls(() => light, next => {
    Object.assign(light, next)
    Object.assign(dot, projectDial(light))
    calls.renders++
  }, () => calls.saves++)
  const listeners = {pointerdown: start, pointermove: move, pointerup: end, pointercancel: end, lostpointercapture: end, keydown}
  const fire = (type, x = 0, y = 0, options = {}) => listeners[type]({
    type, currentTarget: dial, clientX: width / 2 + x, clientY: width / 2 + y,
    pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true, preventDefault() {}, ...options
  })
  return {light, dot, calls, fire}
}

test('彩色模式的柔光预设提高环境光，其他预设保持一致', () => {
  assert.equal(presetLight('bone').ambient, 31)
  assert.equal(presetLight('atlas').ambient, 52)
  assert.equal(lightMatches(presetLight('bone'), presetLight('atlas')), false)
  for (const preset of presets.slice(1)) {
    assert.deepEqual(presetLight('bone', preset), presetLight('atlas', preset))
  }
})

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' ≠ ' + expected);
}

test('在背面松手并重新抓取光点时保留深度', () => {
  const {light, dot, fire} = createDial({az: 155, el: 26});
  const x = parseFloat(dot.left) - 50, y = parseFloat(dot.top) - 50;
  assert.ok(dot.back);
  fire('pointerdown', x, y);
  near(light.az, 155);
  fire('pointerup', x, y);
  near(light.az, 155);
  near(light.el, 26);
  fire('pointerdown', x, y);
  fire('pointermove', x + 4.3, y);
  // 背面起拖沿手势反向旋转：155 - 4.3 * 90 / 43 = 146
  near(light.az, 146);
});

test('横拖两圈逐步更新光源，松手时只保存一次', () => {
  const {light, calls, fire} = createDial({el: 35});
  fire('pointerdown');
  for (const [i, az] of [90, -180, -90, 0, 90, -180, -90, 0].entries()) {
    fire('pointermove', (i + 1) * 43);
    near(light.az, az);
    near(light.el, 35);
    assert.equal(calls.renders, i + 1);
    assert.equal(calls.saves, 0);
  }
  fire('pointerup', 344);
  assert.equal(calls.saves, 1);
});

test('纵向旋转越过两极，绕回原位', () => {
  const {light, fire} = createDial();
  fire('pointerdown');
  for (const [y, el, az] of [[-43, 90], [-86, 0, 180], [-129, -90], [-172, 0, 0]]) {
    fire('pointermove', 0, y);
    near(light.el, el);
    if (az !== undefined) near(Math.abs(light.az), az);
  }
});

test('不同尺寸下点按位置与投影一致，保留亮度、色温和环境光', () => {
  for (const width of [86, 90, 112]) {
    const {light, fire, dot} = createDial({temp: -60}, width);
    const x = .16 * width, y = -.24 * width;
    fire('pointerdown', x, y);
    fire('pointerup', x, y);
    near(parseFloat(dot.left), 66);
    near(parseFloat(dot.top), 26);
    assert.deepEqual([light.bright, light.temp, light.ambient], [164, -60, 31]);
  }
});

test('忽略第二根手指，取消或丢失捕获后不再跟随', () => {
  for (const type of ['pointercancel', 'lostpointercapture']) {
    const {light, fire} = createDial();
    fire('pointerdown');
    for (const action of ['pointerdown', 'pointermove', 'pointerup']) {
      fire(action, 43, 0, {pointerId: 2, pointerType: 'touch'});
    }
    near(light.az, 0);
    fire('pointermove', 8.6);
    near(light.az, 18);
    fire(type);
    fire('pointermove', 55);
    fire('pointerup', 55);
    near(light.az, 18);
  }
});

test('触控保留小数和松手位置，键盘可微调及快速转动', () => {
  const {light, fire, dot: dial} = createDial({el: 89});
  const touch = {pointerType: 'touch'};
  fire('pointerdown', 0, 0, touch);
  fire('pointermove', 7.5, 0, touch);
  near(light.az, 7.5 / 86 * 180);
  fire('pointerup', 12, 0, touch);
  near(light.az, 12 / 86 * 180);
  fire('keydown', 0, 0, {key: 'ArrowUp'});
  near(light.el, 90);
  fire('keydown', 0, 0, {key: 'ArrowRight', shiftKey: true});
  near(light.az, 12 / 86 * 180 + 15);
  assert.match(dial.description, /方位 40°，仰角 90°/);
});
