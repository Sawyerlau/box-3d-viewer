# 盒子6视图转3D模型工具

一个基于 React + Three.js 的 3D 盒子模型生成工具，通过上传盒子的6个面视图（前、后、左、右、顶、底），自动生成带纹理的 3D 盒子模型，并支持实时预览和尺寸调整。

## ✨ 功能特点

- 🎨 **6视图纹理映射**：支持为盒子的6个面分别上传不同的纹理图片
- 🔧 **自定义尺寸**：手动设置盒子的长、宽、高尺寸（单位：mm）
- 📱 **实时3D预览**：上传图片后实时生成并预览 3D 盒子模型
- 🎯 **交互式控制**：支持鼠标拖拽旋转、缩放和平移查看模型
- 🎨 **纹理属性配置**：支持自定义每个面的纹理旋转角度和水平翻转
- 📊 **直观的上传界面**：清晰的6面上传面板，带有进度指示
- 💡 **智能光照系统**：多光源配置，提升3D模型的视觉效果
- 🌐 **跨域支持**：后端服务支持跨域请求，确保前端正常访问
- 📥 **导出 glTF 模型**：支持导出带纹理和灯光的 glTF 格式 3D 模型
- 🔄 **纹理变换控制**：导出时自动重置纹理变换，确保模型兼容性
- ⏱️ **智能提示**：尺寸更新提示使用防抖，避免频繁打扰用户

## 🛠 技术栈

### 前端
- React 19.2.3
- Three.js（通过 @react-three/fiber 和 @react-three/drei）
- Ant Design 6.2.0
- Axios

### 后端
- Python 3.x
- FastAPI
- OpenCV（用于图像处理）

## 📁 项目结构

```
box-3d-viewer/
├── src/             # 前端源代码
│   ├── App.js       # 主应用组件
│   ├── App.css      # 样式文件
│   └── index.js     # 应用入口
├── main.py          # 后端服务
├── uploads/         # 上传文件存储目录
├── public/          # 静态资源
├── package.json     # 前端依赖配置
└── README.md        # 项目说明文档
```

## 🚀 快速开始

### 1. 创建并激活虚拟环境

```bash
# 创建虚拟环境
python -m venv venv

# 激活虚拟环境（Windows）
venv\Scripts\activate

# 激活虚拟环境（Linux/Mac）
# source venv/bin/activate
```

### 2. 安装依赖

```bash
# 安装前端依赖
npm install

# 安装后端依赖
pip install fastapi uvicorn opencv-python numpy python-multipart
```

### 3. 启动服务

```bash
# 启动前端开发服务器
npm start

# 启动后端服务（在另一个终端，确保虚拟环境已激活）
uvicorn main:app --reload --port 8000
```

### 4. 访问应用

前端应用：http://localhost:3000
后端API：http://localhost:8000

## 📖 使用指南

1. **设置盒子尺寸**：在上传面板中输入盒子的长度、宽度和高度（单位：mm）
2. **上传6视图图片**：点击对应面的"点击上传"按钮，选择要上传的图片
3. **生成3D模型**：点击"生成3D模型"按钮，系统会处理上传的图片并生成3D模型
4. **查看和交互**：在3D预览区域，使用鼠标进行以下操作：
   - 拖拽：旋转模型
   - 滚轮：缩放模型
   - 按住Shift键拖拽：平移模型
5. **调整显示选项**：可以开启/关闭面标签和坐标网格显示
6. **导出模型**：点击"下载 glTF-Embedded"按钮，导出当前3D模型为 glTF 格式文件

## ⚙️ 核心配置

### 纹理旋转和翻转配置

在 `src/App.js` 文件中，您可以通过修改以下配置来调整每个面的纹理属性：

```javascript
// 1. 旋转角度配置（单位：度）
const GLOBAL_TEXTURE_ROTATION = {
  front: 0,    // 前面旋转角度
  back: 0,      // 后面旋转角度
  left: 0,      // 左面旋转角度
  right: 0,     // 右面旋转角度
  top: 0,       // 顶面旋转角度
  bottom: 0      // 底面旋转角度
};

// 2. 水平翻转配置（true=翻转，false=不翻转）
const GLOBAL_TEXTURE_FLIP_X = {
  front: false,  // 前面是否水平翻转
  back: false,   // 后面是否水平翻转
  left: false,   // 左面是否水平翻转
  right: false,  // 右面是否水平翻转
  top: false,    // 顶面是否水平翻转
  bottom: false  // 底面是否水平翻转
};
```

### 导出配置

导出功能会自动处理以下内容：
- **纹理变换**：导出时临时重置纹理变换（offset、rotation、scale），导出后恢复
- **灯光导出**：自动将场景中的灯光导出为 `KHR_lights_punctual` 扩展
- **材质属性**：导出为实心材质（transparent: false）
- **防抖提示**：尺寸更新提示使用 500ms 防抖，避免频繁打扰用户

## 🔍 常见问题

### 1. 后端服务启动失败
- 检查是否安装了所有必要的Python依赖
- 确保端口8000未被其他程序占用

### 2. 图片上传失败
- 检查图片格式是否正确（支持常见图片格式如JPG、PNG等）
- 确保图片大小适中，避免过大的图片导致上传超时

### 3. 3D模型显示异常
- 检查是否上传了所有6个面的图片
- 确保后端服务正常运行
- 尝试调整纹理旋转角度和翻转设置

### 4. 纹理显示不正确
- 调整对应面的旋转角度和水平翻转设置
- 检查图片分辨率是否适合作为纹理使用

## 🤝 贡献指南

1. Fork 本仓库
2. 创建新的分支（`git checkout -b feature/your-feature`）
3. 提交你的更改（`git commit -m 'Add some feature'`）
4. 推送到分支（`git push origin feature/your-feature`）
5. 开启 Pull Request

## 📄 许可证

本项目采用 MIT 许可证 - 详情请参阅 [LICENSE](LICENSE) 文件

## 📞 联系我们

如有问题或建议，请通过以下方式联系：
- 邮箱：sawyerjan14@163.com
- gitee：[SawyerJan14](https://gitee.com/SawyerJan14)

---

**享受创建3D盒子模型的乐趣！** 🎉