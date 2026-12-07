// 应用入口：外观偏好管理、锚点保位、生词浮卡、页面导航与交互事件绑定
import {
  FONT_SCALE_RANGE,
  CONTENT_WIDTH_RANGE,
  DEFAULT_PREFS,
  state,
  esc,
  save,
  load,
  removeSaved,
  speakWord,
  getCompanionInfo,
  getChapterVocabMap
} from './state.js';
import { loadBookData } from './data.js';
import {
  renderCoverPage,
  renderChapterPage,
  renderDrawerToc,
  renderCompanionBody,
  renderVocabPopoverHTML,
  formatChapterMetaText
} from './render.js';

let activeVocabTrigger = null;

// 获取系统默认主题
function systemPreferredTheme() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'paper';
}

// 在切换字号、版心、行距或布局时锚定当前视口中的第一段，防止阅读位置漂移
function withScrollAnchor(mutateFn) {
  if (state.currentId === 'cover' || window.scrollY < 80) {
    mutateFn();
    updateReadingWire();
    return;
  }

  const barHeight = document.getElementById('readerBar')?.offsetHeight || 48;
  const passages = document.querySelectorAll('#bookStage .passage');
  let anchor = null;
  let topBefore = 0;

  for (const el of passages) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom > barHeight + 12) {
      anchor = el;
      topBefore = rect.top;
      break;
    }
  }

  mutateFn();

  if (anchor) {
    const absTopAfter = anchor.getBoundingClientRect().top + window.scrollY;
    const targetY = Math.max(0, Math.round(absTopAfter - topBefore));
    window.scrollTo({ top: targetY, behavior: 'instant' });
  }
  updateReadingWire();
}

// 将数值限制在指定滑块范围并对齐步进
function clampRange(val, range) {
  const clamped = Math.min(range.max, Math.max(range.min, val));
  return Math.round(clamped / range.step) * range.step;
}

// 同步滑块当前值、进度轨道百分比与无障碍播报文案
function syncSliderUI(sliderEl, val, range, unit) {
  if (!sliderEl) return;
  const pct = ((val - range.min) / (range.max - range.min)) * 100;
  sliderEl.value = String(val);
  sliderEl.style.setProperty('--pct', `${pct.toFixed(1)}%`);
  sliderEl.setAttribute('aria-valuetext', `${val}${unit}`);
}

// 同步外观与排版偏好到 DOM
function applyPreferences() {
  document.body.classList.remove('lang-both', 'lang-zh', 'lang-en');
  document.body.classList.add('lang-' + state.lang);
  document.querySelectorAll('[data-lang]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === state.lang));
  });

  // 同时设置到 html 和 body，确保原生滚动条和画布 color-scheme 生效
  document.documentElement.dataset.theme = state.theme;
  document.body.dataset.theme = state.theme;
  document.querySelectorAll('[data-theme-opt]').forEach(btn => {
    btn.setAttribute('aria-checked', String(btn.dataset.themeOpt === state.theme));
  });

  document.body.dataset.font = state.font;
  document.querySelectorAll('[data-font-opt]').forEach(btn => {
    btn.setAttribute('aria-checked', String(btn.dataset.fontOpt === state.font));
  });

  document.body.dataset.leading = state.leading;
  document.querySelectorAll('[data-leading-opt]').forEach(btn => {
    btn.setAttribute('aria-checked', String(btn.dataset.leadingOpt === state.leading));
  });

  document.body.dataset.layout = state.layout;
  document.querySelectorAll('[data-layout-opt]').forEach(btn => {
    btn.setAttribute('aria-checked', String(btn.dataset.layoutOpt === state.layout));
  });

  document.body.dataset.focusZh = state.focusZh;
  document.querySelectorAll('[data-focus-zh-opt]').forEach(btn => {
    btn.setAttribute('aria-checked', String(btn.dataset.focusZhOpt === state.focusZh));
  });

  document.body.dataset.vocabMarks = state.vocabMarks;
  document.querySelectorAll('[data-vocab-opt]').forEach(btn => {
    btn.setAttribute('aria-checked', String(btn.dataset.vocabOpt === state.vocabMarks));
  });

  if (state.vocabMarks === 'off') {
    closeVocabPopover();
  }

  // 字号与内容宽度滑块同步
  const fontScale = clampRange(state.fontScale, FONT_SCALE_RANGE);
  state.fontScale = fontScale;
  document.documentElement.style.setProperty('--font-scale', String(fontScale / 100));
  document.getElementById('fontVal').textContent = `${fontScale}%`;
  syncSliderUI(document.getElementById('fontSlider'), fontScale, FONT_SCALE_RANGE, '%');

  const contentWidth = clampRange(state.contentWidth, CONTENT_WIDTH_RANGE);
  state.contentWidth = contentWidth;
  document.documentElement.style.setProperty('--content-width', `${contentWidth}px`);
  document.getElementById('widthVal').textContent = `${contentWidth}px`;
  syncSliderUI(document.getElementById('widthSlider'), contentWidth, CONTENT_WIDTH_RANGE, '像素');
}

