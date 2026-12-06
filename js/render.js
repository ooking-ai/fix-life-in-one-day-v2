// 页面视图模板渲染：扉页、章节正文、目录抽屉、伴读手册与生词浮卡
import {
  state,
  esc,
  load,
  shortNumLabel,
  getCompanionInfo,
  getChapterVocabMap,
  estimateReadingStats
} from './state.js';

// 将生词表正则元字符安全转义
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 为章节生词表构建精准匹配正则（短语优先，仅匹配完整词边界，支持常见词尾变化）
function buildVocabMatcher(vocabMap) {
  if (!vocabMap || vocabMap.size === 0) return null;

  const keys = Array.from(vocabMap.keys()).sort((a, b) => b.length - a.length);
  const patternToKey = [];

  const parts = keys.map(key => {
    const tokens = key.split(/\s+/).filter(Boolean);
    let pat;
    if (tokens.length > 1) {
      pat = tokens.map(escapeRegExp).join('\\s+');
    } else {
      const base = escapeRegExp(tokens[0]);
      // 长度 >= 4 的单个词温和支持常见复数/时态词形，避免误匹配无关短词
      pat = tokens[0].length >= 4 ? `${base}(?:s|es|ed|d|ing)?` : base;
    }
    patternToKey.push({ regex: new RegExp(`^${pat}$`, 'i'), key });
    return pat;
  });

  const combined = new RegExp(`\\b(?:${parts.join('|')})\\b`, 'gi');
  return { combined, patternToKey };
}

// 在纯英文文本中为命中的本章生词包裹轻量交互按钮（全程转义，杜绝 HTML 注入）
function annotateVocabText(text, matcher) {
  const raw = String(text ?? '');
  if (!matcher) return esc(raw);

  matcher.combined.lastIndex = 0;
  let result = '';
  let lastIdx = 0;
  let match;

  while ((match = matcher.combined.exec(raw)) !== null) {
    const start = match.index;
    const hit = match[0];
    if (start > lastIdx) {
      result += esc(raw.slice(lastIdx, start));
    }
    const found = matcher.patternToKey.find(p => p.regex.test(hit));
    if (found) {
      result += `<button type="button" class="vocab-mark" data-vocab-key="${esc(found.key)}" aria-expanded="false">${esc(hit)}</button>`;
    } else {
      result += esc(hit);
    }
    lastIdx = start + hit.length;
  }

  if (lastIdx < raw.length) {
    result += esc(raw.slice(lastIdx));
  }
  return result;
}

// 格式化章节阅读时长与段落信息
export function formatChapterMetaText(section) {
  const stats = estimateReadingStats(section);
  if (state.lang === 'en') {
    return `~${stats.minutes.en} min read · ${stats.enWords} words`;
  }
  if (state.lang === 'zh') {
    return `约 ${stats.minutes.zh} 分钟阅读 · ${stats.zhChars} 字`;
  }
  return `约 ${stats.minutes.both} 分钟精读 · ${stats.count} 段`;
}

