# Loom

在 LiteLLM 代理上运行的自有网页端和余额系统。LiteLLM 的源码保持原样，Loom 的全部代码都在这个目录里。

| 功能 | 做法 |
| --- | --- |
| 管理员控制台 | `/loom/admin`：用户与余额、密钥、模型、价格同步、请求日志、余额流水 |
| 普通用户控制台 | `/loom/`：余额、自己的密钥、模型与价格、用量与请求、余额流水、改密码 |
| 余额管理 | 充值、扣减、清零、不限额度。每次变动写入流水，同一个请求重复提交只入账一次 |
| 余额控制 | 余额用完后，LiteLLM 直接拒绝该用户的请求 |
| 价格自动同步 | 默认每天从 LiteLLM 官方价格表更新，并记录哪些模型的价格变了 |

官方网页端 `/ui` 已停用，访问会跳转到 `/loom/`。设置环境变量 `LOOM_KEEP_UPSTREAM_UI=true` 可以恢复。

## 部署

```bash
cp loom/deploy/.env.example loom/deploy/.env   # 填好里面的密钥和密码
docker compose -f loom/deploy/docker-compose.yml up -d --build
```

打开 <http://localhost:4000/loom/>，用 `.env` 里的 `UI_USERNAME` 和 `UI_PASSWORD` 登录。

镜像以 LiteLLM 官方发布版为底，只加入 `loom/` 的代码。仓库里 `litellm/` 的源码不会进入镜像，所以直接改那里不会生效。

## 余额怎么算

可用余额 = `LiteLLM_UserTable.max_budget` − `spend`。充值会提高 `max_budget`，花费由 LiteLLM 计入 `spend`。`max_budget` 为空表示不限额度。

需要知道的边界：

- 余额大于 0 时，请求就能开始。最后一次请求的花费可能超过剩余余额，所以余额可能略低于 0。
- LiteLLM 会为进行中的请求预留费用。请求没有写 `max_tokens` 时按模型的最大输出预留，余额很少的用户能同时发起的请求会变少。
- 没有绑定用户的密钥不受余额限制，没有价格的模型不扣余额。管理员概览页会列出它们。
- 团队密钥要受用户余额限制，必须在代理配置里设置 `apply_user_budget_to_team_keys: true`。`deploy/proxy.yaml` 已经设置。
- 不要用 LiteLLM 的接口给用户设置 `max_budget` 或 `budget_duration`，那样会绕过流水。

## 升级 LiteLLM

1. 修改 `deploy/Dockerfile` 里的 `LITELLM_VERSION`。建议跟每周的稳定版。
2. 运行 `loom` 工作流，或按下面的步骤在本地跑测试。
3. 测试失败时，先看 `server/loom_server/upstream.py` 和 `web/src/lib/data.ts`。所有对 LiteLLM 内部和接口的依赖都集中在这两个文件。

仓库里的上游源码可以随时从上游合并。Loom 只改了上游两个工作流里的各一行，冲突时按 [PATCHES.md](PATCHES.md) 处理：

```bash
git fetch https://github.com/BerriAI/litellm.git main
git merge FETCH_HEAD
```

## 本地开发

需要 Python 3.10 以上、Node 22 和 Postgres。下面的命令都从仓库根目录运行。

```bash
uv venv && source .venv/bin/activate
uv pip install "litellm[proxy,extra_proxy]==1.116.0" pytest ruff
prisma generate --schema "$(python -c 'import litellm, pathlib; print(pathlib.Path(litellm.__file__).parent / "proxy/schema.prisma")')"
npm --prefix loom/web ci && npm --prefix loom/web run build

cd loom/server   # 避免仓库里的 litellm 源码盖过安装的版本
export PYTHONPATH=$PWD LITELLM_WORKER_STARTUP_HOOKS=loom_server.hook:install
export DATABASE_URL=... LITELLM_MASTER_KEY=... LITELLM_SALT_KEY=... UI_USERNAME=... UI_PASSWORD=...
litellm --config ../deploy/proxy.yaml --port 4000
```

改前端时另开一个终端运行 `npm --prefix loom/web run dev`，打开它给出的地址加 `/loom/`，接口请求会转发到 4000 端口。

测试：

```bash
npm --prefix loom/web test                # 前端单元测试
cd loom/server && python -m pytest        # 设置 LOOM_URL、LOOM_MASTER_KEY、LOOM_TEST_MODEL、DATABASE_URL 后包含接口测试
npm --prefix loom/web run test:browser    # 两个控制台的浏览器全流程，变量见 loom/web/e2e/console.mjs
```

接口测试会新建并删除测试用户，还会改价格记录，只能对测试环境运行。
