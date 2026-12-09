import {
  Activity,
  Binary,
  Bold,
  Calendar,
  CheckCircle2,
  ChevronsUpDown,
  Clock,
  Code,
  Columns2,
  Database,
  FlipHorizontal2,
  GalleryHorizontalEnd,
  GitGraph,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Italic,
  Layers,
  LayoutGrid,
  LayoutPanelTop,
  Link,
  List,
  ListOrdered,
  Minus,
  Network,
  PieChart,
  Quote,
  Route,
  Strikethrough,
  Underline,
  Workflow,
  type LucideIcon,
} from "lucide-react";

export interface ToolbarInsertTool {
  icon: LucideIcon;
  label: string;
  prefix: string;
  suffix: string;
  placeholder: string;
}

export interface MermaidTemplate {
  icon: LucideIcon;
  label: string;
  code: string;
}

export const mermaidPrimaryTemplates: MermaidTemplate[] = [
  {
    icon: Workflow,
    label: "流程图",
    code: `graph TD
    A[开始] --> B{判断}
    B -- 是 --> C[执行操作]
    B -- 否 --> D[结束]
    C --> D`,
  },
  {
    icon: Clock,
    label: "时序图",
    code: `sequenceDiagram
    participant Alice
    participant Bob
    Alice->>Bob: Hello Bob, how are you?
    Bob-->>Alice: I am good thanks!
    Bob->>John: Hello John!`,
  },
  {
    icon: Network,
    label: "类图",
    code: `classDiagram
    class Animal {
        +String name
        +void eat()
    }
    class Duck {
        +void swim()
    }
    Animal <|-- Duck`,
  },
  {
    icon: GitGraph,
    label: "甘特图",
    code: `gantt
    title 项目开发计划
    dateFormat  YYYY-MM-DD
    section 设计
    需求分析       :a1, 2024-01-01, 3d
    原型设计       :after a1, 5d
    section 开发
    前端开发       :2024-01-10, 10d
    后端开发       :2024-01-10, 10d`,
  },
  {
    icon: Binary,
    label: "思维导图",
    code: `mindmap
  root((思维导图))
    主题一
      子节点 A
      子节点 B
    主题二
      子节点 C`,
  },
  {
    icon: PieChart,
    label: "饼图",
    code: `pie title 市场份额
    "产品 A" : 40
    "产品 B" : 30
    "产品 C" : 20
    "其他" : 10`,
  },
];

export const mermaidMoreTemplates: MermaidTemplate[] = [
  {
    icon: Activity,
    label: "状态图",
    code: `stateDiagram-v2
    [*] --> 空闲
    空闲 --> 处理中: 触发
    处理中 --> 完成: 成功
    处理中 --> 失败: 异常
    失败 --> 空闲
    完成 --> [*]`,
  },
  {
    icon: Database,
    label: "ER 图",
    code: `erDiagram
    USER ||--o{ ORDER : places
    USER {
        int id
        string name
    }
    ORDER {
        int id
        string status
    }`,
  },
  {
    icon: Calendar,
    label: "时间线",
    code: `timeline
    title 项目里程碑
    2024-01-01 : 立项
    2024-02-15 : 原型完成
    2024-03-20 : 开发完成
    2024-04-01 : 上线`,
  },
  {
    icon: Route,
    label: "用户旅程",
    code: `journey
    title 用户旅程
    section 认知
      了解产品: 5: 用户
    section 转化
      试用: 4: 用户
      购买: 3: 用户`,
  },
];

export const textFormatTools: ToolbarInsertTool[] = [
  {
    icon: Bold,
    label: "粗体",
    prefix: "**",
    suffix: "**",
    placeholder: "粗体文字",
  },
  {
    icon: Italic,
    label: "斜体",
    prefix: "*",
    suffix: "*",
    placeholder: "斜体文字",
  },
  {
    icon: Underline,
    label: "下划线",
    prefix: "++",
    suffix: "++",
    placeholder: "下划线文字",
  },
  {
    icon: Strikethrough,
    label: "删除线",
    prefix: "~~",
    suffix: "~~",
    placeholder: "删除文字",
  },
];

