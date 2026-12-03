# Little by Little v0.10

See [RELEASE-NOTES.md](RELEASE-NOTES.md) for upgrade steps, current limitations, and acceptance tests. The release notes supersede older deployment and offline guidance below.


个人与情侣共用的日常记录应用。Today 用于记录运动、学习或工作时长、日常小事、身心状态和计划。Journal 按日期回看记录，Journey 按周、月、年查看统计。每个账号拥有自己的资料、时区、记录和计划。

## 本地运行

安装 Node.js 24，在仓库根目录运行以下命令。这个本地 SQLite 入口仅使用 Node 内置模块。

```sh
node server/index.js
```

打开 [本地应用](http://localhost:3000)，输入用户名和密码，选择 **Create account** 注册。以后用 **Sign in** 登录。默认数据目录为 `data/`，已加入 Git 忽略规则。运行 `node --test tests/accounts.test.js` 可使用临时数据库验证账号隔离、绑定、解绑、冲突检测和重启持久化。

## 目录

```text
public/                  浏览器界面、记录功能和账号交互
  index.html
  app.js
  account.js
  styles.css
server/                  HTTP 服务、认证、数据库和数据校验
  index.js
  journal.js
  postgres.js            Netlify 版请求处理
tests/accounts.test.js   多账号集成测试
package.json             启动与测试入口
netlify/functions/       线上账号和共享接口入口
netlify/database/        PostgreSQL 数据库迁移
netlify.toml             免费站点发布配置
README.md                使用与部署说明
```

## 添加到手机主屏幕

用手机访问部署后的 HTTPS 地址。iPhone 在 Safari 的分享菜单中选择「添加到主屏幕」，如果出现「作为网页 App 打开」，保持开启。Android 在 Chrome 菜单中选择「安装应用」或「添加到主屏幕」。从桌面图标进入后，使用自己的账号登录。

网页版和桌面图标访问同一服务。登录、读取日记和同步需要联网。断网时从桌面启动会显示重试入口。正在编辑时若断网，请保留页面，恢复连接并看到 **Saved to your account** 后再关闭。

## 情侣共享

1. 两个人分别注册，进入齿轮图标 **Settings**。
2. 一方选择 **Create invitation**，私下把邀请码发给对方。邀请码 24 小时有效，重新生成会使上一枚失效。
3. 另一方粘贴邀请码并选择 **Accept invitation**。绑定后，双方可以查看彼此全部历史和今后的日记、计划以及统计，只能编辑自己的内容。
4. 任意一方选择 **Unlink partner** 即可解除绑定。后续服务器读取立即取消共享，双方各自保留自己的数据。已经看到或自行保存的内容无法收回。

打开应用、切回前台或在 Settings 点击 Refresh journal 时会读取最新记录。等待页面显示 **Saved to your account** 后关闭。如果同一账号在两台设备同时编辑导致版本冲突，可先在 Settings 导出当前编辑，再重新加载并核对两份内容。

## 迁移旧记录

如果已有旧版 JSON 备份，可以直接导入。旧记录保存在当时使用的浏览器里。如果还需要导出，请在该浏览器中打开原站点或原路径下的旧版 HTML 文件，选择 **Settings → Export JSON backup**。

登录新版，在 Settings 选择 **Import backup**。双人旧备份会提示选择 `a` 或 `b`，分别用各自账号导入。导入会替换当前账号的记录。新版 **Export JSON backup** 导出自己的资料、记录和计划。

## 部署到 Netlify Free

只有部署和管理网站的人需要 Netlify 账号。已有旧站点管理权限，可以继续使用原账号和站点网址。情侣双方在应用内注册独立的日记账号。

1. 将本项目包含 `netlify.toml`、`package.json`、`public/`、`server/` 和 `netlify/` 的代码推送至 GitHub。登录 Netlify，选择采用积分制的 Free 团队。
2. 新站点从 Git 导入 GitHub 仓库。复用原站点时，在该站点的持续部署设置中关联仓库。发布目录为 `public`，Functions 目录为 `netlify/functions`，项目无需前端构建命令。
3. 触发 Git 部署。Netlify 安装数据库驱动，按照 `netlify/database/migrations/` 中的 SQL 创建 PostgreSQL 表。在部署日志和 **Data & Storage → Database** 核对迁移成功。若原团队使用旧计费方案，可选用支持 Database 的积分制 Free 团队。[数据库部署说明](https://docs.netlify.com/build/data-and-storage/netlify-database/getting-started/)
4. 在正式 HTTPS 站点用两个应用账号注册、登录、绑定。在一部手机写入记录，另一部手机切回应用或点击 **Refresh journal** 验证共享，然后验证解绑。手机主屏幕安装流程见上文。

线上密码哈希、会话、邀请码和日记存放在 Netlify PostgreSQL。浏览器通过同域 Functions 访问数据库。每份账号日记的写入请求上限是 2 MiB，以便同一响应同时返回双方的文字记录。当前登录方式为用户名和密码。旧 SQLite 账号需在新服务注册，并可导入个人 JSON 备份。

Free 方案的部署、请求、带宽和数据库计算会消耗团队的免费额度，可在 Netlify 后台查看用量。[计费和限制](https://docs.netlify.com/build/data-and-storage/netlify-database/billing-and-usage/)

要在本机验证与生产相同的 Functions 和 PostgreSQL 路径，安装 Node.js 24 后运行 `npm ci`，再运行 `npx netlify-cli dev`。直接启动 `node server/index.js` 使用本地 SQLite，两个运行方式各自保存数据。