// 渲染书籍扉页
export function renderCoverPage() {
  const lastChapter = load('lastChapter');
  const resumable = lastChapter && lastChapter !== 'cover' && state.sectionMap.has(lastChapter)
    ? state.sectionMap.get(lastChapter)
    : null;
  const firstSection = state.pages[1]?.id || 'intro';

  const primaryTarget = resumable ? resumable.id : firstSection;
  const primaryLabel = resumable
    ? `继续阅读 · ${esc(resumable.title_zh)}`
    : '翻开第一页 · 开始阅读';

  const tocRows = state.pages.slice(1).map((p, idx) => {
    const sec = state.sectionMap.get(p.id);
    const isLastRead = resumable && resumable.id === p.id;
    return `<li>
      <button class="toc-book-item" type="button" data-goto="${esc(p.id)}">
        <span class="toc-item-num">${esc(shortNumLabel(p.id, idx))}</span>
        <span class="toc-item-titles">
          <span class="zh">${esc(sec.title_zh)}</span>
          <span class="en" lang="en">${esc(sec.title_en)}</span>
        </span>
        ${isLastRead ? '<span class="toc-item-current">上次读到</span>' : ''}
      </button>
    </li>`;
  }).join('');

  const sourceUrl = state.meta?.source?.url || '';
  const sourceDate = state.meta?.source?.date || '';

  return `<div class="title-page">
    <header class="tp-header">
      <div class="tp-author">${esc([state.meta?.source?.author, sourceDate].filter(Boolean).join(' · '))}</div>
      <h1 class="tp-title">
        <span class="zh">${esc(state.info.title_zh)}</span>
        <span class="en" lang="en">${esc(state.info.title_en)}</span>
      </h1>
      <div class="tp-ornament" aria-hidden="true">❖</div>
      <p class="tp-epigraph">
        <span class="zh">${esc(state.info.description_zh)}</span>
        <span class="en" lang="en">${esc(state.info.description_en)}</span>
      </p>
      <div class="tp-actions">
        <button class="book-cta" type="button" data-goto="${esc(primaryTarget)}" ${resumable ? 'data-restore="1"' : ''}>${primaryLabel} →</button>
        ${resumable ? `<button class="tp-sub-action" type="button" data-goto="${esc(firstSection)}">从头读起</button>` : ''}
      </div>
    </header>

    <section class="tp-contents" aria-label="目录">
      <h2 class="tp-contents-heading">目录 · Contents</h2>
      <ol class="toc-book-list">${tocRows}</ol>
    </section>

    <footer class="tp-colophon">
      ${esc(state.meta?.source?.author || '')}
      ${/^https?:\/\//i.test(sourceUrl) ? ` · <a href="${esc(sourceUrl)}" target="_blank" rel="noopener">查看原文</a><br>` : ''}
      本译文，仅供静心阅读与学习。
    </footer>
  </div>`;
}

// 渲染单章阅读页
export function renderChapterPage(sectionId) {
  const section = state.sectionMap.get(sectionId);
  if (!section) return renderCoverPage();

  const pageIdx = state.pages.findIndex(p => p.id === sectionId);
  const prevPage = pageIdx > 0 ? state.pages[pageIdx - 1] : null;
  const nextPage = pageIdx < state.pages.length - 1 ? state.pages[pageIdx + 1] : null;

  const companion = getCompanionInfo(sectionId);
  const vocabMap = getChapterVocabMap(sectionId);
  const vocabMatcher = buildVocabMatcher(vocabMap);

  const passagesHtml = (section.sentences || []).map((s, idx) => `<div class="passage" data-passage-idx="${idx}">
    <p class="en" lang="en">${annotateVocabText(s.en, vocabMatcher)}</p>
    <p class="zh">${esc(s.zh)}</p>
    ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
  </div>`).join('');

  const companionLabel = companion.hasNotes && companion.hasVocab
    ? `本章生词 (${companion.vocabCount}) 与笔记`
    : (companion.hasVocab ? `本章生词表 (${companion.vocabCount})` : '本章学习笔记');

  const prevCard = prevPage
    ? `<button class="pager-card prev" type="button" data-goto="${esc(prevPage.id)}">
        <span class="pager-dir"><span class="zh">← ${prevPage.id === 'cover' ? '返回扉页' : '上一章'}</span><span class="en nav-en-only" lang="en">← ${prevPage.id === 'cover' ? 'Title Page' : 'Previous'}</span></span>
        <span class="pager-name"><span class="zh">${esc(prevPage.title)}</span><span class="en nav-en-only" lang="en">${esc(prevPage.titleEn)}</span></span>
      </button>`
    : '<div></div>';

  const nextCard = nextPage
    ? `<button class="pager-card next" type="button" data-goto="${esc(nextPage.id)}">
        <span class="pager-dir"><span class="zh">下一章 →</span><span class="en nav-en-only" lang="en">Next →</span></span>
        <span class="pager-name"><span class="zh">${esc(nextPage.title)}</span><span class="en nav-en-only" lang="en">${esc(nextPage.titleEn)}</span></span>
      </button>`
    : `<button class="pager-card next" type="button" data-goto="cover">
        <span class="pager-dir"><span class="zh">全书完 · 返回扉页 ↺</span><span class="en nav-en-only" lang="en">End of Book · Title Page ↺</span></span>
        <span class="pager-name"><span class="zh">${esc(state.info.title_zh)}</span><span class="en nav-en-only" lang="en">${esc(state.info.title_en)}</span></span>
      </button>`;

  return `<article class="chapter-page">
    <header class="chapter-header">
      <div class="chapter-eyebrow">${esc(section.label || '')}</div>
      <h1 class="chapter-title">
        <span class="zh">${esc(section.title_zh)}</span>
        <span class="en" lang="en">${esc(section.title_en)}</span>
      </h1>
      <div class="chapter-meta-bar">
        <span class="chapter-reading-meta" id="chapterReadingMeta">${esc(formatChapterMetaText(section))}</span>
        ${companion.hasAny ? `<button class="marginalia-btn" type="button" data-open-companion="${esc(sectionId)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          <span>${companionLabel}</span>
        </button>` : ''}
      </div>
    </header>

    <div class="book-body">${passagesHtml}</div>

    <div class="chapter-end-mark" aria-hidden="true">— ✦ —</div>

    ${companion.hasAny ? `<div class="chapter-end-companion">
      <button class="marginalia-btn" type="button" data-open-companion="${esc(sectionId)}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        <span>查阅${companionLabel}</span>
      </button>
    </div>` : ''}

    <nav class="book-pager" aria-label="章节翻页">
      ${prevCard}
      ${nextCard}
    </nav>
  </article>`;
}

