import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Upload, Button, Input, Form, Card, Typography, Progress, message, Checkbox } from 'antd';
import { UploadOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import axios from 'axios';
import './App.css';

const { Title, Text } = Typography;

// ========== 核心配置入口：直接修改这里的数值即可控制所有面的贴图属性 ==========
// 1. 旋转角度配置（单位：度）
const GLOBAL_TEXTURE_ROTATION = {
  front: 180,    // 前面旋转角度
  back: 180,     // 后面旋转角度
  left: 180,     // 左面旋转角度
  right: 180,    // 右面旋转角度
  top: 180,      // 顶面旋转角度
  bottom: 180    // 底面旋转角度
};

// 2. 水平翻转配置（true=翻转，false=不翻转）
const GLOBAL_TEXTURE_FLIP_X = {
  front: true,  // 前面是否水平翻转
  back: true,   // 后面是否水平翻转
  left: true,   // 左面是否水平翻转
  right: true,  // 右面是否水平翻转
  top: true,    // 顶面是否水平翻转
  bottom: true  // 底面是否水平翻转
};

const BOX_FACES = [
  { type: 'front', label: '前', dir: [0, 0, 1], rotation: [0, 0, 0], color: '#40a9ff' },
  { type: 'back', label: '后', dir: [0, 0, -1], rotation: [0, Math.PI, 0], color: '#ff7a45' },
  { type: 'left', label: '左', dir: [-1, 0, 0], rotation: [0, -Math.PI/2, 0], color: '#52c41a' },
  { type: 'right', label: '右', dir: [1, 0, 0], rotation: [0, Math.PI/2, 0], color: '#faad14' },
  { type: 'top', label: '顶', dir: [0, 1, 0], rotation: [Math.PI/2, 0, 0], color: '#f5222d' },
  { type: 'bottom', label: '底', dir: [0, -1, 0], rotation: [-Math.PI/2, 0, 0], color: '#722ed1' },
];

// 重构Box组件，支持旋转+水平翻转配置
const Box = ({ dimensions, textureUrls }) => {
  // 跟踪纹理加载状态
  const [loadedTextures, setLoadedTextures] = useState({});
  
  // 监听textureUrls变化，重新加载纹理
  useEffect(() => {
    const loadAllTextures = async () => {
      const textures = {};
      const loader = new THREE.TextureLoader();
      
      // 设置跨域属性（关键：解决跨域加载纹理问题）
      loader.setCrossOrigin('anonymous');
      
      // 遍历所有贴图URL，异步加载
      for (const [type, url] of Object.entries(textureUrls)) {
        if (!url) continue;
        
        console.log(`[开始加载] ${type}面纹理，URL: ${url}`);
        
        try {
          // 直接使用后端返回的URL，不需要解码
          const fullUrl = url.startsWith('http') ? url : `http://localhost:8000${url}`;
          console.log(`[完整URL] ${fullUrl}`);
          
          // 等待纹理加载完成
          const texture = await new Promise((resolve, reject) => {
            loader.load(
              fullUrl,
              (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.flipY = false; // 保持原有垂直不翻转
                
                // 1. 旋转配置：设置旋转中心 + 应用旋转角度
                tex.center.set(0.5, 0.5); // 旋转中心（必须）
                if (GLOBAL_TEXTURE_ROTATION[type] !== undefined) {
                  tex.rotation = THREE.MathUtils.degToRad(GLOBAL_TEXTURE_ROTATION[type]);
                }
                
                // 2. 水平翻转配置：通过repeat.x控制水平翻转
                if (GLOBAL_TEXTURE_FLIP_X[type]) {
                  tex.repeat.x = -1; // x轴重复值设为-1 = 水平翻转
                  // 翻转后需要调整偏移，避免纹理错位
                  tex.offset.x = 1;
                } else {
                  tex.repeat.x = 1;  // 恢复正常
                  tex.offset.x = 0;
                }
                
                tex.needsUpdate = true;
                console.log(`[加载成功] ${type}面纹理（旋转${GLOBAL_TEXTURE_ROTATION[type]}度，水平翻转: ${GLOBAL_TEXTURE_FLIP_X[type]}`);
                resolve(tex);
              },
              (xhr) => console.log(`加载${type}纹理: ${(xhr.loaded / xhr.total * 100).toFixed(1)}%`),
              (err) => {
                console.error(`[加载失败] ${type}面纹理:`, err);
                reject(`加载${type}纹理失败: ${err.message || err}`)
              }
            );
          });
          textures[type] = texture;
        } catch (error) {
          console.error(`[纹理加载错误] ${type}:`, error);
          // 加载失败时置空，使用默认颜色
          textures[type] = null;
        }
      }
      
      console.log('[所有纹理加载完成]', textures);
      setLoadedTextures(textures);
    };
    
    // 只有当存在有效URL时才加载
    if (Object.values(textureUrls).some(url => !!url)) {
      loadAllTextures();
    } else {
      setLoadedTextures({});
    }
  }, [textureUrls]);

  // 构建多材质数组（应用旋转+翻转配置）
  const materials = useMemo(() => {
  const faceOrder = ['right', 'left', 'top', 'bottom', 'front', 'back'];
  const defaultColors = {
    right: '#faad14', left: '#52c41a', top: '#f5222d',
    bottom: '#722ed1', front: '#40a9ff', back: '#ff7a45'
  };

  return faceOrder.map(face => {
    const hasTexture = loadedTextures[face] !== undefined && loadedTextures[face] !== null;
    
    if (hasTexture) {
      const texture = loadedTextures[face];
      
      // 1. 应用旋转
      if (GLOBAL_TEXTURE_ROTATION[face] !== undefined) {
        texture.rotation = THREE.MathUtils.degToRad(GLOBAL_TEXTURE_ROTATION[face]);
      }

      // 2. 应用水平翻转（修复错乱的核心逻辑）
      if (GLOBAL_TEXTURE_FLIP_X[face]) {
        texture.wrapS = THREE.RepeatWrapping; // 确保包裹模式正确
        texture.repeat.x = -1;                // X轴翻转
        texture.offset.x = 1;                 // 【关键修复】偏移X轴，否则图片会显示为边缘像素（透明/黑边）
      } else {
        texture.repeat.x = 1;
        texture.offset.x = 0;
      }

      texture.needsUpdate = true;

      return new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.3,
        metalness: 0.2,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 1.0
      });
    } else {
      return new THREE.MeshStandardMaterial({
        color: defaultColors[face],
        roughness: 0.3,
        metalness: 0.2,
        side: THREE.DoubleSide
      });
    }
  });
}, [loadedTextures]);

  // 计算盒子尺寸（将 mm 转换为 Three.js 单位，除以 1000 转换为米）
  const boxSize = useMemo(() => [
    dimensions.length / 1000,     // x轴（左右方向，length）
    dimensions.height / 1000,     // y轴（上下方向，height）
    dimensions.width / 1000       // z轴（前后方向，width）
  ], [dimensions]);

  return (
    <mesh 
      position={[0, 0, 0]}
      castShadow
      receiveShadow
      renderOrder={0} 
    >
      <boxGeometry args={boxSize} />
      {/* 挂载多材质到对应面 */}
      {materials.map((material, index) => (
        <meshStandardMaterial 
          key={`material-${index}`}
          attach={`material-${index}`}
          {...material}
        />
      ))}
    </mesh>
  );
};

