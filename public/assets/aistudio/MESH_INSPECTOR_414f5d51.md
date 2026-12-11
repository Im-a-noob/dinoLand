# 🔍 Universal 3D Mesh Inspector Studio (Kiểm định & Gỡ lỗi Mesh 3D)

> **Mục tiêu**: Cung cấp môi trường kiểm định thị giác (Visual Testing Rig & Sandbox) độc lập cho từng mô hình 3D trong hồ cá koi (`koi3dv2`), cho phép developer và AI Agents cô lập, quan sát cận cảnh, phát hiện lỗi hình học (winding order, inverted normals, UV stretch, pivot offset) và tự động xuất ảnh kiểm định chất lượng.

---

## 1. Tổng quan kiến trúc

Mesh Inspector được xây dựng theo mô hình **Registry Pattern** trên nền tảng **Vanilla Three.js**:
- Không phụ thuộc vào toàn bộ hệ thống mô phỏng hồ (bỏ qua FFT ocean, mặt nước GPGPU, physics va chạm phức tạp).
- Tách biệt từng subsystem thành các `InspectorTarget` độc lập.
- Cung cấp 2 chế độ vận hành song song:
  1. **Interactive Studio UI** (Trình duyệt): Dành cho lập trình viên soi lưới, xoay 360°, bật/tắt từng linh kiện, chỉnh ánh sáng.
  2. **Automated Headless CLI** (Dành cho AI Agent & CI): Chạy Chrome headless WebGL tự động xoay theo các góc máy định sẵn (Presets), chụp ảnh và lưu về `public/screenshots/`.

```
src/engine/inspector/
├── types.ts                     # Định nghĩa interface TargetInstance, CameraPreset, InspectorLayer
├── registry.ts                  # Quản lý danh bạ các mục kiểm định (Target Registry)
└── targets/
    ├── waterfall-target.ts      # Kakehi tre, cọc chữ X, thác nước, ghềnh đá
    ├── koi-target.ts            # Cá chép Koi, cử động bơi, vây, mắt ngọc, hoa văn
    ├── bird-target.ts           # Chim bói cá Kawasemi, vành khuyên Mejiro, lông vũ
    ├── lantern-target.ts        # Đèn đá Kasuga Tōrō, lồng Shoji Kumiko phát sáng
    ├── lotus-target.ts          # Hoa sen Nelumbo, đài sen, lá lọng, giọt sương
    ├── waterlily-target.ts      # Hoa súng Nymphaea, phiến lá xẻ rãnh, hạt nước
    ├── bridge-target.ts         # Cầu gỗ cong Guzei vòm cung, lan can son đỏ
    ├── pavilion-target.ts       # Vọng lâu Azumaya, mái lợp ngói, ghế dừng chân
    ├── tiny-fish-target.ts      # Đàn cá bầy Medaka tí hon bơi lội
    └── trees-target.ts          # Cây vườn: Thông đen, Phong đỏ, Anh đào, Niwaki, Bonsai
```

---

## 2. Hướng dẫn sử dụng trực tiếp trên trình duyệt

### Khởi chạy Dev Server
```bash
npm run dev
```

Truy cập vào trang Inspector Studio:
```
http://localhost:5173/inspect-mesh.html
```

### URL Query Parameters tiện lợi
Bạn có thể mở trực tiếp mục cần soi qua thanh địa chỉ:
- **Cá Koi**: `http://localhost:5173/inspect-mesh.html?target=koi&variant=kohaku`
- **Cây vườn & Bonsai**: `http://localhost:5173/inspect-mesh.html?target=trees&variant=pine`
- **Thác nước & Khe đá (Waterfall Cascade)**: `http://localhost:5173/inspect-mesh.html?target=waterfall`
- **Đá cảnh & Đá xếp tầng (Stone Stacks & Boulders)**: `http://localhost:5173/inspect-mesh.html?target=stone_stacks`
- **Đèn đá Nhật Bản (Kasuga & Yukimi Tōrō)**: `http://localhost:5173/inspect-mesh.html?target=lantern&variant=yukimi`
- **Ống trúc Kakehi**: `http://localhost:5173/inspect-mesh.html?target=kakehi`
- **Chim bói cá**: `http://localhost:5173/inspect-mesh.html?target=bird&variant=kawasemi`
- **Hoa Sen**: `http://localhost:5173/inspect-mesh.html?target=lotus`
- **Hoa Súng**: `http://localhost:5173/inspect-mesh.html?target=waterlily`
- **Cầu gỗ cong**: `http://localhost:5173/inspect-mesh.html?target=bridge`
- **Vọng lâu Azumaya**: `http://localhost:5173/inspect-mesh.html?target=pavilion`
- **Đàn cá bầy**: `http://localhost:5173/inspect-mesh.html?target=tiny_fish`

---

## 3. Các công cụ gỡ lỗi trong Studio