// 渲染正文生词原位直查浮卡 HTML
export function renderVocabPopoverHTML(item) {
  return `<div class="vocab-popover-head">
    <div class="vocab-popover-title">
      <span class="vocab-word" lang="en">${esc(item.word)}</span>
      ${item.phonetic || item.pos ? `<span class="vocab-meta">${esc(item.phonetic)}${item.phonetic && item.pos ? ' · ' : ''}${esc(item.pos)}</span>` : ''}
    </div>
    <div class="vocab-popover-actions">
      <button class="speak-btn" type="button" data-speak="${esc(item.word)}">发音</button>
      <button class="close-btn vocab-popover-close" type="button" data-close-popover aria-label="关闭释义">×</button>
    </div>
  </div>
  <div class="vocab-popover-def">${esc(item.def_zh)}</div>
  ${item.example_en ? `<div class="vocab-popover-ex">
    <div class="en-ex" lang="en">${esc(item.example_en)}</div>
    ${item.example_zh ? `<div>${esc(item.example_zh)}</div>` : ''}
  </div>` : ''}`;
}

// 渲染目录抽屉内容
export function renderDrawerToc() {
  const html = state.pages.map((p, idx) => {
    const isCurrent = p.id === state.currentId;
    const numText = p.id === 'cover' ? '❖' : shortNumLabel(p.id, idx - 1);
    return `<button class="drawer-link" type="button" data-goto="${esc(p.id)}" ${isCurrent ? 'aria-current="page"' : ''}>
      <span class="drawer-num">${esc(numText)}</span>
      <span><span class="zh">${esc(p.title)}</span><span class="en nav-en-only" lang="en">${esc(p.titleEn)}</span></span>
    </button>`;
  }).join('');
  document.getElementById('tocDrawerList').innerHTML = html;
}

