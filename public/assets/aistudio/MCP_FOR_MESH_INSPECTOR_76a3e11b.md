# ⛩️ Tích Chiết "MCP for Blender" Sang Three.js Mesh Inspector Studio (`koi3dv2`)

> **Mục tiêu**: Tích chiết (distill) và chuyển hóa toàn bộ kiến trúc, triết lý và bộ công cụ của dự án **`ahujasid/mcp-for-blender`** (Blender MCP) để áp dụng trực tiếp vào hệ thống **Inspect Mesh 3D Procedural** của chúng ta (`inspect-mesh.html`) thay vì phải phụ thuộc vào phần mềm Blender cồng kềnh.

---

## 1. Phân Tích Cốt Lõi Kiến Trúc Của `ahujasid/mcp-for-blender`

Trong dự án [mcp-for-blender](https://github.com/ahujasid/mcp-for-blender), mô hình hoạt động dựa trên 2 tầng giao tiếp:

```
┌─────────────────────────────────┐
│  AI Client (Claude / Cursor)     │
└────────────────┬────────────────┘
                 │ Model Context Protocol (JSON-RPC over stdio)
┌────────────────▼────────────────┐
│  Blender MCP Server             │
└────────────────┬────────────────┘
                 │ Local Socket / RPC Bridge
┌────────────────▼────────────────┐
│  Blender 3D Desktop Application │
│  (Chạy Python Add-on: bpy)     │
└─────────────────────────────────┘
```

### 3 Trụ Cột Nguyên Thủy (Primitive Tools) Làm Nên Sức Mạnh Của Blender MCP:
1. **`get_scene_info`**: Cho phép AI "nhìn thấy" cấu trúc cây đối tượng (Scene Graph Hierarchy), số đỉnh, số mặt tam giác, vật liệu, vị trí camera và kích thước bounding box.
2. **`execute_code` (`execute_blender_code`)**: Cho phép AI trực tiếp viết và chạy mã Python `bpy` bất kỳ để tạo/sửa mesh, gắn modifier, đổi vật liệu, nắn đỉnh trong thời gian thực.
3. **`get_viewport_screenshot`**: Kết xuất (render) góc nhìn của viewport thành ảnh và gửi ngược lại cho AI để kiểm định thị giác (Visual Feedback Loop).

---

## 2. Bảng So Sánh Đối Chiếu 1-1: Blender MCP vs. Three.js Mesh Inspector MCP

| Tiêu chí | `ahujasid/mcp-for-blender` | **Three.js Mesh Inspector MCP (`koi3dv2`)** |
| :--- | :--- | :--- |
| **Môi trường đồ họa** | Phần mềm Blender C++/Python (cần cài đặt 1.5GB+) | **Vanilla Three.js WebGL** chạy ngay trên Trình duyệt / Chrome Headless nhẹ nhàng |
| **Ngôn ngữ Runtime** | Python (`import bpy`) | **TypeScript / JavaScript** (`import * as THREE from 'three'`) |
| **Tốc độ khởi động** | 10–25 giây để mở Blender GUI | **1–2 giây** qua Chrome WebGL CDP session |
| **Scene Context Tool** | `get_scene_info` | **`inspect_get_scene_info`** (Mesh hierarchy, polycount, world bounding box, camera presets, layers) |
| **Live Execution Tool** | `execute_blender_code` | **`inspect_execute_code`** (Thực thi Three.js sống với `THREE`, `scene`, `camera`, `renderer`, `instance`) |
| **Visual QA Capture** | `get_viewport_screenshot` | **`inspect_capture_viewport`** (Chụp ảnh góc máy preset hoặc tọa độ tùy ý, lưu vào `public/screenshots/`) |
| **Độ chính xác Blueprint** | Thủ công qua background image | **`inspect_evaluate_silhouette`** (Tự động tính chỉ số IoU % so khớp với bản vẽ 2D bằng Alpha/Luminance pixel analysis) |
| **Nắn hình In-Memory** | Python modifiers / vertex hooks | **`inspect_set_spline_point`** (Cập nhật trực tiếp GPU buffer của monotone spline curves trong mili-giây) |
| **Độ phủ mô hình** | Mở từng file `.blend` | Hỗ trợ chuyển đổi tức thì giữa **21+ mô hình 3D** đã đăng ký (`koi`, `waterfall`, `lantern`, `bridge`, `pavilion`, `bird`, `trees`, v.v.) qua **`inspect_switch_target`** |

---

## 3. Kiến Trúc Three.js Mesh Inspector MCP Của Chúng Ta

Hệ thống bao gồm 2 thành phần chính:

```
┌────────────────────────────────────────────────────────┐
│  AI Assistant (Claude Desktop / Cursor / Antigravity)   │
└───────────────────────────┬────────────────────────────┘
                            │ Model Context Protocol (JSON-RPC 2.0 via stdio)
┌───────────────────────────▼────────────────────────────┐
│  MCP Server: `scripts/mesh-inspector-mcp.ts`           │
│  - Hàng đợi tuần tự (Sequential Tool Execution Queue)  │
│  - CDP Controller (Chrome DevTools Protocol Port 9222) │
└───────────────────────────┬────────────────────────────┘
                            │ WebSocket CDP (Runtime.evaluate)
┌───────────────────────────▼────────────────────────────┐
│  Browser WebGL Session: `inspect-mesh.html`            │
│  - `window.__koi_inspector`                            │
│  - `window.__koi_bridge`                               │
│  - Procedural Engine (`src/engine/inspector/`)         │
└────────────────────────────────────────────────────────┘
```

---

## 4. Danh Mục Công Cụ MCP (Tools Reference)

### 1. `inspect_get_scene_info`
* **Mục đích**: Tương đương `get_scene_info` của Blender MCP. Cung cấp trạng thái hình học và cấu trúc của model đang kiểm tra.
* **Kết quả trả về**:
  - `targetId`, `variant`, `name`, `category`, `description`.
  - `polycount`: Tổng số `meshes`, `vertices`, `triangles`.
  - `worldBoundingBox`: Kích thước thực tế hệ mét (`dimensions: { width, height, depth }`) và tọa độ `min`/`max`. Giúp AI kiểm tra ngay **Quy luật Thước đo Hệ mét (Rule G.1)**.
  - `cameraPresets`: Danh sách các góc máy tiêu chuẩn (`hero_34`, `swimming_side`, `top_down`, v.v.).
  - `layers`: Danh sách phân lớp linh kiện và trạng thái bật/tắt.
  - `lightingMode`: Kịch bản chiếu sáng hiện tại (`zen`, `studio`, `flat`).

### 2. `inspect_execute_code`
* **Mục đích**: Tương đương `execute_blender_code` của Blender MCP. Cho phép AI viết code JavaScript/Three.js chạy ngay trong ngữ cảnh WebGL đang mở!
* **Tham số**:
  - `code` (string): Đoạn mã JS có thể truy cập các biến toàn cục: `THREE`, `scene`, `camera`, `renderer`, `instance`, `controls`, `bridge`, `applyCameraPreset`, `applyLighting`, `takeSnapshot`.
* **Ví dụ mẫu**:
  ```javascript
  // Kiểm tra vật liệu của mô hình
  const materials = [];
  instance.group.traverse(obj => {
    if (obj.isMesh && obj.material) {
      materials.push({ name: obj.name, roughness: obj.material.roughness, metalness: obj.material.metalness });
    }
  });
  return materials;
  ```

### 3. `inspect_capture_viewport`
* **Mục đích**: Tương đương chụp ảnh viewport trong Blender MCP.
* **Tham số**:
  - `preset` (string, tùy chọn): ID góc máy (ví dụ `hero_34`, `top`, `swimming_side`, `hibukuro_chamber`).
  - `filename` (string, tùy chọn): Tên file ảnh lưu tại `public/screenshots/<filename>`.
* **Kết quả**: Trả về đường dẫn ảnh trên đĩa và preview base64. AI có thể dùng công cụ `view_file` xem ngay ảnh để nghiệm thu thị giác.

### 4. `inspect_switch_target`
* **Mục đích**: Đổi mô hình đang kiểm định trong nháy mắt.
* **Tham số**:
  - `targetId` (string): Định danh đối tượng (ví dụ: `koi`, `lantern`, `waterfall`, `bridge`, `pavilion`, `trees`, `bird`, `turtle`, `frog`, `stone_stacks`).
  - `variant` (string, tùy chọn): Biến thể (ví dụ: `yukimi` hoặc `kasuga` cho đèn đá; `pine` hoặc `maple` cho cây; `kohaku` hoặc `showa` cho cá koi).

### 5. `inspect_set_spline_point`
* **Mục đích**: Nắn chỉnh điểm kiểm soát tham số (Zero-latency In-Memory Sculpting) theo thời gian thực mà không làm gián đoạn WebGL.
* **Tham số**:
  - `pointId` (string): Tên điểm (ví dụ: `height_6`, `width_4`, `camber_2`).
  - `value` (number): Giá trị biên độ đường cong mới.

### 6. `inspect_evaluate_silhouette`
* **Mục đích**: Tự động so khớp silhouette của mô hình với ảnh thiết kế tham khảo 2D, tính ra chỉ số **IoU (Intersection-over-Union)** và phần trăm khớp diện tích.

### 7. `inspect_set_diagnostics`
* **Mục đích**: Bật/tắt các lớp hỗ trợ gỡ lỗi:
  - `wireframe` (boolean): Bật khung dây đa giác kiểm tra mật độ mesh.
  - `normals` (boolean): Bật vector pháp tuyến đỉnh để phát hiện tam giác bị ngược chiều (inverted winding order).
  - `grid` (boolean): Bật sàn lưới hệ mét kiểm tra chân đế có nằm đúng `y = 0`.
  - `rotate` (boolean): Bật mâm xoay Turntable 360°.
  - `lighting` (`zen` | `studio` | `flat`): Chuyển kịch bản ánh sáng.

### 8. `inspect_list_targets`
* **Mục đích**: Liệt kê toàn bộ 21+ mô hình 3D sẵn có trong hệ sinh thái `koi3dv2`.

---

## 5. Hướng Dẫn Cấu Hình MCP Cho Các AI Clients

Để kết nối MCP Server này vào Claude Desktop, Cursor hoặc Windsurf, thêm cấu hình sau:

### Trong `claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "koi3d-mesh-inspector": {
      "command": "node",
      "args": [
        "./node_modules/tsx/dist/cli.mjs",
        "f:/projects/koi3dV2/scripts/mesh-inspector-mcp.ts",
        "--stdio"
      ]
    }
  }
}
```

### Chạy trực tiếp kiểm thử từ Terminal (CLI Mode):
```bash
# 1. Liệt kê tất cả mô hình 3D trong hồ
node ./node_modules/tsx/dist/cli.mjs scripts/mesh-inspector-mcp.ts inspect_list_targets

