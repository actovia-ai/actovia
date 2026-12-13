# 聊天长列表的滚动与性能

适用范围包括 Actovia Desktop、Actovia iOS 和 Hikki AI 的聊天详情。三个客户端可以共享滚动行为和验收用例，各自沿用平台的布局与滚动机制。

## 从 shadcn Message Scroller 提取的做法

Message Scroller 把滚动行为放在 viewport 层。开启会话、发送新一轮、跟随流式输出、向上加载和跳到指定消息都是独立的触发事件。调用方保留消息、工具卡片、分支和网络请求。这个边界适合 Actovia 已有的按 run 分组、历史分页和搜索定位。 [shadcn Message Scroller](https://ui.shadcn.com/docs/components/base/message-scroller)

shadcn 的默认条目使用 `content-visibility: auto` 和 `contain-intrinsic-size`。浏览器可以跳过远处条目的部分布局与绘制，DOM 仍然支持查找、复制和定位。窗口化是另一个可选层，文档给出的示例由 TanStack Virtual 管理挂载范围和尺寸。引入窗口化的代价包括尺寸估算修正、从未挂载位置定位以及交互组件的重新挂载。 [shadcn 性能与虚拟化](https://ui.shadcn.com/docs/components/base/message-scroller#performance)

## Actovia Desktop 的改动

现有分页保留了搜索命中、消息导航和 Artifact 焦点。此次先优化右侧消息导航。导航缓存问题节点的顺序，在每个动画帧至多做一次位置计算，用二分查找定位经过阅读线的最后一个问题。转录或视口尺寸变化都会重新计算，只有当前问题变化才更新高亮。向上加载和流式消息继续使用各自原有的滚动规则。浏览器回归测试用 140 轮对话覆盖跳转和位置读取次数。

后续如需减少离屏绘制，可以先在真实慢设备上测量已完成的纯文本行，再尝试用已知尺寸推迟离屏布局。采纳前须验证搜索定位、键盘焦点、动态内容和用户回看。实际瓶颈若是常驻节点内存，再独立评估窗口化及状态迁移成本。

## SwiftUI 实现顺序

1. **稳定的消息身份。** 用 `ScrollView`、`LazyVStack` 和显式 `scrollTargetLayout()`。一个 `ForEach` 元素对应一个固定的外层消息行，以持久化的消息 ID 或 run 与角色作键。工具结果、图片和表格放在行内部。SwiftUI 会估算离屏视图高度，稳定的行结构有利于按 ID 查找和程序化滚动。 [Apple 的 Lazy Stack 实现说明](https://developer.apple.com/videos/play/wwdc2026/321/)
2. **用滚动意图驱动定位。** `ScrollPosition` 保存程序化导航目标。首次打开普通会话时定位到末端，搜索入口则先加载命中的 run，再定位并标记命中的文本。明确区分初始化、用户拖动、显式返回底部和向上加载。只有初始化或用户明确操作才设置导航目标。 [Apple ScrollPosition](https://developer.apple.com/documentation/swiftui/scrollposition)
3. **把可见性变化压缩成离散事件。** 在末端加一个稳定的标记，使用 `onScrollVisibilityChange` 更新是否靠近末端，导航需要多行信息时用 `onScrollTargetVisibilityChange`。进入或离开边界时更新状态，避免把每次绝对 offset 变化广播给整棵消息树。键盘、搜索、选择文字和上滑都代表当前阅读位置有优先级。 [Apple 的可见性与高度估算示例](https://developer.apple.com/videos/play/wwdc2026/321/)
4. **向上翻页保存可见锚点。** 记录最上方可见消息的 ID 和它与视口的相对位置，头部插入后还原锚点。单次搜索加载与分页请求应去重。图片、代码高亮和工具卡片随后改变高度时，补偿只在用户尚未开始滚动的情况下执行。用 ID 复原比依赖整个 `LazyVStack` 的估算高度稳定。 [Apple 的程序化滚动说明](https://developer.apple.com/videos/play/wwdc2026/321/)
5. **把耗时内容状态放在行的生命周期之外。** 以会话和 Artifact ID 缓存已准备的结果与高度。第一次接近视口时才启动 `WKWebView` 或读取文档，移出视口时暂停可暂停的工作，回到视口时复用实例。设置会话内缓存上限并定义内存压力下的回收行为。交互控件的选择值也用稳定 ID 保存。Lazy stack 有预取和回收窗口，单独依赖 `onAppear` 容易重复初始化。 [Apple 的预取与视图状态说明](https://developer.apple.com/videos/play/wwdc2026/321/)

## 回归与采样

| 场景                               | 验收                                                     |
| ---------------------------------- | -------------------------------------------------------- |
| 打开历史，末尾包含图片或 Artifact  | 完成首屏布局后仍在末端。                                 |
| 第一次向上滑动或拖动时回复继续变长 | 保住正在读的内容，允许显式返回末端。                     |
| 从搜索跳到第 3 页以上的命中        | 定位正确的消息和文本，之后的布局变化与用户手势互不抢占。 |
| 在视口顶部触发分页                 | 插入前后的锚点保持在同一位置。                           |
| 滑出并滑回已经渲染的 Artifact      | 在缓存生命周期内保留交互状态，初始化计数仍为一次。       |
| 点击消息导航并继续滚动             | 高亮跟随阅读位置，键盘与辅助技术可识别当前条目。         |

浏览器用 Performance trace 对比每帧布局读取、长帧和已挂载节点数。iOS 用真机 Release 构建，在 Instruments 的 SwiftUI、Time Profiler 和 Hitches 模板采样。分别记录打开历史、流式回复中滑动、分页、搜索跳转以及再次进入 Artifact 的时间。用同一份 50、200、1,000 轮的混合内容复测，保持设备、窗口宽度和数据一致，再判断需不需要窗口化。
