// 全局状态、持久化存储与通用辅助函数

export const STORAGE_PREFIX = 'fixlife-book-';
export const DEFAULT_DIRECTORY = 'data/fix-life-in-one-day';

// 字号缩放与内容宽度的滑块边界范围
export const FONT_SCALE_RANGE = { min: 85, max: 200, step: 5, defaultVal: 100 };
export const CONTENT_WIDTH_RANGE = { min: 480, max: 1440, step: 20, defaultVal: 680 };

export const DEFAULT_PREFS = {
  font: 'serif',
  contentWidth: CONTENT_WIDTH_RANGE.defaultVal,
  leading: 'normal',
  layout: 'stack',
  focusZh: 'normal',
  vocabMarks: 'on',
  fontScale: FONT_SCALE_RANGE.defaultVal
};

export const state = {
  meta: null,
  directory: DEFAULT_DIRECTORY,
  info: {},
  pages: [],       // [{ id: 'cover' }, ...sections]
  sectionMap: new Map(),
  studyMap: new Map(),
  currentId: 'cover',
  lang: 'both',
  theme: 'paper',
  font: DEFAULT_PREFS.font,
  contentWidth: DEFAULT_PREFS.contentWidth,
  leading: DEFAULT_PREFS.leading,
  layout: DEFAULT_PREFS.layout,
  focusZh: DEFAULT_PREFS.focusZh,
  vocabMarks: DEFAULT_PREFS.vocabMarks,
  fontScale: DEFAULT_PREFS.fontScale,
  activeTab: 'vocab'
};

// HTML 特殊字符转义，防止注入
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}[c]));

// 生成本地存储键名：章节与滚动位置按书籍目录隔离，外观偏好全局共用
function storageKey(key) {
  const scoped = key === 'lastChapter' || key.startsWith('scroll-');
  return STORAGE_PREFIX + (scoped && state.directory !== DEFAULT_DIRECTORY ? state.directory + ':' : '') + key;
}

export function save(key, val) {
  try {
    localStorage.setItem(storageKey(key), String(val));
  } catch {}
}

export function load(key) {
  try {
    return localStorage.getItem(storageKey(key));
  } catch {
    return null;
  }
}

export function removeSaved(key) {
  try {
    localStorage.removeItem(storageKey(key));
  } catch {}
}

// 朗读英文生词
export function speakWord(word) {
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(word);
    utter.lang = 'en-US';
    utter.rate = 0.88;
    window.speechSynthesis.speak(utter);
  } catch {}
}

// 章节序号格式化
export function shortNumLabel(id, index) {
  if (id === 'intro') return '引言';
  const num = state.sectionMap.get(id)?.num ?? (state.pages[1]?.id === 'intro' ? index : index + 1);
  return String(num).padStart(2, '0');
}

// 判断某章是否有伴读内容（生词表或学习笔记）
export function getCompanionInfo(sectionId) {
  const section = state.sectionMap.get(sectionId);
  const study = state.studyMap.get(sectionId);
  const ftVocab = section?.vocab ?? [];
  const studyVocab = study?.vocab ?? [];
  const hasVocab = ftVocab.length > 0 || studyVocab.length > 0;
  const hasNotes = Boolean(study);
  return {
    hasAny: hasVocab || hasNotes,
    hasVocab,
    hasNotes,
    vocabCount: getChapterVocabMap(sectionId).size
  };
}

// 合并本章原文生词与笔记重点词，去重并补全最完整释义信息
export function getChapterVocabMap(sectionId) {
  const map = new Map();
  const section = state.sectionMap.get(sectionId);
  const study = state.studyMap.get(sectionId);

  const upsert = item => {
    if (!item || typeof item.word !== 'string' || !item.word.trim()) return;
    const key = item.word.trim().toLowerCase();
    const prev = map.get(key) || {};
    map.set(key, {
      word: prev.word || item.word.trim(),
      phonetic: item.phonetic || prev.phonetic || '',
      pos: item.pos || prev.pos || '',
      def_zh: item.def_zh || prev.def_zh || '',
      example_en: item.example_en || prev.example_en || '',
      example_zh: item.example_zh || prev.example_zh || ''
    });
  };

  // 先写入原文生词，再用学习笔记中的重点词补全更丰富的释义和例句
  (section?.vocab || []).forEach(upsert);
  (study?.vocab || []).forEach(upsert);
  return map;
}

// 估算本章字数与不同语言模式下的预计阅读分钟数
export function estimateReadingStats(section) {
  const sentences = section?.sentences || [];
  let enWords = 0;
  let zhChars = 0;

  for (const s of sentences) {
    if (s.en) {
      const words = s.en.trim().match(/[A-Za-z0-9'’-]+/g);
      if (words) enWords += words.length;
    }
    if (s.zh) {
      const chars = s.zh.match(/[\u4e00-\u9fff]/g);
      if (chars) zhChars += chars.length;
    }
  }

  return {
    count: sentences.length,
    enWords,
    zhChars,
    minutes: {
      both: Math.max(1, Math.ceil(enWords / 145)),
      zh: Math.max(1, Math.ceil(zhChars / 320)),
      en: Math.max(1, Math.ceil(enWords / 195))
    }
  };
}
