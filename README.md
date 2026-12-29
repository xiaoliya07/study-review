# 掌握 · 本地智能刷题

[打开网页版](https://xiaoliya07.github.io/study-review/)

在浏览器中导入题库、刷题、整理错题。题库和做题记录存放在当前浏览器的 IndexedDB 中。换设备或从旧网址迁移时，可在旧页面的设置中导出 JSON 备份，再在新页面恢复。

## 本地运行

```sh
pnpm install --frozen-lockfile
pnpm dev
node --test tests/parser.test.js
```

## 发布网页版

`main` 保存源代码，GitHub Pages 从 `gh-pages` 分支根目录发布。更新站点时，构建命令如下：

```sh
pnpm build --base /study-review/
```

把生成目录中的文件更新到 `gh-pages` 分支根目录，并保留该分支的空白 `.nojekyll` 文件。
