import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Upload, Button, Input, Form, Card, Typography, Progress, message, Checkbox, Image } from 'antd';
import { UploadOutlined, CheckOutlined, CloseOutlined, DeleteOutlined } from '@ant-design/icons';
// App.js 顶部导入区域（修改后）
import { Canvas, useThree } from '@react-three/fiber'; // 新增 useThree
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import axios from 'axios';
import { DndContext, DragEndEvent, DragOverlay, DragStartEvent } from '@dnd-kit/core';
import { SortableContext, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import './App.css';
import { GLOBAL_TEXTURE_ROTATION, GLOBAL_TEXTURE_FLIP_X } from './textureConfig';
import { exportModelWithTexture, getGlobalSceneRef } from './GLTFExporterModule';
const { Title, Text } = Typography;

// 2. 把 SceneCapture 放回来（如果你不想用办法 2）
const SceneCapture = () => {
  const { scene } = useThree();
  useEffect(() => {
    const { setGlobalSceneRef } = require('./GLTFExporterModule');
    setGlobalSceneRef(scene);
  }, [scene]);
  return null;
};




const BOX_FACES = [
  { type: 'front', label: '前', dir: [0, 0, 1], rotation: [0, 0, 0], color: '#40a9ff' },
  { type: 'back', label: '后', dir: [0, 0, -1], rotation: [0, Math.PI, 0], color: '#ff7a45' },
  { type: 'left', label: '左', dir: [-1, 0, 0], rotation: [0, -Math.PI/2, 0], color: '#52c41a' },
  { type: 'right', label: '右', dir: [1, 0, 0], rotation: [0, Math.PI/2, 0], color: '#faad14' },
  { type: 'top', label: '顶', dir: [0, 1, 0], rotation: [Math.PI/2, 0, 0], color: '#f5222d' },
  { type: 'bottom', label: '底', dir: [0, -1, 0], rotation: [-Math.PI/2, 0, 0], color: '#722ed1' },
];

const FaceItem = ({ face, file, onRemove, isDragOverlay = false }) => {
  // 1. 仅为图片区域创建拖拽Hook
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({
    id: face?.type || 'empty-face',
    data: {
      type: 'face',
      face: face ? { ...face } : null,
      file
    }
  });

  if (!face) {
    return <div className="face-item empty-face">无效的面位</div>;
  }

  // 2. 仅图片区域应用拖拽样式（标签无任何拖拽相关样式）
 const imageStyle = {
  // 仅当拖拽中时，才应用transform，否则清空
  transform: CSS.Transform.toString(transform), 
  transition,
  opacity: isDragging ? 0.5 : 1,
};

  return (
    <div className="face-wrapper"> {/* 最外层容器：仅用于布局，无拖拽逻辑 */}
      {/* 🌟 固定标签：完全脱离拖拽，仅非浮层时渲染 */}
      {!isDragOverlay && (
        <div 
          className="face-label-fixed" 
          style={{ backgroundColor: face.color, color: 'white' }}
        >
          {face.label}面
        </div>
      )}
      
      {/* 🌟 可拖拽图片区域：仅这部分绑定拖拽逻辑 */}
      <div
        ref={setNodeRef}
        style={imageStyle}
        className="face-image-container"
        {...attributes}
        {...listeners}
      >
        {file ? (
          <div className="face-image-wrapper">
            <Image
              src={URL.createObjectURL(file)}
              alt={`${face.label}面`}
              preview={false}
              className="face-image"
            />
            <Button
              icon={<DeleteOutlined />}
              size="small"
              className="face-remove-btn"
              onClick={() => onRemove && onRemove(face.type)}
              style={{ pointerEvents: 'auto' }}
            />
          </div>
        ) : (
          <div className="face-upload-placeholder">
            <UploadOutlined className="upload-icon" />
            <Text className="placeholder-text">未上传</Text>
          </div>
        )}
      </div>
    </div>
  );
};

// Box组件保持不变
const Box = ({ dimensions, textureUrls }) => {
  const [loadedTextures, setLoadedTextures] = useState({});
  
  useEffect(() => {
    const loadAllTextures = async () => {
      const textures = {};
      const loader = new THREE.TextureLoader();
      loader.setCrossOrigin('anonymous');
      
      for (const [type, url] of Object.entries(textureUrls)) {
        if (!url) continue;
        
        try {
          const fullUrl = url.startsWith('http') ? url : `http://localhost:8000${url}`;
          
          const texture = await new Promise((resolve, reject) => {
            loader.load(
              fullUrl,
              (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.flipY = false;
                tex.center.set(0.5, 0.5);
                
                if (GLOBAL_TEXTURE_ROTATION[type] !== undefined) {
                  tex.rotation = THREE.MathUtils.degToRad(GLOBAL_TEXTURE_ROTATION[type]);
                }
                
                if (GLOBAL_TEXTURE_FLIP_X[type]) {
                  tex.repeat.x = -1;
                  tex.offset.x = 1;
                } else {
                  tex.repeat.x = 1;
                  tex.offset.x = 0;
                }
                
                tex.needsUpdate = true;
                resolve(tex);
              },
              (xhr) => console.log(`加载${type}纹理: ${(xhr.loaded / xhr.total * 100).toFixed(1)}%`),
              (err) => reject(`加载${type}纹理失败: ${err.message || err}`)
            );
          });
          textures[type] = texture;
        } catch (error) {
          console.error(`[纹理加载错误] ${type}:`, error);
          textures[type] = null;
        }
      }
      
      setLoadedTextures(textures);
    };
    
    if (Object.values(textureUrls).some(url => !!url)) {
      loadAllTextures();
    } else {
      setLoadedTextures({});
    }
  }, [textureUrls]);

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
        
        if (GLOBAL_TEXTURE_ROTATION[face] !== undefined) {
          texture.rotation = THREE.MathUtils.degToRad(GLOBAL_TEXTURE_ROTATION[face]);
        }

        if (GLOBAL_TEXTURE_FLIP_X[face]) {
          texture.wrapS = THREE.RepeatWrapping;
          texture.repeat.x = -1;
          texture.offset.x = 1;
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

  const boxSize = useMemo(() => [
    dimensions.length / 1000,
    dimensions.height / 1000,
    dimensions.width / 1000
  ], [dimensions]);

  return (
    <mesh 
      position={[0, 0, 0]}
      castShadow
      receiveShadow
      renderOrder={0} 
    >
      <boxGeometry args={boxSize} />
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
  // 初始化文件列表
  const [fileMap, setFileMap] = useState(() => {
    const initial = {};
    BOX_FACES.forEach(face => initial[face.type] = null);
    return initial;
  });
  const [dimensions, setDimensions] = useState({ length: 100, width: 60, height: 100 });
  const [loading, setLoading] = useState(false);
  const [previewVisible, setPreviewVisible] = useState(true);
  const [textureUrls, setTextureUrls] = useState({
    front: null, back: null, left: null, right: null, top: null, bottom: null
  });
  const [showFaceLabels, setShowFaceLabels] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [activeDragItem, setActiveDragItem] = useState(null);
  const canvasRef = useRef(null);

// 导出按钮点击事件（完整版本）
const handleExport = async () => {
  // 1. 禁用按钮，防止重复点击
  const exportBtn = document.querySelector('.export-btn');
  if (exportBtn) exportBtn.disabled = true;

  try {
    // 2. 获取核心参数（从你的业务逻辑中获取）
    const scene = getGlobalSceneRef(); // 获取场景
    const textureUrl = '后端返回的贴图URL'; // 替换为实际后端返回的URL
    const transformParams = { // 纹理变换参数（从你的预览逻辑中获取）
      rotation: Math.PI / 2, // 比如旋转90度（弧度）
      flipX: true, // 水平翻转
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping
    };

    // 3. 校验参数
    if (!scene) {
      message.error('场景未准备完成，请稍等');
      return;
    }
    if (!textureUrl) {
      message.error('未获取到贴图URL，请重新加载贴图');
      return;
    }

    // 4. 调用导出方法（GLTF格式）
    message.loading('正在导出模型（加载最新贴图）...', 0);
    await exportModelWithTexture(scene, textureUrl, {
      fileName: `box-${Date.now()}`,
      format: 'gltf', // 可选 'glb' 导出二进制格式
      transformParams
    });

    // 5. 关闭加载提示
    message.destroy();
  } catch (error) {
    // 6. 错误处理
    message.destroy();
    message.error(`导出失败：${error.message}`);
    console.error('导出错误详情：', error);
  } finally {
    // 7. 恢复按钮状态
    if (exportBtn) exportBtn.disabled = false;
  }
};

  const faceOrder = useMemo(() => BOX_FACES.map(face => face.type), []);

  // 处理批量文件上传
  const handleBatchUpload = ({ fileList }) => {
    if (fileList.length > 6) {
      message.warning('最多只能上传6张图片（对应6个面）');
      return;
    }

    const newFileMap = { ...fileMap };
    const emptyFaces = faceOrder.filter(type => !newFileMap[type]);
    
    fileList.forEach((file, index) => {
      if (index >= emptyFaces.length) return;
      const faceType = emptyFaces[index];
      newFileMap[faceType] = file.originFileObj || file;
    });

    setFileMap(newFileMap);
    message.success(`成功上传${fileList.length}张图片`);
  };

  // 移除单个面的图片
  const handleRemoveFile = (faceType) => {
    setFileMap(prev => ({ ...prev, [faceType]: null }));
    const faceLabel = BOX_FACES.find(f => f.type === faceType)?.label || '';
    message.info(`${faceLabel}面图片已移除`);
  };

  // 拖拽结束处理
  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!active || !over || active.id === over.id) {
      setActiveDragItem(null);
      return;
    }

    // 交换两个面的文件
    setFileMap(prev => {
      const newFileMap = { ...prev };
      [newFileMap[active.id], newFileMap[over.id]] = [newFileMap[over.id], newFileMap[active.id]];
      return newFileMap;
    });

    setActiveDragItem(null);
  };

  // 拖拽开始处理
  const handleDragStart = (event) => {
    if (event.active?.data?.current?.face) {
      setActiveDragItem(event.active.data.current);
    } else {
      setActiveDragItem(null);
    }
  };

  // 尺寸更新提示
  useEffect(() => {
    if (previewVisible && dimensions.length > 0) {
      message.success(`3D盒子已更新：长${dimensions.length}mm × 宽${dimensions.width}mm × 高${dimensions.height}mm`);
    }
  }, [dimensions, previewVisible]);

  // 提交生成3D模型
  const handleSubmit = async () => {
    const allUploaded = Object.values(fileMap).every(file => file !== null);
    if (!allUploaded) {
      message.warning('请上传全部6个视图的图片！');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      
      Object.entries(fileMap).forEach(([type, file]) => {
        if (file) {
          formData.append(type, file);
        }
      });

      const res = await axios.post('http://localhost:8000/analyze-box', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / (progressEvent.total || 1));
          console.log(`[上传进度] ${percentCompleted}%`);
        }
      });

      if (res.data.success) {
        setTextureUrls(res.data.textures);
        setPreviewVisible(true);
        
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

  const boxSize = useMemo(() => [
    dimensions.length / 1000,
    dimensions.height / 1000,
    dimensions.width / 1000
  ], [dimensions]);

  return (
    <div className="app-container">
      <Title level={2} className="page-title">盒子6视图转3D模型</Title>
      
      <div className="main-content">
        {/* 3D预览区域 */}
        <div className="canvas-container" ref={canvasRef}>
          <Card className="canvas-card">
            <div className="canvas-wrapper">
              <Canvas 
              ref={canvasRef} // 新增：直接绑定到Canvas组件（而非外层div）
                camera={{ position: [0.3, 0.3, 0.3], fov: 30 }}
                style={{ background: 'rgba(245, 245, 245, 0.95)' }}
              >
                <SceneCapture />   {/* 就是它，把 scene 记到全局 */}
                <ambientLight intensity={0.6} />
                <directionalLight position={[0, 0, 10]} intensity={0.5} />
                <directionalLight position={[0, 0, -10]} intensity={0.5} />
                <directionalLight position={[-10, 0, 0]} intensity={0.5} />
                <directionalLight position={[10, 0, 0]} intensity={0.5} />
                <directionalLight position={[0, 10, 0]} intensity={0.5} />
                <directionalLight position={[0, -10, 0]} intensity={0.5} />
                <directionalLight 
                  position={[5, 5, 5]} 
                  intensity={1.0} 
                  castShadow 
                  shadowMapSize={[2048, 2048]}
                />
                
                <Box dimensions={dimensions} textureUrls={textureUrls} />

                {showFaceLabels && BOX_FACES.map((face) => {
                  let halfSize = 0;
                  if (face.dir[0] !== 0) halfSize = boxSize[0] / 2 + 0.001;
                  if (face.dir[1] !== 0) halfSize = boxSize[1] / 2 + 0.001;
                  if (face.dir[2] !== 0) halfSize = boxSize[2] / 2 + 0.001;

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
                      position={position}
                      rotation={face.rotation}
                      occlude
                      style={{ 
                        pointerEvents: 'none',
                        display: 'flex',
                        justifyContent: 'center',
                        alignItems: 'center',
                        zIndex: 100
                      }}
                    >
                      <div 
                        className={`face-label ${!!fileMap[face.type] ? 'uploaded' : ''}`}
                        style={{ 
                          backgroundColor: face.color,
                          padding: '6px 10px',
                          borderRadius: '4px',
                          color: 'white',
                          fontWeight: 'bold',
                          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                          border: '1px solid white',
                          fontSize: `${Math.max(5, 16 * scaleFactor)}px`,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        {face.label}
                        {!!fileMap[face.type] && (
                          <CheckOutlined 
                            className="check-icon" 
                            style={{ marginLeft: '4px' }} 
                          />
                        )}
                      </div>
                    </Html>
                  );
                })}
                
                {showGrid && <gridHelper args={[20, 20, 0x888888, 0x444444]} />}
                
                <OrbitControls 
                  enableDamping 
                  dampingFactor={0.05}
                  enableZoom={true}
                  enablePan={true}
                />
              </Canvas>
            </div>
            
            {previewVisible && (
              <div className="dimension-info">
                <Text strong>
                  盒子尺寸：长{dimensions.length}mm × 宽{dimensions.width}mm × 高{dimensions.height}mm
                </Text>
                 <Button type="default" onClick={handleExport} block>
    下载 glTF-Embedded
  </Button>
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
              
              {/* 批量上传按钮 */}
              <div className="batch-upload-section">
                <Upload
                  multiple
                  beforeUpload={() => false}
                  onChange={handleBatchUpload}
                  showUploadList={false}
                  accept="image/*"
                >
                  <Button 
                    type="primary" 
                    icon={<UploadOutlined />}
                    className="batch-upload-btn"
                  >
                    批量上传6张面图
                  </Button>
                </Upload>
                <Text type="secondary" className="upload-tip">
                  支持一次性选择多张图片，最多6张（对应前/后/左/右/顶/底面）
                </Text>
              </div>
              
              {/* 拖拽排序区域 */}
              <div className="drag-sort-container">
                <DndContext
                  onDragStart={handleDragStart}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext items={faceOrder}>
                    <div className="face-grid">
                      {BOX_FACES.map((face) => (
                        <FaceItem
                          key={face.type}
                          face={face}
                          file={fileMap[face.type]}
                          onRemove={handleRemoveFile}
                        />
                      ))}
                    </div>
                  </SortableContext>
                  
                  {/* 拖拽浮层：传入isDragOverlay隐藏标签 */}
                  {activeDragItem && activeDragItem.face && (
                    <DragOverlay>
                      <FaceItem
                        face={activeDragItem.face}
                        file={activeDragItem.file}
                        onRemove={() => {}}
                        isDragOverlay={true} // 关键：标记为浮层，不渲染标签
                      />
                    </DragOverlay>
                  )}
                </DndContext>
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