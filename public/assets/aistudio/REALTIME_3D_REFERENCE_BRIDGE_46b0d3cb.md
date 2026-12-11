# 🌉 Cầu Nối Thời Gian Thực Giữa AI & Trình Duyệt: Tạo Hình 3D Từ Ảnh Tham Khảo (Realtime 3D Reference Bridge)

> **Dành cho AI Assistant & Developers**: Tài liệu này quy định kiến trúc kỹ thuật, chuẩn giao tiếp WebSocket/CDP, từ điển thuật ngữ và hướng dẫn từng bước để AI có thể hiểu và thực thi các yêu cầu nắn chỉnh hình học 3D khớp với ảnh tham khảo từ người dùng trong thời gian thực (Zero-latency In-Memory Sculpting).

---

## 1. Bản chất Kỹ thuật & Luồng Hoạt động (System Architecture)

Khi người dùng nói:
- *"Khớp mô hình cá này với ảnh blueprint mặt bên"*
- *"Nắn sống lưng cao thêm 2cm ở đốt số 5"*
- *"Kiểm tra xem độ khớp silhouette với ảnh tham khảo đạt bao nhiêu phần trăm"*

AI **không** sửa file mã nguồn tĩnh rồi chờ reload lại trang. Thay vào đó, AI kích hoạt **`window.__koi_bridge`** để nắn điểm trực tiếp trên GPU thông qua kênh WebSocket / CDP trong vài mili-giây:

```mermaid
sequenceDiagram
    autonumber
    actor User as 👤 Developer / User
    participant AI as 🤖 AI Assistant
    participant CLI as 🖥️ scripts/bridge-client.ts
    participant Browser as 🌐 inspect-mesh.html (window.__koi_bridge)
    participant GPU as 🎮 Three.js WebGL Buffer

    User->>AI: "Khớp sống lưng cá theo ảnh /screenshots/koi_design_ref.png"
    AI->>CLI: node bridge-client.ts --set-overlay=/screenshots/koi_design_ref.png
    CLI->>Browser: RPC: setOverlay({ enabled: true, view: 'side' })
    Browser-->>CLI: Camera tự căn góc Side Orthographic & hiển thị ảnh mờ 50%
    
    loop Tinh chỉnh điểm (Spline Optimization Loop)
        AI->>CLI: node bridge-client.ts --set-point="height_6:0.98"
        CLI->>Browser: RPC: updatePoint("height_6", 0.98)
        Browser->>GPU: position.needsUpdate = true (Render tức thì 60 FPS)
        Browser->>Browser: Tính độ khớp IoU trên kênh Alpha
        Browser-->>CLI: { matchPercentage: "94.2%", iou: 0.942 }
        CLI-->>AI: Phản hồi điểm khớp mới
    end

    AI->>CLI: node bridge-client.ts --export-code
    CLI-->>AI: Xuất chuỗi code TypeScript makeMonotoneCurve(...)
    AI->>User: Cập nhật code vào src/engine/ và báo cáo độ khớp
```

---

## 2. Chuẩn Giao Tiếp Toàn Cục: `window.__koi_bridge`