# 2. Lấy thông tin polycount, bounding box và góc máy của model hiện tại
node ./node_modules/tsx/dist/cli.mjs scripts/mesh-inspector-mcp.ts inspect_get_scene_info

# 3. Chuyển sang kiểm định Đèn đá Tuyết Yukimi
node ./node_modules/tsx/dist/cli.mjs scripts/mesh-inspector-mcp.ts inspect_switch_target '{"targetId":"lantern","variant":"yukimi"}'

# 4. Chụp ảnh góc Hero 3/4
node ./node_modules/tsx/dist/cli.mjs scripts/mesh-inspector-mcp.ts inspect_capture_viewport '{"preset":"hero_34","filename":"lantern_yukimi_hero.png"}'
```

---

## 6. Quy Trình Vận Hành Khép Kín (AI Closed-Loop 3D Workflow)

Nhờ bộ công cụ MCP này, AI Assistant có thể tự động hóa 100% chu trình kiểm định và tối ưu mô hình 3D:

```mermaid
flowchart TD
    A[Bắt đầu: Nhận yêu cầu tạo/sửa mô hình] --> B[Gọi inspect_switch_target chọn model]
    B --> C[Gọi inspect_get_scene_info kiểm tra số đỉnh & kích thước thước đo]
    C --> D[Gọi inspect_capture_viewport xuất ảnh góc Hero]
    D --> E[AI xem ảnh kiểm định visual bằng view_file]
    E --> F{Có lỗi ngược mặt/kích thước?}
    F -- Có lỗi --> G[Dùng inspect_execute_code test sửa nhanh trên WebGL]
    G --> H[Cập nhật mã nguồn chính thức trong src/engine/]
    H --> B
    F -- Đạt chuẩn --> I[Nghiệm thu hoàn tất & báo cáo số liệu]
```
