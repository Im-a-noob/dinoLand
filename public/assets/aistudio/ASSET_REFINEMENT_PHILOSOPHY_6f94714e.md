# Triết Lý & Quy Trình Refine 3D Mesh, Texture & Material (Botanical & Architecture PBR Toolkit)

> Tài liệu đúc kết toàn bộ triết lý thiết kế, công thức toán học và kỹ thuật tối ưu hóa đồ họa từ ca điển hình **Giàn Hoa Tử Đằng Cổ Thụ (Fujidana - `WisteriaArbor`)** trong dự án `koi3dv2`.  
> Áp dụng trực tiếp làm quy chuẩn (Standard Operating Procedure) khi thiết kế và refine các mô hình khác: **Cầu gỗ (Bridge), Thác nước (Waterfall), Gian ngắm cảnh (Pavilion), Đèn đá (Lantern), Sen (Lotus), Thủy trúc (Bamboo), v.v.**

---

## I. Triết Lý Cốt Lõi: "Tự Nhiên Phi Đối Xứng & Có Hồn" (Wabi-Sabi Botany)

| Vấn đề của mô hình 3D sơ khai (Cũ) | Triết lý Refine tự nhiên (Mới) |
| :--- | :--- |
| **Đồng đều nhân tạo**: Lá cùng cỡ, chùm hoa cùng chiều dài, cành cây có cùng bán kính và góc uốn. | **Phân cấp sinh thái (Ecological Hierarchy)**: Cành mẹ cổ thụ $\rightarrow$ Cành tỏa $\rightarrow$ Nhánh tơ rủ. Lá già đại thụ $\rightarrow$ Chồi non đón nắng. |
| **Khối đặc / Lõi cứng thô ráp**: Cánh hoa khép nón vào tâm tạo cánh quạt đen xì, cành hình trụ tiện cơ khí. | **Cấu trúc vỏ rỗng đa tầng (Airy Parametric Shells)**: Cánh hoa uốn lượn có khoảng hở đón nắng xuyên thấu, cọng hoa thanh mảnh. |
| **Va chạm đâm xuyên (Mesh Clipping)**: Dây leo chui vào ruột cột gỗ, cuống lá đâm ngược vào thân cây. | **Bám dính bề mặt hình học (Surface-Conformal Geometry)**: Quỹ đạo dây leo tính theo chu vi thực của tiết diện cột; véc-tơ cuống lá hướng tâm ra ngoài. |
| **Material phẳng 1 màu**: Cột gỗ và chân đá chỉ dùng màu đơn sắc `MeshStandardMaterial({ color })`. | **PBR Procedural đầy đủ**: Diffuse đa sắc độ + Normal map dập nổi rãnh + Roughness map tương phản độ bóng. |
| **Vết hoa văn lặp lại nhân tạo**: Vệt chấm trên đá bị sọc chéo moiré do dùng công thức chia dư tuần hoàn. | **Nhiễu hạt ngẫu nhiên chuẩn PRNG**: Hạt khoáng thạch phân bố Poisson tự nhiên, viền rêu chân đế lượn sóng hữu cơ. |

---

## II. Nguyên Tắc Thiết Kế Hình Học (Mesh & Geometry Architecture)

### 1. Loại bỏ "Lõi Đặc" (Zero-Solid Core Principle)
* **Sai lầm phổ biến**: Khi dựng hoa dạng chùm (hoa tử đằng, hoa chuông, búp sen, mẫu đơn), nối tất cả các đỉnh cánh hoa vào một gốc tọa độ trung tâm `(0, y, 0)`. Khi góc nhìn thay đổi hoặc có ánh sáng ngược, mô hình biến thành một chiếc nón/cánh quạt đặc nghẽn, mất hoàn toàn độ thanh thoát.
* **Quy tắc vàng**:
  - Luôn duy trì bán kính đệm bên trong: $r_{\text{in}} > 0$ (cách cuống hoa một khoảng nhỏ).
  - Tách hoa thành các **vỏ cánh cong xếp tầng độc lập** (Layered Petal Shells) bám quanh một cọng cuống hoa thanh mảnh ($r_{\text{stem}} \approx 0.002 - 0.006 \times \text{LS}$).
  - Cánh hoa có độ võng parabol (`droop`) và độ xòe viền hoa (`flare`), cho phép ánh sáng môi trường và camera nhìn xuyên qua các khe hở.

```typescript
// Ví dụ: Bán kính gắn cánh hoa KHÔNG BAO GIỜ đặt tại (0, 0, 0)
const rIn = 0.012 * LS; // Điểm bắt đầu cánh hoa
const rOut = rIn + rDist;
const rTipExt = rOut + petalL * Math.sin(tiltDownRad) + flareOutRad;
```

---

### 2. Thuật toán Ôm Sát Bề Mặt Tiết Diện (Surface-Conformal Wrapping)
* **Vấn đề "Lõi đâm xuyên" (Trường hợp dây leo quấn cột vuông)**:
  - Cột trụ gỗ có tiết diện vuông cạnh $W$, khoảng cách từ tâm ra mặt phẳng là $0.5 \times W$, nhưng khoảng cách từ tâm ra 4 góc nhọn là $\frac{\sqrt{2}}{2} W \approx 0.707 \times W$.
  - Nếu chỉ dùng bán kính tròn cố định $R$, khi quay qua góc nhọn, dây leo sẽ bị chôn vùi trong cột $\rightarrow$ các mặt phẳng của cột cắt ngang dây leo tạo ra các mảng đâm xuyên kỳ dị.