function App() {
  const [fileList, setFileList] = useState({
    front: null, back: null, left: null, right: null, top: null, bottom: null
  });
  const [dimensions, setDimensions] = useState({ length: 100, width: 60, height: 100 });
  const [loading, setLoading] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(true);
  const [textureUrls, setTextureUrls] = useState({
    front: null, back: null, left: null, right: null, top: null, bottom: null
  });
  const [showFaceLabels, setShowFaceLabels] = useState(true); // 面标签显示控制
  const [showGrid, setShowGrid] = useState(true); // 坐标网格显示控制
  const canvasRef = useRef(null);

  // 计算盒子尺寸（和Box组件保持完全一致）
  const boxSize = useMemo(() => [
    dimensions.length / 1000,     // x轴（左右方向，length）
    dimensions.height / 1000,     // y轴（上下方向，height）
    dimensions.width / 1000       // z轴（前后方向，width）
  ], [dimensions]);

  // 尺寸更新提示
  useEffect(() => {
    if (previewVisible && dimensions.length > 0) {
      message.success(`3D盒子已更新：长${dimensions.length}mm × 宽${dimensions.width}mm × 高${dimensions.height}mm`);
    }
  }, [dimensions, previewVisible]);

  // 处理文件上传
  const handleFileChange = (type, file) => {
    console.log(`[文件上传] ${type}:`, file.name);
    setFileList(prev => ({ ...prev, [type]: file }));
    message.success(`${type}面图片上传成功`);
  };

  // 重置单个面的上传状态
  const handleResetUpload = (type) => {
    setFileList(prev => ({ ...prev, [type]: null }));
    setTextureUrls(prev => ({ ...prev, [type]: null }));
    message.info(`${type}面图片已清空`);
  };

  // 提交分析并生成3D模型
  const handleSubmit = async () => {
    // 校验是否上传全部6个面
    const allUploaded = Object.values(fileList).every(file => file !== null);
    if (!allUploaded) {
      message.warning('请上传全部6个视图的图片！');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      
      // 拼接表单数据
      Object.entries(fileList).forEach(([type, file]) => {
        if (file) {
          formData.append(type, file.originFileObj || file);
        }
      });

      // 调用后端接口
      const res = await axios.post('http://localhost:8000/analyze-box', formData, {
        headers: {
          'Content-Type': 'multipart/form-data'
        },
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / (progressEvent.total || 1));
          console.log(`[上传进度] ${percentCompleted}%`);
        }
      });

      if (res.data.success) {
        console.log('[后端响应]', res.data);
        // 只更新纹理URL，不更新尺寸（尺寸由前端控制）
        setTextureUrls(res.data.textures);
        setPreviewVisible(true);
        
        // 验证纹理URL是否可访问
        Object.entries(res.data.textures).forEach(([type, url]) => {
          fetch(decodeURIComponent(url))
            .then(res => {
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              console.log(`[URL验证] ${type}: 可访问`);
            })
            .catch(err => console.error(`[URL验证] ${type}失败:`, err));
        });
        
        message.success('3D模型生成成功！');
      } else {
        message.error(`生成失败：${res.data.detail || '未知错误'}`);
      }
    } catch (error) {
      console.error('[提交错误]', error);
      message.error(`图片上传失败：${error.message || '请检查图片格式或后端服务状态'}`);
    } finally {
      setLoading(false);
    }
  };

  // 判断某个面是否已上传
  const isFaceUploaded = (type) => !!fileList[type];

  return (
    <div className="app-container">
      <Title level={2} className="page-title">盒子6视图转3D模型</Title>
      
      <div className="main-content">
        {/* 3D预览区域 */}
        <div className="canvas-container" ref={canvasRef}>
          <Card className="canvas-card">
            <div className="canvas-wrapper">
              <Canvas 
                camera={{ 
                  position: [1, 1, 1], // 相机位置（单位和盒子一致：米）
                  fov: 30, // 视野角度（默认30），减小FOV让盒子显示更大
                }}
                style={{ background: 'rgba(245, 245, 245, 0.95)' }}
              >
                {/* 光源配置 - 为6个面的正视角都添加光源 */}
                <ambientLight intensity={0.6} /> {/* 环境光 */}
                {/* 6个面的正视角光源 */}
                <directionalLight position={[0, 0, 10]} intensity={0.5} /> {/* 前面光源 */}
                <directionalLight position={[0, 0, -10]} intensity={0.5} /> {/* 后面光源 */}
                <directionalLight position={[-10, 0, 0]} intensity={0.5} /> {/* 左面光源 */}
                <directionalLight position={[10, 0, 0]} intensity={0.5} /> {/* 右面光源 */}
                <directionalLight position={[0, 10, 0]} intensity={0.5} /> {/* 顶面光源 */}
                <directionalLight position={[0, -10, 0]} intensity={0.5} /> {/* 底面光源 */}
                {/* 主光源 */}
                <directionalLight 
                  position={[5, 5, 5]} 
                  intensity={1.0} 
                  castShadow 
                  shadowMapSize={[2048, 2048]}
                /> {/* 主光源 */}
                
                {/* 盒子模型 */}
                <Box dimensions={dimensions} textureUrls={textureUrls} />

                {/* 面标签 - 核心修改：贴在盒子表面 */}
                {showFaceLabels && BOX_FACES.map((face) => {
                  // 【修改1】计算标签位置：紧贴盒子表面（向内偏移极小距离避免Z-fighting）
                  let halfSize = 0;
                  if (face.dir[0] !== 0) halfSize = boxSize[0] / 2 + 0.001; // X轴：宽度半长 - 极小偏移
                  if (face.dir[1] !== 0) halfSize = boxSize[1] / 2 + 0.001; // Y轴：高度半长 - 极小偏移
                  if (face.dir[2] !== 0) halfSize = boxSize[2] / 2 + 0.001; // Z轴：长度半长 - 极小偏移

                  // 计算标签缩放比例：基于盒子最大尺寸动态调整
                  const maxSize = Math.max(...boxSize);
                  const scaleFactor = Math.max(0.5, 1 - (maxSize / 0.5) * 0.1);
                  
                  const position = [
                    face.dir[0] * halfSize, 
                    face.dir[1] * halfSize, 
                    face.dir[2] * halfSize
                  ];

                  return (
                    <Html
                      key={`label-${face.type}`}
                      position={position}       // 贴在盒子表面
                      rotation={face.rotation}  // 同步面的旋转，让标签朝向正确
                      occlude // 【修改2】添加遮挡效果，避免标签穿透盒子
                      style={{ 
                        pointerEvents: 'none', // 不影响鼠标交互
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        zIndex: 100
                      }}
                    >
                      <div 
                        className={`face-label ${isFaceUploaded(face.type) ? 'uploaded' : ''}`}
                        style={{ 
                          backgroundColor: face.color,
                          padding: '6px 10px',
                          borderRadius: '4px',
                          color: 'white',
                          fontWeight: 'bold',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                          border: '1px solid white',
                          // 【修改3】根据盒子尺寸动态调整标签大小（适配不同尺寸盒子）
                          fontSize: `${Math.max(5, 16 * scaleFactor)}px`,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {face.label}
                        {isFaceUploaded(face.type) && (
                          <CheckOutlined 
                            className="check-icon" 
                            style={{ marginLeft: '4px' }} 
                          />
                        )}
                      </div>
                    </Html>
                  );
                })}
                
                {/* 网格辅助 */}
                {showGrid && <gridHelper args={[20, 20, 0x888888, 0x444444]} />}
                
                {/* 轨道控制器 */}
                <OrbitControls 
                  enableDamping 
                  dampingFactor={0.05}
                  enableZoom={true}
                  enablePan={true}
                />
              </Canvas>
            </div>
            
            {/* 尺寸信息展示 */}
            {previewVisible && (
              <div className="dimension-info">
                <Text strong>
                  盒子尺寸：长{dimensions.length}mm × 宽{dimensions.width}mm × 高{dimensions.height}mm
                </Text>
              </div>
            )}
          </Card>
        </div>

        {/* 上传面板 */}
        <div className="upload-panel">
          <Card title="上传盒子6视图" className="upload-card">
            <Form layout="vertical">
              {/* 盒子尺寸设置 */}
              <div className="dimension-inputs">
                <Form.Item label="长度 (mm)">
                  <Input 
                    type="number" 
                    value={dimensions.length} 
                    onChange={(e) => setDimensions(prev => ({ ...prev, length: parseFloat(e.target.value) || 0 }))}
                    min={1}
                    placeholder="请输入长度"
                  />
                </Form.Item>
                <Form.Item label="宽度 (mm)">
                  <Input 
                    type="number" 
                    value={dimensions.width} 
                    onChange={(e) => setDimensions(prev => ({ ...prev, width: parseFloat(e.target.value) || 0 }))}
                    min={1}
                    placeholder="请输入宽度"
                  />
                </Form.Item>
                <Form.Item label="高度 (mm)">
                  <Input 
                    type="number" 
                    value={dimensions.height} 
                    onChange={(e) => setDimensions(prev => ({ ...prev, height: parseFloat(e.target.value) || 0 }))}
                    min={1}
                    placeholder="请输入高度"
                  />
                </Form.Item>
                <Form.Item label="面标签显示">
                  <Checkbox 
                    checked={showFaceLabels} 
                    onChange={(e) => setShowFaceLabels(e.target.checked)}
                    style={{ fontSize: '16px' }}
                  >
                    {showFaceLabels ? '已开启' : '已关闭'}
                  </Checkbox>
                </Form.Item>
                <Form.Item label="坐标网格显示">
                  <Checkbox 
                    checked={showGrid} 
                    onChange={(e) => setShowGrid(e.target.checked)}
                    style={{ fontSize: '16px' }}
                  >
                    {showGrid ? '已开启' : '已关闭'}
                  </Checkbox>
                </Form.Item>
              </div>
              
              {/* 6个面的上传区域 */}
              <div className="upload-faces">
                {BOX_FACES.map((face) => (
                  <div key={`upload-${face.type}`} className="face-upload-item">
                    <div className="face-header">
                      <span className="face-name" style={{ color: face.color }}>
                        {face.label}面
                      </span>
                      {isFaceUploaded(face.type) && (
                        <Button 
                          size="small" 
                          icon={<CloseOutlined />}
                          onClick={() => handleResetUpload(face.type)}
                          type="text"
                          danger
                        />
                      )}
                    </div>
                    
                    <Upload
                      name={face.type}
                      beforeUpload={(file) => {
                        handleFileChange(face.type, file);
                        return false; // 阻止自动上传，手动处理
                      }}
                      showUploadList={false}
                      fileList={[]}
                    >
                      <Button 
                        icon={<UploadOutlined />}
                        className={`upload-btn ${isFaceUploaded(face.type) ? 'uploaded' : ''}`}
                        style={{ borderColor: face.color, color: isFaceUploaded(face.type) ? face.color : '#1890ff' }}
                      >
                        {isFaceUploaded(face.type) ? '已上传' : '点击上传'}
                      </Button>
                    </Upload>
                    
                    {/* 上传进度条 */}
                    {isFaceUploaded(face.type) && (
                      <Progress 
                        percent={100} 
                        size="small" 
                        status="success"
                        className="upload-progress"
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* 提交按钮 */}
              <Button 
                type="primary" 
                onClick={handleSubmit} 
                loading={loading}
                className="submit-btn"
                size="large"
                block
              >
                生成3D模型
              </Button>
            </Form>
          </Card>
        </div>
      </div>
    </div>
  );
}

export default App;