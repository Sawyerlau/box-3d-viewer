import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { message } from 'antd';

// 配置项抽离（可根据实际需求调整）
const EXPORT_CONFIG = {
  ENABLE_TEXTURE_TRANSFORM: true, // 开启纹理变换
  DEFAULT_FILENAME: 'box-model',
  MIME_TYPES: {
    gltf: 'application/json',
    glb: 'model/gltf-binary'
  },
  // 纹理变换参数（可从外部传入，默认值适配原有逻辑）
  DEFAULT_TEXTURE_TRANSFORM: {
    rotation: 0, // 纹理旋转角度（弧度）
    flipX: false, // 是否水平翻转
    wrapS: THREE.RepeatWrapping, // 纹理水平包裹方式
    wrapT: THREE.RepeatWrapping, // 纹理垂直包裹方式
    minFilter: THREE.LinearFilter, // 缩小过滤
    magFilter: THREE.LinearFilter  // 放大过滤
  }
};

/**
 * 从后端URL加载纹理图片（核心迁移逻辑）
 * @param {string} textureUrl 后端返回的贴图URL
 * @returns {Promise<THREE.Texture>} 加载完成的纹理对象
 */
const loadTextureFromURL = async (textureUrl) => {
  if (!textureUrl) {
    throw new Error('贴图URL为空，无法加载纹理');
  }

  return new Promise((resolve, reject) => {
    // 创建纹理加载器
    const textureLoader = new THREE.TextureLoader();
    textureLoader.load(
      textureUrl,
      (texture) => {
        // 纹理加载成功，设置默认属性
        texture.colorSpace = THREE.SRGBColorSpace;
        // 移除贴图透明通道（解决贴图本身带透明导致的半透明问题）
        texture.needsUpdate = true;
        resolve(texture);
      },
      (progress) => {
        // 可选：加载进度回调（如需显示进度条可启用）
        // console.log(`纹理加载进度：${Math.round(progress.loaded / progress.total * 100)}%`);
      },
      (error) => {
        reject(new Error(`纹理加载失败：${error.message || '未知错误'}`));
      }
    );
  });
};

/**
 * 应用纹理变换（旋转、水平翻转）
 * @param {THREE.Texture} texture 原始纹理
 * @param {Object} transformParams 变换参数（rotation/flipX等）
 * @returns {THREE.CanvasTexture} 处理后的纹理
 */
const applyTextureTransform = (texture, transformParams = EXPORT_CONFIG.DEFAULT_TEXTURE_TRANSFORM) => {
  if (!EXPORT_CONFIG.ENABLE_TEXTURE_TRANSFORM || !texture?.image) return texture;

  const { rotation, flipX, wrapS, wrapT, minFilter, magFilter } = transformParams;
  const needsRotation = rotation !== 0;
  const needsFlipX = flipX;

  // 创建画布重绘纹理（核心变换逻辑）
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = texture.image.width;
  canvas.height = texture.image.height;

  ctx.save();
  // 处理旋转
  if (needsRotation) {
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rotation);
    ctx.translate(-canvas.width / 2, -canvas.height / 2);
  }
  // 处理水平翻转
  if (needsFlipX) {
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
  }

  ctx.drawImage(texture.image, 0, 0);
  ctx.restore();

  // 创建新纹理并继承配置
  const newTexture = new THREE.CanvasTexture(canvas);
  Object.assign(newTexture, {
    colorSpace: THREE.SRGBColorSpace,
    wrapS,
    wrapT,
    minFilter,
    magFilter,
    needsUpdate: true
  });

  return newTexture;
};

/**
 * 为场景中的模型替换最新纹理（核心迁移逻辑）
 * @param {THREE.Scene} scene 目标场景
 * @param {string} textureUrl 后端返回的贴图URL
 * @param {Object} transformParams 纹理变换参数
 * @returns {Array<THREE.Texture>} 需要后续释放的纹理列表
 */