* **Công thức toán học giải quyết triệt để**:
  Tính khoảng cách chính xác từ tâm cột ra biên hình học tại mọi góc $\theta$:
  $$\text{distToSurface}(\theta) = \frac{W \times 0.5}{\max(|\cos\theta|, |\sin\theta|)}$$
  Khoảng cách đặt tâm dây leo an toàn tuyệt đối:
  $$\text{contactDist}(\theta) = \text{distToSurface}(\theta) + r_{\text{vine}}(\theta) \times (0.92 \sim 0.95) + \text{bulge}$$

```typescript
// Tính chuẩn xác bề mặt cột vuông ở mọi góc theta
const cosA = Math.cos(ang);
const sinA = Math.sin(ang);
const maxAxis = Math.max(Math.abs(cosA), Math.abs(sinA), 0.0001);
const distToSurface = (postW * 0.5) / maxAxis;

// Bán kính thân cây tại độ cao u
const rVineNow = THREE.MathUtils.lerp(rBase, rTip, Math.pow(u, 0.85));
const contactDist = distToSurface + rVineNow * 0.94 + Math.max(0, bulge);

const vx = px + cosA * contactDist;
const vz = pz + sinA * contactDist;
```

---

### 3. Khử "Ống Cơ Khí" Trơn Tuột bằng Múi Cơ Bắp & U Bướu (`createGnarledTube`)
* Thân gỗ thực vật trong tự nhiên không bao giờ là hình nón cụt trơn láng.
* Cần tích hợp 2 hàm biến thiên trong vòng lặp tạo đỉnh của ống (`Frenet Frames`):
  1. **Múi cơ bắp dọc vỏ cây (Longitudinal Muscle Ridges)**: Biến thiên theo góc tròn $\alpha$ quanh ống.
  2. **U bướu sần sùi (Knot Burls)**: Biến thiên theo trục dọc $t$ của cành.

```typescript
// Biến thiên bán kính sinh học
const baseR = THREE.MathUtils.lerp(r0, r1, Math.pow(t, 0.85)); // Vuốt nhọn phi tuyến
const burl = Math.sin(t * burlFreq + seed) * burlAmp;           // U bướu nổi phình
const ridge = Math.cos(a * 4.0 + t * 5.0 + seed) * (baseR * 0.16); // 4 dải múi gân cơ bắp
const r = Math.max(0.003 * LS, baseR + burl + ridge);
```

---

### 4. Định Hướng Sinh Trưởng của Cuống Lá (Radial Outward Growth)
* **Điểm Pivot của lá**: Luôn dịch chuyển tâm tọa độ hình học (`geometry.translate`) về cuống lá ($Y = 0$), không để tâm ở giữa phiến lá.
* **Véc-tơ mọc tự nhiên**: Véc-tơ cuống lá phải tính từ **tâm của vật thể mẹ gần nhất** hướng ra ngoài, không tính từ gốc tọa độ thế giới:
  $$\vec{v}_{\text{radial}} = \text{normalize}(p_x - \text{parent}_x, 0, p_z - \text{parent}_z)$$
  Điều này đảm bảo mọi lá non, chồi cây đều xòe ra ngoài không gian mở, không bao giờ đâm ngược vào tường, cột gỗ hay hòn non bộ.

---

### 5. Hệ Thống Phân Cấp Không Đồng Nhất (Heterogeneous Hierarchy)
Thiên nhiên không có sự đồng dạng. Mọi hệ thống thực vật/cảnh quan phải được phân làm tối thiểu 3 cấp bậc:

```
[HỆ THỐNG CÀNH VÀ DÂY LEO]
├── Cấp 1 (Primary Limbs): Cành mẹ cổ thụ, đường kính lớn, u bướu gồ ghề (burlAmp cao)
├── Cấp 2 (Secondary Limbs): Cành cấp hai phân nhánh, bò ngang giàn
└── Cấp 3 (Whippy Twigs): Nhánh tơ thanh mảnh, uốn lượn tự do, buông rủ vượt mép giàn

[HỆ THỐNG LÁ - FOLIAGE]
├── Lá Già Tán Chính (Mature): Bản lá to (0.38m x 0.56m), trĩu vòm cong do trọng lực, xanh ngọc sẫm
└── Lá Non & Chồi Tơ (Young Sprouts): Bản lá nhỏ (0.20m x 0.30m), vểnh đón nắng, vàng chanh/lime

[HỆ THỐNG HOA - BLOOMS]
├── Đại Chùm Rủ Dài (Grand Cascades - ~20%): Dài 1.2m - 1.4m, rủ lơ lửng giữa khoảng thoáng giàn
├── Chùm Hoa Tiêu Chuẩn (Standard - ~50%): Dài ~0.7m, tím hoa cà rực rỡ
└── Chùm Hoa Non / Búp Nụ (Bud Spikes - ~30%): Dài ~0.4m, tím sẫm khép cánh, nằm ở rìa cành tơ
```

---

## III. Triết Lý & Kỹ Thuật Texture PBR Thủ Công (Procedural PBR Texturing)

### 1. Triệt Tiêu Moiré Bằng PRNG Chuẩn (`mulberry32`)
* Khi tạo texture đá hoa cương, vỏ cây hoặc cát sỏi, **tuyệt đối không** dùng công thức chia dư tuần hoàn `x = (i * step) % size`, vì các bước nhảy số học này sẽ tạo ra các đường sọc chéo song song giả tạo (hiện tượng vân Moiré).
* Luôn sử dụng bộ sinh số ngẫu nhiên giả lập hạt giống xác định (`mulberry32(seed)`):

```typescript
import { mulberry32 } from "../flora-geometry";
const rng = mulberry32(88812);

// Phân bố Poisson tự nhiên cho 3.500 hạt khoáng thạch granite
for (let s = 0; s < 3500; s++) {
  const sx = rng() * size;
  const sy = rng() * size;
  const sr = 0.8 + rng() * 1.8;
  // Phân bố: 40% Biotite đen, 35% Thạch anh trắng, 25% Feldspar ngà
}
```

