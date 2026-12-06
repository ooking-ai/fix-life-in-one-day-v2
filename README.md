# 双语阅读与学习笔记

通过手动修改 URL 的 dataset 参数切换书籍。扉页标题、简介、作者和原文链接来自所选数据，正文提供中英切换，伴读面板展示词汇及学习笔记。

## 本地运行

在项目目录运行 `./start.sh`，打开 http://127.0.0.1:8080/。需要 Node.js，可通过 `PORT=9000 ./start.sh` 修改端口。也可用 `python3 -m http.server 8000`。页面需要 HTTP 服务加载 JSON。

## 新增一套数据

1. 创建 `data/my-book/`，准备下文列出的必需文件。
2. 打开 `/?dataset=my-book` 加载该数据目录。

不传 dataset 参数时加载 `data/fix-life-in-one-day/`。手动修改参数并访问新地址后加载对应数据，省略 URL 中的章节锚点即可回到扉页。阅读章节和滚动位置按数据目录独立保存，语言与排版偏好共用。

例如访问 `http://127.0.0.1:8080/?dataset=my-book`。中文及空格目录可使用 `?dataset=数据目录%201`，对应 `data/数据目录 1/`。参数值只填写数据目录名，程序自动在 data 下查找。新增数据直接放入对应子目录即可。

每套数据使用 data 的一个直接子目录，目录名支持中文、英文字母、数字、空格、下划线和连字符。文件使用 UTF-8 JSON，扩展名为 .json。本地服务及 GitHub Pages 均支持此方式。

```text
data/
  fix-life-in-one-day/      现有数据集
    info.json               书籍简介
    meta.json               来源及学习笔记索引
    fulltext/
      index.json            正文顺序
      intro.json            引言
      ch01.json … ch07.json 正文
    chapters/
      ch01.json … ch07.json 学习笔记
    vocab.json              历史闪卡数据
    quiz.json               历史小测数据
  my-book/                  新增数据集
    info.json               必需
    meta.json               必需
    fulltext/
      index.json            必需
      ch01.json             至少一章
    chapters/
      ch01.json             可选
```

## info.json 简介

四个字段均为非空字符串，分别用于扉页中英文标题和简介。中文标题与简介也用于浏览器标题及页面描述。

```json
{
  "title_zh": "新书名称",
  "title_en": "A New Book",
  "description_zh": "这本书的主题、内容与阅读简介。",
  "description_en": "An introduction to the book and its themes."
}
```

## meta.json 来源与学习笔记索引

```json
{
  "source": {
    "author": "作者名称",
    "date": "2026-12-05",
    "url": "https://example.com/article"
  },
  "chapters_index": [
    { "id": "ch01", "file": "chapters/ch01.json" }
  ]
}
```

source 可省略。author、date 展示在扉页，url 仅支持 HTTP/HTTPS 链接。没有笔记时使用 `"chapters_index": []`，最小文件可为 `{}`。file 相对于所选数据目录，兼容历史 `data/chapters/ch01.json` 写法。新数据统一使用 `chapters/ch01.json`。

现有 meta 还含 book、how_to 等历史字段，当前页面的书籍标题与简介读取 info.json。

## fulltext/index.json 正文索引

```json
{
  "files": [
    { "id": "ch01", "file": "ch01.json", "num": 1, "title_zh": "第一章" }
  ]
}
```

files 为非空数组，排列顺序决定阅读和目录顺序。id 与对应正文文件的 id 一致，file 相对于 fulltext 目录。num、title_zh 以及历史 source、note 为附加信息，页面标题和编号以正文文件为准。

## fulltext/ch01.json 正文章节

```json
{
  "id": "ch01",
  "num": 1,
  "label": "Chapter 01",
  "title_en": "A New Beginning",
  "title_zh": "新的开始",
  "sentences": [
    {
      "en": "Every day is a new beginning.",
      "zh": "每一天都是新的开始。",
      "note": "可选的句子注释"
    }
  ],
  "vocab": [
    {
      "word": "beginning",
      "phonetic": "/bɪˈɡɪnɪŋ/",
      "def_zh": "开始"
    }
  ]
}
```