| Công cụ | Phím / Nút | Chức năng giải quyết bài toán kỹ thuật |
| :--- | :--- | :--- |
| **🔲 Wireframe** | Nút `Wireframe` | Bật khung dây tam giác để kiểm tra mật độ đa giác (LOD), độ mượt của đường cong và phát hiện các tris bị méo/cháy. |
| **🧭 Normals** | Nút `Normals` | Vẽ các tia vector pháp tuyến đỉnh (`VertexNormalsHelper`). **Dùng để bắt ngay lỗi ngược chiều tam giác (Winding Order) làm lộn mặt trong ra ngoài** (như lỗi mái đèn đá Kasa hoặc thân tre Kakehi). |
| **🔄 Auto-Rotate** | Nút `Rotate` | Bật chế độ mâm xoay Turntable 360° để đánh giá mô hình dưới nhiều góc phản chiếu ánh sáng. |
| **📐 Grid** | Nút `Grid` | Sàn lưới tọa độ hệ mét (Metric Grid) giúp đo lường tỷ lệ thực tế so với thế giới và phát hiện lỗi chi tiết chân đế bị bay lơ lửng (`y > 0`). |
| **💡 Lighting Rig** | Dropdown `Light` | Chuyển đổi giữa 3 kịch bản ánh sáng:<br>• **Zen Sun**: Ánh nắng xiên tự nhiên của hồ cá.<br>• **3-Point Studio**: Key/Fill/Rim lights làm nổi khối đường viền giải phẫu.<br>• **Flat Albedo**: Ánh sáng khuếch tán đều không bóng đổ để kiểm tra màu sắc texture nguyên bản. |
| **Component Layers** | Sidebar Checkboxes | **Tách lớp cô lập**: Tắt/bật các bộ phận con (ví dụ: tắt đá vách để soi riêng mặt nước thác, tắt ánh lửa đèn lồng để soi vách đá chạm thủng). |
| **Variant Selector** | Sidebar Dropdown | **Chuyển đổi biến thể**: Đổi nhanh giữa các biến thể của cùng một hệ thống (ví dụ: `kasuga` vs `yukimi` cho đèn đá, hoặc các chủng loại cá Koi / cây cảnh). |
| **⏯️ Animation Timeline** | Thanh điều khiển đáy | **Kiểm soát hoạt cảnh**: Tạm dừng (Pause), tua chậm Slow-mo (0.1x, 0.25x, 0.5x, 2.0x), nhảy từng frame (`⏮️` / `⏭️`), kéo thanh Scrubber để soi chính xác thời điểm đỉnh sóng bơi, gập vây, rung rinh lá. |
| **📸 Snapshot** | Nút `Snapshot` | Chụp ảnh độ nét cao và gửi trực tiếp về server lưu tại `public/screenshots/`. |

---

## 4. Chạy Headless Capture tự động (Dành cho AI Agent & CI)

Để tự động kết xuất ảnh hàng loạt mà không cần mở trình duyệt thủ công (lưu ý: `scripts/capture-mesh.ts` tạo thư mục profile Chrome tạm trong `os.tmpdir()` để tránh kích hoạt Vite file-watcher reload giữa chừng):

### Cú pháp lệnh:
```bash
# Chụp riêng một đối tượng (các góc máy preset tĩnh):
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=waterfall
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=stone_stacks
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=lantern

# Chụp một biến thể (variant) cụ thể của đối tượng:
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=lantern --variant=yukimi
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=trees --variant=pine

# Chụp chuỗi phân cảnh chuyển động (Animation Sequence Filmstrip - mặc định 8 frames):
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=koi --anim=8

# Chụp toàn bộ tất cả mô hình trong hệ thống:
node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=all
```

Ảnh sẽ được lưu tự động vào thư mục `public/screenshots/` với định dạng:
- Preset tĩnh (mặc định): `<target>_<preset_id>.png` (ví dụ: `lantern_hero_34.png`, `stone_stacks_granite_texture.png`).
- Preset tĩnh kèm biến thể: `<target>_<variant>_<preset_id>.png` (ví dụ: `lantern_yukimi_hero_34.png`).
- Chuỗi hoạt cảnh: `<target>_anim_f<frame>.png` (ví dụ: `koi_anim_f0.png` đến `koi_anim_f7.png`).

---

## 5. Hướng dẫn thêm một Mesh Target mới

Khi bạn tạo một đối tượng 3D mới trong `src/engine/` (ví dụ: `src/engine/turtle.ts` hoặc `src/engine/frog.ts`):

1. Tạo file target trong `src/engine/inspector/targets/turtle-target.ts`:
   ```typescript
   import * as THREE from "three";
   import { InspectorTarget, TargetInstance } from "../types";

   export const turtleTarget: InspectorTarget = {
     id: "turtle",
     name: "Japanese Pond Turtle (クサガメ)",
     category: "Fauna",
     description: "Rùa nước ngọt Nhật Bản với mai xếp phiến sừng, chân màng bơi",
     create: (scene: THREE.Scene): TargetInstance => {
       // Khởi tạo mesh/rig
       const group = new THREE.Group();
       scene.add(group);
       return {
         group,
         cameraPresets: [
           { id: "shell_top", name: "Top Shell", position: new THREE.Vector3(0, 1.2, 0.001), target: new THREE.Vector3(0, 0, 0) },
         ],
       };
     },
   };
   ```
2. Đăng ký vào `src/engine/inspector/registry.ts`:
   ```typescript
   import { turtleTarget } from "./targets/turtle-target";
   export const INSPECTOR_TARGETS = {
     // ...
     turtle: turtleTarget,
   };
   ```
3. Target mới sẽ tự động hiển thị trên menu Dropdown của Web UI và hỗ trợ lệnh `--target=turtle` từ CLI!
