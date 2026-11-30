# 宇航员模型来源记录

> 换模型时把新文件放进本目录、更新 `src/assets/data/astronaut.json`
> 里的 `source` 字段；若新模型几何/压缩方式不同，加载参数
> （缩放、居中、旋转、Draco）要在 `src/utils/astronautModel.ts`
> 里同步改，不要改组件。

## 当前模型

- **文件**：`Astronaut.glb`（1,842,340 字节，SHA-256 见下）
- **来源**：mint.gg，模型页 "White Astronaut Space Suit"（2026-11-24
  发布，Mint Modeler 生成）
- **来源页**：https://mint.gg/free-3d-models/white-astronaut-space-suit
- **SHA-256**：`dcc79c0909d342ad6abb39be70dd93ed30a2e59eb13f211d504bab34e731dbd6`
- **授权**：CC0 1.0 Universal——来源页明示 "Free under CC0 1.0: no
  account, no attribution, commercial use allowed"，无需署名、可商用、
  可改编、可再分发。站内仍留一行来源（`astronaut.json` 的 `source`
  字段），不作署名义务。
- **模型参数**：单网格、19,906 三角、1 材质、3 张贴图内嵌、无动画、
  无骨架；世界包围盒 0.905 × 1.912 × 0.628（Y-up），原点在模型中心
  （脚底 y ≈ -0.957），加载时按包围盒居中、不旋转、按 1.9 世界单位
  高缩放（约 0.994）。
- **几何压缩**：无 `KHR_draco_mesh_compression`、无 transmission，不用
  DRACOLoader、不用清 transmission。`public/draco/` 的解码器文件
  仍留在站内（取自 three 依赖自带的 `examples/jsm/libs/draco/`，MIT
  协议，未改动），当前模型不用，将来换回 Draco 模型时再启用。

## 历史模型

- **NASA 3D Resources 官方 Astronaut.glb**（762,988 字节，SHA-256
  `d18c141410542b935113d1c25a9271d90c40d44015a64295b7b68a30f0ce2820`，
  公有领域）：2026-11-27 至 2026-11-30 在用，因外观被否（金色面罩
  在站内灯光下洗成肤色、整体又平又灰）于 2026-11-30 换为 Mint。
  备份在 `~/workspace/personal-site-mint-swap/backup/
  Astronaut-nasa-original.glb`。其根节点自带 -90° X 旋转、长轴约
  74 单位、须配 DRACOLoader——这些都是该模型个例，不要套用到
  别的模型上。

## 红线

- 绝对不要用 Lusion 的宇航员/人物模型（`port/assets/models/about/`
  下的 `person.buf` / `person_idle.buf` 等）——那是 Lusion 的商业资产，
  本站一件都没有拿。
- 换模型时同样核对新模型的授权（可商用、来源可查），并同步更新本文件
  与 `astronaut.json` 的 `source` 字段；授权核实不了就走程序化几何，
  不要用来源不明的模型。
