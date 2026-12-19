# RayMaxPlayer 源配置规则文档

> 适用范围：RayMaxPlayer b@@CODE@@（versionCode @@CODE@@ / versionName @@NAME@@）
> 未实现的写法在文末「已知限制」中明确列出，避免照抄后不生效。

---

## 目录

1. [源是什么](#1-源是什么)
2. [配置文件格式](#2-配置文件格式)
3. [字段速查表](#3-字段速查表)
4. [地址与占位符](#4-地址与占位符)
5. [通用字段详解](#5-通用字段详解)
6. [引擎一：apple-cms（苹果CMS 采集接口）](#6-引擎一apple-cms苹果cms-采集接口)
7. [引擎二：json-flex（自定义 JSON + 字段映射）](#7-引擎二json-flex自定义-json--字段映射)
8. [引擎三：html-rule（网页源，CSS 规则）](#8-引擎三html-rule网页源css-规则)
9. [引擎四：json-rule（接口源，JsonPath 规则）](#9-引擎四json-rule接口源jsonpath-规则)
10. [取值规则总纲](#10-取值规则总纲)
11. [扩展语法详解](#11-扩展语法详解)
12. [内置后缀指令（13 个）](#12-内置后缀指令13-个)
13. [内置 JS 能力与限制](#13-内置-js-能力与限制)
14. [完整示例（可直接照抄）](#14-完整示例可直接照抄)
15. [排错速查](#15-排错速查)
16. [已知限制](#16-已知限制)
17. [二级解析（播放页再解析）](#17-二级解析播放页再解析)

---

## 1. 源是什么

一个「源」= 一份能回答三个问题的配置：**去哪儿搜、去哪儿列分类、去哪儿看详情**。

App 里源分两类：

| 类别 | 说明 | 能否删改 |
| --- | --- | --- |
| **内置源** | 打包在 App 里的固定源（如电影先生 silidm、短剧聚合 drama-agg） | 不可删改，**可停用** |
| **自定义源** | 你自己填的源，存在本机浏览器存储（localStorage） | 可增删改、可导入导出 |

自定义源支持 **4 类引擎**，区别只在「怎么把网页/接口里的数据取出来」：

| engine | 界面名称 | 适用对象 | 要不要写规则 |
| --- | --- | --- | --- |
| `apple-cms` | 苹果CMS v10（标准采集接口） | 苹果CMS / 海洋CMS 系 `api.php/provide/vod` 接口 | **不用**，填地址即可 |
| `json-flex` | 自定义 JSON（字段映射） | 任意 JSON 接口，字段名不标准 | 写「字段映射」表（`key=路径`） |
| `html-rule` | 网页源（CSS 选择器规则） | 普通影视站网页 | 写 CSS 选择器 |
| `json-rule` | 接口源（JsonPath 规则） | 任意 JSON 接口 | 写 JsonPath |

> `apple-cms` 与 `json-flex` 走服务端「通用源引擎」；`html-rule` 与 `json-rule` 走「规则驱动引擎」，两者都最终输出与内置源**完全同构**的 JSON，前端解析零差异。

---

## 2. 配置文件格式

### 2.1 三种数据形态

同一份配置有三种「长相」，内容等价：

**① 本机存储 / 导出文件（长字段名，推荐手写这个）**

导出文件就是一个 JSON **数组**，每个元素一个源：

```json
[
  {
    "id": "mysrc-1",
    "name": "我的接口源",
    "kind": "movie",
    "engine": "json-rule",
    "searchUrl": "https://api.example.com/vod/?wd={keyword}&pg={page}",
    "listUrl": "https://api.example.com/vod/?t={category}&pg={page}",
    "detailUrl": "https://api.example.com/vod/?ids={id}",
    "headers": "Referer: https://www.example.com/",
    "baseUrl": "https://www.example.com",
    "coverMode": "rel",
    "cvSearch": "",
    "cvCat": "",
    "cvDetail": "",
    "cs": "utf-8",
    "map": "",
    "rs": { "list": "$.list[*]", "name": "$.vod_name" },
    "rc": { "list": "$.list[*]", "name": "$.vod_name" },
    "rd": { "name": "$.vod_name", "playUrl": "$.vod_play_url" },
    "enabled": true
  }
]
```

**② 导入时兼容的外壳（第三方分享格式）**

三种都能被识别：

```text
[ {...}, {...} ]                  // 纯数组
{ "sources": [ {...} ] }          // sources 外壳
{ "list":    [ {...} ] }          // list 外壳
{ ... }                           // 单个对象，自动包成数组
```

**③ 请求时传给后端的紧凑格式（base64(JSON)，内部用，无需手写）**

```text
{ "n":"名称", "s":"搜索地址", "l":"分类地址", "d":"详情地址", "h":"请求头",
  "b":"基础地址", "cv":"rel|cvs...", "e":"apple-cms|json-flex", "m":"映射表",
  "t":"html_web|json", "cs":"utf-8", "rs":{...}, "rc":{...}, "rd":{...} }
```

> 该格式随请求携带，**不做服务端持久化**；`src` 参数支持未 base64 的裸 JSON（调试方便）。

### 2.2 字段兼容规则（导入时）

导入会同时认长名与短名，二选一即可：

| 长名（本机/导出） | 短名（紧凑/分享） | 备注 |
| --- | --- | --- |
| `name` | `n` | 必填 |
| `searchUrl` | `s` | 与 `listUrl` 至少填一个 |
| `listUrl` | `l` | 分类列表地址 |
| `detailUrl` | `d` | 可留空（apple-cms 会自动推断） |
| `headers` | `h` | 多行 `Key: Value` |
| `baseUrl` | `b` | 相对地址拼接基准 |
| `engine` | `e`（规则源用 `t`） | 缺省 `apple-cms` |
| `map` | `m` | json-flex 的映射表 |
| — | `t` | `html_web` / `json`（规则源类型） |

### 2.3 校验规则（不满足会被丢弃）

| 检查 | 结果 |
| --- | --- |
| 无 `name` | json-flex/apple-cms：自动命名为「自定义源」；导入时直接跳过 |
| `searchUrl` 与 `listUrl` 都为空 | **丢弃**（解析失败） |
| `engine` 不认识 | 归一化为 `apple-cms` |
| json-flex 且 `map` 里没有 `=` | 提示「字段映射格式不对」 |

---

## 3. 字段速查表

### 3.1 源级字段

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `id` | string | 否 | 源唯一标识；不填则界面上自动生成 |
| `name` | string | **是** | 显示名（列表卡片、详情页顶部标签都显示它） |
| `kind` | string | 否 | 固定 `movie`（影视）；短剧类为内置源 |
| `engine` | string | 否 | 见 [1. 源是什么](#1-源是什么)，缺省 `apple-cms` |
| `enabled` | bool | 否 | `false`=停用；缺省启用 |
| `searchUrl` | string | 视引擎 | 搜索地址，含占位符 |
| `listUrl` | string | 视引擎 | 分类列表地址 |
| `detailUrl` | string | 否 | 详情地址；空则按规则推断 |
| `headers` | string | 否 | 多行 `Key: Value`，见 [5.3](#53-headers-请求头) |
| `baseUrl` | string | 否 | 站点根地址，相对封面/剧集据此拼绝对地址 |
| `coverMode` | `rel`/`abs` | 否 | 全局封面地址类型，缺省 `rel` |
| `cvSearch` | `""`/`rel`/`abs` | 否 | 搜索列表封面类型；空=跟随 `coverMode` |
| `cvCat` | 同上 | 否 | 分类列表封面类型 |
| `cvDetail` | 同上 | 否 | 详情页封面类型 |
| `cs` | string | 否 | 网页编码，缺省 `utf-8`（规则源用） |
| `map` | string | 否 | json-flex 映射表（多行 `key=路径`） |
| `rs` | object | 规则源必填 | 搜索列表规则 |
| `rc` | object | 规则源可选 | 分类列表规则（空则复用 `rs`） |
| `rd` | object | 规则源必填 | 详情规则 |
| `cats` | object | 否 | 分类缓存 |

### 3.2 规则对象字段（`rs` / `rc`）

| 键 | 含义 | HTML 源写法 | JSON 源写法 |
| --- | --- | --- | --- |
| `list` | **列表项容器**（必填） | `.module-list .module-item` | `$.list[*]` |
| `name` | 标题 | `.module-poster-item-title` | `$.vod_name` |
| `link` | 详情链接 / 详情 ID | `a.module-poster-item`（默认取 `@href`） | `$.vod_id` |
| `cover` | 封面图 | `img`（默认取 `@src`） | `$.vod_pic` |
| `desc` | 备注 / 副标题 | `.module-item-note` | `$.vod_remarks` |
| `next` | 「下一页」按钮（用于判断还有没有下一页） | `.page a:last-child` | 留空（用分页字段） |

### 3.3 规则对象字段（`rd`）

| 键 | 含义 |
| --- | --- |
| `name` / `cover` / `desc` | 详情页名称 / 封面 / 简介 |
| `typeName` / `year` / `area` | 类型 / 年份 / 地区 |
| `director` / `actors` | 导演 / 演员 |
| `episodeList` | **剧集列表容器**（每项一集） |
| `episodeName` / `episodeUrl` | 单个剧集的名称 / 播放地址（相对容器项取值） |
| `playUrl` | 播放地址字符串（苹果CMS `播放源$名$地址#集$地址` 形态） |
| `lineList` / `lineName` / `lineEpisodes` | 多线路：线路容器 / 线路名 / 该线路下的剧集容器 |
| `playExtract` / `playPage` | 播放地址需要再进一层页面时才用：提取规则 / 播放页地址规则 |

> 优先级：给了 `lineList` 走多线路；否则 `episodeList` 走单线路剧集；否则 `playUrl` 解析字符串。

**元信息怎么写**（类型 / 年份 / 地区 / 导演 / 演员）

这五项都支持「标签：值」的写法，页面里长这样时：

```html
<p class="zy">主演：张三 李四 王五</p>
<p><i>类型：国产剧</i> <i>年份：2024</i> <i>地区：中国</i> <i>导演：某某</i></p>
```

对应规则：

```jsonc
"rd": {
  "typeName": "i:containsOwn(类型)@text",
  "year":     "i:containsOwn(年份)@text",
  "area":     "i:containsOwn(地区)@text",
  "director": "i:containsOwn(导演)@text",
  "actors":   "p.zy@text"
}
```

> ① 用 `:containsOwn` 而不是 `:contains`：后者会匹配到外层容器，把多个字段拼成一串（原因见 8.2 节）。
> ② 取到的「类型：」「年份：」这类前缀，引擎会自动剥掉，写规则时不用手动去掉。
> ③ 标签在同一节点内用空格分隔时，引擎也会按已知标签自动截断，只保留第一个字段的值。
> ④ 这五项**留空时有兜底**（常见 class 选择器 + 标签文本识别），但兜底只覆盖 `li`/`p`/`dd`/`span`
> 里带标签的情况。标签在 `<i>` 等其它标签内时必须显式写规则，否则取不到。

---

## 4. 地址与占位符

### 4.1 单花括号占位符（表单里写这个）

| 占位符 | 替换为 | 示例 |
| --- | --- | --- |
| `{keyword}` | 搜索关键词（URL 编码） | `search?wd={keyword}` |
| `{page}` | 页码，从 1 开始 | `search?wd={keyword}&pg={page}` |
| `{category}` | 分类 ID | `list?t={category}&pg={page}` |
| `{id}` | 视频 ID | `detail?ids={id}` |

别名：`{wd}` 等价 `{keyword}`。

**apple-cms / json-flex 的自动分页兜底**：地址里没写 `{page}` 时，`pg>1` 会自动追加 `&pg=N`（苹果CMS 普遍支持）。

**详情地址可留空**，由搜索地址推断：`wd={keyword}` → `ids={id}`，并自动去掉分页参数。

### 4.2 双花括号 + 算术（规则源专属）

规则源（`html-rule` / `json-rule`）的地址模板会先做一次归一化，除单花括号外还支持：

| 写法 | 说明 |
| --- | --- |
| `{{keyword}}` `{{page}}` `{{id}}` `{{category}}` | 直接取值 |
| `{{page-1}}` `{{page+1}}` `{{page*20}}` `{{page/10}}` | 简易整数四则（分页偏移常用） |

> 认不出的变量名或表达式会被替换成**空串**，不会把 `{{xxx}}` 原样带到请求里。
> 需要「每页 20 条、页码从 0 开始」这类站，就写 `{{page-1}}`。

---

## 5. 通用字段详解

### 5.1 `baseUrl` 基础地址

只影响「相对地址」的拼接。典型场景：苹果CMS 接口返回 `vod_pic` 为 `/upload/vod/2024/x.jpg`。

- **不填**：以接口地址为基准，会拼出 `https://x.com/api.php/provide/vod/upload/vod/2024/x.jpg` —— **坏地址**。
- **填 `https://x.com`**：正确拼成 `https://x.com/upload/vod/2024/x.jpg`。

前端还有一道兜底：`baseUrl` 为空时，取该源搜索/分类/详情地址的域名作为基准。

### 5.2 封面地址类型（`coverMode` / `cvSearch` / `cvCat` / `cvDetail`）

| 值 | 含义 |
| --- | --- |
| `rel` | 相对路径：按 `baseUrl` 拼接（缺省） |
| `abs` | 完整地址：接口已给 `https://...`，**原样使用、不做任何拼接** |

三处（搜索列表 / 分类列表 / 详情）可**各自独立**设置；留空 = 跟随全局 `coverMode`。

> 判断方法：浏览器打开接口地址，看 `vod_pic` 是 `http` 开头还是 `/` 开头。`http` 开头选 `abs`，否则 `rel`。
> 选错的表现：`abs` 选了 `rel` → 图片 404；`rel` 选了 `abs` → 相对路径当绝对用，图片空白。

### 5.3 `headers` 请求头

多行文本，每行一个 `Key: Value`：

```
Referer: https://www.example.com/
User-Agent: Mozilla/5.0 (Linux; Android 14)
Cookie: token=abc123
```

规则：

- 冒号前后空格会被去掉，空行/无冒号的行忽略。
- **未填 `Referer` 时自动用源站域名兜底**（`https://源域名/`），因为多数采集站缺 Referer 会返回空。
- 只在自定义源内生效，不影响内置源。

### 5.4 `cs` 编码（规则源）

| 值 | 说明 |
| --- | --- |
| `utf-8` / 留空 | 按 UTF-8 解码（缺省） |
| `gbk` / `gb2312` | 老站常见，按对应编码解码 |

> 表现：标题全是「锟斤拷」「口口口」这类乱码 → 说明页面是 GBK，把 `cs` 改成 `gbk`。

### 5.5 `map` 字段映射（仅 json-flex）

多行文本，每行 `键=路径`，`#` 开头为注释：

```
list=resp.videos
id=vkey
name=vtitle
```

完整键表见 [7.2](#72-映射键表)。

---

## 6. 引擎一：apple-cms（苹果CMS 采集接口）

**适用**：接口形如 `https://站点/api.php/provide/vod/?ac=list` 的苹果CMS v10 / 海洋CMS 站。这是国内影视站最普遍的协议，**填地址就能用，不用写任何规则**。

### 6.1 三种请求

| 用途 | 参数 | 说明 |
| --- | --- | --- |
| 搜索 | `?ac=detail&wd={keyword}&pg={page}` | 关键词搜 |
| 分类 | `?ac=detail&t={category}&pg={page}` | 按分类 ID 列 |
| 详情 | `?ac=detail&ids={id}` | 单个视频 |

> 建议统一带 `ac=detail`：不带时列表接口常不返回 `vod_play_url`，会导致详情没有剧集。

### 6.2 解析约定（本引擎内置）

- 字段按苹果CMS 标准：`vod_*` / `type_name`。
- 列表容器兼容：`list` / `data.list` / `data` 直接是数组。
- 分页字段兼容：`pagecount` 或 `page_count`、`limit` 或 `pagesize`。
- 播放地址：`vod_play_from`（`$$$` 分线路）+ `vod_play_url`（`$$$` 分线路、`#` 分集、`$` 分名称与地址）。

### 6.3 不会写地址也能验：三步确认

1. 浏览器打开 `https://站点/api.php/provide/vod/?ac=detail&pg=1`，页面出现 `{"code":1,"list":[...]}` → 协议对。
2. 搜索试 `&wd=关键词`，能看到目标片 → 搜索可用。
3. 详情试 `&ids=<列表里某个 vod_id>`，能看到 `vod_play_url` → 详情可用。

---

## 7. 引擎二：json-flex（自定义 JSON + 字段映射）

**适用**：任意 JSON 接口（能返回列表/详情），但字段名不是苹果CMS 标准，或需要 POST。

### 7.1 配置结构

- `searchUrl` / `listUrl` / `detailUrl`：支持 `{keyword}` `{page}` `{category}` `{id}`
- `map`：字段映射表
- 需要 POST 时在 `map` 里加 `method=POST` 与 `body=...`

### 7.2 映射键表

**路径类（指向 JSON 里的位置）**

| 键 | 作用 | 示例 |
| --- | --- | --- |
| `base` | 相对地址拼接基准 | `https://www.example.com` |
| `list` | 列表数组所在路径 | `resp.videos` 或 `$.resp.videos` |
| `detail` | 详情对象所在路径 | `data` |
| `lines` | 线路数组路径 | `playlist.lines` |
| `eps` | 剧集数组路径 | `items` |
| `epUrl` | 单集地址字段 | `u` |
| `playUrl` | 播放地址字符串字段（`$`/`#` 分隔形态） | `play_url` |
| `playFrom` | 播放源名字段 | `play_from` |

**字段类（指向具体字段）**

| 键 | 对应输出 |
| --- | --- |
| `id` | 视频 ID |
| `name` | 标题 |
| `en` | 英文名/别名 |
| `pic` | 封面 |
| `remarks` | 备注（如「更新至 12 集」） |
| `typeName` | 类型 |
| `year` | 年份 |
| `area` | 地区 |
| `score` | 评分 |
| `class` | 分类 |
| `blurb` | 简介 |
| `limit` | 每页条数 |
| `total` | 总条数 |
| `pagecount` | 总页数 |
| `lineName` | 线路名（`lines` 数组里的元素字段） |
| `epName` | 剧集名（`eps` 数组里的元素字段） |

**请求类**

| 键 | 作用 |
| --- | --- |
| `method` | `POST` 时填写；留空为 GET |
| `body` | 列表/搜索的请求体模板，支持 `{keyword}` `{page}` `{category}` `{id}` |
| `bodyDetail` | 详情专用请求体；空则复用 `body` |

> `json-flex` **不解析**导演/演员（`director` / `actors`），需要这两项请改用 `json-rule`。

路径写法：`a.b.c` 与 `$.a.b.c` 都认；数组下标 `[0]` 或 `.0` 都可。

### 7.3 一份可直接改的样例

```json
{
  "name": "示例 JSON 源",
  "engine": "json-flex",
  "kind": "movie",
  "searchUrl": "https://api.example.com/v1/search?kw={keyword}&page={page}",
  "listUrl":   "https://api.example.com/v1/list?cat={category}&page={page}",
  "detailUrl": "https://api.example.com/v1/detail?id={id}",
  "headers": "Referer: https://www.example.com/",
  "map": "list=resp.videos\nid=vkey\nname=vtitle\npic=vpic\ntypeName=vcat\nyear=vyear\narea=varea\nscore=vscore\nremarks=vremark\ntotal=resp.meta.total\nlimit=resp.meta.per\npagecount=resp.meta.pages\ndetail=data\nlines=playlist.lines\nlineName=lname\neps=items\nepName=n\nepUrl=u",
  "enabled": true
}
```

需要 POST 时，在该字符串里补两行：

```
method=POST
body={"kw":"{keyword}","page":{page}}
```

---

## 8. 引擎三：html-rule（网页源，CSS 规则）

**适用**：普通影视站网页，需要自己写 CSS 选择器。

### 8.1 规则对象

见 [3.2](#32-规则对象字段rs--rc) 与 [3.3](#33-规则对象字段rd)。最小组：

```json
{
  "name": "示例网页源",
  "engine": "html-rule",
  "kind": "movie",
  "searchUrl": "https://www.example.com/search.php?wd={keyword}&page={page}",
  "listUrl":   "https://www.example.com/vodshow/20--------{page}---.html",
  "detailUrl": "https://www.example.com/voddetail/{id}.html",
  "headers": "Referer: https://www.example.com/",
  "baseUrl": "https://www.example.com",
  "cs": "utf-8",
  "rs": {
    "list":  ".module-list .module-item",
    "name":  ".module-poster-item-title",
    "link":  "a.module-poster-item",
    "cover": "img",
    "desc":  ".module-item-note"
  },
  "rd": {
    "name": "h1.title",
    "cover": ".module-item-pic img",
    "desc": ".video-info-items",
    "typeName": ".module-info-tag-link",
    "episodeList": ".module-play-list a",
    "episodeName": "",
    "episodeUrl": ""
  },
  "enabled": true
}
```

### 8.2 CSS 选择器速查

| 写法 | 含义 |
| --- | --- |
| `.title` / `div.title` | 类 / 标签 |
| `.box li` | 后代 |
| `.box > li` | 直接子元素 |
| `li:eq(0)` | 第 1 个（Jsoup 伪类，见下方警告） |
| `a[href^=/vod]` | 属性前缀匹配 |
| `img@src` / `a@href` | 取属性 |
| `i:containsOwn(导演)` | 节点**自身**文本含该词 |
| `i:contains(导演)` | 节点**或子孙**文本含该词 |

> `li:eq(0)` 是 Jsoup 的写法（**不是** `:first`、`:last`、`:nth-child`）。`li:last-child` 可用（标准 CSS），`:first` 不可用。

> ⚠️ **`:eq(N)` 只按「元素在父节点下的兄弟索引」过滤，不是「结果集里第 N 个」。**
> 元素前面若还有别的兄弟标签（图标 `<i>`、角标 `<span>` 等），`eq` 的序号会整体偏移，
> 常见表现是 `:eq(0)` 取不到、`:eq(1)` 反而取到好几个。
> **需要「取第 N 个」时请用 `.N` 索引**（见 [11.4 索引](#114-索引n)），不要用 `:eq`。
> 另外 `:eq(-1)` **不支持**（返回空），取最后一个请用 `.-1`。

#### `:contains` 与 `:containsOwn` 的区别（元信息抓取常用）

影视站的元信息常写成「标签：值」的短节点，例如 `<i>导演：张三</i>`。这两个伪类都能按文本定位节点，但匹配范围不同：

| 写法 | 匹配范围 | 选中 `<div><span>x</span><p>导演：张三</p></div>` 时 |
| --- | --- | --- |
| `div:contains(导演)` | 节点自身 **+ 所有子孙**文本 | ✅ 选中 `div`（子孙里有「导演」） |
| `div:containsOwn(导演)` | **仅**节点自身直接文本 | ❌ 不选（`div` 自己没这段文字） |
| `p:containsOwn(导演)` | 仅自身文本 | ✅ 选中 `p` |

**取元信息优先用 `:containsOwn`**。用 `:contains` 会匹配到外层容器，把多个字段拼成一长串：

```jsonc
// 页面上这些字段在同一个 <p> 容器里
"director": "p:contains(导演)@text"
// 取到：类型：日韩动漫导演：芝山努 状态：HD国语年份：1987地区：日本语言：日语…

"director": "i:containsOwn(导演)@text"
// 取到：导演：芝山努   （引擎会自动剥掉「导演：」前缀，最终存入 芝山努）
```

> 取到的值若带「标签：」前缀，引擎会自动剥离并截断后续其它标签（见 `cleanMetaValue`），
> 所以 `i:containsOwn(导演)@text` 直接写即可，不必额外用 `##` 正则去掉前缀。

### 8.3 属性后缀

| 后缀 | 取什么 |
| --- | --- |
| `@text` | 节点文本（压缩空白，缺省行为） |
| `@ownText` | 只取节点**自己**的文本，不含子节点 |
| `@html` | 内层 HTML（含子标签） |
| `@outerHtml` | 外层 HTML（含自己这个标签） |
| `@allText` | 连子节点文本一起取（保留换行） |
| `@afterText` | **下一个兄弟文本节点**的文本（见下） |
| `@beforeText` | **上一个兄弟文本节点**的文本（见下） |
| `@href` `@src` `@data-xxx` | 任意真实属性名 |

**`@afterText` / `@beforeText`（b328 新增）**

专治「数字夹在标签之间」这种结构——数字是**裸文本节点**，CSS 选择器只能选元素、选不到它：

```html
<span class="info">热度:</span> 66 &nbsp; <span class="info">收藏:</span> 73
                             ↑ 裸文本节点
```

| 规则 | 结果 |
| --- | --- |
| `span.info:contains(热度)@afterText` | `66` |
| `span.info:contains(收藏)@beforeText` | `66` |

行为约定（两条，都很重要）：

1. **空白文本节点会被跳过**。缩进排版的 HTML 里紧跟其后的是 `"\n    66\n  \u00a0\n"` 这种，
   引擎会压缩空白、把 `&nbsp;` 当空格并 trim，所以拿到的是 `66` 而不是一串缩进。
2. **遇到元素节点就返回空**，不越界去取别人的内容。
   例如 `<span>热度:</span><span>收藏:</span> 73`，从「热度:」往后找**不会**返回「收藏:」
   （那是个非空的错误值，会让 `|` 回退失效）。值在元素里时请改用 CSS：`span+b@text`。

> 有了它，以前要写 `@text##热度[:：]\s*(\d+)[\s\S]*##$1` 的地方可以简化成 `span.info:contains(热度)@afterText`。
> 注意 `##` 是 replaceAll 语义、只替换匹配到的那一段，所以旧写法必须带 `[\s\S]*` 把余下内容一起吃掉。

**封面懒加载兜底**：写 `img@src` 时，若取不到值、或取到的是占位图（`1x1.gif`、`blank.gif`、含 placeholder/loading 字样等），会依次尝试
`data-src` → `data-original` → `data-lazy-src` → `data-url` → `data-echo` → `srcset`。

---

## 9. 引擎四：json-rule（接口源，JsonPath 规则）

**适用**：JSON 接口，但想用完整语法（包括导演/演员、多线路、播放页二次提取）。

```json
{
  "name": "示例接口源",
  "engine": "json-rule",
  "kind": "movie",
  "searchUrl": "https://api.example.com/api.php/provide/vod/?ac=detail&wd={keyword}&pg={page}",
  "listUrl":   "https://api.example.com/api.php/provide/vod/?ac=detail&t={category}&pg={page}",
  "detailUrl": "https://api.example.com/api.php/provide/vod/?ac=detail&ids={id}",
  "headers": "Referer: https://www.example.com/",
  "rs": {
    "list": "$.list[*]", "name": "$.vod_name", "link": "$.vod_id",
    "cover": "$.vod_pic", "desc": "$.vod_remarks"
  },
  "rd": {
    "name": "$.list[0].vod_name",
    "cover": "$.list[0].vod_pic",
    "desc": "$.list[0].vod_content",
    "typeName": "$.list[0].vod_class",
    "year": "$.list[0].vod_year",
    "area": "$.list[0].vod_area",
    "director": "$.list[0].vod_director",
    "actors": "$.list[0].vod_actor",
    "playUrl": "$.list[0].vod_play_url"
  },
  "enabled": true
}
```

### 9.1 JsonPath 速查

| 写法 | 含义 |
| --- | --- |
| `$.list` | 根下 list |
| `$.list[*]` | list 全部元素（列表容器用这个） |
| `$.list[0]` / `$.list.0` | 第 1 个元素 |
| `$.list[-1:]` | 最后一个 |
| `$.list[?(@.type=="1")]` | 过滤 |
| `$..name` | 递归查找所有 name |
| `list` | 省略 `$.` 也可 |

> 详情接口通常把对象放在 `$.list[0]` 里（苹果CMS `ac=detail&ids=` 就是这样），所以 `rd` 的规则要带 `[0]`。

---

## 10. 取值规则总纲

规则引擎处理一条规则字符串时，按固定的四层顺序执行：

```
规则字符串
  ├─ ① 按 | 或 || 切成多段     → 从左到右，取第一个非空结果（或）
  ├─ ② 每段按 && 再切         → 依次求值并拼接（与）
  ├─ ③ 每小段：取值 + ##正则##替换 + 段尾 @指令 / .N 索引
  └─ ④ 取值本身：CSS / JsonPath / @js / @Json / @put / @get
```

关键点：**短路**。左边一段取到值，右边的就不再执行——所以兜底写法是把「备选规则」写在右边。

```json
"name": ".title | .alt-title | h1"
```

> `|` 与 `||` 等价；区别只在书写习惯。

### 10.1 只有「扩展规则」才走完整引擎

为了让普通源零开销，引擎会先判断规则是否「简单」：

| 规则里出现 | 走向 |
| --- | --- |
| 只有 CSS / JsonPath | 快速路径（`RuleExtractor`） |
| `@` 后缀、`##`、`&&`、`||`、引号、英文括号、`<js>`、`@js:`、`@Json:`、`@put:`、`@get:`、`@all` | 扩展路径（`RuleChain`） |

> 现象提示：写了 `@trim` 之类却「没效果」，通常是把 `@` 写在了不该在的位置（如 `.title @trim` 多了空格）或该段整体没被识别为扩展规则。

### 10.2 变量表生命周期

`@put` 存入的变量，**只在同一次取值调用内有效**：

- 一次列表解析：同一列表项的 `name` / `cover` / `link` 规则可以共享变量。
- 一次详情解析：`rd` 各字段之间可以共享变量。
- **跨字段、跨请求不保留**（不会污染下一次解析）。

---

## 11. 扩展语法详解

> 下面各小节的规则示例是**字段片段**（如 `"name": "..."`），需要放进 `rs` / `rc` / `rd` 对象里才完整可导入。

### 11.1 或：`|` / `||`

```json
"desc": ".note | .remarks | .score"
```

取第一个非空。常用于「备注字段站方改版频繁」的场景。

### 11.2 与：`&&`

```json
"name": ".title && - && .episode"
```

- 各段结果**都是列表** → 合并成一个列表；
- 否则按字符串**顺序拼接**。

> 典型用途：把标题拼成「剧名 - 第 3 集」这种复合文本。

### 11.3 正则替换：`##正则##替换`

```json
"name": ".title##更新至.*$##"
"year": ".info##.*(\\d{4}).*##$1"
```

| 写法 | 结果 |
| --- | --- |
| `规则##正则##替换` | 正则替换，替换串可用 `$1` `$2` 引用分组 |
| `规则##正则` | 删除匹配部分（等价替换为空） |
| 省略 `##` | 不做替换 |

> 替换作用于「该段取值结果」。同一小段可连续写多个 `##`。

### 11.4 索引：`.N`

```json
"cover": ".module-item-pic img@src.0"
"year":  ".info span.-1"
"type":  ".tags a.2"
```

- `.0` = 第 1 个，`.1` = 第 2 个……
- `.-1` = 最后一个，`.-2` = 倒数第二（**负数从尾部数**）
- 必须紧跟在取值规则或 `@属性` 后面，中间不能有空格
- 列表容器（`list` 字段）本身就返回全部，一般不需要 `.N`
- 这是**引擎自定义语法**，不是 CSS 类选择器：`span.2` 不是「class 叫 2 的 span」

#### `.N` 与 `:eq(N)` 的区别（重要）

两者都用来「取第 N 个」，但机制完全不同：

| | `.N`（`.0` / `.-1`） | `:eq(N)` |
| --- | --- | --- |
| 归属 | 引擎自定义语法 | Jsoup 原生伪类 |
| 序号含义 | **匹配结果集**里的第 N 个 | 元素在**父节点下**的兄弟位置 |
| 负索引 | ✅ `.-1` 取最后一个 | ❌ 不支持，返回空 |
| 嵌套元素下的表现 | ✅ 稳定 | ❌ 序号会偏移 |

平铺结构下两者结果相同：

```html
<div><span>A</span><span>B</span><span>C</span></div>
```

```
span.0 => A        span:eq(0) => A
span.1 => B        span:eq(1) => B
span.-1 => C       span:eq(-1) => 空
```

但元素前面有兄弟标签时，`:eq` 就不可靠了（影视站很常见，图标 `<i>` 会把序号顶掉）：

```html
<div><a><i class="ico"></i><span>515</span></a><a><i class="ico"></i><span>702</span></a></div>
```

```
span.0 => 515      span:eq(0) => 空      ← 两个 span 在各自 <a> 下的兄弟索引都是 1
span.1 => 702      span:eq(1) => 515     ← 一次匹配到 2 个，只取第一个
```

> **结论：需要按序号取值时用 `.N`，不要用 `:eq(N)`。** 取最后一个只能用 `.-1`。

#### 索引越界的行为（务必注意）

`.N` 越界时**不会报错**，可能返回难以预期的值：

```html
<a><i></i><span>ABCDE</span></a>
<a><i></i><span>XY</span></a>
<!-- 一共只有 2 个 span -->
```

```
span.0  => ABCDE     正常
span.1  => XY        正常
span.2  => C         ← 越界，退化成「对文本取第 3 个字符」
span.3  => D         ← 越界，取第 4 个字符
span.-5 => A         ← 负索引越界，同样退化成取字符
```

规则里的索引写大了，返回的可能是**某个字符串里的一个字符**，而不是空值。
排查时若发现取到莫名其妙的一两个字，先数一下页面上到底有几个匹配元素。

### 11.5 属性：`@xxx`

见 [8.3 属性后缀](#83-属性后缀)。JSON 源里 `@xxx` 不存在（用 JsonPath 取字段）。

### 11.6 多值：`@all`

`@all` 把**当前容器下所有匹配项**取出来拼成一个字符串（默认无分隔符）。

| 写法 | 说明 |
| --- | --- |
| `规则@all` | 全部匹配，直接相连 |
| `规则@all:分隔符` | 全部匹配，用指定分隔符连接 |
| `规则@all:分隔符##正则##替换` | 先拼，再做正则替换 |

```json
"actors": ".actor-list a@all:/"
"desc":   ".intro p@all:##\\s+## "
```

**重要**：`@all` 的分隔符**不要用 `|`**，会被当成「或」切开；需要竖线请用 `@all:｜`（全角）或 `&&` 拼接。

---

## 12. 内置后缀指令（13 个）

指令写在规则**末尾**，用 `@` 连接，可连续使用（按书写顺序生效）。**指令名大小写不敏感**。

| 指令 | 作用 | 示例 |
| --- | --- | --- |
| `@trim` | 去首尾空白 | `.title@trim` |
| `@filterEmpty` | 去掉列表里的空项 | `.list a@text@filterEmpty` |
| `@join(分隔符)` | 把列表拼成字符串 | `.tags a@all@join(/)` |
| `@first` | 取第 1 个 | `.list@first` |
| `@last` | 取最后 1 个 | `.list@last` |
| `@length` | 取长度（字符数） | `.title@length` |
| `@base64` | Base64 **编码** | `.id@base64` |
| `@urlEncode` | URL 编码 | `.keyword@urlEncode` |
| `@urlDecode` | URL 解码 | `.url@urlDecode` |
| `@md5` | MD5 摘要（32 位小写） | `.id@md5` |
| `@lower` | 转小写 | `.type@lower` |
| `@upper` | 转大写 | `.type@upper` |
| `@html2text` | HTML 去标签转纯文本 | `.desc@html2text` |

组合示例：

```json
"desc": ".intro@html2text@trim##\\s+## "
"poster": ".pic@urlDecode@trim"
```

---

## 13. 内置 JS 能力与限制

规则里可以跑一小段 JS（内置 JsLite 解释器，**不是**完整 JS 引擎），用于拼接、判断、正则等小逻辑。

### 13.1 三种入口

| 写法 | 说明 |
| --- | --- |
| `规则@js:代码` | 取到值后，把值交给 JS 处理 |
| `<js>代码</js>` | 整段 JS |
| `@Json:$.path` | 把上一步结果当 JSON 再取一次 |

JS 里可用的上下文：上一步结果作为**隐式值**（直接写 `result` 引用），详见下表。

### 13.2 支持

| 类别 | 支持内容 |
| --- | --- |
| 变量 | `var` / 赋值 / 字符串 / 数字 / 布尔 / `` / 数组 / 对象 |
| 运算 | `+ - * / %`、`== != > < >= <=`、`&& \|\| !`、三元 `? :` |
| 字符串 | `length`、`indexOf`、`substring`、`replace`、`split`、`trim`、`toUpperCase`、`toLowerCase`、`charAt` |
| 正则 | `match`、`test`、替换 |
| 数组 | `length`、`join`、`push`、下标访问 |
| 常用函数 | `parseInt`、`parseFloat`、`String()`、`Number()`、`Math.*`（基础） |

### 13.3 不支持（写了会取不到值或抛错被吞）

| 不支持 | 替代 |
| --- | --- |
| `for` / `while` 循环 | 用 `join` / `map` 思路改写，或交给 `@all` |
| `function` 定义、箭头函数 | 用表达式 |
| `try/catch` | 用 `\|\|` 兜底 |
| `JSON.stringify` / `JSON.parse` | 用 `@Json:` |
| 网络请求 / 时间函数 | 不支持 |
| ES6+（`let` / `const` / 模板串 / 解构 / class） | 用 `var` 与字符串拼接 |

> 原则：**能用一个 `@指令` 解决的，不要写 JS**——指令更快、更稳、不会因为解释器差异失效。

---

## 14. 完整示例（可直接照抄）

### 14.1 最省事：苹果CMS 源（不用写规则）

```json
[
  {
    "name": "示例苹果CMS",
    "kind": "movie",
    "engine": "apple-cms",
    "searchUrl": "https://www.example.com/api.php/provide/vod/?ac=detail&wd={keyword}&pg={page}",
    "listUrl":   "https://www.example.com/api.php/provide/vod/?ac=detail&t={category}&pg={page}",
    "detailUrl": "https://www.example.com/api.php/provide/vod/?ac=detail&ids={id}",
    "headers": "Referer: https://www.example.com/",
    "baseUrl": "https://www.example.com",
    "coverMode": "rel",
    "enabled": true
  }
]
```

### 14.2 JSON 接口 + POST

```json
[
  {
    "name": "示例 POST 接口",
    "kind": "movie",
    "engine": "json-flex",
    "searchUrl": "https://api.example.com/v1/search",
    "listUrl":   "https://api.example.com/v1/list",
    "detailUrl": "https://api.example.com/v1/detail",
    "headers": "Content-Type: application/json\nReferer: https://www.example.com/",
    "baseUrl": "https://www.example.com",
    "coverMode": "rel",
    "map": "method=POST\nbody={\"kw\":\"{keyword}\",\"cat\":\"{category}\",\"page\":{page}}\nbodyDetail={\"vid\":\"{id}\"}\nlist=data.items\nid=vid\nname=vname\npic=vpic\nremarks=vnote\ntypeName=vcat\nyear=vyear\narea=vare\nscore=vscore\npagecount=data.pages\nlimit=data.per\ndetail=data\ndetail.path=data.video\nlines=data.play.lines\nlineName=lname\neps=eps\nepName=epname\nepUrl=epurl",
    "enabled": true
  }
]
```

### 14.3 网页源 + 多线路剧集（html-rule 完整版）

```json
[
  {
    "name": "示例网页源",
    "kind": "movie",
    "engine": "html-rule",
    "searchUrl": "https://www.example.com/index.php/ajax/suggest?mid=1&wd={keyword}",
    "listUrl":   "https://www.example.com/vodshow/{category}--------{page}---.html",
    "detailUrl": "https://www.example.com/voddetail/{id}.html",
    "headers": "Referer: https://www.example.com/\nUser-Agent: Mozilla/5.0 (Linux; Android 14)",
    "baseUrl": "https://www.example.com",
    "coverMode": "rel",
    "cs": "utf-8",
    "rs": {
      "list":  ".module-list .module-item",
      "name":  ".module-poster-item-title@text@trim",
      "link":  "a.module-poster-item@href",
      "cover": "img",
      "desc":  ".module-item-note@text | .module-item-text@text",
      "next":  ".page a:last-child"
    },
    "rc": {
      "list":  ".module-list .module-item",
      "name":  ".module-poster-item-title",
      "link":  "a.module-poster-item",
      "cover": "img",
      "desc":  ".module-item-note"
    },
    "rd": {
      "name":     "h1.page-title@text@trim",
      "cover":    ".module-item-pic img",
      "desc":     ".module-info-introduction-content p@all:",
      "typeName": ".module-info-tag-link@text.0",
      "year":     ".module-info-item.2@text##\\D*(\\d{4}).*##$1",
      "area":     ".module-info-item.3@text@trim",
      "lineList":     ".module-tab-content .tab-item",
      "lineName":     "@text",
      "lineEpisodes": ".module-play-list a",
      "episodeName":  "a@text",
      "episodeUrl":   "a@href",
      "playPage":     ".player-box iframe@src"
    },
    "enabled": true
  }
]
```

> 说明：`year` / `area` 用的是 `.2` / `.3`（按匹配结果集序号取第 3、4 个 `.module-info-item`）。
> 这里元素都是平级兄弟，写成 `:eq(2)` / `:eq(3)` 结果相同；但统一用 `.N` 更稳，
> 元素前面多出图标等兄弟标签时 `:eq` 的序号会偏移（见 [11.4](#114-索引n)）。
>
> 说明：`lineEpisodes` 是「线路名容器内部的剧集容器」；单线路站去掉 `lineList`/`lineName`/`lineEpisodes`，
> 直接写 `episodeList` + `episodeName` + `episodeUrl` 即可。
> 若播放地址要再进一层播放页才有 iframe，才需要 `playPage`。

#### 14.3.1 多线路：`lineList` / `lineEpisodes` 到底怎么配

一句话：**`lineEpisodes` 必须「一集命中一个节点」**（命中的是链接，不是剧集容器）。
命中容器只会取到第一集，命中的是 tab 自己则会被判成 0 集 —— 这两种都会让详情页退化成「单线路合并」。

配对方式（引擎按顺序自动尝试，命中一种就停）：

| 页面结构 | `lineEpisodes` 怎么写 | 说明 |
|---|---|---|
| tab 带 `data-target="#id"`，容器有对应 `id` | `"a@href"` | 用 tab 的 id 值定位容器，再在里面选集 |
| tab 与容器共有同一 `data-*` 值（苹果CMS 的 `data-dropdown-value="1"`） | `"a.module-play-list-link@href"` | 按 data 键值配对，最通用 |
| tab 只有裸文本，没有任何定位属性 | `"ul li a@href"` 之类 | 按「容器在页面里出现的先后顺序」与 tab 一一对应 |
| tab 是 `<a href="#id">` 锚点 | `"a@href"` | 与第一行同路 |
| 想自己拼选择器 | `"#list-{{sid}} li a@href"` | `{{sid}}` 取 tab 的 `data-target`/`data-sid`/`data-id`/`href`（自动去 `#`） |

苹果CMS（555电影这一类）可直接照抄：

```json
"rd": {
  "name": "h1",
  "cover": ".module-item-pic img@data-original",
  "desc": "div.show-desc",
  "episodeList": ".module-play-list-content a",
  "episodeName": ".module-play-list-link@text",
  "episodeUrl": "div.module-play-list-content a@href",
  "lineList": ".module-tab-item.tab-item",
  "lineName": ".module-tab-item@text",
  "lineEpisodes": "a.module-play-list-link@href"
}
```

两个细节：

* 线路名末尾的集数徽标会被自动裁掉：`<span>量子</span><small>12</small>` → 线路名「量子」，不是「量子12」。
* 某条线路定位不到剧集时会被跳过，其它线路照常显示；**所有线路都定位不到**时才退回「把所有剧集合并成一条」的旧行为 —— 也就是「线路 tab 有命中、详情页却没有线路切换」的现象。

> 自查：源测试的规则明细里「线路选项卡」命中数大于 1，但详情页只有一条线路，问题一定在 `lineEpisodes` 的写法上（对照上表换一种）。

### 14.4 JSON 接口 + 多线路（json-rule 完整版）

```json
[
  {
    "name": "示例 JSON 规则源",
    "kind": "movie",
    "engine": "json-rule",
    "searchUrl": "https://api.example.com/vod/search?kw={keyword}&page={page}",
    "listUrl":   "https://api.example.com/vod/list?cat={category}&page={page}",
    "detailUrl": "https://api.example.com/vod/detail?id={id}",
    "headers": "Referer: https://www.example.com/",
    "baseUrl": "https://www.example.com",
    "coverMode": "abs",
    "rs": {
      "list":  "$.data.list[*]",
      "name":  "$.title",
      "link":  "$.id",
      "cover": "$.pic",
      "desc":  "$.note"
    },
    "rd": {
      "name":     "$.data.title",
      "cover":    "$.data.pic",
      "desc":     "$.data.intro",
      "typeName": "$.data.cate",
      "year":     "$.data.year",
      "area":     "$.data.area",
      "director": "$.data.director",
      "actors":   "$.data.actors[*].name@all:/",
      "lineList":     "$.data.lines[*]",
      "lineName":     "$.name",
      "lineEpisodes": "$.eps[*]",
      "episodeName":  "$.title",
      "episodeUrl":   "$.url"
    },
    "enabled": true
  }
]
```

### 14.5 导入方式

1. 把上面任一段 JSON 存成 `.json` 文件；
2. App 侧边抽屉 →「源管理」→「导入」；
3. 选文件（或粘贴文本）→ 导入；
4. 回到列表页切到该源即可。
5. 导出：源管理 →「导出」→ 勾选源 → 保存为 `raymaxplayer-sources-YYYYMMDD-HHmm.json`。

---

## 15. 排错速查

| 现象 | 最可能原因 | 处理 |
| --- | --- | --- |
| 保存时提示「解析失败」 | `searchUrl` 与 `listUrl` 都为空 | 至少填一个 |
| 搜索一直 0 条 | 站点需要 `Referer` / 关键词未编码 / 缺 `ac=detail` | 补 `headers`、确认占位符写的是 `{keyword}` |
| 分类列表为空，搜索正常 | `{category}` 值不对或地址写了分页段但站点用 `{page}` 形式 | 用浏览器手测该分类地址 |
| 列表能出，标题全是空白 | 规则打到容器外 / 需要 `@text` | 加 `@text@trim`，并用更具体的选择器 |
| 标题里带一堆换行空格 | 取了 `@all` 或整块文本 | `@trim` + `##\s+## ` |
| 封面全空/全裂 | `coverMode` 选错 / `baseUrl` 缺失 / 防盗链 | 见 [5.2](#52-封面地址类型covermode--cvsearch--cvcat--cvdetail)；补 `baseUrl`；补 `Referer` |
| 封面在网页上能看、App 里裂 | 懒加载占位图 | 引擎会自动试 `data-src` 等，仍失败说明是真占位图 |
| 详情没有剧集 | 规则没命中，或播放地址在二次页面 | 浏览器 F12 确认容器；必要时用 `playPage` / `playExtract` |
| 剧集有名字但点不动 | 播放地址是相对路径 | 补 `baseUrl`，或规则改成 `a@href` 拼绝对地址 |
| 播放 403 / 黑屏 | 播放地址本身需要 `Referer`/UA | 在源里补 `headers`；部分站必须在网页内播放，无解 |
| 文字乱码（锟斤拷/口口） | 页面是 GBK | `"cs": "gbk"` |
| 改了规则没变化 | 该源被缓存 / 规则未命中扩展路径 | 切换源或重启 App；确认 `@` 写法无空格 |
| `@all` 拼接错乱 | 分隔符用了 `\|` | 换成全角 `｜` 或其它符号 |
| `:first` / `:nth-child` 无效 | 引擎用 Jsoup，不支持 jQuery 伪类 | 改 `.0` / `:last-child` |
| `:eq(0)` 取不到、`:eq(1)` 却出多个 | `:eq` 按兄弟位置过滤，元素前有图标等兄弟标签时序号偏移 | 改用 `.N`（见 [11.4](#114-索引n)） |
| 取到一个莫名其妙的单字 | `.N` 索引越界，退化成了取文本第 N 个字符 | 数清页面匹配元素个数，修正索引 |
| `@put` 取到的是规则原文 | 引号内规则没命中，退化成字面量 | 检查引号内路径是否正确 |

**通用验证法**：先用浏览器/curl 拿到真实响应，确认「数据在不在响应里」。

- 不在（页面是 JS 渲染出来的）→ 需要找官方接口，走 `json-rule` / `apple-cms`，纯 CSS 规则抓不到。
- 在 → 就是规则写法问题，逐层缩小选择器。

---

## 16. 已知限制

以下为当前版本（b@@CODE@@）**明确不支持**的能力，写文档时一并列出，避免误以为配置错了：

| 限制 | 说明 / 变通 |
| --- | --- |
| `:first` / `:nth-child(n)` 等 jQuery 伪类 | 不支持；用 `.N`、`:last-child`、`.-1` 索引 |
| `:eq(-1)` 负索引 | 不支持（返回空）；取最后一个用 `.-1` |
| 自动编码探测 | 不支持；非 UTF-8 需手动填 `cs`（`gbk` / `gb2312`） |
| Cookie 持久化 / 登录态 | 不支持；只能在 `headers` 里手写 `Cookie:` |
| 超时、重试、并发配置 | 不支持；固定策略 |
| 分页递归聚合 | 不支持；只按当前页请求（不做「一次拉完所有页」） |
| 订阅链接导入（远程 URL） | 不支持；只能导入本地 JSON 文件 / 粘贴文本 |
| 源分享成短链 | 不支持；只能导出 JSON 文件 |
| json-flex 的导演/演员 | 不解析；需要就用 `json-rule` |
| JsLite 的循环、函数、`JSON.parse/stringify` | 不支持；见 [13.3](#133-不支持写了会取不到值或抛错被吞) |
| `@all` 用 `\|` 作分隔符 | 不支持（会被当作「或」）；用其它符号 |
| JS 渲染型站点（SPA） | 不执行页面 JS；必须先找到接口 |
| 变量表跨字段/跨请求共享 | 不支持；仅在单次取值内有效 |
| 源内 `cats` 自动同步 | 只能缓存，不能反推站点分类树 |

---

## 17. 二级解析（播放页再解析）

> 一句话：**剧集列表里的那个地址如果不是能直接播的 m3u8/mp4，就要靠这一节把它「再解析」成真地址。**
> 这一节只讲两件事——「去哪一页拿」（`playPage`）和「从那一页怎么抠」（`playExtract`）。

### 17.1 先判断：你到底需不需要二级解析

打开一部片子的详情页，看第一集的地址（浏览器 F12 → 网络，或直接把剧集 `href` 复制出来）：

| 剧集地址长什么样 | 需要配吗 | 说明 |
|---|---|---|
| `https://cdn.x.com/a/index.m3u8` | 不需要 | 已是直链，播放器直接用 |
| `https://cdn.x.com/a/1.mp4`（`.flv/.mkv/.avi/.mov/.ts/.m4v/.rmvb/.wmv` 同理） | 不需要 | 同上 |
| `https://www.x.com/vodplay/123-1-1.html` | **需要** | 这是播放页，真地址在页面 HTML 里 |
| `https://www.x.com/play/abc`（无扩展名） | **需要** | 同上 |
| 只有 `123-1-1` 这种编号，连域名都没有 | **需要** | 得先用 `playPage` 把页面地址拼出来 |

程序侧也是同一套判断：地址以 9 种媒体扩展名结尾（或含 `m3u8`）→ 直接播；否则取这一页 HTML 再抽。
所以**多配了不会坏事，但漏配一定播不了**。

### 17.2 两个字段的分工

在详情规则对象 `rd` 里：

```json
"rd": {
  "list":      "div.play-list",
  "episode":   "a",
  "playPage":  "",
  "playExtract": ""
}
```

| 字段 | 作用 | 写法性质 | 留空时 |
|---|---|---|---|
| `playPage` | 把「剧集地址」变成「要抓的播放页地址」 | **纯字符串模板**，只做占位符替换，**不走规则引擎** | 拿剧集地址本身当播放页 |
| `playExtract` | 从播放页内容里抽真地址 | **规则**（正则 / JsonPath / CSS，见 17.3） | 走通用兜底（`"url"` 字段 → 页面首个直链） |

关键点：`playPage` **不是**规则表达式，`@`、`##`、`|`、`.0` 这些在这里统统无效，它只认两个占位符。

### 17.3 `playPage` 模板怎么写

只支持两个占位符，而且**必须写成双花括号**：

| 占位符 | 替换成 | 例子（剧集地址 `https://www.x.com/vodplay/123-1-1.html`） |
|---|---|---|
| `{{url}}` | 剧集原始地址（整条） | `https://www.x.com/vodplay/123-1-1.html` |
| `{{path}}` | 剧集地址的**路径部分**（含前导 `/`，不含域名与 `?query`） | `/vodplay/123-1-1.html` |

三种可用形态：

```json
// ① 留空最常见：剧集 href 本身就是播放页
"playPage": ""

// ② 把路径挂到另一个域名（镜像站、m 站）
"playPage": "https://m.x.com{{path}}"

// ③ 整条地址塞进另一个接口
"playPage": "https://www.x.com/api/play?u={{url}}"
```

> **坑 1（静默失效）**：模板里**必须出现 `{{`**，否则整条模板被忽略、退回剧集原地址。
> 写 `https://m.x.com{path}`（单花括号）**等于没写**——不报错，也不生效。请一律用双花括号。
>
> **坑 2**：`{{path}}` 不含查询串。要带 `?id=1` 的参数得从 `{{url}}` 里自己截，或直接沿用剧集原地址（留空）。
>
> **坑 3**：`playPage` 拼出来的地址会**继承源级 `headers`、`cs` 编码、`baseUrl`**；换域名后若对方校验 `Referer`，请在 `headers` 里补 `Referer`（见 5.3）。

### 17.4 `playExtract` 四种写法

引擎按下面的顺序**自动识别**（不需要你声明类型）：

| 你写的规则 | 判定条件 | 行为 |
|---|---|---|
| `re:"url"\s*:\s*"([^"]+)"` | 以 `re:` 或 `regex:` 开头 | 正则匹配，**取第 1 个捕获组**；没有捕获组则取整个匹配 |
| `$.url`、`$.data.play_url` | 以 `$` 开头 | JsonPath；先按整页 JSON 解析，失败则从页面里抠出内嵌 JSON（如 `var player_aaaa={...}`）再解析 |
| `iframe@src`、`#player@data-url` | 含 `@` 且不含 `://` | CSS 选择器 + 属性；取不到就退一步试该元素的 `href`→`src`→`data-url`→`data-src`→`data-vid` |
| 其它任意字符串 | 以上都不匹配 | 当作正则处理（等价于省略 `re:`） |

补充规则：

* 正则一律按 **DOTALL** 编译（`.` 能跨行），写在 JSON 里注意双反斜杠转义：`"re:(\.m3u8[^"']*)"`。
* JsonPath 抽到的值必须是「像地址的东西」（以 `http`/`https`/`//`/`/` 开头，或是个媒体直链），否则视为未命中。
* CSS 写法里的 `@text`、`@html` 等后缀同样可用（沿用的是 8.3 那套）。

### 17.5 不配 `playExtract` 会怎样：通用兜底链

按顺序尝试，全失败才算解析失败：

1. **内嵌 JSON 的 `"url"` 字段** —— 覆盖 `"url":"..."`、`'url':'...'`、以及被转义的 `"url":"..."` 形态；
   优先挑「本身就能播」的那个（如 `.m3u8` 结尾）。
2. **页面里第一处媒体直链** —— `http(s)://…\.(m3u8|mp4|flv|mkv|avi|mov|ts)`，可带查询串。

也就是说：**绝大多数苹果CMS 站点（`encrypt:0`、播放器配置里带 `"url"`）什么都不用配就能播**。
只有当页面里有多个 `"url"` 且顺序靠前的那个不是你想要的，才需要显式写 `playExtract`。

抽到的值还会做一次清洗再使用：`\/` → `/`、`\u002F` → `/`、`&amp;` → `&`、去掉首尾引号，
最后按播放页地址**归一化成绝对地址**（相对路径 `/a/1.m3u8` 会被补成 `https://www.x.com/a/1.m3u8`）。

### 17.6 三个可直接照抄的实例

**例 1：苹果CMS 经典播放页（最省事）**

剧集 href：`/vodplay/123-1-1.html`，页面里有 `var player_aaaa={"url":"https:\/\/cdn.x.com\/a\/index.m3u8","encrypt":0}`

```json
"rd": { "list": "div.play-list", "episode": "a", "playPage": "", "playExtract": "" }
```

两个都留空即可：剧集地址本身就是播放页，兜底链会命中 `"url"` 字段。

**例 2：播放页在 iframe 里，且用相对地址**

页面：`<div id="player"><iframe src="/player/?vid=123-1-1"></iframe></div>`

```json
"rd": {
  "list": "div.play-list",
  "episode": "a",
  "playPage": "",
  "playExtract": "#player iframe@src"
}
```

若那个 `src` 打开后还是一层播放页（没有直接给地址），就得分两步：先用 `playExtract` 拿到 iframe 地址已经是「最后待解析地址」，
而本引擎**只做一层**，所以这种情况应把 `playPage` 指向真正的播放页、`playExtract` 直接抠层的字段，例如：

```json
"rd": {
  "playPage": "https://www.x.com/player/?vid={{path}}",
  "playExtract": "$.data.url"
}
```

**例 3：剧集只给编号，真地址在接口 JSON 里**

剧集 href：`123-1-1`；播放接口返回 `{"code":1,"data":{"url":"https://cdn.x.com/a/index.m3u8"}}`

```json
"rd": {
  "list": "div.play-list",
  "episode": "a",
  "playPage": "https://www.x.com/api/play?id={{path}}",
  "playExtract": "$.data.url"
}
```

### 17.7 怎么验证：用源管理的「测详情」一步到位

不需要真的点开片子播一遍。**源管理 → 该源右上「管理」→ 测试 → 测详情**（v1.0.0 b81 起）：

1. 弹窗顶部可先填**测试影片名**（默认「电影」，建议改成该源里确实有的片子）；
2. 点「测详情」，只跑详情这一段，其他段标「已跳过」；
3. 结果里看两块：
   * **规则明细** —— 逐条列出「标题 / 类型 / 年份 / 线路选项卡 / 剧集容器 / 集名 / 集地址 / 播放页地址模板 / 播放页提取规则」的**规则原文与命中结果**，哪条空着一眼可见。
     命中显示绿色、配了但没命中显示橙色；**没配置的项显示灰色**（那是「没用到」，不是「坏了」）；
   * **二级解析（第一条剧集实跑）** —— 显示 `剧集地址`、`播放页模板`、`提取规则`、`解析结果`（真地址或失败原因）。

看到「解析结果：https://…m3u8」就说明这一节的配置对了，可以直接去播。
点「复制」会把规则明细与二级解析结果一起输出，方便贴出来求助。

### 17.8 失败文案 → 原因 → 改法

| 提示 | 原因 | 怎么改 |
|---|---|---|
| `未从播放页解析到真实地址，请在源里配置「播放页提取规则」` | 没写 `playExtract`，兜底链也没找到 `"url"` / 直链 | 先 F12 看真地址在页面哪里，按 17.4 写一条规则 |
| `播放页提取规则未命中，请核对规则与页面结构` | 写了规则但没命中 | 检查：① 是否需要 `re:` 前缀；② JsonPath 是否少了 `$.`；③ CSS 是否选错了元素（用 `@src`/`@data-url`）；④ JSON 里反斜杠是否漏转义 |
| `播放页返回了空内容` | 地址 404、需要登录、或编码不对 | 核对 `playPage` 是否拼错；补 `headers`（`Referer`/`User-Agent`）；确认 `cs`（5.4） |
| 播放页能开、真地址也拿到了，但播放器报错 | 该地址需要 Cookie/鉴权，或是加密流（`encrypt:1`） | 本引擎**不解密**；改用该站提供 JSON 接口的 `json-rule` 源 |
| 拿到的地址是另一个播放页而不是 m3u8 | 页面里有多个 `"url"`，兜底挑了靠前的 | 显式写 `playExtract` 精确指向（如 `$.player.url`） |
| `剧集列表为空 / 拿不到第一条剧集` | `playExtract` 没问题，是 `rd.list`/`episode` 错了 | 先修列表规则，再回来看二级解析 |

### 17.9 限制（先说清，省得试）

* **只解析一层**：`playPage` + `playExtract` 走一次，不会递归进第三层页面。多跳站点请找它的接口源。
* **不执行页面 JS**：不会去跑播放器脚本，只做静态取值的正则 / JsonPath / CSS。
* **不做解密**：`encrypt:1`（AES/自写算法）的站点请改用接口源。
* **只取第一个命中**：多线路多地址时不会聚合，取「第一条剧集的第一个地址」。
* **`playPage` 不是规则**：写 `@`/`##`/`|`/`.N` 一律无效，只认 `{{url}}` / `{{path}}`。

---

## 附录 A：语法速查卡

```
地址占位符      {keyword} {wd} {page} {category} {id}
                {{keyword}} {{page-1}} {{page+1}}      ← 规则源支持算术

或              A | B | C          取第一个非空
与              A && B             列表合并 / 字符串拼接
正则替换        A##\d+##            删除
                A##(\d+)##$1       分组回填
索引            A.0   A.-1         0 基；负数从尾；勿用 :eq(N)
                                 越界会退化成取文本第N个字符
属性            @text @ownText @html @outerHtml @allText @href @src @data-xxx
兄弟文本        @afterText @beforeText  下一个/上一个兄弟文本节点（b328）
多值            A@all  A@all:分隔符  A@all:分隔符##正则##替换

后缀指令（13）  @trim @filterEmpty @join(sep) @first @last @length
                @base64 @urlEncode @urlDecode @md5 @lower @upper @html2text

扩展取值        @js:代码     <js>代码</js>     @Json:$.path
变量            @put:{a:"$.id", b:".title"}     @get:a
```

## 附录 B：一次取值的完整链路

```
UI 配置（长字段名）
  → 前端 mvUrl()/请求
  → /api/gen/{list|search|detail}?src=base64({n,s,l,d,h,b,cv,e,m,t,cs,rs,rc,rd})
  → 引擎按 engine 分派
      apple-cms / json-flex → GenericSourceService
      html-rule / json-rule → EngineSourceService → RuleChain + RuleExtractor
  → 统一输出 { code, list|data, pagecount, sources[{name, episodes[{name,url}]}] }
  → 前端渲染（与内置源同构）
```

> 关键：**输出同构**。这也是自定义源能和内置源共用播放器、续播、跳过片头片尾、下载的原因。

---

*文档随版本更新；如有语法与实现不一致，以最新版为准*