export const headingOptions: ToolbarInsertTool[] = [
  {
    icon: Heading1,
    label: "一级标题",
    prefix: "# ",
    suffix: "",
    placeholder: "标题",
  },
  {
    icon: Heading2,
    label: "二级标题",
    prefix: "## ",
    suffix: "",
    placeholder: "标题",
  },
  {
    icon: Heading3,
    label: "三级标题",
    prefix: "### ",
    suffix: "",
    placeholder: "标题",
  },
  {
    icon: Heading4,
    label: "四级标题",
    prefix: "#### ",
    suffix: "",
    placeholder: "标题",
  },
];

export const listOptions: ToolbarInsertTool[] = [
  {
    icon: List,
    label: "无序列表",
    prefix: "- ",
    suffix: "",
    placeholder: "列表项",
  },
  {
    icon: ListOrdered,
    label: "有序列表",
    prefix: "1. ",
    suffix: "",
    placeholder: "列表项",
  },
];

export const blockTools: ToolbarInsertTool[] = [
  {
    icon: Quote,
    label: "引用",
    prefix: "> ",
    suffix: "",
    placeholder: "引用文字",
  },
  {
    icon: Code,
    label: "代码块",
    prefix: "```\n",
    suffix: "\n```",
    placeholder: "代码",
  },
  {
    icon: Link,
    label: "链接",
    prefix: "[",
    suffix: "](url)",
    placeholder: "链接文字",
  },
  {
    icon: Minus,
    label: "分割线",
    prefix: "\n---\n",
    suffix: "",
    placeholder: "",
  },
];

// 图片排版模板集合（均基于 ::: 容器，微信原生兼容）
export const imageLayoutTemplates: ToolbarInsertTool[] = [
  {
    icon: GalleryHorizontalEnd,
    label: "横滑图组",
    prefix: "\n::: image-slider\n",
    suffix: "\n:::\n",
    placeholder:
      "![图片1](https://img.wemd.app/example.jpg)\n![图片2](https://img.wemd.app/example.jpg)",
  },
  {
    icon: Columns2,
    label: "双图并排",
    prefix: "\n::: image-2col\n",
    suffix: "\n:::\n",
    placeholder:
      "![图注1](https://img.wemd.app/example.jpg)\n![图注2](https://img.wemd.app/example.jpg)",
  },
  {
    icon: LayoutGrid,
    label: "三图网格",
    prefix: "\n::: image-3col\n",
    suffix: "\n:::\n",
    placeholder:
      "![图片1](https://img.wemd.app/example.jpg)\n![图片2](https://img.wemd.app/example.jpg)\n![图片3](https://img.wemd.app/example.jpg)",
  },
  {
    icon: LayoutPanelTop,
    label: "1大2小拼图",
    prefix: "\n::: image-hero\n",
    suffix: "\n:::\n",
    placeholder:
      "![主图说明](https://img.wemd.app/example.jpg)\n![细节1](https://img.wemd.app/example.jpg)\n![细节2](https://img.wemd.app/example.jpg)",
  },
];

// 互动动效快捷模板（纯 SVG SMIL，微信原生兼容）
export const svgMotionTemplates: ToolbarInsertTool[] = [
  {
    icon: ChevronsUpDown,
    label: "点击展开",
    prefix: "\n::: click-expand\n",
    suffix: "\n:::\n",
    placeholder:
      "![封面](https://img.wemd.app/example.jpg)\n![展开图](https://wemd.app/og-image.png)",
  },
  {
    icon: Layers,
    label: "点击切换",
    prefix: "\n::: click-switch\n",
    suffix: "\n:::\n",
    placeholder:
      "![图1](https://img.wemd.app/example.jpg)\n![图2](https://wemd.app/og-image.png)",
  },
  {
    icon: FlipHorizontal2,
    label: "点击翻卡",
    prefix: "\n::: click-flip\n",
    suffix: "\n:::\n",
    placeholder:
      "- 正面文案 1 | 背面标题 | 翻开后显示的详细说明。\n- 正面文案 2 | 背面标题 | 支持独立翻开，也可在末尾加 | 角标文字 自定义角标。",
  },
  {
    icon: CheckCircle2,
    label: "互动问答",
    prefix: "\n::: click-quiz 你的问题？\n",
    suffix: "\n:::\n",
    placeholder:
      "- [ ] 选项 A | 点击后显示的反馈\n- [x] 选项 B | 点击后显示的反馈",
  },
];
