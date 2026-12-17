# FretLab — Audio to Guitar Tab

Web app tiếng Việt theo phong cách music-analysis studio. Chức năng được nối với Jam Jam REST API để nhận đầu ra audio-to-tab, melody JSON, chord analysis và key/BPM. Hosting dự kiến: Cloudflare Pages, địa chỉ miễn phí dạng `*.pages.dev`.

## Trạng thái

Đây là bộ khung triển khai được. Giao diện, upload, API proxy, theo dõi job, tải file và các vùng hiển thị đã được dựng. Tác vụ phân tích thật cần một API key Jam Jam hợp lệ và quota còn lại. Chưa thể kiểm chứng quota hoặc chạy một tác vụ audio thật khi chưa có API key của chủ web.

Các đầu ra hiện được hỗ trợ:

- `ascii-tab`: Guitar tab dạng text.
- `pdf-tab`: PDF guitar tab.
- `melody-json`: nốt / melody dạng JSON.
- `chords-lab`: phân tích hợp âm.
- `key-bpm`: key và tempo.
- `midi`: file MIDI.

Người dùng có thể chạy từng loại trên cùng một file audio để tránh tạo nhiều job/quota không cần thiết.

## 1. Tạo API key

1. Tạo tài khoản tại Jam Jam: <https://jam-jam.org/>.
2. Mở **Settings → API keys** và tạo key có scope `convert:write` và `convert:read`.
3. Sao chép key bắt đầu bằng `jj_live_`. Key chỉ hiển thị lúc tạo; đừng đưa key vào frontend hoặc commit lên GitHub.
4. Đọc quota trước khi sử dụng nhiều: <https://jam-jam.org/developers/>.

API chuyển đổi có quota theo gói tài khoản. File và kết quả job theo tài liệu API được xóa sau 24 giờ. Khi dùng FretLab, file được gửi tới Jam Jam để phân tích; không coi đây là xử lý hoàn toàn offline.

## 2. Đưa mã nguồn lên GitHub

1. Tạo repository mới, ví dụ `fretlab`.
2. Upload toàn bộ nội dung thư mục này lên repository (giữ nguyên thư mục `functions/` ở thư mục gốc và `public/`).
3. Đặt repository ở chế độ **Private** nếu không muốn công khai mã nguồn. Cloudflare Pages Git integration hỗ trợ cả repository private.

## 3. Deploy miễn phí với Cloudflare Pages

1. Mở <https://dash.cloudflare.com/> → **Workers & Pages** → **Create application** → **Pages** → **Connect to Git**.
2. Chọn repository `fretlab` vừa tạo.
3. Cấu hình build:
   - Framework preset: **None**
   - Build command: để trống
   - Build output directory: `public`
4. Deploy. Cloudflare sẽ cấp địa chỉ dạng `https://ten-du-an.pages.dev`.
5. Trong dự án Cloudflare Pages, mở **Settings → Variables and Secrets → Add**.
6. Tạo secret tên chính xác `JAM_JAM_API_KEY`, dán API key Jam Jam, bật **Encrypt**, rồi Save.
7. Redeploy nếu được yêu cầu. Không đặt API key trong file `app.js`, `index.html`, `wrangler.toml` hay GitHub.

Cloudflare Pages Free có giới hạn theo gói; xem trang giới hạn chính thức: <https://developers.cloudflare.com/pages/platform/limits/>.

## 4. Chạy thử trên máy tính

Cần Node.js cài sẵn. Tại thư mục gốc:

```bash
npm install -g wrangler
```

Tạo file `.dev.vars` (không commit file này):

```dotenv
JAM_JAM_API_KEY="jj_live_dan_api_key_cua_ban_vao_day"
```

Chạy local:

```bash
npx wrangler pages dev public
```

Mở URL local do Wrangler in ra.

## Lưu ý về độ chính xác

Audio-to-tab là bài toán nhận diện nhạc đa âm phức tạp. Bản tab AI nên được xem là bản nháp; distortion, nhiều nhạc cụ cùng dải tần, tuning khác chuẩn và bản thu live có thể làm sai nốt hoặc vị trí dây/phím. Hãy nghe đối chiếu và chỉnh lại trước khi dùng.
