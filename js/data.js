// 书籍数据加载与格式校验
import { state } from './state.js';

async function fetchJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} (HTTP ${res.status})`);
  return res.json();
}

// 从 URL 参数解析数据目录名
function directoryFromURL() {
  const requested = new URL(location.href).searchParams.get('dataset');
  const directoryName = requested ?? 'fix-life-in-one-day';
  if (!/^[\p{L}\p{N}_ -]+$/u.test(directoryName) || !directoryName.trim()) {
    throw new Error('dataset 参数应为数据目录名，不能包含路径');
  }
  return 'data/' + directoryName;
}

// 读取当前书籍目录下的 JSON 文件
function bookFile(path) {
  if (typeof path !== 'string' || !/^(?:[\w-]+\/)*[\w-]+\.json$/.test(path)) {
    throw new Error('无效的数据文件路径：' + path);
  }
  // 兼容旧数据中从默认 data 目录开始的章节路径
  const relativePath = path.startsWith('data/') ? path.slice(5) : path;
  return fetchJSON((state.directory + '/' + relativePath).split('/').map(encodeURIComponent).join('/'));
}

// 并行拉取并校验整本书籍数据，写入全局 state
export async function loadBookData() {
  state.directory = directoryFromURL();

  const [info, meta, ftIndex] = await Promise.all([
    bookFile('info.json'),
    bookFile('meta.json'),
    bookFile('fulltext/index.json')
  ]);

  if (!info || ['title_zh', 'title_en', 'description_zh', 'description_en'].some(
    key => typeof info[key] !== 'string' || !info[key].trim()
  )) {
    throw new Error('info.json 需要中英文标题和简介');
  }

  if (!meta || (meta.chapters_index !== undefined && !Array.isArray(meta.chapters_index))) {
    throw new Error('meta.json 的 chapters_index 必须是数组');
  }

  state.info = info;
  state.meta = meta;
  document.title = info.title_zh;
  document.querySelector('meta[name="description"]').content = info.description_zh;

  if (!Array.isArray(ftIndex?.files) || !ftIndex.files.length) {
    throw new Error('fulltext/index.json 缺少正文章节');
  }

  const [sections, studies] = await Promise.all([
    Promise.all(ftIndex.files.map(item => bookFile('fulltext/' + item.file))),
    Promise.all((meta.chapters_index || []).map(item => bookFile(item.file)))
  ]);

  const ids = new Set();
  sections.forEach((sec, index) => {
    if (
      !sec ||
      typeof sec.id !== 'string' ||
      !/^[\w-]+$/.test(sec.id) ||
      sec.id === 'cover' ||
      ids.has(sec.id) ||
      sec.id !== ftIndex.files[index].id ||
      typeof sec.title_zh !== 'string' ||
      typeof sec.title_en !== 'string' ||
      !Array.isArray(sec.sentences) ||
      !sec.sentences.length ||
      sec.sentences.some(sentence => !sentence || typeof sentence.en !== 'string' || typeof sentence.zh !== 'string')
    ) {
      throw new Error('正文章节格式或 ID 无效：' + ftIndex.files[index].file);
    }
    ids.add(sec.id);
  });

  const studyIds = new Set();
  studies.forEach((study, index) => {
    if (!study || !ids.has(study.id) || studyIds.has(study.id) || study.id !== meta.chapters_index[index].id) {
      throw new Error('学习笔记 ID 与正文不匹配或重复');
    }
    studyIds.add(study.id);
  });

  state.sectionMap.clear();
  state.studyMap.clear();
  sections.forEach(sec => state.sectionMap.set(sec.id, sec));
  studies.forEach(ch => state.studyMap.set(ch.id, ch));

  state.pages = [
    { id: 'cover', title: '扉页与目录', titleEn: 'Title Page & Contents' },
    ...sections.map(sec => ({ id: sec.id, title: sec.title_zh, titleEn: sec.title_en }))
  ];
}