---

### 2. Kỹ Thuật Tạo Map PBR Đồng Bộ từ 1 Canvas
Để đạt hiệu năng cao và đồng nhất về chi tiết, tạo đồng thời 3 bản đồ trong một hàm:
1. **Diffuse Canvas (`CanvasTexture`, sRGB)**: Màu sắc cơ bản, chuyển màu hữu cơ, vết thời gian.
2. **Roughness Canvas (`CanvasTexture`, Linear/NoColorSpace)**: Quy định vùng bóng/nhám.
3. **Normal Map (`DataTexture`, RGBAFormat)**: Dập nổi vi mô tạo qua giải thuật `heightToNormal`.

| Thành phần | Vùng Màu Sẫm / Rãnh Khe | Vùng Nổi Bật / Bề Mặt Mài Bào | Vết Tích Thời Gian |
| :--- | :--- | :--- | :--- |
| **Vỏ thân cây** | Rãnh nứt espresso sẫm, độ nhám cao (`#f5f5f5` $\approx 0.96$) | Gờ múi cơ bắp hổ phách, bóng lụa satin (`#a3a3a3` $\approx 0.64$) | Đốm địa y xám xô thơm (*sage lichen*) lốm đốm |
| **Trụ gỗ giàn** | Rãnh thớ gỗ hè và lỗ chân lông nhám (`#e1e1e1` $\approx 0.88$) | Mặt gỗ bào mịn phẳng, độ bóng lụa (`#b8b8b8` $\approx 0.72$) | Vết nhát bào vát cổ truyền Nhật Bản (*Chōna ripples*) |
| **Chân đá Granite** | Khe đục nứt chêm nhám (`#ffffff` $\approx 1.0$) | Hạt khoáng thạch anh bắt sáng lấp lánh (`#8c8c8c` $\approx 0.55$) | Vùng rêu ẩm màu ô-liu bò từ mép tiếp đất (*Wabi-Sabi*) |

---

### 3. Vết Thời Gian & Độ Ẩm Chân Tiếp Đất (Wabi-Sabi Patina)
Vật thể kiến trúc trong vườn Nhật không bao giờ có màu đều từ trên xuống dưới.
* Đáy chân tảng đá và chân cột gỗ phải có **dải chuyển sắc ẩm ướt lượn sóng** tiếp giáp mặt đất:
```typescript
// Biên giới rêu lượn sóng tự nhiên, không dùng đường thẳng
for (let x = 0; x < size; x += 4) {
  const mossY = size * 0.72 + Math.sin(x * 0.04) * 16 + Math.cos(x * 0.09) * 10 + (rng() - 0.5) * 8;
  const colGrad = ctx.createLinearGradient(x, mossY, x, size);
  colGrad.addColorStop(0.0, "rgba(55, 68, 38, 0)");
  colGrad.addColorStop(0.3, "rgba(68, 88, 42, 0.45)"); // Rêu xanh ô-liu
  colGrad.addColorStop(0.7, "rgba(38, 50, 24, 0.75)"); // Đất ẩm ngấm nước
  colGrad.addColorStop(1.0, "rgba(26, 34, 18, 0.92)");
  ctx.fillStyle = colGrad;
  ctx.fillRect(x, mossY, 4, size - mossY);
}
```

---

## IV. Cấu Hình Material & Tối Ưu Hóa Rendering

### 1. Bảng Thông Số Chuẩn Cho Từng Vật Liệu
| Vật Liệu | `roughness` | `metalness` | `normalScale` | `side` | Ghi chú PBR |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Chân đế đá tảng** | `0.90` | `0.02` | `(1.6, 1.6)` | `FrontSide` | Roughness map tạo ánh sáng lấp lánh trên hạt thạch anh |
| **Trụ gỗ tuyết tùng** | `0.78` | `0.02` | `(1.2, 1.2)` | `FrontSide` | Thớ gỗ chạy dọc, độ bóng satin mờ của gỗ tự nhiên |
| **Vỏ thân dây leo** | `0.82` | `0.03` | `(2.2, 2.2)` | `DoubleSide` | Độ sâu normal cao để bắt bóng múi cơ bắp, tránh xuyên thủng |
| **Phiến lá cây** | `0.68` | `0.02` | `(1.2, 1.2)` | `DoubleSide` | `alphaTest: 0.25`, gân lá nổi bật, viền non bắt sáng |
| **Cánh hoa tử đằng** | `0.72` | `0.02` | `(1.5, 1.5)` | `DoubleSide` | `vertexColors: true`, gradient từ tím sẫm tới phớt bạc |

---

### 2. Chuyển Động Gió Tự Nhiên (Harmonic Compound Physics)
Không dùng hàm `Math.sin(time)` đơn lẻ cho toàn bộ cụm hoa. Thay vào đó:
1. **Pha ban đầu ngẫu nhiên theo tọa độ không gian**: $\text{phase} = \text{rand} + x \times 0.8 + z \times 1.2$.
2. **Giao thoa 2 tần số sóng gió**:
   $$\theta_Z = \sin(\text{time} \times 1.35 + \text{phase}) \times \text{swayAmp}$$
   $$\theta_X = \cos(\text{time} \times 0.92 + \text{phase} \times 1.4) \times (\text{swayAmp} \times 0.45)$$
3. **Biên độ tỷ lệ nghịch với khối lượng**: Cành hoa lớn nặng đung đưa chậm biên độ sâu; hoa non nhỏ rung rinh tần số cao.

---

## V. Chuỗi Workflow 5 Bước Chế Tác Đá Cảnh, Thác Nước & Kiến Trúc Đá (Sakuteiki Lithic & Architecture Pipeline)