// 读取本地保存的阅读偏好（未手动设置主题时跟随系统明暗）
function loadSavedPreferences() {
  const savedLang = load('lang');
  if (['both', 'zh', 'en'].includes(savedLang)) state.lang = savedLang;

  const savedTheme = load('theme');
  if (['paper', 'sepia', 'dark'].includes(savedTheme)) {
    state.theme = savedTheme;
  } else {
    state.theme = systemPreferredTheme();
  }

  const savedFont = load('font');
  if (['serif', 'sans'].includes(savedFont)) state.font = savedFont;

  const rawWidth = load('contentWidth');
  if (rawWidth !== null && rawWidth !== '') {
    const parsedWidth = Number(rawWidth);
    if (Number.isFinite(parsedWidth)) {
      state.contentWidth = clampRange(parsedWidth, CONTENT_WIDTH_RANGE);
    }
  } else {
    // 兼容旧版离散版心档位
    const legacyWidthMap = { narrow: 540, standard: 680, wide: 860 };
    const legacyWidth = load('width');
    if (legacyWidth && legacyWidthMap[legacyWidth]) {
      state.contentWidth = legacyWidthMap[legacyWidth];
    }
  }

  const savedLeading = load('leading');
  if (['compact', 'normal', 'relaxed'].includes(savedLeading)) state.leading = savedLeading;

  const savedLayout = load('layout');
  if (['stack', 'side'].includes(savedLayout)) state.layout = savedLayout;

  const savedFocusZh = load('focusZh');
  if (['normal', 'soft'].includes(savedFocusZh)) state.focusZh = savedFocusZh;

  const savedVocab = load('vocabMarks');
  if (['on', 'off'].includes(savedVocab)) state.vocabMarks = savedVocab;

  const rawScale = load('fontScale');
  if (rawScale !== null && rawScale !== '') {
    const parsedScale = Number(rawScale);
    if (Number.isFinite(parsedScale)) {
      state.fontScale = clampRange(parsedScale, FONT_SCALE_RANGE);
    }
  }
  applyPreferences();
}

// 关闭正文生词原位浮卡
function closeVocabPopover() {
  const pop = document.getElementById('vocabPopover');
  if (!pop || pop.hidden) return;
  pop.hidden = true;
  if (activeVocabTrigger) {
    activeVocabTrigger.setAttribute('aria-expanded', 'false');
    activeVocabTrigger = null;
  }
}