id、中英文标题及非空 sentences 必需。每句 en、zh 为字符串，note 可省略。id 在一本书内唯一，使用英文字母、数字、下划线或连字符，cover 为保留值。可用 intro 表示引言，目录将其显示为“引言”。

num 建议为整数。label 为可选章节眉题。vocab 可省略或为空数组，当前原文词汇面板显示 word、phonetic、def_zh。现有原文词汇中的 pos、example_en 等附加字段目前未在此面板展示。

## chapters/ch01.json 学习笔记

仅在 meta.chapters_index 登记后加载。id 与正文章节及索引一致，一章至多一份笔记。

```json
{
  "id": "ch01",
  "core_en": "Start with a small step.",
  "core_zh": "从一小步开始。",
  "paragraphs": [
    { "en": "Make time to read.", "zh": "留出阅读的时间。" }
  ],
  "vocab": [
    {
      "word": "step",
      "phonetic": "/step/",
      "pos": "n.",
      "def_zh": "步骤",
      "example_en": "Take the first step.",
      "example_zh": "迈出第一步。"
    }
  ],
  "tip_en": "Take a step.",
  "tip_zh": "迈出一步。"
}
```

core_en、core_zh 用于核心主旨，建议填写。paragraphs 和 vocab 可省略或为空数组。tip_en 有值时展示表达点拨及 tip_zh。历史 label、num、title_en、title_zh 可保留，正文目录使用 fulltext 中的对应字段。

现有笔记还有以下可选结构，适合沿用原文的练习形式。

| 字段 | 结构与显示方式 |
| --- | --- |
| diagram | 对象，含 type 及可选 caption_zh |
| levels | 数组，元素含 en、zh、可选 example，供 diagram.type 为 levels 时使用，现有模板按九层倒序编号 |
| game_parts | 数组，元素含 label_zh、label_en、en、zh，供 diagram.type 为 game 时使用 |
| morning | 对象，anti_vision 和 vision 各含 title 字符串、items 字符串数组 |
| alarms | 数组，元素含 time、en、zh，在有 morning 时展示 |
| evening | 对象，含 zh 及 steps 数组，steps 元素含 label、en、zh，在有 morning 时展示 |

diagram.type 还支持 words-actions、identity-loop、cybernetics，这三种图的步骤文案写在页面模板中，内容与当前书籍主题有关。新增其他主题时可省略 diagram。morning、alarms、evening 的栏目标题及部分引导语也沿用当前行动练习模板。

## 当前数据分析

现有数据包含引言和七章正文、七份学习笔记。正文和笔记通过 id 关联，正文词汇和笔记词汇分别显示在伴读面板中。页面启动时会并行加载所选书籍的全部正文和索引中的学习笔记，大型数据集需考虑首次加载量。

vocab.json 保存 flashcards 数组，每项为 en、zh 字符串，另有 note。quiz.json 保存 questions 数组，每项含 q、options 字符串数组及从 0 开始的正确选项下标 answer。目前页面未读取这两个文件，添加新书时可省略。

新增一章需要添加 fulltext 下的正文文件并登记 fulltext/index.json。需要学习笔记时，再添加 chapters 文件并登记 meta.chapters_index。只添加学习笔记不会增加正文章节。

正文和简介均按纯文本展示。索引文件路径必须在数据目录内，支持子目录，禁止绝对路径及 ..。缺失文件、JSON 语法错误或核心结构无效会在阅读区显示加载错误，可修改 URL 中的 dataset 参数加载其他书籍。

## 当前书籍来源

当前数据源于 Dan Koe 的《How to fix your entire life in 1 day》，原文地址为 https://x.com/thedankoe/status/2010751592346030461 。

仓库原有说明记录全文及翻译经作者许可转载并要求注明出处。新增书籍请在 meta.source 填写对应来源，并确认内容的使用权限。