> Đúc kết từ quá trình nâng cấp toàn diện **Thác Nước Đa Tầng (`WaterfallCascade`)**, **Đá Cảnh & Đá Kè Bờ (`RockGeometry` / `StoneStacks` / `Gogan-ishi`)** và **Đèn Đá Vườn Nhật (`Kasuga-dōrō` & `Yukimi-dōrō`)**. Mọi AI Agent khi chế tác hoặc tinh chỉnh tài sản 3D mới phải tuân thủ nghiêm ngặt 5 bước này.

```mermaid
flowchart LR
    A["Bước 1: Giải phẫu Tham khảo & Tỉ lệ<br/>(Sakuteiki & World Scale)"] --> B["Bước 2: Điêu khắc Toán học Liền khối<br/>(Continuous Parametric Sculpting)"]
    B --> C["Bước 3: Tách Vertex AO &<br/>3D Triplanar Shader"]
    C --> D["Bước 4: Hiệu chuẩn Màu Vật lý<br/>(Linear sRGB & Rhizoid Rim)"]
    D --> E["Bước 5: Vòng lặp Soi lỗi Trực quan<br/>(capture-mesh.ts + view_file)"]
    E -- "Phát hiện lỗi vi mô (Normals, UV, Khớp nối)" --> B
```

---

### Bước 1: Phân Tích Giải Phẫu Ảnh Tham Khảo & Chuẩn Hóa Tỉ Lệ Thế Giới (Reference Deconstruction & World-Scale Audit)

1. **Đối chiếu Ảnh Tham Khảo & Nguyên lý *Sakuteiki* (作庭記)**:
   - Luôn phân tách đối tượng thành các thành phần có chức năng sinh thái / kiến trúc rõ ràng trước khi viết code:
     - **Thác nước (*Taki-gumi*)**: Đỉnh núi đá *Horai-zan* (蓬莱山) $\rightarrow$ Đá kẹp dòng *Mizu-wakare-ishi* (水分石) $\rightarrow$ Phiến đá đỡ nước tràn *Mizuochi-ishi* (水落石) có rãnh soi dẫn nước $\rightarrow$ Đá rẽ sóng chân thác *Nami-wake-ishi* (波分石).
     - **Đá kè bờ (*Gogan-ishi* / 護岸石)**: Tuyệt đối không xếp gạch vuông công nghiệp (`RoundedBoxGeometry`) đều tăm tắp. Phải tạo bộ sưu tập tối thiểu **6 phôi đá cuội đẽo tay bất đối xứng** (với hạt giống `seed` khác nhau), xoay đảo chiều (`0` hoặc $\pi$) và biến thiên kích thước dọc theo đường cong bờ hồ.
     - **Đèn đá (*Tōrō* / 灯籠)**: Phân biệt rõ đèn trụ lục giác **Kasuga-dōrō (春日灯籠)** trên lối đi và đèn 4 chân ngắm tuyết **Yukimi-dōrō (雪見灯籠)** đặt trên phiến đá rêu sát mặt nước.
2. **Kiểm toán Tỉ lệ Không gian Toàn cảnh (World-Space Scale Audit)**:
   - **Cảnh báo lỗi kinh điển**: Trong `pond-environment.ts`, hằng số `LAND_SCALE = 1 / 0.42 = 2.381` dùng cho địa hình chung. Nếu nhân trực tiếp một mô hình kiến trúc có kích thước mét thực (ví dụ đèn đá cao `2.02m`) với `LAND_SCALE`, nó sẽ biến thành tòa tháp cao **`4.81` world units** (cao gấp 3 lần vách núi thác nước `1.73` units và gấp 5 lần tảng đá bờ hồ!).
   - **Quy tắc bắt buộc**: Luôn kiểm tra tương quan chiều cao trong không gian thế giới (`World Units`) giữa:
     - Cá Koi trưởng thành (`~0.8 – 1.0u`)
     - Đá tảng bờ hồ (`0.6 – 1.1u`)
     - Đèn đá *Yukimi-dōrō* (`1.25u`) & *Kasuga-dōrō* (`1.77u` với `LANTERN_SCALE = 1.12`)
     - Vách núi thác nước (`1.73u` với `WATERFALL_SCALE = 0.68`)

---

### Bước 2: Điêu Khắc Toán Học Liền Khối Thay Cho Ghép Khối Cơ Bản (Continuous Parametric Sculpting vs. Primitive Kitbashing)

Tuyệt đối không lắp ghép các khối `Box`, `Cylinder`, `Torus`, `Cone` thô sơ. Sử dụng 5 kỹ thuật điêu khắc hình học sau:

1. **Vát Phẳng Phân Lớp Địa Chất Có Độ Bo Mềm (`Multi-Plane Cleavage Scraping` trong [`src/engine/rock-geometry.ts`](file:///f:/projects/koi3dV2/src/engine/rock-geometry.ts))**:
   - Đá hoa cương (*Inada-ishi*) trải qua phong hóa có các mặt vát phẳng nhưng gờ cạnh đã được bào mòn tự nhiên. Sử dụng tham số `softness` ($0.0 \rightarrow 0.35$) khi cắt mặt phẳng và hàm `smoothstep` ở đáy để tạo mặt đế phẳng liên tục $C^1$ giúp tảng đá "ngồi" đầm chắc trên mặt đất mà không bị lơ lửng.
2. **Mái Kiến Trúc Lục Giác Võng *Sori* & Kiểm Soát Chiều Pháp Tuyến ([`buildKasaRoofGeo`](file:///f:/projects/koi3dV2/src/engine/stone-lantern.ts#L168-L261))**:
   - Dựng mái từ các vòng đa giác đồng tâm (`ringSpecs`) kết hợp phương trình độ võng *Sori*:
     $$y(t) = y_{\text{fascia}} + (H - y_{\text{fascia}}) \cdot t - \sin(t\pi) \cdot d_{\text{sori}} + \text{cornerLift}(t) \cdot |2f - 1|^{1.8}$$
   - **Quy tắc Chiều Quấn Tam Giác (Outward Winding Order)**: Trong hệ tọa độ Three.js ($x = r\cos\theta, z = r\sin\theta$, trục $+Y$ hướng lên), khi góc $\theta$ tăng từ $0 \rightarrow 2\pi$, véc-tơ tiếp tuyến hướng theo $+Z$ tại $\theta=0$. Để pháp tuyến luôn hướng **ra ngoài và lên trên** $\vec{N} = (+dy, -dr, 0)$ trên toàn bộ gầm mái (soffit), diềm mái (fascia) và lưng mái (slope), thứ tự nối đỉnh giữa vòng `row0` $(a, b)$ và `row1` $(d, c)$ **bắt buộc phải là `(a, c, b)` và `(a, d, c)`**.
3. **Sống Mái & Cuộn Dương Xỉ 3D Liền Khối ([`buildCornerRibAndWarabiteGeo`](file:///f:/projects/koi3dV2/src/engine/stone-lantern.ts#L268-L303))**:
   - Dùng một đường cong `THREE.CatmullRomCurve3` duy nhất chạy từ cổ sen *Ukebana* dọc theo sống mái *Kudarimune* rồi uốn xoắn ốc 3D ở đầu mái để tạo cuộn mầm dương xỉ **Warabite (蕨手)** bằng `TubeGeometry`.
4. **Đục Thủng Đá Thật Bằng `THREE.Shape` & `ExtrudeGeometry` ([`buildSunOrMoonPanelGeo`](file:///f:/projects/koi3dV2/src/engine/stone-lantern.ts#L386-L433))**:
   - Khi tạo cửa sổ Nhật luân (Mặt Trời tròn) hoặc Nguyệt luân (Trăng khuyết) trên buồng lửa *Hibukuro*, khởi tạo `THREE.Shape` hình chữ nhật, đẩy đường biên lỗ thủng `THREE.Path` vào `shape.holes`, và đùn khối bằng `ExtrudeGeometry({ bevelEnabled: true })` để có vách đá chạm thủng thật sự.
5. **Quy Tắc Đồng Bộ Góc Lục Giác & Mặt Đất Cục Bộ (`Local Ground Seating`)**:
   - Trong Three.js, `new THREE.CylinderGeometry(r, r, h, 6)` khi `rotation.y = 0` có 6 đỉnh nằm tại góc $\theta = 30^\circ, 90^\circ, 150^\circ, 210^\circ, 270^\circ, 330^\circ$ ($\frac{\pi}{6} + k\frac{\pi}{3}$). Không cộng thêm `rotation.y = Math.PI / 6` vào các tầng trụ lục giác để tránh lệch góc $30^\circ$ giữa đế, bệ và mái.
   - Các chi tiết phụ đặt quanh chân đế (như sỏi chân đèn *Koke-ishi*) phải đặt tại mặt phẳng đất cục bộ `y = 0` của nhóm (`group`), **không** lấy `terrainH(x + px, z + pz) - terrainH(x, z)` vì tại gốc tọa độ `(0, 0)` của Mesh Inspector, độ dốc đáy hồ sẽ làm các viên sỏi bị bay lơ lửng giữa không trung.

---

### Bước 3: Kiến Trúc Tách Bạch "Vertex Color AO" và "3D World-Space Triplanar Shader"

1. **Nguyên nhân lỗi "Đá bị ám màu xanh vàng loang lổ"**:
   - Khi nhuộm màu xanh của rêu trực tiếp vào đỉnh (`vertexColors`) của các lưới ít đa giác (như bậc đá lục giác hay mái đèn), GPU sẽ nội suy tuyến tính màu xanh đó qua các tam giác lớn. Những vùng mà Fragment Shader quyết định là "đá trần" (`mossDensity = 0`) vẫn bị nhân với `vColor` xanh lá $\rightarrow$ biến đá hoa cương trắng thành màu vàng chanh nhợt nhạt.
2. **Quy tắc Phân tách Trách nhiệm (Separation of Concerns)**:
   - **Vertex Color trên Đá Chạm Khắc ([`bakeCarvedGraniteVertexColors`](file:///f:/projects/koi3dV2/src/engine/stone-lantern.ts#L56-L90))**: Chỉ lưu **Ambient Occlusion (AO) khe tiếp giáp** ở đáy mỗi tầng đá (`0.84`) và độ bắt sáng cạnh vát ở đỉnh (`1.03`) với sắc thái khoáng vật trung tính (`RGB` xấp xỉ nhau).
   - **3D World-Space Triplanar Granite Shader ([`withSolidStone`](file:///f:/projects/koi3dV2/src/shaders/rock-solid.ts))**: Phóng chiếu hạt khoáng thạch 3 chiều trong không gian thế giới (`vWPos`), tạo tinh thể thạch anh trắng, feldspar ngà và vảy mica đen (biotite) sắc nét trên mọi mặt đứng mà không phụ thuộc vào độ giãn UV.
   - **Căn chỉnh UV Từng Mặt cho Lồng Đèn Phát Sáng**: Với lõi giấy *Washi Shoji* 6 cạnh, tách lưới `toNonIndexed()` và ánh xạ UV của từng mặt lục giác vào vùng tâm `[0.12 .. 0.88]` của texture `shojiTex` để loại bỏ đường viền khung gỗ đen cắt ngang cửa sổ tròn.

---

### Bước 4: Hiệu Chuẩn Không Gian Màu Vật Lý (True Linear sRGB & Viền Rễ Sinh Học)

Trong WebGL PBR kết hợp bộ lọc **ACESFilmic Tone Mapping**, mọi phép tính trong GLSL diễn ra trong **không gian màu Linear sRGB**:

1. **Chống "Đá Đen Thui" (Albedo & Capillary Waterline Calibration)**:
   - Nền đá hoa cương *Inada-ishi* phải có màu diffuse sáng ấm (`#d8dad4` trên texture, `0xe6e8e0` trên material).
   - Dải đá sẫm màu do ngấm nước mao dẫn (`wetStone` trong [`src/shaders/underwater.ts`](file:///f:/projects/koi3dV2/src/shaders/underwater.ts#L710)) phải giới hạn chặt ở **`3.8cm`** sát mặt nước (`smoothstep(0.038, -0.01, vWPos.y)`) và chỉ làm tối nhẹ (`* vec3(0.76, 0.79, 0.78)`), tuyệt đối không kéo cao `32cm` hay nhân màu đen đặc.
2. **Chống "Rêu Xanh Chuối Nhợt Nhạt" Bằng Viền Rễ Mùn (`Rhizoid Perimeter Halo`)**:
   - Pha trộn tuyến tính (`mix`) giữa đá trắng (`0.85`) và rêu xanh ở độ đục thấp (`0.35`) trong không gian Linear sRGB sẽ tạo ra màu xanh bạc hà nhợt nhạt (`pastel mint`).
   - **Công thức Rêu Nhung Kyoto (*Sugigoke*) chuẩn vật lý ([`src/shaders/underwater.ts`](file:///f:/projects/koi3dV2/src/shaders/underwater.ts#L648-L688))**:
     - Thu hẹp dải chuyển tiếp biên độ rêu: `mossDensity = smoothstep(0.30, 0.52, combinedMoss)` để tạo cụm rêu dày dặn, giữ **68–75% bề mặt đá trần**.
     - Tạo **viền rễ mùn tối (`rhizoidRimCol = vec3(0.120, 0.135, 0.082)`)** ở rìa cụm rêu (`smoothstep(0.02, 0.24, mossDensity) * (1.0 - smoothstep(0.24, 0.68, mossDensity))`) trước khi pha màu thân rêu.
     - Sử dụng bảng màu Linear sRGB đã hiệu chuẩn gamma:
       - Chân rêu khuất sáng: `vec3(0.032, 0.078, 0.016)` ($\approx$ `#335021` sRGB)
       - Thân rêu nhung lục bảo: `vec3(0.072, 0.172, 0.028)` ($\approx$ `#4b742c` sRGB)
       - Ngọn rêu đón nắng: `vec3(0.145, 0.275, 0.046)` ($\approx$ `#6a913b` sRGB)
     - Kết hợp đạo hàm không gian `dFdx(vWPos)` / `dFdy(vWPos)` để bẻ cong pháp tuyến ở mép đệm rêu và thêm tán xạ ngược chiều nhìn (*Velvet Peach-Fuzz Retro-Scatter*).

---

### Bước 5: Vòng Lặp Kiểm Định Thị Giác Tự Động (`capture-mesh.ts` + `view_file`)

Không bao giờ báo cáo hoàn thành chỉ dựa trên việc biên dịch TypeScript thành công (`tsc --noEmit`). Bắt buộc chạy vòng lặp kiểm định hình ảnh:
1. Chạy lệnh chụp ảnh tự động cho từng biến thể:
   ```bash
   node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=lantern
   node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=lantern --variant=yukimi
   node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=stone_stacks
   node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=waterfall
   ```
2. Dùng công cụ `view_file` mở trực tiếp từng ảnh kết xuất trong `public/screenshots/` để soi 4 tiêu chí:
   - **Tỉ lệ tổng thể (`hero_34`)**: Có bị cao vọt, gầy khẳng khiu hay lùn bẹt không?
   - **Hướng pháp tuyến & Độ kín khít (`kasa_roof`, `hibukuro_chamber`)**: Có mặt nào bị tàng hình do ngược chiều quấn tam giác (back-face culling) hoặc bị hở sáng ở góc ghép nối không?
   - **Tiếp xúc mặt đất & Khớp nối (`kiso_base`, `seating_joint`)**: Sỏi chân đế có chạm đất không? Đầu chân vòm có bị đâm xuyên qua gầm bệ đá không?
   - **Màu sắc & Độ tương phản chất liệu (`granite_texture`)**: Hạt đá hoa cương có rõ nét không? Rêu có độ sâu nhung mượt và viền rễ tự nhiên không?

---

## VI. 7 Quy Luật Phổ Quát Áp Dụng Cho MỌI Mô Hình 3D (Universal Laws for Fauna, Flora, Architecture & Environment)

> Đây là tầng tinh chiết cao nhất của dự án `koi3dv2` — **không chỉ dành cho đá hay thác nước**, mà áp dụng đồng nhất cho **Động vật (Cá Koi, Rùa, Ếch, Chim)**, **Thực vật (Sen, Súng, Tử đằng, Tùng/Bách, Rong)**, **Kiến trúc (Đèn đá, Cầu gỗ, Vọng lâu, Ống trúc Kakehi)** và **Địa cảnh**.

| # | Quy luật Phổ quát (Universal Law) | 🐟 Động vật (Fauna: Koi, Rùa, Chim) | 🌸 Thực vật (Flora: Sen, Tử đằng, Cây) | 🏯 Kiến trúc & Đá (Lantern, Bridge, Rock) |
| :--- | :--- | :--- | :--- | :--- |
| **1** | **Thang Tỉ lệ Thế giới Thống nhất**<br>*(Canonical World-Scale Ruler)* | Koi trưởng thành `0.75–1.05u`; Rùa/Chim `0.18–0.42u`; Cá con `0.12u`. | Lá súng/Hoa sen `0.25–0.48u`; Cây cổ thụ/Giàn hoa `2.2–3.8u`. | Đá bờ `0.6–1.1u`; Đèn đá `1.25–1.77u`; Thác/Cầu/Lầu `1.7–3.2u`. |
| **2** | **Mặt Cong Tham Số & Khớp Vuốt Thon**<br>*(Parametric Surfaces & Socket Taper)* | Thân spline liên tục; gốc vây/chân rùa vuốt thon (`lerp`) cắm sâu vào hốc thân. | Cánh hoa vỏ rỗng $r_{\text{in}} > 0$; cành cây có múi cơ & u bướu (`burl`), gốc cành loe ôm thân chính. | Mái võng *Sori*, cuộn *Warabite* spline liên tục; đầu chân vòm vuốt thon ôm gầm bệ đá. |
| **3** | **Kiểm Toán Chiều Pháp Tuyến Thực**<br>*(Outward Normal & Winding Audit)* | Vây ngực, vây đuôi, yếm rùa phải có pháp tuyến hướng ra ngoài để bắt sáng đúng chiều. | Mặt trên/dưới lá và trong/ngoài cánh hoa phải chuẩn chiều quấn để Subsurface Scattering không bị ngược. | Mái `Kasa`, gầm mái `soffit`, ống tre `Kakehi` phải có tích có hướng $(\vec{v}_1-\vec{v}_0)\times(\vec{v}_2-\vec{v}_0)$ hướng ra ngoài. |
| **4** | **Bất Biến Mặt Đất Cục Bộ `y = 0`**<br>*(Local Ground-Plane Invariance)* | Chân rùa/chim đậu trên cọc/đá tính theo mặt tiếp xúc cục bộ của mỏm đậu. | Rễ cây, bẹ lá sát đất, cánh hoa rụng tính theo mặt phẳng gốc `y = 0` của cụm. | Đế `Kiso`, sỏi `Koke-ishi`, chân cầu đặt tại `y = 0` cục bộ (không lấy `terrainH` tương đối gây bay lơ lửng). |
| **5** | **Phân Tầng Tần Số: Vertex vs. Pixel**<br>*(Frequency Separation Rule)* | **Vertex**: Độ tối bụng/hốc mang.<br>**Pixel**: Đốm Kohaku/Sanke, vảy cá, vân mai rùa sắc nét. | **Vertex**: Gradient gốc-ngọn lá, bóng tán cây.<br>**Pixel**: Gân lá, nhụy hoa, vết nứt vỏ cây. | **Vertex**: AO khe chạm khắc trung tính (`RGB` cân bằng).<br>**Pixel**: Hạt thạch anh 3D Triplanar, nan gỗ Kumiko, cụm rêu. |
| **6** | **Chuẩn Linear sRGB & Viền Sinh Học**<br>*(Linear sRGB & Transition Selvage)* | Tránh đen cháy ở lưng; đốm đỏ/đen trên da trắng có viền sắc tố mảnh để không bị bợt màu hồng phấn. | Màu lá/hoa tươi tắn dưới ACESFilmic; mép cánh hoa/lá có viền gân chuyển sắc tự nhiên. | Đá trắng ngà sáng (`#d8dad4`), dải ướt `3.8cm`; cụm rêu có **viền rễ mùn tối (`rhizoidRimCol`)** chống loang màu xanh chuối. |
| **7** | **Kiểm Định Thị Giác Vòng Khép Kín**<br>*(4-Angle Closed-Loop Visual QA)* | Soi 4 góc: `isometric_34`, `swimming_side`, `top_down`, `mouth_jaw / shell_macro`. | Soi 4 góc: `hero_34`, `canopy_topdown`, `base_root`, `bloom_macro / bark_macro`. | Soi 4 góc: `hero_34`, `roof / top_cairn`, `base / seating_joint`, `chamber / granite_texture`. |

---

### Chi tiết Kỹ thuật của 7 Quy Luật Phổ Quát

#### Quy luật 1: Thước Đo Tỉ Lệ Thế Giới Chuẩn (`Canonical World-Scale Ruler`)
- Mọi đối tượng khi đưa vào `pond-environment.ts` phải được đối chiếu kích thước cuối cùng (`localBoundingBox * worldScale`) với **Cá Koi trưởng thành (`~1.0 world unit`)** làm đơn vị chuẩn (1 Koi-length).
- **Cấm tuyệt đối** việc nhân tự động mọi vật thể trên bờ với `LAND_SCALE = 2.381` mà không kiểm tra chiều cao thực tế trong cảnh.

#### Quy luật 2: Khớp Nối Vuốt Thon & Âm Khớp (`Socket-Taper & Root-Sink Jointing`)
- Ở mọi vị trí mà bộ phận con (cành cây, cuống lá, vây cá, chân rùa, chân đèn đá, thanh lan can) gắn vào bộ phận mẹ:
  1. **Root Sink (Âm gốc)**: Điểm đầu của đường spline bộ phận con phải lùi vào sâu bên trong thể tích bộ phận mẹ một khoảng $\Delta d \approx 0.15 \sim 0.30 \times R_{\text{parent}}$.
  2. **Socket Taper (Vuốt thon đầu khớp)**: Nếu bộ phận mẹ có mặt vát nghiêng (như gầm bệ đá `Chūdai` hay mép mai rùa), tiết diện của bộ phận con tại $t \in [0.78, 1.0]$ phải được thu nhỏ dần (`THREE.MathUtils.lerp(1.0, 0.70, ...)`) để không bao giờ đâm thủng qua mặt vát của bộ phận mẹ.

#### Quy luật 3: Cấm Dùng `DoubleSide` Để Che Giấu Lỗi Pháp Tuyến (`No DoubleSide Normal Masking`)
- Bật `side: THREE.DoubleSide` chỉ làm tam giác hiển thị ở cả 2 mặt nhưng **không tự động đảo chiều vector pháp tuyến `normal` trong Vertex Shader** nếu thứ tự đỉnh bị ngược. Hệ quả là mặt hướng lên trời sẽ nhận ánh sáng của mặt úp xuống đất (`dot(N, sunDir) < 0` $\rightarrow$ mặt trên tối sầm, mặt dưới phát sáng ngược!).
- **Bắt buộc**: Mọi mặt cong khép kín hoặc vỏ có độ dày (thân cá, mai rùa, thân tre, mái ngói, mái đá, tảng đá) phải dùng `FrontSide` và đảm bảo thứ tự đỉnh tạo pháp tuyến hướng ra ngoài. Chỉ dùng `DoubleSide` cho các phiến mỏng thực sự 1 lớp (như cánh hoa mỏng, phiến lá, vây lụa).

#### Quy luật 4: Tách Bạch Tần Số Giữa Vertex Attribute và Fragment Shader (`Frequency Separation Principle`)
- **Định lý**: Tần số không gian của dữ liệu màu phải nhỏ hơn hoặc bằng một nửa tần số lấy mẫu (mật độ lưới đa giác - Định lý lấy mẫu Nyquist trên Mesh).
  - Nếu lưới có tam giác lớn (như mặt đá phẳng, thân cột, mái nhà, phiến lá ít lưới), **Vertex Color (`vColor`) chỉ được phép chứa tín hiệu tần số thấp**: độ tối khe kẽ (Crevice AO), độ ẩm chân đế, hoặc chuyển sắc mượt từ gốc đến ngọn.
  - Mọi chi tiết có biên giới sắc nét hoặc tần số cao (đốm màu Kohaku, vân vảy, vết nứt vỏ cây, hạt khoáng thạch granite, đám rêu, khung cửa Kumiko) **bắt buộc phải tính trong Fragment Shader hoặc Texture** (ưu tiên 3D World-Space Triplanar cho bề mặt có độ dốc lớn để không bị giãn UV).

#### Quy luật 5: Hiệu Chuẩn Chuyển Tiếp Biên Giới Bằng "Viền Ranh Giới Tự Nhiên" (`Biological / Material Selvage Rim`)
- Trong tự nhiên, không có hai chất liệu tương phản nào (rêu xanh trên đá trắng, đốm đỏ trên da cá trắng, vảy sừng trên mai rùa) hòa trộn kiểu "mờ dần 50% alpha" trên một vùng rộng — cách pha `mix(colA, colB, smoothstep(0.1, 0.8, mask))` trong không gian Linear sRGB luôn tạo ra một dải màu phấn nhợt nhạt giả tạo (pastel wash).
- **Công thức Chuyển Tiếp Tự Nhiên**:
  1. Dựng biên độ dốc đứng: `mask = smoothstep(0.32, 0.52, signal)`.
  2. Tính dải viền biên giới mỏng: `rim = smoothstep(0.02, 0.24, mask) * (1.0 - smoothstep(0.24, 0.68, mask))`.
  3. Pha màu viền hữu cơ sẫm nhẹ (`selvageColor`: viền rễ mùn `rhizoidRimCol` cho rêu, viền sắc tố melanin cho đốm cá/mai rùa, viền gỗ cháy nhẹ cho khớp mộng) tại `rim` trước khi pha màu chính theo hàm mũ `pow(mask, 0.8)`.

---

## VII. Checklist Tổng Thể Trước Khi Hoàn Thành Bất Kỳ Mô Hình 3D Nào

1. [ ] **Kiểm toán Tỉ lệ Thế giới (World Scale)**: Kích thước `localSize * scale` đã hài hòa với Cá Koi (`~1.0u`), Đá bờ (`0.6–1.1u`), Đèn đá (`1.25–1.77u`) và Thác nước (`1.73u`) chưa?
2. [ ] **Khử lõi đặc & Khối Lego**: Đã thay các khối `Box`/`Cone`/`Torus` rời rạc bằng mặt cong tham số liên tục (`LatheGeometry`, `TubeGeometry`, `ExtrudeGeometry`, hoặc lưới đa giác võng *Sori*) và vuốt thon các đầu khớp nối (`Socket Taper`) chưa?
3. [ ] **Kiểm toán Pháp tuyến & Mặt đất cục bộ (`y = 0`)**: Đã kiểm tra chiều quấn tam giác (không có mặt bị tàng hình dưới `FrontSide`) và đặt toàn bộ chi tiết chân đế trên mặt phẳng `y = 0` cục bộ chưa?
4. [ ] **Tách bạch Tần số Vertex AO & Pixel Detail**: Vertex color đã giữ ở dải tần số thấp (AO / gradient mượt), nhường chi tiết sắc nét cho Fragment Shader / 3D Triplanar / UV per-face chưa?
5. [ ] **Chuẩn hóa Linear sRGB & Viền Biên Giới (`Selvage Rim`)**: Màu sắc dưới ACESFilmic đã tránh được lỗi "đen cháy" hoặc "loang màu phấn nhạt" nhờ viền chuyển tiếp tự nhiên chưa?
6. [ ] **Kiểm định Thị giác 4 Góc Độ (`capture-mesh.ts` & `view_file`)**:
   - Đã chạy `node ./node_modules/tsx/dist/cli.mjs scripts/capture-mesh.ts --target=<id>` (cho tất cả các `variant`) và dùng `view_file` kiểm tra trực tiếp từng bức ảnh trong `public/screenshots/` chưa?