// 打开并智能定位正文生词原位浮卡
function openVocabPopover(triggerEl) {
  if (state.vocabMarks === 'off') return;
  const key = triggerEl.dataset.vocabKey;
  if (!key) return;

  // 再次点击同一个词则收起浮卡
  if (activeVocabTrigger === triggerEl) {
    closeVocabPopover();
    return;
  }

  const vocabMap = getChapterVocabMap(state.currentId);
  const item = vocabMap.get(key);
  if (!item) return;

  if (activeVocabTrigger) {
    activeVocabTrigger.setAttribute('aria-expanded', 'false');
  }

  const pop = document.getElementById('vocabPopover');
  pop.innerHTML = renderVocabPopoverHTML(item);
  pop.hidden = false;

  // 先测量浮卡尺寸再计算不超出视口的安全坐标
  const triggerRect = triggerEl.getBoundingClientRect();
  const popRect = pop.getBoundingClientRect();
  const margin = 12;
  const gap = 8;

  let left = triggerRect.left + triggerRect.width / 2 - popRect.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - popRect.width - margin));

  const spaceBelow = window.innerHeight - triggerRect.bottom;
  let top = spaceBelow >= popRect.height + gap + margin
    ? triggerRect.bottom + gap
    : triggerRect.top - popRect.height - gap;
  top = Math.max(margin, Math.min(top, window.innerHeight - popRect.height - margin));

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;

  activeVocabTrigger = triggerEl;
  triggerEl.setAttribute('aria-expanded', 'true');
}

// 打开伴读弹窗（生词表 & 学习笔记）
function openCompanionDialog(sectionId) {
  closeVocabPopover();
  const info = getCompanionInfo(sectionId);
  if (!info.hasAny) return;

  const sec = state.sectionMap.get(sectionId);
  document.getElementById('companionTitle').textContent = sec ? sec.title_zh : '生词与学习笔记';

  const tabsWrap = document.getElementById('companionTabs');
  const vocabTab = tabsWrap.querySelector('[data-tab="vocab"]');
  const notesTab = tabsWrap.querySelector('[data-tab="notes"]');

  vocabTab.hidden = !info.hasVocab;
  notesTab.hidden = !info.hasNotes;
  tabsWrap.hidden = !(info.hasVocab && info.hasNotes);

  if (state.activeTab === 'notes' && !info.hasNotes) state.activeTab = 'vocab';
  if (state.activeTab === 'vocab' && !info.hasVocab) state.activeTab = 'notes';

  tabsWrap.querySelectorAll('[role="tab"]').forEach(t => {
    t.setAttribute('aria-selected', String(t.dataset.tab === state.activeTab));
  });

  renderCompanionBody();
  const dlg = document.getElementById('companionDialog');
  if (!dlg.open) dlg.showModal();
}

// 更新顶部阅读进度丝线与百分比指示
function updateReadingWire() {
  const wire = document.getElementById('readingWire');
  const pctEl = document.getElementById('readingPct');
  if (state.currentId === 'cover') {
    wire.style.width = '0%';
    if (pctEl) pctEl.textContent = '0%';
    return;
  }
  const doc = document.documentElement;
  const max = doc.scrollHeight - doc.clientHeight;
  const pct = max > 0 ? Math.min(100, Math.max(0, (doc.scrollTop / max) * 100)) : 100;
  wire.style.width = pct.toFixed(1) + '%';
  if (pctEl) pctEl.textContent = Math.round(pct) + '%';
}

// 更新书眉标题与章节预计阅读时长
function updateHeaderMeta() {
  const runningHead = document.getElementById('runningHead');
  if (state.currentId === 'cover') {
    runningHead.textContent = state.lang === 'en' ? state.info.title_en : state.info.title_zh;
    return;
  }
  const sec = state.sectionMap.get(state.currentId);
  runningHead.textContent = state.lang === 'en'
    ? (sec?.title_en || state.info.title_en)
    : (sec?.title_zh || state.info.title_zh);

  const metaEl = document.getElementById('chapterReadingMeta');
  if (metaEl && sec) {
    metaEl.textContent = formatChapterMetaText(sec);
  }
}