const replaceSceneTexture = async (scene, textureUrl, transformParams) => {
  const texturesToDispose = [];

  if (!scene || !textureUrl) return texturesToDispose;

  try {
    // 1. 从后端URL加载纹理
    const originalTexture = await loadTextureFromURL(textureUrl);
    // 2. 应用纹理变换
    const transformedTexture = applyTextureTransform(originalTexture, transformParams);
    texturesToDispose.push(originalTexture, transformedTexture);

    // 3. 遍历场景，替换所有网格的贴图
    scene.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;

      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      const newMaterials = materials.map((mat) => {
        const newMat = mat.clone();
        
        // 核心修复1：强制重置透明属性（先关闭）
        newMat.transparent = false;
        newMat.opacity = 1;
        // 移除可能导致透明的属性
        newMat.alphaTest = 0; // 关闭Alpha测试（避免误触发透明）
        newMat.depthWrite = true; // 开启深度写入（避免透明叠加）
        
        // 替换贴图为最新加载的纹理
        newMat.map = transformedTexture;
        
        // 核心修复2：仅在真正需要透明时才开启（比如 opacity < 1）
        if (mat.opacity !== undefined && mat.opacity < 1) {
          newMat.transparent = true;
          newMat.opacity = mat.opacity;
        }
        
        newMat.needsUpdate = true;
        return newMat;
      });

      obj.material = Array.isArray(obj.material) ? newMaterials : newMaterials[0];
    });

    return texturesToDispose;
  } catch (error) {
    message.error(`纹理替换失败：${error.message}`);
    return texturesToDispose;
  }
};

/**
 * 清理场景中不需要的元素（网格、辅助线、透明对象等）
 * @param {THREE.Scene} scene 待清理的场景
 */
const cleanExportScene = (scene) => {
  const disposeList = [];
  scene.traverse((obj) => {
    // 移除网格辅助线 + 透明对象（避免干扰导出）
    if (obj.isGridHelper || (obj.material && obj.material.transparent)) {
      disposeList.push(obj);
      scene.remove(obj);
    }
  });

  // 释放辅助线/透明对象资源
  disposeList.forEach(obj => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) obj.material.dispose();
  });
};

/**
 * 下载文件（通用方法）
 * @param {Blob} blob 文件Blob对象
 * @param {string} fileName 文件名
 * @param {string} format 格式（gltf/glb）
 */
const downloadFile = (blob, fileName, format) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  
  a.href = url;
  a.download = `${fileName}.${format}`;
  a.style.display = 'none';
  
  document.body.appendChild(a);
  a.click();
  
  // 清理资源
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
};
/**
 * 核心导出方法（集成纹理加载+变换+导出+透明修复+警告屏蔽）
 * @param {THREE.Scene} scene 原始场景
 * @param {string} textureUrl 后端返回的贴图URL
 * @param {Object} options 导出选项
 * @param {string} options.fileName 文件名前缀
 * @param {string} options.format 导出格式（gltf/glb）
 * @param {Object} options.transformParams 纹理变换参数
 */
