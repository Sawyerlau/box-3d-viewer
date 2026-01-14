# main.py
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import JSONResponse, FileResponse
import cv2
import numpy as np
import os
import urllib.parse  # 用于URL编码
import shutil

# 解决Windows控制台中文输出问题
import sys
sys.stdout.reconfigure(encoding='utf-8')
sys.stdin.reconfigure(encoding='utf-8')

app = FastAPI()

# 解决跨域问题
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 创建保存上传文件的目录
UPLOAD_DIR = "uploads"
if not os.path.exists(UPLOAD_DIR):
    os.makedirs(UPLOAD_DIR)
# 获取绝对路径
UPLOAD_DIR_ABS = os.path.abspath(UPLOAD_DIR)
print(f"Upload directory absolute path: {UPLOAD_DIR_ABS}")

# 清空目录的工具函数
def clear_directory(directory: str):
    """清空指定目录下的所有文件和子目录（保留目录本身）"""
    try:
        for filename in os.listdir(directory):
            file_path = os.path.join(directory, filename)
            if os.path.isfile(file_path) or os.path.islink(file_path):
                os.unlink(file_path)
            elif os.path.isdir(file_path):
                shutil.rmtree(file_path)
        print(f"成功清空目录: {directory}")
    except Exception as e:
        print(f"清空目录失败: {e}")

def analyze_image_size(image_bytes: bytes) -> tuple[int, int]:
    try:
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_GRAYSCALE)
        if img is None:
            return 0, 0
        
        blurred = cv2.GaussianBlur(img, (5, 5), 0)
        edges = cv2.Canny(blurred, 50, 150)
        
        contours, _ = cv2.findContours(edges.copy(), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            return 0, 0
        
        largest_contour = max(contours, key=cv2.contourArea)
        x, y, w, h = cv2.boundingRect(largest_contour)
        return w, h
    except Exception as e:
        print(f"图片分析失败：{e}")
        return 0, 0

@app.post("/analyze-box")
async def analyze_box(
    front: UploadFile = File(...),
    back: UploadFile = File(...),
    left: UploadFile = File(...),
    right: UploadFile = File(...),
    top: UploadFile = File(...),
    bottom: UploadFile = File(...),
    pixel_to_cm: str = Form(default="1.0")
):
    # 第一步：清空uploads目录
    clear_directory(UPLOAD_DIR)
    
    # 转换 pixel_to_cm 为 float
    try:
        pixel_to_cm = float(pixel_to_cm)
        print(f"Successfully converted pixel_to_cm to float: {pixel_to_cm}")
    except ValueError:
        pixel_to_cm = 1.0
        print(f"Failed to convert pixel_to_cm, using default value: {pixel_to_cm}")
    
    # 读取并保存所有上传的图片
    views = [front, back, left, right, top, bottom]
    view_names = ["front", "back", "left", "right", "top", "bottom"]
    view_sizes = []
    texture_urls = {}
    
    for i, view in enumerate(views):
        content = await view.read()
        
        # 步骤1：获取原始文件名并处理特殊字符
        original_filename = view.filename
        # 只替换空格和其他可能导致问题的字符
        safe_filename = original_filename.replace(" ", "_").replace("(", "").replace(")", "")
        
        # 步骤2：生成唯一的文件名（面类型+时间戳+原文件名）
        import time
        timestamp = int(time.time() * 1000)
        save_file_name = f"{view_names[i]}_{timestamp}_{safe_filename}"
        save_file_path = os.path.join(UPLOAD_DIR, save_file_name)
        
        # 步骤3：保存文件
        try:
            with open(save_file_path, "wb") as f:
                f.write(content)
            print(f"成功保存文件: {save_file_path}")
        except Exception as e:
            print(f"保存文件失败: {e}")
            return JSONResponse(
                content={"success": False, "detail": f"保存{view_names[i]}面图片失败: {str(e)}"},
                media_type="application/json; charset=utf-8"
            )
        
        # 步骤4：生成前端访问的URL（使用相对路径）
        texture_url = f"/uploads/{save_file_name}"
        texture_urls[view_names[i]] = texture_url
        
        # 分析图片尺寸
        w, h = analyze_image_size(content)
        view_sizes.append((w, h))
    
    # 从6视图中提取长宽高
    front_w, front_h = view_sizes[0]
    left_w, left_h = view_sizes[2]
    top_w, top_h = view_sizes[4]
    
    # 避免除以0
    if front_w == 0 or top_w == 0 or left_w == 0 or top_h == 0 or front_h == 0 or left_h == 0:
        return JSONResponse(
            content={"success": False, "detail": "图片轮廓分析失败，未检测到有效盒子轮廓"},
            media_type="application/json; charset=utf-8"
        )
    
    # 计算实际尺寸
    # 对于一个盒子：
    # - length (长度) = 前面的宽度 (front_w)
    # - width (宽度) = 左面的宽度 (left_w)  
    # - height (高度) = 前面的高度 (front_h)
    # 使用平均值来减少误差
    length = front_w * pixel_to_cm
    width = left_w * pixel_to_cm
    height = front_h * pixel_to_cm
    
    print(f"Front view: {front_w}x{front_h} pixels")
    print(f"Left view: {left_w}x{left_h} pixels") 
    print(f"Top view: {top_w}x{top_h} pixels")
    print(f"Calculated dimensions: length={length:.2f}cm, width={width:.2f}cm, height={height:.2f}cm")
    
    # 返回响应
    response_data = {
        "success": True,
        "dimensions": {
            "length": round(length, 2),
            "width": round(width, 2),
            "height": round(height, 2)
        },
        "pixel_sizes": view_sizes,
        "textures": texture_urls,
        "message": "分析成功，已保存新文件"
    }
    
    return JSONResponse(
        content=response_data,
        media_type="application/json; charset=utf-8"
    )

# 添加专门的图片端点，确保静态文件能够正确访问
@app.get("/uploads/{filename}")
async def get_uploaded_file(filename: str):
    file_path = os.path.join(UPLOAD_DIR_ABS, filename)
    if os.path.exists(file_path):
        return FileResponse(file_path)
    else:
        raise HTTPException(status_code=404, detail=f"文件 {filename} 不存在")
print(f"File serving endpoint ready at /uploads -> {UPLOAD_DIR_ABS}")

# 测试端点，检查文件是否存在
@app.get("/test-file/{filename}")
async def test_file(filename: str):
    file_path = os.path.join(UPLOAD_DIR_ABS, filename)
    if os.path.exists(file_path):
        return {"exists": True, "file_path": file_path, "size": os.path.getsize(file_path)}
    else:
        return {"exists": False, "file_path": file_path}

# 启动命令：uvicorn main:app --reload --port 8000