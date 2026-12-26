<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { useAtlas } from '../atlas/useAtlas'
import Icon from '../components/Icon.vue'
import { appVersion } from '../version'

const { dialogs, modes, state, preset, toast } = useAtlas()
const full = ref(false)
const instructions = [
  { icon: 'panel', title: '目录与总览', info: '收起目录后，点左上角的粉色头骨或「骨点」打开图谱总览。点旁边的目录图标可重新展开目录。' },
  { icon: 'rotate', title: '旋转与视角', info: '拖动调整角度，点视角菜单可切换七个预设视角。点剪刀预览竖版截图，可保存图片或分享至微信。' },
  { icon: 'zoom', title: '缩放平移', info: '双指捏合 · 滚轮 · 右键拖动' },
  { icon: 'target', title: '聚焦', info: '双击骨块或牙齿可放大，点「全局」返回' },
  { icon: 'rotate', title: '下颌开合', info: '点选下颌骨，视口下方浮现控制条：拖动滑杆（0–30°）或点播放，即可模拟张嘴 / 闭嘴，下排 16 颗恒牙随下颌一起转动。' },
  { icon: 'eyeOff', title: '隐藏', info: '点目录里的眼睛可切换显隐；「独立显示」只保留当前部位并对准它' },
  { icon: 'ghost', title: '透明', info: '「透明其他」可透过颌骨观察选中牙齿的牙根' },
  { icon: 'layers', title: '牙齿', info: '从目录切到「牙齿」可展开牙列、只看牙齿或查看空牙槽；再次点击已选中的牙列按钮可恢复之前的状态；左右以本人为准。' },
  { icon: 'layers', title: '肌肉与软组织', info: '四个分类下的分组默认收起。点分组名称展开或收起，点眼睛切换显隐。设置中有 18 个视图层。第 16 层对照两侧轮廓，第 17 层对照鼻翼、鼻肌与颊脂肪，第 18 层可同时观察颞肌、咬肌、眼球和鼻软骨。' },
  { icon: 'sun', title: '光影', info: '在这里切换原色、彩色和专业模式。专业模式用柔和侧光衬托骨面和肌束，深色背景与其它模式一致，保留当前视角与分件显隐。拖动球面左右环绕 360°，上下转过头顶或下方。实心光点在前，空心光点在后，点按可在同一侧定位。用方向键微调，双击滑杆单独复位，点「柔光」重置布光。' },
] as const

function fullscreenChanged() {
  full.value = !!document.fullscreenElement
}
async function toggleFullscreen() {
  dialogs.closeModal()
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    toast('当前环境不支持全屏')
  }
}
onMounted(() => document.addEventListener('fullscreenchange', fullscreenChanged))
onUnmounted(() => document.removeEventListener('fullscreenchange', fullscreenChanged))
</script>

<template>
  <div id="helpModal" class="modal" :hidden="!state.helpOpen" :inert="!state.helpOpen"
    :aria-hidden="!state.helpOpen" @click.self="dialogs.closeModal">
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="helpTitle">
      <header class="modal-head">
        <h3 id="helpTitle">操作说明</h3>
        <button id="helpClose" class="icon-btn" data-ico="close" aria-label="关闭" @click="dialogs.closeModal"><Icon name="close" /></button>
      </header>
      <div class="help-actions">
        <button id="inspReopen" class="data-btn" @click="dialogs.closeModal(); modes.overview()"><i data-ico="layers"><Icon name="layers" /></i>图谱总览</button>
        <button id="resetCamera" class="data-btn" @click="dialogs.closeModal(); preset('front')"><i data-ico="reset"><Icon name="reset" /></i>复位视角</button>
        <button id="btnFull" class="data-btn" @click="toggleFullscreen"><i data-ico="expand"><Icon name="expand" /></i>{{ full ? '退出全屏' : '全屏' }}</button>
      </div>
      <ul class="help-list">
        <li v-for="item in instructions" :key="item.title">
          <i :data-ico="item.icon"><Icon :name="item.icon" /></i><div><b>{{ item.title }}</b><span>{{ item.info }}</span></div>
        </li>
      </ul>
      <p class="help-keys only-desktop">快捷键　F 聚焦 · H 隐藏 · I 独立显示 · A 显示全部 · Esc 取消</p>
      <section class="help-src" aria-label="模型参考对象">
        <h4>模型参考对象</h4>
        <p>原始人体参考对象为 <b>22 岁日本男性</b>，取自日本 TARO 人体 MRI 数据与 BodyParts3D 解剖数据库。</p>
        <dl class="src-grid">
          <div><dt>年龄</dt><dd>22 岁</dd></div>
          <div><dt>性别</dt><dd>男性</dd></div>
          <div><dt>身高</dt><dd>172.8 cm</dd></div>
          <div><dt>体重</dt><dd>65 kg</dd></div>
          <div class="wide"><dt>数据来源</dt><dd>TARO 人体 MRI · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC2686534/" target="_blank" rel="noopener">BodyParts3D</a> 解剖数据库</dd></div>
        </dl>
        <p class="src-note">需要注意，BodyParts3D 后续参考了医学教材和解剖图谱进行结构修正，因此模型并非该志愿者头骨的完全复刻。严谨地说，它属于以 22 岁日本男性为原型的成年男性颅骨解剖模型。</p>
        <p class="src-note">模型 v2.4 共 175 个分件，含 23 件新增腱膜、筋膜、腮腺和脂肪。分层为艺用重建，暂未制作口腔内部，仅供绘画和造型参考。</p>
      </section>
      <div class="help-foot-row">
        <p class="help-foot">骨点 v{{ appVersion }} · 模型 v2.4 · 改编自 <a href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html" target="_blank" rel="noopener">BodyParts3D</a> © The Database Center for Life Science · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a><br>牙弓与牙槽经过调整，4 颗智齿为补建；眼球、牙龈、鼻软骨、双耳、眼睑、口唇、外鼻与肌肉为艺用重建 / 按解剖比例重建，肌肉中眼外肌部分参照 BodyParts3D 数据。供美术参考。</p>
        <button class="help-log" id="openChangelog" @click="dialogs.showModal('changes')">更新日志</button>
      </div>
    </div>
  </div>
</template>