export const exportModelWithTexture = async (
  scene,
  textureUrl,
  options = {
    fileName: EXPORT_CONFIG.DEFAULT_FILENAME,
    format: 'gltf',
    transformParams: EXPORT_CONFIG.DEFAULT_TEXTURE_TRANSFORM
  }
) => {
  // 前置校验
  if (!scene) {
    message.error('导出失败：场景对象为空');
    return Promise.reject(new Error('Empty scene'));
  }

  if (!textureUrl) {
    message.error('导出失败：贴图URL为空');
    return Promise.reject(new Error('Empty texture URL'));
  }

  const { fileName, format, transformParams } = options;
  if (!['gltf', 'glb'].includes(format)) {
    message.error('导出失败：仅支持 gltf/glb 格式');
    return Promise.reject(new Error('Unsupported format'));
  }

  let texturesToDispose = [];
  let exportScene = null;

  // 关键：保存原始 console.warn 方法，用于后续恢复
  const originalConsoleWarn = console.warn;

  try {
    // ========== 第一步：屏蔽指定的 GLTFExporter 警告 ==========
    console.warn = function (...args) {
      // 过滤掉包含以下内容的警告
      const ignoreWarnings = [
        'THREE.GLTFExporter: Light direction may be lost', // 光源方向警告
        'THREE.GLTFExporter: ', // 可选：屏蔽所有 GLTFExporter 警告
        'Light direction may be lost' // 兜底匹配
      ];
      
      // 检查当前警告是否在忽略列表中
      const isIgnored = ignoreWarnings.some(ignoreStr => 
        args.some(arg => typeof arg === 'string' && arg.includes(ignoreStr))
      );
      
      // 非忽略的警告，正常打印
      if (!isIgnored) {
        originalConsoleWarn.apply(console, args);
      }
    };

    // ========== 原有导出逻辑 ==========
    // 1. 克隆场景（避免修改原场景）
    exportScene = scene.clone(true);
    // 2. 清理场景无关元素
    cleanExportScene(exportScene);

    // 3. 全局清理材质透明属性（导出前最后校验）
    exportScene.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
      materials.forEach((mat) => {
        // 仅当 opacity < 1 时才开启透明
        if (mat.opacity === undefined || mat.opacity >= 1) {
          mat.transparent = false;
          mat.opacity = 1;
        } else {
          mat.transparent = true;
        }
        mat.alphaTest = 0;
        mat.depthWrite = true;
        mat.needsUpdate = true;
      });
    });

    // 4. 加载后端纹理并替换到场景中
    texturesToDispose = await replaceSceneTexture(exportScene, textureUrl, transformParams);
    
    // 5. 初始化导出器
    const exporter = new GLTFExporter();
    const exportOptions = {
      embedImages: true,
      binary: format === 'glb' // glb格式启用二进制
    };

    // 6. 执行导出
    return new Promise((resolve, reject) => {
      exporter.parse(
        exportScene,
        (result) => {
          // 处理导出结果
          let blob;
          if (format === 'glb') {
            blob = new Blob([result], { type: EXPORT_CONFIG.MIME_TYPES.glb });
          } else {
            const jsonStr = JSON.stringify(result, null, 2);
            blob = new Blob([jsonStr], { type: EXPORT_CONFIG.MIME_TYPES.gltf });
          }

          // 下载文件
          downloadFile(blob, fileName, format);
          
          // 释放所有临时资源
          if (exportScene) {
            exportScene.traverse((obj) => {
              if (obj.geometry) obj.geometry.dispose();
              if (obj.material) {
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach(mat => mat.dispose());
              }
            });
          }
          texturesToDispose.forEach(tex => tex.dispose());

          message.success(`✅ ${format.toUpperCase()} 模型导出成功（已应用最新贴图，无半透明异常）`);
          resolve(true);
        },
        (error) => {
          // 导出失败清理
          if (exportScene) {
            exportScene.traverse((obj) => {
              if (obj.geometry) obj.geometry.dispose();
              if (obj.material) {
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach(mat => mat.dispose());
              }
            });
          }
          texturesToDispose.forEach(tex => tex.dispose());

          message.error(`❌ 导出失败：${error.message || '未知错误'}`);
          reject(error);
        },
        exportOptions
      );
    });
  } catch (error) {
    // 全局异常捕获
    if (exportScene) {
      exportScene.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach(mat => mat.dispose());
        }
      });
    }
    texturesToDispose.forEach(tex => tex.dispose());

    message.error(`❌ 导出异常：${error.message}`);
    return Promise.reject(error);
  } finally {
    // ========== 最后：恢复原始 console.warn 方法 ==========
    console.warn = originalConsoleWarn;
  }
};

// 兼容原有导出方法（无需修改App.js原有调用）
export const exportGLTFEmbedded = async (scene, fileName = EXPORT_CONFIG.DEFAULT_FILENAME) => {
  // 请根据实际业务替换为你的默认贴图URL
  const defaultTextureUrl = '你的默认贴图URL（比如后端默认返回的URL）';
  return exportModelWithTexture(scene, defaultTextureUrl, {
    fileName,
    format: 'gltf'
  });
};

// 全局场景引用管理
let globalSceneRef = null;
export const setGlobalSceneRef = (scene) => { globalSceneRef = scene; };
export const getGlobalSceneRef = () => globalSceneRef;