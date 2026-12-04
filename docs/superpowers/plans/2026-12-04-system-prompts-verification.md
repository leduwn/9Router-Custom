# System Prompts — bằng chứng kiểm thử và rollout

Ngày 04/12/2026. Code tính năng và sửa lỗi rà soát: `d9cd297d` → `13299a5f`, trên nền `61a3ebaf`.

## Kết quả đã xác minh

- 169 test liên quan, 10 file: policy/validation, repository và backup, API, preview bị giới hạn, draft ID trên LAN HTTP, routing/adapter/fallback/Fusion, injector, key-access và Claude keepalive đều pass.
- Full Vitest trên code trước thay đổi: 4.993 test, 4.813 pass, 78 fail. Trên code mới: 5.050 test, 4.872 pass, 76 fail. So sánh tên từng test lỗi và từng suite lỗi: không có lỗi mới. Các failure còn lại có sẵn trong baseline; không sửa các provider/OAuth/translator/test live ngoài phạm vi. Test capacity-adapter bổ sung sau full run cũng pass trong tập 169 test.
- Lint các file mới pass. Windows production build được dừng khi sử dụng nhiều RAM; Linux Docker production build hoàn tất, sinh 154 trang. Source manifest/dependency không đổi; Docker dùng quy trình npm install hiện có.
- Container thử nghiệm dùng DB riêng và upstream Node HTTP giả lập, không dùng tài khoản Google/Claude thật. Chín nhóm kiểm tra HTTP pass: chat stream/non-stream, Messages, Responses, Gemini text, model riêng, combo off/inherit, ETag conflict/generic PATCH guard, combo create-binding/rename/delete nguyên tử.
- Test Messages stream chờ upstream không gửi header 135 giây: nhận câu trả lời, 9 ping, khoảng cách lớn nhất 15.353 ms, tổng 135.528 ms. Fixture dùng FETCH_CONNECT_TIMEOUT_MS=180000 để không đụng deadline upstream 60 giây hiện có; không chỉnh timeout production. Lần thử với deadline mặc định kết thúc bằng upstream timeout; heartbeat không kéo dài deadline upstream.
- UI thực tế qua trình duyệt: tạo Unicode/multiline prompt; lưu và reload giữ nội dung/liên kết; preview từng fallback; form combo lưu off và mở lại giữ nguyên; badge/drawer của custom provider model dùng node ID chuẩn; chuyển model về inherit; hai tab sửa đồng thời báo conflict và giữ lựa chọn chưa lưu. Console không báo lỗi trong luồng preview đã kiểm tra.

## Rà soát và quyết định

Fresh reviewer xác định bốn lỗi Important, đều có regression RED→GREEN: legacy ghi lần đầu thiếu validate, crypto.randomUUID không có trên LAN HTTP, model target nhận nhầm tên combo, và preview chưa giới hạn độ lớn. Reviewer bị ngắt vì usage quota trước khi hoàn tất toàn bộ lượt; phần còn lại được tác giả tự rà, không coi đây là review độc lập hoàn chỉnh.

Các quyết định thực hiện: làm trên main theo yêu cầu đã có của người dùng, dùng commit từng phần để giới hạn rủi ro; giữ contract/collection và route tests tại repo vì Postman CLI chưa có, không tạo workspace ngoài; không sửa failure baseline ngoài phạm vi; không đổi OAuth, quota/access, Cloudflare wrapper hoặc timeout production. Node SQLite hiện có phát listener warning khi test tạo nhiều DB tạm; không sửa driver không liên quan. Snapshot tự sinh do full test run đã được trả về trạng thái Git trước test.

## Backup mới, đã kiểm tra SQLite integrity

| Máy / instance | Backup |
| --- | --- |
| duwnpanel / 9router-duwn | `/root/9router-system-prompts-9router-duwn-20261204T093259Z-mhwY` |
| duwnpanel / 9router-custom-app-1 | `/root/9router-system-prompts-9router-custom-app-1-20261204T092521Z-QyhS` |
| tungpanel / 9router | `/root/9router-system-prompts-9router-20261204T120333Z-TLSz` |

Mỗi backup chứa SQLite online backup nhất quán, archive dữ liệu khác, container/image inspect và bản sao file cấu hình. Secrets chỉ nằm trong backup quyền root trên VPS, không đưa vào Git hoặc báo cáo.

## Rollout

**HOÀN THÀNH cả ba instance.** Chỉ thay image qua compose --no-deps, không ghi đè checkout, `.env`, compose hoặc dữ liệu. Fingerprint runtime so sánh env, command/entrypoint/user, exposed ports, mount, port binding, restart/resource/shm/security/network/log settings. Snapshot dữ liệu so sánh settings, combos, provider nodes/connections, API keys, proxy pools và kv; bỏ qua token refresh, quota/usage, cooldown và timestamp runtime có thể đổi hợp lệ.

| Instance | Origin | Image ID | Health | Runtime/config data |
| --- | --- | --- | --- | --- |
| duwnpanel / 9router-duwn | :20128 | `04bd670ec7ffb855de65b819c6bc1abfc50610397bc8bb798ab38284ba69f0dd` | PASS | Không đổi |
| duwnpanel / 9router-custom-app-1 | :20220 | `cc3d75e97f79c0776168df40a0770b418e87128499774c4d49307c2289a84866` | PASS | Không đổi |
| tungpanel / 9router | :20127 | `02b29cd2a47393795aa3094a2529b834b030dfcd4b9a69b0b621411d689812aa` | PASS | Không đổi |

HTTPS health của `9router.duwn.id.vn` và `anton9router.duwn.id.vn` đều trả 200/ok. Manifest và file build System Prompts được xác minh trong image trước deploy và trong container đang chạy; không dựa vào redirect Dashboard để suy luận tính năng có mặt.

Canary đã tự rollback khi guard phát hiện image cũ có EXPOSE 20220 và NODE_OPTIONS không nằm trong compose. Một lần rollback bổ sung do bước kiểm tra dùng đường dẫn build không tính route group Next.js; validator đã được sửa để đọc app-paths-manifest và kiểm tra trước khi thay container. Không restore hoặc ghi đè DB trong các lần rollback. Image tương thích cuối giữ cả NODE_OPTIONS lẫn EXPOSE riêng của từng instance; không bỏ qua so sánh cấu hình để vượt guard.

Giữ image rollback theo tên `9router-prompts-rollback:<container>` và backup tại bảng trên. `container-inspect.json`/`image-inspect.json` trong backup chứa cấu hình cũ; `deploy-result.json` chứa kết quả guard. Không dùng restore toàn DB để rollback code vì có thể mất usage hoặc thay đổi phát sinh sau backup.

Tùng đã kiểm tra Chromium `158.0.8127.36` tại `/usr/bin/chromium`, env NINEROUTER_BROWSER_BIN và shm chính xác 1.073.741.824 byte. Hash LF của hai custom Muse/JSON keepalive trong source mới trùng file trước cập nhật tại Tùng; browser layer mới không chép đè chúng bằng code khác.

Image browser chuyển sang Tùng có SHA256 archive `00cac365797ad3fa9251cb1f9b643152f28588c1c609e05619412000bf2a8011`, trùng hai đầu. Đã dọn hai container mock/preview và archive truyền tạm của riêng task; giữ nguyên tất cả backup và image rollback. Không thêm profile mẫu hoặc bật policy trên các DB production.