// 渲染学习笔记中的概念图解
function renderDiagramHTML(study) {
  if (!study?.diagram) return '';
  const d = study.diagram;
  let inner = '';

  if (d.type === 'words-actions') {
    inner = `<div class="study-steps">
      <div class="study-step"><strong>WORDS 说的话</strong> — “我想改变”</div>
      <div class="study-step study-step-divider">≠ 不等于</div>
      <div class="study-step"><strong>ACTIONS 做的事</strong> — 刷手机 / 拖延 / 留在原地</div>
      <div class="study-step"><strong>REAL GOAL 真正的目标</strong> — 看行动才能看到</div>
    </div>`;
  } else if (d.type === 'identity-loop') {
    const steps = ['① GOAL 目标', '② 注意你想看的东西', '③ ACT 行动', '④ 得到反馈', '⑤ HABIT 习惯', '⑥ “我就是这种人”', '⑦ DEFEND 维护身份（在此处打断循环）'];
    inner = `<div class="study-steps">${steps.map(s => `<div class="study-step">${esc(s)}</div>`).join('')}</div>`;
  } else if (d.type === 'levels' && Array.isArray(study.levels)) {
    inner = `<div class="study-steps">${study.levels.map((l, i) => `<div class="study-step">
      <strong>${9 - i} · ${esc(l.en)}</strong> — ${esc(l.zh)}
      ${l.example ? `<div class="study-step-sub">${esc(l.example)}</div>` : ''}
    </div>`).join('')}</div>`;
  } else if (d.type === 'cybernetics') {
    const steps = ['GOAL 目标', 'ACT 行动', 'SENSE 感知当下位置', 'COMPARE 与目标对比', '↻ 修正并继续行动'];
    inner = `<div class="study-steps">${steps.map(s => `<div class="study-step">${esc(s)}</div>`).join('')}</div>`;
  } else if (d.type === 'game' && Array.isArray(study.game_parts)) {
    inner = `<div class="study-steps">${study.game_parts.map(g => `<div class="study-step">
      <strong>${esc(g.label_zh)} · ${esc(g.label_en)}</strong>
      <div class="study-step-en" lang="en">${esc(g.en)}</div>
      <div class="study-step-zh">${esc(g.zh)}</div>
    </div>`).join('')}</div>`;
  }

  if (!inner) return '';
  return `<div class="study-box">${inner}${d.caption_zh ? `<div class="study-caption">${esc(d.caption_zh)}</div>` : ''}</div>`;
}