Trong trang [`inspect-mesh.html`](http://localhost:5173/inspect-mesh.html), đối tượng `window.__koi_bridge` được gắn sẵn trên window với các API sau:

```typescript
interface KoiBridgeAPI {
  // 1. Quản lý Ảnh Tham Khảo Overlay
  setOverlay(config: {
    enabled?: boolean;
    imageUrl?: string;
    opacity?: number;        // 0.0 -> 1.0 (mặc định 0.5)
    view?: "side" | "top" | "front" | "custom";
    scale?: number;          // Tỷ lệ phóng to/thu nhỏ ảnh
    offsetX?: number;        // Dịch chuyển X (pixel)
    offsetY?: number;        // Dịch chuyển Y (pixel)
  }): void;
  getOverlayConfig(): OverlayConfig;

  // 2. Thao Tác Điểm Điều Khiển Spline (In-Memory 3D Mutation)
  getControlPoints(): ControlPoint[];
  updatePoint(id: string, value: number): boolean;
  setAllPoints(points: { id: string; value: number }[]): void;
  toggleControlHandles(visible?: boolean): boolean;

  // 3. Đánh Giá Sai Lệch Thị Giác Tự Động (Visual IoU Metric)
  evaluateSilhouetteMatch(): Promise<{
    iou: number;               // 0.0 -> 1.0 (Intersection over Union)
    matchPercentage: string;   // Ví dụ: "94.2%"
    renderPixelCount: number;
    referencePixelCount: number;
    intersectionCount: number;
  }>;

  // 4. Xuất Code TypeScript Hoàn Thiện
  exportToCode(): string;
}
```

---

## 3. Cấu Trúc Điểm Điều Khiển (Control Points Schema)

Mô hình 3D trong `koi3dv2` được kiểm soát bởi các hàm đường cong đơn điệu (Monotone Splines). Mỗi điểm điều khiển bao gồm:

| Thuộc tính | Kiểu dữ liệu | Ý nghĩa |
| :--- | :--- | :--- |
| `id` | `string` | Định danh duy nhất (ví dụ: `width_5`, `height_7`, `camber_3`). |
| `name` | `string` | Tên mô tả dễ đọc (ví dụ: `Height Ring 7 (t=0.45)`). |
| `category` | `enum` | Phân loại đường cong: `width` (ngang), `height` (cao), `camber` (độ võng sống lưng), `dorsal_crest` (đỉnh vây lưng), `anal_crest` (vây hậu môn). |
| `t` | `number` | Tọa độ chuẩn hóa dọc trục thân từ đầu đến đuôi ($t \in [0.0, 1.0]$). |
| `value` | `number` | Giá trị biên độ thực tế của đường cong tại điểm đó. |
| `worldPos` | `THREE.Vector3` | Tọa độ $3\text{D}$ thế giới của điểm điều khiển (hiển thị bằng hạt cầu màu). |

### Bảng màu nhận diện các hạt điều khiển 3D:
- 🔵 **Màu Xanh Dương (`#38bdf8`)**: Điểm bề rộng thân sườn (`width`).
- 🟢 **Màu Xanh Lục (`#34d399`)**: Điểm độ dày thân lưng-bụng (`height`).
- 🟡 **Màu Vàng Hổ Phách (`#fbbf24`)**: Điểm độ cong trục tâm (`camber`).
- 🔴 **Màu Đỏ Hồng (`#f43f5e`)**: Điểm viền vây lưng (`dorsal_crest`).
- 🟣 **Màu Tím (`#a855f7`)**: Điểm viền vây hậu môn (`anal_crest`).

---

## 4. Hướng Dẫn Dành Cho AI Agent (AI Execution Playbook)

Khi nhận được yêu cầu từ người dùng liên quan đến ảnh tham khảo hoặc nắn chỉnh hình khối:

### Bước 1: Khởi động hoặc Kết nối vào Studio
Chạy lệnh kiểm tra xem Chrome hoặc Dev Server đang chạy:
```bash
# Kiểm tra danh sách điểm hiện tại
node ./node_modules/tsx/dist/cli.mjs scripts/bridge-client.ts --get-points
```

### Bước 2: Bật Reference Overlay và Căn góc Camera
```bash
# Thiết lập ảnh tham khảo (ví dụ: bản vẽ 3 góc chiếu)
node ./node_modules/tsx/dist/cli.mjs scripts/bridge-client.ts --set-overlay=/screenshots/koi_design_ref.png
```

### Bước 3: Đánh giá độ khớp ban đầu (Baseline IoU)
```bash
node ./node_modules/tsx/dist/cli.mjs scripts/bridge-client.ts --eval-match
```
Kết quả trả về dạng:
```json
{
  "iou": 0.8842,
  "matchPercentage": "88.4%",
  "renderPixelCount": 14205,
  "referencePixelCount": 15120,
  "intersectionCount": 13370
}
```

### Bước 4: Tinh chỉnh các điểm điều khiển (Iterative Tweaking)
Nếu sống lưng tại $t = 0.45$ (điểm cao nhất của vây lưng) bị thấp so với ảnh tham khảo:
```bash
node ./node_modules/tsx/dist/cli.mjs scripts/bridge-client.ts --set-point="height_7:1.05"
```
Kiểm tra lại xem điểm IoU có tăng lên không:
```bash
node ./node_modules/tsx/dist/cli.mjs scripts/bridge-client.ts --eval-match
```

### Bước 5: Xuất code và cập nhật vào codebase
Khi độ khớp đạt mức tối ưu (ví dụ $> 93\%$):
```bash
node ./node_modules/tsx/dist/cli.mjs scripts/bridge-client.ts --export-code
```
Lấy mảng kết quả cập nhật trực tiếp vào file cấu hình tương ứng trong `src/engine/koi-mesh.ts` hoặc target tương ứng.

---

## 5. Từ Điển Thuật Ngữ Giao Tiếp (User & AI Phrasebook)

| Câu người dùng nói | Ý nghĩa kỹ thuật | Hành động của AI |
| :--- | :--- | :--- |
| *"Soi ảnh tham khảo"* / *"Bật overlay"* | Bật chế độ Reference Image Overlay trên Studio. | Gọi `window.__koi_bridge.setOverlay({ enabled: true })` hoặc bấm nút `🖼️ Overlay`. |
| *"Khóa góc chiếu mặt bên"* / *"Side view blueprint"* | Chuyển camera về góc chiếu trực giao bên hông ($X$-axis profile). | Chuyển camera preset sang `swimming_side` và set `view: 'side'`. |
| *"Bật các điểm nắn"* / *"Bật hạt điều khiển"* | Hiển thị các khối cầu gizmo 3D của các spline ring. | Gọi `window.__koi_bridge.toggleControlHandles(true)` hoặc nút `🎛️ Points`. |
| *"Bụng bị xẹp quá"* / *"Nới rộng bụng"* | Tăng biên độ `height` ở nửa thân dưới hoặc tăng `camber`. | Tăng các điểm `height_4` đến `height_7` lên $5\text{--}10\%$. |
| *"Đuôi hơi mảnh"* / *"Tăng cuống đuôi"* | Điểm thắt cuống đuôi (caudal peduncle) tại $t \in [0.85, 0.96]$ quá nhỏ. | Tăng `width_11`, `width_12` và `height_11`, `height_12`. |
| *"Độ khớp silhouette"* / *"Tính IoU"* | Đánh giá diện tích giao nhau giữa ảnh 3D và ảnh mẫu 2D. | Gọi `evaluateSilhouetteMatch()`, báo cáo chỉ số phần trăm. |
