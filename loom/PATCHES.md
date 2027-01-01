# 改动过的上游文件

`loom/` 以外的每一处改动都要登记在这里。`loom/scripts/check_upstream.py` 会核对这张表，漏登记就报错。

能在 `loom/` 里实现的功能，不要改上游文件。

| 文件 | 改动 | 同步上游时的处理 |
| --- | --- | --- |
| `.github/workflows/loom.yml` | 新增文件，Loom 的自动测试 | 上游没有这个文件，不会冲突 |
| `.github/workflows/root-entry-limit.yml` | 根目录上限从 15 改为 16，多出的一项是 `loom/` | 取上游版本，再把上限改成上游的数字加 1 |
| `.github/workflows/test-terraform-provider.yml` | `pull_request.paths` 增加 `loom/server/**`，上游测试要求所有接口文件都触发这项检查 | 取上游版本，再把这一行加回去 |