// 渲染伴读对话框内容（生词表 & 学习笔记）
export function renderCompanionBody() {
  const section = state.sectionMap.get(state.currentId);
  const study = state.studyMap.get(state.currentId);
  const bodyEl = document.getElementById('companionBody');

  if (state.activeTab === 'vocab') {
    const vocabMap = getChapterVocabMap(state.currentId);
    const studyKeys = new Set((study?.vocab ?? []).map(v => v.word?.trim().toLowerCase()).filter(Boolean));
    const studyVocab = Array.from(studyKeys).map(k => vocabMap.get(k)).filter(Boolean);
    const ftVocab = (section?.vocab ?? [])
      .map(v => v.word?.trim().toLowerCase())
      .filter((k, idx, arr) => k && !studyKeys.has(k) && arr.indexOf(k) === idx)
      .map(k => vocabMap.get(k))
      .filter(Boolean);
    let html = '';

    if (studyVocab.length > 0) {
      html += `<div class="vocab-group-title">核心重点词</div><div class="vocab-entries">`;
      html += studyVocab.map(v => `<div class="vocab-entry">
        <div class="vocab-head">
          <div>
            <span class="vocab-word" lang="en">${esc(v.word)}</span>
            <span class="vocab-meta">${esc(v.phonetic || '')}${v.pos ? ' · ' + esc(v.pos) : ''}</span>
          </div>
          <button class="speak-btn" type="button" data-speak="${esc(v.word)}">发音</button>
        </div>
        <div class="vocab-def">${esc(v.def_zh)}</div>
        ${v.example_en ? `<div class="vocab-ex"><div class="en-ex" lang="en">${esc(v.example_en)}</div>${v.example_zh ? `<div>${esc(v.example_zh)}</div>` : ''}</div>` : ''}
      </div>`).join('');
      html += `</div>`;
    }

    if (ftVocab.length > 0) {
      html += `<div class="vocab-group-title">原文生词注疏</div><div class="vocab-entries">`;
      html += ftVocab.map(v => `<div class="vocab-entry">
        <div class="vocab-head">
          <div>
            <span class="vocab-word" lang="en">${esc(v.word)}</span>
            <span class="vocab-meta">${esc(v.phonetic || '')}${v.pos ? ' · ' + esc(v.pos) : ''}</span>
          </div>
          <button class="speak-btn" type="button" data-speak="${esc(v.word)}">发音</button>
        </div>
        <div class="vocab-def">${esc(v.def_zh)}</div>
        ${v.example_en ? `<div class="vocab-ex"><div class="en-ex" lang="en">${esc(v.example_en)}</div>${v.example_zh ? `<div>${esc(v.example_zh)}</div>` : ''}</div>` : ''}
      </div>`).join('');
      html += `</div>`;
    }

    bodyEl.innerHTML = html || '<p class="companion-empty">本章暂无生词记录。</p>';
    bodyEl.scrollTop = 0;
    return;
  }

  // 学习笔记页签
  if (!study) {
    bodyEl.innerHTML = '<p class="companion-empty">本章暂无学习笔记。</p>';
    return;
  }

  let h = `<div class="note-core">
    <div class="note-core-label">核心主旨</div>
    <p class="en-line" lang="en">${esc(study.core_en)}</p>
    <p class="zh-line">${esc(study.core_zh)}</p>
  </div>`;

  (study.paragraphs || []).forEach(p => {
    h += `<div class="study-para">
      <p class="en-line" lang="en">${esc(p.en)}</p>
      <p class="zh-line">${esc(p.zh)}</p>
    </div>`;
  });

  h += renderDiagramHTML(study);

  if (study.morning) {
    h += `<div class="study-box">
      <h4>上午 · 心理挖掘（15–30 分钟）</h4>
      <p class="study-box-lead">先看清痛苦，再建立愿景——没有痛感打底，愿景会停留在表面。</p>
      <strong>1. ${esc(study.morning.anti_vision?.title || '')}</strong>
      <ul class="study-list">${(study.morning.anti_vision?.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul>
      <strong>2. ${esc(study.morning.vision?.title || '')}</strong>
      <ul class="study-list">${(study.morning.vision?.items || []).map(i => `<li>${esc(i)}</li>`).join('')}</ul>
    </div>`;

    if (Array.isArray(study.alarms)) {
      h += `<div class="study-box">
        <h4>白天 · 打断自动驾驶</h4>
        <p class="study-box-lead study-box-lead--tight">白天设定闹钟，铃响时停下来叩问自己：</p>
        <div class="alarm-cards">${study.alarms.map(a => `<div class="alarm-item">
          <div class="alarm-time">${esc(a.time)}</div>
          <div class="alarm-en" lang="en">${esc(a.en)}</div>
          <div class="alarm-zh">${esc(a.zh)}</div>
        </div>`).join('')}</div>
      </div>`;
    }

    if (study.evening) {
      h += `<div class="study-box">
        <h4>晚上 · 综合洞察，定下目标</h4>
        <p class="study-box-lead">${esc(study.evening.zh)}</p>
        <ul class="study-list">${(study.evening.steps || []).map(s => `<li><strong>${esc(s.label)}：</strong>${esc(s.zh)} <span class="study-inline-en" lang="en">(${esc(s.en)})</span></li>`).join('')}</ul>
      </div>`;
    }
  }

  if (study.tip_en) {
    h += `<div class="study-box">
      <h4>英语表达点拨</h4>
      <div class="study-tip-en" lang="en">${esc(study.tip_en)}</div>
      <div class="study-tip-zh">${esc(study.tip_zh)}</div>
    </div>`;
  }

  bodyEl.innerHTML = h;
  bodyEl.scrollTop = 0;
}
