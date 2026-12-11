# 宇航员模型来源记录

> 换模型时把新文件放进本目录、更新 `src/assets/data/astronaut.json`
> 里的 `source` 字段；若新模型几何/压缩方式不同，加载参数
> （缩放、居中、旋转、Draco）要在 `src/utils/astronautModel.ts`
> 里同步改，不要改组件。

## 当前模型（2026-12-11 换装）

- **文件**：`replica/` 下 7 件 `.buf`（`astronaut_helmet` /
  `astronaut_helmet_glass` / `astronaut_glove_shoes` /
  `astronaut_wearpack` / `astronaut_in_animation` /
  `astronaut_out_animation` / `astronaut_animations`）+ 贴图
  `public/textures/tunnels/astronaut/`（9 张 webp + `face.png`）
  + 共享贴图 `public/textures/tunnels/earth.webp` /
  `white_matcap.jpg`。
- **来源**：Lusion 复刻版（`~/workspace/lusion-rebuild/mirror/assets/`，
  原取自 lusion.co/assets），即 Lusion 原资产。
- **授权**：**无授权**。2026-12-11 13:54 佘杰已知情确认使用（公开站
  有侵权/下架风险已当面告知），此决定仅针对该宇航员资产，不扩展
  到其他 Lusion 资产。站内 `astronaut.json` 的 `source` 字段如实写
  明“无授权，仅本站使用”，不伪装成自有或 CC0。
- **模型参数**：4 几何部件 + 胸前卡片平面，合计 9,515 顶点；
  53 骨骼；288 帧骨骼循环 + in/out 各 100 帧根动画；包围盒
  1.289 × 1.86 × 0.501（Y-up），原点在脚底附近。加载层见
  `src/utils/replicaBuf.ts`（`.buf` 解包）与
  `src/utils/astronautModel.ts`（SkinnedMesh rig + matcap 材质）。

## 历史模型

- **Mint "White Astronaut Space Suit"**（CC0 1.0 Universal，1,842,340
  字节，SHA-256
  `dcc79c0909d342ad6abb39be70dd93ed30a2e59eb13f211d504bab34e731dbd6`）：
  2026-11-30 至 2026-12-11 在用，单网格、无骨骼。2026-12-11 换为
  复刻版模型后，主模型位置的 `Astronaut.glb` 已删除；备份在
  `~/workspace/personal-site-mint-swap/backup/Astronaut-mint.glb`
  （md5 `b67478442f3ca96fc1cf932fd8c8e763`，与原文件一致），仓库内
  不保留 Mint 作回退（不让 1.8MB 死文件进构建产物）。
- **NASA 3D Resources 官方 Astronaut.glb**（762,988 字节，SHA-256
  `d18c141410542b935113d1c25a9271d90c40d44015a64295b7b68a30f0ce2820`，
  公有领域）：2026-11-27 至 2026-11-30 在用，因外观被否（金色面罩
  在站内灯光下洗成肤色、整体又平又灰）于 2026-11-30 换为 Mint。
  备份在 `~/workspace/personal-site-mint-swap/backup/
  Astronaut-nasa-original.glb`。其根节点自带 -90° X 旋转、长轴约
  74 单位、须配 DRACOLoader——这些都是该模型个例，不要套用到
  别的模型上。

## 红线

- 除本次佘杰已知情确认的宇航员资产外，绝对不要用 Lusion 的其他
  模型/项目图/字体/音乐/文案（`port/assets/models/about/` 下的
  `person.buf` / `person_idle.buf` 等）——那是 Lusion 的商业资产，
  本站一件都没有拿。
- 换模型时同样核对新模型的授权（可商用、来源可查），并同步更新本文件
  与 `astronaut.json` 的 `source` 字段；授权核实不了就走程序化几何，
  不要用来源不明的模型。
