(function(){
  var kwEl = document.getElementById('kw');
  var btnEl = document.getElementById('btn');
  var statusEl = document.getElementById('status');
  var mainEl = document.getElementById('main');
  var playerEl = document.getElementById('player');
  var videoEl = document.getElementById('video');
  var ptitleEl = document.getElementById('ptitle');
  var hintEl = document.getElementById('hint');
  var loadingEl = document.getElementById('loading');
  var loadingTxtEl = document.getElementById('loadingTxt');

  /* ==========================================================================
   * 遮罩点击关闭总开关
   *
   * 全部弹窗/浮层的「点遮罩关闭」行为由此统一控制，改一处即可全局生效。
   * 为什么做成开关而不是直接删掉监听：遮罩点击关闭是移动端的通用习惯，
   * 将来若要恢复（或对某类浮层单独放行），改这个常量就行，不用翻 6 个文件。
   *
   * false = 点遮罩不关闭（当前需求）：弹窗只能通过 ✕ / 取消 / 确认 等明确操作退出，
   *         避免用户在填表单、看更新说明时误触背景丢失内容。
   * true  = 恢复「点遮罩即关闭」的默认行为。
   *
   * 覆盖范围（所有点遮罩可关闭的浮层）：
   *   1) 通用弹窗 dlgMask        —— openDlg 弹出的所有对话框
   *   2) 剧情简介 blurbMask      —— 影片详情「剧情简介」浮层
   *   3) Peak 密码 peakPwdMask   —— 隐藏入口的密码框
   *   4) 播放器选集抽屉 plMask      —— 【例外】总开关为 false 时也允许点遮罩关闭
   *   5) 进度跳转面板 plJumpMask
   *   6) 投屏面板 plCastMask
   *   7) 跳转管理 plJumpAdminMask
   * 注意：单个弹窗仍可用 openDlg(..., {dismissible:false}) 额外锁定，
   *       那是「比全局更严」，语义不冲突。
   * ========================================================================== */
  var MASK_CLOSE_ENABLED = false;

  /* 遮罩点击的统一闸门。所有「点遮罩关闭」的监听都必须包这一层，
     不要再在各处自己写 `if (!MASK_CLOSE_ENABLED) return;` ——
     散落 7 处的判断迟早会漏一处，而漏掉的那处正好是用户抱怨的那个弹窗。
     用法：el.addEventListener('click', maskClick(closeFn))

     always 传 true = 无视总开关，始终允许点遮罩关闭（逐处白名单，不放开全局）。
     目前只有播放器选集抽屉（plMask）用它：用户明确要求选集框要能点一下外面就收起来 ——
     它是可反复开关的临时面板（不填内容、误触没有任何损失），
     与「表单/更新说明怕误触丢内容」不是一类，所以只对它开口子、其余 6 处仍关着。 */
  function maskClick(fn, always){
    return function(ev){
      if (!always && !MASK_CLOSE_ENABLED) return;
      return fn.call(this, ev);
    };
  }

  /* 播放遮罩文案：本地缓存播放时不能沿用「正在解析播放地址…」——
     本地播放根本没有解析动作，读的只是本机解密流，写「解析」会让人以为卡在重新解析。 */
  var LOADING_TXT_NET = '正在解析播放地址…';
  var LOADING_TXT_LOCAL = '本地缓存读取中…';
  function setLoadingText(t){
    if (!loadingTxtEl) return;
    var s = (t == null || t === '') ? LOADING_TXT_NET : String(t);
    if (loadingTxtEl.textContent !== s) loadingTxtEl.textContent = s;
  }

  var plTopEl = document.getElementById('plTop');
  var plBottomEl = document.getElementById('plBottom');
  var plCenterEl = document.getElementById('plCenter');
  var plPlayEl = document.getElementById('plPlay');
  var plToggleEl = document.getElementById('plToggle');
  var plCurEl = document.getElementById('plCur');
  var plDurEl = document.getElementById('plDur');
  var plMuteEl = document.getElementById('plMute');
  var plFillEl = document.getElementById('plFill');
  var plDotEl = document.getElementById('plDot');
  var plTrackEl = document.getElementById('plTrack');
  var plRangeEl = document.getElementById('plRange');
  var plMiniEl = document.getElementById('plMini');
  var plMiniFillEl = document.getElementById('plMiniFill');
  var plFullEl = document.getElementById('plFull');
  var plLockEl = document.getElementById('plLock');
  var plSpeedEl = document.getElementById('plSpeed');
  var plSpeedBtnEl = document.getElementById('plSpeedBtn');
  var plSpeedMenuEl = document.getElementById('plSpeedMenu');

  /* ==========================================================================
   * 全局状态登记处（阶段2.4 · 浅层）
   *
   * 问题：这个文件原本是单个 15620 行的 IIFE，83 个可变状态以顶层 var 散布其中，
   * 谁在改、改成什么、还有谁在用，全靠搜索，改一个状态前无法一眼看全。
   *
   * 本阶段只做一件事：把所有可变状态集中登记，做到「可枚举、可观察、可调试」。
   * 刻意不做的事（留给后续的深层改造）：
   *   - 不拦截直接赋值。store.set() 与 `xyz = 1` 并存，两者都有效。
   *   - 不改变任何读取路径。读取仍然是裸变量，没有 getter 包装。
   * 理由：拦截赋值需要把 83 个 var 全改成 getter/setter 或代理，那会动到
   * 所有调用点；WebView 里没有单测保护，只能靠真机逐页点。浅层先建立登记表，
   * 验证无回归后，再逐个把热点状态（gs 34 写点、pendingSeek 17、catPull 17）
   * 切换到 store 托管。
   *
   * 为什么用「显式登记函数」而不是自动扫描：
   * 自动扫描拿不到初始值语义（ 是「尚未加载」还是「无数据」），
   * 也无法给每个状态标用途。登记的这点成本换来的是可读的清单。
   * ========================================================================== */
  var __store = (function(){
    /* name -> { get: 取值闭包, set: 赋值闭包, init: 初始值, kind: 分类 } */
    var reg = Object.create(null);
    /* 变更订阅：name -> [fn]，深层改造时渲染函数挂到这里 */
    var subs = Object.create(null);
    var changeCount = Object.create(null);

    /**
     * 登记一个状态。
     * @param name  变量名（与源码里的 var 同名，便于搜索对照）
     * @param kind  分类：ui / data / player / live / download / source / debug
     * @param init  初始值（仅用于调试展示，不做强校验）
     * @param get   返回当前值
     * @param set   写入新值（可选；纯容器可省略）
     */
    function def(name, kind, init, get, set){
      if (reg[name]) { __warnDup(name); return; }
      reg[name] = { kind: kind, init: init, get: get, set: set || null };
      changeCount[name] = 0;
    }

    function __warnDup(name){
      /* 重复登记通常是复制粘贴导致的漏改名，值得提醒但不应打断运行 */
      try { if (window.console && console.warn) console.warn('[store] 重复登记: ' + name); } catch (e) {}
    }

    function get(name){
      var r = reg[name];
      return r ? r.get() : undefined;
    }

    /* 写入轨迹：只保留最近 N 条，供控制台排查「这个状态是谁在改」。
       不做成无界数组是因为播放中状态每秒会写几十次，无界会吃内存。 */
    var TRACE_MAX = 200;
    var trace = [];
    var tracing = false;

    function set(name, v){
      var r = reg[name];
      if (!r) { try { console.warn('[store] 未登记的状态: ' + name); } catch (e) {} return false; }
      if (!r.set) { try { console.warn('[store] 只读容器，不能整体替换: ' + name); } catch (e) {} return false; }
      /* 只在开启轨迹时才读旧值：get 闭包可能引用尚未初始化的变量，
         无条件读会拖慢热路径（208 个写点里有播放中每秒几十次的）。 */
      var old = tracing ? r.get() : undefined;
      r.set(v);
      changeCount[name]++;
      if (tracing){
        trace.push({ name: name, from: old, to: v, at: Date.now() });
        if (trace.length > TRACE_MAX) trace.shift();
      }
      var list = subs[name];
      if (list) for (var i = 0; i < list.length; i++) { try { list[i](v, name); } catch (e) {} }
      return true;
    }

    /** 开启/关闭写入轨迹。排查「状态被谁改乱」时在控制台执行 __store.trace(true)。 */
    function setTrace(on){ tracing = !!on; if (!on) trace = []; return tracing; }
    /** 取最近的写入记录（可按名字过滤）。 */
    function getTrace(name){
      if (!name) return trace.slice();
      var out = []; for (var i = 0; i < trace.length; i++) if (trace[i].name === name) out.push(trace[i]);
      return out;
    }

    /** 订阅变更。深层改造时渲染函数用它替代「手动记得刷新」。返回取消函数。 */
    function sub(name, fn){
      (subs[name] || (subs[name] = [])).push(fn);
      return function(){
        var l = subs[name]; if (!l) return;
        var i = l.indexOf(fn); if (i >= 0) l.splice(i, 1);
      };
    }

    /** 列出全部登记项，供调试面板/控制台排查用。 */
    function dump(){
      var out = [];
      for (var k in reg) {
        out.push({ name: k, kind: reg[k].kind, value: reg[k].get(), writes: changeCount[k] });
      }
      out.sort(function(a, b){ return b.writes - a.writes; });
      return out;
    }

    /** 按分类统计，用于核对登记是否遗漏。 */
    function stats(){
      var byKind = {}, total = 0;
      for (var k in reg) { byKind[reg[k].kind] = (byKind[reg[k].kind] || 0) + 1; total++; }
      return { total: total, byKind: byKind };
    }

    return { def: def, get: get, set: set, sub: sub, dump: dump, stats: stats,
             trace: setTrace, getTrace: getTrace, _reg: reg };
  })();
  /* ===== 播放器手势自定义绑定（设置抽屉可改，localStorage 持久化） =====
     5 个手势各自可绑定功能或关闭，默认值与原行为一致；
     热路径仅做一次属性读取与字符串比较，无额外分配。 */
  var GEST_KEY = "pl_gestures";
  var GEST_OPEN_KEY = "pl_gest_open_v2";
  var GEST_DEF = { dbl: "toggle", horiz: "seek", leftV: "bright", rightV: "vol", longPress: "2" };
  var GEST_OPTS = {
    dbl: [["toggle", "播放/暂停"], ["play", "播放"], ["pause", "暂停"]],
    horiz: [["seek", "开启"], ["off", "关闭"]],
    leftV: [["vol", "音量"], ["bright", "亮度"], ["off", "关闭"]],
    rightV: [["vol", "音量"], ["bright", "亮度"], ["off", "关闭"]],
    longPress: [["2", "2倍速"], ["3", "3倍速"], ["4", "4倍速"]]
  };
  var gestOpen = false;
  (function(){ try { if (localStorage.getItem(GEST_OPEN_KEY) === "0") gestOpen = false; } catch (e) {} })();
  var gest = {};
  __store.def('gest', 'ui', gest, function(){ return gest; }, function(v){ gest = v; });
  (function(){
    var o = {};
    try { o = JSON.parse(localStorage.getItem(GEST_KEY) || "{}") || {}; } catch (e) { o = {}; }
    for (var k in GEST_DEF){
      var gv = o[k], gok = false, garr = GEST_OPTS[k] || [];
      for (var gi2 = 0; gi2 < garr.length; gi2++){ if (garr[gi2][0] === gv){ gok = true; break; } }
      gest[k] = gok ? gv : GEST_DEF[k];
    }
  })();
  function gestSet(k, v){
    gest[k] = v;
    var o = {};
    for (var kk in GEST_DEF) o[kk] = gest[kk];
    try { localStorage.setItem(GEST_KEY, JSON.stringify(o)); } catch (e) {}
  }
  function gestLabel(k){
    var arr = GEST_OPTS[k] || [];
    for (var i = 0; i < arr.length; i++){ if (arr[i][0] === gest[k]) return arr[i][1]; }
    return "";
  }
  function gestRowHtml(k, title){
    var arr = GEST_OPTS[k] || [];
    /* 关键：卡片外观全部写死为行内样式，不走 CSS 级联，避免被任何规则覆盖 */
    var CARD = "display:block;width:100%;box-sizing:border-box;padding:12px 12px 10px;margin:0 0 12px;" +
               "border:1px solid var(--line);border-radius:12px;background:var(--panel2)";
    var NAME = "display:block;width:100%;margin:0 0 10px;font-size:13px;font-weight:700;" +
               "color:var(--text);white-space:normal;line-height:1.3";
    var OPTS = "display:flex;flex-wrap:wrap;justify-content:flex-start;align-items:center;" +
               "gap:8px;width:100%";
    var h = "<div class='setrow gest' style='" + CARD + "'>" +
            "<span class='grow' style='" + NAME + "'>" + title + "</span>" +
            "<span class='gopts' style='" + OPTS + "'>";
    for (var i = 0; i < arr.length; i++){
      h += "<button class='gopt" + (arr[i][0] === gest[k] ? " on" : "") + "' data-gest='" + k + "' data-gv='" + arr[i][0] + "'>" + arr[i][1] + "</button>";
    }
    return h + "</span></div>";
  }
  function gestDbl(){
    if (isLocked) return;   /* 上锁后双击手势一律无效 */
    var g = gest.dbl;
    if (g === "toggle"){ togglePlay(); return; }
    if (g === "play"){
      if (videoEl.src && videoEl.paused){
        var dp = videoEl.play();
        if (dp && dp.catch) dp.catch(function(){});
      }
      return;
    }
    if (g === "pause"){
      if (videoEl.src && !videoEl.paused) videoEl.pause();
    }
  }
  var curRate = 1;

  /* ---------- 直播模式 ----------
     直播与影视共用同一个 <video> 和播放器外壳，靠 playerEl.classList 'is-live'
     做界面裁剪（见 CSS）。这里额外维护 JS 状态，因为有些逻辑（手势长按倍速、
     菜单条目、续播）必须在代码里也短路，光靠 CSS 藏起来不够：
       · 手势：长按加速会 set 倍速（b322 起左右两侧都可触发），直播下必须整体禁用
       · 续播：直播不能保存/恢复进度（没有「上次看到哪」这回事） */
  var isLiveMode = false;

  /* 进入/退出直播模式。所有直播入口都要调它，影视入口调 exitLiveMode()。 */
  function enterLiveMode(){
    /* b202：记住进直播前的倍速。直链可能是点播源，降级回点播形态时要恢复
       用户习惯的倍速；而 enterLiveMode 会把 curRate 归 1（避免直播里画面快进）。
       不记的话，降级后倍速永远是 1.0x，用户在上部片设的 1.5x/2.0x 白设了。 */
    rateBeforeLive = (typeof curRate === 'number' && curRate > 0) ? curRate : 1;
    isLiveMode = true;
    liveSingleFile = false;   /* b202：每次起播重新判定，避免上一次直链的单片形态串到这次 */
    playerEl.classList.add('is-live');
    /* 直播没有选集，但菜单要留一个入口：菜单里的投屏/小窗/画面尺寸
       对直播同样有用，剪掉的是选集、进度跳转、自动连播。 */
    plEpEl.classList.add('show');
    /* 直播裁掉选集/进度跳转/自动连播（原注释提到但一直没实现） */
    if (typeof applyMenuMode === 'function') applyMenuMode('live');
    /* 倍速恢复 1.0，避免上一部影片的 2.0x 带到直播里（看起来像画面在快进） */
    curRate = 1;
    try { videoEl.playbackRate = 1; } catch (e) {}
    if (plSpeedBtnEl) plSpeedBtnEl.textContent = '1.0x';
    liveMenuApply();
  }

  /* 退出直播模式。
     注意：这里不能写 `if (!isLiveMode) return;` —— isLiveMode 只是 JS 标志位，
     而界面裁剪靠的是 playerEl 上的 'is-live' 类和菜单项的 style.display，
     三者一旦脱钩（标志位是 false、DOM 上却还挂着 is-live），
     提前 return 会让这次退出变成空操作，点播就永久停留在直播形态：
     倍速被 .pl-speed{display:none} 藏掉、时间不显示、菜单只剩投屏/小窗/画面尺寸。
     所以无条件清理，让它成为幂等的「复位到点播形态」操作。 */
  function exitLiveMode(){
    isLiveMode = false;
    liveSingleFile = false;   /* b202：影视剧是完整点播，选集/跳转/连播全开 */
    playerEl.classList.remove('is-live');
    liveMenuApply();
  }

  /* ===== 直链的「点播/直播」自动分辨（b201）=====
     背景：直链仓库里混着两类内容 —— 点播直链（电影/剧集，有总时长、可拖进度）
     和直播流（HLS 清单，时长为 Infinity/NaN）。原来 06-live / 07-subscribe 一律
     传 live:true，导致点播直链被当成直播裁剪掉倍速、进度条、时间显示。
     URL 后缀判断不了（/bilibili/35 这类不带 .m3u8 的实际也是 HLS），
     所以只能等 <video> 拿到元数据后用 duration 判定：
       有限正时长 = 点播 → 自动退出直播形态
       Infinity/NaN = 直播 → 保持直播形态
     这个判定只对「从直链/直播入口进来」的播放生效，影视剧与 Peak 点播不受影响。 */
  var liveAutoResolve = false;   /* 本次播放是否允许自动降级为点播形态 */
  /* 单体点播（直链指向一整部影视，没有分集）：比直播多进度条/倍速/时间，
     比剧集少选集/进度跳转/自动连播 —— 因为整部片就一个文件，没有「下一集」可连。 */
  var liveSingleFile = false;
  var rateBeforeLive = 1;   /* 进直播形态前的倍速，降级回点播时用它恢复 */

  function liveMarkAutoResolve(){ liveAutoResolve = true; }
  function liveResolveOff(){ liveAutoResolve = false; }

  /* 由 loadedmetadata / durationchange 调用。判定成功一次后就不再重复。
     为什么不是一进来就判：刚设 src 时 duration 还是 NaN，必须等元数据。 */
  function liveTryAutoResolve(){
    if (!liveAutoResolve || !isLiveMode) return;
    var d = videoEl.duration;
    /* 只在拿到确定的有限时长时才降级。Infinity/NaN 说明是直播，保持原样。 */
    if (isFinite(d) && d > 0){
      liveAutoResolve = false;
      /* 注意这里不复用 exitLiveMode()：直链是一整部影视的单文件地址，
         没有「选集」也没有「下一集」，所以要去掉 is-live（恢复倍速/进度条/时间），
         但必须保留「无选集、无跳转、无自动连播」的单片形态。
         exitLiveMode() 会把 jump/auto 一起打开，那是影视剧专属的能力。 */
      isLiveMode = false;
      playerEl.classList.remove('is-live');
      liveSingleFile = true;      /* 单体点播：比直播多进度条/倍速，比剧集少选集/连播/跳转 */
      /* 注意：plEpEl 就是「☰ 菜单」按钮本身（index.html:284），不是选集按钮，
         千万不能 remove('show') —— 那会把整个菜单入口藏掉，用户连投屏/小窗/画面尺寸
         都点不到。直链的「无选集」通过 liveMenuApply 隐藏菜单里的对应项实现。 */
      liveMenuApply();
      syncBar();
      /* 恢复用户习惯的倍速（enterLiveMode 把它归 1 了），并同步按钮文案 */
      curRate = rateBeforeLive > 0 ? rateBeforeLive : 1;
      try { videoEl.playbackRate = curRate; } catch (e) {}
      try { if (plSpeedBtnEl) plSpeedBtnEl.textContent = fmtRate(curRate) + 'x'; } catch (e) {}
    }
  }

  /* 按模式裁剪菜单条目：直播隐藏「选集 / 进度跳转 / 自动连播」。
     用 style.display 而非增删节点，退出直播时无需重建。 */
  function liveMenuApply(){
    /* 三态（b202）：
         · 剧集点播：isLiveMode=false 且 liveSingleFile=false → 全开；
         · 单体点播：liveSingleFile=true → 只留选集外的常用项，跳转/连播关掉
           （单文件没有「下一集」，连播无从谈起；跳转对整片意义不大，用户要跳直接拖进度条）；
         · 直播：isLiveMode=true → 关跳转/连播。 */
    var single = liveSingleFile && !isLiveMode;
    var map = {
      /* ep = 菜单里的「选集」项。
         · 直播：保留 —— 含义是「选台」，同频道常有备用源，换源是最常见操作；
         · 单体点播（直链）：隐藏 —— 整部片就一个文件，没有分集可选；
         · 影视剧：保留。 */
      ep: !single,
      jump: !isLiveMode && !single,    /* 进度跳转 */
      auto: !isLiveMode && !single     /* 自动连播 */
    };
    var btns = plTopMenuEl ? plTopMenuEl.querySelectorAll('button[data-act]') : [];
    for (var i = 0; i < btns.length; i++){
      var a = btns[i].getAttribute('data-act');
      if (map.hasOwnProperty(a)) btns[i].style.display = map[a] ? '' : 'none';
    }
    /* 按钮文案不区分模式：两种情况都是「☰ 菜单」，
       无意义的赋值反而会在某些 WebView 上触发一次无谓的布局。 */
  }
  var isLocked = false;
  var plEpEl = document.getElementById('plEp');
  var plDrawerEl = document.getElementById('plDrawer');
  var plMaskEl = document.getElementById('plMask');
  var plDrawerCloseEl = document.getElementById('plDrawerClose');
  var plDrawerTitleEl = document.getElementById('plDrawerTitle');
  var plDrawerLinesEl = document.getElementById('plDrawerLines');
  var plDrawerGridEl = document.getElementById('plDrawerGrid');

  /* 把封面图设成 <video> 的 poster。
     为什么要在 JS 里做：poster 属性只接受 URL，不能写 CSS 变量，
     而封面图为了避开 loadDataWithBaseURL 的路径问题已经内联成 base64 存进
     --pl-cover 了。这里把它从 CSS 变量里读出来（去掉 url("...") 外壳）再赋给 poster，
     整张图只存在一份，index.html 不会膨胀。
     作用：<video> 在「无 src」或「首帧未渲染」时，WebView 会画内置的黑底三角占位；
     removeAttribute('src')（切集/重连）与 loading 遮罩移除的瞬间都会露出它，
     表现为「加载成功后闪一下原生封面」。设了 poster 就永远是这张封面，无跳变。 */
  (function initVideoPoster(){
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue('--pl-cover');
      if (!v) return;
      v = v.trim();
      var mm = v.match(/url\(\s*['"]?(.+?)['"]?\s*\)/);
      if (!mm || !mm[1]) return;
      var u = mm[1];
      if (u.indexOf('data:') !== 0 && u.indexOf('http') !== 0) return;
      videoEl.setAttribute('poster', u);
    } catch (e) {}
  })();
  var plGestureEl = document.getElementById('plGesture');

  var curSourceIdx = 0;
  var curEpisodeIdx = -1;
  /* 播放会话令牌：每次起播 +1，退出播放器也 +1。
     解析地址是异步的（快捷源要打 1~3 个上游接口，规则源还要做播放页二级解析），
     用户在这几百毫秒里退出播放器后，回调如果继续 videoEl.src=…; play() 就会出现
     「已经退出播放器，声音还在后台放」的幽灵播放。异步回调一律先比对令牌。 */
  var playSeq = 0;
  var uiTimer = null;
  __store.def('uiTimer', 'ui', uiTimer, function(){ return uiTimer; }, function(v){ uiTimer = v; });
  var seeking = false;

  var searchbarEl = document.getElementById('searchbar');
  var searchMode = 'movie';   /* 固定影视模式：短剧聚合前端已移除，夸克解析引擎保留 */
  var movieItems = [];
  __store.def('movieItems', 'movie', movieItems, function(){ return movieItems; }, function(v){ movieItems = v; });
  var movieDetail = null;
  __store.def('movieDetail', 'movie', movieDetail, function(){ return movieDetail; }, function(v){ movieDetail = v; });
  /* 详情请求令牌：快速连点不同影视时，丢弃过期响应，避免 A 的迟到响应覆盖 B 的详情 */
  var detailReqSeq = 0;
  /* 详情页返回列表时恢复的滚动位置：影视列表与 Peak 列表分别记录 */
  var movieListScroll = 0;
  /* 详情页来源标签：分类页 / 我的页点卡片进入时记录来源，返回时回到原页面 */
  /* ===== 版本号（b339）：真值只留 app/build.gradle 一处 =====
     以前这里是写死的 'v1.1.8' / 'b338'，和 build.gradle 的 versionName / versionCode
     是两份数据 —— 升版本改一处忘另一处，「关于」页就与安装包对不上。
     现在从原生桥取（AppBridge.versionName / versionCode，值来自 BuildConfig）。
     下面两个值只是「桥拿不到」时的兜底（直接用浏览器打开 index.html 调试时会走到）。 */
  var APP_VER = 'v0.0.0', APP_BUILD = 'b0';
  (function(){
    try {
      if (!window.AndroidApp) return;
      var vn = (typeof AndroidApp.versionName === 'function') ? AndroidApp.versionName() : '';
      var vc = (typeof AndroidApp.versionCode === 'function') ? AndroidApp.versionCode() : 0;
      if (vn) APP_VER = 'v' + String(vn).replace(/^[vV]/, '');
      if (vc) APP_BUILD = 'b' + vc;
    } catch (e) {}
  })();
  /* ===== 请求节流闸门（防抖/节流统一入口） =====
     同一 gate 名（可带 key，如分类 ID / 关键词 / 源 ID）在 ms 毫秒内只放行一次，
     用于阻止「快速连点栏目 / 重复搜索 / 反复探测」造成的重复请求风暴。
     注意：闸门只负责「少发重复请求」；并发正确性（迟到响应不覆盖新内容）
     仍由各处的响应令牌（libReqSeq / detailReqSeq / peakSeq）负责。 */
  var reqGateMap = {};
  __store.def('reqGateMap', 'debug', reqGateMap, function(){ return reqGateMap; }, function(v){ reqGateMap = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  function reqGate(name, ms, key){
    var k = name + (key === undefined || key === null ? '' : (':' + key));
    var now = Date.now();
    var last = reqGateMap[k] || 0;
    if (now - last < ms) return false;
    reqGateMap[k] = now;
    return true;
  }
  /* 版本行文本（b51）：底部固定区的展示格式为「版本 vX.Y.Z bN」；
     「关于」弹窗另用 appVerShort()，格式不受影响。 */
  function appVerText(){ return '版本 ' + APP_VER + ' ' + APP_BUILD; }
  function appVerShort(){ return APP_VER + ' (' + APP_BUILD + ')'; }

  /* 构建类型文案（b179）：跟随实际构建变体，不再写死「Debug」。
     数据来自原生桥 AndroidApp.buildType / isDebugBuild，
     对应 BuildConfig.BUILD_TYPE / DEBUG（见 app/build.gradle）。
     「关于」页这一栏只要两个词：Debug / Release —— 不要括号解释
     （以前写的「（自签名，仅供测试与个人使用）」这类文案已去掉）。
     release 变体是否用了发行签名（isReleaseSigned）不再参与这里的显示。 */
  function appBuildTypeText(){
    var bt = '', dbg = null;
    try {
      if (window.AndroidApp){
        if (typeof window.AndroidApp.buildType === 'function') bt = window.AndroidApp.buildType() || '';
        if (typeof window.AndroidApp.isDebugBuild === 'function') dbg = window.AndroidApp.isDebugBuild();
      }
    } catch (e) { /* 桥不可用：走下面的兜底 */ }
    if (dbg === true) return 'Debug';
    if (dbg === false) return 'Release';
    /* 极少数情况（如浏览器里直接打开页面调试）拿不到原生信息：
       用变体名（首字母大写）兜底，至少不会把 release 谎称成 Debug。 */
    if (bt) return bt.charAt(0).toUpperCase() + bt.slice(1);
    return '未知';
  }

  /* ==================== 检查版本更新（GitHub Release）====================
     取数走原生桥 AndroidApp.checkUpdate()（Java 侧 HttpUtil + org.json，
     带 60s 内存节流），版本比较走 AndroidApp.compareVersion（逐段数值比较，
     避免 "1.0.10" < "1.0.9" 的字符串比较错误）。
     下载不做应用内安装：用系统浏览器打开 browser_download_url，
     用户手动安装——规避 REQUEST_INSTALL_PACKAGES / 未知来源引导。 */
  /* Toast 背景色（b250）：主题色 + 80% 不透明度。
     为什么在 JS 侧算而不是原生侧读：主题色是 CSS 变量 --brand，
     由用户在「外观」里切换后写在 :root 上，原生拿不到这个值；
     反过来把最终颜色算好后交给原生最省事（原生只负责 setColor）。
     80% 不透明度 = alpha 0xCC（204/255 = 80%）。 */
  function toastBgColor(){
    try {
      var v = '';
      try {
        v = getComputedStyle(document.documentElement).getPropertyValue('--brand') || '';
      } catch (e) {}
      v = String(v).trim();
      if (!v) return '';
      var rgb = hexToRgb(v);
      if (!rgb) return '';
      return 'rgba(' + rgb + ',0.8)';
    } catch (e) { return ''; }
  }

  /* rgba(...) → #AARRGGBB，供原生解析。
     不直接把 rgba 字符串传过去：原生侧解析 CSS 颜色函数要额外写逻辑，
     而 #AARRGGBB 用 Long.parseLong 一行就够。 */
  function toastBgHex(){
    try {
      var v = '';
      try { v = getComputedStyle(document.documentElement).getPropertyValue('--brand') || ''; } catch (e) {}
      v = String(v).trim();
      var rgb = hexToRgb(v);
      if (!rgb) return '';
      var p = rgb.split(',');
      var r = parseInt(p[0],10), g = parseInt(p[1],10), b = parseInt(p[2],10);
      if (!isFinite(r)||!isFinite(g)||!isFinite(b)) return '';
      function h2(n){ var s = n.toString(16); return s.length<2 ? '0'+s : s; }
      /* 0xCC = 204 ≈ 80% 不透明度 */
      return '#' + 'cc' + h2(r) + h2(g) + h2(b);
    } catch (e) { return ''; }
  }

  function toastMsg(m){
    try {
      /* 优先用带颜色的接口（b250）；旧版桥没有它时退回两参版本 */
      if (window.AndroidApp && typeof window.AndroidApp.toastColor === 'function'){
        window.AndroidApp.toastColor(m, toastBgHex()); return;
      }
      if (window.AndroidApp && typeof window.AndroidApp.toast === 'function'){
        window.AndroidApp.toast(m); return;
      }
    } catch (e) {}
    /* 原生桥不可用时的兜底：直接写状态条，不能回退调用 setStatus ——
       setStatus 在非首页时会反过来调 toastMsg，两者互调会无限递归爆栈。
       这里不强制加 .err：toastMsg 也用于「已复制」等非错误提示。 */
    try {
      statusEl.textContent = String(m == null ? '' : m);
      statusEl.className = 'status';
    } catch (e) {}
  }

  /* ==================== 外部「打开方式」入口（b222）====================
     MT 管理器 / 文件管理器把文件「用其它应用打开」时，原生侧解析后回调这里。
     两个入口：
       window.__rmpOpenFile(text, err)   —— json / txt，按配置导入处理
       window.__rmpOpenVideo(url, err)   —— 视频，url 是本地代理地址
     两者都可能因为「冷启动时页面还没就绪」而晚到，所以都要能随时被调用。 */

  /* 待用户确认的导入内容（弹框确认后才会真正覆盖） */
  var pendingOpenText = null;

  window.__rmpOpenFile = function(text, err){
    if (!text){
      toastMsg('✗ ' + (err || '无法读取该文件'));
      return;
    }
    if (String(text).length > 8 * 1024 * 1024){
      toastMsg('✗ 文件过大（超过 8MB）');
      return;
    }
    /* 必须校验内容：.json 是通用后缀，用户的文件未必是本应用的配置。
       只认带已知字段的 JSON，避免把无关文件当配置解析后把数据写坏。 */
    var obj = null;
    try { obj = JSON.parse(text); } catch (e){}
    if (!obj || typeof obj !== 'object'){
      toastMsg('✗ 不是有效的 JSON，无法识别');
      return;
    }
    var looksSources = obj && (Array.isArray(obj.sources) || Array.isArray(obj.list));
    var looksBackup = obj && (obj.exportAt || obj.appVer || obj.data || obj.backupAt);
    if (!looksSources && !looksBackup){
      toastMsg('✗ 该 JSON 不像是本应用的配置或备份');
      return;
    }
    pendingOpenText = String(text);
    /* 覆盖用户数据不可逆，必须二次确认（用户明确要求弹框）。
       按钮走 opts.buttons（openDlg 的第 3 个参数），不是第 4 个。 */
    openDlg('从文件导入',
      '检测到' + (looksBackup ? '备份文件' : '源配置文件') +
      '，导入会覆盖当前对应的设置。确定继续吗？',
      { dismissible: false, buttons: [
        { t: '取消', side: 'l' },
        { t: '导入', pri: true, side: 'r', fn: function(){
            var t = pendingOpenText;
            pendingOpenText = null;
            if (t) applyExternalImport(t, looksBackup);
          } }
      ]});
  };

  /**
   * 执行外部文件导入。
   *
   * 为什么不用现成的 __rmpFileText 通道：那条路径依赖 fileDlgMode 这个全局状态，
   * 是给「应用内点按钮选文件」设计的；外部 Intent 是异步到达的，改那个状态会和
   * 用户当前操作打架（例如他正打开着备份菜单）。这里直接调用底层导入函数，
   * 并显式传类型，互不干扰。
   */
  function applyExternalImport(text, isBackup){
    try {
      if (isBackup){
        /* 备份恢复：写入 localStorage 后必须重启才生效（同「设置 → 备份」的行为） */
        doImportBackup(text, null);
        toastMsg('✓ 备份已恢复，建议重启应用使配置生效');
      } else {
        /* doImportSources 已改为可接收外部文本并返回结果；
           它内部在 null 消息元素时不再静默，由这里统一提示。 */
        var r = doImportSources(text);
        if (r && r.ok){
          toastMsg('✓ 导入完成：新增 ' + r.added + ' 个，更新 ' + r.updated + ' 个'
                   + (r.msg || ''));
        } else {
          toastMsg('✗ ' + ((r && r.msg) || '导入失败'));
        }
      }
    } catch (e){
      toastMsg('✗ 导入失败：' + (e && e.message ? e.message : '未知错误'));
    }
  }

  /* 原生还在准备（打开 fd / 登记代理）时的占位提示。
     大文件首次打开要一点时间，没有这条用户会以为没反应。 */
  /* Busy 的看门狗：原生侧若因异常没能回调终态，遮罩不能永远挂着。
     每次收到新进度就重置计时；超时后自动收起并提示。 */
  var extBusyTimer = 0;

  window.__rmpOpenVideoBusy = function(msg){
    try {
      ptitleEl.textContent = '本地视频';
      hintEl.textContent = '';
      setLoadingText(msg || '正在打开视频…');
      loadingEl.classList.add('show');
      playerEl.classList.add('show');
      playerEl.classList.remove('hideui');
      if (extBusyTimer) clearTimeout(extBusyTimer);
      /* 复制大文件可能要几分钟，这里只兜「完全没有后续」的情况 */
      extBusyTimer = setTimeout(function(){
        extBusyTimer = 0;
        try { loadingEl.classList.remove('show'); } catch (e) {}
        toastMsg('✗ 处理超时，请重试或换用更小的文件');
      }, 10 * 60 * 1000);
    } catch (e) {}
  };

  /* ===== 外部视频选集状态（b224）=====
     外部打开的视频会复制到应用目录，命名 <序号>_<原名>。
     这些文件构成一个「隐式播放列表」，菜单里的「选集」就是它。 */
  var extVideoList = [];      /* [{seq,name,display,size,copiedAt}] */
  var extVideoCurSeq = 0;     /* 当前正在播放的序号 */

  window.__rmpOpenVideo = function(url, err, listJson, curDisplay){
    if (!url){
      try { loadingEl.classList.remove('show'); } catch (e) {}
      toastMsg('✗ ' + (err || '无法播放该视频'));
      try { if (typeof closePlayer === 'function') closePlayer(); } catch (e) {}
      return;
    }
    /* 记录选集数据，供菜单里的「选集」抽屉渲染 */
    try {
      extVideoList = listJson ? JSON.parse(listJson) : [];
      if (!extVideoList || typeof extVideoList.length !== 'number') extVideoList = [];
    } catch (e){ extVideoList = []; }
    extVideoCurSeq = 0;
    /* 从列表里找出当前播放项：名字匹配 display */
    if (curDisplay){
      for (var i = 0; i < extVideoList.length; i++){
        if (extVideoList[i] && extVideoList[i].display === curDisplay){
          extVideoCurSeq = extVideoList[i].seq;
          break;
        }
      }
    }

    /* 起播路径对齐「本地缓存播放」：本地视频不是影视源，不需要远程线路，
       但右上角「☰ 菜单」必须显示 —— 投屏 / 小窗 / 画面尺寸 / 选集 都在里面。 */
    try {
      ptitleEl.textContent = curDisplay || '本地视频';
      hintEl.textContent = '';
      setLoadingText(LOADING_TXT_LOCAL);
      loadingEl.classList.add('show');
      playerEl.classList.add('show');
      playerEl.classList.remove('hideui');
      plEpEl.classList.add('show');
      /* 外部视频不需要「自动连播」「进度跳转」，隐藏这两项 */
      if (typeof applyMenuMode === 'function') applyMenuMode('ext');
      /* 清掉上一段的状态，避免继承在线源/下载任务的解析结果与进度 */
      curPeakUrl = '';
      dlCurId = '';
      curWorkName = curDisplay || '本地视频';
      curWorkSrc = '本地';
      curSourceIdx = -1;
      curEpisodeIdx = -1;
      curHistKey = '';
      videoEl.removeAttribute('src');
      resetBar();
      showUI();
      clearStallWatch();
      stallCount = 0;
      dlStallReloaded = 0;
      dlStuckPos = 0;
      videoEl.preload = 'auto';
      videoEl.src = url;
      videoEl.load();
      try { videoEl.playbackRate = curRate; } catch (e) {}
      var p = videoEl.play();
      if (p && p.catch) p.catch(function(){});
      if (extBusyTimer){ clearTimeout(extBusyTimer); extBusyTimer = 0; }
      setTimeout(function(){ try { loadingEl.classList.remove('show'); } catch (e) {} }, 300);
    } catch (e){
      /* 必须清遮罩：否则界面上「正在复制视频…」会一直挂着，
         用户以为卡死（b225 修的正是这个）。 */
      try { loadingEl.classList.remove('show'); } catch (e2) {}
      toastMsg('✗ 播放失败：' + (e && e.message ? e.message : '未知错误'));
    }
  };

  /* 供选集抽屉调用：切到指定序号 */
  window.__rmpPlayExtSeq = function(seq){
    if (!seq){ return; }
    try {
      if (!window.RMPExtVideo || typeof window.RMPExtVideo.playSeq !== 'function'){
        toastMsg('✗ 当前环境不支持切换视频');
        return;
      }
      var res = JSON.parse(window.RMPExtVideo.playSeq(seq) || '{}');
      if (!res || res.err || !res.url){
        toastMsg('✗ ' + ((res && res.err) || '无法播放该视频'));
        return;
      }
      /* 复用同一条起播路径，避免切集后菜单/状态不一致 */
      var listJson = '[]';
      try { listJson = window.RMPExtVideo.list(); } catch (e) {}
      window.__rmpOpenVideo(res.url, '', listJson, res.display);
    } catch (e){
      toastMsg('✗ 切换失败：' + (e && e.message ? e.message : '未知错误'));
    }
  };

  window.__rmpExtList = function(){ return extVideoList; };
  window.__rmpExtCurSeq = function(){ return extVideoCurSeq; };

  /* silent=true：启动自动检测。无更新/失败用 Toast 轻提示（不打断当前操作），
     有更新照样弹窗。silent=false：手动点击，走状态条反馈。 */
  function checkAppUpdate(silent){
    silent = !!silent;
    if (!window.AndroidApp || typeof window.AndroidApp.checkUpdate !== 'function'){
      if (!silent) toastMsg('当前环境不支持更新检测');
      return;
    }
    /* 按钮级防抖：原生侧另有 60s 节流，这里防 UI 连点重复弹窗 */
    if (!reqGate('updcheck', 3000)) return;
    if (!silent) toastMsg('正在检查更新…');
    /* 桥已异步化：checkUpdate() 立即返回 "pending" 并在后台线程请求，
       前端轮询 checkUpdateResult()——主线程不再被网络阻塞（卡顿根因已修）。
       轮询上限 20s（原生侧网络超时 15s，留余量），超时按失败处理。 */
    /* 手动点击（silent=false）走 checkUpdateForce()：绕过原生 60s 节流缓存。
       否则刚开机自动检查过、60 秒内再手点会直接拿到旧结果，看起来像「没重新检查」。 */
    try {
      if (!silent && typeof window.AndroidApp.checkUpdateForce === 'function'){
        window.AndroidApp.checkUpdateForce();
      } else {
        window.AndroidApp.checkUpdate();
      }
    } catch (e) { /* 忽略，靠轮询超时兜底 */ }
    var startedAt = Date.now();
    (function poll(){
      if (Date.now() - startedAt > 20000){
        finishCheck(null, silent);
        return;
      }
      var raw = '';
      try { raw = window.AndroidApp.checkUpdateResult(); } catch (e0) { raw = ''; }
      if (raw === 'pending'){
        setTimeout(poll, 400);
        return;
      }
      finishCheck(raw, silent);
    })();

    /* 结果处理：raw 为 null 表示轮询超时 */
    function finishCheck(raw, silent){
      var res = null;
      try { res = JSON.parse(raw); } catch (e) { res = null; }
      if (!res || !res.ok){
        var m = (res && res.msg) ? res.msg : '检查失败，请稍后再试';
        toastMsg('检查更新失败：' + m);
        return;
      }
      var remote = String(res.version || '');
      /* compareVersion: 1=远程更新 0=相同 -1=本地更新 -2=解析失败 */
      var cmp = 0;
      try { cmp = parseInt(window.AndroidApp.compareVersion(remote, APP_VER), 10); }
      catch (e2) { cmp = -2; }
      if (cmp === 0){
        toastMsg('当前已是最新版本 ' + APP_VER);
        return;
      }
      if (cmp === -1){
        var m2 = '本地版本（' + APP_VER + '）比线上（' + remote + '）新';
        toastMsg(m2);
        return;
      }
      if (cmp === -2){
        var m3 = '版本号解析失败，跳过本次检查';
        toastMsg(m3);
        return;
      }
      /* 有新版本：弹窗展示更新日志 */
      var notes = String(res.notes || '').trim();
      if (!notes) notes = '（暂无更新说明）';
      /* b216：release 正文是 Markdown，改用 mdToHtml 渲染（原来按行转义 + <br>，
         列表、标题、粗体全变成裸露的符号）。mdToHtml 内部先整体转义再加标签，防 XSS。 */
      var apkUrl = String(res.apkUrl || '');
      var isApk = /\.apk(\?|$)/i.test(apkUrl);
      /* prerelease 兜底命中（仓库只有测试包时）要在弹窗里标注，避免用户误当正式版 */
      var preTag = res.prerelease ? '<span class="tag warn">预发布版</span>' : '';
      var hasBridge = !!(window.AndroidApp && typeof window.AndroidApp.openUrl === 'function');
      var canInApp = !!(window.AndroidApp && typeof window.AndroidApp.downloadUpdate === 'function');
      var html =
        '<div class="upd-ver">最新版本 <b>' + esc(remote) + '</b>' + preTag +
        '（当前 ' + esc(APP_VER) + '）</div>' +
        '<div class="upd-notes">' + mdToHtml(notes) + '</div>' +
        /* 下载方式：内置下载为主，浏览器兜底。两者都放出来是因为
           部分机型/网络环境下 DownloadManager 会被系统限制，而浏览器总能开。 */
        (isApk ? '<div class="upd-pick" id="updPick">' +
          '<div class="upd-pick-t">下载方式</div>' +
          '<button type="button" class="upd-opt on" data-way="inapp"' +
            (canInApp ? '' : ' disabled') + '>' +
            '<span class="upd-opt-t">内置下载</span>' +
            '<span class="upd-opt-d">' + (canInApp ? '应用内下载并安装' : '当前环境不支持') + '</span>' +
          '</button>' +
          '<button type="button" class="upd-opt" data-way="browser"' +
            (hasBridge ? '' : ' disabled') + '>' +
            '<span class="upd-opt-t">浏览器下载</span>' +
            '<span class="upd-opt-d">跳转浏览器下载后手动安装</span>' +
          '</button>' +
        '</div>' : '') +
        '<div class="upd-prog" id="updProg" style="display:none">' +
          '<div class="upd-prog-bar"><i id="updProgFill"></i></div>' +
          '<div class="upd-prog-txt" id="updProgTxt">准备中…</div>' +
        '</div>';
      /* dismissible:false —— 点遮罩不关闭，避免误触丢更新提示（✕ 仍可关） */
      openDlg(silent ? '发现新版本（自动检查）' : '发现新版本', html, {
        dismissible: false,
        buttons: [
          { t: '稍后', side: 'l', fn: function(){} },
          { t: isApk ? '下载更新' : '前往查看', pri: true, side: 'r', fn: function(){
              if (!apkUrl) return;
              var way = 'inapp';
              var pickEl = document.getElementById('updPick');
              if (pickEl){
                var onEl = pickEl.querySelector('.upd-opt.on');
                if (onEl) way = onEl.getAttribute('data-way');
              }
              if (way === 'browser' || !canInApp){
                if (hasBridge) window.AndroidApp.openUrl(apkUrl);
                return;
              }
              /* 内置下载：弹窗会被 dlgSetButtons 立刻关闭，所以进度不能画在弹窗里，
                 改为关闭后显示独立的进度浮层（updBar）。这是 b219 修的「点了没反应」。 */
              updBarDismissed = false;   /* 新一次下载：重新允许显示 */
              showUpdateBar('准备下载…', 0);
              /* b221：把目标版本号一起传下去 —— 下载的文件按版本命名，
                 这样「本地已有安装包」的判断能精确到版本，不会误用旧版。 */
              try {
                window.AndroidApp.downloadUpdate(
                  apkUrl, String(res.sha256 || ''), String(res.version || ''));
              }
              catch (e){
                hideUpdateBar();
                toastMsg('下载启动失败：' + e.message);
              }
            } }
        ]
      });
      /* 下载方式切换（单选） */
      var pickBox = document.getElementById('updPick');
      if (pickBox){
        pickBox.addEventListener('click', function(ev){
          var el = ev.target;
          while (el && el !== pickBox && !(el.getAttribute && el.getAttribute('data-way'))) el = el.parentNode;
          if (!el || el === pickBox || el.disabled) return;
          var opts = pickBox.querySelectorAll('.upd-opt');
          for (var i = 0; i < opts.length; i++) opts[i].classList.remove('on');
          el.classList.add('on');
        });
      }
      setStatus('');
    }
  }

  var detailFromTab = null;
  __store.def('detailFromTab', 'ui', detailFromTab, function(){ return detailFromTab; }, function(v){ detailFromTab = v; });
  var detailFromMineNav = null;   /* 从「我的」二级视图（历史/收藏）进入时记录，返回仍在原列表 */
  __store.def('detailFromMineNav', 'ui', detailFromMineNav, function(){ return detailFromMineNav; }, function(v){ detailFromMineNav = v; });
  /* b177：调用方显式声明的「详情来源标签」。
     用于 resumeItem 这种「先切首页、再开详情」的路径：
     openMovieDetail 里直接读 curTab 会得到 'home'，把来源弄丢。
     一次性使用，openMovieDetail 入口处立即清空（包括早退路径）。 */
  var openDetailFrom = null;
  __store.def('openDetailFrom', 'ui', openDetailFrom, function(){ return openDetailFrom; }, function(v){ openDetailFrom = v; });
  var catScrollY = 0;        /* 进详情前分类页的滚动位置，返回时恢复 */
  /* 「搜索」栏目快照：切到片库分类再切回「搜索」时复原上一次结果，
     四个片库分类的缓存与页码完全独立、互不影响。 */
  var searchCache = { kw: '', items: [], page: 1, pageCount: 0, total: 0, multi: false };
  __store.def('searchCache', 'movie', searchCache, function(){ return searchCache; }, function(v){ searchCache = v; });
  /* 首页影视列表状态快照（b44）：分类页（独立页面）与首页复用同一套全局影视状态
     （movieItems/movieMode/movieCat/moviePage...）。进分类页前先快照首页状态，离开分类页时恢复，
     避免「首页搜索列表进详情 → 切到分类页点分类 → 回首页点返回」后，
     列表被分类页的片库数据覆盖。 */
  var homeMovieState = null;
  __store.def('homeMovieState', 'ui', homeMovieState, function(){ return homeMovieState; }, function(v){ homeMovieState = v; });
  /* b49：首页内容「清空」的时机修正 —— 只有「从分类页点进详情 → 在详情页点返回」才会清空首页。
     进入分类页本身、以及从分类页直接返回首页都【不】清空（直接返回时恢复进入分类页前的首页内容）。
     这里只记录「清空」的意图，真正清空放到离开分类页的那一刻执行：clearHomeMovieState() 会自增
     libReqSeq 作废在途请求，若在分类页可见时执行，会把分类页自己正在跑的加载请求一起作废，
     分类页就会卡在「正在加载…」。 */
  var homeClearPending = false;

  function snapshotHomeMovieState(){
    homeMovieState = {
      items: (movieItems || []).slice(),
      mode: movieMode, cat: movieCat,
      page: moviePage, pageCount: moviePageCount, total: movieTotal,
      kw: movieKw, libTab: libTab
    };
  }

  function restoreHomeMovieState(){
    if (!homeMovieState) return;
    var st = homeMovieState;
    __store.set('homeMovieState', null);
    movieMode = st.mode;
    movieCat = st.cat;
    __store.set('movieItems', st.items.slice());
    moviePage = st.page;
    moviePageCount = st.pageCount;
    movieTotal = st.total;
    movieKw = st.kw;
    libTab = st.libTab;
    __store.set('movieContainer', mainEl);
    setPagedPool(movieItems, 'movie', true);
  }

  /* b177：清空首页顶部状态条（提示文案）。
     为什么要单独一个函数：setStatus('') 在非首页时会被 homeStatusAllowed() 直接打回
     （见 setStatus 的分流），而 setStatus('……详情……')/setStatus('《片名》· N 条线路')
     这类非错误提示又只在首页才能写入 statusEl。
     一旦用户切走又切回首页，旧文案就会原样冒出来。
     这里直接操作元素，不受标签页门槛限制（清空是幂等操作，重复调用无害）。 */
  function clearHomeStatus(){
    if (!statusEl) return;
    statusEl.textContent = '';
    statusEl.className = 'status';
  }

  /* b319：清「首页命名空间」的片库缓存（libState 多页快照 + libCache 单页响应）。
     判据：键里有没有 '|' —— libKey(ns, cat) 只在 ns 非空时才拼 '|'，
     所以没有 '|' 的一定是首页（ns=''）的键，含 '|' 的属于某个源的分类页。
     分类页的缓存不动：那是「分类页 → 详情 → 返回 → 切 tab → 回来」不重发请求的前提。 */
  function clearHomeLibCache(){
    var ks = Object.keys(libState);
    for (var i = 0; i < ks.length; i++){
      if (ks[i].indexOf('|') < 0) delete libState[ks[i]];
    }
    var cs = Object.keys(libCache);
    for (var j = 0; j < cs.length; j++){
      if (cs[j].indexOf('|') < 0) delete libCache[cs[j]];
    }
  }

  /* b47：离开分类页回到首页时「清空」首页影视内容，不再恢复上面的 b44 快照 ——
     用户要求：从分类页返回首页后不残留上次的列表与搜索结果，回到干净初始态。
     一并清掉：影视列表/分页状态、搜索关键词与搜索结果缓存、首页片库缓存、搜索输入框。
     b319：片库缓存改成只清首页命名空间，分类页的缓存要留着（见 clearHomeLibCache）。 */
  function clearHomeMovieState(){
    __store.set('homeMovieState', null);
    libReqSeq++;              /* 作废在途的片库/搜索请求，避免迟到响应把列表又填回来 */
    movieLoading = false;
    /* b319：只清「首页命名空间」的条目，不再整个替换成 {}。
       为什么：libState / libCache 的键是 libKey(ns, cat) 生成的，
         首页片库  ns=''      → 键形如 "20"、"20:1"（没有 '|'）
         分类页片库 ns=源 id  → 键形如 "src1|20"、"src1|20:1"
       原来两行 `= {}` 是整对象替换，把分类页的多页缓存也一并清了。
       于是「分类页 → 点开一部剧（详情）→ 返回 → 切到别的 tab → 回到分类页」
       这条路径必然重发请求（用户实测确认）：详情返回时这里被置了
       homeClearPending，离开分类页那一刻就执行本函数。
       本函数的职责是「把首页恢复成干净初始态」，不该波及分类页的缓存，
       所以改成按命名空间删除 —— 只删不含 '|' 的键。 */
    clearHomeLibCache();
    __store.set('searchCache', { kw: '', items: [], page: 1, pageCount: 0, total: 0, multi: false });
    __store.set('movieItems', []); movieKw = ''; movieMode = 'search'; movieMultiMode = false;
    movieCat = ''; moviePage = 1; moviePageCount = 0; movieTotal = 0;
    __store.set('movieContainer', mainEl);
    setPagedPool([], 'movie', true);
    libTab = 'search';
    setLibTabActive('search');
    var inp = document.getElementById('kw');
    if (inp) inp.value = '';
    /* b50：首页「提示内容」也要一起清空。此前只清了列表与空态，顶部状态条会残留
       「正在搜索「xxx」…／共 N 部 · 第 x/y 页」等上一次的提示文案。
       这里直接操作元素（不受 setStatus() 的标签页门槛限制，清空是幂等的）。 */
    clearHomeStatus();
    if (noSrcConfigured()) renderEmpty('还没有配置搜索源<br>先去源管理添加配置', '📭');
    else renderEmpty('还没有搜索结果<br>输入影视名后点「搜索」', '🎞️');
  }
  /* 片库栏当前停留的栏目：'search' 或分类 ID，切回影视 tab 时据此复原 */
  var libTab = 'search'; // 默认停留在搜索栏目（不再有分类按钮栏）

  function saveSearchCache(){
    searchCache.kw = movieKw;
    searchCache.items = movieItems.slice();
    searchCache.page = moviePage;
    searchCache.pageCount = moviePageCount;
    searchCache.total = movieTotal;
    searchCache.multi = !!movieMultiMode;   /* 恢复时要还原多源角标与来源 */
  }

  /* ===== 更新包下载进度浮层（b219）=====
     背景：点「下载更新」时 dlgSetButtons 会先 closeDlg 再执行 fn，
     所以进度条画在弹窗里是永远看不到的 —— 用户会觉得「点了没反应」。
     这里改成页面底部固定的进度条浮层，独立于弹窗存在。
     另外通知栏不一定有权限（Android 13+ POST_NOTIFICATIONS 需用户手动开），
     所以界面内必须有反馈，不能只靠通知。 */
  function ensureUpdateBar(){
    var el = document.getElementById('updBar');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'updBar';
    el.className = 'upd-bar';
    el.innerHTML =
      '<div class="upd-bar-head">' +
        '<span class="upd-bar-title" id="updBarTitle">正在下载更新</span>' +
        '<button type="button" class="upd-bar-x" id="updBarX">' + icon('close') + '</button>' +
      '</div>' +
      '<div class="upd-bar-track"><i id="updBarFill"></i></div>' +
      '<div class="upd-bar-txt" id="updBarTxt"></div>';
    document.body.appendChild(el);
    var x = document.getElementById('updBarX');
    if (x) x.addEventListener('click', function(){
      /* 手动收起：仅隐藏界面，不中断下载。置 dismissed 让后续进度不再顶出浮层。 */
      updBarDismissed = true;
      el.classList.remove('show');
      toastMsg('下载在后台继续，可在通知栏查看进度');
    });
    return el;
  }

  /* 用户点了 ✕ 之后置 true：后续进度回调不再把浮层顶出来。
     这是 b220 修的「关掉后一直反复弹出」——之前 hideUpdateBar 只是去掉 .show，
     而下一次 onProgress 又会 add('show')，视觉上就是关了又弹、怎么也关不掉。 */
  var updBarDismissed = false;

  function showUpdateBar(msg, pct){
    var el = ensureUpdateBar();
    /* 用户主动收起后，只在「出错」这类需要他知晓的终态才重新显示 */
    if (updBarDismissed) return;
    el.classList.add('show');
    var fill = document.getElementById('updBarFill');
    var txt = document.getElementById('updBarTxt');
    if (fill) fill.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
    if (txt){ txt.textContent = msg || ''; txt.className = 'upd-bar-txt'; }
  }

  /**
   * 返回键是否需要被更新浮层拦下（b229）。
   *
   * <p>只在「下载/校验/安装器已拉起」这些进行中状态返回 true；
   * 用户手动点 ✕ 收起后（dismissed）不再拦，否则会变成「退不出去」的死局。
   */
  function updBarBlockingBack(){
    if (updBarDismissed) return false;
    var el = document.getElementById('updBar');
    if (!el) return false;
    if (!el.classList.contains('show')) return false;
    /* 出错状态不再拦：用户需要正常退出去处理问题 */
    var txt = document.getElementById('updBarTxt');
    if (txt && String(txt.className || '').indexOf('err') >= 0) return false;
    return true;
  }

  function hideUpdateBar(delay){
    var el = document.getElementById('updBar');
    if (!el) return;
    if (delay){
      setTimeout(function(){ el.classList.remove('show'); }, delay);
      return;
    }
    el.classList.remove('show');
  }

  /* 原生进度回调 */
  window.__rmpUpdateProgress = function(pct, msg){
    showUpdateBar(msg, pct < 0 ? 0 : pct);
  };

  /* 终态：error / need_permission / installing */
  window.__rmpUpdateState = function(state, pct, msg){
    /* 终态（尤其 error）必须让用户看到，覆盖「已手动收起」的状态 */
    if (state === 'error' || state === 'need_permission') updBarDismissed = false;
    showUpdateBar(msg, pct || 0);
    var txt = document.getElementById('updBarTxt');
    if (txt && state === 'error') txt.className = 'upd-bar-txt err';
    if (state === 'error'){
      toastMsg(msg || '下载失败');
      /* 出错时保留 4 秒让用户看清原因，再自动收起 */
      hideUpdateBar(4000);
    } else if (state === 'installing'){
      hideUpdateBar(1500);
    } else if (state === 'need_permission'){
      /* 需要授权：不自动收起，用户处理完权限回来还能看到 */
      toastMsg(msg || '需要授予安装权限');
    }
  };
  /* ===== 影视片库（未搜索时的默认内容） =====
     movieMode 区分「搜索结果」与「分类片库」，两者共用 movieItems 与 renderMovieGrid；
     libCache 按 cat:page 缓存已取回的页，切回同一分类直接复用，避免重复打站触发风控。 */
  var movieMode = 'search';   /* 'search' | 'lib' */
  var movieCat = '20';
  var libtabsEl = null; // 已移除：影视模式不再显示分类按钮栏
  var movieContainer = null; // 当前影视渲染容器：mainEl(首页) 或 catGrid(分类页)
  __store.def('movieContainer', 'movie', movieContainer, function(){ return movieContainer; }, function(v){ movieContainer = v; });
  var libCache = {};
  __store.def('libCache', 'movie', libCache, function(){ return libCache; }, function(v){ libCache = v; });
  /* 片库多页状态：每个分类保存「已加载的全部条目 + 当前页码/总页数/总数」，
     切回该分类时直接恢复，不再退回第一页重新请求。 */
  var libState = {};
  __store.def('libState', 'movie', libState, function(){ return libState; }, function(v){ libState = v; });
  /* 片库/影视请求令牌：每次切换栏目或发起加载自增；
     回调里 seq 不匹配即视为过期响应丢弃，防止快速连点后旧栏目结果覆盖新栏目。 */
  var libReqSeq = 0;
  /* b109：渲染目标令牌。movieContainer 是全局可变变量，而片库/搜索的 fetch 回调
     是在「响应到达时」才读取它 —— 用户在请求在途时切 tab，goTab 会把 movieContainer
     改指 mainEl，导致分类页的迟到响应渲染进首页（用户报告的串页 bug）。
     这里在「发起请求时」把目标容器钉死进闭包，回调里比对当前目标是否仍一致，
     不一致就整包丢弃（不渲染、不写缓存、不重置 loading）。 */
  var pgTargetSeq = 0;
  function pgTargetNow(){ return movieContainer || mainEl; }
  function pgTargetMark(){ pgTargetSeq++; return { seq: pgTargetSeq, el: pgTargetNow() }; }
  function pgTargetValid(tk){
    if (!tk) return true;
    return tk.seq === pgTargetSeq && tk.el === pgTargetNow();
  }
  var LIB_NAMES = { '20': '电影', '21': '剧集', '22': '动漫', '23': '综艺' };
  /* 分类显示名：内置位(20-23) → 自定义分类名（非纯数字键）→ 源站分类ID
     这样「国产动漫=3」既能显示中文栏目名，又把 3 作为源站分类ID发给源站 */
  function catDisplayName(cid){
    if (cid == null || cid === '') return '';
    if (cid === 'search') return '搜索';
    var k = String(cid);
    if (LIB_NAMES[k]) return LIB_NAMES[k];
    if (!/^\d+$/.test(k)) return k;                  /* 自定义栏目名（中文/英文） */
    var s = (typeof curSource === 'function') ? curSource() : null;
    var v = (s && s.cats && s.cats[k]) ? String(s.cats[k]) : '';
    return v || k;                                   /* 纯数字键：回落源站分类ID（旧行为） */
  }

  /* ===== 底部标签栏状态（b30：左侧抽屉已结构性移除） ===== */
  var TAB_PAGES = { home: 'pageHome', cat: 'pageCat', src: 'pageSrc', live: 'pageLive', mine: 'pageMine' };
  var curTab = 'home';
  var tabbarEl = document.getElementById('tabbar');
  var drawerAvatarEl = document.getElementById('drawerAvatar');
  var drawerNameEl = document.getElementById('drawerName');
  var drawerSubEl = document.getElementById('drawerSub');
  var mineBodyEl = document.getElementById('mineBody');
  var mineMenuEl = document.getElementById('mineMenu');
  var mineSetEl = document.getElementById('mineSet');
  var srcBodyEl = document.getElementById('srcBody');
  var srcHeadEl = document.getElementById('srcHead');
  var pageSrcEl = document.getElementById('pageSrc');
  var liveBodyEl = document.getElementById('liveBody');
  var liveHeadEl = document.getElementById('liveHead');
  var dnavHistoryEl = document.getElementById('dnavHistory');
  var dnavFavEl = document.getElementById('dnavFav');
  var dnavSettingEl = document.getElementById('dnavSetting');
  var dnavLogEl = document.getElementById('dnavLog');
  var dnavLogNEl = document.getElementById('dnavLogN');
  var dnavDlEl = document.getElementById('dnavDl');
  var dnavDlNEl = document.getElementById('dnavDlN');
  var mineNav = 'home';   /* 我的页：home=一级菜单，其余为二级视图 */
  var userProfile = { name: '未登录用户', avatar: '' };
  __store.def('userProfile', 'debug', userProfile, function(){ return userProfile; }, function(v){ userProfile = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var HISTORY_KEY = 'sp_history_v1';
  var FAV_KEY = 'sp_fav_v1';
  var PROFILE_KEY = 'sp_profile_v1';

  /* ===== 统一渲染入口（阶段2.5） =====

     背景：全项目有 100 处 `el.innerHTML = ...`，其中仅 14 处检查了元素非空。
     元素为 null 时直接抛 TypeError，而这个异常会冒泡到调用方的 try/catch
     或直接中断当前事件处理 —— 表现为「点了没反应」，日志里什么都看不到。

     本入口只做三件事，不改任何渲染内容：
       1. 元素为空时静默跳过并记一笔调试日志（不再抛异常）；
       2. 传 null/undefined 当作空串处理（等价于原来的 `html || ''`）；
       3. 可选打点，便于排查「这块区域为什么是空的」。

     刻意不做的事：
       - 不做 HTML 转义。调用方拼的多数是内部生成的类名/固定结构，
         统一转义会破坏现有输出（且 esc 是 12-mine.js 才定义的）。
       - 不做差异比对/虚拟 DOM。渲染点大多是整块替换，比对成本高于收益。
       - 不接管「哪个容器该渲染什么」。那是 pgTargetMark 令牌的职责。 */
  var __renderLog = [];
  var __renderLogMax = 120;

  /* b307：详情页骨架开关。
     影视详情 / 排行详情的剧集列表要「自身独立滚动，详情页不跟着滚」，
     这需要 #main 在详情态变成不滚动的 flex 容器（见 css/pages.css 的
     main.detail-open）。不用 :has() 是因为 minSdk 26 的旧 WebView
     可能不支持（Chrome 105+ 才有），项目里已有同样取舍的先例。
     所有「渲染详情页」的地方调 true，「渲染列表页」的地方调 false。 */
  function setDetailMode(on){
    var el = document.getElementById('main');
    if (!el) return;
    if (on) el.classList.add('detail-open');
    else el.classList.remove('detail-open');
  }

  function setHtml(el, html, tag){
    if (!el){
      /* 记录但不抛错：多数场景下容器暂时不存在是正常的（页面还没渲染出来） */
      __renderLog.push({ tag: tag || '?', ok: false, at: Date.now() });
      if (__renderLog.length > __renderLogMax) __renderLog.shift();
      return false;
    }
    var s = (html == null) ? '' : String(html);
    try {
      el.innerHTML = s;
    } catch (e) {
      __renderLog.push({ tag: tag || '?', ok: false, err: String(e && e.message || e), at: Date.now() });
      if (__renderLog.length > __renderLogMax) __renderLog.shift();
      return false;
    }
    __renderLog.push({ tag: tag || '?', ok: true, len: s.length, at: Date.now() });
    if (__renderLog.length > __renderLogMax) __renderLog.shift();
    return true;
  }

  /**
   * 判断元素是否仍挂在文档中（b195）。
   * 用途：异步回调渲染前守卫。页面被重建后旧容器会脱离文档，
   * 此时往它里面写 HTML 不会有任何可见效果，还会让新容器保持空白
   * （快速双击底部 tab 导致分类页空白就是这个原因）。
   */
  function isAliveEl(el){
    if (!el) return false;
    if (typeof el.isConnected === 'boolean') return el.isConnected;
    /* 老引擎回退：沿 parentNode 走到顶，看是否连到 document */
    var n = el;
    while (n) {
      if (n === document) return true;
      n = n.parentNode;
    }
    return false;
  }

  /** 最近的渲染记录（排查「某块区域为什么空着」时用）。 */
  function renderLog(tag){
    if (!tag) return __renderLog.slice();
    var out = [];
    for (var i = 0; i < __renderLog.length; i++) if (__renderLog[i].tag === tag) out.push(__renderLog[i]);
    return out;
  }

  /* ===== 本地存储读写 =====
     配额问题（b183）：WebView 的 localStorage 配额通常 5MB（部分机型 10MB），
     超限时 setItem 抛 QuotaExceededError。改造前 catch 里什么都不做 ——
     表现为「点了收藏、界面显示成功、重启后没了」，用户会当成 App 丢数据。
     现在：
       1. lsSet 返回 boolean，调用方能判断是否落盘；
       2. 失败写一条 elogAdd（错误日志侧边栏可见，可自查）；
       3. 新增 lsSetCache 供「可重建的缓存键」使用：配额不足时先清自己再试。 */
  function lsGet(key, def){
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return def;
      return JSON.parse(raw);
    } catch (e) { return def; }
  }
  function lsSet(key, val){
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (e) {
      /* elogAdd 定义在 11-sm-backup.js，本文件更早执行；
         运行期调用时它已就绪，但仍要判类型，避免启动极早期写入时抛错。 */
      /* 先记日志供排查 */
      try {
        if (typeof elogAdd === 'function'){
          elogAdd('store', 'localStorage 写入失败（配额可能已满）',
            String(key) + ' | ' + ((e && e.name) || '') + ' | ' + ((e && e.message) || ''));
        }
      } catch (e2) {}
      /* b292：写入失败必须让用户知道。
         之前只写日志，而日志默认不展示 —— 用户看到的是「打开 App 发现收藏没了」，
         完全无法归因。这里做两件事：
           ① 首次失败弹一次 Toast 提示（用 _lsWarned 去重，避免连续写入刷屏）；
           ② 尝试清掉自身占用最大的缓存腾出空间后重试一次（缓存可重建，救真数据）。 */
      /* 自愈：清掉可重建的缓存后再试一次。成功就不打扰用户。 */
      try {
        if (!window.__lsSelfHealV1){
          window.__lsSelfHealV1 = true;
          var n = lsFreeSpace(1);
          if (n > 0){
            try {
              localStorage.setItem(key, JSON.stringify(val));
              window.__lsSelfHealV1 = false;
              return true;     /* 自愈成功，静默返回 */
            } catch (e4) {}
          }
          window.__lsSelfHealV1 = false;
        }
      } catch (e5) {}
      try {
        if (!window.__lsWarnedV1){
          window.__lsWarnedV1 = true;
          if (typeof toastMsg === 'function'){
            toastMsg('本机存储空间不足，部分数据可能未保存');
          }
          setTimeout(function(){ window.__lsWarnedV1 = false; }, 30000);
        }
      } catch (e3) {}
      return false;
    }
  }
  /* 可重建的缓存键：空间不足时可安全丢弃，下次用到会重新拉取。
     b292 新增，用于 lsSet 失败后的自愈重试。
     判定标准：内容能由网络/其他数据重新生成，丢了对用户无感知。 */
  var LS_DROPPABLE = [
    'pl_cat_cache_v1',    /* 分类列表缓存 */
    'sp_live_ch_v1',      /* 订阅频道缓存（一个源几千条，最占空间） */
    'live_chk_result_v1', /* 直播检测结果 */
    'pl_jump_list_v1',    /* 跳转记录旧格式（已废弃） */
    'pl_jump_list_v2'     /* 跳转记录旧格式（已迁移到 v3） */
  ];

  /* 空间不足时腾地方：按占用从大到小丢弃可重建缓存。
     返回释放成功的键数。 */
  function lsFreeSpace(needBytes){
    var freed = 0;
    try {
      var cands = [];
      for (var i = 0; i < LS_DROPPABLE.length; i++){
        var k = LS_DROPPABLE[i];
        var v = null;
        try { v = localStorage.getItem(k); } catch (e) { continue; }
        if (v !== null) cands.push({ k: k, n: v.length * 2 });
      }
      cands.sort(function(a, b){ return b.n - a.n; });
      for (var j = 0; j < cands.length; j++){
        try { localStorage.removeItem(cands[j].k); freed++; } catch (e) {}
        if (needBytes && freed > 0) break;   /* 先丢一个最大的再试，不够会再来 */
      }
    } catch (e) {}
    return freed;
  }

  /* 缓存类键专用：写失败说明配额不足，先删掉自己这份旧缓存再试一次。
     缓存丢了不影响功能（下次重新拉），但能救回真正要写的新数据。 */
  function lsSetCache(key, val){
    if (lsSet(key, val)) return true;
    try { localStorage.removeItem(key); } catch (e) {}
    return lsSet(key, val);
  }
  /* 存储用量体检：只统计不清理。
     返回 { total, detail:[{key,bytes}] }，detail 按占用降序。
     UTF-16 下字符数×2 近似字节数，比真实占用略高，用于判断量级足够。 */
  function lsUsage(){
    var total = 0, detail = [];
    try {
      for (var i = 0; i < localStorage.length; i++){
        var k = localStorage.key(i);
        if (!k) continue;
        var v = localStorage.getItem(k) || '';
        var bytes = (k.length + v.length) * 2;
        total += bytes;
        detail.push({ key: k, bytes: bytes });
      }
    } catch (e) {
      return { total: 0, detail: [] };
    }
    detail.sort(function(a, b){ return b.bytes - a.bytes; });
    return { total: total, detail: detail };
  }
  function fmtBytes(n){
    n = n || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(2) + ' MB';
  }


  /* ===== 极简 Markdown 渲染（b216）=====
     只覆盖 GitHub Release 说明里真正会出现的语法：
     标题 / 粗体 / 斜体 / 行内代码 / 代码块 / 无序列表 / 有序列表 / 链接 / 分隔线 / 换行。
     为什么不引第三方库：单文件应用无构建期打包，引一个几十 KB 的库只为渲染更新日志不划算；
     而且这里只处理「可信来源（自己仓库的 release）」的文本，仍需先转义再渲染，
     避免 release 正文里写了 <script> 被当成标签执行。

     设计取舍：先整体 HTML 转义，再用正则加回标签。
     这样“先杀标签再加标签”，比“先解析再转义”安全得多 —— 后者一旦漏转义就是 XSS。 */
  function mdInline(t){
    /* 行内代码优先：内容不再做其它解析 */
    t = t.replace(/`([^`]+)`/g, function(_, c){ return '<code>' + c + '</code>'; });
    /* 粗体必须先于斜体，否则 **x** 会被 * 先吃掉一半 */
    t = t.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    t = t.replace(/(^|[^*])\*([^*]+)\*/g, '$1<i>$2</i>');
    /* 链接：[文字](url) —— 只允许 http/https，挡掉 javascript: */
    t = t.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      function(_, txt, url){
        return '<a href="' + url + '" target="_blank" rel="noopener">' + txt + '</a>';
      });
    return t;
  }

  function mdToHtml(md){
    if (!md) return '';
    /* 1) 整体转义：此后文本里不可能再出现未转义的 < > */
    var s = String(md).replace(/&/g, '&amp;').replace(/</g, '&lt;')
                      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    var src = s.split(/\r?\n/);
    var out = [], listType = null, inCode = false, codeBuf = [];

    function closeList(){
      if (listType){ out.push('</' + listType + '>'); listType = null; }
    }

    for (var i = 0; i < src.length; i++){
      var line = src[i];

      /* 代码块围栏：``` 或 ~~~ */
      if (/^\s*(```|~~~)/.test(line)){
        if (inCode){
          out.push('<pre><code>' + codeBuf.join('\n') + '</code></pre>');
          codeBuf = []; inCode = false;
        } else {
          closeList(); inCode = true;
        }
        continue;
      }
      if (inCode){ codeBuf.push(line); continue; }

      /* 空行：结束列表 */
      if (!line.trim()){ closeList(); continue; }

      /* 分隔线 */
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)){ closeList(); out.push('<hr>'); continue; }

      /* 标题 # ~ ###### */
      var h = /^\s*(#{1,6})\s+(.*)$/.exec(line);
      if (h){
        closeList();
        var lv = Math.min(h[1].length, 6);
        out.push('<h' + lv + '>' + mdInline(h[2]) + '</h' + lv + '>');
        continue;
      }

      /* 无序列表 */
      var ul = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (ul){
        if (listType !== 'ul'){ closeList(); out.push('<ul>'); listType = 'ul'; }
        out.push('<li>' + mdInline(ul[1]) + '</li>');
        continue;
      }
      /* 有序列表 */
      var ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
      if (ol){
        if (listType !== 'ol'){ closeList(); out.push('<ol>'); listType = 'ol'; }
        out.push('<li>' + mdInline(ol[1]) + '</li>');
        continue;
      }

      /* 普通段落 */
      closeList();
      out.push('<div class="md-p">' + mdInline(line) + '</div>');
    }
    if (inCode) out.push('<pre><code>' + codeBuf.join('\n') + '</code></pre>');
    closeList();
    return out.join('');
  }
  /* ===================== 调试模式 =====================
     开启后：点击任意影视卡片不进入详情，而是弹出卡片全部字段 + 关联请求链接，
     便于排查「哪个源、哪个接口、返回了什么」。状态持久化到 localStorage。
     显现逻辑与 Peak 完全一致：设置页「调试模式」行默认隐藏，需在设置页连点「版本」行
     5 次并输入访问密码解锁 Peak 后才一同显现；未解锁 Peak 时即使开关为开也不生效。 */
  var DEBUG_KEY = 'sp_debug_v1';
  var debugMode = !!lsGet(DEBUG_KEY, false);
  __store.def('debugMode', 'debug', debugMode, function(){ return debugMode; }, function(v){ debugMode = v; });
  function setDebugMode(on){ __store.set('debugMode', !!on); lsSet(DEBUG_KEY, debugMode); }

  function dbgUrlRow(label, url){
    return '<div class="dbg-row"><span class="dbg-k">' + esc(label) + '</span>' +
      '<span class="dbg-v dbg-sel">' + esc(url || '') + '</span></div>';
  }
  /* 调试弹窗：双击某一行复制它的值（b251）。
     
     为什么用事件委托挂在容器上而不是给每行绑 listener：
     一次弹窗可能有几十行（卡片字段全量 + 关联链接），逐行 addEventListener
     会产生同样多的闭包与监听器；委托只挂一个，且 innerHTML 重绘后
     不需要重新绑定（这是最容易漏的地方）。
     
     为什么取 .dbg-v 的 textContent 而不是 .dbg-k：
     用户要复制的是「值」（URL、id、标题），不是字段名。 */
  var DBG_COPY_FN = null;

  function dbgCopyValue(rowEl){
    var v = rowEl && rowEl.querySelector('.dbg-v');
    if (!v) return null;
    /* textContent 而非 innerText：innerText 会触发重排（读取布局），
       而且对 display:none 的元素返回空串。这里只需要文本。 */
    var t = v.textContent || '';
    return t;
  }

  /**
   * 复制文本到剪贴板。
   * @param text  要复制的文本
   * @param okMsg 成功提示文案，默认「✓ 已复制」。
   *              双击复制字段用它默认值，复制整段 JSON 传「✓ JSON 已复制」——
   *              两者操作对象不同，提示区分开才不会让人以为复制漏了。
   */
  function dbgCopy(text, okMsg){
    var msg = okMsg || '✓ 已复制';
    var done = function(){
      /* 复用全局 toastMsg：它已经走原生 AppToast（主题色 + 80% 透明） */
      try { toastMsg(msg); } catch (e) {}
    };
    var fallback = function(){
      /* 旧 WebView 没有 async clipboard，退回 textarea + execCommand。
         不用 .dbg-v 自身 select 的原因：它是 span，execCommand('copy')
         需要可编辑/可选中元素，span 上不可靠。 */
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.setAttribute('readonly', '');
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done();
        else { try { toastMsg('✗ 复制失败'); } catch (e) {} }
      } catch (e){
        try { toastMsg('✗ 复制失败'); } catch (e2) {}
      }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){
        /* 页面基址是 https://shortplay.local/（安全上下文），
           clipboard API 可用；但旧 WebView 仍要能跑，所以保留 fallback。 */
        navigator.clipboard.writeText(text).then(done, fallback);
        return;
      }
    } catch (e) { }
    fallback();
  }

  /* 绑定一次即可：委托到 document，覆盖后续所有动态生成的调试弹窗。
     为什么挂 document 而不是弹窗容器：弹窗是 openDlg 动态生成并复用的，
     容器元素可能被替换；挂 document 只需初始化一次，
     用 closest('.dbg-row') 判断是不是调试行，不会误伤其它区域。 */
  function dbgBindCopyOnce(){
    if (DBG_COPY_FN) return;
    DBG_COPY_FN = function(ev){
      var row = ev.target && ev.target.closest ? ev.target.closest('.dbg-row') : null;
      if (!row) return;
      var text = dbgCopyValue(row);
      if (text === null) return;
      if (text === ''){ try { toastMsg('该字段为空'); } catch (e) {} return; }
      dbgCopy(text);
    };
    document.addEventListener('dblclick', DBG_COPY_FN, true);
  }

  /* 调试弹窗通用键值行 */
  function dbgRow(k, v, sel){
    v = (v === null || v === undefined) ? '' : String(v);
    return '<div class="dbg-row"><span class="dbg-k">' + esc(k) + '</span>' +
      '<span class="dbg-v' + (sel ? ' dbg-sel' : '') + '">' + esc(v) + '</span></div>';
  }

  /* 弹出某张卡片的全部信息（调试模式专用）。
     srcId：渲染这张卡片时列表实际使用的源（分类页=分类页自己的源）。
     因此这里展示「卡片所属源」，而不是当前播放源。 */
  function showCardDebug(item, srcId){
    item = item || {};
    var cur = curSource() || {};
    var s = findSource(srcId) || reqSrcOverride || cur || {};
    var h = '';
    /* b251：去掉顶部那段黄色说明条。这里的读者只有开着调试模式的人，
       字段名和值本身已经把「这是什么」说清楚了，多一段解释反而挡在最前面。 */

    h += '<h4>卡片所属源</h4><div class="dbg-kv">';
    h += dbgRow('名称', s.name || '—');
    h += dbgRow('引擎', s.engine || '—');
    h += dbgRow('源 ID', s.id || '—');
    h += dbgRow('类型', (s.kind || '—') + (s.builtin ? ' · 内置' : ' · 自定义'));
    if (srcId) h += dbgRow('是否当前源', (s.id === cur.id) ? '是' : ('否（当前 ' + (cur.name || '—') + '）'));
    h += '</div>';

    var keys = Object.keys(item);
    h += '<h4>卡片字段（共 ' + keys.length + ' 项）</h4><div class="dbg-kv">';
    for (var i = 0; i < keys.length; i++){
      var k = keys[i], v = item[k];
      if (v === null || v === undefined) v = '';
      if (typeof v === 'object') v = JSON.stringify(v);
      h += '<div class="dbg-row"><span class="dbg-k">' + esc(k) + '</span><span class="dbg-v dbg-sel">' + esc(String(v)) + '</span></div>';
    }
    h += '</div>';

    if (item.id){
      h += '<h4>关联请求链接（按卡片所属源）</h4><div class="dbg-kv">';
      h += dbgUrlRow('详情接口', mvUrl('detail', { id: item.id, src: s }));
      if (item.name) h += dbgUrlRow('搜索接口', mvUrl('search', { kw: item.name, pg: 1, src: s }));
      h += '</div>';
    }

    /* 原始 JSON 区块：标题右侧带复制按钮（b252）。
       待复制文本直接留在这个作用域里，由下面的事件回调闭包捕获 ——
       不从 <pre>.textContent 反读：那是 esc() 之后的 HTML 文本，
       今天能还原成合法 JSON，但以后若给 esc 加上额外替换就会失效。
       闭包能活到用户点按钮为止（弹窗每次打开都会重建并重新绑定），
       所以不存在「重绘后拿不到」的问题。 */
    var jsonText = JSON.stringify(item, null, 2);
    h += '<div class="dbg-jsonhead"><h4>原始 JSON</h4>' +
         '<button class="dbg-copybtn" id="dbgCopyJson" type="button">复制</button></div>';
    h += '<pre class="dbg-pre">' + esc(jsonText) + '</pre>';
    openDlg('调试 · 卡片信息', h);
    /* 复制按钮：逐个绑定（只有一个，不必委托）。
       放在 openDlg 之后：按钮此时才在 DOM 里。 */
    var copyBtn = document.getElementById('dbgCopyJson');
    if (copyBtn){
      copyBtn.addEventListener('click', function(){
        dbgCopy(jsonText, '✓ JSON 已复制');
      });
    }
    /* 双击复制：委托只绑一次，重复打开弹窗不会叠加监听器 */
    dbgBindCopyOnce();
  }

  /* 调试：点卡片 → 弹窗（带上该卡片所属源）；普通：点卡片 → 进详情 */
  function onMovieCardClick(item, srcId){
    /* 调试模式与 Peak 同门槛：未解锁 Peak 时既不显示入口、也不生效 */
    if (debugMode && peakRevealed){ showCardDebug(item, srcId); return; }
    /* 多源搜索结果里每张卡来自不同源，必须把该卡的源传下去，
       否则详情会用「当前源」去查一个别的源的 id，必然取不到。 */
    openMovieDetail(item, srcId || (item && item._srcId) || undefined);
  }
  function asArray(a){
    return Object.prototype.toString.call(a) === '[object Array]' ? a : [];
  }
  /* 标题归一化：忽略空白与大小写，用于「不同源同名影片」判定 */
  function normTitle(s){
    return (s == null ? '' : String(s)).replace(/[\s\u3000]+/g, '').toLowerCase();
  }
  /* 同名即视为同一部影片：跨源切换时覆盖旧记录，而不是另加一条 */
  function sameTitle(a, b){
    var x = normTitle(a), y = normTitle(b);
    return !!x && x === y;
  }
  /* 兼容历史遗留数据：同名只保留最新一条（列表本身按时间倒序，故保留先出现的）
     纯内存归一，不单独写盘；后续任何一次写入会把清理结果持久化 */
  function dedupeSameTitle(list){
    var out = [], seen = {};
    for (var i = 0; i < list.length; i++){
      var it = list[i];
      if (!it) continue;
      var k = normTitle(it.title);
      if (k){
        if (seen[k]) continue;
        seen[k] = 1;
      }
      out.push(it);
    }
    return out;
  }
  function getHistory(){ return dedupeSameTitle(asArray(lsGet(HISTORY_KEY, []))); }
  function getFavs(){ return dedupeSameTitle(asArray(lsGet(FAV_KEY, []))); }

  function addHistory(item){
    if (!item || !item.key) return;
    var list = getHistory();
    for (var i = list.length - 1; i >= 0; i--){
      /* 同 key = 同源同片；同名（不同源的同一部影片）= 同一条记录：覆盖，不重复添加 */
      if (list[i].key === item.key || sameTitle(list[i].title, item.title)){
        /* 同一线路同一集重复打开时保留已有进度，避免进度条归零 */
        if (list[i].si === item.si && list[i].ei === item.ei){
          if (item.pos == null && list[i].pos != null){
            item.pos = list[i].pos;
            item.dur = list[i].dur;
          }
        }
        list.splice(i, 1);
      }
    }
    item.time = Date.now();
    list.unshift(item);
    if (list.length > 100) list = list.slice(0, 100);
    lsSet(HISTORY_KEY, list);
  }

  var curHistKey = '';
  var curHistTitle = '';   /* 进度写回时的同名兜底用（跨源覆盖后 key 会变） */
  var lastProgSave = 0;
  var pendingSeek = null;
  __store.def('pendingSeek', 'player', pendingSeek, function(){ return pendingSeek; }, function(v){ pendingSeek = v; });

  /* 恢复上次播放位置：HLS 的 duration 可能为 NaN/Infinity，不能依赖它做前置判断 */
  function applyPendingSeek(){
    if (!pendingSeek) return;
    var ps = pendingSeek;
    if (!ps.ts) ps.ts = Date.now();
    /* 超时兜底：长时间 seek 不成功直接放弃，避免 pendingSeek 卡死续播与进度写盘 */
    if (Date.now() - ps.ts > 15000){ __store.set('pendingSeek', null); return; }
    if (!(ps.pos > 0)){ __store.set('pendingSeek', null); return; }
    var d = videoEl.duration;
    /* duration 已知且已接近片尾时不再跳，避免看完又被拉回 */
    if (isFinite(d) && d > 0 && d <= ps.pos + 1){ __store.set('pendingSeek', null); return; }
    /* 重试上限：seek 始终不生效时放弃，避免反复触发 */
    if ((ps.tries = (ps.tries || 0) + 1) > 8){ __store.set('pendingSeek', null); return; }
    try { videoEl.currentTime = ps.pos; } catch (e) {}
  }

  /* seek 生效后才清空，未生效则留待下次 canplay/durationchange 重试 */
  function confirmPendingSeek(){
    if (pendingSeek && Math.abs(videoEl.currentTime - pendingSeek.pos) < 3){
      __store.set('pendingSeek', null);
    }
  }

  /* 播放进度写回历史（节流 10s；force=true 用于切集/退出时立即落盘）
     直链播放时每 5s 序列化整张历史表写 localStorage 会增加主线程负担，
     在低端机上易与解码线程争抢，故放宽到 10s。 */
  function saveProgress(force){
    /* b71：本地缓存播放没有 histKey（不写历史表，避免本地缓存污染在线历史与远端同步），
       改存独立进度表 dl_prog_v1，键为下载任务 id，退出后再进该集可续播。 */
    if (!curHistKey){
      if (typeof dlCurId !== 'undefined' && dlCurId && typeof dlProgSave === 'function') dlProgSave(force);
      return;
    }
    /* 直播不存进度：没有「上次看到哪」这回事，
       存下来的时间点下次进直播流毫无意义，还会污染历史记录。 */
    if (isLiveMode) return;
    /* seek 尚未生效前不写盘，否则会把续播位置覆盖成 0（force 时仍写）。
       但若 seek 长时间不生效（部分流不支持精确 seek），必须兜底放弃等待，
       否则 pendingSeek 永不清空会让播放进度永远无法写盘。 */
    if (pendingSeek && !force){
      if (!pendingSeek.ts) pendingSeek.ts = Date.now();
      if (Date.now() - pendingSeek.ts < 15000) return;
      __store.set('pendingSeek', null);
    }
    var d = videoEl.duration, p = videoEl.currentTime;
    if (!isFinite(d) || d <= 0 || !isFinite(p) || p < 0) return;
    var now = Date.now();
    if (!force && now - lastProgSave < 10000) return;
    lastProgSave = now;
    var list = getHistory();
    for (var i = 0; i < list.length; i++){
      /* 同名兜底：跨源覆盖会把 key 换成新源的，进度仍应写回这条记录 */
      if (list[i].key === curHistKey || (curHistTitle && sameTitle(list[i].title, curHistTitle))){
        list[i].pos = p;
        list[i].dur = d;
        list[i].time = now;
        lsSet(HISTORY_KEY, list);
        return;
      }
    }
  }

  function isFav(key, title){
    var list = getFavs();
    for (var i = 0; i < list.length; i++){
      if (list[i].key === key) return true;
      if (title != null && sameTitle(list[i].title, title)) return true;
    }
    return false;
  }

  function toggleFav(item){
    if (!item || !item.key) return false;
    var list = getFavs();
    for (var i = 0; i < list.length; i++){
      /* 同 key 或同名（不同源同一部影片）→ 取消收藏，保证同名只留一条 */
      if (list[i].key === item.key || sameTitle(list[i].title, item.title)){
        list.splice(i, 1); lsSet(FAV_KEY, list); return false;
      }
    }
    item.time = Date.now();
    list.unshift(item);
    if (list.length > 200) list = list.slice(0, 200);
    lsSet(FAV_KEY, list);
    return true;
  }

  /* ===== 收藏夹分类（b184）=====
     设计取舍：
     1) 标签存在收藏条目的 `tags` 数组里，不另开一张索引表 ——
        收藏上限 200 条，扫一遍全量取标签足够快，而双份数据必然有不同步风险。
     2) 标签规范化（去空格、限长、去重、单条最多 5 个），
        避免用户建出「电影」「电影 」两个看起来一样的分类。
     3) 老数据没有 tags 字段：一律当「未分类」处理，不做迁移写入 ——
        升级后不碰用户数据，出问题也容易回滚。 */
  var FAV_TAG_MAX = 3;      /* 单条收藏最多几个标签（b190：5 -> 3，用户要求「最多选 3 个」） */
  var FAV_TAG_LEN = 5;      /* 单个标签最大长度（b188：12 -> 5，用户要求「最多 5 个字」） */
  var FAV_TAGS_KEY = 'sp_fav_tags_v1';   /* 标签注册表：显式新建的标签存在这里 */

  /* 规范化标签：去首尾空格、合并内部空白、截断、去掉空串。
     返回处理后的单个标签，非法输入返回 ''。 */
  function normFavTag(t){
    t = String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
    if (!t) return '';
    /* 标签里出现逗号会让「a,b」这种输入歧义，统一换成顿号 */
    t = t.replace(/[,，]/g, '、');
    if (t.length > FAV_TAG_LEN) t = t.substring(0, FAV_TAG_LEN);
    return t;
  }

  /* 规范化一组标签：逐个 norm + 去重（不区分大小写）+ 限数量 */
  function normFavTags(arr){
    var out = [], seen = {};
    arr = asArray(arr);
    for (var i = 0; i < arr.length && out.length < FAV_TAG_MAX; i++){
      var t = normFavTag(arr[i]);
      if (!t) continue;
      var k = t.toLowerCase();
      if (seen[k]) continue;
      seen[k] = 1;
      out.push(t);
    }
    return out;
  }

  /* 读某条收藏的标签。找不到该条目返回 []。 */
  function favTagsOf(key){
    var list = getFavs();
    for (var i = 0; i < list.length; i++){
      if (list[i].key === key) return normFavTags(list[i].tags);
    }
    return [];
  }

  /* 写某条收藏的标签。返回 true 表示找到并写入。
     注意用的是 getFavs() 的去重结果 —— 如果历史数据里存在同名重复条目，
     这里只会改到去重后保留的那一条，其余重复项保持原样（无害，因为渲染也只用去重结果）。 */
  function setFavTags(key, tags){
    var list = asArray(lsGet(FAV_KEY, []));
    var t = normFavTags(tags);
    for (var i = 0; i < list.length; i++){
      if (list[i] && list[i].key === key){
        if (t.length) list[i].tags = t;
        else delete list[i].tags;   /* 空标签就删字段，让数据保持干净 */
        lsSet(FAV_KEY, list);
        return true;
      }
    }
    return false;
  }

  /* ===== 标签注册表（b188）=====
     背景：b184~b187 的「标签」是从收藏条目的 tags 字段反推出来的（allFavTags 遍历收藏统计），
     没有独立的标签表。这在「只为已有收藏归类」时够用，但用户现在要「显式新增标签用于管理」——
     新建的标签如果不同时挂到某条收藏上，就没有任何地方存它，刷新后立刻消失。

     所以引入一张独立注册表 sp_fav_tags_v1: ["科幻","悬疑",...]。
     allFavTags() 的返回 = 注册表 ∪ 收藏里实际用到的标签（取并集）：
       - 注册表让「新建了但还没用」的标签能显示出来、能管理
       - 收藏里用到的标签保证老数据（b187 及以前建的）依然可见，不会因为升级而丢分类
     这样两个来源都不会漏，也不需要做数据迁移。 */
  function getFavTagReg(){
    var v = lsGet(FAV_TAGS_KEY, []);
    if (!(v instanceof Array)) return [];
    var out = [], seen = {};
    for (var i = 0; i < v.length; i++){
      var t = normFavTag(v[i]);
      if (!t) continue;
      var k = t.toLowerCase();
      if (seen[k]) continue;
      seen[k] = 1;
      out.push(t);
    }
    return out;
  }

  /* 往注册表加一个标签。返回 true=新增成功，false=已存在或非法。 */
  function addFavTagReg(tag){
    var t = normFavTag(tag);
    if (!t) return false;
    var list = getFavTagReg();
    for (var i = 0; i < list.length; i++){
      if (list[i].toLowerCase() === t.toLowerCase()) return false;
    }
    list.push(t);
    lsSet(FAV_TAGS_KEY, list);
    return true;
  }

  /* 从注册表删一个标签。只删注册表条目，不碰收藏上的 tags ——
     用户的收藏归类不该因为「管理标签」而被动改掉。删完若该标签已无人使用，
     筛选栏自然就不再显示它（allFavTags 并集里去掉了）。 */
  function removeFavTagReg(tag){
    var t = normFavTag(tag);
    if (!t) return;
    var list = getFavTagReg(), out = [];
    for (var i = 0; i < list.length; i++){
      if (list[i].toLowerCase() !== t.toLowerCase()) out.push(list[i]);
    }
    lsSet(FAV_TAGS_KEY, out);
  }

  /* 全部已用标签 + 每个标签下的条数，按条数降序（同数量按名字）。
     用于收藏页筛选栏与详情页标签选择器的候选列表。
     b188：改为「注册表 ∪ 收藏里实际用到的」，见上面标签注册表的说明。 */
  function allFavTags(){
    var list = getFavs(), cnt = {}, out = [];
    for (var i = 0; i < list.length; i++){
      var ts = normFavTags(list[i].tags);
      for (var j = 0; j < ts.length; j++){
        cnt[ts[j]] = (cnt[ts[j]] || 0) + 1;
      }
    }
    /* 并入注册表里的标签：条数可能是 0（新建了还没用到任何收藏）。
       用 cnt 判重而不是再建 seen 表——已在 cnt 里的直接跳过即可。 */
    var reg = getFavTagReg();
    for (var r = 0; r < reg.length; r++){
      if (!Object.prototype.hasOwnProperty.call(cnt, reg[r])) cnt[reg[r]] = 0;
    }
    for (var k in cnt){
      if (Object.prototype.hasOwnProperty.call(cnt, k)) out.push({ tag: k, n: cnt[k] });
    }
    out.sort(function(a, b){
      if (b.n !== a.n) return b.n - a.n;
      return a.tag < b.tag ? -1 : (a.tag > b.tag ? 1 : 0);
    });
    return out;
  }

  /* 按标签筛选收藏。tag 为 '' 或 '__all' 返回全部；
     '__none' 返回未分类的条目。 */
  function favsByTag(tag){
    var list = getFavs();
    if (!tag || tag === '__all') return list;
    var out = [];
    for (var i = 0; i < list.length; i++){
      var ts = normFavTags(list[i].tags);
      if (tag === '__none'){
        if (!ts.length) out.push(list[i]);
      } else {
        for (var j = 0; j < ts.length; j++){
          if (ts[j] === tag){ out.push(list[i]); break; }
        }
      }
    }
    return out;
  }

  function pad2(x){ return x < 10 ? '0' + x : '' + x; }
  function fmtWhen(ts){
    if (!ts) return '';
    var d = new Date(ts), n = new Date();
    var sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
    if (sameDay) return '今天 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  /* ===== 用户资料 ===== */
  /* 预设头像：内联 SVG（离线可用、零外链），点选即用，无需手输 URL */
  /* b294：icon 一律用 emoji，不再用 'movie'/'play'/'star' 这类单词。
     原因：这些 SVG 是用 <text> 渲染符号的，传英文单词就会把整个单词
     画进头像里（显示成「文字头像」），这正是用户反馈的问题。
     emoji 单个字形在 44px 字号下渲染稳定，且不依赖字体里的图标表。 */
  var AVATAR_PRESETS = [
    /* b295：插画头像。放在第一位——它是外置图片资源，
       与后面 8 个「渐变+emoji」生成的 SVG 视觉差异明显，
       排在最前更容易被看到，也方便用户快速选中。 */
    { id: 'imgCat', img: 'img/avatar-cat.jpg' },
    { id: 'a1', c1: '#7C5CFF', c2: '#22D3EE', icon: '🎬' },
    { id: 'a2', c1: '#FF6B6B', c2: '#FFB86B', icon: '🍿' },
    { id: 'a3', c1: '#22D3EE', c2: '#34D399', icon: '▶️' },
    { id: 'a4', c1: '#F472B6', c2: '#A78BFA', icon: '⭐' },
    { id: 'a5', c1: '#34D399', c2: '#A3E635', icon: '🚀' },
    { id: 'a6', c1: '#60A5FA', c2: '#7C5CFF', icon: '🐱' },
    { id: 'a7', c1: '#FBBF24', c2: '#F97316', icon: '🍩' },
    { id: 'a8', c1: '#94A3B8', c2: '#475569', icon: '🌙' }
  ];
  function avatarSvg(c1, c2, icon){
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/>' +
      '</linearGradient></defs>' +
      '<rect width="96" height="96" rx="48" fill="url(#g)"/>' +
      '<text x="48" y="52" font-size="44" text-anchor="middle" dominant-baseline="middle">' + icon + '</text>' +
      '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  var AVATAR_SRCS = (function(){
    var o = {};
    for (var i = 0; i < AVATAR_PRESETS.length; i++){
      var p = AVATAR_PRESETS[i];
      /* 带 img 字段的是外置图片资源，直接用相对路径；
         其余按渐变+emoji 现场生成 SVG。
         用相对路径而非 data URI：图片是静态文件，交给 WebView 缓存更省内存，
         内联成 base64 会让每次渲染都多一次解码。 */
      o[p.id] = p.img ? p.img : avatarSvg(p.c1, p.c2, p.icon);
    }
    return o;
  })();
  function avatarOptionsHtml(){
    var h = '<button class="avopt' + (userProfile.avatar ? '' : ' on') + '" data-av="" title="默认">' + icon('user') + '</button>';
    for (var i = 0; i < AVATAR_PRESETS.length; i++){
      var p = AVATAR_PRESETS[i];
      var src = AVATAR_SRCS[p.id];
      h += '<button class="avopt' + (userProfile.avatar === src ? ' on' : '') + '" data-av="' + esc(src) + '" title="头像' + (i + 1) + '">' +
        '<img src="' + esc(src) + '" alt="头像' + (i + 1) + '"></button>';
    }
    return h;
  }
  function syncAvatarGrid(){
    var g = document.getElementById('avGrid');
    if (!g) return;
    var bs = g.querySelectorAll('.avopt');
    for (var i = 0; i < bs.length; i++){
      var same = (bs[i].getAttribute('data-av') || '') === (userProfile.avatar || '');
      bs[i].className = 'avopt' + (same ? ' on' : '');
    }
  }
  function loadProfile(){
    var p = lsGet(PROFILE_KEY, null);
    if (p && typeof p === 'object'){
      userProfile.name = p.name || '未登录用户';
      userProfile.avatar = p.avatar || '';
    }
    renderProfile();
  }
  function saveProfile(){
    lsSet(PROFILE_KEY, { name: userProfile.name, avatar: userProfile.avatar });
    renderProfile();
  }
  function renderProfile(){
    /* b293：头部跟随账号状态。
       之前只读本地 sp_profile_v1，与登录态毫无关系 —— 登录后头部还是
       「未登录用户」，退出后也不变，用户看不出账号是否生效。
       优先级：已登录读账号昵称 → 未登录回退本地资料 → 都没有显示占位。
       账号昵称存在 ac_users_v1（加密存储）里，由 acAccountNick() 取。 */
    var accNick = '';
    try {
      if (typeof acAccountNick === 'function') accNick = acAccountNick();
    } catch (e) {}
    var loggedIn = false;
    try {
      loggedIn = (typeof acLoggedIn === 'function') && acLoggedIn();
    } catch (e) {}
    /* b294：头部完全由登录态决定，不再回退本地旧资料（sp_profile_v1）。
       之前的写法是「账号没头像就用 userProfile.avatar」，
       导致两类错误：
         · 退出登录后仍显示上个账号的头像/昵称（userProfile 还是旧值）；
         · 新注册账号继承了上个账号的头像（账号本身没头像，回退到了旧资料）。
       本地资料是引入账号体系之前的遗留机制，登录态下绝不该参与显示。 */
    var shownName = loggedIn
      ? (accNick || '账号用户')
      : '未登录用户';
    drawerNameEl.textContent = shownName;

    var _sub = (loggedIn ? '已登录账号 · ' : '本地模式 · ') +
      '历史 ' + getHistory().length + ' · 收藏 ' + getFavs().length;
    /* 追剧更新提示（b185）：有更新时在副标题前缀上，比单独加一个红点元素改动更小，
       且「我的」页副标题本来就是这个位置的自然延伸。功能默认关闭，无更新时完全无痕迹。 */
    try {
      if (typeof epwatchPendingCount === 'function'){
        var _epn = epwatchPendingCount();
        if (_epn > 0) _sub = '📺 ' + _epn + ' 部有更新 · ' + _sub;
      }
    } catch (e) {}
    drawerSubEl.textContent = _sub;
    /* 头像同上：登录态只认当前账号自己的头像；没设过就是默认图标。
       未登录一律默认图标 —— 不能残留上一次登录的任何视觉痕迹。 */
    var accAv = '';
    try {
      if (typeof acAccountAvatar === 'function') accAv = acAccountAvatar();
    } catch (e) {}
    var shownAvatar = loggedIn ? (accAv || '') : '';
    if (shownAvatar){
      setHtml(drawerAvatarEl, '<img src="' + esc(shownAvatar) + '" alt="avatar" onerror="this.style.display=\'none\'">', '05-debug:290');
    } else {
      drawerAvatarEl.innerHTML = icon('user');
    }
    /* b293：签到按钮文案跟随当日状态（今天签过显示「已签」） */
    try {
      if (typeof acRefreshSigninBtn === 'function') acRefreshSigninBtn();
    } catch (e) {}
  }

  /* ===== 底部标签栏切换 ===== */
  function goTab(name, opts){
    if (!TAB_PAGES[name]) name = 'home';
    var prevTab = curTab;
    /* b210：离开源管理页的表单时，若有未保存修改先确认。
       必须在改 curTab / 切页面之前拦 —— 一旦 curTab 变过去，页面已经切走了，
       再弹确认框也回不到原来的表单填状态。
       确认后的收尾用 goTab 递归重入：此时 smMode 已复位，不会再触发拦截。 */
    if (name !== prevTab && prevTab === 'src' && typeof confirmLeaveForm === 'function'){
      if (confirmLeaveForm(function(){
            smMode = 'list'; __store.set('smEditing', null); __store.set('smDelPending', null);
            __store.set('smExportIds', null);
            goTab(name);
          })) return;
    }
    curTab = name;
    for (var k in TAB_PAGES){
      if (!TAB_PAGES.hasOwnProperty(k)) continue;
      var pg = document.getElementById(TAB_PAGES[k]);
      if (pg) pg.classList.toggle('on', k === name);
    }
    if (tabbarEl){
      var bs = tabbarEl.querySelectorAll('.tbi');
      for (var i = 0; i < bs.length; i++){
        bs[i].classList.toggle('on', bs[i].getAttribute('data-tab') === name);
      }
      /* 悬浮胶囊模式要重算宽度：未选中项的宽度是由「当前选中项的 pillW」反推的，
         选中项一换，分母就变了（「源管理」3 字宽于其他 2 字项）。
         经典平铺模式 syncTabFloatVars 会自己提前 return，这里无需判断。 */
      if (typeof syncTabFloatVars === 'function') syncTabFloatVars();
    }
    /* 渲染容器随标签切换：首页网格回到 mainEl，避免分类页设的 catGrid 残留，
       导致回首页后「加载更多」把新内容插进隐藏的分类网格里。 */
    if (name === 'home'){ __store.set('movieContainer', mainEl); }
    /* b109：切页即作废所有在途的「渲染目标」。分类页发起下一页后用户切到首页时，
       movieContainer 已被改成 mainEl，若不做废，迟到的分类页响应会把卡片画进首页。
       同时必须复位 movieLoading —— 它是全局共享标志，被作废的请求不会再走到
       「重置 loading」那段收尾代码，若不复位就会永久卡住新页面的「加载更多」。 */
    if (name !== prevTab){ pgTargetSeq++; movieLoading = false; }
    /* 切换页面（b50）：源管理页的编辑 / 导入 / 导出子视图与「使用方法」等弹窗一律自动关闭，
       离开源管理即复位为初始状态，下次进来回到源列表（见 resetSrcMgrState）；
       离开「我的」页同样回一级菜单，避免二级视图残留。 */
    if (name !== prevTab){
      if (prevTab === 'src') resetSrcMgrState();
      else if (prevTab === 'mine') mineNav = 'home';
      closeDlg();
    }
    /* 直链页：每次进入都重绘。必须重绘而非复用旧 DOM ——
       「剩余有效期」是相对当前时间的，隔一段时间再进来旧文案就错了。 */
    if (name === 'live'){
      renderLive();
      /* 回到直链页：若有校验在跑，把进度条与计时器接回来 */
      liveChkProgressRender();
      liveRenderChBody();
    }
    /* 状态隔离（b44）：分类页与首页复用同一套全局影视状态，
       离开分类页时把首页列表状态恢复回去，避免首页搜索结果被分类页片库数据覆盖。 */
    /* 首页内容清空时机（b49）：仅当用户「从分类页进过详情并点返回」（homeClearPending）才清空；
       单纯在分类页与首页之间来回切换时，恢复进入分类页前的首页内容，不清空。
       清空/恢复都必须放在这里（真正离开分类页时）执行 —— 见 homeClearPending 注释。 */
    if (name !== 'cat' && prevTab === 'cat' && !(opts && opts.keepCat)){
      /* b84：详情页为了渲染内容会程序性切到首页（openDetail 里的 goTab('home')），
         这种内部切换不能当成「用户离开分类页」：
           · 清空分支会 libReqSeq++ 并把 libCache / libState 整个清掉 —— 分类页正在跑的
             加载请求被一起作废，多页缓存也没了，用户从详情返回分类页就只剩第 1 页；
           · 恢复分支会把首页快照消耗掉（homeMovieState=），之后再想恢复就无内容。
         所以内部切换传 keepCat:true 跳过本段，清空意图继续挂着，等用户真正切 tab 时执行。 */
      if (homeClearPending){
        homeClearPending = false;
        clearHomeMovieState();
      } else {
        restoreHomeMovieState();
      }
    }
    /* 离开分类页即清掉分类页请求源覆盖，避免把分类页的源带到首页/搜索 */
    if (name !== 'cat') __store.set('reqSrcOverride', null);
    if (name === 'src'){ refreshSrcViews(); }
    else if (name === 'mine'){ mineNav = 'home'; renderMineBody(); renderProfile(); }
    else if (name === 'cat'){
      /* 进入分类页前快照首页影视列表状态，供切回首页时恢复 */
      if (prevTab !== 'cat') snapshotHomeMovieState();
      renderCatPage();
    }
    updateToTopBtn();
  }

  /* ===== 我的页：一级菜单 + 二级视图 ===== */
  function mineNavActive(){
    dnavHistoryEl.classList.toggle('active', mineNav === 'history');
    dnavFavEl.classList.toggle('active', mineNav === 'fav');
    dnavSettingEl.classList.toggle('active', mineNav === 'setting');
    if (dnavLogEl) dnavLogEl.classList.toggle('active', mineNav === 'log');
    if (dnavDlEl) dnavDlEl.classList.toggle('active', mineNav === 'dl');
  }
  /* 二级视图顶部返回条（返回我的首页）
     rightHtml：可选的右侧操作区（如「清空」按钮），原样插入 flex 尾部 */
  function mineBackHtml(title, rightHtml){
    return '<div class="subhead"><button class="bk" type="button">' + icon('back') + '</button>' +
      '<span class="t">' + esc(title) + '</span>' +
      (rightHtml ? '<span class="sh-right">' + rightHtml + '</span>' : '') +
      '</div>';
  }
  function mineBack(){
    /* 本地详情页的返回回到下载中心列表（并退出编辑态）；
       设置下钻的二级页（个人资料/外观/权限）回设置页；其余二级视图回「我的」首页 */
    if (mineNav === 'dldetail'){
      dlEdit = false;
      __store.set('dlSel', {});
      mineNav = 'dl';
    } else if (mineNav === 'profile' || mineNav === 'theme' || mineNav === 'perm'
               || mineNav === 'backup' || mineNav === 'epwatch'
               || mineNav === 'account'){
      /* b286：account 也归「设置的下钻页」，返回落到设置页而不是「我的」首页 */
      mineNav = 'setting';
    } else {
      mineNav = 'home';
    }
    renderMineBody();
  }

  /* 「我的」页二级内容的轻微淡入：纯 CSS 动画，不占用渲染时机。
     关键：内容必须同步写入，任何延迟写入都会让「点功能点 / 删除记录」出现空白窗口。 */
  function mineFadeIn(){
    if (!mineBodyEl) return;
    mineBodyEl.style.opacity = '';          /* 清掉历史内联 opacity，避免残留透明 */
    mineBodyEl.classList.remove('mine-in');
    void mineBodyEl.offsetWidth;            /* 强制重排，让动画每次都能重新触发 */
    mineBodyEl.classList.add('mine-in');
  }

  /* 离开下载缓存（含本地详情页）时把界面按钮状态复位：退出编辑态、清空选中、回到「已下载」页。
     b69：否则下次进来还停在「完成」+ 半选 + 第二页，看起来像没退出编辑 */
  function dlResetUi(){
    dlEdit = false;
    __store.set('dlSel', {});
    dlTab = 0;
  }

  /* 我的页渲染：一级显示菜单 + 设置项，二级显示对应内容。
     注意：二级内容同步渲染（不再 setTimeout）—— 历史实现的 180ms 延迟就是
     「点进去隔一会儿才显示」「删除后隔一会儿才刷新」两个观感问题的根因。 */
  function renderMineBody(){
    var home = (mineNav === 'home');
    /* b69：任何离开下载缓存视图的渲染（返回首页 / 切到历史收藏设置日志 / 切底部 tab）
       都复位下载页按钮状态，保证下次进入是干净的「已下载 + 非编辑」 */
    if (mineNav !== 'dl' && mineNav !== 'dldetail') dlResetUi();
    if (mineMenuEl) mineMenuEl.style.display = home ? '' : 'none';
    if (mineSetEl) mineSetEl.style.display = home ? '' : 'none';
    /* b287：头部可点进「账号」页，但只在「我的」首页生效。
       二级页里头部依然显示（作为页面识别的视觉锚点），此时点击无意义 ——
       若仍可点，用户在设置页点一下头像会莫名跳去账号页，很突兀。
       故用 .tappable 类控制：有类才有 :active 反馈，点击处理器里也再判一次。 */
    var mineHeadEl = document.getElementById('mineHeadTap');
    if (mineHeadEl) mineHeadEl.classList.toggle('tappable', home);
    var vr = document.getElementById('setVersionRow');
    if (vr) vr.style.display = home ? '' : 'none';
    mineNavActive();
    if (home){
      setHtml(mineBodyEl, '', '05-debug:431');
      mineFadeIn();
      return;
    }
    /* 下载中心整页做成 flex 纵向：头部 / tab / 底部条固定，只让中间列表区内部滚动 */
    mineBodyEl.classList.toggle('dl-mode', mineNav === 'dl');
    /* b75：本地详情页同样需要「底部操作条固定」，但它的内容（封面 + 线路 + 剧集网格）
       要整体滚动，所以用另一套骨架 dl-det：.detail 内部滚动，.dl-foot 钉在底部 */
    mineBodyEl.classList.toggle('dl-det', mineNav === 'dldetail');
    /* b188：历史播放 / 我的收藏 的顶栏与筛选栏需要 sticky（不随列表滚动）。
         用独立标记类而不是判断 .subhead —— .subhead 还被设置/权限/外观/错误日志/
         备份恢复等 8 处复用，全局 sticky 会改到它们的滚动行为。 */
    mineBodyEl.classList.toggle('mine-list', mineNav === 'fav' || mineNav === 'history');
    /* b262：设置类二级页（设置/个人资料/外观/权限/备份/追剧清单/错误日志）
         的「返回+标题」条也要固定。与 mine-list 分开的原因：
           · mine-list 是「.mine-top 包裹层 sticky」，那几页的顶栏是包起来的；
           · 这些页的 .subhead 是 mineBodyEl 的直接子元素，没有包裹层。
         两个类各管一套选择器，互不影响，也避免改到 mine-list 已调好的间距。 */
    mineBodyEl.classList.toggle('mine-sub',
      mineNav === 'setting' || mineNav === 'profile' || mineNav === 'theme' ||
      mineNav === 'perm' || mineNav === 'backup' || mineNav === 'epwatch' ||
      mineNav === 'log' || mineNav === 'account');
    if (mineNav === 'setting') renderMineSetting();
    else if (mineNav === 'profile') renderMineProfile();
    else if (mineNav === 'theme') renderMineTheme();
    else if (mineNav === 'perm') renderMinePermission();
    else if (mineNav === 'backup') renderMineBackup();
    else if (mineNav === 'epwatch') renderMineEpwatch();
    else if (mineNav === 'log') renderMineLog();
    else if (mineNav === 'dl') renderDlCenter();
    else if (mineNav === 'dldetail') renderDlLocalDetail();
    /* b286：账号页（登录/注册/账号主页）。函数定义在后拼接的 23-account.js，
       运行期已就绪；这里仍判类型，避免早期误入时抛错。 */
    else if (mineNav === 'account' && typeof renderAccountPage === 'function') renderAccountPage();
    else renderMineList(mineNav === 'fav' ? 'fav' : 'history');
    mineFadeIn();
  }

  /* ============================================================
     播放源管理（内置源 + 自定义源）
     ------------------------------------------------------------
     · 内置源写死在 BUILTIN_SOURCES（不可删改），自定义源存 localStorage。
     · 影视模式按「当前源」决定请求走 /api/movie/*（内置）或 /api/gen/*（自定义）。
     · 自定义源仅支持「苹果CMS v10」JSON 接口（影视站主流采集协议）。
     ============================================================ */
  var SRC_LIST_KEY = 'sp_sources_v1';
  var SRC_CUR_KEY  = 'sp_cur_src_v1';

  /* 内置源已移除（v1.0.1）：影视数据一律走「源管理」自定义源。
     保留空数组与 wire 结构，历史逻辑（builtinOffMap 等）不再触达。 */
  var BUILTIN_SOURCES = [];

  /* ===================== 直链页（live）=====================
     独立于「源管理」的一类播放条目：只存一个可直接播放的 URL，不做搜索/解析。
     与影视源的关键差别：没有 searchUrl/detailUrl 概念，点一下就直接喂给 <video>。
     适用于手动添加 m3u8 / mp4 / 直播流等地址。 */
  var LIVE_LIST_KEY = 'sp_live_v1';

  /* 归一化地址：补协议头（用户常只粘贴 //host/path 或 host/path）。
     只补 http(s)，不猜 rtmp 等——协议不明的交给用户自己写全。 */
  function liveNormUrl(raw){
    var u = String(raw == null ? '' : raw).trim();
    if (!u) return '';
    if (u.indexOf('//') === 0) return 'https:' + u;
    /* 判断「是否已带协议」必须看 scheme://，不能只看冒号：
       「a.com:8080/x.mp4」里的 a.com: 会被误当成 scheme，从而漏补 https://。 */
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(u)) return u;
    /* 其它无 // 的流协议（rtmp/rtsp 等）原样保留，交给后续校验报错 */
    if (/^(rtmp|rtsp|mms|mmsh|ftp|smb|udp|rtp):/i.test(u)) return u;
    /* 裸 host[:port][/path] -> 补 https */
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(u)) return 'https://' + u;
    return u;
  }

  /* 判断是否 HLS（.m3u8）。查询串里也可能出现 .m3u8，故不锚定结尾。 */
  function liveIsHls(u){
    return /\.m3u8(\?|#|$)/i.test(String(u || ''));
  }

  /* 从 URL 提取过期时间（毫秒），取不到返回 0。
     只认两种常见写法，不猜：
       1) auth_key=<时间戳>-<...>   腾讯/央视系 CDN 的鉴权格式，首段即过期秒数
       2) expires=<时间戳> / exp=<时间戳>
     时间戳需落在合理区间（2020~2100 年）才采信，避免把随机数当时间。 */
  function liveExpireAt(u){
    var s = String(u || '');
    var cand = [];
    var m = s.match(/[?&]auth_key=(\d{10})[-_]/);
    if (m) cand.push(parseInt(m[1], 10));
    var m2 = s.match(/[?&](?:expires|exp|e)=(\d{10})(?:&|$)/);
    if (m2) cand.push(parseInt(m2[1], 10));
    for (var i = 0; i < cand.length; i++){
      var t = cand[i];
      /* 1577836800 = 2020-01-01，4102444800 = 2100-01-01 */
      if (t >= 1577836800 && t <= 4102444800) return t * 1000;
    }
    return 0;
  }

  /* 剩余有效期文案与状态：ok（>1天）/ warn（<1天）/ expired / none（无签名信息） */
  function liveExpiryInfo(u){
    var at = liveExpireAt(u);
    if (!at) return { state: 'none', text: '长期有效', ms: 0 };
    var left = at - Date.now();
    if (left <= 0) return { state: 'expired', text: '已过期', ms: left };
    var min = Math.floor(left / 60000);
    var txt;
    if (min < 60) txt = '剩余 ' + min + ' 分钟';
    else if (min < 60 * 24) txt = '剩余 ' + Math.floor(min / 60) + ' 小时';
    else txt = '剩余 ' + Math.floor(min / 1440) + ' 天';
    return { state: (min < 60 * 24) ? 'warn' : 'ok', text: txt, ms: left };
  }

  function loadLiveList(){
    var a = lsGet(LIVE_LIST_KEY, []);
    if (!a || a.length === undefined) return [];
    var out = [];
    for (var i = 0; i < a.length; i++){
      var it = a[i];
      if (!it || typeof it !== 'object') continue;
      if (!it.url) continue;
      out.push({
        id: it.id || ('l_' + i + '_' + it.url.length),
        name: it.name || '',
        url: it.url,
        addedAt: it.addedAt || 0
      });
    }
    return out;
  }

  function saveLiveList(list){
    lsSet(LIVE_LIST_KEY, (list || []).map(function(it){
      return { id: it.id, name: it.name, url: it.url, addedAt: it.addedAt || 0 };
    }));
  }

  /* 名称兜底：未填名称时取 URL 末段（去查询串），过短则直接用域名。 */
  function liveDisplayName(it){
    if (it && it.name) return it.name;
    var u = String((it && it.url) || '');
    try {
      var noq = u.split('?')[0].split('#')[0];
      var seg = noq.substring(noq.lastIndexOf('/') + 1);
      if (seg && seg.indexOf('.') !== 0 && seg.length > 2) return decodeURIComponent(seg);
      var m = noq.match(/^[a-zA-Z]+:\/\/([^\/:]+)/);
      if (m) return m[1];
    } catch (e) {}
    return '未命名';
  }

  /* ---------- 渲染 ----------
     注意：页头统一由后文的 liveHeadHtml（合并页版本，「订阅」+ 单个 ＋）负责，
     这里不能再定义同名函数 —— 函数声明会互相覆盖，谁在后面谁生效，
     曾因此出现「改了页头却不生效」的假象。 */

  function liveBodyHtml(){
    var list = loadLiveList();
    if (!list.length){
      return liveSegTitleHtml('manual', '直链', 0) +
        '<div class="srctip" style="text-align:center;padding:20px 12px">' +
        '还没有直链<br>点右上角 ＋ 选「直链」添加单个播放地址</div>';
    }
    var out = '';
    /* 过期的排到末尾，避免占着顶部位置 */
    var ok = [], bad = [];
    for (var i = 0; i < list.length; i++){
      if (liveExpiryInfo(list[i].url).state === 'expired') bad.push(list[i]);
      else ok.push(list[i]);
    }
    var ordered = ok.concat(bad);
    out += liveSegTitleHtml('manual', '直链', ordered.length);
    for (var j = 0; j < ordered.length; j++) out += liveCardHtml(ordered[j]);
    return out;
  }

  function liveCardHtml(it){
    var exp = liveExpiryInfo(it.url);
    var isHls = liveIsHls(it.url);
    var tagCls = exp.state === 'expired' ? 'tag off'
               : (exp.state === 'warn' ? 'tag warn' : 'tag');
    var expTag = '<span class="' + tagCls + '">' + esc(exp.text) + '</span>';
    var kindTag = '<span class="tag">' + (isHls ? 'HLS' : '直链') + '</span>';
    /* 地址只显示尾部，太长会挤爆布局；完整地址在「更多」里可看 */
    var shortUrl = it.url.length > 46 ? ('…' + it.url.slice(-46)) : it.url;
    var expired = exp.state === 'expired';
    /* b123：播放热区扩到整张卡片。
       原来 data-liveplay 只挂在标题那行（.sm-nm）上，点地址行、内边距、卡片空白
       全无反应——条目地址很长时，肉眼看着像「点卡片播放」，实际大半区域点不动，
       表现为「点很多次都不弹播放」。
       编辑/删除按钮在卡片内层，事件冒泡的向上查找会先命中它们自己的
       data-liveedit / data-livedel，因此不会误触播放。 */
    return '<div class="sm-card' + (expired ? ' off' : '') + ' live-card" data-live-id="' + esc(it.id) + '"'
      + (expired ? '' : ' data-liveplay="' + esc(it.id) + '" title="点击播放"') + '>' +
      '<div class="sm-top">' +
        '<div class="live-nmwrap">' +
          '<div class="sm-nm live-playname">' +
            esc(liveDisplayName(it)) + kindTag + expTag +
          '</div>' +
          '<div class="live-url">' + esc(shortUrl) + '</div>' +
        '</div>' +
        '<button class="sm-ib" data-liveedit="' + esc(it.id) + '" title="编辑">' + iconSvg('edit') + '</button>' +
        '<button class="sm-ib live-delbtn" data-livedel="' + esc(it.id) + '" title="删除">' + icon('close') + '</button>' +
      '</div>' +
    '</div>';
  }

  /* 直链页的渲染入口统一走 renderLivePage（它负责在「订阅源 / 手动地址」
     两个分段之间分派，并在内部调用 liveHeadHtml / liveBodyHtml）。
     这里保留 renderLive 作为别名：tab 切换、保存、删除等多处旧调用点
     都调 renderLive()，改名会漏改。 */
  function renderLive(){
    renderLivePage();
  }

  function bindLive(){
    if (!liveBodyEl) return;
    /* 校验进度条宿主：它是 head/body 之外的静态容器，谁都没有给它绑过点击，
       所以里面的「停止」按钮点了没反应（实测踩过）。进度条每秒重绘，
       监听必须绑在宿主上做委托，不能绑在按钮本身（按钮每次都是新节点）。 */
    var chkHost = document.getElementById('liveChkBarHost');
    if (chkHost && !chkHost.__bound){
      chkHost.__bound = true;
      chkHost.addEventListener('click', function(ev){
        var t = ev.target;
        while (t && t !== chkHost){
          if (t.getAttribute && t.getAttribute('data-chkstop')){ liveStopCheck(); return; }
          if (t.getAttribute && t.getAttribute('data-chkresume')){ liveChkResumeRun(); return; }
          t = t.parentNode;
        }
      });
    }
    /* 监听器只绑一次：liveBodyEl 是常驻容器（只换 innerHTML），
       每次 render 都 addEventListener 会累积，点一下触发 N 次
       （表现为删除弹多个确认框 / 播放重复起播）。 */
    if (!liveBodyEl.__bound){
      liveBodyEl.__bound = true;
      liveBodyEl.addEventListener('click', function(ev){
        var t = ev.target;
        /* 向上冒泡找到第一个带 data-* 动作的节点。
           注意 action 集合必须包含订阅/频道页的全部动作，漏一个就表现为点了没反应。 */
        var ACT = ['data-liveplay','data-liveedit','data-livedel',
                   'data-subopen','data-subrefresh','data-subdel','data-subback','data-subchkall',
                   'data-submore','data-subedit',
                   'data-grptoggle','data-grpmore','data-chplay',
                   'data-chkgrp','data-chkstop'];
        while (t && t !== liveBodyEl){
          if (t.getAttribute){
            for (var i = 0; i < ACT.length; i++){
              if (t.getAttribute(ACT[i]) !== null && t.getAttribute(ACT[i]) !== undefined) break;
            }
            if (i < ACT.length) break;
          }
          t = t.parentNode;
        }
        if (!t || t === liveBodyEl) return;

        var v;
        if ((v = t.getAttribute('data-liveplay'))){ livePlayById(v); return; }
        if ((v = t.getAttribute('data-liveedit'))){ liveEdit(v); return; }
        if ((v = t.getAttribute('data-livedel'))){ liveConfirmDel(v); return; }

        /* ---- 频道行：播放 ----
           频道列表就是当前订阅（liveCurSub）的，直接把这个 id 传下去，
           省掉 livePlayChannel 里按 URL 反查订赏的那一步。 */
        if (t.getAttribute('data-chplay')){
          livePlayChannel(t.getAttribute('data-churl'), t.getAttribute('data-chname'), liveCurSub);
          return;
        }
        /* ---- 停止校验 ---- */
        if (t.getAttribute('data-chkstop')){ liveStopCheck(); return; }
        /* ---- 校验本组 ----
           必须排在 data-grptoggle 之前：校验按钮就在分组头内部，
           若先命中折叠分支，点「校验」会变成「收起分组」，看起来像没反应。
           实测踩过这个坑，所以顺序在这里是语义的一部分，不能调换。 */
        if ((v = t.getAttribute('data-chkgrp'))){
          var subNow = liveFindSub(liveCurSub);
          if (!subNow){ setStatus('订阅已不存在', true); return; }
          var gnm = v.substring(v.indexOf('|') + 1);
          var grps2 = liveChannelGroups(subNow);
          var tgt = null;
          for (var gi = 0; gi < grps2.length; gi++){
            if (grps2[gi].name === gnm){ tgt = grps2[gi]; break; }
          }
          if (!tgt){ setStatus('分组已不存在', true); return; }
          var ugs = [];
          for (var ui = 0; ui < tgt.chs.length; ui++) ugs.push(tgt.chs[ui].url);
          liveStartCheck(ugs, subNow.id, v, gnm);
          return;
        }
        /* ---- 分组折叠 ---- */
        if ((v = t.getAttribute('data-grptoggle'))){
          /* 取当前状态必须与渲染时的默认值同源：默认是「收起」。
             之前写成 !!liveGrpClosed[v]（不存在即 false=展开），
             默认收起时点一次只是把 undefined 写成 true，状态没变，
             表现为分组永远点不开。 */
          var curClosed = liveGrpClosed.hasOwnProperty(v) ? liveGrpClosed[v] : true;
          if (curClosed) liveGrpClosed[v] = false;   /* 展开 */
          else liveGrpClosed[v] = true;              /* 收起 */
          renderLivePage();
          return;
        }
        /* ---- 分组「显示更多」 ---- */
        if ((v = t.getAttribute('data-grpmore'))){
          liveGrpShown[v] = (liveGrpShown[v] || LIVE_PAGE) + LIVE_PAGE;
          renderLivePage();
          return;
        }
        /* ---- 订阅卡片的「更多」：必须排在 data-subopen 之前。
           按钮在卡片内部，冒泡会先命中按钮（带 data-submore），
           这里是同一层的判断顺序，先判 more 就不会误进订阅页。 ---- */
        if ((v = t.getAttribute('data-subedit'))){ liveSubEdit(v); return; }
        if ((v = t.getAttribute('data-submore'))){ liveSubMenuToggle(v); return; }

        /* ---- 订阅：进入频道列表 ---- */
        if ((v = t.getAttribute('data-subopen'))){
          var s = liveFindSub(v);
          if (!s) { setStatus('该订阅已不存在', true); return; }
          __store.set('liveCurSub', v);
          liveCurSubName = liveSubDisplayName(s);
          liveView = 'ch';
          /* 换订阅时清掉上一个源的搜索词与展开状态，
             否则会带着旧关键词进新源，直接看到「没有找到」。 */
          liveSearchKw = '';
          __store.set('liveGrpShown', {});
          /* 结论只在「换到另一个订阅」时清掉。
             早先这里无条件清空，导致：在合并页看到「和 · 已停止…还剩 444 个」，
             点进这个订阅后文案就被抹掉，只剩一个孤零零的「继续」按钮
             （liveChkResume 还在，所以按钮还在，但前面的话没了）。
             同一个订阅没换，结论对当前页面依然有效，不该清。 */
          if (liveChkSummary && liveChkResume && liveChkResume.subId !== v){
            liveChkSummary = '';
          }
          liveChkProgressRender();
          /* 没有缓存时自动拉一次，省得用户再点刷新 */
          var cache = loadLiveChCache();
          if (!cache[s.url] || !cache[s.url].length){
            renderLivePage();
            liveSubRefresh(v);
          } else {
            renderLivePage();
          }
          return;
        }
        if ((v = t.getAttribute('data-subrefresh'))){ liveSubRefresh(v); return; }
        if ((v = t.getAttribute('data-subchkall'))){ liveChkAllOfSub(v); return; }
        if ((v = t.getAttribute('data-subdel'))){ liveSubDel(v); return; }
        if (t.getAttribute('data-subback')){
          liveView = 'subs';
          __store.set('liveCurSub', null);
          liveSearchKw = '';
          renderLivePage();
          return;
        }
      });
    }
    /* 头部是每次重建的，所以要每次重绑；这里用 onclick 覆盖赋值而非
       addEventListener，避免头部多次重建后叠加监听器。 */
    if (liveHeadEl){
      liveHeadEl.onclick = function(ev){
        var t = ev.target;
        var ACT = ['data-liveact','data-subrefresh','data-subback','data-searchclear',
                   'data-subhist','data-chkall','data-chkfilter'];
        while (t && t !== liveHeadEl){
          if (t.getAttribute){
            for (var i = 0; i < ACT.length; i++){
              if (t.getAttribute(ACT[i]) !== null && t.getAttribute(ACT[i]) !== undefined) break;
            }
            if (i < ACT.length) break;
          }
          t = t.parentNode;
        }
        if (!t || t === liveHeadEl) return;
        var v;
        /* 清除搜索词 */
        if (t.getAttribute('data-searchclear')){
          var inp = liveHeadEl.querySelector('#liveSearchIn');
          if (inp) inp.value = '';
          liveSearchKw = '';
          t.style.display = 'none';
          liveRenderChBody();
          return;
        }
        if ((v = t.getAttribute('data-liveact')) === 'add'){ liveAddOpen('sub'); return; }
        if (t.getAttribute('data-subhist')){ liveHistOpen(); return; }
        if ((v = t.getAttribute('data-subrefresh'))){ liveSubRefresh(v); return; }
        /* 校验全部（源内旧入口保留，防止别处还有引用） */
        if (t.getAttribute('data-chkall')){
          liveChkAllOfSub(liveCurSub);
          return;
        }
        /* 校验结果筛选：点已选中的那个再点一次 = 回到全部，
           避免用户在三个键之间反复找「取消筛选」。 */
        if ((v = t.getAttribute('data-chkfilter'))){
          liveChkFilter = (liveChkFilter === v) ? 'all' : v;
          renderLivePage();
          return;
        }
        if (t.getAttribute('data-subback')){
          liveView = 'subs';
          __store.set('liveCurSub', null);
          renderLivePage();
          return;
        }
      };
    }
    /* 合并页只有一个 ＋（#liveAddBtn，data-liveact=add），
       点它打开带模式切换的添加弹窗。旧的 #liveSubAddBtn 已不存在。 */

    /* 「更多」浮层菜单：绑在宿主上做委托（菜单内容每次重绘都是新节点），
       同时绑一次外部点击关闭。 */
    var menuHost = document.getElementById('liveMenuHost');
    if (menuHost && !menuHost.__bound){
      menuHost.__bound = true;
      menuHost.addEventListener('click', function(ev){
        var t = ev.target;
        while (t && t !== menuHost){
          var a = t.getAttribute && t.getAttribute('data-submenuact');
          if (a){ ev.stopPropagation(); liveSubMenuDo(a); return; }
          t = t.parentNode;
        }
      });
    }
    if (!window.__liveMenuOutsideBound){
      window.__liveMenuOutsideBound = true;
      /* 外部点击收起。用捕获阶段：列表项的 click 会先于这里触发，
         若用冒泡，点卡片先进入订阅页、菜单还开着。 */
      document.addEventListener('click', function(ev){
        if (!liveMenuFor) return;
        var t = ev.target;
        while (t){
          if (t.getAttribute && (t.getAttribute('data-submenuact') || t.getAttribute('data-submore'))) return;
          if (t.id === 'liveMenuHost') return;
          t = t.parentNode;
        }
        liveSubMenuClose();
      }, true);
    }
  }

  /* ---------- 添加 / 编辑 ---------- */
  function liveEdit(id){
    var list = loadLiveList();
    var cur = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) cur = list[i];
    var isNew = !cur;
    var nameV = cur ? (cur.name || '') : '';
    var urlV = cur ? cur.url : '';
    var html =
      '<div class="sf-field"><label>名称（可留空，自动取地址末段）</label>' +
        '<input id="liveName" placeholder="例如：CCTV-9 纪录" value="' + esc(nameV) + '"></div>' +
      '<div class="sf-field"><label>播放地址</label>' +
        '<textarea id="liveUrl" style="min-height:88px" ' +
          'placeholder="https://example.com/live.m3u8">' + esc(urlV) + '</textarea>' +
        '<div class="sf-hint">支持 m3u8（HLS 直播/点播）与 mp4 等直链。</div></div>' +
      '<div class="sf-hint err" id="liveEditMsg"></div>';
    openDlg(isNew ? '添加直链' : '编辑直链', html, {
      buttons: [
        { t: '取消', side: 'l', fn: function(){} },
        { t: '保存', pri: true, side: 'r', fn: function(){ liveSave(id); } }
      ]
    });
  }

  function liveSave(id){
    var ni = document.getElementById('liveName');
    var ui = document.getElementById('liveUrl');
    var msg = document.getElementById('liveEditMsg');
    var name = ni ? String(ni.value || '').trim() : '';
    var raw = ui ? String(ui.value || '').trim() : '';
    var url = liveNormUrl(raw);
    function err(t){
      if (msg){ msg.textContent = t; msg.className = 'sf-hint err'; }
    }
    if (!url){ err('请填写播放地址'); return; }
    if (!/^https?:\/\//i.test(url)){
      err('目前只支持 http(s) 地址，当前是：' + url.split(':')[0]);
      return;
    }
    var list = loadLiveList();
    /* 重复检查：同一地址不重复添加（编辑自身时跳过自己） */
    for (var i = 0; i < list.length; i++){
      if (list[i].url === url && list[i].id !== id){ err('这个地址已经在列表里了'); return; }
    }
    if (id){
      for (var j = 0; j < list.length; j++){
        if (list[j].id === id){ list[j].name = name; list[j].url = url; break; }
      }
    } else {
      list.push({
        id: 'l_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name: name,
        url: url,
        addedAt: Date.now()
      });
    }
    saveLiveList(list);
    closeDlg(true);
    renderLive();
    var exp = liveExpiryInfo(url);
    setStatus(exp.state === 'expired' ? '已保存，但该地址已过期' :
              (exp.state === 'warn' ? '已保存（' + exp.text + '）' : '已保存'), 
              exp.state === 'expired');
  }

  function liveConfirmDel(id){
    var list = loadLiveList();
    var cur = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) cur = list[i];
    if (!cur) return;
    openDlg('删除直链',
      '<div class="srctip">确定删除「' + esc(liveDisplayName(cur)) + '」？<br><br>' +
      '<span style="color:#7c8797;word-break:break-all">' + esc(cur.url) + '</span></div>',
      { buttons: [
        { t: '取消', side: 'l', fn: function(){} },
        { t: '删除', pri: true, side: 'r', fn: function(){
            var l2 = loadLiveList().filter(function(x){ return x.id !== id; });
            saveLiveList(l2);
            renderLive();
            setStatus('已删除');
          } }
      ] });
  }

  /* ---------- 播放 ---------- */
  function livePlayById(id){
    var list = loadLiveList();
    var cur = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) cur = list[i];
    if (!cur) return;
    var exp = liveExpiryInfo(cur.url);
    if (exp.state === 'expired'){
      setStatus('该地址已过期（' + exp.text + '），请更新链接后再播', true);
      return;
    }
    /* 直连优先，卡住后由 handleStall 兜底切本机代理 —— 与影视播放同一套策略。
       早先这里写成「HLS 一律预走代理」，是错的：
         · 代理解决的是「分片需要特定 Referer/UA」这类问题，不是「HLS」本身。
           实测 live.yang-1989.eu.org/bilibili/35 是 HLS（302 到 bilivideo CDN），
           但 CDN 不校验 Referer，直连即可正常播放；
         · 预置代理要长时间维持上游连接，CDN 空闲会切断（播 1-2 分钟即止），
           而 handleStall 的代理是 8MB 短连接分段，稳定性更好。
       代价是无法从 URL 后缀判断是否 HLS（/bilibili/35 就没有 .m3u8 后缀），
       所以这里不再猜：交给 <video> 自己的媒体栈识别，它原生支持 HLS。 */
    /* b201：直链里混着点播与直播，先按直播形态起播（省得直播流被当成点播卡住），
       等元数据到了再用时长自动判定；有点播时长就会自动恢复进度条/倍速。 */
    liveMarkAutoResolve();
    playPeakSource(
      { url: cur.url, viewkey: '', type: liveIsHls(cur.url) ? 'm3u8' : '' },
      { title: liveDisplayName(cur), live: true }
    );
  }

  /* ===================== 直播订阅（m3u 播放列表）=====================
     与「直链」并列的一种播放来源：直链是手动一条条录入的单个地址，
     订阅是一次导入整份 m3u 播放列表（几十到几千个频道，带分组/台标）。

     数据分两层存：
       sp_live_sub_v1  订阅源  {id,name,url,addedAt,lastFetch,total,groups}
       sp_live_ch_v1   频道缓存 {url: [频道...]}  按订阅地址缓存，避免每次进来都联网
     频道不塞进订阅对象里：一个源可能有几千条，跟着订阅一起读写会拖慢整个列表渲染。 */
  var LIVE_SUB_KEY = 'sp_live_sub_v1';
  var LIVE_CH_KEY  = 'sp_live_ch_v1';

  /* 当前视图：'subs'（订阅源列表）| 'ch'（某订阅的频道列表） */
  var liveView = 'subs';
  /* 合并页不再有顶部分段（直播 / 直链改为上下两段常驻同屏），
     原 liveSeg 变量随之删除。 */

  var liveCurSub = null;      /* 正在看频道列表的订阅 id */
  __store.def('liveCurSub', 'live', liveCurSub, function(){ return liveCurSub; }, function(v){ liveCurSub = v; });
  var liveCurSubName = '';
  /* 分组折叠状态：key = 订阅id|分组名 → true 表示收起。
     默认展开，但「提示/公告」类分组默认收起（不是真频道，占位置） */
  var liveGrpClosed = {};
  __store.def('liveGrpClosed', 'live', liveGrpClosed, function(){ return liveGrpClosed; }, function(v){ liveGrpClosed = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  /* 每个分组当前渲染多少条。大源一个组可能上千条，一次性全渲染会卡。 */
  /* 单个分组每次渲染的条数。200 偏大：展开一个大组会同时插入 200 个节点、
     并发 200 个台标请求，中低端机上能感到掉帧。80 兼顾「一屏够看」与流畅。 */
  var LIVE_PAGE = 80;
  var liveGrpShown = {};
  __store.def('liveGrpShown', 'live', liveGrpShown, function(){ return liveGrpShown; }, function(v){ liveGrpShown = v; });
  /* 频道搜索关键词。切换订阅时清空，避免带着上一个源的关键词进来看到空列表。 */
  var liveSearchKw = '';

  /* ---------- 直播源校验状态 ----------
     chkResult: url -> {ok:Boolean, ms:Number, note:String, code:Number}
     按「订阅id」分组存放，切订阅互不干扰；进程内有效，不落盘
     （校验结论时效性强，存下来下次启动反而可能是过期答案）。 */
  /* subId -> { url: {ok,ms,note,code} }
     持久化到 localStorage（见 liveChkResultSave/Load）：
     校验一个 1 万条的订阅要跑很久，如果只放内存里，
     每次重开 App 都得从头再测一遍 —— 既费流量又费时间，源站也会被反复打。 */
  var liveChkResult = {};
  __store.def('liveChkResult', 'live', liveChkResult, function(){ return liveChkResult; }, function(v){ liveChkResult = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */

  var LIVE_CHK_KEY = 'live_chk_result_v1';
  /* 落盘节流：校验过程中每批结果都会调 save，写 localStorage 是同步 IO，
     1 万条规模下每次都写会明显卡顿，所以合并成 1.5 秒一次。 */
  var liveChkSaveTimer = null;
  __store.def('liveChkSaveTimer', 'live', liveChkSaveTimer, function(){ return liveChkSaveTimer; }, function(v){ liveChkSaveTimer = v; });
  /* 真正的写盘动作。抽出来是因为①节流回调和②立即落盘都需要它，
     早先只有节流版本，立即落盘退化成「取消旧定时器再挂一个新定时器」，
     实际仍要等 1.5 秒才写 —— 批次收尾时用户若在窗口内退出就丢了。 */
  function liveChkResultWrite(){
    try {
      /* 只存必要字段。体积可控：单条约 60 字节，
         1 万条约 600KB，localStorage 通常有 5MB。 */
      var out = {};
      for (var sid in liveChkResult){
        if (!Object.prototype.hasOwnProperty.call(liveChkResult, sid)) continue;
        var m = liveChkResult[sid];
        var o = {};
        for (var u in m){
          if (!Object.prototype.hasOwnProperty.call(m, u)) continue;
          var it = m[u];
          if (!it) continue;
          o[u] = { ok: !!it.ok, ms: it.ms || 0, note: it.note || '', code: it.code || 0 };
        }
        out[sid] = o;
      }
      lsSet(LIVE_CHK_KEY, out);
    } catch (e) {
      /* 超配额时静默放弃：校验结果丢了不影响播放，但不能让异常冒出去 */
    }
  }

  /* 节流保存：校验过程中每批都调，1 万条规模下每次都同步写会卡顿。 */
  function liveChkResultSave(){
    if (liveChkSaveTimer) return;
    liveChkSaveTimer = setTimeout(function(){
      __store.set('liveChkSaveTimer', null);
      liveChkResultWrite();
    }, 1500);
  }

  /* 立即落盘（同步写，不等节流），用于批次收尾/停止这类不该丢的时机。 */
  function liveChkResultSaveNow(){
    if (liveChkSaveTimer){ clearTimeout(liveChkSaveTimer); __store.set('liveChkSaveTimer', null); }
    liveChkResultWrite();
  }

  function liveChkResultLoad(){
    try {
      var o = lsGet(LIVE_CHK_KEY, null);
      if (!o || typeof o !== 'object' || (o instanceof Array)) return {};
      return o;
    } catch (e) { return {}; }
  }
  var liveChkJob = null;     /* 进行中的校验：{jobId, done, total, ok, fail, subId, grpKey, phase} */
  __store.def('liveChkJob', 'live', liveChkJob, function(){ return liveChkJob; }, function(v){ liveChkJob = v; });
  var liveChkTimer = null;   /* 校验进度每秒刷新的定时器（刷新「已用时间」） */
  __store.def('liveChkTimer', 'live', liveChkTimer, function(){ return liveChkTimer; }, function(v){ liveChkTimer = v; });
  /* 已停止但仍在收尾的批次：原生侧会补发「已测完但还没发出去」的结果，
     需要暂时保留 job 引用才能收下这些结果，否则用户点停止就白测了。 */
  var liveChkDrainingJob = null;
  __store.def('liveChkDrainingJob', 'live', liveChkDrainingJob, function(){ return liveChkDrainingJob; }, function(v){ liveChkDrainingJob = v; });
  /* 未完成的校验任务：{subId, grpKey, label, urls:[...], total}
     「停止」时保留它（而不是丢掉），进度条上出现「继续」按钮；
     点继续只补测 liveChkResult 里还没有结论的那些 URL。
     换一个范围（不同 subId / grpKey / 不同 URL 集合）才清空。 */
  var liveChkResume = null;
  __store.def('liveChkResume', 'live', liveChkResume, function(){ return liveChkResume; }, function(v){ liveChkResume = v; });
  var liveChkSummary = '';   /* 上次校验的结论，常驻显示，不随进度条消失 */
  var liveChkSummaryAt = 0;
  /* 结论存活时长（ms）：0 = 常驻（停止/失败要留着让用户点「继续」），
     3000 = 完成提示 3 秒后自动消失。挂太久用户会以为校验还卡着。 */
  var liveChkSummaryTtl = 0;
  var liveChkSummaryTimer = null;
  __store.def('liveChkSummaryTimer', 'live', liveChkSummaryTimer, function(){ return liveChkSummaryTimer; }, function(v){ liveChkSummaryTimer = v; });
  var liveChkSeq = 0;
  /* 校验结果筛选：all=全部（默认） / ok=仅可用 / bad=仅失效。
     为什么「仅可用」和「仅失效」都要有：
       主用途是选台 —— 校验完想知道「哪些能看」，所以 ok 放第一位；
       排查时才想知道「哪些坏了」，所以 bad 也留着。
     未校验的频道在 ok/bad 两种模式下都隐藏（用户明确要筛结果时，
     混进未校验项会让「能看」这件事变得不确定）。 */
  var liveChkFilter = 'all';

  /* 取某个订阅的结论表。首次访问时从 localStorage 惰性恢复 ——
     启动就把整份（可能几百 KB、上万个 URL）解析出来会拖慢首屏，
     而用户可能根本不进直链页。 */
  var liveChkLoaded = false;
  function liveChkEnsureLoaded(){
    if (liveChkLoaded) return;
    liveChkLoaded = true;
    var disk = liveChkResultLoad();
    for (var sid in disk){
      if (!Object.prototype.hasOwnProperty.call(disk, sid)) continue;
      /* 内存里已有的优先（本次会话刚测出的更新） */
      if (!liveChkResult[sid]) liveChkResult[sid] = disk[sid];
    }
  }
  function liveChkMap(subId){
    liveChkEnsureLoaded();
    if (!liveChkResult[subId]) liveChkResult[subId] = {};
    return liveChkResult[subId];
  }
  function liveChkOf(subId, url){
    /* 必须走 liveChkMap 而不是直接读 liveChkResult：
       liveChkMap 内部会先 liveChkEnsureLoaded() 把磁盘上的结论恢复进内存。
       早先这里直接读 liveChkResult[subId]，而恢复动作只发生在 liveChkMap 里，
       于是 App 重开后第一次渲染频道列表时内存是空的，
       磁盘上的校验结论一条都读不到 —— 表现为「重开 App 校验数据全丢」。 */
    var m = liveChkMap(subId);
    return (m && m[url]) ? m[url] : null;
  }

  function loadLiveSubs(){
    var a = lsGet(LIVE_SUB_KEY, []);
    if (!a || a.length === undefined) return [];
    var out = [];
    for (var i = 0; i < a.length; i++){
      var it = a[i];
      if (!it || typeof it !== 'object' || !it.url) continue;
      out.push({
        id: it.id || ('s_' + i),
        name: String(it.name || ''),
        url: String(it.url),
        addedAt: it.addedAt || 0,
        lastFetch: it.lastFetch || 0,
        total: it.total || 0,
        groups: it.groups || []
      });
    }
    return out;
  }
  function saveLiveSubs(a){
    try { lsSet(LIVE_SUB_KEY, a); } catch (e) {}
  }
  function loadLiveChCache(){
    var o = lsGet(LIVE_CH_KEY, {});
    return (o && typeof o === 'object' && !(o instanceof Array)) ? o : {};
  }
  function saveLiveChCache(o){
    /* 频道缓存可随时重拉，配额不足时允许先丢旧缓存再写（b183）。
       与之相对，saveLiveSubs 是用户数据，绝不能走这个降级路径。 */
    lsSetCache(LIVE_CH_KEY, o);
  }
  function liveSubDisplayName(s){
    if (s.name) return s.name;
    /* 没起名时用 URL 末段，比显示整条长地址好认 */
    try {
      var u = s.url.replace(/[?#].*$/, '');
      var seg = u.substring(u.lastIndexOf('/') + 1);
      if (seg) return seg;
      var m = u.match(/^https?:\/\/([^/:]+)/);
      if (m) return m[1];
    } catch (e) {}
    return '订阅源';
  }

  /* 请求原生侧抓取解析。原生侧回调用 window.__liveFetchCb(id, jsonText)。
     超时兜底：原生若因网络卡住不回调（READ_TIMEOUT 15s，加上下载时间），
     30s 后强制清掉等待态，否则按钮永远停在「刷新中」。 */
  var liveFetchSeq = 0;
  var liveFetchPending = {};
  __store.def('liveFetchPending', 'live', liveFetchPending, function(){ return liveFetchPending; }, function(v){ liveFetchPending = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  window.__liveFetchCb = function(reqId, jsonText){
    var cb = liveFetchPending[reqId];
    if (!cb) return;
    delete liveFetchPending[reqId];
    if (cb.timer) clearTimeout(cb.timer);
    var data = null;
    try { data = JSON.parse(jsonText); } catch (e) {}
    cb.fn(data);
  };
  function liveFetch(url, fn){
    var api = window.AndroidLive;
    if (!api || typeof api.fetch !== 'function'){
      fn(null, '当前环境不支持抓取订阅（请在 App 内使用）');
      return;
    }
    var id = 'r' + (++liveFetchSeq) + '_' + Date.now();
    var done = false;
    function once(d, e){
      if (done) return;
      done = true;
      fn(d, e);
    }
    liveFetchPending[id] = {
      fn: function(d){
        if (!d){ once(null, '返回内容无法解析'); return; }
        if (d.code !== 0){ once(null, d.msg || '抓取失败'); return; }
        once(d, '');
      },
      timer: setTimeout(function(){
        delete liveFetchPending[id];
        once(null, '抓取超时（网络较慢或源无响应）');
      }, 30000)
    };
    try {
      api.fetch(url, id);
    } catch (e) {
      delete liveFetchPending[id];
      once(null, '调用失败：' + (e && e.message ? e.message : e));
    }
  }

  /* 抓取成功后落库：更新订阅的统计信息 + 缓存频道表 */
  function liveApplyFetch(subId, data){
    var subs = loadLiveSubs();
    var cur = null;
    for (var i = 0; i < subs.length; i++) if (subs[i].id === subId) cur = subs[i];
    if (!cur) return;
    cur.total = data.total || 0;
    cur.groups = data.groups || [];
    cur.lastFetch = Date.now();
    saveLiveSubs(subs);

    var cache = loadLiveChCache();
    cache[cur.url] = data.channels || [];
    try {
      saveLiveChCache(cache);
    } catch (e) {
      /* 频道太多可能超出 localStorage 配额（几千条 × 每条约 100 字节）。
         此时仍保留订阅与本次结果，只是下次进来要重新拉；
         不弹错误打断用户，记进日志即可。 */
      elogAdd('live', '频道缓存写入失败（可能超出存储配额）：' + (e && e.message ? e.message : e));
    }
  }

  /* ---------- 视图渲染 ---------- */
  /* 合并页的页头：只有一个「订阅」标题 + 一个 ＋ 按钮。
     原来「直播订阅 / 直链播放」是两个互斥分段（各有自己的标题、统计块、＋ 按钮），
     现在合成一页上下排列，统计块按需求去掉，页头只留最小必要元素。
     统计信息并未消失：每个分段的标题行右侧显示条数（见 liveSegTitleHtml）。 */
  function liveHeadHtml(){
    return '<div class="sm-head">' +
        '<div class="srctitle">订阅</div>' +
        '<button class="sm-ib" id="liveAddBtn" data-liveact="add" title="添加">' + iconSvg('plus') + '</button>' +
      '</div>';
  }

  /* 分段标题（直播 / 直链）。右侧附带条数，替代原来的统计块。 */
  function liveSegTitleHtml(key, title, count){
    return '<div class="lv-segtitle">' +
        '<span class="lv-segtname">' + esc(title) + '</span>' +
        '<span class="lv-segtnum">' + count + '</span>' +
        '<span class="lv-segtline"></span>' +
      '</div>';
  }

  function liveSubsBodyHtml(){
    var subs = loadLiveSubs();
    if (!subs.length){
      return liveSegTitleHtml('sub', '直播', 0) +
        '<div class="srctip" style="text-align:center;padding:20px 12px">' +
        '还没有直播<br>点右上角 ＋ 选「直播」添加 m3u 订阅源</div>';
    }
    var out = liveSegTitleHtml('sub', '直播', subs.length);
    for (var i = 0; i < subs.length; i++){
      var s = subs[i];
      var when = s.lastFetch ? fmtWhen(s.lastFetch) : '未更新';
      var meta = (s.total ? (s.total + ' 频道 · ' + (s.groups ? s.groups.length : 0) + ' 分组 · ') : '') + when;
      out += '<div class="sm-card lv-sub" data-subopen="' + esc(s.id) + '">' +
          '<div class="sm-top">' +
            '<div class="live-nmwrap">' +
              '<div class="lv-subname">' + esc(liveSubDisplayName(s)) + '</div>' +
              '<div class="lv-submeta">' + esc(meta) + '</div>' +
            '</div>' +
            /* 编辑单独拎出来做图标按钮：改标题/地址是高频操作，
               埋在「更多」里每次都要多点一层。
               刷新/校验/删除留在「更多」里 —— 那三个是低频且带破坏性的动作。
               菜单由 liveSubMenuToggle 贴着按钮定位。 */
            '<button class="sm-ib" data-subedit="' + esc(s.id) + '" title="编辑">' +
              iconSvg('edit') + '</button>' +
            '<button class="sm-ib" data-submore="' + esc(s.id) + '" title="更多">' +
              iconSvg('more') + '</button>' +
          '</div>' +
        '</div>';
    }
    return out;
  }

  /* 频道分组列表。按 group 聚合，保源文件顺序（订阅里存了 groups 顺序）。 */
  /* 排序用的比较键：去掉开头的项目符号/括号/标点再比。
     真实源的分组名形如「•虎牙「娱乐」」「•游戏「赛事」」，全部以 • 开头，
     直接字符串比较等于只比第二个字符，结果看起来是乱的。
     中文按拼音排，用 localeCompare('zh') —— JS 默认的 < > 比的是 UTF-16 码位，
     对汉字是按 Unicode 顺序（不是拼音），不能直接用。 */
  function liveSortKey(str){
    var t = String(str == null ? '' : str);
    /* 去掉开头的常见装饰符与空白 */
    t = t.replace(/^[\s·•\-—_*#>\[\]【】「」()（）]+/, '');
    return t;
  }
  var liveCollator = (function(){
    try {
      return new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });
    } catch (e) {
      return null;
    }
  })();
  function liveCmpName(a, b){
    var ka = liveSortKey(a), kb = liveSortKey(b);
    if (liveCollator) return liveCollator.compare(ka, kb);
    return ka < kb ? -1 : (ka > kb ? 1 : 0);
  }

  function liveChannelGroups(sub){
    var cache = loadLiveChCache();
    var list = cache[sub.url] || [];
    var order = [];
    var map = {};
    if (sub.groups && sub.groups.length){
      for (var g = 0; g < sub.groups.length; g++){
        var gn = sub.groups[g].name;
        if (!map[gn]){ map[gn] = []; order.push(gn); }
      }
    }
    for (var i = 0; i < list.length; i++){
      var ch = list[i];
      var k = ch.group || '未分组';
      if (!map[k]){ map[k] = []; order.push(k); }
      map[k].push(ch);
    }
    var out = [];
    for (var j = 0; j < order.length; j++){
      var name = order[j];
      if (!map[name] || !map[name].length) continue;
      /* 组内频道按名称升序 */
      var chs = map[name].slice();
      chs.sort(function(x, y){ return liveCmpName(x.name, y.name); });
      out.push({ name: name, chs: chs, notice: liveIsNoticeGroup(name) });
    }
    /* 分组本身也按名称升序；提示/公告类统一沉到最末尾 ——
       它们不是真频道，混在娱乐/游戏中间只会碍事。 */
    out.sort(function(x, y){
      if (x.notice !== y.notice) return x.notice ? 1 : -1;
      return liveCmpName(x.name, y.name);
    });
    return out;
  }
  function liveIsNoticeGroup(name){
    var g = String(name || '');
    return g.indexOf('提示') >= 0 || g.indexOf('公告') >= 0 ||
           g.indexOf('維護') >= 0 || g.indexOf('维护') >= 0 ||
           g.indexOf('溫馨') >= 0 || g.indexOf('温馨') >= 0 ||
           g.indexOf('訂閲') >= 0 || g.indexOf('订阅') >= 0;
  }

  /* 频道列表渲染。
     三条约束（都会直接影响手感，改前先看）：
       1) 默认全部折叠。一个源 449 个频道、两千条 DOM + 449 个 <img> 台标请求，
          一进页面就全塞进去会明显卡顿；折叠后只渲染 23 个分组头。
       2) 搜索走「只渲染前 N 条」。即使搜到几百条也不一次插完，
          否则输入时每敲一个字符都要重建整棵子树，输入框会掉帧。
       3) HTML 字符串一次拼完再写 innerHTML，不在循环里操作 DOM。 */
  var LIVE_SEARCH_LIMIT = 120;   /* 搜索结果最多渲染条数 */

  /* 按校验结果筛选频道。all 直接返回原数组（零拷贝，449 条也不慢）。 */
  function liveFilterChs(chs, subId){
    if (liveChkFilter === 'all') return chs;
    var wantOk = (liveChkFilter === 'ok');
    var out = [];
    for (var i = 0; i < chs.length; i++){
      var ck = liveChkOf(subId, chs[i].url);
      /* 未校验项在筛选模式下不显示：用户点「仅可用」是想确认能看，
         把未知状态的混进来反而误导。 */
      if (!ck) continue;
      if (!!ck.ok === wantOk) out.push(chs[i]);
    }
    return out;
  }

  function liveChBodyHtml(sub){
    var grps = liveChannelGroups(sub);
    if (!grps.length){
      return '<div class="srctip" style="text-align:center;padding:28px 12px">' +
        '这个订阅还没有频道数据<br><br>点「刷新」重新拉取</div>';
    }
    var kw = (liveSearchKw || '').trim().toLowerCase();

    /* ---- 搜索模式：扁平列表，不分组的折叠状态 ---- */
    if (kw){
      var hit = [];
      for (var i = 0; i < grps.length && hit.length < LIVE_SEARCH_LIMIT; i++){
        var g0 = grps[i];
        for (var j = 0; j < g0.chs.length && hit.length < LIVE_SEARCH_LIMIT; j++){
          var c = g0.chs[j];
          var nm = String(c.name || '').toLowerCase();
          var gp = String(c.group || '').toLowerCase();
          if (nm.indexOf(kw) >= 0 || gp.indexOf(kw) >= 0){
            /* 搜索结果也要服从校验筛选：否则搜出来的列表里混着已知失效的源，
               「仅可用」在搜索态下形同虚设。 */
            if (liveChkFilter !== 'all'){
              var ckf = liveChkOf(sub.id, c.url);
              if (!ckf || (!!ckf.ok !== (liveChkFilter === 'ok'))) continue;
            }
            hit.push(c);
          }
        }
      }
      if (!hit.length){
        return '<div class="lv-noresult">没有找到含「' + esc(liveSearchKw) + '」的频道</div>';
      }
      var out = '<div class="sm-grp">找到 ' + hit.length +
                (hit.length >= LIVE_SEARCH_LIMIT ? '（仅显示前 ' + LIVE_SEARCH_LIMIT + ' 条）' : '') +
                ' 个频道</div>';
      for (var k = 0; k < hit.length; k++) out += liveChRowHtml(hit[k], sub);
      return out;
    }

    /* ---- 普通模式：分组列表，默认折叠 ---- */
    var total = 0;
    var html = '';
    for (var m = 0; m < grps.length; m++){
      var g = grps[m];
      total += g.chs.length;
      var key = sub.id + '|' + g.name;
      /* 默认折叠：只有用户显式展开过（liveGrpClosed[key] === false）才渲染频道。
         提示类分组本来就该收起，这里统一处理，不再单独判断。 */
      var closed = liveGrpClosed.hasOwnProperty(key) ? liveGrpClosed[key] : true;
      /* 筛选后的可见条数，用于分组头计数与「无需展开」判断 */
      var visChs = liveFilterChs(g.chs, sub.id);
      /* 筛选模式下整组都被滤掉就不渲染这个分组：
         留一个 0/10 的空分组头，点开又什么都没有，纯属噪音。 */
      if (liveChkFilter !== 'all' && visChs.length === 0) continue;
      var grpBusy = (liveChkJob && liveChkJob.grpKey === key);
      html += '<div class="lv-grphead' + (closed ? ' close' : '') + (g.notice ? ' notice' : '') +
             '" data-grptoggle="' + esc(key) + '">' +
          '<span class="arw">▼</span>' +
          '<span class="gname">' + esc(g.name) + '</span>' +
          '<span class="gcnt">' + (visChs.length === g.chs.length
              ? g.chs.length : (visChs.length + '/' + g.chs.length)) + '</span>' +
          /* 校验按钮：点它不触发分组折叠（事件里 stopPropagation 不方便，
             用独立 data 属性 + 处理顺序解决：先判 chkgrp 再判 grptoggle） */
          '<span class="gchk' + (grpBusy ? ' busy' : '') + '" data-chkgrp="' + esc(key) + '">' +
            (grpBusy ? '校验中…' : '校验') + '</span>' +
        '</div>';
      if (closed) continue;
      var shown = liveGrpShown[key] || LIVE_PAGE;
      var n = Math.min(shown, visChs.length);
      for (var q = 0; q < n; q++) html += liveChRowHtml(visChs[q], sub);
      if (n < visChs.length){
        html += '<button class="lv-more" data-grpmore="' + esc(key) + '">显示更多（还有 ' +
               (visChs.length - n) + ' 个）</button>';
      }
    }
    return '<div class="sm-grp">共 ' + total + ' 个频道 · ' + grps.length + ' 个分组（点击分组展开）</div>' + html;
  }

  /* 台标地址归一化。
     真实源的台标常写成 https://host/logo/温馨提示.png —— 路径里带中文却未做百分号编码，
     直接塞进 <img src> 会被服务器判为非法请求（实测返回 400），表现是整列灰色方块。
     这里只对「非 ASCII 字符」做编码，已编码的 %XX 与合法 ASCII 原样保留，
     避免把 % 二次编码成 %25。 */
  function liveLogoUrl(raw){
    var u = String(raw || '').trim();
    if (!u) return '';
    if (!/^https?:\/\//i.test(u)) return '';
    /* 逐字符处理，不用 encodeURI 整体编码：
       encodeURI 会把已编码的 % 再编成 %25，把 a%20b 变成 a%2520b。
       这里只编码「非 ASCII」和空格，遇到合法的 %XX 原样跳过。 */
    var out = '';
    for (var i = 0; i < u.length; i++){
      var c = u.charAt(i);
      var code = u.charCodeAt(i);
      if (c === '%' && /^[0-9a-fA-F]{2}$/.test(u.substr(i + 1, 2))){
        out += c;
        continue;
      }
      if (code > 127 || c === ' '){
        out += encodeURIComponent(c);
      } else {
        out += c;
      }
    }
    return out;
  }

  /* 台标加载失败：把 <img> 就地换成占位方块。
     直接用 innerHTML 替换会触发父级重排；这里只改自身样式 + 内容，
     且用 dataset 标记防止 onerror 反复触发（有些 URL 会连续报错）。 */
  /* 台标加载失败：把 <img> 就地换成占位块。
     注意保留原 img 的 class（历史弹窗用 .lv-histlogo、频道行用 .lv-logo，
     尺寸不同），只在后面追加 ph，否则替换后尺寸会跳变。
     占位内容用「频道名首字」而不是 📺 —— 在历史弹窗这种一列台标的场景里，
     📺 既无区分度，又容易被当成「类型图标」而非「图片加载失败」。 */
  window.liveLogoFail = function(img){
    try {
      if (!img || img.dataset.logoFailed) return;
      img.dataset.logoFailed = '1';
      var d = document.createElement('div');
      /* 继承原 class（可能含 lv-histlogo / lv-logo），只补一个 ph */
      d.className = (img.className ? img.className + ' ' : '') + 'ph';
      /* 名字从最近的带 data-chname / data-histname 的祖先取，
         取不到就退回频道名首字为空的情况（显示「·」） */
      var row = img.parentNode;
      var nm = '';
      while (row && row.getAttribute){
        nm = row.getAttribute('data-chname') || row.getAttribute('data-histname') || '';
        if (nm) break;
        row = row.parentNode;
      }
      d.textContent = liveInitial(nm);
      if (nm) d.style.background = liveNameHue(nm);
      if (img.parentNode) img.parentNode.replaceChild(d, img);
    } catch (e) {}
  };

  function liveChRowHtml(ch, sub){
    var name = ch.name || '未命名';
    /* 台标加载失败时换成占位图标，而不是留一个空白灰块：
       用 onerror 把 <img> 换成文本节点，避免 broken image 一直占位。 */
    var logo;
    var lu = liveLogoUrl(ch.logo);
    if (lu){
      logo = '<img class="lv-logo" src="' + esc(lu) + '" alt="" loading="lazy" ' +
             'referrerpolicy="no-referrer" onerror="liveLogoFail(this)">';
    } else {
      logo = '<div class="lv-logo ph">' + icon('tv') + '</div>';
    }
    var playing = (window.__livePlayingUrl && window.__livePlayingUrl === ch.url) ? ' on' : '';
    /* 校验结果：绿点可用 / 红点失效 / 无点 = 未校验。
       失效行加 .bad：名字置灰加删除线、播放箭头变淡，一眼能从长列表里认出来。 */
    var ck = liveChkOf(sub ? sub.id : '', ch.url);
    var dotCls = !ck ? '' : (ck.ok ? ' ok' : ' bad');
    var rowCls = (ck && !ck.ok) ? ' bad' : '';
    var tip = ck ? (ck.ok ? ('可用 ' + ck.ms + 'ms' + (ck.note ? ' · ' + ck.note : ''))
                          : ('失效：' + (ck.note || '未知'))) : '';
    return '<div class="lv-ch' + playing + rowCls + '" data-chplay="1" data-churl="' + esc(ch.url) +
           '" data-chname="' + esc(name) + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + '>' +
        logo +
        '<div class="lv-chname"><span class="lv-dot' + dotCls + '"></span>' + esc(name) + '</div>' +
        '<div class="lv-chplay">' + icon('play') + '</div>' +
      '</div>';
  }

  function liveChHeadHtml(sub){
    var cache = loadLiveChCache();
    var n = (cache[sub.url] || []).length;
    return '<div class="sm-head">' +
        /* 返回按钮做成纯图标放在标题左边：
           文案「‹ 返回订阅」占了一整行的宽度，而它只是回上一级，
           挤掉的却是标题和刷新按钮的位置。 */
        '<button class="sm-ib lv-backicon" data-subback="1" title="返回订阅">' +
          iconSvg('back') + '</button>' +
        '<div class="srctitle" style="flex:1;min-width:0;overflow:hidden;' +
          'text-overflow:ellipsis;white-space:nowrap">' +
          esc(liveSubDisplayName(sub)) + '</div>' +
        '<button class="sm-ib" data-subhist="1" title="观看历史">' + iconSvg('history') + '</button>' +
        '<button class="sm-ib" data-subrefresh="' + esc(sub.id) + '" title="刷新">⟳</button>' +
      '</div>' +
      /* 搜索框 + 「仅可用」同一行：筛选是搜索的补充（搜到一堆再筛能看的），
         放同一行比单独占一行更紧凑，也少一层视觉层级。
         「仅失效」已按需求删除 —— 排查坏源是低频操作，不值得常驻占位；
         需要看失效源时点掉「仅可用」就是全部。 */
      '<div class="lv-searchrow">' +
        '<div class="lv-search">' +
          '<span class="sic">' + icon('search') + '</span>' +
          /* type 必须是 text：用 search 时 WebView 会额外渲染一个原生清除按钮（蓝色 ×），
             与下面自定义的灰色 ✕ 重复，界面上会出现两个叉（b229 修的）。
             自定义按钮存在的原因见下面注释（常驻 DOM 避免丢焦点）。 */
          '<input id="liveSearchIn" type="text" placeholder="搜索频道名或分组" ' +
            'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ' +
            'value="' + esc(liveSearchKw) + '">' +
          /* 清除按钮常驻 DOM，只用 display 控制显隐：
             若按需增删节点，搜索时就需要重建 head，<input> 被换掉会丢焦点。 */
          '<span class="sclr" data-searchclear="1" style="display:' +
            (liveSearchKw ? '' : 'none') + '">' + icon('close') + '</span>' +
        '</div>' +
        '<button class="lv-filter' + (liveChkFilter === 'ok' ? ' on' : '') +
          '" data-chkfilter="ok">仅可用</button>' +
      '</div>';
  }

  /* ---------- 渲染入口：接管整个直链页 ----------
     合并页把「直播订阅」和「直链」两段上下排在同一页里：
     原来靠顶部分段按钮二选一，用户要切来切去看两边的条目。
     点某个订阅仍走整页切换（liveView='ch'），返回键回合并页。 */
  function renderLivePage(){
    if (!liveBodyEl) return;

    var headHtml, bodyHtml;
    if (liveView === 'ch'){
      var sub = liveFindSub(liveCurSub);
      if (!sub){
        /* 订阅已被删除：回合并页，别停在空频道页 */
        liveView = 'subs';
        headHtml = liveHeadHtml();
        bodyHtml = liveSubsBodyHtml() + liveBodyHtml();
      } else {
        headHtml = liveChHeadHtml(sub);
        bodyHtml = liveChBodyHtml(sub);
      }
    } else {
      headHtml = liveHeadHtml();
      bodyHtml = liveSubsBodyHtml() + liveBodyHtml();
    }

    if (liveHeadEl) setHtml(liveHeadEl, headHtml, '07-subscribe:635');
    setHtml(liveBodyEl, bodyHtml, '07-subscribe:636');
    /* 列表重绘后旧的「更多」菜单必须收起：
       它按 fixed 坐标贴在被重绘掉的旧按钮位置，会悬在空白处。 */
    if (liveMenuFor) liveSubMenuClose();
    bindLive();
    bindLiveSearch();
  }

  /* 只重绘频道区，不动 head。
     搜索时每敲一个字符都要刷新结果，若连 head 一起重建，<input> 会被替换成
     新节点 —— 焦点丢失、光标归零，连续输入直接断掉。 */
  function liveRenderChBody(){
    if (!liveBodyEl) return;
    var sub = liveFindSub(liveCurSub);
    if (!sub) return;
    setHtml(liveBodyEl, liveChBodyHtml(sub), '07-subscribe:651');
    liveBodyEl.scrollTop = 0;
  }

  /* 搜索框输入绑定。head 会被整体重建，所以每次渲染后重绑；
     用 oninput 赋值（不是 addEventListener）避免监听器累积。 */
  function bindLiveSearch(){
    var inp = liveHeadEl && liveHeadEl.querySelector('#liveSearchIn');
    if (!inp) return;
    inp.oninput = function(){
      liveSearchKw = String(inp.value || '');
      /* 只切清除按钮显隐 + 重绘结果区，绝不碰 <input> 本身，否则失焦断输入 */
      var clr = liveHeadEl.querySelector('[data-searchclear]');
      if (clr) clr.style.display = liveSearchKw ? '' : 'none';
      liveRenderChBody();
    };
    inp.onkeydown = function(ev){
      /* 回车收起键盘，方便直接点结果 */
      if (ev.keyCode === 13){ try { inp.blur(); } catch (e) {} }
    };
  }

  function liveFindSub(id){
    var subs = loadLiveSubs();
    for (var i = 0; i < subs.length; i++) if (subs[i].id === id) return subs[i];
    return null;
  }

  /**
   * 按频道 URL 反查它属于哪个直播订阅（b254）。
   *
   * <h3>为什么需要这个</h3>
   * 原来「选台」抽屉用 {@code liveCurSub} 决定列哪个订阅的频道，而
   * {@code liveCurSub} 的语义是「用户正在浏览哪个订阅的频道列表」，
   * 只在点击订阅卡片（data-subopen）时才被赋值。
   * 于是从观看历史、搜索结果、另一个订阅的列表等入口起播时，
   * {@code liveCurSub} 还停在上次浏览的订阅上 ——
   * 抽屉就列出了**别的订阅**的频道（表现为「播放 JJ斗地主，选台里全是 Twitch 主播」）。
   *
   * <p>这里按 URL 全局反查，得到真正拥有该频道的订阅。
   *
   * @return 命中的订阅 id；找不到返回 null
   */
  function liveFindSubByChUrl(url){
    var u = liveNormUrl(url);
    if (!u) return null;
    var subs = loadLiveSubs();
    /* loadLiveChCache() 每次都读 localStorage + JSON.parse，不能放进循环：
       几个订阅 × 上千条频道时会解析多次整表。只读一次。 */
    var cache = loadLiveChCache();
    for (var i = 0; i < subs.length; i++){
      var list = cache[subs[i].url] || [];
      for (var j = 0; j < list.length; j++){
        if (liveNormUrl(list[j].url) === u) return subs[i].id;
      }
    }
    return null;
  }

  /* 播放频道：与直链一致，HLS 走本机代理，其它直连。
     subId（b255）：频道所属订阅 id。调用点如果知道就直接传，
     比事后按 URL 反查可靠 —— 反查依赖「缓存里有这条 URL 且规范化后完全相等」，
     而 URL 可能有尾斜杠/大小写/参数顺序差异，反查失败就退回错误订阅。 */
  function livePlayChannel(url, name, subId){
    var u = liveNormUrl(url);
    if (!u) return;
    if (!/^https?:\/\//i.test(u)){
      toastMsg('暂不支持该协议：' + u.split(':')[0]);
      return;
    }
    window.__livePlayingUrl = url;
    /* 校正 liveCurSub（「选台」抽屉按它决定列哪个订阅的频道）。
       两级来源：
         1) 调用点直接传 subId —— 最可靠，调用方本来就知道自己在哪个订阅里点的；
         2) 退回按 URL 反查 —— 兼容没改造的调用点（如观看历史、直链）。
       早先只有「点订阅卡进列表」才赋值，从其它入口起播会留着上一个订阅，
       表现为「播放 A 源，选台里却是 B 源的频道」。 */
    try {
      var hitSub = subId || liveFindSubByChUrl(url);
      if (hitSub && hitSub !== liveCurSub){
        __store.set('liveCurSub', hitSub);
        var hs = liveFindSub(hitSub);
        if (hs) liveCurSubName = liveSubDisplayName(hs);
      }
    } catch (e) {}
    /* 记一笔观看历史（按当前订阅分桶）。
       只在真正起播时记，而不是在「列表渲染/鼠标划过」时记，
       否则历史会被浏览行为污染。订阅已不存在时 liveCurSub 为空，跳过。

       必须把台标一起带进去：本函数只收到 (url, name)，没有 logo，
       早先直接 push {url, name} 导致历史里所有频道都退化成 📺 占位 ——
       即使源里明明有台标。这里回查一次频道表补全 logo，
       查不到再退回空值（此时才用占位图）。 */
    try {
      if (liveCurSub){
        var hiSub = liveFindSub(liveCurSub);
        var hiCh = { url: url, name: name || '', logo: '' };
        if (hiSub){
          var hiGrps = liveChannelGroups(hiSub);
          for (var gi = 0; gi < hiGrps.length && !hiCh.logo; gi++){
            var gchs = hiGrps[gi].chs;
            for (var ci = 0; ci < gchs.length; ci++){
              if (gchs[ci].url === url){
                /* name 为空时用频道表里的名字兜底，避免历史里显示「未命名」 */
                if (!hiCh.name) hiCh.name = gchs[ci].name || '';
                hiCh.logo = gchs[ci].logo || '';
                break;
              }
            }
          }
        }
        liveHistPush(liveCurSub, hiCh);
      }
    } catch (e) {}
    /* 同 livePlayById：直连优先，stall 后兜底切代理。
       不能靠 URL 后缀判断是否 HLS —— 直播源里 /bilibili/35、/huya/483917
       这类不带 .m3u8 的地址实际都是 HLS 清单接口。 */
    /* b201：与直链一致 —— 订阅频道里也可能配的是点播源，交给时长自动判定。 */
    liveMarkAutoResolve();
    playPeakSource(
      { url: u, viewkey: '', type: liveIsHls(u) ? 'm3u8' : '' },
      { title: name || '直播', live: true }
    );
    /* 高亮当前播放行，让用户知道点到哪一条 */
    try {
      var rows = liveBodyEl.querySelectorAll('.lv-ch');
      for (var i = 0; i < rows.length; i++){
        if (rows[i].getAttribute('data-churl') === url) rows[i].classList.add('on');
        else rows[i].classList.remove('on');
      }
    } catch (e) {}
  }

  /* ---------- 直播观看历史 ----------
     按「订阅 id」分桶存最近看过的频道，每个订阅最多留 60 条。
     为什么不复用全局的 sp_history_v1：那张表是影视点播专用的
     （带集数/进度/线路），直播没有「看到第几分钟」这回事，
     混进去会污染首页历史、也让「继续播放」逻辑难以判断。
     键里带订阅 id：删掉订阅时能连带清掉，不会留下孤儿记录。 */
  var LIVE_HIST_KEY = 'sp_live_hist_v1';
  var LIVE_HIST_MAX = 60;

  function liveHistLoad(){
    try {
      var o = lsGet(LIVE_HIST_KEY, null);
      if (!o || typeof o !== 'object' || (o instanceof Array)) return {};
      return o;
    } catch (e) { return {}; }
  }
  function liveHistSave(o){
    try { lsSet(LIVE_HIST_KEY, o); } catch (e) {}
  }
  /* 记录一次观看。name/url 直接写快照：频道可能在下一次刷新后
     从播放列表里消失，但用户的历史里仍应显示当时看的是什么。 */
  function liveHistPush(subId, ch){
    if (!subId || !ch || !ch.url) return;
    var all = liveHistLoad();
    var list = all[subId];
    if (!list || list.length === undefined) list = [];
    /* 同一地址只留一条，重复观看顶到最前 */
    for (var i = list.length - 1; i >= 0; i--){
      if (list[i].url === ch.url) list.splice(i, 1);
    }
    list.unshift({ url: ch.url, name: ch.name || '', logo: ch.logo || '', time: Date.now() });
    if (list.length > LIVE_HIST_MAX) list = list.slice(0, LIVE_HIST_MAX);
    all[subId] = list;
    liveHistSave(all);
  }
  function liveHistOf(subId){
    var all = liveHistLoad();
    var list = all[subId];
    return (list && list.length !== undefined) ? list : [];
  }
  function liveHistClear(subId){
    var all = liveHistLoad();
    delete all[subId];
    liveHistSave(all);
  }

  /* 历史弹窗：只列当前订阅看过的频道，点击即播。
     用 openDlg 而不是自定义浮层：与添加/编辑弹窗同一套遮罩与关闭行为，
     返回键也能正常关掉（handleBack 的弹窗优先级已覆盖）。 */
  function liveHistOpen(){
    var sub = liveFindSub(liveCurSub);
    if (!sub){ toastMsg('订阅已不存在'); return; }
    var list = liveHistOf(sub.id);
    var h = '';
    if (!list.length){
      h = '<div class="srctip" style="text-align:center;padding:24px 12px">' +
          '这个订阅还没有观看记录<br>看过的频道会出现在这里</div>';
    } else {
      h = '<div class="lv-histlist">';
      for (var i = 0; i < list.length; i++){
        var it = list[i];
        var ck = liveChkOf(sub.id, it.url);
        var dot = !ck ? '' : (ck.ok ? ' ok' : ' bad');
        var lu = liveLogoUrl(it.logo);
        /* 有台标就用台标（历史里存了 logo 快照）。
           没台标时不再千篇一律用 📺：那个 emoji 长得像「电视剧」图标，
           在一列直播频道里既没有区分度也容易被误认为类型标记。
           改成「首字 + 按名字取的稳定色」，一眼能认出是哪个台。 */
        var logo = lu
          ? '<img class="lv-histlogo" src="' + esc(lu) + '" alt="" loading="lazy" ' +
            'referrerpolicy="no-referrer" onerror="liveLogoFail(this)">'
          : '<div class="lv-histlogo ph" style="background:' + esc(liveNameHue(it.name)) + '">' +
            esc(liveInitial(it.name)) + '</div>';
        h += '<button class="lv-histrow" data-histplay="' + esc(it.url) +
             '" data-histname="' + esc(it.name || '') + '">' +
             logo +
             '<span class="lv-histmain">' +
               '<span class="lv-histname"><span class="lv-dot' + dot + '"></span>' +
                 esc(it.name || '未命名') + '</span>' +
               '<span class="lv-histtime">' + esc(liveHistTime(it.time)) + '</span>' +
             '</span>' +
             '<span class="lv-histplay">' + icon('play') + '</span>' +
           '</button>';
      }
      h += '</div>';
    }
    /* 点击委托：openDlg 的 dlgBodyEl 是复用的，不能每次 addEventListener
       （会叠加出多次触发）。这里用 onclick 覆盖赋值，与 liveHeadEl 的处理一致。 */
    if (dlgBodyEl){
      dlgBodyEl.onclick = function(ev){
        var t = ev.target;
        if (!t || !t.closest) return;
        var row = t.closest('[data-histplay]');
        if (!row) return;
        var u = row.getAttribute('data-histplay');
        var nm = row.getAttribute('data-histname');
        closeDlg();
        /* 历史弹窗是从某个订阅打开的，sub 变量就在闭包作用域里，
           直接把订阅 id 传下去，不必让 livePlayChannel 再去反查 URL。 */
        livePlayChannel(u, nm, sub && sub.id);
      };
    }
    openDlg('观看历史 · ' + liveSubDisplayName(sub), h, {
      buttons: list.length ? [
        /* 按钮点击会先 closeDlg 再执行 fn，所以这里清完要重新打开弹窗，
           否则用户点「清空记录」只看到弹窗消失、不知道是否生效。 */
        { t: '清空记录', side: 'l', fn: function(){
            liveHistClear(sub.id);
            liveHistOpen();
          } },
        { t: '关闭', side: 'r', fn: function(){} }
      ] : [
        { t: '关闭', side: 'r', fn: function(){} }
      ]
    });
  }

  /* 频道名的首字（用于无台标时的占位块）。
     中文名取第一个汉字，英文名取首字母大写；都取不到时用「·」。 */
  function liveInitial(name){
    var t = String(name || '').trim();
    if (!t) return '·';
    var c = t.charAt(0);
    return /[a-z]/.test(c) ? c.toUpperCase() : c;
  }
  /* 按名字算一个稳定的色相：同名永远同色，不同名不同色。
     用简单字符串哈希，不追求均匀，只要稳定且视觉上有区分即可。
     饱和度/亮度固定，保证三种主题下白字都读得清。 */
  function liveNameHue(name){
    var t = String(name || '');
    var h = 0;
    for (var i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 360;
    return 'hsl(' + h + ',46%,38%)';
  }

  /* 历史条目时间：今天显示时分，更早显示月/日 */
  function liveHistTime(ts){
    if (!ts) return '';
    var d = new Date(ts);
    var now = new Date();
    function p2(n){ return n < 10 ? ('0' + n) : ('' + n); }
    var sameDay = d.getFullYear() === now.getFullYear() &&
                  d.getMonth() === now.getMonth() &&
                  d.getDate() === now.getDate();
    if (sameDay) return '今天 ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }

  /* ---------- 合并的「添加」弹窗 ----------
     直播订阅与直链原来是两个独立弹窗、各自一个 ＋ 入口。
     合并页只留一个 ＋，所以弹窗顶部放一个模式切换，
     切到哪边就显示哪边的字段（订阅要「播放列表地址」，直链要「播放地址」）。 */
  var liveAddMode = 'sub';    /* 'sub' 直播订阅 | 'manual' 直链 */

  function liveAddOpen(mode){
    liveAddMode = (mode === 'manual') ? 'manual' : 'sub';
    openDlg('添加', liveAddDlgHtml(''), {
      buttons: [
        { t: '取消', side: 'l', fn: function(){} },
        { t: liveAddSubmitText(), pri: true, side: 'r', fn: liveAddSubmit }
      ]
    });
    liveAddBindSeg();
  }

  function liveAddSubmitText(){
    return liveAddMode === 'manual' ? '保存直链' : '添加并抓取';
  }

  /* 弹窗内容：模式切换 + 对应表单。errText 非空时在底部显示红色提示。 */
  function liveAddDlgHtml(errText, keepName, keepUrl, manualUrl){
    var isManual = (liveAddMode === 'manual');
    var h = '<div class="lv-seg" style="margin-bottom:12px">' +
        '<button type="button" class="' + (isManual ? '' : 'on') +
          '" data-addmode="sub">直播</button>' +
        '<button type="button" class="' + (isManual ? 'on' : '') +
          '" data-addmode="manual">直链</button>' +
      '</div>';
    if (!isManual){
      h += '<div class="sf-field"><label>名称（可留空）</label>' +
        '<input id="liveSubName" placeholder="例如：我的直播源" value="' +
          esc(keepName || '') + '"></div>' +
        '<div class="sf-field"><label>订阅源地址</label>' +
        /* 用 textarea 与直链的「播放地址」保持一致：
           同一个弹窗里两种模式长得一样，切换时不会有「换了个控件」的割裂感；
           m3u 地址也常带一长串参数，textarea 能换行显示、便于核对。 */
        '<textarea id="liveSubUrl" style="min-height:88px" ' +
          'autocapitalize="off" autocorrect="off" spellcheck="false" ' +
          'placeholder="https://…/live.m3u">' + esc(keepUrl || '') + '</textarea>' +
        '<div class="sf-hint' + (errText ? ' err' : '') + '">' +
          esc(errText || '支持 m3u / m3u8 订阅源；GBK 编码也能识别') + '</div></div>';
    } else {
      h += '<div class="sf-field"><label>名称（可留空，自动取地址末段）</label>' +
        '<input id="liveName" placeholder="例如：CCTV-9 纪录" value="' +
          esc(keepName || '') + '"></div>' +
        '<div class="sf-field"><label>播放地址</label>' +
        '<textarea id="liveUrl" style="min-height:88px" ' +
          'placeholder="https://example.com/live.m3u8">' +
          esc(manualUrl || keepUrl || '') + '</textarea>' +
        '<div class="sf-hint' + (errText ? ' err' : '') + '">' +
          esc(errText || '支持 m3u8（HLS 直播/点播）与 mp4 等直链。') +
        '</div>' +
        /* liveSave 的校验失败会往这个节点写原因（它按 id 找）。
           直链是「校验留在弹窗内提示」的交互，不需要重开弹窗。 */
        '<div class="sf-hint err" id="liveEditMsg"></div></div>';
    }
    return h;
  }

  /* 模式切换按钮的绑定。openDlg 是整段替换 innerHTML，
     所以每次打开/切换后都要重新绑一次。 */
  function liveAddBindSeg(){
    var body = dlgBodyEl;
    if (!body) return;
    var btns = body.querySelectorAll('[data-addmode]');
    for (var i = 0; i < btns.length; i++){
      btns[i].addEventListener('click', (function(b){
        return function(){
          var m = b.getAttribute('data-addmode');
          if (m === liveAddMode) return;
          /* 切换模式时保留用户已经填的名称/地址，避免来回切要重打一遍。
             订阅与直链的地址字段语义不同，只把名称带过去。 */
          var nameEl = body.querySelector('#liveSubName') || body.querySelector('#liveName');
          var keepName = nameEl ? String(nameEl.value || '') : '';
          liveAddMode = (m === 'manual') ? 'manual' : 'sub';
          if (dlgBodyEl) setHtml(dlgBodyEl, liveAddDlgHtml('', keepName, ''), '07-subscribe:957');
          dlgSetButtons([
            { t: '取消', side: 'l', fn: function(){} },
            { t: liveAddSubmitText(), pri: true, side: 'r', fn: liveAddSubmit }
          ]);
          liveAddBindSeg();
        };
      })(btns[i]));
    }
  }

  /* 统一提交：按当前模式分发。校验失败时带错误重开弹窗
     （openDlg 的按钮是「先 closeDlg 再调 fn」，写回隐藏节点用户看不见）。 */
  function liveAddSubmit(){
    if (liveAddMode === 'manual'){ liveSave(''); return; }
    liveSubAddSubmit();
  }

  /* ---------- 添加 / 刷新 / 删除订阅 ----------
     liveSubAdd 现在只承担「带错误原因重开弹窗」的职责：
     真正的内容与模式切换在 liveAddDlgHtml 里，两个入口共用同一个弹窗。 */
  function liveSubAdd(errText, keepName, keepUrl){
    liveAddMode = 'sub';
    openDlg('添加', liveAddDlgHtml(errText, keepName, keepUrl), {
      buttons: [
        { t: '取消', side: 'l', fn: function(){} },
        { t: liveAddSubmitText(), pri: true, side: 'r', fn: liveAddSubmit }
      ]
    });
    liveAddBindSeg();
  }

  /* 提交校验。
     注意 dlgSetButtons 的行为是「先 closeDlg 再调用 fn」，所以这里读到的输入框
     实际上是已隐藏 DOM 里的值 —— 可以读到，但写回提示用户看不见。
     因此校验失败时重新 openDlg（带上错误文案与已填内容），而不是往隐藏节点写提示；
     否则表现就是「点了没反应」。 */
  function liveSubAddSubmit(){
    var ni = document.getElementById('liveSubName');
    var ui = document.getElementById('liveSubUrl');
    var name = ni ? String(ni.value || '').trim() : '';
    var raw = ui ? String(ui.value || '').trim() : '';
    var url = liveNormUrl(raw);

    if (!url){ liveSubAdd('请填写播放列表地址', name, raw); return; }
    if (!/^https?:\/\//i.test(url)){ liveSubAdd('只支持 http(s) 地址', name, raw); return; }

    var subs = loadLiveSubs();
    for (var i = 0; i < subs.length; i++){
      if (subs[i].url === url){ liveSubAdd('这个订阅已经在列表里了', name, raw); return; }
    }

    setStatus('正在抓取并解析订阅…');
    liveFetch(url, function(data, e){
      if (!data){
        /* 失败时把表单重新弹出，带上原因，避免用户重复填地址 */
        liveSubAdd('抓取失败：' + (e || '未知错误'), name, raw);
        return;
      }
      var s = {
        id: 's_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
        name: name,
        url: url,
        addedAt: Date.now(),
        lastFetch: 0,
        total: 0,
        groups: []
      };
      subs.push(s);
      saveLiveSubs(subs);
      liveApplyFetch(s.id, data);
      renderLivePage();
      setStatus('已添加，共 ' + (data.total || 0) + ' 个频道');
    });
  }

  function liveSubRefresh(id){
    var s = liveFindSub(id);
    if (!s) return;
    setStatus('正在刷新「' + liveSubDisplayName(s) + '」…');
    liveFetch(s.url, function(data, e){
      if (!data){
        /* b123：刷新失败原本只写日志，处于频道列表页时用户看不到任何反馈，
           以为点了没反应。这里明确报出来。 */
        setStatus('刷新失败：' + (e || '未知错误'), true);
        return;
      }
      liveApplyFetch(id, data);
      renderLivePage();
      setStatus('已更新，共 ' + (data.total || 0) + ' 个频道');
    });
  }

  /* ---------- 直播源校验 ----------
     原生侧 LiveCheckBridge 并发 6 逐个探「清单 + 首个分片」，通过
     window.__liveCheckCb(jobId, json) 回报进度与结果。 */

  window.__liveCheckCb = function(jobId, jsonText){
    /* 正常批次，或「已停止但仍在收尾」的批次（收下它补发的已完成结果）。
       其余一律丢弃（旧批次回调不该污染当前界面）。 */
    var jb = null;
    if (liveChkJob && liveChkJob.jobId === jobId) jb = liveChkJob;
    else if (liveChkDrainingJob && liveChkDrainingJob.jobId === jobId) jb = liveChkDrainingJob;
    if (!jb) return;
    var d = null;
    try { d = JSON.parse(jsonText); } catch (e) { return; }
    if (!d) return;

    if (d.type === 'progress'){
      /* 用 typeof 判 0：d.total 可能是 0（空批次），
         用 || 会把 0 当成假值而回退到旧值，显示错误的 N。 */
      if (typeof d.done === 'number') jb.done = d.done;
      if (typeof d.total === 'number' && d.total > 0) jb.total = d.total;
      if (typeof d.ok === 'number') jb.ok = d.ok;
      if (typeof d.fail === 'number') jb.fail = d.fail;
      jb.phase = 'running';
      /* 已停止的批次不再刷进度条（进度条已被「已停止」文案接管） */
      if (!jb.stopped) liveChkProgressRender();
      return;
    }
    if (d.type === 'result'){
      var map = liveChkMap(jb.subId);
      var items = d.items || [];
      for (var i = 0; i < items.length; i++){
        var it = items[i];
        if (!it || !it.url) continue;
        map[it.url] = { ok: !!it.ok, ms: it.ms || 0, note: it.note || '', code: it.code || 0 };
      }
      /* 数据立刻写进 map（保证「停止」时已测的都在），但渲染做 250ms 节流：
         原生侧边测边发，若每批都重建整棵列表（449 行 HTML），
         滚动会明显掉帧、指示灯反而看着一卡一卡的。 */
      liveChkResultSave();
      liveChkRenderThrottled();
      return;
    }
    if (d.type === 'cancelled'){
      /* 原生侧确认取消：补发的结果已在前面收进 map，
         这里清掉收尾窗口，界面回到「已停止」态。 */
      if (jb.__stopTimer){ clearTimeout(jb.__stopTimer); jb.__stopTimer = null; }
      if (liveChkDrainingJob === jb) __store.set('liveChkDrainingJob', null);
      if (liveChkJob === jb) __store.set('liveChkJob', null);
      if (liveChkTimer){ clearInterval(liveChkTimer); __store.set('liveChkTimer', null); }
      liveChkProgressRender();
      liveRenderChBody();
      return;
    }
    if (d.type === 'done'){
      /* 用 jb 而不是 liveChkJob：停止收尾期间 liveChkJob 可能已被新批次占用 */
      var job = jb;
      if (job.__stopTimer){ clearTimeout(job.__stopTimer); job.__stopTimer = null; }
      if (liveChkDrainingJob === job) __store.set('liveChkDrainingJob', null);
      if (liveChkJob === job) __store.set('liveChkJob', null);
      if (liveChkTimer){ clearInterval(liveChkTimer); __store.set('liveChkTimer', null); }
      /* 已停止的批次不再写「校验完成」结论，避免把「已停止」覆盖掉 */
      if (job.stopped){
        liveChkProgressRender();
        liveRenderChBody();
        return;
      }
      var okN = d.ok || 0, failN = d.fail || 0;
      /* 文案统一以「订阅 · 分组」开头：同时有多个订阅时，
         不带范围名根本看不出这条结论属于谁。 */
      var scope = liveChkScopeLabel(job);
      if (d.error){
        liveChkSummary = scope + '：校验失败 ' + d.error;
        setStatus(liveChkSummary, true);
        liveChkScheduleSummaryClear(0);      /* 失败要留着看，不自动消失 */
      } else if (failN > 0){
        liveChkSummary = scope + '：' + okN + ' 可用，' + failN + ' 失效（可点「只看失效」）';
        setStatus(scope + '：' + okN + ' 可用，' + failN + ' 失效', true);
        liveChkScheduleSummaryClear(3000);   /* 3 秒后自动消失 */
      } else {
        liveChkSummary = scope + '：' + okN + ' 个全部可用';
        setStatus(liveChkSummary);
        liveChkScheduleSummaryClear(3000);
      }
      /* 正常跑完 = 范围内全部有结论了，清掉续传状态，
         否则进度条上会一直挂着一个「继续（剩 0）」的按钮。 */
      var restAfter = liveChkResume ? liveChkRemaining(liveChkResume).length : 0;
      if (restAfter === 0) __store.set('liveChkResume', null);
      /* 收尾立刻落盘：这时用户很可能马上退出 App，
         节流的 1.5 秒窗口里退出就丢最后一批结果。 */
      liveChkResultSaveNow();
      liveChkProgressRender();
      liveRenderChBody();
      return;
    }
  };

  /* ---------- 订阅卡片的「更多」菜单 ----------
     刷新 / 校验 / 编辑 / 删除四个动作收进这里。
     原来四个独立图标按钮横向排开，卡片右半部分被占满，
     订阅名一长就只剩省略号。
     用 fixed 定位贴着触发按钮的下方展开，不改变卡片高度。 */
  var liveMenuFor = null;      /* 当前展开的订阅 id， = 未展开 */
  __store.def('liveMenuFor', 'live', liveMenuFor, function(){ return liveMenuFor; }, function(v){ liveMenuFor = v; });

  function liveSubMenuToggle(id){
    __store.set('liveMenuFor', (liveMenuFor === id) ? null : id);
    liveSubMenuRender();
  }

  function liveSubMenuRender(){
    var host = document.getElementById('liveMenuHost');
    if (!host) return;
    if (!liveMenuFor){ setHtml(host, '', '07-subscribe:1162'); return; }
    var sub = liveFindSub(liveMenuFor);
    if (!sub){ __store.set('liveMenuFor', null); setHtml(host, '', '07-subscribe:1164'); return; }
    /* 贴着触发按钮定位：按钮可能已滚出视口，取不到就退回居中顶部。 */
    var btn = liveBodyEl ? liveBodyEl.querySelector('[data-submore="' + liveMenuFor + '"]') : null;
    var r = btn ? btn.getBoundingClientRect() : null;
    var right = r ? Math.max(8, window.innerWidth - r.right) : 12;
    var top = r ? (r.bottom + 6) : 80;
    setHtml(host, '<div class="sm-menu" style="right:' + right + 'px;top:' + top + 'px;' +
        'left:auto;min-width:132px">' +
        '<button data-submenuact="refresh">刷新频道</button>' +
        '<button data-submenuact="check">校验全部</button>' +
        '<button class="del" data-submenuact="del">删除</button>' +
      '</div>', '07-subscribe:1170');
  }

  /* 点击菜单外部收起 */
  function liveSubMenuClose(){ if (liveMenuFor){ __store.set('liveMenuFor', null); liveSubMenuRender(); } }

  function liveSubMenuDo(act){
    var id = liveMenuFor;
    liveSubMenuClose();
    if (!id) return;
    if (act === 'refresh'){ liveSubRefresh(id); return; }
    if (act === 'check'){ liveChkAllOfSub(id); return; }
    if (act === 'edit'){ liveSubEdit(id); return; }
    if (act === 'del'){ liveSubDel(id); return; }
  }

  /* 编辑订阅：改名称与订阅源地址。改完若地址变了，
     已缓存的频道表与校验结论都作废（它们对应的是旧地址的内容）。 */
  function liveSubEdit(id){
    var s = liveFindSub(id);
    if (!s){ setStatus('该订阅已不存在', true); return; }
    openDlg('编辑订阅',
      '<div class="sf-field"><label>名称（可留空）</label>' +
        '<input id="liveSubName" placeholder="例如：我的直播源" value="' +
          esc(s.name || '') + '"></div>' +
      '<div class="sf-field"><label>订阅源地址</label>' +
        '<textarea id="liveSubUrl" style="min-height:88px" ' +
          'autocapitalize="off" autocorrect="off" spellcheck="false">' +
          esc(s.url) + '</textarea>' +
        '<div class="sf-hint">改地址后需要重新抓取频道表，旧地址的校验结论会一并清除。</div></div>' +
      '<div class="sf-hint err" id="liveEditMsg"></div>',
      { buttons: [
        { t: '取消', side: 'l', fn: function(){} },
        { t: '保存', pri: true, side: 'r', fn: function(){ liveSubEditSave(id); } }
      ] });
  }

  function liveSubEditSave(id){
    var ni = document.getElementById('liveSubName');
    var ui = document.getElementById('liveSubUrl');
    var msg = document.getElementById('liveEditMsg');
    var s = liveFindSub(id);
    if (!s) return;
    var name = ni ? String(ni.value || '').trim() : '';
    var raw = ui ? String(ui.value || '').trim() : '';
    var url = liveNormUrl(raw);
    function err(t){ if (msg){ msg.textContent = t; msg.className = 'sf-hint err'; } }
    if (!url){ err('请填写订阅源地址'); return; }
    if (!/^https?:\/\//i.test(url)){ err('只支持 http(s) 地址'); return; }
    /* 地址不能和别的订阅重复（改的是自己时跳过自己） */
    var subs = loadLiveSubs();
    for (var i = 0; i < subs.length; i++){
      if (subs[i].id !== id && subs[i].url === url){ err('这个地址已经被别的订阅用了'); return; }
    }
    var urlChanged = (url !== s.url);
    for (var j = 0; j < subs.length; j++){
      if (subs[j].id !== id) continue;
      subs[j].name = name;
      subs[j].url = url;
      /* 换地址 → 旧内容失效：清频道总量与分组，等重新抓取 */
      if (urlChanged){
        subs[j].total = 0;
        subs[j].groups = [];
        subs[j].lastFetch = 0;
      }
      break;
    }
    saveLiveSubs(subs);
    if (urlChanged){
      /* 旧地址的频道缓存与校验结论都要清掉，否则会拿旧数据当新地址的结果 */
      try {
        var cache = loadLiveChCache();
        delete cache[s.url];
        saveLiveChCache(cache);
      } catch (e) {}
      try {
        delete liveChkResult[id];
        liveChkResultSaveNow();
      } catch (e) {}
      if (liveChkResume && liveChkResume.subId === id) __store.set('liveChkResume', null);
      if (liveChkSummary && liveChkResume === null) liveChkSummary = '';
    }
    closeDlg(true);
    renderLivePage();
    setStatus(urlChanged ? '已保存，正在重新抓取…' : '已保存');
    if (urlChanged) liveSubRefresh(id);
  }

  /* 校验某个订阅的全部频道。订阅卡片上的图标按钮与源内旧入口都走这里。
     不用 liveCurSub：卡片按钮在任何页面都可能被点到，
     依赖当前选中订阅会校验错对象。 */
  function liveChkAllOfSub(subId){
    var sb = liveFindSub(subId);
    if (!sb){ setStatus('该订阅已不存在', true); return; }
    var cache2 = loadLiveChCache();
    var all = cache2[sb.url] || [];
    if (!all.length){
      setStatus('该订阅还没有频道数据，先点刷新', true);
      return;
    }
    var us = [];
    for (var ai = 0; ai < all.length; ai++) us.push(all[ai].url);
    liveStartCheck(us, sb.id, '', '全部 ' + all.length + ' 个');
  }

  /* 发起校验。targets = 频道数组；grpKey 非空表示这是「校验本组」，用于按钮文案回显 */
  /* 校验范围的可读名称：订阅源名 + 分组名。
     进度条和结论前面都带它，否则同时有多个订阅时，
     用户看不出「这行进度到底是在校验谁」。 */
  function liveChkScopeLabel(job){
    if (!job) return '校验';
    var sub = liveFindSub(job.subId);
    var subName = sub ? liveSubDisplayName(sub) : '';
    var grpName = job.label || '';
    if (subName && grpName) return subName + ' · ' + grpName;
    if (grpName) return grpName;
    if (subName) return subName;
    return '校验';
  }

  /* 校验范围的指纹：订阅 + 分组 + URL 集合（排序后取长度与首尾，
     不逐字符拼接几万个地址，够用且便宜）。 */
  function liveChkSig(subId, grpKey, urls){
    var n = urls.length;
    if (!n) return String(subId) + '|' + String(grpKey) + '|0';
    return String(subId) + '|' + String(grpKey) + '|' + n + '|' +
           String(urls[0]).slice(0, 40) + '|' + String(urls[n - 1]).slice(0, 40);
  }

  /* 上次校验里还没拿到结论的 URL。 */
  function liveChkRemaining(job){
    if (!job || !job.urls) return [];
    var map = liveChkMap(job.subId);
    var out = [];
    for (var i = 0; i < job.urls.length; i++){
      var u = job.urls[i];
      if (!map[u]) out.push(u);
    }
    return out;
  }

  /* 继续未完成的校验：只补测没有结论的部分。 */
  function liveChkResumeRun(){
    var r = liveChkResume;
    if (!r){ setStatus('没有可继续的校验', true); return; }
    /* 还在跑（未停止）就别开第二批：这时点继续应当无效，
       否则会把正在跑的批次掐掉、换成只测剩余部分的批次。 */
    if (liveChkJob && !liveChkJob.stopped){
      setStatus('校验正在进行中', true);
      return;
    }
    var rest = liveChkRemaining(r);
    if (!rest.length){
      liveChkSummary = '校验已完成，无剩余频道';
      __store.set('liveChkResume', null);
      liveChkProgressRender();
      liveRenderChBody();
      return;
    }
    liveStartCheck(rest, r.subId, r.grpKey, r.label, true);
  }

  function liveStartCheck(urls, subId, grpKey, label, resume){
    /* 只有「真正在跑」的批次才挡新任务。
       已停止（stopped）的批次还在 3 秒收尾窗口里，此时点「继续」
       若被挡住，用户会觉得「继续」是死的（实测就是这么卡住的）。
       收尾窗口里的旧批次让位：立即结束它的收尾，直接开新批。 */
    if (liveChkJob && !liveChkJob.stopped){
      setStatus('已有校验在进行中，请先停止', true);
      return;
    }
    if (liveChkJob && liveChkJob.stopped){
      /* 清掉收尾中的旧批次（它的结果已落进 map，不会丢） */
      if (liveChkJob.__stopTimer){ clearTimeout(liveChkJob.__stopTimer); liveChkJob.__stopTimer = null; }
      __store.set('liveChkJob', null);
      __store.set('liveChkDrainingJob', null);
      if (liveChkTimer){ clearInterval(liveChkTimer); __store.set('liveChkTimer', null); }
    }
    /* 范围变了就丢掉可续传状态：不同订阅/分组的结果混在一起没有意义。
       resume 为 true 时跳过这个判断（继续上一次的范围）。 */
    if (!resume){
      var sig = liveChkSig(subId, grpKey, urls);
      if (liveChkResume && liveChkResume.sig !== sig) __store.set('liveChkResume', null);
    }
    if (!urls || !urls.length){
      setStatus('没有可校验的频道', true);
      return;
    }
    var api = window.AndroidLiveCheck;
    if (!api || typeof api.check !== 'function'){
      setStatus('当前环境不支持校验（请在 App 内使用）', true);
      return;
    }
    /* 去重：同一个地址在源里可能重复出现，重复探测纯浪费且加重源站压力 */
    var seen = {}, uniq = [];
    for (var i = 0; i < urls.length; i++){
      var u = urls[i];
      if (!u || seen[u]) continue;
      seen[u] = 1;
      uniq.push(u);
    }
    var jobId = 'c' + (++liveChkSeq) + '_' + Date.now();
    /* 只清本批次要测的这些 URL 的旧结论（不清整个订阅）：
       · 不清的话，「仅可用」会把上一轮判可用、这一轮实际已失效的源继续筛出来，
         结论落后于现实；
       · 但也不能整表清空 —— 只校验一个分组时，别的分组的结论要留着，
         否则用户点一次分组校验就把整份结果弄丢了。 */
    var oldMap = liveChkMap(subId);
    for (var ci = 0; ci < uniq.length; ci++) delete oldMap[uniq[ci]];
    /* 记住本次范围，供「继续」补测剩下的。
       注意续传时传进来的 urls 只是「未测子集」，绝不能拿它当新范围，
       否则第一次继续就把原始范围缩成子集，再继续就找不到剩下的了。 */
    if (!resume){
      liveChkResume = {
        sig: liveChkSig(subId, grpKey, urls),
        subId: subId, grpKey: grpKey, label: label || '',
        urls: urls.slice(0)
      };
    } else if (liveChkResume){
      /* 续传：范围对象原样保留（含完整 urls 与 sig） */
      liveChkResume.subId = subId;
      liveChkResume.grpKey = grpKey;
    }
    liveChkJob = {
      jobId: jobId, subId: subId, grpKey: grpKey,
      done: 0, total: uniq.length, ok: 0, fail: 0,
      urls: urls.slice(0),
      label: label || '', startedAt: Date.now(),
      /* 首帧就标记「连接中」：原生侧要等第一批（最多 6 个 × 12s 超时）才有
         第一个 progress 回来，这段时间若什么都不显示，用户会以为没点上。 */
      phase: 'connecting'
    };
    liveRenderChBody();
    liveChkProgressRender();
    try {
      api.check(JSON.stringify(uniq), jobId);
    } catch (e) {
      __store.set('liveChkJob', null);
      setStatus('校验启动失败：' + (e && e.message ? e.message : e), true);
      liveChkProgressRender();
      liveRenderChBody();
    }
  }

  function liveStopCheck(){
    if (!liveChkJob) return;
    var job = liveChkJob;
    /* 停止后留一个「收尾窗口」：原生侧会把它已经测完、还没发出去的结果
       补发过来（见 LiveCheckBridge 的 cancelled 分支）。若这里立刻把
       liveChkJob 置空，那些真实测过的结果会被回调入口一句
       「jobId 不匹配」全丢掉 —— 用户看到的就是「停止后白测了」。
       所以先标记 stopped，等 done(cancelled) 到达或 3 秒后清空。 */
    job.stopped = true;
    __store.set('liveChkDrainingJob', job);
    var stopTimer = setTimeout(function(){
      if (liveChkDrainingJob === job) __store.set('liveChkDrainingJob', null);
      if (liveChkJob === job) __store.set('liveChkJob', null);
      /* 收尾窗口结束 = 补发的最后一批结果已经写进 map，
         这时必须落盘。本身走的是节流保存，用户若在此刻退出 App
         会把刚补发的几十条丢掉，而那正是「停止」时刚测完的部分。 */
      liveChkResultSaveNow();
      liveChkProgressRender();
    }, 3000);
    job.__stopTimer = stopTimer;
    /* 必须通知原生侧真正取消，不能只丢回调：
       早先只把 liveChkJob 置空，原生线程池里那几百个任务照样在跑，
       用户点「停止」再点「校验」，新批次排在旧批次后面，
       表现就是「停止后再校验，进度一动不动只会计时」。 */
    try {
      if (window.AndroidLiveCheck && typeof AndroidLiveCheck.cancel === 'function'){
        AndroidLiveCheck.cancel();
      }
    } catch (e) {}
    /* 立刻清掉这一批的计时器，否则计时器还在走，看着像没停 */
    if (liveChkTimer){ clearInterval(liveChkTimer); __store.set('liveChkTimer', null); }
    /* 结论里带上剩余数，用户一眼知道「继续」还能补多少 */
    var restCnt = liveChkResume ? liveChkRemaining(liveChkResume).length : 0;
    liveChkSummary = liveChkScopeLabel(job) + '：已停止（本次完成 ' +
      (job.done || 0) + '/' + (job.total || 0) + '）' +
      (restCnt > 0 ? '，还剩 ' + restCnt + ' 个未测' : '');
    liveChkSummaryAt = Date.now();
    liveChkSummaryTtl = 0;   /* 停止结论常驻，等用户「继续」或做别的操作 */
    setStatus('已停止校验');
    liveChkProgressRender();
    liveRenderChBody();
    /* 停止后必须重新渲染按钮文案：分组头/校验全部按钮上写着「校验中…」，
       不重绘就永远显示校验中。 */
    try { renderLivePage(); } catch (e) {}
  }

  /* 校验结果的节流渲染：数据已在 map 里，渲染最多 250ms 一次。
     末尾那次必须补上（用 trailing 定时器），否则最后几条结果的灯不会亮。 */
  var liveChkRenderTimer = null;
  __store.def('liveChkRenderTimer', 'live', liveChkRenderTimer, function(){ return liveChkRenderTimer; }, function(v){ liveChkRenderTimer = v; });
  function liveChkRenderThrottled(){
    if (liveChkRenderTimer) return;      /* 已排程：合并到那一次 */
    liveChkRenderTimer = setTimeout(function(){
      __store.set('liveChkRenderTimer', null);
      liveRenderChBody();
    }, 250);
  }

  /* 校验进度条（独立于频道列表，避免每次进度都重绘整棵列表）。
     这条横条就是「点了之后有没有在跑」的唯一可见反馈：
       · 点击瞬间立即出现，显示「正在连接…」而不是等首个回调；
       · 跑起来后显示 done/total、百分比、可用与失效计数；
       · 附已用时间，让用户能判断是不是卡住了。
     不能只依赖首页状态栏 —— 直链页上根本看不到那个元素。 */
  function liveChkProgressRender(){
    var host = document.getElementById('liveChkBarHost');
    /* 已停止：进度条直接让位给「已停止」结论，不再渲染进行中样式 */
    if (liveChkJob && liveChkJob.stopped){
      if (host) setHtml(host, liveChkIdleBarHtml(), '07-subscribe:1487');
      return;
    }
    /* 计时器与状态同步：有 job 就每秒重绘（刷新已用时间），
       没有 job 就停掉，避免常驻定时器空转。 */
    /* 停止后的收尾窗口不再走秒：job.stopped 时界面已切到「已停止」，
       还继续每秒重绘就会看到「只有计时在加、进度不动」（实测现象）。 */
    if (liveChkJob && !liveChkJob.stopped){
      if (!liveChkTimer) liveChkTimer = setInterval(liveChkProgressRender, 1000);
    } else if (liveChkTimer){
      clearInterval(liveChkTimer);
      __store.set('liveChkTimer', null);
    }
    if (!host) return;
    var j = liveChkJob;
    if (!j){
      /* 没有进行中的校验：显示上次结论 + 可继续入口。 */
      setHtml(host, liveChkIdleBarHtml(), '07-subscribe:1504');
      return;
    }
    var pct = j.total ? Math.round(j.done * 100 / j.total) : 0;
    var elapsed = Math.max(0, Math.round((Date.now() - (j.startedAt || Date.now())) / 1000));
    var head;
    if (j.phase === 'connecting'){
      /* 首个回调还没来：明确告诉用户已经在连了，而不是没反应 */
      head = '正在连接…';
    } else {
      head = j.done + '/' + j.total;
    }
    /* 最前面带上范围名：同时有几个订阅时，进度条不写名字
       就看不出这条进度属于谁。 */
    setHtml(host, '<div class="lv-chkbar">' +
        '<span class="txt" style="max-width:34%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' +
          esc(liveChkScopeLabel(j)) + '</span>' +
        '<span class="txt">' + esc(head) + '</span>' +
        '<span class="bar"><i style="width:' + pct + '%"></i></span>' +
        '<span class="txt">✓' + j.ok + ' ✗' + j.fail + ' · ' + elapsed + 's</span>' +
        '<span class="stop" data-chkstop="1">停止</span>' +
      '</div>', '07-subscribe:1518');
  }

  /* 安排结论的自动消失。ttl=0 表示常驻。 */
  function liveChkScheduleSummaryClear(ttl){
    if (liveChkSummaryTimer){ clearTimeout(liveChkSummaryTimer); __store.set('liveChkSummaryTimer', null); }
    liveChkSummaryTtl = ttl || 0;
    if (!ttl) return;
    liveChkSummaryTimer = setTimeout(function(){
      __store.set('liveChkSummaryTimer', null);
      liveChkSummary = '';
      liveChkSummaryTtl = 0;
      liveChkProgressRender();
    }, ttl);
  }

  /* 「没有进行中的校验」时的横条：已停止/已完成结论 + 可继续入口。
     继续按钮只在还有未测频道时出现，避免给用户一个点了没事发生的按钮。 */
  function liveChkIdleBarHtml(){
    var rest = liveChkResume ? liveChkRemaining(liveChkResume).length : 0;
    var hasResume = rest > 0;
    if (!liveChkSummary && !hasResume) return '';
    var h = '';
    if (liveChkSummary){
      /* 结论占满剩余宽度并单行截断：「继续」必须钉在末尾，
         文案一长就会把它挤到中间甚至挤出可视区。 */
      h += '<span class="txt" style="flex:1 1 auto;min-width:0;overflow:hidden;' +
           'text-overflow:ellipsis;white-space:nowrap">' + esc(liveChkSummary) + '</span>';
    } else if (hasResume){
      h += '<span style="flex:1 1 auto"></span>';
    }
    if (hasResume){
      h += '<span class="stop" style="flex:0 0 auto;margin-left:auto;color:var(--brand)" ' +
           'data-chkresume="1">继续</span>';
    }
    return '<div class="lv-chkbar">' + h + '</div>';
  }

  function liveSubDel(id){
    var s = liveFindSub(id);
    if (!s) return;
    openDlg('删除订阅',
      '<div class="srctip">确定删除「' + esc(liveSubDisplayName(s)) + '」？<br><br>' +
      '<span style="color:#7c8797;word-break:break-all">' + esc(s.url) + '</span></div>',
      { buttons: [
        { t: '取消', side: 'l', fn: function(){} },
        { t: '删除', pri: true, side: 'r', fn: function(){
            var subs = loadLiveSubs().filter(function(x){ return x.id !== id; });
            saveLiveSubs(subs);
            /* 顺带清掉频道缓存，避免删了订阅还占着存储配额 */
            var cache = loadLiveChCache();
            if (cache[s.url]){ delete cache[s.url]; saveLiveChCache(cache); }
            /* 观看历史也一起清：历史按订阅 id 分桶存，
               不清就会留下永远访问不到的孤儿记录 */
            try { liveHistClear(id); } catch (e) {}
            if (liveCurSub === id){ __store.set('liveCurSub', null); liveView = 'subs'; }
            renderLivePage();
            setStatus('已删除');
          } }
      ] });
  }

  var smMode = 'list';     /* list | form | import | export */
  var smEditing = null;    /* 正在编辑的自定义源 id */
  __store.def('smEditing', 'ui', smEditing, function(){ return smEditing; }, function(v){ smEditing = v; });
  var smDelPending = null; /* 待二次确认删除的源 id */
  __store.def('smDelPending', 'ui', smDelPending, function(){ return smDelPending; }, function(v){ smDelPending = v; });

  /* base64 编解码：统一用 URL-safe 字母表 + 去掉 '=' 填充。
     原因：标准 base64 含 '+'，经 query 传递后被解码成空格（后端 URLDecoder 语义），
     会破坏载荷；URL-safe 字母表（-_）无此问题。后端两种都能解码。 */
  function b64e(str){
    try {
      return btoa(unescape(encodeURIComponent(str || '')))
        .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    } catch (e) { return ''; }
  }
  function b64d(str){
    try {
      var s = (str || '').replace(/-/g, '+').replace(/_/g, '/');
      while (s.length % 4) s += '=';
      return decodeURIComponent(escape(atob(s)));
    } catch (e) { return ''; }
  }

  /* 源引擎四类：apple-cms / json-flex（旧实现）+ html-rule / json-rule（规则驱动，走后端引擎） */
  var ENGINES = [
    ['apple-cms', '苹果CMS v10（标准采集接口）'],
    ['json-flex', '自定义 JSON（字段映射）'],
    ['html-rule', '网页源（CSS 选择器规则）'],
    ['json-rule', '接口源（JsonPath 规则）']
  ];
  function normEngine(e){
    e = (e || '') + '';
    for (var i = 0; i < ENGINES.length; i++) if (ENGINES[i][0] === e) return e;
    return 'apple-cms';
  }
  /* 规则驱动源：配置里带 CSS/JsonPath 规则，随请求交给后端 engine 解析器执行 */
  function isRuleEngine(e){ return e === 'html-rule' || e === 'json-rule'; }
  function engineLabel(e){
    for (var i = 0; i < ENGINES.length; i++) if (ENGINES[i][0] === e) return ENGINES[i][1];
    return ENGINES[0][1];
  }
  function engineTag(s){
    /* 标识用引擎短名：CMS=苹果CMS / Json=自定义JSON字段映射 / 网页=CSS选择器规则 / Path=JsonPath规则 */
    if (s.engine === 'apple-cms') return 'CMS';
    if (s.engine === 'json-flex') return 'Json';
    if (s.engine === 'html-rule') return '网页';
    if (s.engine === 'json-rule') return 'Path';
    return 'CMS';   /* 未知引擎按苹果CMS处理（normEngine 兜底也是它） */
  }
  /* 规则摘要（源卡片一行速览） */
  function ruleSummary(s){
    if (!isRuleEngine(s.engine)) return '';
    var a = [], rs = s.rs || {}, rd = s.rd || {};
    if (rs.list) a.push('列表 ' + rs.list);
    if (rd.playUrl) a.push('播放 ' + rd.playUrl);
    else if (rd.episodeList) a.push('剧集 ' + rd.episodeList);
    if (s.cs && s.cs !== 'utf-8') a.push('编码 ' + s.cs);
    if (!a.length) return '<div class="sm-rule none">规则未填写 · 点「编辑」或一键填充模板</div>';
    return '<div class="sm-rule">' + esc(a.join(' · ')) + '</div>';
  }

  function loadCustomSources(){
    try {
      var arr = JSON.parse(localStorage.getItem(SRC_LIST_KEY) || '[]');
      if (!arr || arr.length === undefined) return [];
      var out = [];
      for (var i = 0; i < arr.length; i++){
        var s = arr[i];
        if (!s || typeof s !== 'object' || !s.id) continue;
        s.builtin = false;
        s.kind = 'movie';
        s.engine = normEngine(s.engine);
        if (typeof s.map !== 'string') s.map = '';
        if (typeof s.cs !== 'string') s.cs = '';
        if (typeof s.baseUrl !== 'string') s.baseUrl = '';
        if (s.coverMode !== 'abs') s.coverMode = 'rel';
        /* b47：封面地址类型可按区块独立（''=跟随全局 coverMode） */
        if (s.cvSearch !== 'abs' && s.cvSearch !== 'rel') s.cvSearch = '';
        if (s.cvCat !== 'abs' && s.cvCat !== 'rel') s.cvCat = '';
        if (s.cvDetail !== 'abs' && s.cvDetail !== 'rel') s.cvDetail = '';
        if (!s.rs || typeof s.rs !== 'object') s.rs = null;
        if (!s.rc || typeof s.rc !== 'object') s.rc = null;
        if (!s.rd || typeof s.rd !== 'object') s.rd = null;
        s.enabled = (s.enabled === false) ? false : true;
        if (!s.cats || typeof s.cats !== 'object') s.cats = {};
        out.push(s);
      }
      return out;
    } catch (e) { return []; }
  }
  function saveCustomSources(list){
    try { localStorage.setItem(SRC_LIST_KEY, JSON.stringify(list || [])); } catch (e) {}
  }
  function allSources(){ return BUILTIN_SOURCES.concat(loadCustomSources()); }
  /* 源管理里一条源都没有（b175）：影视搜索的空态提示据此换成「先去添加源」的引导。
     没有源时「输入影视名后点搜索」等于让用户白搜一场 —— 必然无结果，
     提示里把下一步（去源管理）说清楚才有用。
     只判「列表里有没有源」，不判启用状态：停用的源仍是用户配置过的，
     那种情况该由源管理页自己提示启用，这里再喊「去添加」会误导。 */
  function noSrcConfigured(){ return allSources().length === 0; }
  function findSource(id){
    var all = allSources();
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function loadCurSrc(){
    var o = null;
    try { o = JSON.parse(localStorage.getItem(SRC_CUR_KEY) || ''); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') o = {};
    return o;   /* 缺省不指向任何源，由 curSource() 兜底选首个启用源 */
  }
  var curSrcMap = loadCurSrc();
  __store.def('curSrcMap', 'source', curSrcMap, function(){ return curSrcMap; }, function(v){ curSrcMap = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  function saveCurSrc(){
    try { localStorage.setItem(SRC_CUR_KEY, JSON.stringify(curSrcMap)); } catch (e) {}
  }

  /* ---------- 激活源集合（唯一真相源） ----------
     源集合是「哪些源可用」的唯一依据，取代了原来的「当前源」单选概念：
       · 点击源卡片（源名）= 加入/移出集合，但只在集合仅含 1 个源时允许「替换」；
         集合已有 2 个以上时点击不做变更，提示改用右侧 + 按钮（见 onSrcCardTap）。
       · 右侧 + / ✓ 按钮 = 自由加入/移出，用于凑多源搜索。
       · 集合至少保留 1 个源，否则列表/详情/播放没有源可用。
     curSrcMap 降级为「派生值」：集合只剩 1 个源时它就是那个源，
     集合有多个时取集合内第一个，仅用于分类列表 / 详情 / 播放这种单源场景。
     业务代码一律经 curSource() 读取，不要直接读 curSrcMap。 */
  var SRC_ACTIVE_KEY = 'sp_active_src_v1';
  function loadActiveSet(){
    var o = null;
    try { o = JSON.parse(localStorage.getItem(SRC_ACTIVE_KEY) || ''); } catch (e) { o = null; }
    return (o && typeof o === 'object') ? o : {};
  }
  var activeSrcSet = loadActiveSet();
  __store.def('activeSrcSet', 'source', activeSrcSet, function(){ return activeSrcSet; }, function(v){ activeSrcSet = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  function saveActiveSet(){
    try { localStorage.setItem(SRC_ACTIVE_KEY, JSON.stringify(activeSrcSet)); } catch (e) {}
  }
  /* 首次使用（无激活记录）时，把主源当作唯一激活源，避免一进来就「全部未激活」 */
  function activeSetReady(){
    return activeSrcIds().length > 0;
  }
  /* 只返回影视类（当前唯一在用的类别）的激活源。
     激活集合按 id 扁平存储，而源本身有 movie/dl/drama/net 等多种 kind，
     不过滤的话统计数字会把其它类别的源也算进去，与实际参与搜索的数量对不上。 */
  function activeSrcIds(){
    var out = [], k, s;
    for (k in activeSrcSet){
      if (!activeSrcSet[k]) continue;
      s = findSource(k);
      if (s && s.kind === curSrcKind()) out.push(k);
    }
    return out;
  }
  function isSrcActive(id){
    if (!activeSetReady()) return curSrcMap[curSrcKind()] === id;
    return !!activeSrcSet[id];
  }
  /* 多源搜索实际要搜的源：激活集合 ∩ 已启用，保证不会去搜一个被停用的源 */
  function searchSrcList(){
    var ids = activeSetReady() ? activeSrcIds() : [curSrcMap[curSrcKind()]];
    var out = [], i, s;
    for (i = 0; i < ids.length; i++){
      s = findSource(ids[i]);
      /* activeSrcIds 已按 kind 过滤，这里只需再看启用状态 */
      if (s && isSrcOn(s)) out.push(s);
    }
    /* 兜底：激活源全被停用/删掉时，退回主源，避免搜索无源可用 */
    if (!out.length){
      s = curSource();
      if (s) out.push(s);
    }
    return out;
  }
  /* 切换某源的激活态。返回 true=已激活，false=已取消；拒绝操作时返回 null */
  function toggleSrcActive(id){
    if (!activeSetReady()) initActiveFromCur();
    var want = !activeSrcSet[id];
    if (!want){
      /* 取消激活：至少保留一个 */
      var ids = activeSrcIds();
      if (ids.length <= 1 && ids[0] === id){
        setStatus('至少要保留一个激活源', true);
        return null;
      }
      delete activeSrcSet[id];
      /* 取消的正好是主源：把主源改成集合里剩下的第一个 */
      if (curSrcMap[curSrcKind()] === id){
        var rest = activeSrcIds();
        if (rest.length){ curSrcMap[curSrcKind()] = rest[0]; saveCurSrc(); }
      }
    } else {
      activeSrcSet[id] = true;
    }
    saveActiveSet();
    return want;
  }

  /* 当前界面恒为影视类（短剧聚合前端已移除，夸克解析引擎保留） */
  function curSrcKind(){ return 'movie'; }

  /* ---------- 单源视图的取源规则 ----------
     集合只剩 1 个源 = 单源模式，class/source/detail/play 全用那一个；
     集合有多个源时，单源场景统一取集合内第一个（列表/详情/播放只能打一个源）。
     「第一个」按 allSources() 的稳定顺序取，不依赖对象 key 遍历顺序，
     否则同一个集合在不同设备/不同次启动可能选中不同源。 */
  function singletonSrc(){
    var ids = activeSrcIds();
    if (!ids.length) return null;
    if (ids.length === 1) return findSource(ids[0]);
    var all = allSources(), i;
    for (i = 0; i < all.length; i++){
      for (var j = 0; j < ids.length; j++){
        if (all[i].id === ids[j] && all[i].kind === curSrcKind() && isSrcOn(all[i])) return all[i];
      }
    }
    return null;
  }

  /* 卡片「白边框」判定：集合里唯一那个源才算当前源。
     集合有多个源时没有「当前源」这个概念（返回 false），避免高亮造成误解。 */
  function isSingletonSrc(id){
    var ids = activeSrcIds();
    return ids.length === 1 && ids[0] === id;
  }

  /* 点击源卡片（原来「设为当前源」的位置）—— 语义改为「调整集合」。
     规则（按需求确认）：
       · 集合只有 1 个源且点的不是它 → 替换：把那个源换成点中的源
       · 集合有 2 个以上源 → 不做变更，提示改用右侧 + 按钮
       · 点的正是集合里唯一的源 → 不做变更（不能取消到 0 个）
     返回 'replaced' | 'rejected-multi' | 'rejected-self' | 'rejected-off' */
  function onSrcCardTap(id){
    var s = findSource(id);
    if (!s || s.kind !== curSrcKind()) return 'rejected-off';
    if (!isSrcOn(s)){ setStatus('该源已停用，请先启用', true); return 'rejected-off'; }
    if (!activeSetReady()) initActiveFromCur();
    var ids = activeSrcIds();
    /* 已经激活的源：点它不会改变集合（既不能重复加入、也不会被替换掉），
       直接静默返回。包含「集合仅 1 个源且点的就是它」这种情况。
       不提示是刻意的：用户点一下只是在确认状态，弹窗反而打扰。 */
    if (isSrcActive(id)) return 'rejected-self';
    /* 未激活 + 集合已有多个源：只有这里需要引导，说明该用 ⊕ 而不是点名字。
       这是操作引导而非错误，走弹窗，不进 setStatus 报错通道
       （isErr=true 会被 elogAdd 拦截、在首页状态栏看不到）。 */
    if (ids.length > 1){
      openDlg('调整激活源', srcMultiTipHtml(ids.length, s.name), {
        buttons: [{ t: '知道了', pri: true, side: 'r' }]
      });
      return 'rejected-multi';
    }
    /* 单源集合 → 替换那一个源。副作用与旧的「设为当前源」保持一致：
       同步分类页源、清空旧源的内容视图（否则会看到上一个源的列表/搜索结果）。 */
    var old0 = ids[0];
    delete activeSrcSet[old0];
    activeSrcSet[id] = true;
    saveActiveSet();
    curSrcMap[curSrcKind()] = id; saveCurSrc();
    __store.set('catSrcId', id); saveCatSrc();
    if (searchMode === 'movie'){
      clearMovieView();
      libTab = 'search'; setLibTabActive('search');
      renderEmpty('已切换源：「' + s.name + '」<br>输入影视名开始搜索', 'switch');
    }
    refreshSrcViews();
    setStatus('已切换源：' + s.name);
    return 'replaced';
  }

  /* 「集合内已有多个源」的引导弹窗正文 */
  function srcMultiTipHtml(n, name){
    return '<div class="dlp-hint">当前有 <b>' + n + '</b> 个激活源，' +
      '点源名不会直接切换 —— 避免把正在用的多源组合冲掉。</div>' +
      '<div style="margin-top:12px">' +
      '<div class="kv"><span class="k">加入</span>' +
        '<span class="v">点「' + esc(name || '该源') + '」右侧的 <b>⊕</b>，加入后共 ' + (n + 1) +
        ' 个源参与搜索。</span></div>' +
      '<div class="kv"><span class="k">移出</span>' +
        '<span class="v">点已在集合里的源右侧的 <b>✓</b>。</span></div>' +
      '<div class="kv"><span class="k">只留一个</span>' +
        '<span class="v">用 <b>✓</b> 逐个移出；剩 1 个时点源名即可直接替换。</span></div>' +
      '</div>';
  }

  /* 首次使用（无激活记录）时，把主源落成集合里唯一成员 */
  function initActiveFromCur(){
    var all0 = allSources(), i0;
    for (i0 = 0; i0 < all0.length; i0++){
      if (all0[i0].kind === curSrcKind()){
        activeSrcSet[all0[i0].id] = (all0[i0].id === curSrcMap[curSrcKind()]);
      }
    }
    saveActiveSet();
  }

  /* 当前生效源（单源场景）：优先集合内可用的那个，失效/停用自动回落到同类启用源 */
  function curSource(){
    var kind = curSrcKind();
    var s = singletonSrc();
    if (!s){
      var m = findSource(curSrcMap[kind]);
      if (m && m.kind === kind && isSrcOn(m)) s = m;
    }
    if (!s) s = firstOnSource(kind, null);
    return s;   /* 无任何源时返回 null，调用方已有空态处理 */
  }

  /* 分类页请求源覆盖 reqSrcOverride：分类页只用自己的源发列表/详情/播放请求，
     不改动全局影视源 curSrcMap.movie；离开分类页时清空。
     详情请求另用 detailSrcId 显式指定，避免切页后取到别源的详情。 */
  var reqSrcOverride = null;
  __store.def('reqSrcOverride', 'player', reqSrcOverride, function(){ return reqSrcOverride; }, function(v){ reqSrcOverride = v; });
  var detailSrcId = null;
  __store.def('detailSrcId', 'player', detailSrcId, function(){ return detailSrcId; }, function(v){ detailSrcId = v; });

  /* 列表渲染实际使用的源 id：分类页覆盖源优先，否则全局影视源。
     卡片渲染时写入 data-src，调试弹窗据此展示「卡片所属源」。 */
  function listSrcId(){
    var s = reqSrcOverride || curSource();
    return (s && s.id) ? s.id : '';
  }

  /* 分类页生效源：分类页独立记忆（默认取首个启用的自定义源）。
     与全局影视源相互独立：分类页选源只写 CAT_SRC_KEY，不动 curSrcMap.movie；
     列表/详情/播放统一由 reqSrcOverride / detailSrcId 指定用分类页的源，因此不会串源。 */
  /* ===== 源启停（内置源也支持停用：本体不可改，停用状态单独存一张表） ===== */
  var SRC_OFF_KEY = 'sp_builtin_off_v1';
  function loadBuiltinOff(){
    try { var v = localStorage.getItem(SRC_OFF_KEY); if (v) return JSON.parse(v) || {}; } catch (e) {}
    return {};
  }
  var builtinOffMap = loadBuiltinOff();
  __store.def('builtinOffMap', 'source', builtinOffMap, function(){ return builtinOffMap; }, function(v){ builtinOffMap = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  function saveBuiltinOff(){
    try { localStorage.setItem(SRC_OFF_KEY, JSON.stringify(builtinOffMap)); } catch (e) {}
  }
  /* 源是否处于启用状态（内置源=未进停用表；自定义源=enabled !== false） */
  function isSrcOn(s){
    if (!s) return false;
    return s.builtin ? (builtinOffMap[s.id] !== true) : (s.enabled !== false);
  }
  /* 找同类别第一个启用源（内置优先，保证有兜底）；exceptId 用于排除刚被停用的那个 */
  /* 按「有无启用源」开关搜索入口（b206）。
     无启用源时把搜索框和按钮置为不可用，并改 placeholder 说明原因 ——
     让用户在点下去之前就知道搜不了，而不是点完等一条「网络异常」。
     有源时恢复，并在 placeholder 回到默认文案前记住原始值。 */
  var SRC_GATE_PH = '输入影视名，如：哆啦A梦';
  function applySrcGate(){
    try {
      var ok = hasEnabledSource();
      if (kwEl){
        kwEl.disabled = !ok;
        kwEl.placeholder = ok ? SRC_GATE_PH : '请先到「源管理」启用一个源';
      }
      if (typeof btnEl !== 'undefined' && btnEl){
        btnEl.disabled = !ok;
        btnEl.classList.toggle('off', !ok);
      }
    } catch (e) {}
  }

  /* 当前类别有没有「至少一个启用的源」（b206）。
     与 noSrcConfigured() 的区别：那个判「有没有配置过源」，
     这个判「有没有启用的源」—— 用户可能加了 5 个源但全停用了，
     此时首页和搜索都应该给出「请先启用源」而不是「网络异常」。
     判据用 curSource() 而非遍历 enabled 字段：内置源可能恒 true 但用户停用过，
     只有 curSource() 走的是同一套 isSrcOn 逻辑，结论才和实际请求路径一致。 */
  function hasEnabledSource(){
    return !!curSource();
  }

  function firstOnSource(kind, exceptId){
    var all = allSources(), i;
    for (i = 0; i < all.length; i++){
      if (all[i].kind !== kind || all[i].id === exceptId || !isSrcOn(all[i])) continue;
      if (all[i].builtin) return all[i];
    }
    for (i = 0; i < all.length; i++){
      if (all[i].kind !== kind || all[i].id === exceptId) continue;
      if (isSrcOn(all[i])) return all[i];
    }
    return null;
  }
  var CAT_SRC_KEY = 'sp_cat_src_v1';
  function loadCatSrc(){
    try { var v = localStorage.getItem(CAT_SRC_KEY); if (v) return v; } catch (e) {}
    return '';                             /* 分类页默认源：空，catSource() 兜底 */
  }
  var catSrcId = loadCatSrc();
  __store.def('catSrcId', 'movie', catSrcId, function(){ return catSrcId; }, function(v){ catSrcId = v; });
  function saveCatSrc(){
    try { localStorage.setItem(CAT_SRC_KEY, catSrcId); } catch (e) {}
  }
  function catSource(){
    var s = findSource(catSrcId);
    if (!s || s.kind !== 'movie' || !isSrcOn(s)){
      s = firstOnSource('movie', null);
      __store.set('catSrcId', s ? s.id : '');
      saveCatSrc();
    }
    return s;
  }
  function srcHasCat(s, catId){ return !!(s && s.cats && s.cats[catId]); }

  /* 自定义源 -> 紧凑参数（base64 JSON：避免 URL 超长与中文/& 转义坑）
     Wire v2：规则驱动源额外携带 t(源类型) / cs(编码) / rs(搜索规则) / rc(分类规则) / rd(详情规则)，
     旧两类的 e/m 字段保持不变（后端据此分流，向后兼容）。 */
  function genSrcParam(s){
    var o = {
      n: s.name || '', s: s.searchUrl || '', l: s.listUrl || '',
      d: s.detailUrl || '', h: s.headers || '', b: s.baseUrl || '',
      /* cv=封面地址类型：rel（相对路径，拼基础地址）/ abs（完整地址，原样不拼） */
      cv: (s.coverMode === 'abs') ? 'abs' : 'rel'
    };
    /* mi=请求最小间隔毫秒（有风控站点防 403），0/缺省 = 不限速 */
    if (s.minIntervalMs > 0) o.mi = s.minIntervalMs;
    /* b47：封面地址类型按区块独立（cvs=搜索 / cvc=分类 / cvd=详情），留空=跟随全局 cv */
    if (s.cvSearch) o.cvs = s.cvSearch;
    if (s.cvCat) o.cvc = s.cvCat;
    if (s.cvDetail) o.cvd = s.cvDetail;
    if (isRuleEngine(s.engine)){
      o.t = (s.engine === 'html-rule') ? 'html_web' : 'json';
      if (s.cs) o.cs = s.cs;
      /* ju=1：JS 套壳还原（真实 HTML 藏在 <script> 字符串里的站点） */
      if (s.jsUnwrap) o.ju = 1;
      if (s.rs) o.rs = s.rs;
      if (s.rc) o.rc = s.rc;
      if (s.rd) o.rd = s.rd;
    } else {
      o.e = (s.engine === 'json-flex') ? 'json-flex' : 'apple-cms';
      o.m = s.map || '';
    }
    return b64e(JSON.stringify(o));
  }

  /* ===== 封面 / 相对地址兜底（前端最后一道防线）=====
     后端解析阶段已尽量把封面、剧集地址拼成绝对地址；这里再兜一层，
     覆盖两种情况：① 老配置或导入的配置未设「基础地址」；② 源站返回的是相对地址。
     兜底基准顺序：该源「基础地址」→ 该源搜索/分类/详情地址的域名 → 当前列表源。 */
  function baseOfSrcId(id){
    var s = findSource(id || '');
    if (!s) return '';
    if (s.baseUrl) return String(s.baseUrl).replace(/\/+$/, '');
    var u = s.searchUrl || s.listUrl || s.detailUrl || '';
    var m = /^https?:\/\/[^\/]+/i.exec(u);
    return m ? m[0] : '';
  }
  /* 该源设置的封面地址类型：给了 kind（search/cat/detail）就优先取该区块的设置，
     未单独设置时回退全局 coverMode（未设置=rel，保持旧的「相对地址自动拼接」行为） */
  function coverModeOf(id, kind){
    var s = findSource(id || '');
    if (!s) return 'rel';
    if (kind === 'search' && s.cvSearch) return s.cvSearch;
    if (kind === 'cat' && s.cvCat) return s.cvCat;
    if (kind === 'detail' && s.cvDetail) return s.cvDetail;
    return (s.coverMode === 'abs') ? 'abs' : 'rel';
  }
  /* 当前列表的上下文档位：搜索模式算 search，分类片库/短剧列表算 cat */
  function listCoverKind(){ return (movieMode === 'search') ? 'search' : 'cat'; }
  function absPic(pic, srcId, kind){
    pic = (pic == null ? '' : String(pic)).trim();
    if (!pic) return '';
    /* 用户选「完整地址」：原样使用，绝不拼接（哪怕它是相对路径） */
    if (coverModeOf(srcId || listSrcId(), kind) === 'abs') return imgProxy(pic);
    if (/^(https?:)?\/\//i.test(pic) || /^data:/i.test(pic)) return imgProxy(pic);
    var b = baseOfSrcId(srcId) || baseOfSrcId(listSrcId());
    if (!b) return imgProxy(pic);
    /* 无前导斜杠的相对地址（源站封面常见 upload/xxx.jpg）按站点根拼接 */
    return imgProxy(pic.charAt(0) === '/' ? (b + pic) : (b + '/' + pic));
  }

  /* ===== 封面走本地缓存代理（b183）=====
     所有封面 URL 都从这里出，改这一处即覆盖全部列表页。
     走代理的收益：磁盘缓存（冷启动秒出）、带正确 Referer（破防盗链）、
     断网可看已缓存封面。
     兜底：代理未就绪（端口 0）、非 http(s)、或 btoa 失败时原样返回，
     行为与改造前完全一致，不会因为代理有问题导致封面全挂。 */
  function imgProxy(u){
    if (!u) return u;
    if (!/^https?:\/\//i.test(u)) return u;      /* data: 与相对路径不代理 */
    var p = window.__PEAK_PROXY_PORT__ || 0;
    if (!p) return u;
    try {
      /* base64url 且去填充：Java 侧 parseQuery 会做一次 URLDecoder.decode，
         标准 Base64 的 '+' 会被解成空格、'=' 会残留，必须用 URL 安全变体。
         - 和 _ 不是 URL 保留字符，URLDecoder 不会改动它们。 */
      var b = btoa(unescape(encodeURIComponent(u)))
                .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return 'http://127.0.0.1:' + p + '/img?u=' + b;
    } catch (e) { return u; }
  }

  /* 内联 SVG 图标表（避免依赖字体字形，见上方 CSS 说明） */
  /* 图标定义已迁到 08a-icons.js（b230）：改为语义名 + 三套实现可切换。
     这里只留一行说明，避免有人再往 08-source-core 里加图标定义。 */


  /* 自定义源失败原因透传：后端对配置错误 / 站点不可访问 / 解析为空会给出可读原因，
     直接展示给用户，避免只看到「加载失败，请稍后重试」而不知道是地址写错还是被拒绝。 */
  function genErrMsg(res, fallback){
    var m = (res && res.msg) ? String(res.msg).trim() : '';
    if (!m) return fallback;
    if (m.length > 90) m = m.slice(0, 90) + '…';
    return m;
  }

  /* 影视请求 URL 统一出口：内置走 /api/movie/*，自定义苹果CMS走 /api/gen/* */
  function mvUrl(kind, o){
    o = o || {};
    /* 源优先级：显式传入（详情用 detailSrcId）> 分类页覆盖 > 全局影视源 */
    var s = o.src || reqSrcOverride || curSource();
    if (s && !s.builtin &&
        (s.engine === 'apple-cms' || s.engine === 'json-flex' || isRuleEngine(s.engine))){
      var q = '/api/gen/' + kind + '?src=' + encodeURIComponent(genSrcParam(s));
      if (kind === 'list'){
        var cv = srcHasCat(s, o.cat) ? s.cats[o.cat] : '';
        return q + '&category=' + encodeURIComponent(cv) + '&pg=' + (o.pg || 1);
      }
      if (kind === 'search') return q + '&keyword=' + encodeURIComponent(o.kw || '') + '&pg=' + (o.pg || 1);
      return q + '&id=' + encodeURIComponent(o.id == null ? '' : o.id);
    }
    /* 无可用源（用户还没添加任何自定义源）：返回空串，调用方按空态处理，
       不再回落内置 /api/movie/*（内置源已移除，后端 CinemaService 仅保留不触达） */
    return '';
  }

  /* 换源后清掉影视视图与内存缓存，避免旧源数据串场 */
  function clearMovieView(){
    libReqSeq++;
    movieLoading = false;
    __store.set('libCache', {});
    libState = {};            /* 换源后清空多页缓存，避免不同源的分类数据互相串用 */
    __store.set('searchCache', { kw: '', items: [], page: 1, pageCount: 0, total: 0, multi: false });
    __store.set('movieItems', []); movieKw = ''; movieMode = '';
    moviePage = 1; moviePageCount = 0; movieTotal = 0;
  }

  /* 源视图统一刷新：源管理页列表（原顶部「播放源」快捷卡已随 UI 移除） */
  function refreshSrcViews(){
    if (srcBodyEl) renderSrcMgr();
  }

  /* 返回顶部：首页滚 mainEl，分类页滚 #catBody（两个标签页各自判断） */
  function toTopScroller(){
    if (curTab === 'home') return mainEl;
    if (curTab === 'cat') return document.getElementById('catBody');
    return null;
  }
  function updateToTopBtn(){
    if (!toTopEl) return;
    var sc = toTopScroller();
    var y = sc ? (sc.scrollTop || 0) : 0;
    toTopEl.classList.toggle('show', !!sc && y > 240);
  }

  /* ===== 分类页渲染：源选择 + 该源分类列表 ===== */
  var catState = { srcId: null, catId: null, page: 1 };
  __store.def('catState', 'movie', catState, function(){ return catState; }, function(v){ catState = v; });

  function renderCatPage(){
    /* 分类页属于影视浏览：若当前处于短剧模式，先切到影视模式，
       否则 mvUrl 会按短剧源发请求（列表与详情串源）。 */
    if (curSrcKind() !== 'movie') setMode('movie');

    /* 分类页生效源（默认「电影先生」）。只把它挂到 reqSrcOverride 供请求使用，
       不再写回全局影视源 curSrcMap.movie —— 分类页切源不影响整个 App 的源。 */
    var s = catSource();
    __store.set('reqSrcOverride', (s && s.kind === 'movie') ? s : null);
    var bodyEl = document.getElementById('catBody');
    if (!bodyEl) return;
    /* b359：头部每次整体重建，源下拉菜单按 fixed 坐标会悬在旧按钮位置 →
       重绘前先收起（同订阅页 liveMenuFor 的处理） */
    if (catSrcMenuOn) catSrcMenuClose();
    /* b108（方案B）：源tab栏与分类tab栏渲染到固定头部，不参与滚动 */
    var headEl = document.getElementById('catHead');
    if (!headEl) return;

    if (!s || s.kind !== 'movie'){
      /* 无可用影视源：源列表仍是唯一入口，放头部；页体提示如何在源管理里配置 */
      setHtml(headEl, renderCatSrcListHtml(), '08-source-core:227');
      setHtml(bodyEl, '<div class="cat-empty"><span class="big">' + icon('compass') + '</span>请先选择播放源', '08-source-core:228')
        + '<span class="sub">在上方选择播放源，随后显示该源的分类</span></div>';
      bindCatSrcList();
      return;
    }

    /* 换源后重置所选分类，避免残留上一个源的分类 ID 导致不加载/串源 */
    if (catState.srcId !== s.id){
      catState.srcId = s.id;
      catState.catId = null;
      catState.page = 1;
    }

    /* 渲染源列表栏 + 该源的分类映射 */
    var cats = s.cats || {};
    var catIds = Object.keys(cats);
    var html = '';

    /* 源列表栏（类似源管理页的 dsrc-list）—— 放固定头部 */
    var headHtml = renderCatSrcListHtml();

    if (!catIds.length){
      setHtml(headEl, headHtml, '08-source-core:250');
      setHtml(bodyEl, catPullHtml(), '08-source-core:251')
        + '<div class="cat-empty"><span class="big">' + icon('settings') + '</span>当前源未配置分类<span class="sub">可在「源管理 → 编辑」为该源补充分类映射</span></div>';
      catPullFind();
      catNoteApply();
      bindCatSrcList();
      return;
    }

    /* 确保所选分类属于当前源：不属于（含刚换源）则回落到第一个 */
    if (catState.catId === null || catIds.indexOf(catState.catId) < 0){
      catState.catId = catIds[0];
    }

    /* 渲染分类按钮栏（分类名优先用内置中文名，未知 ID 回落源的映射值）—— 也放固定头部 */
    headHtml += '<div class="cat-tabs" id="catTabs">';
    for (var i = 0; i < catIds.length; i++){
      var cid = catIds[i];
      var cname = catDisplayName(cid);
      var active = (catState.catId === cid) ? ' active' : '';
      headHtml += '<button class="cat-tab' + active + '" data-cat="' + esc(cid) + '">' + esc(cname) + '</button>';
    }
    headHtml += '</div>';
    /* b85：下拉刷新指示器放在影片列表内部（标签栏之后、网格之前），随列表滚走 */
    html += catPullHtml();
    /* b86：提示条节点也固定在网格之前，之后只改它的内容/显隐，不再反复插入 */
    html += '<div class="cat-note" id="catNote" style="display:none"></div>';
    html += '<div class="cat-grid" id="catGrid"></div>';
    setHtml(headEl, headHtml, '08-source-core:278');
    setHtml(bodyEl, html, '08-source-core:279');
    catPullFind();
    catNoteApply();

    /* 绑定源列表点击 */
    bindCatSrcList();

    /* 绑定分类点击 */
    var tabsEl = document.getElementById('catTabs');
    var gridEl = document.getElementById('catGrid');
    if (tabsEl){
      tabsEl.addEventListener('click', function(ev){
        var b = ev.target;
        while (b && b !== tabsEl && !b.getAttribute('data-cat')) b = b.parentNode;
        if (!b || b === tabsEl) return;
        var cid = b.getAttribute('data-cat');
        if (!cid) return;
        if (catState.catId === cid) return;
        catState.catId = cid;
        var btns = tabsEl.querySelectorAll('.cat-tab');
        for (var k = 0; k < btns.length; k++){
          btns[k].classList.toggle('active', btns[k].getAttribute('data-cat') === cid);
        }
        loadCatLibrary(cid, 1, gridEl);
      });
    }

    /* 始终加载当前所选分类：命中多页缓存/首页缓存时即时恢复，否则发起请求。
       这样无论首次进入、换源还是切回分类页，网格都不会留空。 */
    __store.set('movieContainer', gridEl); // 分类页网格作为渲染容器
    loadCatLibrary(catState.catId, 1, gridEl);
  }

  /* 生成分类页源列表 HTML（仅影视源）
     b359：从「多行换行」改成「一排横滑 + 行尾下拉按钮」。
     源一多（用户有 8 个）原来会堆成 3~4 行，把分类 tab 和片库一起顶下去；
     单行横滑还有个毛病：选中的源可能滚在屏幕外，末尾的按钮给出「全部源」入口。
     按钮在滚动容器 .cat-src-list 之外（.cat-src-bar 里），所以永远看得见。 */
  function renderCatSrcListHtml(){
    var cur = catSource();
    var all = allSources();
    var html = '<div class="cat-src-bar"><div class="cat-src-list">';
    var n = 0;
    for (var i = 0; i < all.length; i++){
      var src = all[i];
      if (src.kind !== 'movie') continue;
      if (!isSrcOn(src)) continue;
      n++;
      var on = (cur && src.id === cur.id) ? ' on' : '';
      html += '<button class="cat-src-item' + on + '" data-srcid="' + esc(src.id) + '">' + esc(src.name) + '</button>';
    }
    if (!n) html += '<span class="cat-src-empty">暂无可用影视源</span>';
    html += '</div>';
    /* 只有 1 个源时按钮没意义（没有可切的） */
    if (n > 1){
      html += '<button class="cat-src-more" id="catSrcMore" data-catmore="1" aria-label="切换播放源">' +
              '<span>切换源</span>' + icon('chevron-down') + '</button>';
    }
    html += '</div>';
    return html;
  }

  /* 渲染源列表到指定容器（用于无当前源时） */
  function renderCatSrcList(container){
    setHtml(container, renderCatSrcListHtml(), '08-source-core:333');
    bindCatSrcList();
  }

  /* 绑定分类页源列表点击 */
  function bindCatSrcList(){
    var listEl = document.querySelector('.cat-src-list');
    if (!listEl) return;
    var items = listEl.querySelectorAll('[data-srcid]');
    for (var k = 0; k < items.length; k++){
      items[k].addEventListener('click', (function(el){
        return function(){ pickSourceOnCatPage(el.getAttribute('data-srcid')); };
      })(items[k]));
    }

    /* 单行横滑后，选中的源可能在可视区外 —— 把它滚到中间。
       用 rect 相减而不是 offsetLeft：offsetParent 不一定是 .cat-src-list。 */
    try {
      var onEl = listEl.querySelector('.cat-src-item.on');
      if (onEl && listEl.scrollWidth > listEl.clientWidth + 1){
        var r = onEl.getBoundingClientRect(), lr = listEl.getBoundingClientRect();
        listEl.scrollLeft += (r.left - lr.left) - (lr.width - r.width) / 2;
      }
    } catch (e) {}

    /* 行尾「切换源」按钮（每次重绘都是新节点，所以逐个绑） */
    var moreBtn = document.getElementById('catSrcMore');
    if (moreBtn){
      moreBtn.addEventListener('click', function(ev){
        ev.stopPropagation();
        catSrcMenuOn = !catSrcMenuOn;
        catSrcMenuRender();
      });
    }

    /* 下拉列表：绑在宿主上做委托（内容每次重绘都是新节点），只绑一次 */
    var host = document.getElementById('catSrcMenuHost');
    if (host && !host.__bound){
      host.__bound = true;
      host.addEventListener('click', function(ev){
        var t = ev.target;
        while (t && t !== host){
          var id = t.getAttribute && t.getAttribute('data-catsrcid');
          if (id){
            ev.stopPropagation();
            catSrcMenuOn = false; catSrcMenuRender();
            pickSourceOnCatPage(id);
            return;
          }
          t = t.parentNode;
        }
      });
    }
    /* 外部点击收起（捕获阶段：行内 chip 的点击会先于冒泡触发，
       用冒泡会出现「点了别的源，菜单还开着」）—— 与订阅页 live 菜单同一手法 */
    if (!window.__catSrcMenuOutsideBound){
      window.__catSrcMenuOutsideBound = true;
      document.addEventListener('click', function(ev){
        if (!catSrcMenuOn) return;
        var t = ev.target;
        while (t){
          if (t.getAttribute && (t.getAttribute('data-catsrcid') || t.getAttribute('data-catmore'))) return;
          if (t.id === 'catSrcMenuHost') return;
          t = t.parentNode;
        }
        catSrcMenuClose();
      }, true);
    }
  }

  /* ---- b359：分类页源下拉列表（行尾按钮展开）---- */
  var catSrcMenuOn = false;

  function catSrcMenuRender(){
    var host = document.getElementById('catSrcMenuHost');
    if (!host) return;
    if (!catSrcMenuOn){ setHtml(host, '', '08-source-core:catmenu'); return; }
    var cur = catSource();
    var all = allSources();
    var h = '';
    for (var i = 0; i < all.length; i++){
      var src = all[i];
      if (src.kind !== 'movie' || !isSrcOn(src)) continue;
      var on = (cur && src.id === cur.id) ? ' class="on"' : '';
      h += '<button data-catsrcid="' + esc(src.id) + '"' + on + '>' + esc(src.name) + '</button>';
    }
    if (!h) h = '<div class="tnote" style="padding:6px 10px">暂无可用影视源</div>';
    /* 贴着按钮下方展开（同订阅页 live 菜单：按钮可能已滚走，取不到就退回顶部） */
    var btn = document.getElementById('catSrcMore');
    var r = btn ? btn.getBoundingClientRect() : null;
    var right = r ? Math.max(8, window.innerWidth - r.right) : 12;
    var top = r ? (r.bottom + 6) : 80;
    setHtml(host, '<div class="sm-menu cat-src-menu" style="right:' + right + 'px;top:' + top +
      'px;left:auto">' + h + '</div>', '08-source-core:catmenu');
  }

  function catSrcMenuClose(){
    if (!catSrcMenuOn) return;
    catSrcMenuOn = false;
    catSrcMenuRender();
  }

  /* 分类页内切源：只影响分类页自己（不写全局影视源）。
     列表/详情/播放统一按分类页这个源发起（reqSrcOverride / detailSrcId）。 */
  function pickSourceOnCatPage(id){
    var s = findSource(id);
    if (!s) return;
    if (!isSrcOn(s)){ setStatus('该源已停用，请在「播放源管理」中启用', true); return; }

    /* 分类页内选源：写入分类页记忆（下次进分类页仍用它） */
    __store.set('catSrcId', s.id); saveCatSrc();
    /* 换源即重置所选分类与分页，避免残留上一个源的分类 ID */
    __store.set('catState', { srcId: null, catId: null, page: 1 });

    setMode('movie');
    renderCatPage();
    setStatus('分类页已切换源：' + s.name + '（不影响全局影视源）');
  }

  /* 加载某分类片库（复用现有 loadLibrary 逻辑，渲染到指定 gridEl） */
  /* b85：force=true 绕过缓存直达网络（下拉刷新用）；onDone(ok) 在本次加载终态回调，
     让下拉刷新能收起指示器。 */
  function loadCatLibrary(cat, page, gridEl, force, onDone){
    var curS = catSource();
    if (!curS || curS.kind !== 'movie') return;

    /* 防抖：同一分类 250ms 内重复点击不再重复打站（主动刷新不受限）。
       b195：这里不能直接 return —— 快速双击底部「分类」tab 时 goTab 会连调两次
       renderCatPage，第二次已把页面换成全新的 #catGrid 元素，若在这里直接返回，
       新元素就没有任何代码去填充，而第一次的响应又写进了已被丢弃的旧元素，
       最终用户看到的就是一整页空白。
       因此防抖只用来决定「要不要再发网络请求」，命中缓存/已加载数据的恢复路径
       必须照常执行，让新元素能立刻用已有数据渲染出来。 */
    var allowNet = force || reqGate('catlib', 250, cat);

    if (curS.engine === 'apple-cms' && !srcHasCat(curS, cat)){
      setHtml(gridEl, '<div class="cat-empty"><span class="big">' + icon('settings') + '</span>当前源未配置该分类<span class="sub">可在「源管理 → 编辑」补充分类映射</span></div>', '08-source-core:377');
      return;
    }

    var pg = page || 1;

    /* b84：命名空间与缓存键在入口处一次性固定（分类页 = 当前源 id）。
       下面的恢复、请求、以及 fetch 回调全部复用同一个 key，回调里绝不再重算，
       这样即使中途切了 tab 或换了源，也不会把响应写进别的键。 */
    var ns = libNs();
    var key = libKey(ns, cat);

    /* 统一维护分页上下文，避免与上一个源的残留状态串味 */
    movieMode = 'lib';
    movieCat = cat;
    libTab = cat;
    __store.set('movieContainer', gridEl);
    libKeyNs = ns;          /* 供 movieLoadMore / applyLibraryPage 追加页时复用 */

    if (pg > 1){
      movieLoadMore();
      return;
    }

    /* 多页缓存恢复：该分类此前已加载过（含上次启动落盘的数据），直接恢复全部已加载页与停留页码 */
    /* b195：libState 是内存里已有的数据，恢复它不算「打站」，无条件执行。
       双击 tab 时第二个新网格就是靠这里立刻填上内容，否则会一直是空白。 */
    var st = libState[key];
    if (st && st.items && st.items.length){
      libReqSeq++;
      movieLoading = false;
      __store.set('movieItems', st.items.slice());
      moviePage = st.page || 1;
      moviePageCount = st.pageCount || 1;
      movieTotal = st.total || movieItems.length;
      movieKw = '';
      setPagedPool(movieItems, 'movie', true);
      renderMovieGridTo(movieItems, gridEl);
      /* b87：正向状态（已恢复第 N 页 / 缓存命中 / 共 N 部）不再弹提示 —— 列表内容本身即结果，
         用户明确要求列表内部不要出现提示框。失败态仍保留 catNote(err)。 */
      if (onDone) onDone(true);
      return;
    }

    /* 单页缓存命中：直接渲染到分类网格（不再走 applyLibraryPage —— 它会渲染到首页 mainEl） */
    /* b195：同理，单页缓存命中也不受防抖影响 */
    var cached = libCacheGet(key, 1);
    if (cached && cached.data){
      libReqSeq++;
      movieLoading = false;
      var cdata = cached.data.slice();
      __store.set('movieItems', cdata);
      moviePage = cached.page || 1;
      moviePageCount = cached.pagecount || (cdata.length ? 1 : 0);
      movieTotal = cached.total || cdata.length;
      movieKw = '';
      setPagedPool(movieItems, 'movie', true);
      renderMovieGridTo(movieItems, gridEl);
      if (onDone) onDone(true);
      return;
    }

    /* b195：走到这里说明内存/单页缓存都没有可恢复的数据。
       250ms 内刚打过同一个分类（allowNet=false）就不再重复发请求，
       但注意 —— 这里绝不能递增 libReqSeq：那次在途请求正是唯一可能带来数据的请求，
       把它作废掉会让页面永远停在加载态。只给新网格一个明确的加载提示即可。 */
    var reqCat = cat;
    if (!allowNet){
      movieLoading = true;
      setHtml(gridEl, '<div class="cat-empty"><span class="big">⏳</span>正在加载' +
        (catDisplayName(reqCat) || '影视') + '片库…</div>', '08-source-core:455-gated');
      return;
    }
    var seq = ++libReqSeq;
    movieLoading = true;
    var nm = catDisplayName(reqCat) || '影视';
    setHtml(gridEl, '<div class="cat-empty"><span class="big">⏳</span>正在加载' + nm + '片库…</div>', '08-source-core:440');

    if (!mvUrl('list', { cat: reqCat, pg: 1 })){
      movieLoading = false;
      setHtml(gridEl, '<div class="cat-empty"><span class="big">📭</span>暂无可用影视源<span class="sub">请到「我的 → 源管理」添加</span></div>', '08-source-core:444');
      return;
    }
    fetch(mvUrl('list', { cat: reqCat, pg: 1 }))
      .then(function(r){ return r.json(); })
      .then(function(res){
        if (seq !== libReqSeq) return;
        /* b195：第二个守卫 —— 容器可能已经被下一次 renderCatPage 替换掉
           （快速双击 tab 时就是这样）。此时数据仍要写进缓存给下次复用，
           但绝不能再往已脱离文档的旧节点里渲染，否则用户看到的新节点永远是空的。 */
        var alive = isAliveEl(gridEl);
        movieLoading = false;
        if (!res || res.code !== 0){
          catNote('片库加载失败，请稍后重试', true);
          elogAdd('ui', '片库加载失败：' + nm);
          if (alive) setHtml(gridEl, '<div class="cat-empty"><span class="big">⚠️</span>片库加载失败<span class="sub">点击上方分类可重试</span></div>', '08-source-core:455');
          if (onDone) onDone(false);
          return;
        }
        /* 后端 /api/movie/list 与 /api/gen/list 统一返回 data 数组（此前误读 res.list 导致恒为空） */
        var data = (res.data || []).slice();
        __store.set('movieItems', data);
        moviePage = res.page || 1;
        moviePageCount = res.pagecount || (data.length ? 1 : 0);
        movieTotal = res.total || data.length;
        movieKw = '';
        setPagedPool(movieItems, 'movie', true);
        /* b84：用入口处固定的 key，不再用回调时的 reqCat 重算键 */
        libCachePut(key, moviePage, res);
        libState[key] = { items: movieItems.slice(), page: moviePage, pageCount: moviePageCount, total: movieTotal };
        /* b85：首屏成功即落盘（下次进分类页零请求直出，直到下拉刷新才作废） */
        catCacheSave(ns, reqCat);
        /* b195：数据/缓存照常写入。
           容器若已脱离文档（双击 tab 时页面被重建过），不能就地渲染，
           但也不能把新页面丢在「正在加载…」里——那里因为防抖不会再发请求。
           所以改为渲染到当前文档中活跃的分类网格上。 */
        if (alive) {
          renderMovieGridTo(movieItems, gridEl);
        } else {
          var liveGrid = document.getElementById('catGrid');
          if (liveGrid && isAliveEl(liveGrid)){
            renderMovieGridTo(movieItems, liveGrid);
            __store.set('movieContainer', liveGrid);
          }
        }
        if (onDone) onDone(true);
      })
      .catch(function(e){
        if (seq !== libReqSeq) return;
        movieLoading = false;
        var em = (e && e.message ? e.message : String(e));
        catNote('加载失败：' + em, true);
        elogAdd('ui', '片库加载失败：' + nm + '（' + em + '）');
        setHtml(gridEl, '<div class="cat-empty"><span class="big">⚠️</span>加载失败<span class="sub">' + esc(e && e.message ? e.message : String(e)) + '</span></div>', '08-source-core:481');
        if (onDone) onDone(false);
      });
  }

  /* ===== 分类页下拉刷新（b85）=====
     手势绑在 #catBody（分类页唯一滚动容器）上，只在滚到顶部时接管：
       touchstart  记录起点（scrollTop>0 直接不接管，交给正常滚动）
       touchmove   先锁方向（横向手势让给分类标签栏），纵向向下则阻尼跟手、写 --pull 驱动指示器
       touchend    过阈值 → doCatRefresh()，否则收回
     主动刷新 = 清掉该分类的三层缓存 + 重发第 1 页；「加载更多」不经过这里，也不作废缓存。 */
  var CAT_PULL_TRIG = 56;      /* 触发阈值（阻尼后的位移 px） */
  var CAT_PULL_MAX = 92;       /* 指示器最大位移 */
  var CAT_PULL_DAMP = 0.45;    /* 跟手阻尼，手感更「黏」 */
  var catPullEl = null;
  __store.def('catPullEl', 'ui', catPullEl, function(){ return catPullEl; }, function(v){ catPullEl = v; });
  var catPull = { on: false, busy: false, y0: 0, x0: 0, dy: 0, locked: false };
  __store.def('catPull', 'ui', catPull, function(){ return catPull; }, function(v){ catPull = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */

  /* 指示器随 catBody 一起被整块重建（renderCatPage 会重写 catBody.innerHTML），
     所以每次取用都必须重新查节点，不能一直拿着旧引用。 */
  function catPullFind(){
    __store.set('catPullEl', document.getElementById('catPull'));
    return catPullEl;
  }
  function catPullHtml(){
    return '<div class="cat-pull" id="catPull"><span class="cpi">↓</span>'
         + '<span class="cpt">下拉刷新</span></div>';
  }

  function catPullSet(d){
    var el = catPullEl || catPullFind();
    if (!el) return;
    __store.set('catPullEl', el);
    if (!el.classList.contains('on')){
      el.classList.remove('back');
      el.classList.add('on');
    }
    try { document.documentElement.style.setProperty('--pull', d + 'px'); } catch (e) {}
    el.classList.toggle('ready', d >= CAT_PULL_TRIG);
    if (!el.classList.contains('loading')){
      var t = el.querySelector('.cpt');
      var i = el.querySelector('.cpi');
      if (t) t.textContent = (d >= CAT_PULL_TRIG) ? '松开刷新' : '下拉刷新';
      if (i) i.textContent = '↓';
    }
  }

  function catPullHide(){
    var el = catPullEl || catPullFind();
    if (!el) return;
    __store.set('catPullEl', el);
    el.classList.remove('ready', 'loading');
    el.classList.add('on', 'back');          /* 保留 .on 让高度能过渡到 0，收完再摘 */
    try { document.documentElement.style.setProperty('--pull', '0px'); } catch (e) {}
    setTimeout(function(){
      el.classList.remove('on', 'back');
      var t = el.querySelector('.cpt');
      if (t) t.textContent = '下拉刷新';
    }, 240);
  }

  /* b86：分类页提示条 —— 刷新结果、缓存来源、加载失败统一显示在片库列表内部顶部。
     节点由 renderCatPage 预先渲染为 #catNote（网格之前的兄弟节点），这里只改内容与显隐，
     因此 loadCatLibrary 反复替换 catGrid.innerHTML 不会把它弄丢。
     以前这些文案走 setStatus 写首页状态栏，但 homeStatusAllowed() 在非首页直接 return，
     分类页里等于毫无反馈 —— 这就是「下拉刷新完什么都不提示」的根因。 */
  var CAT_NOTE_MS = 3200;
  function catNoteApply(){
    var el = document.getElementById('catNote');
    if (!el) return;
    var n = catState.note;
    if (!n || !n.w){ el.style.display = 'none'; el.textContent = ''; return; }
    el.style.display = '';
    el.className = 'cat-note' + (n.err ? ' err' : '');
    el.textContent = n.w;
  }
  function catNote(msg, isErr){
    if (catNote.__t){ clearTimeout(catNote.__t); catNote.__t = null; }
    if (!msg){ catState.note = null; catNoteApply(); return; }
    var n = { w: String(msg), err: !!isErr };
    catState.note = n;
    catNoteApply();
    catNote.__t = setTimeout(function(){
      catNote.__t = null;
      if (catState.note === n){ catState.note = null; catNoteApply(); }
    }, CAT_NOTE_MS);
  }

  /* b86：「加载更多」这类共用逻辑既服务首页也服务分类页。
     首页提示照旧写底部状态栏；分类页状态栏不可见（homeStatusAllowed 拦掉），
     所以改显示在片库列表内部，错误同时落错误日志（与 setStatus 的收敛规则保持一致）。 */
  function litStatus(msg, isErr){
    if (curTab !== 'cat'){ setStatus(msg, isErr); return; }
    /* 分类页：成功态静默（列表内容即结果），失败才提示 + 落日志 */
    if (!isErr) return;
    if (!ELOG_HINT_RE.test(String(msg))) elogAdd('ui', msg);
    catNote(msg, true);
  }

  /* 主动刷新：作废该分类缓存并重发第 1 页（唯一会让本地缓存失效的入口） */
  function doCatRefresh(){
    if (catPull.busy) return;
    var gridEl = document.getElementById('catGrid');
    var s = catSource();
    var cat = catState.catId;
    if (!gridEl || !s || s.kind !== 'movie' || !cat){ catPullHide(); return; }
    catPull.busy = true;
    /* b107：刷新中不再展开顶部「↻ 刷新中…」动态指示器（用户要求去掉该提示）。
       松手即收起指示器，刷新进度由列表内容本身反映。 */
    catPullHide();
    catState.page = 1;
    /* 内存多页快照 + 单页响应 + localStorage 持久副本，一次清干净 */
    catCacheDrop(libNs(), cat);
    __store.set('reqSrcOverride', s);
    __store.set('movieContainer', gridEl);
    loadCatLibrary(cat, 1, gridEl, true, function(ok){
      catPull.busy = false;
      /* b87：刷新一结束就收起指示器，不写「已刷新 / 刷新失败」字样，也不再弹「已刷新「X」片库（共 N 部）」
         那种提示框 —— 刷新结果由列表内容直接体现。只有失败才留一条错误提示并落错误日志。 */
      catPullHide();
      if (!ok){
        catNote('刷新失败，请稍后重试', true);
        elogAdd('ui', '下拉刷新失败：' + (catDisplayName(cat) || '影视'));
      }
    });
  }

  function bindCatPull(){
    if (bindCatPull.__done) return;
    bindCatPull.__done = true;
    catPullFind();
    var body = document.getElementById('catBody');
    if (!body) return;

    body.addEventListener('touchstart', function(ev){
      if (catPull.busy) return;
      if (!ev.touches || ev.touches.length !== 1){ catPull.on = false; return; }
      /* 非顶部不接管：否则会把正常上滑滚动当成下拉 */
      if ((body.scrollTop || 0) > 0){ catPull.on = false; return; }
      catPull.on = true; catPull.locked = false; catPull.dy = 0;
      catPull.y0 = ev.touches[0].clientY;
      catPull.x0 = ev.touches[0].clientX;
    }, { passive: true });

    body.addEventListener('touchmove', function(ev){
      if (!catPull.on || catPull.busy) return;
      var t = ev.touches && ev.touches[0];
      if (!t) return;
      var raw = t.clientY - catPull.y0;
      var ax = Math.abs(t.clientX - catPull.x0);
      if (!catPull.locked){
        if (ax < 6 && Math.abs(raw) < 6) return;    /* 位移太小，方向还没定 */
        catPull.locked = true;
        if (ax > Math.abs(raw)){ catPull.on = false; return; }  /* 横向：让给分类标签栏 */
      }
      if (raw <= 0){ catPull.dy = 0; catPullHide(); return; }   /* 往上滑：交还滚动 */
      if ((body.scrollTop || 0) > 0){ catPull.on = false; catPullHide(); return; }
      var d = Math.min(CAT_PULL_MAX, raw * CAT_PULL_DAMP);
      catPull.dy = d;
      catPullSet(d);
      /* 接管这次滑动，避免 WebView 回弹/误触内容 */
      if (ev.cancelable) ev.preventDefault();
    }, { passive: false });

    var end = function(){
      if (!catPull.on) return;
      catPull.on = false;
      if (catPull.busy) return;
      if (catPull.dy >= CAT_PULL_TRIG) doCatRefresh();
      else catPullHide();
      catPull.dy = 0;
    };
    body.addEventListener('touchend', end, { passive: true });
    body.addEventListener('touchcancel', end, { passive: true });
  }

  /* 渲染片库网格到指定容器（复用 renderMovieGrid 逻辑） */
  function renderMovieGridTo(list, container){
    var pool = list || [];
    if (!pool.length){
      setHtml(container, '<div class="cat-empty"><span class="big">😕</span>该分类暂无内容<span class="sub">可切换其他分类或播放源</span></div>', '08-source-core:662');
      return;
    }
    var cardsHtml = '';
    for (var i = 0; i < pool.length; i++){
      var d = pool[i];
      cardsHtml += '<div class="card" data-idx="' + i + '" data-src="' + esc(listSrcId()) + '">';
      cardsHtml += '<div class="cover">';
      cardsHtml += '<div class="ph">暂无封面</div>';
      if (d.pic) {
        cardsHtml += '<img src="' + esc(absPic(d.pic, listSrcId(), listCoverKind())) + '" loading="lazy" referrerpolicy="no-referrer" ' +
                'onerror="this.style.display=\'none\'">';
      }
      /* 角标（b312）：同 18-movie.js —— 条目自带 badge 优先，否则用当前分类名。
         留空时行为不变。读取顺序 badge → class，兼容后端的字段命名。 */
      var _bd = String(d.badge || d['class'] || '').trim();
      cardsHtml += '<span class="badge">' + esc(_bd || catDisplayName(movieCat) || '影视') + '</span>';
      cardsHtml += '</div>';
      cardsHtml += '<div class="info">';
      cardsHtml += '<div class="title">' + esc(d.name) + '</div>';
      cardsHtml += '<div class="meta">';
      /* b311：与 18-movie.js 的搜索渲染保持一致 —— 有 remarks 就显示，不再限定模式。
         本函数当前只用于片库（movieMode 恒为 'lib'），但把条件收紧没有意义：
         它依赖「调用方一定设了 lib」这个隐式前提，一旦将来从别的入口复用
         就会静默丢掉备注。回落链保持不变：remarks 优先，其次 en。 */
      if (d.remarks) cardsHtml += '<span class="tag">' + esc(d.remarks) + '</span>';
      else if (d.en) cardsHtml += '<span class="tag">' + esc(d.en) + '</span>';
      cardsHtml += '<span class="score">查看剧集</span>';
      cardsHtml += '</div></div></div>';
    }
    var lm = loadMoreHtml();
    setHtml(container, '<div class="grid">' + cardsHtml + '</div>' + lm, '08-source-core:686');

    var cards = container.querySelectorAll('.card');
    for (var k = 0; k < cards.length; k++){
      cards[k].onclick = (function(idx, sid){
        return function(){ onMovieCardClick(pool[idx], sid); };
      })(Number(cards[k].getAttribute('data-idx')), cards[k].getAttribute('data-src'));
    }
    bindLoadMore();
    /* b84：卡片已落地，此时才具备恢复滚动条所需的内容高度 */
    flushCatScroll();
  }

  /* ===================================================================
     ===== 图标注册表（b230）=====

     界面只写语义名（icon('back')），画什么由「外观 → 图标库」决定。

     为什么用语义名而不是图形名：
       · 换库时图形名会变（Material 叫 arrow_back，Lucide 叫 arrow-left），
         语义名不会 —— 调用点才不用跟着库改。
       · 同一语义在不同库可能是不同图形，差异收敛在注册表内部。

     四套数据都输出内联 SVG（b234 起 Material 也从字体改成 SVG 包）：
       · Normal   : 完整 SVG 字符串（沿用旧 ICON_SVG，零视觉变化）
       · Material : path + viewBox "0 -960 960 960"（Material 独有坐标系）
       · Lucide   : path + viewBox "0 0 24 24"，描边式
       · Phosphor : path + viewBox "0 0 256 256"，填充式

     为什么 Material 不走字体：字体包 Outlined 全量 324KB，而本项目
     只用 31 个图标，SVG 包合计仅 6.8KB。且 SVG 无 FOUT、不依赖第三方域名。

     三套外部库的坐标系各不相同，渲染时不能混用外壳 —— 这是最容易出错的地方：
       Material 纵向原点是 -960（不是 0），照抄错会让图标整体偏移出可视区。
     =================================================================== */

  /* class="ico" 必须带上：base.css 里 .ico 定义了尺寸(width:1em)与
     stroke/fill 规则，各容器（.tb-i .ico / .ditem .ic .ico …）也都以
     这个 class 为锚点做尺寸微调。少了它，SVG 没有宽高会塌成 0 —— 
     表现为「图标整个不见了」（b230 首版就是这个 bug）。 */
  var ICO_SHELL = 'class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  /* 实心型额外带 fill 类：.ico 的 fill:none 是 CSS 声明，
     优先级高于 SVG 的 fill 属性，不加类会两个都不生效而彻底不可见 */
  var ICO_SHELL_FILL = 'class="ico fill" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"';

  var ICON_DEFS = {
    /* ---------- 导航 ---------- */
    back: {
      /* 替代排版字符 ‹ (U+2039)：那是引号不是图标，会跟字号放大撑变形 */
      c: '<svg ' + ICO_SHELL + '><path d="M15 5l-7 7 7 7"/></svg>',
      l: 'm15 18-6-6 6-6'
    },
    'chevron-right': {
      c: '<svg ' + ICO_SHELL + '><path d="M9 5l7 7-7 7"/></svg>',
      l: 'm9 18 6-6-6-6'
    },
    'chevron-down': {
      c: '<svg ' + ICO_SHELL + ' stroke-width="2.2"><path d="M6 9l6 6 6-6"/></svg>',
      l: 'm6 9 6 6 6-6'
    },
    close: {
      c: '<svg ' + ICO_SHELL + '><path d="M6 6l12 12M18 6L6 18"/></svg>',
      l: 'M18 6 6 18M6 6l12 12'
    },
    home: {
      c: '<svg ' + ICO_SHELL + '><path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/></svg>',
      l: 'm3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'
    },
    compass: {
      c: '<svg ' + ICO_SHELL + '><circle cx="12" cy="12" r="9"/>' +
         '<path d="m16 8-2.5 5.5L8 16l2.5-5.5z"/></svg>',
      l: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm4 5-2.5 5.5L8 16l2.5-5.5z'
    },
    link: {
      c: '<svg ' + ICO_SHELL + '><path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1.5 1.5"/>' +
         '<path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1.5-1.5"/></svg>',
      l: 'M9 17H7A5 5 0 0 1 7 7h2M15 7h2a5 5 0 0 1 0 10h-2M8 12h8'
    },
    tv: {
      c: '<svg ' + ICO_SHELL + '><rect x="3" y="7" width="18" height="13" rx="2"/>' +
         '<path d="m8 3 4 4 4-4"/></svg>',
      l: 'M3 7h18v13H3zm5-4 4 4 4-4'
    },
    user: {
      c: '<svg ' + ICO_SHELL + '><circle cx="12" cy="8" r="4"/>' +
         '<path d="M5 21v-1a7 7 0 0 1 14 0v1"/></svg>',
      l: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM5 21v-1a7 7 0 0 1 14 0v1'
    },

    /* ---------- 操作 ---------- */
    play: {
      c: '<svg ' + ICO_SHELL_FILL + '><path d="M8 5v14l11-7z"/></svg>',
      l: 'm8 5 11 7-11 7z'
    },
    pause: {
      c: '<svg ' + ICO_SHELL_FILL + '><rect x="6" y="5" width="4" height="14" rx="1"/>' +
         '<rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
      l: 'M6 5h4v14H6zM14 5h4v14h-4z'
    },
    edit: {
      c: '<svg ' + ICO_SHELL_FILL + '><path d="M4 16.5V20h3.5L18.1 9.4l-3.5-3.5L4 16.5zM20.6 6.9c.4-.4.4-1 0-1.4l-2.1-2.1c-.4-.4-1-.4-1.4 0l-1.4 1.4 3.5 3.5 1.4-1.4z"/></svg>',
      l: 'M4 20h4L20 8l-4-4L4 16zM14 6l4 4'
    },
    more: {
      c: '<svg ' + ICO_SHELL_FILL + '><circle cx="12" cy="5" r="2"/>' +
         '<circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
      /* Lucide 官方数据：三条 0.01 长的线段，配合 stroke-linecap="round"
         由浏览器渲染成圆点。lucide 分支现在固定走描边外壳，能正确显示。
         （曾经误用 fill 外壳导致完全不可见，见 icon() 里 lucide 分支的说明） */
      l: 'M12 5h.01M12 12h.01M12 19h.01'
    },
    plus: {
      c: '<svg ' + ICO_SHELL + ' stroke-width="2.2"><path d="M12 5v14M5 12h14"/></svg>',
      l: 'M12 5v14M5 12h14'
    },
    check: {
      c: '<svg ' + ICO_SHELL + ' stroke-width="2.5"><path d="M4 12.5l5 5L20 6.5"/></svg>',
      l: 'M20 6 9 17l-5-5'
    },
    refresh: {
      c: '<svg ' + ICO_SHELL + '><path d="M20 11.5a8 8 0 1 0-2.2 6.2"/><path d="M20 4.5v5h-5"/></svg>',
      l: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6'
    },
    search: {
      c: '<svg ' + ICO_SHELL + '><circle cx="11" cy="11" r="7"/><path d="m16.5 16.5 4 4"/></svg>',
      l: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm4.2 11.2L20 20'
    },
    download: {
      c: '<svg ' + ICO_SHELL + '><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M4 20h16"/></svg>',
      l: 'M12 4v11M7 11l5 5 5-5M4 20h16'
    },
    'arrow-up': {
      c: '<svg ' + ICO_SHELL + '><path d="M12 20V5"/><path d="m6 11 6-6 6 6"/></svg>',
      l: 'M12 20V5M6 11l6-6 6 6'
    },
    menu: {
      c: '<svg ' + ICO_SHELL + '><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
      l: 'M4 7h16M4 12h16M4 17h16'
    },
    fullscreen: {
      c: '<svg ' + ICO_SHELL + '><path d="M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5"/></svg>',
      l: 'M4 9V4h5M20 15v5h-5M15 4h5v5M9 20H4v-5'
    },
    'fullscreen-exit': {
      c: '<svg ' + ICO_SHELL + '><path d="M9 4H4v5M15 20h5v-5M20 9V4h-5M4 15v5h5"/></svg>',
      l: 'M9 4H4v5M15 20h5v-5M20 9V4h-5M4 15v5h5'
    },

    /* ---------- 内容 ---------- */
    movie: {
      c: '<svg ' + ICO_SHELL + '><rect x="3" y="5" width="18" height="14" rx="2"/>' +
         '<path d="M3 10h18M8 5v5M16 5v5"/></svg>',
      l: 'M3 5h18v14H3zM3 10h18M8 5v5M16 5v5'
    },
    star: {
      c: '<svg ' + ICO_SHELL + '><path d="m12 4 2.4 5.1 5.6.8-4 3.9 1 5.6L12 16.8 7 19.4l1-5.6-4-3.9 5.6-.8z"/></svg>',
      l: 'm12 4 2.4 5.1 5.6.8-4 3.9 1 5.6L12 16.8 7 19.4l1-5.6-4-3.9 5.6-.8z'
    },
    settings: {
      c: '<svg ' + ICO_SHELL + '><circle cx="12" cy="12" r="3.2"/>' +
         '<path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8"/></svg>',
      l: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M18.4 5.6l-1.8 1.8M7.4 16.6l-1.8 1.8'
    },
    history: {
      c: '<svg ' + ICO_SHELL + '><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>' +
         '<path d="M12 8v4.5l3 1.8"/></svg>',
      l: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v4.5l3 1.8'
    },
    signal: {
      c: '<svg ' + ICO_SHELL + '><path d="M4.5 12a10.6 10.6 0 0 1 15 0"/>' +
         '<path d="M7.8 15.3a6 6 0 0 1 8.4 0"/><path d="M11 18.6a1.4 1.4 0 0 1 2 0"/></svg>',
      l: 'M4.5 12a10.6 10.6 0 0 1 15 0M7.8 15.3a6 6 0 0 1 8.4 0M11 18.6a1.4 1.4 0 0 1 2 0'
    },
    lock: {
      c: '<svg ' + ICO_SHELL + '><rect x="5" y="11" width="14" height="9" rx="2"/>' +
         '<path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
      l: 'M5 11h14v9H5zM8 11V8a4 4 0 0 1 8 0v3'
    },
    switch: {
      c: '<svg ' + ICO_SHELL + '><path d="M4 8h13l-3-3"/><path d="M20 16H7l3 3"/></svg>',
      l: 'M4 8h13l-3-3M20 16H7l3 3'
    },
    warning: {
      c: '<svg ' + ICO_SHELL + '><path d="M12 4 2.8 20h18.4z"/><path d="M12 10v4"/><path d="M12 17.2v.1"/></svg>',
      l: 'M12 4 2.8 20h18.4zM12 10v4M12 17.2v.1'
    },
    update: {
      c: '<svg ' + ICO_SHELL + '><path d="M12 4v10"/><path d="m8 10 4 4 4-4"/>' +
         '<path d="M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1"/></svg>',
      l: 'M12 4v10M8 10l4 4 4-4M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1'
    }
  };

  var ICON_SET_KEY = 'ui_icon_set';
  function iconSetKey(){
    try {
      var v = localStorage.getItem(ICON_SET_KEY);
      if (v === 'material' || v === 'lucide' || v === 'phosphor') return v;
    } catch (e) {}
    return 'current';
  }
  function iconSetApply(k){
    try { localStorage.setItem(ICON_SET_KEY, k || 'current'); } catch (e) {}
  }

  /**
   * 取一个图标（b230）。
   * @param name 语义名，见 ICON_DEFS；未知名字返回空串（无脑拼接不会坏版）
   */
  /* ===== Material Symbols 路径数据（b234）=====

     用户决定用 SVG 包而不是字体包。理由（也是这个选择的实际代价对比）：
       · 字体包：Outlined 全量 324KB，四轴全开 4MB —— 会让 2.8MB 的 APK 增 11%
       · SVG 包：只取用到的 31 个 path，合计约 6.8KB
     本项目只用到 31 个图标，SVG 包体积优势压倒性，且没有 FOUT 闪烁、
     不依赖第三方域名、渲染结果确定。

     数据来源 @material-symbols/svg-400@0.28.0 的 outlined 变体
     （用户选的是「描边」风格）。

     形态注意：Material Symbols 的 viewBox 是 "0 -960 960 960"
     —— 纵向原点是 -960 而不是 0，这是它独有的坐标系。
     外壳必须照抄这个 viewBox，否则图标会整体偏移出可视区。
     渲染方式仍是 fill（填充路径），不是 stroke。

     chevron-down 说明：官方 expand_more 在 0.28.0 的 outlined 目录下
     取不到，改用语义相同的 keyboard_arrow_down（同为向下箭头）。 */
  var MATERIAL = {
    back: 'm274-450 248 248-42 42-320-320 320-320 42 42-248 248h526v60H274Z',
    'chevron-right': 'M530-481 332-679l43-43 241 241-241 241-43-43 198-198Z',
    'chevron-down': 'M480-344 240-584l43-43 197 197 197-197 43 43-240 240Z',
    close: 'm249-207-42-42 231-231-231-231 42-42 231 231 231-231 42 42-231 231 231 231-42 42-231-231-231 231Z',
    home: 'M220-180h150v-250h220v250h150v-390L480-765 220-570v390Zm-60 60v-480l320-240 320 240v480H530v-250H430v250H160Zm320-353Z',
    compass: 'm303-303 270-83 83-270-270 83-83 270Zm176.76-137q-16.76 0-28.26-11.74-11.5-11.73-11.5-28.5 0-16.76 11.74-28.26 11.73-11.5 28.5-11.5 16.76 0 28.26 11.74 11.5 11.73 11.5 28.5 0 16.76-11.74 28.26-11.73 11.5-28.5 11.5Zm.51 360q-82.74 0-155.5-31.5Q252-143 197.5-197.5t-86-127.34Q80-397.68 80-480.5t31.5-155.66Q143-709 197.5-763t127.34-85.5Q397.68-880 480.5-880t155.66 31.5Q709-817 763-763t85.5 127Q880-563 880-480.27q0 82.74-31.5 155.5Q817-252 763-197.68q-54 54.31-127 86Q563-80 480.27-80Zm.22-60Q622-140 721-239.49q99-99.48 99-241Q820-622 721-721t-240.51-99q-141.52 0-241 99Q140-622 140-480.49q0 141.52 99.49 241 99.48 99.49 241 99.49ZM480-480Z',
    link: 'M450-280H280q-83 0-141.5-58.5T80-480q0-83 58.5-141.5T280-680h170v60H280q-58.33 0-99.17 40.76-40.83 40.77-40.83 99Q140-422 180.83-381q40.84 41 99.17 41h170v60ZM325-450v-60h310v60H325Zm185 170v-60h170q58.33 0 99.17-40.76 40.83-40.77 40.83-99Q820-538 779.17-579q-40.84-41-99.17-41H510v-60h170q83 0 141.5 58.5T880-480q0 83-58.5 141.5T680-280H510Z',
    tv: 'm383-350 267-170-267-170v340Zm-53 230v-80H140q-24 0-42-18t-18-42v-520q0-24 18-42t42-18h680q24 0 42 18t18 42v520q0 24-18 42t-42 18H630v80H330ZM140-260h680v-520H140v520Zm0 0v-520 520Z',
    user: 'M480-481q-66 0-108-42t-42-108q0-66 42-108t108-42q66 0 108 42t42 108q0 66-42 108t-108 42ZM160-160v-94q0-38 19-65t49-41q67-30 128.5-45T480-420q62 0 123 15.5t127.92 44.69q31.3 14.13 50.19 40.97Q800-292 800-254v94H160Zm60-60h520v-34q0-16-9.5-30.5T707-306q-64-31-117-42.5T480-360q-57 0-111 11.5T252-306q-14 7-23 21.5t-9 30.5v34Zm260-321q39 0 64.5-25.5T570-631q0-39-25.5-64.5T480-721q-39 0-64.5 25.5T390-631q0 39 25.5 64.5T480-541Zm0-90Zm0 411Z',
    play: 'M320-203v-560l440 280-440 280Zm60-280Zm0 171 269-171-269-171v342Z',
    pause: 'M525-200v-560h235v560H525Zm-325 0v-560h235v560H200Zm385-60h115v-440H585v440Zm-325 0h115v-440H260v440Zm0-440v440-440Zm325 0v440-440Z',
    edit: 'M180-180h44l472-471-44-44-472 471v44Zm-60 60v-128l575-574q8-8 19-12.5t23-4.5q11 0 22 4.5t20 12.5l44 44q9 9 13 20t4 22q0 11-4.5 22.5T823-694L248-120H120Zm659-617-41-41 41 41Zm-105 64-22-22 44 44-22-22Z',
    more: 'M479.86-160Q460-160 446-174.14t-14-34Q432-228 446.14-242t34-14Q500-256 514-241.86t14 34Q528-188 513.86-174t-34 14Zm0-272Q460-432 446-446.14t-14-34Q432-500 446.14-514t34-14Q500-528 514-513.86t14 34Q528-460 513.86-446t-34 14Zm0-272Q460-704 446-718.14t-14-34Q432-772 446.14-786t34-14Q500-800 514-785.86t14 34Q528-732 513.86-718t-34 14Z',
    plus: 'M450-450H200v-60h250v-250h60v250h250v60H510v250h-60v-250Z',
    check: 'M378-246 154-470l43-43 181 181 384-384 43 43-427 427Z',
    refresh: 'M480-160q-133 0-226.5-93.5T160-480q0-133 93.5-226.5T480-800q85 0 149 34.5T740-671v-129h60v254H546v-60h168q-38-60-97-97t-137-37q-109 0-184.5 75.5T220-480q0 109 75.5 184.5T480-220q83 0 152-47.5T728-393h62q-29 105-115 169t-195 64Z',
    search: 'M796-121 533-384q-30 26-69.96 40.5Q423.08-329 378-329q-108.16 0-183.08-75Q120-479 120-585t75-181q75-75 181.5-75t181 75Q632-691 632-584.85 632-542 618-502q-14 40-42 75l264 262-44 44ZM377-389q81.25 0 138.13-57.5Q572-504 572-585t-56.87-138.5Q458.25-781 377-781q-82.08 0-139.54 57.5Q180-666 180-585t57.46 138.5Q294.92-389 377-389Z',
    download: 'M480-313 287-506l43-43 120 120v-371h60v371l120-120 43 43-193 193ZM220-160q-24 0-42-18t-18-42v-143h60v143h520v-143h60v143q0 24-18 42t-42 18H220Z',
    'arrow-up': 'M450-160v-526L202-438l-42-42 320-320 320 320-42 42-248-248v526h-60Z',
    menu: 'M120-240v-60h720v60H120Zm0-210v-60h720v60H120Zm0-210v-60h720v60H120Z',
    fullscreen: 'M120-120v-193h60v133h133v60H120Zm527 0v-60h133v-133h60v193H647ZM120-647v-193h193v60H180v133h-60Zm660 0v-133H647v-60h193v193h-60Z',
    'fullscreen-exit': 'M253-120v-133H120v-60h193v193h-60Zm394 0v-193h193v60H707v133h-60ZM120-647v-60h133v-133h60v193H120Zm527 0v-193h60v133h133v60H647Z',
    movie: 'm140-800 74 152h130l-74-152h89l74 152h130l-74-152h89l74 152h130l-74-152h112q24 0 42 18t18 42v520q0 24-18 42t-42 18H140q-24 0-42-18t-18-42v-520q0-24 18-42t42-18Zm0 212v368h680v-368H140Zm0 0v368-368Z',
    star: 'm323-245 157-94 157 95-42-178 138-120-182-16-71-168-71 167-182 16 138 120-42 178Zm-90 125 65-281L80-590l288-25 112-265 112 265 288 25-218 189 65 281-247-149-247 149Zm247-355Z',
    settings: 'm388-80-20-126q-19-7-40-19t-37-25l-118 54-93-164 108-79q-2-9-2.5-20.5T185-480q0-9 .5-20.5T188-521L80-600l93-164 118 54q16-13 37-25t40-18l20-127h184l20 126q19 7 40.5 18.5T669-710l118-54 93 164-108 77q2 10 2.5 21.5t.5 21.5q0 10-.5 21t-2.5 21l108 78-93 164-118-54q-16 13-36.5 25.5T592-206L572-80H388Zm48-60h88l14-112q33-8 62.5-25t53.5-41l106 46 40-72-94-69q4-17 6.5-33.5T715-480q0-17-2-33.5t-7-33.5l94-69-40-72-106 46q-23-26-52-43.5T538-708l-14-112h-88l-14 112q-34 7-63.5 24T306-642l-106-46-40 72 94 69q-4 17-6.5 33.5T245-480q0 17 2.5 33.5T254-413l-94 69 40 72 106-46q24 24 53.5 41t62.5 25l14 112Zm44-210q54 0 92-38t38-92q0-54-38-92t-92-38q-54 0-92 38t-38 92q0 54 38 92t92 38Zm0-130Z',
    history: 'M477-120q-149 0-253-105.5T120-481h60q0 125 86 213t211 88q127 0 215-89t88-216q0-124-89-209.5T477-780q-68 0-127.5 31T246-667h105v60H142v-208h60v106q52-61 123.5-96T477-840q75 0 141 28t115.5 76.5Q783-687 811.5-622T840-482q0 75-28.5 141t-78 115Q684-177 618-148.5T477-120Zm128-197L451-469v-214h60v189l137 134-43 43Z',
    signal: 'M805-69 411-463q-54 13-99.5 42T232-357l-63-63q37-37 76.5-65t94.5-50L229-646q-47 23-89 54.5T63-526L0-589q36-37 77-69t84-55l-92-92 43-43 736 736-43 43Zm-325-58q-36 0-63-27t-27-63q0-36 27-63t63-27q36 0 63 27t27 63q0 36-27 63t-63 27Zm248-230q-33-32-60-51.5T599-447L486-560q95 2 167.5 39T791-420l-63 63Zm169-169q-88-84-192.5-134T480-710q-37 0-71 4.5T352-693l-73-73q44-16 95.5-25t105.5-9q140 0 263.5 58T960-589l-63 63Z',
    lock: 'M220-80q-24.75 0-42.37-17.63Q160-115.25 160-140v-434q0-24.75 17.63-42.38Q195.25-634 220-634h70v-96q0-78.85 55.61-134.42Q401.21-920 480.11-920q78.89 0 134.39 55.58Q670-808.85 670-730v96h70q24.75 0 42.38 17.62Q800-598.75 800-574v434q0 24.75-17.62 42.37Q764.75-80 740-80H220Zm0-60h520v-434H220v434Zm260.17-140q31.83 0 54.33-22.03T557-355q0-30-22.67-54.5t-54.5-24.5q-31.83 0-54.33 24.5t-22.5 55q0 30.5 22.67 52.5t54.5 22ZM350-634h260v-96q0-54.17-37.88-92.08-37.88-37.92-92-37.92T388-822.08q-38 37.91-38 92.08v96ZM220-140v-434 434Z',
    switch: 'M273-160 80-353l193-193 42 42-121 121h316v60H194l121 121-42 42Zm414-254-42-42 121-121H450v-60h316L645-758l42-42 193 193-193 193Z',
    warning: 'm40-120 440-760 440 760H40Zm104-60h672L480-760 144-180Zm340.18-57q12.82 0 21.32-8.68 8.5-8.67 8.5-21.5 0-12.82-8.68-21.32-8.67-8.5-21.5-8.5-12.82 0-21.32 8.68-8.5 8.67-8.5 21.5 0 12.82 8.68 21.32 8.67 8.5 21.5 8.5ZM454-348h60v-224h-60v224Zm26-122Z',
    update: 'M260-40q-24 0-42-18t-18-42v-760q0-24 18-42t42-18h440q24 0 42 18t18 42v760q0 24-18 42t-42 18H260Zm0-90v30h440v-30H260Zm0-60h440v-580H260v580Zm220-128L325-473l43-43 82 82v-194h60v194l82-82 43 43-155 155ZM260-830h440v-30H260v30Zm0 0v-30 30Zm0 700v30-30Z',
  };

  /* ===== Phosphor Icons 路径数据（b233）=====

     为什么选 Phosphor：它提供 6 种权重（Thin/Light/Regular/Bold/Fill/Duotone），
     同一个图标既有描边版也有实心版 —— 正好解决 current 那套要手工维护
     ICO_SHELL / ICO_SHELL_FILL 两套外壳的问题。
     许可 MIT，可商用、界面无需署名。

     数据形态注意：Phosphor 是「填充型」图标，viewBox 是 0 0 256 256、
     用 fill 而不是 stroke —— 与 Lucide 的 0 0 24 24 描边式完全不同。
     所以渲染时必须换外壳，不能复用 ICO_SHELL。

     体积：31 个 path 合计约 10KB，比 Material 全量字体(324KB)小得多。 */
  var PHOSPHOR = {
    back: 'M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z',
    'chevron-right': 'M181.66,133.66l-80,80a8,8,0,0,1-11.32-11.32L164.69,128,90.34,53.66a8,8,0,0,1,11.32-11.32l80,80A8,8,0,0,1,181.66,133.66Z',
    'chevron-down': 'M213.66,101.66l-80,80a8,8,0,0,1-11.32,0l-80-80A8,8,0,0,1,53.66,90.34L128,164.69l74.34-74.35a8,8,0,0,1,11.32,11.32Z',
    close: 'M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z',
    home: 'M219.31,108.68l-80-80a16,16,0,0,0-22.62,0l-80,80A15.87,15.87,0,0,0,32,120v96a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V160h32v56a8,8,0,0,0,8,8h64a8,8,0,0,0,8-8V120A15.87,15.87,0,0,0,219.31,108.68ZM208,208H160V152a8,8,0,0,0-8-8H104a8,8,0,0,0-8,8v56H48V120l80-80,80,80Z',
    compass: 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216ZM172.42,72.84l-64,32a8.05,8.05,0,0,0-3.58,3.58l-32,64A8,8,0,0,0,80,184a8.1,8.1,0,0,0,3.58-.84l64-32a8.05,8.05,0,0,0,3.58-3.58l32-64a8,8,0,0,0-10.74-10.74ZM138,138,97.89,158.11,118,118l40.15-20.07Z',
    link: 'M240,88.23a54.43,54.43,0,0,1-16,37L189.25,160a54.27,54.27,0,0,1-38.63,16h-.05A54.63,54.63,0,0,1,96,119.84a8,8,0,0,1,16,.45A38.62,38.62,0,0,0,150.58,160h0a38.39,38.39,0,0,0,27.31-11.31l34.75-34.75a38.63,38.63,0,0,0-54.63-54.63l-11,11A8,8,0,0,1,135.7,59l11-11A54.65,54.65,0,0,1,224,48,54.86,54.86,0,0,1,240,88.23ZM109,185.66l-11,11A38.41,38.41,0,0,1,70.6,208h0a38.63,38.63,0,0,1-27.29-65.94L78,107.31A38.63,38.63,0,0,1,144,135.71a8,8,0,0,0,16,.45A54.86,54.86,0,0,0,144,96a54.65,54.65,0,0,0-77.27,0L32,130.75A54.62,54.62,0,0,0,70.56,224h0a54.28,54.28,0,0,0,38.64-16l11-11A8,8,0,0,0,109,185.66Z',
    tv: 'M216,64H147.31l34.35-34.34a8,8,0,1,0-11.32-11.32L128,60.69,85.66,18.34A8,8,0,0,0,74.34,29.66L108.69,64H40A16,16,0,0,0,24,80V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64ZM40,80H144V200H40ZM216,200H160V80h56V200Zm-16-84a12,12,0,1,1-12-12A12,12,0,0,1,200,116Zm0,48a12,12,0,1,1-12-12A12,12,0,0,1,200,164Z',
    user: 'M230.92,212c-15.23-26.33-38.7-45.21-66.09-54.16a72,72,0,1,0-73.66,0C63.78,166.78,40.31,185.66,25.08,212a8,8,0,1,0,13.85,8c18.84-32.56,52.14-52,89.07-52s70.23,19.44,89.07,52a8,8,0,1,0,13.85-8ZM72,96a56,56,0,1,1,56,56A56.06,56.06,0,0,1,72,96Z',
    play: 'M232.4,114.49,88.32,26.35a16,16,0,0,0-16.2-.3A15.86,15.86,0,0,0,64,39.87V216.13A15.94,15.94,0,0,0,80,232a16.07,16.07,0,0,0,8.36-2.35L232.4,141.51a15.81,15.81,0,0,0,0-27ZM80,215.94V40l143.83,88Z',
    pause: 'M200,32H160a16,16,0,0,0-16,16V208a16,16,0,0,0,16,16h40a16,16,0,0,0,16-16V48A16,16,0,0,0,200,32Zm0,176H160V48h40ZM96,32H56A16,16,0,0,0,40,48V208a16,16,0,0,0,16,16H96a16,16,0,0,0,16-16V48A16,16,0,0,0,96,32Zm0,176H56V48H96Z',
    edit: 'M227.31,73.37,182.63,28.68a16,16,0,0,0-22.63,0L36.69,152A15.86,15.86,0,0,0,32,163.31V208a16,16,0,0,0,16,16H92.69A15.86,15.86,0,0,0,104,219.31L227.31,96a16,16,0,0,0,0-22.63ZM51.31,160,136,75.31,152.69,92,68,176.68ZM48,179.31,76.69,208H48Zm48,25.38L79.31,188,164,103.31,180.69,120Zm96-96L147.31,64l24-24L216,84.68Z',
    more: 'M140,128a12,12,0,1,1-12-12A12,12,0,0,1,140,128ZM128,72a12,12,0,1,0-12-12A12,12,0,0,0,128,72Zm0,112a12,12,0,1,0,12,12A12,12,0,0,0,128,184Z',
    plus: 'M224,128a8,8,0,0,1-8,8H136v80a8,8,0,0,1-16,0V136H40a8,8,0,0,1,0-16h80V40a8,8,0,0,1,16,0v80h80A8,8,0,0,1,224,128Z',
    check: 'M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z',
    refresh: 'M240,56v48a8,8,0,0,1-8,8H184a8,8,0,0,1,0-16H211.4L184.81,71.64l-.25-.24a80,80,0,1,0-1.67,114.78,8,8,0,0,1,11,11.63A95.44,95.44,0,0,1,128,224h-1.32A96,96,0,1,1,195.75,60L224,85.8V56a8,8,0,1,1,16,0Z',
    search: 'M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z',
    download: 'M240,136v64a16,16,0,0,1-16,16H32a16,16,0,0,1-16-16V136a16,16,0,0,1,16-16H72a8,8,0,0,1,0,16H32v64H224V136H184a8,8,0,0,1,0-16h40A16,16,0,0,1,240,136Zm-117.66-2.34a8,8,0,0,0,11.32,0l48-48a8,8,0,0,0-11.32-11.32L136,108.69V24a8,8,0,0,0-16,0v84.69L85.66,74.34A8,8,0,0,0,74.34,85.66ZM200,168a12,12,0,1,0-12,12A12,12,0,0,0,200,168Z',
    'arrow-up': 'M205.66,117.66a8,8,0,0,1-11.32,0L136,59.31V216a8,8,0,0,1-16,0V59.31L61.66,117.66a8,8,0,0,1-11.32-11.32l72-72a8,8,0,0,1,11.32,0l72,72A8,8,0,0,1,205.66,117.66Z',
    menu: 'M224,128a8,8,0,0,1-8,8H40a8,8,0,0,1,0-16H216A8,8,0,0,1,224,128ZM40,72H216a8,8,0,0,0,0-16H40a8,8,0,0,0,0,16ZM216,184H40a8,8,0,0,0,0,16H216a8,8,0,0,0,0-16Z',
    fullscreen: 'M216,48V96a8,8,0,0,1-16,0V67.31l-42.34,42.35a8,8,0,0,1-11.32-11.32L188.69,56H160a8,8,0,0,1,0-16h48A8,8,0,0,1,216,48ZM98.34,146.34,56,188.69V160a8,8,0,0,0-16,0v48a8,8,0,0,0,8,8H96a8,8,0,0,0,0-16H67.31l42.35-42.34a8,8,0,0,0-11.32-11.32ZM208,152a8,8,0,0,0-8,8v28.69l-42.34-42.35a8,8,0,0,0-11.32,11.32L188.69,200H160a8,8,0,0,0,0,16h48a8,8,0,0,0,8-8V160A8,8,0,0,0,208,152ZM67.31,56H96a8,8,0,0,0,0-16H48a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V67.31l42.34,42.35a8,8,0,0,0,11.32-11.32Z',
    'fullscreen-exit': 'M144,104V64a8,8,0,0,1,16,0V84.69l42.34-42.35a8,8,0,0,1,11.32,11.32L171.31,96H192a8,8,0,0,1,0,16H152A8,8,0,0,1,144,104Zm-40,40H64a8,8,0,0,0,0,16H84.69L42.34,202.34a8,8,0,0,0,11.32,11.32L96,171.31V192a8,8,0,0,0,16,0V152A8,8,0,0,0,104,144Zm67.31,16H192a8,8,0,0,0,0-16H152a8,8,0,0,0-8,8v40a8,8,0,0,0,16,0V171.31l42.34,42.35a8,8,0,0,0,11.32-11.32ZM104,56a8,8,0,0,0-8,8V84.69L53.66,42.34A8,8,0,0,0,42.34,53.66L84.69,96H64a8,8,0,0,0,0,16h40a8,8,0,0,0,8-8V64A8,8,0,0,0,104,56Z',
    movie: 'M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40ZM40,88h80v80H40Zm96-16V56h32V72Zm-16,0H88V56h32Zm0,112v16H88V184Zm16,0h32v16H136Zm0-16V88h80v80Zm80-96H184V56h32ZM72,56V72H40V56ZM40,184H72v16H40Zm176,16H184V184h32v16Z',
    star: 'M239.18,97.26A16.38,16.38,0,0,0,224.92,86l-59-4.76L143.14,26.15a16.36,16.36,0,0,0-30.27,0L90.11,81.23,31.08,86a16.46,16.46,0,0,0-9.37,28.86l45,38.83L53,211.75a16.38,16.38,0,0,0,24.5,17.82L128,198.49l50.53,31.08A16.4,16.4,0,0,0,203,211.75l-13.76-58.07,45-38.83A16.43,16.43,0,0,0,239.18,97.26Zm-15.34,5.47-48.7,42a8,8,0,0,0-2.56,7.91l14.88,62.8a.37.37,0,0,1-.17.48c-.18.14-.23.11-.38,0l-54.72-33.65a8,8,0,0,0-8.38,0L69.09,215.94c-.15.09-.19.12-.38,0a.37.37,0,0,1-.17-.48l14.88-62.8a8,8,0,0,0-2.56-7.91l-48.7-42c-.12-.1-.23-.19-.13-.5s.18-.27.33-.29l63.92-5.16A8,8,0,0,0,103,91.86l24.62-59.61c.08-.17.11-.25.35-.25s.27.08.35.25L153,91.86a8,8,0,0,0,6.75,4.92l63.92,5.16c.15,0,.24,0,.33.29S224,102.63,223.84,102.73Z',
    settings: 'M128,80a48,48,0,1,0,48,48A48.05,48.05,0,0,0,128,80Zm0,80a32,32,0,1,1,32-32A32,32,0,0,1,128,160Zm88-29.84q.06-2.16,0-4.32l14.92-18.64a8,8,0,0,0,1.48-7.06,107.21,107.21,0,0,0-10.88-26.25,8,8,0,0,0-6-3.93l-23.72-2.64q-1.48-1.56-3-3L186,40.54a8,8,0,0,0-3.94-6,107.71,107.71,0,0,0-26.25-10.87,8,8,0,0,0-7.06,1.49L130.16,40Q128,40,125.84,40L107.2,25.11a8,8,0,0,0-7.06-1.48A107.6,107.6,0,0,0,73.89,34.51a8,8,0,0,0-3.93,6L67.32,64.27q-1.56,1.49-3,3L40.54,70a8,8,0,0,0-6,3.94,107.71,107.71,0,0,0-10.87,26.25,8,8,0,0,0,1.49,7.06L40,125.84Q40,128,40,130.16L25.11,148.8a8,8,0,0,0-1.48,7.06,107.21,107.21,0,0,0,10.88,26.25,8,8,0,0,0,6,3.93l23.72,2.64q1.49,1.56,3,3L70,215.46a8,8,0,0,0,3.94,6,107.71,107.71,0,0,0,26.25,10.87,8,8,0,0,0,7.06-1.49L125.84,216q2.16.06,4.32,0l18.64,14.92a8,8,0,0,0,7.06,1.48,107.21,107.21,0,0,0,26.25-10.88,8,8,0,0,0,3.93-6l2.64-23.72q1.56-1.48,3-3L215.46,186a8,8,0,0,0,6-3.94,107.71,107.71,0,0,0,10.87-26.25,8,8,0,0,0-1.49-7.06Zm-16.1-6.5a73.93,73.93,0,0,1,0,8.68,8,8,0,0,0,1.74,5.48l14.19,17.73a91.57,91.57,0,0,1-6.23,15L187,173.11a8,8,0,0,0-5.1,2.64,74.11,74.11,0,0,1-6.14,6.14,8,8,0,0,0-2.64,5.1l-2.51,22.58a91.32,91.32,0,0,1-15,6.23l-17.74-14.19a8,8,0,0,0-5-1.75h-.48a73.93,73.93,0,0,1-8.68,0,8,8,0,0,0-5.48,1.74L100.45,215.8a91.57,91.57,0,0,1-15-6.23L82.89,187a8,8,0,0,0-2.64-5.1,74.11,74.11,0,0,1-6.14-6.14,8,8,0,0,0-5.1-2.64L46.43,170.6a91.32,91.32,0,0,1-6.23-15l14.19-17.74a8,8,0,0,0,1.74-5.48,73.93,73.93,0,0,1,0-8.68,8,8,0,0,0-1.74-5.48L40.2,100.45a91.57,91.57,0,0,1,6.23-15L69,82.89a8,8,0,0,0,5.1-2.64,74.11,74.11,0,0,1,6.14-6.14A8,8,0,0,0,82.89,69L85.4,46.43a91.32,91.32,0,0,1,15-6.23l17.74,14.19a8,8,0,0,0,5.48,1.74,73.93,73.93,0,0,1,8.68,0,8,8,0,0,0,5.48-1.74L155.55,40.2a91.57,91.57,0,0,1,15,6.23L173.11,69a8,8,0,0,0,2.64,5.1,74.11,74.11,0,0,1,6.14,6.14,8,8,0,0,0,5.1,2.64l22.58,2.51a91.32,91.32,0,0,1,6.23,15l-14.19,17.74A8,8,0,0,0,199.87,123.66Z',
    history: 'M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm64-88a8,8,0,0,1-8,8H128a8,8,0,0,1-8-8V72a8,8,0,0,1,16,0v48h48A8,8,0,0,1,192,128Z',
    signal: 'M213.92,210.62a8,8,0,1,1-11.84,10.76l-52-57.15a60,60,0,0,0-57.41,7.24,8,8,0,1,1-9.42-12.93A75.43,75.43,0,0,1,128,144c1.28,0,2.55,0,3.82.1L104.9,114.49A108,108,0,0,0,61,135.31,8,8,0,0,1,49.73,134,8,8,0,0,1,51,122.77a124.27,124.27,0,0,1,41.71-21.66L69.37,75.4a155.43,155.43,0,0,0-40.29,24A8,8,0,0,1,18.92,87,171.87,171.87,0,0,1,58,62.86L42.08,45.38A8,8,0,1,1,53.92,34.62ZM128,192a12,12,0,1,0,12,12A12,12,0,0,0,128,192ZM237.08,87A172.3,172.3,0,0,0,106,49.4a8,8,0,1,0,2,15.87A158.33,158.33,0,0,1,128,64a156.25,156.25,0,0,1,98.92,35.37A8,8,0,0,0,237.08,87ZM195,135.31a8,8,0,0,0,11.24-1.3,8,8,0,0,0-1.3-11.24,124.25,124.25,0,0,0-51.73-24.2A8,8,0,1,0,150,114.24,108.12,108.12,0,0,1,195,135.31Z',
    lock: 'M208,80H176V56a48,48,0,0,0-96,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM96,56a32,32,0,0,1,64,0V80H96ZM208,208H48V96H208V208Zm-68-56a12,12,0,1,1-12-12A12,12,0,0,1,140,152Z',
    switch: 'M213.66,181.66l-32,32a8,8,0,0,1-11.32-11.32L188.69,184H48a8,8,0,0,1,0-16H188.69l-18.35-18.34a8,8,0,0,1,11.32-11.32l32,32A8,8,0,0,1,213.66,181.66Zm-139.32-64a8,8,0,0,0,11.32-11.32L67.31,88H208a8,8,0,0,0,0-16H67.31L85.66,53.66A8,8,0,0,0,74.34,42.34l-32,32a8,8,0,0,0,0,11.32Z',
    warning: 'M236.8,188.09,149.35,36.22h0a24.76,24.76,0,0,0-42.7,0L19.2,188.09a23.51,23.51,0,0,0,0,23.72A24.35,24.35,0,0,0,40.55,224h174.9a24.35,24.35,0,0,0,21.33-12.19A23.51,23.51,0,0,0,236.8,188.09ZM222.93,203.8a8.5,8.5,0,0,1-7.48,4.2H40.55a8.5,8.5,0,0,1-7.48-4.2,7.59,7.59,0,0,1,0-7.72L120.52,44.21a8.75,8.75,0,0,1,15,0l87.45,151.87A7.59,7.59,0,0,1,222.93,203.8ZM120,144V104a8,8,0,0,1,16,0v40a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,180Z',
    update: 'M224,48V96a8,8,0,0,1-8,8H168a8,8,0,0,1,0-16h28.69L182.06,73.37a79.56,79.56,0,0,0-56.13-23.43h-.45A79.52,79.52,0,0,0,69.59,72.71,8,8,0,0,1,58.41,61.27a96,96,0,0,1,135,.79L208,76.69V48a8,8,0,0,1,16,0ZM186.41,183.29a80,80,0,0,1-112.47-.66L59.31,168H88a8,8,0,0,0,0-16H40a8,8,0,0,0-8,8v48a8,8,0,0,0,16,0V179.31l14.63,14.63A95.43,95.43,0,0,0,130,222.06h.53a95.36,95.36,0,0,0,67.07-27.33,8,8,0,0,0-11.18-11.44Z',
  };

  /* 旧语义名 → 新语义名（b230）。
     改造前 ICON_SVG 里叫 chevron / full / exit，新注册表按「展开态」重新命名，
     但调用点分布在 4 个文件 —— 与其全改一遍引入笔误，不如在这里映射。
     以后新增图标请直接用新名，别名只为兼容存量。 */
  var ICON_ALIAS = {
    chevron: 'chevron-down',   /* 旧 chevron 是下拉箭头（b207 引入） */
    full: 'fullscreen',
    exit: 'fullscreen-exit'
  };

  function icon(name){
    var d = ICON_DEFS[ICON_ALIAS[name] || name];
    if (!d) return '';
    var set = iconSetKey();
    if (set === 'material'){
      /* b234：由字体方案改为 SVG 包（体积从 324KB 降到 6.8KB）。
         viewBox "0 -960 960 960" 是 Material 独有坐标系（纵向原点 -960），
         必须原样照抄，写成 0 0 960 960 会让图标偏出可视区。
         填充型，带 .fill 类避免被 .ico 的 fill:none 抹掉。 */
      var md = MATERIAL[ICON_ALIAS[name] || name];
      if (!md) return '';
      return '<svg class="ico fill" viewBox="0 -960 960 960" aria-hidden="true" ' +
             'fill="currentColor"><path d="' + md + '"/></svg>';
    }
    if (set === 'phosphor'){
      /* Phosphor 是填充型：外壳固定 fill=currentColor，无 stroke。
         不能用 .ico 的默认 fill:none，所以单独带 fill 类。 */
      var pd = PHOSPHOR[ICON_ALIAS[name] || name];
      if (!pd) return '';
      return '<svg class="ico fill" viewBox="0 0 256 256" aria-hidden="true" ' +
             'fill="currentColor"><path d="' + pd + '"/></svg>';
    }
    if (set === 'lucide'){
      /* 外壳已自带 class="ico"，这里不能再拼一次（会变成 class="ico" class="ico"）。

         b235 修正：Lucide 是「描边语言」的图标集，它的路径数据全部按 stroke 设计。
         之前把 edit/more 也套 fill 外壳是错的 ——
           · more 的数据是 'M12 5h.01' 这种 0.01 长的线段，靠 stroke-linecap="round"
             渲染成圆点；没有 stroke 就完全不可见；
           · edit 的数据后半段是开放线，填不出来。
         现在只有真正的实心图形（play/pause 三角与竖条）用 fill 外壳，
         其余一律描边 —— 这才是 Lucide 的本意。 */
      var useFill = (name === 'play' || name === 'pause');
      return '<svg ' + (useFill ? ICO_SHELL_FILL : ICO_SHELL) +
             '><path d="' + d.l + '"/></svg>';
    }
    return d.c;
  }

  /* 兼容旧调用点：iconSvg('x') 与 icon('x') 等价。
     保留这个名字是为了不让 20 处既有调用同时改，改动可分批验证。 */
  function iconSvg(n){ return icon(n); }

  /**
   * 填充页面里所有 [data-ico] 占位（b230）。
   *
   * <p>index.html 是静态文件，写不了函数调用，所以用属性占位，
   * 启动时统一注入。必须在 DOMContentLoaded 之后、首次渲染之前跑。
   *
   * @param root 限定范围，缺省整个文档；局部重绘后可只刷某个容器
   */
  function iconHydrate(root){
    var scope = root || document;
    var els;
    try { els = scope.querySelectorAll('[data-ico]'); } catch (e) { return; }
    for (var i = 0; i < els.length; i++){
      var el = els[i];
      var nm = el.getAttribute('data-ico');
      if (!nm) continue;
      /* 已注入过就跳过：避免重复渲染把内联 SVG 套娃 */
      if (el.getAttribute('data-ico-done') === '1') continue;
      var html = icon(nm);
      if (html){
        el.innerHTML = html;
        el.setAttribute('data-ico-done', '1');
      }
    }
  }
  /* ===================== 源管理页（底部「源管理」标签）===================== */
  function openSrcMgr(){
    smMode = 'list'; __store.set('smEditing', null); __store.set('smDelPending', null); __store.set('smMenuId', null); smHeadMenu = false;
    __store.set('smExportIds', null);
    goTab('src');
  }

  /* ===================== 源管理页（底部「源管理」标签）===================== */

  /* UI 层状态：筛选 / 搜索 / 连接测试结果 */
  var smFilter = 'all';   /* all | on | off */
  var smQuery  = '';      /* 名称或地址关键词 */
  var smTest   = {};      /* id -> {testing, ok, costMs, count, msg, only, search, category, detail} */
  __store.def('smTest', 'ui', smTest, function(){ return smTest; }, function(v){ smTest = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var smTestKw = {};      /* id -> 测试用影片名（留空 = 后端默认「电影」） */
  __store.def('smTestKw', 'ui', smTestKw, function(){ return smTestKw; }, function(v){ smTestKw = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var smTestOnly = {};    /* id -> 最近一次测试的分段：'' 全测 | search | cat | detail */
  __store.def('smTestOnly', 'ui', smTestOnly, function(){ return smTestOnly; }, function(v){ smTestOnly = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */

  /* b50：源管理页「初始状态」复位。编辑 / 导入 / 导出 是页内子视图（smMode），
     「使用方法」是弹窗（openDlg）。切换标签页离开源管理时统一复位并关闭弹窗，
     下次回到源管理页就是列表初始态（含筛选、批量勾选、滚动位置一并归零）。 */
  function resetSrcMgrState(){
    /* b209：离开源管理页时清掉脏检查基准。这里不做拦截 ——
       用户是主动切标签页走的，弹窗会被后续页面覆盖，体验更差；
       拦截只在表单内点「取消」时做。 */
    try { formSnap = null; } catch (e) {}
    smMode = 'list';
    __store.set('smEditing', null);
    __store.set('smDelPending', null);
    __store.set('smMenuId', null);
    __store.set('smExportIds', null);
    smHeadMenu = false;
    __store.set('smPicked', {});
    smBulkAsk = false;
    smFilter = 'all';
    smExportPick = false;      /* 退出导出选择模式，复选框恢复隐藏 */
    closeDlg();
    if (srcBodyEl) srcBodyEl.scrollTop = 0;
    /* 批量条是 fixed 悬浮，不在 srcBodyEl 内部，清空滚动体不会带走它，
       必须显式清空，否则离开源管理页后它还悬在其它页面上。 */
    var sbh = document.getElementById('smSelBarHost');
    if (sbh) setHtml(sbh, '', '09-category:39');
  }

  function renderSrcMgr(){
    if (!srcBodyEl) return;
    smHeadMenu = false;
    /* 只有「列表」模式才拆固定区；表单 / 导入导出是整页滚动，
       固定区必须清空，否则会残留「播放源管理 + 统计卡」压在上面。 */
    if (smMode === 'list'){
      if (srcHeadEl) setHtml(srcHeadEl, srcHeadHtml(), '09-category:48');
      setHtml(srcBodyEl, srcBodyHtml(), '09-category:49');
      pageSrcEl && pageSrcEl.classList.remove('no-srchead');
    } else {
      if (srcHeadEl) setHtml(srcHeadEl, '', '09-category:52');
      /* 非列表模式没有勾选概念，批量条必须收起（它是 fixed，不随滚动体消失） */
      var sbh0 = document.getElementById('smSelBarHost');
      if (sbh0) setHtml(sbh0, '', '09-category:55');
      pageSrcEl && pageSrcEl.classList.add('no-srchead');
      if (smMode === 'form'){
        setHtml(srcBodyEl, srcFormHtml(), '09-category:58');
        bindCatsWarn();
        bindCoverMode();
        /* b207：源类型自定义下拉。按钮每次重绘都是新节点，必须重新绑定。 */
        var _eb = document.getElementById('sfEngineBtn');
        if (_eb) _eb.addEventListener('click', function(){ openEnginePicker(); });
        syncEngineBtn();
        /* b212：请求头「填入 UA」按钮；b213：请求头「抓取」按钮 */
        bindFillUa();
        bindGrabHeaders();
        /* b209：表单刚渲染完就是「干净」状态，作为后续脏检查的基准 */
        markFormClean();
      } else {
        setHtml(srcBodyEl, srcIoHtml(), '09-category:62');
      }
    }
    bindSrcMgr();
    renderSmMenuHost();
  }

  /* ---------- 顶部统计：全部 / 启用 / 停用 / 自定义 ---------- */
  function srcStatsHtml(){
    var all = allSources(), nAll = all.length, nOn = 0;
    for (var i = 0; i < all.length; i++){
      if (isSrcOn(all[i])) nOn++;
    }
    /* 激活数单独统计：它决定多源搜索会并发搜几个源，用户需要一眼看到 */
    var nAct = searchSrcList().length;
    /* 「自定义」计数卡已移除：内置源删除后全部源皆自定义，与「全部」重复 */
    return '<div class="sm-stats">' +
      '<div class="sm-st"><b>' + nAll + '</b><span>全部</span></div>' +
      '<div class="sm-st"><b class="ok">' + nOn + '</b><span>启用</span></div>' +
      '<div class="sm-st"><b class="off">' + (nAll - nOn) + '</b><span>停用</span></div>' +
      '<div class="sm-st"><b class="act">' + nAct + '</b><span>激活</span></div>' +
      '</div>';
  }

  /* ---------- 筛选 chips ---------- */
  function srcChipsHtml(){
    var defs = [['all', '全部'], ['on', '已启用'], ['off', '已停用']];
    var h = '<div class="sm-chiprow"><div class="sm-chips">';
    for (var i = 0; i < defs.length; i++){
      h += '<button class="sm-chip' + (smFilter === defs[i][0] ? ' on' : '') +
           '" data-flt="' + defs[i][0] + '">' + defs[i][1] + '</button>';
    }
    h += '</div>';
    /* 导出按钮（单钮互斥）：
         · 非选择模式        → 「导出」，点它进入选择模式
         · 选择模式、已有勾选 → 「导出(N)」，点它执行导出
         · 选择模式、没有勾选 → 「退出」，点它退出选择模式
       不再额外放「取消」按钮：同一个按钮在两个状态间切换，动作由勾选情况决定。 */
    if (!smExportPick){
      h += '<button class="sm-expbtn" data-xsel="toggle">导出</button>';
    } else {
      var n = pickedIds().length;
      h += n
        ? '<button class="sm-expbtn on" data-xsel="toggle">导出(' + n + ')</button>'
        : '<button class="sm-expbtn" data-xsel="toggle">退出</button>';
    }
    return h + '</div>';
  }

  /* 导出选择按钮：单钮互斥。
       非选择模式      → 进入选择模式
       选择模式+有勾选 → 执行导出
       选择模式+无勾选 → 退出选择模式 */
  function smToggleExportPick(){
    if (!smExportPick){ smStartExportPick(); return; }
    if (pickedIds().length){ smDoExportPick(); return; }
    smCancelExportPick();
  }
  function bindSrcXsel(){
    var root = srcHeadEl || srcBodyEl;
    if (!root) return;
    var xsEls = root.querySelectorAll('[data-xsel]');
    for (var xi = 0; xi < xsEls.length; xi++){
      xsEls[xi].addEventListener('click', function(){ smToggleExportPick(); });
    }
  }

  /* 局部刷新筛选行（含「导出(N)」按钮文案），不动列表与搜索框 */
  function refreshSrcChips(){
    if (!srcHeadEl) return;
    var oldRow = srcHeadEl.querySelector('.sm-chiprow');
    if (!oldRow) return;
    var tmp = document.createElement('div');
    setHtml(tmp, srcChipsHtml(), '09-category:135');
    var newRow = tmp.firstElementChild;
    if (newRow){
      oldRow.parentNode.replaceChild(newRow, oldRow);
      bindSrcXsel();
    }
  }

  /* 进入 / 退出导出选择模式 */
  function smStartExportPick(){
    smExportPick = true;
    __store.set('smPicked', {});
    renderSrcMgr();
  }
  function smCancelExportPick(){
    smExportPick = false;
    __store.set('smPicked', {});
    renderSrcMgr();
  }
  /* 提交导出：没勾选时提示；勾选里全是内置源时也提示（内置源无自定义配置可导） */
  function smDoExportPick(){
    var ids = pickedIds();
    if (!ids.length){ setStatus('请先勾选要导出的源', true); return; }
    var exps = [], skipped = 0, i;
    for (i = 0; i < ids.length; i++){
      var se = findSource(ids[i]);
      if (!se) continue;
      if (se.builtin){ skipped++; continue; }
      exps.push(se.id);
    }
    if (!exps.length){ setStatus('所选源均为内置源，内置源不支持导出', true); return; }
    __store.set('smExportIds', exps);
    smExportPick = false;
    __store.set('smPicked', {});
    __store.set('smMenuId', null); smHeadMenu = false; smMode = 'export';
    renderSrcMgr();
    setStatus('已选择导出 ' + exps.length + ' 个源' +
      (skipped ? '（内置源已跳过 ' + skipped + ' 个）' : '') + '：可保存为 JSON 文件或复制文本');
  }

  /* ---------- 源启停 / 批量选择 状态 ---------- */
  var smMenuId  = null;   /* 正在展开「更多」菜单的源 id */
  __store.def('smMenuId', 'ui', smMenuId, function(){ return smMenuId; }, function(v){ smMenuId = v; });
  var smPicked  = {};     /* 批量勾选集合：id -> true */
  __store.def('smPicked', 'ui', smPicked, function(){ return smPicked; }, function(v){ smPicked = v; });
  /* 导出选择模式：点筛选行末的「导出」进入，此时源卡片左侧才出现多选框。
     退出（导出/取消）后复选框恢复隐藏，避免默认列表被复选框挤占宽度。 */
  var smExportPick = false;
  var smBulkAsk = false;  /* 批量删除二次确认中 */
  var smExportIds = null; /* 批量导出：本次只导出这些源 id（ = 全部自定义源） */
  __store.def('smExportIds', 'ui', smExportIds, function(){ return smExportIds; }, function(v){ smExportIds = v; });

  /* 启停一个源：内置源记入停用表（本体不可改），自定义源写 enabled 字段 */
  function setSrcOn(id, on){
    var s = findSource(id);
    if (!s) return false;
    if (s.builtin){
      if (on) delete builtinOffMap[id]; else builtinOffMap[id] = true;
      saveBuiltinOff();
    } else {
      var list = loadCustomSources();
      for (var i = 0; i < list.length; i++){
        if (list[i].id !== id) continue;
        list[i].enabled = !!on;
        /* b205：记下「最近一次启用时间」，源列表按它排 —— 用户启用一个源后
           应该看到它追加到已启用源的末尾，而不是回到数组中原本的位置。
           停用时清掉，下次再启用会拿到新的时间戳（排到当时的末尾）。 */
        if (on) list[i].enabledAt = Date.now();
        else delete list[i].enabledAt;
        saveCustomSources(list); break;
      }
    }
    /* 停用一个源时把它移出激活集合：激活集合只保留真正可用的源，
       否则多源搜索会去搜一个已停用的源（必然失败）。主源回落由 fallbackAfterOff 处理。 */
    if (!on && activeSrcSet[id]){
      delete activeSrcSet[id];
      saveActiveSet();
    }
    if (!on) fallbackAfterOff(s);

    /* b205：原来启用分支什么都不做 —— 于是「全部源都停用后重新启用某一个」时，
       激活集合仍是空的，而 curSrcMap 里存的是刚被停用的那个源 id，
       卡片上既不显示「当前」也不显示「已激活」，用户以为启用没生效。
       这里补上：启用后若当前没有任何可用源，就把这个源设为当前源。 */
    if (on && activeSrcIds().length === 0){
      if (s.kind === curSrcKind()){
        activeSrcSet[id] = true;
        saveActiveSet();
        curSrcMap[curSrcKind()] = id;
        saveCurSrc();
      }
    }
    return true;
  }
  /* 某个源被停用/删除后：集合、当前源、分类页源自动回落到同类别其它启用源。
     集合必须一起处理：否则集合里留着已删除/停用的 id，
     activeSrcIds 过滤后数量变 0，curSource() 会走到兜底分支，行为不易预测。 */
  function fallbackAfterOff(s){
    if (!s) return;
    if (activeSrcSet[s.id]){
      delete activeSrcSet[s.id];
      /* 集合被清空：补一个同类启用源，保证「至少保留一个」
         注意不能补回 s 自己——它刚被停用/删除 */
      if (activeSrcIds().length === 0){
        var rr = firstOnSource(s.kind, s.id);
        if (rr) activeSrcSet[rr.id] = true;
      }
      saveActiveSet();
    }
    if (curSrcMap[s.kind] === s.id){
      var r = firstOnSource(s.kind, s.id);
      if (r){ curSrcMap[s.kind] = r.id; saveCurSrc(); }
      else setStatus('已停用：' + s.name + '（该类别已无可用源，请至少启用一个）', true);
    }
    if (s.kind === 'movie' && catSrcId === s.id){
      var r2 = firstOnSource('movie', s.id);
      if (r2){ __store.set('catSrcId', r2.id); saveCatSrc(); }
    }
  }
  function pickedIds(){
    var out = [], k;
    for (k in smPicked) if (smPicked[k]) out.push(k);
    return out;
  }
  /* 批量选择条：有勾选才出现；导出=只导出勾选项；删除走二次确认 */
  /* 批量操作条已停用：勾选后不再弹出「激活/启用/停用/导出/删除」这一排按钮。
     勾选入口改由筛选行末的「导出」按钮开启（只用于选源导出，见 smExportPick）。
     函数保留为空实现，避免散落各处的调用点报错；bulkApply 也已被禁用。 */
  function srcSelBarHtml(){
    return '';
  }
  function bulkApply(act){
    /* 批量操作已整体停用（批量条不再展示）。仅「导出」仍可用，
       通过筛选行的「导出」按钮进入选择模式后触发。 */
    if (act !== 'exp'){
      setStatus('该批量操作已停用', true);
      return;
    }
    var ids = pickedIds(), i, j;
    if (!ids.length){ setStatus('请先勾选源', true); return; }
    if (act === 'clear' || act === 'cancel'){ __store.set('smPicked', {}); smBulkAsk = false; renderSrcMgr(); return; }
    if (act === 'exp'){
      /* 勾选几个就导出几个：只取勾选项；内置源没有自定义配置，自动跳过 */
      var exps = [], skippedBuiltin = 0;
      for (i = 0; i < ids.length; i++){
        var se = findSource(ids[i]);
        if (!se) continue;
        if (se.builtin){ skippedBuiltin++; continue; }
        exps.push(se.id);
      }
      if (!exps.length){ setStatus('所选源均为内置源，内置源不支持导出', true); return; }
      __store.set('smExportIds', exps);
      smBulkAsk = false; __store.set('smMenuId', null); smHeadMenu = false; smMode = 'export';
      renderSrcMgr();
      setStatus('已导出所选 ' + exps.length + ' 个源' +
        (skippedBuiltin ? '（内置源已跳过 ' + skippedBuiltin + ' 个）' : '') + '：可保存为 JSON 文件或复制文本');
      return;
    }
    /* 批量激活：把勾选的源全部纳入激活集合（不取消已激活的其它源）。
       停用的源跳过——激活一个停用源没有意义，搜索时也会被排除。 */
    if (act === 'setact'){
      if (!activeSetReady()) initActiveFromCur();
      var okN = 0, offN = 0;
      for (i = 0; i < ids.length; i++){
        var sa = findSource(ids[i]);
        if (!sa || sa.kind !== curSrcKind()) continue;
        if (!isSrcOn(sa)){ offN++; continue; }
        activeSrcSet[sa.id] = true; okN++;
      }
      saveActiveSet();
      __store.set('smPicked', {}); smBulkAsk = false; __store.set('smMenuId', null); smHeadMenu = false;
      renderSrcMgr();
      setStatus('已激活 ' + okN + ' 个源，当前共 ' + searchSrcList().length + ' 个源参与搜索' +
        (offN ? '（' + offN + ' 个停用源已跳过）' : ''));
      return;
    }
    if (act === 'del'){ smBulkAsk = true; renderSrcMgr(); return; }
    if (act === 'del2'){
      var dels = [];
      for (i = 0; i < ids.length; i++){
        var sx = findSource(ids[i]);
        if (sx && !sx.builtin) dels.push(sx);
      }
      var list = loadCustomSources(), keep = [], del = 0;
      for (i = 0; i < list.length; i++){
        var hit = false;
        for (j = 0; j < dels.length; j++) if (dels[j].id === list[i].id) hit = true;
        if (hit){ if (smTest[list[i].id]) delete smTest[list[i].id]; del++; continue; }
        keep.push(list[i]);
      }
      saveCustomSources(keep);
      for (j = 0; j < dels.length; j++) fallbackAfterOff(dels[j]);
      __store.set('smPicked', {}); smBulkAsk = false; __store.set('smMenuId', null); smHeadMenu = false;
      renderSrcMgr();
      setStatus('已删除 ' + del + ' 个自定义源' + (ids.length > del ? '（内置源已跳过）' : ''));
      return;
    }
    var want = (act === 'on');
    for (i = 0; i < ids.length; i++) setSrcOn(ids[i], want);
    __store.set('smPicked', {}); smBulkAsk = false; __store.set('smMenuId', null); smHeadMenu = false;
    renderSrcMgr();
    setStatus((want ? '已批量启用 ' : '已批量停用 ') + ids.length + ' 个源');
  }

  /* ---------- 单个源卡片 ---------- */
  /**
   * 诊断源卡片按钮不可见的问题（临时，b236 定位用）。
   * 在控制台执行 __diagSrcCards() 可打印每张卡片按钮的实际盒模型。
   */
  window.__diagSrcCards = function(){
    var cards = document.querySelectorAll('.sm-card');
    var out = [];
    for (var i = 0; i < cards.length; i++){
      var c = cards[i];
      var nm = c.querySelector('.sm-nm');
      var btns = c.querySelectorAll('.sm-ib');
      var sw = c.querySelector('.sm-sw');
      var cr = c.getBoundingClientRect();
      var info = {
        idx: i,
        name: nm ? nm.textContent.trim().slice(0, 12) : '?',
        cls: c.className,
        cardW: Math.round(cr.width),
        cardRight: Math.round(cr.right),
        btnCount: btns.length,
        swFound: !!sw,
        btns: []
      };
      for (var j = 0; j < btns.length; j++){
        var b = btns[j];
        var br = b.getBoundingClientRect();
        var svg = b.querySelector('svg');
        info.btns.push({
          w: Math.round(br.width), h: Math.round(br.height),
          left: Math.round(br.left), right: Math.round(br.right),
          display: getComputedStyle(b).display,
          opacity: getComputedStyle(b).opacity,
          hasSvg: !!svg,
          svgW: svg ? Math.round(svg.getBoundingClientRect().width) : -1
        });
      }
      out.push(info);
    }
    try { console.log(JSON.stringify(out, null, 1)); } catch (e) {}
    return out;
  };

  function srcCardHtml(s, isBuiltin){
    /* 白边框 / 「当前」标签 = 集合里唯一的那一个源。
       集合有多个源时没有「当前源」，因此不高亮任何卡片。 */
    var on  = isSingletonSrc(s.id);
    var on2 = isSrcOn(s);
    var off = !on2;
    var act = isSrcActive(s.id) && !off;   /* 停用的源不算激活 */
    var tag = isBuiltin ? '<span class="tag">内置</span>'
            : '<span class="tag">' + engineTag(s) + '</span>';
    if (off) tag = '<span class="tag off">已停用</span>';
    var cur = on ? '<span class="sm-cur">当前</span>' : '';
    /* 激活但非当前：多源搜索会用到它，标出来避免用户以为没生效 */
    var actTag = (act && !on) ? '<span class="sm-actn">已激活</span>' : '';
    var picked = !!smPicked[s.id];

    /* 多选框：仅在「导出选择模式」下出现（点筛选行末的「导出」进入）。
       默认不渲染，否则每张卡左侧常驻一个框，既挤宽度又让人以为是多选入口。 */
    var ck = smExportPick
      ? '<label class="sm-ck" title="选择"><input type="checkbox" data-pick="' + esc(s.id) + '"' +
        (picked ? ' checked' : '') + '><i></i></label>'
      : '';

    /* 滑动开关：内置源也可停用（本体不可改，停用状态单独记） */
    var sw = '<label class="sm-sw" title="' + (off ? '已停用，点击启用' : '启用中，点击停用') + '">' +
      '<input type="checkbox" data-tg="' + esc(s.id) + '"' + (off ? '' : ' checked') + '><i></i></label>';

    /* 编辑：仅自定义源可编辑 */
    var ed = isBuiltin
      ? '<button class="sm-ib" disabled title="内置源不可编辑">' + iconSvg('edit') + '</button>'
      : '<button class="sm-ib" data-edit="' + esc(s.id) + '" title="编辑">' + iconSvg('edit') + '</button>';

    /* 更多：更多 弹出浮层菜单（源信息 / 测试 / 删除），菜单挂在 #smMenuHost 上，不在卡片里撑开 */
    var more = '<button class="sm-ib sm-morebtn' + (smMenuId === s.id ? ' on' : '') +
      '" data-more="' + esc(s.id) + '" title="更多">' + iconSvg('more') + '</button>';

    /* 卡片只保留「名称 + 状态标签 + 激活 + 开关 + 编辑 + 更多」，
       不再外显地址 / 规则等介绍性文字（改由 更多 → 「源信息」查看）。
       b361：激活 / 编辑 曾经（b360 新拟物修复稿）被收进 更多 菜单，
       用户明确要求在卡片上直接看到 —— 已还原成行内按钮。 */
    /* 激活按钮：多选、不互斥。
       停用的源不渲染该按钮（原来只是 disabled 变灰，按钮还占着位置，
       在一排停用卡片里显得像是可点的入口）。停用源本来就无法参与多源搜索，
       给个灰按钮只会让人反复去点，直接不出现更清楚。 */
    var actBtn = off ? ''
      : '<button class="sm-act' + (act ? ' on' : '') + '" data-srcact="' + esc(s.id) + '"' +
        ' title="' + (act ? '已激活，点击取消' : '点击激活（可多选，用于多源搜索）') + '"' +
        '>' + iconSvg(act ? 'check' : 'plus') + '</button>';

    return '<div class="sm-card' + (on ? ' on' : '') + (off ? ' off' : '') +
        (picked ? ' pick' : '') + (act ? ' act' : '') + '">' +
      '<div class="sm-top">' + ck +
        '<div class="sm-nm" data-use="' + esc(s.id) + '" title="点击切换源（集合内仅 1 个源时生效）">' +
          esc(s.name) + tag + cur + actTag + '</div>' +
        actBtn + sw + ed + more + '</div>' +
      '</div>';
  }

  /* ---------- 「更多」浮层菜单（两个入口共用 #smMenuHost 宿主） ----------
     1) 卡片行尾 更多  → 源信息 / 测试源连通性 / 删除此源（删除需二次确认）
     2) 页头右上 更多  → ＋新增源 / 导入配置 / 使用方法（导出在批量条：勾选几个导几个）
     菜单位置由 smMenuPos() 依据触发按钮的屏幕位置算出（fixed 定位），
     贴着按钮弹出，不再在卡片下方把列表撑开。 */
  var smHeadMenu  = false;   /* 页头「更多」菜单是否展开 */
  var smMenuW     = 172;     /* 浮层菜单宽度（px） */

  function smMenuAnchor(){
    if (smHeadMenu) return document.getElementById('smHelpBtn');
    if (smMenuId && srcBodyEl) return srcBodyEl.querySelector('[data-more="' + smMenuId + '"]');
    return null;
  }
  /* 贴着触发按钮定位：默认在其下方右对齐，下方空间不足则翻到上方，左右自动内收 */
  function smMenuPos(){
    var btn = smMenuAnchor();
    if (!btn) return null;
    var r = btn.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    var host = document.getElementById('smMenuHost');
    var mh = (host && host.firstChild) ? (host.firstChild.offsetHeight || 0) : 0;
    if (!mh) mh = 180;
    var left = Math.min(Math.max(8, r.right - smMenuW), Math.max(8, vw - smMenuW - 8));
    var top = r.bottom + 6;
    if (top + mh > vh - 8) top = Math.max(8, r.top - mh - 6);
    return { left: left, top: top, width: smMenuW };
  }
  /* 卡片 更多 菜单（b361：编辑 / 激活 已回到行内按钮，菜单恢复原样） */
  function srcCardMenuHtml(s){
    if (!s) return '';
    return '<div class="sm-menu">' +
      '<button data-info="' + esc(s.id) + '">源信息</button>' +
      '<button data-test="' + esc(s.id) + '">测试源连通性</button>' +
      (s.builtin
        ? '<button disabled>删除（内置源不可删）</button>'
        : '<button class="del" data-del="' + esc(s.id) + '">删除此源</button>') +
      '</div>';
  }
  /* 删除二次确认（同样以浮层形式出现） */
  function srcDelConfirmHtml(s){
    return '<div class="sm-menu">' +
      '<div class="sm-menu-tip">确定删除「' + esc(s.name) + '」？删除后无法恢复</div>' +
      '<button class="del" data-del2="' + esc(s.id) + '">确认删除</button>' +
      '<button data-cancel="1">取消</button></div>';
  }
  /* 页头 更多 菜单：收纳原先露在页面上的所有入口
     （导出已移出菜单，改由批量条完成：勾选几个就导出几个） */
  function srcHeadMenuHtml(){
    return '<div class="sm-menu">' +
      '<button data-act="add">＋ 新增源</button>' +
      '<button data-act="imp">导入配置</button>' +
      '<button data-help="1">使用方法</button>' +
      '<button data-rules="1">配置规则</button></div>';
  }
  /* 使用方法（原列表页底部说明，收进「更多 → 使用方法」） */
  function srcHelpHtml(){
    return '<div class="srctip" style="margin-bottom:0">' +
      '交互：<b>点名称</b>=设为当前源；<b>滑动开关</b>=启用/停用；' +
      '<b>编辑</b>=修改这个源；<b>更多</b>=源信息 / 测试 / 删除；<b>左侧复选框</b>=多选后批量启用、停用、激活、导出、删除。<br>' +
      '<b>✦ 源集合（不再有单独的「当前源」概念）：</b><br>' +
      '　· <b>点源名 = 调整集合</b>：集合里只有 1 个源时，点别的源会把它<b>替换</b>掉（换成你点的那个）；' +
      '集合里已经有 2 个以上源时，点源名不会改动，只提示你改用右侧 <b>+</b> 按钮。<br>' +
      '　· <b>右侧 + / ✓ 按钮</b> = 加入 / 移出集合，可自由多选，用来凑多源搜索。<br>' +
      '　· <b>白边框 + 「当前」标签</b> = 集合里唯一的那一个源。集合有多个源时没有「当前源」，所以都不高亮。<br>' +
      '　· 集合里有 <b>多个源</b>时，搜索会并发搜所有源，结果合并去重并按来源标注；' +
      '分类列表、详情、播放这类单源场景则固定用集合里第一个源。<br>' +
      '　· 集合<b>至少保留一个</b>源，取消到空会被拦下并提示。<br>' +
      '　· 停用的源不能加入集合（加了也搜不到，会被自动跳过）。顶部统计条的 <b>激活</b> 数字就是集合内的源数量。<br>' +
      '<b>自定义源</b>支持两种：' +
      '<b>苹果CMS v10</b>（影视站通用采集协议，填地址即可）、' +
      '<b>自定义 JSON</b>（任意 JSON 接口，用「字段映射」把字段对上，支持 GET/POST）。<br>' +
      '地址占位符：<code>{keyword}</code>关键词 <code>{page}</code>页码 ' +
      '<code>{category}</code>分类 <code>{id}</code>视频ID。<br>' +
      '新增 / 导入入口在本页右上角 <b>更多</b> 菜单里；' +
      '<b>导出</b>：勾选若干源后点批量条「导出」，勾选几个就导出几个。' +
      '导出页点 <b>保存为 .json 文件</b> 会弹出系统保存位置，存成一份配置备份；也可以点 <b>复制文本</b> 手抄。<br>' +
      '<b>导入</b>：点 <b>选择配置文件</b> 直接选手机里的 .json / .txt，自动读取并导入；' +
      '也可以把配置文本粘贴到下方文本框，再点 <b>确认导入</b>。' +
      '</div>' +
      '<h4>取值规则</h4>' +
      '<div class="srctip">' +
      '<b>CSS 选择器</b>（HTML 源）：<code>.title</code> <code>div.title</code> ' +
      '<code>a@href</code> <code>img@src</code> <code>.box@html</code>；取不到会返回空，便于写多套回退。<br>' +
      '属性后缀：<code>@text</code> 取文本 <code>@ownText</code> 只取节点自身文本 ' +
      '<code>@html</code> 内层 HTML <code>@outerHtml</code> 含自身标签 <code>@allText</code> 连子节点文本一起取。<br>' +
      /* b328：数字夹在标签之间时（<span>热度:</span> 66 <span>收藏:</span>），
         66 是裸文本节点，CSS 选不到，只能用这两个后缀。 */
      '<b>兄弟文本</b>：<code>@afterText</code> 取下一个兄弟文本节点 ' +
      '<code>@beforeText</code> 取上一个。例：<code>span:contains(热度)@afterText</code> → ' +
      'HTML 里「热度:」后面那个数字（空白会跳过，遇到元素则返回空）。<br>' +
      '<b>JsonPath</b>（JSON 源）：<code>$.list[*].name</code>，<code>$. </code>可省略；' +
      '数组下标写 <code>[0]</code> 或 <code>.0</code> 都行；过滤 <code>$.list[?(@.type=="1")]</code>。' +
      '</div>' +
      '<h4>扩展语法</h4>' +
      '<div class="srctip">' +
      '<code>A|B</code> <b>或</b>：从左到右取第一个非空（<code>||</code> 写法亦可）。<br>' +
      '<code>A&amp;&amp;B</code> <b>与</b>：依次取值并合并（列表合并、文本拼接）。<br>' +
      '<code>规则##正则##替换</code> <b>正则替换</b>：如 <code>name##\\s+## </code>；省略替换串表示删除匹配内容。<br>' +
      '<code>规则.N</code> <b>取第 N 个</b>：从 0 开始，负数从尾部数（<code>.0</code> 取第一个）。<br>' +
      '<code>规则@all</code> <b>取全部</b>：把所有匹配项直接连起来（<code>.tag@all</code> 得「标签A标签B标签C」）；'
      '<code>.tag@all:/</code> 换成 <code>/</code> 分隔（分隔符别用 <code>|</code>，那是「或」），'
      '后面还能接 <code>##正则##替换</code> 逐项清洗。<br>' +
      '<code>@Json:$.x</code> 把上一步结果当作 JSON 文本，再按 JsonPath 取值。<br>' +
      '<code>@put:{a:"规则",b:"规则"}</code> 存变量，<code>@get:a</code> 取变量（同一条规则内共享）；'
      '<b>引号里写的是取值规则，会真的去取值</b>（如 <code>.item@put:{x:".ls .it a"}&&@get:x</code> 得到真实标题），'
      '写纯文字就是字面量。<br>' +
      '<code>@js:代码</code> 执行受限 JS，上一步结果放在 <code>result</code> 里；' +
      '<code>&lt;js&gt;代码&lt;/js&gt;</code> 等价写法。<br>' +
      '<b>内置后缀指令</b>（写在段尾，可串联）：<code>@trim</code> 去首尾空白、<code>@lower</code> <code>@upper</code> 大小写、'
      '<code>@filterEmpty</code> 去空项、<code>@join(,)</code> 列表拼接、<code>@first</code> <code>@last</code> <code>@length</code>、'
      '<code>@base64</code> <code>@urlEncode</code> <code>@urlDecode</code> <code>@md5</code> 编解码摘要、'
      '<code>@html2text</code> 去标签取纯文本；写法如 <code>.title@trim</code>、<code>.tag@all:/@trim</code>、'
      '<code>.ep@all:、@filterEmpty</code>。'
      '</div>' +
      '<h4>内置 JS 能力</h4>' +
      '<div class="srctip">' +
      '<b>支持</b>：变量、四则与比较、逻辑与三元、字符串/数组/JSON/Math/RegExp/Object/Number 方法、' +
      '箭头函数（<code>x=>x.name</code>）与 <code>map filter forEach reduce sort find</code>。<br>' +
      '<b>不支持</b>：<code>for</code>/<code>while</code> 循环、<code>function</code> 声明、' +
      '<code>try/catch</code>、<code>class</code>、<code>async</code>，以及网络/文件/时间等系统能力；' +
      '用到时会明确提示「本引擎不支持」。<br>' +
      '常见写法：<code>$.csv@js:result.split(",").filter(x=>x.length&gt;1).join("-")</code>' +
      '</div>';
  }
  /* ---------------- 源管理「配置规则」文档弹窗（b98） ----------------
     文档 assets/src-rules.md 打包在 APK 里，经 AndroidApp.readDocAsset 读取后前端渲染成 Markdown。
     为什么不引第三方 Markdown 库：只服务这一篇文档，语法子集固定（标题 / 段落 / 列表 / 表格 /
     代码块 / 引用 / 分隔线 / 行内代码 / 加粗 / 斜体 / 页内链接），自己实现免得背一份外部代码。 */

  /* HTML 转义：文档文本一律先转义再拼标签 */
  function mdEsc(t){
    return String(t == null ? '' : t)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  /* 标题 → 锚点 id：必须与文档「目录」里 #xxx 的写法逐字对齐（已核对文档全部 25 个目录链接）。
     规则：转小写 → 去标点 → 每个空白字符换成 '-'。
     注意不能用 /-+/ 合并连续 '-'：如「json-flex（自定义 JSON + 字段映射）」，'+' 被去掉后
     要靠两个 '-' 才对得上目录里的 #7-引擎二json-flex自定义-json--字段映射。 */
  function mdSlug(t){
    var s = String(t == null ? '' : t).toLowerCase()
      .replace(/[`*_~]/g, '')
      .replace(/[.。:：()（）\[\]【】,，、\/\\"'“”‘’|#+！!？?；;=@$%^&<>]/g, '');
    s = s.replace(/[ \t\u3000]/g, '-');
    return s.replace(/^-+/, '').replace(/-+$/, '');
  }
  /* 行内渲染：先整体转义，再把 `代码` 抽成占位符（否则里面的 * [ ] 会被当语法），
     然后依次处理加粗 / 斜体 / 页内链接，最后回填代码段。 */
  function mdInline(raw){
    var codes = [];
    var s = mdEsc(raw);
    s = s.replace(/`([^`]+)`/g, function(_, c){ codes.push(c); return '\u0001' + (codes.length - 1) + '\u0001'; });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]]+)\]\(#([^)]*)\)/g, '<a class="md-a" data-md-a="$2">$1</a>');
    s = s.replace(/\u0001(\d+)\u0001/g, function(_, i){ return '<code>' + codes[+i] + '</code>'; });
    return s;
  }
  /* 表格行切分。两条必须遵守的规则，否则单元格会被切碎：
     1) 反引号内的 | 不切分 —— 文档里大量出现 `||`、`A|B` 这类行内代码；
     2) \| 是文档中「单元格内的竖线」，切分时连反斜杠一起吃掉，
        但不能误伤代码块里的 \s+ 之类（此处只处理紧邻 '|' 的反斜杠）。 */
  function mdCells(line){
    var s = String(line == null ? '' : line).trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.charAt(s.length - 1) === '|') s = s.slice(0, -1);
    var cells = [], cur = '', inCode = false;
    for (var i = 0; i < s.length; i++){
      var ch = s.charAt(i);
      if (ch === '`'){ inCode = !inCode; cur += ch; continue; }
      if (!inCode && ch === '\\' && s.charAt(i + 1) === '|'){ cur += '|'; i++; continue; }
      if (!inCode && ch === '|'){ cells.push(cur); cur = ''; continue; }
      cur += ch;
    }
    cells.push(cur);
    return cells;
  }
  /* Markdown → HTML（块级）。只实现本文档出现的语法，无法识别的行按普通段落输出。 */
  function mdRender(src){
    var lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    var out = [], ids = {}, i = 0, n = lines.length, listBuf = [], listTag = '';
    function flushList(){
      if (!listBuf.length) return;
      out.push('<' + listTag + '>' + listBuf.join('') + '</' + listTag + '>');
      listBuf = []; listTag = '';
    }
    function isTableLine(k){ return lines[k] != null && lines[k].trim().indexOf('|') >= 0; }
    function isTableSep(k){ return lines[k] != null && /^\|?[\s:|-]*-[\s:|-]*$/.test(lines[k].trim()); }
    function isBlockStart(s){
      return /^(#{1,6}\s|>|```)/.test(s) ||
             /^([-*+]|\d+[.)])\s+/.test(s) ||
             /^(-{3,}|\*{3,}|_{3,})$/.test(s);
    }
    while (i < n){
      var t = lines[i].trim();
      /* 围栏代码块：内容原样保留 */
      if (/^```/.test(t)){
        flushList();
        var buf = [];
        i++;
        while (i < n && !/^```/.test(lines[i].trim())){ buf.push(lines[i]); i++; }
        i++;
        out.push('<pre class="md-code"><code>' + mdEsc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (!t){ flushList(); i++; continue; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)){ flushList(); out.push('<hr>'); i++; continue; }
      var mh = /^(#{1,6})\s+(.*)$/.exec(t);
      if (mh){
        flushList();
        var lv = mh[1].length, id = mdSlug(mh[2]);
        if (ids[id]){ ids[id]++; id = id + '-' + ids[id]; } else { ids[id] = 1; }
        out.push('<h' + lv + ' id="' + mdEsc(id) + '">' + mdInline(mh[2]) + '</h' + lv + '>');
        i++;
        continue;
      }
      /* 表格：当前行含 '|' 且下一行是分隔行 */
      if (t.indexOf('|') >= 0 && isTableSep(i + 1)){
        flushList();
        var head = mdCells(t), body = [], c;
        i += 2;
        while (i < n && isTableLine(i) && !isBlockStart(lines[i].trim())){ body.push(mdCells(lines[i])); i++; }
        var th = '';
        for (c = 0; c < head.length; c++) th += '<th>' + mdInline(head[c].trim()) + '</th>';
        var tb = '';
        for (var r = 0; r < body.length; r++){
          tb += '<tr>';
          for (c = 0; c < head.length; c++) tb += '<td>' + mdInline((body[r][c] || '').trim()) + '</td>';
          tb += '</tr>';
        }
        out.push('<div class="md-tw"><table><thead><tr>' + th + '</tr></thead><tbody>' + tb + '</tbody></table></div>');
        continue;
      }
      /* 引用块：整块交给递归渲染，块内仍可含段落 / 列表 / 代码 */
      if (/^>\s?/.test(t)){
        flushList();
        var qb = [];
        while (i < n && /^>\s?/.test(lines[i].trim())){ qb.push(lines[i].trim().replace(/^>\s?/, '')); i++; }
        out.push('<blockquote>' + mdRender(qb.join('\n')) + '</blockquote>');
        continue;
      }
      /* 列表：扁平处理，文档里没有嵌套列表 */
      var ml = /^([-*+]|\d+[.)])\s+(.*)$/.exec(t);
      if (ml){
        var tag = /\d/.test(ml[1].charAt(0)) ? 'ol' : 'ul';
        if (listTag && listTag !== tag) flushList();
        listTag = tag;
        listBuf.push('<li>' + mdInline(ml[2]) + '</li>');
        i++;
        continue;
      }
      /* 普通段落：直到空行或下一个块起始 */
      flushList();
      var pb = [t];
      i++;
      while (i < n){
        var nt = lines[i].trim();
        if (!nt || isBlockStart(nt)) break;
        if (nt.indexOf('|') >= 0 && isTableSep(i + 1)) break;
        pb.push(nt); i++;
      }
      out.push('<p>' + mdInline(pb.join(' ')) + '</p>');
    }
    flushList();
    return out.join('\n');
  }
  /* ===================== 「配置规则」文档内搜索 =====================
     文档 1151 行，只靠目录翻找很费劲。把渲染后的正文切成可定位的条目建索引
     （标题 / 段落 / 代码块 / 列表项 / 表格行），输入即搜、点结果直接跳过去。
     索引随弹窗打开建一次；搜索是这个数组上的线性过滤，够快。 */
  function mdSearchIndex(root){
    var out = [], cur = '';
    function push(el, heading){
      var txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) out.push({ h: heading, el: el, t: txt });
    }
    var kids = root.children;
    /* 「目录」章节整块跳过：里面的条目全是标题链接，和正文标题重复，
       搜出来会把同一结果刷成两遍，把正文挤到后面。 */
    var inToc = false;
    for (var i = 0; i < kids.length; i++){
      var el = kids[i];
      var tag = el.nodeName.toLowerCase();
      if (/^h[1-6]$/.test(tag)){
        cur = (el.textContent || '').replace(/\s+/g, ' ').trim();
        inToc = /^目录$/.test(cur);
        if (!inToc) push(el, cur);
        continue;
      }
      if (inToc) continue;
      /* 列表 / 表格只索引子项，不索引容器本身：
         容器和子项都收会让同一个词命中两遍（容器一次、子项一次），结果列表很吵。 */
      if (tag === 'ul' || tag === 'ol'){
        var lis = el.children, any = false;
        for (var j = 0; j < lis.length; j++){
          var li = lis[j];
          if (li.nodeName.toLowerCase() !== 'li') continue;
          if (li.querySelector('li')){ any = true; continue; }  /* 含子列表的项由子项代表 */
          push(li, cur);
          any = true;
        }
        if (!any) push(el, cur);
        continue;
      }
      if (el.classList && el.classList.contains('md-tw')){
        var rows = el.querySelectorAll('tbody tr'), got = false;
        for (var k = 0; k < rows.length; k++){ push(rows[k], cur); got = true; }
        if (!got) push(el, cur);
        continue;
      }
      push(el, cur);
    }
    return out;
  }

  /* 正则元字符转义（搜索词当字面量用，不能让它变成正则语法） */
  function mdReEsc(s){
    return String(s == null ? '' : s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  /* 命中位置前后各截一段，让用户看清上下文 */
  function mdSnippet(text, q){
    var i = text.toLowerCase().indexOf(String(q).toLowerCase());
    if (i < 0) i = 0;
    var start = Math.max(0, i - 24), len = 96;
    var s = text.substring(start, start + len);
    if (start > 0) s = '…' + s;
    if (start + len < text.length) s = s + '…';
    return s;
  }
  /* 片段里标出关键词：先转义再替换，避免把用户输入当 HTML 插进去 */
  function mdHi(s, q){
    var esc = mdEsc(s);
    if (!q) return esc;
    try {
      return esc.replace(new RegExp(mdReEsc(mdEsc(q)), 'gi'), function(m){ return '<b>' + m + '</b>'; });
    } catch (e) { return esc; }
  }

  /* 跑一次搜索并渲染结果面板；返回命中数组（点击时按下标取回节点） */
  function mdSearchRun(idx, q, box){
    var ql = String(q).toLowerCase(), hits = [], LIMIT = 40;
    for (var i = 0; i < idx.length; i++){
      if (idx[i].t.toLowerCase().indexOf(ql) >= 0){
        hits.push(idx[i]);
        if (hits.length > LIMIT) break;
      }
    }
    var h = '';
    if (!hits.length){
      h = '<div class="md-empty">没有匹配「' + mdEsc(q) +
          '」，试试更短的词，如 trim、cover、playUrl、导演</div>';
    } else {
      for (var j = 0; j < hits.length; j++){
        var it = hits[j];
        h += '<button class="md-hit" type="button" data-mi="' + j + '">' +
             '<span class="md-hit-h">' + mdEsc(it.h || '（文档开头）') + '</span>' +
             '<span class="md-hit-s">' + mdHi(mdSnippet(it.t, q), q) + '</span>' +
             '</button>';
      }
      if (hits.length >= LIMIT){
        h += '<div class="md-empty">匹配较多，仅显示前 ' + LIMIT + ' 条，请细化关键词</div>';
      }
    }
    setHtml(box, h, '10-sm-menu:239');
    return hits;
  }

  /* 清掉上一次的正文高亮：把 <mark> 换回纯文本，避免多次搜索后 mark 嵌套 */
  function mdSearchUnmark(root){
    var ms = root.querySelectorAll('mark.md-mark');
    for (var i = 0; i < ms.length; i++){
      var m = ms[i], p = m.parentNode;
      if (!p) continue;
      p.replaceChild(document.createTextNode(m.textContent || ''), m);
      p.normalize();
    }
  }
  /* 在正文里高亮关键词（只处理文本节点，绝不碰标签结构） */
  function mdSearchMark(root, q){
    if (!q) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var targets = [], node;
    while ((node = walker.nextNode())){
      if (node.nodeValue && node.nodeValue.toLowerCase().indexOf(q) >= 0) targets.push(node);
    }
    var re = new RegExp(mdReEsc(q), 'gi');
    for (var i = 0; i < targets.length; i++){
      var tn = targets[i], s = tn.nodeValue, frag = document.createDocumentFragment();
      var last = 0, m;
      re.lastIndex = 0;
      while ((m = re.exec(s)) !== null){
        if (m.index > last) frag.appendChild(document.createTextNode(s.substring(last, m.index)));
        var mk = document.createElement('mark');
        mk.className = 'md-mark';
        mk.textContent = m[0];
        frag.appendChild(mk);
        last = m.index + m[0].length;
        if (m[0].length === 0) re.lastIndex++;   /* 防零宽匹配死循环 */
      }
      if (last < s.length) frag.appendChild(document.createTextNode(s.substring(last)));
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    }
  }

  /* 把滚动容器定位到某个元素。
     不能用 offsetTop：它的参照物是「最近的定位祖先」（这里 .dlg-mask 是 fixed），
     不是滚动容器，直接相加会偏。用两个 rect 相减才稳。offset 是吸顶栏占位。 */
  function mdScrollTo(scroll, el, offset){
    if (!scroll || !el) return;
    var t = el.getBoundingClientRect().top - scroll.getBoundingClientRect().top
          + scroll.scrollTop - (offset || 0) - 10;
    scroll.scrollTop = Math.max(0, t);
  }

  /* 把「配置规则」文档弹窗装上搜索能力：吸顶输入框 + 结果面板 + 正文高亮 */
  function mdBindSearch(){
    var body = document.getElementById('mdDocBody');
    if (!body) return;
    var scroll = document.getElementById('dlgBody');
    var wrap = document.getElementById('mdSearchWrap');
    var input = document.getElementById('mdSearchInput');
    var res = document.getElementById('mdSearchRes');
    var sw = document.getElementById('mdSearchBar');
    var clr = document.getElementById('mdSearchClear');
    if (!wrap || !input || !res || !scroll) return;

    /* 索引不含搜索区自身 */
    var idx = mdSearchIndex(body);
    var hits = [];

    /* 收起结果面板：跳转后列表会挡住正文，先收起来再滚。
       输入框保留用户输入，方便再次点开或改词。 */
    function collapse(){
      res.style.display = 'none';
      try { input.blur(); } catch (e) {}
    }
    function expand(){
      res.style.display = '';
    }
    function go(i){
      var it = hits[i];
      if (!it || !it.el) return;
      mdSearchUnmark(body);
      collapse();
      /* 先量吸顶栏高度再滚动：collapse() 会改 wrap 高度，
         在收起之后量才拿到真实占位（面板本就不该算进吸附高度）。 */
      mdScrollTo(scroll, it.el, wrap.offsetHeight);
      it.el.classList.add('md-flash');
      setTimeout(function(){ it.el.classList.remove('md-flash'); }, 1200);
      var q = input.value.trim();
      if (q) mdSearchMark(it.el, q);
    }

    function run(){
      var q = input.value.trim();
      hits = [];
      if (!q){
        setHtml(res, '', '10-sm-menu:333');
        if (sw) sw.classList.remove('has-val');
        mdSearchUnmark(body);
        scroll.scrollTop = 0;
        return;
      }
      if (sw) sw.classList.add('has-val');
      hits = mdSearchRun(idx, q, res);
      expand();
    }

    /* 输入即搜：加轻量节流，避免中文输入法每个拼音都重算一遍 */
    var timer = null;
    function onInput(){
      if (timer) clearTimeout(timer);
      timer = setTimeout(run, 130);
    }
    input.addEventListener('input', onInput);
    input.addEventListener('compositionend', run);
    input.addEventListener('keydown', function(ev){
      if (ev.key === 'Enter' && hits.length){ ev.preventDefault(); go(0); }
      if (ev.key === 'Escape'){ ev.preventDefault(); input.value = ''; run(); }
    });
    if (clr){
      clr.addEventListener('click', function(){
        input.value = ''; run();
        try { input.focus(); } catch (e) {}
      });
    }
    /* 点结果 → 跳转并高亮 */
    res.addEventListener('click', function(ev){
      var b = ev.target;
      while (b && b !== res && !(b.getAttribute && b.getAttribute('data-mi') != null)) b = b.parentNode;
      if (!b || b === res) return;
      ev.preventDefault();
      var i = parseInt(b.getAttribute('data-mi'), 10);
      if (!isNaN(i)) go(i);
    });
  }

  /* 打开「配置规则」文档弹窗：首次读 assets 后缓存，避免重复走桥调用。
     读取失败不静默：弹窗里明确提示，方便用户反馈（不显示空白页）。 */
  var srcRulesCache = null;
  __store.def('srcRulesCache', 'ui', srcRulesCache, function(){ return srcRulesCache; }, function(v){ srcRulesCache = v; });
  function openSrcRules(){
    function show(md){
      /* 顶部搜索栏 + 结果面板：文档长，直接给关键词入口，不必先翻目录。
         md-search-bar 是吸顶层，mdDocBody 只装正文，搜索区不参与正文索引。 */
      var bar = '<div class="md-sw" id="mdSearchWrap">'
        + '<div class="md-search" id="mdSearchBar">'
        /* type=text：search 会带原生清除按钮，与下方的 mdSearchClear 重复 */
        + '<input id="mdSearchInput" type="text" autocomplete="off" '
        + 'placeholder="搜索文档：字段名 / 指令 / 引擎 / 关键字">'
        + '<button class="md-x" id="mdSearchClear" type="button" aria-label="清空">' + icon('close') + '</button>'
        + '</div>'
        + '<div class="md-res" id="mdSearchRes"></div>'
        + '</div>';
      openDlg('配置规则', bar + '<div class="md-doc" id="mdDocBody">' + mdRender(md) + '</div>',
        { buttons: [{ t: '知道了', pri: true }] });
      var body = document.getElementById('mdDocBody');
      if (!body) return;
      try { mdBindSearch(); } catch (e) {}
      /* 目录跳转：弹窗内部滚动到标题，不触发浏览器 hash 导航（页面是 file:// 基底）。
         用 mdScrollTo 而不是 scrollIntoView —— 后者会把吸顶搜索栏顶出可视区，
         落地位置也压在栏下面。 */
      var scrollEl = document.getElementById('dlgBody');
      var barEl = document.getElementById('mdSearchWrap');
      body.addEventListener('click', function(ev){
        var a = ev.target;
        while (a && a !== body && !(a.getAttribute && a.getAttribute('data-md-a'))) a = a.parentNode;
        if (!a || a === body) return;
        var id = a.getAttribute('data-md-a');
        var tgt = body.querySelector('[id="' + String(id).replace(/"/g, '\\"') + '"]');
        if (!tgt) return;
        ev.preventDefault();
        mdScrollTo(scrollEl, tgt, barEl ? barEl.offsetHeight : 0);
        tgt.classList.add('md-flash');
        setTimeout(function(){ tgt.classList.remove('md-flash'); }, 900);
      });
    }
    if (srcRulesCache != null){ show(srcRulesCache); return; }
    var txt = null;
    try {
      txt = (window.AndroidApp && AndroidApp.readDocAsset) ? AndroidApp.readDocAsset('src-rules.md') : null;
    } catch (e) { txt = null; }
    if (!txt){
      openDlg('配置规则',
        '<div class="dbg-hint">文档读取失败。若为覆盖安装，请确认已更新到当前版本；仍失败请反馈。</div>',
        { buttons: [{ t: '知道了', pri: true }] });
      return;
    }
    __store.set('srcRulesCache', txt);
    show(txt);
  }
  /* 源信息：展示某个源的完整配置（卡片 更多 → 源信息；只读，供核对与排错） */
  function showSrcInfo(s){
    if (!s) return;
    var h = '<div class="dbg-hint">该源的完整配置，供核对与排错使用。'
          + '需要修改或测试时，请回到列表点该卡的「编辑」/「更多」。</div>';
    h += '<h4>基本信息</h4><div class="dbg-kv">';
    h += dbgRow('名称', s.name || '—');
    h += dbgRow('源 ID', s.id || '—');
    h += dbgRow('类别', '影视');
    h += dbgRow('来源', s.builtin ? '内置源' : '自定义源');
    h += dbgRow('引擎', s.engine || (s.builtin ? 'builtin' : '—'));
    h += dbgRow('状态', isSrcOn(s) ? '启用中' : '已停用');
    /* 语义已从「当前源」改为「源集合」：这里展示是否在集合内 / 是否为集合中唯一的当前源 */
    var _inSet = isSrcActive(s.id);
    var _isCur = isSingletonSrc(s.id);
    h += dbgRow('在源集合内', _inSet ? '是' : '否');
    h += dbgRow('当前源', _isCur ? '是（集合内唯一源）'
      : (_inSet ? '否（集合内有多个源）' : '否'));
    h += '</div>';

    h += '<h4>接口地址</h4><div class="dbg-kv">';
    h += dbgRow('搜索', s.searchUrl || '（内置源，请求走服务端内置逻辑）', true);
    h += dbgRow('分类列表', s.listUrl || '—', true);
    h += dbgRow('详情', s.detailUrl || '—', true);
    if (s.headers) h += dbgRow('请求头', s.headers, true);
    h += '</div>';

    var cats = s.cats ? Object.keys(s.cats) : [];
    if (cats.length){
      h += '<h4>分类映射</h4><div class="dbg-kv">';
      for (var i = 0; i < cats.length; i++){
        var cv = s.cats[cats[i]];
        h += dbgRow(catDisplayName(cats[i]) || cats[i],
          (cv === null || cv === undefined || cv === '') ? '（空）' : String(cv));
      }
      h += '</div>';
    }
    var rs = ruleSummary(s);
    if (rs) h += '<h4>规则摘要</h4><pre class="dbg-pre">' + esc(rs) + '</pre>';
    if (s.note) h += '<h4>说明</h4><pre class="dbg-pre">' + esc(s.note) + '</pre>';
    openDlg(s.name || '源信息', h);
  }
  /* 渲染 / 重定位浮层菜单；无菜单时清空宿主 */
  function renderSmMenuHost(){
    var host = document.getElementById('smMenuHost');
    var hb = document.getElementById('smHelpBtn');
    if (hb) hb.className = 'sm-ib' + (smHeadMenu ? ' on' : '');
    if (!host) return;
    var s = smMenuId ? findSource(smMenuId) : null;
    var html = '';
    if (smHeadMenu) html = srcHeadMenuHtml();
    else if (smDelPending && s) html = srcDelConfirmHtml(s);
    else if (s) html = srcCardMenuHtml(s);
    setHtml(host, html, '10-sm-menu:479');
    if (!html) return;
    var menu = host.firstChild;
    var pos = smMenuPos();
    if (menu && pos){
      menu.style.left  = pos.left + 'px';
      menu.style.top   = pos.top + 'px';
      menu.style.width = pos.width + 'px';
    }
    bindSmHost(host);
  }
  /* 浮层菜单内按钮（新增/导入/使用方法/源信息/测试/删除/取消）事件 */
  function bindSmHost(host){
    var els, i;
    els = host.querySelectorAll('[data-act]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', (function(el){
        return function(){ runSmAct(el.getAttribute('data-act')); };
      })(els[i]));
    }
    els = host.querySelectorAll('[data-info]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', (function(el){
        return function(){
          var sx = findSource(el.getAttribute('data-info'));
          __store.set('smMenuId', null); renderSrcListOnly();
          showSrcInfo(sx);
        };
      })(els[i]));
    }
    els = host.querySelectorAll('[data-test]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', (function(el){
        return function(){
          var id = el.getAttribute('data-test');
          __store.set('smMenuId', null); renderSrcListOnly();
          runSrcTest(id);
        };
      })(els[i]));
    }
    els = host.querySelectorAll('[data-del]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', (function(el){
        return function(){ __store.set('smDelPending', el.getAttribute('data-del')); renderSmMenuHost(); };
      })(els[i]));
    }
    els = host.querySelectorAll('[data-del2]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', (function(el){
        return function(){ doDeleteSource(el.getAttribute('data-del2')); };
      })(els[i]));
    }
    /* 编辑 / 激活 是行内按钮（b361 已还原），由 11-sm-backup.js 的 bindSrcCards
       绑在 #smListBox 里；这里只剩菜单自己的那几项。 */
    els = host.querySelectorAll('[data-cancel]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', function(){
        __store.set('smDelPending', null); __store.set('smMenuId', null); renderSrcMgr();
      });
    }
    els = host.querySelectorAll('[data-help]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', function(){
        smHeadMenu = false; renderSmMenuHost();
        openDlg('使用方法', srcHelpHtml());
      });
    }
    els = host.querySelectorAll('[data-rules]');
    for (i = 0; i < els.length; i++){
      els[i].addEventListener('click', function(){
        smHeadMenu = false; renderSmMenuHost();
        openSrcRules();
      });
    }
  }
  /* 删除自定义源（与「停用」走同一条回落路径），由浮层菜单二次确认后触发 */
  function doDeleteSource(id){
    var sx = findSource(id);
    var sk = sx ? sx.kind : 'movie', nm = sx ? sx.name : '';
    var list = loadCustomSources(), out = [];
    for (var p = 0; p < list.length; p++) if (list[p].id !== id) out.push(list[p]);
    saveCustomSources(out);
    if (smTest[id]) delete smTest[id];
    if (smMenuId === id) __store.set('smMenuId', null);
    __store.set('smDelPending', null);
    renderSrcMgr();
    fallbackAfterOff({ id: id, kind: sk, name: nm });
    setStatus('已删除：' + (nm || id));
  }
  /* 源管理页动作统一入口（页面内按钮与浮层菜单共用） */
  function runSmAct(a){
    if (a === 'smhelp'){
      __store.set('smMenuId', null); __store.set('smDelPending', null);
      smHeadMenu = !smHeadMenu;
      renderSmMenuHost();
      return;
    }
    if (a === 'add'){ __store.set('smEditing', null); __store.set('smDelPending', null); smHeadMenu = false; smMode = 'form'; renderSrcMgr(); }
    else if (a === 'imp'){ smHeadMenu = false; smMode = 'import'; renderSrcMgr(); }
    else if (a === 'clrq'){ smQuery = ''; renderSrcMgr(); }
    else if (a === 'cancel'){
      /* b209/b210：有未保存修改时先确认。三条退出路径（取消按钮 / 物理返回 /
         切底栏 tab）共用 confirmLeaveForm，避免各写一份导致行为不一致。 */
      if (confirmLeaveForm(function(){
            smMode = 'list'; __store.set('smEditing', null); __store.set('smDelPending', null);
            smHeadMenu = false; __store.set('smExportIds', null); renderSrcMgr();
          })) return;
      formSnap = null;
      smMode = 'list'; __store.set('smEditing', null); __store.set('smDelPending', null); smHeadMenu = false;
      __store.set('smExportIds', null); renderSrcMgr();
    }
    else if (a === 'save'){ saveSrcForm(); }
    else if (a === 'doimp'){ doImportSources(); }
    else if (a === 'impfile'){ pickSrcFile(); }
    else if (a === 'expfile'){ saveSrcFile(); }
    else if (a === 'expcopy'){ copySrcText(); }
    else if (a === 'fillmap'){ fillFlexTmpl(); }
    else if (a === 'fillrule'){ fillRuleTmpl(); }
  }
  /* ---------- 连接测试结果：分栏展示（搜索 / 分类 / 详情） ---------- */
  function psecGrade(sec){
    if (!sec) return ['skip', '未测'];
    if (sec.skipped) return ['skip', '未配置'];
    if (sec.ok) return ['ok', '正常'];
    return ['fail', '失败'];
  }
  function psecRight(sec){
    if (!(sec && !sec.skipped)) return '';
    var a = [];
    if (sec.costMs) a.push(sec.costMs + 'ms');
    if (sec.count) a.push(sec.count + ' 条');
    if (sec.episodes) a.push(sec.episodes + ' 集');
    return a.join(' · ');
  }
  /* 封面诊断：列表段显示「可取/缺失 + 首张链接 + 图片可访问性」，详情段显示封面规则提示 */
  function psecCoverDiag(sec){
    if (!sec) return '';
    var o = '';
    if (sec.picTotal !== undefined || sec.picMissing !== undefined){
      var tot = parseInt(sec.picTotal || 0, 10) || 0;
      var miss = parseInt(sec.picMissing || 0, 10) || 0;
      var got = Math.max(tot - miss, 0);
      var st = sec.picStatus ? String(sec.picStatus) : '';
      var bad = (miss > 0) || (st && st.charAt(0) !== '2');
      o += '<div class="sm-cov' + (bad ? ' bad' : '') + '">封面 ' + got + '/' + tot + ' 条可取' +
        (miss > 0 ? ('（缺 ' + miss + ' 条，请检查「封面规则」选择器）') : '') +
        (sec.picSample ? (' · 首张：' + esc(sec.picSample)) : '') +
        (st ? (' · 访问：' + esc(st)) : '') + '</div>';
    }
    if (sec.coverHint) o += '<div class="sm-cov bad">' + esc(sec.coverHint) + '</div>';
    return o;
  }
  /* 列表条目：仅展示前 10 条。封面直接展示「图片链接」便于核对地址与拼接规则；
     ctx：'search'|'cat' 决定用该源的哪个区块封面设置兜底成绝对地址 */
  function psecItems(sec, ctx, srcId){
    var items = sec.items || [];
    if (!items.length) return '';
    var n = Math.min(items.length, 10), h = '<div class="sm-plist">';
    for (var i = 0; i < n; i++){
      var it = items[i] || {};
      var pic = it.pic ? absPic(it.pic, srcId, (ctx === 'cat' ? 'cat' : 'search')) : '';
      h += '<div class="sm-pit"><b>' + (i + 1) + '</b><span class="tx">' +
        esc(it.name || '（无标题）') +
        (it.remarks ? (' <span class="ln">' + esc(it.remarks) + '</span>') : '') +
        (pic ? (' <span class="ln">图：' + esc(pic) + '</span>') : ' <span class="rm">缺封面</span>') +
        (it.id ? (' <span class="rm">#' + esc(String(it.id)) + '</span>') : '') +
        '</span></div>';
    }
    h += '</div>';
    if (items.length > n){
      h += '<div class="sm-more">… 共 ' + items.length + ' 条，仅展示前 ' + n + ' 条</div>';
    }
    return h;
  }
  /* 详情元信息：标题/类型/年份/地区/导演/演员/简介 */
  function psecMeta(sec){
    var rows = [['类型', sec.typeName], ['年份', sec.year], ['地区', sec.area],
                ['导演', sec.director], ['演员', sec.actor]];
    var h = '', i;
    for (i = 0; i < rows.length; i++){
      if (rows[i][1]) h += '<span><i>' + rows[i][0] + '</i> ' + esc(rows[i][1]) + '</span>';
    }
    var o = '';
    if (h) o += '<div class="sm-pmeta">' + h + '</div>';
    if (sec.name) o = '<div class="sm-pmeta"><span><i>标题</i> ' + esc(sec.name) +
      '</span></div>' + o;
    if (sec.blurb){
      var b = String(sec.blurb);
      if (b.length > 140) b = b.substring(0, 140) + '…';
      o += '<div class="sm-pmsg">简介：' + esc(b) + '</div>';
    }
    return o;
  }
  /* 详情剧集：按线路分组，每条线路仅展示前 10 集 */
  function psecLines(sec){
    var lines = sec.lines || [];
    if (!lines.length) return '';
    var h = '';
    for (var i = 0; i < lines.length; i++){
      var L = lines[i] || {}, eps = L.episodes || [];
      h += '<div class="sm-pmsg">' + esc(L.line || ('线路' + (i + 1))) +
        ' · ' + eps.length + ' 集</div><div class="sm-plist">';
      var n = Math.min(eps.length, 10);
      for (var j = 0; j < n; j++){
        var e = eps[j] || {};
        h += '<div class="sm-pit"><b>' + (j + 1) + '</b><span class="tx">' +
          '<span class="sm-ptag">' + esc(e.type || '?') + '</span>' +
          esc(e.label || ('第' + (j + 1) + '集')) +
          ' <span class="ln">' + esc(e.url || '') + '</span></span></div>';
      }
      h += '</div>';
      if (eps.length > n){
        h += '<div class="sm-more">… 共 ' + eps.length + ' 集，仅展示前 ' + n + ' 集</div>';
      }
    }
    return h;
  }
  function psecHtml(kind, title, sec, ctx, srcId){
    /* only=detail 时后端会先内部跑一次列表以取首条 id，这段不展开（不是用户要看的结果） */
    if (sec && sec.implicit){
      var n0 = sec.count || 0;
      return '<div class="sm-psec skip"><div class="sm-phd"><span>' + esc(title) +
        '（内部预取）</span><span class="st">' +
        (sec.error ? esc(sec.error) : (sec.ok ? (n0 + ' 条') : '未取到')) +
        '</span></div></div>';
    }
    var g = psecGrade(sec), r = psecRight(sec);
    var o = '<div class="sm-psec ' + g[0] + '">' +
      '<div class="sm-phd"><span>' + esc(title) + '</span>' +
      '<span class="st">' + esc(g[1]) + (r ? (' · ' + esc(r)) : '') + '</span></div>';
    if (sec && sec.url) o += '<div class="sm-purl">' + esc(sec.url) + '</div>';
    if (sec && sec.error) o += '<div class="sm-pmsg">' + esc(sec.error) + '</div>';
    o += psecCoverDiag(sec);
    if (sec && kind === 'detail'){
      if (sec.ok) o += psecMeta(sec) + psecLines(sec);
      o += psecPlayDiag(sec.playDiag);
    } else if (sec){
      o += psecItems(sec, ctx, srcId);
    }
    o += psecRules(sec);
    return o + '</div>';
  }

  /* 规则明细：后端在本次真实响应上逐条规则求值的结果（sec.rules）
     —— 用来回答「到底是哪一条规则没取到」。 */
  function psecRules(sec){
    var rs = (sec && sec.rules) ? sec.rules : null;
    if (!rs || !rs.length) return '';
    var o = '<div class="sm-rules"><div class="sm-rtitle">规则明细（在本次响应上实算）</div>';
    for (var i = 0; i < rs.length; i++){
      var r = rs[i] || {};
      /* 未配置（值为「(未配置…)」且无规则原文）不算失败，用中性色，避免误导成「坏了」 */
      var _unset = !r.rule && /^[\s(（]*未配置/.test(String(r.value || ''));
      o += '<div class="sm-rrow ' + (_unset ? 'skip' : (r.ok ? 'ok' : 'bad')) + '">' +
             '<span class="k">' + esc(r.label || r.key || '') + '</span>' +
             '<span class="v">' + esc(r.value || '（空）') + '</span>' +
           '</div>';
      if (r.rule) o += '<div class="sm-rrule">规则：' + esc(r.rule) + '</div>';
    }
    return o + '</div>';
  }

  /* 二级解析诊断：播放页地址模板 / 播放页提取规则，用第一条剧集地址实跑一次的真实结果 */
  function psecPlayDiag(pd){
    if (!pd) return '';
    var ok = !!pd.ok;
    var o = '<div class="sm-pdiag ' + (ok ? 'ok' : 'bad') + '">' +
      '<div class="hd">二级解析（第一条剧集实跑）</div>' +
      '<div class="ln">剧集地址：' + esc(pd.url || '') + '</div>';
    if (pd.playPage){
      o += '<div class="ln">播放页模板：' + esc(pd.playPage) +
           (pd.direct ? ' · 剧集地址本身已是直链' : '') + '</div>';
    } else {
      o += '<div class="ln">播放页模板：（未配置，直接用剧集地址）</div>';
    }
    o += '<div class="ln">提取规则：' + esc(pd.playExtract || '（未配置，走通用兜底）') + '</div>';
    if (ok){
      o += '<div class="ln res">解析结果：' + esc(pd.real || '') + '</div>';
    } else {
      o += '<div class="ln res">未解析出播放地址' +
           (pd.error ? ('：' + esc(pd.error)) : '') + '</div>';
    }
    if (pd.costMs) o += '<div class="ln">耗时：' + pd.costMs + 'ms</div>';
    return o + '</div>';
  }
  /* 探针三段的一句话小结：搜索 N 条 · 分类 N 条 · 详情 N 集 */
  function probeSummary(t){
    var parts = [], s;
    s = t.search;
    if (s && !s.skipped) parts.push('搜索 ' + (s.count || 0) + ' 条');
    s = t.category;
    if (s && !s.skipped) parts.push('分类 ' + (s.count || 0) + ' 条');
    s = t.detail;
    if (s && !s.skipped) parts.push('详情 ' + (s.episodes || 0) + ' 集');
    return parts.join(' · ');
  }
  /* 测试结果正文（渲染在悬浮弹窗内）：状态头 + 搜索 / 分类 / 详情三段分栏 */
  function probeBodyHtml(t, srcId){
    if (!t) return '';
    if (t.testing){
      return '<div class="sm-test run">正在测试：' + esc(probeSegName(t.only)) + '…</div>' +
             '<div class="srctip" style="text-align:center">正在请求上游接口，最长等待 45 秒</div>';
    }
    var sum = probeSummary(t);
    var head;
    if (t.ok){
      head = '<div class="sm-test ok">✓ ' + esc(t.msg || '源可用') +
        (sum ? (' · ' + esc(sum)) : '') +
        (t.costMs ? (' · ' + t.costMs + 'ms') : '') + '</div>';
    } else {
      head = '<div class="sm-test fail">✗ ' + esc(t.msg || '源不可用') +
        (sum ? (' · ' + esc(sum)) : '') +
        (t.costMs ? (' · ' + t.costMs + 'ms') : '') + '</div>';
    }
    if (!t.search && !t.category && !t.detail) return head;
    return head + '<div class="sm-probe">' +
      psecHtml('list', '搜索', t.search, 'search', srcId) +
      psecHtml('list', '分类', t.category, 'cat', srcId) +
      psecHtml('detail', '详情', t.detail, 'detail', srcId) +
      '</div>';
  }

  /* ---------- 列表主体（分组 + 筛选 + 搜索） ---------- */
  function srcListBoxHtml(){
    var all = allSources();
    var q = (smQuery || '').toLowerCase();
    var groups = [['自定义源', false]];
    var out = '', shown = 0;
    for (var g = 0; g < groups.length; g++){
      var isB = groups[g][1];
      /* 先收集本组命中的源，再排序后渲染：
         停用的排到组末尾（启用在前、停用在后），同状态内保持原顺序。
         用「先分两组再拼接」而不是 sort 比较函数——sort 在多浏览器/WebView 上
         对相等元素的顺序不作保证（非稳定排序），自定义源顺序可能有含义，
         不能因为一次排序被打乱。 */
      var body = '';
      var onList = [], offList = [];
      for (var i = 0; i < all.length; i++){
        var s = all[i];
        if (!!s.builtin !== isB) continue;
        if (smFilter === 'on' && !isSrcOn(s)) continue;
        if (smFilter === 'off' && isSrcOn(s)) continue;
        if (q){
          var hay = (s.name || '') + ' ' + (s.searchUrl || '') + ' ' +
                    (s.listUrl || '') + ' ' + (s.detailUrl || '');
          if (hay.toLowerCase().indexOf(q) < 0) continue;
        }
        /* 只对自定义源做「停用排末尾」：内置源顺序由代码写死，不该被用户操作影响 */
        if (!isB && !isSrcOn(s)) offList.push(s); else onList.push(s);
      }
      /* b205：启用组按「最近启用时间」升序 —— 刚启用的源追加到已启用组末尾，
         而不是回到它在数组中原本的位置（用户看到的「启用后又弹回原位」）。
         没有 enabledAt 的老数据视为最早启用（时间 0），保持它们原有的相对顺序。
         排序用带下标的比较，避免 sort 不稳定性打乱同时间戳的相对次序。 */
      if (!isB && onList.length > 1){
        var idx = {};
        for (var oi2 = 0; oi2 < onList.length; oi2++) idx[onList[oi2].id] = oi2;
        onList.sort(function(a, b){
          var ta = a.enabledAt || 0, tb = b.enabledAt || 0;
          if (ta !== tb) return ta - tb;
          return idx[a.id] - idx[b.id];
        });
      }
      var ordered = onList.concat(offList);
      for (var j = 0; j < ordered.length; j++){
        body += srcCardHtml(ordered[j], isB);
        shown++;
      }
      /* 分组标题行（原「自定义源」）已移除：内置源删除后只剩这一组，标题纯属噪音 */
      if (body) out += body;
    }
    if (!shown) out = '<div class="srctip" style="text-align:center">没有匹配的源</div>';
    return out;
  }

  /* 固定区（标题 / 统计 / 搜索 / 筛选）：写进 #srcHead，不随源列表滚动。
     页头右侧 更多 ：收纳「新增源 / 导入 / 导出 / 使用方法」。 */
  function srcHeadHtml(){
    return '<div class="sm-head">' +
        '<div class="srctitle">播放源管理</div>' +
        '<button class="sm-ib" id="smHelpBtn" data-act="smhelp" title="更多">' + iconSvg('more') + '</button>' +
      '</div>' +
      srcStatsHtml() +
      '<div class="sm-searchwrap"><span class="sm-ic">' + icon('search') + '</span>' +
        '<input id="smSearch" placeholder="搜索源名称或地址" value="' + esc(smQuery) + '">' +
        '<button class="sm-clr" data-act="clrq"' + (smQuery ? '' : ' style="display:none"') + '>' + icon('close') + '</button>' +
      '</div>' +
      srcChipsHtml();
  }

  /* 滚动区（批量条 + 源列表）：批量条随列表滚动，勾选状态由列表重绘一并刷新 */
  function srcBodyHtml(){
    return '<div id="smListBox">' + srcListBoxHtml() + '</div>' +
      '<div id="smMenuHost"></div>';
  }

  /* 渲染批量条到独立宿主（fixed 悬浮）。有勾选才显示，无勾选清空宿主。
     事件在这里就地绑定：宿主内容每次整块替换，不能依赖 bindSrcMgr 的绑定，
     否则「勾选 → 重绘」之后按钮就点不动了。 */
  function renderSelBar(){
    var host = document.getElementById('smSelBarHost');
    if (!host) return;
    var html = srcSelBarHtml();
    setHtml(host, html || '', '10-sm-menu:860');
    if (!html) return;
    /* 贴住固定头底部。.sm-selbar 是 absolute（相对 #pageSrc），
       所以要用「头部底边 - 页面顶边」换算成页面内坐标，不能直接用视口坐标。
       头部不随列表滚动，重绘时测一次即可；字号缩放/安全区变化也会反映在这里。 */
    var bar = host.firstElementChild;
    var head = document.getElementById('srcHead');
    var page = document.getElementById('pageSrc');
    if (bar && head && page){
      var hb = head.getBoundingClientRect().bottom;
      var pt = page.getBoundingClientRect().top;
      bar.style.top = Math.round(hb - pt + 6) + 'px';
    }
    var els = host.querySelectorAll('[data-bulk]');
    for (var i = 0; i < els.length; i++){
      els[i].addEventListener('click', (function(el){
        return function(){ bulkApply(el.getAttribute('data-bulk')); };
      })(els[i]));
    }
  }

  /* 兼容旧调用：整页（固定区 + 滚动区）拼在一起，仅用于非列表模式的兜底 */
  function srcListHtml(){
    return srcHeadHtml() + srcBodyHtml();
  }

  /* json-flex 示例：一份可直接照抄改地址的「自定义 JSON」配置 */
  var FLEX_SAMPLE = {
    searchUrl: 'https://api.example.com/v1/search?kw={keyword}&page={page}',
    listUrl:   'https://api.example.com/v1/list?cat={category}&page={page}',
    detailUrl: 'https://api.example.com/v1/detail?id={id}',
    headers:   'Referer: https://www.example.com/',
    map: [
      '# —— 列表 / 分页',
      'list=resp.videos',
      'id=vkey',
      'name=vtitle',
      'pic=vpic',
      'typeName=vcat',
      'year=vyear',
      'area=varea',
      'score=vscore',
      'remarks=$.resp.meta.total',
      'total=resp.meta.total',
      'limit=resp.meta.per',
      'pagecount=resp.meta.pages',
      '# —— 详情',
      'detail=data',
      'lines=playlist.lines',
      'lineName=lname',
      'eps=items',
      'epName=n',
      'epUrl=u',
      '# —— 请求方式（需 POST 时打开下面两行）',
      '# method=POST',
      '# body={"kw":"{keyword}","page":{page}}'
    ].join('\n')
  };

  /* ---------- 规则模板（一键填充） ----------
     网页源模板 = 通用影视站常见 DOM；接口源模板 = 苹果CMS v10 标准采集接口。 */
  var RULE_TMPL = {
    'html-rule': {
      searchUrl: 'https://www.example.com/search.php?wd={keyword}&page={page}',
      listUrl:   'https://www.example.com/vodshow/20--------{page}---.html',
      detailUrl: 'https://www.example.com/voddetail/{id}.html',
      rs: { list: '.module-list .module-item', name: '.module-poster-item-title',
            link: 'a.module-poster-item', cover: 'img', desc: '.module-item-note',
            next: '.page a:last-child' },
      rd: { name: 'h1.title', cover: '.module-item-pic img', desc: '.video-info-items',
            typeName: '.module-info-tag-link', year: '.module-info-item:eq(0)',
            area: '.module-info-item:eq(1)', director: '.module-info-item:eq(2)',
            actors: '.module-info-item:eq(3)',
            episodeList: '.module-play-list a', episodeName: '', episodeUrl: '', playUrl: '' }
    },
    'json-rule': {
      searchUrl: 'https://api.example.com/api.php/provide/vod/?ac=detail&wd={keyword}&pg={page}',
      listUrl:   'https://api.example.com/api.php/provide/vod/?ac=detail&t={category}&pg={page}',
      detailUrl: 'https://api.example.com/api.php/provide/vod/?ac=detail&ids={id}',
      headers:   'Referer: https://www.example.com/',
      rs: { list: '$.list[*]', name: '$.vod_name', link: '$.vod_id',
            cover: '$.vod_pic', desc: '$.vod_remarks', next: '' },
      rd: { name: '$.vod_name', cover: '$.vod_pic', desc: '$.vod_content',
            typeName: '$.vod_class', year: '$.vod_year', area: '$.vod_area',
            director: '$.vod_director', actors: '$.vod_actor',
            episodeList: '', episodeName: '', episodeUrl: '', playUrl: '$.vod_play_url' }
    }
  };

  /* 分区小标题 */
  function sfSec(title, hint){
    return '<div class="sf-sec">' + esc(title) +
      (hint ? '<span>' + esc(hint) + '</span>' : '') + '</div>';
  }
  /* 单个规则输入项（半宽） */
  function sfRule(id, label, val, ph){
    return '<div class="sf-field sf-half"><label>' + esc(label) + '</label>' +
      '<input id="' + id + '" placeholder="' + esc(ph || '') + '" value="' + esc(val || '') + '"></div>';
  }

  /* 封面地址类型选择器：可同时出现多处（基础地址处 + 每个「封面」规则旁），
     用 class 而不是 id，避免同表单内 id 重复；渲染后由 bindCoverMode 统一切换并同步。 */
  /* ctx：'global'=全局默认（两项）；'search'|'cat'|'detail'=区块独立设置（三项，空=跟随全局） */
  function sfCoverModeSel(val, ctx){
    var global = (!ctx || ctx === 'global');
    var v = (val === 'abs') ? 'abs' : ((val === 'rel') ? 'rel' : (global ? 'rel' : ''));
    var h = '<select class="sf-cvmode" data-cv="' + esc(global ? 'global' : ctx) + '">';
    if (!global) h += '<option value=""' + (v === '' ? ' selected' : '') + '>跟随全局设置</option>';
    h += '<option value="rel"' + (v === 'rel' ? ' selected' : '') + '>相对路径（拼接基础地址）</option>' +
         '<option value="abs"' + (v === 'abs' ? ' selected' : '') + '>完整地址（不拼接）</option></select>';
    return h;
  }
  /* 生成一个「封面地址类型」字段块：ctx=global 供基础地址处使用，其余供各规则区块使用 */
  function coverModeField(ctx, val, label){
    return '<div class="sf-field sf-half"><label>' + esc(label || '封面地址类型') + '</label>' +
      sfCoverModeSel(val, ctx) + '</div>';
  }
  /* 一组列表规则（搜索 / 分类字段结构相同） */
  function sfListRuleBox(pfx, rule, kind, title, hint, ctx, cvVal){
    rule = rule || {};
    var isHtml = (kind === 'html');
    return sfSec(title, hint) +
      sfRule(pfx + 'List', isHtml ? '列表项容器 *' : '列表数组 *', rule.list,
             isHtml ? '.module-list .module-item' : '$.list[*]') +
      sfRule(pfx + 'Name', '标题', rule.name, isHtml ? '.module-poster-item-title' : '$.vod_name') +
      sfRule(pfx + 'Link', isHtml ? '详情链接' : '详情ID', rule.link,
             isHtml ? 'a.module-poster-item' : '$.vod_id') +
      sfRule(pfx + 'Cover', '封面', rule.cover, isHtml ? 'img' : '$.vod_pic') +
      coverModeField(ctx, cvVal, (ctx === 'cat' ? '封面地址类型（分类）' : '封面地址类型（搜索）')) +
      sfRule(pfx + 'Desc', '备注/描述', rule.desc, isHtml ? '.module-item-note' : '$.vod_remarks') +
      /* b312：角标（卡片左上角那个小标签）也做成可配置项。
         原来它恒为「当前分类名」（分类页）或「影视/源名」（搜索页），
         用户无法用自己的选择器指定 —— 即使条目的真实分类和当前栏目不一致，
         角标也只会显示栏目名，容易误导。
         留空 = 沿用原有默认文案（分类名 / 影视），行为与改动前完全一致。 */
      sfRule(pfx + 'Badge', '角标（留空用默认）', rule.badge,
             isHtml ? '.module-item-class' : '$.vod_class') +
      sfRule(pfx + 'Next', '下一页', rule.next, isHtml ? '.page a:last-child' : '（多数接口用 {page}）');
  }
  /* 详情 + 播放规则 */
  function sfDetailRuleBox(rule, kind, cvVal){
    rule = rule || {};
    var isHtml = (kind === 'html');
    return sfSec('详情规则', isHtml ? 'CSS 选择器' : 'JsonPath') +
      sfRule('sfRdName', '标题', rule.name, isHtml ? 'h1.title' : '$.vod_name') +
      sfRule('sfRdCover', '封面', rule.cover, isHtml ? '.module-item-pic img' : '$.vod_pic') +
      coverModeField('detail', cvVal, '封面地址类型（详情）') +
      sfRule('sfRdDesc', '简介', rule.desc, isHtml ? '.video-info-items' : '$.vod_content') +
      sfSec('详情：元信息（可选）', isHtml ? 'CSS 选择器' : 'JsonPath') +
      sfRule('sfRdTypeName', '类型', rule.typeName, isHtml ? '.module-info-tag-link' : '$.vod_class') +
      sfRule('sfRdYear', '年份', rule.year, isHtml ? '.module-info-item:eq(0)' : '$.vod_year') +
      sfRule('sfRdArea', '地区', rule.area, isHtml ? '.module-info-item:eq(1)' : '$.vod_area') +
      sfRule('sfRdDirector', '导演', rule.director, isHtml ? '.module-info-item:eq(2)' : '$.vod_director') +
      sfRule('sfRdActor', '演员', rule.actors, isHtml ? '.module-info-item:eq(3)' : '$.vod_actor') +
      sfRule('sfRdEpList', isHtml ? '剧集列表' : '剧集数组', rule.episodeList,
             isHtml ? '.module-play-list a' : '（接口源可留空，用下面播放串）') +
      sfRule('sfRdEpName', '剧集名', rule.episodeName, isHtml ? '留空取文本' : '留空取播放串') +
      sfRule('sfRdEpUrl', '剧集地址', rule.episodeUrl, isHtml ? '留空取 href' : '') +
      sfRule('sfRdPlayUrl', '播放串（$$$ 分线路 · # 分集）', rule.playUrl,
             isHtml ? '一般留空' : '$.vod_play_url') +
      sfSec('详情：多线路（可选）', isHtml ? '线路选项卡 → 该线路剧集' : '接口源 $$ 分段自动分线路，可留空') +
      sfRule('sfRdLineList', '线路选项卡', rule.lineList,
             isHtml ? '.playlist / .ewave-tab' : '') +
      sfRule('sfRdLineName', '线路名', rule.lineName, isHtml ? '留空取文本' : '') +
      sfRule('sfRdLineEp', isHtml ? '该线路剧集' : '（接口源无需填）', rule.lineEpisodes,
             isHtml ? '.playlist li 或 #playlist-{{sid}} li' : '') +
      sfSec('播放页二级解析（可选）', '取播放页 → 抽真实地址') +
      sfRule('sfRdPlayExtract', '提取规则', rule.playExtract,
             isHtml ? '$.url / re:"url"\\s*:\\s*"([^"]+)" / .player@src' : '$.url') +
      sfRule('sfRdPlayPage', '播放页地址模板', rule.playPage,
             isHtml ? 'https://www.site.com{{path}}（留空直接用剧集地址）' : '');
  }

  /* 分类映射实时校验：右边若是分类名（含非 ASCII）则提醒——源站只认分类ID/标识 */
  function checkCatsWarn(){
    var inp = document.getElementById('sfCats'), box = document.getElementById('sfCatsWarn');
    if (!inp || !box) return;
    var bad = [], parts = (inp.value || '').split(',');
    for (var i = 0; i < parts.length; i++){
      var kv = parts[i].split('=');
      if (kv.length !== 2) continue;
      var k = (kv[0] || '').trim(), v = (kv[1] || '').trim();
      if (!k || !v) continue;
      if (/[^\x00-\x7F]/.test(v)) bad.push(k + '=' + v);
    }
    if (bad.length){
      box.textContent = '⚠ 「' + bad.join('、') + '」的右边像是分类名。源站请求只认分类ID/标识（通常为数字或英文），'
        + '栏目名请写在等号左边，例如：国产动漫=3';
      box.style.display = '';
    } else {
      box.textContent = '';
      box.style.display = 'none';
    }
  }
  function bindCatsWarn(){
    var inp = document.getElementById('sfCats');
    if (inp && !inp.dataset.catwarn){
      inp.dataset.catwarn = '1';
      inp.addEventListener('input', checkCatsWarn);
      inp.addEventListener('change', checkCatsWarn);
    }
    checkCatsWarn();
  }

  /* ===== UA 模板（b214）=====
     用户被 403 挡住时最常缺的就是 UA —— 而且 Cookie 必须与 UA 严格同源才有效，
     所以模板不能随便编，每一套都要能对应一个真实浏览器环境。

     ⚠ 重要：抓取（grabHeaders）会用选中的模板去加载页面，
       这样抓回来的 Cookie 与写入配置的 UA 天然匹配。
       若先抓再换 UA，Cookie 立刻作废。

     为什么不给 IE 11 之后再加更老的：IE 的 UA 会被现代站点直接判定「浏览器不支持」，
     Cloudflare 也会给高风险评分，实际只有极少数老站还有用，标注为不推荐。 */
  var UA_TEMPLATES = [
    /* 与 App 内 WebView 的默认 UA 一致（WebViewSetup.UA = Chrome/122 Windows），
       选它才能让抓取到的 Cookie 与引擎请求的 UA 完全对上 —— 推荐项。 */
    ['win-chrome', 'Windows（Chrome）', true,
     'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
     + '(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'],
    ['android-phone', 'Android（手机）', true,
     'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 '
     + '(KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36'],
    ['android-pad', 'Android（平板）', true,
     'Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 '
     + '(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'],
    ['macos', 'macOS', true,
     'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
     + '(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36'],
    ['iphone', 'iPhone', true,
     'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 '
     + '(KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'],
    ['ipad', 'iPad', true,
     'Mozilla/5.0 (iPad; CPU OS 17_2 like Mac OS X) AppleWebKit/605.1.15 '
     + '(KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1'],
    /* 照你给的图保留，但打上不推荐标记：现代站点常直接返回「浏览器不受支持」 */
    ['win-ie11', 'Windows（IE 11）', false,
     'Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko']
  ];

  /* 取某个模板的 UA 串；未知 id 回落到第一个（Windows Chrome） */
  function uaOf(id){
    for (var i = 0; i < UA_TEMPLATES.length; i++){
      if (UA_TEMPLATES[i][0] === id) return UA_TEMPLATES[i][3];
    }
    return UA_TEMPLATES[0][3];
  }

  /* 当前表单里「已存在」的 UA 属于哪个模板？用于选择器回显。
     匹配不上（用户手填了别的）返回空串，选择器显示「自定义」。 */
  function curUaTemplate(){
    var ta = document.getElementById('sfHeaders');
    if (!ta) return '';
    var lines = (ta.value || '').split('\n');
    for (var i = 0; i < lines.length; i++){
      var m = /^\s*user-agent\s*:\s*(.+)$/i.exec(lines[i]);
      if (m){
        var v = m[1].trim();
        for (var k = 0; k < UA_TEMPLATES.length; k++){
          if (UA_TEMPLATES[k][3] === v) return UA_TEMPLATES[k][0];
        }
        return '';
      }
    }
    return '';
  }
  /* 把指定模板的 UA 写进请求头框（覆盖已有的 User-Agent 行，没有则追加） */
  function applyUaTemplate(id){
    var ta = document.getElementById('sfHeaders');
    if (!ta) return;
    var ua = uaOf(id);
    var lines = (ta.value || '').split('\n');
    var hit = false;
    for (var i = 0; i < lines.length; i++){
      if (/^\s*user-agent\s*:/i.test(lines[i])){
        lines[i] = 'User-Agent: ' + ua;
        hit = true;
        break;
      }
    }
    if (!hit){
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      lines.push('User-Agent: ' + ua);
    }
    ta.value = lines.join('\n');
    syncUaLabel();
    /* 触发 input 让脏检查（b209）能感知到变化 */
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
  }

  /* 选择器按钮上的回显文案：匹配到模板显示模板名，否则显示「自定义」 */
  function syncUaLabel(){
    var el = document.getElementById('sfUaTxt');
    if (!el) return;
    var id = curUaTemplate();
    var label = '自定义';
    for (var i = 0; i < UA_TEMPLATES.length; i++){
      if (UA_TEMPLATES[i][0] === id) { label = UA_TEMPLATES[i][1]; break; }
    }
    el.textContent = (extractUa() !== '') ? label : '未设置';
  }

  /* 取出当前配置里的 UA 串（没有返回空串） */
  function extractUa(){
    var ta = document.getElementById('sfHeaders');
    if (!ta) return '';
    var lines = (ta.value || '').split('\n');
    for (var i = 0; i < lines.length; i++){
      var m = /^\s*user-agent\s*:\s*(.+)$/i.exec(lines[i]);
      if (m) return m[1].trim();
    }
    return '';
  }

  /* UA 模板选择器（与源类型选择器同一套交互，避免用原生 select） */
  function openUaPicker(){
    var cur = curUaTemplate();
    var html = '<div class="sf-pick" id="sfUaPick">';
    for (var i = 0; i < UA_TEMPLATES.length; i++){
      var t = UA_TEMPLATES[i];
      var on = (t[0] === cur);
      html += '<button type="button" class="sf-pick-item' + (on ? ' on' : '') +
        '" data-ua="' + esc(t[0]) + '">' +
        '<span class="sf-pick-txt">' + esc(t[1]) +
          (t[2] ? '' : ' <span class="sf-pick-warn">不推荐</span>') +
        '</span>' +
        (on ? '<span class="sf-pick-ck">' + iconSvg('check') + '</span>' : '') +
        '</button>';
    }
    html += '</div>' +
      '<div class="sf-hint">选中后会写入「请求头」的 <code>User-Agent</code> 行。' +
      '<br><b>抓取时也会用这个 UA 加载页面</b>，这样抓回的 Cookie 才不会因 UA 不匹配而失效。' +
      '<br>IE 11 已过时，多数站点会直接提示「浏览器不受支持」，仅在老站上尝试。</div>';
    openDlg('User-Agent 模板', html, {});
    var box = document.getElementById('sfUaPick');
    if (!box) return;
    box.addEventListener('click', function(ev){
      var el = ev.target;
      while (el && el !== box && !(el.getAttribute && el.getAttribute('data-ua'))) el = el.parentNode;
      if (!el || el === box) return;
      applyUaTemplate(el.getAttribute('data-ua'));
      closeDlg(true);
    });
  }

  function bindFillUa(){
    var btn = document.getElementById('sfFillUa');
    if (btn && !btn.dataset.boundua){
      btn.dataset.boundua = '1';
      btn.addEventListener('click', openUaPicker);
    }
    syncUaLabel();
  }

  /* ===== 请求头抓取（b213）=====
     点「抓取」→ 原生弹出可见 WebView 打开源站 → 用户看到页面加载完（必要时自己过验证）
     → 点「完成」→ 原生把 Cookie / UA 回调到 window.__rmpHeaders。
     为什么必须可见：Cloudflare 挑战检测 document.visibilityState 与窗口尺寸，
     隐藏 WebView 会被判定为无头浏览器。
     为什么 Cookie 单独取：Chromium 会过滤掉 WebRequest 里的 Cookie 头。 */
  function grabHeaders(){
    if (!(window.AndroidApp && typeof window.AndroidApp.grabHeaders === 'function')){
      setStatus('当前环境不支持抓取（仅 App 内可用）', true);
      return;
    }
    /* 抓取哪个页：优先「基础地址」，退而求其次用「搜索地址」。
       搜索地址可能带 {keyword} 占位符，直接请求会失败，所以先兜底成首页。 */
    var base = (document.getElementById('sfBase') || {}).value || '';
    var search = (document.getElementById('sfSearch') || {}).value || '';
    var target = (base || '').trim();
    if (!target && search){
      target = search.trim()
        .replace(/\{[^}]*\}/g, '')      /* 去掉 {keyword} 之类占位符 */
        .replace(/[?&]$/, '');
    }
    if (!target){
      toastMsg('请先填「基础地址」或「搜索地址」');
      return;
    }
    if (!/^https?:\/\//i.test(target)){
      setStatus('地址需以 http:// 或 https:// 开头', true);
      return;
    }
    setStatus('正在打开抓取页面…');
    /* 把当前选定的 UA 一并传过去：WebView 用同一个 UA 加载页面，
       抓回来的 Cookie 才能与之后引擎请求时发送的 UA 对上。
       若表单里还没设置 UA，就传空串让原生用默认值（Chrome/122 Windows）。 */
    try { window.AndroidApp.grabHeaders(target, extractUa() || ''); }
    catch (e){ setStatus('抓取失败：' + e.message, true); }
  }

  /* 原生回调：把抓到的头写进「请求头」框。
     cookie / ua / referer 都可能为空（用户取消或站点确实没给），err 非空表示失败。 */
  window.__rmpHeaders = function(cookie, ua, referer, err){
    var ta = document.getElementById('sfHeaders');
    if (err){
      setStatus(String(err), true);
      return;
    }
    if (!ta) return;

    /* 保留用户手填的其他头（例如自定义 Accept），只覆盖 Cookie / UA / Referer 三类。
       这三类是抓取能可靠拿到的全部，也是防盗链与风控最常校验的。
       反复抓取不会把用户手工补的其它配置冲掉。 */
    var keep = [];
    var lines = (ta.value || '').split('\n');
    for (var i = 0; i < lines.length; i++){
      var ln = lines[i];
      if (!ln || !ln.trim()) continue;
      if (/^\s*(cookie|user-agent|referer)\s*:/i.test(ln)) continue;
      keep.push(ln.trim());
    }
    if (referer && String(referer).trim()){
      keep.push('Referer: ' + String(referer).trim());
    }
    if (cookie && String(cookie).trim()){
      keep.push('Cookie: ' + String(cookie).trim());
    }
    if (ua && String(ua).trim()){
      keep.push('User-Agent: ' + String(ua).trim());
    }
    ta.value = keep.join('\n');
    syncUaLabel();
    /* 触发 input，让 b209 的脏检查能感知到变化 */
    try { ta.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    var got = [];
    if (referer) got.push('Referer');
    if (cookie) got.push('Cookie');
    if (ua) got.push('User-Agent');
    setStatus('已抓取 ' + (got.length ? got.join(' / ') : '（无内容）') + '，记得点「保存」');
  };

  function bindGrabHeaders(){
    var btn = document.getElementById('sfGrabHeaders');
    if (btn && !btn.dataset.boundgrab){
      btn.dataset.boundgrab = '1';
      btn.addEventListener('click', grabHeaders);
    }
  }

  /* 封面地址类型：各区块「互不影响」（搜索/分类/详情各自生效，未选时跟随全局下拉）。
     渲染时由 sfCoverModeSel 直接带上当前值，这里只负责绑定。 */
  function bindCoverMode(){
    var els = document.querySelectorAll('.sf-cvmode');
    for (var i = 0; i < els.length; i++){
      var el = els[i];
      if (el.dataset.cvbind) continue;
      el.dataset.cvbind = '1';
    }
  }
  /* 表单里的封面地址类型：global=全局默认（默认 rel），其余为空表示「跟随全局」 */
  function coverModesFromForm(){
    var g = function(ctx){
      var el = document.querySelector('.sf-cvmode[data-cv="' + ctx + '"]');
      var v = el ? el.value : '';
      return (v === 'abs' || v === 'rel') ? v : '';
    };
    return { global: (g('global') || 'rel'), search: g('search'), cat: g('cat'), detail: g('detail') };
  }

  function srcFormHtml(){
    var s = smEditing ? findSource(smEditing) : null;
    var eng = normEngine(s ? s.engine : 'apple-cms');
    var isRule = isRuleEngine(eng);
    var kind = (eng === 'html-rule') ? 'html' : 'json';
    var cats = (s && s.cats) ? s.cats : {};
    var catStr = '';
    for (var cid in cats){
      if (!cats.hasOwnProperty(cid)) continue;
      catStr += (catStr ? ',' : '') + cid + '=' + cats[cid];
    }
    /* b207：原生的 <option> 列表已弃用（改用应用内浮层），这里不再拼 opt */
    var hide = ' style="display:none"';

    var h = '<div class="srctitle">' + (smEditing ? '编辑源' : '新增影视源') + '</div>';

    /* ---------------- 基本 ---------------- */
    h += sfSec('基本', '带 * 为必填') +
      '<div class="sf-field"><label>源名称 *</label>' +
        '<input id="sfName" placeholder="例如：某某影视" value="' + esc(s ? s.name : '') + '"></div>' +
      /* b207：源类型改用自定义下拉（原来用原生 <select>，弹的是系统白色列表，
         与整体深色 UI 完全不搭）。这里换成「伪装成输入框的按钮 + 应用内浮层」。
         仍然保留一个隐藏 <input id="sfEngine">：
         setFormEngine / curFormEngine / 表单提交都读 el.value，
         保留同一 id 与读写方式，就不必改动那三处既有逻辑。 */
      '<div class="sf-field"><label>源类型</label>' +
        '<input type="hidden" id="sfEngine" value="' + esc(eng) + '">' +
        '<button type="button" class="sf-selbtn" id="sfEngineBtn">' +
          '<span class="sf-selbtn-txt" id="sfEngineTxt">' + esc(engineLabel(eng)) + '</span>' +
          iconSvg('chevron') +
        '</button>' +
        '<div class="sf-hint"><strong>苹果CMS</strong>：影视站标准采集接口，填地址即用；' +
        '<strong>自定义 JSON</strong>：任意 JSON 接口，用字段映射对字段；' +
        '<strong>网页源 / 接口源</strong>：写 CSS 选择器 / JsonPath 规则，由内置解析引擎执行。</div></div>' +
      '<div class="sf-field"><label>分类映射（可选）</label>' +
        '<input id="sfCats" placeholder="国产动漫=3,欧美动漫=4" value="' + esc(catStr) + '">' +
        '<div class="sf-hint">格式 <code>栏目=源站分类ID</code>，逗号分隔。<b>等号右边必须是源站真正的分类标识</b>' +
        '（一般是数字，如 /list/<code>3</code>-1.html 里的 3），写成分类名会请求失败。<br>' +
        '① 沿用 App 内置栏目：<code>20=1,21=2,22=3,23=4</code>（栏目名显示 电影/剧集/动漫/综艺）<br>' +
        '② 自定义栏目名：<code>动漫电影=1,日本动漫=2,国产动漫=3,欧美动漫=4</code>（栏目名按你写的显示）</div>' +
        '<div class="sf-warn" id="sfCatsWarn" style="display:none"></div></div>';

    /* ---------------- 请求地址 ---------------- */
    h += sfSec('请求地址', '占位符 {keyword} {page} {category} {id}') +
      '<div class="sf-field"><label>搜索地址 *</label>' +
        '<input id="sfSearch" placeholder="https://www.xxx.com/search.php?wd={keyword}&page={page}" value="' +
        esc(s ? (s.searchUrl || '') : '') + '">' +
        '<div class="sf-hint">必须含 <code>{keyword}</code>；<code>{page}</code> 可选。</div></div>' +
      '<div class="sf-field"><label>分类列表地址（可选）</label>' +
        '<input id="sfList" placeholder="https://www.xxx.com/vodshow/20--------{page}---.html" value="' +
        esc(s ? (s.listUrl || '') : '') + '">' +
        '<div class="sf-hint">留空则该源只能搜索，不能按分类浏览。</div></div>' +
      '<div class="sf-field"><label>详情地址（可选）</label>' +
        '<input id="sfDetail" placeholder="https://www.xxx.com/voddetail/{id}.html" value="' +
        esc(s ? (s.detailUrl || '') : '') + '">' +
        '<div class="sf-hint">网页源一般需要；接口源可用 <code>{id}</code> 拼参数。</div></div>' +
      '<div class="sf-field"><div class="sf-label-row">' +
        '<label>请求头（可选，每行一条 Key: Value）</label>' +
        /* b213：一键抓取 —— 用可见 WebView 打开源站，把 Cookie / UA 取回来填进下面的框。
           对「只校验防盗链」的站点能省掉用户 F12 翻 DevTools 的功夫；
           对启用 Cloudflare 人机校验的站点，用户可在抓取页面里自己完成验证再点「完成」。 */
        '<button type="button" class="sf-grab-btn" id="sfGrabHeaders">抓取</button>' +
      '</div>' +
        '<textarea id="sfHeaders" placeholder="Referer: https://www.xxx.com/\nCookie: cf_clearance=xxxxx">' +
        esc(s ? (s.headers || '') : '') + '</textarea>' +
        /* b215：UA 选择器紧贴输入框下方 —— 它改的就是框里的 User-Agent 行，
           放在说明文字之后会被一大段提示语隔开，用户容易以为它是另一项配置。 */
        '<div class="sf-ua-row">' +
          '<button type="button" class="sf-selbtn sf-ua-sel" id="sfFillUa">' +
            '<span class="sf-selbtn-txt" id="sfUaTxt">未设置</span>' +
            iconSvg('chevron') +
          '</button>' +
          '<div class="sf-hint sf-ua-tip">选它会写入上方 <code>User-Agent</code> 行；' +
          '抓取时也用它加载页面，保证 Cookie 与 UA 匹配。</div>' +
        '</div>' +
        '<div class="sf-hint">多数站点有防盗链，未填 Referer 时自动用源域名兜底。<br>' +
        '<b>被 403 拦截时</b>可在这里补请求头，最常见的是 Cookie 和 User-Agent：' +
        '<br>① 电脑浏览器打开目标站，按 <code>F12</code> → Network → 刷新 → 点第一条请求 → ' +
        'Request Headers 里找 <code>Cookie:</code>，整行复制过来；' +
        '<br>② 再补一行 <code>User-Agent:</code>，值抄同一个浏览器（<b>必须与 Cookie 同源</b>，' +
        '否则 Cookie 无效）；' +
        '<br>③ 保存后点「测试」验证。' +
        '<br><b>注意</b>：Cookie 有效期很短（通常几小时到几天），且与 IP、浏览器绑定；' +
        '若目标站启用了 Cloudflare <b>JavaScript 人机校验</b>，补 Cookie 也无效，只能换源。</div>' +
        '</div>' +
      '<div class="sf-field"><label>基础地址（可选）</label>' +
        '<input id="sfBase" placeholder="https://www.xxx.com" value="' + esc(s ? (s.baseUrl || '') : '') + '">' +
        '<div class="sf-hint">源站根地址（<b>只填域名，不要带路径</b>）。' +
        '接口返回的封面、剧集等<b>相对地址</b>会按下面的「封面地址类型」设置补全成完整链接；留空则自动取搜索地址的域名。<br>' +
        '例：接口返回 <code>/upload/1.jpg</code>，此处填 <code>https://www.xxx.com</code>，' +
        '最终请求 <code>https://www.xxx.com/upload/1.jpg</code>。</div></div>' +
      '<div class="sf-field"><label>请求间隔（可选，毫秒）</label>' +
        '<input id="sfInterval" placeholder="例如：2500" inputmode="numeric" value="' + esc(s ? (s.minIntervalMs ? String(s.minIntervalMs) : '') : '') + '">' +
        '<div class="sf-hint">该源任意两次上游请求之间的<b>最小间隔</b>，留空 = 不限速。' +
        '有 Cloudflare 风控的站点（高频访问返回 403）建议填 <code>2500</code>；' +
        '苹果CMS 等采集接口无需填写。上限 60000。仅对<b>这一个源</b>生效，不同源互不影响。</div></div>' +
      coverModeField('global', s ? s.coverMode : '', '封面地址类型（全局默认）') +
        '<div class="sf-hint">决定封面地址是否与上面的「基础地址」拼接（<b>不再写死</b>）：' +
        '<b>相对路径</b>=接口返回 <code>upload/1.jpg</code>、<code>/upload/1.jpg</code> 这类地址时选它（默认，拼成完整链接）；' +
        '<b>完整地址</b>=原样使用、不做任何拼接（接口已给出完整链接，或拼接后反而打不开时选它）。<br>' +
        '这里是<b>全局默认</b>；规则源在「搜索列表」「分类列表」「详情」三处各有一个独立开关（可选「跟随全局设置」），' +
        '搜索/分类/详情可分别设置，互不影响。剧集/播放地址不受此项影响。</div>';

    /* ---------------- 苹果CMS 面板 ---------------- */
    h += '<div data-pane="apple-cms" class="sf-pane"' + (eng === 'apple-cms' ? '' : hide) + '>' +
      sfSec('苹果CMS 说明', '无需填规则') +
      '<div class="srctip">按苹果CMS v10 标准接口（<code>ac=detail</code>）解析，' +
      '内置 <code>$.list[*] / $.vod_name / $.vod_id / $.vod_play_url</code> 等规则，' +
      '只需填地址与 Referer 即可。</div></div>';

    /* ---------------- 字段映射面板 ---------------- */
    h += '<div data-pane="json-flex" class="sf-pane"' + (eng === 'json-flex' ? '' : hide) + '>' +
      sfSec('字段映射', '每行 key=路径') +
      '<div class="sf-field"><textarea id="sfMap" style="min-height:170px" ' +
        'placeholder="list=resp.videos\nid=vkey\nname=vtitle">' + esc(s ? (s.map || '') : '') + '</textarea>' +
        '<div class="sf-hint">路径支持 <code>a.b</code>、<code>a.b[0].c</code>；根级字段加前缀 <code>$.</code>。<br>' +
        '列表：<code>list</code> 数组 + <code>id name pic remarks</code>、<code>total limit pagecount</code>；<br>' +
        '详情：<code>lines eps epName epUrl</code> 或播放串 <code>playFrom/playUrl</code>；<br>' +
        '请求：<code>method=POST</code> 与 <code>body={"kw":"{keyword}","page":{page}}</code>。</div>' +
        '<div style="margin-top:8px"><button class="sf-tpl" data-act="fillmap">填入 JSON 示例</button></div></div></div>';

    /* ---------------- 规则面板 ---------------- */
    var ruleBox = "";
    ruleBox = sfSec('解析规则', kind === 'html' ? 'CSS 选择器' : 'JsonPath') +
        '<div class="sf-tipwrap">对照网页结构填写：列表规则定位「一张卡片」，' +
        '详情规则定位「标题 / 播放列表」；接口源填 JsonPath（如 <code>$.list[*]</code>）。' +
        '<button class="sf-tpl" data-act="fillrule">一键填充' +
        (kind === 'html' ? '网页源' : '苹果CMS 接口') + '模板</button></div>' +
        '<div class="sf-field"><label>页面编码</label><select id="sfCharset">' +
          '<option value="utf-8"' + (s && s.cs === 'gbk' ? '' : ' selected') + '>UTF-8（默认）</option>' +
          '<option value="gbk"' + (s && s.cs === 'gbk' ? ' selected' : '') + '>GBK / GB2312（老站常见）</option>' +
        '</select></div>' +
        (kind === 'html' ?
        '<div class="sf-field"><label>JS 套壳还原</label><select id="sfJsUnwrap">' +
          '<option value=""' + (s && s.jsUnwrap ? '' : ' selected') + '>关闭（默认）</option>' +
          '<option value="1"' + (s && s.jsUnwrap ? ' selected' : '') + '>开启</option>' +
        '</select><div class="sf-hint">若「测试源」显示响应正常、却<b>一条都解析不出来</b>，' +
        '请先确认该站是否把真实网页藏进了 <code>&lt;script&gt;</code> 字符串（浏览器源码里能看到 ' +
        '<code>document.write</code> + 转义过的 <code>&amp;lt;!DOCTYPE</code>）。' +
        '这类站需要<b>开启</b>本项，解析前会把真实 HTML 还原出来；普通站点保持关闭即可。' +
        '还原失败会自动回退，不会比关闭更差。</div></div>' : '') +
        sfListRuleBox('sfRs', s ? s.rs : null, kind, '搜索列表规则', '搜索结果页',
                      'search', s ? (s.cvSearch || '') : '') +
        sfListRuleBox('sfRc', s ? s.rc : null, kind, '分类列表规则', '可留空，自动复用搜索规则',
                      'cat', s ? (s.cvCat || '') : '') +
        sfDetailRuleBox(s ? s.rd : null, kind, s ? (s.cvDetail || '') : '');
    h += '<div data-pane="rule" class="sf-pane"' + (isRule ? '' : hide) + '>' + ruleBox + '</div>';

    h += '<div class="sfbtns"><button class="pri" data-act="save">保存</button>' +
      '<button data-act="cancel">取消</button></div>';
    return h;
  }

  /* ===== 表单「未保存」检测（b209）=====
     用户填了一堆字段直接点「取消」，原行为是静默丢弃，没有任何挽回机会。
     这里在进表单时给所有控件拍一份快照，退出时对比，有差异就弹确认框。
     为什么用容器级快照而不是逐字段枚举：
       表单字段分散在 sfCats/sfSearch/... 和十几条规则框里（sfRsList、sfRdName…），
       外加 coverMode 这类隐藏 input。逐字段维护一份清单，以后新增字段必然漏。
       直接遍历 srcBodyEl 下所有 input/textarea/select，天然覆盖新增字段。 */
  var formSnap = null;

  /* 采集当前表单所有控件的值，拼成一个可比较的字符串 */
  function snapSrcForm(){
    if (!srcBodyEl) return '';
    var els = srcBodyEl.querySelectorAll('input, textarea, select');
    var parts = [];
    for (var i = 0; i < els.length; i++){
      var el = els[i];
      if (!el || el.disabled) continue;
      /* checkbox/radio 记勾选态，其余记 value */
      var t = (el.type || '').toLowerCase();
      var v = (t === 'checkbox' || t === 'radio') ? (el.checked ? '1' : '0') : (el.value || '');
      parts.push((el.id || el.name || i) + '=' + v);
    }
    return parts.join('|');
  }

  /* 表单渲染完成后调用：把这时的状态作为「初始状态」 */
  function markFormClean(){ formSnap = snapSrcForm(); }

  /* 是否有未保存的修改 */
  function isFormDirty(){
    /* 用 == null 而不是 === null：formSnap 声明时是 undefined（未拍快照），
       若只判 === null，undefined 会漏过守卫，导致「表单未渲染也判定为脏」。
       当前调用点都被 smMode==='form' 短路保护，但那是隐式依赖，改这里更稳。 */
    if (formSnap == null) return false;
    return snapSrcForm() !== formSnap;
  }

  /* 统一拦截入口（b210）：点「取消」、物理返回键、切底栏 tab 都走这里。
     onLeave 是「确认放弃后」要做的事 —— 三条路径各自的收尾不同，所以用回调传入。
     返回 true 表示「已拦截（弹了确认框）」，调用方应中断后续流程。 */
  function confirmLeaveForm(onLeave){
    if (smMode !== 'form' || !isFormDirty()) return false;
    openDlg('放弃修改？', '<div class="ftag-hint">当前填写的源配置尚未保存，退出后这些内容会丢失。</div>', {
      buttons: [
        { t: '继续编辑', side: 'l' },
        { t: '放弃', pri: true, side: 'r', fn: function(){
            formSnap = null;
            if (typeof onLeave === 'function') onLeave();
          } }
      ]
    });
    return true;
  }

  /* ===== 源类型自定义下拉（b207）=====
     替代原生 <select>：系统弹层是白底圆角列表，在深色 UI 里非常突兀，
     且各机型样式不一。这里用应用内浮层，风格与「标签选择器」保持一致。
     隐藏 input#sfEngine 仍是唯一真值来源，所以读值逻辑无需改动。 */
  function openEnginePicker(){
    var cur = curFormEngine();
    var html = '<div class="sf-pick" id="sfEnginePick">';
    for (var i = 0; i < ENGINES.length; i++){
      var on = (ENGINES[i][0] === cur);
      html += '<button type="button" class="sf-pick-item' + (on ? ' on' : '') +
        '" data-eng="' + esc(ENGINES[i][0]) + '">' +
        '<span class="sf-pick-txt">' + esc(ENGINES[i][1]) + '</span>' +
        (on ? '<span class="sf-pick-ck">' + iconSvg('check') + '</span>' : '') +
        '</button>';
    }
    html += '</div>';
    /* b209：不再传 buttons —— 右上角已有 ✕，点选项本身就会关闭，
       底部再放一个「取消」是重复的，还把弹窗撑高了一截。 */
    openDlg('源类型', html, {});
    var box = document.getElementById('sfEnginePick');
    if (!box) return;
    box.addEventListener('click', function(ev){
      var el = ev.target;
      while (el && el !== box && !(el.getAttribute && el.getAttribute('data-eng'))) el = el.parentNode;
      if (!el || el === box) return;
      var v = el.getAttribute('data-eng');
      setFormEngine(v);                 /* 同步隐藏 input 与分区显隐 */
      syncEngineBtn();
      closeDlg(true);
    });
  }

  /* 把隐藏 input 的值同步到按钮文案上 */
  function syncEngineBtn(){
    var txt = document.getElementById('sfEngineTxt');
    if (txt) txt.textContent = engineLabel(curFormEngine());
  }

  /* 表单内分区显隐（切引擎不丢已填内容） */
  function setFormEngine(v){
    v = normEngine(v);
    var el = document.getElementById('sfEngine');
    if (el && el.value !== v) el.value = v;
    var panes = srcBodyEl.querySelectorAll('[data-pane]');
    for (var i = 0; i < panes.length; i++){
      var k = panes[i].getAttribute('data-pane');
      var show = (k === v) || (k === 'rule' && isRuleEngine(v));
      panes[i].style.display = show ? '' : 'none';
    }
    return v;
  }
  function curFormEngine(){
    var el = document.getElementById('sfEngine');
    return normEngine(el ? el.value : 'apple-cms');
  }
  function setv(id, v){ var el = document.getElementById(id); if (el) el.value = (v == null ? '' : v); }
  function fillFlexTmpl(){
    setFormEngine('json-flex');
    setv('sfSearch', FLEX_SAMPLE.searchUrl);
    setv('sfList', FLEX_SAMPLE.listUrl);
    setv('sfDetail', FLEX_SAMPLE.detailUrl);
    setv('sfHeaders', FLEX_SAMPLE.headers);
    setv('sfMap', FLEX_SAMPLE.map);
    setStatus('已填入 JSON 示例，把地址改成你的接口即可');
  }
  /* 一键填充：网页源模板 / 苹果CMS 接口模板（同时补齐地址与规则） */
  function fillRuleTmpl(){
    var eng = curFormEngine();
    if (!isRuleEngine(eng)) eng = 'json-rule';
    var kind = (eng === 'html-rule') ? 'html' : 'json';
    var t = RULE_TMPL[eng];
    setv('sfSearch', t.searchUrl);
    setv('sfList', t.listUrl);
    setv('sfDetail', t.detailUrl);
    if (t.headers) setv('sfHeaders', t.headers);
    setv('sfRsList', t.rs.list);   setv('sfRsName', t.rs.name);   setv('sfRsLink', t.rs.link);
    setv('sfRsCover', t.rs.cover); setv('sfRsDesc', t.rs.desc);   setv('sfRsNext', t.rs.next);
    /* b312：角标留空 —— 模板不预设，用户想用默认文案（分类名/影视）就不填 */
    setv('sfRsBadge', '');
    setv('sfRdName', t.rd.name);   setv('sfRdCover', t.rd.cover); setv('sfRdDesc', t.rd.desc);
    setv('sfRdTypeName', t.rd.typeName || ''); setv('sfRdYear', t.rd.year || '');
    setv('sfRdArea', t.rd.area || ''); setv('sfRdDirector', t.rd.director || '');
    setv('sfRdActor', t.rd.actors || '');
    setv('sfRdEpList', t.rd.episodeList); setv('sfRdEpName', t.rd.episodeName);
    setv('sfRdEpUrl', t.rd.episodeUrl);   setv('sfRdPlayUrl', t.rd.playUrl);
    setv('sfRdLineList', t.rd.lineList || ''); setv('sfRdLineName', t.rd.lineName || '');
    setv('sfRdLineEp', t.rd.lineEpisodes || '');
    setv('sfRdPlayExtract', t.rd.playExtract || ''); setv('sfRdPlayPage', t.rd.playPage || '');
    setStatus('已填充' + (kind === 'html' ? '网页源' : '苹果CMS 接口') + '模板，请把地址改成目标站实际值');
  }

  function srcIoHtml(){
    var isImp = (smMode === 'import');
    if (isImp){
      return '<div class="srctitle">导入源配置</div>' +
        '<div class="srctip">支持 apple-cms / json-flex / html-rule / json-rule 四类引擎，用 <b>engine</b> 或 <b>type</b> 声明；规则源请一并摄入 cs / rs / rc / rd。同 id 会覆盖更新，新源追加到本机。</div>' +
        '<div class="srctip"><b>方式一 · 导入文件</b>：选中导出的 .json / .txt 文件，自动读取并导入。</div>' +
        '<div class="sfbtns"><button class="pri" data-act="impfile">选择配置文件</button></div>' +
        '<div class="srctip"><b>方式二 · 粘贴源文本</b>：把源配置文本粘贴到下面，再点「确认导入」。</div>' +
        '<div class="sf-field"><textarea id="smText" style="min-height:170px" placeholder=\'粘贴形如 [{"name":"源名","engine":"apple-cms","searchUrl":"https://..."}] 的配置文本\'></textarea></div>' +
        '<div class="sfbtns"><button class="pri" data-act="doimp">确认导入</button>' +
        '<button data-act="cancel">返回</button></div>' +
        '<input type="file" id="smFile" accept=".json,.txt,application/json,text/plain" style="display:none">' +
        '<div class="sf-hint" id="smImpMsg"></div>';
    }
    /* 导出：smExportIds 非空 = 批量导出，只导出勾选的这几个源 */
    var exp = exportList(), onlySel = !!(smExportIds && smExportIds.length);
    return '<div class="srctitle">' + (onlySel ? ('导出所选的 ' + exp.length + ' 个源') : '导出源配置') + '</div>' +
      '<div class="srctip">' + (onlySel
        ? '本次导出勾选的 ' + exp.length + ' 个源。'
        : '本次导出本机全部自定义源' + (exp.length ? ('（' + exp.length + ' 个）') : '') + '。') +
        '保存为 .json 文件即可分享或备份；也可直接复制下方文本（长按全选复制）。</div>' +
      '<div class="sfbtns"><button class="pri" data-act="expfile">保存为 JSON 文件</button>' +
      '<button data-act="expcopy">复制文本</button>' +
      '<button data-act="cancel">返回</button></div>' +
      '<div class="sf-field"><textarea id="smText" style="min-height:200px">' +
        esc(JSON.stringify(exp, null, 2)) + '</textarea></div>' +
      '<div class="sf-hint" id="smImpMsg"></div>';
  }

  /* ---------- 导出：本次要导出的源列表（勾选优先，否则全部自定义源） ---------- */
  function exportList(){
    var all = loadCustomSources(), exp = all;
    if (smExportIds && smExportIds.length){
      exp = [];
      for (var i = 0; i < all.length; i++) if (smExportIds.indexOf(all[i].id) >= 0) exp.push(all[i]);
    }
    return exp;
  }
  /* 导出文本：以文本框当前内容为准（允许用户改完再存），空则重新序列化 */
  function exportText(){
    var ta = document.getElementById('smText');
    var v = ta ? (ta.value || '').trim() : '';
    if (v) return ta.value;
    return JSON.stringify(exportList(), null, 2);
  }
  /* 文件名：raymaxplayer-sources-20261019-1530.json */
  function srcJsonFileName(){
    var d = new Date(), p = function(n){ return (n < 10 ? '0' : '') + n; };
    return 'raymaxplayer-sources-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes()) + '.json';
  }
  function smMsg(text){
    var m = document.getElementById('smImpMsg');
    if (m) m.textContent = text;
  }
  /* 导出为文件：优先原生 SAF（App 内），浏览器环境回退 Blob 下载 */
  function saveSrcFile(){
    var text = exportText(), name = srcJsonFileName();
    if (!text || text === '[]'){ smMsg('✗ 没有可导出的源（内置源不支持导出）'); return; }
    var bridge = (window.AndroidApp && typeof window.AndroidApp.saveTextFile === 'function') ? window.AndroidApp : null;
    if (bridge){
      try {
        bridge.saveTextFile(name, text);
        smMsg('正在打开保存位置选择…');
        return;
      } catch (e){ /* 落到浏览器兜底 */ }
    }
    try {
      var blob = new Blob([text], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(function(){ try { URL.revokeObjectURL(url); } catch (e2) {} }, 4000);
      smMsg('✓ 已下载 ' + name);
    } catch (e3){
      smMsg('✗ 当前环境不支持保存文件，请用「复制文本」');
    }
  }
  /* 复制导出文本：优先 clipboard API，回退选中 textarea + execCommand */
  function copySrcText(){
    var ta = document.getElementById('smText');
    var text = exportText();
    if (!text){ smMsg('✗ 没有可复制的源'); return; }
    var done = function(){ smMsg('✓ 已复制到剪贴板'); };
    var fallback = function(){
      try {
        if (!ta) throw new Error('no textarea');
        ta.focus(); ta.select();
        var ok = document.execCommand && document.execCommand('copy');
        if (ok) done(); else smMsg('✗ 复制失败，请长按文本框全选复制');
      } catch (e){ smMsg('✗ 复制失败，请长按文本框全选复制'); }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(done, fallback);
        return;
      }
    } catch (e){ }
    fallback();
  }
  /* 导入文件：优先原生选择器（App 内），浏览器环境回退 <input type=file> */
  function pickSrcFile(){
    var bridge = (window.AndroidApp && typeof window.AndroidApp.pickTextFile === 'function') ? window.AndroidApp : null;
    if (bridge){
      try { bridge.pickTextFile(); smMsg('请选择配置文件…'); return; }
      catch (e){ /* 落到 input 兜底 */ }
    }
    var inp = document.getElementById('smFile');
    if (inp){ inp.value = ''; inp.click(); }
    else smMsg('✗ 当前环境不支持选择文件');
  }
  /* 原生读文件回调（App 内）：读到的文本直接填入并导入。
     同一个原生 CHOOSE/SAVE 回调被「源配置导入导出」和「备份导入导出」共用，
     靠 fileDlgMode 区分去向 —— 否则备份导入的文本会被当成源配置解析。 */
  var fileDlgMode = 'src';   /* src | backup */
  window.__rmpFileText = function(text, err){
    if (fileDlgMode === 'backup'){
      fileDlgMode = 'src';
      doImportBackup(text, err);
      return;
    }
    if (!text){
      smMsg('✗ ' + (err || '未读取到内容'));
      setStatus('导入已取消或读取失败', true);
      return;
    }
    if (String(text).length > 8 * 1024 * 1024){ smMsg('✗ 文件过大（>8MB）'); return; }
    var ta = document.getElementById('smText');
    if (ta) ta.value = text;
    doImportSources();
  };
  /* 原生保存结果回调（App 内） */
  window.__rmpSaveResult = function(ok, info){
    var detail = info || (ok ? 'JSON 文件' : '保存失败');
    var msg = ok ? ('✓ 备份已保存「' + detail + '」') : ('✗ ' + detail);
    if (fileDlgMode === 'backup'){
      fileDlgMode = 'src';
      /* b332：导出结果必须「看得见」。以前这里只调 setStatus，而：
         · 成功（isErr=false）在非首页会被直接丢弃 —— 备份页在「我的」里，curTab='mine'；
         · 失败（isErr=true）文案不属校验类（ELOG_HINT_RE）时只写错误日志，同样不显示。
         结果就是导出完什么提示都没有，成没成功都靠猜。
         改用 toast（原生提示，与当前标签页无关）；状态栏那条保留给首页场景。 */
      try { toastMsg(msg); } catch (e) {}
      setStatus(msg, !ok);
      return;
    }
    if (ok) smMsg('✓ 已保存「' + detail + '」');
    else smMsg('✗ ' + detail);
    /* 源配置导出的提示写在导出页的 #smImpMsg 里（页内可见）；
       万一那时页面已经切走、元素不在 DOM，补一条 toast，避免又一次「没有任何反馈」。 */
    if (!document.getElementById('smImpMsg')){
      try { toastMsg(ok ? ('✓ 已保存「' + detail + '」') : ('✗ ' + detail)); } catch (e) {}
    }
  };

  /* ===================== 备份与恢复 =====================
     导出：把全部本地数据（历史/收藏/源/直播/外观/播放器设置/跳转记录）打包成
           一个 JSON 文件，经 SAF 由用户自选保存位置。不含下载的视频、下载元数据、
           错误日志，以及开屏页/后台保活/调试模式三个开关。
     导入：读回同一格式文件，覆盖写入 localStorage，然后重启 App 完成配置加载。

     为什么排除那三个开关：它们是设备相关的运行偏好，跟着备份走会让换机后
     出现「开屏没了」「莫名其妙在后台跑服务」这类困惑，故一律不保存。

     为什么排除下载相关：视频本体不导出，只导出进度/索引会造成
     「有进度没文件」的脏状态，导入后下载中心会显示异常。

     存储格式要点：localStorage 的值原样保存为字符串，导入时原样写回，
     不做 parse→stringify 往返 —— 否则非 JSON 的值会被改写甚至破坏。 */

  var BACKUP_APP = 'RayMaxPlayer';
  var BACKUP_FORMAT = 'rmp-backup';
  var BACKUP_VERSION = 1;

  /* 需要备份的固定键（逐项列明，不用「全量 localStorage」——
     全量会把 userProfile 缓存、运行时标记等无关项一并带走，且新增键时容易漏配） */
  var BACKUP_KEYS = [
    'sp_history_v1',        /* 历史播放 */
    'sp_fav_v1',            /* 我的收藏 */
    /* b335：收藏页的标签注册表。之前漏了 —— 账号页的「云备份」清单里
       一直列着它，但真正的备份（本文件这套 BACKUP_KEYS）没收，换机后
       自己新建的标签会凭空消失（收藏条目还在，标签没了）。 */
    'sp_fav_tags_v1',       /* 收藏页标签 */
    'sp_profile_v1',        /* 个人资料 */
    'sp_sources_v1',        /* 自定义源 */
    'sp_cur_src_v1',        /* 当前源 */
    'sp_active_src_v1',     /* 激活源 */
    'sp_builtin_off_v1',    /* 内置源开关 */
    'sp_cat_src_v1',        /* 分类源 */
    'sp_live_v1',           /* 直链播放条目（手录 URL，非订阅） */
    'sp_live_sub_v1',       /* 订阅（导出时瘦身为 id/name/url，见 backupSlimSubs） */
    'sp_live_hist_v1',      /* 直播历史 */
    'rmp_theme_mode_v1',    /* 主题模式 */
    'rmp_theme_color_v1',   /* 主题色 */
    'rmp_font_family_v1',   /* 字体 */
    'rmp_font_weight_v1',   /* 字重 */
    'rmp_fs_user_v1',       /* 字号 */
    'rmp_disclaimer_v52',   /* 协议已读标记 */
    'pl_gestures',          /* 手势 */
    'pl_gest_open_v2',      /* 手势区展开态 */
    'pl_auto_next',         /* 自动连播 */
    'pl_clock_pos',         /* 时钟位置 */
    'pl_scale_v1',          /* 画面比例 */
    'sp_keepalive_hint_v1', /* 保活提示已读 */
    'upd_auto_last',        /* 自动检查更新时间 */
    'pl_jump_migrated_v2'   /* 跳转记录迁移标记 */
  ];
  /* 动态前缀键：每部剧一条，数量随使用增长，必须按前缀扫描。
     b290：补上 pl_jump_v3: —— 跳转管理在 b（15-player-b.js:432）已迁到 v3 格式
     （键为「作品名|源名」），但这里一直只认 v2，导致
       · 新版写的跳转记录从未被备份；
       · 备份出来的 v2 条目在新版里也读不到（格式不同）。
     表现为「跳转管理明明有数据，备份里却没有；恢复后也不生效」。
     两个前缀都保留：v2 是老用户的存量数据，导入老备份时仍要能识别。 */
  var BACKUP_PREFIXES = [
    'pl_jump_v3:',          /* 跳转记录（当前格式） */
    'pl_jump_v2:',          /* 跳转记录（旧格式，兼容老备份） */
    'pl_skip_v1:'           /* 跳过记录 */
  ];
  /* 明确排除（有固定键被误加进 BACKUP_KEYS 时，这里兜底剔除） */
  var BACKUP_EXCLUDE = [
    'peak_splash_enabled_v1',  /* 开屏页开关：不保存 */
    'peak_keep_alive_v2',      /* 后台保活：不保存 */
    'sp_debug_v1',             /* 调试模式：不保存 */
    'dl_prog_v1', 'dl_last_v1',            /* 下载元数据：排除 */
    'pl_error_log_v1', 'pl_elog_sw_v1', 'pl_elog_ui_v1',  /* 日志：排除 */
    'pl_cat_cache_v1', 'pl_jump_list_v1', 'pl_jump_list_v2', /* 缓存/旧格式 */
    'live_chk_result_v1',      /* 直播检测结果 */
    'sp_live_ch_v1'            /* 订阅频道缓存：一个源几千条，可随时重拉，不备份 */
  ];

  /** 备份文件名：raymaxplayer-backup-YYYYMMDD-HHmm.rmpbk（b333：加密包后缀） */
  function backupFileName(){
    var d = new Date(), p = function(n){ return (n < 10 ? '0' : '') + n; };
    return 'raymaxplayer-backup-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) +
      '-' + p(d.getHours()) + p(d.getMinutes()) + '.rmpbk';
  }

  /** 是否是排除项（固定键或前缀） */
  function backupExcluded(k){
    for (var i = 0; i < BACKUP_EXCLUDE.length; i++){
      if (BACKUP_EXCLUDE[i] === k) return true;
    }
    return false;
  }

  /** 收集所有待备份的 localStorage 项，返回 {key: 原始字符串} */
  function backupCollectLS(){
    var out = {}, i, k, v;
    for (i = 0; i < BACKUP_KEYS.length; i++){
      k = BACKUP_KEYS[i];
      if (backupExcluded(k)) continue;
      try {
        v = localStorage.getItem(k);
        if (v !== null) out[k] = v;
      } catch (e) {}
    }
    /* 前缀键：遍历 localStorage 全部键名，匹配前缀即收 */
    try {
      var pfx = null;
      for (i = 0; i < localStorage.length; i++){
        k = localStorage.key(i);
        if (!k) continue;
        for (var j = 0; j < BACKUP_PREFIXES.length; j++){
          pfx = BACKUP_PREFIXES[j];
          if (k.indexOf(pfx) === 0 && !backupExcluded(k)){
            v = localStorage.getItem(k);
            if (v !== null) out[k] = v;
            break;
          }
        }
      }
    } catch (e) {}
    return out;
  }

  /* 订阅瘦身（b176）：备份里只留可重建的订阅配置，不带频道列表。
       · sp_live_ch_v1（频道缓存）整项不导出：一个源几千条频道，光它就足以
         把备份从几 KB 撑到几 MB；而它随时能重拉，属于缓存不属于数据。
       · 订阅对象只保留 id/name/url。total/groups/lastFetch 都是抓取结果，
         恢复后按需重拉即可。id 是内部主键——直播历史按它分桶存储
         （sp_live_hist_v1 的顶层键就是订阅 id），去掉后备份里的历史会全部
         变成孤儿记录，所以即便界面上看不见也必须保留。
       · 直链（sp_live_v1）本就只有 id/name/url/addedAt，无需瘦身，原样带走。 */
  function backupSlimSubs(data){
    if (!data) return data;
    if (typeof data.sp_live_sub_v1 === 'string'){
      var arr = null;
      try { arr = JSON.parse(data.sp_live_sub_v1); } catch (e) { arr = null; }
      if (!arr || arr.length === undefined){
        delete data.sp_live_sub_v1;
      } else {
        var out = [];
        for (var i = 0; i < arr.length; i++){
          var it = arr[i];
          if (!it || typeof it !== 'object' || !it.url) continue;
          out.push({
            id: it.id || ('s_' + i),
            name: String(it.name || ''),
            url: String(it.url)
          });
        }
        data.sp_live_sub_v1 = JSON.stringify(out);
      }
    }
    /* 不论订阅是否成功瘦身，频道缓存都不进备份 */
    if (data.sp_live_ch_v1 !== undefined) delete data.sp_live_ch_v1;
    return data;
  }

  /* ===================== 凭据类请求头剥离（b333）=====================
     备份文件会落到用户自己的云盘（WebDAV）或随手转发出去，属于「离开本机」的数据。
     源配置里的请求头原文（sp_sources_v1[].headers）常带 Cookie: cf_clearance=… 或
     Authorization: Bearer …，这类值必须留在本机。

     为什么剥掉 cookie 几乎没有功能损失：sp_sources_v1 里的 cookie 基本都是
     Cloudflare 的 cf_clearance —— 它跟「IP + UA」绑定还有有效期，换台手机
     恢复后本来就是废的，那边重新点一次「一键抓取」即可（源编辑页有该按钮）。

     为什么用正则按名字匹配而不是白名单：请求头是用户手写的任意 `Key: Value`，
     白名单会悄悄删掉用户自己加的功能性头（如某些站的 X-Requested-With）。
     这里按「名字像凭据」来剥，误伤面更小。 */
  var BACKUP_SECRET_HDR_RE = /(^|[-_])(cookie|cookies|set[-_]?cookie|authorization|proxy[-_]auth\w*|token|auth|session|sid|api[-_]?key|apikey|secret|passw\w*|credential|signature|sign)([-_]|$)/i;

  /** 过滤一段「每行一条 Key: Value」的请求头文本，丢掉凭据类行。 */
  function stripSecretHeaders(text){
    var lines = String(text == null ? '' : text).split(/\r?\n/);
    var out = [];
    for (var i = 0; i < lines.length; i++){
      var ln = lines[i];
      if (!ln || !ln.trim()) continue;
      var c = ln.indexOf(':');
      var name = c > 0 ? ln.slice(0, c).trim() : '';
      if (name && BACKUP_SECRET_HDR_RE.test(name)) continue;   /* 丢 */
      out.push(ln);
    }
    return out.join('\n');
  }

  /** 把备份里的凭据类请求头剥掉（就地改 data，返回 data）。 */
  function backupStripSecrets(data){
    if (!data) return data;
    var raw = data.sp_sources_v1;
    if (typeof raw !== 'string' || !raw) return data;
    try {
      var arr = JSON.parse(raw);
      if (!arr || arr.length === undefined) return data;
      var changed = false;
      for (var i = 0; i < arr.length; i++){
        var it = arr[i];
        if (!it || typeof it !== 'object') continue;
        /* 源对象里这个字段在存储里叫 headers；老备份/线格式里也可能是 h */
        var f = (typeof it.headers === 'string') ? 'headers'
              : ((typeof it.h === 'string') ? 'h' : '');
        if (!f) continue;
        var kept = stripSecretHeaders(it[f]);
        if (kept !== it[f]){ it[f] = kept; changed = true; }
      }
      if (changed) data.sp_sources_v1 = JSON.stringify(arr);
    } catch (e) { /* 解析失败就原样带走，不因为剥离逻辑把整个导出搞挂 */ }
    return data;
  }

  /**
   * 组装完整备份 payload（导出 / WebDAV 上传共用）。
   * 返回 null 表示没有任何可导出的数据。
   */
  function buildBackupPayload(){
    var data = backupStripSecrets(backupSlimSubs(backupCollectLS()));
    var n = 0;
    for (var k in data) { if (Object.prototype.hasOwnProperty.call(data, k)) n++; }
    if (!n) return null;
    var st = backupStats();
    return {
      app: BACKUP_APP,
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      appVersion: (typeof APP_VER === 'string' ? APP_VER : ''),
      appBuild: (typeof APP_BUILD === 'string' ? APP_BUILD : ''),
      counts: {
        localStorage: n,
        history: st.hist,
        fav: st.fav,
        sources: st.src,
        liveSubs: st.sub,     /* 直播订阅（m3u 播放列表源） */
        liveLinks: st.live    /* 直链播放条目 */
      },
      data: { localStorage: data }
    };
  }

  /* ===================== 恢复忽略列表（b333）=====================
     「恢复时忽略一些内容不恢复」：换手机时两台设备的配置不同，某些类目不该被
     备份里的旧值覆盖（最常见的是播放源、外观）。

     ⚠ 忽略必须同时作用于「删旧键」和「写新键」两步。applyBackup 是先清掉本地
     同范围的键再逐键写回；如果只在写那步判忽略，被忽略的类目反而会被清空 ——
     这正是最容易写错的地方。 */
  var BACKUP_IGNORE_KEY = 'rmp_backup_ignore_v1';

  var BACKUP_GROUPS = [
    { id: 'history', label: '历史播放',    keys: ['sp_history_v1'] },
    { id: 'fav',     label: '我的收藏',    keys: ['sp_fav_v1', 'sp_fav_tags_v1'] },
    { id: 'profile', label: '个人资料',    keys: ['sp_profile_v1'] },
    { id: 'sources', label: '播放源',      keys: ['sp_sources_v1', 'sp_cur_src_v1', 'sp_active_src_v1',
                                                  'sp_builtin_off_v1', 'sp_cat_src_v1'] },
    { id: 'live',    label: '直播 / 直链', keys: ['sp_live_v1', 'sp_live_sub_v1', 'sp_live_hist_v1'] },
    { id: 'jump',    label: '跳转管理',    keys: [],
      prefixes: ['pl_jump_v3:', 'pl_jump_v2:', 'pl_skip_v1:'] },
    { id: 'theme',   label: '外观（主题/字体）', keys: ['rmp_theme_mode_v1', 'rmp_theme_color_v1',
                                                  'rmp_font_family_v1', 'rmp_font_weight_v1', 'rmp_fs_user_v1'] },
    { id: 'player',  label: '播放器设置',  keys: ['pl_gestures', 'pl_gest_open_v2', 'pl_auto_next',
                                                  'pl_clock_pos', 'pl_scale_v1'] },
    { id: 'misc',    label: '其它标记',    keys: ['rmp_disclaimer_v52', 'sp_keepalive_hint_v1',
                                                  'upd_auto_last', 'pl_jump_migrated_v2'] }
  ];

  /** 一个键属于哪个分组（找不到返回 ''）。前缀类按前缀匹配。 */
  function backupGroupOfKey(k){
    if (!k) return '';
    for (var i = 0; i < BACKUP_GROUPS.length; i++){
      var g = BACKUP_GROUPS[i];
      for (var j = 0; j < (g.keys || []).length; j++){ if (g.keys[j] === k) return g.id; }
      for (var q = 0; q < (g.prefixes || []).length; q++){
        if (k.indexOf(g.prefixes[q]) === 0) return g.id;
      }
    }
    return '';
  }

  /** 读忽略集合：返回 { groupId: true }。 */
  function backupIgnoreSet(){
    var out = {};
    try {
      var arr = JSON.parse(localStorage.getItem(BACKUP_IGNORE_KEY) || '[]');
      if (arr && arr.length !== undefined){
        for (var i = 0; i < arr.length; i++) if (arr[i]) out[String(arr[i])] = true;
      }
    } catch (e) {}
    return out;
  }

  function saveBackupIgnoreSet(set){
    var arr = [];
    for (var k in set){ if (Object.prototype.hasOwnProperty.call(set, k) && set[k]) arr.push(k); }
    try { localStorage.setItem(BACKUP_IGNORE_KEY, JSON.stringify(arr)); } catch (e) {}
  }

  /** 这个键在本次恢复中是否该跳过。 */
  function backupKeyIgnored(k, set){
    var g = backupGroupOfKey(k);
    return !!(g && set && set[g]);
  }

  /** 统计各类数据量，用于二级页展示 */
  function backupStats(){
    var hist = [], fav = [], src = [], live = [], sub = [];
    try { hist = lsGet(HISTORY_KEY, []) || []; } catch (e) {}
    try { fav  = lsGet(FAV_KEY, []) || []; } catch (e) {}
    try { src  = lsGet(SRC_LIST_KEY, []) || []; } catch (e) {}
    /* 直链条目 */
    try { live = lsGet(LIVE_LIST_KEY, []) || []; } catch (e) {}
    /* 直播订阅源：存在 LIVE_SUB_KEY，不是 LIVE_LIST_KEY。
       旧版这里错读 LIVE_LIST_KEY 却标成「订阅」，配了订阅也恒显示 0 个。 */
    try { sub  = loadLiveSubs() || []; } catch (e) { sub = []; }
    /* b291：跳转管理也要计入统计。
       它是 pl_jump_v3:<作品名>|<源名> 的动态前缀键（见 15-player-b.js:432），
       不是数组，得遍历统计 —— 每个键代表「一部作品 + 一个源」的一组跳转点。
       之前统计行只列了历史/收藏/源/订阅/直链，用户看不出跳转记录到底有没有被备份，
       误以为「跳转管理没进备份」。 */
    var jumpN = 0;
    try {
      for (var _i = 0; _i < localStorage.length; _i++){
        var _k = localStorage.key(_i);
        if (_k && _k.indexOf('pl_jump_v3:') === 0) jumpN++;
      }
    } catch (e) {}
    return {
      hist: Array.isArray(hist) ? hist.length : 0,
      fav: Array.isArray(fav) ? fav.length : 0,
      src: Array.isArray(src) ? src.length : 0,
      live: Array.isArray(live) ? live.length : 0,
      sub: Array.isArray(sub) ? sub.length : 0,
      jump: jumpN
    };
  }

  /* ===================== 备份密码（b333）=====================
     导出时设置、恢复时输入。刻意不做「记住密码」：
       · Android Keystore 的密钥是设备绑定的，存下来也只在这台机上有效，
         换台手机照样要重输；
       · 多存一份就等于多一个泄露面（而备份里历史/收藏/订阅 URL 都在里面）。
     密码短于 6 位一律拒绝：PBKDF2 也救不回一个 3 位密码。 */
  var BACKUP_PWD_MIN = 6;

  /** 弹一个密码框。needConfirm=true 时要求输两次（导出）；errText 作为首行红字提示（恢复重试）。 */
  function askBackupPassword(title, tip, needConfirm, onOk, errText){
    var h = '<div class="srctip">' + tip + '</div>' +
      '<div class="sf-field"><input id="bkPwd1" type="password" autocomplete="off" ' +
        'placeholder="备份密码（至少 ' + BACKUP_PWD_MIN + ' 位）"></div>' +
      (needConfirm
        ? '<div class="sf-field"><input id="bkPwd2" type="password" autocomplete="off" placeholder="再输一次"></div>'
        : '') +
      /* 错误行不再套 .srctip —— srctip 自带底色+边框+padding，
         没内容时就是一个空白圆角框，看着像「第三个输入框」，用户会去点它（点不动）。
         现在是个无框的纯文字行，空的时候直接 display:none。 */
      '<div id="bkPwdErr" style="color:#e05a5a;font-size:calc(11.5px * var(--fs-scale,1) * var(--fs-user,1));' +
        'line-height:1.7;min-height:0' + (errText ? '' : ';display:none') + '">' +
        esc(errText || '') + '</div>';
    openDlg(title, h, { buttons: [
      { t: '取消', side: 'l', fn: function(){ closeDlg(); } },
      { t: '确定', pri: true, side: 'r', fn: function(){
          var e1 = document.getElementById('bkPwd1'), e2 = document.getElementById('bkPwd2');
          var p1 = e1 ? String(e1.value || '') : '';
          var p2 = e2 ? String(e2.value || '') : '';
          var errEl = document.getElementById('bkPwdErr');
          var showErr = function(msg){
            if (!errEl) return;
            errEl.textContent = msg;
            errEl.style.display = '';
          };
          if (p1.length < BACKUP_PWD_MIN){
            showErr('密码至少 ' + BACKUP_PWD_MIN + ' 位');
            return;
          }
          if (needConfirm && p1 !== p2){
            showErr('两次输入的密码不一致');
            return;
          }
          closeDlg();
          onOk(p1);
      } }
    ] });
    /* 自动聚焦到第一个框，省一次点击 */
    setTimeout(function(){
      var e1 = document.getElementById('bkPwd1');
      if (e1 && e1.focus) { try { e1.focus(); } catch (e) {} }
    }, 60);
  }

  /** 导出：组装 payload → 密码 → 原生打包成 RMPBK1 → SAF 保存 */
  function doExportBackup(){
    var payload = buildBackupPayload();
    if (!payload){ setStatus('没有可导出的数据', true); toastMsg('没有可导出的数据'); return; }
    var text;
    try { text = JSON.stringify(payload); } catch (e) {
      setStatus('✗ 数据序列化失败', true); toastMsg('✗ 数据序列化失败'); return;
    }
    var bridge = (window.AndroidApp && typeof window.AndroidApp.packBackup === 'function')
      ? window.AndroidApp : null;
    if (!bridge || typeof bridge.saveBytesFile !== 'function'){
      /* 浏览器兜底已移除：RMPBK1 需要原生 deflate + AES-GCM，且明文导出
         会让历史/收藏明文落地 —— 宁可明确拒绝，也不悄悄降级成不加密的导出。 */
      toastMsg('✗ 当前环境不支持加密备份导出');
      return;
    }
    askBackupPassword('导出加密备份',
      '备份会被加密（AES-256-GCM，密钥由这个密码派生）。<br>' +
      '<b>密码忘记后无法恢复</b>；密码不会保存在本机，请自行记好。',
      true,
      function(pwd){
        var b64;
        try { b64 = bridge.packBackup(text, pwd); }
        catch (e) { toastMsg('✗ 打包失败：' + (e && e.message ? e.message : e)); return; }
        if (!b64 || String(b64).indexOf('!ERR:') === 0){
          toastMsg('✗ ' + String(b64 || '').replace(/^!ERR:/, '') || '打包失败');
          return;
        }
        try {
          fileDlgMode = 'backup';
          bridge.saveBytesFile(backupFileName(), b64);
          toastMsg('正在打开保存位置选择…');
        } catch (e2){
          fileDlgMode = 'src';
          toastMsg('✗ 无法打开保存对话框：' + (e2 && e2.message ? e2.message : e2));
        }
      });
  }

  /** 选择备份文件：走原生 SAF，结果由 __rmpBackupFile(kind, payload, err) 接 */
  function pickBackupFile(){
    var bridge = (window.AndroidApp && typeof window.AndroidApp.pickBackupFile === 'function')
      ? window.AndroidApp : null;
    if (!bridge){
      toastMsg('✗ 当前环境不支持选择文件');
      return;
    }
    try {
      bridge.pickBackupFile();
      toastMsg('请选择备份文件…');
    } catch (e){
      toastMsg('✗ 无法打开文件选择器');
    }
  }

  /**
   * 原生读回备份文件的回调（b333）。
   *
   * kind='rmpbk' → payload 是 base64 的加密包（要密码才能解）；
   * kind='json'  → payload 是旧版明文备份文本，直接走老的导入路径；
   * kind=''      → 取消或读取失败，err 是原因。
   */
  window.__rmpBackupFile = function(kind, payload, err){
    if (kind === 'json'){
      fileDlgMode = 'src';
      doImportBackup(payload, null);
      return;
    }
    if (kind !== 'rmpbk'){
      toastMsg('✗ ' + (err || '未读取到内容'));
      return;
    }
    /* 解密 + 恢复走公共函数：密码错了会再弹一次密码框，不用重选文件 */
    unlockArchiveAndImport(payload, '');
  };

  /**
   * 导入：校验 → 二次确认 → 覆盖写入 → 强制重启提示。
   * 失败一律给出具体原因，不静默返回。
   */
  function doImportBackup(text, err){
    if (!text){
      setStatus('✗ ' + (err || '未读取到内容'), true);
      return;
    }
    if (String(text).length > 8 * 1024 * 1024){
      setStatus('✗ 文件过大（>8MB）', true);
      return;
    }
    var obj;
    try { obj = JSON.parse(text); } catch (e){
      setStatus('✗ 不是有效的 JSON 文件', true);
      return;
    }
    if (!obj || obj.app !== BACKUP_APP || obj.format !== BACKUP_FORMAT){
      setStatus('✗ 不是 RayMaxPlayer 的备份文件', true);
      return;
    }
    var ver = obj.version || 0;
    if (ver > BACKUP_VERSION){
      setStatus('✗ 备份来自更新版本，当前版本无法读取', true);
      return;
    }
    var ls = obj.data && obj.data.localStorage;
    if (!ls || typeof ls !== 'object'){
      setStatus('✗ 备份内容为空或格式错误', true);
      return;
    }
    var cnt = 0;
    for (var k in ls){ if (Object.prototype.hasOwnProperty.call(ls, k)) cnt++; }
    if (!cnt){ setStatus('✗ 备份里没有数据', true); return; }

    var when = '';
    try {
      if (obj.exportedAt){
        var d = new Date(obj.exportedAt);
        if (!isNaN(d.getTime())){
          var p = function(n){ return (n < 10 ? '0' : '') + n; };
          when = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
            ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
        }
      }
    } catch (e) {}

    var _ign = backupIgnoreSet(), _ignLabels = [];
    for (var _gi = 0; _gi < BACKUP_GROUPS.length; _gi++){
      if (_ign[BACKUP_GROUPS[_gi].id]) _ignLabels.push(BACKUP_GROUPS[_gi].label);
    }
    openDlg('导入备份',
      '<div class="srctip">将导入 <b>' + cnt + '</b> 项数据' +
        (when ? '（导出于 ' + esc(when) + '）' : '') + '。<br><br>' +
        (_ignLabels.length
          ? '<div style="margin-bottom:8px">按「恢复忽略列表」，以下类目会<b>跳过</b>（本机原样保留）：' +
            esc(_ignLabels.join('、')) + '</div>'
          : '') +
        '<span style="color:#e05a5a">这会覆盖当前全部数据（历史、收藏、源、设置等），操作不可撤销。</span>' +
        '<br><br>确定继续吗？</div>',
      { buttons: [
          { t: '取消', side: 'l', fn: function(){} },
          { t: '确定导入', pri: true, side: 'r', fn: function(){ applyBackup(ls); } }
      ] });
  }

  /** 真正写入：先清同范围旧键，再逐键写回（值原样不解析） */
  function applyBackup(ls){
    var okN = 0, failN = 0, skipN = 0, k;
    /* b333：恢复忽略列表。忽略必须同时作用在「删」和「写」两步 ——
       只在写那步判忽略，被忽略的类目会先被删掉且不再写回，等于清空。 */
    var ign = backupIgnoreSet();
    /* 先移除当前同范围的键，避免「备份里没有、本机残留」造成混合状态 */
    try {
      var old = backupCollectLS();
      for (k in old){
        if (!Object.prototype.hasOwnProperty.call(old, k)) continue;
        if (backupKeyIgnored(k, ign)) continue;      /* 被忽略：连删都不删 */
        try { localStorage.removeItem(k); } catch (e) {}
      }
    } catch (e) {}
    for (k in ls){
      if (!Object.prototype.hasOwnProperty.call(ls, k)) continue;
      if (backupExcluded(k)) continue;
      if (backupKeyIgnored(k, ign)){ skipN++; continue; }
      try {
        localStorage.setItem(k, String(ls[k]));
        okN++;
      } catch (e){
        failN++;
      }
    }
    if (okN === 0){
      setStatus('✗ 导入失败，数据未能写入', true);
      toastMsg('✗ 导入失败，数据未能写入');
      return;
    }
    /* 强制提示重启：modal 无 ✕、只有「确定」，点击后软重启 */
    openDlg('导入完成',
      '<div class="srctip">已导入 <b>' + okN + '</b> 项数据' +
        (skipN ? '（<b>' + skipN + '</b> 项按「恢复忽略列表」跳过，本机原样保留）' : '') +
        (failN ? '（<span style="color:#e05a5a">' + failN + ' 项写入失败</span>）' : '') +
        '。<br><br>需要重启 App 才能完成配置加载。</div>',
      { modal: true,
        buttons: [
          { t: '确定', pri: true, side: 'r', fn: function(){ restartApp(); } }
        ] });
  }

  /**
   * 软重启：优先原生重建 Activity（会重新 loadDataWithBaseURL，等价于冷启动）；
   * 不支持时退回 location.reload()。
   * 刻意不用 exitApp()：WebView 的 localStorage 是异步刷盘的，
   * 刚写完就杀进程有丢数据风险，而软重启会走正常销毁流程、正常 flush。
   */
  function restartApp(){
    var bridge = (window.AndroidApp && typeof window.AndroidApp.restartApp === 'function')
      ? window.AndroidApp : null;
    if (bridge){
      try { bridge.restartApp(); return; } catch (e) {}
    }
    try { location.reload(); } catch (e) {}
  }

  /* ===================== WebDAV 备份 / 恢复（b333）=====================
     设计要点（都是踩过或想清楚才写的）：
       · 远端只有一个「自维护」的 manifest.json 记录文件清单，**不用 PROPFIND**
         （各家 WebDAV 的 PROPFIND 字段差异大，而且 Android 的 HttpURLConnection
         对非标准方法有限制；我们自己的 WebDavClient 用 OkHttp 能发，但没必要）。
       · 文件名带设备名：多台手机各自写自己的文件，互不覆盖。
       · 「仅保留最新备份」= 上传成功后按 manifest 删掉同设备的旧文件。
       · 密码不落本机（每次输入）；WebDAV 的账号密码则存 RMPStore（Keystore 加密）。 */
  var DAV_CFG_KEY = 'rmp_dav_cfg_v1';        /* {url,user,folder,device} 非敏感项 */
  var DAV_PWD_STORE = 'dav_pass_v1';         /* 密码 → RMPStore（Keystore AES-GCM） */
  var DAV_DEFAULT_FOLDER = 'raymaxplayer';
  var BACKUP_KEEP_ONE_KEY = 'rmp_backup_keep_one_v1';

  /** 默认设备名（型号，非法字符已由原生替换成下划线） */
  function backupDeviceName(){
    var b = '';
    try {
      if (window.AndroidApp && typeof window.AndroidApp.deviceName === 'function'){
        b = String(window.AndroidApp.deviceName() || '');
      }
    } catch (e) {}
    return b || 'device';
  }

  /** 文件名里允许的字符（与原生 BackupBridge.safeName 的白名单一致） */
  function bkSafeName(s){
    var t = String(s == null ? '' : s).replace(/[^A-Za-z0-9._-]/g, '_');
    return t || 'device';
  }

  /** 备份文件名：raymaxplayer-backup-<设备>-<yyyyMMdd-HHmm>.rmpbk */
  function backupFileNameFor(device){
    var d = new Date(), p = function(n){ return (n < 10 ? '0' : '') + n; };
    return 'raymaxplayer-backup-' + bkSafeName(device) + '-' +
      d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' +
      p(d.getHours()) + p(d.getMinutes()) + '.rmpbk';
  }

  function davCfg(){
    var o = null;
    try { o = JSON.parse(localStorage.getItem(DAV_CFG_KEY) || ''); } catch (e) { o = null; }
    if (!o || typeof o !== 'object') o = {};
    var dev = String(o.device || '').trim();
    return {
      url: String(o.url || ''),
      user: String(o.user || ''),
      folder: String(o.folder || DAV_DEFAULT_FOLDER).replace(/^\/+|\/+$/g, ''),
      device: bkSafeName(dev || backupDeviceName())
    };
  }
  function davSaveCfg(c){
    try { localStorage.setItem(DAV_CFG_KEY, JSON.stringify({
      url: String(c.url || '').trim(),
      user: String(c.user || '').trim(),
      folder: String(c.folder || DAV_DEFAULT_FOLDER).replace(/^\/+|\/+$/g, ''),
      device: bkSafeName(c.device || backupDeviceName())
    })); } catch (e) {}
  }
  /** 读 WebDAV 密码（存 RMPStore；桥不可用时返回 ''）。 */
  function davPass(){
    try {
      if (window.RMPStore && typeof window.RMPStore.get === 'function'){
        var r = String(window.RMPStore.get(DAV_PWD_STORE) || '');
        if (r.indexOf('!ERR:') === 0) return '';
        return r;
      }
    } catch (e) {}
    return '';
  }
  function davPassSet(p){
    try {
      if (window.RMPStore && typeof window.RMPStore.put === 'function'){
        var r = String(window.RMPStore.put(DAV_PWD_STORE, String(p == null ? '' : p)) || '');
        return r.indexOf('!ERR:') !== 0;
      }
    } catch (e) {}
    return false;
  }

  /* ---- 异步 WebDAV 调用（桥在原生，回调带 cbId 回来） ---- */
  var davSeq = 0, davCbs = {};
  window.__rmpDav = function(cbId, ok, payload){
    var f = davCbs[cbId];
    delete davCbs[cbId];
    if (f){ try { f(!!ok, payload); } catch (e) {} }
  };
  function davCall(op, path, dataB64, cb){
    var bridge = (window.RMPBackup && typeof window.RMPBackup.dav === 'function')
      ? window.RMPBackup : null;
    if (!bridge){ if (cb) cb(false, '当前环境不支持 WebDAV'); return; }
    var cfg = davCfg();
    if (!cfg.url.trim()){ if (cb) cb(false, '请先填写 WebDAV 地址'); return; }
    var id = ++davSeq;
    davCbs[id] = cb || function(){};
    try {
      bridge.dav(id, JSON.stringify({ url: cfg.url, user: cfg.user, pass: davPass() }),
        op, path, dataB64 || '');
    } catch (e){
      delete davCbs[id];
      if (cb) cb(false, 'WebDAV 调用失败');
    }
  }
  /** 拼出远端路径（含子文件夹）。 */
  function davPath(name){
    var f = davCfg().folder;
    return f ? (f + '/' + name) : name;
  }

  /* ---- base64 / UTF-8 转换（桥回传的都是 base64） ---- */
  function bkTextToB64(t){
    try {
      var s = String(t == null ? '' : t);
      if (window.TextEncoder){
        var u8 = new TextEncoder().encode(s), bin = '';
        for (var i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i]);
        return btoa(bin);
      }
      return btoa(unescape(encodeURIComponent(s)));
    } catch (e) { return ''; }
  }
  function bkB64ToText(b64){
    try {
      var bin = atob(String(b64 == null ? '' : b64));
      if (window.TextDecoder){
        var u8 = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        return new TextDecoder('utf-8').decode(u8);
      }
      return decodeURIComponent(escape(bin));
    } catch (e) { return ''; }
  }

  /** 仅保留最新备份（本地每次覆盖同名文件，所以这个开关只影响 WebDAV 的旧文件）。 */
  function backupKeepOnly(){
    try { return localStorage.getItem(BACKUP_KEEP_ONE_KEY) === '1'; } catch (e) { return false; }
  }

  /** 时间戳 → "2026-12-16 14:30" */
  function bkWhen(ts){
    try {
      var d = new Date(ts || 0);
      if (isNaN(d.getTime())) return '';
      var p = function(n){ return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
        ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return ''; }
  }

  /* ---- 本地备份（应用私有目录 backups/，由 RMPBackup 桥读写） ---- */
  function bkLocal(){
    return (window.RMPBackup && typeof window.RMPBackup.saveLocal === 'function')
      ? window.RMPBackup : null;
  }
  function bkLocalList(){
    var b = bkLocal();
    if (!b) return [];
    var raw = '';
    try { raw = String(b.listLocal() || ''); } catch (e) { return []; }
    if (raw.indexOf('!ERR:') === 0) return [];
    try { return JSON.parse(raw) || []; } catch (e) { return []; }
  }

  /**
   * 解密一个加密包并用它恢复（密码错了就再弹一次密码框，不丢文件）。
   *
   * @param b64     加密包（base64）
   * @param errText 首行红字（重试时传上一次的失败原因）
   */
  function unlockArchiveAndImport(b64, errText){
    var bridge = window.AndroidApp;
    if (!bridge || typeof bridge.unpackBackup !== 'function'){
      toastMsg('✗ 当前版本不支持解密备份');
      return;
    }
    askBackupPassword('输入备份密码',
      '这是一个加密备份（RMPBK1 / AES-256-GCM）。请输入导出时设置的密码。',
      false,
      function(pwd){
        var json;
        try { json = bridge.unpackBackup(b64, pwd); }
        catch (e){ toastMsg('✗ 解密失败：' + (e && e.message ? e.message : e)); return; }
        if (!json || String(json).indexOf('!ERR:') === 0){
          unlockArchiveAndImport(b64, String(json || '解密失败').replace(/^!ERR:/, ''));
          return;
        }
        doImportBackup(json, null);
      },
      errText);
  }

  /* ============ 备份：本地 + WebDAV（一次按钮，两个落地） ============ */

  /**
   * 备份/恢复结束后刷新「当前所在的那个页面」。
   *
   * <p>不能一律 renderMineBackup()：账号页（「我的 → 账号」）也调这两个流程，
   * 那里调 renderMineBackup 会把备份与恢复页画到账号页上。
   */
  function bkRefresh(){
    try {
      if (typeof mineNav !== 'undefined' && mineNav === 'backup'){ renderMineBackup(); return; }
      if (typeof mineNav !== 'undefined' && mineNav === 'account'
          && typeof renderAccountPage === 'function'){ renderAccountPage(); return; }
      renderMineBackup();
    } catch (e) {}
  }

  /**
   * 读云端「最近一次备份」：cb(errText, {name, at, device, bytes})。
   * errText 非空 = 读不到（没配 WebDAV / 网络/鉴权失败）；errText 为空且 item= = 云端还没有备份。
   */
  function bkCloudInfo(cb){
    var cfg = davCfg();
    if (!cfg.url.trim()){ cb('未配置 WebDAV', null); return; }
    davCall('get', davPath('manifest.json'), '', function(ok, payload){
      if (!ok){ cb(String(payload || '读取失败'), null); return; }
      var man = null;
      try { man = JSON.parse(bkB64ToText(payload)); } catch (e) { man = null; }
      if (!man || !man.files || !man.files.length){ cb('', null); return; }
      var list = man.files.slice().sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
      cb('', list[0] || null);
    });
  }

  function doBackupNow(){
    var payload = buildBackupPayload();
    if (!payload){ toastMsg('没有可备份的数据'); return; }
    var text;
    try { text = JSON.stringify(payload); }
    catch (e){ toastMsg('✗ 数据序列化失败'); return; }

    var app = window.AndroidApp;
    if (!app || typeof app.packBackup !== 'function' || !bkLocal()){
      toastMsg('✗ 当前环境不支持加密备份');
      return;
    }
    var cfg = davCfg();
    var useDav = !!cfg.url.trim();

    askBackupPassword('备份',
      (useDav ? '备份会<b>保存到本地并上传 WebDAV</b>' : '尚未配置 WebDAV，本次<b>只备份到本地</b>') +
      '，并加密（AES-256-GCM，密钥由此密码派生）。<br>' +
      '<b>密码忘记后无法恢复</b>，密码不保存在本机。',
      true,
      function(pwd){
        var b64;
        try { b64 = app.packBackup(text, pwd); }
        catch (e){ toastMsg('✗ 打包失败：' + (e && e.message ? e.message : e)); return; }
        if (!b64 || String(b64).indexOf('!ERR:') === 0){
          toastMsg('✗ ' + (String(b64 || '').replace(/^!ERR:/, '') || '打包失败'));
          return;
        }
        var name = backupFileNameFor(cfg.device);

        /* 1) 本地（应用私有目录，同名覆盖 —— 所以本地永远只有最新一份） */
        var lerr = '';
        try { lerr = String(bkLocal().saveLocal(name, b64) || ''); }
        catch (e){ lerr = '!ERR:本地备份失败'; }
        var localOk = !lerr;
        if (localOk) bkLocalPrune(name);     /* 「仅保留最新」时清掉本地旧文件 */

        if (!useDav){
          toastMsg(localOk ? ('✓ 已备份到本地「' + name + '」')
                           : ('✗ 本地备份失败：' + String(lerr).replace(/^!ERR:/, '')));
          bkRefresh();
          return;
        }
        if (!localOk) toastMsg('本地备份失败，继续上传 WebDAV…');
        toastMsg('正在上传 WebDAV…');
        davUploadBackup(name, cfg, b64, localOk);
      });
  }

  /** 上传：mkcol → put → 更新 manifest →（仅保留最新时）删旧文件。 */
  function davUploadBackup(name, cfg, b64, localOk){
    var done = function(ok, msg){
      if (ok){
        toastMsg(localOk ? ('✓ 已备份（本地 + WebDAV）') : ('✓ 已上传 WebDAV（本地失败）'));
      } else {
        toastMsg('✗ WebDAV：' + msg + (localOk ? '（本地备份已存）' : ''));
      }
      bkRefresh();
    };
    /* 建目录：已存在时服务端回 405，桥按成功处理（见 BackupBridge） */
    davCall('mkcol', davPath(''), '', function(okM, msgM){
      if (!okM){ done(false, '建目录失败：' + msgM); return; }
      davCall('put', davPath(name), b64, function(okP, msgP){
        if (!okP){ done(false, '上传失败：' + msgP); return; }
        davUpdateManifest(name, cfg.device, b64 ? Math.floor(b64.length * 3 / 4) : 0,
                         function(errM, delNames){
          if (errM){ done(false, errM); return; }
          if (!delNames || !delNames.length){ done(true, ''); return; }
          /* 「仅保留最新」：逐条删旧文件（删失败不阻断成功提示，只报一条） */
          var i = 0, fail = 0;
          var next = function(){
            if (i >= delNames.length){
              done(true, '' + (fail ? ('（有 ' + fail + ' 个旧备份删除失败）') : ''));
              return;
            }
            var nm = delNames[i++];
            davCall('delete', davPath(nm), '', function(okD){ if (!okD) fail++; next(); });
          };
          next();
        });
      });
    });
  }

  /**
   * 更新远端 manifest.json。
   * cb(errString|null, [待删的旧文件名])
   */
  function davUpdateManifest(name, device, bytes, cb){
    davCall('get', davPath('manifest.json'), '', function(ok, payload){
      var man = { v: 1, files: [], latest: {} };
      if (ok){
        var t = bkB64ToText(payload);
        try {
          var o = JSON.parse(t);
          if (o && o.files && o.files.length !== undefined) man = o;
        } catch (e) { /* 旧 manifest 坏了：当空的重建，别把这次备份也弄挂 */ }
      }
      if (!man.files) man.files = [];
      if (!man.latest) man.latest = {};

      var files = [], i;
      for (i = 0; i < man.files.length; i++){
        var f = man.files[i];
        if (!f || !f.name || f.name === name) continue;   /* 同名去重 */
        files.push(f);
      }
      files.push({ name: name, device: device, at: Date.now(), bytes: bytes || 0 });

      var del = [];
      if (backupKeepOnly()){
        var kept = [];
        for (i = 0; i < files.length; i++){
          if (files[i].name !== name && files[i].device === device) del.push(files[i].name);
          else kept.push(files[i]);
        }
        files = kept;
      }
      man.v = 1;
      man.files = files;
      man.latest[device] = name;
      man.updatedAt = new Date().toISOString();

      davCall('put', davPath('manifest.json'), bkTextToB64(JSON.stringify(man)),
        function(okP, msgP){
          if (!okP){ cb('manifest 写入失败：' + msgP, null); return; }
          cb(null, del);
        });
    });
  }

  /* ============ 恢复：优先 WebDAV，长按/无 WebDAV 时用本地 ============ */

  /**
   * 通用「选一份备份」弹窗（云端 / 本地共用）。
   *
   * @param items  [{ name, sub, file }]；name 为主行，sub 为次行说明
   * @param onPick 选中后的回调（已关掉弹窗）
   *
   * <p>为什么不直接点开就恢复：云端可能同时有本机和别的设备的备份，
   * 「恢复最新一份」是猜的 —— 用户要比时间、看设备、可能想退回昨天的版本。
   */
  function bkPickDialog(title, tipHtml, items, onPick){
    var h = '<div class="srctip">' + tipHtml + '</div><div id="bkPickList">';
    for (var i = 0; i < items.length; i++){
      var it = items[i];
      h += '<div data-bki="' + i + '" style="padding:10px 2px;border-bottom:1px solid rgba(127,127,127,.22);cursor:pointer">' +
        '<div style="font-size:13px;word-break:break-all">' + esc(it.name || '') +
          (i === 0 ? ' <span style="font-size:11px;opacity:.7">· 最新</span>' : '') + '</div>' +
        '<div style="font-size:12px;opacity:.65;margin-top:2px">' + esc(it.sub || '') + '</div>' +
        '</div>';
    }
    h += '</div>';
    openDlg(title, h, { buttons: [
      { t: '取消', side: 'l', fn: function(){ closeDlg(); } }
    ] });
    var box = document.getElementById('bkPickList');
    if (box) box.addEventListener('click', function(ev){
      var n = ev.target;
      while (n && n !== box && !(n.getAttribute && n.getAttribute('data-bki') != null)) n = n.parentNode;
      if (!n || n === box) return;
      var item = items[+n.getAttribute('data-bki')];
      if (!item) return;
      closeDlg();
      onPick(item);
    });
  }

  /** 下载云端某一份备份并走解密/恢复。 */
  function bkRestoreFromCloud(name){
    toastMsg('正在下载「' + name + '」…');
    davCall('get', davPath(name), '', function(ok, payload){
      if (!ok){
        toastMsg('✗ 下载失败：' + payload);
        /* 这一份可能已被删/被改名：把云端列表重新拉出来，用户不必再点一次「恢复」 */
        doRestoreNow();
        return;
      }
      unlockArchiveAndImport(payload, '');
    });
  }

  /**
   * 「恢复」按钮：列出 WebDAV 上的**全部**备份，由用户挑一份恢复。
   * 没配 WebDAV / 云端读不到时退到本地列表（不会静默做别的）。
   */
  function doRestoreNow(){
    var cfg = davCfg();
    if (!cfg.url.trim()){ showLocalRestoreList('尚未配置 WebDAV，从本地备份恢复：'); return; }
    toastMsg('正在读取云端备份列表…');
    davCall('get', davPath('manifest.json'), '', function(ok, payload){
      if (!ok){
        showLocalRestoreList('云端读取失败（' + payload + '），改从本地备份恢复：');
        return;
      }
      var man = null;
      try { man = JSON.parse(bkB64ToText(payload)); } catch (e) { man = null; }
      if (!man || !man.files || !man.files.length){
        showLocalRestoreList('云端没有备份，改从本地备份恢复：');
        return;
      }
      /* 按时间倒序：第一行标「最新」，但选哪份由用户决定 */
      var list = man.files.slice().sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
      var items = [];
      for (var i = 0; i < list.length; i++){
        var f = list[i];
        if (!f || !f.name) continue;
        var sub = bkWhen(f.at);
        if (f.device) sub += ' · ' + f.device;
        if (f.bytes) sub += ' · ' + fmtBytes(f.bytes);
        items.push({ name: f.name, sub: sub, file: f });
      }
      if (!items.length){
        showLocalRestoreList('云端没有可用备份，改从本地备份恢复：');
        return;
      }
      bkPickDialog('从云端恢复',
        '云端共 <b>' + items.length + '</b> 份备份（按时间倒序）。选一份下载并恢复：' +
        '<br><span style="color:#e05a5a">会覆盖当前全部数据（受「恢复忽略列表」约束）。</span>' +
        '<br>只想从本地恢复：长按「恢复」按钮。',
        items,
        function(item){ bkRestoreFromCloud(item.name); });
    });
  }

  /** 列出本地备份让用户选一个恢复（长按「恢复」/ 云端不可用时）。 */
  function showLocalRestoreList(tip){
    var arr = bkLocalList();
    if (!arr.length){
      toastMsg('本地还没有备份（先点一次「备份」）');
      return;
    }
    /* 本地备份同名覆盖，所以通常只有一份（最新）。列表仍按通用弹窗渲染。 */
    var items = [];
    for (var i = 0; i < arr.length; i++){
      var it = arr[i];
      items.push({ name: it.name,
                   sub: bkWhen(it.at) + ' · ' + fmtBytes(it.size || 0),
                   file: it });
    }
    bkPickDialog('从本地备份恢复',
      esc(tip || '选择一个本地备份恢复：') +
      '<br><span style="color:#e05a5a">会覆盖当前全部数据（受「恢复忽略列表」约束）。</span>',
      items,
      function(item){
        var b = bkLocal();
        var b64 = '';
        try { b64 = String(b.readLocal(item.name) || ''); } catch (e) { b64 = '!ERR:读取失败'; }
        if (b64.indexOf('!ERR:') === 0){ toastMsg('✗ ' + b64.replace(/^!ERR:/, '')); return; }
        unlockArchiveAndImport(b64, '');
      });
  }

  /* ===================== 备份管理（b336）=====================
     只做删除，不做重命名：云端重命名要走 WebDAV MOVE（Destination 头要拼绝对
     URL、有些服务不对 `Overwrite` 语义买账、同名还会静默覆盖），删只要一个
     DELETE，稳得多。 */

  /* arm/armWhere：行内两步确认 —— 点「删除」后该行按钮变成「确认删除」，
     再点一次才真删。不用确认弹窗：弹窗只有一个共享容器（dlgBodyEl），
     盖掉列表再重开，用户会丢掉滚动位置和上下文。 */
  var bkMgr = { cloud: null, err: '', ready: false, arm: '', armWhere: '' };

  /* 弹窗容器是全 app 共享的一个（dlgBodyEl）：拉云端列表是异步的，
     回调回来时这个弹窗可能已经关了、或者被别的弹窗占用了。
     用这个标记 + bkMgrPaint 里的「弹窗是否还开着」双重判断，避免迟到
     的重画把别人的弹窗内容冲掉。 */
  var bkMgrView = '';

  /** 打开「备份管理」弹窗：本地立刻能画，云端列表异步补上。 */
  function bkOpenManager(){
    bkMgrView = 'mgr';
    bkMgr = { cloud: null, err: '', ready: false, arm: '', armWhere: '' };
    openDlg('备份管理', bkMgrHtml(), { buttons: [
      { t: '关闭', side: 'l', fn: function(){ bkMgrView = ''; closeDlg(); } }
    ] });
    bkMgrBind();
    bkMgrLoadCloud();
  }

  /** 拉云端 manifest → 填 bkMgr.cloud → 重画。 */
  function bkMgrLoadCloud(){
    if (!davCfg().url.trim()){
      bkMgr.ready = true; bkMgr.err = ''; bkMgr.cloud = [];
      bkMgrPaint();
      return;
    }
    davCall('get', davPath('manifest.json'), '', function(ok, payload){
      if (!ok){
        /* 404（远端不存在）= 云端还没备份过，不是错误 */
        if (/远端不存在/.test(String(payload || ''))){ bkMgr.cloud = []; bkMgr.err = ''; }
        else { bkMgr.cloud = []; bkMgr.err = String(payload || '读取失败'); }
      } else {
        var man = null;
        try { man = JSON.parse(bkB64ToText(payload)); } catch (e) { man = null; }
        bkMgr.cloud = (man && man.files) ? man.files.slice() : [];
        bkMgr.cloud.sort(function(a, b){ return (b.at || 0) - (a.at || 0); });
        bkMgr.err = '';
      }
      bkMgr.ready = true;
      bkMgrPaint();
    });
  }

  /** 只重画弹窗内容（不重新 openDlg，否则滚动位置和按钮都会重置）。 */
  function bkMgrPaint(){
    if (!dlgBodyEl) return;
    if (bkMgrView !== 'mgr') return;   /* 弹窗内容已被换成别的（确认框） */
    /* 也不能在弹窗已经关掉时重画：✕ / 点遮罩走的是 closeDlg()，不会回调我们，
       bkMgrView 还是 'mgr'。这时如果又一个弹窗刚打开，迟到的重画会把它冲掉。 */
    try { if (!dlgMaskEl || !dlgMaskEl.classList.contains('show')) return; } catch (e) {}
    var keep = 0;
    try { keep = dlgBodyEl.scrollTop || 0; } catch (e) {}
    setHtml(dlgBodyEl, bkMgrHtml(), '10-sm-menu:bkMgr');
    bkMgrBind();
    try { dlgBodyEl.scrollTop = keep; } catch (e) {}
  }

  /**
   * 一行：名字 + 说明 + 删除按钮。
   *
   * <p>样式走 .bk-mrow（pages.css）——不能写 class="ghost"：.ghost 只在
   * `.setrow` 下有定义，弹窗内容里拿不到任何规则，会变成浏览器原生按钮。
   */
  function bkMgrRowHtml(where, name, sub, latest){
    var safe = esc(name);
    var armed = (bkMgr.arm === name && bkMgr.armWhere === where);
    return '<div class="bk-mrow' + (armed ? ' armed' : '') + '">' +
      '<div class="bk-mn">' +
        '<div class="bk-mname">' + safe +
          (latest ? '<span class="bk-mlatest">· 最新</span>' : '') + '</div>' +
        '<div class="bk-msub">' + esc(sub || '') + '</div>' +
      '</div>' +
      (armed
        ? '<button type="button" class="danger" data-bkdel="' + safe +
            '" data-bkwhere="' + where + '">确认删除</button>'
        : '<button type="button" class="danger" data-bkarm="' + safe +
            '" data-bkwhere="' + where + '">删除</button>') +
      '</div>';
  }

  function bkMgrHtml(){
    var h = '<div id="bkMgrBox">';

    /* ---- 云端 ---- */
    h += '<div class="srctitle">云端（WebDAV）</div>';
    if (!davCfg().url.trim()){
      h += '<div class="perm-desc">未配置 WebDAV。填好「WebDAV 设置」后这里才能管理云端备份。</div>';
    } else if (!bkMgr.ready){
      h += '<div class="perm-desc">正在读取云端列表…</div>';
    } else if (bkMgr.err){
      h += '<div class="perm-desc" style="color:#e05a5a">读取云端失败：' + esc(bkMgr.err) + '</div>';
    } else if (!bkMgr.cloud || !bkMgr.cloud.length){
      h += '<div class="perm-desc">云端没有备份。</div>';
    } else {
      for (var i = 0; i < bkMgr.cloud.length; i++){
        var f = bkMgr.cloud[i] || {};
        var sub = bkWhen(f.at);
        if (f.device) sub += ' · ' + f.device;
        if (f.bytes) sub += ' · ' + fmtBytes(f.bytes);
        h += bkMgrRowHtml('cloud', f.name || '', sub, i === 0);
      }
    }

    /* ---- 本地 ---- */
    var locals = bkLocalList();
    h += '<div class="srctitle" style="margin-top:16px">本地</div>';
    if (!locals.length){
      h += '<div class="perm-desc">本地没有备份。</div>';
    } else {
      for (var j = 0; j < locals.length; j++){
        var it = locals[j] || {};
        h += bkMgrRowHtml('local', it.name || '',
          bkWhen(it.at) + ' · ' + fmtBytes(it.size || 0), j === 0);
      }
    }

    h += '<div class="perm-desc" style="margin-top:12px">删除不可恢复。' +
      '云端删除会连清单一起更新（不会有对不上的残留）。</div>';
    h += '</div>';
    return h;
  }

  /** 点击代理：第一次点「删除」→ 该行变「确认删除」，第二次点才真删。 */
  function bkMgrBind(){
    var box = document.getElementById('bkMgrBox');
    if (!box) return;
    box.addEventListener('click', function(ev){
      var n = ev.target, armEl = null, delEl = null;
      while (n && n !== box){
        if (n.getAttribute){
          if (n.getAttribute('data-bkarm') != null){ armEl = n; break; }
          if (n.getAttribute('data-bkdel') != null){ delEl = n; break; }
        }
        n = n.parentNode;
      }
      if (armEl){
        bkMgr.arm = armEl.getAttribute('data-bkarm') || '';
        bkMgr.armWhere = armEl.getAttribute('data-bkwhere') || '';
        bkMgrPaint();
        return;
      }
      if (delEl){
        var nm = delEl.getAttribute('data-bkdel') || '';
        var wh = delEl.getAttribute('data-bkwhere') || '';
        bkMgr.arm = ''; bkMgr.armWhere = '';
        bkMgrDoDelete(wh, nm);
      }
    });
  }

  function bkMgrDoDelete(where, name){
    if (!name) return;

    if (where === 'local'){
      var b = bkLocal();
      if (!b){ toastMsg('✗ 当前环境不支持本地备份'); return; }
      var r = '';
      try { r = String(b.deleteLocal(name) || ''); } catch (e) { r = '!ERR:删除失败'; }
      if (r !== ''){ toastMsg('✗ ' + r.replace(/^!ERR:/, '')); bkMgrPaint(); return; }
      toastMsg('已删除本地备份');
      bkMgrLoadCloud();    /* 重画（顺带把云端那份也刷一遍，保持一致） */
      bkRefresh();         /* 页面上的「本地 N 份」跟着变 */
      return;
    }

    /* 云端：**先删文件，再从 manifest 摘掉**。
       反了的话会出现「云上有文件、清单里没有」的孤儿 —— 界面上再也看不到它，
       只能去网页版云盘手动删。 */
    toastMsg('正在删除云端备份…');
    davCall('delete', davPath(name), '', function(ok, payload){
      var gone = ok || /远端不存在/.test(String(payload || ''));
      if (!gone){
        toastMsg('✗ 删除失败：' + payload);
        bkMgrPaint();
        return;
      }
      bkManifestRemove(name, function(err){
        toastMsg(err ? ('✗ 文件已删，但云端清单没更新：' + err) : '已删除云端备份');
        bkMgrLoadCloud();     /* 重新拉清单并重画 */
        bkRefresh();          /* 页面上的份数也跟着变 */
      });
    });
  }

  /**
   * 从云端 manifest 里摘掉一条（删文件成功后调用）。
   * 同时修 latest[device]：它若指向被删的这份，改指向剩下的最新一条，没有就删键。
   */
  function bkManifestRemove(name, cb){
    davCall('get', davPath('manifest.json'), '', function(ok, payload){
      if (!ok){ cb(''); return; }     /* 没有清单 = 没什么要改的 */
      var man = null;
      try { man = JSON.parse(bkB64ToText(payload)); } catch (e) { man = null; }
      if (!man || !man.files){ cb(''); return; }

      var out = [], i;
      for (i = 0; i < man.files.length; i++){
        var f = man.files[i];
        if (f && f.name !== name) out.push(f);
      }
      man.files = out;

      if (man.latest){
        for (var dev in man.latest){
          if (!Object.prototype.hasOwnProperty.call(man.latest, dev)) continue;
          if (man.latest[dev] !== name) continue;
          var best = null;
          for (i = 0; i < out.length; i++){
            if (out[i].device === dev && (!best || (out[i].at || 0) > (best.at || 0))) best = out[i];
          }
          if (best) man.latest[dev] = best.name;
          else delete man.latest[dev];
        }
      }
      man.updatedAt = new Date().toISOString();

      davCall('put', davPath('manifest.json'), bkTextToB64(JSON.stringify(man)),
        function(okP, msgP){ cb(okP ? '' : (msgP || '写入失败')); });
    });
  }

  /**
   * 「仅保留最新备份」开启时，清掉本地同设备的旧文件。
   *
   * <p>为什么本地也要清：本地目录是应用私有的，用户既看不到也删不掉，
   * 每备份一次就多一个文件（文件名带分钟级时间戳，不同名 → 不覆盖）→
   * 只会一直涨。之前我把这个开关写成「只影响云端」，文案还写着「本地本来
   * 就只有最新一份」，是错的。
   */
  function bkLocalPrune(keepName){
    if (!backupKeepOnly()) return 0;
    var b = bkLocal();
    if (!b) return 0;
    var arr = bkLocalList(), n = 0;
    var pfx = 'raymaxplayer-backup-' + bkSafeName(davCfg().device) + '-';
    for (var i = 0; i < arr.length; i++){
      var nm = (arr[i] && arr[i].name) || '';
      if (!nm || nm === keepName) continue;
      if (nm.indexOf(pfx) !== 0) continue;     /* 只删本设备的，别动别的设备/别的文件 */
      try { if (String(b.deleteLocal(nm) || '') === '') n++; } catch (e) {}
    }
    return n;
  }

  /** 「恢复忽略列表」弹窗：勾选要在恢复时跳过的类目。 */
  function openBackupIgnoreDialog(){
    var set = backupIgnoreSet();
    var h = '<div class="srctip">勾选的类目在<b>恢复</b>时会被忽略：备份里的值不会写进来，' +
      '本机现有的也不会被清除（换手机时不同配置用得上）。</div><div id="bkIgnoreBox">';
    for (var i = 0; i < BACKUP_GROUPS.length; i++){
      var g = BACKUP_GROUPS[i];
      h += '<label style="display:flex;align-items:center;gap:10px;padding:9px 2px;' +
        'border-bottom:1px solid rgba(127,127,127,.22)">' +
        '<input type="checkbox" data-ig="' + g.id + '"' + (set[g.id] ? ' checked' : '') +
        ' style="width:18px;height:18px;flex:0 0 auto">' +
        '<span style="font-size:13px">' + esc(g.label) + '</span></label>';
    }
    h += '</div>';
    openDlg('恢复忽略列表', h, { buttons: [
      { t: '取消', side: 'l', fn: function(){ closeDlg(); } },
      { t: '保存', pri: true, side: 'r', fn: function(){
          var box = document.getElementById('bkIgnoreBox');
          var next = {};
          if (box){
            var ins = box.querySelectorAll('input[data-ig]');
            for (var j = 0; j < ins.length; j++){
              if (ins[j].checked) next[ins[j].getAttribute('data-ig')] = true;
            }
          }
          saveBackupIgnoreSet(next);
          closeDlg();
          renderMineBackup();
          toastMsg('已保存恢复忽略列表');
      } }
    ] });
  }

  /** 「备份与恢复」二级页 */
  function renderMineBackup(){
    var st = backupStats();
    var cfg = davCfg();
    var ign = backupIgnoreSet();
    var ignN = 0;
    for (var gi = 0; gi < BACKUP_GROUPS.length; gi++) if (ign[BACKUP_GROUPS[gi].id]) ignN++;
    var locals = bkLocalList();
    var hasBridge = !!(window.AndroidApp
      && typeof window.AndroidApp.saveTextFile === 'function'
      && typeof window.AndroidApp.pickTextFile === 'function');

    setHtml(mineBodyEl, mineBackHtml('备份与恢复') +

      /* ---- WebDAV 设置 ---- */
      '<div class="srctitle">WebDAV 设置</div>' +
      '<div class="srctip">填好下面四项即可把备份传到自己的云盘（坚果云等）。' +
        '坚果云要用「<b>应用密码</b>」（网页「安全选项」里生成），不是登录密码。</div>' +
      '<div class="sf-field"><label>WebDAV 地址</label>' +
        '<input id="davUrl" type="url" autocomplete="off" placeholder="https://dav.jianguoyun.com/dav/" value="' +
        esc(cfg.url) + '"></div>' +
      '<div class="sf-field"><label>WebDAV 账号</label>' +
        '<input id="davUser" type="text" autocomplete="off" placeholder="邮箱" value="' +
        esc(cfg.user) + '"></div>' +
      '<div class="sf-field"><label>WebDAV 密码</label>' +
        '<input id="davPass" type="password" autocomplete="off" placeholder="' +
        (davPass() ? '已保存（留空表示不修改）' : '应用密码') + '"></div>' +
      '<div class="sf-field"><label>子文件夹</label>' +
        '<input id="davFolder" type="text" autocomplete="off" placeholder="' + DAV_DEFAULT_FOLDER + '" value="' +
        esc(cfg.folder) + '"></div>' +
      '<div class="sf-field"><label>设备名称</label>' +
        '<input id="davDevice" type="text" autocomplete="off" maxlength="24" value="' +
        esc(cfg.device) + '"></div>' +
      '<div class="sfbtns">' +
        '<button class="pri" id="davSave">保存设置</button>' +
        '<button id="davTest">测试连接</button></div>' +
      '<div class="sf-hint" id="davHint">' + (cfg.url ? ('远端目录：' + esc(cfg.folder || DAV_DEFAULT_FOLDER) + '/') : '尚未配置 WebDAV（不配也能用本地备份）') + '</div>' +

      /* ---- 备份与恢复 ---- */
      '<div class="srctitle">备份与恢复</div>' +
      '<div class="setrow"><span class="grow">备份</span>' +
        '<span class="usub">本地 ' + locals.length + ' 份</span>' +
        '<button class="ghost" id="bkNow">备份</button></div>' +
      '<div class="perm-desc">本地 + WebDAV 一起备份（未配 WebDAV 时只存本地）。' +
        '备份是加密的（.rmpbk / AES-256-GCM），每次要输密码，<b>忘记密码无法恢复</b>；' +
        '源配置里的 Cookie / 令牌等请求头不进备份。</div>' +
      '<div class="setrow"><span class="grow">恢复</span>' +
        '<span class="usub">优先 WebDAV</span>' +
        '<button class="ghost danger" id="bkRestore">恢复</button></div>' +
      '<div class="perm-desc">点「恢复」会列出 <b>WebDAV 上的全部备份</b>（按时间倒序，' +
        '标了设备名和大小），由你选一份下载恢复；<b>长按</b>「恢复」或云端不可用时' +
        '则列出本地备份。恢复后需要重启 App。</div>' +
      '<div class="setrow"><span class="grow">恢复忽略列表</span>' +
        '<span class="usub">' + (ignN ? (ignN + ' 类被忽略') : '未忽略') + '</span>' +
        '<button class="ghost" id="bkIgnore">管理</button></div>' +
      '<div class="perm-desc">恢复时忽略一些内容不恢复，方便不同手机配置不同。</div>' +
      '<div class="setrow"><span class="grow">备份管理</span>' +
        '<span class="usub">云端 + 本地</span>' +
        '<button class="ghost" id="bkMgr">管理</button></div>' +
      '<div class="perm-desc">逐条删除云端 / 本地的备份（不可恢复）。</div>' +
      '<div class="setrow"><span class="grow">仅保留最新备份</span>' +
        '<button class="sw' + (backupKeepOnly() ? ' on' : '') + '" id="bkKeepOne" type="button" role="switch" ' +
        'aria-checked="' + (backupKeepOnly() ? 'true' : 'false') + '"><i></i></button></div>' +
      '<div class="perm-desc">开启后本地和云端都只保留本设备最新一份备份' +
        '（旧的本地文件 / 云端文件都会被删掉）。关掉则两边都保留历史。</div>' +

      /* ---- 文件导入导出（SAF，与上面两条路互补） ---- */
      '<div class="setrow"><span class="grow">导出到文件</span>' +
        '<button class="ghost" id="bkExport">导出</button></div>' +
      '<div class="perm-desc">把加密备份（.rmpbk）存到你自己选的位置（可分享/拷到别处）。</div>' +
      '<div class="setrow"><span class="grow">从文件导入</span>' +
        '<button class="ghost danger" id="bkImport">选择文件</button></div>' +
      '<div class="perm-desc">读取 .rmpbk（需输入当时设置的密码）或旧版明文 .json 备份，' +
        '<b>覆盖</b>当前全部数据。</div>' +

      '<div class="perm-desc">当前数据：历史 ' + st.hist + ' 条 · 收藏 ' + st.fav +
        ' 部 · 源 ' + st.src + ' 个 · 直播订阅 ' + st.sub + ' · 直链 ' + st.live +
        ' · 跳转管理 ' + st.jump + ' 部</div>' +
      (hasBridge ? '' :
        '<div class="perm-desc" style="color:#e05a5a">当前环境不支持文件读写（浏览器调试），' +
        '导出/导入不可用。</div>'), '10-sm-menu:backup');

    /* ---- 事件绑定 ---- */
    var bind = function(id, fn){
      var el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };

    bind('davSave', function(){
      var g = function(id){ var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; };
      var pw = g('davPass');
      var c = { url: g('davUrl'), user: g('davUser'), folder: g('davFolder'), device: g('davDevice') };
      if (!c.url){ toastMsg('请填写 WebDAV 地址'); return; }
      davSaveCfg(c);
      if (pw){
        if (!davPassSet(pw)){ toastMsg('✗ 密码保存失败'); return; }
      }
      toastMsg('已保存 WebDAV 设置');
      renderMineBackup();
    });

    bind('davTest', function(){
      var g = function(id){ var e = document.getElementById(id); return e ? String(e.value || '').trim() : ''; };
      /* 先把界面上填的存下来再测 —— 否则用户填完直接点「测试连接」会发现没生效 */
      var c = { url: g('davUrl'), user: g('davUser'), folder: g('davFolder'), device: g('davDevice') };
      if (!c.url){ toastMsg('请填写 WebDAV 地址'); return; }
      davSaveCfg(c);
      var pw = g('davPass');
      if (pw && !davPassSet(pw)){ toastMsg('✗ 密码保存失败'); return; }
      var hint = document.getElementById('davHint');
      if (hint) hint.textContent = '正在测试连接…';
      toastMsg('正在测试连接…');
      davCall('mkcol', davPath(''), '', function(ok, msg){
        var h = document.getElementById('davHint');
        if (ok){
          if (h) h.textContent = '✓ 连接正常（目录 ' + davPath('') + '/ 已就绪）';
          toastMsg('✓ WebDAV 连接正常');
        } else {
          if (h) h.textContent = '✗ 连接失败：' + msg;
          toastMsg('✗ 连接失败：' + msg);
        }
      });
    });

    bind('bkNow', function(){ doBackupNow(); });
    bind('bkIgnore', function(){ openBackupIgnoreDialog(); });
    bind('bkMgr', function(){ bkOpenManager(); });

    var rs = document.getElementById('bkRestore');
    if (rs){
      /* 长按 = 直接从本地备份恢复（「长按从本地恢复」）。
         短按走云端。两者共用一个 click 处理，靠 lpFired 标记区分 ——
         注册两个 listener（一个 capture 一个冒泡）来拦是拦不住的：
         目标元素上的 listener 按注册顺序跑，capture 标志不改变这个顺序。 */
      var lpTimer = null, lpFired = false;
      var lpStart = function(){
        lpFired = false;
        if (lpTimer) clearTimeout(lpTimer);
        lpTimer = setTimeout(function(){
          lpTimer = null;
          lpFired = true;
          try { toastMsg('从本地备份恢复'); } catch (e) {}
          showLocalRestoreList('从本地备份恢复：');
        }, 550);
      };
      var lpCancel = function(){
        if (lpTimer){ clearTimeout(lpTimer); lpTimer = null; }
      };
      rs.addEventListener('touchstart', lpStart);
      rs.addEventListener('touchend', lpCancel);
      rs.addEventListener('touchcancel', lpCancel);
      rs.addEventListener('touchmove', lpCancel);
      rs.addEventListener('mousedown', lpStart);
      rs.addEventListener('mouseup', lpCancel);
      rs.addEventListener('mouseleave', lpCancel);
      rs.addEventListener('click', function(ev){
        if (lpFired){ lpFired = false; if (ev) ev.preventDefault(); return; }
        doRestoreNow();
      });
    }

    var ko = document.getElementById('bkKeepOne');
    if (ko) ko.addEventListener('click', function(){
      var next = !backupKeepOnly();
      try { localStorage.setItem(BACKUP_KEEP_ONE_KEY, next ? '1' : '0'); } catch (e) {}
      ko.classList.toggle('on', next);
      ko.setAttribute('aria-checked', next ? 'true' : 'false');
      toastMsg(next ? '已开启：云端只保留最新一份备份' : '已关闭：云端保留历史备份');
      renderMineBackup();
    });

    bind('bkExport', function(){ doExportBackup(); });
    bind('bkImport', function(){ pickBackupFile(); });
  }

  /* 读一组列表规则（全空返回 null） */
  function readRule(pfx){
    var ids = ['List', 'Name', 'Link', 'Cover', 'Desc', 'Badge', 'Next'], v = {}, any = false;
    for (var i = 0; i < ids.length; i++){
      var el = document.getElementById(pfx + ids[i]);
      var val = el ? (el.value || '').trim() : '';
      if (val) any = true;
      v[ids[i].toLowerCase()] = val;
    }
    return any ? v : null;
  }
  /* 读详情规则（全空返回 null） */
  function readDetailRule(){
    var map = { sfRdName: 'name', sfRdCover: 'cover', sfRdDesc: 'desc',
                sfRdTypeName: 'typeName', sfRdYear: 'year', sfRdArea: 'area',
                sfRdDirector: 'director', sfRdActor: 'actors',
                sfRdEpList: 'episodeList', sfRdEpName: 'episodeName',
                sfRdEpUrl: 'episodeUrl', sfRdPlayUrl: 'playUrl',
                sfRdLineList: 'lineList', sfRdLineName: 'lineName',
                sfRdLineEp: 'lineEpisodes', sfRdPlayExtract: 'playExtract',
                sfRdPlayPage: 'playPage' };
    var v = {}, any = false;
    for (var id in map){
      if (!map.hasOwnProperty(id)) continue;
      var el = document.getElementById(id);
      var val = el ? (el.value || '').trim() : '';
      if (val) any = true;
      v[map[id]] = val;
    }
    return any ? v : null;
  }

  function saveSrcForm(){
    var g = function(id){ var el = document.getElementById(id); return el ? (el.value || '').trim() : ''; };
    var name = g('sfName');
    var engine = normEngine(g('sfEngine'));
    var searchUrl = g('sfSearch'), listUrl = g('sfList'), detailUrl = g('sfDetail');
    var catStr = g('sfCats'), headers = g('sfHeaders'), map = g('sfMap');
    var baseUrl = g('sfBase');
    var minIntervalMs = parseInt(String(g('sfInterval') || '').trim(), 10);
    if (isNaN(minIntervalMs) || minIntervalMs < 0) minIntervalMs = 0;
    if (minIntervalMs > 60000) minIntervalMs = 60000;
    var cvm = coverModesFromForm();
    var cs = g('sfCharset') || 'utf-8';
    var jsUnwrap = g('sfJsUnwrap') === '1';
    var isRule = isRuleEngine(engine);

    /* ---- 校验 ---- */
    if (!name){ setStatus('请填写源名称', true); return; }
    if (!searchUrl && !listUrl){ setStatus('搜索地址与分类地址至少填一个', true); return; }
    if (searchUrl && searchUrl.indexOf('{keyword}') < 0 && searchUrl.indexOf('{{keyword}}') < 0){
      setStatus('搜索地址需包含 {keyword} 占位符', true); return;
    }
    if (searchUrl && !/^https?:\/\//i.test(searchUrl)){ setStatus('地址需以 http(s):// 开头', true); return; }
    if (listUrl && !/^https?:\/\//i.test(listUrl)){ setStatus('地址需以 http(s):// 开头', true); return; }
    if (baseUrl && !/^https?:\/\//i.test(baseUrl)){
      setStatus('基础地址需以 http(s):// 开头（例如 https://www.xxx.com，不要带路径）', true); return;
    }
    if (baseUrl){ baseUrl = baseUrl.replace(/\/+$/, ''); }
    if (engine === 'json-flex' && map.indexOf('=') < 0){
      setStatus('自定义 JSON 需填写字段映射（至少 list= 或 detail=）', true); return;
    }
    var rs = null, rc = null, rd = null;
    if (isRule){
      rs = readRule('sfRs'); rc = readRule('sfRc'); rd = readDetailRule();
      if (searchUrl && (!rs || !rs.list)){
        setStatus('搜索结果需要「列表项容器」规则（可点一键填充模板）', true); return;
      }
      if (listUrl && (!rc || !rc.list) && (!rs || !rs.list)){
        setStatus('分类列表需要「列表项容器」规则', true); return;
      }
      if (rs && !rs.link && !rs.name){
        setStatus('列表规则至少要填「标题」或「详情链接」', true); return;
      }
    }

    var cats = {}, parts = catStr ? catStr.split(',') : [];
    for (var i = 0; i < parts.length; i++){
      var kv = parts[i].split('=');
      if (kv.length !== 2) continue;
      var kk = (kv[0] || '').trim(), vv = (kv[1] || '').trim();
      if (kk && vv) cats[kk] = vv;
    }

    var list = loadCustomSources();
    var done = false;
    if (smEditing){
      for (var j = 0; j < list.length; j++){
        if (list[j].id === smEditing){
          list[j].name = name; list[j].searchUrl = searchUrl; list[j].listUrl = listUrl;
          list[j].baseUrl = baseUrl; list[j].coverMode = cvm.global;
          list[j].cvSearch = cvm.search; list[j].cvCat = cvm.cat; list[j].cvDetail = cvm.detail;
          list[j].detailUrl = detailUrl; list[j].headers = headers; list[j].cats = cats;
          list[j].minIntervalMs = minIntervalMs;
          list[j].engine = engine; list[j].type = engine; list[j].map = map;
          list[j].cs = isRule ? cs : ''; list[j].jsUnwrap = isRule ? jsUnwrap : false;
          list[j].rs = rs; list[j].rc = rc; list[j].rd = rd;
          done = true; break;
        }
      }
    }
    if (!done){
      list.push({
        id: 'src_' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36),
        name: name, kind: 'movie', engine: engine, builtin: false, enabled: true,
        /* b205：新建源默认启用，给它一个启用时间戳，否则排序时会被当成「最老」
           排到所有已启用源前面 —— 但用户看到的是列表末尾多了一条新源。 */
        enabledAt: Date.now(),
        type: engine, searchUrl: searchUrl, listUrl: listUrl, baseUrl: baseUrl, coverMode: cvm.global,
        cvSearch: cvm.search, cvCat: cvm.cat, cvDetail: cvm.detail,
        detailUrl: detailUrl, headers: headers, cats: cats, map: map, minIntervalMs: minIntervalMs,
        cs: isRule ? cs : '', jsUnwrap: isRule ? jsUnwrap : false, rs: rs, rc: rc, rd: rd
      });
    }
    saveCustomSources(list);
    formSnap = null;   /* b209：已保存，清掉脏检查基准，退出时不再弹确认 */
    smMode = 'list'; __store.set('smEditing', null);
    renderSrcMgr();
    setStatus('已保存源：' + name + (isRule ? '（点「测试」验证规则）' : ''));
  }


  /* ===== 导入：源类型识别与字段搬运（b55）=====
     旧实现把「非 json-flex」一律写成 apple-cms，并且只搬运地址类字段，
     cs / rs / rc / rd / 封面模式等全部丢失，导致「导出 → 导入」后
     自定义网页源（html-rule）退化成苹果 CMS、规则为空。
     现按 engine → type → t（后端 wire）→ e（后端 wire）依次识别，
     兼容紧凑字段名，且只覆盖配置里实际给出的项。 */
  function importStr(v){
    if (v == null) return '';
    if (typeof v === 'object') return '';
    return String(v).trim();
  }
  /* 源类型识别：兼容 4 类引擎名，以及后端 wire 取值（t=html_web|json，e=apple-cms|json-flex） */
  function importEngineOf(s){
    var cands = [s.engine, s.type, s.t, s.e], i, k;
    for (i = 0; i < cands.length; i++){
      var v = importStr(cands[i]).toLowerCase();
      if (!v) continue;
      if (v === 'html_web' || v === 'html-web' || v === 'html') return 'html-rule';
      if (v === 'json-rule' || v === 'json_rule' || v === 'json') return 'json-rule';
      if (v === 'json-flex' || v === 'json_flex' || v === 'flex') return 'json-flex';
      if (v === 'apple-cms' || v === 'apple_cms' || v === 'applecms' || v === 'cms') return 'apple-cms';
      for (k = 0; k < ENGINES.length; k++) if (ENGINES[k][0] === v) return v;
    }
    return '';   /* 配置里完全没声明引擎：返回空串，由调用方决定沿用原值还是回落 apple-cms */
  }
  /* 规则对象清洗：非空对象保留（值统一转字符串），全空返回 null */
  function importRuleObj(v){
    if (!v || typeof v !== 'object' || v.length !== undefined) return null;
    var o = {}, any = false;
    for (var k in v){
      if (!v.hasOwnProperty(k)) continue;
      var vv = importStr(v[k]);
      o[k] = vv;
      if (vv) any = true;
    }
    return any ? o : null;
  }
  /* 分类映射：对象原样取值，或 "20=动作,21=喜剧" 字符串 */
  function importCats(v){
    var out = {}, k, i;
    if (v && typeof v === 'object' && v.length === undefined){
      for (k in v){ if (v.hasOwnProperty(k)){ var a = importStr(v[k]); if (a) out[k] = a; } }
      return out;
    }
    var str = importStr(v), parts = str ? str.split(',') : [];
    for (i = 0; i < parts.length; i++){
      var kv = parts[i].split('=');
      if (kv.length !== 2) continue;
      var kk = importStr(kv[0]), vv = importStr(kv[1]);
      if (kk && vv) out[kk] = vv;
    }
    return out;
  }
  function importHasKey(o){
    for (var k in o){ if (o.hasOwnProperty(k)) return true; }
    return false;
  }

  /**
   * @param rawOverride 外部传入的配置文本（「打开方式」导入用）。
   *                    为空时从 #smText 读 —— 那个 textarea 只在源管理页渲染后才存在，
   *                    而外部 Intent 可能在任何页面到达，所以必须能直接传文本进来。
   */
  function doImportSources(rawOverride){
    var msg = document.getElementById('smImpMsg');
    var raw = (typeof rawOverride === 'string')
      ? rawOverride.trim()
      : ((document.getElementById('smText') || {}).value || '').trim();
    var arr = null;
    try {
      var o = JSON.parse(raw);
      if (o && o.length !== undefined) arr = o;
      else if (o && typeof o === 'object'){
        /* 兼容 {"sources":[...]} / {"list":[...]} 这类外壳（第三方分享的配置） */
        if (o.sources && o.sources.length !== undefined) arr = o.sources;
        else if (o.list && o.list.length !== undefined) arr = o.list;
        else arr = [o];
      }
    } catch (e) { arr = null; }
    if (!arr || !arr.length){ if (msg) msg.textContent = '✗ JSON 解析失败，请检查内容'; return; }

    var list = loadCustomSources(), added = 0, upd = 0, ruleEmpty = 0;
    for (var i = 0; i < arr.length; i++){
      var s = arr[i];
      if (!s || typeof s !== 'object') continue;
      var name = importStr(s.name) || importStr(s.n);
      /* 兼容后端紧凑字段：n=name / s=searchUrl / l=listUrl / d=detailUrl / b=baseUrl / m=map */
      var su = importStr(s.searchUrl) || importStr(s.s);
      var lu = importStr(s.listUrl) || importStr(s.l);
      if (!name || (!su && !lu)) continue;

      var sid = (s.id && /^src_/.test(s.id)) ? s.id : '';
      var at = -1;
      if (sid){ for (var j = 0; j < list.length; j++){ if (list[j].id === sid){ at = j; break; } } }
      /* 未声明引擎时：同 id 覆盖沿用原引擎，新建才回落 apple-cms */
      var ie = importEngineOf(s) || ((at >= 0 && list[at].engine) ? normEngine(list[at].engine) : 'apple-cms');
      var isRule = isRuleEngine(ie);

      /* 新建条目给默认值；同 id 覆盖时以原条目为底，未出现的配置保留 */
      var item = {};
      if (at >= 0){
        for (var k0 in list[at]){ if (list[at].hasOwnProperty(k0)) item[k0] = list[at][k0]; }
      } else {
        item = {
          id: sid || ('src_' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36)),
          kind: 'movie', builtin: false, enabled: true, cats: {}, map: '',
          searchUrl: '', listUrl: '', detailUrl: '', baseUrl: '', headers: '',
          coverMode: 'rel', cvSearch: '', cvCat: '', cvDetail: '', cs: '', jsUnwrap: false,
          minIntervalMs: 0,
          rs: null, rc: null, rd: null
        };
      }

      item.name = name;
      item.engine = ie;
      item.type = ie;
      item.kind = 'movie';
      item.builtin = false;
      if (su) item.searchUrl = su;
      if (lu) item.listUrl = lu;
      var dv = importStr(s.detailUrl) || importStr(s.d);
      if (dv) item.detailUrl = dv;
      var bv = (importStr(s.baseUrl) || importStr(s.b)).replace(/\/+$/, '');
      if (bv) item.baseUrl = bv;
      var hv = (typeof s.headers === 'string') ? s.headers : ((typeof s.h === 'string') ? s.h : '');
      if (hv.trim()) item.headers = hv.trim();
      var mv = (typeof s.map === 'string') ? s.map : ((typeof s.m === 'string') ? s.m : '');
      if (mv) item.map = mv;

      var cats = importCats(s.cats != null ? s.cats : s.cat);
      if (importHasKey(cats)) item.cats = cats;

      if (s.enabled !== undefined && s.enabled !== null){
        var ev = s.enabled;
        item.enabled = !(ev === false || ev === 0 || importStr(ev).toLowerCase() === 'false');
      }
      /* b205：导入的源也要有启用时间戳，否则排序时按 0 处理会被顶到最前面，
         与「新导入的源出现在列表末尾」的直觉相反。 */
      if (item.enabled !== false) item.enabledAt = Date.now();

      /* 封面地址类型：全局 cv 与分区块 cvs/cvc/cvd */
      var gcv = (importStr(s.coverMode) || importStr(s.cv)).toLowerCase();
      if (gcv === 'abs' || gcv === 'rel') item.coverMode = gcv;
      var v1 = (importStr(s.cvSearch) || importStr(s.cvs)).toLowerCase();
      if (v1 === 'abs' || v1 === 'rel') item.cvSearch = v1;
      var v2 = (importStr(s.cvCat) || importStr(s.cvc)).toLowerCase();
      if (v2 === 'abs' || v2 === 'rel') item.cvCat = v2;
      var v3 = (importStr(s.cvDetail) || importStr(s.cvd)).toLowerCase();
      if (v3 === 'abs' || v3 === 'rel') item.cvDetail = v3;

      /* 请求间隔：兼容长键 minIntervalMs 与 wire 短键 mi；夹到 0~60000（与表单 / 后端同一上限）。
         以前没搬这一项 —— 导出里带着、导入后却归零，「限速防 403」等于白配。 */
      var ivRaw = (s.minIntervalMs !== undefined && s.minIntervalMs !== null)
        ? s.minIntervalMs : s.mi;
      if (ivRaw !== undefined && ivRaw !== null && importStr(ivRaw) !== ''){
        var iv = parseInt(importStr(ivRaw), 10);
        if (!isNaN(iv)) item.minIntervalMs = Math.max(0, Math.min(60000, iv));
      }

      if (isRule){
        /* JS 套壳还原开关：兼容长键 jsUnwrap 与 wire 短键 ju */
        var juRaw = (s.jsUnwrap !== undefined && s.jsUnwrap !== null) ? s.jsUnwrap : s.ju;
        if (juRaw !== undefined && juRaw !== null){
          item.jsUnwrap = !(juRaw === false || juRaw === 0 || importStr(juRaw).toLowerCase() === 'false');
        }
        var ncs = importStr(s.cs) || importStr(s.charset);
        if (ncs) item.cs = ncs;
        else if (!item.cs) item.cs = 'utf-8';
        var nrs = importRuleObj(s.rs || s.searchRule);
        var nrc = importRuleObj(s.rc || s.catRule);
        var nrd = importRuleObj(s.rd || s.detailRule);
        if (nrs) item.rs = nrs;
        if (nrc) item.rc = nrc;
        if (nrd) item.rd = nrd;
        if (!item.rs && !item.rc && !item.rd) ruleEmpty++;
      } else {
        /* 非规则引擎不带规则（与表单保存一致） */
        item.cs = '';
        item.jsUnwrap = false;
        item.rs = null;
        item.rc = null;
        item.rd = null;
      }

      if (at >= 0){ list[at] = item; upd++; } else { list.push(item); added++; }
    }
    if (!added && !upd){
      if (msg) msg.textContent = '✗ 没有可导入的源（需含 name 与 searchUrl / listUrl）';
      /* 外部导入时 msg 为 null，需要调用方拿到结果自行提示 */
      return { ok: false, added: 0, updated: 0, msg: '没有可导入的源（需含名称与地址）' };
    }
    saveCustomSources(list);
    var tail = ruleEmpty ? ('；其中 ' + ruleEmpty + ' 个规则源规则为空，请开「编辑」补齐') : '';
    if (msg) msg.textContent = '✓ 导入完成：新增 ' + added + ' 个，更新 ' + upd + ' 个' + tail;
    setStatus('导入完成：新增 ' + added + ' 个' + tail);
    return { ok: true, added: added, updated: upd, msg: tail };
  }

  /* ---------- 源连通性测试：调后端探针，结果记在 smTest 上就地渲染 ---------- */
  /* 测试分类规则用的分类值：取该源已映射的第一个分类（按 20/21/22/23 顺序，与首页影视栏一致）。
     苹果CMS 分类接口必须带 t=分类，不带分类值无法验证分类地址与分类规则。 */
  function firstCatValue(s){
    var cats = (s && s.cats) ? s.cats : {};
    var order = ['20', '21', '22', '23'], i;
    for (i = 0; i < order.length; i++){
      if (cats[order[i]]) return String(cats[order[i]]);
    }
    for (var k in cats){
      if (cats.hasOwnProperty(k) && cats[k]) return String(cats[k]);
    }
    return '';
  }
  function probeUrlOf(s, only){
    var u = '/api/gen/probe?src=' + encodeURIComponent(genSrcParam(s));
    var cv = firstCatValue(s);
    if (cv) u += '&category=' + encodeURIComponent(cv);
    var kw = (s && smTestKw[s.id]) ? String(smTestKw[s.id]) : '';
    if (kw) u += '&keyword=' + encodeURIComponent(kw);
    if (only) u += '&only=' + encodeURIComponent(only);
    return u;
  }
  /* 分段名（用于按钮高亮与提示文案） */
  function probeSegName(only){
    if (only === 'search') return '搜索';
    if (only === 'cat') return '分类';
    if (only === 'detail') return '详情';
    return '搜索 / 分类 / 详情';
  }

  /* 点击「测试」：弹出悬浮窗展示结果（不再内联展开卡片，2025 交互调整） */
  function runSrcTest(id){
    var s = findSource(id);
    if (!s) return;
    var only = smTestOnly[id] || '';
    smTest[id] = { testing: true, only: only };
    var html =
      '<div class="sm-kwrow">' +
        '<input id="smProbeKw" placeholder="测试影片名（留空=电影）" value="' +
          esc(smTestKw[id] || '') + '">' +
        '<button id="smProbeAll" class="pri" type="button">全测</button>' +
      '</div>' +
      '<div class="sm-segrow">' +
        '<button type="button" data-only="search"' + (only === 'search' ? ' class="on"' : '') + '>测搜索</button>' +
        '<button type="button" data-only="cat"' + (only === 'cat' ? ' class="on"' : '') + '>测分类</button>' +
        '<button type="button" data-only="detail"' + (only === 'detail' ? ' class="on"' : '') + '>测详情</button>' +
      '</div>' +
      '<div class="sm-purl" id="smProbeUrl">探针地址：' + esc(probeUrlOf(s, only)) + '</div>' +
      '<div id="smProbeBody">' + probeBodyHtml(smTest[id], id) + '</div>' +
      '<div class="dlg-acts">' +
        '<button id="smProbeAgain" class="pri" type="button">重新测试</button>' +
        '<button id="smProbeCopy" type="button">复制结果</button>' +
      '</div>';
    openDlg('源测试 · ' + (s.name || '未命名源'), html);
    var kwEl = document.getElementById('smProbeKw');
    if (kwEl){
      kwEl.addEventListener('input', function(){ smTestKw[id] = kwEl.value || ''; });
    }
    var allEl = document.getElementById('smProbeAll');
    if (allEl) allEl.onclick = function(){ startSrcProbe(id, ''); };
    var segEls = document.querySelectorAll('.sm-segrow [data-only]');
    for (var i = 0; i < segEls.length; i++){
      segEls[i].onclick = (function(el){
        return function(){ startSrcProbe(id, el.getAttribute('data-only') || ''); };
      })(segEls[i]);
    }
    var again = document.getElementById('smProbeAgain');
    if (again) again.onclick = function(){ startSrcProbe(id, smTestOnly[id] || ''); };
    var cp = document.getElementById('smProbeCopy');
    if (cp) cp.onclick = function(){
      var t = smTest[id];
      if (!t || t.testing){ setStatus('测试尚未结束', true); return; }
      elogCopy(probeCopyText(s, t), '测试结果已复制');
    };
    startSrcProbe(id, only);
  }

  /* 刷新弹窗内的结果区；弹窗已被关闭时静默丢弃结果 */
  function updateProbeBody(t, id){
    var el = document.getElementById('smProbeBody');
    if (el) setHtml(el, probeBodyHtml(t, id), '11-sm-backup:258');
  }

  /* 探针请求：搜索 / 分类 / 详情 三段结果统一写进弹窗 */
  function startSrcProbe(id, only){
    var s = findSource(id);
    if (!s) return;
    var seg = only || '';
    /* 节流：同一源同一分段 1.2s 内重复点「测试」忽略（探针最长 45s，重复点会叠请求） */
    if (!reqGate('probe', 1200, id + '|' + (seg || 'all'))) return;
    smTestOnly[id] = seg;
    smTest[id] = { testing: true, only: seg };
    var uEl = document.getElementById('smProbeUrl');
    if (uEl) uEl.textContent = '探针地址：' + probeUrlOf(s, seg);
    var segEls = document.querySelectorAll('.sm-segrow [data-only]');
    for (var si = 0; si < segEls.length; si++){
      segEls[si].classList.toggle('on', segEls[si].getAttribute('data-only') === seg);
    }
    updateProbeBody(smTest[id], id);
    var t0 = Date.now();
    var xhr = new XMLHttpRequest();
    try { xhr.open('GET', probeUrlOf(s, seg), true); } catch (e) {
      smTest[id] = { ok: false, msg: '无法发起请求', costMs: 0, only: seg };
      updateProbeBody(smTest[id], id);
      return;
    }
    xhr.timeout = 45000;
    xhr.onreadystatechange = function(){
      if (xhr.readyState !== 4) return;
      var r = null;
      try { r = JSON.parse(xhr.responseText || '{}'); } catch (e) { r = null; }
      if (!r){
        smTest[id] = { ok: false, msg: '响应无法解析', costMs: Date.now() - t0 };
      } else {
        smTest[id] = {
          ok: !!r.ok,
          msg: r.message || '',
          costMs: (r.costMs === undefined || r.costMs === null) ? (Date.now() - t0) : r.costMs,
          count: r.count || 0,
          episodes: r.episodes || 0,
          only: r.only || seg,
          search: r.search || null,
          category: r.category || null,
          detail: r.detail || null
        };
      }
      updateProbeBody(smTest[id], id);
      setStatus(smTest[id].ok ? ('源可用：' + s.name) : ('源不可用：' + s.name), !smTest[id].ok);
    };
    xhr.ontimeout = function(){
      smTest[id] = { ok: false, msg: '请求超时', costMs: Date.now() - t0 };
      updateProbeBody(smTest[id], id);
      setStatus('测试超时：' + s.name, true);
    };
    try { xhr.send(); } catch (e) {
      smTest[id] = { ok: false, msg: '发送失败', costMs: 0 };
      updateProbeBody(smTest[id], id);
    }
  }

  /* 复制用纯文本：三段摘要 + 实际请求地址 + 前若干条目 */
  function probeCopyText(s, t){
    var L = [], i, j, k;
    L.push('源：' + (s.name || '') + '  id=' + (s.id || '') +
           (s.builtin ? ' · 内置' : ' · 自定义') + '  引擎=' + (s.engine || 'generic'));
    L.push('探针地址：' + probeUrlOf(s));
    var segs = [['搜索', t.search, false], ['分类', t.category, false], ['详情', t.detail, true]];
    for (i = 0; i < segs.length; i++){
      var nm = segs[i][0], sec = segs[i][1], isDetail = segs[i][2];
      if (!sec) continue;
      if (sec.skipped){ L.push(nm + '：未配置（跳过）'); continue; }
      L.push(nm + '：' + (sec.ok ? '正常' : '失败') +
             (sec.costMs ? (' · ' + sec.costMs + 'ms') : '') +
             (sec.count ? (' · ' + sec.count + ' 条') : '') +
             (sec.episodes ? (' · ' + sec.episodes + ' 集') : ''));
      if (sec.url) L.push('  地址：' + sec.url);
      if (sec.error) L.push('  错误：' + sec.error);
      var rs = sec.rules || [];
      for (var q = 0; q < rs.length; q++){
        var rr = rs[q] || {};
        L.push('  规则 ' + (rr.label || rr.key || '') +
               (rr.rule ? ('「' + rr.rule + '」') : '') +
               ' → ' + (rr.ok ? (rr.value || '（空）') : ('✗ ' + (rr.value || '未取到'))));
      }
      if (isDetail && sec.playDiag){
        var pd = sec.playDiag;
        L.push('  二级解析：' + (pd.ok ? ('✓ ' + (pd.real || ''))
                                     : ('✗ ' + (pd.error || '未解析出播放地址'))) +
               (pd.playPage ? ('  模板=' + pd.playPage) : '') +
               (pd.playExtract ? ('  规则=' + pd.playExtract) : ''));
      }
      if (isDetail){
        var meta = [];
        if (sec.name) meta.push('标题=' + sec.name);
        if (sec.typeName) meta.push('类型=' + sec.typeName);
        if (sec.year) meta.push('年份=' + sec.year);
        if (sec.area) meta.push('地区=' + sec.area);
        if (sec.director) meta.push('导演=' + sec.director);
        if (sec.actor) meta.push('演员=' + sec.actor);
        if (meta.length) L.push('  元信息：' + meta.join('，'));
        var lines = sec.lines || [];
        for (j = 0; j < lines.length; j++){
          var ln = lines[j] || {}, eps = ln.episodes || [];
          L.push('  ' + (ln.line || ('线路' + (j + 1))) + ' · ' + eps.length + ' 集');
          for (k = 0; k < eps.length && k < 3; k++){
            var e = eps[k] || {};
            L.push('    ' + (e.label || ('第' + (k + 1) + '集')) + ' → ' + (e.url || ''));
          }
          if (eps.length > 3) L.push('    … 其余 ' + (eps.length - 3) + ' 集省略');
        }
      } else {
        var items = sec.items || [];
        for (j = 0; j < items.length && j < 5; j++){
          var it = items[j] || {};
          L.push('  ' + (j + 1) + '. ' + (it.name || '（无标题）') +
                 (it.remarks ? ('  ' + it.remarks) : '') +
                 (it.pic ? ('  图：' + it.pic) : '') +
                 (it.id ? ('  #' + it.id) : ''));
        }
        if (items.length > 5) L.push('  … 其余 ' + (items.length - 5) + ' 条省略');
      }
    }
    return L.join('\n');
  }

  /* 仅重绘列表区（搜索/筛选/测试结果就地刷新，不打断输入焦点） */
  /* 只刷新固定区里的统计数字，不重建搜索框/筛选按钮。
     搜索框正在输入时若整个 #srcHead 重绘，输入框节点被替换，
     焦点与光标位置都会丢（表现为「打字打到一半跳走」）。 */
  function refreshSrcStats(){
    if (!srcHeadEl || smMode !== 'list') return;
    var oldBox = srcHeadEl.querySelector('.sm-stats');
    if (!oldBox) return;
    var tmp = document.createElement('div');
    setHtml(tmp, srcStatsHtml(), '11-sm-backup:392');
    var newBox = tmp.firstElementChild;
    if (newBox) oldBox.parentNode.replaceChild(newBox, oldBox);
  }

  function renderSrcListOnly(skipStats){
    /* 统计卡（全部/启用/停用/激活/自定义）随开关/筛选变化，只替换那一块，
       搜索框保持原节点不动，输入焦点不丢。
       b367（性能）：skipStats = 只是搜索词变了 —— 统计数（总数 / 启用 / 停用 /
       激活）跟搜索无关，没道理每敲一个字就重建那 4 张统计卡（它们也带阴影，
       重建就是一次重绘）。 */
    if (!skipStats) refreshSrcStats();
    var box = document.getElementById('smListBox');
    if (box){ setHtml(box, srcListBoxHtml(), '11-sm-backup:402'); }
    /* 批量条在独立 fixed 宿主里，勾选/取消时重绘（事件在 renderSelBar 内就地绑定） */
    renderSelBar();
    bindSrcCards();
    renderSmMenuHost();
  }

  /* ---------- 卡片区事件 ---------- */
  function bindSrcCards(){
    var root = document.getElementById('smListBox');
    if (!root) return;
    var useEls = root.querySelectorAll('[data-use]');
    for (var k = 0; k < useEls.length; k++){
      useEls[k].addEventListener('click', (function(el){
        return function(){
          /* 无论替换成功还是被拒绝，都重绘一次，保证白边框与集合状态一致 */
          onSrcCardTap(el.getAttribute('data-use'));
          renderSrcMgr();
        };
      })(useEls[k]));
    }
    /* 激活按钮：多选不互斥，至少保留一个 */
    var acEls = root.querySelectorAll('[data-srcact]');
    for (var ai = 0; ai < acEls.length; ai++){
      acEls[ai].addEventListener('click', (function(el){
        return function(ev){
          if (ev && ev.stopPropagation) ev.stopPropagation();
          var id = el.getAttribute('data-srcact');
          var r = toggleSrcActive(id);
          if (r === null) return;   /* 被拒绝（至少保留一个），提示已由 toggleSrcActive 给出 */
          var s2 = findSource(id);
          setStatus((r ? '已激活：' : '已取消激活：') + (s2 ? s2.name : id) +
            '（当前激活 ' + activeSrcIds().length + ' 个源）');
          __store.set('smDelPending', null);
          renderSrcMgr();
        };
      })(acEls[ai]));
    }
    var tsEls = root.querySelectorAll('[data-test]');
    for (var n = 0; n < tsEls.length; n++){
      tsEls[n].addEventListener('click', (function(el){
        return function(){ runSrcTest(el.getAttribute('data-test')); };
      })(tsEls[n]));
    }
    var tgEls = root.querySelectorAll('[data-tg]');
    for (var m = 0; m < tgEls.length; m++){
      tgEls[m].addEventListener('change', (function(el){
        return function(){
          var id = el.getAttribute('data-tg');
          var want = !!el.checked;
          /* b206：记录切换前的可用性，只在「有源 <-> 无源」真正翻转时才刷新搜索入口。
             每次启停都调 applySrcGate 是浪费：绝大多数切换（比如 5 个源里停用 1 个）
             可用性根本没变，不需要动 DOM。 */
          var _wasOn = hasEnabledSource();
          setSrcOn(id, want);
          var _nowOn = hasEnabledSource();
          var s = findSource(id);
          setStatus(s ? (want ? ('已启用：' + s.name) : ('已停用：' + s.name)) : '已更新');
          __store.set('smDelPending', null);
          if (_wasOn !== _nowOn){ try { applySrcGate(); } catch (e) {} }
          renderSrcMgr();
        };
      })(tgEls[m]));
    }
    /* 多选复选框：勾选后出现批量操作条 */
    var pkEls = root.querySelectorAll('[data-pick]');
    for (var y = 0; y < pkEls.length; y++){
      pkEls[y].addEventListener('change', (function(el){
        return function(){
          var id = el.getAttribute('data-pick');
          if (el.checked) smPicked[id] = true; else delete smPicked[id];
          if (smBulkAsk) smBulkAsk = false;
          /* 只刷新「导出(N)」文案与列表，不整页重绘：
             整页重绘会让列表轻微跳动，且与勾选这种高频操作不匹配。 */
          refreshSrcChips();
        };
      })(pkEls[y]));
    }
    /* 「更多」更多：展开 / 收起菜单（测试、删除） */
    var moEls = root.querySelectorAll('[data-more]');
    for (var x = 0; x < moEls.length; x++){
      moEls[x].addEventListener('click', (function(el){
        return function(ev){
          if (ev && ev.stopPropagation) ev.stopPropagation();
          var id = el.getAttribute('data-more');
          /* 再点同一个 更多 = 收起；点另一个 更多 = 换到那一个（页头菜单同时收起） */
          __store.set('smMenuId', (smMenuId === id && !smHeadMenu) ? null : id);
          smHeadMenu = false;
          __store.set('smDelPending', null);
          renderSrcMgr();
        };
      })(moEls[x]));
    }
    var edEls = root.querySelectorAll('[data-edit]');
    for (var q = 0; q < edEls.length; q++){
      edEls[q].addEventListener('click', (function(el){
        return function(){
          __store.set('smEditing', el.getAttribute('data-edit')); __store.set('smDelPending', null);
          smMode = 'form'; renderSrcMgr();
        };
      })(edEls[q]));
    }
    /* 「删除 / 确认删除 / 取消」以及「源信息 / 测试」按钮都只存在于 更多 浮层菜单里，
       由 bindSmHost() 统一绑定（见 renderSmMenuHost）。 */
  }

  /* ---------- 页面级事件（操作栏 / 搜索 / 筛选） ---------- */
  function bindSrcMgr(){
    /* 批量操作条：渲染到独立 fixed 宿主（事件在 renderSelBar 内绑定） */
    renderSelBar();
    /* 导入方式一的浏览器兜底：<input type=file> 选中后读文本再走同一条导入管线 */
    var fiEls = srcBodyEl.querySelectorAll('#smFile');
    for (var fi = 0; fi < fiEls.length; fi++){
      fiEls[fi].addEventListener('change', function(ev){
        var f = ev.target && ev.target.files ? ev.target.files[0] : null;
        if (!f) return;
        if (f.size > 8 * 1024 * 1024){ smMsg('✗ 文件过大（>8MB）'); return; }
        try {
          var rd = new FileReader();
          rd.onload = function(){
            var ta = document.getElementById('smText');
            if (ta) ta.value = String(rd.result || '');
            doImportSources();
          };
          rd.onerror = function(){ smMsg('✗ 读取文件失败'); };
          rd.readAsText(f, 'utf-8');
        } catch (e){ smMsg('✗ 当前环境不支持读取文件'); }
      });
    }
    /* data-act 按钮分布在固定区（#smHelpBtn 更多、clrq 清空）和滚动区（菜单项），
       统一在整页 #pageSrc 里查，避免固定区里的按钮漏绑。 */
    var actRoot = document.getElementById('pageSrc') || srcBodyEl;
    var actEls = actRoot.querySelectorAll('[data-act]');
    for (var i = 0; i < actEls.length; i++){
      actEls[i].addEventListener('click', (function(el){
        return function(){ runSmAct(el.getAttribute('data-act')); };
      })(actEls[i]));
    }
    /* 点浮层菜单与触发按钮以外的任意位置：收起菜单（只刷列表区，不打断输入焦点） */
    if (!window.__smDocBound){
      window.__smDocBound = true;
      document.addEventListener('click', function(ev){
        if (!(smMenuId || smHeadMenu || smDelPending)) return;
        var t = ev.target;
        if (t && t.closest && (t.closest('.sm-menu') || t.closest('[data-more]') || t.closest('#smHelpBtn'))) return;
        __store.set('smMenuId', null); smHeadMenu = false; __store.set('smDelPending', null);
        renderSrcListOnly();
      });
    }
    /* 筛选按钮在固定区 #srcHead 里（不在 srcBodyEl），绑定范围必须跟着改 */
    var fltRoot = srcHeadEl || srcBodyEl;
    var fltEls = fltRoot ? fltRoot.querySelectorAll('[data-flt]') : [];
    for (var f = 0; f < fltEls.length; f++){
      fltEls[f].addEventListener('click', (function(el){
        return function(){
          smFilter = el.getAttribute('data-flt');
          var cs = fltRoot.querySelectorAll('[data-flt]');
          for (var j = 0; j < cs.length; j++) cs[j].classList.toggle('on', cs[j] === el);
          renderSrcListOnly();
        };
      })(fltEls[f]));
    }
    bindSrcXsel();
    /* b367（性能）：搜索框原来「每按一个键 = 整张列表重建一次」。
       中文输入法组字（composition）期间每敲一个拼音字母都会触发 input 事件
       —— "yingshi" 就是 7 次；每次都 innerHTML 重建整张列表（12 张卡 ≈ 190 个
       节点）＋重新绑定约 50 个监听器，玻璃风格下新建的卡片还要各自重栅格化阴影。
       而此刻键盘正在做上滑动画（adjustResize 每帧改窗口高度 → 整页重栅格），
       两件事叠在一起就是用户看到的掉帧。
       现在：组字期间完全不重绘（等 compositionend 一次性重建），
       非组字输入按 120ms 合并 —— 停下来才重建一次。 */
    var se = document.getElementById('smSearch');
    if (se){
      var smSearchTimer = 0, smComposing = false;
      function smSearchLater(ms){
        if (smSearchTimer) clearTimeout(smSearchTimer);
        smSearchTimer = setTimeout(function(){
          smSearchTimer = 0;
          renderSrcListOnly(true);   /* true = 只有搜索词变了，统计卡不用重建 */
        }, ms);
      }
      se.addEventListener('compositionstart', function(){ smComposing = true; });
      se.addEventListener('compositionend', function(){
        smComposing = false;
        /* 这里必须自己也取一次值：Chromium 在 compositionend 之后通常还会再发一个
           input，但个别 WebView 不发 —— 那就没有 input 去更新 smQuery，
           列表会停在拼音上（探针模拟时踩到过）。 */
        smQuery = se.value || '';
        smSearchLater(0);
      });
      se.addEventListener('input', function(){
        /* 状态立即跟上：整页重绘时输入框的 value 取自 smQuery，晚一步会跳回旧值 */
        smQuery = se.value || '';
        if (smComposing) return;     /* 组字中：等 compositionend 再重建 */
        smSearchLater(120);
      });
    }
    /* b207：源类型已改为自定义下拉（隐藏 input + 按钮 + 浮层），
       不再有 <select> 的 change 事件。绑定挪到 09-category.js 的表单渲染处。 */
    bindSrcCards();
  }

function drawerItemHtml(it, kind, showTags){
    var cover = it.pic
      ? '<img src="' + esc(absPic(it.pic, it.srcId, 'detail')) + '" onerror="this.style.display=\'none\'">'
      : icon('movie');
    var sub = (it.sub || '') + (it.time ? ((it.sub ? ' · ' : '') + fmtWhen(it.time)) : '');
    /* b199：收藏卡片上标出「更新 N 集」（需求：追剧更新后一眼能看出哪部有更新）。
       只对影视收藏显示（历史记录没有 newEp 概念，showTags 已能区分），
       且只显示增量，不挤占下面一行标签的位置 —— 放在副标题行尾，跟着 sub 一起省略。 */
    var upd = '';
    if (showTags && it.newEp){
      /* b204：newEp 可为负（源站集数减少），显示「-N 集」提示用户内容变少了。
         为 0 或未定义时不显示 —— 卡片上不需要「更新 0 集」这种噪音。 */
      upd = it.newEp > 0
        ? '<span class="hupd">更新 ' + it.newEp + ' 集</span>'
        : '<span class="hupd hupd-down">减少 ' + Math.abs(it.newEp) + ' 集</span>';
    }
    /* 收藏条目显示标签（b184）。历史记录没有标签概念，showTags 控制不渲染。 */
    var tagHtml = '';
    if (showTags){
      var ts = normFavTags(it.tags);
      for (var ti = 0; ti < ts.length; ti++){
        tagHtml += '<span class="hitem-tag">' + esc(ts[ti]) + '</span>';
      }
    }
    /* 播放进度：进度条 + 百分比 + 已看/总时长 */
    var prog = '';
    if (it.dur > 0 && it.pos > 0){
      var pct = Math.min(100, Math.round(it.pos / it.dur * 100));
      if (pct >= 99) pct = 100;
      prog = '<div class="hprog"><i style="width:' + pct + '%"></i></div>' +
        '<div class="hpct">' +
          '<span class="hpct-p">' + (pct >= 100 ? '已看完' : ('已看 ' + pct + '%')) + '</span>' +
          '<span class="hpct-t">' + fmtTime(it.pos) + ' / ' + fmtTime(it.dur) + '</span>' +
        '</div>';
    }
    return '<div class="hitem" data-key="' + esc(it.key) + '">' +
      '<div class="hcover">' + cover + '</div>' +
      '<div class="hinfo"><div class="hname">' +
        '<span class="hname-txt">' + esc(it.title || '未命名') + '</span>' + upd + '</div>' +
      '<div class="hmeta"><span class="hmeta-txt">' + esc(sub) + '</span></div>' +
      (tagHtml ? '<div class="hitem-tags">' + tagHtml + '</div>' : '') + prog + '</div>' +
      (showTags
        ? '<button class="htag" data-tag-edit="' + esc(it.key) + '" type="button">' +
            '分类' + '</button>'
        : '') +
      '<button class="hdel" data-del="' + esc(it.key) + '">' + icon('close') + '</button>' +
      '</div>';
  }

  /* 收藏页当前筛选的标签。'' = 全部，'__none' = 未分类，其余 = 具体标签。
     存在内存而非 localStorage：切页再回来重置为「全部」更符合直觉，
     也避免上次筛到某个标签后又忘了、结果以为收藏没了。 */
  var favTagFilter = '';

  function renderMineList(kind){
    var isFav = (kind === 'fav');
    var head = mineBackHtml(isFav ? '我的收藏' : '历史播放',
      '<button id="mineListClear" class="mlclear" type="button" data-kind="' + kind + '">清空</button>');

    var all = isFav ? getFavs() : getHistory();

    /* 一条收藏都没有时，任何筛选值都失去意义 —— 先清掉再渲染筛选栏，
       否则会画出「某个标签高亮 + 列表空」的错位状态。 */
    if (!all.length) favTagFilter = '';

    /* 筛选栏只在收藏页出现：历史播放没有标签概念，不该看到一排按钮。
       b189：无条件先算出来 —— 下面「收藏为空」的分支也要渲染它。
       原来空收藏是提前 return 的，连筛选栏一起跳过了，于是刚装 App 的用户
       进「我的收藏」看不到「分类」按钮，也就永远建不了第一个标签。 */
    var bar = isFav ? favFilterBarHtml() : '';

    /* b190：顶栏 + 筛选栏合并进一个 sticky 包裹层 .mine-top。
       之前是两段独立的 position:sticky，各自手算 top（-12px / 46px），
       结果顶栏有个 24px 的滚动位移才粘住（用户看到的「还会滚一点点」）。
       合并成一个粘性元素后只需要一个 top:0，且完全不依赖各自的高度 ——
       以后改按钮尺寸/字体缩放都不会让两条栏错位或产生缝隙。 */
    var top = '<div class="mine-top">' + head + bar + '</div>';

    if (!all.length){
      setHtml(mineBodyEl, top + '<div class="dempty">' +
        (isFav
          ? '还没有收藏<br>在影视详情页点「☆ 收藏」即可加入'
          : '还没有播放记录<br>播放过的内容会自动出现在这里') +
        '</div>', '11-sm-backup:603');
      return;
    }

    var list = isFav ? favsByTag(favTagFilter) : all;

    if (!list.length){
      setHtml(mineBodyEl, top + '<div class="dempty">' +
        '这个标签下还没有收藏<br>到详情页点「☆ 收藏」并选择标签即可归入' +
        '</div>', '11-sm-backup:618');
      return;
    }
    var html = '';
    for (var i = 0; i < list.length; i++) html += drawerItemHtml(list[i], kind, isFav);
    setHtml(mineBodyEl, top + html, '11-sm-backup:622');
  }

  /* 收藏筛选栏：全部 / [未分类] / 各标签（带条数）。
     b189：整栏改为「常显」——「全部」和右侧「分类」不管有没有标签都在。
     原来这里有个 `if (!tags.length) return ''`（没标签就整栏不返回），
     导致新用户看不到这一栏，而唯一的标签管理入口「分类」就在这一栏里 ——
     又是一个「入口依赖自身产物」的死锁（和 b186 收藏分类那次同类错误）。
     现在栏永远渲染，只有标签区的内容随标签数量变化。 */
  function favFilterBarHtml(){
    var tags = allFavTags();
    var nAll = getFavs().length;
    var nNone = favsByTag('__none').length;

    /* b188：修正「筛选值指向已不存在的标签 → 没有任何 chip 高亮」。
       场景：用户筛在「科幻」上，然后把最后一条科幻收藏改了分类 / 删掉，
       「科幻」这个标签从 allFavTags 里消失，但 favTagFilter 还停在 '科幻'。
       此时 chips 里没有 val==='科幻' 的项，一个都不亮，用户看到「一排按钮全是灰的」
       却不知道当前在筛什么 —— 而且列表是空的，很像「收藏全丢了」。
       这里做一次校验：筛选值必须是 '' 或 '__none' 或仍在 tags 里，否则回退「全部」。 */
    if (favTagFilter && favTagFilter !== '__none'){
      var still = false;
      for (var k = 0; k < tags.length; k++){
        if (tags[k].tag === favTagFilter){ still = true; break; }
      }
      if (!still) favTagFilter = '';
    }
    /* 「未分类」在筛选值上但此刻已无未分类条目 → 同样回退，否则高亮项与空列表对不上 */
    if (favTagFilter === '__none' && nNone === 0) favTagFilter = '';

    /* b188：结构是「可横向滚动的标签区 + 右侧固定的分类按钮」。
       分类按钮必须固定不动（不能跟着标签一起滚走），否则标签一多就要先滑到底才找得到。 */
    var h = '<div class="favtags-wrap">';
    h += '<div class="favtags">';
    h += favTagChip('', '全部', nAll, favTagFilter === '');
    /* 「未分类」只在确实存在未分类条目时才出现，否则是噪音 */
    if (nNone > 0) h += favTagChip('__none', '未分类', nNone, favTagFilter === '__none');
    for (var i = 0; i < tags.length; i++){
      h += favTagChip(tags[i].tag, tags[i].tag, tags[i].n, favTagFilter === tags[i].tag);
    }
    h += '</div>';
    h += '<button class="favtag-new" type="button" id="favTagNew">标签</button>';
    h += '</div>';
    return h;
  }

  function favTagChip(val, label, n, on){
    /* 条数为 0 的标签（新建了但还没归入任何收藏）不显示「0」——
       摆一个 0 会让人以为是计数坏了 */
    var cnt = (typeof n === 'number' && n > 0) ? '<i>' + n + '</i>' : '';
    return '<button class="favtag' + (on ? ' on' : '') + '" type="button" data-favtag="' +
      esc(val) + '">' + esc(label) + cnt + '</button>';
  }

  /* 清空历史/收藏：弹窗二次确认，确认后清空并重绘当前页 */
  function clearMineList(kind){
    var isFav = (kind === 'fav');
    var n = isFav ? getFavs().length : getHistory().length;
    var name = isFav ? '我的收藏' : '历史播放';
    openDlg('清空' + name, '<p>将清空全部 ' + n + ' 条' + name + '记录，此操作不可撤销。</p>',
      { buttons: [
        { t: '取消' },
        { t: '确认清空', pri: true, side: 'r', fn: function(){
            lsSet(isFav ? FAV_KEY : HISTORY_KEY, []);
            renderMineBody();
            renderProfile();
            setStatus(name + '已清空');
          } }
      ] });
  }

  /* 删除单条历史/收藏：二次确认（b189）。
     之前这里是点了就删，和「清空」有确认形成反差 —— 用户手滑点掉一条收藏后
     无法恢复（收藏不像历史，是用户主动挑出来的，丢了很恼火）。
     确认框里带上标题，让用户能确认「要删的确实是这条」。 */
  function confirmDelOne(kind, key){
    var isFav = (kind === 'fav');
    var name = isFav ? '收藏' : '历史记录';
    var src = isFav ? getFavs() : getHistory();
    var it = null;
    for (var i = 0; i < src.length; i++){ if (src[i].key === key){ it = src[i]; break; } }
    /* 找不到就别弹了（列表可能刚被别处改过），直接返回避免删错对象 */
    if (!it) return;
    var title = it.title || '这条记录';
    openDlg('删除' + name,
      '<p>删除' + name + '「' + esc(title) + '」？<br>此操作不可撤销。</p>',
      { buttons: [
        { t: '取消' },
        { t: '删除', pri: true, side: 'r', fn: function(){
            var storeKey = isFav ? FAV_KEY : HISTORY_KEY;
            var list = isFav ? getFavs() : getHistory();
            var next = [];
            for (var j = 0; j < list.length; j++){
              if (list[j].key !== key) next.push(list[j]);
            }
            lsSet(storeKey, next);
            /* 删掉的若是当前筛选标签下的最后一条，筛选会指向空集合，
               交给 favFilterBarHtml 的校验逻辑回退「全部」。 */
            renderMineBody();
            renderProfile();
            setStatus('已删除一条' + name);
          } }
      ] });
  }

  var movieResume = null;
  __store.def('movieResume', 'movie', movieResume, function(){ return movieResume; }, function(v){ movieResume = v; });

  function resumeItem(it){
    /* b177：先记下来源标签再切首页。
       之前这里直接 goTab('home')，等 openMovieDetail 里再读 curTab 时已经是 'home'，
       于是「从我的→历史播放/收藏进详情」被当成「从首页进详情」，
       返回时回不到原列表，只能落在首页空态。
       这里把真实来源存起来，openMovieDetail 会优先采用它。 */
    var _fromTab = curTab, _fromMineNav = mineNav;
    goTab('home');
    if (it.kind === 'movie' && it.mid){
      __store.set('openDetailFrom', { tab: _fromTab, mineNav: _fromMineNav });
      /* 影视：详情加载完后自动定位到上次线路/集数并续播 */
      if (it.pos > 0 || it.ei != null){
        __store.set('movieResume', { key: it.key, si: it.si, ei: it.ei, pos: it.pos || 0 });
      }
      setMode('movie');
      /* 跟随记录所属源：否则换过源之后，从历史/收藏打开会用别的源取详情（封面、线路都不对） */
      var _rsrc = (it.srcId && findSource(it.srcId)) ? it.srcId : '';
      openMovieDetail({ id: it.mid, name: it.title || '', pic: it.pic || '' }, _rsrc);
      return;
    }
    if (it.kind === 'drama' && it.quarkUrl){
      curHistKey = it.key || curHistKey;
      if (it.pos > 0) __store.set('pendingSeek', { pos: it.pos });
      openPlayer({ title: it.title || '', quarkUrl: it.quarkUrl });
      return;
    }
    setStatus('该记录缺少可播放信息', true);
  }

  /* 从 el 向上找最近的、class 里含指定「完整类名」的元素（止于 mineBodyEl）。
     b198：原来用 indexOf 做子串匹配，导致 'hitem-tag' / 'hitem-tags' 都被当成 'hitem'，
     点收藏卡片里的标签时先命中标签本身，取 data-key 拿到 null，于是点击完全无响应
     （表现为「点标签不打开详情页」）。必须按空白分隔的 class token 精确比对。 */
  function findIn(el, cls){
    while (el && el !== mineBodyEl){
      var cn = el.className;
      if (cn){
        var toks = String(cn).split(/\s+/);
        for (var t = 0; t < toks.length; t++){
          if (toks[t] === cls) return el;
        }
      }
      el = el.parentNode;
    }
    return null;
  }

  mineBodyEl.addEventListener('click', function(ev){
    /* 二级视图返回条 */
    if (findIn(ev.target, 'bk')){ mineBack(); return; }
    /* 历史播放 / 我的收藏 二级页右上角「清空」 */
    var clr = findIn(ev.target, 'mlclear');
    if (clr){
      var k = clr.getAttribute('data-kind') || 'history';
      clearMineList(k === 'fav' ? 'fav' : 'history');
      return;
    }
    /* 筛选栏右侧「分类」（b190 前叫「+ 新建」）：打开标签管理面板（新建/删除）。
       与条目上的「分类」按钮职责分开：条目上的=给该条收藏挑已有标签（只选，不新建）；
       这里=管理标签本身（新建/删除）。 */
    if (findIn(ev.target, 'favtag-new')){ showFavTagNew(); return; }
    /* 收藏筛选栏：点标签切换筛选并重绘（b184） */
    var ft = findIn(ev.target, 'favtag');
    if (ft){
      var v = ft.getAttribute('data-favtag') || '';
      favTagFilter = (favTagFilter === v) ? '' : v;   /* 再点一次同一个 = 取消筛选 */
      renderMineList('fav');
      return;
    }
    /* 收藏条目「分类」按钮（b184）：这是创建第一个标签的唯一入口。
       早期版本只在「已有标签」时才在收藏时弹选择器，导致新人永远没有标签、
       也就永远看不到这个功能 —— 必须有一个不依赖既有标签的入口。 */
    var te = findIn(ev.target, 'htag');
    if (te){
      var tk = te.getAttribute('data-tag-edit');
      var tl = getFavs();
      for (var ti = 0; ti < tl.length; ti++){
        if (tl[ti].key === tk){ showFavTagPicker(tl[ti]); return; }
      }
      return;
    }
    var del = findIn(ev.target, 'hdel');
    if (del){
      /* b189：改为先弹二次确认，确认后才真删（原先点了就删，手滑无法挽回） */
      confirmDelOne(mineNav === 'fav' ? 'fav' : 'history', del.getAttribute('data-del'));
      return;
    }
    var row = findIn(ev.target, 'hitem');
    if (!row) return;
    var k = row.getAttribute('data-key');
    var pool = mineNav === 'fav' ? getFavs() : getHistory();
    for (var j = 0; j < pool.length; j++){
      if (pool[j].key === k){ resumeItem(pool[j]); return; }
    }
  });

  var ELOG_KEY = 'pl_error_log_v1';
  var ELOG_MAX = 200;
  var ELOG_SW_KEY = 'pl_elog_sw_v1';
  var ELOG_UI_KEY = 'pl_elog_ui_v1';
  var errorLogList = [];
  __store.def('errorLogList', 'debug', errorLogList, function(){ return errorLogList; }, function(v){ errorLogList = v; });
  var ELOG_NL = String.fromCharCode(10);
  /* b84：日志分两个正交维度
     lv （级别，决定染色）：CRASH 崩溃=大红 / ERROR 错误=橙红 / WARN 警告=黄 / INFO 信息=灰弱化
     cat（类别，决定筛选）：crash 崩溃 / player 播放器 / source 源解析 / net 网络 / res 资源加载 / misc 其它 */
  /* 分类采集开关：默认全开，唯独「资源加载失败(res)」默认关 ——
     图片/脚本 404 量极大且几乎无排查价值，会把真正的报错从上限里挤掉。 */
  var elogSw = { crash: 1, player: 1, source: 1, net: 1, misc: 1, res: 0 };
  __store.def('elogSw', 'ui', elogSw, function(){ return elogSw; }, function(v){ elogSw = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var elogUi = { cat: 'all', onlyErr: 1, kw: '' };
  __store.def('elogUi', 'ui', elogUi, function(){ return elogUi; }, function(v){ elogUi = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var elogSwOpen = false;
  function elogCatOf(type, msg){
    var t = String(type || '');
    if (t === 'crash' || t === 'js' || t === 'promise') return 'crash';
    if (t === 'video' || t === 'play') return 'player';
    if (t === 'res') return 'res';
    if (t === 'api' || t === 'http' || t === 'net' || t === 'dl') return 'net';
    if (t === 'parse' || t === 'rule' || t === 'source') return 'source';
    if (t === 'warn' || t === 'console' || t === 'info') return 'misc';
    /* 'ui'：setStatus 统一收敛来的通用报错，只能按文案特征猜类别，保证三个业务筛选能命中 */
    var m = String(msg || '');
    if (/解析|线路|选集|规则|cms|源/.test(m)) return 'source';
    if (/播放|解码|音轨|字幕|视频/.test(m)) return 'player';
    if (/网络|请求|HTTP|接口|超时|连接/.test(m)) return 'net';
    return 'misc';
  }
  function elogLvOf(type, msg){
    var t = String(type || '');
    if (t === 'crash' || t === 'js' || t === 'promise') return 'CRASH';
    if (t === 'warn' || t === 'res' || t === 'http') return 'WARN';
    if (t === 'info' || t === 'console') return 'INFO';
    return 'ERROR';
  }
  function elogSwOn(type, msg){
    var k = elogCatOf(type, msg);
    if (elogSw[k] == null) k = 'misc';
    return elogSw[k] !== 0;
  }
  function elogLoad(){
    __store.set('errorLogList', asArray(lsGet(ELOG_KEY, [])));
    /* 只保留最新 ELOG_MAX 条（b84 由 10 提到 200：筛选/搜索需要样本量，
       噪音源已可用采集开关单独关掉）；读取时即裁剪并回写，清掉历史超限数据。 */
    if (errorLogList.length > ELOG_MAX){
      errorLogList.length = ELOG_MAX;
      lsSet(ELOG_KEY, errorLogList);
    }
    try {
      var sw = lsGet(ELOG_SW_KEY, null);
      if (sw && typeof sw === 'object'){
        for (var k in elogSw){
          if (Object.prototype.hasOwnProperty.call(elogSw, k) && sw[k] != null) elogSw[k] = sw[k] ? 1 : 0;
        }
      }
    } catch (e) {}
    try {
      var ui = lsGet(ELOG_UI_KEY, null);
      if (ui && typeof ui === 'object'){
        if (ui.cat) elogUi.cat = String(ui.cat);
        if (ui.onlyErr != null) elogUi.onlyErr = ui.onlyErr ? 1 : 0;
      }
    } catch (e) {}
    elogSyncBadge();
  }
  function elogSave(){
    lsSet(ELOG_KEY, errorLogList.slice(0, ELOG_MAX));
    elogSyncBadge();
  }
  function elogSavePrefs(){
    try {
      lsSet(ELOG_SW_KEY, elogSw);
      lsSet(ELOG_UI_KEY, { cat: elogUi.cat, onlyErr: elogUi.onlyErr });
    } catch (e) {}
  }
  function elogSyncBadge(){
    if (!dnavLogNEl) return;
    dnavLogNEl.textContent = errorLogList.length ? String(errorLogList.length) : '';
  }
  function elogText(r){
    if (!r) return '';
    return '[' + (r.d || '') + ' ' + (r.t || '') + '] ' + (r.type || 'error') + ': ' + (r.msg || '') + (r.extra ? (' | ' + r.extra) : '');
  }
  function elogAdd(type, msg, extra, lv){
    try {
      type = String(type || 'error');
      var m = String(msg == null ? '' : msg);
      if (!elogSwOn(type, m)) return;      /* 该类采集已被用户单独关闭 */
      var d = new Date();
      var p2 = function(v){ return (v < 10 ? '0' : '') + v; };
      errorLogList.unshift({
        d: (d.getMonth() + 1) + '/' + d.getDate(),
        t: p2(d.getHours()) + ':' + p2(d.getMinutes()) + ':' + p2(d.getSeconds()),
        type: type,
        cat: elogCatOf(type, m),
        lv: String(lv || elogLvOf(type, m)).toUpperCase(),
        msg: m.slice(0, 400),
        extra: extra ? String(extra).slice(0, 400) : ''
      });
      if (errorLogList.length > ELOG_MAX) errorLogList.length = ELOG_MAX;
      elogSave();
      /* b84：日志页存活时只重绘列表，避免整页重绘打断搜索框输入 */
      if (mineNav === 'log') renderElogList();
    } catch (e) {}
  }
  function elogCopy(text, okMsg){
    var ok = function(){ setStatus(okMsg || '已复制到剪贴板'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(text).then(ok, function(){ elogCopyFallback(text, ok); });
        return;
      }
    } catch (e) {}
    elogCopyFallback(text, ok);
  }
  function elogCopyFallback(text, ok){
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', 'readonly');
      ta.style.position = 'fixed';
      ta.style.top = '-2000px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var r = document.execCommand('copy');
      document.body.removeChild(ta);
      if (r) ok(); else setStatus('复制失败，请长按文本手动复制');
    } catch (e) { setStatus('复制失败，请长按文本手动复制'); }
  }
  function elogCatName(cat){
    var map = { all: '全部', crash: '崩溃', player: '播放器', source: '源解析', net: '网络', res: '资源加载', misc: '其它' };
    return map[cat] || cat || '';
  }
  function elogFiltered(){
    var out = [];
    var kw = String(elogUi.kw || '').toLowerCase();
    for (var i = 0; i < errorLogList.length; i++){
      var r = errorLogList[i] || {};
      var cat = r.cat || elogCatOf(r.type, r.msg);
      var lv = String(r.lv || elogLvOf(r.type, r.msg)).toUpperCase();
      if (elogUi.cat !== 'all' && cat !== elogUi.cat) continue;
      if (elogUi.onlyErr && lv !== 'ERROR' && lv !== 'CRASH') continue;
      if (kw){
        var hay = (String(r.msg || '') + ' ' + String(r.extra || '') + ' ' + String(r.type || '')).toLowerCase();
        if (hay.indexOf(kw) < 0) continue;
      }
      out.push({ i: i, r: r, cat: cat, lv: lv });
    }
    return out;
  }
  function elogItemHtml(o){
    var r = o.r || {};
    var cls = 'lv-' + String(o.lv || 'error').toLowerCase();
    var sub = elogCatName(o.cat);
    if (r.type && r.type !== o.cat) sub += ' · ' + esc(r.type);
    return '<div class="elog-item ' + cls + '">' +
      '<div class="elog-hd"><span class="elog-lv">' + esc(o.lv) + '</span>' +
      '<span class="elog-type">' + sub + '</span>' +
      '<span class="elog-time">' + esc((r.d || '') + ' ' + (r.t || '')) + '</span></div>' +
      '<div class="elog-msg">' + esc(r.msg || '') + '</div>' +
      (r.extra ? '<div class="elog-extra">' + esc(r.extra) + '</div>' : '') +
      '<div class="elog-ops"><button class="ghost" data-elcopy="' + o.i + '">复制</button>' +
      '<button class="ghost danger" data-eldel="' + o.i + '">删除</button></div></div>';
  }
  /* 只重绘列表：搜索输入时保住输入框焦点与光标位置 */
  function renderElogList(){
    var wrap = document.getElementById('elogList');
    if (!wrap) return;
    var list = elogFiltered();
    var cnt = document.getElementById('elogCnt');
    if (cnt) cnt.textContent = '共 ' + errorLogList.length + '/' + ELOG_MAX + ' 条 · 显示 ' + list.length + ' 条';
    if (!errorLogList.length){
      setHtml(wrap, '<div class="dempty">暂无报错记录<br><span style="font-size:11px;line-height:1.7">播放 / 接口 / 脚本异常会自动记录，复制后可发给开发者排查</span></div>', '11-sm-backup:882');
      return;
    }
    if (!list.length){
      setHtml(wrap, '<div class="dempty">没有匹配的日志<br><span style="font-size:11px;line-height:1.7">试试切到「全部」、关掉「仅错误/崩溃」，或清空搜索词</span></div>', '11-sm-backup:886');
      return;
    }
    var h = '<div class="elog-wrap">';
    for (var i = 0; i < list.length; i++) h += elogItemHtml(list[i]);
    h += '</div>';
    setHtml(wrap, h, '11-sm-backup:892');
    var bs = wrap.querySelectorAll('button[data-elcopy],button[data-eldel]');
    for (var q = 0; q < bs.length; q++){
      (function(btn){
        btn.addEventListener('click', function(ev){
          ev.stopPropagation();
          var ci = btn.getAttribute('data-elcopy');
          var di = btn.getAttribute('data-eldel');
          if (ci != null){
            var rec = errorLogList[+ci];
            if (rec) elogCopy(elogText(rec), '已复制该条报错');
            return;
          }
          if (di != null){
            var jj = +di;
            if (jj >= 0 && jj < errorLogList.length){
              errorLogList.splice(jj, 1);
              elogSave();
              renderElogList();
              setStatus('已删除 1 条报错');
            }
          }
        });
      })(bs[q]);
    }
  }
  function renderMineLog(){
    var head = mineBackHtml('错误日志');
    elogSyncBadge();
    var cats = [['all', '全部'], ['crash', '仅崩溃'], ['player', '播放器'], ['source', '源解析'], ['net', '网络']];
    var h = '<div class="elog-cats">';
    for (var i = 0; i < cats.length; i++){
      h += '<button class="elog-cat' + (elogUi.cat === cats[i][0] ? ' on' : '') + '" data-elcat="' +
           cats[i][0] + '">' + cats[i][1] + '</button>';
    }
    h += '</div>';
    h += '<div class="elog-tools">' +
         '<input class="elog-kw" id="elogKw" type="search" placeholder="搜索关键词（消息 / 详情 / 类型）" value="' + esc(elogUi.kw || '') + '">' +
         '<button class="elog-onlyerr' + (elogUi.onlyErr ? ' on' : '') + '" id="elogOnlyErr">仅错误/崩溃</button>' +
         '</div>';
    h += '<div class="elog-bar">' +
         '<button class="ghost" id="elogCopyAll">复制当前列表</button>' +
         '<button class="ghost" id="elogSwToggle">收集开关' + (elogSwOpen ? ' ▴' : ' ▾') + '</button>' +
         '<button class="ghost danger" id="elogClearAll">全部清空</button></div>';
    h += '<div class="elog-swbar"><span class="elog-cnt" id="elogCnt"></span></div>';
    if (elogSwOpen){
      var sws = [
        ['crash', '崩溃', '脚本异常、未处理 Promise'],
        ['player', '播放器', '解码 / 重连 / 卡顿 / 本地播放'],
        ['source', '源解析', '规则、线路、选集解析失败'],
        ['net', '网络', '接口 code≠0、HTTP 4xx/5xx'],
        ['misc', '其它信息', 'console 输出、界面提示'],
        ['res', '资源加载失败', '图片 / 脚本 404，量大，默认关']
      ];
      h += '<div class="elog-sw">';
      for (var j = 0; j < sws.length; j++){
        h += '<label class="elog-swrow"><input type="checkbox" data-elsw="' + sws[j][0] + '"' +
             (elogSw[sws[j][0]] ? ' checked' : '') + '>' +
             '<span class="elog-swname">' + sws[j][1] + '</span>' +
             '<span class="elog-swdesc">' + sws[j][2] + '</span></label>';
      }
      h += '</div>';
    }
    h += '<div id="elogList"></div>';
    setHtml(mineBodyEl, head + h, '11-sm-backup:956');
    var cbs = mineBodyEl.querySelectorAll('button[data-elcat]');
    for (var q = 0; q < cbs.length; q++){
      (function(btn){
        btn.addEventListener('click', function(){
          elogUi.cat = btn.getAttribute('data-elcat');
          elogSavePrefs();
          renderMineLog();
        });
      })(cbs[q]);
    }
    var kwEl = document.getElementById('elogKw');
    if (kwEl){
      var onKw = function(){ elogUi.kw = kwEl.value || ''; renderElogList(); };
      kwEl.addEventListener('input', onKw);
      kwEl.addEventListener('search', onKw);
    }
    var oe = document.getElementById('elogOnlyErr');
    if (oe) oe.addEventListener('click', function(){
      elogUi.onlyErr = elogUi.onlyErr ? 0 : 1;
      elogSavePrefs();
      renderMineLog();
    });
    var swT = document.getElementById('elogSwToggle');
    if (swT) swT.addEventListener('click', function(){ elogSwOpen = !elogSwOpen; renderMineLog(); });
    var swbs = mineBodyEl.querySelectorAll('input[data-elsw]');
    for (var w = 0; w < swbs.length; w++){
      (function(cb){
        cb.addEventListener('change', function(){
          var k = cb.getAttribute('data-elsw');
          elogSw[k] = cb.checked ? 1 : 0;
          elogSavePrefs();
          setStatus((cb.checked ? '已开启 ' : '已关闭 ') + elogCatName(k) + ' 日志收集');
        });
      })(swbs[w]);
    }
    var ca = document.getElementById('elogCopyAll');
    if (ca) ca.addEventListener('click', function(){
      var list = elogFiltered();
      if (!list.length){ setStatus('当前没有可复制的日志'); return; }
      var arr = [];
      for (var k = 0; k < list.length; k++) arr.push(list[k].lv + ' ' + elogText(list[k].r));
      elogCopy(arr.join(ELOG_NL), '已复制 ' + arr.length + ' 条报错');
    });
    var cl = document.getElementById('elogClearAll');
    if (cl) cl.addEventListener('click', function(){
      __store.set('errorLogList', []);
      elogSave();
      renderMineLog();
      setStatus('错误日志已清空');
    });
    renderElogList();
  }
  /* 回灌早期脚本块（elogAdd 就绪前）暂存的错误 */
  try {
    var earlyLogs = window.__ELOG_EARLY || [];
    for (var ei = 0; ei < earlyLogs.length; ei++){
      var e0 = earlyLogs[ei] || {};
      elogAdd('js', e0.msg || '早期脚本错误',
        (e0.src ? String(e0.src).split('/').pop() + ':' + e0.line + ':' + e0.col : '') +
        (e0.stack ? ' | ' + e0.stack : ''));
    }
    window.__ELOG_EARLY = [];
  } catch (e) {}
  /* 资源加载失败：img/script/link 的 error 不冒泡、不触发 window.onerror，必须 capture 阶段监听 */
  window.addEventListener('error', function(ev){
    try {
      var t = ev && ev.target;
      if (!t || t === window || t === document) return;
      var tag = (t.tagName || '').toLowerCase();
      if (tag === 'img' || tag === 'script' || tag === 'link'){
        elogAdd('res', tag + ' 加载失败', 'src=' + String(t.src || t.href || '').slice(0, 300));
      }
    } catch (e) {}
  }, true);
  window.onerror = function(msg, src, line, col, err){
    try {
      elogAdd('js', msg || '未知脚本错误',
        (src ? String(src).split('/').pop() + ':' + line + ':' + col : '') +
        (err && err.stack ? ' | ' + String(err.stack).slice(0, 300) : ''));
    } catch (e) {}
    return false;
  };
  window.addEventListener('unhandledrejection', function(ev){
    try {
      var r = ev && ev.reason;
      elogAdd('promise', (r && (r.message || r.msg)) || String(r || '未处理的 Promise 拒绝'),
        r && r.stack ? String(r.stack).slice(0, 300) : '');
    } catch (e) {}
  });
  (function(){
    var ce = console.error;
    console.error = function(){
      try {
        var a = [];
        for (var i = 0; i < arguments.length; i++){
          var v = arguments[i];
          if (v instanceof Error) a.push(v.message);
          else if (typeof v === 'object' && v !== null){ try { a.push(JSON.stringify(v)); } catch (e2) { a.push('[object]'); } }
          else a.push(String(v));
        }
        elogAdd('console', a.join(' '));
      } catch (e) {}
      try { ce.apply(console, arguments); } catch (e) {}
    };
  })();
  (function(){
    var cw = console.warn;
    console.warn = function(){
      try {
        var a = [];
        for (var i = 0; i < arguments.length; i++){
          var v = arguments[i];
          if (v instanceof Error) a.push(v.message);
          else if (typeof v === 'object' && v !== null){ try { a.push(JSON.stringify(v)); } catch (e2) { a.push('[object]'); } }
          else a.push(String(v));
        }
        elogAdd('warn', a.join(' '));
      } catch (e) {}
      try { cw.apply(console, arguments); } catch (e) {}
    };
  })();
  (function(){
    var of = window.fetch;
    if (typeof of !== 'function') return;
    window.fetch = function(){
      var u = arguments[0];
      u = (typeof u === 'string') ? u : ((u && u.url) || '');
      return of.apply(this, arguments).then(function(res){
        try { if (res && res.status >= 400) elogAdd('http', 'HTTP ' + res.status + ' ' + u); } catch (e) {}
        return res;
      }, function(err){
        try { elogAdd('http', '请求失败 ' + u + ' :: ' + ((err && err.message) || err)); } catch (e) {}
        throw err;
      });
    };
  })();
  elogLoad();

  /* ===== 标签管理面板（b188）=====
     职责：显式新建标签、删除标签。和「分类」按钮分工不同——
     分类是「给某条收藏挑已有标签」（只选，不新建）；
     这里是「管理标签本身」（新建 / 删除）。

     删除必须同时做两件事：摘注册表 + 从各条收藏的 tags 里摘掉。
     只摘注册表是不够的：allFavTags 的返回值是「注册表 ∪ 收藏里用到的标签」，
     收藏上还留着这个标签，并集又会把它算回来，用户会觉得「点了删除没反应」。
     摘完之后收藏记录本身不动（不删条目），只是不再属于这个标签。 */
  function showFavTagNew(){
    var html = '<div class="ftag-manage">' +
      '<div class="ftag-hint">新建标签后可在筛选栏里点它来筛选收藏。' +
        '单个标签最多 ' + FAV_TAG_LEN + ' 个字。</div>' +
      '<div class="ftag-new"><input id="ftagNewInput" type="text" maxlength="' + FAV_TAG_LEN +
        '" placeholder="输入标签名"><button class="ghost" id="ftagNewAdd" type="button">新建</button></div>' +
      '<div class="ftag-manage-list" id="ftagManageList"></div>' +
      '</div>';
    /* 标题与入口按钮同名（筛选栏右侧「分类」），避免「点分类却弹出管理标签」的落差 */
    openDlg('标签管理', html, { modal: false, buttons: [
      { t: '关闭', side: 'r' }
    ] });
    renderFavTagManage();
    bindFavTagNew();
  }

  /* 等待确认删除的标签（'' = 无）。
     为什么用行内确认而不是再弹一个确认框：openDlg 全局只有一份 DOM（dlgMaskEl），
     弹确认框会把管理面板整个替换掉，确认完成后管理面板已经不存在了，
     renderFavTagManage() 找不到 #ftagManageList 只能空跑 —— 用户就「回不到管理标签了」。
     行内确认不做模态切换，管理面板始终在，删完可以接着删下一个。 */
  var pendingDelTag = '';

  /* 重绘管理列表：每个标签一行；被点「删除」的那行当场变成确认态 */
  function renderFavTagManage(){
    var box = document.getElementById('ftagManageList');
    if (!box) return;
    var tags = allFavTags();
    if (!tags.length){
      pendingDelTag = '';
      setHtml(box, '<div class="ftag-empty">还没有标签，在上方输入框新建一个</div>', '11-sm-backup:ftagm');
      return;
    }
    /* 确认态指向的标签可能已经不在了（比如在别处被改掉、或列表重绘前被删），
       不清掉的话它会一直挂在内存里；万一之后又出现同名标签，
       用户会看到一行莫名其妙已经处于「确认删除」状态。 */
    if (pendingDelTag){
      var stillThere = false;
      for (var q = 0; q < tags.length; q++){
        if (tags[q].tag === pendingDelTag){ stillThere = true; break; }
      }
      if (!stillThere) pendingDelTag = '';
    }
    var html = '';
    for (var i = 0; i < tags.length; i++){
      var t = tags[i].tag;
      if (t === pendingDelTag){
        /* 确认态：说清楚「收藏不会被删，只是不带这个标签」，
           否则用户会以为删除标签等于删掉这些收藏。 */
        var warn = tags[i].n > 0
          ? tags[i].n + ' 条收藏将不再带此标签（收藏本身不会删除）'
          : '这个标签还没有被任何收藏使用';
        html += '<div class="ftag-mrow confirming">' +
          '<div class="ftag-mc">' +
            '<div class="ftag-mc-t">删除「' + esc(t) + '」？</div>' +
            '<div class="ftag-mc-s">' + esc(warn) + '</div>' +
          '</div>' +
          '<button class="ftag-mcancel" type="button" data-tag-cancel="1">取消</button>' +
          '<button class="ftag-mok" type="button" data-tag-del-ok="' + esc(t) + '">删除</button>' +
          '</div>';
      } else {
        html += '<div class="ftag-mrow">' +
          '<span class="ftag-mname">' + esc(t) + '</span>' +
          '<span class="ftag-mn">' + tags[i].n + ' 条</span>' +
          '<button class="ftag-mdel" type="button" data-tag-del="' + esc(t) + '">删除</button>' +
          '</div>';
      }
    }
    setHtml(box, html, '11-sm-backup:ftagm');
  }

  function bindFavTagNew(){
    var list = document.getElementById('ftagManageList');
    if (list && !list.dataset.bound){
      list.dataset.bound = '1';
      list.addEventListener('click', function(ev){
        var el = ev.target;
        while (el && el !== list){
          /* 「删除」→ 该行进入确认态（不弹新窗，管理面板原地不动） */
          var t = el.getAttribute && el.getAttribute('data-tag-del');
          if (t){ pendingDelTag = t; renderFavTagManage(); return; }
          /* 「取消」→ 退出确认态 */
          if (el.getAttribute && el.getAttribute('data-tag-cancel')){
            pendingDelTag = ''; renderFavTagManage(); return;
          }
          /* 「确认删除」→ 真删，然后原地重绘（仍是管理面板） */
          var okTag = el.getAttribute && el.getAttribute('data-tag-del-ok');
          if (okTag){ doDelFavTag(okTag); return; }
          el = el.parentNode;
        }
      });
    }
    var inp = document.getElementById('ftagNewInput');
    var addBtn = document.getElementById('ftagNewAdd');
    function doNew(){
      if (!inp) return;
      var t = normFavTag(inp.value);
      if (!t){ setStatus('请输入标签名', true); return; }
      if (!addFavTagReg(t)){ setStatus('「' + t + '」已存在', true); return; }
      inp.value = '';
      renderFavTagManage();
      /* 收藏页的筛选栏要同步出现这个新标签，否则用户建完看不到任何变化 */
      if (mineNav === 'fav') renderMineList('fav');
      setStatus('已新建标签「' + t + '」');
    }
    if (addBtn && !addBtn.dataset.bound){
      addBtn.dataset.bound = '1';
      addBtn.addEventListener('click', doNew);
    }
    if (inp && !inp.dataset.bound){
      inp.dataset.bound = '1';
      inp.addEventListener('keydown', function(ev){
        if (ev.key === 'Enter'){ ev.preventDefault(); doNew(); }
      });
    }
  }

  /* 真正执行删除。确认动作由管理列表的行内确认态承担（见 pendingDelTag 的说明），
     这里不再弹任何窗口 —— 删完原地重绘管理面板，用户可以接着删下一个。 */
  function doDelFavTag(tag){
    removeFavTagReg(tag);
    /* 同时把标签从各条收藏上摘掉：否则 allFavTags 的并集又把它算回来，
       「删除」看起来没生效。已无标签的条目顺手清掉 tags 字段。 */
    var arr = asArray(lsGet(FAV_KEY, []));
    for (var i = 0; i < arr.length; i++){
      var ts = normFavTags(arr[i].tags);
      if (ts.indexOf(tag) < 0) continue;
      var next = [];
      for (var j = 0; j < ts.length; j++){ if (ts[j] !== tag) next.push(ts[j]); }
      if (next.length) arr[i].tags = next; else delete arr[i].tags;
    }
    lsSet(FAV_KEY, arr);
    /* 正在筛选的就是这个标签 → 回退到「全部」，避免筛在一个不存在的标签上 */
    if (favTagFilter === tag) favTagFilter = '';
    pendingDelTag = '';
    renderFavTagManage();          /* 留在管理面板 */
    if (mineNav === 'fav') renderMineList('fav');
    setStatus('已删除标签「' + tag + '」');
  }

  /* ===== 收藏标签选择器（b184）=====
     交互设计：点「☆ 收藏」→ 若用过标签则弹此面板让用户顺手归类；
     没用过任何标签的用户完全不弹，收藏行为与改造前一致（不打扰）。
     面板里已有标签点一下即可切换，也可以直接输入新标签。
     选择结果存在 pendingFavTags 里，点「完成」才写回 —— 避免用户改了一半退出留下半套标签。 */
  var pendingFavTags = [];

  function showFavTagPicker(item){
    var cur = favTagsOf(item.key);
    pendingFavTags = cur.slice(0);

    /* b188：这里只「选已有标签」，不再提供新建输入框 ——
       用户要求把「新建」独立到筛选栏右侧的固定按钮上，职责分开：
       这个面板是给某条收藏挑分类，不该顺手建标签（建完还得回头管理，两件事混在一起）。 */
    var hasAny = allFavTags().length > 0;
    var html = '<div class="ftag-pick"><div class="ftag-hint">' +
      '给这条收藏选个标签，方便以后在「我的收藏」里快速找到。最多 ' + FAV_TAG_MAX + ' 个。' +
      (hasAny ? '' : '<br>还没有标签，先到「我的收藏 → 标签」创建。') +
      '</div><div class="ftag-chips" id="ftagChips"></div></div>';
    openDlg('收藏标签', html, { modal: false, buttons: [
      { t: '跳过', side: 'l' },
      { t: '完成', pri: true, side: 'r', fn: function(){
          setFavTags(item.key, pendingFavTags);
          renderProfile();
          /* 从收藏列表点进来的，保存后要立刻按新标签重绘列表，否则用户看不到变化 */
          if (mineNav === 'fav') renderMineList('fav');
          var n = pendingFavTags.length;
          setStatus(n ? ('已归入「' + pendingFavTags.join('、') + '」标签') : '已移出所有标签');
        } }
    ] });
    renderFavTagChips();
    bindFavTagPicker(item);
  }

  /* 重绘 chip 区：已有标签（全部收藏里用过的）+ 当前已选状态。
     新建标签在「添加」时直接进 pendingFavTags，这里一并渲染出来。 */
  function renderFavTagChips(){
    var box = document.getElementById('ftagChips');
    if (!box) return;
    var all = allFavTags(), html = '', i;

    /* 合并「全库已有标签」与「本次已选但全库还没有的新标签」 */
    var seen = {}, order = [];
    for (i = 0; i < all.length; i++){
      if (!seen[all[i].tag]){ seen[all[i].tag] = 1; order.push(all[i].tag); }
    }
    for (i = 0; i < pendingFavTags.length; i++){
      if (!seen[pendingFavTags[i]]){ seen[pendingFavTags[i]] = 1; order.push(pendingFavTags[i]); }
    }

    if (!order.length){
      setHtml(box, '<div class="ftag-empty">还没有标签，在下面输入框新建一个</div>', '11-sm-backup:ftag');
      return;
    }
    for (i = 0; i < order.length; i++){
      var on = pendingFavTags.indexOf(order[i]) >= 0;
      html += '<button class="ftag-chip' + (on ? ' on' : '') + '" type="button" data-tag="' +
        esc(order[i]) + '">' + esc(order[i]) + (on ? ' ✓' : '') + '</button>';
    }
    setHtml(box, html, '11-sm-backup:ftag');
  }

  function bindFavTagPicker(item){
    var box = document.getElementById('ftagChips');
    if (box && !box.dataset.bound){
      box.dataset.bound = '1';
      box.addEventListener('click', function(ev){
        var el = ev.target;
        while (el && el !== box){
          if (el.getAttribute && el.getAttribute('data-tag')){
            var t = el.getAttribute('data-tag');
            var i = pendingFavTags.indexOf(t);
            if (i >= 0) pendingFavTags.splice(i, 1);
            else if (pendingFavTags.length >= FAV_TAG_MAX){
              setStatus('最多选 ' + FAV_TAG_MAX + ' 个标签', true);
              return;
            } else pendingFavTags.push(t);
            renderFavTagChips();
            return;
          }
          el = el.parentNode;
        }
      });
    }
    /* b188：原来这里还有一段「输入框 + 添加按钮」的绑定，随新建输入框一起移走了。
       现在这个面板只负责在已有标签间切换，不再新建。 */
  }

  /* ===== 存储占用明细（b183）=====
     localStorage 配额满时 setItem 抛 QuotaExceededError，写入即丢失。
     这里把「当前用量 + 占用最大的几个键」摆出来，用户能判断是不是缓存涨了。
     注意两个静态常量：WebView 的 localStorage 配额在多数机型是 5MB，
     但厂商定制可能给 10MB，所以只能给「约 5 MB」的粗参考，不能当精确值。 */
  var LS_QUOTA_HINT = 5 * 1024 * 1024;

  function showStoreUsage(){
    var u = lsUsage();
    var pct = Math.min(100, Math.round(u.total / LS_QUOTA_HINT * 100));
    var html = '<div class="susage">' +
      '<div class="susage-row"><b>' + fmtBytes(u.total) + '</b>' +
        '<span class="usub">约 ' + fmtBytes(LS_QUOTA_HINT) + ' 上限 · 已用 ' + pct + '%</span></div>';

    /* 占用超过 80% 给一句提醒，但不吓人：清缓存能救，收藏/历史不会丢 */
    if (pct >= 80){
      html += '<div class="susage-warn">存储接近上限。' +
        '若出现「收藏后重启丢失」，请先在下方清理缓存类数据（不影响收藏与历史）。</div>';
    }

    var top = u.detail.slice(0, 8);
    if (top.length){
      html += '<div class="susage-list">';
      for (var i = 0; i < top.length; i++){
        html += '<div class="susage-item"><span class="k">' + esc(storeKeyName(top[i].key)) +
          '</span><span class="v">' + fmtBytes(top[i].bytes) + '</span></div>';
      }
      html += '</div>';
    } else {
      html += '<div class="dempty">暂无数据</div>';
    }
    html += '</div>';

    openDlg('存储占用', html, { modal: false, buttons: [
      { t: '清理缓存', side: 'l', fn: function(){ clearStoreCaches(); } },
      { t: '关闭', pri: true, side: 'r' }
    ] });
  }

  /* 内部键名 → 用户看得懂的名字。未登记的键原样显示，
     但把 sp_/pl_/rmp_/dl_ 之类前缀去掉，避免满屏下划线。 */
  var STORE_KEY_NAMES = {
    'sp_history_v1': '播放历史',
    'sp_fav_v1': '我的收藏',
    'sp_profile_v1': '个人资料',
    'sp_sources_v1': '自定义源',
    'sp_live_sub_v1': '直播订阅',
    'sp_live_ch_v1': '直播频道缓存',
    'sp_live_hist_v1': '直播历史',
    'sp_live_v1': '直播直链',
    'sp_cur_src_v1': '当前源',
    'sp_active_src_v1': '激活源',
    'sp_builtin_off_v1': '内置源开关',
    'sp_cat_src_v1': '分类源',
    'pl_cat_cache_v1': '分类页缓存',
    'pl_error_log_v1': '错误日志',
    'pl_elog_ui_v1': '日志设置',
    'pl_jump_list_v2': '跳转记录',
    'pl_jump_list_v1': '跳转记录(旧)'
  };
  function storeKeyName(k){
    if (STORE_KEY_NAMES[k]) return STORE_KEY_NAMES[k];
    /* 前缀键（pl_jump_v2:xxx / pl_skip_v1:xxx）按前缀归类，避免每部剧各占一行 */
    if (k.indexOf('pl_jump_v2:') === 0) return '跳转记录(单剧)';
    if (k.indexOf('pl_skip_v1:') === 0) return '跳过片头记录';
    return String(k).replace(/^(sp_|pl_|rmp_|dl_)/, '');
  }

  /* 只清「可重建的缓存」，绝不动收藏/历史/源/订阅。
     清理项与 BACKUP_EXCLUDE 里的缓存类一致（见 10-sm-menu.js:1449）。 */
  var STORE_CACHE_KEYS = ['pl_cat_cache_v1', 'sp_live_ch_v1', 'live_chk_result_v1'];

  function clearStoreCaches(){
    var before = lsUsage().total, n = 0;
    for (var i = 0; i < STORE_CACHE_KEYS.length; i++){
      try {
        if (localStorage.getItem(STORE_CACHE_KEYS[i]) !== null){
          localStorage.removeItem(STORE_CACHE_KEYS[i]);
          n++;
        }
      } catch (e) {}
    }
    var after = lsUsage().total;
    setStatus(n ? ('已清理 ' + fmtBytes(before - after) + ' 缓存') : '没有可清理的缓存');
    /* 设置页重绘，让用量数字立刻更新 */
    if (mineNav === 'setting') renderMineBody();
  }

  /* ===== 追剧清单（b196）=====
     设置页「追剧更新」二级页：从收藏里挑出真正在追的剧。
     为什么单独一页而不是在收藏卡片上加按钮：
       收藏卡片右侧已有「分类」和「✕」，再挤一个按钮会让本来就窄的卡片更拥挤，
       且「追剧」是低频设置动作，放进设置里挑更符合心智。
     为什么用勾选列表而不是拖拽排序：
       检查顺序只影响谁会先被查，对用户没有可感知价值，不值得引入排序交互。 */

  /* 设置页那一行右侧的状态文案 */
  function _epwSubText(){
    var n = epwatchWatchingList().length;
    if (!n) return '未添加';
    var up = epwatchPendingCount();
    return up ? ('追剧 ' + n + ' 部 · ' + up + ' 部有更新') : ('追剧 ' + n + ' 部');
  }

  function renderMineEpwatch(){
    var favs = getFavs();
    var head = mineBackHtml('追剧清单');

    if (!favs.length){
      setHtml(mineBodyEl, head +
        '<div class="cat-empty"><span class="big">' + icon('star') + '</span>收藏是空的' +
        '<span class="sub">先收藏几部剧，再回来挑选要追的</span></div>', '11-sm-backup:epw-empty');
      return;
    }

    var n = 0, wcount = 0, html = '';
    for (var i = 0; i < favs.length; i++){
      var it = favs[i];
      /* 只列影视类：短剧走夸克链接，没有集数概念，无法检测更新 */
      if (!it || it.kind !== 'movie' || !it.mid) continue;
      n++;
      var on = epwatchIsWatching(it);
      /* b339：勾选了几个 —— 一个都没勾时「立即检查更新」要禁用。
         判据必须和 epwatchMaybeRun 里挑 todo 的判据一致（kind=movie 且 mid 非空），
         这里已经在上面用同一条 continue 过滤过了，所以只数 on。 */
      if (on) wcount++;
      var sub = it.sub || '';
      if (on && it.newEp > 0) sub = (sub ? sub + ' · ' : '') + '更新 ' + it.newEp + ' 集';
      else if (on && it.newEp < 0) sub = (sub ? sub + ' · ' : '') + '减少 ' + Math.abs(it.newEp) + ' 集';
      else if (on && it.curEp) sub = (sub ? sub + ' · ' : '') + '共 ' + it.curEp + ' 集';
      html += '<div class="epw-item' + (on ? ' on' : '') + '" data-epw-key="' + esc(it.key) + '">' +
        '<div class="epw-ck">' + (on ? '✓' : '') + '</div>' +
        '<div class="epw-info"><div class="epw-name">' + esc(it.title || '未命名') + '</div>' +
          (sub ? '<div class="epw-meta">' + esc(sub) + '</div>' : '') + '</div>' +
        /* b199：每项右侧「打开收藏」。整行点击是勾选开关，所以这个按钮
           必须自己吃掉事件（见下面的 data-epw-open 分支），否则点按钮会连带切换勾选。 */
        '<button class="epw-open" type="button" data-epw-open="' + esc(it.key) + '">打开收藏</button>' +
        '</div>';
    }

    if (!n){
      setHtml(mineBodyEl, head +
        '<div class="cat-empty"><span class="big">' + icon('star') + '</span>收藏里没有可追的剧' +
        '<span class="sub">短剧没有集数概念，无法检测更新</span></div>', '11-sm-backup:epw-nomovie');
      return;
    }

    /* b316：加「立即检查」按钮。
       自动检查只在冷启动后跑一次、且每天只跑一次（见 21a-epwatch.js 的限流），
       所以用户想马上确认某部剧有没有更新时没有别的办法。
       这里把 epwatchMaybeRun(true) 接出来 —— force=true 会跳过
       「6 小时间隔」与「每天一次」两道闸，是专为此场景留的口子。
       前提是清单里至少有一部（按钮只在 n>0 时出现，上面已 return）。 */
    setHtml(mineBodyEl, head +
      '<div class="perm-desc">勾选要追的剧，每次启动自动检查这些剧有没有新集' +
        '（6 小时内最多查一次，单次最多 ' + EPWATCH_MAX_PER_RUN + ' 部）。' +
        '取消勾选即停止检查该剧。</div>' +
      '<div class="epw-bar"><button class="ghost" type="button" id="epwCheckNow"' +
        (wcount ? '' : ' disabled') + '>立即检查更新</button>' +
        '<span class="epw-barhint" id="epwLastRun"></span></div>' +
      '<div class="epw-list">' + html + '</div>', '11-sm-backup:epw');

    /* 上次检查时间：让用户知道「现在点立即检查」有没有意义、
       也解释得清为什么刚才自动检查没跑（每天只跑一次）。
       b339：一条都没勾时按钮被禁用，这里同时说明原因 ——
       否则一个灰掉的按钮没有任何解释，用户只会以为坏了。 */
    var lr = document.getElementById('epwLastRun');
    if (lr){
      var ts = epwatchLastRunAt();
      lr.textContent = wcount
        ? (ts ? ('上次检查：' + fmtWhen(ts)) : '尚未检查过')
        : '先在下方勾选要追的剧';
    }
    var ckBtn = document.getElementById('epwCheckNow');
    if (ckBtn){
      ckBtn.addEventListener('click', function(){
        /* b339：禁用态本来就点不到，这里再挡一次 ——
           epwatchMaybeRun 在清单为空时是「直接 return、不写时间戳」，
           而下面的轮询是以「时间戳变了」作为完成信号的，
           真被点到就会卡在「检查中…」整整 30 秒（用户看到的画面就是点了没反应）。 */
        if (!epwatchEnabled()) return;
        ckBtn.disabled = true;
        ckBtn.textContent = '检查中…';
        /* epwatchMaybeRun 是异步串行链（最多 20 条 × 800ms ≈ 16 秒），
           返回时什么都没查完，所以不能立刻重绘。
           用轮询等它收尾：epwatchNext 在全部检查完的那一刻才调 epwatchMarkRun()
           写新的时间戳，我们就以「时间戳变了」作为完成信号。
           上限 30 秒（超过就当异常，无论如何恢复按钮，别让用户卡在「检查中…」）。 */
        var before = epwatchLastRunAt();
        var waited = 0;
        epwatchMaybeRun(true);
        var timer = setInterval(function(){
          waited += 700;
          var done = (epwatchLastRunAt() !== before) || waited > 30000;
          if (!done) return;
          clearInterval(timer);
          if (mineNav === 'epwatch') renderMineEpwatch();   /* 重绘整个页面（按钮也恢复） */
        }, 700);
      });
    }

    var box = mineBodyEl.querySelector('.epw-list');
    if (box){
      box.addEventListener('click', function(ev){
        /* b199：先处理「打开收藏」按钮，必须在下面的勾选逻辑之前拦截，
           否则点按钮会先被当成整行点击而切换勾选状态。 */
        var op = ev.target;
        while (op && op !== box && !(op.getAttribute && op.getAttribute('data-epw-open'))) op = op.parentNode;
        if (op && op !== box){
          if (ev.stopPropagation) ev.stopPropagation();
          var okey = op.getAttribute('data-epw-open');
          var olist = getFavs(), ohit = null;
          for (var oi = 0; oi < olist.length; oi++){
            if (olist[oi] && olist[oi].key === okey){ ohit = olist[oi]; break; }
          }
          /* 打开收藏页：mineNav 置 fav 后交给 renderMineBody 统一渲染，
             与「我的 → 我的收藏」走同一入口，保证顶栏/筛选栏一致。
             b318：不再清「我的」页顶部提示（原 epwatchClearAll 已删除），
             理由同 12-mine.js 的「我的收藏」入口 —— 提示与徽标统一看 newEp。 */
          mineNav = 'fav';
          renderMineBody();
          return;
        }
        var el = ev.target;
        while (el && el !== box && !el.getAttribute('data-epw-key')) el = el.parentNode;
        if (!el || el === box) return;
        var key = el.getAttribute('data-epw-key');
        var nowOn = !el.classList.contains('on');
        epwatchSetWatching(key, nowOn);
        renderMineEpwatch();          /* 重绘以同步状态与计数 */
        setStatus(nowOn ? '已加入追剧清单' : '已从追剧清单移除');
      });
    }
  }

  function renderMineSetting(){
    var head = mineBackHtml('设置');
    setHtml(mineBodyEl, head +
      /* b286：原「个人资料」升级为「账号」——昵称/头像 + 登录注册 + 云备份。
         右侧按钮文案随登录态变化：未登录显示「登录」并高亮（引导注册），
         已登录显示用户名，让用户一眼看到当前用哪个账号。
         账号状态由 acCurrentName() 提供（定义在 23-account.js）。 */
      /* b352：设置项按「组」包成卡片（照参考图的分组）——
         1) 账号 + 外观   2) 权限   3) 备份与恢复 + 存储占用
         4) 追剧更新 + 后台保活 (+开屏/调试) + 跳转管理 + 播放器手势折叠框
         分组只影响排版（.setgrp 负责卡片外壳，见 ui-rest.css）。 */
      '<div class="setgrp">' +
      '<div class="setrow"><span class="grow">账号</span>' +
        '<span class="usub" id="setAccountState">' + esc(acSettingHint()) + '</span>' +
        '<button class="ghost" id="setOpenAccount">' + (acIsLoggedIn() ? '管理' : '登录') + '</button></div>' +
      '<div class="setrow"><span class="grow">外观</span>' +
        '<button class="ghost" id="setOpenTheme">查看</button></div>' +
      '</div>' +
      '<div class="setgrp">' +
      '<div class="setrow"><span class="grow">权限</span>' +
        '<button class="ghost" id="setOpenPerm">管理</button></div>' +
      '</div>' +
      '<div class="setgrp">' +
      /* 备份与恢复：导出/导入全部本地数据（不含视频、下载记录、日志） */
      '<div class="setrow"><span class="grow">备份与恢复</span>' +
        '<button class="ghost" id="setOpenBackup">管理</button></div>' +
      /* 存储占用（b183）：localStorage 配额满会静默丢数据，
         把用量摆到明面上，让用户能自查。点开看按键名明细。 */
      '<div class="setrow"><span class="grow">存储占用</span>' +
        '<span class="usub" id="setStoreState">' + fmtBytes(lsUsage().total) + '</span>' +
        '<button class="ghost" id="setOpenStore">查看</button></div>' +
      '</div>' +
      '<div class="setgrp">' +
      /* 追剧更新（b196）：取消总开关，改为「追剧清单」二级页入口。
         清单里有剧就自动检查（6 小时限流），清空即停止，不再需要单独开关。 */
      '<div class="setrow"><span class="grow">追剧更新</span>' +
        '<span class="usub" id="setEpwatchState">' + _epwSubText() + '</span>' +
        '<button class="ghost" id="setOpenEpwatch">管理</button></div>' +
      '<div class="setrow"><span class="grow">后台保活</span>' +
        '<span class="usub" id="setKeepAliveState">—</span>' +
        '<button class="sw" id="setKeepAlive" type="button" role="switch" aria-checked="false"><i></i></button></div>' +
      /* b97：开屏页面开关。状态由 Android 侧 SharedPreferences 持久化，
         永久生效直到再次切换（下次启动/开屏时生效）。
         b98：入口与 Peak 同门槛（同调试模式行）：未解锁 Peak 时整行隐藏，解锁见 unlockPeak。 */
      '<div class="setrow" id="setSplashRow" style="' + (peakRevealed ? '' : 'display:none') +
        '"><span class="grow">开屏页面</span>' +
        '<span class="usub" id="setSplashState">—</span>' +
        '<button class="sw" id="setSplash" type="button" role="switch" aria-checked="true"><i></i></button></div>' +
      /* 调试模式：入口与 Peak 同门槛，未解锁 Peak 时整行隐藏（解锁见 unlockPeak） */
      '<div class="setrow" id="setDebugRow" style="' + (peakRevealed ? '' : 'display:none') +
        '"><span class="grow">调试模式</span>' +
        '<span class="usub" id="setDebugState">' + (debugMode ? '已开启' : '已关闭') + '</span>' +
        '<button class="sw' + (debugMode ? ' on' : '') + '" id="setDebug" type="button" role="switch" aria-checked="' + (debugMode ? 'true' : 'false') + '"><i></i></button></div>' +
      '<div class="setrow"><span class="grow">跳转管理</span>' +
        /* b332：计数要给 id —— 在「跳转管理」浮层里清空后，这一行不会重绘，
           没有 id 就没法原地刷新，用户会看到清空了的旧数字（refreshJumpCountLabel）。 */
        '<span class="usub" id="setJumpCount">' + jumpDramaCount() + ' 部</span>' +
        '<button class="ghost" id="setJumpMgr">管理</button></div>' +

      "<div class='setfold gestfold" + (gestOpen ? " on" : "") + "' id='setGestFold'>" +
        "<button class='setfold-h' id='setGestToggle' type='button'>" +
          "<span class='sf-name'>播放器手势</span>" +
          "<span class='sf-arrow' id='setGestArrow'>" + (gestOpen ? "收起" : "展开") + "</span>" +
        "</button>" +
        "<div class='setfold-b' id='setGestBody'>" +
          gestRowHtml("dbl", "双击") +
          gestRowHtml("horiz", "横向滑动") +
          gestRowHtml("leftV", "左侧上下滑") +
          gestRowHtml("rightV", "右侧上下滑") +
          gestRowHtml("longPress", "长按加速") +
        "</div>" +
      "</div>" +
      "</div>", '11-sm-backup:1097');

    /* 账号 / 外观：二级页入口（b286：原 setOpenProfile 改为账号页） */
    var op = document.getElementById('setOpenAccount');
    if (op) op.addEventListener('click', function(){ mineNav = 'account'; renderMineBody(); });
    var ot = document.getElementById('setOpenTheme');
    if (ot) ot.addEventListener('click', function(){ mineNav = 'theme'; renderMineBody(); });
    var opm = document.getElementById('setOpenPerm');
    if (opm) opm.addEventListener('click', function(){ mineNav = 'perm'; renderMineBody(); });
    var obk = document.getElementById('setOpenBackup');
    if (obk) obk.addEventListener('click', function(){ mineNav = 'backup'; renderMineBody(); });
    var ost = document.getElementById('setOpenStore');
    if (ost) ost.addEventListener('click', function(){ showStoreUsage(); });
    /* 追剧清单入口（b196） */
    var oepw = document.getElementById('setOpenEpwatch');
    if (oepw) oepw.addEventListener('click', function(){ mineNav = 'epwatch'; renderMineBody(); });

    /* 隐藏入口：连点「版本」行 5 次（2 秒内）弹出密码框，替代原主页标题连点 */
    var verRow = document.getElementById('setVersionRow');
    if (verRow && !verRow.dataset.bound){
      verRow.dataset.bound = '1';
      verRow.addEventListener('click', function(){ peakTap(); });
    }

    var gfold = document.getElementById("setGestToggle");
    if (gfold) gfold.addEventListener("click", function(){
      gestOpen = !gestOpen;
      try { localStorage.setItem(GEST_OPEN_KEY, gestOpen ? "1" : "0"); } catch (e) {}
      var gcard = document.getElementById("setGestFold");
      var garrow = document.getElementById("setGestArrow");
      if (gcard) gcard.classList.toggle("on", gestOpen);
      if (garrow) garrow.textContent = gestOpen ? "收起" : "展开";
    });
    var gopts = mineBodyEl.querySelectorAll(".gopt");
    for (var gi = 0; gi < gopts.length; gi++){
      gopts[gi].addEventListener("click", function(){
        var gk = this.getAttribute("data-gest");
        gestSet(gk, this.getAttribute("data-gv"));
        var gsel = this.parentNode;
        if (gsel){
          var gbtns = gsel.querySelectorAll(".gopt");
          for (var bi = 0; bi < gbtns.length; bi++) gbtns[bi].classList.toggle("on", gbtns[bi] === this);
        }
      });
    }

    /* 后台保活开关：状态由 Android 侧持久化，此处只负责读取回显与切换 */
    /* 内联样式兜底：不依赖 CSS 类，保证 5 个手势各自成卡片、名称与选项分行 */
    var gcards = mineBodyEl.querySelectorAll('.setrow.gest');
    for (var ci = 0; ci < gcards.length; ci++){
      var gc = gcards[ci];
      gc.style.display = 'block';
      gc.style.width = '100%';
      gc.style.boxSizing = 'border-box';
      gc.style.padding = '12px';
      gc.style.margin = '0 0 12px';
      gc.style.border = '1px solid var(--line)';
      gc.style.borderRadius = '12px';
      gc.style.background = 'var(--panel2)';
      var gnm = gc.querySelector('.grow');
      if (gnm){ gnm.style.display = 'block'; gnm.style.width = '100%'; gnm.style.margin = '0 0 10px'; }
      var gop = gc.querySelector('.gopts');
      if (gop){ gop.style.display = 'flex'; gop.style.flexWrap = 'wrap'; gop.style.width = '100%'; gop.style.gap = '8px'; }
    }
    var kaBtn = document.getElementById('setKeepAlive');
    var kaState = document.getElementById('setKeepAliveState');
    function renderKeepAlive(on, available){
      if (!kaBtn) return;
      if (!available){
        kaBtn.disabled = true;
        kaBtn.classList.remove('on');
        kaBtn.setAttribute('aria-checked', 'false');
        if (kaState) kaState.textContent = '不可用';
        return;
      }
      kaBtn.disabled = false;
      kaBtn.classList.toggle('on', !!on);
      kaBtn.setAttribute('aria-checked', on ? 'true' : 'false');
      if (kaState) kaState.textContent = on ? '已开启' : '已关闭';
    }
    /* b97：原生保活启停结果回调（失败自动重试后仍失败时，把真实结果提示给用户）。
       开关保持用户意图状态，仅用副文字与状态条提示实际生效结果。 */
    window.__rmpKeepAlive = function(ok, msg){
      if (!ok && kaState) kaState.textContent = '启动失败';
      if (msg) setStatus(msg, !ok);
    };
    (function(){
      var ok = false, on = false;
      try {
        if (window.AndroidPeak && typeof AndroidPeak.isKeepAlive === 'function'){
          ok = true;
          on = !!AndroidPeak.isKeepAlive();
        }
      } catch (e) {}
      if (ok) setKeepAliveHint(on);   /* 回显同时刷新连点入口的前置条件缓存 */
      renderKeepAlive(on, ok);
    })();
    if (kaBtn) kaBtn.addEventListener('click', function(){
      if (kaBtn.disabled) return;
      var next = !kaBtn.classList.contains('on');
      try {
        if (window.AndroidPeak && typeof AndroidPeak.setKeepAlive === 'function'){
          AndroidPeak.setKeepAlive(next);
          setKeepAliveHint(next);     /* 同步连点入口的前置条件缓存 */
          renderKeepAlive(next, true);
          setStatus(next ? '后台保活已开启' : '后台保活已关闭');
          return;
        }
      } catch (e) {}
      setKeepAliveHint(false);
      renderKeepAlive(false, false);
    });

    /* 开屏页面开关：状态由 Android 侧 SharedPreferences 持久化（b97）。
       设置成功后永久有效，直到再次切换；切换结果下次启动/开屏时生效。 */
    var spBtn = document.getElementById('setSplash');
    var spState = document.getElementById('setSplashState');
    function renderSplash(on, available){
      if (!spBtn) return;
      if (!available){
        spBtn.disabled = true;
        spBtn.classList.remove('on');
        spBtn.setAttribute('aria-checked', 'false');
        if (spState) spState.textContent = '不可用';
        return;
      }
      spBtn.disabled = false;
      spBtn.classList.toggle('on', !!on);
      spBtn.setAttribute('aria-checked', on ? 'true' : 'false');
      if (spState) spState.textContent = on ? '已开启' : '已关闭';
    }
    (function(){
      var ok = false, on = true;
      try {
        if (window.AndroidPeak && typeof AndroidPeak.getSplashEnabled === 'function'){
          ok = true;
          on = !!AndroidPeak.getSplashEnabled();
        }
      } catch (e) {}
      renderSplash(on, ok);
    })();
    if (spBtn) spBtn.addEventListener('click', function(){
      if (spBtn.disabled) return;
      var next = !spBtn.classList.contains('on');
      try {
        if (window.AndroidPeak && typeof AndroidPeak.setSplashEnabled === 'function'){
          AndroidPeak.setSplashEnabled(next);
          renderSplash(next, true);
          setStatus(next ? '开屏页面已开启，下次启动生效' : '开屏页面已关闭，下次启动直接进入主页');
          return;
        }
      } catch (e) {}
      renderSplash(!next, false);
    });

    /* 调试模式开关：开启后点卡片弹全部信息，不进入播放 */
    var dbgBtn = document.getElementById('setDebug');
    var dbgState = document.getElementById('setDebugState');
    if (dbgBtn) dbgBtn.addEventListener('click', function(){
      var next = !dbgBtn.classList.contains('on');
      setDebugMode(next);
      dbgBtn.classList.toggle('on', next);
      dbgBtn.setAttribute('aria-checked', next ? 'true' : 'false');
      if (dbgState) dbgState.textContent = next ? '已开启' : '已关闭';
      setStatus(next ? '调试模式已开启：点击卡片显示详情数据' : '调试模式已关闭');
    });

    var cj = document.getElementById('setJumpMgr');
    if (cj) cj.addEventListener('click', openJumpAdmin);
  }

  /* ===================== 权限（二级页）=====================
     三项：通知权限 / 画中画 / 电池优化。存储走 SAF 授权，无需处理。
     状态查询与申请动作都交给原生 PermissionBridge（window.RMPPerm），
     桥缺失时（如桌面浏览器调试）退化为「不支持」而非报错。 */
  function permBridge(){
    return (window.RMPPerm && typeof window.RMPPerm === 'object') ? window.RMPPerm : null;
  }
  function permState(){
    var b = permBridge();
    var st = { notif: -1, pip: -1, battery: -1, pipSupported: false };
    if (!b) return st;
    try {
      st.notif = b.notifState();
      st.pip = b.pipState();
      st.battery = b.batteryState();
      st.pipSupported = !!b.pipSupported();
    } catch (e) {}
    return st;
  }
  /* 状态码 -> 文案与颜色：
     -1 不支持 / 0 未开启 / 1 已开启 / 2 已限制（系统级限制，跳设置也未必能开） */
  function permText(code){
    if (code === 1) return '已开启';
    if (code === 0) return '未开启';
    if (code === 2) return '受限';
    return '不支持';
  }
  function renderMinePermission(){
    var st = permState();
    /* 原生回调（通知权限申请结果）：只在该页可见时刷新，避免影响其它页面 */
    window.__rmpPermResult = function(kind, ok){
      if (mineNav !== 'perm') return;
      renderMineBody();
      setStatus((kind === 'notif' ? '通知权限' : '权限') + (ok ? '已开启' : '未开启'),
        !ok);
    };
    function row(id, label, desc, code, actText){
      var cls = (code === 1) ? 'ok' : (code === 0 ? 'warn' : 'sub');
      return '<div class="setrow"><span class="grow">' + label + '</span>' +
        '<span class="usub perm-' + cls + '">' + permText(code) + '</span>' +
        '<button class="ghost" id="' + id + '">' + actText + '</button></div>' +
        '<div class="perm-desc">' + desc + '</div>';
    }
    setHtml(mineBodyEl, mineBackHtml('权限') +
      row('permNotif', '通知权限',
        '用于后台保活与下载进度的常驻通知。',
        st.notif, st.notif === 1 ? '查看' : '去开启') +
      row('permPip', '画中画',
        '允许播放时缩小为系统小窗，可边播边用其它应用。',
        st.pipSupported ? st.pip : -1,
        st.pip === 1 ? '查看' : '去开启') +
      row('permBattery', '电池优化',
        '关闭对本应用的电池优化，避免后台播放被系统杀死。',
        st.battery, st.battery === 1 ? '查看' : '去设置') +
      '<div class="perm-tip">存储权限本应用已通过系统文件选择器（SAF）授权，无需额外开启。</div>', '12-mine:44');

    function bind(id, fn){
      var el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', fn);
    }
    bind('permNotif', function(){
      var b = permBridge();
      if (!b){ setStatus('当前环境不支持', true); return; }
      if (st.notif === 1){ b.openNotifSettings(); return; }
      b.requestNotif();
      /* 系统弹窗回调不在前端，延迟刷新一次状态即可（判错也不影响，最多维持旧值） */
      setTimeout(function(){ if (mineNav === 'perm') renderMineBody(); }, 900);
    });
    bind('permPip', function(){
      var b = permBridge();
      if (!b){ setStatus('当前环境不支持', true); return; }
      b.openPipSettings();
    });
    bind('permBattery', function(){
      var b = permBridge();
      if (!b){ setStatus('当前环境不支持', true); return; }
      b.openBatterySettings();
      setTimeout(function(){ if (mineNav === 'perm') renderMineBody(); }, 900);
    });
  }

  /* ===================== 个人资料（二级页）=====================
     原设置页的「头像 + 昵称」折叠框迁移至此，独立成页。 */
  function renderMineProfile(){
    var head = mineBackHtml('个人资料');
    var nick = userProfile.name === '未登录用户' ? '' : userProfile.name;
    setHtml(mineBodyEl, head +
      '<div class="setrow" style="border:none"><label>昵称</label>' +
        '<input id="setName" type="text" value="' + esc(nick) + '" placeholder="输入昵称">' +
        '<button id="setNameSave" type="button">保存</button></div>' +
      '<div class="setcol"><div class="sc-lab">头像</div>' +
        '<div class="avgrid" id="avGrid">' + avatarOptionsHtml() + '</div></div>', '12-mine:88');

    var nEl = document.getElementById('setName');
    var nBtn = document.getElementById('setNameSave');
    if (nBtn) nBtn.addEventListener('click', function(){
      var v = nEl ? (nEl.value || '').trim() : '';
      userProfile.name = v || '未登录用户';
      saveProfile();
      renderProfile();
      setStatus('昵称已保存');
    });
    /* 头像点选：事件委托，点哪个存哪个，无需手输路径 */
    var avGrid = document.getElementById('avGrid');
    if (avGrid) avGrid.addEventListener('click', function(ev){
      var b = ev.target;
      while (b && b !== avGrid && !b.hasAttribute('data-av')) b = b.parentNode;
      if (!b || b === avGrid) return;
      userProfile.avatar = b.getAttribute('data-av') || '';
      saveProfile();
      syncAvatarGrid();
      renderProfile();
      setStatus(userProfile.avatar ? '头像已更新' : '已恢复默认头像');
    });
  }

  /* ===================== 外观（二级页 · 占位）=====================
     功能待定：主题色 / 列表密度 / 封面比例等。当前仅占位，避免入口点了无反应。 */
  /* ===== 外观设置：深/浅色、主题色、字体 =====
     持久化用 localStorage，与项目既有 *_KEY 约定一致。
     主题落地方式：给 <html> 写 data-theme="dark|light"，
     「跟随系统」时监听 prefers-color-scheme 变化并写同一个属性——
     这样 CSS 侧只需一份 data-theme 规则，不用区分「手动/自动」两种情况。 */
  var THEME_MODE_KEY = 'rmp_theme_mode_v1';   /* auto | dark | light */
  var THEME_COLOR_KEY = 'rmp_theme_color_v1'; /* 预设色 key */
  var FONT_FAMILY_KEY = 'rmp_font_family_v1';
  var FONT_WEIGHT_KEY = 'rmp_font_weight_v1';
  /* 底部栏样式：flat=经典平铺（默认，与历史观感一致） / float=悬浮胶囊 */
  var TAB_STYLE_KEY = 'rmp_tab_style_v1';

  /* 界面风格（b340）：clean=清爽卡片（默认，= 现在的界面）/ glass=液态玻璃
     （css/ui-glass.css）。其余两项是「待做」占位（b357：赛博终端那版已按用户要求
     撤下，位置留成「其他风格」；b361：新拟物那版也已按用户要求撤下），
     选项在页面上置灰显示 —— 一旦选中了没有 CSS 的风格，
     界面会静默退回 clean，用户会以为「点了没反应」。 */
  var UI_STYLE_KEY = 'rmp_ui_style_v1';
  var UI_STYLES = [
    { key:'clean', name:'清爽卡片', todo:false },
    { key:'glass', name:'液态玻璃', todo:false },
    { key:'miuix', name:'Miuix 柔和质感', todo:true },
    { key:'other', name:'其他风格', todo:true }
  ];

  /* 液态玻璃「性能模式」（b365）：'1' = 关掉全部磨砂（连固定栏也不 blur）。
     默认关 —— 只有用户自己去「外观」里打开。
     为什么用 localStorage 而不是只读 CSS：这一档要跟着「风格是不是 glass」
     一起判断（clean 风格下这个开关根本不显示），判断只能由 JS 做。
     写 HTML 属性时也由 JS 负责「开→setAttribute / 关→removeAttribute」，
     见 applyUiStyle —— 属性选择器只看属性在不在，写 "0" 一样会命中。 */
  var GLASS_LITE_KEY = 'rmp_glass_lite_v1';

  /* 预设主题色：brand 为主色，brand2 为渐变副色（比主色亮一档，保持原设计的斜向渐变观感） */
  var THEME_COLORS = [
    { key:'red',    name:'红', brand:'#FF4D6D', brand2:'#FF8A5B' },
    { key:'orange', name:'橙', brand:'#FF7A33', brand2:'#FFB347' },
    { key:'blue',   name:'蓝', brand:'#3D8BFF', brand2:'#5AC8FA' },
    { key:'green',  name:'绿', brand:'#1FBF75', brand2:'#5BE0A0' },
    { key:'purple', name:'紫', brand:'#8A5CF6', brand2:'#B98CFF' },
    { key:'cyan',   name:'青', brand:'#0FB5C9', brand2:'#3FE0E8' }
  ];
  /* 字体族：全部走 CSS 变量，form 控件也统一继承（见上方全局统一字体规则）。
     'sys' 用 system-ui —— 这是 CSS 关键字，语义是「平台默认 UI 字体」，
     在 Android WebView 上会解析到系统当前字体，因此能跟随系统「字体样式」设置；
     旧的 sans-serif 是通用族关键字，由 WebView 内置字体决定，不跟随系统，
     会导致「系统设了拼音体，正文却不是」的问题。 */
  /* 内置字体（不可变基线）。用户导入的字体在运行时追加到 FONT_FAMILIES，
     所以原数组改名 BUILTIN_ 前缀，FONT_FAMILIES 变成它的可变副本 ——
     否则「删除一个用户字体后重建」会把内置项也一起弄丢。 */
  var BUILTIN_FONT_FAMILIES = [
    { key:'sys',    name:'系统默认', css:"system-ui,-apple-system,'PingFang SC','Noto Sans CJK SC',sans-serif" },
    { key:'serif',  name:'衬线',     css:"Georgia,'Songti SC','Noto Serif CJK SC',serif" },
    { key:'mono',   name:'等宽',     css:"Menlo,Consolas,'Courier New',monospace" },
    /* b257：内置霞鹜文楷（SIL OFL 1.1）。
       名字必须与 @font-face 里的 font-family 完全一致，否则浏览器会静默
       回退到后面的兜底字体 —— 表现为「选了这个但毫无变化」。
       兜体里保留系统黑体：子集只收了 GB2312 范围，生僻字不在其中，
       交给系统字体渲染总比显示成方块（.notdef）好。 */
    { key:'wenkai', name:'霞鹜文楷',
      css:"'LXGWWenKai','PingFang SC','Noto Sans CJK SC',sans-serif",
      note:'内置楷体 · 生僻字自动回退系统字体' }
  ];
  /* 运行期可变的字体列表：内置项 + 用户导入项（见 loadUserFonts） */
  var FONT_FAMILIES = BUILTIN_FONT_FAMILIES.slice();
  var FONT_WEIGHTS = [
    { key:'light',  name:'细',   val:'300' },
    { key:'normal', name:'标准', val:'400' },
    { key:'bold',   name:'粗',   val:'600' }
  ];

  /* ===================== 用户导入字体（b259）=====================
     字体文件存在 App 私有目录（getFilesDir()/fonts/），
     经 shouldInterceptRequest 的 /userfont/ 前缀读出。
     这里负责：列出、注入 @font-face、改 FONT_FAMILIES、持久化选中项。

     为什么字体选项要动态拼进 FONT_FAMILIES 而不是写死：
     用户导入的字体数量和名字在运行时才知道，写死就没法用；
     而 applyFont()/renderMineTheme() 都只认这个数组，
     拼进去后两处自动生效，不用改它们的逻辑。 */
  var USER_FONT_PREFIX = 'uf_';        /* key 前缀，区别于内置项 */
  var userFontCache = [];              /* [{name, size}]，来自原生 */

  function userFontKey(fileName){ return USER_FONT_PREFIX + fileName; }

  /* 用户字体的 CSS 家族名：内置项是固定字符串，用户项按文件名生成。
     用文件名而不是 index：重排或删除其它字体时不会串位。 */
  function userFontFamily(fileName){
    return 'RMPUserFont_' + String(fileName).replace(/[^A-Za-z0-9_-]/g, '_');
  }

  /* 读出已导入字体列表并注入 @font-face。
     每次进外观页都会调一次（原生侧只是列目录，很便宜）。 */
  function loadUserFonts(){
    var out = [];
    try {
      if (window.AndroidApp && typeof window.AndroidApp.listUserFonts === 'function'){
        var raw = window.AndroidApp.listUserFonts();
        var arr = JSON.parse(raw || '[]');
        if (arr && arr.length){
          for (var i = 0; i < arr.length; i++){
            out.push({
              name: String(arr[i].name || ''),
              title: String(arr[i].title || arr[i].name || ''),
              size: Number(arr[i].size) || 0
            });
          }
        }
      }
    } catch (e) { out = []; }
    userFontCache = out;
    injectUserFontFaces();
    rebuildFontFamilies();
    return out;
  }

  /* 删除用户字体：弹窗列出可删项。
     不做「长按删除」：字体选项是横滑的按钮条，
     长按与横向拖拽会冲突（手指还没抬起就触发了长按菜单）。 */
  /* ===== 字体的重命名 / 删除（b264 拆成两个独立弹窗）=====
     为什么分开：
       · 放在同一个列表里时，「重命名」和「删除」挤在一行，
         两个按钮视觉权重接近，误触删除的风险不低；
       · 而删除是不可撤销的（字体文件直接删掉，用户得重新从外部导入）。
     所以：两个入口各管一件事，删除额外加一道确认。 */

  /* 重命名入口：列出字体，点一行进入改名弹窗。
     重命名本身没有破坏性，不需要二次确认。 */
  function showFontRenameMenu(){
    var list = userFontCache.slice();
    if (!list.length){ toastMsg('没有可重命名的字体'); return; }
    var h = '';
    for (var i = 0; i < list.length; i++){
      h += '<div class="kv" style="align-items:center">' +
           '<span class="v" style="flex:1;min-width:0">' +
             esc(fontDisplayName(list[i].name, list[i].size, list[i].title)) + '</span>' +
           '<button type="button" class="tbtn" data-fontren="' +
             esc(list[i].name) + '">重命名</button></div>';
    }
    /* 标题与下一步的改名弹窗区分开：两个弹窗都叫「重命名字体」的话，
       用户点进来会以为没反应（标题没变化，只是内容换了）。 */
    openDlg('选择要重命名的字体', h);

    if (dlgBodyEl){
      dlgBodyEl.onclick = function(ev){
        var t = ev.target;
        if (!t || !t.closest) return;
        var rb = t.closest('[data-fontren]');
        if (!rb) return;
        showFontRenameDlg(rb.getAttribute('data-fontren'));
      };
    }
  }

  /* 删除入口：列出字体，点一行先弹确认，确认后才真正删。 */
  function showFontDeleteMenu(){
    var list = userFontCache.slice();
    if (!list.length){ toastMsg('没有可删除的字体'); return; }
    var h = '';
    for (var i = 0; i < list.length; i++){
      h += '<div class="kv" style="align-items:center">' +
           '<span class="v" style="flex:1;min-width:0">' +
             esc(fontDisplayName(list[i].name, list[i].size, list[i].title)) + '</span>' +
           '<button type="button" class="tbtn danger" data-fontdel="' +
             esc(list[i].name) + '">删除</button></div>';
    }
    openDlg('删除导入的字体', h);

    if (dlgBodyEl){
      dlgBodyEl.onclick = function(ev){
        var t = ev.target;
        if (!t || !t.closest) return;
        var b = t.closest('[data-fontdel]');
        if (!b) return;
        confirmDeleteFont(b.getAttribute('data-fontdel'));
      };
    }
  }

  /* 删除确认（b264）。删除会真的删掉字体文件、且无法撤销，
     所以必须让用户明确点一次「删除」。
     弹窗文案带上字体的显示名，避免用户在列表里点错行却不知道删的是哪个。 */
  function confirmDeleteFont(name){
    var shown = name;
    for (var i = 0; i < userFontCache.length; i++){
      if (userFontCache[i].name === name){
        shown = userFontCache[i].title || name;
        break;
      }
    }
    openDlg('确认删除', '<div style="line-height:1.7">确定要删除字体「<b>' +
        esc(shown) + '</b>」吗？</div>' +
        '<div class="tnote">删除后需要重新导入才能使用，此操作无法撤销。</div>', {
      buttons: [
        { t: '取消' },
        { t: '删除', pri: true, side: 'r', danger: true, fn: function(){ doDeleteFont(name); } }
      ]
    });
  }

  /* 真正执行删除。抽成独立函数，确认弹窗与其它调用点共用。 */
  function doDeleteFont(name){
    var ok = false;
    try { ok = window.AndroidApp.removeUserFont(name); } catch (e) { ok = false; }
    if (!ok){ toastMsg('删除失败'); return; }

    /* 若删掉的正是当前选中的字体，切回系统默认，
       否则 FONT_FAMILIES 里没有这一项，applyFont 会退到第一项，
       但 localStorage 里还存着失效 key —— 下次进入又「看起来选中了不存在的项」。 */
    var cur = themeGet(FONT_FAMILY_KEY, 'sys');
    if (cur === userFontKey(name)){
      themeSet(FONT_FAMILY_KEY, 'sys');
    }
    loadUserFonts();
    applyFont();
    renderMineTheme();
    toastMsg('已删除');
  }

  /* 重命名输入弹窗（b263）。
     只改显示名，不改文件名 —— 文件名被 key/URL/CSS 家族名依赖，
     改名会让已保存的选中项失效（详见 UserFontStore 的注释）。 */
  function showFontRenameDlg(fileName){
    if (!fileName){ return; }
    var cur = '';
    for (var i = 0; i < userFontCache.length; i++){
      if (userFontCache[i].name === fileName){
        cur = userFontCache[i].title || '';
        break;
      }
    }
    if (!cur) cur = String(fileName).replace(/\.(ttf|otf)$/i, '');

    /* 用 input 而非 prompt：prompt 在 WebView 里样式不可控，
       且部分 ROM 会直接屏蔽。maxlength 与原生 24 字上限对齐。 */
    var h = '<div style="padding:4px 0">' +
            '<input id="fontRenameInput" type="text" maxlength="24" ' +
            'value="' + esc(cur) + '" ' +
            'style="width:100%;height:40px;padding:0 12px;border-radius:10px;' +
            'border:1px solid var(--line);background:var(--panel2);color:var(--text);' +
            'font-family:inherit;font-size:calc(13.5px * var(--fs-scale,1) * var(--fs-user,1))" ' +
            '>' +
            '<div class="tnote" style="margin-top:8px">只修改显示名称，字体文件本身不变。</div>' +
            '</div>';

    openDlg('重命名字体', h, {
      buttons: [
        { t: '取消' },
        { t: '保存', pri: true, side: 'r', fn: function(){
            var inp = document.getElementById('fontRenameInput');
            var val = inp ? String(inp.value || '').trim() : '';
            if (!val){ toastMsg('名称不能为空'); return; }
            var err = null;
            try { err = window.AndroidApp.renameUserFont(fileName, val); }
            catch (e) { err = '重命名失败'; }
            if (err){ toastMsg(String(err)); return; }
            loadUserFonts();
            applyFont();
            renderMineTheme();
            toastMsg('已重命名');
          } }
      ]
    });

    /* 弹窗打开后聚焦并全选，用户可以直接打字覆盖旧名字。
       延迟一帧：openDlg 里有 rAF 的滚动复位，立即 focus 会被它打断输入法弹出。 */
    setTimeout(function(){
      try {
        var inp = document.getElementById('fontRenameInput');
        if (inp){ inp.focus(); inp.select(); }
      } catch (e) {}
    }, 60);
  }

  /* 原生导入回调（b259）：window.__rmpFontImported(ok, name, err, size)。
     必须挂在 window 上 —— IIFE 内的函数原生调不到。 */
  window.__rmpFontImported = function(ok, name, err, size){
    /* b261：每一步单独包 try，并且提示要尽早发出。
       早先把整个流程包在一个 try 里，任何一步抛错都会跳到最后那个
       catch —— 用户看到的是「处理失败」，而真正的失败点没有信息，
       也没法判断文件到底存没存下来。
       现在改成：先确认导入结果（这一步必须提示），
       再跑后续的加载/应用（失败也不影响「已导入」这个事实）。 */
    if (!ok){
      /* 失败必须给出原因。err 为空时也要说清楚，不能什么都不弹。 */
      var msg = err ? String(err) : '导入失败（未返回原因）';
      try { toastMsg(msg); } catch (e) {}
      return;
    }

    /* 走到这里说明文件已经落盘成功 —— 先把这个结果告诉用户，
       后面无论字体是否应用成功，导入本身是成功的。 */
    try { toastMsg('字体已导入'); } catch (e) {}

    /* 后续步骤失败只影响「是否立即生效」，已导入的事实不变 */
    try { loadUserFonts(); } catch (e) {}
    try { applyFont(); } catch (e) {}
    try {
      /* 导入成功后直接选中它，省去用户再点一次：刚导完就想用，最自然的预期。 */
      themeSet(FONT_FAMILY_KEY, userFontKey(name));
      applyFont();
    } catch (e) {}
    try {
      if (typeof curTab !== 'undefined' && curTab === 'mine'){ renderMineTheme(); }
    } catch (e) {}
  };

  /* 把每个用户字体注入一条 @font-face。
     用一次性 <style> 而不是逐个 createElement('style')：
     字体多了会产生一堆节点，替换一个 style 的 textContent 更干净。 */
  function injectUserFontFaces(){
    try {
      var id = 'rmpUserFontFaces';
      var el = document.getElementById(id);
      if (!el){
        el = document.createElement('style');
        el.id = id;
        document.head.appendChild(el);
      }
      var css = '';
      for (var i = 0; i < userFontCache.length; i++){
        var fn = userFontCache[i].name;
        if (!fn) continue;
        css += "@font-face{font-family:'" + userFontFamily(fn) + "';" +
               "src:url('/userfont/" + encodeURIComponent(fn) + "') format('truetype');" +
               "font-weight:100 900;font-style:normal;font-display:swap}";
      }
      el.textContent = css;
    } catch (e) {}
  }

  /* 重建 FONT_FAMILIES：内置 4 项 + 用户项。
     用户项排在「系统/衬线/等宽/霞鹜文楷」之后，
     避免把内置的默认选项挤到后面。 */
  function rebuildFontFamilies(){
    FONT_FAMILIES = BUILTIN_FONT_FAMILIES.slice();
    for (var i = 0; i < userFontCache.length; i++){
      var fn = userFontCache[i].name;
      if (!fn) continue;
      FONT_FAMILIES.push({
        key: userFontKey(fn),
        name: fontDisplayName(fn, userFontCache[i].size, userFontCache[i].title),
        css: "'" + userFontFamily(fn) + "','PingFang SC','Noto Sans CJK SC',sans-serif",
        user: true,
        file: fn
      });
    }
  }

  /* 列表里显示的名字：去掉扩展名，过长则截断。
     括号里带体积，用户能一眼看出哪个是没子集化的大文件。 */
  function fontDisplayName(fileName, size, title){
    /* 优先用用户设的显示名（b263）。title 为空则退回文件名去扩展名。
       重命名只改这个 title，文件名与 key 保持不变。 */
    var s = (title && String(title).trim()) ? String(title).trim()
                                            : String(fileName).replace(/\.(ttf|otf)$/i, '');
    if (s.length > 12) s = s.slice(0, 12) + '…';
    if (size > 0){
      var mb = size / 1024 / 1024;
      s += ' (' + (mb >= 1 ? mb.toFixed(1) + 'MB' : Math.round(size / 1024) + 'KB') + ')';
    }
    return s;
  }

  function themeGet(k, d){
    try { var v = localStorage.getItem(k); return v === null ? d : v; } catch(e){ return d; }
  }
  function themeSet(k, v){ try { localStorage.setItem(k, v); } catch(e){} }

  /* b216：默认改为浅色（原先默认深色）。仍保留三档 auto/dark/light，
     老用户 localStorage 里已有值的不受影响，只有「从未设置过」的才落到浅色。 */
  function themeMode(){ var m = themeGet(THEME_MODE_KEY, 'light'); return (m==='auto'||m==='light'||m==='dark') ? m : 'light'; }
  function themeColorKey(){
    var k = themeGet(THEME_COLOR_KEY, 'red');
    for (var i=0;i<THEME_COLORS.length;i++) if (THEME_COLORS[i].key===k) return k;
    return 'red';
  }
  function fontFamilyKey(){
    var k = themeGet(FONT_FAMILY_KEY, 'sys');
    for (var i=0;i<FONT_FAMILIES.length;i++) if (FONT_FAMILIES[i].key===k) return k;
    return 'sys';
  }
  function fontWeightKey(){
    var k = themeGet(FONT_WEIGHT_KEY, 'normal');
    for (var i=0;i<FONT_WEIGHTS.length;i++) if (FONT_WEIGHTS[i].key===k) return k;
    return 'normal';
  }

  /* 底部栏样式。默认 flat：老用户升级后界面完全不变，
     不会出现「一打开 App 底栏突然换了个样子」。 */
  function tabStyleKey(){
    var k = themeGet(TAB_STYLE_KEY, 'flat');
    return (k === 'float') ? 'float' : 'flat';
  }

  /* 界面风格（b340）：缺省 clean —— 老用户升级后界面完全不变。
     未知值（比如以后删掉某个风格）一律回退 clean：data-ui 落到空值会让
     ui-glass.css 里所有 html[data-ui="glass"] 规则失配，观感突然变回默认。 */
  function uiStyleKey(){
    var k = themeGet(UI_STYLE_KEY, 'clean');
    for (var i=0;i<UI_STYLES.length;i++) if (UI_STYLES[i].key===k) return k;
    return 'clean';
  }
  /* 性能模式（b365）：缺省关。任何非 '1' 的值都当关（老用户没有这个 key）。 */
  function glassLiteOn(){ return themeGet(GLASS_LITE_KEY, '0') === '1'; }
  /* 样式落地只做一件事：给 body 挂/摘 tab-float。
     所有悬浮样式的 CSS 都写在 body.tab-float 前缀下，
     flat 模式下这些规则一条都不匹配 —— 这是「默认不变」的保证方式，
     而不是靠 JS 逐条撤销样式（那样一定会漏）。 */
  /**
   * 悬浮胶囊栏的宽度分配：每个 tab 用自己标签的实测宽度。
   *
   * 核心约束（来自悬浮 tab 方案的第三节）：任一时刻栏内总宽必须恒等于栏宽。
   *
   * 每个 tab 宽度不同时，「未选中项等分剩余空间」这个公式不再适用 ——
   * pillW 随选中项变化（源管理 3 字比其他的宽），等分会导致总和跟着变：
   *     选中 2 字项 → 总宽 262；选中「源管理」→ 总宽 273（都远小于栏宽 360）
   * 所以未选中项宽度必须由「当前选中项的 pillW」反推：
   *     slotW = (barW - pillW_of_current) / (N - 1)
   * 这样总和精确等于栏宽，栏体不抖动。
   *
   * 代价（可接受）：切换 tab 时未选中项宽度会有几像素的变化，
   * 因为分母里的 pillW 换了。栏体本身纹丝不动——这是用户实际注意到的层面。
   */
  function syncTabFloatVars(retry){
    if (!tabbarEl || tabStyleKey() !== 'float') return;

    var items = tabbarEl.querySelectorAll('.tbi');
    var n = items.length;
    if (!n) return;

    /* 栏内可用宽度：去掉左右内边距（胶囊本身也有 padding） */
    var cs = null;
    try { cs = getComputedStyle(tabbarEl); } catch (e) {}
    var padL = cs ? (parseFloat(cs.paddingLeft) || 0) : 0;
    var padR = cs ? (parseFloat(cs.paddingRight) || 0) : 0;
    var barW = tabbarEl.clientWidth - padL - padR;
    /* 首帧可能还没布局完（刚挂上 tab-float，浏览器尚未重排），稍后再算。
       重试有上限：底栏在播放器全屏等场景会长期不可见，
       无上限重试等于给主线程挂了个永久定时器。 */
    if (barW <= 0){
      var r = (retry || 0) + 1;
      if (r <= 10) setTimeout(function(){ syncTabFloatVars(r); }, 60);
      return;
    }

    /* 图标与内边距：必须与 CSS 严格一致，否则算出的胶囊宽度与实际渲染不符
       （表现：胶囊里文字被裁掉一点，或右侧留白过多）。
       对应 pages.css 的 body.tab-float .tbi .tb-i{width:20px}
       与 .tbi.on .tb-l{margin-left:6px}。改 CSS 时记得同步这里。
       为什么不用计算样式读：.tb-l 在 max-width:0 下量不到真实宽度，
       所以文字宽只能靠 scrollWidth 单独取。

       PAD_H=14 是照参考图反推的：参考图胶囊宽高比约 1.92，
       按 2 字标签（图标20+间距6+文字24）算，两边各 14px 才能到 ~1.9。
       之前是 8px，胶囊只有 60px 宽、比例 1.58，看起来像按钮而不像胶囊。 */
    var ICON = 20, GAP = 6, PAD_H = 14;

    /* 找出当前选中的 tab，记下它自己的展开宽度 */
    var selIdx = -1, selPillW = 0, slotW = 0;
    for (var i = 0; i < n; i++){
      if (items[i].classList && items[i].classList.contains('on')){ selIdx = i; break; }
    }

    /* 逐个 tab 写宽度：选中的用自己 pillW，其余用反推的 slotW。
       先算 pillW 需要文字实测宽，用 scrollWidth（不受 max-width 影响）。 */
    function labelWidthOf(el){
      var lb = el.querySelector('.tb-l');
      if (!lb) return 0;
      var raw = lb.scrollWidth || 0;
      if (raw > 0) return raw;
      /* 兜底：文字还没排版出来时按中文字号估算（中文近似方块字） */
      var fs = 0;
      try { fs = parseFloat(getComputedStyle(lb).fontSize) || 0; } catch (e) {}
      if (!fs) fs = 10.5;
      return (lb.textContent || '').length * fs;
    }

    /* 第一遍：求各 tab 的展开宽度 */
    var pillWs = [];
    for (var k = 0; k < n; k++){
      pillWs[k] = ICON + GAP + Math.ceil(labelWidthOf(items[k])) + PAD_H * 2;
    }

    if (selIdx >= 0){
      selPillW = pillWs[selIdx];
      slotW = (barW - selPillW) / Math.max(n - 1, 1);
      /* 下限保护：未选中项至少要放得下图标，否则图标互相压住。
         上限保护：不能超过栏宽本身。 */
      var minSlot = ICON + 10;
      if (slotW < minSlot){
        slotW = minSlot;
        /* 窄屏回缩：slot 被下限抬高后，选中项必须同比例回缩，
           否则总和超过栏宽会撑破（文档第三节末尾强调的坑）。 */
        selPillW = barW - slotW * (n - 1);
        var minPill = ICON + PAD_H * 2;
        if (selPillW < minPill) selPillW = minPill;
      }
    } else {
      /* 没有选中项（理论上不会发生）：全部等分 */
      slotW = barW / n;
      selPillW = slotW;
    }

    /* 第二遍：把宽度写到各 tab 上 */
    for (var m = 0; m < n; m++){
      var w = (m === selIdx) ? selPillW : slotW;
      if (w < 0) w = 0;
      items[m].style.setProperty('--tb-w', w.toFixed(2) + 'px');
      /* 选中项的文字要能完整显示：把它的 label 上限放宽到实际文字宽，
         否则 max-width:90px 会把「源管理」这类 3 字标签截断。 */
      var lbEl = items[m].querySelector('.tb-l');
      if (lbEl){
        if (m === selIdx){
          var need = Math.ceil(labelWidthOf(items[m])) + 2;
          lbEl.style.setProperty('--tb-lw', need + 'px');
        } else {
          lbEl.style.removeProperty('--tb-lw');
        }
      }
    }
  }

  function applyTabStyle(){
    try {
      var on = (tabStyleKey() === 'float');
      if (document.body && document.body.classList){
        document.body.classList.toggle('tab-float', on);
      }
      if (on){
        syncTabFloatVars();
      } else {
        /* b235：切回平铺时清掉 JS 写下的内联宽度变量。
           flat 模式的 CSS 不读 --tb-w/--tb-lw，所以不清也不会立刻出错；
           但若用户在同一会话里再切回悬浮，syncTabFloatVars 之前的
           首帧会用上一次的过期宽度渲染（表现为胶囊先闪一下错误的宽度）。
           这几个属性只由 syncTabFloatVars 写入，清理是安全且完整的。 */
        clearTabFloatVars();
      }
    } catch (e) {}
  }

  /* 界面风格落地（b340）：只给 <html> 写一个 data-ui 属性。
     风格样式全部写在 html[data-ui="glass"] 前缀下（css/ui-glass.css）；
     clean 一条规则都不匹配 —— 与 tab-float 同一套「默认观感不变」的实现方式。
     首帧也要在 index.html 的 prepaint 里读一次，否则启动会闪一帧默认皮肤。 */
  function applyUiStyle(){
    try { document.documentElement.setAttribute('data-ui', uiStyleKey()); } catch(e){}
    /* 性能模式（b365）：和 data-ui 一起落地 —— 两者都是「风格」的一部分，
       分成两处挂必然有一处会忘（index.html 的 prepaint 也得同步，见那边）。
       关的时候必须 removeAttribute：CSS 侧是 [data-glass-lite] 属性选择器，
       写 data-glass-lite="0" 一样会命中。 */
    try {
      if (glassLiteOn()) document.documentElement.setAttribute('data-glass-lite', '1');
      else document.documentElement.removeAttribute('data-glass-lite');
    } catch(e){}
  }

  /** 清掉 syncTabFloatVars 写在元素上的内联变量（b235）。 */
  function clearTabFloatVars(){
    if (!tabbarEl) return;
    var items = tabbarEl.querySelectorAll('.tbi');
    for (var i = 0; i < items.length; i++){
      try { items[i].style.removeProperty('--tb-w'); } catch (e) {}
      var lb = items[i].querySelector('.tb-l');
      if (lb){ try { lb.style.removeProperty('--tb-lw'); } catch (e) {} }
    }
  }

  var _mqDark = null;
  __store.def('_mqDark', 'ui', _mqDark, function(){ return _mqDark; }, function(v){ _mqDark = v; });
  function systemPrefersDark(){
    /* 首选原生桥：Configuration.uiMode 是系统「深色模式」开关的真实来源。
       WebView 的 prefers-color-scheme 读的是宿主 Activity 主题（isLightTheme），
       在主题为深色基底时会恒返回 dark，与系统开关脱节——这正是
       「系统没开深色，App 里『跟随系统』却是黑的」的原因。 */
    try {
      if (window.RMPTheme && typeof window.RMPTheme.systemDark === 'function'){
        return !!window.RMPTheme.systemDark();
      }
    } catch(e){}
    /* 降级：没有桥时用媒体查询（主题已改为 Light 基底，此时结果与系统一致） */
    try { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
    catch(e){ return false; }
  }
  /* 系统深浅色变化时通知网页：原生 onConfigurationChanged 会调用此函数 */
  function onSystemThemeChanged(){
    if (themeMode() === 'auto') applyTheme();
    /* 转屏/折叠/栏高变化时安全区也会变，一并重算 */
    applySafeArea();
  }
  try { window.onSystemThemeChanged = onSystemThemeChanged; } catch(e){}
  /* 把「模式」解析成实际的 dark/light，并写入 data-theme */
  function applyTheme(){
    var mode = themeMode();
    var resolved = (mode === 'auto') ? (systemPrefersDark() ? 'dark' : 'light') : mode;
    try { document.documentElement.setAttribute('data-theme', resolved); } catch(e){}
    /* 同步 meta theme-color，让状态栏跟随，避免亮色下状态栏仍是黑的 */
    try {
      var mc = document.querySelector('meta[name="theme-color"]');
      /* b340：状态栏底色除了随明暗，还要随界面风格 —— 液态玻璃的底色
         与默认的 #F5F6F8 / #0F1115 差很远，不改会在顶部露出一条不搭的色带。
         与 index.html prepaint 里的两个值必须一致。 */
      var uiK = uiStyleKey();
      var isGlass = (uiK === 'glass');
      var mcCol = resolved === 'dark'
        ? (isGlass ? '#080B14' : '#0F1115')
        : (isGlass ? '#E9EDFB' : '#F5F6F8');
      if (mc) mc.setAttribute('content', mcCol);
    } catch(e){}
    /* 同步状态栏/导航栏图标明暗：深色主题用浅色图标，浅色主题用深色图标。
       缺了这一步，浅色主题下状态栏图标仍是白色，白底白字不可见。 */
    try {
      if (window.RMPTheme && typeof window.RMPTheme.setSystemBarsDark === 'function'){
        window.RMPTheme.setSystemBarsDark(resolved === 'dark');
      }
    } catch(e){}
  }
  function applyThemeColor(){
    var key = themeColorKey(), c = THEME_COLORS[0];
    for (var i=0;i<THEME_COLORS.length;i++) if (THEME_COLORS[i].key===key) c = THEME_COLORS[i];
    try {
      var st = document.documentElement.style;
      st.setProperty('--brand', c.brand);
      st.setProperty('--brand2', c.brand2);
      /* 从 hex 推出 rgba 版本：--brand-shadow/.92 用于品牌点发光和计数角标底色，
         这两处原本写死成 rgba(255,77,109,...)，换色后不跟随。 */
      var rgb = hexToRgb(c.brand);
      if (rgb){
        st.setProperty('--brand-shadow', 'rgba(' + rgb + ',.75)');
        st.setProperty('--brand-92', 'rgba(' + rgb + ',.92)');
        /* 列表选中态/筛选胶囊底色用的淡主色，原本在两处 CSS 里写死成
           rgba(255,77,109,.12)，换主题色后不跟随，这里一并下发。 */
        st.setProperty('--brand-12', 'rgba(' + rgb + ',.12)');
      }
    } catch(e){}
  }
  function hexToRgb(hex){
    if (!hex) return '';
    var h = String(hex).replace('#','');
    if (h.length === 3) h = h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    if (h.length !== 6) return '';
    var n = parseInt(h, 16);
    if (!isFinite(n)) return '';
    return ((n>>16)&255) + ',' + ((n>>8)&255) + ',' + (n&255);
  }
  function applyFont(){
    var fk = fontFamilyKey(), wk = fontWeightKey();
    var fam = FONT_FAMILIES[0].css, w = '400';
    for (var i=0;i<FONT_FAMILIES.length;i++) if (FONT_FAMILIES[i].key===fk) fam = FONT_FAMILIES[i].css;
    for (var j=0;j<FONT_WEIGHTS.length;j++) if (FONT_WEIGHTS[j].key===wk) w = FONT_WEIGHTS[j].val;
    try {
      var st = document.documentElement.style;
      st.setProperty('--font-family', fam);
      st.setProperty('--font-weight', w);
      /* 同时写 data-fw，供 CSS 里针对已显式 font-weight 的元素做归一化覆盖 */
      document.documentElement.setAttribute('data-fw', w);
    } catch(e){}
  }
  /* 外观总入口：所有「持久化在本地、需要落到 DOM 上」的视觉设置都从这里应用。
     新增一项设置时记得加进来，否则重启后会读不到（设置存了但没生效）。 */
  function applyAppearance(){
    applyTheme(); applyThemeColor();
    /* b259：必须先加载用户字体再 applyFont。
       applyFont 从 FONT_FAMILIES 里按 key 找 CSS，而用户字体只有
       loadUserFonts() 之后才存在于数组里。顺序反了的话，
       重启后用户选中的自定义字体会找不到 → 静默退回系统字体，
       表现为「设置里有记录但字体没生效」。 */
    try { loadUserFonts(); } catch (e) {}
    applyFont();
    applyTabStyle();
    /* b340：界面风格必须进这个总入口，否则设置了但重启后读不到 */
    applyUiStyle();
  }

  /* ===== 安全区（状态栏/导航栏）高度注入 =====
     Android WebView 的 env(safe-area-inset-*) 支持不完整，常恒为 0。
     主界面是沉浸式布局，若顶部安全区为 0，内容会钻到状态栏底下与时间/电量重叠。
     这里从原生读真实高度写入 --sat/--sab，CSS 侧用 var(--sat,env(...)) 取值。 */
  var _safeLast = '';
  function applySafeArea(){
    try {
      if (window.RMPTheme && typeof window.RMPTheme.systemBarInsets === 'function'){
        /* 原生回传 "top,bottom,left,right"（CSS px）。
           四个方向都要，因为挖孔位置随屏幕方向变化：竖屏在顶部，横屏旋转后跑到左侧。
           旧版本只取 top/bottom，横屏时左侧内容会被前摄遮住。 */
        var raw = String(window.RMPTheme.systemBarInsets() || '0,0,0,0');
        var parts = raw.split(',');
        function num(i){
          var v = parseInt(parts[i], 10);
          return isFinite(v) && v > 0 ? v : 0;
        }
        /* b368（性能）：值没变就别写。往 :root 写自定义属性会让整份样式失效，
           而键盘开合 / resize 时这个函数会被反复调到（见 22-footer.js 的合并定时器）
           —— 安全区在键盘弹出时根本没变，写一遍等于白重算一次全页样式。 */
        var key = num(0) + ',' + num(1) + ',' + num(2) + ',' + num(3);
        if (key === _safeLast) return;
        _safeLast = key;
        var st = document.documentElement.style;
        st.setProperty('--sat', num(0) + 'px');
        st.setProperty('--sab', num(1) + 'px');
        st.setProperty('--sal', num(2) + 'px');
        st.setProperty('--sar', num(3) + 'px');
      }
    } catch(e){}
  }
  /* 暴露给原生：onPageFinished 后原生会调 window.applySafeArea() 重新取值。
     IIFE 内的函数默认不可见，必须显式挂到 window 上。 */
  try { window.applySafeArea = applySafeArea; } catch(e){}

  /* 跟随系统：监听变化。旧 WebView 用 addListener，新用 addEventListener。 */
  (function(){
    try {
      __store.set('_mqDark', window.matchMedia('(prefers-color-scheme: dark)'));
      var h = function(){ if (themeMode() === 'auto') applyTheme(); };
      if (_mqDark.addEventListener) _mqDark.addEventListener('change', h);
      else if (_mqDark.addListener) _mqDark.addListener(h);
    } catch(e){}
  })();

  var FS_USER_KEY = 'rmp_fs_user_v1';
  /* 用户字号倍率：与自动的 --fs-scale 相乘，默认 1。
     范围 0.85~1.30 与外观页滑杆的 85%~130% 对齐。 */
  function getFsScaleUser(){
    var v = parseFloat(themeGet(FS_USER_KEY, '1'));
    if (!isFinite(v) || v < 0.85 || v > 1.30) v = 1;
    return v;
  }
  function setFsScaleUser(v){
    if (!isFinite(v)) return;
    if (v < 0.85) v = 0.85;
    if (v > 1.30) v = 1.30;
    themeSet(FS_USER_KEY, String(v));
    try { document.documentElement.style.setProperty('--fs-user', v.toFixed(4)); } catch(e){}
  }
  function applyFsUser(){
    try { document.documentElement.style.setProperty('--fs-user', getFsScaleUser().toFixed(4)); } catch(e){}
  }

  function renderMineTheme(){
    var mode = themeMode(), ck = themeColorKey(), fk = fontFamilyKey(), wk = fontWeightKey();

    /* extraCls（b258）：给容器加额外类名。
       字体选项有 4 项、每项中文 3~4 字，在 .tsel 的 flex-wrap:wrap 下会折成两行；
       这里用 tsel-scroll 改成单行横向滚动，见 pages.css。 */
    function seg(list, cur, attr, nameAttr, extraCls){
      var h = '<div class="tsel' + (extraCls ? ' ' + extraCls : '') + '">';
      for (var i=0;i<list.length;i++){
        h += '<button type="button" class="topt' + (list[i].key===cur?' on':'') +
             '" ' + attr + '="' + list[i].key + '">' + list[i].name + '</button>';
      }
      return h + '</div>';
    }

    var h = mineBackHtml('外观');

    /* 深色/浅色 */
    h += '<div class="tsec"><div class="ttitle">深色 / 浅色</div>' +
      seg([{key:'auto',name:'跟随系统'},{key:'dark',name:'深色'},{key:'light',name:'浅色'}], mode, 'data-tmode') +
      '</div>';

    /* 主题色：色块 */
    h += '<div class="tsec"><div class="ttitle">主题色</div><div class="tswatches">';
    for (var i=0;i<THEME_COLORS.length;i++){
      var c = THEME_COLORS[i];
      h += '<button type="button" class="tsw' + (c.key===ck?' on':'') + '" data-tcolor="' + c.key +
           '" aria-label="' + c.name + '" style="background:linear-gradient(135deg,' + c.brand + ',' + c.brand2 + ')">' +
           '<span class="tsw-nm">' + c.name + '</span></button>';
    }
    h += '</div></div>';

    /* 界面风格（b340）：五项并列，未做的两项置灰 + 「待做」标。
       只改材质不改布局 —— 底部栏的平铺/悬浮仍由「底部栏样式」那一项独立控制。 */
    h += '<div class="tsec"><div class="ttitle">界面风格</div>' +
      '<div class="tsel tsel-scroll">';
    for (var si=0; si<UI_STYLES.length; si++){
      var stl = UI_STYLES[si];
      h += '<button type="button" class="topt' + (stl.key===uiStyleKey() ? ' on' : '') +
           (stl.todo ? ' todo' : '') + '" data-tui="' + stl.key + '"' +
           (stl.todo ? ' disabled' : '') + '>' + stl.name +
           (stl.todo ? '<i class="topt-todo">待做</i>' : '') + '</button>';
    }
    /* 说明跟着选中的风格走（可选风格不止一种，一行静态文案说不了） */
    var uiNote = {
      clean: '清爽卡片：默认风格，白底卡片 + 柔和渐变底',
      glass: '液态玻璃：半透明玻璃卡片 + 柔和渐变底，深色 / 浅色各一套'
    };
    h += '</div>' +
      '<div class="tnote">' + (uiNote[uiStyleKey()] || uiNote.clean) + '</div></div>';

    /* 性能模式（b365）：只给液态玻璃看 —— 这一档挂的规则全在
       html[data-ui="glass"][data-glass-lite] 前缀下，clean 风格下开了也没意义，
       所以干脆不显示，省得用户点了没反应（和「待做」那几项一个道理）。
       b365 已经把卡片/控件的模糊删掉了（见 ui-glass.css §4/§5），
       这里关掉的是剩下那 5 个固定层（底栏 / 顶栏 / 菜单 / 回到顶部 / 吸顶头）。 */
    if (uiStyleKey() === 'glass'){
      h += '<div class="tsec"><div class="ttitle">性能模式</div>' +
        seg([{key:'0',name:'关'},{key:'1',name:'开'}], glassLiteOn() ? '1' : '0', 'data-tlite') +
        '<div class="tnote">开启后关闭全部磨砂模糊，底色会提实一点；低端机 / 发热 / 省电时用</div></div>';
    }

    /* 图标库（b230）：三选一，切换后需要重启才能全部生效 ——
       因为已渲染到 DOM 里的图标是字符串快照，不重绘就还是旧图。
       这里不做「局部重绘」而是直接重启：图标散布在十几个页面，
       逐个重绘的代码量远大于重启，且容易漏掉某个已缓存的列表。 */
    h += '<div class="tsec"><div class="ttitle">图标库</div>' +
      seg([{key:'current',name:'Normal'},{key:'material',name:'Material'},
           {key:'lucide',name:'Lucide'},{key:'phosphor',name:'Phosphor'}],
          iconSetKey(), 'data-ticon') +
      '<div class="tnote">切换后自动重启应用生效</div></div>';

    /* 底部栏样式：经典平铺 / 悬浮胶囊。
       两项的 tab 数量、点击行为完全一致，只改布局表现。 */
    h += '<div class="tsec"><div class="ttitle">底部栏样式</div>' +
      seg([{key:'flat',name:'经典平铺'},{key:'float',name:'悬浮胶囊'}],
          tabStyleKey(), 'data-ttab') +
      '<div class="tnote">悬浮胶囊：选中的标签会撑开并显示文字</div></div>';

    /* ===== 字体 / 字重 / 字号（b265 重构）=====
       旧版把这三项塞进同一个 tsec，前面各挂一个 .tlabel 标签行，
       而该 tsec 的标题也叫「字体」—— 于是页面上出现两个「字体」，
       且「字重」「字号」没有自己的标题，只能靠左侧小标签辨认。
       现在改成三个独立分组，各自有 .ttitle，与「主题色」「图标库」同级：
       结构一致了，用户不需要在两套视觉模式之间切换理解。 */
    h += '<div class="tsec"><div class="ttitle">字体</div>' +
      seg(FONT_FAMILIES, fk, 'data-tfont', null, 'tsel-scroll') + '</div>';

    h += '<div class="tsec"><div class="ttitle">字重</div>' +
      seg(FONT_WEIGHTS, wk, 'data-tweight') + '</div>';

    /* 字号滑杆：复用播放器既有的 --fs-scale，范围与 PL 页保持一致。
       数值放在标题行右侧（.ttitle-right），不再单独占一列 .tval ——
       滑杆本来就占满宽度，右侧再挤一个百分比会压缩可拖动区域。 */
    var fsCur = getFsScaleUser();
    h += '<div class="tsec"><div class="ttitle">字号' +
         '<span class="ttitle-val" id="tFsVal">' + Math.round(fsCur*100) + '%</span></div>' +
         '<input type="range" id="tFsRange" class="trange" min="85" max="130" step="5" value="' +
         Math.round(fsCur*100) + '">' +
         '</div>';

    /* 字体管理动作（导入/重命名/删除）。
       长说明文字（格式、大小上限、生僻字回退）不再常驻页面，
       移进「导入字体」的确认弹窗与提示里 —— 常驻会让页面尾部变吵，
       而这些信息只在「准备导入」那一刻才需要。 */
    var hasUserFont = false;
    for (var uf = 0; uf < FONT_FAMILIES.length; uf++){
      if (FONT_FAMILIES[uf].user){ hasUserFont = true; break; }
    }
    h += '<div class="trow trow-actions">' +
         '<button type="button" class="tbtn" id="tFontImport">导入字体</button>' +
         (hasUserFont ? '<button type="button" class="tbtn" id="tFontRen">重命名</button>' : '') +
         /* b265：入口按钮不再用红色。删除前有二次确认，
            警示放在确认弹窗的「删除」按钮上更有效 ——
            页面上三个按钮里单独一个红字，只是让这一行看起来更吵。 */
         (hasUserFont ? '<button type="button" class="tbtn" id="tFontDel">删除</button>' : '') +
         '</div>';

    setHtml(mineBodyEl, h, '12-mine:356');

    /* --- 事件绑定 --- */
    function bindAll(sel, handler){
      var els = mineBodyEl.querySelectorAll(sel);
      for (var i = 0; i < els.length; i++){
        (function(el){
          el.addEventListener('click', function(){ handler.call(el); });
        })(els[i]);
      }
    }
    bindAll('[data-tmode]', function(){
      themeSet(THEME_MODE_KEY, this.getAttribute('data-tmode'));
      applyTheme(); renderMineTheme();
    });
    bindAll('[data-tcolor]', function(){
      themeSet(THEME_COLOR_KEY, this.getAttribute('data-tcolor'));
      applyThemeColor(); renderMineTheme();
    });
    bindAll('[data-tui]', function(){
      /* 「待做」的两项带 disabled：本来就不会触发 click，这层判断是兜底 */
      if (this.disabled) return;
      themeSet(UI_STYLE_KEY, this.getAttribute('data-tui'));
      /* applyTheme 顺带重写状态栏底色（随风格变），必须一起调 */
      applyUiStyle(); applyTheme(); renderMineTheme();
    });
    bindAll('[data-ticon]', function(){
      var k = this.getAttribute('data-ticon');
      if (k === iconSetKey()) return;          /* 点当前项不重启，避免误触 */
      iconSetApply(k);
      /* 立即重启：restartApp 已在「备份恢复」流程验证过，
         走 Activity 重建 → 重新 loadDataWithBaseURL，等价冷启动。
         不用 location.reload()：那样不会重新读 index.html，图标还是旧的。 */
      if (typeof restartApp === 'function'){ restartApp(); }
      else { try { location.reload(); } catch (e) {} }
    });
    bindAll('[data-tlite]', function(){
      themeSet(GLASS_LITE_KEY, this.getAttribute('data-tlite'));
      applyUiStyle();      /* 挂/摘 data-glass-lite，立即生效，不用重启 */
      renderMineTheme();
    });
    bindAll('[data-ttab]', function(){
      themeSet(TAB_STYLE_KEY, this.getAttribute('data-ttab'));
      applyTabStyle();
      renderMineTheme();
    });
    bindAll('[data-tfont]', function(){
      themeSet(FONT_FAMILY_KEY, this.getAttribute('data-tfont'));
      applyFont(); renderMineTheme();
    });

    /* ---- 导入 / 删除用户字体（b259） ---- */
    var importBtn = document.getElementById('tFontImport');
    if (importBtn){
      importBtn.addEventListener('click', function(){
        if (!window.AndroidApp || typeof window.AndroidApp.pickFontFile !== 'function'){
          toastMsg('当前环境不支持导入字体');
          return;
        }
        /* b265：导入前先说明限制，再把用户送进文件选择器。
           这段话原本常驻在外观页底部，让页面尾部变吵；
           而它只在「准备导入」这一刻才有用，放进这个提示里正合适。 */
        openDlg('导入字体', '<div style="line-height:1.75">' +
          '选择 TTF 或 OTF 字体文件，单个不超过 25MB。<br>' +
          '字体中缺少的生僻字仍由系统字体显示。</div>' +
          '<div class="tnote" style="margin-top:10px">' +
          '提示：未经子集化的字体往往有 20MB 以上、数万个字形，' +
          '导入后切换页面可能变慢。建议使用已裁剪的字体。</div>', {
          buttons: [
            { t: '取消' },
            { t: '选择文件', pri: true, side: 'r', fn: function(){
                try {
                  /* 「正在处理」提示要在选完文件之后才有意义，
                     但这里先给一句，避免用户以为点了没反应。 */
                  window.AndroidApp.pickFontFile();
                } catch (e){ toastMsg('打开文件选择器失败'); }
              } }
          ]
        });
      });
    }
    var renBtn = document.getElementById('tFontRen');
    if (renBtn){
      renBtn.addEventListener('click', function(){ showFontRenameMenu(); });
    }
    var delBtn = document.getElementById('tFontDel');
    if (delBtn){
      delBtn.addEventListener('click', function(){ showFontDeleteMenu(); });
    }
    bindAll('[data-tweight]', function(){
      themeSet(FONT_WEIGHT_KEY, this.getAttribute('data-tweight'));
      applyFont(); renderMineTheme();
    });
    var fsr = document.getElementById('tFsRange');
    if (fsr){
      fsr.addEventListener('input', function(){
        var v = parseInt(this.value, 10) || 100;
        setFsScaleUser(v/100);
        var lab = document.getElementById('tFsVal');
        if (lab) lab.textContent = v + '%';
      });
    }
  }


  if (tabbarEl) tabbarEl.addEventListener('click', function(ev){
    var b = ev.target;
    while (b && b !== tabbarEl && !(b.getAttribute && b.getAttribute('data-tab'))) b = b.parentNode;
    if (!b || b === tabbarEl) return;
    goTab(b.getAttribute('data-tab'));
  });

  /* ===== 我的页入口 ===== */
  dnavHistoryEl.addEventListener('click', function(){ mineNav = 'history'; renderMineBody(); });
  dnavFavEl.addEventListener('click', function(){
    /* b318：这里原来调 epwatchClearAll()（进收藏页就清掉「我的」页顶部的
       「N 部有更新」）。现在不这么做 —— 顶部提示与卡片徽标统一看 newEp，
       徽标还在就说明这条更新用户还没被正式告知过，提示自然该在。
       两者一起等到「下次检查确认没有新集」时收掉（见 epwatchStore 的清零分支）。 */
    mineNav = 'fav'; renderMineBody();
  });
  dnavSettingEl.addEventListener('click', function(){ mineNav = 'setting'; renderMineBody(); });
  /* 检查版本更新：与二级视图无关，直接弹窗/Toast，不切 mineNav。
     图标用描边 SVG（ICON_SVG.refresh），内联注入——单文件应用无外部资源，
     「缓存」即随 index.html 一次性加载，无额外请求。 */
  (function(){
    var b = document.getElementById('dnavUpdate');
    if (!b) return;
    var ic = b.querySelector('.ic');
    if (ic) setHtml(ic, iconSvg('refresh'), '12-mine:413');
    b.addEventListener('click', function(){ checkAppUpdate(); });
  })();
  if (dnavLogEl) dnavLogEl.addEventListener('click', function(){ mineNav = 'log'; renderMineBody(); });
  /* 下载缓存：先用内存里的任务镜像把页面画出来（快照即渲染），
     再在下一帧去原生对账。原来的顺序是先同步跨桥拉全量列表（排序 + JSON 序列化 +
     大字符串过 JNI）然后才渲染，老手机上就是「点进去白屏一下突然全出来」。 */
  if (dnavDlEl) dnavDlEl.addEventListener('click', function(){
    mineNav = 'dl';
    dlTab = 0;
    renderMineBody();          /* 用现有 dlTasks 快照立即出画面 */
    setTimeout(function(){
      dlRefresh();             /* 再去原生取真值 */
      dlRefreshView();
    }, 0);
  });
  dlBindDelegates();
  /* 放到下一个 tick：下载相关变量在本段脚本下方才赋值 */
  setTimeout(function(){ dlRefresh(); dlRenderBadge(); }, 0);

  /* 我的页新增设置项：用户协议与免责声明 / 关于 */
  var setAgreeEl = document.getElementById('setAgree');
  if (setAgreeEl) setAgreeEl.addEventListener('click', openAgreement);
  var setAboutEl = document.getElementById('setAbout');
  if (setAboutEl) setAboutEl.addEventListener('click', openAbout);

  /* 通用弹窗关闭（右上 ✕ / 点遮罩） */
  var dlgMaskEl = document.getElementById('dlgMask');
  var dlgCloseEl = document.getElementById('dlgClose');
  if (dlgCloseEl) dlgCloseEl.addEventListener('click', closeDlg);
  if (dlgMaskEl) dlgMaskEl.addEventListener('click', maskClick(function(ev){
    /* 判断顺序有讲究：
       1) ev.target 必须是遮罩本身 —— 点弹窗内部冒泡上来不该触发关闭；
       2) MASK_CLOSE_ENABLED 已由 maskClick 统一拦下（全局策略，当前为关）；
       3) dlgNoMaskClose 是单个弹窗的额外锁定（如「发现新版本」），
          语义是「比全局更严」，与全局开关叠加而非互相覆盖。 */
    if (ev.target === dlgMaskEl && !dlgNoMaskClose) closeDlg();
  }));

  /* 版本号展示：由 APP_VER/APP_BUILD 统一驱动（静态 HTML 文本仅为 JS 执行前的兜底）。
     b198：此前只更新了设置页的 #setVersionRow .vval，首页顶部的 #brandVer 从来没被写过，
     于是 index.html 里那句硬编码的 v1.0.9 一直显示 —— 这就是「首页还是 1.0.9」的原因。
     两处必须一起驱动，否则版本号会再次漂移。 */
  (function(){
    var vv = document.querySelector('#setVersionRow .vval');
    if (vv) vv.textContent = appVerText();
    var bv = document.getElementById('brandVer');
    if (bv) bv.textContent = 'RayMaxPlayer ' + APP_VER;
  })();

  /* Peak 隐藏入口：版本行连点 5 次。绑在这里（而非设置页）保证任何标签下都可用 */
  var verBindEl = document.getElementById('setVersionRow');
  if (verBindEl && !verBindEl.dataset.bound){
    verBindEl.dataset.bound = '1';
    verBindEl.addEventListener('click', function(){ peakTap(); });
  }

  /* ===================== 通用弹窗：用户协议 / 关于 / 启动免责协议 ===================== */
  var dlgNoMaskClose = false;   /* b216：点遮罩是否不关闭 */
  __store.def('dlgNoMaskClose', 'ui', dlgNoMaskClose, function(){ return dlgNoMaskClose; }, function(v){ dlgNoMaskClose = v; });
  var dlgTitleEl = document.getElementById('dlgTitle');
  var dlgBodyEl = document.getElementById('dlgBody');
  var dlgFootEl = document.getElementById('dlgFoot');
  /* modal 弹窗（b51 启动免责协议）不允许点遮罩 / ✕ 关闭，必须明确点按钮 */
  var dlgModal = false;
  /* 接受回调：由 opts.onAccept 注入，「同意」路径调用 */
  var dlgAckFn = null;
  __store.def('dlgAckFn', 'ui', dlgAckFn, function(){ return dlgAckFn; }, function(v){ dlgAckFn = v; });

  function dlgIsOpen(){
    return !!(dlgMaskEl && dlgMaskEl.classList.contains('show'));
  }
  /* 弹窗内容区滚动复位（b50）：元素处于 display:none 时浏览器会忽略 scrollTop 赋值，
     因此「打开不在顶部」的根因是把复位写在了显示之前。必须在 mask 显示之后再复位。 */
  function dlgScrollTop(){
    if (dlgBodyEl) dlgBodyEl.scrollTop = 0;
  }
  /* 底部按钮区（b51）：list = [{t:'按钮文案', pri:true, side:'r', fn:function(){}}]
     - side 默认 'l'（左侧组，用于「不同意」）；'r' 进右侧组，多个相邻排列
     - 点击后先关闭弹窗再执行 fn（fn 内可能再次打开弹窗，如「同意」后弹提示）
     - list 为空 / 未传时自动隐藏按钮区（旧的 openDlg(t,h) 调用因此不会残留按钮） */
  function dlgSetButtons(list){
    if (!dlgFootEl) return;
    setHtml(dlgFootEl, '', '12-mine:484');
    if (!list || !list.length){ dlgFootEl.style.display = 'none'; return; }
    var lg = document.createElement('div'); lg.className = 'lgrp';
    var rg = document.createElement('div'); rg.className = 'rgrp';
    var sp = document.createElement('div'); sp.className = 'sp';
    for (var i = 0; i < list.length; i++){
      (function(b){
        var el = document.createElement('button');
        el.type = 'button';
        /* danger（b265）：危险动作按钮。与 pri 可共存 ——
           删除确认需要「主按钮位置 + 危险配色」，
           两者作用在不同维度（位置 / 语义），不冲突。 */
        el.className = 'dbtn' + (b.pri ? ' pri' : '') + (b.danger ? ' danger' : '');
        el.textContent = b.t || '';
        el.disabled = !!b.dis;
        if (b.act) el.setAttribute('data-dlg-act', b.act);
        el.addEventListener('click', function(){
          var fn = b.fn;
          closeDlg(true);
          if (typeof fn === 'function') fn();
        });
        (b.side === 'r' ? rg : lg).appendChild(el);
      })(list[i]);
    }
    dlgFootEl.appendChild(lg);
    dlgFootEl.appendChild(sp);
    dlgFootEl.appendChild(rg);
    dlgFootEl.style.display = '';
  }
  /* 打开弹窗：opts = {modal:true, buttons:[...], onAccept:fn}（opts 可省略） */
  function openDlg(title, html, opts){
    if (!dlgMaskEl) return;
    opts = opts || {};
    dlgModal = !!opts.modal;
    /* b216：dismissible=false 时点遮罩不关闭（更新弹窗用）。
       与 dlgModal 的区别：dlgModal 会连 ✕ 一起隐藏，
       但更新弹窗需要保留 ✕ 让用户能关，只是不该「点外面就没了」。 */
    dlgNoMaskClose = (opts.dismissible === false);
    __store.set('dlgNoMaskClose', dlgNoMaskClose);
    __store.set('dlgAckFn', (typeof opts.onAccept === 'function') ? opts.onAccept : null);
    if (dlgTitleEl) dlgTitleEl.textContent = title;
    if (dlgBodyEl) setHtml(dlgBodyEl, html, '12-mine:517');
    /* modal 弹窗隐藏 ✕：否则用户点了 ✕ 又会被启动检查重新弹出，体验割裂 */
    if (dlgCloseEl) dlgCloseEl.style.display = dlgModal ? 'none' : '';
    dlgSetButtons(opts.buttons);
    dlgMaskEl.classList.add('show');
    /* 显示后同步复位一次；下一帧再复位一次，兼容内容高度随后变化（图片/字体撑开）的情况。
       源管理「使用方法」、「用户协议与免责声明」、「关于」等所有弹窗共用此处。 */
    dlgScrollTop();
    if (window.requestAnimationFrame) requestAnimationFrame(dlgScrollTop);
  }
  /* 关闭弹窗：force=true 时忽略 modal 限制（按钮点击走此路径） */
  function closeDlg(force){
    if (dlgModal && !force) return;
    dlgModal = false;
    __store.set('dlgAckFn', null);
    if (dlgMaskEl) dlgMaskEl.classList.remove('show');
    dlgNoMaskClose = false;
    __store.set('dlgNoMaskClose', false);
    if (dlgFootEl) dlgFootEl.style.display = 'none';
  }

  /* ===================== 启动免责协议（b51）=====================
     每次启动强制弹窗（modal，不可点遮罩/✕关闭）：
       · 左「不同意」        -> 调用原生桥退出应用（桥缺失时逐级降级）
       · 右「同意・不再提示」 -> 记录本地豁免标记，后续启动不再弹出
     豁免标记带版本号（_v51），协议文案改动时可换 key 让老用户重新确认。 */
  /* b339：改过协议文案必须同步升 key（_v51 → _v52）——
     否则老用户本地存着 _v51 = '1'，永远看不到新条款。
     这次改的是「六、隐私说明」（补上数据离开本机的三种操作）与
     「五、侵权处理」（改成真实可达的联系地址），属于实质性变更。 */
  var DISCLAIMER_KEY = 'rmp_disclaimer_v52';
  function disclaimerAcked(){
    try { return lsGet(DISCLAIMER_KEY) === '1'; } catch (e) { return false; }
  }
  function setDisclaimerAck(noMore){
    try {
      if (!noMore) return;
      lsSet(DISCLAIMER_KEY, '1');
      /* b339：顺手清掉上一版的已读标记，别让旧 key 一直挂在本地存储里
         （它已从备份键表里移除，留着只是垃圾；不清也不影响功能）。 */
      localStorage.removeItem('rmp_disclaimer_v51');
    } catch (e) {}
  }
  /* 「不同意」退出应用：优先 AndroidApp.exitApp()（Java 侧 finishAffinity）；
     桥未注入时降级 window.close()，再不行给出明确提示，避免看起来「点了没反应」。 */
  function exitAppNative(){
    var done = false;
    try {
      if (window.AndroidApp && typeof window.AndroidApp.exitApp === 'function'){
        window.AndroidApp.exitApp(); done = true;
      }
    } catch (e) {}
    if (!done){
      /* open / close 分别 try：某些 WebView 实现里 window.open 直接抛错，
         若与 close 写在同一 try 内，close 会被连带跳过，导致点了「不同意」毫无反馈。 */
      try { if (typeof window.open === 'function') window.open('', '_self'); } catch (e2) {}
      try { if (typeof window.close === 'function') window.close(); } catch (e3) {}
      setStatus('已拒绝免责声明，请手动退出应用', true);
      renderEmpty('已拒绝免责声明<br>请按系统返回键退出应用', '⚠️');
    }
  }
  function showDisclaimer(){
    if (disclaimerAcked()) return;
    openDlg('免责声明', agreementHtml(), {
      modal: true,
      buttons: [
        { t: '不同意', side: 'l', fn: exitAppNative },
        { t: '同意・不再提示', side: 'r', pri: true, fn: function(){ setDisclaimerAck(true); } }
      ]
    });
  }

  /* ===================== 对外联系方式（b339）=====================
     反馈 / 版权投诉的唯一对外通道。协议（第五、七条）与「关于」页共用这一处，
     避免两处各写一个地址又对不上。
     取的是本项目的公开发布仓库（应用内「检查版本更新」也是从这个仓库的 Releases 拉的，
     见 AppBridge 的 UPDATE_API）。要换邮箱或别的入口，只改这一行。 */
  var CONTACT_URL = 'https://github.com/cocolin000/Public_APK/issues';

  /* 用户协议与免责声明（通用草案，可按需替换文案） */
  function agreementHtml(){
    var h = '';
    h += '<h4>一、服务说明</h4>本应用是第三方网络视频聚合工具（播放器），仅提供播放器与链接解析能力，'
       + '不提供、不存储、不托管任何音视频内容，也不对第三方内容的合法性、准确性、完整性作任何保证。';
    h += '<h4>二、内容来源</h4>应用内影视信息与播放地址均来自第三方公开网站的公开接口，'
       + '或由用户自行添加的播放源；版权归原网站及权利人所有。本应用不对第三方内容进行编辑、上传或二次分发。';
    h += '<h4>三、使用限制</h4>用户应遵守所在国家/地区的法律法规及第三方网站的服务条款，'
       + '不得将本应用用于任何侵权、违法或商业化用途；因使用本应用产生的法律后果由用户自行承担。';
    h += '<h4>四、免责条款</h4>本应用按“现状”提供，不对可用性、连续性、无错误或不含有害程序作任何承诺。'
       + '对于因使用或无法使用本应用而导致的任何直接或间接损失，开发者不承担责任。';
    /* b339：这一条前后改过两次，都是因为它原来写的做不到：
       ① 最初写「请通过应用内『我的 → 错误日志』反馈入口通知开发者」——那个入口
          默认不显示，普通用户走不到，通道事实上不存在；
       ② 改成「核实后将尽快移除相关链接或下架相关播放源」——本应用没有任何内置源，
          也没有服务端，根本没有「播放源」可下架，等于对权利人许了个空诺。
       现在按实际能力写：源由用户自己添加、存在本机，能停用/删除的是用户；
       我们能做的只有「收到域名后，在后续版本里禁止添加它」。 */
    h += '<h4>五、侵权处理</h4>本应用不内置任何影视源，也不提供、不托管任何音视频内容；'
       + '播放源由用户自行添加并仅保存在本机，用户可在「源管理」中随时停用或删除。'
       + '若权利人认为某一域名或播放源侵犯其合法权益，'
       + '请通过「我的 → 关于 RayMaxPlayer → 反馈与侵权联系」提供的地址告知，'
       + '本应用将在后续版本中禁止添加该域名。';
    /* b339：原来说「数据仅保存在本机，卸载即被清除」—— 与实际不符：
       WebDAV 备份会把整份数据上传到用户自己配的服务器、备份可导出成文件留在设备上、
       保存图片会写进系统相册（卸载后仍在）。这里按「默认 + 用户主动发起的外传」分开写。 */
    h += '<h4>六、隐私说明</h4>本应用不收集、不上传任何个人身份信息，不含数据统计与广告 SDK。'
       + '播放记录、收藏、播放源配置等数据默认保存在本机（应用内部存储），卸载应用即被清除。<br>'
       + '以下操作会让数据离开本机，且均由用户自行发起：'
       + '将备份上传至用户自行配置的 WebDAV 服务器；将备份导出为文件保存至用户选择的位置；'
       + '将图片保存到系统相册。上述数据不由本应用代为上传，其去向由用户自行决定。<br>'
       + '账号与「云备份」在当前版本为本地模拟，账号及相关数据同样只保存在本机'
       + '（详见「我的 → 账号」页说明）。';
    h += '<h4>七、协议变更</h4>本协议可能随版本更新调整，继续使用即视为接受变更后的条款；'
       + '条款有实质变更时，应用会在下次启动时重新弹出本协议供用户确认。';
    h += '<div class="osub">用户继续使用本应用，即视为已阅读并同意上述条款。</div>';
    return h;
  }

  /* 关于 RayMaxPlayer */
  function aboutHtml(){
    var h = '';
    h += '<div class="kv"><span class="k">应用名称</span><span class="v">RayMaxPlayer</span></div>'
       + '<div class="kv"><span class="k">版本</span><span class="v">' + appVerShort() + '</span></div>'
       + '<div class="kv"><span class="k">包名</span><span class="v">com.RayMaxPlayer.app</span></div>'
       + '<div class="kv"><span class="k">构建类型</span><span class="v">' + esc(appBuildTypeText()) + '</span></div>'
       /* b339：原本文案写「短剧 / 影视榜单聚合播放」，这两块早在短剧入口下线时就没了
          （见 13-paging.js 的「短剧/榜单客户端切片逻辑已随入口移除」）。改成当前真实功能。 */
       + '<div class="kv"><span class="k">功能简介</span><span class="v">影视搜索与片库分类、' +
         '多播放源自定义与管理、直播 / 直链订阅、DLNA 投屏、离线下载缓存</span></div>';
    h += '<h4>开源组件</h4>本应用在实现中使用了以下开源项目，谨向作者与社区致谢：';
    /* b339：清单按 app/build.gradle 的 implementation 对齐补齐。
       原来漏了 OkHttp / Jsoup / JsonPath 三个主力依赖（源解析与网络全靠它们），
       却列了 org.json —— 它只是 testImplementation（单测替 android.jar 的空桩），
       运行时用的是 Android 平台自带的 org.json，不算我们引入的组件。 */
    h += '<ul>'
       + '<li>OkHttp (com.squareup.okhttp3) —— HTTP 客户端，源解析与下载请求</li>'
       + '<li>Jsoup (org.jsoup) —— HTML 解析，网页源（CSS 选择器规则）用</li>'
       + '<li>JsonPath (com.jayway.jsonpath) —— JSON 取值，接口源（JsonPath 规则）用</li>'
       + '<li>jUPnP (org.jupnp) —— UPnP/DLNA 协议栈，用于投屏设备发现与媒体控制</li>'
       + '<li>Jetty (org.eclipse.jetty) —— 内嵌 HTTP 服务，用于 UPnP 描述与事件回调</li>'
       + '<li>Servlet API (javax.servlet) —— Java Servlet 规范接口</li>'
       + '<li>SLF4J (org.slf4j) —— 日志门面</li>'
       + '<li>desugar_jdk_libs (Android) —— Java 8+ 语言特性兼容支持</li>'
       + '<li>霞鹜文楷 LXGW WenKai (LXGW) —— 内置中文字体（可选），SIL Open Font License 1.1</li>'
       + '</ul>';
    h += '<div class="osub">以上组件均按其各自的开源许可证分发（如 Apache-2.0、EPL-1.0、EDL-1.0、'
       + 'CDDL + GPLv2 with Classpath Exception、MIT 等）；各组件完整许可证文本详见其官方仓库或发行包内的 '
       + 'LICENSE / NOTICE 文件。</div>';
    /* b257：OFL 1.1 要求「许可证随字体一起分发」，且用户能读到。
       放在 assets/fonts/OFL.txt 里用户看不见，所以这里给一段可复制的声明。
       不内嵌全文：OFL 全文约 4KB，塞进弹窗会把「关于」页撑得很长，
       而许可证允许以「指向官方地址」的方式提供。 */
    h += '<h4>内置字体许可</h4>'
       + '<div class="osub">霞鹜文楷（LXGW WenKai）Copyright (c) 2021 LXGW，'
       + '基于 Fontworks Klee One 衍生，以 SIL Open Font License 1.1 授权。'
       + '本应用内置的是按常用字符集裁剪的子集版本（未修改字形设计），'
       + '允许随本应用免费分发；字体本身不得单独售卖。'
       + '许可证全文见 https://scripts.sil.org/OFL 。</div>';
    h += '<h4>免责声明</h4>本应用为第三方聚合工具，不提供、不存储、不托管任何音视频内容；'
       + '所有影视信息与播放地址均来自互联网第三方公开接口，版权归原网站及权利人所有。'
       + '请勿将本应用用于任何商业或侵权用途。';
    /* b339：给一个真实可达的联系方式。
       原来这里（以及免责协议第五、七条）只写了一个默认不显示的入口，
       普通用户走不到 —— 协议里承诺的「侵权处理」通道事实上不存在。 */
    h += '<h4>反馈与侵权联系</h4>'
       + '<div class="osub">播放异常、功能建议、版权投诉都请走这里：<br>'
       + '<b>' + esc(CONTACT_URL) + '</b><br>'
       + '反馈版权问题时请附上涉事域名或源地址。本应用不内置任何播放源，'
       + '源由用户自行添加并保存在本机，可在「源管理」中停用或删除；'
       + '希望本应用禁止添加某域名，也可在此告知。</div>';
    return h;
  }

  function openAgreement(){ openDlg('用户协议与免责声明', agreementHtml()); }
  function openAbout(){
    /* b339：联系方式放在正文里只能看不能点（弹窗是 WebView 里的普通 HTML，
       点 <a href> 会把整个应用页面导航走），所以另给一个复制按钮。 */
    openDlg('关于 RayMaxPlayer', aboutHtml(), {
      buttons: [
        { t: '复制联系方式', side: 'l', fn: function(){
          elogCopy(CONTACT_URL, '已复制联系方式');
        } },
        { t: '知道了', side: 'r', pri: true }
      ]
    });
  }

  loadProfile();

  /* 首页状态条只服务影视搜索 / 片库列表（正在搜索、共 N 部、第 x/y 页…）。
     其它标签页（分类页 / 源管理 / 我的）与播放中的提示不再写这里，
     避免切回首页时看到与搜索无关的文案。 */
  function homeStatusAllowed(){
    if (curTab !== 'home') return false;
    return !(playerEl && playerEl.classList.contains('show'));
  }
  /* b84：全站提示的唯一出口。
     分流规则（用户的明确要求：首页不再显示任何报错，报错都去「错误日志」）：
       · isErr 且属「校验类提示」（请先/该/无效的/内容为空…）→ 仍留在状态栏，用红字，
         因为这类是「你这一步操作不合法」的即时反馈，挪进日志等于点了没反应；
       · isErr 且属真正的失败/异常（加载失败/网络异常/解析失败/code≠0…）→ 只写进错误日志，
         状态栏静默，用户到「我的 → 错误日志」查看与复制；
       · 非 isErr → 原样显示状态栏（加载中/已恢复/已复制…）。
     顺带修掉一个老问题：以前非首页时 homeStatusAllowed() 直接 return，分类页与我的页里
     发生的报错被静默丢弃；现在这类报错照样落日志，不再丢。 */
  var ELOG_HINT_RE = /^(请|该|内容为空|无效的|尚未|暂不|至少)/;
  function setStatus(msg, isErr, _noToast){
    var m = String(msg == null ? '' : msg);
    if (isErr && !ELOG_HINT_RE.test(m)){
      elogAdd('ui', m);
      return;
    }
    if (!homeStatusAllowed()){
      /* b123：非首页时的校验类提示原本在这里被直接丢弃。
         典型场景：在直链页点一个已过期的地址，livePlayById 调
         setStatus('该地址已过期…', true)，文案匹配 ELOG_HINT_RE 走到这里，
         而 curTab 是 'live' 不是 'home'，于是什么都不显示 ——
         用户看到的就是「点了没反应」，反复点也一样。
         这类提示是「你这一步不合法」的即时反馈，必须让用户看见，
         改走原生 Toast（不依赖首页状态条是否存在）。
         注意 _noToast：toastMsg 在原生桥不可用时会回退调 setStatus，
         不带该标记会形成 setStatus → toastMsg → setStatus 无限递归。 */
      if (isErr && !_noToast) toastMsg(m);
      return;
    }
    statusEl.textContent = m;
    statusEl.className = 'status' + (isErr ? ' err' : '');
  }

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
    });
  }

  /* 选集按钮的标签缩写。
     源数据里的 label 经常是「第20150312期」这种又长又带重复前缀的字符串，
     4 列网格只有 ~65px 文字宽，直接塞进去必然截成「20150…」，信息量为零。
     这里做两件事：
       1. 去掉「第」「期」「集」「话」这类前后缀，只留核心编号；
       2. 仍然太长时保留头部 + 尾部（2025...32），比单纯截头更容易辨认。
     为什么不改数据源：label 还要用于标题栏和进度记录，
     缩写只影响按钮显示，不能污染原始值。 */
  function epLabelShort(label, idx){
    var t = String(label == null ? '' : label).trim();
    if (!t) return '第' + ((idx || 0) + 1) + '集';
    /* 纯数字（含 20150312 这种）直接返回，省得走后面的分支 */
    if (/^\d{1,6}$/.test(t)) return t;
    /* 「第20150312期」→「20150312」；「第12集」→「12」 */
    var m = t.match(/^第\s*([^\s]{1,24})\s*[集期话回篇]$/);
    if (m) t = m[1];
    /* 仍然超过 8 个字符就前后各留 4 个，中间用省略号（不依赖 CSS 截断，
       因为 CSS 截断只会砍尾，把最有区分度的尾部数字丢了） */
    if (t.length > 8) t = t.slice(0, 4) + '…' + t.slice(-3);
    return t;
  }

  function fmtNum(n){
    n = Number(n) || 0;
    if (n >= 100000000) return (n / 100000000).toFixed(2) + '亿';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return String(n);
  }

  /* big 传语义名（'search'/'signal'…），不是 emoji —— 由 icon() 决定画什么（b230） */
  function renderEmpty(text, big){
    setHtml(mainEl, '<div class="empty"><span class="big">' + icon(big || 'search') +
      '</span>' + text + '</div>', '12-mine:706');
    /* 空态不是详情页：清掉详情骨架标记，恢复 #main 正常滚动（b307） */
    setDetailMode(false);
  }

  /* ============ 列表分页（客户端切片追加） ============
     三个列表接口 /api/rank、/api/search、/api/movie/search 后端均无真分页能力
     （rank 忽略 page 参数、聚合搜索去重后语义不可透传、suggest 一次性返回），
     因此首次拉取即拿到完整结果池，前端按 pgSize 切片渲染，点「加载更多」追加下一页。 */
  var pgSize = 20;
  var pgPool = [];
  __store.def('pgPool', 'ui', pgPool, function(){ return pgPool; }, function(v){ pgPool = v; });
  var pgShown = 0;
  var pgType = '';

  /* 影视走服务端真分页（ac=detail&wd=&pg=N 返回 page/pagecount/total），
     与短剧/榜单的客户端切片分开维护状态。 */
  var movieKw = '';
  var moviePage = 1;
  var moviePageCount = 0;
  var movieTotal = 0;
  var movieLoading = false;

  function setPagedPool(list, type, all){
    __store.set('pgPool', list || []);
    pgType = type;
    pgShown = all ? pgPool.length : Math.min(pgSize, pgPool.length);
  }

  function loadMoreHtml(){
    /* 影视搜索与片库都是服务端分页，统一按 movieMode/pgType 判定；
       否则片库会沿用上一轮（短剧/榜单）的 pgType，误判成「没有更多了」。 */
    if (pgType === 'movie' || movieMode === 'lib'){
      if (movieLoading) return '<div class="loadmore done">加载中…</div>';
      if (moviePage < moviePageCount) return '<div class="loadmore"><button id="loadMoreBtn">加载更多</button></div>';
      return '<div class="loadmore done">没有更多了</div>';
    }
    if (pgShown >= pgPool.length){
      return '<div class="loadmore done">没有更多了</div>';
    }
    return '<div class="loadmore"><button id="loadMoreBtn">加载更多</button></div>';
  }

  /* 影视：向服务端请求下一页并追加，不用本地切片。
     搜索结果与分类片库共用此函数：movieMode='search' 走 /api/movie/search，
     'lib' 走 /api/movie/list，两者都依赖 moviePage/moviePageCount 做翻页判定。 */
  function movieLoadMore(){
    if (movieLoading) return;
    if (movieMode !== 'lib' && !movieKw) return;
    if (moviePage >= moviePageCount) return;
    /* 绑定发起时的上下文：若期间用户切了栏目/搜了别的词，
       libReqSeq 会自增，本响应因 seq 不匹配被丢弃，不会把旧页追加到新栏目。 */
    var seq = libReqSeq;
    var reqMode = movieMode;
    var reqCat = movieCat;
    var reqKw = movieKw;
    /* b84：把「发起这一页请求时」的命名空间与缓存键钉死。
       首页片库与分类页片库共用本函数，回调里若再去读全局 catSrcId / curTab，
       用户中途换源或切 tab 就会算出错位的键 → 追加页写不进原分类的多页缓存。 */
    var reqNs = libKeyNs;
    var reqKey = libKey(reqNs, reqCat);
    movieLoading = true;
    var next = moviePage + 1;
    var prevLen = movieItems.length;
    var container = movieContainer || mainEl;
    /* b109：把「发起本页请求时的渲染目标」钉进闭包，回调时比对；
       用户中途切 tab（movieContainer 被改指 mainEl）则整包丢弃。 */
    var pgTk = pgTargetMark();
    var lmEl = container.querySelector('.loadmore');
    if (lmEl) lmEl.outerHTML = loadMoreHtml();

    var url = (reqMode === 'lib')
      ? mvUrl('list', { cat: reqCat, pg: next })
      : mvUrl('search', { kw: reqKw, pg: next });

    fetch(url)
      .then(function(r){ return r.json(); })
      .then(function(res){
        if (seq !== libReqSeq) return;   /* 过期响应：已切栏目/换关键词 */
        if (!pgTargetValid(pgTk)) return; /* b109：渲染目标已变（切了 tab），丢弃 */
        if (!res || res.code !== 0){
          elogAdd('api', '加载更多失败 code=' + (res && res.code), 'url=' + url);
          litStatus('加载更多失败，请稍后重试', true);
          return;
        }
        if (reqMode === 'lib'){
          /* 片库：写回本地缓存并追加渲染 */
          libCachePut(reqKey, (res.page || next), res);
          applyLibraryPage(res, true, reqNs);
        } else {
          moviePage = res.page || next;
          moviePageCount = res.pagecount || moviePageCount;
          movieTotal = res.total || movieTotal;
          __store.set('movieItems', movieItems.concat(res.data || []));
          /* 追加后同步「搜索」栏目快照，切走再切回时不丢新增页 */
          saveSearchCache();
          renderMovieGrid(movieItems, true, prevLen);
        }
        litStatus(movieStatusText());
      })
      .catch(function(e){
        if (seq !== libReqSeq) return;
        if (!pgTargetValid(pgTk)) return;
        elogAdd('api', '加载更多异常: ' + ((e && e.message) || 'unknown'), 'url=' + url);
        litStatus('加载更多异常：' + (e && e.message ? e.message : 'unknown'), true);
      })
      .then(function(){
        if (seq !== libReqSeq) return;   /* 过期响应不重置共享 loading */
        /* b109：目标已变时不碰全局 loading（新的页面可能正用自己的加载态），
           也不要往新容器里塞 loadmore 按钮。 */
        if (!pgTargetValid(pgTk)) return;
        movieLoading = false;
        var container2 = pgTk.el;
        var el = container2.querySelector('.loadmore');
        if (el) el.outerHTML = loadMoreHtml();
        bindLoadMore();
      });
  }

  /* 统一绘制：append=false 时整体重绘并回到顶部；append=true 时把新切片插入
     已有容器尾部，再替换底部按钮状态，实现「追加」而非「替换」。 */
  function pgPaint(cardsHtml, append, wrap){
    var lm = loadMoreHtml();
    var cls = wrap || 'grid';
    var container = (pgType === 'movie') ? (movieContainer || mainEl) : mainEl;
    if (append){
      var g = container.querySelector('.' + cls);
      if (g){
        g.insertAdjacentHTML('beforeend', cardsHtml);
        var lmEl = container.querySelector('.loadmore');
        if (lmEl) lmEl.outerHTML = lm;
        else container.insertAdjacentHTML('beforeend', lm);
        bindLoadMore();
        return;
      }
    }
    setHtml(container, '<div class="' + cls + '">' + cardsHtml + '</div>' + lm, '13-paging:132');
    if (pgType === 'movie') {
      container.scrollTop = 0;
    } else {
      mainEl.scrollTop = 0;
    }
    bindLoadMore();
  }

  function bindLoadMore(){
    var container = movieContainer || mainEl;
    var b = container.querySelector('#loadMoreBtn');
    if (!b) return;
    b.addEventListener('click', function(){
      /* 影视：请求服务端下一页（短剧/榜单客户端切片逻辑已随入口移除） */
      if (pgType === 'movie'){ movieLoadMore(); return; }
    });
  }

  /* ============ 短剧 搜索 ============ */

  function renderGrid(list, append){
    var pool = (list && list.length) ? list : pgPool;
    if (!pool || !pool.length){
      renderEmpty('未找到相关短剧<br>换个关键词试试', '😕');
      return;
    }
    var from = append ? Math.max(0, pgShown - pgSize) : 0;
    var to = Math.min(pgShown, pool.length);
    var cardsHtml = '';
    for (var i = from; i < to; i++){
      var d = pool[i];
      var hasRes = d.quarkUrl != null && d.quarkUrl !== '';
      cardsHtml += '<div class="card" data-idx="' + i + '" data-src="' + esc(listSrcId()) + '">';
      cardsHtml += '<div class="cover">';
      cardsHtml += '<div class="ph">暂无封面</div>';
      if (d.cover) {
        cardsHtml += '<img src="' + esc(absPic(d.cover, listSrcId(), listCoverKind())) + '" loading="lazy" referrerpolicy="no-referrer" ' +
                'onerror="this.style.display=\'none\'">';
      }
      cardsHtml += '<span class="badge' + (hasRes ? '' : ' gray') + '">' + (hasRes ? '可播放' : '无资源') + '</span>';
      if (d.totalEpisodes > 0) cardsHtml += '<span class="ep">' + d.totalEpisodes + '集</span>';
      cardsHtml += '</div>';
      cardsHtml += '<div class="info">';
      cardsHtml += '<div class="title">' + esc(d.title) + '</div>';
      cardsHtml += '<div class="meta">';
      if (d.tags) cardsHtml += '<span class="tag">' + esc(d.tags) + '</span>';
      if (d.hotValue) cardsHtml += '<span>🔥' + esc(d.hotValue) + '</span>';
      if (hasRes) cardsHtml += '<span class="score">匹配 ' + (d.matchScore || 0).toFixed(2) + '</span>';
      cardsHtml += '</div></div></div>';
    }
    pgPaint(cardsHtml, append);

    var cards = mainEl.querySelectorAll('.card');
    for (var k = 0; k < cards.length; k++){
      cards[k].onclick = (function(idx){
        return function(){ onCardClick(pool[idx]); };
      })(Number(cards[k].getAttribute('data-idx')));
    }
  }

  var currentItems = [];

  function onCardClick(d){
    if (d.quarkUrl == null || d.quarkUrl === ''){
      setStatus('该剧未匹配到网盘资源，无法播放', true);
      return;
    }
    openPlayer(d);
  }

  function openPlayer(d){
    /* 防抖：同一地址 1.5s 内重复打开忽略（与集数播放同一策略，避免重复解析） */
    if (d && d.quarkUrl && !reqGate('play', 1500, d.quarkUrl)) return;
    /* 播放会话令牌：短剧的直链解析同样是异步的，退出后回调不得再起播 */
    var _ps = ++playSeq;
    ptitleEl.textContent = d.title || '';
    /* b67：短剧没有源管理，源名固定记「短剧」，与影视源的跳转点互不干扰 */
    curWorkName = String(d.title || '');
    curWorkSrc = (d.src ? String(d.src) : '短剧');
    curSourceIdx = -1;
    curEpisodeIdx = -1;
    /* 短剧播放同样是「非本地」，清掉本地播放态 */
    dlCurId = '';
    /* 短剧入口：写入历史并绑定进度游标，后续 timeupdate 才能把 pos/dur 落盘 */
    if (d.quarkUrl){
      curHistKey = 'drama:' + d.quarkUrl;
      curHistTitle = d.title || '短剧';
      addHistory({
        kind: 'drama',
        key: curHistKey,
        title: d.title || '短剧',
        quarkUrl: d.quarkUrl,
        sub: '短剧'
      });
      renderProfile();
    }
    plEpEl.classList.remove('show');
    closeDrawer();
    hintEl.textContent = '资源解析中，若长时间无画面可尝试切换网络';
    setLoadingText(LOADING_TXT_NET);
    loadingEl.classList.add('show');
    playerEl.classList.add('show');
    /* 短剧播放：菜单项完整 */
    if (typeof applyMenuMode === 'function') applyMenuMode('normal');
    playerEl.classList.remove('hideui');
    /* 播放期间保持屏幕常亮：息屏会掐断解码线程导致「放着放着卡住」 */
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.setKeepScreenOn === 'function'){
      try { window.AndroidFullscreen.setKeepScreenOn(true); } catch (e) {}
    }
    videoEl.removeAttribute('src');
    resetBar();
    showUI();

    fetch('/api/play?url=' + encodeURIComponent(d.quarkUrl))
      .then(function(r){ return r.json(); })
      .then(function(res){
        /* 用户已退出播放器：丢弃解析结果，不再起播 */
        if (_ps !== playSeq) return;
        if (!res || res.code !== 0 || !res.url){
          loadingEl.classList.remove('show');
          hintEl.textContent = '直链解析失败，请稍后重试';
          return;
        }
        if (res.direct === false){
          hintEl.textContent = '直链解析未成功，已回退到网盘分享页';
        } else {
          hintEl.textContent = '';
        }
        /* 新片源：重置卡顿看门狗计数，恢复倍速，开启预缓冲 */
        clearStallWatch();
        stallCount = 0;
        dlStallReloaded = 0;   /* b100：新片源重置「跳过坏分片」配额 */
        videoEl.preload = 'auto';
        videoEl.src = res.url;
        videoEl.load();
        try { videoEl.playbackRate = curRate; } catch (e) {}
        var p = videoEl.play();
        if (p && p.catch) p.catch(function(){});
      })
      .catch(function(e){
        if (_ps !== playSeq) return;
        loadingEl.classList.remove('show');
        hintEl.textContent = '解析请求失败：' + (e && e.message ? e.message : 'unknown');
      });
  }

  /* ============ jzplayer 风格自定义控制条 ============ */

  function fmtTime(s){
    s = Math.floor(Number(s) || 0);
    if (s < 0) s = 0;
    function p2(n){ return (n < 10 ? '0' : '') + n; }
    var h = Math.floor(s / 3600);
    var m = Math.floor((s % 3600) / 60);
    var ss = s % 60;
    return h > 0 ? (h + ':' + p2(m) + ':' + p2(ss)) : (p2(m) + ':' + p2(ss));
  }
  /* 固定 hh:mm:ss —— 进度跳转的起点/目标统一按时分秒显示，不足 1 小时也补 00: */
  function fmtHMS(s){
    s = Math.floor(Number(s) || 0);
    if (s < 0) s = 0;
    function p2(n){ return (n < 10 ? '0' : '') + n; }
    return p2(Math.floor(s / 3600)) + ':' + p2(Math.floor((s % 3600) / 60)) + ':' + p2(s % 60);
  }

  function resetBar(){
    plCurEl.textContent = '00:00';
    plDurEl.textContent = '00:00';
    plFillEl.style.width = '0%';
    plDotEl.style.left = '0%';
    plRangeEl.value = 0;
    if (plMiniFillEl) plMiniFillEl.style.width = '0%';
    plPlayEl.innerHTML = icon('play');
    plToggleEl.innerHTML = icon('play');
    plCenterEl.style.display = 'flex';
  }

  function syncBar(){
    if (seeking) return;
    var d = videoEl.duration;
    var c = videoEl.currentTime || 0;
    plCurEl.textContent = fmtTime(c);
    plDurEl.textContent = (isFinite(d) && d > 0) ? fmtTime(d) : '00:00';
    var pct = (isFinite(d) && d > 0) ? (c / d) : 0;
    plFillEl.style.width = (pct * 100) + '%';
    plDotEl.style.left = (pct * 100) + '%';
    plRangeEl.value = Math.round(pct * 1000);
    if (plMiniFillEl) plMiniFillEl.style.width = (pct * 100) + '%';
  }

  function togglePlay(){
    if (!videoEl.src) return;
    if (videoEl.paused){
      var p = videoEl.play();
      if (p && p.catch) p.catch(function(){});
    } else {
      videoEl.pause();
    }
  }

  /* ===== 卡顿看门狗：直链偶发断流时自动重连，保留播放进度与倍速 ===== */
  var stallTimer = null;
  __store.def('stallTimer', 'ui', stallTimer, function(){ return stallTimer; }, function(v){ stallTimer = v; });
  var lastStallAt = 0;
  var stallCount = 0;
  /* 首帧加载起始时间与总时限：用来区分「加载慢」和「根本连不上」。
     直播 HLS 首帧 15-20s 属正常范围，超过 45s 基本可以断定连不上。 */
  var firstFrameAt = 0;
  /* 首帧总时限。直播与点播分开：
     直播源的清单+首个分片通常几秒内就能拿到，20s 还没任何数据基本可以判死
     （源站挂了 / 地址失效 / 需要特定 Referer）。
     以前统一 45s，用户盯着一个灰扑扑的播放键等 45 秒都不知道是在加载还是坏了 ——
     这正是「偶尔一直卡在这个画面」的主因。 */
  var FIRST_FRAME_MAX_MS = 45000;
  var FIRST_FRAME_MAX_MS_LIVE = 20000;
  var MAX_STALL_RETRY = 3;
  /* 直播重连上限更高：网络抖动导致短暂断流时，多试几次往往就恢复了。
     直播没有「进度」概念，重连不会打断用户的观看连续性，代价很低。 */
  var MAX_STALL_RETRY_LIVE = 6;
  function stallRetryLimit(){ return isLiveMode ? MAX_STALL_RETRY_LIVE : MAX_STALL_RETRY; }
  /* 本地缓存的分片是本地读，一秒钟都读不出来基本就是这一片坏了 ——
     给两次温和重试就够，再多重试也只是盯着同一个 404。 */
  var DL_STALL_MAX = 2;
  /* 用完两次重试后「重拉清单跳过坏片」的次数上限：坏片可能不止一片，
     给两次机会；再多说明缓存整体有问题，直接报错让人重下更实在。 */
  var DL_STALL_RELOAD_MAX = 2;
  var dlStallReloaded = 0;
  /* 本集「卡死读不出来」的位置：退出时据此把续播点往后推，避免重进又撞同一处 */
  var dlStuckPos = 0;
  var DL_STUCK_AHEAD = 3;   /* 越过卡死点多少秒起播 */
  /* ---- 时间轴断裂兜底（b110）----
     现象：本地缓存播到某处秒卡住，分片文件却完全正常（checkFile 通过、TS 188 对齐、
     长度自洽），/dlseg 也回 200。实测某剧 2425.6s 处（流内嵌广告，PTS 跳变）必然卡死，
     跨 5 次会话、3 个不同 id 全部精确停在同一个 0.1 秒。
     原因：<video> 拿到 rs=2（有当前帧、没有后续帧），currentTime 设到断裂点也找不到对应帧。
     坏片跳过（dlSkipBrokenSeg）对这种情况无效——分片是好的，它不会命中坏片分支。
     对策：同一位置反复卡住就硬性前跳一小步，把播放头推过断裂点。 */
  var dlPtsStuckPos = -1;    /* 上次卡住的位置；-1 表示没有待观察的卡死 */
  var dlPtsStuckHits = 0;    /* 同一位置连续卡住的次数 */
  var DL_PTS_STUCK_HITS = 2; /* 连续卡几次才认定为「时间轴断裂」（1 次可能只是正常缓冲） */
  /* b119：固定单跳 30 秒（用户指定）。
     不再做自适应倍增 —— 倍增版（1→2→4）配合短的复查间隔会变成每 1.5s 跳一步：
     每次跳转都要重建 HLS 解码器，1.5s 连一个分片都拉不完，rs 永远停在 1
     → 永远判定「还卡着」→ 继续跳，一路静默吃掉 107s 正片。
     也不做小步连跳：断段实测 27s 量级，2s 一步要跳 14 次，总耗时反而更长（33s+），
     不如一次 30s 直接越过。跳完仍卡就交回常规重试并如实报错，不再连跳。 */
  var DL_PTS_JUMP_S = 1;
  var dlPtsJumpedTotal = 0;  /* 本次卡死事件已累计跳过的秒数（单跳模式下即单步长） */
  var dlPtsSkipMode = false; /* 是否已为本次卡死执行过强跳（避免重复跳） */
  var dlPtsHealAt = 0;       /* 上次自救（强跳）的时刻：用于区分「真恢复」与 playing 假触发 */
  var dlPtsNeedResume = false;/* 强跳后是否还需要恢复播放（play() 在 rs<3 时会被拒） */
  var dlPtsGaveUp = false;    /* 本次卡死已判定自救失败，避免反复弹提示 */
  /* b117：重设 src（重连 / 强跳）会让 readyState 掉回 0。若此时仍按「首帧加载」
     给 15s 宽限、且 rs=0 分支不计卡顿，等待就被放大：4s + 15s×N（首帧上限 45s），
     自救要等 30~45s 才轮到 —— 用户看到的就是「一直重试、转半分钟才跳」。
     播到中途才断（pos>0）说明首帧早就出过，重连属于「恢复」不是「起播」，
     必须按中途卡顿对待：4s 宽限 + 照常计数，让自救在 ~16s 内触发。 */
  var midStreamRetry = false;

  function clearStallWatch(){
    if (stallTimer){ clearTimeout(stallTimer); __store.set('stallTimer', null); }
  }

  /* 时间轴断裂判定与强制前跳。返回 true 表示已处理（调用方不要再走常规重试）。
     必须在 dlSkipBrokenSeg 之后调用：分片真坏时优先按坏片逻辑整片跳过，
     分片完好却读不出来才是 PTS 断裂。 */
  function tryPtsJump(pos, force){
    /* 复位条件只有两个：
       1) 用户往回拖（pos 明显小于上次卡点）——那是新的一次卡死；
       2) 真正播起来了（playing 事件里复位）。
       前跳是我们自己做的，绝不能因为它改变了 pos 就复位 —— 否则每跳一次计数归零，
       永远凑不够阈值，兜底等于没做。 */
    if (dlPtsStuckPos >= 0 && pos < dlPtsStuckPos - 1){
      dlPtsStuckHits = 0;
      dlPtsSkipMode = false;
      dlPtsJumpedTotal = 0;
    }
    dlPtsStuckPos = pos;
    dlPtsStuckHits++;
    /* 计数不足时不能返回 false —— 上层是「重试超限才进来」，一次卡死只进来一次，
       返回 false 就等于直接报错。这里接管下来，保持 stallCount 在高位让下一轮再进来。
       force=true（停滞轮询判定已卡足够久）时直接跳过这个门槛。 */
    if (!force && dlPtsStuckHits < DL_PTS_STUCK_HITS){
      stallCount = DL_STALL_MAX;
      armStallWatch(1200);
      return true;
    }
    /* 本次卡死只跳一次。跳完仍然卡就是另一个问题（整段不可播 / 断网），
       继续无脑跳只会静默吃掉正片 —— 历史上曾一路跳到 107s。
       返回 false 让调用方走常规重试与报错，把状态如实暴露给用户。 */
    if (dlPtsSkipMode){
      elogAdd('video', '强跳后仍卡，不再连跳',
        'id=' + (dlCurId || 'online') + ' | t=' + (Math.round(pos * 10) / 10) +
        's | ' + peakDiagText());
      return false;
    }
    var dur = Number(videoEl.duration) || 0;
    var step = DL_PTS_JUMP_S;
    var target = pos + step;
    if (dur > 0 && target >= dur - 0.5){
      /* 快撞到片尾就把这一步收缩到剩余长度，别因为步长过大直接放弃 */
      step = Math.floor((dur - 0.5) - pos);
      if (step <= 0) return false;
      target = pos + step;
    }
    dlPtsSkipMode = true;
    try {
      if (dlCurId){
        /* b114：本地缓存播放不能只改 currentTime。
           本地地址是本进程 http://127.0.0.1 的解密流，卡住后播放器已停掉该会话，
           只 seek 不会重新拉数据（实测：跳分片日志显示「跳到 2426.8s」但仍 rs=2 卡死）。
           必须重设 src + load() 让服务端从头开始喂这一段。 */
        var lu = '';
        /* b339：这里原本直接写 br.playUrl(...)，但 tryPtsJump() 内没有 br ——
           ReferenceError 被外层 catch 吞掉，lu 恒为 ''，于是「本地缓存卡住后
           重设 src 自救」这条分支永远走不到（静默失效，日志里什么都看不到）。
           tsc --checkJs 报的 TS2304 "Cannot find name 'br'" 抓到了它。 */
        var br = dlBridge();
        try { lu = br.playUrl(dlCurId) || ''; } catch (e2){ lu = ''; }
        if (lu){
          videoEl.src = lu + (lu.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now();
          videoEl.load();
          /* b325：load() 会把 playbackRate 重置回默认 1.0 ——
             不补回来的话，自救之后界面还显示 2.5x，实际却按 1.0x 在播。
             （用户反馈：「卡住后继续播放，倍速显示 2.5x 但实际是 1.0x」）
             其它 5 处 load() 后面都有这句，偏偏自救这两处漏了。 */
          try { videoEl.playbackRate = curRate; } catch (e) {}
        } else {
          videoEl.currentTime = target;
        }
      } else {
        videoEl.currentTime = target;
      }
    } catch (e){
      dlPtsSkipMode = false;
      return false;
    }
    dlPtsJumpedTotal = step;
    dlPtsHealAt = Date.now();   /* 记录自救时刻，供 playing 判断「是否为假恢复」 */
    /* 卡点位置更新为「跳转目标」而不是原卡点：
       playing 用它判断是否真的离开了卡点来决定是否复位，留着原卡点会被误判成已恢复。 */
    dlPtsStuckPos = target;
    __store.set('pendingSeek', { pos: target, tries: 0, ts: Date.now() });
    stallCount = 0;
    dlProgPos = target;
    dlProgSince = Date.now();
    loadingEl.classList.remove('show');
    hintEl.textContent = '该片段无法解码，已跳过 ' + step + ' 秒';
    /* b115：seek 之后元素常常停在 paused（日志实测 paused=true），
       而 play() 在 readyState < 3 时会被静默拒绝，之后就再没人恢复播放 ——
       表现为「必须手动点一下暂停再点播放才动」。这里标记待恢复，
       由 checkProgressStall / canplay 反复重试，直到真的播起来。 */
    dlPtsNeedResume = true;
    var lp = videoEl.play();
    if (lp && lp.then){
      lp.then(function(){ dlPtsNeedResume = false; }).catch(function(){});
    } else if (lp && lp.catch){ lp.catch(function(){}); }
    /* b118：带上 ns/buf —— 「跳了还是 rs=1」到底是这段没分片（ns=3 NO_SOURCE）
       还是分片在拉但没解码完（ns=2 LOADING），这两个值一读就能定性。 */
    elogAdd('video', '时间轴断裂，强制前跳',
      'id=' + (dlCurId || 'online') + ' | t=' + (Math.round(pos * 10) / 10) + 's' +
      ' → ' + (Math.round(target * 10) / 10) + 's | step=' + step +
      ' | ' + peakDiagText());
    armStallWatch(3000);
    return true;
  }

  /* 真机诊断：把 <video> 底层状态拼成一行，播放中断时直接显示。
     err=MediaError.code  ns=networkState  rs=readyState  buf=已缓冲区间
     via=当前走直连还是本地代理。用于定位“播 1-2 分钟停住”的确切原因。 */
  function peakDiagText(){
    try {
      var e = videoEl.error;
      var b = [];
      for (var i = 0; i < videoEl.buffered.length && i < 6; i++){
        b.push(fmtTime(videoEl.buffered.start(i)) + '~' + fmtTime(videoEl.buffered.end(i)));
      }
      return 'err=' + (e ? (e.code + ':' + (e.message || '')) : '0')
        + ' ns=' + videoEl.networkState
        + ' rs=' + videoEl.readyState
        + ' t=' + fmtTime(videoEl.currentTime)
        + ' dur=' + fmtTime(videoEl.duration)
        + ' buf=' + (b.length ? b.join('|') : 'none')
        + ' via=' + (peakUsingProxy ? 'proxy' : 'direct');
    } catch (ex){
      return 'diag-error';
    }
  }
  window.__peakDiag = peakDiagText;

  /* b120：判定「数据已经全在手上了，却推不动」。
     实测日志：err=0 ns=1(NETWORK_IDLE) rs=1 dur=46:16 buf=00:00~46:16 ——
     整部片早就缓冲完，网络完全空闲，播放器就是不往前走。
     这是解码/PTS 层的问题（流内嵌广告让时间戳倒退），跟网络毫无关系。
     这种状态下重设 src 重连 100% 无效：日志里连着重试 5 次、白耗 23 秒，
     最后还是靠 12s 轮询兜底跳出去 —— 用户看到的就是「重试超 30 秒」。
     判据：当前播放位置落在某个已缓冲区间内，且该区间末端已到片尾附近，
     说明需要的分片全都有，不必再等网络。 */
  function bufferedThroughPosition(){
    if (!videoEl.buffered || !videoEl.buffered.length) return false;
    var t = videoEl.currentTime || 0;
    var dur = Number(videoEl.duration) || 0;
    for (var i = 0; i < videoEl.buffered.length; i++){
      var s0 = videoEl.buffered.start(i);
      var e0 = videoEl.buffered.end(i);
      /* 位置在区间内，且这个区间向后至少还有 5 秒可播内容 */
      if (t >= s0 - 0.5 && e0 > t + 5) return true;
    }
    /* 位置正好在某个区间末端（时间轴断裂的典型表现）：
       只要后面还有大段缓冲（说明分片是好的），也算「数据都在手上」 */
    for (var j = 0; j < videoEl.buffered.length; j++){
      var e1 = videoEl.buffered.end(j);
      if (Math.abs(t - e1) <= 1.5 && dur > 0 && e1 > dur - 5) return true;
    }
    return false;
  }

  /* b121：重建解码器并直接落在指定位置 —— 也就是把「退出本集再进来」自动化。
     实测证据：卡死区间 40:25~40:55 内无论 seek 到哪，rs 都停在 1（只有元数据，
     一帧都解不出）；而重新进入本集（等价于 src 重设 + load()）后落到断点之后
     就能正常播。区别在于「重建解码器」这一步，光 currentTime 做不到。
     过去的自动重试之所以无效：load() 之后 pendingSeek 设的是原卡点，
     等于重建完又 seek 回坏段里，白做（14:07 那 5 次就是这么耗掉的）。 */
  var dlHardReloads = 0;
  var DL_HARD_RELOAD_MAX = 2;

  function hardReloadAt(basePos){
    if (dlHardReloads >= DL_HARD_RELOAD_MAX) return false;
    /* 首次就落在当前位置：这个位置通常已经包含一次前跳，
       用户实测「退出重进后跳过 30s 就能播」即对应这里。
       只有再次失败才继续往前加，避免白白多丢内容。 */
    var target = basePos + dlHardReloads * DL_PTS_JUMP_S;
    var src = curPeakUrl
      ? (peakUsingProxy ? peakProxyUrl(curPeakUrl, curPeakKey) : curPeakUrl)
      : (videoEl.currentSrc || videoEl.src);
    if (!src) return false;
    dlHardReloads++;
    try {
      __store.set('pendingSeek', { pos: target, tries: 0, ts: Date.now() });
      videoEl.src = src;
      videoEl.load();
      try { videoEl.playbackRate = curRate; } catch (e) {}
      var p = videoEl.play();
      if (p && p.catch) p.catch(function(){});
    } catch (e) {
      return false;
    }
    elogAdd('video', '重建解码器并落在断点之后',
      'id=' + (dlCurId || 'online') + ' | 目标=' + (Math.round(target * 10) / 10) +
      's | 第' + dlHardReloads + '/' + DL_HARD_RELOAD_MAX + '次 | ' + peakDiagText());
    loadingEl.classList.add('show');
    setLoadingText(LOADING_TXT_NET);
    hintEl.textContent = '正在跳过异常片段…';
    /* 这是一次全新的加载：自救状态全部归零，按新事件处理 */
    dlPtsSkipMode = false;
    dlPtsJumpedTotal = 0;
    dlPtsGaveUp = false;
    dlPtsNeedResume = true;
    dlPtsStuckPos = -1;
    dlPtsStuckHits = 0;
    stallCount = 0;
    dlProgPos = -1;
    dlProgSince = Date.now();
    armStallWatch();
    return true;
  }

  /* 缓冲/卡顿超过 8s 仍未恢复（readyState < HAVE_FUTURE_DATA）才判定为卡死，
     避免正常的小缓冲被误判重连导致画面反复跳。 */
  /* 播放进度停滞检测（b113）。
     b112 用 timeupdate 驱动，实测完全无效：卡住时 currentTime 不变，timeupdate 根本不触发，
     这段代码一次都没执行（日志里只有「handleStall 进入」，从没有「进度停滞触发」）。

     b113 改为独立 setInterval 轮询，并**彻底不依赖 stallCount**：
     实测在线播放卡在坏段时会「短暂 playing → stallCount 归零 → 又卡住」的死循环，
     stallCount 永远在 0~1 之间来回，而 tryPtsJump 只挂在「stallCount>=3」后面，
     所以一次都进不去（日志 stall=0/3、hits=0 已证实）。
     现在盯「同一位置累计卡了多久」，与任何计数器无关，必然能触发。 */
  var dlProgPos = -1;      /* 上次记录的位置 */
  var dlProgSince = 0;     /* 该位置是什么时候停在这里的 */
  var dlProgTimer = null;
  var DL_PROGRESS_STALL_MS = 12000; /* 同一位置累计卡多久才动手。卡死点会周期性触发
                                       playing 来「假恢复」，12s 确保不被骗过；
                                       正常播放绝不会在同一个位置停这么久。 */
  var DL_PROGRESS_EPS = 0.3;        /* 位置变化超过它才算「真的前进了」 */
  /* b120：数字已在手上（整段已缓冲）时的停滞判定阈值 —— 没有网络可等，
     卡住就是解码问题，不该再按 12s 等满。 */
  var DL_PROGRESS_STALL_READY_MS = 3000;

  function startProgressWatch(){
    if (dlProgTimer) return;
    dlProgTimer = setInterval(checkProgressStall, 1000);
    elogAdd('video', 'DBG 停滞轮询已启动', 'paused=' + videoEl.paused +
      ' | rs=' + videoEl.readyState + ' | t=' + (Math.round((videoEl.currentTime || 0) * 10) / 10));
  }

  /* ===== b324：本地缓存读盘埋点（第一步：先量，别盲改）=====
     要回答的问题只有一个：高倍速播放时，到底是「本地读盘供不上」还是别的原因？
     采集两边的数据（都是只读快照，不改 I/O 路径）：
       服务端（原生 /dlseg、/dlplay，经 AndroidDL.dlSegStats 取）：
         请求数 n / 总耗时 ms / 最慢一次 maxMs / 慢请求 slow(>=500ms) / 总字节 bytes
       播放侧（这里）：
         当前倍速 / 缓冲领先量 buf / waiting 次数 / stalled 次数
     每 10s 往错误日志写一行；卡顿发生时立刻再写一行（force）——
     这样日志里能直接对上「卡的那一刻，服务端刚刚读得多快」。
     用户从「我的 → 错误日志」导出即可看到。 */
  var dlStatWaitN = 0;       /* 本次本地播放 waiting 次数 */
  var dlStatStalledN = 0;    /* 本次本地播放 stalled 次数 */
  var dlStatLastAt = 0;      /* 上次写日志的时刻 */
  var dlStatLastN = 0;       /* 上次写日志时的请求数（算「这窗口新增了几片」） */
  var dlStatLastMs = 0;
  var DL_STAT_EVERY_MS = 10000;

  function dlSegStatReset(){
    dlStatWaitN = 0;
    dlStatStalledN = 0;
    dlStatLastAt = 0;
    dlStatLastN = 0;
    dlStatLastMs = 0;
  }

  /* 当前缓冲领先播放头多少秒。缓冲区间可能有多段，取包住播放头的那段。 */
  function dlBufAheadSec(){
    try {
      var t = videoEl.currentTime || 0;
      var b = videoEl.buffered;
      if (!b || !b.length) return 0;
      for (var i = 0; i < b.length; i++){
        if (t >= b.start(i) - 0.5 && t <= b.end(i) + 0.5){
          return Math.max(0, b.end(i) - t);
        }
      }
      return Math.max(0, b.end(b.length - 1) - t);
    } catch (e) {
      return 0;
    }
  }

  /* 读一次服务端快照；拿不到就返回 null（老版本原生 / 桥没注入） */
  function dlSegStatSnap(){
    try {
      var br = window.AndroidDL;
      if (!br || typeof br.dlSegStats !== 'function') return null;
      var txt = br.dlSegStats();
      if (!txt) return null;
      var o = JSON.parse(txt);
      return (o && typeof o === 'object') ? o : null;
    } catch (e) {
      return null;
    }
  }

  function dlSegStatTick(force){
    if (!dlCurId) return;
    var now = Date.now();
    if (!force && (now - dlStatLastAt) < DL_STAT_EVERY_MS) return;
    var st = dlSegStatSnap();
    dlStatLastAt = now;
    /* 播放侧：不依赖原生快照，拿不到也要记（至少能看出倍速/缓冲/卡顿次数） */
    var head = '本地读盘 rate=' + fmtRate(curRate) + 'x buf=' +
               (Math.round(dlBufAheadSec() * 10) / 10) + 's wait=' + dlStatWaitN +
               ' stall=' + dlStatStalledN;
    var extra;
    if (!st || !st.n){
      extra = 'seg 无数据（原生桥未取到快照）';
    } else {
      var n = Number(st.n) || 0;
      var ms = Number(st.ms) || 0;
      var bytes = Number(st.bytes) || 0;
      var avgMs = n ? Math.round(ms / n) : 0;
      var avgKB = n ? Math.round(bytes / n / 1024) : 0;
      /* 供速：总字节 / 总耗时（含 socket 背压，就是「实际交付速度」） */
      var mbps = ms > 0 ? (bytes / 1048576) / (ms / 1000) : 0;
      /* 这个窗口新增的片数与耗时，用来看「是不是恰好卡在新片没下来」 */
      var dN = n - dlStatLastN;
      var dMs = ms - dlStatLastMs;
      dlStatLastN = n;
      dlStatLastMs = ms;
      extra = 'seg n=' + n + ' avg=' + avgMs + 'ms max=' + Math.round(Number(st.maxMs) || 0) +
              'ms slow=' + (Number(st.slow) || 0) + ' avgKB=' + avgKB +
              ' 供速=' + (Math.round(mbps * 100) / 100) + 'MB/s' +
              ' | 窗口 +' + dN + '片 +' + dMs + 'ms';
    }
    elogAdd('video', head, extra);
  }

  function checkProgressStall(){
    var t = videoEl.currentTime || 0;
    var now = Date.now();
    /* b324：本地播放时每 10s 落一行读盘统计（这个定时器本来就是 1s 一跳） */
    if (dlCurId) dlSegStatTick(false);
    /* b115：强跳之后元素常常停在 paused（seek 会暂停），而 play() 在 readyState<3
       时被静默拒绝 —— 上一版这里直接 return，于是再没有人恢复播放，用户必须手动
       点一下暂停再点播放才动（日志「DBG 定时器空转 | paused=true」即此）。 */
    if (dlPtsNeedResume && !videoEl.ended && videoEl.src){
      var rp = videoEl.play();
      if (rp && rp.then){
        rp.then(function(){ dlPtsNeedResume = false; }).catch(function(){});
      } else if (rp && rp.catch){ rp.catch(function(){}); }
    }
    /* 暂停/结束/没起播：不算停滞（这里不要打日志：每秒都会走到，会刷爆日志） */
    if (videoEl.paused || videoEl.ended || !videoEl.src || t <= 0){
      dlProgPos = t;
      dlProgSince = now;
      return;
    }
    /* 位置真的动了：重置计时 */
    if (dlProgPos < 0 || Math.abs(t - dlProgPos) > DL_PROGRESS_EPS){
      dlProgPos = t;
      dlProgSince = now;
      return;
    }
    var stuck = now - dlProgSince;
    /* b120：两档阈值。
       - 数据已缓冲完（buf 覆盖当前位置）：3s。此时没有任何网络可等，
         卡住就是解码问题，越早跳越好。日志实测等满 12s 才动作，加上
         前面几轮无用重试，用户一共等了 30s+。
       - 否则：12s。卡死点会周期性触发 playing 假恢复，12s 确保不被骗过。 */
    var limit = (!dlCurId && bufferedThroughPosition())
      ? DL_PROGRESS_STALL_READY_MS : DL_PROGRESS_STALL_MS;
    if (stuck < limit) return;
    /* 到点了：该位置已卡足够久，不看计数器，直接自救 */
    dlProgSince = now;
    elogAdd('video', 'DBG 进度停滞自救', 't=' + (Math.round(t * 10) / 10) +
      ' | rs=' + videoEl.readyState + ' | stall=' + stallCount +
      ' | stuck=' + Math.round(stuck / 1000) + 's | skipMode=' + dlPtsSkipMode +
      ' | dl=' + (dlCurId ? 'local' : 'online'));
    if (tryPtsJump(t, true)) return;
    /* 已经为本次卡死强跳过（或已到片尾）还是不动：不是「一段断裂」，
       而是整段不可播/断网。交回常规重试，并把话说清楚，
       不能让用户对着一个永不停的转圈等下去。 */
    if (dlPtsSkipMode){
      /* 已经 seek 过了还是不动 —— 救解码器的最后一招：重建解码器落在更后面。
         实测 seek 到坏区后 rs 永远停在 1，只有重建（=退出重进）才恢复。 */
      if (!isLiveMode && !dlPtsGaveUp && hardReloadAt(t)) return;
      if (!dlPtsGaveUp){
        dlPtsGaveUp = true;
        loadingEl.classList.remove('show');
        hintEl.textContent = '该片段无法解码，已尝试自动跳过；若仍卡住可切换线路';
        elogAdd('video', '时间轴断裂自救失败',
          'id=' + (dlCurId || 'online') + ' | t=' + (Math.round(t * 10) / 10) +
          's | rs=' + videoEl.readyState + ' | 已跳=' + dlPtsJumpedTotal + 's');
      }
      return;
    }
    handleStall();
  }

  function armStallWatch(ms){
    clearStallWatch();
    /* b114：必须在这里也启动停滞轮询。
       b113 只在 timeupdate/playing 里启动，而卡死时这两个事件都不再触发 ——
       于是轮询永远没被启动，自救代码一次都没执行（日志里从无「进度停滞自救」证实）。
       这里是无条件必经之路（waiting/stalled/seeking 以及重试都会调用），可靠得多。 */
    startProgressWatch();
    /* b100：本地缓存是从本机磁盘读，正常情况几十毫秒就够。
       以前给 10s 宽限（重试后还放宽到 12s），于是一次读不出来要干等 10s，
       两次就 22s，用户看到的正是「本地缓存读取中」转半分钟。
       现在本地首次只等 2.5s、重试间隔 1.5s；在线仍是 8s（上游真的会慢）。 */
    /* 起播宽限与卡顿宽限必须分开：
       readyState === 0 表示「还没拿到任何数据」，这是首帧加载慢（直播 HLS 尤其慢：
       要拉清单 → 拉首个分片 → 解析 → 解码，弱网十几秒很常见），不是卡顿。
       以前首帧也按 8s 判卡顿，于是「点进去就直接提示正在自动重连（2/3）」——
       两次连续误判，第三次还把直连切到了本地代理，代理起播更慢，最后直接失败。
       现在：首帧给独立的长宽限且不计数；只有已经开始播（readyState >= 2）
       又停下来，才算真正卡顿。 */
    var wait;
    if (typeof ms === 'number' && ms > 0){
      wait = ms;
    } else if (dlCurId){
      wait = 2500;                      /* 本地缓存：读盘本该很快 */
    } else if (videoEl.readyState === 0){
      wait = isLiveMode ? 25000 : 15000; /* 首帧加载：直播比点播更慢，给足时间 */
    } else if (midStreamRetry){
      /* b117：中途断流后的重连，readyState 必然是 0（src 重设），但这不等于首帧慢 */
      wait = 4000;
    } else {
      /* b112：已经拿到 metadata（readyState >= 1）却停在半路 —— 这不是「首帧慢」，
         而是播到中途断了（HLS 时间轴断裂就是这个表现）。原来这里也给了 15s，
         用户看到的就是「一直在加载中」干等十几秒。压到 4s 与本地一致：
         只要不是 readyState=0 的首帧阶段，中断就该快速判定、快速自愈。 */
      wait = 4000;
    }
    stallTimer = setTimeout(function(){
      __store.set('stallTimer', null);
      if (videoEl.paused || videoEl.ended || !videoEl.src) {
        elogAdd('video', 'DBG 定时器空转', 'paused=' + videoEl.paused +
          ' | ended=' + videoEl.ended + ' | hasSrc=' + !!videoEl.src +
          ' | rs=' + videoEl.readyState + ' | t=' + (Math.round((videoEl.currentTime||0)*10)/10));
        return;
      }
      /* 首帧仍未就绪：不当作卡顿，也不推高 stallCount，
         只是再等一轮 —— 用户看到的是「正在解析播放地址」而不是「网络波动，正在重连」。
         但不能无限等：源彻底连不上时 readyState 永远是 0，
         必须有个总时限把错误暴露出来，否则就是永远转圈不说话。 */
      if (videoEl.readyState === 0 && !midStreamRetry){
        if (!firstFrameAt) firstFrameAt = Date.now();
        var waited = Date.now() - firstFrameAt;
        if (waited < (isLiveMode ? FIRST_FRAME_MAX_MS_LIVE : FIRST_FRAME_MAX_MS)){
          /* 首帧等待期间把已等秒数写进遮罩：
             「正在连接直播源… 12s」比一句不动的「正在解析播放地址…」
             更能说明还在努力，也便于用户自己判断该不该换源。 */
          setLoadingText((isLiveMode ? '正在连接直播源… ' : '正在加载… ') +
                         Math.round(waited / 1000) + 's');
          /* 首帧阶段也要重试，不能干等。
             以前这里只是 armStallWatch() 再等一轮，一次都不断连重发；
             而实测「校验通过却卡住」的源，多数是首次请求丢了（CDN 边缘节点
             首次握手慢 / 上游刚切源），重发一次往往就能出画面。
             代价是重发会让当前播放会话的 src 重设，但因为还没出过首帧
             （readyState=0），不存在丢失播放进度的问题。
             首次重发在 6s 后，之后每轮一次，最多 3 次，仍在总时限内。 */
          var canRetry = isLiveMode ? (stallCount < 3) : (stallCount < stallRetryLimit());
          if (waited >= 6000 && canRetry && videoEl.src){
            stallCount++;
            try {
              if (curPeakUrl){
                videoEl.src = peakUsingProxy ? peakProxyUrl(curPeakUrl, curPeakKey) : curPeakUrl;
              } else {
                videoEl.src = videoEl.currentSrc || videoEl.src;
              }
              videoEl.load();
              try { videoEl.playbackRate = curRate; } catch (e) {}
              var rp = videoEl.play();
              if (rp && rp.catch) rp.catch(function(){});
            } catch (e) {}
            hintEl.textContent = '';
            setLoadingText((isLiveMode ? '正在重新连接… ' : '正在重试… ') +
                           Math.round(waited / 1000) + 's');
          }
          armStallWatch();
          return;
        }
        /* 超过总时限仍无数据：这是真的连不上，明确报错而不是继续重试 */
        loadingEl.classList.remove('show');
        hintEl.textContent = isLiveMode
          ? ('无法加载该直播源（已等待 ' + Math.round(waited / 1000) +
             's），点右上「菜单 › 选集」可换同频道的其它源')
          : '无法加载播放地址，可稍后重试或切换线路';
        elogAdd('video', '首帧超时',
          'url=' + String(videoEl.currentSrc || videoEl.src || '').slice(0, 300) +
          ' | 等待=' + Math.round(waited / 1000) + 's | rs=' + videoEl.readyState);
        return;
      }
      if (videoEl.readyState < 3) handleStall();
      else {
        /* b117：已经拿到后续帧，中途重连算成功，别再按「恢复中」压短宽限 */
        midStreamRetry = false;
        /* readyState >= 3（HAVE_FUTURE_DATA）却还在转圈：这是「有数据但推不动」，
           之前的逻辑在这里什么都不做，定时器空转 → 用户看到永久「加载中」。
           典型场景：HLS 时间轴断裂后，播放器认为有下一帧数据，实际解码/推进卡住。 */
        elogAdd('video', 'DBG 有数据但未进 handleStall', 'rs=' + videoEl.readyState +
          ' | t=' + (Math.round((videoEl.currentTime||0)*10)/10) +
          ' | stall=' + stallCount + ' | skipMode=' + dlPtsSkipMode +
          ' | hits=' + dlPtsStuckHits + ' | paused=' + videoEl.paused);
        armStallWatch();
      }
    }, wait);
  }

  /**
   * 本地缓存播放卡在某个坏分片时，整段跳过去（b100）。
   *
   * 分片清单（m3u8 的 #EXTINF）里带着每一片的时长，服务端已经把「序号 / 时长 / 好坏 /
   * 累计起播秒」算好给到前端。这里按当前播放位置找到覆盖它的那一片：
   *   - 这片是坏的 → 从「它后面第一片好的」的起点继续；
   *   - 连坏好几片 → 一路往后找到第一片好的。
   * 然后重开会话并 seek 到该点。为什么必须重开会话而不是直接改 currentTime：
   * 原生 HLS 播放器遇到分片 404 会停掉会话，只改时间轴救不回来。
   *
   * @param {number} pos 当前播放位置（秒）
   * @return {boolean} true = 已经发起跳过，调用方不要再去走「放弃」分支
   */
  function dlSkipBrokenSeg(pos){
    var br = dlBridge();
    if (!br || !br.segMap || !dlCurId) return false;
    var list = [];
    try { list = JSON.parse(br.segMap(dlCurId) || '[]'); } catch (e) { return false; }
    if (!list || !list.length) return false;
    /* 找覆盖 pos 的分片；pos 落在两片交界时就取后一片 */
    var idx = -1;
    for (var i = 0; i < list.length; i++){
      var st = Number(list[i].start) || 0;
      var du = Number(list[i].dur) || 0;
      if (pos < st + du || i === list.length - 1){ idx = i; break; }
    }
    if (idx < 0) return false;
    var here = Number(list[idx].ok);
    /* ok===2：这一片还在下载中（边下边播）。等它下完即可，跳过会把还在下的内容白扔 */
    if (here === 2){
      elogAdd('video', '本地播放：当前分片下载中，等待', 'id=' + dlCurId + ' | idx=' + idx);
      return false;
    }
    /* 当前片是好的：说明不是坏片问题（读盘慢 / 内存压力 / 清单断链）。
       以前这里直接 return false，于是「体检显示全部完整」的用户永远只会得到
       「请重新进入」的提示，重进后又停在同一处，死循环。
       现在改为：确实好片就往后推一小段，把播放器从粘住的位置顶开。 */
    var good = null;
    if (here === 0){
      /* 往后找第一片「可播」的：ok===1 才算。
         ok===2（下载中/还没下到）不能选作落点 —— 跳到那里同样读不出数据，
         只是把一次卡顿换成另一次卡顿。 */
      for (var j = idx + 1; j < list.length; j++){
        if (Number(list[j].ok) === 1){ good = list[j]; break; }
      }
      if (!good){
        elogAdd('video', '本地播放：坏片之后再无好片', 'id=' + dlCurId + ' | idx=' + idx +
          ' | segs=' + list.length);
        return false;
      }
    } else {
      /* 好片却读不出来：跨过当前这一片（下次进来不会再停同一处） */
      good = null;
      for (var k = idx + 1; k < list.length; k++){
        if (Number(list[k].ok) === 1){ good = list[k]; break; }
      }
      if (!good) return false;
      elogAdd('video', '本地播放：好片仍无法读取，前移',
        'id=' + dlCurId + ' | idx=' + idx + ' → ' + good.n +
        ' | rs=' + videoEl.readyState + ' | buf=' + (videoEl.buffered && videoEl.buffered.length));
    }
    var target = Number(good.start) || 0;
    /* 跳到影片末尾就等于播完了，没意义 */
    var dur = Number(videoEl.duration) || 0;
    if (dur > 0 && target >= dur - 0.5) return false;
    var u = '';
    try { u = br.playUrl(dlCurId) || ''; } catch (e) { u = ''; }
    if (!u) return false;
    dlStallReloaded++;
    stallCount = 0;
    __store.set('pendingSeek', { pos: target, tries: 0, ts: Date.now() });
    var skipped = Math.round(target * 10) / 10;
    if (here === 0){
      hintEl.textContent = '已跳过损坏分片，继续播放…';
      autoHint('第 ' + (idx + 1) + ' 片读取失败，已跳过 ' +
        (Math.round((Number(list[idx].dur) || 0) * 10) / 10) + ' 秒继续播放');
    } else {
      hintEl.textContent = '这一段读取异常，已继续播放…';
      autoHint('这一段读取异常，已跳到 ' + fmtTime(target) + ' 继续');
    }
    elogAdd('video', '本地播放：跳过分片',
      'id=' + dlCurId + ' | seg=' + idx + ' | ok=' + here +
      ' | 跳到=' + skipped + 's | 第' + dlStallReloaded + '次');
    try {
      videoEl.src = u + (u.indexOf('?') >= 0 ? '&' : '?') + 'r=' + Date.now();
      videoEl.load();
      /* b325：同上 —— load() 会把 playbackRate 打回 1.0，必须补回来 */
      try { videoEl.playbackRate = curRate; } catch (e) {}
      var p = videoEl.play();
      if (p && p.catch) p.catch(function(){});
    } catch (e) {
      return false;
    }
    armStallWatch(12000);
    return true;
  }

  function handleStall(){
    /* 播放器已关闭：不要自动重连起播（否则退出后还会自己出声） */
    if (!playerEl.classList.contains('show')) return;
    var pos = videoEl.currentTime || 0;
    /* 诊断：在线卡死时到底走到哪一步。用户侧看「一直在加载中不跳」时，
       这几条日志能区分是「根本没进 handleStall」（readyState=0 走首帧分支）、
       「进了但没到超限」（stallCount 不够）、还是「进了也超限但 tryPtsJump 返回 false」。 */
    elogAdd('video', 'DBG handleStall 进入',
      'pos=' + (Math.round(pos * 10) / 10) + ' | stall=' + stallCount +
      '/' + stallRetryLimit() + ' | rs=' + videoEl.readyState +
      ' | skipMode=' + dlPtsSkipMode + ' | hits=' + dlPtsStuckHits +
      ' | dl=' + (dlCurId ? 'local' : 'online') + ' | live=' + isLiveMode);
    /* b114：记录本次卡住的位置。playing 事件据此判断「是否真的离开了卡点」，
       从而决定要不要清零 stallCount —— 不再无条件清零，否则永远攒不够重试次数。 */
    if (dlPtsStuckPos < 0) dlPtsStuckPos = pos;
    /* 连跳穿越坏段期间走快速通道：不再重走「1.5s 重试 ×2 → 判超限」的完整链路。
       坏段内的每一秒都读不出来，走完整链路要 4~40s 才推进一步，
       表现为长时间卡顿；这里直接继续往外推，几秒内就能穿过去。 */
    if (dlPtsSkipMode && tryPtsJump(pos)) return;
    /* b71：本地缓存播放绝不走「重新解析 / 重设 src」这条路——
       本地地址是本进程 http://127.0.0.1 的解密流，src = src + load() 会把已缓冲区间
       全部丢掉、从 0 重新拉，缓冲永远追不上播放头，表现就是「一直转圈、一直显示
       正在解析播放地址」。这里改成温和恢复：能播就直接 play()，还没到数据就轻推
       0.05s 让播放器重发一次 Range 请求（不重置地址、不清空缓冲）。 */
    if (dlCurId){
      if (stallCount >= DL_STALL_MAX){
        /* b100：本地缓存分片坏掉时，重试是没有意义的 —— /dlseg 对这一片永远回 404。
           正确做法是按 EXTINF 算出坏片占住的时间段，重开会话后直接 seek 到该段末尾，
           整段跳过去。清单不动、时间轴完整，所以进度与时长都还对得上。 */
        if (dlStallReloaded < DL_STALL_RELOAD_MAX && dlSkipBrokenSeg(pos)) return;
        /* b110：分片完好却读不出来 —— 流内嵌广告导致 PTS 跳变时就是这种表现。
           dlSkipBrokenSeg 对「好片」不会命中坏片分支，所以必须在这里单独兜底。 */
        if (tryPtsJump(pos)) return;
        loadingEl.classList.remove('show');
        /* 记住卡死位置：saveProgress 会据此把续播点挪到后面，重进不再撞同一处 */
        dlStuckPos = pos;
        hintEl.textContent = '本地缓存读取异常，可返回后重新进入该集';
        elogAdd('video', '本地播放重试超上限',
          'id=' + dlCurId + ' | t=' + (Math.round(pos * 10) / 10) + 's' +
          ' | rs=' + videoEl.readyState + ' | stall=' + stallCount + '/' + DL_STALL_MAX +
          ' | skip=' + dlStallReloaded);
        /* 读不出来也要把进度落盘，下次进来仍是这里 */
        saveProgress(true);
        return;
      }
      stallCount++;
      lastStallAt = Date.now();
      /* b324：卡顿那一刻的读盘快照 —— 这几行是判断「是不是读不过来」的关键 */
      dlSegStatTick(true);
      loadingEl.classList.remove('show');
      hintEl.textContent = '本地缓存读取中…（' + stallCount + '/' + DL_STALL_MAX + '）';
      try {
        if (videoEl.readyState < 2){
          try { videoEl.currentTime = pos + 0.05; } catch (e) {}
        }
        var lp = videoEl.play();
        if (lp && lp.catch) lp.catch(function(){});
      } catch (e) {}
      /* 重试间隔 1.5s：本地磁盘读不出来，多等也只是盯着同一个 404 */
      armStallWatch(1500);
      return;
    }
    if (stallCount >= stallRetryLimit()){
      /* b110：在线播放同样会遇到 PTS 断裂。实测某剧 m3u8 里插了 /video/adjump/time/*
         广告分片，这些分片的 PTS 从 1.48 重新计时，而它们在清单里的位置却接在正片的
         302s 之后 —— 播放器顺序读到时间戳倒退 2400s，解码器卡死（rs=2）。
         分片文件本身 HTTP 200、188 对齐、PID 正常，所以任何「坏片」判断都不成立。
         这里必须先试前跳再报错，否则用户只能手动拖过广告段。 */
      var dbgJumpOk = false;
      if (!isLiveMode){
        dbgJumpOk = tryPtsJump(pos);
      }
      elogAdd('video', 'DBG 在线超限分支',
        'pos=' + (Math.round(pos * 10) / 10) + ' | live=' + isLiveMode +
        ' | tryPtsJump=' + dbgJumpOk + ' | rs=' + videoEl.readyState +
        ' | hits=' + dlPtsStuckHits);
      if (dbgJumpOk){
        setLoadingText(LOADING_TXT_NET);
        return;
      }
      loadingEl.classList.remove('show');
      hintEl.textContent = isLiveMode
        ? '直播源已中断，可点该频道重新播放'
        : '网络较慢，播放已暂停，可切换线路或稍后重试';
      elogAdd('video', '重连超上限，播放中断',
        'url=' + String(videoEl.currentSrc || videoEl.src || '').slice(0, 300) +
        ' | t=' + (Math.round((videoEl.currentTime || 0) * 10) / 10) + 's | stall=' + stallCount + '/' + MAX_STALL_RETRY);
      return;
    }
    /* b120：数据已在手却推不动 —— 这是解码/PTS 问题，重连毫无意义。
       直接强跳；已经跳过还是不动，说明这段就是解不出来，立即如实报错，
       不再白等 3 轮重试（日志实测白耗 23s，用户感知就是「重试超 30 秒」）。 */
    if (!isLiveMode && bufferedThroughPosition()){
      if (tryPtsJump(pos, true)) return;
      /* 光 seek 不管用（rs 卡在 1）—— 重建解码器再落到断点之后，
         等价于用户手动退出本集重进。 */
      if (hardReloadAt(pos)) return;
      loadingEl.classList.remove('show');
      if (!dlPtsGaveUp){
        dlPtsGaveUp = true;
        hintEl.textContent = '该片段无法解码，已尝试自动跳过；若仍卡住可切换线路';
        elogAdd('video', '数据已就绪但无法解码',
          'id=' + (dlCurId || 'online') + ' | t=' + (Math.round(pos * 10) / 10) +
          's | 已跳=' + dlPtsJumpedTotal + 's | ' + peakDiagText());
      }
      return;
    }
    stallCount++;
    lastStallAt = Date.now();
    /* b117：pos>0 说明首帧早就出过，这是「播到中途断了」的重连，不是起播。
       标记下来，让 armStallWatch 按中途卡顿（4s）而不是首帧（15s）计时，
       并且 rs=0 时照常进 handleStall 计数，这样自救能在 ~12s 内触发。
       dlPtsNeedResume 同样置位：src 重设后 play() 可能被拒，交给进度轮询每秒重试。 */
    midStreamRetry = pos > 0;
    if (pos > 0) dlPtsNeedResume = true;
    __store.set('pendingSeek', { pos: pos, tries: 0 });
    setLoadingText(LOADING_TXT_NET);
    loadingEl.classList.add('show');
    hintEl.textContent = '网络波动，正在自动重连（' + stallCount + '/' + stallRetryLimit() + '）…';
    try {
      /* Peak 直链：第一次原地重连，第二次起在「直连」与「本地代理」之间切换。
         实测 CDN 不校验 Referer 且证书有效，直连最稳；本地代理需长时间维持
         上游连接，CDN 空闲时会切断（表现为播 1-2 分钟即止），故仅作兜底。 */
      if (curPeakUrl){
        /* 直播不切代理：代理要先拉清单再改写分片地址，起播比直连更慢；
           直播本身没有「回看缓冲」需求，切过去只会让首帧更久、更容易被判卡顿，
           形成「切代理 → 更慢 → 再超时」的死循环（实测直播切代理后直接失败）。
           直播的连续性靠 <video> 自己的 HLS 缓冲维持，卡顿只做原地重连。 */
        var useProxy = isLiveMode ? false : (peakUsingProxy ? false : (stallCount >= 2));
        peakUsingProxy = useProxy;
        videoEl.src = useProxy ? peakProxyUrl(curPeakUrl, curPeakKey) : curPeakUrl;
      } else {
        var src = videoEl.currentSrc || videoEl.src;
        if (!src) return;
        videoEl.src = src;
      }
      videoEl.load();
      try { videoEl.playbackRate = curRate; } catch (e) {}
      var p = videoEl.play();
      if (p && p.catch) p.catch(function(){});
    } catch (e) {}
  }

  function showUI(){
    closeTopMenu();
    playerEl.classList.remove('hideui');
    if (uiTimer){ clearTimeout(uiTimer); __store.set('uiTimer', null); }
    /* b104：画面尺寸面板展开期间不自动隐藏 UI。
       该面板挂在 .pl-top 内部，而 .player.hideui 会把整个 .pl-top 变透明并切断
       指针事件——面板改成「选完不关」之后，用户放着看几秒就会被一起藏掉，
       再点也点不到，体验很怪。面板收起后下一次 showUI 会重新起计时。 */
    if (plScalePanelEl && plScalePanelEl.classList.contains('show')) return;
    if (!videoEl.paused && !videoEl.ended){
      uiTimer = setTimeout(function(){
        if (!videoEl.paused) playerEl.classList.add('hideui');
      }, 3200);
    }
  }

  videoEl.addEventListener('loadedmetadata', function(){
    /* b201：直链/直播入口可能其实是点播源，拿到时长后自动恢复点播形态。
       必须在 syncBar 之前判定，否则第一帧进度条仍按直播形态隐藏。 */
    try { liveTryAutoResolve(); } catch (e) {}
    syncBar(); applySkipHead(); applyPendingSeek();
  });
  videoEl.addEventListener('canplay', function(){ applyPendingSeek(); });
  videoEl.addEventListener('durationchange', function(){
    /* 某些 HLS/分片源在 loadedmetadata 时 duration 还是 NaN，稍后才变成确定值，
       这里再判一次，避免点播直链一直停留在直播形态。 */
    try { liveTryAutoResolve(); } catch (e) {}
    syncBar(); applyPendingSeek();
  });
  videoEl.addEventListener('timeupdate', function(){
    syncBar(); confirmPendingSeek(); checkAutoJump(); checkTailSkip(); saveProgress(false);
    /* b113：这里只负责首次启动轮询。停滞检测本身由 setInterval 驱动，
       不靠 timeupdate —— 卡住时 currentTime 不变，timeupdate 不会触发。 */
    startProgressWatch();
  });
  /* 缓冲/卡顿：waiting 时挂看门狗，恢复正常播放则撤销并清零重试计数 */
  videoEl.addEventListener('waiting', function(){
    /* b71：本地缓存播放的短暂缓冲很常见（分片解密 + 随机读），
       这时千万别弹全屏遮罩——它的文案是「正在解析播放地址…」，看着像在重新解析，
       而且遮罩会盖住画面直到 playing。只在提示条给一行文字，并把看门狗放宽到 10s。 */
    if (dlCurId){
      dlStatWaitN++;   /* b324：读盘埋点 */
      hintEl.textContent = '本地缓存读取中…';
      loadingEl.classList.remove('show');
      /* b110：原为 10000ms。注释（见 armStallWatch）早就写明「本地读盘本该很快，
         首次只等 2.5s」，但这个调用点一直没跟着改，导致卡死时要盯 10s 才开始自愈。
         取 4s：既覆盖分片解密 + 随机读的正常抖动，又能在真卡死时较快进入重试。
         配合重试间隔 1.5s，实测卡死到强跳约 7s，比原来快一倍。 */
      armStallWatch(4000);
      return;
    }
    /* 直播 HLS：waiting 是常态（每换一个分片都要等），
       一弹「正在解析播放地址」的大遮罩就变成「一直在解析」。
       直播只给一行淡提示，不挡画面，也不重复弹遮罩。
       但「还没出过首帧」的情况要区别对待：这时用户什么都看不到，
       必须留遮罩告诉他正在连，否则就是一个不动的播放键图标。 */
    if (isLiveMode){
      if (videoEl.readyState >= 2){
        loadingEl.classList.remove('show');
        hintEl.textContent = '缓冲中…';
      } else {
        /* 首帧还没到：保留遮罩 + 明确文案 */
        setLoadingText('正在连接直播源…');
        loadingEl.classList.add('show');
        hintEl.textContent = '';
      }
      armStallWatch();
      return;
    }
    setLoadingText(LOADING_TXT_NET);
    loadingEl.classList.add('show');
    armStallWatch();
  });
  videoEl.addEventListener('stalled', function(){
    if (dlCurId) dlStatStalledN++;   /* b324：读盘埋点 */
    armStallWatch();
  });
  videoEl.addEventListener('seeking', function(){
    /* b112：连跳期间不要用默认宽限覆盖 600ms 的快速复查，
       否则每跳一步都退回 4s 等待，穿越坏段又变成几十秒。 */
    if (dlPtsSkipMode) return;
    armStallWatch();
  });
  videoEl.addEventListener('seeked', function(){
    /* b112：原来无条件 clearStallWatch()。但 tryPtsJump 强跳也是 seek，
       seeked 会把强跳后刚设的复查定时器清掉 —— 于是「跳完就没人管了」，
       坏段里表现为跳到一半停住、界面永远加载中。这里只在「不是我们自己的跳转」时清。 */
    if (dlPtsSkipMode) return;
    clearStallWatch();
  });
  videoEl.addEventListener('playing', function(){
    clearStallWatch();
    startProgressWatch();
    /* b114：stallCount 不能无条件清零 —— 卡死点会周期性触发 playing（假恢复，
       日志显示每 4~5s 一次），无条件清零让 stallCount 永远在 0→1 之间摆动，
       永远到不了 stallRetryLimit()，handleStall 的重试分支与 tryPtsJump 入口
       一个都进不去（日志里 stall=0/3 反复出现就是这么来的）。
       b115：判据用「真的在播」= 未暂停且已拿到后续帧（rs>=3）。
       playing 事件本身不可信（卡死点也会触发），但 paused=false 且 rs>=3 说明
       解码器确实在出帧，这才是真恢复。 */
    var reallyPlaying = !videoEl.paused && videoEl.readyState >= 3;
    if (reallyPlaying){
      midStreamRetry = false;
      /* 真播起来了：清空本次卡死的全部状态，下次卡顿按全新事件处理 */
      stallCount = 0;
      dlPtsStuckPos = -1;
      dlPtsStuckHits = 0;
      dlPtsSkipMode = false;
      dlPtsJumpedTotal = 0;
      dlPtsNeedResume = false;
      dlPtsGaveUp = false;
      dlPtsHealAt = 0;
      dlHardReloads = 0;   /* 真播起来了：重建次数归零，下次卡死重新给机会 */
    }
    loadingEl.classList.remove('show');
    hintEl.textContent = '';
    syncBar();
  });
  videoEl.addEventListener('play', function(){
    setHtml(plPlayEl, iconSvg('pause'), '14-player-a:438');
    setHtml(plToggleEl, iconSvg('pause'), '14-player-a:439');
    plCenterEl.style.display = 'none';
    showUI();
  });
  videoEl.addEventListener('pause', function(){
    saveProgress(true);
    plPlayEl.innerHTML = icon('play');
    plToggleEl.innerHTML = icon('play');
    plCenterEl.style.display = 'flex';
    playerEl.classList.remove('hideui');
    if (uiTimer){ clearTimeout(uiTimer); __store.set('uiTimer', null); }
  });
  videoEl.addEventListener('ended', function(){
    plPlayEl.innerHTML = icon('play');
    plToggleEl.innerHTML = icon('play');
    plCenterEl.style.display = 'flex';
    playerEl.classList.remove('hideui');
  });
  videoEl.addEventListener('error', function(){
    /* 直链中途失效 / 分片 404：先走自动重连（保留进度），超过上限再提示切线路 */
    var verr = videoEl.error;
    elogAdd('video', '播放错误' + (verr && verr.code != null ? (' code=' + verr.code) : ''),
      'url=' + String(videoEl.currentSrc || videoEl.src || '').slice(0, 300) +
      ' | t=' + (Math.round((videoEl.currentTime || 0) * 10) / 10) + 's | stall=' + stallCount);
    if (videoEl.src && !videoEl.ended){
      /* b71：本地缓存出错不能像在线那样反复重连——地址是本机解密流，
         重连同样读不到数据，只会一直转圈。最多温和恢复 2 次，之后明确提示。 */
      if (dlCurId){
        var epos = videoEl.currentTime || 0;
        if (stallCount < DL_STALL_MAX){
          handleStall();
          return;
        }
        /* b100：分片 404 大多直接触发 error（不是 waiting），所以这条路径同样要能跳过坏片 */
        if (dlStallReloaded < DL_STALL_RELOAD_MAX && dlSkipBrokenSeg(epos)) return;
        loadingEl.classList.remove('show');
        hintEl.textContent = '本地缓存读取失败，可返回后重新进入该集';
        elogAdd('video', '本地播放失败',
          'id=' + dlCurId + ' | t=' + (Math.round(epos * 10) / 10) + 's' +
          ' | skip=' + dlStallReloaded);
        saveProgress(true);
        return;
      }
      handleStall();
      return;
    }
    loadingEl.classList.remove('show');
    hintEl.textContent = '播放失败：直链可能已失效，可切换线路重试';
  });
  var __lastStalledLog = 0;
  videoEl.addEventListener('stalled', function(){
    var now = Date.now();
    if (now - __lastStalledLog < 5000) return;
    __lastStalledLog = now;
    elogAdd('video', '播放卡住 stalled',
      'url=' + String(videoEl.currentSrc || videoEl.src || '').slice(0, 300) +
      ' | t=' + (Math.round((videoEl.currentTime || 0) * 10) / 10) + 's | stall=' + stallCount);
  });
  /* ============ 播放器手势：横向滑动调进度 / 左右两侧长按加速 ============
     滑动：整屏宽度映射整段时长，拖动时实时预览时间与进度条，松手才真正 seek；
     长按：落点在屏幕左右两侧 1/3、450ms 内未移动则临时切到设定倍速，松手恢复原倍速
           （b322：原来只有右侧 1/3 能长按，现在两侧都可以；中间 1/3 不参与）。 */
  var gs = { active: false, mode: '', x: 0, y: 0, base: 0, dur: 0, target: 0, w: 0, h: 0,
             zone: '', b0: 0.5, v0: 0.5,
             lpTimer: null, lpFired: false, prevRate: 1, moved: false, swallow: false };
  __store.def('gs', 'ui', gs, function(){ return gs; }, function(v){ gs = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var GS_SWIPE_MIN = 12;   /* 进入滑动的最小水平位移(px) */
  /* 横向滑动调进度的增益：滑满整屏宽度 → 移动「整段时长 × 该系数」。
     b101 由 1.0 降到 0.5（灵敏度减半）。调大更灵敏、调小更细腻。 */
  var GS_SEEK_GAIN = 0.5;
  var GS_LP_DELAY = 450;   /* 长按判定时长(ms) */
  var GS_LP_TOL = 12;      /* 长按允许的位移抖动(px) */

  /* ===== 亮度/音量桥接（Android 侧 AndroidMedia 未注入时静默降级） ===== */
  function mediaGetBright(){
    try {
      if (window.AndroidMedia && typeof window.AndroidMedia.getBrightness === 'function'){
        var b = window.AndroidMedia.getBrightness();
        if (typeof b === 'number' && b >= 0) return b;
      }
    } catch (e) {}
    return 0.5;
  }
  function mediaSetBright(v){
    try {
      if (window.AndroidMedia && typeof window.AndroidMedia.setBrightness === 'function'){
        window.AndroidMedia.setBrightness(v);
      }
    } catch (e) {}
  }
  function mediaGetVol(){
    try {
      if (window.AndroidMedia && typeof window.AndroidMedia.getVolume === 'function'){
        var v = window.AndroidMedia.getVolume();
        if (typeof v === 'number' && v >= 0) return v;
      }
    } catch (e) {}
    return 0.5;
  }
  function mediaSetVol(v){
    try {
      if (window.AndroidMedia && typeof window.AndroidMedia.setVolume === 'function'){
        window.AndroidMedia.setVolume(v);
      }
    } catch (e) {}
  }

  function gsTip(txt){
    if (txt){ plGestureEl.textContent = txt; plGestureEl.classList.add('show'); }
    else plGestureEl.classList.remove('show');
  }
  function gsCancelLp(){
    if (gs.lpTimer){ clearTimeout(gs.lpTimer); gs.lpTimer = null; }
  }
  function gsReset(){
    gsCancelLp();
    gs.active = false; gs.mode = ''; gs.lpFired = false; gs.moved = false;
  }

  /* ===== 播放器交互面（b105）=====
     单击唤出/隐藏控制条、双击播放暂停、滑动调进度/亮度/音量，这些监听原本只挂在
     <video> 上。画面尺寸选 16:9 / 4:3 时 <video> 被缩成固定像素盒子，露出的黑边
     不再属于 video 元素，黑边区域就完全点不动（竖屏尤其明显，上下各一大条）。

     这里把交互事件同时挂到 .player 容器上，用一个守卫保证「一次操作只被处理一次」：
       - 正常尺寸：目标是 video，videoEl 上的监听处理，player 上的忽略；
       - 16:9/4:3 的黑边：目标是 player 本身，player 上的监听处理。
     绝不放行按钮/进度条/面板等子元素，否则拖动进度条会被当成调亮度手势。 */
  /* 只处理「直接点在交互面上的那一次」。用 target === currentTarget 而不是
     「target 是 video 或 player」，是因为 click/touch 都会从 videoEl 冒泡到
     父节点 .player：若两个监听都放行，一次点击会被处理两次 —— UI 显隐切两次
     相互抵消（看起来毫无反应），双击判定也会错乱。
     这条判断同时把按钮、进度条、面板等子元素自然排除在外。 */
  function isSurfaceEvent(e){
    return !!e && e.target === e.currentTarget &&
           (e.currentTarget === videoEl || e.currentTarget === playerEl);
  }

  function onSurfaceTouchStart(e){
    if (!isSurfaceEvent(e)) return;
    if (e.touches.length !== 1) return;
    if (isLocked || plDrawerEl.classList.contains('show')) return;
    var t = e.touches[0];
    gs.active = true; gs.mode = ''; gs.moved = false; gs.lpFired = false;
    gs.x = t.clientX; gs.y = t.clientY;
    gs.w = playerEl.clientWidth || window.innerWidth || 1;
    gs.h = playerEl.clientHeight || window.innerHeight || 1;
    gs.dur = (isFinite(videoEl.duration) && videoEl.duration > 0) ? videoEl.duration : 0;
    gs.base = videoEl.currentTime || 0;
    /* 区域划分：左 1/3 调亮度、右 1/3 调音量、中间不响应垂直手势 */
    gs.zone = (t.clientX < gs.w / 3) ? 'L' : ((t.clientX > gs.w * 2 / 3) ? 'R' : 'C');
    gs.b0 = mediaGetBright();
    gs.v0 = mediaGetVol();
    /* b322：长按加速的落点从「右侧 1/3」放宽到「左右两侧 1/3」（gs.zone !== 'C'）。
       中间 1/3 仍不参与：那里是双击播放/暂停的主区域，
       且中区本来就不响应垂直手势（见 touchmove 的 gs.zone !== 'C'），
       保持「中间区只做点击」这条既有边界，避免误触。
       与非长按手势不冲突：竖滑亮度/音量要求位移 >12px（一动就 gsCancelLp()），
       长按要求 450ms 内位移 ≤GS_LP_TOL，两者天然互斥；
       长按触发后 lpFired 会让 touchmove 直接 return，也不会再进亮度/音量分支。
       直播下整体禁用：直播是实时流，临时 2x 只会让播放器追帧丢弃数据，
       松手后无法「回到刚才」，体验是画面直接跳掉一段。 */
    if (!isLiveMode && gs.zone !== 'C' && gest.longPress !== "off"){
      gs.prevRate = curRate;
      gsCancelLp();
      gs.lpTimer = setTimeout(function(){
        gs.lpTimer = null;
        if (!gs.active || gs.mode || gs.moved) return;
        gs.lpFired = true;
        var lr = Number(gest.longPress) || 2;
        setRate(lr);
        gsTip(fmtRate(lr) + "x 倍速播放");   /* b321：与倍速按钮用同一套文案格式化 */
      }, GS_LP_DELAY);
    }
  }
  videoEl.addEventListener('touchstart', onSurfaceTouchStart, { passive: true });
  playerEl.addEventListener('touchstart', onSurfaceTouchStart, { passive: true });

  function onSurfaceTouchMove(e){
    /* touchmove 的 target 会被重定向到 touchstart 的元素，故此处同样成立 */
    if (!isSurfaceEvent(e)) return;
    if (!gs.active || isLocked) return;
    if (e.touches.length !== 1) return;
    var t = e.touches[0];
    var dx = t.clientX - gs.x, dy = t.clientY - gs.y;
    if (!gs.moved && (Math.abs(dx) > GS_LP_TOL || Math.abs(dy) > GS_LP_TOL)){
      gs.moved = true;
      /* 长按 2x 已生效时，滑动不得取消倍速、也不得转入进度调节：
         保留 lpFired，由下面的分支直接 return 挡住 seek；松手由 touchend 恢复原倍速。 */
      if (!gs.lpFired) gsCancelLp();
    }
    if (gs.lpFired){
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (gs.mode !== 'seek' && gs.mode !== 'bright' && gs.mode !== 'vol'){
      var adx = Math.abs(dx), ady = Math.abs(dy);
      if (adx >= GS_SWIPE_MIN && adx >= ady * 1.2){
        /* 横向占优 -> 调进度。直播没有可回看的内容，横滑一律不响应：
           即便某些直播流上报了 duration（部分 CDN 会），拖回去也只是缓冲位。 */
        if (isLiveMode || gest.horiz === "off" || !gs.dur) return;
        gs.mode = 'seek';
        /* 复用进度条拖拽的 seeking 标志：syncBar() 开头会 return，
           否则播放中的 timeupdate 每 250ms 把进度条刷回真实播放位置，
           与手势预览值来回打架，表现为进度条一直乱跳。 */
        seeking = true;
        showUI();
      } else if (ady >= GS_SWIPE_MIN && ady > adx * 1.2 && gs.zone !== 'C'){
        /* 纵向占优且落在左/右 1/3 -> 左调亮度、右调音量；
           同时取消长按加速的定时器（b322：左右两侧都能长按），避免两个手势互相抢。 */
        var vbind = (gs.zone === 'L') ? gest.leftV : gest.rightV;
        if (vbind === 'off') return;
        gs.mode = (vbind === 'vol') ? 'vol' : 'bright';
        gsCancelLp();
        showUI();
      } else {
        return;
      }
    }
    if (e.cancelable) e.preventDefault();

    if (gs.mode === 'seek'){
      /* 滑动调进度期间控制条/进度条必须常显：showUI() 只在进入 seek 模式时
         调用一次，若拖动超过 3.2s，uiTimer 会把进度条淡出，看不到拖动位置。
         这里每次 move 都清掉自动隐藏定时器，松手时再由 touchend 的 showUI() 恢复。*/
      playerEl.classList.remove('hideui');
      if (uiTimer){ clearTimeout(uiTimer); __store.set('uiTimer', null); }
      /* 横向滑动：dx 向左为后退、向右为快进。
         b101：原来「滑满整屏 = 走完整段时长」，一集 40 分钟时手指动 1px 就是几十秒，
         稍一滑动就跨过好几集的内容，实际很难停到想要的位置。
         改为「滑满整屏 = 半段时长」（GS_SEEK_GAIN），灵敏度减半；
         长片仍能一次跨较大范围（继续滑到屏幕边缘即达上限），短片则更细腻。 */
      var ratio = Math.max(-1, Math.min(1, (dx / gs.w) * GS_SEEK_GAIN));
      var np = Math.max(0, Math.min(gs.dur, gs.base + ratio * gs.dur));
      gs.target = np;
      var pct = np / gs.dur;
      plFillEl.style.width = (pct * 100) + '%';
      plDotEl.style.left = (pct * 100) + '%';
      plRangeEl.value = Math.round(pct * 1000);
      plCurEl.textContent = fmtTime(np);
      gsTip((dx >= 0 ? '▶ ' : '◀ ') + fmtTime(np) + ' / ' + fmtTime(gs.dur));
      return;
    }

    if (gs.mode === 'bright'){
      /* 上滑变亮、下滑变暗；约 0.7 屏高覆盖满量程，起点用 gs.b0 做增量基准 */
      var br = Math.max(0.01, Math.min(1, gs.b0 - dy / (gs.h * 0.7)));
      mediaSetBright(br);
      gsTip('☀ 亮度 ' + Math.round(br * 100) + '%');
      return;
    }

    if (gs.mode === 'vol'){
      /* 上滑调大、下滑调小 */
      var vo = Math.max(0, Math.min(1, gs.v0 - dy / (gs.h * 0.7)));
      mediaSetVol(vo);
      gsTip('🔊 音量 ' + Math.round(vo * 100) + '%');
      return;
    }
  }
  videoEl.addEventListener('touchmove', onSurfaceTouchMove, { passive: false });
  playerEl.addEventListener('touchmove', onSurfaceTouchMove, { passive: false });

  function onSurfaceTouchEnd(e){
    if (!isSurfaceEvent(e)) return;
    if (!gs.active) return;
    if (gs.lpFired){
      setRate(gs.prevRate);
      gs.lpFired = false;
      gsTip('');
      gs.swallow = true;
      setTimeout(function(){ gs.swallow = false; }, 60);
      gsReset();
      return;
    }
    if (gs.mode === 'seek'){
      seeking = false;
      try { videoEl.currentTime = gs.target; } catch (er) {}
      syncBar();
      gsTip('');
      showUI();
      gs.swallow = true;
      setTimeout(function(){ gs.swallow = false; }, 60);
    }
    if (gs.mode === 'bright' || gs.mode === 'vol'){
      /* 亮度/音量已实时生效，松手只需收掉提示并恢复自动隐藏 */
      gsTip('');
      showUI();
      gs.swallow = true;
      setTimeout(function(){ gs.swallow = false; }, 60);
    }
    gsReset();
  }
  videoEl.addEventListener('touchend', onSurfaceTouchEnd, { passive: true });
  playerEl.addEventListener('touchend', onSurfaceTouchEnd, { passive: true });

  function onSurfaceTouchCancel(e){
    if (!isSurfaceEvent(e)) return;
    if (gs.lpFired){ setRate(gs.prevRate); gsTip(''); }
    /* 滑动调进度被打断（来电/多指等）：复位 seeking 并恢复自动隐藏，
       否则 seeking 永久为 true，syncBar() 会一直 early-return，进度条再也不动。 */
    if (gs.mode === 'seek'){ seeking = false; gsTip(''); showUI(); syncBar(); }
    if (gs.mode === 'bright' || gs.mode === 'vol'){ gsTip(''); showUI(); }
    gsReset();
  }
  videoEl.addEventListener('touchcancel', onSurfaceTouchCancel, { passive: true });
  playerEl.addEventListener('touchcancel', onSurfaceTouchCancel, { passive: true });

  /* 单击切换控制条显隐；双击（300ms 内连续两次）切换播放/暂停。
     两次 click 各自切换一次 hideui，净效果相互抵消，因此双击不会误改 UI 显隐状态。 */
  var PL_DBL_MS = 300;
  var plLastTap = 0;
  function onSurfaceClick(e){
    if (!isSurfaceEvent(e)) return;
    if (isLocked){
      /* 上锁后单击/双击仅唤出 UI（让解锁按钮重新出现，3.2s 后照常自动淡出），
         绝不切换 hideui、也不触发播放/暂停，避免误操作。 */
      showUI();
      return;
    }
    if (gs.swallow) return;   /* 滑动/长按后的收尾 click 直接吞掉，避免误切换 UI */
    var now = Date.now();
    var isDouble = (now - plLastTap) < PL_DBL_MS;
    plLastTap = isDouble ? 0 : now;
    /* b104：画面尺寸面板展开时，单击画面只收面板。
       否则会把 .pl-top 整个藏掉，面板跟着一起消失（.player.hideui 的规则），
       用户还以为是被误触关掉了。 */
    if (plScalePanelEl && plScalePanelEl.classList.contains('show')){
      closeScalePanel();
      /* 清掉上一击时间戳：否则「点掉面板」+「紧接着再点画面」会被算成双击，
         直接触发 gestDbl() 的快进/快退。 */
      plLastTap = 0;
      return;
    }
    if (playerEl.classList.contains('hideui')) showUI();
    else playerEl.classList.add('hideui');
    if (isDouble) gestDbl();
  }
  videoEl.addEventListener('click', onSurfaceClick);
  playerEl.addEventListener('click', onSurfaceClick);

  plPlayEl.addEventListener('click', togglePlay);
  /* ===== 播放器右下角常显：当前时间 + 手机电量（可拖动，位置持久化） =====
     定时器常驻但回调带开关守卫：播放器未打开时立即返回，不做任何 DOM 写入。 */
  var plClockEl = document.getElementById('plClock');
  var plClockTimeEl = document.getElementById('plClockTime');
  var plClockBatEl = document.getElementById('plClockBat');
  var PL_CLOCK_KEY = 'pl_clock_pos';
  function refreshClock(){
    if (!plClockEl || !playerEl.classList.contains('show')) return;
    var d = new Date();
    if (plClockTimeEl) plClockTimeEl.textContent = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    if (plClockBatEl){
      var b = -1;
      try { if (window.AndroidMedia && typeof AndroidMedia.getBattery === 'function') b = AndroidMedia.getBattery(); } catch (e) {}
      plClockBatEl.textContent = (b >= 0 ? b + '%' : '--');
    }
  }
  refreshClock();
  setInterval(refreshClock, 5000);
  (function(){
    if (!plClockEl) return;
    try {
      var raw = localStorage.getItem(PL_CLOCK_KEY);
      if (raw){
        var pos = JSON.parse(raw);
        if (pos && typeof pos.x === 'number' && typeof pos.y === 'number'){
          plClockEl.style.left = pos.x + 'px';
          plClockEl.style.top = pos.y + 'px';
          plClockEl.style.right = 'auto';
          plClockEl.style.bottom = 'auto';
        }
      }
    } catch (e) {}
    var dg = { on: false, sx: 0, sy: 0, ox: 0, oy: 0, moved: false };
    plClockEl.addEventListener('touchstart', function(e){
      if (e.touches.length !== 1) return;
      var t = e.touches[0], r = plClockEl.getBoundingClientRect();
      dg.on = true; dg.moved = false;
      dg.sx = t.clientX; dg.sy = t.clientY; dg.ox = r.left; dg.oy = r.top;
      plClockEl.classList.add('drag');
    }, { passive: true });
    plClockEl.addEventListener('touchmove', function(e){
      if (!dg.on || e.touches.length !== 1) return;
      if (e.cancelable) e.preventDefault();
      var t = e.touches[0];
      var dx = t.clientX - dg.sx, dy = t.clientY - dg.sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dg.moved = true;
      var w = playerEl.clientWidth || window.innerWidth || 1;
      var hgt = playerEl.clientHeight || window.innerHeight || 1;
      var cw = plClockEl.offsetWidth || 64, ch = plClockEl.offsetHeight || 22;
      var nx = Math.max(4, Math.min(w - cw - 4, dg.ox + dx));
      var ny = Math.max(4, Math.min(hgt - ch - 4, dg.oy + dy));
      plClockEl.style.left = nx + 'px';
      plClockEl.style.top = ny + 'px';
      plClockEl.style.right = 'auto';
      plClockEl.style.bottom = 'auto';
    }, { passive: false });
    function clockEnd(){
      if (!dg.on) return;
      dg.on = false;
      plClockEl.classList.remove('drag');
      if (!dg.moved) return;
      try {
        var r2 = plClockEl.getBoundingClientRect();
        localStorage.setItem(PL_CLOCK_KEY, JSON.stringify({ x: Math.round(r2.left), y: Math.round(r2.top) }));
      } catch (e) {}
    }
    plClockEl.addEventListener('touchend', clockEnd, { passive: true });
    plClockEl.addEventListener('touchcancel', clockEnd, { passive: true });
  })();
  plToggleEl.addEventListener('click', togglePlay);
  /* ===== auto 自动连播：开启后当前集播完自动播下一集（无下一集则不动作） ===== */
  var plTopMenuEl = document.getElementById('plTopMenu');
  var plMenuAutoEl = document.getElementById('plMenuAuto');
  var plMenuJumpEl = document.getElementById('plMenuJump');
  var PL_AUTO_KEY = 'pl_auto_next';
  var autoNext = false;
  try { autoNext = (localStorage.getItem(PL_AUTO_KEY) === '1'); } catch (e) {}
  function renderAutoBtn(){
    if (!plMenuAutoEl) return;
    plMenuAutoEl.classList.toggle('on', autoNext);
    plMenuAutoEl.textContent = autoNext ? '自动连播：开' : '自动连播：关';
  }
  function closeTopMenu(){ if (plTopMenuEl) plTopMenuEl.classList.remove('show'); }

  /**
   * 按播放模式调整菜单项（b227）。
   *
   * @param mode 'ext'   外部打开的本地视频
   *             'live'  直播
   *             'normal' 影视/本地缓存（默认）
   *
   * <p>三种模式保留的功能不同：
   * <pre>
   *            选集  进度跳转  投屏  小窗  自动连播  画面尺寸
   *   ext       有     -       有    有     -        有
   *   live      -      -       有    有     -        有
   *   normal    有     有       有    有     有       有
   * </pre>
   *
   * <p>为什么 ext 要去掉自动连播与进度跳转：
   * 外部视频是「一堆并列的独立文件」，没有下一集的概念；
   * 进度跳转是为跳过片头片尾设计的，会按「作品名+源名」读写跳转点，
   * 而外部视频没有这两个字段，写进去会污染「跳转管理」列表。
   *
   * <p>为什么 live 去掉选集：直播没有剧集，抽屉走的是「分组→频道」，
   * 与选集按钮的语义冲突（原注释提到要裁剪，但一直没实现）。
   */
  function applyMenuMode(mode){
    var m = mode || 'normal';
    /* 单项隐藏用 display，不影响父容器的布局 */
    function show(el, visible){
      if (el) el.style.display = visible ? '' : 'none';
    }
    show(plMenuJumpEl, m === 'normal');
    show(plMenuAutoEl, m === 'normal');
    /* 选集的按钮是 plEpEl（整个菜单入口），不能隐藏，否则连投屏都进不去；
       这里只在直播时让抽屉走频道逻辑（openDrawer 已按 isLiveMode 分流） */
  }

  /* ============ 画面尺寸（显示比例，b101）============
     六档与常见播放器一致：
       默认  object-fit:contain —— 保持比例完整显示，多出的地方留黑边（原行为）
       原始  object-fit:none    —— 按视频原始像素显示，不缩放（1:1 像素）
       拉伸  object-fit:fill    —— 铺满整个屏幕，不保持比例（画面会变形）
       填充  object-fit:cover   —— 铺满屏幕并裁掉溢出部分（保持比例、无黑边）
       16:9  按 16:9 取景：视频区域锁成 16:9，超出部分裁切
       4:3   按 4:3 取景：同上
     16:9 / 4:3 不是 object-fit 的取值，做法是给 <video> 设宽高比并居中裁切：
     屏幕比目标更宽时按宽度撑满、上下裁；更窄时按高度撑满、左右裁。
     选择结果存 localStorage，下次进播放器沿用（与倍速、亮度等一致的用户偏好）。 */
  var PL_SCALE_KEY = 'pl_scale_v1';
  var plScalePanelEl = document.getElementById('plScalePanel');
  var plScaleRowEl = document.getElementById('plScaleRow');
  var plScaleMode = 'default';

  /* 在播放器区域内求「目标宽高比、尽量大、居中」的盒子尺寸（像素）。 */
  function plScaleBox(ar){
    var host = playerEl || document.documentElement;
    var cw = host.clientWidth || window.innerWidth || 0;
    var ch = host.clientHeight || window.innerHeight || 0;
    if (!(cw > 0) || !(ch > 0) || !(ar > 0)){
      return { w: 0, h: 0 };
    }
    var w = cw, h = cw / ar;
    if (h > ch){
      h = ch;
      w = ch * ar;
    }
    return { w: Math.round(w), h: Math.round(h) };
  }

  function plScaleName(mode){
    return ({default:'默认', origin:'原始', stretch:'拉伸',
             full:'填充', '169':'16:9', '43':'4:3'})[mode] || '默认';
  }

  function plScaleApply(mode, save){
    plScaleMode = mode || 'default';
    var v = videoEl;
    if (v){
      /* 先复位到基础样式，避免上一档残留的宽高把新档位撑变形 */
      v.style.objectFit = '';
      v.style.width = '100%';
      v.style.height = '100%';
      v.style.alignSelf = '';
      if (plScaleMode === 'origin'){
        v.style.objectFit = 'none';
      } else if (plScaleMode === 'stretch'){
        v.style.objectFit = 'fill';
      } else if (plScaleMode === 'full'){
        v.style.objectFit = 'cover';
      } else if (plScaleMode === '169' || plScaleMode === '43'){
        /* 固定取景比例：把 <video> 缩成「目标比例、尽可能大、居中」的盒子，
           再由 object-fit:cover 裁掉多余部分。
           注意不能只写 width:100%;height:100%;aspect-ratio —— 宽高同时确定时
           aspect-ratio 会被忽略，画面完全不变，所以这里直接算像素。

           副作用（必须配合处理）：盒子缩下去之后，上下/左右露出的黑边就不再属于
           <video>，而单击/双击/手势原本只绑在 videoEl 上，导致黑边区域完全没反应。
           配套修法见 isSurfaceTarget()：交互事件同时挂在 .player 上，只放行
           「目标是 video 或 player 本身」的事件。 */
        var ar = (plScaleMode === '169') ? (16 / 9) : (4 / 3);
        var box = plScaleBox(ar);
        v.style.objectFit = 'cover';
        v.style.width = box.w + 'px';
        v.style.height = box.h + 'px';
        /* .player 是 flex column + align-items:stretch，一旦给了固定像素宽度，
           stretch 失效、横向退化成 cross-start（贴左），必须显式居中。 */
        v.style.alignSelf = 'center';
      } else {
        v.style.objectFit = 'contain';
      }
    }
    var btn = document.getElementById('plMenuScale');
    if (btn) btn.textContent = '画面尺寸：' + plScaleName(plScaleMode);
    if (plScaleRowEl){
      var bs = plScaleRowEl.querySelectorAll('button');
      for (var i = 0; i < bs.length; i++){
        bs[i].classList.toggle('on', bs[i].getAttribute('data-mode') === plScaleMode);
      }
    }
    if (save !== false){
      try { localStorage.setItem(PL_SCALE_KEY, plScaleMode); } catch (e) {}
    }
  }

  function openScalePanel(){
    if (!plScalePanelEl) return;
    /* 与右上菜单互斥；同时收起倍速菜单，避免两个浮层叠在一起 */
    closeTopMenu();
    if (plSpeedMenuEl) plSpeedMenuEl.classList.remove('show');
    plScaleApply(plScaleMode, false);
    plScalePanelEl.classList.add('show');
    showUI();
  }
  function closeScalePanel(){
    if (!plScalePanelEl) return;
    var wasOpen = plScalePanelEl.classList.contains('show');
    plScalePanelEl.classList.remove('show');
    /* 面板收起后把 UI 自动隐藏的节奏接回来：展开期间 showUI 是直接 return 的，
       若这里不补一次，控件会一直停在屏幕上不再淡出。
       showUI 内部会判断「面板是否还开着」和「影片是否在播」，重复调用是安全的；
       播放器已经退出时不必调用（closePlayer 自己会清票）。 */
    if (wasOpen && playerEl && playerEl.classList.contains('show') && typeof showUI === 'function'){
      showUI();
    }
  }

  /* 点面板外部也关闭（与倍速菜单同一套交互预期） */
  document.addEventListener('pointerdown', function(e){
    if (!plScalePanelEl || !plScalePanelEl.classList.contains('show')) return;
    var t = e.target;
    if (t && plScalePanelEl.contains(t)) return;
    var menuBtn = document.getElementById('plMenuScale');
    if (menuBtn && menuBtn.contains(t)) return;
    closeScalePanel();
  }, true);

  if (plScaleRowEl){
    plScaleRowEl.addEventListener('click', function(e){
      var t = e.target;
      var mode = (t && t.getAttribute) ? t.getAttribute('data-mode') : null;
      if (!mode) return;
      if (e && e.stopPropagation) e.stopPropagation();
      /* b104：选完不关闭面板。用户常要连续对比几档（16:9 → 填充 → 4:3），
         每选一次就关掉、还得重新点开菜单，太打断。现在面板常驻，
         选中项即时高亮给出反馈；关闭交给「点框外」或返回键。 */
      plScaleApply(mode, true);
      autoHint('画面尺寸：' + plScaleName(mode));
    });
  }

  /* 恢复上次选择；getItem 可能在隐私模式抛异常，兜底用默认 */
  try {
    var _sv = localStorage.getItem(PL_SCALE_KEY);
    if (_sv) plScaleMode = _sv;
  } catch (e) {}
  plScaleApply(plScaleMode, false);

  /* 16:9 / 4:3 是按当前视口算出的像素盒子，转屏 / 进出全屏 / 窗口变化后必须重算，
     否则横竖屏切换一次画面就偏离比例（横屏切竖屏时最明显）。 */
  function plScaleRelayout(){
    if (plScaleMode === '169' || plScaleMode === '43'){
      plScaleApply(plScaleMode, false);
    }
  }
  /* 全屏切换在原生侧是改 Activity 方向（SCREEN_ORIENTATION_SENSOR_LANDSCAPE），
     WebView 视口随之变化，一定会触发 resize，无需额外轮询。 */
  window.addEventListener('resize', plScaleRelayout);
  window.addEventListener('orientationchange', function(){
    /* 朝向变化瞬间 clientWidth 还没稳定，稍等一帧再算 */
    setTimeout(plScaleRelayout, 120);
  });
  function toggleTopMenu(){
    if (!plTopMenuEl) return;
    renderAutoBtn();
    plTopMenuEl.classList.toggle('show');
  }
  /* AUTO 相关提示 2.5s 后自动消失；只清空仍属于自己的那条提示，
     避免把之后由解析/重连等流程写入的其它状态文案误清。 */
  var AUTO_HINT_MS = 2500;
  var autoHintTimer = null;
  __store.def('autoHintTimer', 'ui', autoHintTimer, function(){ return autoHintTimer; }, function(v){ autoHintTimer = v; });
  function autoHint(text){
    if (autoHintTimer){ clearTimeout(autoHintTimer); __store.set('autoHintTimer', null); }
    hintEl.textContent = text;
    autoHintTimer = setTimeout(function(){
      __store.set('autoHintTimer', null);
      if (hintEl.textContent === text) hintEl.textContent = '';
    }, AUTO_HINT_MS);
  }
  /* ---------- 播完标记 + 退出统一重置进度（b78）----------
     用户诉求：本地视频某一集播完后，退出播放器时把这一集的播放进度重置，
     下次点开从头播 —— 而不是停在尾巴上、看起来又自动连播了一轮。
     做法：播到底（ended / 跳过片尾且本线路已无下一集）就在内存里记一笔，
     退出播放器时统一删掉这些 id 的 dl_prog_v1 记录（只清本进程里播完的集，
     没播完的集照旧续播）。 */
  var plDoneIds = {};
  __store.def('plDoneIds', 'ui', plDoneIds, function(){ return plDoneIds; }, function(v){ plDoneIds = v; });
  function plMarkDone(id){
    if (!id) return;
    /* b79：播完即刻删掉这一集的进度记录，不等退出播放器。
       否则播完后直接杀掉进程 / 被系统回收，片尾进度会留在表里，
       下次点开这一集立刻 ended、又自动连播下一集，往复不停。
       同时打标，拦住后续 dlProgSave 把片尾进度再写回来。 */
    plDoneIds[id] = 1;
    try { if (typeof dlProgClear === 'function') dlProgClear(id); } catch (e) {}
    /* b99：顺带在「上次看到」上标记已看完 —— 进度记录已经删了，
       详情页若只看进度会显示成「上次看到第2集」，看不出是否看完 */
    try { if (typeof dlLastDone === 'function') dlLastDone(id); } catch (e) {}
  }
  /* 重新起播某一集时解除「已播完」标记（b79）：重看时进度照常记录。
     进度记录在播完那一刻已删掉，所以重看一定从头播，不会立刻触发 ended。 */
  function plUnmarkDone(id){
    if (!id) return;
    try { delete plDoneIds[id]; } catch (e) {}
  }
  function plFlushDoneProg(){
    var ids = Object.keys(plDoneIds);
    __store.set('plDoneIds', {});
    var n = 0;
    for (var i = 0; i < ids.length; i++){
      try { if (typeof dlProgClear === 'function'){ dlProgClear(ids[i]); n++; } } catch (e) {}
    }
    return n;
  }
  /* 统一的「下一集目标」判定（b76）。跳过片尾、播完连播、面板按钮全走这里。
     以前 checkTailSkip 自己另算一遍 hasNext，且只看在线线路的 episodes ——
     本地缓存播放时必然算成「没有下一集」，开着连播也只会停在片尾，
     表现出来就是「跳过片尾后不自动播下一集」。
     本地：只在同一条播放线路内顺延（同集多源时不会串线）；本线路到底就停，
     不再跨线路（b78：以前会按集号跳到别的线路上，用户反馈「跑刀其他线路上播放」）。
     在线：当前线路的下一集；curEpisodeIdx 为 -1（从历史/直接起播）时视为无下一集。 */
  function plNextInfo(){
    if (dlCurId){
      var cur = dlFind(dlCurId) || {};
      var nm = String(cur.title || '未命名');
      var all = ((dlGroups().map[nm]) || []);
      var lk = String(cur.src || '') + '\u0001' + String(cur.line || '');
      var curNo = dlEpNum(cur.ep);
      /* ① 同一条线路里找「集号比当前大」的最小那一条：同集多源时不会串到别的线上去 */
      var best = null, bestNo = Infinity;
      for (var i = 0; i < all.length; i++){
        if (all[i].id === dlCurId) continue;
        if ((String(all[i].src || '') + '\u0001' + String(all[i].line || '')) !== lk) continue;
        var no = dlEpNum(all[i].ep);
        if (no > curNo && no < bestNo){ best = all[i]; bestNo = no; }
      }
      if (best) return { kind: 'dl', task: best, same: true };
      /* ② 这条线路到底为止（b78）：不再按集号跨到其它线路。
         以前这里会跨线路找「更大的集」，表现为 A 线播完自动跳到 B 线接着播，
         选集抽屉里只显示了 A 线却串到别的线上 —— 就是反馈里的「跑到其他线路上」。 */
      return null;
    }
    var srcs = (movieDetail && movieDetail.sources) || [];
    var s = srcs[curSourceIdx];
    var eps = (s && s.episodes) || [];
    if (curEpisodeIdx >= 0 && curEpisodeIdx + 1 < eps.length){
      return { kind: 'net', si: curSourceIdx, ei: curEpisodeIdx + 1 };
    }
    return null;
  }

  function playNextEpisode(){
    var nx = plNextInfo();
    if (!nx){
      /* b78：本地播放到底说明「这条线路已播完」，在线才是「最后一集」 */
      autoHint(dlCurId ? '当前线路已播完，退出播放器后本集进度将重置'
                       : '已是最后一集，没有下一集了');
      return false;
    }
    autoHint('自动连播：即将播放下一集…');
    if (nx.kind === 'dl'){ dlPlayTask(nx.task); return true; }
    playEpisodeAt(nx.si, nx.ei);
    return true;
  }
  function toggleAutoNext(){
    autoNext = !autoNext;
    try { localStorage.setItem(PL_AUTO_KEY, autoNext ? '1' : '0'); } catch (e) {}
    renderAutoBtn();
    autoHint(autoNext ? '自动连播已开启' : '自动连播已关闭');
    showUI();
  }
  videoEl.addEventListener('ended', function(){
    /* b79：本地任务播到底 → 打标并立刻重置这一集的进度（防止片尾进度留在表里，
       下次打开立刻 ended 又自动连播，往复不停） */
    if (dlCurId) plMarkDone(dlCurId);
    if (autoNext) playNextEpisode();
  });
  renderAutoBtn();

  /* ===== 进度跳转：每条 = 起点(分/秒) + 跳转秒数；播放进度到达起点时自动跳转。
     起点留空则以当前进度为基准，仅手动触发；列表存 localStorage，可任意条数。 ===== */
  var plJumpPanelEl = document.getElementById('plJumpPanel');
  var plJumpMaskEl = document.getElementById('plJumpMask');
  var plJumpCloseEl = document.getElementById('plJumpClose');
  var plJumpListEl = document.getElementById('plJumpList');
  var plJumpFromHEl = document.getElementById('plJumpFromH');
  var plJumpFromMEl = document.getElementById('plJumpFromM');
  var plJumpFromSEl = document.getElementById('plJumpFromS');
  var plJumpDeltaEl = document.getElementById('plJumpDelta');
  var plJumpAddEl = document.getElementById('plJumpAdd');
  var PL_JUMP_PREFIX = 'pl_jump_v2:';
  var PL_JUMP_BUCKETS_OLD = 'pl_jump_list_v2';
  var PL_JUMP_KEY_OLD = 'pl_jump_list_v1';
  var PL_JUMP_MIGRATED = 'pl_jump_migrated_v2';
  var PL_JUMP_MAX = 200;
  var JUMP_GLOBAL = '__global__';
  var lastJumpKey = '';

  /* 当前剧标识：优先历史 key（movie:<id|name> / drama:<url>），其次取播放器标题 */
  function curDramaKey(){
    var k = String(curHistKey || '').trim();
    if (k) return k;
    var t = String(ptitleEl.textContent || '').trim();
    return t ? ('title:' + t) : '';
  }
  function curJumpBucketKey(){
    return curDramaKey() || JUMP_GLOBAL;
  }
  function jumpStoreKey(dk){
    return PL_JUMP_PREFIX + (dk || JUMP_GLOBAL);
  }
  /* ===== b67：跳转点改按「作品名 + 源名」分桶 =====
     旧实现按历史 key（movie:<id|name> / drama:<url> / title:<标题>）分桶，有两个硬伤：
       ① 本地缓存播放没有历史 key，落回 title:<标题+· 第N集>，同一部剧每集各存一份；
       ② 同一部片换源后跳转点全混在一起，A 源的时间点会错误地在 B 源触发。
     现在统一用「作品名 + 源名」当键：
       - 同名片 + 同源 = 同一组跳转点（在线、本地缓存通用）；
       - 本地缓存的源名直接沿用下载任务里记录的下载来源源名；
       - 没有源名的老数据归到「未标源」组，只在本片内共享。 */
  var PL_JUMP_V3 = 'pl_jump_v3:';
  var JUMP_SEP = '|';
  var JUMP_SRC_NONE = '';
  var curWorkName = '';          /* 当前播放的作品名（不带集号） */
  var curWorkSrc = '';           /* 当前播放的源名（下载来源 / 当前线路所属源） */

  /* 当前作品名 + 源名：优先播放入口显式写入的变量，回退用标题去掉「· 第N集」尾巴 */
  function jumpScopeOf(){
    var nm = String(curWorkName || '').trim();
    var sc = String(curWorkSrc || '').trim();
    if (!nm){
      var t = String(ptitleEl.textContent || '').trim();
      var cut = t.indexOf(' · ');
      if (cut > 0) t = t.slice(0, cut);
      nm = t;
    }
    return { n: nm, s: sc };
  }
  function jumpScopeKey(){
    var o = jumpScopeOf();
    if (!o.n && !o.s) return JUMP_GLOBAL;
    return o.n + JUMP_SEP + o.s;
  }
  function jumpScopeText(){
    var o = jumpScopeOf();
    if (!o.n) return '未识别作品';
    return o.s ? (o.n + ' · ' + o.s) : (o.n + ' · 未标源');
  }
  /* 当前影视源名：详情页选中的源（内置源取 name，自定义源取用户起的名字）。
     与下载入队时写进任务的 src 同源同算法，所以「在线看过 -> 缓存到本地再看」能共用跳转点。 */
  function curNetSrcName(){
    try {
      var s = findSource(detailSrcId) || curSource();
      if (s && s.name) return String(s.name);
    } catch (e) {}
    return '';
  }
  function jumpStoreKeyV3(sk){ return PL_JUMP_V3 + sk; }
  function normJumpName(s){ return String(s == null ? '' : s).replace(/\s+/g, ''); }
  /* 旧版（pl_jump_v2:*，按 histKey 分桶）迁移：同名即视为同一部片，
     搬进新键后删掉旧桶，避免「迁移前后各显示一份」。旧数据没有源名 -> 未标源组。 */
  function migrateLegacyJumps(name, sk){
    if (!name) return [];
    var target = jumpStoreKeyV3(sk);
    var cur = lsGet(target, null);
    if (cur && cur.length) return cur;
    var moved = [], kill = [];
    try {
      for (var i = 0; i < localStorage.length; i++){
        var k = localStorage.key(i);
        if (!k || k.indexOf(PL_JUMP_PREFIX) !== 0) continue;
        var dk = k.slice(PL_JUMP_PREFIX.length) || JUMP_GLOBAL;
        var l = lsGet(k, null);
        if (!l || !l.length) continue;
        if (normJumpName(jumpDramaTitle(dk)) !== normJumpName(name)) continue;
        for (var j = 0; j < l.length; j++){
          var it = l[j] || {};
          moved.push({ from: it.from, delta: it.delta, on: (it.on !== false), src: JUMP_SRC_NONE, legacy: 1 });
        }
        kill.push(k);
      }
    } catch (e) { return []; }
    if (moved.length) lsSet(target, moved);
    for (var q = 0; q < kill.length; q++){ try { localStorage.removeItem(kill[q]); } catch (e) {} }
    return moved;
  }
  /* 性能：每部剧各占一个 localStorage key，切换剧只解析该剧自己的小数组；
     播放路径（timeupdate -> checkAutoJump -> getJumps）命中内存缓存，不再做 JSON.parse */
  var jumpCacheKey = null;
  __store.def('jumpCacheKey', 'ui', jumpCacheKey, function(){ return jumpCacheKey; }, function(v){ jumpCacheKey = v; });
  var jumpCacheList = [];
  __store.def('jumpCacheList', 'ui', jumpCacheList, function(){ return jumpCacheList; }, function(v){ jumpCacheList = v; });
  var jumpStoreReady = false;

  /* 一次性迁移：旧「整库桶」{dramaKey:[...]} 与更早的全局数组 -> 拆成每剧一个 key */
  function ensureJumpStore(){
    if (jumpStoreReady) return;
    jumpStoreReady = true;
    try {
      if (localStorage.getItem(PL_JUMP_MIGRATED) === '1') return;
      var buckets = lsGet(PL_JUMP_BUCKETS_OLD, null);
      if (buckets && typeof buckets === 'object' &&
          Object.prototype.toString.call(buckets) !== '[object Array]'){
        for (var bk in buckets){
          if (Object.prototype.hasOwnProperty.call(buckets, bk) && buckets[bk] && buckets[bk].length){
            lsSet(jumpStoreKey(bk), buckets[bk]);
          }
        }
        localStorage.removeItem(PL_JUMP_BUCKETS_OLD);
      }
      var oldArr = lsGet(PL_JUMP_KEY_OLD, null);
      if (oldArr && Object.prototype.toString.call(oldArr) === '[object Array]' && oldArr.length){
        if (!lsGet(jumpStoreKey(JUMP_GLOBAL), null)) lsSet(jumpStoreKey(JUMP_GLOBAL), oldArr);
        localStorage.removeItem(PL_JUMP_KEY_OLD);
      }
      localStorage.setItem(PL_JUMP_MIGRATED, '1');
    } catch (e) {}
  }
  function loadJumpsFor(dk){
    ensureJumpStore();
    var l = lsGet(jumpStoreKey(dk), null);
    return (l && l.length) ? l : [];
  }
  /* b67：读「作品名+源名」作用域下的跳转点；新键为空时尝试搬迁旧版同名数据 */
  function loadJumpsScoped(sk, name){
    ensureJumpStore();
    var l = lsGet(jumpStoreKeyV3(sk), null);
    if (l && l.length) return l;
    return migrateLegacyJumps(name, sk);
  }

  /* 秒数输入：支持 90 / 1:30 / 1:02:03，允许前导负号表示后退 */
  function parseSec(str){
    if (str == null) return NaN;
    var t = String(str).trim();
    if (!t) return NaN;
    if (/^-?\d+(\.\d+)?$/.test(t)) return parseFloat(t);
    var m = t.match(/^(-)?(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
    if (!m) return NaN;
    var a = parseInt(m[2], 10);
    var b = parseInt(m[3], 10);
    var v = (m[4] == null) ? (a * 60 + b) : (a * 3600 + b * 60 + parseInt(m[4], 10));
    return m[1] ? -v : v;
  }
  function fmtSigned(sec){
    return (sec < 0 ? '-' : '+') + fmtTime(Math.abs(sec));
  }
  /* 读：命中内存缓存；只有换作品/换源（作用域 key 变化）时才读一次 localStorage */
  function getJumps(){
    var sk = jumpScopeKey();
    if (sk !== jumpCacheKey){
      __store.set('jumpCacheKey', sk);
      var o = jumpScopeOf();
      __store.set('jumpCacheList', (sk === JUMP_GLOBAL) ? [] : loadJumpsScoped(sk, o.n));
    }
    return jumpCacheList;
  }
  /* 写：同步更新内存缓存与当前「作品+源」自己的 key（只在用户增删/启停时调用） */
  function setJumps(l){
    var sk = jumpScopeKey();
    __store.set('jumpCacheKey', sk);
    /* 全局桶（还没识别出作品名）不落盘，也不留内存，避免读到无名数据 */
    if (sk === JUMP_GLOBAL){ __store.set('jumpCacheList', []); return; }
    __store.set('jumpCacheList', (l && l.length) ? l : []);
    var k = jumpStoreKeyV3(sk);
    if (jumpCacheList.length) lsSet(k, jumpCacheList);
    else { try { localStorage.removeItem(k); } catch (e) {} }
  }
  /* ===== 片头/片尾跳过：按剧保存 {h:片头秒, hon:开关, t:片尾秒, ton:开关}
     片头：本集从头起播时自动跳到片头结束点；续播已越过片头则不动（不把用户拉回）
     片尾：播放到「时长-t」时触发一次，开自动连播且有下一集则直接下一集，否则暂停 ===== */
  var PL_SKIP_PREFIX = 'pl_skip_v1:';
  var skipCfgKey = null;
  __store.def('skipCfgKey', 'ui', skipCfgKey, function(){ return skipCfgKey; }, function(v){ skipCfgKey = v; });
  var skipCfgCache = null;
  __store.def('skipCfgCache', 'ui', skipCfgCache, function(){ return skipCfgCache; }, function(v){ skipCfgCache = v; });
  var skipMigrated = {};       /* 已试过旧桶迁移的分桶，避免反复扫 localStorage */
  __store.def('skipMigrated', 'ui', skipMigrated, function(){ return skipMigrated; }, function(v){ skipMigrated = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var plSkipHeadEl = document.getElementById('plSkipHead');
  var plSkipTailEl = document.getElementById('plSkipTail');
  var plSkipHeadSwEl = document.getElementById('plSkipHeadSw');
  var plSkipTailSwEl = document.getElementById('plSkipTailSw');
  var headSkipDone = false;   /* 本次换源是否已处理过片头（防拖动/重播反复跳） */
  var tailSkipFired = false;  /* 本集是否已触发过片尾 */

  function normSkipCfg(o){
    o = o || {};
    var h = Number(o.h), t = Number(o.t);
    if (!isFinite(h) || h < 0) h = 0;
    if (!isFinite(t) || t < 0) t = 0;
    return { h: Math.round(h), t: Math.round(t), hon: (o.hon !== false), ton: (o.ton !== false) };
  }
  /* b77：跳过片头/片尾的分桶键 —— 与跳转点共用一套「作品名 + 源名」。
     旧实现用 curJumpBucketKey()：本地缓存播放时 curHistKey 是空的（本地不写历史），
     于是落回 title:<片名 · 第N集>，同一部片每集各存一份。表现就是：设好跳过片尾，
     连播到下一集后面板里片头/片尾全空、也不再跳了（其实是换了一个桶）。
     改按「作品名 + 源名」后，同一影片名（同源）的所有集共用同一份设置。 */
  function skipBucketKey(){ return jumpScopeKey(); }
  /* 旧桶迁移：新桶没有数据时，把同一作品名的旧桶（title:<片名 · 第N集> 及历史 key）
     合并成一份搬过来，并删掉旧桶，避免升级后设置凭空消失。 */
  function migrateLegacySkip(newKey){
    var o = jumpScopeOf();
    var nm = normJumpName(o.n);
    if (!nm) return null;
    var best = null, bestScore = -1, kill = [];
    function consider(k){
      if (kill.indexOf(k) < 0) kill.push(k);                  /* 空配置的旧桶也清掉，只留一个桶 */
      var c = normSkipCfg(lsGet(k, null));
      if (!(c.h > 0 || c.t > 0 || !c.hon || !c.ton)) return;   /* 空配置不参与比较 */
      var sc = c.h + c.t + (c.hon ? 0 : 1) + (c.ton ? 0 : 1);
      if (sc > bestScore){ bestScore = sc; best = c; }
    }
    try {
      var exact = PL_SKIP_PREFIX + curJumpBucketKey();          /* 当前集 / 历史 key 的旧桶 */
      if (exact !== PL_SKIP_PREFIX + newKey && lsGet(exact, null)) consider(exact);
      for (var i = 0; i < localStorage.length; i++){
        var k = localStorage.key(i);
        if (!k || k.indexOf(PL_SKIP_PREFIX + 'title:') !== 0) continue;
        if (k === PL_SKIP_PREFIX + newKey || kill.indexOf(k) >= 0) continue;
        var on = k.slice((PL_SKIP_PREFIX + 'title:').length);
        var cut = on.indexOf(' · ');
        if (cut > 0) on = on.slice(0, cut);
        if (normJumpName(on) !== nm) continue;
        consider(k);
      }
      if (best) lsSet(PL_SKIP_PREFIX + newKey, best);
      for (var j = 0; j < kill.length; j++){ try { localStorage.removeItem(kill[j]); } catch (e) {} }
      if (best) autoHint('已合并「' + o.n + '」各集的跳过片头/片尾设置');
    } catch (e) {}
    return best;
  }
  function getSkipCfg(){
    var dk = skipBucketKey();
    if (skipCfgKey !== dk){
      __store.set('skipCfgKey', dk);
      var raw = lsGet(PL_SKIP_PREFIX + dk, null);
      if (!raw && !skipMigrated[dk]){
        skipMigrated[dk] = true;
        raw = migrateLegacySkip(dk);
      }
      __store.set('skipCfgCache', normSkipCfg(raw));
    }
    return skipCfgCache || normSkipCfg(null);
  }
  function setSkipCfg(cfg){
    var dk = skipBucketKey();
    var c = normSkipCfg(cfg);
    __store.set('skipCfgKey', dk);
    __store.set('skipCfgCache', c);
    if (c.h > 0 || c.t > 0 || !c.hon || !c.ton) lsSet(PL_SKIP_PREFIX + dk, c);
    else { try { localStorage.removeItem(PL_SKIP_PREFIX + dk); } catch (e) {} }
  }
  function renderSkipCfg(){
    var c = getSkipCfg();
    if (plSkipHeadEl) plSkipHeadEl.value = c.h > 0 ? String(c.h) : '';
    if (plSkipTailEl) plSkipTailEl.value = c.t > 0 ? String(c.t) : '';
    if (plSkipHeadSwEl){
      plSkipHeadSwEl.classList.toggle('on', c.hon);
      plSkipHeadSwEl.textContent = c.hon ? '开' : '关';
    }
    if (plSkipTailSwEl){
      plSkipTailSwEl.classList.toggle('on', c.ton);
      plSkipTailSwEl.textContent = c.ton ? '开' : '关';
    }
  }
  /* 输入保存：支持 90 / 1:30 写法；填了秒数自动置为启用 */
  function saveSkipInput(kind){
    var el = (kind === 'h') ? plSkipHeadEl : plSkipTailEl;
    if (!el) return;
    var v = parseSec(el.value);
    var sec = (isFinite(v) && v > 0) ? Math.round(v) : 0;
    var c = getSkipCfg();
    if (kind === 'h'){ c.h = sec; if (sec > 0) c.hon = true; }
    else { c.t = sec; if (sec > 0) c.ton = true; }
    setSkipCfg(c);
    renderSkipCfg();
    headSkipDone = false; tailSkipFired = false;
    autoHint(kind === 'h'
      ? ('跳过开头：' + (c.hon && c.h > 0 ? fmtTime(c.h) : '未设置'))
      : ('跳过结尾：' + (c.ton && c.t > 0 ? fmtTime(c.t) : '未设置')));
  }
  function toggleSkipSw(kind){
    var c = getSkipCfg();
    if (kind === 'h') c.hon = !c.hon; else c.ton = !c.ton;
    setSkipCfg(c);
    renderSkipCfg();
    autoHint(kind === 'h'
      ? ('跳过开头已' + (c.hon ? '开启' : '关闭'))
      : ('跳过结尾已' + (c.ton ? '开启' : '关闭')));
    showUI();
  }
  /* 片头：只在「从头 / 片头范围内」起播时跳；续播明显越过片头则保持原位置 */
  function applySkipHead(){
    if (headSkipDone) return;
    headSkipDone = true;
    var c = getSkipCfg();
    if (!c.hon || !(c.h > 0)) return;
    var d = videoEl.duration;
    if (!(d > 0)){ headSkipDone = false; return; }   /* 时长未知，等下次 loadedmetadata */
    if (c.h >= d - 1) return;                        /* 片头比整集还长，跳过无意义 */
    var cur = (pendingSeek && pendingSeek.pos > 0) ? pendingSeek.pos : (videoEl.currentTime || 0);
    if (cur > c.h + 5) return;                       /* 续播已越过片头 */
    if (cur >= c.h - 0.5) return;                    /* 已在片头点之后 */
    __store.set('pendingSeek', { pos: c.h, tries: 0, ts: Date.now() });
    try { videoEl.currentTime = c.h; } catch (e) {}
    autoHint('已跳过片头（' + fmtTime(c.h) + '）');
  }
  /* 片尾：到「时长-t」触发一次；开自动连播且有下一集 → 下一集，否则暂停 */
  function checkTailSkip(){
    if (tailSkipFired) return;
    var c = getSkipCfg();
    if (!c.ton || !(c.t > 0)) return;
    var d = videoEl.duration;
    if (!(d > 0) || d < c.t + 1) return;
    if (videoEl.ended) return;
    var t = videoEl.currentTime || 0;
    if (d - t > c.t) return;
    tailSkipFired = true;
    /* b79：跳过片尾 = 这一集就算播完了 → 立刻打标并重置它的进度。
       不能只在「本线路已无下一集」时才打标：连播时中间每一集也都播完了，
       漏标会让它们留着片尾进度，下次点开又自动往后跳（看着像「往复连播」）。
       必须在 playNextEpisode() 之前打标，否则 dlCurId 已被下一集覆盖，标就打到别的集上。 */
    if (dlCurId) plMarkDone(dlCurId);
    /* b76：有没有下一集统一问 plNextInfo()（本地缓存 / 在线线路都能算对），
       别再在这里另算一遍，否则本地播放时连播永远不触发 */
    var _hasNext = !!plNextInfo();
    if (autoNext && _hasNext){ playNextEpisode(); return; }
    try { videoEl.pause(); } catch (e) {}
    autoHint(_hasNext ? ('已跳过片尾（结尾 ' + fmtTime(c.t) + '）')
      : (dlCurId ? '已跳过片尾，当前线路已播完' : '已跳过片尾，本集结束'));
    showUI();
  }
  if (plSkipHeadEl) plSkipHeadEl.addEventListener('change', function(){ saveSkipInput('h'); });
  if (plSkipTailEl) plSkipTailEl.addEventListener('change', function(){ saveSkipInput('t'); });
  if (plSkipHeadSwEl) plSkipHeadSwEl.addEventListener('click', function(){ toggleSkipSw('h'); });
  if (plSkipTailSwEl) plSkipTailSwEl.addEventListener('click', function(){ toggleSkipSw('t'); });
  /* 换源（换集 / 换线路 / 重新加载）时重置两个一次性标记 */
  videoEl.addEventListener('loadstart', function(){ headSkipDone = false; tailSkipFired = false; });

  function jumpItemText(it){
    var hasFrom = !(it.from == null || it.from === '');
    var fromTxt = hasFrom ? fmtHMS(it.from) : '当前进度';
    var toTxt = hasFrom ? fmtHMS(Math.max(0, it.from + it.delta)) : ('当前' + fmtSigned(it.delta));
    return { from: fromTxt, to: toTxt };
  }
  /* 目标秒数 clamp 到 [0, 时长-0.5]，走 pendingSeek 以便 HLS 等流生效 */
  function seekToTarget(target){
    var d = videoEl.duration;
    if (!(target > 0)) target = 0;
    if (isFinite(d) && d > 0 && target > d - 0.5) target = Math.max(0, d - 0.5);
    __store.set('pendingSeek', { pos: target, tries: 0, ts: Date.now() });
    try { videoEl.currentTime = target; } catch (e) {}
    autoJumpGuard = Date.now() + 900;
    syncBar();
  }
  function doJump(it){
    if (!it) return;
    var hasFrom = !(it.from == null || it.from === '');
    var base = hasFrom ? it.from : (videoEl.currentTime || 0);
    var target = base + it.delta;
    seekToTarget(target);
    autoHint('已跳转到 ' + fmtTime(Math.max(0, target)));
    showUI();
  }
  /* 到达起点自动跳转：命中窗口 [from, from+3]，同一项 5s 内不重复触发；
     跳转后 900ms 内不做检测，避免目标点又落在别的起点窗口里连环触发。 */
  var autoJumpFired = {};
  __store.def('autoJumpFired', 'ui', autoJumpFired, function(){ return autoJumpFired; }, function(v){ autoJumpFired = v; });
  var autoJumpGuard = 0;
  function checkAutoJump(){
    /* b67：按「作品名+源名」判定换片/换源，换源后重置触发记录 */
    var _jk = jumpScopeKey();
    if (_jk !== lastJumpKey){ lastJumpKey = _jk; __store.set('autoJumpFired', {}); }
    if (Date.now() < autoJumpGuard) return;
    if (pendingSeek) return;
    if (videoEl.paused || videoEl.ended) return;
    if (!(videoEl.duration > 0)) return;
    var list = getJumps();
    if (!list.length) return;
    var t = videoEl.currentTime || 0;
    var now = Date.now();
    for (var i = 0; i < list.length; i++){
      var it = list[i];
      if (it.on === false) continue;
      if (it.from == null || it.from === '') continue;
      var from = it.from;
      if (t < from || t > from + 3) continue;
      if (now - (autoJumpFired[i] || 0) < 5000) continue;
      autoJumpFired[i] = now;
      var target = from + it.delta;
      seekToTarget(target);
      autoHint('到达起点 ' + fmtHMS(from) + '，已跳转到 ' + fmtHMS(Math.max(0, target)));
      return;
    }
  }
  function renderJumps(){
    var sc = jumpScopeText();
    if (sc.length > 24) sc = sc.slice(0, 24) + '…';
    var scopeEl = document.getElementById('plJumpScope');
    if (scopeEl) scopeEl.textContent = ' · ' + sc;
    var list = getJumps();
    if (!list.length){
      setHtml(plJumpListEl, '<div class="jempty">本片还没有跳转项<br>跳转点按「作品名 + 源名」分开保存，同名片同源共享<br>填「起点 时:分:秒」与「跳转秒数」后点添加<br>播放到起点会自动跳转<br>起点留空 = 只能手动跳（以当前进度为基准）</div>', '15-player-b:778');
      return;
    }
    var h = '';
    for (var i = 0; i < list.length; i++){
      var it = list[i];
      var t = jumpItemText(it);
      var on = (it.on !== false);
      var modeTxt = (it.from == null || it.from === '') ? '手动' : (on ? '自动' : '已停用');
      h += '<div class="jitem">' +
           '<div class="jtext">' + esc(t.from) + ' → ' + esc(t.to) +
           '<small>' + esc(fmtSigned(it.delta)) + ' · ' + modeTxt + '</small></div>' +
           '<button class="jsw' + (on ? ' on' : '') + '" data-jt="' + i + '" title="启用/停用"></button>' +
           '<button class="jgo" data-ji="' + i + '" title="立即跳转">' + icon('play') + '</button>' +
           '<button class="jdel" data-jd="' + i + '">' + icon('close') + '</button>' +
           '</div>';
    }
    setHtml(plJumpListEl, h, '15-player-b:795');
    var sws = plJumpListEl.querySelectorAll('.jsw');
    for (var s = 0; s < sws.length; s++){
      sws[s].addEventListener('click', (function(idx){
        return function(){
          var l2 = getJumps();
          if (!l2[idx]) return;
          l2[idx].on = (l2[idx].on === false);
          setJumps(l2);
          __store.set('autoJumpFired', {});
          renderJumps();
        };
      })(s));
    }
    var gos = plJumpListEl.querySelectorAll('.jgo');
    for (var a = 0; a < gos.length; a++){
      gos[a].addEventListener('click', (function(idx){
        return function(){ doJump(getJumps()[idx]); };
      })(a));
    }
    var dels = plJumpListEl.querySelectorAll('.jdel');
    for (var b = 0; b < dels.length; b++){
      dels[b].addEventListener('click', (function(idx){
        return function(){
          var l2 = getJumps();
          l2.splice(idx, 1);
          setJumps(l2);
          __store.set('autoJumpFired', {});
          renderJumps();
        };
      })(b));
    }
  }
  /* ===== 可视视口(visualViewport)同步：解决「竖屏点输入框后跳转面板变形」=====
     软键盘弹出时可视区会变矮/被顶起，而 100%/百分比高度是按布局视口算的，面板就会被挤扁、
     甚至跟着 translate 位置跳动。这里把真实可视区高度/偏移写进 --vvh / --vvt，并给面板加
     .kbd（贴顶 + 高度锁到可视区），输入框永远在键盘上方，面板尺寸保持稳定。 */
  // 注意：不要再给 .player 锁高度（曾经用 --app-h 锁住，结果 adjustResize 下键盘弹出时
  // resize 事件早于 focusin，锁到的是「键盘弹起后的矮高度」，整块播放器 UI 反而被压变形）。
  // 现在 .player 固定 100% 布局高度，只有浮层跟随可视视口。
  /* b84：输入法把底栏（首页/分类/源管理/我的）顶起来
     软键盘弹起时两种表现都会挡住输入区：
       · adjustResize（布局视口变矮）—— 底栏被 flex 布局顶到键盘正上方浮着；
       · resizes-visual（只有可视区变矮）—— 内容被系统整体上推，底栏跟着上移。
     取 min(布局视口, 可视区) 作为「当前可用高度」，与「最近一次无键盘高度」求差得到键盘占位。
     b86：底栏不再做 translateY 位移，而是整条 display:none（见 .tabbar 的 kb-pre / kb-open 规则）
     —— 位移只是视觉移走，底栏在 flex 里仍占着那 60px，键盘压矮视口后就露成键盘上方一条黑条。
     基准只在高度变大（键盘收起 / 旋转后重新布局）时刷新，避免把键盘态当成基准。 */
  var kbBaseH = 0, kbShift = 0;
  __store.def('kbBaseH', 'ui', kbBaseH, function(){ return kbBaseH; }, function(v){ kbBaseH = v; });
  function kbReset(){ __store.set('kbBaseH', 0); }
  /* b85：键盘弹出「前」就把底栏藏掉（focusin 早于键盘动画，比等 visualViewport/resize 更早）。
     kb-pre 与 kb-open 的分工（两者都让 .tabbar 整条 display:none，布局真正塌陷）：
       kb-pre  输入框刚获得焦点、键盘可能正在弹 → 立刻藏掉，屏蔽掉被顶起的那一帧；
       kb-open 已确认键盘占位 → 兜底藏掉（覆盖 contenteditable 等无 focusin 的场景）。
     --kb-shift 仍会写入，仅用于记录占位高度/判断键盘是否已收起，不再参与位移。 */
  var kbHideTimer = 0, kbGuardTimer = 0, kbPollTimer = 0;
  __store.def('kbHideTimer', 'ui', kbHideTimer, function(){ return kbHideTimer; }, function(v){ kbHideTimer = v; });
  /* b85：键盘收起时 visualViewport 的 resize 事件在部分机型上会迟到 300~800ms，
     只靠事件会让底栏「慢一秒才出现」。这里在输入期间每 300ms 主动量一次可视区，
     一旦测到键盘已经没了就立刻复位底栏（最多量 12 次，键盘常驻时自动停）。 */
  function kbPollStart(){
    clearInterval(kbPollTimer);
    var n = 0;
    kbPollTimer = setInterval(function(){
      syncVvVars();
      /* b275：停止条件从「跑满 12 次就停」改成「焦点真的离开输入框才停」。
         旧逻辑 12×300ms = 3.6 秒后无条件自停，而用户在搜索框/订阅地址里
         停留超过 3.6 秒太常见了。一旦轮询停了，收起键盘就只剩 vv.resize
         这条慢路径。
         新逻辑：只要焦点还在文本输入框里就一直量。键盘收起（kbShift 归 0）
         且焦点也不在输入框时，才停 —— 这时确实没有继续量的必要。
         代价：每 300ms 读一次 innerHeight，开销可忽略；
         用户离开输入框后自动停，不会成为常驻定时器。 */
      var stillTyping = false;
      try {
        var ae = document.activeElement;
        stillTyping = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable));
      } catch (e) {}
      if (!kbShift && !stillTyping){ clearInterval(kbPollTimer); kbPollTimer = 0; }
      else if (++n > 200){ clearInterval(kbPollTimer); kbPollTimer = 0; }  /* 硬上限 ~60s，防意外常驻 */
    }, 300);
  }
  function kbPollStop(){
    clearInterval(kbPollTimer);
    kbPollTimer = 0;
  }
  /* 焦点离开输入框 → 键盘必然要收：立刻把底栏放回原位，不等可视区回弹。
     同时清掉 kb-open 与 --kb-shift，避免底栏继续被压(推)在屏幕下方。 */
  function kbForceReset(){
    clearTimeout(kbHideTimer);
    clearTimeout(kbGuardTimer);
    kbPollStop();
    kbShift = 0;
    kbReset();
    try {
      if (document.body && document.body.classList){
        document.body.classList.remove('kb-pre');
        document.body.classList.remove('kb-open');
      }
      document.documentElement.style.setProperty('--kb-shift', '0px');
    } catch (e) {}
  }
  function kbPreOn(){
    clearTimeout(kbHideTimer);
    clearTimeout(kbGuardTimer);
    kbPollStart();
    try { if (document.body && document.body.classList) document.body.classList.add('kb-pre'); } catch (e) {}
    /* 兜底：某些输入场景（外接键盘 / WebView 不弹键盘）不会产生占位高度，
       1.2s 后若仍没测到键盘，就把预藏撤掉，避免底栏一直不出现。 */
    kbGuardTimer = setTimeout(function(){
      if (kbShift > 0) return;
      var vv = window.visualViewport;
      var vh = (vv && vv.height) ? Math.round(vv.height) : (window.innerHeight || 0);
      var layoutH = window.innerHeight || vh;
      if (Math.min(vh, layoutH) >= kbBaseH - 8) kbPreOff(0);
    }, 1200);
  }
  function kbPreOff(delay){
    clearTimeout(kbHideTimer);
    clearTimeout(kbGuardTimer);
    kbHideTimer = setTimeout(function(){
      try { if (document.body && document.body.classList) document.body.classList.remove('kb-pre'); } catch (e) {}
    }, delay || 0);
  }
  function kbSync(vh, layoutH){
    /* b275：键盘占位改用「布局视口」判断，不再和 visualViewport 取 min()。
       原来 now = min(vh, layoutH)，键盘「收起」时会出事：
         window.innerHeight → 立即恢复（adjustResize 会同步缩小/复原布局视口）
         vv.height          → 部分 ROM 滞后 300~800ms
         min(滞后值, 已恢复值) = 滞后值  ← 取到了慢的那个
       于是 kb 仍是 300，底栏要等 vv.height 追上来才回来。
       用户按物理返回键/输入法收起符号收键盘时，焦点仍在输入框里、
       focusout 不触发，只剩这条 resize 路径，延迟就全暴露出来了。

       改成直接用 layoutH：adjustResize 的语义就是「键盘压缩布局视口」，
       这个量变化即到位。注意 --vvh/--vvt 仍必须用 vv.height（播放器浮层
       锁高度要用真实可视区，见 player.css 的 .pl-jump），两者用途不同，
       所以在函数入参处分开传，不共用同一个 now。 */
    /* b277：原生桥已能提供即时高度时，网页自测整体降级为兜底。
       原因：自测依赖 resize，而 resize 的派发滞后于原生（这正是本次要修的
       延迟）。若两条路径都写 DOM，滞后的那条会在原生已经写对之后把值改回旧值
       —— 表现为底栏「回来一下又消失」。所以原生可用时，自测只负责
       极端情况（原生桥未注册/回调异常）的保底，且不覆盖原生最后一次结果。 */
    if (kbNativeSeen) return;
    var now = layoutH || vh || 0;
    if (!now) return;
    if (now > kbBaseH) kbBaseH = now;          /* 视口变高 = 键盘已收起，刷新基准 */
    var kb = Math.round(kbBaseH - now);
    if (kb < 120) kb = 0;                      /* <120px 视为地址栏/工具栏抖动，不当键盘 */
    /* b85：焦点已经不在输入框上 = 键盘正在收或已收起。此时可视区可能还没回弹，
       若继续挂着 kb-open，底栏就被压在屏幕下迟迟不出现（表现为「关闭键盘后慢一秒」）。 */
    try {
      var ae = document.activeElement;
      var typing = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable));
      if (!typing) kb = 0;
    } catch (e) {}
    applyKb(kb);
  }
  /* b277：把「键盘高度」真正落到 DOM 的唯一出口。
     原生桥（RMPKeyboard）与网页自测（resize 兜底）都调这里，
     保证两条路径写出的状态完全一致，不会互相打架。 */
  function applyKb(kb){
    if (kb === kbShift) return;                /* 无变化不写样式，避免反复重排 */
    kbShift = kb;
    try {
      /* b368（性能）：--kb-shift 只有 body.tab-float 那三条 padding 规则在读
         （pages.css:1038 / 1050 / 1482）。平铺模式没有任何选择器读它，但往
         :root 写自定义属性会让整份样式失效 —— 而原生桥是跟着
         WindowInsetsAnimation 逐帧推高度的（window.__kbNative），
         键盘动画期间就是每帧一次全量样式重算。
         平铺模式不写；kb-open / kb-pre 仍然照旧（平铺也靠它隐藏底栏）。 */
      if (document.body && document.body.classList &&
          document.body.classList.contains('tab-float')){
        document.documentElement.style.setProperty('--kb-shift', kb + 'px');
      }
      if (document.body && document.body.classList) {
        document.body.classList.toggle('kb-open', kb > 0);
        /* b85：键盘确认收起（从有占位回到无占位）—— 预藏 kb-pre 必须一起撤，
           否则「焦点留在输入框里只按键盘上的收起箭头」时底栏会一直藏着不出来。 */
        if (kb === 0){
          document.body.classList.remove('kb-pre');
          /* b275：这里不再 kbPollStop()。
             原逻辑「键盘一收起就停轮询」有个漏洞：焦点仍留在输入框
             （按物理返回键/输入法收起符号就是这种情况）时，轮询停了、
             又不触发 focusout，本轮之后再次弹出键盘就没有任何主动测量，
             全压在 vv.resize 上。轮询的停止条件已交给 kbPollStart 内部
             （焦点离开输入框才停），这里不重复干预。 */
        }
      }
    } catch (e) {}
  }
  /* b277：原生键盘高度入口 —— 由 Java 侧 KeyboardBridge 调用。
     window.RMPKeyboard._onNative(cssPx)
     这是「即时」的来源：API 30+ 走 WindowInsetsAnimation 逐帧回调，
     键盘每移动一帧就推一次，不再等 WebView 派发 resize。
     低于阈值的高度原生侧已归 0（视为收起），这里直接采用。
     原生信号优先于网页自测：只要收到过推送，就把 web 自测降级为兜底。 */
  var kbNativeSeen = false;
  try {
    /* 不用 window.RMPKeyboard 承载回调：那是 addJavascriptInterface 生成的
       代理对象，往上面加自定义属性在部分内核上不可靠（属性可能被丢弃）。
       改用独立全局 __kbNative，原生侧 evaluateJavascript 直接调它。 */
    window.__kbNative = function(cssPx){
      var kb = Math.round(cssPx || 0);
      if (kb < 0) kb = 0;
      kbNativeSeen = true;
      /* 原生给的是物理换算后的 CSS px，与 --kb-shift 同单位，直接用。 */
      applyKb(kb);
    };
    /* 供 JS 主动查一次：DOM 重建 / 页面从后台回来时校正。
       原生侧同步返回，不会阻塞。 */
    window.__kbNativeSync = function(){
      try {
        /* 桥对象名必须是 'RMPKeyboard'（与 MainActivity 的 addJavascriptInterface 一致） */
        if (window.RMPKeyboard && typeof window.RMPKeyboard.currentHeight === 'function'){
          var h = window.RMPKeyboard.currentHeight() | 0;
          if (h >= 0){ kbNativeSeen = true; applyKb(h); }
        }
      } catch (e) {}
    };
  } catch (e) {}

  function syncVvVars(){
    var vv = window.visualViewport;
    var vh = (vv && vv.height) ? Math.round(vv.height) : (window.innerHeight || 0);
    var vt = (vv && typeof vv.offsetTop === 'number') ? Math.max(0, Math.round(vv.offsetTop)) : 0;
    var layoutH = window.innerHeight || vh;
    var kbdOpen = (layoutH - vh) > 100;   // 布局视口比可视区高出一截 = 软键盘占位
    /* b368（性能）：--vvh / --vvt 只有播放器那三个 .pl-jump 浮层在读（player.css）。
       键盘开合时 visualViewport 的 resize 是逐帧派发的，而往 :root 写自定义属性
       会让整份样式失效 —— 在「源管理搜索」这种不在播放器里的页面上，这两个变量
       没有任何选择器读它，等于每帧白掉一次全量样式重算。
       只在播放器打开时才写（openJump → bindVvSync → syncVvVars，值会立即补上）。 */
    var inPlayer = false;
    try { inPlayer = !!(playerEl && playerEl.classList && playerEl.classList.contains('show')); } catch (e) {}
    if (inPlayer){
      var root = document.documentElement;
      if (root && root.style && vh){
        root.style.setProperty('--vvh', vh + 'px');
        root.style.setProperty('--vvt', vt + 'px');
      }
    }
    kbSync(vh, layoutH);                  // b84：同步底栏随键盘下沉/复位
    if (!inPlayer) return;
    // 播放器内的三个浮层（进度跳转 / 投屏 / 跳转管理）共用 .pl-jump，统一挂 .kbd
    try {
      var panels = document.querySelectorAll('.pl-jump');
      for (var i = 0; i < panels.length; i++){
        var el = panels[i];
        var shown = !!(el.classList && el.classList.contains('show'));
        if (el.classList) el.classList.toggle('kbd', !!(kbdOpen && shown));
      }
    } catch (e) {}
  }
  function bindVvSync(){
    if (!bindVvSync.__done){
      bindVvSync.__done = true;
      var vv = window.visualViewport;
      if (vv && vv.addEventListener){
        vv.addEventListener('resize', syncVvVars);
        vv.addEventListener('scroll', syncVvVars);
      }
      window.addEventListener('resize', syncVvVars);
      window.addEventListener('orientationchange', function(){
        kbReset();                       /* 旋转后视口高度整体变化，基准必须重取 */
        setTimeout(syncVvVars, 120);
        setTimeout(syncVvVars, 360);
      });
      // 输入框获得/失去焦点时（键盘弹出的时机不一定伴随 resize 事件）主动同步几次。
      // 绑在 document 上：进度跳转 / 投屏 / 跳转管理三个浮层里的输入框都能覆盖到。
      // b85：先 kbPreOn() 把底栏瞬移出屏幕，再同步可视区 —— 顺序很重要，晚一步就会被「顶起」看清。
      /* 只认「会真正弹出软键盘」的输入：文本框 / 多行文本 / 可编辑区。
         checkbox、radio、按钮类 input 拿到焦点也不会弹键盘，
         若也走 kbPreOn()，底栏会被藏掉 1.2s（等兜底定时器）再弹回来 ——
         就是「点源列表的多选框，底栏闪一下」的根因。 */
      function kbIsTextInput(el){
        if (!el || !el.tagName) return false;
        if (el.isContentEditable) return true;
        if (el.tagName === 'TEXTAREA') return true;
        if (el.tagName !== 'INPUT') return false;
        var ty = (el.type || 'text').toLowerCase();
        return ty === 'text' || ty === 'search' || ty === 'url' ||
               ty === 'tel' || ty === 'email' || ty === 'password' || ty === 'number';
      }
      document.addEventListener('focusin', function(ev){
        if (!kbIsTextInput(ev && ev.target)) return;
        kbPreOn();
        syncVvVars(); setTimeout(syncVvVars, 120); setTimeout(syncVvVars, 320);
      });
      // 失焦（键盘收起）：立刻复位底栏。之前是「等可视区回弹再放回来」（200ms + 等 resize），
      // 真机上 vv.resize 常迟到 300~800ms，底栏就慢一秒才出现 —— 现在不等了。
      document.addEventListener('focusout', function(ev){
        var from = ev && ev.target;
        var to = ev && ev.relatedTarget;
        /* 原本就不是文本输入框（如复选框 / 开关）失焦 → 键盘从未弹出，不必复位任何东西。
           用 kbIsTextInput 统一判断，避免把「文本框 → 复选框」当成键盘收起。 */
        if (!kbIsTextInput(from)) return;
        /* 焦点只是换到另一个文本输入框（如播放器浮层里连续填两项）→ 键盘不收起，保持现状 */
        if (kbIsTextInput(to)) return;
        kbForceReset();
        setTimeout(syncVvVars, 60);      /* 让 --vvh / 浮层 .kbd 跟上，但不再影响底栏 */
        setTimeout(syncVvVars, 260);
      });
    }
    syncVvVars();
  }
  function openJump(){
    closeTopMenu();
    renderJumps();
    renderSkipCfg();
    plJumpPanelEl.classList.add('show');
    playerEl.classList.add('hideui');
    bindVvSync();
  }
  function closeJump(){
    // 面板一藏（display:none）WebView 不一定派发 focusout，这里主动收键盘再重同步可视区
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    plJumpPanelEl.classList.remove('show');
    plJumpPanelEl.classList.remove('kbd');
    syncVvVars();
    showUI();
  }
  plJumpCloseEl.addEventListener('click', closeJump);
  plJumpMaskEl.addEventListener('click', maskClick(closeJump));

  /* ============ 投屏（DLNA）：菜单入口 + 面板 + 设备轮询 ============ */
  var plCastPanelEl = document.getElementById('plCastPanel');
  var plCastMaskEl = document.getElementById('plCastMask');
  var plCastCloseEl = document.getElementById('plCastClose');
  var plCastListEl = document.getElementById('plCastList');
  var plCastScopeEl = document.getElementById('plCastScope');
  var plCastTipEl = document.getElementById('plCastTip');
  var plCastRefreshEl = document.getElementById('plCastRefresh');
  var castPollTimer = null;
  __store.def('castPollTimer', 'ui', castPollTimer, function(){ return castPollTimer; }, function(v){ castPollTimer = v; });
  var castPaused = false;
  var castVol = 50;

  function castAvailable(){
    return !!(window.AndroidCast && typeof window.AndroidCast.startDiscover === 'function');
  }
  function stopCastPoll(){
    if (castPollTimer){ clearTimeout(castPollTimer); __store.set('castPollTimer', null); }
  }
  function openCast(){
    closeTopMenu();
    plCastPanelEl.classList.add('show');
    playerEl.classList.add('hideui');
    bindVvSync();
    if (!castAvailable()){
      plCastScopeEl.textContent = '';
      setHtml(plCastListEl, '<div class="jempty">当前环境不支持投屏<br>（原生桥接未就绪）</div>', '16-cast-pip:27');
      return;
    }
    var ip = '';
    try { ip = window.AndroidCast.localIp() || ''; } catch (e) {}
    plCastScopeEl.textContent = ip ? ('本机 ' + ip) : '';
    plCastTipEl.textContent = ip ? '需电视与手机同一 WiFi' : '未连 WiFi，无法投屏';
    if (!ip){
      setHtml(plCastListEl, '<div class="jempty">未检测到局域网地址<br>请先连接 WiFi 后再投屏</div>', '16-cast-pip:35');
      return;
    }
    startCastDiscover();
  }
  function closeCast(){
    stopCastPoll();
    plCastPanelEl.classList.remove('show');
    showUI();
  }
  function startCastDiscover(){
    if (!castAvailable()) return;
    setHtml(plCastListEl, '<div class="jempty">正在搜索设备…<br>请确保电视已开机并接入同一 WiFi</div>', '16-cast-pip:47');
    try { window.AndroidCast.startDiscover(4000); } catch (e) {}
    stopCastPoll();
    pollCast();
  }
  function pollCast(){
    var list = [];
    var busy = false;
    try {
      list = JSON.parse(window.AndroidCast.devices() || '[]');
      busy = !!window.AndroidCast.isDiscovering();
    } catch (e) { list = []; busy = false; }
    renderCastList(list, busy);
    if (busy){
      castPollTimer = setTimeout(pollCast, 700);
    }
  }
  function renderCastList(list, busy){
    var casting = false;
    var name = '';
    try {
      casting = !!window.AndroidCast.isCasting();
      name = window.AndroidCast.currentDeviceName() || '';
    } catch (e) {}
    var h = '';
    if (casting){
      h += '<div class="jitem jcastnow"><div class="jtext">正在投屏：' + esc(name || '设备')
        + '<small>电视端播放中</small></div></div>'
        + '<div class="jitem"><div class="jtext">播放控制</div>'
        + '<button class="jgo" data-castctl="toggle">暂停/继续</button>'
        + '<button class="jdel" data-castctl="stop">停止</button></div>'
        + '<div class="jitem"><div class="jtext">音量<small>' + castVol + '</small></div>'
        + '<button class="jgo" data-castctl="voldown">音量-</button>'
        + '<button class="jgo" data-castctl="volup">音量+</button></div>';
    }
    if (list && list.length){
      for (var i = 0; i < list.length; i++){
        h += '<div class="jitem">'
          + '<div class="jtext">' + esc(list[i].name || '设备')
          + '<small>' + esc(list[i].host || '') + '</small></div>'
          + '<button class="jgo" data-castidx="' + list[i].index + '">投屏</button></div>';
      }
    } else if (busy){
      h += '<div class="jempty">正在搜索设备…</div>';
    } else if (!casting){
      h += '<div class="jempty">未发现可投屏设备<br>请确认电视已开机、支持 DLNA<br>并与手机处于同一 WiFi</div>';
    }
    setHtml(plCastListEl, h, '16-cast-pip:94');
    bindCastEvents();
  }
  function bindCastEvents(){
    var gos = plCastListEl.querySelectorAll('[data-castidx]');
    for (var i = 0; i < gos.length; i++){
      (function(b){
        b.addEventListener('click', function(){
          castTo(parseInt(b.getAttribute('data-castidx'), 10));
        });
      })(gos[i]);
    }
    var ctl = plCastListEl.querySelectorAll('[data-castctl]');
    for (var j = 0; j < ctl.length; j++){
      (function(b){
        b.addEventListener('click', function(){
          var a = b.getAttribute('data-castctl');
          try {
            if (a === 'toggle'){
              if (castPaused){ window.AndroidCast.resume(); castPaused = false; }
              else { window.AndroidCast.pause(); castPaused = true; }
            } else if (a === 'stop'){
              window.AndroidCast.stop();
              castPaused = false;
            } else if (a === 'volup'){
              castVol = Math.min(100, castVol + 10);
              window.AndroidCast.setVolume(castVol);
            } else if (a === 'voldown'){
              castVol = Math.max(0, castVol - 10);
              window.AndroidCast.setVolume(castVol);
            }
          } catch (e) {}
          pollCast();
        });
      })(ctl[j]);
    }
  }
  /* 取当前正在播放的地址：直接投电视「正在播的这条地址」，
     原生侧会把本机代理地址换成局域网地址，直链原样透传。 */
  function currentCastSource(){
    var url = videoEl.currentSrc || videoEl.src || '';
    if (!url) url = curPeakUrl || '';
    return url || '';
  }
  function castTo(idx){
    var url = currentCastSource();
    if (!url){
      autoHint('当前没有可投屏的播放地址');
      return;
    }
    var ok = false;
    try {
      ok = window.AndroidCast.cast(url, ptitleEl.textContent || '', idx);
    } catch (e) { ok = false; }
    if (ok){
      castPaused = false;
      /* 投屏后暂停本机播放，避免电视与手机同时出声 */
      try { videoEl.pause(); } catch (e) {}
      autoHint('已投屏，电视将开始播放');
      pollCast();
    } else {
      autoHint('投屏失败，请重试或换一台设备');
    }
  }
  plCastCloseEl.addEventListener('click', closeCast);
  plCastMaskEl.addEventListener('click', maskClick(closeCast));
  plCastRefreshEl.addEventListener('click', function(){ startCastDiscover(); });

  /* ============ 小窗口播放（系统画中画） ============ */
  function doPip(){
    closeTopMenu();
    if (!(window.AndroidFullscreen && typeof window.AndroidFullscreen.enterPipRatio === 'function')){
      autoHint('当前环境不支持小窗播放');
      return;
    }
    var supported = false;
    try { supported = !!window.AndroidFullscreen.isPipSupported(); } catch (e) {}
    if (!supported){
      autoHint('系统版本过低，不支持小窗播放（需 Android 8.0+）');
      return;
    }
    var w = videoEl.videoWidth || 16;
    var h = videoEl.videoHeight || 9;
    var ok = false;
    try { ok = window.AndroidFullscreen.enterPipRatio(w, h); } catch (e) { ok = false; }
    if (!ok) autoHint('进入小窗失败');
  }
  /* 供原生 onPictureInPictureModeChanged 回调用 */
  window.__onPipChanged = function(inPip){
    try {
      /* pip 标记必须独立于 hideui：hideui 会被用户点按触发的 showUI 清掉，
         而时间/电量悬浮框是「常显」层，只有 pip 状态才压得住它 */
      if (playerEl) playerEl.classList.toggle('pip', !!inPip);
      if (inPip){
        closeDrawer();
        closeJump();
        closeCast();
        if (typeof plSpeedMenuEl !== 'undefined' && plSpeedMenuEl) plSpeedMenuEl.classList.remove('show');
        playerEl.classList.add('hideui');
      } else {
        showUI();
      }
    } catch (e) {}
  };
  plJumpAddEl.addEventListener('click', function(){
    var hs = String(plJumpFromHEl.value || '').trim();
    var ms = String(plJumpFromMEl.value || '').trim();
    var ss = String(plJumpFromSEl.value || '').trim();
    var delta = parseSec(plJumpDeltaEl.value);
    if (!isFinite(delta) || delta === 0){
      autoHint('请填写有效的跳转秒数（如 90 或 -15）');
      return;
    }
    var from = null;
    if (hs !== '' || ms !== '' || ss !== ''){
      var hv = (hs === '') ? 0 : parseInt(hs, 10);
      var mv = (ms === '') ? 0 : parseInt(ms, 10);
      var sv = (ss === '') ? 0 : parseInt(ss, 10);
      if (!isFinite(hv) || !isFinite(mv) || !isFinite(sv) ||
          hv < 0 || mv < 0 || mv > 59 || sv < 0 || sv > 59){
        autoHint('起点请填：时(≥0) / 分(0-59) / 秒(0-59)');
        return;
      }
      from = hv * 3600 + mv * 60 + sv;
    }
    var list = getJumps();
    if (list.length >= PL_JUMP_MAX){
      autoHint('当前剧跳转点已达上限（' + PL_JUMP_MAX + ' 条），请先删除一些');
      return;
    }
    /* b67：条目里也记一份源名，管理页按「名称 -> 源」二级展示时用它归类 */
    list.push({ from: from, delta: delta, on: true, src: String(curWorkSrc || '') });
    setJumps(list);
    plJumpFromHEl.value = '';
    plJumpFromMEl.value = '';
    plJumpFromSEl.value = '';
    plJumpDeltaEl.value = '';
    __store.set('autoJumpFired', {});
    renderJumps();
    autoHint(from == null ? '已添加（手动跳转项）' : ('已添加：播放到 ' + fmtHMS(from) + ' 自动跳转'));
  });

  /* ===== 设置 -> 跳转管理：按剧查看 / 单条删除 / 整剧清空 ===== */
  var plJumpAdminEl = document.getElementById('plJumpAdmin');
  var plJumpAdminMaskEl = document.getElementById('plJumpAdminMask');
  var plJumpAdminCloseEl = document.getElementById('plJumpAdminClose');
  var plJumpAdminListEl = document.getElementById('plJumpAdminList');
  var plJumpAdminScopeEl = document.getElementById('plJumpAdminScope');
  var jumpAdminOpen = {};
  __store.def('jumpAdminOpen', 'ui', jumpAdminOpen, function(){ return jumpAdminOpen; }, function(v){ jumpAdminOpen = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */

  function fmtAdminSec(v){
    if (v == null || v === '') return '当前进度';
    var n = Number(v);
    if (!isFinite(n)) return '当前进度';
    return fmtHMS(n);
  }
  function jumpDramaTitle(dk){
    if (dk === JUMP_GLOBAL) return '未识别剧目（全局）';
    var hl = getHistory();
    for (var i = 0; i < hl.length; i++){
      if (hl[i] && hl[i].key === dk) return hl[i].title || dk;
    }
    if (dk.indexOf('movie:') === 0) return dk.slice(6) || dk;
    if (dk.indexOf('title:') === 0) return dk.slice(6);
    if (dk.indexOf('drama:') === 0) return '短剧（未命名）';
    return dk;
  }
  /* b67：枚举所有跳转桶，按「作品名 -> 源名」两级归类。
     新键 pl_jump_v3:<名称>|<源名>；尚未迁移的旧桶（pl_jump_v2:<histKey>）落在「未标源」组。 */
  function splitJumpScope(dk){
    var i = dk.indexOf(JUMP_SEP);
    if (i < 0) return { n: dk, s: JUMP_SRC_NONE };
    return { n: dk.slice(0, i), s: dk.slice(i + 1) };
  }
  function listJumpNames(){
    ensureJumpStore();
    var buckets = [];
    try {
      for (var i = 0; i < localStorage.length; i++){
        var k = localStorage.key(i);
        if (!k) continue;
        if (k.indexOf(PL_JUMP_V3) === 0){
          var dk = k.slice(PL_JUMP_V3.length) || JUMP_GLOBAL;
          var l = lsGet(k, null);
          if (!l || !l.length) continue;
          var pv = splitJumpScope(dk);
          buckets.push({ key: k, name: (pv.n === JUMP_GLOBAL ? '' : pv.n), src: pv.s, items: l });
        } else if (k.indexOf(PL_JUMP_PREFIX) === 0){
          /* 旧版桶：名称从历史记录反查，源名未知（显示为未标源） */
          var dk2 = k.slice(PL_JUMP_PREFIX.length) || JUMP_GLOBAL;
          var l2 = lsGet(k, null);
          if (!l2 || !l2.length) continue;
          buckets.push({ key: k, name: (dk2 === JUMP_GLOBAL ? '' : jumpDramaTitle(dk2)),
                         src: JUMP_SRC_NONE, items: l2, legacy: 1 });
        }
      }
    } catch (e) {}
    var order = [], idx = {};
    for (var b = 0; b < buckets.length; b++){
      var bu = buckets[b];
      var nk = bu.name || '';
      var e = idx[nk];
      if (!e){ e = idx[nk] = { name: nk, count: 0, groups: [] }; order.push(e); }
      e.groups.push(bu);
      e.count += bu.items.length;
    }
    order.sort(function(x, y){ return y.count - x.count; });
    for (var g = 0; g < order.length; g++){
      order[g].groups.sort(function(x, y){ return y.items.length - x.items.length; });
    }
    return order;
  }
  function jumpDramaCount(){
    try { return listJumpNames().length; } catch (e) { return 0; }
  }
  /* b332：把设置页那一行的「N 部」同步过来。
     设置页是一次性渲染的（renderMineSetting），跳转管理浮层只是盖在它上面，
     清空/删除后不会重绘那一行 —— 以前关掉浮层回去，数字还是清的。
     所有改动路径（整剧清空 / 清空该源 / 删单条）都会走 renderJumpAdmin，
     所以在它里面统一刷一次即可覆盖全部路径。 */
  function refreshJumpCountLabel(){
    var el = document.getElementById('setJumpCount');
    if (el) el.textContent = jumpDramaCount() + ' 部';
  }
  function invalidateJumpCache(sk){
    __store.set('autoJumpFired', {});
    if (jumpCacheKey === sk){
      var o = jumpScopeOf();
      __store.set('jumpCacheList', (sk === JUMP_GLOBAL) ? [] : loadJumpsScoped(sk, o.n));
    }
  }
  /* 写回一个桶：fullKey 是完整 localStorage key（v3 新键或待迁移的旧键） */
  function writeJumpBucket(fullKey, arr){
    if (arr && arr.length) lsSet(fullKey, arr);
    else { try { localStorage.removeItem(fullKey); } catch (e) {} }
    var sk = (fullKey.indexOf(PL_JUMP_V3) === 0) ? fullKey.slice(PL_JUMP_V3.length)
           : (fullKey.indexOf(PL_JUMP_PREFIX) === 0) ? fullKey.slice(PL_JUMP_PREFIX.length)
           : JUMP_GLOBAL;
    invalidateJumpCache(sk);
  }
  function clearJumpGroup(bu){
    if (!bu) return 0;
    var n = (bu.items || []).length;
    writeJumpBucket(bu.key, []);
    return n;
  }
  function renderJumpAdmin(){
    refreshJumpCountLabel();
    var names = listJumpNames();
    var total = 0, srcCnt = 0;
    for (var t = 0; t < names.length; t++){ total += names[t].count; srcCnt += names[t].groups.length; }
    if (plJumpAdminScopeEl) plJumpAdminScopeEl.textContent =
      ' · ' + names.length + ' 部 / ' + srcCnt + ' 源 / ' + total + ' 条';
    if (!names.length){
      setHtml(plJumpAdminListEl, '<div class="jempty">还没有任何跳转点<br>在播放页打开「进度跳转」添加后<br>这里会按「名称 -> 源名」两级列出<br>可逐条删除、清空某个源、或整片清空</div>', '16-cast-pip:339');
      return;
    }
    var h = '';
    for (var i = 0; i < names.length; i++){
      var d = names[i];
      var open = !!jumpAdminOpen[d.name];
      h += '<div class="jdrama' + (open ? ' open' : '') + '">' +
           '<div class="jdh">' +
             '<div class="jdt">' + esc(d.name || '未命名作品') +
               '<small>' + d.count + ' 条 · ' + d.groups.length + ' 源</small></div>' +
             '<button class="jexp" data-jx="' + i + '">' + (open ? '收起' : '展开') + '</button>' +
             '<button class="jclr" data-jc="' + i + '">清空</button>' +
           '</div>' +
           '<div class="jsub">';
      for (var g = 0; g < d.groups.length; g++){
        var bu = d.groups[g];
        h += '<div class="jsrc">' +
               '<b>' + esc(bu.src || '未标源') + '</b><small>' + bu.items.length + ' 条</small>' +
               '<button class="jclr2" data-jsc="' + i + ':' + g + '">清空该源</button>' +
             '</div>';
        for (var j = 0; j < bu.items.length; j++){
          var it = bu.items[j] || {};
          var on = (it.on !== false);
          var dv = Number(it.delta);
          if (!isFinite(dv)) dv = 0;
          var to = (it.from == null || it.from === '') ? '当前进度' : fmtAdminSec(Number(it.from) + dv);
          h += '<div class="jitem">' +
               '<div class="jtext">' + esc(fmtAdminSec(it.from)) + ' -> ' + esc(to) +
               '<small>' + (dv > 0 ? '+' : '') + dv + 's' + (on ? '' : ' · 已停用') + '</small></div>' +
               '<button class="jdel" data-jdel="' + i + ':' + g + ':' + j + '">' + icon('close') + '</button>' +
               '</div>';
        }
      }
      h += '</div></div>';
    }
    setHtml(plJumpAdminListEl, h, '16-cast-pip:375');
  }
  function openJumpAdmin(){
    renderJumpAdmin();
    plJumpAdminEl.classList.add('show');
    bindVvSync();
  }
  function closeJumpAdmin(){
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    plJumpAdminEl.classList.remove('show');
    plJumpAdminEl.classList.remove('kbd');
    syncVvVars();
  }
  plJumpAdminCloseEl.addEventListener('click', closeJumpAdmin);
  plJumpAdminMaskEl.addEventListener('click', maskClick(closeJumpAdmin));
  plJumpAdminListEl.addEventListener('click', function(ev){
    var b = ev.target;
    while (b && b !== plJumpAdminListEl &&
           !(b.getAttribute && (b.getAttribute('data-jx') != null ||
                                b.getAttribute('data-jc') != null ||
                                b.getAttribute('data-jsc') != null ||
                                b.getAttribute('data-jdel') != null))) b = b.parentNode;
    if (!b || b === plJumpAdminListEl) return;
    var names = listJumpNames();
    var jx = b.getAttribute('data-jx');
    var jc = b.getAttribute('data-jc');
    var js = b.getAttribute('data-jsc');
    var jd = b.getAttribute('data-jdel');
    if (jx != null){
      var d1 = names[+jx];
      if (!d1) return;
      jumpAdminOpen[d1.name] = !jumpAdminOpen[d1.name];
      renderJumpAdmin();
      return;
    }
    if (jc != null){
      var d2 = names[+jc];
      if (!d2) return;
      var cnt = 0;
      for (var q = 0; q < d2.groups.length; q++) cnt += clearJumpGroup(d2.groups[q]);
      setStatus('已清空《' + (d2.name || '未命名作品') + '》的 ' + cnt + ' 条跳转');
      renderJumpAdmin();
      return;
    }
    if (js != null){
      var ps = String(js).split(':');
      var dn = names[+ps[0]];
      if (!dn) return;
      var bg = dn.groups[+ps[1]];
      if (!bg) return;
      var n2 = clearJumpGroup(bg);
      setStatus('已清空「' + (bg.src || '未标源') + '」的 ' + n2 + ' 条跳转');
      renderJumpAdmin();
      return;
    }
    if (jd != null){
      var ps2 = String(jd).split(':');
      var d3 = names[+ps2[0]];
      if (!d3) return;
      var b3 = d3.groups[+ps2[1]];
      if (!b3) return;
      var idx = +ps2[2];
      var arr = (b3.items || []).slice();
      if (!(idx >= 0) || idx >= arr.length) return;
      arr.splice(idx, 1);
      writeJumpBucket(b3.key, arr);
      setStatus('已删除 1 条跳转点');
      renderJumpAdmin();
      return;
    }
  });

  plMuteEl.addEventListener('click', function(){
    videoEl.muted = !videoEl.muted;
    plMuteEl.textContent = videoEl.muted ? '🔇' : '🔊';
    showUI();
  });

  function isFullscreen(){
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  function toggleFullscreen(){
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.toggle === 'function'){
      try { window.AndroidFullscreen.toggle(); return; } catch (e) {}
    }
    var root = playerEl;
    if (!isFullscreen()){
      if (root.requestFullscreen) root.requestFullscreen();
      else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
      else if (videoEl.webkitEnterFullscreen) videoEl.webkitEnterFullscreen();
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
    }
    showUI();
  }

  plFullEl.addEventListener('click', toggleFullscreen);
  ['fullscreenchange','webkitfullscreenchange'].forEach(function(ev){
    document.addEventListener(ev, function(){
      /* 进入 / 退出全屏两态图标（内联 SVG，避免机型缺字形） */
      setHtml(plFullEl, isFullscreen() ? iconSvg('exit') : iconSvg('full'), '16-cast-pip:477');
      showUI();
    });
  });

  /* ============ 防误触锁 ============ */
  function setLocked(v){
    isLocked = !!v;
    playerEl.classList.toggle('locked', isLocked);
    plLockEl.textContent = isLocked ? '🔒' : '🔓';
    closeDrawer();
    plSpeedMenuEl.classList.remove('show');
    /* 锁按钮与其它控件共用同一套显隐节奏：先显示，再随 uiTimer 自动淡出；
       锁定期间点屏幕可再次唤出（见 videoEl click 处理）。 */
    showUI();
  }

  plLockEl.addEventListener('click', function(){
    setLocked(!isLocked);
  });

  /* ============ 倍速选择 ============ */
  /* b321：倍速文案格式化。
     菜单里新增了 0.75x（并要求去掉 3.0x、改为降序），
     但原来一律用 toFixed(1)：0.75 会被四舍五入成 "0.8"，
    按钮文案就和实际倍速对不上（用户会以为选了 0.8 倍速）。
     这里整数/一位小数保持「1.0x / 1.5x」的既有写法，两位小数的原样输出。 */
  function fmtRate(r){
    var v = Math.round((Number(r) || 0) * 100) / 100;
    if (Math.round(v * 10) === v * 10) return v.toFixed(1);   /* 1 → "1.0"、1.5 → "1.5" */
    return String(v);                                        /* 0.75 → "0.75" */
  }

  /* b323：改倍速后把音视频重新对齐。
     现象（用户反馈）：倍速调高后音画不同步，调回 1.0x 也不会自己恢复。
     原因在 WebView 的媒体管线，不在这个 App 的逻辑里：
       Android WebView 的 <video> 播 HLS 走的是平台 MediaPlayer（MediaPlayerRenderer），
       playbackRate 最终变成 MediaPlayer 的 PlaybackParams。部分机型/流上改了速率之后
       音频轨与视频轨的时间戳就错开了，而「再改回 1x」只是把速度改回去，
       并不会让两侧重新对表 —— 所以漂移会一直留着。
     对策：倍速一变就做一次极小的前跳 seek。seek 会让解码器从同一个时间戳重新起播，
     相当于强制两条轨对表。20ms 的位移听不出来，但足以触发一次真正的 seek。
     注意两点：
       1) 不能原地 seek（currentTime = currentTime）—— 部分实现对同一位置直接忽略，
          那样就起不到 flush 解码器的作用；
       2) 只在「正在播放且已有数据」时做。暂停态/未起播时 seek 没有意义，
          还会让首帧加载多绕一圈。 */
  function resyncAvAfterRate(){
    try {
      if (!videoEl || videoEl.paused) return;
      if (videoEl.readyState < 2) return;
      var t = videoEl.currentTime || 0;
      if (!isFinite(t) || t <= 0) return;
      var d = videoEl.duration;
      /* 直播的 duration 是 Infinity，走 else 分支 */
      var np = (isFinite(d) && d > 0) ? Math.min(t + 0.02, d - 0.05) : (t + 0.02);
      if (np <= t) return;
      videoEl.currentTime = np;
    } catch (e) {}
  }

  function setRate(r){
    var nr = Number(r) || 1;
    var changed = (nr !== curRate);
    curRate = nr;
    try { videoEl.playbackRate = curRate; } catch (e) {}
    plSpeedBtnEl.textContent = fmtRate(curRate) + 'x';
    var bs = plSpeedMenuEl.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++){
      var v = Number(bs[i].getAttribute('data-rate'));
      bs[i].classList.toggle('active', v === curRate);
    }
    /* 只有「真的变了」才重新对齐：初始化时调用 setRate(1) 不该动播放位置 */
    if (changed) resyncAvAfterRate();
  }

  plSpeedBtnEl.addEventListener('click', function(e){
    plSpeedMenuEl.classList.toggle('show');
    /* b101：这次点击本身也在 document 上，标记一下让下面的「点外面关闭」放行，
       否则同一事件里刚打开就被立刻关掉（表现为「点按钮没反应」）。 */
    speedClickAt = Date.now();
    if (e && e.stopPropagation) e.stopPropagation();
    showUI();
  });

  /* ===== 倍速菜单：点框外关闭（b101）=====
     以前只能再点一次倍速按钮才能关，用户在别的区域点一下，
     菜单一直浮在画面上挡住进度条。这里在 document 捕获阶段判断：
     点在菜单内 -> 交给菜单自己的按钮处理；点在倍速按钮上 -> 由上面那个
     handler 做 toggle；其余任何位置 -> 关闭。
     用捕获阶段是为了在视频区域的其它手势（单击显隐 UI、拖动）之前就先收菜单。 */
  var speedClickAt = 0;
  document.addEventListener('pointerdown', function(e){
    if (!plSpeedMenuEl || !plSpeedMenuEl.classList.contains('show')) return;
    /* 同一帧内的按钮点击不算「外面」 */
    if (Date.now() - speedClickAt < 350) return;
    var t = e.target;
    if (t && (plSpeedMenuEl.contains(t) || (plSpeedBtnEl && plSpeedBtnEl.contains(t)))) return;
    plSpeedMenuEl.classList.remove('show');
  }, true);

  var rateBtns = plSpeedMenuEl.querySelectorAll('button');
  for (var ri = 0; ri < rateBtns.length; ri++){
    rateBtns[ri].addEventListener('click', (function(b){
      return function(){
        setRate(b.getAttribute('data-rate'));
        plSpeedMenuEl.classList.remove('show');
        showUI();
      };
    })(rateBtns[ri]));
  }

  setRate(1);

  plRangeEl.addEventListener('input', function(){
    seeking = true;
    var pct = Number(plRangeEl.value) / 1000;
    plFillEl.style.width = (pct * 100) + '%';
    plDotEl.style.left = (pct * 100) + '%';
    if (isFinite(videoEl.duration) && videoEl.duration > 0){
      plCurEl.textContent = fmtTime(pct * videoEl.duration);
    }
  });
  plRangeEl.addEventListener('change', function(){
    var pct = Number(plRangeEl.value) / 1000;
    if (isFinite(videoEl.duration) && videoEl.duration > 0){
      videoEl.currentTime = pct * videoEl.duration;
    }
    seeking = false;
    syncBar();
  });

  /* ============ 右上角选集抽屉 ============ */

  function openDrawer(){
    /* 直播：抽屉改为「分组 → 频道」两级选择，见 openLiveDrawer */
    if (isLiveMode){ openLiveDrawer(); return; }
    /* 本地缓存播放：没有远端线路可选，抽屉改为「本片已缓存剧集」 */
    if (dlCurId){ openLocalDrawer(); return; }
    /* b224：外部打开的视频（MT「用其它应用打开」）—— 这些文件构成一个隐式播放列表，
       「选集」列的就是它们。必须放在 movieDetail 判断之前：
       外部视频没有 movieDetail，走原逻辑会直接 return，点选集毫无反应。 */
    var ext = (typeof window.__rmpExtList === 'function') ? window.__rmpExtList() : null;
    if (ext && ext.length){
      closeTopMenu();
      renderExtDrawer(ext);
      plDrawerEl.classList.add('show');
      playerEl.classList.add('hideui');
      return;
    }
    if (!movieDetail || !movieDetail.sources || !movieDetail.sources.length) return;
    closeTopMenu();
    renderDrawer();
    plDrawerEl.classList.add('show');
    playerEl.classList.add('hideui');
  }

  function closeDrawer(){
    plDrawerEl.classList.remove('show');
  }

  function renderDrawer(){
    var srcs = (movieDetail && movieDetail.sources) || [];
    if (!srcs.length) return;
    if (curSourceIdx < 0 || curSourceIdx >= srcs.length) curSourceIdx = 0;

    plDrawerTitleEl.textContent = (movieDetail.name || '选集');

    var lh = '';
    for (var i = 0; i < srcs.length; i++){
      var tn = (srcs[i].type === 'quark') ? '网盘' : '直链';
      /* b76：线路行带上集数，方便一眼看出哪条线更全；切线路时下方网格随即刷新 */
      lh += '<button class="' + (i === curSourceIdx ? 'active' : '') + '" data-si="' + i + '">' +
            esc(srcs[i].line || ('线路' + (i + 1))) + ' · ' + tn +
            ' · ' + ((srcs[i].episodes || []).length) + ' 集<\/button>';
    }
    setHtml(plDrawerLinesEl, lh, '17-player-c:118');

    var lbs = plDrawerLinesEl.querySelectorAll('button');
    for (var k = 0; k < lbs.length; k++){
      lbs[k].addEventListener('click', (function(idx){
        return function(){
          /* b76：切线路只换「看哪条线的选集」，不再把 curEpisodeIdx 清成 -1 ——
             清了之后连播/跳过片尾都判定成「没有下一集」，而且返回上一次的集位置也没了。
             索引越界时 renderDrawer 内部会自己收敛。 */
          curSourceIdx = idx;
          renderDrawer();
        };
      })(k));
    }

    var eps = (srcs[curSourceIdx] && srcs[curSourceIdx].episodes) || [];
    var gh = '';
    for (var j = 0; j < eps.length; j++){
      gh += '<button class="epbtn' + (j === curEpisodeIdx ? ' active' : '') + '" data-ei="' + j + '">' +
            esc(epLabelShort(eps[j].label, j)) + '<\/button>';
    }
    plDrawerGridEl.classList.remove('lvdl');   /* 退回点播选集列宽 */
    setHtml(plDrawerGridEl, gh, '17-player-c:140');

    var gbs = plDrawerGridEl.querySelectorAll('button');
    for (var m = 0; m < gbs.length; m++){
      gbs[m].addEventListener('click', (function(idx){
        return function(){
          closeDrawer();
          playEpisodeAt(curSourceIdx, idx);
        };
      })(m));
    }
  }

  /* ============ 直播选台抽屉 ============
     复用选集抽屉的同一套 DOM：上行 dlines = 分组，下行 dgrid = 该组频道。
     与点播选集的区别是「集数」可能是几万条，所以下行必须分页渲染。

     分页策略：每组先渲染 LIVE_DRAWER_PAGE 条，滚动到底再追加一页。
     一次性塞 1 万条 <button> 会让 WebView 卡死几秒，
     而且每次切分组都要重建全部节点，实测中低端机直接 ANR。 */
  var LIVE_DRAWER_PAGE = 40;   /* 列表每行 44px，一屏约 6-7 条；40 条足够铺满 5 屏，
                                  再多用户也翻不到，白占 DOM */
  var liveDrawerGrp = '';      /* 当前查看的分组名 */
  var liveDrawerShown = 0;     /* 当前分组已渲染条数 */
  var liveDrawerChs = [];      /* 当前分组的频道数组（已排序，来自 liveChannelGroups） */
  __store.def('liveDrawerChs', 'live', liveDrawerChs, function(){ return liveDrawerChs; }, function(v){ liveDrawerChs = v; });

  function openLiveDrawer(){
    var sub = liveFindSub(liveCurSub);
    if (!sub){
      /* 从「直链」卡片起的播，不属于任何订阅，只能退化成「无源可选」 */
      toastMsg('该频道不属于直播订阅，没有其它源可选');
      return;
    }
    var grps = liveChannelGroups(sub);
    if (!grps.length){ toastMsg('这个订阅还没有频道数据'); return; }

    /* b255：每次打开都按「当前播放频道」重新定位分组。
       原实现只在 liveDrawerGrp 为空时才定位，一旦用户手动点过某个分组标签，
       这个变量就一直非空，此后换频道 / 换订阅都不会重新定位 ——
       抽屉总是停在上次手点的那个分组上，看着像「列表不对应」。
       定位成本：遍历当前订阅的频道表找 URL，是内存数组比较，
       开抽屉这种低频操作完全可接受。 */
    var freshGrp = '';
    var cur = String(window.__livePlayingUrl || '');
    for (var i = 0; i < grps.length && !freshGrp; i++){
      for (var j = 0; j < grps[i].chs.length; j++){
        if (grps[i].chs[j].url === cur){ freshGrp = grps[i].name; break; }
      }
    }
    /* 找不到（比如刚切到不属于这里的分组再换台）就落到第一个分组 */
    liveDrawerGrp = freshGrp || (grps[0] ? grps[0].name : '');
    /* 分页游标同样要复位，否则新分组会沿用上次的已渲染条数 */
    liveDrawerShown = 0;
    /* b255：留一条诊断记录。选台列表「不对应」这类问题只能在真机上复现，
       把三个关键量（当前播放 URL / 归属订阅 / 落到哪个分组）记下来，
       下次再出现直接看错误日志，不用反复猜。 */
    try {
      if (typeof elogAdd === 'function'){
        elogAdd('info', '选台定位',
          'playingUrl=' + String(window.__livePlayingUrl || '') +
          '\nliveCurSub=' + String(liveCurSub || '') +
          '\nsubName=' + liveSubDisplayName(sub) +
          '\nfreshGrp=' + String(freshGrp || '(未命中)') +
          '\nliveDrawerGrp=' + String(liveDrawerGrp) +
          '\ngroups=' + grps.length);
      }
    } catch (e) {}
    closeTopMenu();
    renderLiveDrawer();
    plDrawerEl.classList.add('show');
    playerEl.classList.add('hideui');
  }

  function renderLiveDrawer(){
    var sub = liveFindSub(liveCurSub);
    if (!sub) return;
    var grps = liveChannelGroups(sub);
    plDrawerTitleEl.textContent = '选台 · ' + liveSubDisplayName(sub);

    /* ---- 上行：分组。分组数量本身有限（几十个），一次全渲染 ---- */
    var curGrp = null;
    for (var i = 0; i < grps.length; i++){
      if (grps[i].name === liveDrawerGrp){ curGrp = grps[i]; break; }
    }
    if (!curGrp && grps.length){ curGrp = grps[0]; liveDrawerGrp = curGrp.name; }

    var lh = '';
    for (var k = 0; k < grps.length; k++){
      lh += '<button class="' + (grps[k].name === liveDrawerGrp ? 'active' : '') +
            '" data-lgrp="' + esc(grps[k].name) + '">' +
            esc(grps[k].name) + ' · ' + grps[k].chs.length + ' 个<' + '/button>';
    }
    setHtml(plDrawerLinesEl, lh, '17-player-c:213');
    var lbs = plDrawerLinesEl.querySelectorAll('button');
    for (var m = 0; m < lbs.length; m++){
      lbs[m].addEventListener('click', (function(el){
        return function(){
          liveDrawerGrp = el.getAttribute('data-lgrp');
          /* 换分组要把分页游标一并复位，否则新分组会沿用上一组的已渲染条数，
             出现「点进去就显示 240 条」或者明明有内容却空白。 */
          liveDrawerShown = 0;
          renderLiveDrawer();
        };
      })(lbs[m]));
    }

    /* ---- 下行：当前分组的频道，分页渲染 ----
       这里用「列表」而不是网格。原因是频道名的长度差异远大于剧集：
       「CCTV-1」37px 与「Lanzhou Culture & Television」175px 差 5 倍，
       网格必须二选一 —— 格子窄就一个个截成「Lanzhou C…」（4 列时只有 43px 文字宽），
       格子宽就一屏排不下几条。列表每行有 ~255px，上面两个名字都能完整显示，
       还能顺手把分组/清晰度分列，信息量比网格大且不需要任何滚动动画。 */
    __store.set('liveDrawerChs', curGrp ? curGrp.chs : []);
    if (!liveDrawerShown) liveDrawerShown = LIVE_DRAWER_PAGE;
    var n = Math.min(liveDrawerShown, liveDrawerChs.length);
    var curUrl = String(window.__livePlayingUrl || '');
    var gh = '';
    for (var q = 0; q < n; q++){
      var ch = liveDrawerChs[q];
      var ck = liveChkOf(sub.id, ch.url);
      var dot = !ck ? '' : (ck.ok ? ' ok' : ' bad');
      /* 把名字尾部的「(720p)」「[Geo-blocked]」「（云顶之弈）」「【备用】」
         剥出来单独成标签：它们占十来个字符，混在标题里正是名字被截断的主因。

         b256：括号必须同时认半角与全角。
         原来只写了 [\(\[] … [\)\]]，全角「（）」「【】」不匹配 ——
         真实源里这两套混着用（「新光 [三角洲行动]」能拆，
         「夏洛克（云顶之弈）」不能），同一份列表里一半有标签一半没有，
         看起来像功能坏了。全角括号在中文源里反而更常见。
         注意全角与半角不能混搭配对（「(云顶之弈】」这种畸形数据也会匹配到，
         但那种数据本身罕见，且拆出来的标签仍可读，不做额外校验）。 */
      var nm = String(ch.name || '');
      var tag = '';
      var mt = nm.match(/\s*[\(\[（【]([^\)\]）】]{1,18})[\)\]）】]\s*$/);
      if (mt){ tag = mt[1]; nm = nm.slice(0, mt.index).trim() || nm; }
      gh += '<button class="lvdl-row' + (ch.url === curUrl ? ' active' : '') +
            '" data-lch="' + esc(ch.url) + '" data-lchname="' + esc(ch.name || '') + '">' +
            '<span class="lv-dot' + dot + '"></span>' +
            '<span class="lvdl-name">' + esc(nm || '未命名') + '</span>' +
            (tag ? '<span class="lvdl-tag">' + esc(tag) + '</span>' : '') +
            '<span class="lvdl-go">' + icon('play') + '</span>' +
           '<' + '/button>';
    }
    if (n < liveDrawerChs.length){
      gh += '<button class="lvdl-more" data-lchmore="1">显示更多（还有 ' +
            (liveDrawerChs.length - n) + ' 个）<' + '/button>';
    }
    /* 列表模式：把网格布局关掉。点播的两个渲染函数进来时会把它移掉，
       三个抽屉共用同一个容器，必须显式切换。 */
    plDrawerGridEl.classList.add('lvdl');
    setHtml(plDrawerGridEl, gh || '<div class="dlp-hint">这个分组没有频道</div>', '17-player-c:263');

    var gbs = plDrawerGridEl.querySelectorAll('button');
    for (var r = 0; r < gbs.length; r++){
      gbs[r].addEventListener('click', (function(el){
        return function(){
          if (el.getAttribute('data-lchmore')){
            /* 追加一页：不清空已渲染的，避免滚动位置跳动 */
            liveDrawerShown += LIVE_DRAWER_PAGE;
            renderLiveDrawer();
            return;
          }
          var u = el.getAttribute('data-lch');
          var nm = el.getAttribute('data-lchname');
          closeDrawer();
          /* 抽屉列的就是 liveCurSub 这个订阅的频道，直接传下去 */
          livePlayChannel(u, nm, liveCurSub);
        };
      })(gbs[r]));
    }
  }

  /* 本地播放的选集抽屉（b76）：按「播放线路」分类后再列剧集。
     以前这里把本片所有已缓存集平铺成一行 —— 同一集在不同线路各缓存一份时
     （「同集多源」）根本分不清哪一颗是哪条线，也没地方切线路。现在与本地
     详情页共用 dlDetLines()/dlDetLineName() 的分组口径，上行选线路、下行列该线路的集。 */
  var plLocalLine = '';   /* 当前查看的线路 key（src\u0001line），失效时回落 */
  /**
   * 外部视频的选集抽屉（b224）。
   *
   * <p>这些视频来自 MT/文件管理器「用其它应用打开」，已被复制进应用目录，
   * 命名 {@code <序号>_<原名>}。它们天然构成一个播放列表 ——
   * 用户连续打开几个视频后，可以在菜单里直接跳回前面那个，不必再去文件管理器点一遍。
   *
   * <p>没有「线路」概念（本地文件没有多线路），所以清空 dlines、只用 dgrid 列条目。
   */
  function renderExtDrawer(list){
    var curSeq = (typeof window.__rmpExtCurSeq === 'function') ? window.__rmpExtCurSeq() : 0;
    plDrawerTitleEl.textContent = '本地视频（' + list.length + '）';
    /* 本地没有线路可选，清空上半区避免残留上一个片源的线路按钮 */
    setHtml(plDrawerLinesEl, '', '17-player-c:ext-lines');

    var gh = '';
    for (var i = 0; i < list.length; i++){
      var it = list[i] || {};
      var on = (it.seq === curSeq) ? ' active' : '';
      /* 显示「序号_文件名」，超长由 CSS 省略，避免撑破网格 */
      /* 用单列行（lvdl-row）而非网格按钮：文件名较长，64px 的网格放不下，
         单列能完整显示「序号_文件名」 */
      gh += '<button class="lvdl-row epbtn' + on + '" data-xseq="' + (it.seq || 0) + '">' +
            '<span class="xname">' + esc(it.display || (it.seq + '_' + (it.name || ''))) + '<\/span>' +
            '<\/button>';
    }
    /* 单列布局：文件名长，网格会挤成一堆省略号 */
    plDrawerGridEl.classList.add('lvdl');
    setHtml(plDrawerGridEl, gh, '17-player-c:ext-grid');

    var gbs = plDrawerGridEl.querySelectorAll('button');
    for (var m = 0; m < gbs.length; m++){
      gbs[m].addEventListener('click', (function(btn){
        return function(){
          var seq = parseInt(btn.getAttribute('data-xseq'), 10) || 0;
          closeDrawer();
          if (seq && typeof window.__rmpPlayExtSeq === 'function') window.__rmpPlayExtSeq(seq);
        };
      })(gbs[m]));
    }
  }

  function renderLocalDrawer(){
    var cur = dlFind(dlCurId) || {};
    var nm = String(cur.title || '本地缓存');
    var list = ((dlGroups().map[nm]) || []).slice();
    plDrawerTitleEl.textContent = nm;

    var lines = dlDetLines(list);
    /* 同名线路可能来自不同源，命中重名时用「源名 · 线路名」区分（同 dlDetLineName 口径） */
    var dup = false;
    for (var a = 0; a < lines.length && !dup; a++){
      for (var b = a + 1; b < lines.length; b++){
        if (lines[a].line && lines[a].line === lines[b].line){ dup = true; break; }
      }
    }
    var curKey = String(cur.src || '') + '\u0001' + String(cur.line || '');
    var hit = false;
    for (var i2 = 0; i2 < lines.length; i2++){ if (lines[i2].key === plLocalLine) hit = true; }
    if (!hit) plLocalLine = curKey;

    var lh = '';
    for (var i = 0; i < lines.length; i++){
      lh += '<button class="' + (lines[i].key === plLocalLine ? 'active' : '') + '" data-lli="' + i + '">' +
            esc(dlDetLineName(lines[i], dup)) + ' · ' + lines[i].items.length + ' 集<\/button>';
    }
    setHtml(plDrawerLinesEl, lh, '17-player-c:313');
    var lbs = plDrawerLinesEl.querySelectorAll('button');
    for (var k = 0; k < lbs.length; k++){
      lbs[k].addEventListener('click', (function(idx){
        return function(){ plLocalLine = lines[idx].key; renderLocalDrawer(); };
      })(k));
    }

    var group = null;
    for (var g = 0; g < lines.length; g++){ if (lines[g].key === plLocalLine){ group = lines[g]; break; } }
    if (!group && lines.length) group = lines[0];
    var items = group ? group.items : [];
    var gh = '';
    for (var j = 0; j < items.length; j++){
      gh += '<button class="epbtn' + (items[j].id === dlCurId ? ' active' : '') + '" data-dlid="' + esc(items[j].id) + '">' +
            esc(items[j].ep || ('第 ' + (j + 1) + ' 集')) + '<\/button>';
    }
    plDrawerGridEl.classList.remove('lvdl');   /* 退回点播选集列宽 */
    setHtml(plDrawerGridEl, gh || '<div class="dlp-hint">该影片只有这一集</div>', '17-player-c:331');
    var gbs = plDrawerGridEl.querySelectorAll('button');
    for (var m = 0; m < gbs.length; m++){
      gbs[m].addEventListener('click', (function(idx){
        return function(){
          closeDrawer();
          dlPlayTask(items[idx]);
        };
      })(m));
    }
  }

  function openLocalDrawer(){
    closeTopMenu();
    renderLocalDrawer();
    plDrawerEl.classList.add('show');
    playerEl.classList.add('hideui');
  }

  function playEpisodeAt(si, ei){
    var srcs = (movieDetail && movieDetail.sources) || [];
    var s = srcs[si];
    if (!s) return;
    var eps = s.episodes || [];
    var ep = eps[ei];
    if (!ep) return;
    curSourceIdx = si;
    curEpisodeIdx = ei;
    playEpisode(ep);
    if (plDrawerEl.classList.contains('show')) renderDrawer();
  }

  plEpEl.addEventListener('click', function(e){
    if (e && e.stopPropagation) e.stopPropagation();
    toggleTopMenu();
  });
  if (plTopMenuEl){
    plTopMenuEl.addEventListener('click', function(e){
      if (e && e.stopPropagation) e.stopPropagation();
      var t = e.target;
      var act = (t && t.getAttribute) ? t.getAttribute('data-act') : null;
      if (!act) return;
      if (act === 'scale'){
        /* 画面尺寸是二级面板：不关右上菜单会两层重叠，
           这里关菜单、开面板，互斥更清楚。 */
        closeTopMenu();
        openScalePanel();
        return;
      }
      closeTopMenu();
      if (act === 'ep') openDrawer();
      else if (act === 'jump') openJump();
      else if (act === 'cast') openCast();
      else if (act === 'pip') doPip();
      else if (act === 'auto') toggleAutoNext();
    });
  }
  /* 选集抽屉（含播放页的线路/剧集列表）点遮罩即收 —— 传 true 越过全局闸门，见 00-head 的 maskClick */
  plMaskEl.addEventListener('click', maskClick(closeDrawer, true));
  plDrawerCloseEl.addEventListener('click', closeDrawer);

  function closePlayer(){
    /* 作废所有在途的异步解析回调：用户退出后回调里不得再 src=… / play()
       （否则会出现「剧集还没加载出来就退出，过一会儿后台自己开始播」）。 */
    playSeq++;
    closeDrawer();
    /* b67：退出播放器时把所有「播放器内浮层」一并复位 —— 右上菜单、倍速面板、
       进度跳转、投屏面板、锁屏状态。否则下次进播放器时这些面板会带着上次的
       展开状态直接弹出来（锁屏尤其明显：画面还没出来就是锁定态）。 */
    closeTopMenu();
    if (typeof closeScalePanel === 'function') closeScalePanel();
    if (plSpeedMenuEl) plSpeedMenuEl.classList.remove('show');
    plJumpPanelEl.classList.remove('show');
    plJumpPanelEl.classList.remove('kbd');
    try { stopCastPoll(); } catch (e) {}
    plCastPanelEl.classList.remove('show');
    /* 输入法也收一下：跳转面板里的输入框可能还挂着焦点 */
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    /* 退出播放器务必同步退出全屏，否则 Activity 会一直锁在横屏 */
    if (isLocked) setLocked(false);
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.exit === 'function'){
      try { window.AndroidFullscreen.exit(); } catch (e) {}
    }
    if (isFullscreen()){
      try {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch (e) {}
    }
    clearStallWatch();
    stallCount = 0;
    if (uiTimer){ clearTimeout(uiTimer); __store.set('uiTimer', null); }
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.setKeepScreenOn === 'function'){
      try { window.AndroidFullscreen.setKeepScreenOn(false); } catch (e) {}
    }
    /* 退出播放器前把当前进度强制落盘，保证下次可续播 */
    saveProgress(true);
    /* b79：兜底再把「已播完」的集进度统一删一遍。正常路径下 plMarkDone 已经即时删过，
       这里防的是「标记后又被写回」的边界（放在 saveProgress 之后，避免刚写回的进度留着）。 */
    plFlushDoneProg();
    /* 退出播放器必须一并退出直播模式：is-live 类和菜单项的 display
       是留在 DOM 上的，不清就会带到下一次播放。
       表现是「先看了直播，之后点播任何影片都没有倍速、菜单只剩三项」。
       早先漏了这一句，靠 isLiveMode 标志位兜不住 —— 标志位和 DOM 会脱钩。 */
    exitLiveMode();
    playerEl.classList.remove('show');
    playerEl.classList.remove('hideui');
    loadingEl.classList.remove('show');
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.load();
    resetBar();
    plEpEl.classList.remove('show');
    /* 退出播放器即结束「本地播放」态：否则下次在线播放点「选集」会被误判成本地，
       抽屉里只会出现上次那部片的已缓存集 */
    dlCurId = '';
    /* b67：清掉跳转作用域，避免下次进播放器前（如提前打开跳转面板）读到上一部片 */
    curWorkName = '';
    curWorkSrc = '';
    /* b99：从本地详情页点进播放器、看完退出时重绘一次详情页 ——「上次看到第N集」
       是渲染时算出来的，不重绘就一直停在点播前的旧值（尤其刚把某集播完时很明显）。
       重绘前存一下滚动位置，否则退出播放器后列表跳回顶部，用户还得重新找位置。 */
    if (mineNav === 'dldetail'){
      var det1 = mineBodyEl ? mineBodyEl.querySelector('.detail') : null;
      if (det1) dlDetScroll = det1.scrollTop;
      try { renderDlLocalDetail(); } catch (e) {}
    }
  }

  /* ============ 返回键分流：横屏播放先转竖屏 ============
     用户诉求：横屏/全屏播放时按返回只切回竖屏继续播放，再按一次才退出播放器。
     判定「横屏播放」三选一：DOM 全屏 / 原生全屏桥接 / 视口宽>高（用户手动旋转设备）。 */
  function isLandscapePlayback(){
    if (!playerEl.classList.contains('show')) return false;
    if (isFullscreen()) return true;
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.isFullscreen === 'function'){
      try { if (window.AndroidFullscreen.isFullscreen()) return true; } catch (e) {}
    }
    return window.innerWidth > window.innerHeight;
  }

  /* 只退出全屏并锁回竖屏，不关闭播放器。
     原生侧保持 PORTRAIT 直到真正退出播放器，避免用户横持手机时又立刻转回横屏。 */
  function exitToPortrait(){
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.portrait === 'function'){
      try { window.AndroidFullscreen.portrait(); } catch (e) {}
    }
    if (isFullscreen()){
      try {
        if (document.exitFullscreen) document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch (e) {}
    }
    setHtml(plFullEl, iconSvg('full'), '17-player-c:483');
    showUI();
  }

  /* 统一返回入口：优先级 锁 > 抽屉 > 播放器（横屏→转竖屏，否则关闭）> 详情页。
     返回 true 表示已消费，false 表示交回上层。 */
  function handleBack(){
    /* 更新下载进行中：屏蔽返回键（b229）。
       为什么放在最前：下载是「复制/回传进度 → 校验 → 拉起安装器」的多步流程，
       中途被系统返回打断会让 Activity 退到后台甚至销毁，下载状态与界面脱节。
       用户必须点浮层的 ✕ 或等它结束才能退出。
       判断依据是浮层处于 show 且未被用户手动收起（dismissed）。 */
    if (typeof updBarBlockingBack === 'function' && updBarBlockingBack()) return true;
    /* 播放器上锁：屏蔽一切返回入口，避免锁定时误触退出全屏/关闭播放器。
       锁按钮本身仍可见（setLocked 会 showUI），点它解锁后即恢复正常分流。 */
    if (isLocked) return true;
    /* 完整简介浮窗：最高优先，只关闭浮窗，不再连带退出详情页 */
    if (document.getElementById('blurbMask')){ closeBlurbModal(); return true; }
    /* 通用弹窗（用户协议 / 关于） */
    if (dlgIsOpen()){ closeDlg(); return true; }
    /* 跳转管理浮层：除了播放器内，也能从「我的 → 设置 → 跳转管理」独立打开，
       此时播放器并未显示，返回键若不先关它就会直接退回上一页，浮层仍留在屏幕上。
       这里与面板里的「✕」走同一个出口 closeJumpAdmin()。 */
    var jadmin = document.getElementById('plJumpAdmin');
    if (jadmin && jadmin.classList.contains('show')){ closeJumpAdmin(); return true; }
    if (playerEl.classList.contains('show')){
      /* b76：播放器内的浮层以前完全没纳入返回键分流 —— 右上菜单 / 倍速 / 投屏 /
         进度跳转 / 选集抽屉打开着按返回，会直接退出播放器（进度要重来一遍）。
         改成逐层关闭，每一层都走它自己的关闭出口；关掉一层就消费掉这次返回。
         顺序 = 视觉层级自上而下：抽屉最上，其次右上菜单、倍速、投屏、跳转。 */
      if (plDrawerEl && plDrawerEl.classList.contains('show')){ closeDrawer(); return true; }
      if (plScalePanelEl && plScalePanelEl.classList.contains('show')){ closeScalePanel(); return true; }
      if (plTopMenuEl && plTopMenuEl.classList.contains('show')){ closeTopMenu(); return true; }
      if (plSpeedMenuEl && plSpeedMenuEl.classList.contains('show')){
        plSpeedMenuEl.classList.remove('show');
        return true;
      }
      if (plCastPanelEl && plCastPanelEl.classList.contains('show')){ closeCast(); return true; }
      if (plJumpPanelEl && plJumpPanelEl.classList.contains('show')){ closeJump(); return true; }
      if (isLandscapePlayback()){ exitToPortrait(); return true; }
      closePlayer();
      return true;
    }
    /* 源管理页：浮层菜单打开时，返回键先收起菜单 */
    if (curTab === 'src' && (smHeadMenu || smMenuId || smDelPending)){
      smHeadMenu = false; __store.set('smMenuId', null); __store.set('smDelPending', null);
      renderSrcMgr();
      return true;
    }
    /* 分类页：源切换下拉列表打开时，返回键先收起下拉（b362）。
       与上面源管理页那几行同一个道理 —— 浮层开着时返回键不该一路退回首页；
       catSrcMenuClose 是幂等的，只在真的开着时才重绘宿主。 */
    if (curTab === 'cat' && catSrcMenuOn){ catSrcMenuClose(); return true; }
    /* 源管理页：表单/导入导出 → 源列表 */
    if (curTab === 'src' && smMode !== 'list'){
      /* b210：编辑表单有未保存修改时，先弹确认并消费掉这次返回键。
         确认框本身也是 dlgIsOpen 的一种，用户再按返回会先关掉它，逻辑自洽。 */
      if (confirmLeaveForm(function(){
            smMode = 'list'; __store.set('smEditing', null); __store.set('smDelPending', null);
            __store.set('smExportIds', null); renderSrcMgr();
          })) return true;
      formSnap = null;
      smMode = 'list'; __store.set('smEditing', null); __store.set('smDelPending', null); __store.set('smExportIds', null); renderSrcMgr();
      return true;
    }
    /* 直链页：频道列表 → 订阅列表。
       没有这一段时，在频道列表按物理返回键会直接 goTab('home')，
       用户想回订阅列表得手动点「‹ 返回订阅」，多绕一层。 */
    if (curTab === 'live' && liveView === 'ch'){
      liveView = 'subs';
      __store.set('liveCurSub', null);
      liveSearchKw = '';
      renderLivePage();
      return true;
    }
    /* 我的页：二级视图 → 我的首页 */
    if (curTab === 'mine' && mineNav !== 'home'){ mineBack(); return true; }
    /* 其它标签：先回首页（首页内的详情页再按一次才退回列表） */
    if (curTab !== 'home'){ goTab('home'); return true; }
    /* 影视详情页：实体返回键 / 返回按钮 / popstate 统一回退到列表，
       与详情页内「‹ 返回」按钮（backToMovieList）保持同一出口。 */
    /* 详情页：回影视列表（Peak 源已移除，不再有 Peak 列表这个分支） */
    if (mainEl.querySelector('.detail')){
      backToMovieList();
      return true;
    }
    /* b101：已经在首页且没有可回退的层级 —— 连按两次返回键退出 App。
       以前这里直接 return false，原生侧 onKeyDown 又完全消费掉按键，
       结果首页按返回键毫无反应，用户只能靠切后台再划掉进程。
       这里必须自己实现「双击退出」：首次提示、2 秒内再按才真正退出。 */
    if (peakHomeBackExit()) return true;
    return false;
  }

  /* ===== 首页连按两次返回退出（b101）=====
     只在「首页最外层」生效，此时再返回没有别的去处了，才提示退出。
     时间窗 2s 与 Android 平台惯例一致；超时后重新计数，避免误触后过很久
     再来一次就随手退出了。 */
  var homeExitAt = 0;
  function peakHomeBackExit(){
    var br = window.AndroidApp || null;
    var now = Date.now();
    if (now - homeExitAt < 2000){
      homeExitAt = 0;
      /* 直接退出 App：exitApp 会 finishAffinity 并清理进程（MainActivity 已有实现） */
      try {
        if (br && typeof br.exitApp === 'function'){
          br.exitApp();
          return true;
        }
      } catch (e) {}
      return true;
    }
    homeExitAt = now;
    showExitToast();
    return true;
  }

  /* 提示「再按一次返回键退出」：优先原生 Toast（不受页面布局/滚动遮挡），
     没有桥接时退回到页面内的浮动提示条。 */
  function showExitToast(){
    var msg = '再按一次返回键退出';
    try {
      if (window.AndroidApp && typeof window.AndroidApp.toast === 'function'){
        window.AndroidApp.toast(msg);
        return;
      }
    } catch (e) {}
    /* 网页兜底：复用底部状态条样式，但在首页以外也能显示 */
    var el = document.getElementById('exitToast');
    if (!el){
      el = document.createElement('div');
      el.id = 'exitToast';
      el.className = 'exit-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    if (el.__tm) clearTimeout(el.__tm);
    el.__tm = setTimeout(function(){ el.classList.remove('show'); }, 1500);
  }

  document.getElementById('back').addEventListener('click', handleBack);

  var searching = false;
  function doSearch(){
    var kw = kwEl.value.trim();
    if (!kw){ setStatus('请输入搜索关键词', true); return; }
    if (searching) return;
    /* 节流：同一关键词 500ms 内重复触发忽略（按钮连点 / 回车重复） */
    if (!reqGate('search', 500, kw)) return;
    /* 输入框内容保留：搜索后不清空，便于直接改词再搜。
       b50：同时收起软键盘（失焦），避免键盘遮挡搜索结果列表。 */
    if (kwEl.blur) kwEl.blur();
    /* b187：只有真正发起搜索才记历史（不是每次输入都记）。
       放在 doMovieSearch 之前：即使搜索失败，用户也确实搜过这个词，
       下次还想点回来 —— 记了更有用。 */
    try { addSearchHist(kw); hideSearchHist(); } catch (e) {}
    doMovieSearch(kw);
  }

  btnEl.addEventListener('click', doSearch);
  kwEl.addEventListener('keydown', function(e){
    if (e.key === 'Enter' || e.keyCode === 13){ doSearch(); }
  });

  /* ============ 影视 搜索 / 详情 / 播放 ============ */

  /* ===== 影视片库（未搜索时的默认内容） =====
     四个分类共用 renderMovieGrid；libCache 按 cat:page 缓存整页响应，
     切回同一分类直接复用，避免重复打站触发风控。 */
  /* 片库缓存键（b84）：命名空间由调用方显式传入，不再在键函数里去读 curTab 全局态。
       ns = ''      首页片库（切源时由 setActiveSource 整体清空 libCache / libState）
       ns = <srcId> 分类页片库（按源隔离，A 源的分类数据不会被 B 源命中）
     旧实现 libKey(cat) 是在「调用时」按 curTab 现算前缀的，而在途回调要等 fetch 回来
     才拼键，此时用户已切 tab / 换源 → 算出与发起时不同的键：缓存写到别处、多页状态丢失。
     新约定：发起请求处先把 reqKey 固定下来，回调一律复用，禁止在回调里重算键。 */
  function libKey(ns, cat){ return (ns ? (String(ns) + '|') : '') + cat; }
  /* 分类页命名空间：分类页当前选中的源 id（未知时 '_' 兜底，仍能隔离不同源） */
  function libNs(){ return catSrcId || '_'; }
  /* 当前片库请求的命名空间（'' = 首页），由 loadLibrary / loadCatLibrary 在入口处写入 */
  var libKeyNs = '';

  function libCacheGet(cat, page){
    var k = cat + ':' + page;
    return Object.prototype.hasOwnProperty.call(libCache, k) ? libCache[k] : null;
  }

  function libCachePut(cat, page, res){
    if (res && res.code === 0) libCache[cat + ':' + page] = res;
  }

  /* ===== 分类页本地持久缓存（b85）=====
     需求：分类页加载成功后落到 localStorage，下次进入分类页（含重启 App）直接渲染，
     直到用户「主动刷新」（下拉刷新）才作废并重发请求；「加载更多」不算主动刷新，
     只在原有基础上累积（下次进来的仍是「上次看到的那几页」）。
     三层关系：
       libCache[ns|cat:page]  单页响应（同一会话内切分类不重复打站）
       libState[ns|cat]       已加载的全部条目 + 停留页码（内存）
       pl_cat_cache_v1        上面这份 libState 的持久化副本（仅分类页命名空间）
     首页片库（ns=''）不进持久缓存：首页有自己的刷新逻辑，落盘只会让首页数据变陈旧。 */
  var CAT_CACHE_KEY = 'pl_cat_cache_v1';
  var CAT_CACHE_MAX = 24;      /* 最多缓存这么多个分类，超出按 ts 淘汰最旧 */
  var CAT_CACHE_ITEMS = 120;   /* 单个分类最多存这么多条，防止 localStorage 膨胀 */
  var catCacheHit = {};        /* key -> ts：本次会话哪些分类是从本地缓存恢复的 */
  __store.def('catCacheHit', 'movie', catCacheHit, function(){ return catCacheHit; }, function(v){ catCacheHit = v; });

  function catCacheAll(){
    try {
      var raw = localStorage.getItem(CAT_CACHE_KEY);
      if (!raw) return {};
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object' || !o.e || typeof o.e !== 'object') return {};
      return o.e;
    } catch (e) { return {}; }
  }

  function catCacheFlush(all){
    try {
      var keys = Object.keys(all);
      if (keys.length > CAT_CACHE_MAX){
        keys.sort(function(a, b){ return (all[a].ts || 0) - (all[b].ts || 0); });
        while (keys.length > CAT_CACHE_MAX) delete all[keys.shift()];
      }
      localStorage.setItem(CAT_CACHE_KEY, JSON.stringify({ v: 1, e: all }));
      return true;
    } catch (e) {
      /* 配额写满：丢掉整体缓存保底，避免每次写入都抛异常 */
      try { localStorage.removeItem(CAT_CACHE_KEY); } catch (e2) {}
      return false;
    }
  }

  /* 把内存快照落盘（ns 为空 = 首页片库 → 跳过） */
  function catCacheSave(ns, cat){
    if (!ns) return;
    var key = libKey(ns, cat);
    var st = libState[key];
    if (!st || !st.items || !st.items.length) return;
    var all = catCacheAll();
    all[key] = { ns: ns, cat: cat,
      page: st.page || 1, pageCount: st.pageCount || 1,
      total: st.total || st.items.length,
      items: st.items.slice(0, CAT_CACHE_ITEMS), ts: Date.now() };
    catCacheFlush(all);
    delete catCacheHit[key];
  }

  /* 每次冷启动清空分类页影片缓存（b86）：
     用户要求「划掉后台 / 重新打开 App 后不沿用上一次的片库」。
     WebView 捕获不到「进程被划掉」这个动作，所以放在启动时清 —— 效果等价且一定执行。
     清完再 catCacheLoad() 就是空操作，进分类页会真实拉一次最新数据。 */
  function catCachePurge(){
    try { localStorage.removeItem(CAT_CACHE_KEY); } catch (e) {}
    __store.set('catCacheHit', {});
    return true;
  }

  /* 启动时回填内存快照：命中即零请求渲染 */
  function catCacheLoad(){
    var all = catCacheAll();
    var keys = Object.keys(all);
    var n = 0;
    for (var i = 0; i < keys.length; i++){
      var e = all[keys[i]];
      if (!e || !e.items || !e.items.length) continue;
      /* 源已被删除/停用：条目作废，避免进分类页看到不存在源的内容 */
      if (e.ns && e.ns !== '_'){
        var s = findSource(e.ns);
        if (!s) continue;
      }
      libState[keys[i]] = { items: e.items.slice(), page: e.page || 1,
        pageCount: e.pageCount || 1, total: e.total || e.items.length };
      catCacheHit[keys[i]] = e.ts || 1;
      n++;
    }
    return n;
  }

  /* 主动失效：内存快照 + 单页响应 + 持久副本 三处一起清（只针对该分类） */
  function catCacheDrop(ns, cat){
    var key = libKey(ns, cat);
    delete libState[key];
    delete catCacheHit[key];
    var ks = Object.keys(libCache);
    for (var i = 0; i < ks.length; i++){
      if (ks[i].indexOf(key + ':') === 0) delete libCache[ks[i]];
    }
    var all = catCacheAll();
    if (Object.prototype.hasOwnProperty.call(all, key)){
      delete all[key];
      catCacheFlush(all);
    }
  }

  /* 片库状态文案（搜索结果与片库共用一处，避免文案散落） */
  function movieStatusText(){
    if (movieMode === 'lib'){
      var nm = catDisplayName(movieCat) || '影视';
      var t = nm + '片库 · 共 ' + movieItems.length + ' 部';
      if (moviePageCount > 1) t += ' · 第 ' + moviePage + '/' + moviePageCount + ' 页';
      return t;
    }
    var tip = '共 ' + movieItems.length + ' 部影视';
    if (moviePageCount > 1) tip += ' · 第 ' + moviePage + '/' + moviePageCount + ' 页';
    return tip + ' · 点击查看剧集';
  }

  /* 把一页片库响应写入列表状态并渲染（append=true 为追加） */
  function applyLibraryPage(res, append, ns){
    var data = (res && res.data) ? res.data : [];
    var prevLen = movieItems.length;
    movieKw = '';
    moviePage = (res && res.page) || 1;
    moviePageCount = (res && res.pagecount) || (data.length ? 1 : 0);
    movieTotal = (res && res.total) || data.length;
    if (append) __store.set('movieItems', movieItems.concat(data));
    else __store.set('movieItems', data);
    /* 关键：同步分页上下文到服务端分页。
       否则 pgType 仍是上一轮短剧/榜单的值，pgShown/pgPool 也还是旧池，
       loadMoreHtml 会走客户端切片分支判定 pgShown>=pgPool.length，
       于是第 1/N 页就误显示「没有更多了」。 */
    setPagedPool(movieItems, 'movie', true);
    renderMovieGrid(movieItems, append, append ? prevLen : 0);
    /* 多页缓存：记录该分类已加载的全部条目与停留页码，
       切回同一分类时直接恢复，不再退回第一页。 */
    if (movieMode === 'lib'){
      /* b84：ns 由发起方传入（首页 ''、分类页 srcId），缺省时退回当前命名空间 */
      var _ns = (ns === undefined || ns === null) ? libKeyNs : ns;
      libState[libKey(_ns, movieCat)] = { items: movieItems.slice(), page: moviePage,
        pageCount: moviePageCount, total: movieTotal };
      /* b85：分类页（ns 非空）同步落盘，「加载更多」追加后也一并更新 —— 这不叫主动刷新，
         用户下次进来看到的就是这次累积到的进度；只有下拉刷新才整体作废。 */
      catCacheSave(_ns, movieCat);
    }
  }

  /* 片库栏高亮：片库分类与「搜索」栏目共用一处，避免散落多份 toggle 逻辑
   注：libtabs 已移除，此函数仅维护 libTab 状态变量，不再操作 DOM */
  function setLibTabActive(cat){
    libTab = cat;
  }

  /* 回到「搜索」栏目：从快照复原上次搜索结果，四个片库分类的缓存与页码不受影响 */
  function restoreSearchTab(){
    /* 回到「搜索」栏目同样作废在途的片库请求，避免其迟到响应覆盖搜索结果 */
    libReqSeq++;
    movieLoading = false;
    libKeyNs = '';          /* b84：搜索结果不落片库缓存，命名空间复位到首页 */
    libTab = 'search';
    setLibTabActive('search');
    if (!searchCache.items.length){
      if (noSrcConfigured()){
        setStatus('还没有配置搜索源，先去源管理添加配置');
        renderEmpty('还没有配置搜索源<br>先去源管理添加配置', '📭');
        return;
      }
      setStatus('还没有搜索结果，输入影视名后点「搜索」');
      renderEmpty('还没有搜索结果<br>输入影视名后点「搜索」', '🎞️');
      return;
    }
    movieMode = 'search';
    movieKw = searchCache.kw;
    __store.set('movieItems', searchCache.items.slice());
    moviePage = searchCache.page;
    moviePageCount = searchCache.pageCount;
    movieTotal = searchCache.total;
    /* 还原多源标记：否则回到「搜索」栏目后角标退回「影视」，看不出结果来自多个源 */
    movieMultiMode = !!searchCache.multi;
    movieLoading = false;
    __store.set('movieContainer', mainEl); // 搜索结果渲染到首页
    setPagedPool(movieItems, 'movie', true);
    renderMovieGrid(movieItems);
    setStatus(movieStatusText());
  }

  /* 切换片库分类：page=1 时重置列表；命中缓存零请求直接渲染 */
  function loadLibrary(cat, page){
    /* 「搜索」栏目不是片库分类，走结果快照复原 */
    if (cat === 'search'){ restoreSearchTab(); return; }
    /* 防抖：同一栏目 250ms 内重复点击直接忽略 */
    if (!reqGate('hmlib', 250, cat)) return;
    /* 自定义源未配置该分类：就地提示，避免发出必然失败的请求 */
    var curS = curSource();
    if (curS && curS.engine === 'apple-cms' && !srcHasCat(curS, cat || '20')){
      movieCat = cat || '20'; libTab = movieCat; setLibTabActive(libTab);
      setStatus('当前源未配置该分类', true);
      renderEmpty('当前源「' + curS.name + '」未配置该分类<br>可在「源管理 → 编辑」补充分类映射', 'settings');
      return;
    }
    movieMode = 'lib';
    movieCat = cat || '20';
    libTab = movieCat;   /* 记住当前停留的分类栏目，切走再切回时复原 */
    __store.set('movieContainer', mainEl); // 设置当前渲染容器为首页 main
    /* b84：首页片库命名空间固定为 ''（与分类页的 srcId 命名空间互不干扰），
       键在入口处定下来，下面恢复 / 请求 / 回调统一复用。 */
    libKeyNs = '';
    var pg = page || 1;
    var key = libKey('', movieCat);

    setLibTabActive(movieCat);

    if (pg > 1){ movieLoadMore(); return; }

    /* 多页缓存：该分类此前已加载过内容，直接恢复「全部已加载页 + 停留页码」，
       不再退回第一页重新请求。已加载第 N 页就恢复到第 N 页，且不丢前面几页。 */
    var st = libState[key];
    if (st && st.items && st.items.length){
      libReqSeq++;          /* 作废在途请求，避免迟到响应覆盖恢复内容 */
      movieLoading = false;
      __store.set('movieItems', st.items.slice());
      moviePage = st.page || 1;
      moviePageCount = st.pageCount || 1;
      movieTotal = st.total || movieItems.length;
      movieKw = '';
      __store.set('movieContainer', mainEl); // 设置当前渲染容器为首页
      setPagedPool(movieItems, 'movie', true);
      renderMovieGrid(movieItems);
      setStatus(movieStatusText() + ' · 已恢复第 ' + moviePage + '/' + moviePageCount + ' 页');
      return;
    }

    var cached = libCacheGet(key, 1);
    if (cached){
      /* 命中缓存也要作废在途请求，否则旧栏目响应回来会覆盖本次内容 */
      libReqSeq++;
      movieLoading = false;
      applyLibraryPage(cached, false, '');
      setStatus(movieStatusText() + ' · 缓存命中');
      return;
    }

    /* 请求令牌：快速连点栏目时，后一次点击使令牌自增，
       先前在途请求的回调因 seq 不匹配被整体丢弃，不再覆盖新栏目内容。
       注意这里不再用 movieLoading 吞掉点击（旧实现会吞掉后一次点击，
       导致高亮已切到新栏目但内容仍是旧栏目）。 */
    var seq = ++libReqSeq;
    var reqCat = movieCat;
    movieLoading = true;
    /* b109：首页片库同样钉死渲染目标。首页发请求后用户切到分类页时，
       applyLibraryPage/renderMovieGrid 读的是全局 movieContainer（已指向 catGrid），
       若不校验就会把首页的片库卡片画进分类页网格。 */
    var pgTk = pgTargetMark();
    var nm = catDisplayName(reqCat) || '影视';
    setStatus('正在加载' + nm + '片库…');
    renderEmpty('正在加载' + nm + '片库…', '⏳');

    if (!mvUrl('list', { cat: reqCat, pg: 1 })){
      renderEmpty('<div class="sub" style="font-size:13px;margin-top:8px">请到「我的 → 源管理」添加</div>', '📭');
      return;
    }
    fetch(mvUrl('list', { cat: reqCat, pg: 1 }))
      .then(function(r){ return r.json(); })
      .then(function(res){
        if (seq !== libReqSeq) return;   /* 过期响应：当前已切到别的栏目 */
        if (!pgTargetValid(pgTk)) return; /* b109：渲染目标已变（切了 tab），丢弃 */
        if (!res || res.code !== 0){
          var _em = genErrMsg(res, '片库加载失败，请稍后重试');
          setStatus(_em, true);
          renderEmpty(esc(_em) + '<br>点击上方分类可重试', '⚠️');
          return;
        }
        libCachePut(key, 1, res);
        applyLibraryPage(res, false, '');
        setStatus(movieStatusText() + (res.cached ? ' · 缓存命中' : ''));
      })
      .catch(function(e){
        if (seq !== libReqSeq) return;
        if (!pgTargetValid(pgTk)) return;
        setStatus('网络异常：' + (e && e.message ? e.message : 'unknown'), true);
        renderEmpty('网络异常，请检查网络后重试', 'signal');
      })
      .then(function(){
        if (seq !== libReqSeq) return;   /* 过期响应不重置共享的 loading 状态 */
        if (!pgTargetValid(pgTk)) return;
        movieLoading = false;
        var container = pgTk.el;
        var el = container.querySelector('.loadmore');
        if (el) el.outerHTML = loadMoreHtml();
        bindLoadMore();
      });
  }

  /* ---------- 多源搜索 ----------
     激活源多于 1 个时并发搜索每个源，合并去重后一次性展示。
     只取每个源的第 1 页（多源聚合的常规做法）：各源总页数不同，跨源同步翻页体验割裂，
     这里不做跨源翻页，「加载更多」仍然只对主源生效（见 movieMultiMode 判断）。
     每个结果项写入 _srcId，卡片据此用「产生它的那个源」打开详情，不会串源。 */
  var movieMultiMode = false;   /* 当前搜索结果是否来自多源合并 */

  function doMultiSourceSearch(kw, seq, searchTkOk){
    var srcs = searchSrcList();
    var total = srcs.length;
    var done = 0, bad = 0;
    var buckets = [];      /* 每个源的结果数组，按成功顺序收集 */
    setStatus('正在并发搜索 ' + total + ' 个源「' + kw + '」…');
    renderEmpty('正在检索 ' + total + ' 个源…', '⏳');

    /* 锁的归属：由本函数自己兜底复位（与 doMovieSearch 单源分支同样的约定）。
       无论成功/失败/过期都要复位，否则搜索按钮会永久禁用。 */
    function release(){
      searching = false;
      var _b = document.getElementById('btn');
      if (_b) _b.disabled = false;
    }

    function finish(){
      if (seq !== libReqSeq){ release(); return; }
      if (!searchTkOk()){ release(); return; }
      /* 合并 + 去重：标题归一化后相同的只留先到的（源顺序决定优先级） */
      var merged = [], seen = {}, i, j;
      for (i = 0; i < buckets.length; i++){
        var arr = buckets[i];
        for (j = 0; j < arr.length; j++){
          var it = arr[j];
          if (!it) continue;
          var k = normTitle(it.name || it.title || '');
          if (k && seen[k]) continue;
          if (k) seen[k] = true;
          merged.push(it);
        }
      }
      __store.set('movieItems', merged);
      movieKw = kw;
      movieMode = 'search';
      movieMultiMode = true;
      moviePage = 1;
      moviePageCount = 1;              /* 多源模式不分页 */
      movieTotal = merged.length;
      movieLoading = false;
      setPagedPool(movieItems, 'movie', true);
      setLibTabActive('search');
      libTab = 'search';
      saveSearchCache();
      var tip = '多源搜索：' + buckets.length + '/' + total + ' 个源有结果，共 ' + merged.length + ' 部';
      if (bad) tip += '（' + bad + ' 个源失败）';
      setStatus(tip + ' · 点击查看剧集');
      if (!merged.length){
        renderEmpty('这些源都没搜到「' + kw + '」<br>可减少激活源或换个关键词', '😕');
      } else {
        renderMovieGrid(movieItems);
      }
      release();
    }

    if (!total){
      setStatus('没有可用的激活源，请在「源管理」中激活至少一个源', true);
      renderEmpty('没有可用的激活源', 'settings');
      release();
      return;
    }

    for (var i = 0; i < total; i++){
      (function(src){
        if (!mvUrl('search', { kw: kw, pg: 1, src: src })){
          renderEmpty('<div class="sub" style="font-size:13px;margin-top:8px">请到「我的 → 源管理」添加</div>', '📭');
          return;
        }
        fetch(mvUrl('search', { kw: kw, pg: 1, src: src }))
          .then(function(r){ return r.json(); })
          .then(function(res){
            if (seq !== libReqSeq) return;
            if (!res || res.code !== 0){ bad++; return; }
            var arr = res.data || [];
            /* 打上来源源 id 与源名，卡片点击与角标都用它 */
            for (var t = 0; t < arr.length; t++){
              if (arr[t]){
                arr[t]._srcId = src.id;
                arr[t]._srcName = src.name || src.id;
              }
            }
            buckets.push(arr);
          })
          .catch(function(){
            if (seq !== libReqSeq) return;
            bad++;
          })
          .then(function(){
            if (seq !== libReqSeq) return;
            done++;
            if (done >= total) finish();
          });
      })(srcs[i]);
    }
  }

  function doMovieSearch(kw){
    if (searching) return;
    searching = true;
    /* 新搜索作废在途的片库/上一轮请求，避免迟到响应覆盖本次结果 */
    var seq = ++libReqSeq;
    /* b109：搜索结果固定渲染到首页 mainEl（本次搜索是首页发起的），
       钉死目标并校验，避免搜索在途时切到分类页把结果画进分类网格。 */
    var searchTk = { seq: pgTargetSeq, el: mainEl };
    var searchTkOk = function(){ return searchTk.seq === pgTargetSeq; };
    btnEl.disabled = true;

    /* b206：无启用源时直接给明确引导，不能往下走 fetch。
       原来这里没有守卫，mvUrl('search') 无源时返回空串，
       fetch('') 立即 reject，最终落到 catch 里报「网络异常」——
       用户看到的是一条误导性错误（其实是没启用的源），而不是「去启用源」。 */
    if (!hasEnabledSource()){
      searching = false;
      btnEl.disabled = false;
      try { applySrcGate(); } catch (e) {}
      setStatus('暂无启用的源，请先到「源管理」启用', true);
      renderEmpty('<div class="sub" style="font-size:13px;margin-top:8px">请到「我的 → 源管理」启用至少一个源</div>', '📭');
      return;
    }

    /* 激活源多于 1 个 → 走多源并发；只有一个（或未初始化）走原来的单源路径，
       保证未配置多源时行为与之前完全一致。 */
    var _multi = searchSrcList();
    if (_multi.length > 1){
      /* 锁由 doMultiSourceSearch 接管，这里不要提前复位 */
      doMultiSourceSearch(kw, seq, searchTkOk);
      return;
    }
    movieMultiMode = false;
    setStatus('正在搜索影视「' + kw + '」…');
    renderEmpty('正在检索影视库…', '⏳');

    var _su1 = mvUrl('search', { kw: kw, pg: 1 });
    if (!_su1){
      searching = false; btnEl.disabled = false;
      setStatus('暂无启用的源，请先到「源管理」启用', true);
      renderEmpty('<div class="sub" style="font-size:13px;margin-top:8px">请到「我的 → 源管理」启用至少一个源</div>', '📭');
      return;
    }
    fetch(_su1)
      .then(function(r){ return r.json(); })
      .then(function(res){
        if (seq !== libReqSeq) return;   /* 过期响应：期间已切栏目/发起新搜索 */
        if (!searchTkOk()) return;  /* b109：已切 tab，丢弃 */
        if (!res || res.code !== 0){
          var _em2 = genErrMsg(res, '影视搜索失败，请稍后重试');
          setStatus(_em2, true);
          renderEmpty(esc(_em2), '⚠️');
          return;
        }
        __store.set('movieItems', res.data || []);
        movieKw = kw;
        movieMode = 'search';   /* 搜索结果的「加载更多」走 /api/movie/search 分页 */
        moviePage = res.page || 1;
        moviePageCount = res.pagecount || (movieItems.length ? 1 : 0);
        movieTotal = res.total || movieItems.length;
        movieLoading = false;
        setPagedPool(movieItems, 'movie', true);
        /* 搜索成功：高亮「搜索」栏目并把结果写入快照，
           切到任一分类片库再切回来都能原样恢复。 */
        setLibTabActive('search');
        libTab = 'search';   /* 记住停留在「搜索」栏目，切走再切回时复原结果而非片库 */
        saveSearchCache();
        var tip = '共 ' + movieItems.length + ' 部影视';
        if (moviePageCount > 1) tip += ' · 第 ' + moviePage + '\/' + moviePageCount + ' 页';
        setStatus(tip + ' · 点击查看剧集');
        renderMovieGrid(movieItems);
      })
      .catch(function(e){
        if (!searchTkOk()) return;
        setStatus('网络异常：' + (e && e.message ? e.message : 'unknown'), true);
        renderEmpty('网络异常，请检查网络后重试', 'signal');
      })
      .then(function(){
        /* 注意：searching / btnEl 必须无条件复位 —— 它们是搜索按钮的互斥锁，
           若因切 tab 而跳过复位，搜索按钮会永久禁用（goTab 已复位 movieLoading，
           但这两个是 doMovieSearch 私有的，只能在这里兜住）。 */
        searching = false;
        btnEl.disabled = false;
      });
  }

  function renderMovieGrid(list, append, fromIdx){
    var pool = (list && list.length) ? list : pgPool;
    if (!pool || !pool.length){
      renderEmpty('未找到相关影视<br>换个关键词试试', '😕');
      return;
    }
    /* 影视走服务端真分页：首次渲染整池，追加时只渲染新到的那一段切片 */
    var from = 0;
    if (append) from = (typeof fromIdx === 'number' && fromIdx >= 0) ? fromIdx : 0;
    var to = pool.length;
    var cardsHtml = '';
    for (var i = from; i < to; i++){
      var d = pool[i];
      /* 每个结果项可能来自不同的源（多源搜索），优先用项自带的 _srcId，
         否则退回当前列表源。卡片的 data-src / 封面 / 详情都跟着它走，避免串源。 */
      var _cid = d._srcId || listSrcId();
      cardsHtml += '<div class="card" data-idx="' + i + '" data-src="' + esc(_cid) + '">';
      cardsHtml += '<div class="cover">';
      cardsHtml += '<div class="ph">暂无封面</div>';
      if (d.pic) {
        cardsHtml += '<img src="' + esc(absPic(d.pic, _cid, listCoverKind())) + '" loading="lazy" referrerpolicy="no-referrer" ' +
                'onerror="this.style.display=\'none\'">';
      }
      /* 角标（b314）：聚合搜索时恒用源名，不被源规则的「角标」覆盖。
         判断顺序（从高到低）：
           ① movieMultiMode  → d._srcName（源名）
           ② d.badge / d.class（源规则里配的选择器解析出的值）
           ③ movieMode==='lib' → 当前分类名
           ④ 兜底「影视」

         为什么聚合搜索要压过自定义角标：
         多源搜索的唯一意义就是「这条结果来自哪个源」，
         而源规则的「角标」通常配的是条目的分类（综艺纪录/连续剧之类）。
         若让自定义值优先，同一个关键词下所有结果会显示各自的分类，
         反而看不出哪条来自樱花动漫、哪条来自 555电影 —— 信息被抹掉了。
         单源场景反过来：没有「来源」这个维度，分类信息更有价值，
         所以 ② 在非聚合时优先于 ③。
         注意 d.badge 与 d.class 都要看：后端字段约定里「分类」叫 class，
         这里容错读取，避免因命名差异导致配置了却不生效。 */
      var _custom = String(d.badge || d['class'] || '').trim();
      var _bl = movieMultiMode
              ? (d._srcName || '影视')
              : (_custom
                 || (movieMode === 'lib' ? (catDisplayName(movieCat) || '影视') : '影视'));
      cardsHtml += '<span class="badge">' + esc(_bl) + '</span>';
      cardsHtml += '</div>';
      cardsHtml += '<div class="info">';
      cardsHtml += '<div class="title">' + esc(d.name) + '</div>';
      cardsHtml += '<div class="meta">';
      /* b311：备注/描述不再限定片库模式 —— 只要条目带 remarks 就显示。
         原先是 `if (movieMode === 'lib' && d.remarks)`，搜索（movieMode='search'）
         永远走不到这支，于是用户在源规则里填的「备注/描述」选择器
         （如 .module-card-item-class）在搜索结果里完全不生效，
         而同一个源在分类页却正常显示 —— 两页表现不一致。
         后端 /api/movie/search 目前还没把 desc 映射成 remarks
         （见 docs 接口文档 2.1 与 2.2 的字段表差异），
         所以搜索页短期仍可能为空；这里先放开前端这道闸，
         后端补齐后无需再改前端即可生效。
         回落链保持原样：remarks 优先，其次 en（英文名/别名）。 */
      if (d.remarks) cardsHtml += '<span class="tag">' + esc(d.remarks) + '</span>';
      else if (d.en) cardsHtml += '<span class="tag">' + esc(d.en) + '</span>';
      cardsHtml += '<span class="score">查看剧集</span>';
      cardsHtml += '</div></div></div>';
    }
    pgPaint(cardsHtml, append);

    var container = (pgType === 'movie') ? (movieContainer || mainEl) : mainEl;
    var cards = container.querySelectorAll('.card');
    for (var k = 0; k < cards.length; k++){
      cards[k].onclick = (function(idx, sid){
        return function(){ onMovieCardClick(pool[idx], sid); };
      })(Number(cards[k].getAttribute('data-idx')), cards[k].getAttribute('data-src'));
    }
  }

  function openMovieDetail(item, useSrcId){
    /* b177：必须在所有早退之前取走并清空 openDetailFrom。
       否则这次没用上的值会留在里面，污染下一次从别处进详情的来源判断。 */
    var _explicitFrom = openDetailFrom;
    __store.set('openDetailFrom', null);
    if (!item || !item.id){
      setStatus('无效的影视 ID', true);
      return;
    }
    /* 防连点：同一部影视 1.5s 内重复触发直接忽略（后端另有 5 分钟详情缓存兜底）。 */
    var _dnow = Date.now();
    if (window.__lastDetailId === item.id && _dnow - (window.__lastDetailAt || 0) < 1500) return;
    window.__lastDetailId = item.id;
    window.__lastDetailAt = _dnow;
    /* 详情视图渲染在首页容器（mainEl）。若当前不在首页标签（分类页/我的页点卡片进来），
       先切到首页，否则会出现「点了没反应、还得手动切到首页」的观感。来源标签记下来供返回使用。 */
    /* 记住本详情按哪个源打开：分类页用自己的源，其它页面用全局影视源。
       这样即使之后全局源变了，详情/播放仍与列表同源。 */
    var _dsrc = (useSrcId && findSource(useSrcId)) ? findSource(useSrcId)
              : ((curTab === 'cat') ? catSource() : curSource());
    __store.set('detailSrcId', _dsrc ? _dsrc.id : null);

    /* b177：有显式来源（resumeItem）就用它，否则退回看当前标签。 */
    __store.set('detailFromTab', _explicitFrom ? _explicitFrom.tab : curTab);
    if (_explicitFrom){
      /* 来源快照里的二级视图（hist/fav）要还回去，否则返回后落在「我的」一级菜单 */
      __store.set('detailFromMineNav', _explicitFrom.mineNav || null);
    }
    if (curTab !== 'home'){
      if (curTab === 'mine') __store.set('detailFromMineNav', mineNav);
      var catBodyEl = document.getElementById('catBody');
      if (curTab === 'cat' && catBodyEl) catScrollY = catBodyEl.scrollTop || 0;
      /* b84：keepCat —— 这里只是把详情画到首页容器，用户并没有离开分类页 */
      goTab('home', { keepCat: true });
    }
    /* 记录进入详情前的列表滚动位置，返回时原样恢复 */
    movieListScroll = mainEl.scrollTop;
    setStatus('正在获取《' + (item.name || '') + '》详情…');
    renderEmpty('正在加载剧集列表…', '⏳');

    var _dseq = ++detailReqSeq;
    fetch(mvUrl('detail', { id: item.id, src: _dsrc }))
      .then(function(r){ return r.json(); })
      .then(function(res){
        if (_dseq !== detailReqSeq) return;   /* 过期响应：期间已打开别的影视 */
        if (!res || res.code !== 0){
          var _em3 = genErrMsg(res, '详情加载失败，请稍后重试');
          setStatus(_em3, true);
          renderEmpty(esc(_em3) + '<br>点击「返回」重新搜索', '⚠️');
          return;
        }
        /* b330：详情接口没给封面时，回落到列表项那张封面
           —— 也就是刚才点进来时按「搜索/分类」封面规则解析出来的那张图。
           有些站点的详情接口 vod_pic 为空（或结构与列表不同），而列表里是有图的，
           不回退的话详情页只能显示「暂无封面」。
           写进 res.pic 而不是只在渲染时补：历史记录 / 收藏 存的也是 movieDetail.pic，
           补在这里两处一起受益。 */
        if (!String(res.pic || '').trim() && item && item.pic) res.pic = item.pic;
        __store.set('movieDetail', res);
        setStatus('《' + (res.name || '') + '》· ' + ((res.sources || []).length) + ' 条线路');
        renderMovieDetail(res);
      })
      .catch(function(e){
        if (_dseq !== detailReqSeq) return;
        setStatus('网络异常：' + (e && e.message ? e.message : 'unknown'), true);
        renderEmpty('详情加载失败，请检查网络后重试', 'signal');
      });
  }

  function renderMovieDetail(d){
    var srcs = d.sources || [];
    /* 进入新详情页：线路/集数游标归零，避免沿用上一部影片的索引导致选集高亮错位 */
    curSourceIdx = 0;
    curEpisodeIdx = -1;
    var html = '<div class="detail">';
    var faved = isFav('movie:' + (d.id || d.name), d.name);
    /* b231：图标化后不再带「返回」文字 —— 图标本身语义明确，
       带文字会把标题挤到第二行（图上就是这样）。加 aria-label 保可访问性。 */
    html += '<div class="backline"><button id="dback" aria-label="返回">' + icon('back') + '</button>';
    /* b80：返回按钮右边改为显示「当前源名称」（内置源取源名，自定义源取用户起的名字）；
       源名取不到时回退原来的「类型 年份」，避免这里变成空白。 */
    var _dSrcName = curNetSrcName();
    html += '<span class="dtag">' + esc(_dSrcName || ((d.typeName || '') + ' ' + (d.year || '')).trim()) + '</span>';
    html += '<button class="dfav' + (faved ? ' on' : '') + '" id="dfav">' + (faved ? '★ 已收藏' : '☆ 收藏') + '</button></div>';

    html += '<div class="dhead">';
    html += '<div class="dcover"><div class="ph">暂无封面</div>';
    if (d.pic) html += '<img src="' + esc(absPic(d.pic, detailSrcId, 'detail')) + '" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">';
    html += '</div>';
    html += '<div class="dinfo">';
    html += '<div class="dname">' + esc(d.name) + '</div>';
    var meta = [];
    if (d.typeName) meta.push(d.typeName);
    if (d.area) meta.push(d.area);
    if (d.year) meta.push(d.year);
    if (d.remarks) meta.push(d.remarks);
    if (meta.length) html += '<div class="dmeta">' + esc(meta.join(' · ')) + '</div>';
    /* 导演 / 演员单独成行：演员常十几人，塞进上面那行会把类型年份挤掉。
       单行截断，点击弹浮层看完整内容（与简介同一套浮层）。 */
    if (d.director) html += '<div class="dmeta dmeta-sub" data-meta-label="导演" data-meta-val="' +
      esc(d.director) + '" onclick="openMetaModal(this)">导演：' + esc(d.director) + '</div>';
    if (d.actor) html += '<div class="dmeta dmeta-sub" data-meta-label="演员" data-meta-val="' +
      esc(d.actor) + '" onclick="openMetaModal(this)">演员：' + esc(d.actor) + '</div>';
    if (d.blurb) html += '<div class="dblurb" onclick="openBlurbModal(this)">' + esc(d.blurb) + '</div>';
    html += '</div></div>';

    if (!srcs.length){
      html += '<div class="empty" style="padding:30px 10px">该影视暂无可用播放线路</div>';
      html += '</div>';
      setHtml(mainEl, html, '18-movie:642');
      setDetailMode(true);
      bindDetailEvents();
      return;
    }

    /* b307：线路区与选集区分离。
       用户要求「详情页不随剧集列表滚动，只有剧集列表滚」。
       线路切换是高频操作，剧集一多就被推出视口，得先滚回顶部才能切。
       结构：.detail 是纵向 flex（本身不滚），
             线路区 flex:0（常驻可见），
             .epsec 吃掉剩余高度，它内部的 .epgrid 单独滚动。 */
    html += '<div class="srcline" id="srcline">';
    for (var i = 0; i < srcs.length; i++){
      var tname = (srcs[i].type === 'quark') ? '网盘' : '直链';
      html += '<button class="' + (i === 0 ? 'active' : '') + '" data-src="' + i + '">' +
              esc(srcs[i].line || ('线路' + (i + 1))) + ' · ' + tname + '</button>';
    }
    html += '</div>';
    html += '<div class="epsec">';
    /* b61：选集标题行右侧放「缓存」，把加密下载入口收在详情页（不占主操作区） */
    html += '<div class="ep-head"><div class="sec-title" id="epTitle"></div>' +
            '<button class="ep-dl" type="button" id="epDlBtn" aria-label="缓存">' + icon('download') + '</button></div>';
    html += '<div class="epgrid" id="epgrid"></div>';
    html += '</div>';      /* .epsec */
    html += '</div>';      /* .detail */

    setHtml(mainEl, html, '18-movie:662');
    setDetailMode(true);
    bindDetailEvents();
    /* 首条线路默认即选中：立刻把选集标题与集数渲染出来，
       不必用户先点一下线路才看到「选集（共 N 集）」，否则详情页看起来像没加载完。 */
    renderEpisodes(0);
    /* 影视续播：详情加载完成后自动定位到上次线路/集数并恢复进度 */
    if (movieResume && movieResume.si != null && movieResume.ei != null){
      var mr = movieResume;
      __store.set('movieResume', null);
      var msrcs = (movieDetail && movieDetail.sources) || [];
      var msep = (msrcs[mr.si] && msrcs[mr.si].episodes) || [];
      if (msep[mr.ei]){
        if (mr.pos > 0) __store.set('pendingSeek', { pos: mr.pos });
        playEpisodeAt(mr.si, mr.ei);
      }
    }
  }

  function renderEpisodes(si){
    var srcs = (movieDetail && movieDetail.sources) || [];
    var s = srcs[si];
    if (!s) return;
    var eps = s.episodes || [];
    /* 切线路必须同步游标（b74）：详情页的「缓存」按钮、播放、续播全部以 curSourceIdx 为准，
       以前这里只重画剧集列表不更新游标，于是「切到线路2 再点缓存」拿到的还是线路1的剧集，
       而且切线路后所有集都不再高亮（高亮判断用的也是 curSourceIdx）。
       选集本身点击（si 已等于游标）不改游标，避免清掉刚点中的集高亮。 */
    if (curSourceIdx !== si){ curSourceIdx = si; curEpisodeIdx = -1; }

    var titleEl = document.getElementById('epTitle');
    if (titleEl){
      titleEl.textContent = '选集（共 ' + eps.length + ' 集，' + (s.type === 'quark' ? '网盘源' : '直链源') + '）';
    }

    var grid = document.getElementById('epgrid');
    if (grid){
      var html = '';
      for (var i = 0; i < eps.length; i++){
        var on = (si === curSourceIdx && i === curEpisodeIdx);
        html += '<button class="epbtn' + (on ? ' active' : '') + '" data-ep="' + i + '">' + esc(epLabelShort(eps[i].label, i)) + '</button>';
      }
      setHtml(grid, html, '18-movie:704');
      var btns = grid.querySelectorAll('.epbtn');
      for (var k = 0; k < btns.length; k++){
        btns[k].addEventListener('click', (function(sIdx, eIdx){
          return function(){
            curSourceIdx = sIdx;
            curEpisodeIdx = eIdx;
            playEpisode(srcs[sIdx].episodes[eIdx]);
            renderEpisodes(sIdx);
          };
        })(si, k));
      }
    }

    var sbs = document.querySelectorAll('#srcline button');
    for (var j = 0; j < sbs.length; j++){
      if (Number(sbs[j].getAttribute('data-src')) === si) sbs[j].classList.add('active');
      else sbs[j].classList.remove('active');
    }
  }

  /* ===== 完整简介浮层：详情页简介被截断时点击弹出全文 ===== */
  function closeBlurbModal(){
    var m = document.getElementById('blurbMask');
    if (m && m.parentNode) m.parentNode.removeChild(m);
  }

  /* 通用文本浮层：简介、导演、演员共用（同一套样式与关闭逻辑）。
     标题由调用方给，正文纯文本插入，不做 HTML 解析。 */
  function openTextModal(headText, bodyText){
    var text = String(bodyText == null ? '' : bodyText).trim();
    if (!text) return;
    closeBlurbModal();
    var mask = document.createElement('div');
    mask.id = 'blurbMask';
    mask.className = 'blurb-mask';
    var box = document.createElement('div');
    box.className = 'blurb-box';
    /* 同 pwd-box：浮在遮罩上的面板要给玻璃风格一个钩子（ui-glass.css §7c） */
    box.dataset.surface = 'sheet';
    var head = document.createElement('div');
    head.className = 'blurb-head';
    var title = document.createElement('div');
    title.className = 'blurb-title';
    title.textContent = headText || '详情';
    var cb = document.createElement('button');
    cb.className = 'blurb-close';
    cb.id = 'blurbClose';
    cb.setAttribute('aria-label', '关闭');
    cb.innerHTML = icon('close');
    head.appendChild(title);
    head.appendChild(cb);
    var body = document.createElement('div');
    body.className = 'blurb-body';
    body.textContent = text;
    box.appendChild(head);
    box.appendChild(body);
    mask.appendChild(box);
    document.body.appendChild(mask);
    mask.addEventListener('click', maskClick(function(ev){ if (ev.target === mask) closeBlurbModal(); }));
    cb.addEventListener('click', closeBlurbModal);
  }
  window.openTextModal = openTextModal;
  /* 简介：保持原调用方式（onclick="openBlurbModal(this)"），从元素文本取内容 */
  function openBlurbModal(el){
    openTextModal('完整简介', el ? el.textContent : '');
  }
  window.openBlurbModal = openBlurbModal;
  window.closeBlurbModal = closeBlurbModal;
  /* 导演 / 演员行 → 浮层：值放 data-meta-val，标题放 data-meta-label。
     不用 textContent 是因为行内带了「导演：」前缀，剥字符串容易出错。 */
  function openMetaModal(el){
    if (!el) return;
    var lab = el.getAttribute('data-meta-label') || '详情';
    var val = el.getAttribute('data-meta-val') || '';
    openTextModal(lab, val);
  }
  window.openMetaModal = openMetaModal;

  function bindDetailEvents(){
    var dback = document.getElementById('dback');
    if (dback){
      dback.addEventListener('click', function(){ backToMovieList(); });
    }
    var sbs = document.querySelectorAll('#srcline button');
    for (var i = 0; i < sbs.length; i++){
      sbs[i].addEventListener('click', (function(idx){
        return function(){ renderEpisodes(idx); };
      })(i));
    }
    var epDl = document.getElementById('epDlBtn');
    if (epDl) epDl.addEventListener('click', function(){ dlOpenPick(); });
  }

  /* 恢复列表滚动位置：渲染后立即置回，并在后续两帧再置一次，
     抵消 WebView 首次布局\/图片懒加载造成的偏移，做到「从哪里点进去就回到哪里」。 */
  function restoreListScroll(y){
    if (!y || y < 0) return;
    var apply = function(){ mainEl.scrollTop = y; };
    apply();
    if (window.requestAnimationFrame){
      requestAnimationFrame(function(){ apply(); requestAnimationFrame(apply); });
    }
  }

  /* 分类页滚动位置恢复（b84）：不再「调用即置回」。
     返回分类页时 renderCatPage 可能还停在加载态（内容高度≈0），此时写 scrollTop 会被
     浏览器夹到 0，之后再补两帧也来不及（数据要等 fetch 回来）。改为：先把目标值登记为
     catScrollPending，等分类页真正把卡片渲染出来（renderMovieGridTo 末尾调 flushCatScroll）
     再恢复；同时保留定时重试兜底，覆盖「命中缓存同步渲染 / 图片撑高 / 异步到位」各种时序。 */
  var catScrollPending = -1;
  function flushCatScroll(){
    if (catScrollPending < 0) return;
    var target = catScrollPending;
    var tries = 0;
    var apply = function(){
      var el = document.getElementById('catBody');
      if (!el) return true;                       /* 页面已销毁，放弃 */
      el.scrollTop = target;
      tries++;
      /* 到位：滚动值接近目标（可能被夹到底部）或重试次数用尽 */
      var maxTop = Math.max(0, (el.scrollHeight || 0) - (el.clientHeight || 0));
      var ok = Math.abs(el.scrollTop - target) <= 2 || (maxTop > 0 && el.scrollTop >= maxTop - 2);
      if (ok || tries >= 20) return true;
      return false;
    };
    if (apply()){ catScrollPending = -1; return; }
    var tick = function(){
      if (catScrollPending < 0) return;
      if (apply()){ catScrollPending = -1; return; }
      setTimeout(tick, 50);
    };
    if (window.requestAnimationFrame){
      requestAnimationFrame(function(){ if (!apply()) setTimeout(tick, 50); else catScrollPending = -1; });
    } else {
      setTimeout(tick, 50);
    }
  }
  function restoreCatScroll(y){
    if (!y || y < 0) return;
    catScrollPending = y;
    flushCatScroll();
  }

  /* b177：把首页容器 mainEl 里的「详情视图」还原成列表（或空态）。
     详情是直接渲染在 mainEl 里的，而切换标签只做 class 切换、不重建内容，
     所以不还原的话，用户下次点回「首页」就会看到上一次的详情页。
     三个返回分支（分类/我的/首页）都走这里，避免各写一套又漏掉。 */
  /* skipList：true = 只清状态条与作废在途请求，不重建首页列表 DOM。
     分类页路径必须传 true：那时 movieItems 被分类页数据占着，直接重建会把
     分类页列表画进首页；首页的正确内容由 homeClearPending →
     clearHomeMovieState()/restoreHomeMovieState() 接管。 */
  /* b177：把首页容器 mainEl 里的「详情视图」还原成列表（或空态）。
     详情是直接渲染在 mainEl 里的，而切换标签只做 class 切换、不重建内容，
     所以不还原的话，用户下次点回「首页」就会看到上一次的详情页。
     三个返回分支（分类页 / 我的 / 首页）都走这里，避免各写一套又漏掉。
     skipList：true = 只清状态条与作废在途请求，不重建首页列表 DOM。
     分类页路径必须传 true：那时 movieItems 被分类页数据占着，直接重建会把
     分类页列表画进首页；首页的正确内容由 homeClearPending →
     clearHomeMovieState()/restoreHomeMovieState() 接管。 */
  function restoreHomeListDom(skipList){
    /* b307：离开详情页 → 清掉详情骨架标记，让 #main 恢复正常滚动。
       放在最前面，因为下面 skipList 为 true 时会提前 return，
       而那条分支同样是「离开详情」。 */
    setDetailMode(false);
    /* 作废在途的详情请求：否则刚还原成列表，迟到的详情响应
       会把详情又画回来（本来就是「返回后仍显示详情」这个 bug 的成因之一）。 */
    detailReqSeq++;
    clearHomeStatus();
    if (skipList) return;
    if (movieItems && movieItems.length){
      setPagedPool(movieItems, 'movie', true);
      renderMovieGrid(movieItems);
      var tip = '共 ' + movieItems.length + ' 部影视';
      if (moviePageCount > 1) tip += ' · 第 ' + moviePage + '/' + moviePageCount + ' 页';
      setStatus(tip + ' · 点击查看剧集');
      restoreListScroll(movieListScroll);
    } else {
      renderEmpty('输入影视名开始搜索<br>支持电影/剧集/动漫，多线路播放', '🎞️');
    }
  }

  function backToMovieList(){
    /* 从分类页进来的：回分类页并恢复原位置（网格命中分类页缓存，不会重新请求） */
    if (detailFromTab === 'cat'){
      __store.set('detailFromTab', null);
      /* b49：从分类页点进来看了详情、现在点返回 —— 这才把「清空首页内容」排入待办，
         等用户真正回到首页（离开分类页）时执行，回到首页就是干净初始态。
         分类页之间的来回切换不受影响（不置位即恢复原首页内容）。 */
      homeClearPending = true;
      /* b177：参数 true = 本次不重建首页列表 DOM。
         分类页路径本来就靠 homeClearPending 在离开分类页时
         调 clearHomeMovieState()（它会把 mainEl 重置成空态），
         此处再重建一遍列表反而会在首页留下一份待清的旧内容。 */
      restoreHomeListDom(true);
      goTab('cat');
      restoreCatScroll(catScrollY);
      return;
    }
    /* 从「我的」（历史/收藏）进来的：回「我的」页原列表 */
    if (detailFromTab === 'mine'){
      var mv = detailFromMineNav;
      __store.set('detailFromTab', null); __store.set('detailFromMineNav', null);
      /* b177：回「我的」时必须把首页容器一并复位。
         详情视图是画在首页容器 mainEl 里的（见 openMovieDetail），
         切到「我的」只是把首页标签隐藏，DOM 还在。不还原的话用户点回「首页」时
         goTab 只做 class 切换、不重建内容，就会直接把上一次的详情页原样显示出来
         （封面、演员、选集一个不少，看着像新打开的一样）。
         分类页路径靠 homeClearPending 兜底，「我的」路径之前没有对应机制。 */
      restoreHomeListDom();
      goTab('mine');
      if (mv && mineNav !== mv){ mineNav = mv; renderMineBody(); }
      return;
    }
    __store.set('detailFromTab', null);
    restoreHomeListDom();
  }

  /* 查询某影片「同线路同集」的历史播放进度（秒）；无记录或进度为 0 时返回 0。
     同一 key 在历史里只会有一条（addHistory 去重），这里再校验 si/ei 保证是同一集。 */
  function findHistoryPos(key, si, ei, title){
    var list = getHistory();
    for (var i = 0; i < list.length; i++){
      var h = list[i];
      /* title 为同名兜底：同片换源后仍能续上进度 */
      if ((h.key === key || (title != null && sameTitle(h.title, title))) && h.si === si && h.ei === ei && h.pos > 0) return h.pos;
    }
    return 0;
  }

  function playEpisode(ep){
    if (!ep || !ep.url){
      setStatus('该集暂无播放地址', true);
      return;
    }
    /* 防连点：同一集 1.5s 内重复触发直接忽略。夸克线路一次解析要打 3 个上游接口，
       反复点集数是最容易撞风控的路径（后端另有 10 分钟直链缓存兜底）。 */
    var _pnow = Date.now();
    if (window.__lastPlayUrl === ep.url && _pnow - (window.__lastPlayAt || 0) < 1500) return;
    window.__lastPlayUrl = ep.url;
    window.__lastPlayAt = _pnow;
    /* 本次播放的会话令牌（下面所有异步回调都要比对它） */
    var _ps = ++playSeq;
    /* 在线播放开始：退出本地播放态（选集抽屉回到线路 + 剧集） */
    dlCurId = '';
    var name = movieDetail ? movieDetail.name : '';
    /* b67：跳转点按「作品名 + 源名」分桶，记下本片的作品名与当前源名 */
    curWorkName = String(name || '');
    curWorkSrc = curNetSrcName();
    var isQuark = ep.url.indexOf('pan.quark.cn') >= 0;
    var panName = ep.panName || '';
    /* 记录播放历史（影视：同影片去重后置顶）。
       若本次手动播放的线路/集数与历史记录为同一集，先把历史进度塞进 pendingSeek，
       待 loadedmetadata/canplay 时由 applyPendingSeek 自动续上，而不是从头播。 */
    if (movieDetail){
      curHistKey = 'movie:' + (movieDetail.id || movieDetail.name);
      curHistTitle = name;
      var _hpos = findHistoryPos(curHistKey, curSourceIdx, curEpisodeIdx, name);
      /* 同集则续上历史进度；换集则丢弃可能残留的 pendingSeek，避免跳到错误位置 */
      if (_hpos > 0) __store.set('pendingSeek', { pos: _hpos, tries: 0, ts: Date.now() });
      else __store.set('pendingSeek', null);
      addHistory({
        kind: 'movie',
        key: 'movie:' + (movieDetail.id || movieDetail.name),
        mid: movieDetail.id || '',
        srcId: detailSrcId || listSrcId(),
        title: name,
        pic: movieDetail.pic || '',
        sub: (ep.label || '播放') + (panName ? (' · ' + panName) : ''),
        si: curSourceIdx,
        ei: curEpisodeIdx
      });
      renderProfile();
    }
    ptitleEl.textContent = name + (ep.label ? (' · ' + ep.label) : '');
    hintEl.textContent = '资源解析中…';
    setLoadingText(LOADING_TXT_NET);
    loadingEl.classList.add('show');
    playerEl.classList.add('show');
    /* 影视播放：菜单项完整（有过外部视频/直播后必须恢复，否则一直隐藏） */
    if (typeof applyMenuMode === 'function') applyMenuMode('normal');
    playerEl.classList.remove('hideui');
    /* 播放期间保持屏幕常亮：息屏会掐断解码线程导致「放着放着卡住」 */
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.setKeepScreenOn === 'function'){
      try { window.AndroidFullscreen.setKeepScreenOn(true); } catch (e) {}
    }
    var srcs = (movieDetail && movieDetail.sources) || [];
    plEpEl.classList.toggle('show', srcs.length > 0);
    resetBar();
    showUI();
    videoEl.removeAttribute('src');

    /* b201：影视剧是纯点播，必须关掉「按时长自动降级」标志 ——
       否则上一次从直链播放留下的标志会让这里多做一次无谓判定。 */
    try { liveResolveOff(); } catch (e) {}

    /* 不支持的网盘线路：给出明确提示，不喂给 <video>（否则必然黑屏/播放失败） */
    if (!isQuark && (ep.type === 'pan' || panName)){
      loadingEl.classList.remove('show');
      hintEl.textContent = (panName || '该线路为网盘资源') + '：暂不支持在线播放，请切换其它线路';
      return;
    }

    /* 规则驱动源：先走「播放页二级解析」（/api/gen/play）取真实地址，再交给原有播放链路。
       详情页地址作 Referer（网页源 id 即详情页绝对地址）。未配提取规则时跳过，零额外开销。 */
    var preReal = Promise.resolve(ep.url);
    var _cs2 = findSource(detailSrcId) || curSource();
    if (_cs2 && !_cs2.builtin && isRuleEngine(_cs2.engine)){
      var _rd2 = _cs2.rd || {};
      if (_rd2.playExtract || _rd2.playPage){
        hintEl.textContent = '解析播放页…';
        preReal = fetch('/api/gen/play?src=' + encodeURIComponent(genSrcParam(_cs2)) +
                        '&url=' + encodeURIComponent(ep.url) +
                        '&referer=' + encodeURIComponent(movieDetail && movieDetail.id ? movieDetail.id : ''))
          .then(function(r){ return r.json(); })
          .then(function(j){
            if (j && j.code === 0 && j.playUrl) return j.playUrl;
            throw new Error((j && j.msg) ? j.msg : '播放页解析失败');
          });
      }
    }

    preReal.then(function(realUrl){
      /* 用户已退出播放器或切了别的集：不再发起后续解析 */
      if (_ps !== playSeq) return null;
      return fetch('/api/movie/play?url=' + encodeURIComponent(realUrl) +
                   '&type=' + encodeURIComponent(isQuark ? 'quark' : 'm3u8'));
    })
      .then(function(r){
        if (r === null || _ps !== playSeq) return null;
        return r.json();
      })
      .then(function(res){
        /* 关键：这一拍才是真正起播的地方，令牌不符说明播放器已关闭，直接丢弃结果。
           否则就会出现「剧集还没加载出来就退出，过一会儿后台自己开始播」。 */
        if (res === null || _ps !== playSeq) return;
        if (!res || !res.url){
          loadingEl.classList.remove('show');
          hintEl.textContent = '播放地址解析失败，请稍后重试';
          return;
        }
        if (res.direct === false){
          hintEl.textContent = '直链解析未成功，已回退到网盘分享页：' + res.url;
        } else {
          hintEl.textContent = '';
        }
        /* 新片源：重置卡顿看门狗计数，恢复倍速，开启预缓冲 */
        clearStallWatch();
        stallCount = 0;
        dlStallReloaded = 0;   /* b100：新片源重置「跳过坏分片」配额 */
        videoEl.preload = 'auto';
        videoEl.src = res.url;
        videoEl.load();
        try { videoEl.playbackRate = curRate; } catch (e) {}
        var p = videoEl.play();
        if (p && p.catch) p.catch(function(){});
      })
      .catch(function(e){
        if (_ps !== playSeq) return;
        loadingEl.classList.remove('show');
        hintEl.textContent = '解析请求失败：' + (e && e.message ? e.message : 'unknown');
      });
  }

  /* ============================================================
     下载缓存中心（b61）
     ------------------------------------------------------------
     · 落盘全程块级 AES-CTR 加密，密钥在 app 私有目录，只有本 app 能解；
     · 播放走本机代理 /dlplay、/dlm3u8（边解密边喂 <video>，可拖动进度）；
     · 桥接对象 AndroidDL；进度由原生 __rmpDlEvent 反向推送，前端不轮询。
     ============================================================ */
  var dlTasks = [];      /* 桥返回的任务列表镜像 */
  __store.def('dlTasks', 'download', dlTasks, function(){ return dlTasks; }, function(v){ dlTasks = v; });
  var dlTab = 0;         /* 0 = 已下载，1 = 下载中 */
  var dlCurId = '';      /* 正在本地播放的任务 id */
  var dlEdit = false;    /* 编辑模式：卡片可多选、底部换成 全选 / 全部删除 */
  var dlSel = {};        /* 编辑模式选中集合：键为任务 id（下载中）或 'g:影片名'（已下载合集） */
  __store.def('dlSel', 'ui', dlSel, function(){ return dlSel; }, function(v){ dlSel = v; });
  var dlGone = {};       /* 已删除任务 id：挡住原生迟到事件，避免删掉的卡片复活 */
  __store.def('dlGone', 'download', dlGone, function(){ return dlGone; }, function(v){ dlGone = v; });
  var dlDetailName = ''; /* 本地详情页当前打开的影片名 */
  /* b75：本地详情页的线路分类。同一部影片可能在不同播放线路各缓存了一份，
     每条线路的分片文件彼此独立（不同 URL、不同密文文件），混在一个剧集网格里
     会让人误以为「第3集」只有一份，删掉时也不知道删的是哪条线路的那份。
     键 = 源名 + \u0001 + 线路名（老任务两者都为空 → 归到「默认线路」）。 */
  var dlDetLine = '';
  /* 重绘后要恢复的滚动位置：-1 表示回顶部（进入页面），>=0 表示切线路时保持原位 */
  var dlDetScroll = -1;

  /* ===== 本地播放进度（b71）=====
     为什么单独存一份、不塞进播放历史：
     ① 历史表的键是「影片/剧集」的在线标识（movie:<id>），本地缓存的单集只有下载任务 id；
     ② 历史表参与远端同步与「继续观看」，用户自己下载的本地缓存不该出现在那里；
     ③ 按任务 id 存，删除任务时可以顺带清理，不留垃圾。 */
  var DL_PROG_KEY = 'dl_prog_v1';
  var DL_PROG_MAX = 500;   /* 最多 500 条，超出按最后观看时间淘汰 */
  var lastDlProgSave = 0;

  function dlProgMap(){
    var o = lsGet(DL_PROG_KEY, null);
    return (o && typeof o === 'object') ? o : {};
  }
  /* 取上次播放位置：0 表示「从头播」（没记录 / 已看到结尾 / 记录异常） */
  function dlProgGet(id){
    if (!id) return 0;
    var m = dlProgMap();
    var r = m[id];
    if (!r) return 0;
    var p = Number(r.p) || 0, d = Number(r.d) || 0;
    if (!isFinite(p) || !(p > 0)) return 0;
    /* 已看到片尾（剩不到 3s）：不续播，否则点进去直接跳到结尾 */
    if (d > 0 && p >= d - 3) return 0;
    return p;
  }
  /* 写进度（节流 10s；force=true 用于暂停 / 退出播放器时立即落盘） */
  function dlProgSave(force){
    if (!dlCurId) return;
    /* b79：这一集已经播完（进度已被重置）→ 不再把片尾进度写回去 */
    if (plDoneIds[dlCurId]) return;
    /* b100：这一集是「卡住读不出来」退出的 → 不要把卡死位置写成续播点，
       否则重进后 seek 回同一处、再卡一次，表现就是「重进还是卡在那」。
       改记一个 dlSkipPos，重进时直接从这个位置往后一段起播。 */
    if (dlStuckPos > 0){
      var mm = dlProgMap();
      mm[dlCurId] = { p: Math.round(Math.max(0, dlStuckPos + DL_STUCK_AHEAD) * 10) / 10,
                      d: Math.round((Number(videoEl.duration) || 0) * 10) / 10,
                      t: Date.now(), skip: 1 };
      lsSet(DL_PROG_KEY, mm);
      return;
    }
    var p = videoEl.currentTime, d = videoEl.duration;
    if (!isFinite(p) || p < 0) return;
    if (!isFinite(d) || d < 0) d = 0;
    var now = Date.now();
    if (!force && now - lastDlProgSave < 10000) return;
    lastDlProgSave = now;
    var m = dlProgMap();
    m[dlCurId] = { p: Math.round(p * 10) / 10, d: Math.round(d * 10) / 10, t: now };
    var keys = Object.keys(m);
    if (keys.length > DL_PROG_MAX){
      keys.sort(function(a, b){
        return ((m[a] && m[a].t) ? m[a].t : 0) - ((m[b] && m[b].t) ? m[b].t : 0);
      });
      for (var i = 0; i < keys.length - DL_PROG_MAX; i++) delete m[keys[i]];
    }
    lsSet(DL_PROG_KEY, m);
  }
  /* 删除任务时清掉它的进度记录 */
  function dlProgClear(id){
    if (!id) return;
    var m = dlProgMap();
    if (m[id]){ delete m[id]; lsSet(DL_PROG_KEY, m); }
  }


  function dlBridge(){
    return window.AndroidDL || null;
  }
  function dlSupported(){
    return !!dlBridge();
  }
  function dlFind(id){
    if (!dlTasks) return null;
    for (var i = 0; i < dlTasks.length; i++) if (dlTasks[i].id === id) return dlTasks[i];
    return null;
  }
  function dlFmtSize(b){
    b = Number(b) || 0;
    if (b < 1024) return b + 'B';
    if (b < 1048576) return (b / 1024).toFixed(1) + 'K';
    if (b < 1073741824) return (b / 1048576).toFixed(1) + 'M';
    return (b / 1073741824).toFixed(2) + 'G';
  }
  /* 下载失败：原因进错误日志，界面只显示通用文案。
     去重表 = 任务 id → 已记录的失败原因。
     b87：原来是「id\0原因」拼键 + 每次渲染遍历整张表做前缀匹配，
     渲染每张卡都扫一遍全表；改成按 id 直接命中，O(1)。
     任务重新跑起来（非 err 态）时删掉该 id，否则第二次失败会被误判为「已记过」。 */
  var dlErrLogged = {};
  __store.def('dlErrLogged', 'download', dlErrLogged, function(){ return dlErrLogged; }, function(v){ dlErrLogged = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  function dlErrLogSync(t){
    if (!t || !t.id) return;
    if (t.state !== 'err'){
      if (dlErrLogged[t.id]) delete dlErrLogged[t.id];
      return;
    }
    var reason = String(t.err || '').trim();
    if (!reason) return;
    if (dlErrLogged[t.id] === reason) return;   /* 同一任务同一原因只记一次 */
    dlErrLogged[t.id] = reason;
    elogAdd('dl', '下载失败：' + (t.title || '未命名') + ' — ' + reason,
      'id=' + t.id + (t.url ? (' | url=' + t.url) : ''));
  }

  /* 操作结果提示（b75）：我的页（下载缓存 / 本地详情）用浮层，其它页仍用影视首页状态条。
     传 isErr=true 表示失败（红色底），文案与原来完全一致，只是换了可见位置。 */
  var dlNoticeTm = 0;
  function dlNotice(msg, isErr){
    if (!msg) return;
    if (mineNav !== 'dl' && mineNav !== 'dldetail'){ setStatus(msg, !!isErr); return; }
    var el = document.getElementById('dlNotice');
    if (!el){
      el = document.createElement('div');
      el.id = 'dlNotice';
      el.className = 'dln';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.className = 'dln show' + (isErr ? ' err' : '');
    if (dlNoticeTm) clearTimeout(dlNoticeTm);
    dlNoticeTm = setTimeout(function(){
      dlNoticeTm = 0;
      el.className = 'dln' + (isErr ? ' err' : '');
    }, 2800);
  }

  function dlRefresh(){
    var br = dlBridge();
    __store.set('dlTasks', []);
    if (!br) return;
    try {
      var j = JSON.parse(br.list() || '{}');
      if (j && j.tasks && j.tasks.length) __store.set('dlTasks', j.tasks);
    } catch (e) { __store.set('dlTasks', []); }
    /* 刚从列表删掉的任务，原生索引可能还没落盘完成：回读时同样按 dlGone 剔除，
       保证「删了就不会被下一次对账插回」 */
    if (!dlGone) dlGone = {};   /* 早期调用时变量提升还是 undefined */
    var keep = [];
    for (var i = 0; i < dlTasks.length; i++){
      if (!dlGone[dlTasks[i].id]) keep.push(dlTasks[i]);
    }
    __store.set('dlTasks', keep);
    /* 镜像整体换过：兄弟索引必须失效，否则新拉到的任务查不到同集兄弟 */
    __store.set('dlSibMap', null);
    dlGroupsInvalidate();
    /* 走到这里说明原生已经回过一次真值：之后的空列表就是真的没内容，
       不该再画骨架（否则「确实没有已下载」时永远停在骨架动画上） */
    dlLoadedOnce = true;
  }

  /* 回读 + 立即重绘（b74）：凡是「原生侧刚改过任务状态」的路径都必须走这里。
     只调 dlRefresh() 只更新 dlTasks 这个内存镜像，列表 DOM 一点不动，
     表现为「点了按钮页面没反应，退出下载页再进来才变」。
     b72 的「全部修复」「合并重复」以及批量缓存完成回调都踩了这个坑。 */
  function dlRefreshView(){
    dlRefresh();
    if (mineNav === 'dl' || mineNav === 'dldetail'){ dlRedrawView(); }
    else { dlSyncHead(); }
    dlRenderBadge();
  }

  function dlCounts(){
    var done = 0, run = 0, running = 0;
    /* var 提升但赋值在本段脚本下方，早期调用（菜单徽标）必须防空 */
    if (!dlTasks) return { done: 0, run: 0, running: 0, groups: 0 };
    for (var i = 0; i < dlTasks.length; i++){
      var st = dlTasks[i].state;
      if (st === 'done'){ done++; }
      else {
        /* 「下载中」页的数字 = 该页条目数（暂停/失败/等待同样列在这一页，
           只数 run 会让数字小于列表长度，看起来像漏了任务） */
        run++;
        if (st === 'run') running++;
      }
    }
    /* 「已下载」页的数字 = 该页条目数 = 同名影片聚合后的合集卡张数
       （一季 12 集在列表里只有一张卡，数字若按集数算会和肉眼所见对不上） */
    return { done: done, run: run, running: running, groups: dlGroups().order.length };
  }
  /* 「我的」菜单徽标：只显示真正在跑的任务数，静默时不占位 */
  function dlRenderBadge(){
    var el = document.getElementById('dnavDlN');
    if (!el) return;
    var c = dlCounts();
    el.textContent = c.running > 0 ? (c.running + ' 个下载中') : '';
  }

  function dlCover(t){
    var pic = (t.pic || '') + '';
    if (!/^https?:\/\//i.test(pic)) return '<div class="hcover">' + icon('download') + '</div>';
    return '<div class="hcover"><img src="' + esc(pic) + '" referrerpolicy="no-referrer" ' +
      'loading="lazy" decoding="async" ' +
      'onerror="this.style.display=\'none\'"></div>';
  }

  /* 图标（内联 SVG，跟随按钮 currentColor） */
  var DL_ICO_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
  var DL_ICO_PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
  var DL_ICO_DEL = '<svg viewBox="0 0 24 24"><path d="M9 3h6l1 2h4v2H4V5h4l1-2zm-3 6h12l-1 12H7L6 9z"/></svg>';
  var DL_ICO_TICK = '<svg viewBox="0 0 24 24"><path d="M9.6 16.2 5.4 12 4 13.4l5.6 5.6L20.4 7.8 19 6.4z"/></svg>';

  /* 集号提取。没有可靠集号时返回 -1（排最后，保持原顺序）。
     b111：必须与 Java 侧 DlEp.episodeNumber 保持同一套规则，否则本地连播会判错：
       · 旧实现取「第一个数字串」，'2019.06.12' 与 '2019.07.02' 都得到 2019，
         于是 plNextInfo() 认为没有下一集，播完提示「当前线路已播完」——
         实际后面还有集。日期型标签（综艺/纪录片）会成片触发这个问题。
       · 现在先认日期（YYYYMMDD 当集号），再认显式集号模式，最后才退回最长数字串。 */
  var DL_EP_DATE = /(?:^|\D)(\d{4})[-\/._](\d{1,2})[-\/._](\d{1,2})(?!\d)/;
  var DL_EP_PATTERNS = [
    /s\s*\d{1,2}\s*e\s*(\d{1,4})/i,          /* S01E03 */
    /第\s*(\d{1,4})\s*[集话話期]/,              /* 第3集 */
    /ep\.?\s*(\d{1,4})/i,                     /* EP03 */
    /(?:^|[^a-z0-9])e\s*(\d{1,4})(?!\d)/i,    /* E03 */
    /(?:^|[-/.\d\s])(\d{1,4})\s*[集话話期]/,   /* 3集 */
    /^\s*(\d{1,4})\s*$/                        /* 纯数字 */
  ];
  function dlEpNum(ep){
    var s = String(ep == null ? '' : ep).trim();
    if (!s) return -1;
    /* ① 日期型：拼成 YYYYMMDD 直接比较，保证 2019.06.12 < 2019.07.02 */
    var dm = s.match(DL_EP_DATE);
    if (dm){
      var y = parseInt(dm[1], 10), mo = parseInt(dm[2], 10), dd = parseInt(dm[3], 10);
      if (mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31){
        return y * 10000 + mo * 100 + dd;
      }
    }
    /* ② 显式集号：按可信度从高到低，先命中先用 */
    for (var i = 0; i < DL_EP_PATTERNS.length; i++){
      var m = s.match(DL_EP_PATTERNS[i]);
      if (m){
        var v = parseInt(m[1], 10);
        if (v > 0) return v;
      }
    }
    /* ③ 兜底：最长数字串（'第1024集 1080P' 这类混合标签） */
    var best = -1, bestLen = 0;
    var all = s.match(/\d+/g) || [];
    for (var k = 0; k < all.length; k++){
      var t = all[k].replace(/^0+/, '');
      var l = t.length || 1;
      if (l > bestLen || (l === bestLen && parseInt(all[k], 10) > best)){
        bestLen = l;
        best = parseInt(all[k], 10);
      }
    }
    return best;
  }

  /* 已下载列表：按影片名聚合（同一部影片的多集归到一张合集卡） */
  /* dlGroups 的缓存（b87）：一次「进页 + 同步头部数字」的流程里它会被调 3 次
     （renderDlCenter → dlCounts、dlRenderLists、dlSyncHead），
     每次都要重新分组 + 每组按集号排序。任务一多，这三遍是纯浪费。
     JS 单线程，渲染周期内不会有事件插进来改 dlTasks，所以一份缓存足够；
     dlTasks 有任何变动（对账/事件推进度/删除）就置空失效。 */
  var dlGroupsCache = null;
  __store.def('dlGroupsCache', 'download', dlGroupsCache, function(){ return dlGroupsCache; }, function(v){ dlGroupsCache = v; });

  function dlGroupsInvalidate(){
    __store.set('dlGroupsCache', null);
  }

  function dlGroups(){
    if (dlGroupsCache) return dlGroupsCache;
    var order = [], map = {};
    if (!dlTasks) return { order: order, map: map };
    for (var i = 0; i < dlTasks.length; i++){
      var t = dlTasks[i];
      if (!t || t.state !== 'done') continue;
      var nm = String(t.title || '未命名');
      if (!map[nm]){ map[nm] = []; order.push(nm); }
      map[nm].push(t);
    }
    /* 合集内剧集按集号升序（第一集在最前）：索引顺序是「下载先后」，
       用户补下第 3 集后它会排到末尾，直接渲染就会出现 1、2、4、5、3 这种乱序 */
    for (var k = 0; k < order.length; k++){
      map[order[k]].sort(function(a, b){
        var na = dlEpNum(a.ep), nb = dlEpNum(b.ep);
        if (na !== nb) return na - nb;
        var sa = String(a.ep || ''), sb = String(b.ep || '');
        return sa < sb ? -1 : (sa > sb ? 1 : 0);
      });
    }
    __store.set('dlGroupsCache', { order: order, map: map });
    return dlGroupsCache;
  }

  function dlGroupSize(list){
    var n = 0;
    for (var i = 0; i < list.length; i++){
      n += Number(list[i].total) || Number(list[i].done) || 0;
    }
    return n;
  }

  /* 合集副标题：集名摘要 + 类型 + 源名称（老任务无 src 回退线路名）
     noEps=true 时省掉最前面的「第1集 / 第2集 …」摘要 —— 凡是卡片附近已经有独立
     剧集信息的地方都该省掉：本地详情页下面有整块剧集按钮列表（b69）；「已下载」
     列表卡右侧已有「N 集」计数、点进去就是完整剧集列表（b70）。 */
  function dlGroupSub(list, noEps){
    var t0 = list[0] || {};
    var kindName = (t0.kind === 'hls') ? 'HLS' : '直链';
    var fromName = t0.src ? String(t0.src) : (t0.line ? String(t0.line) : '');
    var eps = [];
    if (!noEps){
      for (var i = 0; i < list.length && i < 3; i++){
        if (list[i].ep) eps.push(String(list[i].ep));
      }
    }
    var epTxt = eps.length ? (eps.join(' / ') + (list.length > eps.length ? ' …' : '')) : '';
    /* 同集多来源（b72）：同一集在不同线路各缓存了一份 */
    var dp = dlDupEpCount(list);
    return (epTxt ? (epTxt + ' · ') : '') + kindName + (fromName ? (' · ' + fromName) : '') +
      (dp ? (' · 同集多源 ' + dp) : '');
  }

  /* 已下载合集卡：点进去是「本地详情页」，编辑态改为选中
     副标题只留「类型 · 源名」，不再带「第1集 / 第2集 …」摘要（b70）：卡片右侧已有
     「N 集」计数，点进去就是按集排列的完整列表，两处重复显示集名没有信息量。 */
  function dlGroupHtml(name, list){
    var key = 'g:' + name;
    var sel = !!dlSel[key];
    var h = '<div class="hitem' + (dlEdit && sel ? ' sel' : '') + '" data-dlgroup="' + esc(name) + '">';
    if (dlEdit) h += '<span class="dlck' + (sel ? ' on' : '') + '">' + DL_ICO_TICK + '</span>';
    h += dlCover(list[0] || {});
    h += '<div class="hinfo"><div class="hname">' + esc(name) +
         (list.length > 1 ? ('<span class="hcnt">' + list.length + ' 集</span>') : '') + '</div>';
    /* b76：合集里混着「索引重建后恢复」的条目时在副标题点出来，
       用户点进去前就知道这些条目信息可能不全，而不是等看到怪名字才发现。 */
    var recN = 0;
    for (var ri = 0; ri < list.length; ri++){ if (list[ri].rec) recN++; }
    h += '<div class="hmeta">' + esc(dlGroupSub(list, true)) +
         (recN ? (' · <span class="rec">恢复 ' + recN + ' 集</span>') : '') + '</div>';
    h += '<div class="hstate"><span class="ok">已缓存</span><span class="hpct-t">' +
         dlFmtSize(dlGroupSize(list)) + '</span></div>';
    h += '</div>';
    if (!dlEdit) h += '<div class="harrow">' + icon('chevron-right') + '</div>';
    h += '</div>';
    return h;
  }

  /* ==================== 渲染节流与局部更新（b87）====================

     背景：进度事件由原生按「每任务 400ms 一条」推送，5 个任务并发时前端
     每秒要处理 12.5 条；而原来的实现是每条都 dlRenderLists() 整块
     innerHTML 重建（含封面图重新解码、滚动位置硬恢复、事件委托重建），
     老手机上表现为「下载中的时候随便点什么都发涩」。

     改法：事件只改内存镜像并登记「待刷」，同一帧内的多条合并成一次；
     纯进度（状态没变、卡片已存在）只改百分比/进度条这几个文本节点，
     只有结构真变了（新增卡片、状态迁移、删除）才整块重建。
     ================================================================ */

  /** 待刷队列：full=需要整块重建，ids=只更新这些任务的进度。 */
  var dlPaint = { full: false, ids: {} };
  __store.def('dlPaint', 'ui', dlPaint, function(){ return dlPaint; }, function(v){ dlPaint = v; });  /* 容器：属性写点直接操作原对象，整体替换少见 */
  var dlPaintScheduled = false;
  /** 上次整块重建的时刻：两次全量重建之间至少隔这么久，避免批量状态变更打成一串。 */
  var dlLastFullPaint = 0;
  var DL_FULL_MIN_GAP = 200;

  /* 兄弟任务索引：一次渲染只建一次，避免每张卡片都全表扫（原来 O(n²)）。
     dlTasks 一变就置空，下次用到时懒建。 */
  var dlSibMap = null;
  __store.def('dlSibMap', 'download', dlSibMap, function(){ return dlSibMap; }, function(v){ dlSibMap = v; });

  function dlSibIdxBuild(){
    var m = {};
    if (dlTasks){
      for (var i = 0; i < dlTasks.length; i++){
        var o = dlTasks[i];
        if (!o || o.state === 'err') continue;
        var k = (o.title || '') + '\u0000' + dlEpKeyOf(o);
        if (!m[k]) m[k] = [];
        m[k].push(o);
      }
    }
    __store.set('dlSibMap', m);
    return m;
  }

  /** 下载页当前是否可见（不可见时不需要重建列表，只同步顶部数字）。 */
  function dlVisible(){
    return mineNav === 'dl' && curTab === 'mine';
  }

  function dlTaskById(id){
    if (!dlTasks) return null;
    for (var i = 0; i < dlTasks.length; i++) if (dlTasks[i].id === id) return dlTasks[i];
    return null;
  }

  function dlScheduleFull(){
    dlPaint.full = true;
    dlSchedulePaint();
  }

  function dlScheduleProgress(id){
    if (!id) return;
    dlPaint.ids[id] = 1;
    dlSchedulePaint();
  }

  function dlSchedulePaint(){
    if (dlPaintScheduled) return;
    dlPaintScheduled = true;
    /* rAF：一帧最多刷一次；页面不可见时 rAF 会被节流，正好省掉无用渲染 */
    requestAnimationFrame(function(){
      dlPaintScheduled = false;
      dlFlushPaint();
    });
  }

  function dlFlushPaint(){
    if (dlPaint.full){
      var wait = DL_FULL_MIN_GAP - (Date.now() - dlLastFullPaint);
      if (wait > 0){
        /* 全量重建还在冷却：推迟到冷却结束，期间的进度更新一并合并 */
        dlPaintScheduled = true;
        setTimeout(function(){ dlPaintScheduled = false; dlFlushPaint(); }, wait);
        return;
      }
      dlPaint.full = false;
      dlPaint.ids = {};
      dlLastFullPaint = Date.now();
      dlRenderBadge();
      if (dlVisible()) dlRenderLists();
      else dlSyncHead();
      return;
    }
    var ids = dlPaint.ids;
    dlPaint.ids = {};
    var any = false;
    for (var id in ids){ any = true; break; }
    if (!any) return;
    dlRenderBadge();
    if (!dlVisible()){ dlSyncHead(); return; }
    for (var k in ids){
      var t = dlTaskById(k);
      /* 卡片找不到（比如刚被删/刚切页）就退回整块重建，保证界面一致 */
      if (!t || !dlPatchItem(t)){ dlScheduleFull(); return; }
    }
  }

  /* 进度条百分比（原生给的 percent 优先；HLS 任务缺失时用分片数兜底） */
  function dlPctOf(t){
    var pct = Number(t.percent) || 0;
    if (!pct && t.kind === 'hls' && Number(t.segTotal) > 0){
      pct = Math.floor((Number(t.segDone) || 0) * 100 / Number(t.segTotal));
    }
    if (pct < 0) pct = 0;
    if (pct > 100) pct = 100;
    return pct;
  }

  /* 进度行文案：百分比 / 已下 / 总量 / 实时速度 */
  function dlSzTxtOf(t, pct){
    var szTxt = pct + '% · ' + dlFmtSize(t.done);
    if (Number(t.total) > 0) szTxt += ' / ' + dlFmtSize(t.total);
    var sp = Number(t.speed) || 0;
    if (sp > 0 && t.state === 'run') szTxt += ' · ' + dlFmtSize(sp) + '/s';
    return szTxt;
  }

  /**
   * 只更新一张「下载中」卡片的进度节点。
   *
   * @return true=已就地更新；false=找不到卡片或结构不符，调用方应整块重建
   */
  function dlPatchItem(t){
    var p0 = document.getElementById('dlPage0');
    var p1 = document.getElementById('dlPage1');
    var root = p1 || p0;
    if (!root) return false;
    var node = null;
    var all = root.querySelectorAll('.hitem[data-dlid]');
    for (var i = 0; i < all.length; i++){
      if (all[i].getAttribute('data-dlid') === t.id){ node = all[i]; break; }
    }
    if (!node) return false;
    var bar = node.querySelector('.hprog i');
    var pctEl = node.querySelector('.hpct-t');
    if (!bar || !pctEl) return false;
    var pct = dlPctOf(t);
    bar.style.width = pct + '%';
    pctEl.textContent = dlSzTxtOf(t, pct);
    /* 状态文案：下载中/已暂停/失败 之间切换时也要跟着变
       （暂停事件走的是全量重建，这里只是兜住迟到的事件顺序） */
    var stEl = node.querySelector('.hstate span');
    if (stEl){
      var want;
      if (t.state === 'err'){ want = '下载失败，请重试'; stEl.className = 'bad'; }
      else if (t.state === 'pause'){ want = '已暂停'; stEl.className = ''; }
      else { want = '下载中'; stEl.className = 'run'; }
      if (stEl.textContent !== want) stEl.textContent = want;
    }
    return true;
  }

  /* 下载中卡片：进度一律显示百分比（不再显示分片数），操作按钮改图标 */
  function dlItemHtml(t){
    var pct = dlPctOf(t);
    var kindName = (t.kind === 'hls') ? 'HLS' : '直链';
    /* 来源名（b62）：优先用源名称，老任务没有 src 字段就回退显示线路名 */
    var fromName = t.src ? String(t.src) : (t.line ? String(t.line) : '');
    var epTxt = dlEpLabel(t);
    /* 失败原因进日志（去重）；非 err 态顺带清键，保证下次失败仍能记录 */
    dlErrLogSync(t);
    /* 同集另有来源（b72）：同名同集在别的线路也缓存了一份，这里明确标出来，
       免得用户以为「同名的两条任务」是重复垃圾 */
    var sibN = dlSibs(t).length;
    var sub = (epTxt ? (epTxt + ' · ') : '') + kindName + (fromName ? (' · ' + fromName) : '') +
              (sibN ? (' · 同集另有 ' + sibN + ' 个来源') : '');
    var sel = !!dlSel[t.id];
    var h = '<div class="hitem' + (dlEdit && sel ? ' sel' : '') + '" data-dlid="' + esc(t.id) + '">';
    if (dlEdit) h += '<span class="dlck' + (sel ? ' on' : '') + '">' + DL_ICO_TICK + '</span>';
    h += dlCover(t);
    h += '<div class="hinfo"><div class="hname">' + esc(t.title || '未命名') + '</div>';
    h += '<div class="hmeta">' + esc(sub) + '</div>';
    h += '<div class="hprog"><i style="width:' + pct + '%"></i></div>';
    var stTxt;
    if (t.state === 'err'){
      /* 用户只看通用文案，具体原因进错误日志（dlErrLogOnce 内部去重，同一任务同一原因只记一次） */
      stTxt = '<span class="bad">下载失败，请重试</span>';
    } else if (t.state === 'pause'){
      stTxt = '<span>已暂停</span>';
    } else {
      stTxt = '<span class="run">下载中</span>';
    }
    /* 百分比 + 已下 / 总长 + 实时速度 */
    var szTxt = dlSzTxtOf(t, pct);
    h += '<div class="hstate">' + stTxt + '<span class="hpct-t">' + szTxt + '</span></div>';
    h += '</div>';
    if (!dlEdit){
      h += '<div class="hacts">';
      if (t.state === 'run' || t.state === 'wait'){
        h += '<button class="hbtn ico" type="button" data-dlact="pause" aria-label="暂停">' +
             DL_ICO_PAUSE + '</button>';
      } else {
        h += '<button class="hbtn ico pri" type="button" data-dlact="resume" aria-label="继续">' +
             DL_ICO_PLAY + '</button>';
      }
      h += '<button class="hbtn ico del" type="button" data-dlact="del" aria-label="删除">' +
           DL_ICO_DEL + '</button>';
      h += '</div>';
    }
    h += '</div>';
    return h;
  }

  /* 重画两页（进度推送会高频触发）：各页自己滚，重绘前后保住滚动位置，列表不会跳回顶部 */
  /* 骨架占位（b87）：n 张假卡片，样式与真实卡片同高，避免数据到达时列表高度跳变 */
  function dlSkeletonHtml(n){
    var h = '';
    for (var i = 0; i < n; i++){
      h += '<div class="hsk"><div class="skcover"></div><div class="skbody">' +
           '<div class="skline w1"></div><div class="skline w2"></div></div></div>';
    }
    return h;
  }

  /** 是否还没完成过第一次从原生的对账（冷启动首次进下载页）。
      此时列表为空不代表「没有内容」，画骨架而不是画「还没有已下载的内容」。 */
  var dlLoadedOnce = false;

  /** 单帧最多渲染多少张卡片：超出的部分留到下一帧追加，避免长列表卡住主线程。 */
  var DL_PAGE_CHUNK = 30;
  /** 分批渲染的令牌：每次整块重建自增，旧批次发现令牌变了就自行放弃。 */
  var dlRenderSeq = 0;

  function dlRenderLists(){
    var p0 = document.getElementById('dlPage0');
    var p1 = document.getElementById('dlPage1');
    if (!p0 || !p1) return;
    /* b87：一次渲染只建一次「同作品同集」索引，卡片里查表而不是全表扫 */
    dlSibIdxBuild();
    var k0 = p0.scrollTop, k1 = p1.scrollTop;
    var runList = [];
    for (var i = 0; i < dlTasks.length; i++){
      if (dlTasks[i].state !== 'done') runList.push(dlTasks[i]);
    }
    if (!dlSupported()){
      setHtml(p0, '<div class="dempty">当前版本不支持下载缓存</div>', '19-download:609');
      setHtml(p1, '', '19-download:610');
      dlSyncHead();
      return;
    }
    /* 已下载：同名影片聚合成一张合集卡 */
    var g = dlGroups();
    var seq = ++dlRenderSeq;
    if (!g.order.length){
      /* 冷启动首次进入：还在等原生返回，画骨架；真没内容才是空态文案 */
      setHtml(p0, dlLoadedOnce
        ? '<div class="dempty">还没有已下载的内容<br>在影视详情页点「下载」即可离线保存</div>'
        : dlSkeletonHtml(4), '19-download:619');
    } else {
      /* 分批：首批同步出，其余按帧追加。老手机上一次性拼 100 张卡的 HTML
         并解析布局，单帧能到几百毫秒，表现为「进页面卡一下」。 */
      var first = Math.min(g.order.length, DL_PAGE_CHUNK);
      var h0 = '';
      for (var a = 0; a < first; a++) h0 += dlGroupHtml(g.order[a], g.map[g.order[a]]);
      setHtml(p0, h0, '19-download:628');
      if (g.order.length > first) dlAppendChunk(p0, g, 'group', first, seq, 0);
    }
    if (!runList.length){
      setHtml(p1, dlLoadedOnce
        ? '<div class="dempty">没有正在下载的任务</div>'
        : dlSkeletonHtml(2), '19-download:632');
    } else {
      var first1 = Math.min(runList.length, DL_PAGE_CHUNK);
      var h1 = '';
      for (var b = 0; b < first1; b++) h1 += dlItemHtml(runList[b]);
      setHtml(p1, h1, '19-download:639');
      if (runList.length > first1) dlAppendChunk(p1, runList, 'item', first1, seq, 1);
    }
    /* 分批写在后面几帧才发生，滚动位置只恢复一次（否则会和用户滚动打架） */
    p0.scrollTop = k0;
    p1.scrollTop = k1;
    dlSyncHead();
  }

  /**
   * 追加一批卡片（下一帧执行，最多 DL_PAGE_CHUNK 张）。
   *
   * @param page  目标容器
   * @param src   数据源：type=group 时是 dlGroups() 结果，type=item 时是任务数组
   * @param seq   渲染令牌：期间又发生一次整块重建就作废本批次
   */
  function dlAppendChunk(page, src, type, from, seq, which){
    var later = (which === 0) ? 0 : 1;
    requestAnimationFrame(function(){
      if (seq !== dlRenderSeq) return;                 /* 已被新的渲染取代 */
      if (dlTab !== later) return;                     /* 用户已切到另一页 */
      var total = (type === 'group') ? src.order.length : src.length;
      var end = Math.min(from + DL_PAGE_CHUNK, total);
      var h = '';
      if (type === 'group'){
        for (var i = from; i < end; i++) h += dlGroupHtml(src.order[i], src.map[src.order[i]]);
      } else {
        for (var j = from; j < end; j++) h += dlItemHtml(src[j]);
      }
      var frag = document.createElement('div');
      setHtml(frag, h, '19-download:669');
      while (frag.firstChild) page.appendChild(frag.firstChild);
      if (end < total) dlAppendChunk(page, src, type, end, seq, which);
    });
  }


  /* tab 数字 / 顶栏「编辑」显隐 / 底部操作条：增删和进度都会改它们，统一在这里刷 */
  function dlSyncHead(){
    var c = dlCounts();
    var n0 = document.querySelector('#dlTabs button[data-tab="0"] .n');
    var n1 = document.querySelector('#dlTabs button[data-tab="1"] .n');
    if (n0) n0.textContent = c.groups;
    if (n1) n1.textContent = c.run;
    /* b75：体检按钮与编辑按钮必须「同一条件、同一处刷新」——当前页没有条目时，
       既没有可编辑的对象，也没有可体检的对象。以前体检按钮是恒显示的，列表空了
       它还在，点进去只会得到「没有需要处理的任务」，和旁边已经隐藏的「编辑」不一致。 */
    var cnt = (mineNav === 'dldetail')
      ? dlDetPageKeys().length
      : ((dlTab === 0) ? c.groups : c.run);
    var eb = document.getElementById('dlEdit');
    if (eb){
      eb.hidden = (cnt <= 0);
      eb.textContent = dlEdit ? '完成' : '编辑';
      if (dlEdit) eb.classList.add('on'); else eb.classList.remove('on');
    }
    var cb = document.getElementById('dlCheck');
    if (cb) cb.hidden = (cnt <= 0);
    var foot = document.getElementById('dlFoot');
    if (foot){
      if (dlEdit){
        var selN = dlSelCount();
        var allOn = dlSelAllOn();
        setHtml(foot, '<button type="button" id="dlSelAll"' + (allOn ? ' class="pri"' : '') + '>' +
            (allOn ? '取消全选' : '全选') + '</button>' +
          '<button type="button" id="dlDelSel" class="danger"' + (selN ? '' : ' disabled') + '>全部删除' +
            (selN ? ('(' + selN + ')') : '') + '</button>', '19-download:702');
        foot.hidden = false;
      } else if (mineNav === 'dl' && dlTab === 1 && c.run > 0){
        /* 「全部暂停 / 全部开始」只属于下载缓存页的「下载中」页，别的视图不能出现 */
        setHtml(foot, '<button type="button" id="dlPauseAll">全部暂停</button>' +
          '<button type="button" id="dlResumeAll" class="pri">全部开始</button>', '19-download:709');
        foot.hidden = false;
      } else {
        setHtml(foot, '', '19-download:713');
        foot.hidden = true;
      }
    }
    dlRenderBadge();
  }

  /* ---------- 编辑模式：多选 / 全选 / 全部删除 ---------- */

  function dlSelCount(){
    var n = 0;
    for (var k in dlSel){ if (dlSel[k]) n++; }
    return n;
  }

  /* 当前页可选的键：已下载 = 'g:影片名'（一张合集卡整体），下载中 = 任务 id */
  function dlPageKeys(){
    var arr = [];
    if (dlTab === 0){
      var g = dlGroups();
      for (var i = 0; i < g.order.length; i++) arr.push('g:' + g.order[i]);
    } else {
      for (var j = 0; j < dlTasks.length; j++){
        if (dlTasks[j].state !== 'done') arr.push(dlTasks[j].id);
      }
    }
    return arr;
  }

  /* ===== 本地详情页线路分类（b75）=====
     同一部影片可能在不同线路各缓存了一份，分组键 = 源名 + 线路名。
     顺序按「首次出现」保持稳定，避免每次重绘线路条跳位。 */
  function dlDetLines(list){
    var order = [], map = {};
    list = list || [];
    for (var i = 0; i < list.length; i++){
      var t = list[i];
      var k = String(t.src || '') + '\u0001' + String(t.line || '');
      if (!map[k]){
        map[k] = { key: k, src: String(t.src || ''), line: String(t.line || ''), items: [] };
        order.push(k);
      }
      map[k].items.push(t);
    }
    var out = [];
    for (var j = 0; j < order.length; j++) out.push(map[order[j]]);
    return out;
  }

  /* 线路显示名：优先线路名，其次源名，都没有就是「默认线路」（老任务）
     同源多线路时线路名已够区分；线路名相同但源不同的情况用「源名 · 线路名」 */
  function dlDetLineName(g, dup){
    if (!g) return '默认线路';
    var ln = g.line || '';
    var sn = g.src || '';
    if (ln && sn && dup) return sn + ' · ' + ln;
    return ln || sn || '默认线路';
  }

  /* 当前选中的线路分组；dlDetLine 失效（该线路的集被删空）时回落到第一条 */
  function dlDetCurGroup(){
    var all = dlGroups().map[dlDetailName] || [];
    var lines = dlDetLines(all);
    for (var i = 0; i < lines.length; i++){
      if (lines[i].key === dlDetLine) return lines[i];
    }
    return lines.length ? lines[0] : null;
  }

  function dlDetCurItems(){
    var g = dlDetCurGroup();
    return g ? g.items : [];
  }

  /* 本地详情页可选的键：当前线路下每个剧集任务的 id（一集一个键，可单独勾选删除）。
     b69：与下载缓存页「已下载」的 'g:影片名' 整卡键不同，这里必须精确到集。
     b75：只取「当前选中的线路」，否则全选/全部删除会连带删掉别的线路的缓存。 */
  function dlDetPageKeys(){
    var arr = [];
    var list = dlDetCurItems();
    for (var i = 0; i < list.length; i++) arr.push(list[i].id);
    return arr;
  }

  function dlSelAllOn(){
    var keys = (mineNav === 'dldetail') ? dlDetPageKeys() : dlPageKeys();
    if (!keys.length) return false;
    for (var i = 0; i < keys.length; i++){ if (!dlSel[keys[i]]) return false; }
    return true;
  }

  /* 重绘当前下载相关视图（b301）。
     本地详情页不再renderMineBody()整页重建 —— 那是「操作时闪烁」的根源：
       每次勾选一格，整个 mineBody 被 setHtml 换掉，
       浏览器要先清空再重排全部节点，肉眼看到的就是一下白闪；
       同时 .detail 的滚动位置、封面图的重新加载也会跟着抖。
     现在改为「就地改状态」：只翻转按钮的 class / 复选框显隐，
     不动 DOM 结构，无重排、无闪烁、滚动位置天然保持。 */
  function dlRedrawView(){
    if (mineNav === 'dldetail'){ dlRefreshDetailSelection(); return; }
    dlRenderLists();
  }

  /* 只同步本地详情页的选中态与底栏文案，不重建 DOM（b301）。 */
  function dlRefreshDetailSelection(){
    var box = mineBodyEl && mineBodyEl.querySelector('.epgrid');
    if (box){
      var btns = box.querySelectorAll('[data-dlplay]');
      for (var i = 0; i < btns.length; i++){
        var id = btns[i].getAttribute('data-dlplay');
        var on = !!dlSel[id];
        btns[i].classList.toggle('sel', on);
        var ck = btns[i].querySelector('.dlck');
        if (ck) ck.classList.toggle('on', on);
      }
    }
    /* 底栏的「全选 / 全部删除(N)」文案随之更新 */
    dlSyncHead();
  }

  function dlToggleEdit(){
    dlEdit = !dlEdit;
    __store.set('dlSel', {});
    /* b303：编辑态切换必须整页重建。
       我上一版把它也接到 dlRefreshDetailSelection()（只改 class），
       结果「编辑」按钮的文案停在「编辑」不会变「完成」，
       勾选框也没出现、底栏不显示 —— 因为这些都只在生成 HTML 时决定，
       局部改 class 改不出来。
       这里保留整页重建：它是低频操作（用户点一次），
       真正高频的「勾选某一集」仍走 dlRefreshDetailSelection（不闪）。 */
    renderMineBody();
  }

  function dlToggleSel(key){
    if (!key) return;
    if (dlSel[key]) delete dlSel[key]; else dlSel[key] = 1;
    dlRedrawView();
  }

  function dlToggleSelAll(){
    if (dlSelAllOn()){
      __store.set('dlSel', {});
    } else {
      __store.set('dlSel', {});
      var keys = (mineNav === 'dldetail') ? dlDetPageKeys() : dlPageKeys();
      for (var i = 0; i < keys.length; i++) dlSel[keys[i]] = 1;
    }
    dlRedrawView();
  }

  /* 选中键 → 真实任务 id（已下载的一个键对应整部影片的多集） */
  function dlSelToIds(){
    var ids = [], k;
    var g = dlGroups();
    for (k in dlSel){
      if (!dlSel[k]) continue;
      if (k.indexOf('g:') === 0){
        var arr = g.map[k.substring(2)] || [];
        for (var i = 0; i < arr.length; i++) ids.push(arr[i].id);
      } else {
        ids.push(k);
      }
    }
    return ids;
  }

  /* 删除：先把本地镜像摘掉再重绘（不等原生回调），配合 Java 侧「已删任务不再推事件」，
     卡片立即消失且不会被迟到的 pause/progress 事件插回列表 */
  function dlRemoveIds(ids){
    var br = dlBridge();
    if (!br || !ids || !ids.length) return;
    for (var i = 0; i < ids.length; i++){
      dlGone[ids[i]] = 1;
      dlProgClear(ids[i]);
      delete dlSel[ids[i]];
      for (var j = dlTasks.length - 1; j >= 0; j--){
        if (dlTasks[j].id === ids[i]) dlTasks.splice(j, 1);
      }
    }
    __store.set('dlSibMap', null);
    dlGroupsInvalidate();
    /* b69：按当前视图重绘（下载缓存页画两页 / 本地详情页整页重画，
       删掉剧集后详情页的集数与剧集按钮要立刻同步） */
    dlRedrawView();
    try {
      if (ids.length === 1 && br.remove){
        br.remove(ids[0]);
      } else if (br.removeMany){
        br.removeMany(ids.join(','));
      } else {
        for (var k = 0; k < ids.length; k++) br.remove(ids[k]);
      }
    } catch (e) {}
    /* 稍后回读一次索引对账，确保本地镜像与原生一致 */
    setTimeout(function(){
      dlRefresh();
      if (mineNav === 'dl' || mineNav === 'dldetail') dlRedrawView(); else dlSyncHead();
    }, 300);
  }

  /* 编辑态「全部删除」：确认后退出编辑并批量删 */
  function dlAskRemoveSel(){
    var ids = dlSelToIds();
    if (!ids.length) return;
    var keysN = dlSelCount();
    openDlg('全部删除',
      '<div class="dlp-hint">将删除选中的 ' + keysN + ' 个条目（共 ' + ids.length +
      ' 个缓存文件），此操作不可撤销。<br>删除后如需离线观看须重新下载。</div>',
      { buttons: [
        { t: '取消' },
        { t: '删除', pri: true, side: 'r', fn: function(){
            dlEdit = false;
            __store.set('dlSel', {});
            dlRemoveIds(ids);
          } }
      ] });
  }

  /* ---------- 底部：全部暂停 / 全部开始 ---------- */

  /* 优先调原生批量接口，同时就地改本地镜像状态，按钮与卡片立即正确（不等往返） */
  function dlPauseAll(){
    var br = dlBridge();
    if (!br) return;
    var n = 0, i, t;
    if (br.pauseAll){
      try { br.pauseAll(); } catch (e) {}
      for (i = 0; i < dlTasks.length; i++){
        t = dlTasks[i];
        if (t.state === 'run' || t.state === 'wait'){ t.state = 'pause'; n++; }
      }
    } else {
      for (i = 0; i < dlTasks.length; i++){
        t = dlTasks[i];
        if (t.state === 'run' || t.state === 'wait'){
          try { br.pause(t.id); } catch (e) {}
          t.state = 'pause'; n++;
        }
      }
    }
    dlRenderLists();
    dlNotice(n ? ('已暂停 ' + n + ' 个任务') : '没有正在下载的任务', false);
  }

  function dlResumeAll(){
    var br = dlBridge();
    if (!br) return;
    var n = 0, i, t;
    if (br.resumeAll){
      try { br.resumeAll(); } catch (e) {}
      for (i = 0; i < dlTasks.length; i++){
        t = dlTasks[i];
        if (t.state !== 'done' && t.state !== 'run'){ t.state = 'wait'; n++; }
      }
    } else {
      for (i = 0; i < dlTasks.length; i++){
        t = dlTasks[i];
        if (t.state === 'pause' || t.state === 'err'){
          try { br.resume(t.id); } catch (e) {}
          t.state = 'wait'; n++;
        }
      }
    }
    dlRenderLists();
    dlNotice(n ? ('已开始 ' + n + ' 个任务') : '没有可继续的任务', false);
  }

  function dlSwitchTab(){
    var sw = document.getElementById('dlSwipe');
    /* b70：切页任何路径都要清掉拖动标记，否则 transition:none 会残留，
       下次换页变成硬跳；同时把 transform 写回确定的整页位置。 */
    if (sw) sw.classList.remove('dragging');
    var pages = document.getElementById('dlPages');
    if (pages) pages.style.transform = 'translateX(' + (-dlTab * 50) + '%)';
    var bs = document.querySelectorAll('#dlTabs button');
    for (var i = 0; i < bs.length; i++){
      var on = (Number(bs[i].getAttribute('data-tab')) === dlTab);
      if (on) bs[i].classList.add('on'); else bs[i].classList.remove('on');
    }
  }

  /* b68：切页统一收尾。点按 tab 与左右滑动都必须走这里，否则「编辑」按钮显隐、
     底部操作条（全部暂停/开始、全选/全部删除）会停在上一页的状态。
     另外两页的选中键含义不同（'g:影片名' vs 任务 id），真正换页时必须清空选中，
     否则「全部删除」会删到另一页去。 */
  function dlGoTab(nt){
    nt = (Number(nt) === 1) ? 1 : 0;
    if (nt !== dlTab){
      dlTab = nt;
      __store.set('dlSel', {});
    }
    dlSwitchTab();
    dlSyncHead();
  }

  /* 横向滑动手势：只接管「横向为主」的手势，纵向滚动仍交给页面。
     b70：收尾统一走 settle()，并补上 touchcancel —— 之前只监听 touchend，
     一旦手势被系统接管（边缘返回、下拉通知栏、来电、多指），浏览器只发
     touchcancel 不发 touchend，transform 就停在拖到一半的位置，表现为
     「两页各露一半」卡在中间。另外切页后 320ms 做一次兜底校正，
     把任何来源的错位都拉回目标页。 */
  function dlBindSwipe(){
    var sw = document.getElementById('dlSwipe');
    if (!sw || sw.dataset.dlbound) return;
    sw.dataset.dlbound = '1';
    var sx = 0, sy = 0, dx = 0, lock = 0;

    /* 收尾唯一出口：touchend / touchcancel 都走这里 */
    function settle(cancelled){
      var dragged = (lock === 1);
      var nt = dlTab;
      if (dragged && !cancelled){
        var w = sw.clientWidth || 1;
        if (dx < -w * 0.18 && dlTab === 0) nt = 1;
        else if (dx > w * 0.18 && dlTab === 1) nt = 0;
      }
      lock = 0;
      dx = 0;
      if (nt !== dlTab){
        /* b68：滑动切页与点按 tab 走同一收尾，编辑按钮显隐 / 底部操作条同步刷新 */
        dlGoTab(nt);
      } else {
        /* 没换页（点按列表 / 纵向滚动 / 拖动未过阈值）：只把页面拉回整页位置，
           不重建头部与底部条，避免 touchend 抢在 click 前替换掉按钮节点 */
        dlSwitchTab();
      }
      setTimeout(function(){
        var s = document.getElementById('dlSwipe');
        if (s) s.classList.remove('dragging');
        var pg = document.getElementById('dlPages');
        if (pg){
          var want = 'translateX(' + (-dlTab * 50) + '%)';
          if (pg.style.transform !== want) pg.style.transform = want;
        }
      }, 320);
    }

    sw.addEventListener('touchstart', function(e){
      if (e.touches.length !== 1){ lock = -1; return; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY;
      dx = 0; lock = 0;
    }, { passive: true });
    sw.addEventListener('touchmove', function(e){
      if (lock === -1 || e.touches.length !== 1) return;
      var cx = e.touches[0].clientX - sx;
      var cy = e.touches[0].clientY - sy;
      if (lock === 0){
        if (Math.abs(cx) < 8 && Math.abs(cy) < 8) return;
        lock = (Math.abs(cx) > Math.abs(cy) * 1.2) ? 1 : -1;
        if (lock === 1) sw.classList.add('dragging');
      }
      if (lock !== 1) return;
      /* b70：横向手势自己吃掉，别让 WebView 再当导航手势接管（那会直接 cancel） */
      if (e.cancelable) e.preventDefault();
      dx = cx;
      /* 已在最左/最右页时给阻尼，避免手势「粘手」 */
      if ((dlTab === 0 && dx > 0) || (dlTab === 1 && dx < 0)) dx = dx / 2.6;
      var w = sw.clientWidth || 1;
      var pages = document.getElementById('dlPages');
      if (pages){
        pages.style.transform = 'translateX(' + ((-dlTab * 50) + (dx / w) * 50) + '%)';
      }
    }, { passive: false });
    sw.addEventListener('touchend', function(){ settle(false); }, { passive: true });
    sw.addEventListener('touchcancel', function(){ settle(true); }, { passive: true });
  }

  /* 下载缓存页（「我的」二级视图）：顶栏(含编辑) + 双 tab + 左右滑动两页 + 底部操作条 */
  function renderDlCenter(){
    var c = dlCounts();
    var head = '<div class="subhead"><button class="bk" type="button" id="dlBack">' + icon('back') + '</button>' +
      '<span class="t">下载缓存</span><span style="flex:1 1 auto"></span>' +
      '<button class="dl-edit" type="button" id="dlCheck">体检</button>' +
      '<button class="dl-edit" type="button" id="dlEdit">编辑</button></div>';
    var tabs = '<div class="dl-tabs" id="dlTabs">' +
      '<button type="button" data-tab="0" class="' + (dlTab === 0 ? 'on' : '') + '">已下载<span class="n">' + c.groups + '</span></button>' +
      '<button type="button" data-tab="1" class="' + (dlTab === 1 ? 'on' : '') + '">下载中<span class="n">' + c.run + '</span></button>' +
      '</div>';
    var pages = '<div class="dl-swipe" id="dlSwipe"><div class="dl-pages" id="dlPages" style="transform:translateX(' +
      (-dlTab * 50) + '%)">' +
      '<div class="dl-page" id="dlPage0"></div><div class="dl-page" id="dlPage1"></div></div></div>';
    var foot = '<div class="dl-foot" id="dlFoot" hidden></div>';
    setHtml(mineBodyEl, head + tabs + pages + foot, '20-local:325');
    dlBindSwipe();
    dlRenderLists();
  }

  /* 上次看的那一集（b99）：本地详情页「离线可看 · 无需联网」下面显示「上次看到第N集」。
     为什么不直接拿 dl_prog_v1 反查：某一集播完后它的进度记录会被删掉（b79），
     从进度表反查就会退回到「更早、还没看完」的一集，显示的就不是「上次看的」了。
     所以按作品名额外记一条「最后一次起播的集」，进度只当附注。 */
  var DL_LAST_KEY = 'dl_last_v1';
  var DL_LAST_MAX = 200;
  function dlLastTouch(t){
    if (!t || !t.id) return;
    var nm = String(t.title || '未命名');
    var m = lsGet(DL_LAST_KEY, {});
    if (!m || typeof m !== 'object') m = {};
    m[nm] = { id: String(t.id), t: Date.now(), done: 0 };
    var ks = Object.keys(m);
    if (ks.length > DL_LAST_MAX){
      ks.sort(function(a, b){
        return ((m[a] && m[a].t) ? m[a].t : 0) - ((m[b] && m[b].t) ? m[b].t : 0);
      });
      for (var i = 0; i < ks.length - DL_LAST_MAX; i++) delete m[ks[i]];
    }
    lsSet(DL_LAST_KEY, m);
  }

  /* 某一集播完：b79 会立刻删掉它的进度记录，详情页如果只看进度就会显示成
     「上次看到第2集」而看不出已经看完 —— 所以在 dl_last_v1 上补一个 done 标记。 */
  function dlLastDone(id){
    if (!id) return;
    var m = lsGet(DL_LAST_KEY, {});
    if (!m || typeof m !== 'object') return;
    var hit = false;
    for (var k in m){
      if (m.hasOwnProperty(k) && m[k] && String(m[k].id) === String(id)){ m[k].done = 1; hit = true; }
    }
    if (hit) lsSet(DL_LAST_KEY, m);
  }

  /* 上次看的是哪一集（只在 all = 本作品现存缓存条目里找）：
     ① 优先用 dl_last_v1 里记的集 —— 播完的集也能正确显示；
     ② 没有记录（b99 之前的老用户）或那一集已被删，退回到「进度表里时间戳最新」的
        一条，并顺手清掉失效的记录，避免它一直挡住真实进度。 */
  function dlLastWatch(all){
    var nm = String(dlDetailName || '');
    var m = lsGet(DL_LAST_KEY, {});
    var rec = (m && typeof m === 'object' && m[nm]) ? m[nm] : null;
    var best = null, isDone = false;
    if (rec && rec.id){
      for (var i = 0; i < all.length; i++){
        if (String(all[i].id) === String(rec.id)){ best = all[i]; isDone = (Number(rec.done) === 1); break; }
      }
      if (!best){
        /* 这一集被删掉 / 重新下载换了 id：清掉记录（重画前先删，下次不再走这条分支） */
        try { delete m[nm]; lsSet(DL_LAST_KEY, m); } catch (e) {}
      }
    }
    if (!best){
      var pm = dlProgMap(), bt = -1;
      for (var j = 0; j < all.length; j++){
        var r = pm[all[j].id];
        if (!r || !(Number(r.p) > 0)) continue;
        var tj = Number(r.t) || 0;
        if (tj > bt){ bt = tj; best = all[j]; }
      }
    }
    if (!best) return null;
    /* 进度只做附注：播完的集记录已被删（b79），查不到就只报集名 + 已看完标记 */
    var pr = dlProgMap()[best.id];
    return { it: best, p: pr ? (Number(pr.p) || 0) : 0, d: pr ? (Number(pr.d) || 0) : 0, done: isDone };
  }

  /* 上次观看的文案：集名 [+ 进度]。
     若上次看的那集属于另一条线路，补一个线路名 —— 否则用户在当前线路的剧集列表里
     找不到这一集，会以为提示有误。只有单线路时不必补（列表里必然有它）。 */
  function dlLastWatchText(w, lines, cur){
    if (!w) return '';
    var txt = '上次看到 ' + (dlEpLabel(w.it) || '本集');
    if (w.done) txt += ' · 已看完';
    else if (w.p > 0 && w.d > 0 && w.p >= w.d - 3) txt += ' · 已看完';
    else if (w.p > 0 && w.d > 0) txt += ' · ' + fmtTime(w.p) + ' / ' + fmtTime(w.d);
    else if (w.p > 0) txt += ' · ' + fmtTime(w.p);
    if (lines && lines.length > 1 && cur){
      var k = String(w.it.src || '') + '\u0001' + String(w.it.line || '');
      if (k !== cur.key){
        for (var i = 0; i < lines.length; i++){
          if (lines[i].key !== k) continue;
          /* 显示名是否要带源名，按「目标线路」自己算：调用方手里的 dup 是给当前线路的 */
          var lnm = lines[i].line || '', dup = false;
          for (var j = 0; j < lines.length; j++){
            if (j !== i && (lines[j].line || '') === lnm){ dup = true; break; }
          }
          txt += '（' + dlDetLineName(lines[i], dup) + '）';
          break;
        }
      }
    }
    return txt;
  }
  /* 本地详情页：已下载影片的离线详情，复用影视详情页的 .detail 骨架，数据全部来自本机索引。
     b69：顶栏加「编辑」，编辑态下剧集按钮可多选 + 底部出「全选 / 全部删除」操作条，
     与下载缓存页共用同一套 dlEdit / dlSel / dlSelAllOn / dlAskRemoveSel 逻辑。
     副标题不再重复剧集名摘要（只要「HLS · 来源名」），剧集本身在下面列表里。 */
  function renderDlLocalDetail(){
    var g = dlGroups();
    var all = g.map[dlDetailName] || [];
    if (!all.length){
      /* 期间被删空：清掉编辑态直接退回下载列表 */
      dlEdit = false;
      __store.set('dlSel', {});
      dlDetLine = '';
      dlDetScroll = -1;
      mineNav = 'dl';
      renderDlCenter();
      return;
    }
    /* b75：按线路分组。同作品的缓存来自多条线路时，默认停在第一条，
       之后每次重绘都保持用户选中的那条（除非被删空 → 回落第一条）。 */
    var lines = dlDetLines(all);
    var cur = null;
    for (var li = 0; li < lines.length; li++){
      if (lines[li].key === dlDetLine){ cur = lines[li]; break; }
    }
    if (!cur) cur = lines[0];
    dlDetLine = cur.key;
    var list = cur.items;
    /* 同线路名的不同源需要靠源名区分（极少见，但显示名重复就等于没分类） */
    var nameCnt = {};
    for (var lj = 0; lj < lines.length; lj++){
      var lnm = lines[lj].line || '';
      nameCnt[lnm] = (nameCnt[lnm] || 0) + 1;
    }
    var dupName = (nameCnt[cur.line || ''] || 0) > 1;
    /* 只保留当前线路的选中键：切线路/删除后残留的键会让「全部删除(N)」的 N 虚高，
       甚至删掉当前看不见的别的线路的缓存 */
    var curIds = {};
    for (var ci = 0; ci < list.length; ci++) curIds[list[ci].id] = true;
    for (var sk in dlSel){
      if (dlSel.hasOwnProperty(sk) && !curIds[sk]) delete dlSel[sk];
    }
    var t0 = list[0] || all[0] || {};
    var html = '<div class="detail">';
    /* b231：同详情页，纯图标 */
    html += '<div class="backline"><button id="dlDetBack" type="button" aria-label="返回">' + icon('back') + '</button>' +
      '<span class="dtag">本地缓存</span><span style="flex:1 1 auto"></span>' +
      '<button class="dl-edit" type="button" id="dlEdit">编辑</button></div>';
    html += '<div class="dhead"><div class="dcover"><div class="ph">暂无封面</div>';
    var pic = (t0.pic || '') + '';
    if (/^https?:\/\//i.test(pic)){
      html += '<img src="' + esc(pic) + '" referrerpolicy="no-referrer" ' +
        'onerror="this.style.display=\'none\'">';
    }
    html += '</div><div class="dinfo">';
    html += '<div class="dname">' + esc(dlDetailName) + '</div>';
    html += '<div class="dmeta">已缓存 ' + list.length + ' 集 · ' + dlFmtSize(dlGroupSize(list)) + '</div>';
    var sub = dlGroupSub(list, true);
    if (lines.length > 1){
      sub = (sub ? (sub + ' · ') : '') + '本线路 ' + list.length + ' 集 / 共 ' + all.length + ' 集';
    }
    if (sub) html += '<div class="dmeta">' + esc(sub) + '</div>';
    html += '<div class="dmeta">离线可看 · 无需联网</div>';
    /* 上次看到哪一集（b99）：没有播放记录时整行不渲染，不留空行 */
    var lw = dlLastWatch(all);
    if (lw) html += '<div class="dmeta dlast">' + esc(dlLastWatchText(lw, lines, cur)) + '</div>';
    html += '</div></div>';
    /* b76：本作品里有恢复条目就明确解释一句。这些条目的片名/线路/来源是从
       旁路元数据或 index.bad 备份里抢救回来的，救不回来时信息就是残缺的；
       但数据本体在、能照常播，所以只提示不拦。 */
    var recAll = 0;
    for (var ra = 0; ra < all.length; ra++){ if (all[ra].rec) recAll++; }
    if (recAll){
      html += '<div class="dlnote"><b>' + recAll + ' 条缓存来自索引重建</b><br>' +
        '片名 / 线路 / 来源等信息可能不完整，但不影响播放。' +
        '想要完整信息，可在影视详情页重新缓存本集后再删掉这些条目。</div>';
    }
    /* 线路切换条：只有一条线路时不显示（省一行高度，也不制造「可以切」的错觉） */
    if (lines.length > 1){
      html += '<div class="sec-title">线路（' + lines.length + '）</div>';
      html += '<div class="dlline" id="dlDetLines">';
      for (var lk = 0; lk < lines.length; lk++){
        var on = (lines[lk].key === dlDetLine);
        html += '<button type="button" data-dlline="' + lk + '"' + (on ? ' class="active"' : '') + '>' +
          esc(dlDetLineName(lines[lk], dupName)) +
          '<span class="n">' + lines[lk].items.length + '</span></button>';
      }
      html += '</div>';
    }
    /* b302：剧集区单独成块并在内部滚动。
       用户要求「页面不滚动，只有剧集过多时才滚」——
       原先 .detail 整体滚动，封面/线路/标题这些固定内容也会跟着走，
       剧集多时想切线路得先滚回顶部，很别扭。
       结构改为：.detail 是纵向 flex（不滚），.epsec 占满剩余高度、
       自身 overflow-y:auto。这样上方信息始终可见，只有剧集列表滚。 */
    html += '<div class="epsec">';
    html += '<div class="sec-title">已缓存剧集（' + list.length + '）</div>';
    html += '<div class="epgrid">';
    /* 上次播放的那一集给个描边高亮（b88）：不给标记的话，一季几十集里
       用户得自己回想上次看到哪。跨线路时该集可能不在当前线路，
       此时列表里没有可标记的按钮，标题旁的「上次看到」文案仍会带上线路名。 */
    var lastId = lw ? String(lw.it.id) : '';
    for (var i = 0; i < list.length; i++){
      var sel = !!dlSel[list[i].id];
      var isLast = (lastId && String(list[i].id) === lastId);
      html += '<button class="epbtn' + (dlEdit ? (' ed' + (sel ? ' sel' : '')) : '') +
        (isLast ? ' last' : '') +
        '" type="button" data-dlplay="' + esc(list[i].id) + '"' +
        (isLast ? ' aria-label="上次播放" title="上次播放"' : '') + '>' +
        (dlEdit ? ('<span class="dlck' + (sel ? ' on' : '') + '">' + DL_ICO_TICK + '</span>') : '') +
        esc(dlEpLabel(list[i]) || ('第 ' + (i + 1) + ' 集')) +
        (list[i].rec ? '<span class="rec">恢复</span>' : '') + '</button>';
    }
    html += '</div>';        /* .epgrid */
    html += '</div>';        /* .epsec */
    html += '</div>';        /* .detail */
    /* 底部操作条：编辑态下才出现（全选 / 全部删除），非编辑态由 dlSyncHead 保持隐藏。
       b75：详情页改用 #mineBody.dl-det 骨架后，这一条会被钉在屏幕底部，长剧集列表
       不用滚到最后才能点到（原来它是内容流的最后一个节点，会随列表滚走）。 */
    html += '<div class="dl-foot" id="dlFoot" hidden></div>';
    setHtml(mineBodyEl, html, '20-local:534');
    /* 滚动复位（b302）：滚动容器已从 .detail 换成 .epgrid。
       进入页面回顶部；切线路时保持原位（否则每点一次线路都跳到最上面）。 */
    var grid = mineBodyEl.querySelector('.epgrid');
    if (grid) grid.scrollTop = (dlDetScroll >= 0) ? dlDetScroll : 0;
    dlDetScroll = -1;
    dlSyncHead();
  }

  /* 单条删除：走统一的「本地先删再对账」路径，卡片立刻消失 */
  function dlDoRemove(id){
    if (!id) return;
    dlRemoveIds([id]);
  }

  function dlAskRemove(id){
    var t = dlFind(id);
    var nm = t ? ((t.title || '未命名') + (t.ep ? (' · ' + t.ep) : '')) : '该任务';
    openDlg('删除缓存',
      '<div class="dlp-hint">将删除「' + esc(nm) + '」占用的本地缓存文件。<br>' +
      '删除后如需离线观看须重新下载。</div>',
      { buttons: [
        { t: '取消' },
        { t: '删除', pri: true, side: 'r', fn: function(){ dlDoRemove(id); } }
      ] });
  }

  function dlAction(a, id){
    var br = dlBridge();
    if (!br || !id) return;
    var t = dlFind(id);
    if (a === 'play'){
      dlPlayTask(t);
      return;
    }
    if (a === 'pause'){
      try { br.pause(id); } catch (e) {}
      if (t) t.state = 'pause';
    } else if (a === 'resume'){
      try { br.resume(id); } catch (e) {}
      if (t) t.state = 'wait';
    } else if (a === 'del'){
      dlAskRemove(id);
      return;
    }
    dlRenderLists();
  }

  /* ---------- 缓存体检（b72）----------
     老版本把「32 字节文件头 + 半截数据」的残片也当成完整分片计进 segDone，
     于是任务显示「已下载」，播到那一片却永远断流、反复重连。
     体检逐个比对「文件实际长度」与「文件头里声明的明文长度」，把这类任务挑出来；
     「全部修复」只删坏文件、把任务打回「暂停」，用户点继续即可只补缺失部分。 */
  function dlCheckCache(){
    var br = dlBridge();
    if (!br || (typeof br.checkAsync !== 'function' && typeof br.check !== 'function')){
      dlNotice('当前版本不支持缓存体检', true);
      return;
    }
    /* 体检要对每个任务、每个分片做一次磁盘读，任务多时可能耗时数秒。
       老实现同步跨桥调用 check()，直接把 WebView 的 JS 线程堵死——表现就是
       「点了体检整个 App 卡住」。优先走异步版本：立即返回 pending，
       这里轮询 checkResult()，期间给用户一条「正在体检」的提示。 */
    if (typeof br.checkAsync === 'function'){
      var raw0 = '';
      try { raw0 = br.checkAsync(); } catch (e) { raw0 = ''; }
      if (raw0 === '__pending__' || raw0 === 'pending'){
        dlNotice('正在体检缓存，请稍候…', false);
        var t0 = Date.now();
        (function pollCheck(){
          if (Date.now() - t0 > 60000){
            dlNotice('体检超时，请稍后重试', true);
            return;
          }
          var raw = '';
          try { raw = br.checkResult(); } catch (e2) { raw = ''; }
          if (raw === 'pending' || raw === '' || raw == null){
            setTimeout(pollCheck, 300);
            return;
          }
          onCheckDone(raw);
        })();
        return;
      }
      onCheckDone(raw0);
      return;
    }
    /* 老版本原生没有异步接口：只能同步调用，尽量只走一次 */
    var res0 = '';
    try { res0 = br.check(); } catch (e3) { res0 = ''; }
    onCheckDone(res0);

    function onCheckDone(rawJson){
      var res = {};
      try { res = JSON.parse(rawJson || '{}') || {}; } catch (e) { res = {}; }
      if (res.code !== 0){
        dlNotice('体检失败，请稍后重试', true);
        return;
      }
      showCheckDlg(res);
    }
  }

  /* 展示体检结果（拆出来，供同步/异步两条路径复用）。 */
  function showCheckDlg(res){
    var bad = res.bad || [];
    if (!bad.length){
      openDlg('缓存体检', '<div class="dlp-hint">共 ' + (res.total || 0) +
        ' 个缓存任务，文件全部完整。</div>' +
        '<div class="dlp-hint" style="opacity:.6">校验方式：每个文件的长度是否与文件头声明的明文长度一致。</div>',
        { buttons: [{ t: '合并重复', fn: function(){ dlDedupRun(); } },
                   { t: '知道了', pri: true, fn: function(){ closeDlg(true); } }] });
      return;
    }
    var h = '<div class="dlp-hint" style="color:#FFD76A">发现 ' + bad.length +
      ' 个任务的缓存文件不完整（多为下载中途退出 / 被系统清理留下的残片）。</div>';
    h += '<div class="dlp-hint" style="opacity:.6">点「全部修复」只删掉坏文件，任务会打回「暂停」，' +
      '之后在列表里点「继续」只补缺失的部分，不用整片重下。</div>';
    for (var i = 0; i < bad.length; i++){
      var b = bad[i] || {};
      h += '<div class="dlp-row" style="cursor:default">' +
        '<span class="dlp-name">' + esc(b.title || '未命名') +
        (b.ep ? (' · ' + esc(b.ep)) : '') + '</span>' +
        '<span class="dlp-state">' + esc(b.reason || '不完整') + '</span></div>';
    }
    openDlg('缓存体检', h, {
      buttons: [
        { t: '关闭', fn: function(){ closeDlg(true); } },
        { t: '合并重复', fn: function(){ dlDedupRun(); } },
        { t: '全部修复', pri: true, side: 'r', fn: function(){ dlRepairAll(bad); } }
      ]
    });
  }

  function dlRepairAll(bad){
    var br = dlBridge();
    if (!br || typeof br.repair !== 'function' || !bad || !bad.length) return;
    var fixed = 0;
    for (var i = 0; i < bad.length; i++){
      try {
        var r = JSON.parse(br.repair(bad[i].id) || '{}') || {};
        if (r.code === 0) fixed++;
      } catch (e) {}
    }
    closeDlg(true);
    dlRefreshView();
    dlNotice('已修复 ' + fixed + ' 个任务，可在「下载中」页点继续补下', false);
  }

  /* 合并重复（b72）：同作品 + 同线路 + 同源 + 同集的多条任务只留最完整的一条，
     用于清理 b72 判重上线之前重复下出来的历史任务。正在下载的任务一律跳过。 */
  function dlDedupRun(){
    var br = dlBridge();
    if (!br || typeof br.dedup !== 'function'){
      dlNotice('当前版本不支持重复合并', true);
      return;
    }
    var n = 0, errMsg = '';
    try {
      var r = JSON.parse(br.dedup() || '{}') || {};
      if (r.code === 0) n = Number(r.removed) || 0;
      else errMsg = r.msg || '合并失败';
    } catch (e) { errMsg = '合并失败'; }
    closeDlg(true);
    dlRefreshView();
    /* b75：结果必须显示在下载页能看见的地方。以前这里调 setStatus，写进的是
       影视首页 #status（还被 homeStatusAllowed 拦着），所以「点了没任何提示」。
       合并会真删分片文件，属于不可逆操作，用弹窗而不是一闪而过的浮层。 */
    if (errMsg){
      dlNotice(errMsg, true);
      openDlg('合并重复', '<div class="dlp-hint" style="color:#FFD76A">' +
        esc(errMsg) + '</div>',
        { buttons: [{ t: '知道了', pri: true, side: 'r' }] });
      return;
    }
    var okMsg = n > 0 ? ('已合并 ' + n + ' 条重复任务') : '没有需要合并的重复任务';
    dlNotice(okMsg, false);
    var h = '<div class="dlp-hint">' + esc(okMsg) + '</div>';
    if (n > 0){
      h += '<div class="dlp-hint" style="opacity:.72">重复分片已删除，空间已释放。' +
        '剩下的任务可在「已缓存」里点进去核对线路与集数。</div>';
    } else {
      h += '<div class="dlp-hint" style="opacity:.72">判重条件是「片名 + 线路 + 源 + 集号」四项全等：' +
        '跨线路的同一集属于两份不同的缓存，不算重复；正在下载 / 排队中的任务也会跳过。</div>';
    }
    openDlg('合并重复', h, { buttons: [{ t: '知道了', pri: true, side: 'r' }] });
  }

  /* 下载页所有点击（tab / 返回 / 编辑 / 全选 / 批量删除 / 全部暂停开始 / 条目按钮 /
     合集卡进本地详情页）都走同一处委托，元素重绘后无需重新绑定 */
  function dlBindDelegates(){
    if (!mineBodyEl || window.__dlDelegated) return;
    window.__dlDelegated = 1;
    mineBodyEl.addEventListener('click', function(ev){
      var el = ev.target;
      if (!el || !el.closest) return;
      var tb = el.closest('#dlTabs button');
      if (tb){
        /* b68：切页收尾统一由 dlGoTab 处理（选中清空 + 编辑按钮显隐 + 底部操作条） */
        dlGoTab(Number(tb.getAttribute('data-tab')) || 0);
        return;
      }
      if (el.closest('#dlBack')){ mineBack(); return; }
      if (el.closest('#dlCheck')){ dlCheckCache(); return; }
      if (el.closest('#dlEdit')){ dlToggleEdit(); return; }
      if (el.closest('#dlSelAll')){ dlToggleSelAll(); return; }
      if (el.closest('#dlDelSel')){ dlAskRemoveSel(); return; }
      if (el.closest('#dlPauseAll')){ dlPauseAll(); return; }
      if (el.closest('#dlResumeAll')){ dlResumeAll(); return; }
      /* 本地详情页：返回下载中心列表（顺手退出编辑态，避免带着选中回列表） */
      if (el.closest('#dlDetBack')){
        dlEdit = false;
        __store.set('dlSel', {});
        dlDetLine = '';
        dlDetScroll = -1;
        mineNav = 'dl';
        renderMineBody();
        return;
      }
      /* 本地详情页线路切换（b75）：切换后清空选中，避免「看不见的线路上的集」
         保持勾选状态被「全部删除」一起带走；滚动位置沿用，不跳回顶部 */
      var lb = el.closest('#dlDetLines button[data-dlline]');
      if (lb){
        var lbi = Number(lb.getAttribute('data-dlline'));
        if (!(lbi >= 0)) lbi = 0;
        var lgs = dlDetLines(dlGroups().map[dlDetailName] || []);
        var det0 = mineBodyEl ? mineBodyEl.querySelector('.epgrid') : null;
        dlDetScroll = det0 ? det0.scrollTop : 0;
        if (lgs[lbi] && lgs[lbi].key !== dlDetLine){
          dlDetLine = lgs[lbi].key;
          __store.set('dlSel', {});
        }
        renderMineBody();
        return;
      }
      var pb = el.closest('[data-dlplay]');
      if (pb){
        var pid = pb.getAttribute('data-dlplay') || '';
        /* b69：本地详情页编辑态点剧集 = 勾选/取消（与下载缓存页编辑态点卡片一致），不播放 */
        if (dlEdit && mineNav === 'dldetail'){ dlToggleSel(pid); return; }
        dlPlayTask(dlFind(pid));
        return;
      }
      /* 条目上的图标按钮（暂停 / 继续 / 删除） */
      var act = el.closest('[data-dlact]');
      if (act){
        var item = act.closest('.hitem');
        dlAction(act.getAttribute('data-dlact'), item ? item.getAttribute('data-dlid') : '');
        return;
      }
      /* 合集卡：编辑态切选中，否则进入本地详情页 */
      var grp = el.closest('[data-dlgroup]');
      if (grp){
        var nm = grp.getAttribute('data-dlgroup') || '';
        if (dlEdit){ dlToggleSel('g:' + nm); return; }
        dlDetailName = nm;
        mineNav = 'dldetail';
        renderMineBody();
        return;
      }
      /* 下载中卡片：编辑态点卡片本身也能勾选 */
      var it = el.closest('.hitem[data-dlid]');
      if (it && dlEdit){
        dlToggleSel(it.getAttribute('data-dlid'));
      }
    });
  }

  /* 本地播放：地址由原生按任务 id 生成（带会话 token），只有本进程能取到 */
  function dlPlayTask(t){
    if (!t) return;
    /* 切集前先把上一集的进度落盘：dlCurId 马上要被新任务覆盖，
       只靠 timeupdate 的 10s 节流会丢掉最后一小段进度 */
    if (dlCurId && dlCurId !== t.id && typeof dlProgSave === 'function') dlProgSave(true);
    var br = dlBridge();
    if (!br) return;
    if (t.state !== 'done'){
      dlNotice('该内容尚未下载完成', true);
      return;
    }
    var u = '';
    try { u = br.playUrl(t.id) || ''; } catch (e) { u = ''; }
    if (!u){
      dlNotice('本地缓存不可用，请重新下载', true);
      return;
    }
    /* b324：每次起播清一次读盘埋点（含计数/最慢/字节），
       这样后面在错误日志里看到的统计就是「这一集这一次」的，不会和上一次混。 */
    try {
      if (window.AndroidDL && typeof window.AndroidDL.resetDlSegStats === 'function'){
        window.AndroidDL.resetDlSegStats();
      }
    } catch (e) {}
    try { dlSegStatReset(); } catch (e) {}
    /* 本地播放不写播放历史、不参与远端同步：curHistKey 置空，
       播放进度改由独立进度表 dl_prog_v1 按任务 id 保存（b71） */
    curHistKey = '';
    curHistTitle = '';
    /* b79：重新起播这一集 → 解除「已播完」标记，重看时进度照常记录 */
    plUnmarkDone(t.id);
    dlCurId = t.id;
    /* b99：记下「这部作品最后起播的是哪一集」，本地详情页据此显示「上次看到第N集」。
       不能用 dl_prog_v1 反查代替 —— 播完的集进度记录会被删（b79），反查会退回上一集。 */
    try { dlLastTouch(t); } catch (e) {}
    /* 续播：上次看到哪儿就从哪儿继续（> 3s 才续，避免刚点开就跳） */
    var _dpos = dlProgGet(t.id);
    __store.set('pendingSeek', _dpos > 3 ? { pos: _dpos, tries: 0, ts: Date.now() } : null);
    /* b67：本地缓存的跳转点也要能存/能同步到「跳转管理」——
       作品名用任务的作品名（不含集号），源名用下载时记录的来源源名，
       这样「同一个作品名 + 同一个源」在线上和本地共用同一组跳转点。 */
    curWorkName = String(t.title || '');
    curWorkSrc = String(t.src || '');
    ptitleEl.textContent = (t.title || '本地缓存') + (t.ep ? (' · ' + t.ep) : '');
    hintEl.textContent = '';
    /* 遮罩文案换成本地语义：本地播放没有解析动作，写「正在解析播放地址」会误导 */
    setLoadingText(LOADING_TXT_LOCAL);
    loadingEl.classList.add('show');
    if (_dpos > 3) dlNotice('已从上次位置继续播放（' + fmtTime(_dpos) + '）');
    playerEl.classList.add('show');
    playerEl.classList.remove('hideui');
    /* 本地播放同样要有右上角「☰ 菜单」：进度跳转 / 投屏 / 小窗 / 自动连播都通用，
       「选集」则切成本片已缓存的剧集列表（见 openDrawer 的本地分支） */
    plEpEl.classList.add('show');
    /* 本地缓存是完整剧集，菜单项恢复完整 */
    if (typeof applyMenuMode === 'function') applyMenuMode('normal');
    videoEl.removeAttribute('src');
    resetBar();
    showUI();
    clearStallWatch();
    stallCount = 0;
    dlStallReloaded = 0;   /* b100：新起播重置「跳过坏分片」配额 */
    dlStuckPos = 0;        /* b100：新起播清掉上一轮的卡死记录 */
    videoEl.preload = 'auto';
    videoEl.src = u;
    videoEl.load();
    try { videoEl.playbackRate = curRate; } catch (e) {}
    var p = videoEl.play();
    if (p && p.catch) p.catch(function(){});
  }

  /* ---------- 集身份（b72）----------
     各家源的集标签写法不统一：「第1集」「01」「S01E01」「第 1 期」…
     老逻辑直接比标签原文，导致同一集认不出来（重复下载）、
     或两条线路的第 1 集标签相同被误判成同一条任务。
     这里在前端复刻 Java 侧 DlEp.normalize 的规则，新任务直接用原生下发的 epKey，
     老任务按 ep / epTotal / ctype 现算。 */

  function dlCtypeOf(epTotal, label){
    if (Number(epTotal) === 1) return 'movie';
    if (String(label || '').indexOf('期') >= 0) return 'variety';
    return 'series';
  }

  function dlEpKeyOf(t){
    if (!t) return 'i0';
    if (t.epKey) return String(t.epKey);
    var ep = String(t.ep || '').trim();
    var ct = String(t.ctype || '');
    var ei = Number(t.ei);
    if (!ct){
      if (Number(t.epTotal) === 1) ct = 'movie';
      else if (ep.indexOf('期') >= 0) ct = 'variety';
    }
    if (ct === 'movie') return 'main';
    /* 集号统一走 dlEpNum（含日期识别）：老任务与连播用同一套规则，
       否则 '2019.06.12' 与 '2019.07.02' 都会得到 2019，被判成同一集而无法分别缓存。 */
    var best = dlEpNum(ep);
    if (best > 0) return ((ct === 'variety' || ep.indexOf('期') >= 0) ? 'q' : 'e') + best;
    var sq = ep.replace(/[\s\-_·\u3000]/g, '').toLowerCase();
    if (sq && !/^(第|集|期|话|話|ep|episode)$/.test(sq)) return ('t' + sq).slice(0, 25);
    return 'i' + (ei >= 0 ? (ei + 1) : 0);
  }

  /* 该集是否已在下载列表（含已缓存 / 下载中 / 暂停 / 失败）。
     b72：给 line 时按「同作品 + 同集 + 同线路」判重——
     别的线路缓存过同一集不算「已在列表」，因为缓存文件是各自独立的，
     硬判重会让用户在 B 线路点「缓存」时拿不到 B 线路的地址。 */
  function dlHasEp(title, epLabel, line, ei, ct){
    title = title || '';
    var key = dlEpKeyOf({ ep: epLabel, ei: ei, ctype: ct || '' });
    var ln = line ? String(line) : '';
    if (!dlTasks) return false;
    for (var i = 0; i < dlTasks.length; i++){
      var t = dlTasks[i];
      if ((t.title || '') !== title) continue;
      /* 失败任务不算「已在列表」：与原生 look() 一致，允许重新加入（失败那条可单独继续/删除） */
      if (t.state === 'err') continue;
      if (ln && String(t.line || '') !== ln) continue;
      if (dlEpKeyOf(t) === key) return true;
    }
    return false;
  }

  /* 同作品 + 同集、但换了线路的任务：卡片上标注「同集另有 N 个来源」 */
  function dlSibs(t){
    var out = [];
    if (!t || !dlTasks) return out;
    /* b87：原来是「每张卡片都全表扫一遍」，列表一长就是 O(n²)。
       现在查预建的索引（一次渲染只建一次），仍是 O(1) 命中后按 id 去掉自己。 */
    var m = dlSibMap || dlSibIdxBuild();
    var arr = m[(t.title || '') + '\u0000' + dlEpKeyOf(t)];
    if (!arr || !arr.length) return out;
    for (var i = 0; i < arr.length; i++){
      if (arr[i].id !== t.id) out.push(arr[i]);
    }
    return out;
  }

  /* 合集（已下载列表）里「同一集缓存了多份」的数量 */
  function dlDupEpCount(list){
    var m = {}, n = 0;
    for (var i = 0; i < list.length; i++){
      var k = dlEpKeyOf(list[i]);
      if (m[k]) n++; else m[k] = 1;
    }
    return n;
  }

  /* 集标签展示（b72）：电影 →「正片」，综艺 →「第N期」，剧集 → 原标签，
     老任务没有 ctype 时按 epTotal / 「期」字兜底推断。 */
  function dlEpLabel(t){
    if (!t) return '';
    var ep = String(t.ep || '').trim();
    var ct = String(t.ctype || '');
    var ei = Number(t.ei);
    if (!ct){
      if (Number(t.epTotal) === 1) ct = 'movie';
      else if (ep.indexOf('期') >= 0) ct = 'variety';
      else ct = 'series';
    }
    if (ct === 'movie') return '正片';
    if (ep) return ep;
    if (ei >= 0) return '第' + (ei + 1) + (ct === 'variety' ? '期' : '集');
    return '';
  }

  /* 规则源的真实地址在「播放页二级解析」里，下载前必须做同样的解析，
     否则拿到的是播放页 HTML 而不是媒体地址 */
  function dlResolveUrl(ep){
    var cs = findSource(detailSrcId) || curSource();
    if (cs && !cs.builtin && isRuleEngine(cs.engine)){
      var rd = cs.rd || {};
      if (rd.playExtract || rd.playPage){
        return fetch('/api/gen/play?src=' + encodeURIComponent(genSrcParam(cs)) +
                     '&url=' + encodeURIComponent(ep.url) +
                     '&referer=' + encodeURIComponent(movieDetail && movieDetail.id ? movieDetail.id : ''))
          .then(function(r){ return r.json(); })
          .then(function(j){
            if (j && j.code === 0 && j.playUrl) return j.playUrl;
            throw new Error((j && j.msg) ? j.msg : '播放页解析失败');
          });
      }
    }
    return Promise.resolve(ep.url);
  }

  /**
   * 把某集加入下载。
   * @param si 线路下标  @param ei 集下标  @param silent 静默（批量时用，不逐集刷提示）
   * @return Promise
   */
  function dlAddTask(si, ei, silent){
    var br = dlBridge();
    if (!br){
      setStatus('当前版本不支持下载缓存', true);
      return Promise.resolve(false);
    }
    var d = movieDetail;
    if (!d) return Promise.resolve(false);
    var s = (d.sources || [])[si];
    if (!s) return Promise.resolve(false);
    var ep = (s.episodes || [])[ei];
    if (!ep || !ep.url){
      if (!silent) setStatus('该集暂无播放地址', true);
      return Promise.resolve(false);
    }
    if (s.type === 'quark' || /pan\.(quark|baidu|aliyundrive|uc)\.cn/.test(ep.url)){
      if (!silent) setStatus('网盘资源暂不支持缓存', true);
      return Promise.resolve(false);
    }
    var label = ep.label || ('第' + (ei + 1) + '集');
    /* 集身份（b72）：集数/内容类型/归一化集键一并下发，原生侧判重与展示都用它 */
    var epTotal = (s.episodes || []).length;
    var ctype = dlCtypeOf(epTotal, label);
    var epKey = dlEpKeyOf({ ep: label, ei: ei, ctype: ctype });
    /* 源名称：下载中心卡片上要能看出这条任务来自哪个源（内置源取 name，自定义源取用户起的名字） */
    var srcName = '';
    try {
      var srcObj = findSource(detailSrcId) || curSource();
      srcName = (srcObj && srcObj.name) ? String(srcObj.name) : '';
    } catch (e) { srcName = ''; }
    /* b320：payload 提到外层 —— 下面的 .catch 里用它拼日志（'title=' + payload.title）。
       原来它在 .then 回调里用 var 声明，catch 是另一个函数作用域，根本看不到，
       一旦走 catch 就抛 ReferenceError: payload is not defined（未处理的 promise rejection，
       日志里就是那条「promise: payload is not defined」），
       真正的失败原因反而没记下来。 */
    var payload = null;
    return dlResolveUrl(ep).then(function(realUrl){
      payload = {
        title: d.name || '',
        ep: label,
        line: s.line || ('线路' + (si + 1)),
        src: srcName,
        url: realUrl,
        referer: (d.id ? String(d.id) : ''),
        pic: d.pic || '',
        kind: /\.m3u8(\?|#|$)/i.test(realUrl) ? 'hls' : 'file',
        ei: ei,
        epTotal: epTotal,
        ctype: ctype,
        epKey: epKey
      };
      var res = {};
      try { res = JSON.parse(br.add(JSON.stringify(payload)) || '{}') || {}; }
      catch (e) { res = {}; }
      if (res.code !== 0){
        if (!silent) setStatus('加入下载失败，请重试', true);
        elogAdd('dl', '加入下载失败：' + (res.msg || '未知原因'), 'title=' + (payload && payload.title || ''));
        return false;
      }
      /* 同一个任务 id 被重新加入时，撤销「已删除」屏蔽，否则会一直看不见 */
      if (res.id) delete dlGone[res.id];
      dlRefreshView();
      var btn = document.querySelector('.dlp-row[data-dlrow="' + si + '_' + ei + '"] .dlp-btn');
      if (btn){
        btn.textContent = res.dup ? '已在列表' : '已加入';
        btn.classList.add('on');
        btn.disabled = true;
      }
      if (!silent){
        /* b72：硬判重（同线路同集）与「跨线路同集」的提示分开说清楚，
           否则用户在 B 线路点缓存看到「已在列表」会以为判重出错了 */
        if (res.dup){
          setStatus(res.dupType === 'same'
            ? ('本线路已在下载列表：' + label)
            : ('已在下载列表：' + label), false);
        } else {
          setStatus('已加入下载：' + label +
            (res.sib ? '（该集已有其它来源的缓存）' : ''), false);
        }
      }
      return true;
    }).catch(function(e){
      if (!silent) setStatus('加入下载失败，请重试', true);
      elogAdd('dl', '加入下载异常：' + ((e && e.message) || '解析失败'),
        'title=' + ((payload && payload.title) || ''));
      return false;
    });
  }

  /* 详情页选集缓存弹层（b62：改多选）
     原先是「逐集点缓存」+「缓存本线路全部」两个极端，用户想挑其中几集没法表达。
     现在一行一集带勾选框，顶部全选，底部按勾选数量提交。 */
  var dlPickState = {};   /* 勾选集：集索引 -> true */
  __store.def('dlPickState', 'ui', dlPickState, function(){ return dlPickState; }, function(v){ dlPickState = v; });
  var dlPickSi = -1;      /* 弹层打开时锁定的线路索引（避免提交时线路被切换） */

  function dlPickEps(){
    var d = movieDetail;
    var s = (d && d.sources) ? d.sources[dlPickSi] : null;
    return (s && s.episodes) || [];
  }

  function dlPickCount(){
    var n = 0;
    for (var k in dlPickState){ if (dlPickState[k]) n++; }
    return n;
  }

  function dlPickHtml(){
    var d = movieDetail;
    var s = (d && d.sources) ? d.sources[dlPickSi] : null;
    if (!s) return '<div class="dlp-hint">当前线路没有可缓存的集数</div>';
    var eps = s.episodes || [];
    var h = '<div class="dlp-hint">线路：' + esc(s.line || ('线路' + (dlPickSi + 1))) +
      '　共 ' + eps.length + ' 集</div>';
    if (s.type === 'quark'){
      h += '<div class="dlp-hint" style="color:#FFD76A">网盘线路暂不支持缓存，请切换到直链线路。</div>';
      return h;
    }
    var avail = 0;
    for (var q = 0; q < eps.length; q++){
      if (!dlHasEp(d ? d.name : '', eps[q].label || ('第' + (q + 1) + '集'),
                  s.line, q, dlCtypeOf(eps.length, eps[q].label))) avail++;
    }
    h += '<div class="dlp-bar">' +
      '<label class="dlp-all"><input type="checkbox" id="dlpAll"><span>全选</span></label>' +
      '<span class="dlp-sel" id="dlpSel">已选 0 集 / 可缓存 ' + avail + ' 集</span></div>';
    for (var i = 0; i < eps.length; i++){
      var label = eps[i].label || ('第' + (i + 1) + '集');
      var has = dlHasEp(d ? d.name : '', label, s.line, i, dlCtypeOf(eps.length, label));
      h += '<div class="dlp-row' + (dlPickState[i] ? ' picked' : '') + '" data-dlrow="' + i + '">' +
        '<label class="dlp-chk"><input type="checkbox" data-dlpick="' + i + '"' +
        (has ? ' disabled' : '') + (dlPickState[i] ? ' checked' : '') + '></label>' +
        '<span class="dlp-name">' + esc(label) + '</span>' +
        (has ? '<span class="dlp-state">已在列表</span>' : '') + '</div>';
    }
    return h;
  }

  /* 勾选状态变化后同步三处：行高亮 / 已选计数 / 底部按钮文案与可用性 */
  function dlPickSync(){
    var eps = dlPickEps();
    var n = dlPickCount();
    var avail = 0, pickedAvail = 0;
    var inputs = dlgBodyEl ? dlgBodyEl.querySelectorAll('[data-dlpick]') : [];
    for (var i = 0; i < inputs.length; i++){
      var on = !!inputs[i].checked;
      var dis = !!inputs[i].disabled;
      if (!dis) avail++;
      if (!dis && on) pickedAvail++;
      var row = inputs[i].closest ? inputs[i].closest('[data-dlrow]') : null;
      if (row){
        if (on) row.classList.add('picked'); else row.classList.remove('picked');
      }
    }
    var sel = dlgBodyEl ? dlgBodyEl.querySelector('#dlpSel') : null;
    if (sel) sel.textContent = '已选 ' + n + ' 集 / 可缓存 ' + avail + ' 集';
    var all = dlgBodyEl ? dlgBodyEl.querySelector('#dlpAll') : null;
    if (all){
      all.checked = (avail > 0 && pickedAvail === avail);
      all.disabled = (avail === 0);
      try { all.indeterminate = (pickedAvail > 0 && pickedAvail < avail); } catch (e) {}
    }
    var btn = (dlgFootEl && dlgFootEl.querySelector) ? dlgFootEl.querySelector('[data-dlg-act="cache"]') : null;
    if (btn){
      btn.textContent = n > 0 ? ('缓存选中（' + n + '）') : '缓存选中';
      btn.disabled = (n === 0);
    }
  }

  function dlPickToggle(inp){
    var idx = Number(inp.getAttribute('data-dlpick'));
    if (inp.checked) dlPickState[idx] = true; else delete dlPickState[idx];
    dlPickSync();
  }

  function dlPickAll(on){
    var inputs = dlgBodyEl ? dlgBodyEl.querySelectorAll('[data-dlpick]') : [];
    __store.set('dlPickState', {});
    for (var i = 0; i < inputs.length; i++){
      var inp = inputs[i];
      if (inp.disabled){ inp.checked = false; continue; }
      inp.checked = !!on;
      if (on) dlPickState[Number(inp.getAttribute('data-dlpick'))] = true;
    }
    dlPickSync();
  }

  /* 提交勾选的集：串行 + 间隔，避免一次并发打满上游（规则源会触发风控） */
  function dlAddPicked(){
    var d = movieDetail;
    var eps = dlPickEps();
    var idxs = [];
    for (var i = 0; i < eps.length; i++){ if (dlPickState[i]) idxs.push(i); }
    if (!idxs.length){
      setStatus('请先勾选要缓存的集数', true);
      return;
    }
    var si = dlPickSi;
    var sPick = (d && d.sources) ? d.sources[dlPickSi] : null;
    var n = 0, queued = 0, skipped = 0;
    (function next(){
      if (n >= idxs.length){
        setStatus('已提交 ' + queued + ' 集' + (skipped ? ('，跳过已在列表 ' + skipped + ' 集') : ''), false);
        dlRefreshView();
        return;
      }
      var idx = idxs[n++];
      var label = (eps[idx] && eps[idx].label) || ('第' + (idx + 1) + '集');
      if (dlHasEp(d ? d.name : '', label, sPick && sPick.line, idx,
                  dlCtypeOf(eps.length, eps[idx] && eps[idx].label))){
        skipped++; setTimeout(next, 0); return;
      }
      dlAddTask(si, idx, true).then(function(ok){
        if (ok) queued++;
        setTimeout(next, 60);
      });
    })();
  }

  function dlOpenPick(){
    if (!dlSupported()){
      setStatus('当前版本不支持下载缓存', true);
      return;
    }
    if (!movieDetail){
      setStatus('请先打开影视详情', true);
      return;
    }
    dlRefresh();
    /* 锁定线路 + 清空勾选：每次打开都是干净的起点 */
    dlPickSi = curSourceIdx;
    __store.set('dlPickState', {});
    openDlg('缓存到本机', dlPickHtml(), {
      buttons: [
        { t: '关闭' },
        { t: '缓存选中', pri: true, side: 'r', act: 'cache', dis: true, fn: function(){ dlAddPicked(); } }
      ]
    });
    dlPickSync();
    /* 弹窗 DOM 复用，委托只绑一次：点整行 = 勾选，戳勾选框走 change */
    if (dlgBodyEl && !dlgBodyEl.dataset.dlbound){
      dlgBodyEl.dataset.dlbound = '1';
      dlgBodyEl.addEventListener('click', function(ev){
        var t = ev.target;
        if (!t || !t.closest) return;
        var row = t.closest('[data-dlrow]');
        if (!row) return;
        var inp = row.querySelector('[data-dlpick]');
        if (!inp || inp.disabled) return;
        /* 勾选框自身与它的 <label> 由浏览器负责切换，这里不重复处理 */
        if (t === inp || t.closest('.dlp-chk')) return;
        inp.checked = !inp.checked;
        dlPickToggle(inp);
      });
      dlgBodyEl.addEventListener('change', function(ev){
        var t = ev.target;
        if (!t || !t.getAttribute) return;
        if (t.id === 'dlpAll'){ dlPickAll(!!t.checked); return; }
        if (t.getAttribute('data-dlpick') != null) dlPickToggle(t);
      });
    }
  }

  /* 缓存当前线路全部集：串行 + 间隔，避免一次并发打满上游（规则源会触发风控） */
  function dlAddAll(){
    var d = movieDetail;
    var s = (d && d.sources) ? d.sources[curSourceIdx] : null;
    var eps = (s && s.episodes) || [];
    if (!eps.length) return;
    var i = 0, queued = 0, skipped = 0;
    (function next(){
      if (i >= eps.length){
        setStatus('已提交 ' + queued + ' 集' + (skipped ? ('，跳过已在列表 ' + skipped + ' 集') : ''), false);
        dlRefreshView();
        return;
      }
      var idx = i++;
      var label = eps[idx].label || ('第' + (idx + 1) + '集');
      if (dlHasEp(d ? d.name : '', label, s && s.line, idx,
                  dlCtypeOf(eps.length, eps[idx] && eps[idx].label))){
        skipped++; setTimeout(next, 0); return;
      }
      dlAddTask(curSourceIdx, idx, true).then(function(ok){
        if (ok) queued++;
        setTimeout(next, 60);
      });
    })();
  }

  /* 原生进度推送入口（AndroidDL 引擎回调 → notifyJs） */
  window.__rmpDlEvent = function(what, t){
    if (!t || !t.id) return;
    /* 已删除的任务：原生可能还有一拍进度/暂停事件在路上，收到也不能插回列表，
       否则用户刚删掉的卡片会「复活」 */
    if (dlGone[t.id]) return;
    var found = false, oldState = '';
    for (var i = 0; i < dlTasks.length; i++){
      if (dlTasks[i].id === t.id){ oldState = dlTasks[i].state || ''; dlTasks[i] = t; found = true; break; }
    }
    if (!found) dlTasks.push(t);
    /* 任务镜像变了，兄弟索引与分组缓存都要失效 */
    __store.set('dlSibMap', null);
    dlGroupsInvalidate();
    dlRenderBadge();
    /* b87：进度事件只登记「这张卡要刷」，同一帧内合并成一次；
       只有结构可能变化的场景才整块重建（新卡片出现 / 状态迁移 / 非进度事件）。 */
    if (what === 'progress' && found && oldState === (t.state || '')){
      dlScheduleProgress(t.id);
    } else {
      dlScheduleFull();
    }
  };

  /* ===== 隐藏栏目 Peak：连点标题 5 次 -> 密码框 -> 解锁 ===== */
  /* 访问密码：每次 App 启动由 Android 侧随机生成 16 位强混合密码，
     页面本身不保存、不展示该值，仅通过桥做校验。 */
  var PEAK_PWD = '';
  function peakPwd(){
    try {
      if (window.AndroidPeak && typeof AndroidPeak.getPassword === 'function'){
        var p = AndroidPeak.getPassword();
        if (p) return String(p);
      }
    } catch (e) {}
    return PEAK_PWD;
  }
  var PEAK_TAP_NEED = 5;
  /* ===== 版本行连点入口的前置条件：必须先开启「后台保活」 =====
     真值来源：Android 侧持久化状态 AndroidPeak.isKeepAlive()；
     接口不可用（旧内核）时退回本地缓存，开关切换时同步写入。 */
  var KA_HINT_KEY = 'sp_keepalive_hint_v1';
  var kaHintOn = null;
  __store.def('kaHintOn', 'peak', kaHintOn, function(){ return kaHintOn; }, function(v){ kaHintOn = v; });
  function isKeepAliveOn(){
    try {
      /* 兼容两种注入形态：全局 AndroidPeak 或仅挂在 window 上（对裸标识符不做隐式依赖） */
      var ap = (typeof AndroidPeak !== 'undefined' && AndroidPeak) ? AndroidPeak
             : ((typeof window !== 'undefined' && window.AndroidPeak) ? window.AndroidPeak : null);
      if (ap && typeof ap.isKeepAlive === 'function'){
        __store.set('kaHintOn', !!ap.isKeepAlive());
        return kaHintOn;
      }
    } catch (e) {}
    if (kaHintOn === null){
      try { __store.set('kaHintOn', (localStorage.getItem(KA_HINT_KEY) === '1')); } catch (e) { kaHintOn = false; }
    }
    return !!kaHintOn;
  }
  function setKeepAliveHint(on){
    __store.set('kaHintOn', !!on);
    try { localStorage.setItem(KA_HINT_KEY, on ? '1' : '0'); } catch (e) {}
  }
  /* b329：Peak 内容源已移除（/api/peak/* 路由与 PeakService 一并删除）。
     下面这套「隐藏入口 + 解锁」机制保留 —— 它还管着「开屏页面」「调试模式」
     「错误日志」三个入口的显现，不是 Peak 专属。
     mPeakEl / peakMode 两个变量随 Peak 栏目删除（其它模块的引用已同步清掉）。 */
  /* 隐藏入口是否已解锁（解锁成功）。一旦为 true，设置页「版本」行 5 连击入口立即失效，
     不再弹出密码框、也不再按需启动取密服务。 */
  var peakRevealed = false;
  var curPeakUrl = '';
  var curPeakKey = '';
  var peakUsingProxy = false;
  var peakTapCount = 0;
  var peakTapTimer = null;
  function unlockPeak(){
    peakRevealed = true;
    /* 错误日志入口跟随解锁显现：未解锁时该入口不可见，解锁后同步显示 */
    if (dnavLogEl) dnavLogEl.style.display = '';
    /* 调试模式入口同样跟随解锁显现：设置页若已渲染则立即显示该行 */
    var dbgRowEl = document.getElementById('setDebugRow');
    if (dbgRowEl) dbgRowEl.style.display = '';
    /* 开屏页面开关同样跟随解锁显现（b98）：未解锁不可见，解锁后立即显示该行 */
    var splashRowEl = document.getElementById('setSplashRow');
    if (splashRowEl) splashRowEl.style.display = '';
    /* b200：解锁成功不再提示 —— 密码对了直接进，多一条状态栏反而暴露栏目名 */
    /* 解锁成功即关停本机回环服务，避免端口长期暴露。 */
    try {
      if (window.AndroidPeak && typeof AndroidPeak.stop === 'function'){
        AndroidPeak.stop();
      }
    } catch (e) {}
  }
  function closePeakPwd(){
    var m = document.getElementById('peakPwdMask');
    if (m && m.parentNode) m.parentNode.removeChild(m);
    /* 关闭密码框即关停按需启动的取密服务，127.0.0.1 端口立即停止监听。 */
    try {
      if (window.AndroidPeak && typeof AndroidPeak.stop === 'function'){ AndroidPeak.stop(); }
    } catch (e) {}
  }
  function openPeakPwd(){
    if (document.getElementById('peakPwdMask')) return;
    /* 按需启动本机取密服务：只在这一刻开始监听 127.0.0.1，关闭或解锁即停。
       start() 返回实际监听端口，0 表示全部候选端口都不可用。 */
    try {
      if (window.AndroidPeak && typeof AndroidPeak.start === 'function'){
        var sp = AndroidPeak.start();
        /* b200：失败不再弹提示（会暴露取密服务的存在），只写错误日志，
           需要排查时到「我的 → 错误日志」看。 */
        if (!sp){ try { elogAdd('peak', '[Peak] 取密服务启动失败（端口均不可用）'); } catch (e) {} }
      }
    } catch (e) {}
    var mask = document.createElement('div');
    mask.id = 'peakPwdMask';
    mask.className = 'pwd-mask';
    /* data-surface="sheet"：玻璃风格靠这一个钩子给「浮在遮罩上的面板」换材质
       （白纸 + 黑系 fill，见 ui-glass.css §7c）。漏了它就是玻璃下变回灰的。 */
    setHtml(mask, '<div class="pwd-box" data-surface="sheet">' +
      '<div class="pwd-t">请输入访问密码</div>' +
      '<input class="pwd-in" id="peakPwdInput" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" inputmode="text" maxlength="32" placeholder="请输入密码">' +
      '<div class="pwd-ops"><button class="ghost" id="peakPwdCancel">取消</button>' +
      '<button class="ghost" id="peakPwdOk">确定</button></div></div>', '21-peak:118');
    document.body.appendChild(mask);
    var inp = document.getElementById('peakPwdInput');
    function submit(){
      var v = (inp && inp.value) ? String(inp.value).trim() : '';
      if (v === peakPwd()){ closePeakPwd(); unlockPeak(); }
      else { if (inp) inp.value = ''; setStatus('密码错误', true); }
    }
    var ok = document.getElementById('peakPwdOk');
    var cc = document.getElementById('peakPwdCancel');
    if (ok) ok.addEventListener('click', submit);
    if (cc) cc.addEventListener('click', closePeakPwd);
    mask.addEventListener('click', maskClick(function(ev){ if (ev.target === mask) closePeakPwd(); }));
    if (inp){
      inp.addEventListener('keydown', function(ev){ if (ev.key === 'Enter') submit(); });
      setTimeout(function(){ try { inp.focus(); } catch (e) {} }, 40);
    }
  }
  /* 连点计数：从第一次点击开始计时，必须在 PEAK_TAP_WINDOW 毫秒内点满 PEAK_TAP_NEED 次
     才弹密码框；超时（含第 5 次落在窗口外）立即清零重来。入口为设置面板「版本」行。 */
  var PEAK_TAP_WINDOW = 2000;
  var peakTapFirst = 0;
  function peakTap(){
    /* 已解锁后，版本行连点入口失效：不再弹密码框。 */
    if (peakRevealed){
      peakTapFirst = 0;
      peakTapCount = 0;
      return;
    }
    var now = Date.now();
    if (!peakTapFirst || (now - peakTapFirst) > PEAK_TAP_WINDOW){
      peakTapFirst = now;
      peakTapCount = 1;
    } else {
      peakTapCount++;
    }
    if (peakTapCount >= PEAK_TAP_NEED){
      peakTapFirst = 0;
      peakTapCount = 0;
      /* 隐藏入口前置条件：必须先开启「后台保活」，否则不弹密码框。
         b200：提示改为完全静默 —— 原来会 setStatus('请先开启「后台保活」后再试')，
         等于把「有个隐藏入口 + 需要保活」这两件事直接告诉误触的用户。
         现在误触连点只是「什么也没发生」，与「这个位置本来就没功能」无法区分。 */
      if (!isKeepAliveOn()){
        return;
      }
      openPeakPwd();
    }
  }
  /* Peak 播放代理地址：
     <video> 的媒体请求（尤其 Range 续传）不会走 shouldInterceptRequest，
     故改用 Java 侧本地 HTTP 代理服务器，由它带 Referer/UA 去上游拉流（文档 7.1）。 */
  function peakProxyUrl(u, viewkey){
    if (!u) return '';
    var p = window.__PEAK_PROXY_PORT__ || 0;
    if (!p) return u;  /* 代理未就绪时兜底直连 */
    var k = viewkey || '';
    return 'http://127.0.0.1:' + p + '/proxy?url=' + encodeURIComponent(u)
        + '&viewkey=' + encodeURIComponent(k);
  }

  /* Peak 直链播放：m3u8/mp4 走本地代理后喂 <video>，不走夸克解析 */
  function playPeakSource(src, d){
    if (!src || !src.url){
      setStatus('无效的播放地址', true);
      return;
    }
    /* 直播入口传 d.live = true。这里统一进/出直播模式，
       避免每个入口各写一遍、漏掉某个入口就出现「直播里有倍速」。 */
    if (d && d.live) enterLiveMode();
    else exitLiveMode();
    /* b201：只有从直链/直播入口进来的播放才允许「按时长自动降级为点播」。
       其余（Peak 正常点播等）显式关掉，避免上一次直链留下的标志串到这次播放上。 */
    if (!(d && d.live)){
      try { liveResolveOff(); } catch (e) {}
    }
    ptitleEl.textContent = (d && d.title) || '';
    curSourceIdx = -1;
    curEpisodeIdx = -1;
    /* 从本地播放切换过来：清掉本地态，选集抽屉回到「线路 + 剧集」 */
    dlCurId = '';
    /* 直播保留菜单按钮（投屏/小窗/画面尺寸仍有用），影视才摘掉。
       注意这行在 enterLiveMode() 之后执行，无脑 remove 会把直播菜单按钮
       又藏回去 —— 曾因此出现「直播里没有菜单入口」。 */
    if (!isLiveMode) plEpEl.classList.remove('show');
    closeDrawer();
    hintEl.textContent = '';
    setLoadingText(LOADING_TXT_NET);
    loadingEl.classList.add('show');
    playerEl.classList.add('show');
    playerEl.classList.remove('hideui');
    if (window.AndroidFullscreen && typeof window.AndroidFullscreen.setKeepScreenOn === 'function'){
      try { window.AndroidFullscreen.setKeepScreenOn(true); } catch (e) {}
    }
    clearStallWatch();
    stallCount = 0;
    /* 首帧计时从这次起播重新算：不清掉会把上一部片/上一条直播的
       起始时间带过来，导致一进去就「已等待 45s」直接报超时。 */
    firstFrameAt = 0;
    /* b117：中途重连标志同理归零。不清掉的话，上一部片断流留下的 true
       会让新片首帧只等 4s 就被判卡顿，正常起播反而报「网络波动」。 */
    midStreamRetry = false;
    videoEl.removeAttribute('src');
    resetBar();
    showUI();
    videoEl.preload = 'auto';
    /* 默认直连：实测 CDN 证书有效（严格校验 ssl_verify_result=0）、不校验 Referer
       （无 Referer 也返回完整 206/200）、完整下载 66MB/1195s 成功。直连链路最短，
       不经过自写代理，避免代理长连接被 CDN 切断导致「播 1-2 分钟即停」。
       仅当直连反复断流时，由 handleStall 切到本地代理（8MB 短连接分段）兜底。 */
    curPeakUrl = src.url;
    curPeakKey = (d && d.viewkey) || src.viewkey || '';
    peakUsingProxy = false;
    videoEl.src = curPeakUrl;
    videoEl.load();
    try { videoEl.playbackRate = curRate; } catch (e) {}
    var p = videoEl.play();
    if (p && p.catch) p.catch(function(){});
    /* 这里不要 remove('show')：起播到出首帧之间有一段真空（直播 HLS 尤其明显，
       要拉清单→拉首分片→解析→解码），期间视频区只有一个播放键图标，
       用户完全无法判断「在加载」还是「这个源坏了」。
       现在把遮罩留着，等 playing 事件（真的出画面了）或首帧超时才移除。
       armStallWatch 负责兜底：超时会清遮罩并写明确原因。 */
    armStallWatch(isLiveMode ? 6000 : 0);
  }

  /* b329：只保留「切到影视模式」一条路径 —— 'peak' 分支随 Peak 源一起删除。
     调用方本来也全是 setMode('movie')，行为不变。 */
  function setMode(m){
    if (searchMode === m) return;
    searchMode = 'movie';
    /* 固定影视模式：仅展示搜索结果，不再自动加载片库分类 */
    kwEl.placeholder = '输入影视名，如：哆啦A梦';
    if (libTab === 'search') restoreSearchTab();
    else {
      libTab = 'search';
      restoreSearchTab();
    }
  }

  /* libtabs 已移除：影视模式不再显示分类按钮栏，分类功能移至分类页 */
  /* ===== 追剧更新提醒（b185）=====

     设计约束（重要，照着做别改）：
     1. 绝不做后台定时任务。只在冷启动与用户手动触发时检查，读时间戳限流。
        后台轮询会带来耗电、流量、源站封 IP 三重问题，这个功能不值得那个代价。
     2. 串行请求，每条间隔 800ms。并发 20 条会立刻触发源站风控 ——
        参考 18-movie.js 里「反复点集数是最容易撞风控的路径」那条注释。
     3. 单次最多检查 20 条，且距上次检查不足 6 小时直接跳过。
     4. 任何失败静默跳过，不弹窗、不打断用户。这是加分项，不是主线功能。

     数据存放：不另开存储键，直接扩展收藏条目自身的字段 ——
       lastEp       上次记录的总集数（用户看过的/收藏时的）
       newEp        本次检测到的更新集数
       epCheckedAt  该条上次检查时间
     理由同收藏标签：上限 200 条，扫全量足够快，双份数据必然有不同步风险。 */

  var EPWATCH_MIN_INTERVAL = 6 * 3600 * 1000;   /* 全局限流：6 小时 */
  var EPWATCH_MAX_PER_RUN = 20;                 /* 单次最多检查条数 */
  var EPWATCH_GAP = 800;                        /* 串行间隔（ms） */

  /* b196：取消独立总开关，改为「追剧清单是否为空」即功能开关。
     原设计（b185）有一个 sp_epwatch_sw_v1 总开关，默认关闭，用户必须先开开关
     再挑剧，两步才能用，很容易只做了第一步就以为功能没生效。
     现在只看清单：清单里有剧就自动检查，清空就自然停止。 */

  /* 是否在追剧清单中。清单直接存在收藏条目的 watching 字段上
     （理由同 tags / lastEp：上限 200 条，扫全量足够快，双份数据必然不同步）。 */
  function epwatchIsWatching(it){
    return !!(it && it.watching);
  }

  /* 追剧清单里的所有条目 */
  function epwatchWatchingList(){
    var all = getFavs(), out = [];
    for (var i = 0; i < all.length; i++){
      if (epwatchIsWatching(all[i])) out.push(all[i]);
    }
    return out;
  }

  /* 功能是否启用：清单非空即启用（旧的总开关已废弃） */
  function epwatchEnabled(){
    return epwatchWatchingList().length > 0;
  }

  /* 把某条收藏加入/移出追剧清单。返回加入后的状态。 */
  function epwatchSetWatching(key, on){
    var list = asArray(lsGet(FAV_KEY, [])), hit = false;
    for (var i = 0; i < list.length; i++){
      if (!list[i] || list[i].key !== key) continue;
      if (on){
        list[i].watching = true;
        /* 刚加入清单时建立集数基线：否则首次检查会把已播完的老剧
           整季都报成「新更新」。与收藏时的基线口径保持一致（取各线路最大值）。 */
        if (!list[i].lastEp && list[i].curEp) list[i].lastEp = list[i].curEp;
      } else {
        delete list[i].watching;
        /* 退出清单即清掉该条的更新标记，避免红点计数挂在已经不再追的剧上 */
        list[i].newEp = 0;
      }
      hit = true;
      break;
    }
    if (hit){ lsSet(FAV_KEY, list); renderProfile(); }
    return hit;
  }

  /* 上次检查时间戳。单独存一个键而不是取收藏条目的最大值 ——
     条数为 0 时也要能记录「查过了」，否则收藏为空时会每次启动都跑一遍空循环。 */
  /* 今日日期串（本地时区）。用于「当天累计」与「每天只查一次」的判定，
     不能用 toISOString —— 那是 UTC，东八区凌晨会被算成前一天。 */
  function epwatchToday(){
    var d = new Date();
    var p = function(n){ return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function epwatchLastRunAt(){
    return lsGet('sp_epwatch_last_v1', 0) || 0;
  }
  function epwatchMarkRun(){
    lsSet('sp_epwatch_last_v1', Date.now());
  }

  /* 「最近一次发现更新的日期」（'YYYY-MM-DD'）。b317（2A）
     用途：当天只要发现过更新，就不再自动检查 —— 更新以「天」为粒度，
     同一天反复查既费流量又撞源站风控，且新发现的增量还得靠 newEp 展示，
     多查一次会把它清掉（见 epwatchStore 的 1B 分支）。
     与 epwatchLastRunDay 的区别：那是「上次跑没跑过」，这是「上次有没有查到东西」。
     手动（force=true）不受它限制 —— 用户主动点就是要确认。 */
  function epwatchFoundDay(){
    return lsGet('sp_epwatch_foundday_v1', '') || '';
  }
  function epwatchMarkFound(){
    lsSet('sp_epwatch_foundday_v1', epwatchToday());
  }

  /* 本轮检查是否发现过更新。每轮开头清 false，单条命中后置 true。 */
  var epwatchRunFound = false;

  /* 上次检查发生在哪一天（'YYYY-MM-DD'，本地时区）。
     与 epwatchLastRunAt 的时间戳配合：时间戳用于「最小间隔」，
     日期串用于「每天一次」—— 两者判据不同，不能互相替代。 */
  function epwatchLastRunDay(){
    var ts = epwatchLastRunAt();
    if (!ts) return '';
    try {
      var d = new Date(ts);
      var p = function(n){ return (n < 10 ? '0' : '') + n; };
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    } catch (e) { return ''; }
  }

  /* b318：原来的「已读水位 seenEp」整套判据已废弃。
     它带来的问题是同一个屏幕上两个地方说法不一 ——
     进一次收藏页就把 seenEp 抬到 curEp、顶部提示消失，
     而卡片徽标读的是 newEp，照样显示「更新 N 集」。
     现在顶部提示、卡片徽标、检查 toast 三处统一看 newEp。
     老数据里残留的 seenEp 字段不再读，也不影响任何逻辑。 */

  /* 待通知的条数（「我的」页顶部提示用）。
     b196：只统计追剧清单内的条目 —— 不在清单里的收藏本来就不检查。
     b317（3A）：判据统一为 newEp —— 与卡片徽标、检查结果的 toast 同一个来源。
     原来是 b199 的「已读水位 seenEp」，那套会导致：
       进一次收藏页（epwatchClearAll 把 seenEp 抬到 curEp）→ 顶部提示消失，
       但卡片徽标还在显示「更新 N 集」→ 同一屏上两个地方说法不一。
     现在顶部提示的消失时机 = 下次检查确认没有新集（epwatchStore 的清零分支），
     与徽标完全同步。 */
  function epwatchPendingCount(){
    var list = epwatchWatchingList(), n = 0;
    for (var i = 0; i < list.length; i++){
      var it = list[i];
      if (it && typeof it.newEp === 'number' && it.newEp !== 0) n++;
    }
    return n;
  }

  /**
   * 本次检查发现「集数有变化」的条数（b229）。
   *
   * <p>b317 起与 epwatchPendingCount 同口径（都看 newEp），
   * 保留这个函数是因为它的调用点在检查收尾处，语义是「这一轮查到了几部」。</p>
   */
  function epwatchNewEpCount(){
    var list = epwatchWatchingList(), n = 0;
    for (var i = 0; i < list.length; i++){
      var it = list[i];
      if (it && typeof it.newEp === 'number' && it.newEp !== 0) n++;
    }
    return n;
  }

  /* 取追剧清单中「有更新」的条目，供通知条/红点展开用。
     b317（3A）：口径同上，看 newEp。 */
  function epwatchPendingItems(){
    var out = [], list = epwatchWatchingList();
    for (var i = 0; i < list.length; i++){
      var it = list[i];
      if (it && typeof it.newEp === 'number' && it.newEp !== 0) out.push(it);
    }
    return out;
  }

  /* 用户看过某条更新后清零。参数 key 为收藏的 key。 */
  function epwatchClear(key){
    var list = asArray(lsGet(FAV_KEY, [])), hit = false;
    for (var i = 0; i < list.length; i++){
      if (list[i] && list[i].key === key && list[i].newEp){
        list[i].newEp = 0;
        /* 顺手把 lastEp 抬到当前总集数，否则下次检查会把同一批「更新」再报一遍 */
        if (list[i].curEp) list[i].lastEp = list[i].curEp;
        hit = true;
      }
    }
    if (hit){ lsSet(FAV_KEY, list); renderProfile(); }
    return hit;
  }

  /* b318：原 epwatchClearAll（进收藏页就清顶部提示）已删除 ——
     它只抬 seenEp，而现在没有任何判据读 seenEp 了。
     顶部提示的消失时机改为「下次检查确认没有新集」（epwatchStore 的清零分支），
     与卡片徽标同步。 */

  /* 入口：force=true 跳过 6 小时限流（用户手动触发/刚开启开关） */
  function epwatchMaybeRun(force){
    if (!epwatchEnabled()) return;
    if (!force && (Date.now() - epwatchLastRunAt()) < EPWATCH_MIN_INTERVAL) return;

    /* b317（2A）：当天「发现过更新」才停，不是「查过一次」就停。
       原 b300 的实现是「每天只自动检查一次」，不管有没有查到东西 ——
       这样白天第一次没查到、晚上源站更新了，用户再也等不到自动检查。
       现在的规则：
         · 当天查到过更新 → 剩下的时间不再自动检查（force 除外）；
         · 当天只是查过、没查到 → 仍可在 6 小时间隔之后再次自动检查。
       用日期串比较而不是固定 24 小时：用户晚上 23:50 查过，
       第二天 0:10 应该能再查，固定间隔会挡住他。
       force=true（用户主动点按钮）仍然放行 —— 主动操作不该被拦。 */
    if (!force && epwatchFoundDay() === epwatchToday()){
      return;
    }

    /* b196：只查「追剧清单」里的条目，不再是全部收藏。
       用户的收藏里往往有很多只是「留着看看」的片子，逐部查详情既慢又会撞源站风控，
       而且大部分更新提醒对他没意义。改由用户自己挑出真正在追的剧。
       仍然限定影视类（短剧走夸克链接，没有集数概念）。 */
    var all = epwatchWatchingList(), todo = [];
    for (var i = 0; i < all.length && todo.length < EPWATCH_MAX_PER_RUN; i++){
      var it = all[i];
      if (!it || it.kind !== 'movie' || !it.mid) continue;
      todo.push(it);
    }
    /* 没有可查的就记一次时间戳，避免每次启动都白跑一遍 */
    if (!todo.length){ epwatchMarkRun(); return; }

    /* b197：开始检查前先告知用户，否则冷启动后突然跳出「发现更新」会显得莫名其妙。
       用 toastMsg（原生 Toast）而不是 setStatus —— 后者在非首页时会被直接丢弃
       （见 homeStatusAllowed），而检查完成时用户很可能正停在分类页或我的页。 */
    epwatchRunFound = false;
    epwatchToast('📺 正在检查 ' + todo.length + ' 部追剧的更新…');
    epwatchNext(todo, 0, force);
  }

  /* 串行链：查完一条再 setTimeout 下一条，天然实现间隔，且不会堆积请求 */
  function epwatchNext(list, i, force){
    if (i >= list.length){
      epwatchMarkRun();
      /* b317（2A）：本轮发现过更新就记下今天的日期 ——
         当天剩下的时间不再自动检查（见 epwatchMaybeRun 的闸门）。 */
      if (epwatchRunFound) epwatchMarkFound();
      /* b317（3A）：自动/手动统一用同一个口径 —— newEp（也就是卡片徽标读的那个值）。
         原来是两套：
           · 自动用 pendingCount（比 seenEp）→ 进过收藏页后被抬到 curEp，
             于是永远报「暂无更新」，而徽标还在显示「更新 N 集」；
           · 手动用 newEpCount。
         用户看到的是徽标，所以提示就该跟徽标一致。
         顺带删掉了 force 分支里「暂无新集 / 暂无更新」两种文案的分叉，
         现在两处文案相同。 */
      var nNew = epwatchNewEpCount();
      if (nNew > 0) epwatchToast('📺 ' + nNew + ' 部追剧有更新');
      else epwatchToast('📺 追剧检查完成，暂无更新');
      try { renderProfile(); } catch (e) {}
      return;
    }
    var it = list[i];
    var wait = (i === 0) ? 0 : EPWATCH_GAP;

    setTimeout(function(){
      epwatchCheckOne(it, function(){
        epwatchNext(list, i + 1, force);
      });
    }, wait);
  }

  /* 检查单条。无论成功失败都必须调用 done()，否则整条串行链会卡死。 */
  function epwatchCheckOne(it, done){
    var finished = false;
    function finish(){ if (!finished){ finished = true; done(); } }

    /* 看门狗：网络卡住（源站不响应且 fetch 无超时）时 15 秒强制放行，
       否则一条卡死会让后续所有条目都不再检查，用户完全无感却功能全失。 */
    var watchdog = setTimeout(finish, 15000);

    try {
      /* mvUrl 只返回 URL 字符串，无可用源时是空串 ——
         必须先判空再 fetch，否则会请求 BASE_URL 本身并拿到 index.html 当 JSON 解析。
         b199：这里原本传 it.srcId（字符串），而 mvUrl 的 o.src 要求的是「源对象」
         （内部要读 s.builtin / s.engine 判断引擎类型）。字符串上这两个属性都是
         undefined，条件必然为假，mvUrl 直接返回空串 → 下面的 !u 分支静默 return，
         于是追剧检查从未真正发出过任何请求，永远显示「没有更新」。
         必须先用 findSource 把 id 还原成源对象，与 15-player-b / 18-movie 的用法一致。 */
      var _src = findSource(it.srcId) || curSource();
      var u = mvUrl('detail', { id: it.mid, src: _src });
      if (!u){ clearTimeout(watchdog); finish(); return; }

      fetch(u).then(function(r){ return r.json(); }).then(function(res){
        clearTimeout(watchdog);
        /* 详情响应结构：{ code:0, name, sources:[ { episodes:[...] } ] }
           集数挂在每条线路下（见 18-movie.js 的 s.episodes），不是顶层字段。
           多线路集数可能不一致（某些线路缺最后几集），取最大值，
           否则会漏报更新 —— 这也是用户最容易察觉的「明明更新了却说没更新」。 */
        if (res && res.code === 0){
          var srcs = res.sources || [], cur = 0;
          for (var k = 0; k < srcs.length; k++){
            var eps = (srcs[k] && srcs[k].episodes) || [];
            if (eps.length > cur) cur = eps.length;
          }
          /* 用 epwatchStore 的返回值判断「这条本次有没有发现更新」，
             命中就把本轮标记置上（跑完后据此写 foundDay / 决定明天还查不查）。 */
          if (cur > 0 && epwatchStore(it.key, cur) !== 0) epwatchRunFound = true;
        }
        finish();
      }).catch(function(){
        clearTimeout(watchdog);
        finish();     /* 静默跳过：源站挂了不该打扰用户 */
      });
    } catch (e) {
      clearTimeout(watchdog);
      finish();
    }
  }

  /* 落盘单条的检查结果。
     lastEp 语义要小心：用户从没看过这部剧（lastEp 未定义）时，
     不能把「当前总集数」当成更新 —— 那会把所有老剧都报成新更新。
     所以首次检查只记录基线（curEp / lastEp），不置 newEp。 */
  function epwatchStore(key, cur){
    var list = asArray(lsGet(FAV_KEY, [])), hit = false, outNewEp = 0;
    for (var i = 0; i < list.length; i++){
      var r = list[i];
      if (!r || r.key !== key) continue;
      r.epCheckedAt = Date.now();
      r.curEp = cur;
      if (!r.lastEp){
        /* 首次：建立基线，不报更新 */
        r.lastEp = cur;
        r.newEp = 0;
        r.newEpDay = epwatchToday();
      } else if (r.lastEp === cur){
        /* b317（1B）：集数没变 → 说明上次那批「更新」已经被基准吃掉了，
           徽标（newEp）该收掉，否则会一直挂着：
             源站 3 天没更新，标题上还写着「更新 3 集」，手动检查也一直说有。
           这是 b300「保留 newEp」的反向修正 —— b300 当时是为了解决
           「同一天查两次，第二次把第一次的增量抹掉」，
           但那个问题真正该由「当天发现过更新就不再自动检查」来解决（见 epwatchMaybeRun），
           而不是靠让徽标永久挂着。
           副作用（已知、可接受）：用户当天手动再点一次「立即检查」，
           若源站没有新集，徽标会被清掉。 */
        r.newEp = 0;
        r.newEpDay = epwatchToday();
      } else {
        /* 集数有变化：按「当天累计」计算，而不是「相对上一次检查的增量」。
           这样同一天多次检查得到的新集数不会因为刷新而丢失。
           跨天则重新从当天基线算起 —— 用 newEpDay 记录累加所属的日期。 */
        var today = epwatchToday();
        var prev = (r.newEpDay === today && typeof r.newEp === 'number') ? r.newEp : 0;
        r.newEp = prev + (cur - r.lastEp);
        r.newEpDay = today;
        r.lastEp = cur;
      }
      hit = true;
      outNewEp = (typeof r.newEp === 'number') ? r.newEp : 0;
      break;
    }
    if (hit) lsSet(FAV_KEY, list);
    if (!hit) return 0;
    /* 返回值：本条本次算出的 newEp（0=没变化）。调用方据此判断「本次有没有发现更新」。 */
    return outNewEp;
  }

  /* 追剧功能的统一提示出口（b197）。
     必须用 toastMsg（原生 Toast）而不是 setStatus：
       setStatus 在非首页时会被 homeStatusAllowed 直接丢弃，
       而检查是在冷启动后台跑的，用户当时不一定在首页，
       用 setStatus 等于提示随机丢失。
     单条检查失败仍然静默（源站抖动不该打扰用户），只有整体结果才提示。 */
  function epwatchToast(msg){
    try { toastMsg(msg); } catch (e) {}
  }

  /* 保留旧名字供其他位置调用（语义等价于 toast） */
  function epwatchNotify(n){
    epwatchToast('📺 ' + n + ' 部追剧有更新');
  }

  /* 冷启动入口。延迟 4 秒：等首屏渲染与列表请求先走完，
     否则会和分类页/首页的并发请求撞在源站风控上。 */
  function epwatchBoot(){
    if (!epwatchEnabled()) return;
    setTimeout(function(){ epwatchMaybeRun(false); }, 4000);
  }
  /* ===== 搜索历史（b187）=====

     设计取舍：
     1. 只做「历史 + 一键重搜」，不做拼音搜索。
        拼音要内置 3500 字首字母表（约 12KB 压缩后），对 650KB 的包体是净增 2%，
        而源站接口本身不支持拼音查询 —— 真做拼音只能本地重排已有结果，
        收益远小于成本，这个需求先不做。
     2. 历史存纯字符串数组，不存时间戳/次数。
        用户要的是「快速点回上次搜的词」，不是搜索统计。
        排序规则就一条：最近搜过的排最前。
     3. 面板挂在 .searchbar 内绝对定位，跟随键盘上移 ——
        复用已有的 --vvh / --vvt（15-player-b.js 的 syncVvVars 维护），
        不再自己监听 visualViewport 算键盘高度（那套逻辑已经有了，重复实现必然不同步）。 */

  var SEARCH_HIST_KEY = 'sp_search_hist_v1';
  var SEARCH_HIST_MAX = 20;

  /* 读历史。永远返回数组，容忍脏数据（手工改过 localStorage 也不能炸） */
  function getSearchHist(){
    var v = lsGet(SEARCH_HIST_KEY, []);
    if (!(v instanceof Array)) return [];
    var out = [];
    for (var i = 0; i < v.length && out.length < SEARCH_HIST_MAX; i++){
      var s = String(v[i] == null ? '' : v[i]).trim();
      if (s) out.push(s);
    }
    return out;
  }

  /* 记一条搜索历史。去重（大小写不敏感）后置顶。 */
  function addSearchHist(kw){
    kw = String(kw == null ? '' : kw).replace(/\s+/g, ' ').trim();
    if (!kw) return;
    var list = getSearchHist(), out = [kw];
    for (var i = 0; i < list.length && out.length < SEARCH_HIST_MAX; i++){
      if (list[i].toLowerCase() !== kw.toLowerCase()) out.push(list[i]);
    }
    lsSet(SEARCH_HIST_KEY, out);
  }

  function clearSearchHist(){
    lsSet(SEARCH_HIST_KEY, []);
  }

  /* 面板 DOM（延迟取，避免模块加载顺序问题） */
  function shistEl(){
    return document.getElementById('shist');
  }

  /* 渲染并展开面板。没有历史时直接不显示（不弹一个空框）。 */
  function renderSearchHist(){
    var box = shistEl();
    if (!box) return;
    var list = getSearchHist();
    if (!list.length){
      box.classList.remove('show');
      setHtml(box, '', '21b-shist:empty');
      return;
    }
    var html = '<div class="shist-h"><span>最近搜索</span>' +
      '<button class="shist-clr" type="button" id="shistClear">清空</button></div>' +
      '<div class="shist-list">';
    for (var i = 0; i < list.length; i++){
      html += '<button class="shist-item" type="button" data-shist="' + esc(list[i]) + '">' +
        esc(list[i]) + '</button>';
    }
    html += '</div>';
    setHtml(box, html, '21b-shist:list');
    box.classList.add('show');
  }

  function hideSearchHist(){
    var box = shistEl();
    if (box) box.classList.remove('show');
  }

  /* 绑定交互。只绑一次（用 dataset.bound 守卫，和项目其它地方一致）。 */
  function bindSearchHist(){
    if (bindSearchHist.__done) return;
    bindSearchHist.__done = true;

    /* 聚焦且为空 → 展示历史。用 focus 而非 click：
       有些机型第一次点输入框只聚焦不弹键盘，第二次才弹，focus 更早更可靠。 */
    kwEl.addEventListener('focus', function(){
      if (!kwEl.value.trim()) renderSearchHist();
    });

    /* 清除按钮（b230）：首页搜索框改为 type=text 后不再有原生蓝色 ×，
       改用自绘的灰色 ✕，与订阅/文档两处搜索框行为一致。
       按钮常驻 DOM 只切 display —— 若按需增删节点，点一次就要重建结构，
       输入框会被替换掉而丢焦点。 */
    var kwClrEl = document.getElementById('kwClr');
    if (kwClrEl){
      try { kwClrEl.innerHTML = icon('close'); } catch (e) {}
      kwClrEl.addEventListener('mousedown', function(ev){
        /* 阻止默认：否则点按钮会让输入框失焦，历史面板跟着收起 */
        ev.preventDefault();
      });
      kwClrEl.addEventListener('click', function(){
        kwEl.value = '';
        kwClrEl.style.display = 'none';
        try { kwEl.focus(); } catch (e) {}
        renderSearchHist();
      });
    }
    function syncKwClr(){
      if (!kwClrEl) return;
      kwClrEl.style.display = kwEl.value ? '' : 'none';
    }
    syncKwClr();

    /* 输入内容变化：有字就收起面板（避免挡住用户看自己输入的内容） */
    kwEl.addEventListener('input', function(){
      syncKwClr();
      if (kwEl.value.trim()) hideSearchHist();
      else renderSearchHist();
    });

    /* 失焦收起。用延迟：点面板里的条目时，mousedown 会先触发 blur，
       若立即收起，click 就落不到条目上（「点了没反应」的典型成因）。 */
    kwEl.addEventListener('blur', function(){
      setTimeout(hideSearchHist, 180);
    });

    /* 面板内点击：条目直接搜索 / 清空历史 */
    var box = shistEl();
    if (box){
      box.addEventListener('mousedown', function(ev){
        /* 阻止默认：否则输入框失焦，面板被收起，click 事件丢失 */
        ev.preventDefault();
      });
      box.addEventListener('click', function(ev){
        var el = ev.target;
        while (el && el !== box){
          if (el.id === 'shistClear'){
            clearSearchHist();
            hideSearchHist();
            setStatus('已清空搜索历史');
            return;
          }
          var kw = el.getAttribute && el.getAttribute('data-shist');
          if (kw){
            /* 点历史条目：填入并直接搜索，省掉一次「再点搜索按钮」 */
            kwEl.value = kw;
            hideSearchHist();
            if (kwEl.blur) kwEl.blur();
            doSearch();
            return;
          }
          el = el.parentNode;
        }
      });
    }
  }
  /* =======================================================================
     b286：账号体系（登录 / 注册 / 账号主页 / 云备份）
     -----------------------------------------------------------------------
     当前阶段只做 UI + 本地假实现，目的是先把交互流程和视觉定下来，
     网络层留成「可替换的适配器」，接入真实服务器时只改 ACCOUNT_CFG.apiBase。

     【为什么要留适配器而不是直接 fetch】
     本项目前端跑在 https://shortplay.local/（shouldInterceptRequest 拦截），
     所有 /api/* 都由 Android 侧 ApiRouter 本地处理。账号接口目前没有后端，
     若前端直接 fetch 会拿到 404。所以：
       · ACCOUNT_CFG.mode = 'local'   → 走本地 localStorage 模拟（当前）
       · ACCOUNT_CFG.mode = 'remote'  → 走真实 /api/account/*（以后）
     两种模式共用同一套 accountCall()，UI 代码完全不感知差异。

     【单账号互斥】
     需求明确「只能同时登录一个账号，想登录其他账号得先退出当前账号」。
     落地方式：会话只存一份（ACCOUNT_SESSION_KEY），登录前先检查是否已有会话，
     有则直接提示先退出，不做「自动顶掉」——顶掉会让用户丢数据且无感知。
     服务端接入后由后端再校验一次（本地校验只是为了给出即时反馈）。
     ======================================================================= */

  /* 账号接口配置：接入真实服务器时改这里，UI 与业务代码不动 */
  var ACCOUNT_CFG = {
    /* 'local' = 本地模拟（无后端）；'remote' = 真实接口 */
    mode: 'local',
    /* 真实接口基址：留空表示同源（本站 /api/account/*）。
       将来若有独立账号服务，填完整地址如 'https://api.example.com'。 */
    apiBase: '',
    /* 本地模拟的网络延迟（毫秒）：让加载态可见，避免闪一下就完成。
       接真实接口后此值不再生效。 */
    fakeLatency: 420
  };

  var ACCOUNT_SESSION_KEY = 'ac_session_v1';   /* 单会话：{ userId, username, token, loginAt } */
  var ACCOUNT_USERS_KEY = 'ac_users_v1';       /* 本地模拟的账号表（仅 mode='local' 使用） */
  var ACCOUNT_CLOUD_KEY = 'ac_cloud_v1';       /* 云备份快照：{ userId, at, payload } */

  /* 与账号绑定的数据类型 —— 用户明确只同步这 5 类。
     key 用于读写 localStorage，label 用于 UI 展示，icon 用内置图标名。 */
  var ACCOUNT_SYNC_ITEMS = [
    { key:'profile',  label:'昵称与头像',   icon:'user',    storage:'sp_profile_v1' },
    { key:'history',  label:'历史播放',     icon:'history', storage:'sp_history_v1' },
    { key:'fav',      label:'我的收藏',     icon:'star',    storage:'sp_fav_v1' },
    { key:'favTags',  label:'收藏页标签',   icon:'settings', storage:'sp_fav_tags_v1' },
    /* 跳转管理不是单键，而是 pl_jump_v3:<作品名>|<源名> 的动态前缀键
       （见 15-player-b.js:432）。storage 这里写前缀，读写时按前缀扫描。 */
    { key:'jump',     label:'跳转管理',     icon:'link',    storage:'pl_jump_v3:', prefix:true },
    /* b288：新增两类「源」数据。
       播放源 = 用户自定义的影视源列表（sp_sources_v1），
       订阅源 = 直播订阅（sp_live_sub_v1）。
       这两类换设备后重新配置成本最高，最值得云备份。 */
    { key:'sources',  label:'播放源',       icon:'compass',  storage:'sp_sources_v1' },
    { key:'liveSub',  label:'订阅源',       icon:'tv',       storage:'sp_live_sub_v1' }
  ];

  /* 当前会话缓存到内存，避免每帧都读 localStorage */
  var acSession = null;

  /* ============ 加密存储适配（b292）============
     账号表 / 会话 / 云备份原先明文存在 localStorage（leveldb 可读）。
     现在改走 window.RMPStore（Android Keystore AES-256-GCM 加密）。

     三个必须处理的细节：
       ① 桥不可用（浏览器调试、老版本）→ 回退 localStorage，功能不能断；
       ② 返回值三态：正常值 / ""（不存在）/ "!ERR:"（失败）。
          绝不能把失败当「不存在」，否则会用空数据覆盖真实账号；
       ③ 首次启动要把 localStorage 里的旧明文搬进加密存储再删掉，
          不删等于没加密（leveldb 里仍留着明文副本）。 */

  var RMPStoreErrPrefix = '!ERR:';

  function acStoreAvailable(){
    return !!(window.RMPStore && typeof window.RMPStore.get === 'function');
  }

  /* 读敏感键。返回 { ok, value, missing, error } */
  function acSecureGet(key){
    if (!acStoreAvailable()){
      /* 回退：直接读 localStorage，语义保持不变 */
      var raw = null;
      try { raw = localStorage.getItem(key); } catch (e) {}
      if (raw === null) return { ok:true, value:null, missing:true };
      try { return { ok:true, value:JSON.parse(raw) }; }
      catch (e) { return { ok:false, error:'数据格式损坏' }; }
    }
    var r;
    try { r = window.RMPStore.get(key); } catch (e) { r = RMPStoreErrPrefix + '桥调用失败'; }
    if (r === null || r === undefined) r = '';
    r = String(r);
    if (r.indexOf(RMPStoreErrPrefix) === 0){
      return { ok:false, error:r.substring(RMPStoreErrPrefix.length) };
    }
    if (r === '') return { ok:true, value:null, missing:true };
    try { return { ok:true, value:JSON.parse(r) }; }
    catch (e) { return { ok:false, error:'数据格式损坏' }; }
  }

  /* 写敏感键。返回 null 表示成功，否则是错误说明 */
  function acSecureSet(key, val){
    var text = JSON.stringify(val);
    if (!acStoreAvailable()){
      try { localStorage.setItem(key, text); return null; }
      catch (e) { return '本机存储写入失败（空间可能已满）'; }
    }
    var r;
    try { r = window.RMPStore.put(key, text); } catch (e) { return '桥调用失败'; }
    r = (r === null || r === undefined) ? '' : String(r);
    if (r.indexOf(RMPStoreErrPrefix) === 0) return r.substring(RMPStoreErrPrefix.length);
    return null;
  }

  function acSecureRemove(key){
    if (!acStoreAvailable()){
      try { localStorage.removeItem(key); } catch (e) {}
      return;
    }
    try { window.RMPStore.remove(key); } catch (e) {}
  }

  function acSecureHas(key){
    if (!acStoreAvailable()){
      try { return localStorage.getItem(key) !== null; } catch (e) { return false; }
    }
    try { return !!window.RMPStore.has(key); } catch (e) { return false; }
  }

  /* 首次启动迁移：把 localStorage 里的三个敏感键搬进加密存储。
     迁移完成（或被确认无需迁移）后，JS 侧负责删掉 localStorage 明文。 */
  var acMigrateDone = false;
  function acMigrateIfNeeded(){
    if (acMigrateDone) return;
    acMigrateDone = true;
    if (!acStoreAvailable()) return;
    try {
      if (window.RMPStore.migrated && window.RMPStore.migrated()) {
        /* 已迁移过：仍要清一遍可能残留的明文（老版本写回来的） */
        acPurgePlaintext();
        return;
      }
    } catch (e) {}

    try { localStorage.getItem('ac_users_v1'); } catch (e) { return; }

    var keys = ['ac_users_v1', 'ac_session_v1', 'ac_cloud_v1'];
    var parts = [];
    for (var i = 0; i < keys.length; i++){
      var raw = null;
      try { raw = localStorage.getItem(keys[i]); } catch (e) { continue; }
      if (raw === null || raw === '') continue;
      parts.push(keys[i] + '\u0001' + raw);
    }
    if (!parts.length){
      /* 没有需要迁移的旧数据，直接标记已迁移，避免每次启动重复扫 */
      try { if (window.RMPStore.migrateUsing) window.RMPStore.migrateUsing(''); } catch (e) {}
      return;
    }
    var ok = false;
    try { ok = window.RMPStore.migrateUsing(parts.join('\u0002')); } catch (e) {}
    if (ok) acPurgePlaintext();
  }

  /* 删除 localStorage 里的敏感明文。加密存储已有副本时才删——
     否则一旦加密写入失败就两头都没了。 */
  function acPurgePlaintext(){
    var keys = ['ac_users_v1', 'ac_session_v1', 'ac_cloud_v1'];
    for (var i = 0; i < keys.length; i++){
      try {
        if (localStorage.getItem(keys[i]) !== null){
          if (acSecureHas(keys[i])) localStorage.removeItem(keys[i]);
        }
      } catch (e) {}
    }
  }

  /* 扫描 localStorage 里所有以 prefix 开头的键，返回 [{key, value}]。
     跳转管理是「每部作品一个键」的动态数据，无法用单个键名读写，
     必须按前缀枚举。localStorage 没有 keys(prefix) 这类 API，
     只能遍历 key(i) —— 条目数通常几十到几百，开销可接受。 */
  function acScanPrefix(prefix){
    var out = [];
    try {
      for (var i = 0; i < localStorage.length; i++){
        var k = localStorage.key(i);
        if (!k || k.indexOf(prefix) !== 0) continue;
        out.push({ key: k, value: lsGet(k, null) });
      }
    } catch (e) {}
    return out;
  }

  function acLoadSession(){
    /* 首次调用前先做一次明文→加密迁移（幂等，内部有标记位）。
       必须在这里而不是模块加载时：模块加载早于 WebView 的存储就绪。 */
    acMigrateIfNeeded();
    var _sr = acSecureGet(ACCOUNT_SESSION_KEY);
    acSession = _sr.ok ? (_sr.value || null) : null;
    /* 读失败（解密错误/桥异常）时不能当成「未登录」直接清掉会话，
       保留下一次再试的机会：这里只记录，不写坏数据。 */
    return acSession;
  }
  function acSaveSession(s){
    acSession = s;
    if (s){
      var _werr = acSecureSet(ACCOUNT_SESSION_KEY, s);
      if (_werr) toastMsg('会话保存失败：' + _werr);
    } else acSecureRemove(ACCOUNT_SESSION_KEY);
  }
  /* 当前登录账号的昵称（b293）。
     账号表 ac_users_v1 里每个账号有 username（登录名）和 nick（显示名）。
     nick 优先：用户在账号页改过昵称就用它；没改过则用登录名。
     读失败返回空串 —— 调用方回退到占位文案，不能因为读不到就崩。 */
  function acAccountNick(){
    try {
      if (!acLoggedIn()) return '';
      var r = acSecureGet(ACCOUNT_USERS_KEY);
      if (!r.ok) return '';
      var users = r.value || {};
      var u = users[String(acSession.username || '').toLowerCase()];
      if (!u) return '';
      return String(u.nick || u.username || '');
    } catch (e) { return ''; }
  }

  /* 当前登录账号的头像（b293）。与昵称同源，存在账号记录的 avatar 字段。
     未设置为空串，调用方回退到本地资料头像。 */
  function acAccountAvatar(){
    try {
      if (!acLoggedIn()) return '';
      var r = acSecureGet(ACCOUNT_USERS_KEY);
      if (!r.ok) return '';
      var users = r.value || {};
      var u = users[String(acSession.username || '').toLowerCase()];
      return u ? String(u.avatar || '') : '';
    } catch (e) { return ''; }
  }

  /* 把昵称/头像写进当前账号记录（账号页保存资料时调用）。
     与 acSecureSet(ACCOUNT_USERS_KEY) 的顺序一致：整表读→改→写回。 */
  function acSetAccountProfile(nick, avatar){
    try {
      if (!acLoggedIn()) return '未登录';
      var r = acSecureGet(ACCOUNT_USERS_KEY);
      if (!r.ok) return r.error || '账号数据读取失败';
      var users = r.value || {};
      var key = String(acSession.username || '').toLowerCase();
      if (!users[key]) return '账号不存在';
      if (nick !== undefined && nick !== null) users[key].nick = String(nick);
      if (avatar !== undefined && avatar !== null) users[key].avatar = String(avatar);
      return acSecureSet(ACCOUNT_USERS_KEY, users);
    } catch (e) { return '保存失败'; }
  }

  function acLoggedIn(){
    if (!acSession) acLoadSession();
    return !!(acSession && acSession.userId);
  }
  /* 当前账号的「显示名」（b297）。
     优先用用户改过的昵称（ac_users_v1 里的 nick），没有才退回登录名。
     之前这里只返回 acSession.username，导致账号页卡片永远显示登录名，
     而「我的」页头部显示的是昵称 —— 同一个人在两个地方叫两个名字。
     昵称只是显示用，与登录无关：登录校验始终用 username + hash。 */
  function acCurrentName(){
    if (!acLoggedIn()) return '';
    var nick = '';
    try { nick = acAccountNick(); } catch (e) {}
    return nick || acSession.username || '账号';
  }
  /* 供其他模块（11-sm-backup.js 的设置页）调用。
     那两个文件在 bundle 中排在 23-account.js 之前，函数声明会被提升到
     同一作用域顶部，所以运行时调用没问题；这里再包一层判空，
     避免极端情况下（bundle 顺序被调整）直接抛错导致设置页白屏。 */
  function acIsLoggedIn(){
    try { return acLoggedIn(); } catch (e) { return false; }
  }
  function acSettingHint(){
    try {
      return acLoggedIn() ? ('已登录：' + acCurrentName()) : '未登录';
    } catch (e) { return '未登录'; }
  }

  /* --------------------------------------------------------------------
     统一的接口调用出口。
     两种模式返回结构一致：{ ok:true, data } 或 { ok:false, code, message }
     这样 UI 里的 then/catch 逻辑不用区分模式。
     -------------------------------------------------------------------- */
  function accountCall(path, body, cb){
    /* 每次调用都从本地取一遍会话 token，避免内存里的会话与存储不一致 */
    var s = acLoadSession();
    var token = s ? s.token : '';
    var payload = body || {};
    if (token) payload.token = token;

    if (ACCOUNT_CFG.mode === 'remote'){
      var url = (ACCOUNT_CFG.apiBase || '') + '/api/account/' + path;
      var xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.setRequestHeader('Content-Type', 'application/json;charset=utf-8');
      xhr.timeout = 15000;
      xhr.onload = function(){
        var res = null;
        try { res = JSON.parse(xhr.responseText || '{}'); } catch (e) { res = null; }
        if (!res){ cb({ ok:false, code:-1, message:'服务器返回格式异常' }); return; }
        cb(res);
      };
      xhr.onerror = function(){ cb({ ok:false, code:-2, message:'网络连接失败，请检查网络' }); };
      xhr.ontimeout = function(){ cb({ ok:false, code:-3, message:'请求超时，请稍后重试' }); };
      try { xhr.send(JSON.stringify(payload)); }
      catch (e) { cb({ ok:false, code:-4, message:'请求发送失败' }); }
      return;
    }

    /* 本地模拟：延迟一点再回调，让「登录中…」的加载态真实可见 */
    setTimeout(function(){
      cb(acLocalDispatch(path, payload));
    }, ACCOUNT_CFG.fakeLatency);
  }

  /* --------------------------------------------------------------------
     本地模拟后端。逻辑刻意与真实后端保持一致的行为约束，
     将来切到 remote 时前端不需要改任何判断。
     -------------------------------------------------------------------- */
  function acLocalDispatch(path, body){
    var _ur = acSecureGet(ACCOUNT_USERS_KEY);
    /* 关键：读失败必须中止，绝不能当成空表 —— 否则注册时会把已有账号全冲掉 */
    if (!_ur.ok) return bad(500, '账号数据读取失败：' + (_ur.error || '未知原因'));
    var users = _ur.value || {};

    function bad(code, msg){ return { ok:false, code:code, message:msg }; }

    /* ---------- 注册 ---------- */
    if (path === 'register'){
      var ru = String(body.username || '').trim();
      var rp = String(body.password || '');
      if (!ru || ru.length < 3) return bad(400, '账号至少 3 个字符');
      if (ru.length > 20) return bad(400, '账号最多 20 个字符');
      if (!/^[A-Za-z0-9_\u4e00-\u9fa5]+$/.test(ru))
        return bad(400, '账号只能包含字母、数字、下划线或中文');
      if (rp.length < 6) return bad(400, '密码至少 6 位');
      if (rp.length > 32) return bad(400, '密码最多 32 位');
      if (users[ru.toLowerCase()]) return bad(409, '该账号已被注册');

      /* 密码哈希：真实后端会用 PBKDF2/bcrypt。
         本地模拟用「盐 + 简单摘要」占位即可 —— 这里的目标是跑通流程，
         数据本身留在本机、不具传输风险。接入后端时这一段整体丢弃。 */
      var salt = acRandomSalt();
      users[ru.toLowerCase()] = {
        userId: 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        username: ru,
        salt: salt,
        hash: acHashPassword(rp, salt),
        createdAt: Date.now()
      };
      var _ue = acSecureSet(ACCOUNT_USERS_KEY, users);
      if (_ue) return bad(500, '账号保存失败：' + _ue);
      return { ok:true, data:{ username:ru } };
    }

    /* ---------- 登录 ---------- */
    if (path === 'login'){
      var lu = String(body.username || '').trim().toLowerCase();
      var lp = String(body.password || '');
      if (!lu || !lp) return bad(400, '请输入账号和密码');

      /* 单账号互斥：已有会话且不是同一账号 → 要求先退出 */
      var cur = acLoadSession();
      if (cur && cur.userId){
        var curName = (cur.username || '').toLowerCase();
        if (curName !== lu){
          return bad(409, '已登录「' + cur.username + '」，请先退出当前账号');
        }
      }

      var u = users[lu];
      if (!u) return bad(401, '账号或密码错误');
      if (acHashPassword(lp, u.salt) !== u.hash) return bad(401, '账号或密码错误');

      var sess = {
        userId: u.userId,
        username: u.username,
        token: 'local-' + acRandomSalt(),
        loginAt: Date.now()
      };
      acSaveSession(sess);
      return { ok:true, data:sess };
    }

    /* ---------- 退出 ---------- */
    if (path === 'logout'){
      acSaveSession(null);
      return { ok:true, data:{ loggedIn:false } };
    }

    /* ---------- 当前会话 ---------- */
    if (path === 'me'){
      var s2 = acLoadSession();
      if (!s2 || !s2.userId) return bad(401, '未登录');
      return { ok:true, data:s2 };
    }

    /* ---------- 云备份：上传 ---------- */
    if (path === 'backupUpload'){
      var s3 = acLoadSession();
      if (!s3 || !s3.userId) return bad(401, '未登录');

      /* 按用户指定的 7 类数据打包。
         读不到的类型记为 null（区别于空数组「有这项但为空」）。
         前缀类数据（跳转管理）打包成对象：{ "pl_jump_v3:A|B": {...}, ... }，
         这样恢复时能按原键名逐个写回，不需要重新推导键名规则。 */
      var payload = {};
      for (var i = 0; i < ACCOUNT_SYNC_ITEMS.length; i++){
        var it = ACCOUNT_SYNC_ITEMS[i];
        if (it.prefix){
          var hits = acScanPrefix(it.storage), obj = {};
          for (var h = 0; h < hits.length; h++) obj[hits[h].key] = hits[h].value;
          payload[it.key] = (hits.length ? obj : null);
        } else {
          var v = lsGet(it.storage, null);
          payload[it.key] = (v === undefined ? null : v);
        }
      }
      var snap = { userId:s3.userId, at:Date.now(), payload:payload };
      var _ce = acSecureSet(ACCOUNT_CLOUD_KEY, snap);
      if (_ce) return bad(500, '备份保存失败：' + _ce);
      return { ok:true, data:{ at:snap.at } };
    }

    /* ---------- 云备份：读取元信息（不下载全量） ---------- */
    if (path === 'backupInfo'){
      var s4 = acLoadSession();
      if (!s4 || !s4.userId) return bad(401, '未登录');
      var _c2 = acSecureGet(ACCOUNT_CLOUD_KEY);
      if (!_c2.ok) return bad(500, '备份读取失败：' + (_c2.error || ''));
      var snap2 = _c2.value || null;
      if (!snap2 || snap2.userId !== s4.userId) return { ok:true, data:{ exists:false } };
      return { ok:true, data:{ exists:true, at:snap2.at } };
    }

    /* ---------- 云备份：下载并恢复 ---------- */
    if (path === 'backupRestore'){
      var s5 = acLoadSession();
      if (!s5 || !s5.userId) return bad(401, '未登录');
      var _c3 = acSecureGet(ACCOUNT_CLOUD_KEY);
      if (!_c3.ok) return bad(500, '备份读取失败：' + (_c3.error || ''));
      var snap3 = _c3.value || null;
      if (!snap3 || snap3.userId !== s5.userId) return bad(404, '没有可恢复的备份');
      if (!body.confirm) return bad(400, '缺少确认参数');

      for (var j = 0; j < ACCOUNT_SYNC_ITEMS.length; j++){
        var it2 = ACCOUNT_SYNC_ITEMS[j];
        var val = snap3.payload ? snap3.payload[it2.key] : null;
        /* null 表示备份时就没有这项，跳过而不是写成空值 —— 避免恢复把现有数据清空 */
        if (val === null || val === undefined) continue;

        if (it2.prefix){
          /* 前缀类：先清掉本地同类键再整体写回，实现「覆盖式恢复」语义。
             不清的话本地多出来的旧条目会残留，与「恢复成云端状态」不符。 */
          var olds = acScanPrefix(it2.storage);
          for (var o = 0; o < olds.length; o++){
            try { localStorage.removeItem(olds[o].key); } catch (e) {}
          }
          for (var nk in val){
            if (!Object.prototype.hasOwnProperty.call(val, nk)) continue;
            lsSet(nk, val[nk]);
          }
        } else {
          lsSet(it2.storage, val);
        }
      }
      return { ok:true, data:{ at:snap3.at } };
    }

    /* ---------- 云同步：把云端备份「合并」到本地（b288） ----------
       与 backupRestore 的区别（这是两件事，不能混）：
         · backupRestore = 覆盖式恢复，本地数据被云端整体替换，用于「换设备」
         · backupSync    = 合并式同步，云端与本地取并集，用于「两台设备都在用」
       合并规则按数据类型分别处理，不能一律覆盖也不能一律取并集：
         · 历史播放 / 收藏 / 播放源 / 订阅源：数组，按「唯一键」去重合并
         · 收藏标签：数组，纯并集（标签只是名字，重复即忽略）
         · 跳转管理：对象，按剧 ID 浅合并，同剧以云端为准
         · 昵称头像：对象，云端有值才覆盖（本地已设置的不被空值冲掉） */
    if (path === 'backupSync'){
      var s6 = acLoadSession();
      if (!s6 || !s6.userId) return bad(401, '未登录');
      var _c4 = acSecureGet(ACCOUNT_CLOUD_KEY);
      if (!_c4.ok) return bad(500, '备份读取失败：' + (_c4.error || ''));
      var snap4 = _c4.value || null;
      if (!snap4 || snap4.userId !== s6.userId) return bad(404, '没有可同步的云端备份');
      if (!body.confirm) return bad(400, '缺少确认参数');

      /* 冲突策略（b290）：用户可选「重复数据以本地为准」或「以云端为准」。
         两者只在「同一条数据的字段不同」时才有差别：
           · local  → 本地已有的条目原样保留，云端同键条目不覆盖
           · cloud  → 云端同键条目覆盖本地（同上的「新增」计数仍只统计真正新增的）
         没有这个参数时按 local 处理（保守：不静默改用户本机数据）。 */
      var prefer = (body.prefer === 'cloud') ? 'cloud' : 'local';

      var stat = {};
      for (var m = 0; m < ACCOUNT_SYNC_ITEMS.length; m++){
        var itm = ACCOUNT_SYNC_ITEMS[m];
        var cloudVal = snap4.payload ? snap4.payload[itm.key] : null;
        if (cloudVal === null || cloudVal === undefined) continue;

        if (itm.prefix){
          /* 前缀类（跳转管理）：逐键合并。
             同键的处理按 prefer 决定，键不存在则直接写入。 */
          var localHits = acScanPrefix(itm.storage);
          var localMap = {};
          for (var lh = 0; lh < localHits.length; lh++) localMap[localHits[lh].key] = localHits[lh].value;

          var added = 0, updated = 0;
          for (var ck in cloudVal){
            if (!Object.prototype.hasOwnProperty.call(cloudVal, ck)) continue;
            var has = Object.prototype.hasOwnProperty.call(localMap, ck);
            if (!has){
              lsSet(ck, cloudVal[ck]);
              added++;
            } else if (prefer === 'cloud'){
              lsSet(ck, cloudVal[ck]);
              updated++;
            }
          }
          stat[itm.key] = { added: added, updated: updated };
          continue;
        }

        var localVal = lsGet(itm.storage, null);
        var merged = acMergeValue(itm.key, localVal, cloudVal, prefer);
        if (merged === null) continue;
        lsSet(itm.storage, merged.value);
        stat[itm.key] = { added: merged.added, updated: merged.updated || 0 };
      }
      return { ok:true, data:{ at:snap4.at, stat:stat, prefer:prefer } };
    }

    return bad(404, '未知接口: ' + path);
  }

  /* 按数据类型合并云端值与本地值。
     返回 { value: 合并结果, added: 新增条数 }；返回 null 表示保持不变。 */
  function acMergeValue(key, local, cloud, prefer){
    function isArr(v){ return v && v.length !== undefined; }
    /* prefer：'local' 表示重复项保留本地，"cloud" 表示用云端覆盖。
       缺省按 local 处理（不静默改动用户本机数据）。 */
    prefer = (prefer === 'cloud') ? 'cloud' : 'local';

    /* 跳转管理：对象，按作品键合并。同键时按 prefer 决定谁说了算。 */
    if (key === 'jump'){
      if (!cloud) return null;
      var base = (local && typeof local === 'object' && !isArr(local)) ? local : {};
      var out = {}, k;
      for (k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
      var added = 0, updated = 0;
      for (k in cloud){
        if (!Object.prototype.hasOwnProperty.call(cloud, k)) continue;
        if (!Object.prototype.hasOwnProperty.call(out, k)){
          added++;
          out[k] = cloud[k];
        } else if (prefer === 'cloud'){
          out[k] = cloud[k];
          updated++;
        }
      }
      return { value: out, added: added, updated: updated };
    }

    /* 昵称头像：对象，云端有值才覆盖（避免云端空值冲掉本地已设置的） */
    if (key === 'profile'){
      if (!cloud || typeof cloud !== 'object') return null;
      var p2 = (local && typeof local === 'object') ? local : {};
      var np = { name: p2.name || '', avatar: p2.avatar || '' };
      var upd = 0;
      if (prefer === 'cloud'){
        if (cloud.name && cloud.name !== np.name){ np.name = cloud.name; upd++; }
        if (cloud.avatar && cloud.avatar !== np.avatar){ np.avatar = cloud.avatar; upd++; }
      } else {
        /* 本地优先：本地没值时才用云端的补齐 */
        if (!np.name && cloud.name) np.name = cloud.name;
        if (!np.avatar && cloud.avatar) np.avatar = cloud.avatar;
      }
      return { value: np, added: 0, updated: upd };
    }

    /* 数组类：按唯一键去重合并 */
    if (isArr(cloud)){
      var la = isArr(local) ? local : [];
      var seen = {}, res = [], i, item, id;
      for (i = 0; i < la.length; i++){
        item = la[i];
        id = acItemKey(key, item);
        if (id !== null) seen[id] = true;
        res.push(item);
      }
      var add2 = 0, upd2 = 0;
      /* 记录本地每条的位置，便于 prefer='cloud' 时就地替换而不是追加 */
      var posOf = {};
      for (i = 0; i < res.length; i++){
        var pid = acItemKey(key, res[i]);
        if (pid !== null) posOf[pid] = i;
      }
      for (i = 0; i < cloud.length; i++){
        item = cloud[i];
        id = acItemKey(key, item);
        if (id !== null && seen[id]){
          if (prefer === 'cloud' && Object.prototype.hasOwnProperty.call(posOf, id)){
            res[posOf[id]] = item;   /* 同一条数据：用云端版本替换 */
            upd2++;
          }
          continue;
        }
        if (id !== null){ seen[id] = true; posOf[id] = res.length; }
        res.push(item);
        add2++;
      }
      return { value: res, added: add2, updated: upd2 };
    }

    /* 其他标量：云端有值就用云端的 */
    if (cloud !== null && cloud !== undefined){
      return { value: cloud, added: 0 };
    }
    return null;
  }

  /* 数组元素的唯一标识：不同数据类型的「同一条」定义不同。 */
  function acItemKey(key, item){
    if (item === null || item === undefined) return null;
    if (typeof item !== 'object'){
      /* 标签这类纯字符串：自身即唯一键 */
      return String(item);
    }
    if (key === 'history'){
      /* 历史：同一部剧的同一集算一条 */
      var hk = (item.id || item.name || '') + '|' + (item.ep != null ? item.ep : '');
      return hk === '|' ? null : hk;
    }
    if (key === 'fav'){
      return String(item.id || item.name || '') || null;
    }
    if (key === 'sources'){
      /* 播放源：按 id 去重；无 id 时退化为按名称 */
      return String(item.id || item.name || '') || null;
    }
    if (key === 'liveSub'){
      return String(item.id || item.url || item.name || '') || null;
    }
    return String(item.id || item.name || '');
  }

  /* 本地模拟用的摘要：真实后端应换成 PBKDF2WithHmacSHA256（迭代 ≥10 万次）。
     这里用同步简单哈希，只保证「不存明文」这一条底线。 */
  function acHashPassword(pwd, salt){
    var s = String(salt) + '|' + String(pwd) + '|raymax';
    var h1 = 0x811c9dc5, h2 = 0x1000193;
    for (var i = 0; i < s.length; i++){
      var c = s.charCodeAt(i);
      h1 = (h1 ^ c) >>> 0; h1 = (h1 * 16777619) >>> 0;
      h2 = (h2 + c * (i + 7)) >>> 0; h2 = (h2 ^ (h2 << 5)) >>> 0;
    }
    return (h1.toString(36) + h2.toString(36));
  }
  function acRandomSalt(){
    var a = 'abcdefghijklmnopqrstuvwxyz0123456789';
    var out = '';
    for (var i = 0; i < 16; i++) out += a.charAt(Math.floor(Math.random() * a.length));
    return out;
  }

  /* ===================== 登录 / 注册 UI ===================== */
  /* acView：'login' | 'register'，由页面内「去注册/去登录」切换，
     不新增二级页 —— 登录与注册字段几乎相同，同页切换切换更顺。 */
  var acView = 'login';

  function renderAccountPage(){
    var head = mineBackHtml('账号');
    if (acLoggedIn()){ setHtml(mineBodyEl, head + acHomeHtml(), '23-account:home'); acBindHome(); return; }
    setHtml(mineBodyEl, head + acFormHtml(), '23-account:form');
    acBindForm();
  }

  /* ---- 未登录：登录/注册表单 ---- */
  function acFormHtml(){
    var isReg = (acView === 'register');
    var h = '<div class="ac-page">';
    h += '<div class="ac-hero">' +
           '<div class="ac-mark">' + icon('user') + '</div>' +
           '<div class="ac-title">' + (isReg ? '创建账号' : '登录账号') + '</div>' +
           '<div class="ac-sub">' + (isReg
              ? '注册后可将昵称、历史、收藏等数据备份到云端'
              : '登录后可同步昵称、历史、收藏等数据') + '</div>' +
         '</div>';

    h += '<div class="ac-card">';
    h += '<div class="ac-field"><div class="ac-lab">账号</div>' +
           '<input id="acUser" type="text" autocomplete="username" autocapitalize="off" ' +
           'autocorrect="off" spellcheck="false" placeholder="' +
           (isReg ? '3-20 位，字母/数字/下划线' : '请输入账号') + '">' +
           '<div class="ac-err" id="acUserErr"></div></div>';

    h += '<div class="ac-field"><div class="ac-lab">密码</div>' +
           '<div class="ac-pw-wrap">' +
             '<input id="acPw" type="password" autocomplete="' + (isReg ? 'new-password' : 'current-password') + '" ' +
             'placeholder="' + (isReg ? '至少 6 位' : '请输入密码') + '">' +
             '<button type="button" class="ac-pw-eye" id="acPwEye">显示</button>' +
           '</div><div class="ac-err" id="acPwErr"></div></div>';

    if (isReg){
      h += '<div class="ac-field"><div class="ac-lab">确认密码</div>' +
             '<input id="acPw2" type="password" autocomplete="new-password" placeholder="再次输入密码">' +
             '<div class="ac-err" id="acPw2Err"></div></div>';
    }

    h += '<div class="ac-err" id="acMainErr" style="text-align:center;min-height:16px"></div>';
    h += '<button class="ac-btn" id="acSubmit" type="button">' + (isReg ? '注册并登录' : '登录') + '</button>';
    h += '</div>';

    h += '<div class="ac-switch">' +
           (isReg ? '已有账号？<button type="button" id="acToLogin">去登录</button>'
                  : '还没有账号？<button type="button" id="acToReg">立即注册</button>') +
         '</div>';

    /* 本地模式说明：明确告诉用户数据去向，避免误以为已上传服务器 */
    if (ACCOUNT_CFG.mode === 'local'){
      h += '<div class="ac-note">' + icon('warning') +
             '<span>当前为<b>本地模式</b>：账号与云备份数据仅保存在本机，' +
             '不会上传服务器。接入云端后此处数据可迁移。</span></div>';
    }
    h += '</div>';
    return h;
  }

  function acBindForm(){
    var userEl = document.getElementById('acUser');
    var pwEl = document.getElementById('acPw');
    var pw2El = document.getElementById('acPw2');
    var btn = document.getElementById('acSubmit');
    var pwEye = document.getElementById('acPwEye');

    /* 显示/隐藏密码：移动端输入长密码容易错，给个可核对的开关 */
    if (pwEye){
      pwEye.addEventListener('click', function(){
        var showing = pwEl.type === 'text';
        pwEl.type = showing ? 'password' : 'text';
        pwEye.textContent = showing ? '显示' : '隐藏';
      });
    }

    var toReg = document.getElementById('acToReg');
    if (toReg) toReg.addEventListener('click', function(){ acView = 'register'; renderAccountPage(); });
    var toLogin = document.getElementById('acToLogin');
    if (toLogin) toLogin.addEventListener('click', function(){ acView = 'login'; renderAccountPage(); });

    function clearErrs(){
      ['acUserErr','acPwErr','acPw2Err','acMainErr'].forEach(function(id){
        var e = document.getElementById(id); if (e) e.textContent = '';
      });
    }
    function setErr(id, msg){
      var e = document.getElementById(id); if (e) e.textContent = msg;
    }

    function submit(){
      clearErrs();
      var u = (userEl.value || '').trim();
      var p = pwEl.value || '';
      var isReg = (acView === 'register');

      /* 前端先做一轮校验，给即时反馈；后端仍会再校验（本地模拟里也有同样的判断） */
      var hasErr = false;
      if (!u){ setErr('acUserErr', '请输入账号'); hasErr = true; }
      if (!p){ setErr('acPwErr', '请输入密码'); hasErr = true; }
      if (isReg){
        if (u && (u.length < 3 || u.length > 20)){ setErr('acUserErr', '账号需 3-20 个字符'); hasErr = true; }
        if (p && p.length < 6){ setErr('acPwErr', '密码至少 6 位'); hasErr = true; }
        var p2 = pw2El ? (pw2El.value || '') : '';
        if (p !== p2){ setErr('acPw2Err', '两次输入的密码不一致'); hasErr = true; }
      }
      if (hasErr) return;

      var label = btn.textContent;
      btn.disabled = true;
      btn.textContent = isReg ? '注册中…' : '登录中…';

      accountCall(isReg ? 'register' : 'login', { username:u, password:p }, function(res){
        if (!res.ok){
          btn.disabled = false;
          btn.textContent = label;
          setErr('acMainErr', res.message || '操作失败，请重试');
          return;
        }
        if (isReg){
          /* 注册成功直接接着登录：少一次输入，体验更顺 */
          accountCall('login', { username:u, password:p }, function(r2){
            btn.disabled = false;
            btn.textContent = label;
            if (!r2.ok){ setErr('acMainErr', r2.message || '登录失败'); return; }
            acAfterLogin();
          });
          return;
        }
        btn.disabled = false;
        btn.textContent = label;
        acAfterLogin();
      });
    }

    if (btn) btn.addEventListener('click', submit);
    /* 回车提交：桌面/外接键盘下更顺手 */
    [userEl, pwEl, pw2El].forEach(function(el){
      if (!el) return;
      el.addEventListener('keydown', function(ev){
        if (ev.key === 'Enter'){ ev.preventDefault(); submit(); }
      });
    });
  }

  function acAfterLogin(){
    acLoadSession();
    acView = 'login';
    renderProfile();          /* 「我的」页头部昵称/头像同步刷新 */
    renderAccountPage();      /* 切到账号主页 */
    toastMsg('登录成功');
  }

  /* ---- 已登录：账号主页 ---- */
  function acHomeHtml(){
    var name = esc(acCurrentName());
    /* b295：头像必须读「当前账号」的记录，不能读 userProfile。
       userProfile 是引入账号体系之前的全局资料（sp_profile_v1），
       登录另一个账号时它还是上一个账号的值 —— 于是新账号凭空继承了旧头像。
       账号自己的头像存在 ac_users_v1 里，由 acAccountAvatar() 取；
       没设置过就是空串，落到默认图标。 */
    var av = '';
    try { av = acAccountAvatar(); } catch (e) { av = ''; }
    var h = '<div class="ac-page">';

    /* 账号卡片（b288）：整卡只读展示，右侧一个「修改」按钮统一编辑。
       之前把头像和昵称拆成两个热区，结果用户不知道点哪、也容易误触；
       现在收敛成一个明确入口，点开后弹框里同时改头像和昵称，一步到位。 */
    h += '<div class="ac-hero-card">' +
           '<div class="ac-av">' +
             (av ? '<img src="' + esc(av) + '" alt="头像" onerror="this.style.display=\'none\'">' : icon('user')) +
           '</div>' +
           '<div class="ac-meta">' +
             '<div class="ac-name">' + name + '</div>' +
             '<div class="ac-id">已登录 · 本地账号</div>' +
           '</div>' +
           '<button class="ac-edit-btn" id="acEditBtn" type="button">修改</button>' +
         '</div>';

    /* 云备份区 */
    h += '<div class="ac-sec-title">云备份</div>';
    h += '<div class="ac-list">';
    for (var i = 0; i < ACCOUNT_SYNC_ITEMS.length; i++){
      var it = ACCOUNT_SYNC_ITEMS[i];
      var cnt = acCountOf(it.key);
      h += '<div class="ac-row">' + icon(it.icon) +
             '<span class="ac-row-lab">' + esc(it.label) + '</span>' +
             '<span class="ac-row-val">' + cnt + '</span>' +
           '</div>';
    }
    h += '</div>';

    h += '<div class="ac-actions">' +
           '<button class="ac-btn cloud" id="acBackupUp" type="button">' +
             icon('update') + '<span>立即备份到云端</span></button>' +
           '<button class="ac-btn sync" id="acBackupSync" type="button">' +
             icon('refresh') + '<span>从云端同步到本地</span></button>' +
           '<div class="ac-last" id="acLastBackup">—</div>' +
           /* b335：上面那 7 行只是计数摘要，实际备份收的是全部本地数据
              （含主题/播放器设置/直链等）。这句同时说明恢复是覆盖式的，
              「同步」这个名字容易让人以为只合并不覆盖。 */
           '<div class="ac-last">云端备份是加密的 .rmpbk；' +
             '「从云端同步到本地」会<b>覆盖</b>本机数据（可在备份与恢复里设忽略项）</div>' +
         '</div>';

    /* 退出登录 */
    h += '<div class="ac-actions" style="margin-top:6px">' +
           '<button class="ac-btn danger" id="acLogout" type="button">退出登录</button>' +
         '</div>';
    h += '</div>';
    return h;
  }

  /* 每类数据的条数：让用户直观看到「这次备份会带走多少东西」 */
  function acCountOf(key){
    try {
      if (key === 'profile'){
        var p = lsGet('sp_profile_v1', null);
        return (p && (p.name || p.avatar)) ? '已设置' : '未设置';
      }
      if (key === 'history'){
        var h = lsGet('sp_history_v1', null);
        return h && h.length !== undefined ? (h.length + ' 条') : '0 条';
      }
      if (key === 'fav'){
        var f = lsGet('sp_fav_v1', null);
        return f && f.length !== undefined ? (f.length + ' 部') : '0 部';
      }
      if (key === 'favTags'){
        var t = lsGet('sp_fav_tags_v1', null);
        return t && t.length !== undefined ? (t.length + ' 个') : '0 个';
      }
      if (key === 'jump'){
        /* 按前缀扫描：每个「作品名|源名」组合是一个键 */
        var n = acScanPrefix('pl_jump_v3:').length;
        return n + ' 部';
      }
      if (key === 'sources'){
        var sr = lsGet('sp_sources_v1', null);
        return (sr && sr.length !== undefined) ? (sr.length + ' 个') : '0 个';
      }
      if (key === 'liveSub'){
        var ls = lsGet('sp_live_sub_v1', null);
        return (ls && ls.length !== undefined) ? (ls.length + ' 个') : '0 个';
      }
    } catch (e) {}
    return '—';
  }

  function acBindHome(){
    /* b288：统一入口 —— 点「修改」弹框，头像与昵称一起改 */
    var editBtn = document.getElementById('acEditBtn');
    if (editBtn) editBtn.addEventListener('click', function(){ acOpenProfileEditor(); });

    /* b335：这两个按钮改走 **WebDAV 云备份**（加密 .rmpbk）。
       之前它们打的是账号那套本地 mock（accountCall backupUpload/backupSync，
       快照塞在 SecureStore 的 ac_cloud_v1 里）—— 名字叫云备份，其实没上过云。
       现在和「设置 → 备份与恢复」共用同一套流程与同一份云端文件（含 manifest），
       所以在任一入口备份，另一入口都能看到、都能选。 */
    bkCloudInfo(function(err, latest){
      var el = document.getElementById('acLastBackup');
      if (!el) return;
      if (err){
        el.textContent = (err.indexOf('未配置') === 0)
          ? '未配置 WebDAV（到「备份与恢复」里填写）'
          : '读取云端失败（' + err + '）';
        return;
      }
      el.textContent = latest
        ? ('上次备份：' + bkWhen(latest.at) + (latest.device ? ' · ' + latest.device : ''))
        : '尚未备份过';
    });

    var up = document.getElementById('acBackupUp');
    if (up) up.addEventListener('click', function(){
      if (!davCfg().url.trim()){
        toastMsg('尚未配置 WebDAV：到「设置 → 备份与恢复」里填写');
        return;
      }
      /* 不在这里改按钮文案/禁用：密码框是模态的，取消后没人回调，
         改了就再也转不回来（曾经踩过）。doBackupNow 自己会弹框、报结果。 */
      doBackupNow();
    });

    /* 恢复：列出云端全部备份，用户选一份 → 下载 → 输入密码 → 覆盖恢复。
       覆盖前还有一次确认（doImportBackup 里），并受「恢复忽略列表」约束。 */
    var syncBtn = document.getElementById('acBackupSync');
    if (syncBtn) syncBtn.addEventListener('click', function(){
      if (!davCfg().url.trim()){
        toastMsg('尚未配置 WebDAV：到「设置 → 备份与恢复」里填写');
        return;
      }
      doRestoreNow();
    });

    var out = document.getElementById('acLogout');
    if (out) out.addEventListener('click', function(){
      openDlg('退出登录', '<div style="line-height:1.75">' +
        '<b>退出不会影响本地数据。</b><br>' +
        '历史播放、收藏、播放源、订阅源等都保留在本机，照常可用。<br><br>' +
        '只是云端备份需要重新登录才能访问。<br>' +
        '是否退出当前账号？</div>', {
        buttons: [
          { t:'取消', side:'l', fn:function(){ closeDlg(); } },
          { t:'退出', pri:true, side:'r', fn:function(){
              accountCall('logout', {}, function(res){
                closeDlg();
                if (!res.ok){ toastMsg(res.message || '退出失败'); return; }
                acSaveSession(null);
                renderProfile();
                renderAccountPage();
                toastMsg('已退出登录');
              });
            } }
        ]
      });
    });
  }

  /* ---------------------------------------------------------------
  /* ---------------------------------------------------------------
     「我的」页头部点击 → 账号页（b287）。
     在模块加载时绑定一次即可：头部是 index.html 里的静态节点，永不重建。
     点击时再判 mineNav 是否为 home —— 二级页里头部虽然显示，
     但不该响应点击（否则在设置页点头像会跳去账号页）。
     --------------------------------------------------------------- */
  (function bindMineHeadTap(){
    var head = document.getElementById('mineHeadTap');
    if (!head) return;
    head.addEventListener('click', function(ev){
      /* 签到按钮在头部内部，但它有自己的动作。
         不判这一下的话，点签到会同时跳去账号页，用户看到的是「弹框一闪然后换页」。 */
      var t = ev && ev.target;
      while (t && t !== head){
        if (t.id === 'mineSigninBtn') return;
        t = t.parentNode;
      }
      /* mineNav 是 04-lib.js 的模块级变量，同作用域可直接读 */
      if (typeof mineNav === 'undefined' || mineNav !== 'home') return;
      mineNav = 'account';
      if (typeof renderMineBody === 'function') renderMineBody();
    });
    /* 签到按钮（b293）：独立绑定。
       stopPropagation 是必需的 —— 按钮在 head 内部，不拦的话会先触发
       头部的「进账号页」，用户看到的是「弹框一闪然后跳页」。 */
    var sib = document.getElementById('mineSigninBtn');
    if (sib){
      sib.addEventListener('click', function(ev){
        if (ev && ev.stopPropagation) ev.stopPropagation();
        /* 双保险：按钮虽然会被隐藏，但状态刷新有一瞬间的窗口期，
           这里再判一次登录态，避免「未登录也能签到」被绕过。 */
        var ok = false;
        try { ok = (typeof acLoggedIn === 'function') && acLoggedIn(); } catch (e) {}
        if (!ok){ toastMsg('请先登录后再签到'); return; }
        try { acOpenSignin(); }
        catch (e) { toastMsg('打开签到失败：' + (e && e.message ? e.message : '未知错误')); }
      });
      acRefreshSigninBtn();
      acStartSigninWatcher();   /* 跨零点自动恢复可点状态 */
    }

    /* 键盘可达性：Enter / Space 等同点击 */
    head.addEventListener('keydown', function(ev){
      if (ev.key === 'Enter' || ev.key === ' '){
        ev.preventDefault();
        head.click();
      }
    });
  })();


  /* ---------------------------------------------------------------
     账号资料编辑器（b288）：点账号卡片右侧「修改」按钮弹出。
     一个弹框里同时改头像与昵称 —— 两件事都属于「我是谁」，
     拆成两个入口反而要来回切换。

     头像支持两种来源：
       · 预设（8 个内置 SVG，来自 12-mine.js 的 avatarOptionsHtml）
       · 自定义图片（相册选择，经 Android 侧解码/裁剪/压缩后落盘）
     自定义头像存 getFilesDir()/avatars/avatar.png，
     由 /useravatar/ 前缀读给 WebView（与用户字体同一套机制）。
     --------------------------------------------------------------- */

  /* 当前编辑中的头像值：'' = 默认，'data:...' = 预设，'/useravatar/...' = 自定义 */
  var acEditingAvatar = '';

  function acOpenProfileEditor(){
    /* b296：编辑器初值必须读「当前账号」的记录，不能读 userProfile。
       userProfile 是账号体系之前的全局资料，与登录态无关 ——
       后果是：改了 A 账号的昵称，切到 B 账号点「修改」，
       输入框里显示的还是 A 的昵称，保存后甚至会把 A 的值写进 B。
       当前账号没设过昵称时，退回登录名（这本来也是头部的展示规则）。 */
    var accAv = '';
    var accNick = '';
    try {
      accAv = acAccountAvatar() || '';
      accNick = acAccountNick() || '';
    } catch (e) {}
    var loggedIn = false;
    try { loggedIn = (typeof acLoggedIn === 'function') && acLoggedIn(); } catch (e) {}

    if (loggedIn){
      acEditingAvatar = accAv;
      /* 账号没自定义昵称时，输入框预填登录名 —— 空着会让用户以为数据丢了 */
      var curName = accNick || String((acSession && acSession.username) || '');
    } else {
      acEditingAvatar = '';
      var curName = '';
    }

    var h = '<div class="ac-avg-card">';

    /* 头像预览 + 换图入口 */
    h += '<div class="ac-edit-av-row">' +
           '<div class="ac-edit-av" id="acEditAvPreview">' +
             acAvatarInner(acEditingAvatar) +
           '</div>' +
           '<div class="ac-edit-av-ops">' +
             '<button class="ac-btn sec ac-btn-sm" id="acPickCustom" type="button">从相册选择</button>' +
             '<button class="ac-btn sec ac-btn-sm" id="acResetAvatar" type="button">恢复默认</button>' +
           '</div>' +
         '</div>';

    /* 预设头像网格 */
    h += '<div class="ac-avg-tip">或选择一个预设头像：</div>' +
         '<div class="avgrid" id="acEditAvGrid">' + acPresetOptionsHtml(acEditingAvatar) + '</div>';

    /* 昵称 */
    h += '<div class="ac-field" style="margin-top:4px"><div class="ac-lab">昵称</div>' +
           '<input id="acEditName" type="text" maxlength="20" value="' + esc(curName) + '" placeholder="输入昵称">' +
           '<div class="ac-err" id="acEditNameErr"></div></div>';

    h += '</div>';

    openDlg('修改资料', h, {
      buttons: [
        { t:'取消', side:'l', fn:function(){ closeDlg(); } },
        { t:'保存', pri:true, side:'r', fn:function(){ acSaveProfileEditor(); } }
      ]
    });

    /* ---- 预设头像点选 ---- */
    var grid = document.getElementById('acEditAvGrid');
    if (grid) grid.addEventListener('click', function(ev){
      var b = ev.target;
      while (b && b !== grid && !b.hasAttribute('data-av')) b = b.parentNode;
      if (!b || b === grid) return;
      acEditingAvatar = b.getAttribute('data-av') || '';
      acRefreshEditPreview();
      acRefreshEditGrid();
    });

    /* ---- 从相册选自定义头像 ---- */
    var pick = document.getElementById('acPickCustom');
    if (pick) pick.addEventListener('click', function(){
      if (!(window.AndroidApp && typeof window.AndroidApp.pickAvatar === 'function')){
        toastMsg('当前环境不支持选择图片');
        return;
      }
      pick.disabled = true;
      pick.textContent = '处理中…';
      /* 回调由原生在选图并处理完成后触发（见 window.__rmpAvatarPicked） */
      window.__acPickResume = function(){
        pick.disabled = false;
        pick.textContent = '从相册选择';
      };
      window.AndroidApp.pickAvatar();
    });

    /* ---- 恢复默认头像 ---- */
    var reset = document.getElementById('acResetAvatar');
    if (reset) reset.addEventListener('click', function(){
      acEditingAvatar = '';
      try { if (window.AndroidApp && window.AndroidApp.clearAvatar) window.AndroidApp.clearAvatar(); } catch (e) {}
      acRefreshEditPreview();
      acRefreshEditGrid();
    });
  }

  /* 原生选图完成后的回调（全局注册，由 MainActivity 调用）。
     参数与 Java 侧约定一致：(ok, path, err, bytes)。 */
  window.__rmpAvatarPicked = function(ok, path, err, bytes){
    if (typeof window.__acPickResume === 'function') window.__acPickResume();
    if (!ok){
      toastMsg(err || '选择图片失败');
      return;
    }
    /* 加时间戳绕过缓存：文件名固定为 avatar.png，
       不加参数的话 WebView 可能复用旧图的缓存。 */
    acEditingAvatar = path + '?t=' + Date.now();
    acRefreshEditPreview();
    acRefreshEditGrid();
    toastMsg('头像已就绪，别忘了点保存');
  };

  /* 预览区内容 */
  function acAvatarInner(src){
    if (!src) return icon('user');
    return '<img src="' + esc(src) + '" alt="头像" onerror="this.style.display=\'none\'">';
  }
  function acRefreshEditPreview(){
    var el = document.getElementById('acEditAvPreview');
    if (el) setHtml(el, acAvatarInner(acEditingAvatar), '21z-account:avprev');
  }

  /* 预设网格（带选中态）。不复用 avatarOptionsHtml()：
     那个函数直接读 userProfile.avatar 判选中，而这里要判的是
     acEditingAvatar（编辑中的临时值），语义不同。 */
  function acPresetOptionsHtml(cur){
    var h = '<button class="avopt' + (cur ? '' : ' on') + '" data-av="" title="默认">' + icon('user') + '</button>';
    for (var i = 0; i < AVATAR_PRESETS.length; i++){
      var p = AVATAR_PRESETS[i];
      var src = AVATAR_SRCS[p.id];
      /* 自定义图片（/useravatar/ 前缀）不参与预设选中态比对 */
      var on = (cur === src) ? ' on' : '';
      h += '<button class="avopt' + on + '" data-av="' + esc(src) + '" title="头像' + (i + 1) + '">' +
        '<img src="' + esc(src) + '" alt="头像' + (i + 1) + '"></button>';
    }
    return h;
  }
  function acRefreshEditGrid(){
    var g = document.getElementById('acEditAvGrid');
    if (!g) return;
    var bs = g.querySelectorAll('.avopt');
    for (var i = 0; i < bs.length; i++){
      var same = (bs[i].getAttribute('data-av') || '') === (acEditingAvatar || '');
      bs[i].className = 'avopt' + (same ? ' on' : '');
    }
  }

  /* 保存编辑结果 */
  function acSaveProfileEditor(){
    var inp = document.getElementById('acEditName');
    var errEl = document.getElementById('acEditNameErr');
    var v = (inp && inp.value || '').trim();
    if (!v){
      if (errEl) errEl.textContent = '昵称不能为空';
      return;
    }
    if (v.length > 20){
      if (errEl) errEl.textContent = '昵称最多 20 个字符';
      return;
    }
    /* b296：登录态只写账号记录，不再往本地资料（sp_profile_v1）里写。
       之前的做法是「两处都写」，问题在于：
         · userProfile 是全局单例，登录态下写它等于把当前账号的昵称/头像
           泄漏给下一个登录的账号（新账号打开编辑器会看到上一个账号的值）；
         · 而登录态下的显示又只认账号记录，写本地资料毫无意义，纯属污染。
       未登录时才写本地资料 —— 那是引入账号体系前的老行为，仍需保留。 */
    var loggedIn = false;
    try { loggedIn = (typeof acLoggedIn === 'function') && acLoggedIn(); } catch (e) {}

    if (loggedIn){
      var accErr = null;
      try { accErr = acSetAccountProfile(v, acEditingAvatar); }
      catch (e) { accErr = '保存失败'; }
      if (accErr) { toastMsg('保存失败：' + accErr); return; }
    } else {
      userProfile.name = v;
      userProfile.avatar = acEditingAvatar;
      saveProfile();
    }

    closeDlg();
    /* 重绘账号页（卡片）+ 「我的」页头部，两处都跟着账号记录走 */
    renderAccountPage();
    try { if (typeof renderProfile === 'function') renderProfile(); } catch (e) {}
    toastMsg('资料已更新');
  }

  /* b335：这里原来放着两个函数 —— 云同步的模式选择弹框（acOpenSyncDialog）
     与同步后的页面收尾（acAfterSync），是「从云端同步到本地」那套合并式同步的 UI。
     现在账号页那两个按钮改走 WebDAV 云备份（加密 .rmpbk），
     恢复 = 选一份云端备份覆盖恢复，走 10-sm-menu.js 里的 doRestoreNow()；
     原来那套「合并 + 冲突策略选择」的交互随之没有入口，故删除。
     账号 mock 的 backupUpload/backupSync/backupInfo 接口仍留在 acLocalDispatch 里
     （账号后端接真实服务器时是现成的接口形状），只是当前没有 UI 入口。 */

  /* ===================== 签到（b293）=====================
     点「我的」页头部右侧的「签到」按钮 → 弹框显示一张随机图片
     （https://api.elaina.cat/random/mobile/），下方两个按钮：
       · 保存 —— 下载这张图到用户选择的本地位置
       · 签到 —— 记录今日已签到

     为什么图片保存要走原生：该接口没返回 CORS 头，前端 fetch 拿不到
     二进制（同源策略会拦），<img> 只能显示无法读字节。
     因此保存交给 AndroidApp.saveImageFromUrl()，下载完弹 SAF 让用户选目录。 */

  var AC_SIGNIN_KEY_BASE = 'ac_signin_v1';   /* { lastDay:'YYYY-MM-DD', days:N } */

  /* b296：签到记录按账号隔离。
     之前用一个固定键 ac_signin_v1，所有账号共用 ——
     A 账号签到后，B 账号登录会直接显示「已签到」并继承 A 的连续天数，
     这显然是错的。现在键名带上账号 ID：ac_signin_v1:<userId>。
     未登录时用固定后缀 'anon'：本地模式也允许签到，但不与任何账号混淆。 */
  /* 迁移旧版全局签到键（b296）。
     上一版用固定键 ac_signin_v1 存签到，现在改成了按账号的
     ac_signin_v1:<userId>。旧键留着没用，但删之前要判断：
     如果当前正好是「升级后第一次打开、且旧键有数据」，把它归给当前账号
     （仅当该账号还没有自己的签到记录），避免用户刚签到的连续天数凭空消失。 */
  var acSigninMigrated = false;
  function acMigrateSigninKey(){
    if (acSigninMigrated) return;
    acSigninMigrated = true;
    try {
      var old = acSecureGet(AC_SIGNIN_KEY_BASE);
      if (!old || !old.ok || !old.value) return;
      var cur = acSecureGet(acSigninKey());
      if (cur && cur.ok && cur.value) {
        /* 当前账号已有自己的记录，旧键纯属残留，直接清掉 */
        acSecureRemove(AC_SIGNIN_KEY_BASE);
        return;
      }
      /* 归给当前账号，然后删除旧键 */
      acSecureSet(acSigninKey(), old.value);
      acSecureRemove(AC_SIGNIN_KEY_BASE);
    } catch (e) {}
  }

  function acSigninKey(){
    var uid = '';
    try {
      if (typeof acLoggedIn === 'function' && acLoggedIn()){
        uid = String(acSession.userId || '');
      }
    } catch (e) {}
    return AC_SIGNIN_KEY_BASE + ':' + (uid || 'anon');
  }

  /* 今日日期串。用本地时区的年月日，不能用 toISOString（那是 UTC，
     东八区凌晨 0~8 点会被算成前一天，用户跨零点签到会显示「已签到」）。 */
  function acTodayStr(){
    var d = new Date();
    var p = function(n){ return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function acSigninState(){
    acMigrateSigninKey();
    var r = acSecureGet(acSigninKey());
    var v = (r.ok && r.value) ? r.value : null;
    return {
      lastDay: (v && v.lastDay) || '',
      days: (v && v.days) || 0
    };
  }

  function acSignedToday(){
    return acSigninState().lastDay === acTodayStr();
  }

  /* 记一次签到。仅当今天没签过才累加，避免连点刷天数。 */
  function acDoSignin(){
    var st = acSigninState();
    var today = acTodayStr();
    if (st.lastDay === today) return { ok:false, already:true, days:st.days };

    /* 连续签到判定：昨天签过则 +1，否则从 1 重新开始 */
    var y = new Date();
    y.setDate(y.getDate() - 1);
    var yp = function(n){ return (n < 10 ? '0' : '') + n; };
    var yday = y.getFullYear() + '-' + yp(y.getMonth() + 1) + '-' + yp(y.getDate());
    var days = (st.lastDay === yday) ? (st.days + 1) : 1;

    var err = acSecureSet(acSigninKey(), { lastDay: today, days: days });
    if (err) return { ok:false, error: err };
    return { ok:true, days: days };
  }

  /* 签到弹框。图片作为 <img> 加载（不经过 fetch，绕开 CORS）。 */
  function acOpenSignin(){
    var st = acSigninState();
    var signed = (st.lastDay === acTodayStr());
    /* 加时间戳防止 WebView 缓存旧图：同一 URL 反复请求会命中缓存，
       用户点几次「签到」看到的都是同一张，看起来像坏了。 */
    var imgUrl = 'https://api.elaina.cat/random/mobile/?t=' + Date.now();

    var h = '<div class="si-wrap">' +
      '<div class="si-imgbox" id="siImgBox">' +
        '<img id="siImg" src="' + esc(imgUrl) + '" alt="随机图片">' +
      '</div>' +
      '<div class="si-meta">' + (signed
        ? '今日已签到 · 连续 ' + st.days + ' 天'
        : '今天还没签到') + '</div>' +
    '</div>';

    openDlg('签到', h, {
      buttons: [
        { t:'保存', side:'l', fn:function(){ acSaveSigninImage(); } },
        { t: signed ? '已签到' : '签到', pri:true, side:'r', fn:function(){
            if (acSignedToday()){
              toastMsg('今天已经签到过了');
              var m = document.getElementById('siMeta');
              return;
            }
            var r = acDoSignin();
            if (!r.ok){
              toastMsg(r.error || '签到失败');
              return;
            }
            toastMsg('签到成功，已连续 ' + r.days + ' 天');
            closeDlg();
            if (typeof renderProfile === 'function') renderProfile();
            acRefreshSigninBtn();
          } }
      ]
    });

    /* 加载失败给出可读提示，而不是留一块空白 */
    var img = document.getElementById('siImg');
    if (img) img.addEventListener('error', function(){
      var box = document.getElementById('siImgBox');
      if (box) setHtml(box, '<div class="si-err">图片加载失败<br><span>请检查网络后重试</span></div>', '21z:siErr');
    });
  }

  /* 保存当前弹框里那张图。传的是 <img> 当前实际加载的 src，
     保证「用户看到的」和「保存下来的」是同一张。 */
  function acSaveSigninImage(){
    var img = document.getElementById('siImg');
    if (!img || !img.src){
      toastMsg('图片还没加载好');
      return;
    }
    if (!(window.AndroidApp && typeof window.AndroidApp.saveImageFromUrl === 'function')){
      toastMsg('当前环境不支持保存图片');
      return;
    }
    var name = 'raymaxplayer-signin-' + acTodayStr() + '.jpg';
    try { window.AndroidApp.saveImageFromUrl(img.src, name); }
    catch (e) { toastMsg('保存失败：' + e.message); }
  }

  /* 原生保存结果回调（由 MainActivity 调用） */
  window.__rmpSaveImage = function(ok, msg){
    toastMsg(msg || (ok ? '已保存' : '保存失败'));
  };

  /* 同步头部签到按钮的文案（今天签过就显示「已签」） */
  /* 同步头部签到按钮（b295）。
     今天已签：显示连续天数（如「7天」）并置为禁用态 ——
     用户要求「已签到后按钮变禁止」，这样连点也不会再触发弹框。
     未签：显示「签到」，可点。 */
  function acRefreshSigninBtn(){
    var b = document.getElementById('mineSigninBtn');
    if (!b) return;
    /* b298：未登录时直接隐藏签到入口。
       签到记录是按账号存的（ac_signin_v1:<userId>），未登录签到没有归属，
       攒下的天数也没有意义；而且留着一个不能用的按钮只会让用户困惑。 */
    var loggedIn = false;
    try { loggedIn = (typeof acLoggedIn === 'function') && acLoggedIn(); } catch (e) {}
    if (!loggedIn){
      b.style.display = 'none';
      b.disabled = true;
      return;
    }
    b.style.display = '';
    var st = acSigninState();
    var signed = (st.lastDay === acTodayStr());
    if (signed){
      b.textContent = st.days + '天';
      b.className = 'mh-signin done';
      b.disabled = true;
      b.setAttribute('aria-disabled', 'true');
      b.title = '今日已签到，连续 ' + st.days + ' 天';
    } else {
      b.textContent = '签到';
      b.className = 'mh-signin';
      b.disabled = false;
      b.removeAttribute('aria-disabled');
      b.title = '签到';
    }
  }

  /* 跨零点自动刷新按钮状态（b295）。
     「每天 24 点重置」不需要真去写定时器清零数据 ——
     判定用的是「今天是否已签」（acTodayStr 比对日期串），
     过了零点自然就不相等了，逻辑上自动重置。
     但按钮文案是渲染时算出来的，页面一直开着就会停在「7天」的禁用态，
     用户会觉得坏掉了。所以定时刷新一次文案即可，不动任何数据。 */
  var acSigninTimer = null;
  function acStartSigninWatcher(){
    if (acSigninTimer) return;
    acSigninTimer = setInterval(function(){
      try {
        /* 页面切走时不必算，省掉无谓的 DOM 操作 */
        if (document.hidden) return;
        acRefreshSigninBtn();
      } catch (e) {}
    }, 30000);   /* 30 秒一次，跨零点最多延迟半分钟，开销可忽略 */
  }

  /* ===== 返回顶部悬浮按钮：滚动超过阈值才出现，点击平滑回到顶部 ===== */
  var toTopEl = document.getElementById('toTop');
  if (toTopEl){
    var toTopTick = false;
    var bindToTopScroll = function(sc){
      if (!sc) return;
      sc.addEventListener('scroll', function(){
        if (toTopTick) return;
        toTopTick = true;
        requestAnimationFrame(function(){
          toTopTick = false;
          updateToTopBtn();
        });
      });
    };
    bindToTopScroll(mainEl);                              /* 首页网格 */
    bindToTopScroll(document.getElementById('catBody'));  /* 分类页页体 */
    toTopEl.addEventListener('click', function(){
      var sc = toTopScroller();   /* 哪个标签页滚动，就回到哪个容器顶部 */
      if (sc){
        try { sc.scrollTo({ top: 0, behavior: 'smooth' }); }
        catch (e) { sc.scrollTop = 0; }
      }
      toTopEl.classList.remove('show');
    });
  }

  window.addEventListener('popstate', function(){
    /* 返回键优先级与前端返回按钮一致：弹窗 > 播放器（横屏先转竖屏，再按才退出）> 二级视图 > 标签页 */
    if (handleBack()) return;
  });

  /* 系统返回键：原生 onKeyDown 拦截后回调此入口，复用同一套优先级 */
  window.__handleBack = handleBack;

  /* 详情页收藏按钮（事件委托，避免每次重渲染都重新绑定） */
  mainEl.addEventListener('click', function(ev){
    var el = ev.target;
    while (el && el !== mainEl){
      if (el.id === 'dfav'){
        if (!movieDetail) return;
        var favItem = {
          kind: 'movie',
          key: 'movie:' + (movieDetail.id || movieDetail.name),
          mid: movieDetail.id || '',
          srcId: detailSrcId || listSrcId(),
          title: movieDetail.name || '',
          pic: movieDetail.pic || '',
          sub: (movieDetail.typeName || '') + (movieDetail.year ? (' · ' + movieDetail.year) : '')
        };
        /* b185：收藏当下就把「当前总集数」记成基线，否则首次更新检查会把老剧全部误报成更新。
           取各线路最大值 —— 与 epwatchStore 的口径保持一致，否则基线偏低会报假更新。
           追剧提醒关闭时也照记：用户之后开启功能时需要这个基线，
           现补会让第一次检查把所有收藏都当新剧处理。 */
        try {
          var _fsrcs = (movieDetail.sources || []), _fcur = 0;
          for (var _fi = 0; _fi < _fsrcs.length; _fi++){
            var _feps = (_fsrcs[_fi] && _fsrcs[_fi].episodes) || [];
            if (_feps.length > _fcur) _fcur = _feps.length;
          }
          if (_fcur > 0){ favItem.lastEp = _fcur; favItem.curEp = _fcur; }
        } catch (e) {}
        var added = toggleFav(favItem);
        el.textContent = added ? '★ 已收藏' : '☆ 收藏';
        el.className = 'dfav' + (added ? ' on' : '');
        renderProfile();
        /* b196：详情页收藏不再自动弹标签选择框。
           原因：用户点「收藏」的意图就是收下，此时再弹一个需要额外决策的层
           会打断操作；用户要分类时可以去收藏列表点卡片上的「分类」按钮。
           标签功能本身保留（showFavTagPicker 仍在，供收藏页调用）。 */
        setStatus(added ? '已加入收藏' : '已取消收藏');
        return;
      }
      el = el.parentNode;
    }
  });

  window.__closePlayer = closePlayer;

  /* b84：键盘适配全局初始化 —— 首页搜索、分类、源管理表单、我的页输入框都要用到底栏下沉逻辑 */
  bindVvSync();

  /* b114：停滞自救轮询在这里无条件常驻启动。
     之前挂在 timeupdate / playing 上，而卡死时这两个事件恰好都不再触发，
     导致自救代码一次都没执行过（实测日志里从未出现「进度停滞自救」）。
     checkProgressStall 自身有 paused / ended / 无 src 的守卫，
     未播放时每秒只做一次空判断，开销可忽略。 */
  startProgressWatch();

  /* 首页默认视图：上次有搜索结果则复原，否则显示「输入影视名搜索」占位
     （短剧聚合首页入口已移除，首页恒为影视搜索） */
  restoreSearchTab();

  /* b85：分类页本地缓存回填（启动即恢复上次的分类进度）+ 下拉刷新手势绑定 */
  catCachePurge();      /* b86：冷启动先清空分类页影片缓存（划掉后台再进 = 重新拉取） */
  catCacheLoad();
  bindCatPull();

  /* b206：按「有没有启用的源」决定搜索框是否可用。
     必须在首屏渲染前执行 —— 否则用户看到一个可点的搜索框，
     点下去才发现没有源（旧行为是弹一条误导性的「网络异常」）。 */
  try { applySrcGate(); } catch (e) {}

  /* b185：追剧更新检查。内部自带 6 小时限流 + 4 秒延迟 + 开关判断，
     关闭时（默认）这里只是一次函数调用就返回，不产生任何请求。 */
  epwatchBoot();

  /* b187：搜索历史交互绑定（聚焦弹面板 / 点条目重搜 / 清空）。
     必须在这里绑定而不是模块顶层：kwEl 在 00-head.js 取到，但 doSearch 定义在
     17-player-c.js，本文件之后才执行到绑定这一步，此时所有依赖函数都已就绪。 */
  bindSearchHist();

  /* ===== 启动末步：外观设置 =====
     必须在 DOM 就绪后、首屏可见前应用，否则会闪一下默认配色。
     与「免责协议」同处启动末段，早于任何用户交互。 */
  applyAppearance();
  applySafeArea();
  applyFsUser();
  /* 首帧时 WindowInsets 可能尚未下发（getRootWindowInsets 返回 null），
     稍后再取一次；同时监听视口变化，覆盖转屏/折叠/键盘弹出等场景。 */
  setTimeout(applySafeArea, 120);
  setTimeout(applySafeArea, 600);
  /* b368（性能）：键盘开合时 adjustResize 逐帧改窗口高度 → resize 逐帧派发。
     原写法「每来一次 resize 就 setTimeout(applySafeArea, 60)」没有 clearTimeout，
     一次键盘动画（~300ms、十几帧）能排出十几个定时器，动画结束后它们依次执行 ——
     每个都往 :root 写 4 个自定义属性 → 整份样式失效一次（× 十几个）。
     合并成：最后一个 resize 之后 60ms 才跑一次。 */
  var _rsSafeT = 0;
  window.addEventListener('resize', function(){
    if (_rsSafeT) clearTimeout(_rsSafeT);
    _rsSafeT = setTimeout(function(){ _rsSafeT = 0; applySafeArea(); }, 60);
  });
  window.addEventListener('orientationchange', function(){ setTimeout(applySafeArea, 220); });
  /* 悬浮胶囊栏的宽度是按栏宽反推的，视口一变就必须重算：
     转屏/分屏/折叠屏展开后栏宽改变，不重算会留出空隙或撑破。
     延迟取值是因为 resize 事件在布局稳定前就会触发，太早读到旧宽度。 */
  var _rsTabT = 0;
  window.addEventListener('resize', function(){
    if (_rsTabT) clearTimeout(_rsTabT);
    _rsTabT = setTimeout(function(){ _rsTabT = 0; syncTabFloatVars(); }, 80);
  });
  window.addEventListener('orientationchange', function(){ setTimeout(syncTabFloatVars, 240); });

  /* ===== 启动末步：免责协议（b51）=====
     放在所有 DOM 监听绑定之后触发，保证弹窗初始化（dlgMaskEl 等）已就绪；
     未点过「同意・不再提示」的用户每次启动都会看到，modal 阻断误触关闭。 */
  /* b230：把 index.html 里 [data-ico] 占位填成图标。
     必须在这里（而非更早）：图标依赖 icon()、而 icon() 依赖 ICON_DEFS，
     两者都在 08a-icons.js 定义 —— 该文件按数字前缀排在 08 之后、
     但 22-footer 一定是最后执行的，放这里最稳。
     又必须在首次渲染之前，否则用户会看到一瞬间的空按钮。 */
  try { if (typeof iconHydrate === 'function') iconHydrate(document); } catch (e) {}

  /* b238：把「播放器是否在全屏」同步到 body.player-open。
     用途：悬浮胶囊是 fixed + z-index:60，比播放器的 fixed + z-index:50 高一档，
     播放时不藏起来就会浮在画面上（用户反馈的「播放器界面也显示悬浮 tab」）。

     为什么用 MutationObserver 而不是在每个 playerEl.classList.add('show') 旁边加一句：
     起播入口有 6 处（首页/分类/短剧/影视详情/本地/Peak），关播入口也有多处，
     逐处打补丁必漏；而它们全都归结为「给 #player 加/去 show 类」这一个动作，
     监听 class 变化是唯一能覆盖全部路径的做法，且以后新增入口自动生效。 */
  (function(){
    if (!playerEl || typeof MutationObserver === 'undefined') return;
    function sync(){
      try {
        var on = playerEl.classList.contains('show');
        document.body.classList.toggle('player-open', on);
      } catch (e) {}
    }
    sync();   /* 首帧同步一次，避免刷新后带着旧的 body 状态 */
    try {
      new MutationObserver(sync).observe(playerEl, { attributes: true, attributeFilter: ['class'] });
    } catch (e) {}
  })();

  showDisclaimer();

  /* ===== 启动自动检查更新 =====
     开屏 1 秒后静默检测：有更新自动弹窗（标题标注「自动检查」），
     无更新 / 失败走 Toast 轻提示。当日去重：localStorage 记 YYYY-MM-DD，
     同一天多次启动只查一次——GitHub 匿名额度 60 次/小时/IP，频繁启动会打爆。 */
  (function(){
    var UPD_AUTO_KEY = 'upd_auto_last';
    function todayStr(){
      var d = new Date();
      return d.getFullYear() + '-' + ('0'+(d.getMonth()+1)).slice(-2) + '-' + ('0'+d.getDate()).slice(-2);
    }
    try {
      if (localStorage.getItem(UPD_AUTO_KEY) === todayStr()) return;
      localStorage.setItem(UPD_AUTO_KEY, todayStr());
    } catch (e) { return; }
    setTimeout(function(){
      /* 免责弹窗还开着（未同意过）就先不打扰 */
      if (document.getElementById('dlgMask') && document.getElementById('dlgMask').classList.contains('show')) return;
      if (typeof checkAppUpdate === 'function') checkAppUpdate(true);
    }, 1000);
  })();
})();