// 页面跳转与状态同步
function navigateTo(targetId, options = {}) {
  closeVocabPopover();
  const valid = state.pages.some(p => p.id === targetId);
  const pageId = valid ? targetId : 'cover';
  state.currentId = pageId;
  document.body.dataset.page = pageId;

  const stage = document.getElementById('bookStage');
  stage.style.animation = 'none';
  void stage.offsetWidth;
  stage.style.animation = '';

  stage.innerHTML = pageId === 'cover' ? renderCoverPage() : renderChapterPage(pageId);

  updateHeaderMeta();
  const topCompanionBtn = document.getElementById('topCompanionBtn');
  if (pageId === 'cover') {
    topCompanionBtn.hidden = true;
  } else {
    const info = getCompanionInfo(pageId);
    topCompanionBtn.hidden = !info.hasAny;
    save('lastChapter', pageId);
  }

  renderDrawerToc();
  document.getElementById('readerBar').classList.remove('is-hidden');

  if (!options.skipHash) {
    const nextHash = pageId === 'cover' ? '#cover' : '#' + pageId;
    if (location.hash !== nextHash) {
      history.pushState(null, '', nextHash);
    }
  }

  if (options.restoreScroll && pageId !== 'cover') {
    const savedRatio = parseFloat(load('scroll-' + pageId) || '0');
    if (savedRatio > 0.02 && savedRatio < 0.98) {
      requestAnimationFrame(() => {
        const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
        if (maxScroll > 0) window.scrollTo({ top: maxScroll * savedRatio, behavior: 'instant' });
        updateReadingWire();
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  } else {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  updateReadingWire();
}

// 绑定所有页面交互事件
function bindEvents() {
  const tocDialog = document.getElementById('tocDialog');
  const companionDialog = document.getElementById('companionDialog');
  const prefsWrap = document.getElementById('prefsWrap');
  const prefsBtn = document.getElementById('prefsBtn');
  const prefsPanel = document.getElementById('prefsPanel');
  const readerBar = document.getElementById('readerBar');
  const vocabPopover = document.getElementById('vocabPopover');

  function setPrefsOpen(open) {
    prefsPanel.hidden = !open;
    prefsBtn.setAttribute('aria-expanded', String(open));
    readerBar.classList.toggle('prefs-open', open);
    if (open) closeVocabPopover();
  }

  prefsBtn.addEventListener('click', () => setPrefsOpen(prefsPanel.hidden));

  // 系统明暗切换时，若用户尚未手动选择纸色，则自动跟随
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (!load('theme')) {
      state.theme = systemPreferredTheme();
      applyPreferences();
    }
  });

  // 点击外部关闭外观面板与生词浮卡
  document.addEventListener('pointerdown', e => {
    if (!prefsPanel.hidden && !prefsWrap.contains(e.target)) {
      setPrefsOpen(false);
    }
    if (!vocabPopover.hidden && !vocabPopover.contains(e.target) && !e.target.closest('.vocab-mark')) {
      closeVocabPopover();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!vocabPopover.hidden) {
        const prevTrigger = activeVocabTrigger;
        closeVocabPopover();
        prevTrigger?.focus();
        return;
      }
      if (!prefsPanel.hidden) {
        setPrefsOpen(false);
        prefsBtn.focus();
        return;
      }
    }

    // 左右方向键翻章（无弹窗打开且未按修饰键）
    if (tocDialog.open || companionDialog.open || !prefsPanel.hidden || !vocabPopover.hidden) return;
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const idx = state.pages.findIndex(p => p.id === state.currentId);
      if (idx === -1) return;
      if (e.key === 'ArrowRight' && idx < state.pages.length - 1) {
        navigateTo(state.pages[idx + 1].id);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        navigateTo(state.pages[idx - 1].id);
      }
    }
  });

  // 目录抽屉开关与遮罩轻点关闭
  document.getElementById('tocBtn').addEventListener('click', () => {
    setPrefsOpen(false);
    closeVocabPopover();
    tocDialog.showModal();
  });
  document.getElementById('closeTocBtn').addEventListener('click', () => tocDialog.close());
  tocDialog.addEventListener('click', e => {
    if (e.target === tocDialog) tocDialog.close();
  });

  // 伴读弹窗开关与遮罩轻点关闭
  document.getElementById('topCompanionBtn').addEventListener('click', () => {
    setPrefsOpen(false);
    openCompanionDialog(state.currentId);
  });
  document.getElementById('closeCompanionBtn').addEventListener('click', () => companionDialog.close());
  companionDialog.addEventListener('click', e => {
    if (e.target === companionDialog) companionDialog.close();
  });

  document.getElementById('companionTabs').addEventListener('click', e => {
    const tab = e.target.closest('[data-tab]');
    if (!tab) return;
    state.activeTab = tab.dataset.tab;
    document.querySelectorAll('#companionTabs [role="tab"]').forEach(t => {
      t.setAttribute('aria-selected', String(t === tab));
    });
    renderCompanionBody();
  });

  companionDialog.addEventListener('click', e => {
    const speakBtn = e.target.closest('[data-speak]');
    if (speakBtn) speakWord(speakBtn.dataset.speak);
  });

  // 生词浮卡内朗读与关闭
  vocabPopover.addEventListener('click', e => {
    const speakBtn = e.target.closest('[data-speak]');
    if (speakBtn) {
      speakWord(speakBtn.dataset.speak);
      return;
    }
    if (e.target.closest('[data-close-popover]')) {
      closeVocabPopover();
    }
  });

  // 顶栏书名返回扉页
  document.getElementById('runningHead').addEventListener('click', () => {
    navigateTo('cover');
  });

  // 全局委托：章节跳转、伴读触发、生词原位直查、译文柔化点击显影
  document.addEventListener('click', e => {
    const gotoBtn = e.target.closest('[data-goto]');
    if (gotoBtn) {
      const target = gotoBtn.dataset.goto;
      const restore = gotoBtn.dataset.restore === '1';
      if (tocDialog.open) tocDialog.close();
      navigateTo(target, { restoreScroll: restore });
      return;
    }

    const openComp = e.target.closest('[data-open-companion]');
    if (openComp) {
      openCompanionDialog(openComp.dataset.openCompanion);
      return;
    }

    const vocabMark = e.target.closest('.vocab-mark');
    if (vocabMark && state.vocabMarks === 'on') {
      openVocabPopover(vocabMark);
      return;
    }

    // 双语译文柔化模式下，轻点单句锁定/收起中文译文（避免与文字拖选冲突）
    if (state.lang === 'both' && state.focusZh === 'soft') {
      const passage = e.target.closest('#bookStage .passage');
      if (passage && !window.getSelection()?.toString()) {
        passage.classList.toggle('is-revealed');
      }
    }
  });

  // 语言模式切换（带视口锚点保位）
  document.querySelectorAll('[data-lang]').forEach(btn => {
    btn.addEventListener('click', () => {
      withScrollAnchor(() => {
        state.lang = btn.dataset.lang;
        save('lang', state.lang);
        applyPreferences();
        if (state.pages.length) {
          renderDrawerToc();
          updateHeaderMeta();
        }
      });
    });
  });

  // 纸色主题切换
  document.querySelectorAll('[data-theme-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.theme = btn.dataset.themeOpt;
      save('theme', state.theme);
      applyPreferences();
    });
  });

  // 字体风格切换（带锚点保位）
  document.querySelectorAll('[data-font-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      withScrollAnchor(() => {
        state.font = btn.dataset.fontOpt;
        save('font', state.font);
        applyPreferences();
      });
    });
  });

  // 字号滑块调节（拖动实时生效并锚定视口，松手持久化）
  const fontSlider = document.getElementById('fontSlider');
  fontSlider.addEventListener('input', () => {
    withScrollAnchor(() => {
      state.fontScale = clampRange(Number(fontSlider.value), FONT_SCALE_RANGE);
      applyPreferences();
    });
  });
  fontSlider.addEventListener('change', () => {
    save('fontScale', state.fontScale);
  });

  // 内容宽度滑块调节（拖动实时生效并锚定视口，松手持久化）
  const widthSlider = document.getElementById('widthSlider');
  widthSlider.addEventListener('input', () => {
    withScrollAnchor(() => {
      state.contentWidth = clampRange(Number(widthSlider.value), CONTENT_WIDTH_RANGE);
      applyPreferences();
    });
  });
  widthSlider.addEventListener('change', () => {
    save('contentWidth', state.contentWidth);
  });

  // 行距疏密切换（带锚点保位）
  document.querySelectorAll('[data-leading-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      withScrollAnchor(() => {
        state.leading = btn.dataset.leadingOpt;
        save('leading', state.leading);
        applyPreferences();
      });
    });
  });

  // 双语对照排布切换（上下 / 并排，带锚点保位）
  document.querySelectorAll('[data-layout-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      withScrollAnchor(() => {
        state.layout = btn.dataset.layoutOpt;
        save('layout', state.layout);
        applyPreferences();
      });
    });
  });

  // 双语译文常显 / 柔化精读切换
  document.querySelectorAll('[data-focus-zh-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.focusZh = btn.dataset.focusZhOpt;
      save('focusZh', state.focusZh);
      applyPreferences();
    });
  });

  // 正文生词轻标开关
  document.querySelectorAll('[data-vocab-opt]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.vocabMarks = btn.dataset.vocabOpt;
      save('vocabMarks', state.vocabMarks);
      applyPreferences();
    });
  });

  // 一键恢复默认排版
  document.getElementById('resetPrefsBtn').addEventListener('click', () => {
    withScrollAnchor(() => {
      Object.assign(state, DEFAULT_PREFS);
      state.theme = systemPreferredTheme();
      ['theme', 'font', 'width', 'contentWidth', 'leading', 'layout', 'focusZh', 'vocabMarks', 'scaleIdx', 'fontScale'].forEach(removeSaved);
      applyPreferences();
    });
  });

  // 浏览器前进后退同步
  window.addEventListener('hashchange', () => {
    const hashId = location.hash.replace(/^#/, '');
    if (hashId && hashId !== state.currentId) {
      navigateTo(hashId, { skipHash: true });
    }
  });

  // 窗口缩放时收起定位浮卡并更新进度条
  window.addEventListener('resize', () => {
    closeVocabPopover();
    updateReadingWire();
  }, { passive: true });

  // 滚动进度丝线、记忆阅读位置与顶栏回退隐藏
  let scrollTimer = null;
  let lastScrollY = window.scrollY;
  const lacksScrollState = !window.CSS?.supports?.('container-type', 'scroll-state');

  window.addEventListener('scroll', () => {
    updateReadingWire();
    if (!vocabPopover.hidden) closeVocabPopover();

    if (lacksScrollState) {
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.max(0, Math.min(window.scrollY, maxScroll));
      if (Math.abs(y - lastScrollY) > 6) {
        readerBar.classList.toggle('is-hidden', y > lastScrollY && y > readerBar.offsetHeight * 1.5);
        lastScrollY = y;
      }
    }

    if (state.currentId !== 'cover') {
      clearTimeout(scrollTimer);
      scrollTimer = setTimeout(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max > 0) {
          save('scroll-' + state.currentId, (window.scrollY / max).toFixed(4));
        }
      }, 200);
    }
  }, { passive: true });
}

// 初始化入口
async function init() {
  loadSavedPreferences();
  bindEvents();

  try {
    await loadBookData();
    const hashId = location.hash.replace(/^#/, '');
    if (hashId && state.pages.some(p => p.id === hashId)) {
      navigateTo(hashId, { skipHash: true, restoreScroll: true });
    } else {
      navigateTo('cover', { skipHash: true });
    }
  } catch (err) {
    document.getElementById('bookStage').innerHTML = `<div class="loading-state">
      无法读取书籍数据：${esc(err.message)}<br>
      <small class="loading-hint">请通过本地服务打开（例如运行 <code>./start.sh</code> 或 <code>python3 -m http.server</code>）。</small>
    </div>`;
  }
}

init();
