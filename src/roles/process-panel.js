import {icon} from './icons.js'
import {chapters,pad} from './trace-timeline.js'

export function makePanel(){
  const dialog=document.createElement('dialog')
  dialog.id='process'
  dialog.setAttribute('aria-labelledby','processTitle')
  dialog.innerHTML=`
    <div class="flowHead">
      <div class="flowBrand">${icon('flow')}<h2 id="processTitle">生成过程</h2><span id="flowBadge"></span></div>
      <div id="flowShips" role="group" aria-label="同批设计"></div>
      <div class="flowActions">
        <button id="flowUse">查看成品</button>
        <button id="flowClose" title="关闭 · Esc" aria-label="关闭生成过程" autofocus>${icon('x')}</button>
      </div>
    </div>
    <div class="flowBody">
      <div class="flowDrawing">
        <div class="flowMeta">
          <div><span id="flowNumber"></span><h3 id="flowSceneTitle"></h3>
            <div id="flowDraft" role="group" aria-label="设计视图" hidden>
              <button id="draftVolume" aria-pressed="true">3D 草模</button>
              <button id="draftCompare" aria-pressed="false" hidden>候选对比</button>
              <button id="draftProfile" aria-pressed="false">2D 侧视</button>
            </div>
          </div>
          <small id="flowSource"></small>
        </div>
        <div id="constructionScene"><canvas aria-label="三维草模、侧视图、真实横剖面和三角网格"></canvas></div>
        <div class="flowCaption"><span id="flowDetail"></span><span id="flowHint"></span><button id="flowExtra" aria-controls="flowSide" aria-expanded="false">展开详情</button></div>
      </div>
      <aside id="flowSide" aria-label="过程详情">
        <div class="flowSideTop"><span id="flowLabel"></span><span id="flowAmount"></span></div>
        <h3 id="flowValue"></h3>
        <div class="flowGauge"><div id="flowFill"></div></div>
        <div id="decisionPhases" role="group" aria-label="按计算步骤查看" hidden>
          <button data-calc="score">评分</button>
          <button data-calc="blend">融合</button>
          <button data-calc="batch">调整</button>
          <button data-calc="draw">抽样</button>
        </div>
        <div id="flowInfo"></div>
        <div id="flowText"></div>
        <button id="flowLoft" hidden></button>
        <div id="flowPrecision" hidden>
          <button id="flowMinus" title="减少一个三角面 · Shift + ←">− 1 面</button>
          <button id="flowPlus" title="增加一个三角面 · Shift + →">+ 1 面</button>
        </div>
        <p id="flowNote"></p>
      </aside>
    </div>
    <div class="flowFoot">
      <div id="flowTimeline">
        <div id="flowLabels" role="group" aria-label="跳转阶段">${chapters.map((title,i)=>'<button data-phase="'+i+'"><small>'+pad(i+1)+'</small>'+title+'</button>').join('')}</div>
        <div id="flowProgress"><div></div><input type="range" id="flowSeek" aria-label="生成过程进度" min="0" max="8" step="any" value="0"></div>
      </div>
      <div class="flowControls">
        <div class="flowTransport">
          <button id="flowPrev" title="上一步 · ←" aria-label="上一步">${icon('flowBack')}</button>
          <button id="flowPlay"></button>
          <button id="flowNext" title="下一步 · →" aria-label="下一步">${icon('flowForward')}</button>
          <select id="flowRate" title="回放速度" aria-label="回放速度">
            <option value="0.25">0.25×</option><option value="0.5">0.5×</option><option selected value="1">1×</option><option value="2">2×</option><option value="4">4×</option>
          </select>
        </div>
        <p id="flowTiming"></p>
        <button id="flowEnd" title="跳至最后一帧">跳至成品 ${icon('flowForward')}</button>
      </div>
    </div>`
  document.body.append(dialog)
  return dialog
}
