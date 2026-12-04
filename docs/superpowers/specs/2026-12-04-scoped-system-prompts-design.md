# Đề xuất System Prompt theo combo và model cho 9Router

Ngày: 04/12/2026 — thiết kế đã được người dùng duyệt; mã nguồn đã triển khai và kiểm thử, rollout được ghi riêng trong báo cáo verification.

## 1. Mục tiêu và giả định

Tạo thư viện các bộ chỉ dẫn dùng lại, cho phép chọn riêng cho combo, model cụ thể hoặc làm mặc định chung. Người quản trị phải nhìn thấy request sẽ dùng prompt nào và vì sao, kể cả khi combo fallback. Phần này quản lý chỉ dẫn được gateway thêm vào request; không biến prompt thành cơ chế kiểm soát bảo mật hay bảo đảm model luôn tuân theo.

Giả định cho thiết kế này:

- “Model cụ thể” là danh tính provider/model của router, không phải tài khoản OAuth, API key hay tên hiển thị.
- “Theo combo” là combo ngoài cùng mà client yêu cầu. Đổi tên combo không làm mất liên kết.
- Người dùng vẫn gọi API/model/combo như hiện tại, không cần sửa agent hay cài plugin.
- Mỗi request chọn tối đa một prompt từ thư viện. Prompt của client và các chỉ dẫn sẵn có của pipeline vẫn được giữ theo cơ chế hiện hành.
- Thiết kế được duyệt để triển khai; OAuth, quota, timeout và cấu hình riêng mỗi VPS phải được bảo toàn.

## 2. Những gì đã có trong mã nguồn

| Vị trí | Hiện trạng và ý nghĩa |
| --- | --- |
| `src/lib/db/repos/settingsRepo.js` | Có `customPromptEnabled` và `customPrompt` toàn cục. |
| `src/app/(dashboard)/dashboard/token-saver/TokenSaverClient.js` | Đã có công tắc và ô nhập prompt; không có thư viện hoặc gắn theo target. |
| `open-sse/handlers/chatCore.js` | Thêm custom prompt sau dịch định dạng và sau Caveman/Ponytail. Sau đó vẫn còn các bước xử lý và executor. |
| `open-sse/rtk/customPrompt.js`, `systemInject.js` | Tái sử dụng được bộ chèn cho Claude, OpenAI, Responses, Gemini, Antigravity và Kiro; helper hiện fail-open. |
| `src/sse/handlers/chat.js` | Điều phối combo, combo lồng, fallback và model cuối. Chưa có context prompt bất biến xuyên suốt request. |
| `src/lib/db/repos/combosRepo.js` | Combo có ID ổn định; danh sách model vẫn là mảng chuỗi. |
| `src/lib/db/index.js` | Export/import mang theo settings và ID combo; phù hợp lưu policy trong settings. Import hiện thay toàn bộ dữ liệu theo backup. |
| `src/dashboardGuard.js` | API quản trị dựa vào chế độ đăng nhập Dashboard/CLI hiện có. API key dùng inference không tự cấp quyền quản trị prompt. |

Điểm cần sửa khi triển khai: `injectCustomPrompt()` hiện trả `true` khi text hợp lệ, dù helper bên dưới có thể không thực sự chèn. Vì vậy phải phân biệt “đã chọn prompt” và “đã chèn prompt”, không dùng nhãn thành công sai.

## 3. So sánh phương án

| Phương án | Ưu điểm | Hạn chế |
| --- | --- | --- |
| Mỗi combo/model tự chứa một ô prompt | Ít khái niệm mới | Nội dung lặp; khó đổi đồng bộ; khó biết đang dùng ở đâu. |
| Thư viện + liên kết theo target, chọn một prompt | Dùng lại; sửa tập trung; preview và debug rõ | Phải định nghĩa kế thừa và cảnh báo phạm vi ảnh hưởng. |
| Cộng dồn global + combo + model | Linh hoạt khi có prompt nền | Dễ mâu thuẫn, tăng token, khó xác định nguyên nhân khi model hành xử khác. |

**Đề xuất phương án thứ hai cho bản đầu.** Nếu sau này cần prompt nền cộng thêm prompt chuyên môn, bổ sung chế độ cộng dồn có preview riêng; không tự bật bằng việc nối tất cả các cấp.

## 4. Quy tắc áp dụng

### 4.1 Ba trạng thái của từng liên kết

- **Kế thừa**: xét cấp tiếp theo. Không có liên kết cũng tương đương kế thừa.
- **Dùng prompt riêng**: chọn một profile trong thư viện và dừng tra cứu.
- **Tắt tại đây**: không thêm prompt từ thư viện và dừng tra cứu. Không tắt system prompt của client, Caveman, Ponytail hoặc chỉ dẫn của provider.

Thứ tự tra cứu: **combo ngoài cùng → model thực sự được chọn → mặc định toàn cục → không thêm**. Cấp toàn cục chỉ có chọn profile hoặc tắt, không có kế thừa.

Riêng mặc định toàn cục, trạng thái tắt được giữ lại `profileId` đã chọn để bật lại không mất nội dung. ID này chỉ nhớ lựa chọn, không làm prompt có hiệu lực khi mode=off. Có thể xóa lựa chọn để tắt hoàn toàn. Scoped binding off không cần giữ profileId.

Đây là ưu tiên chọn cấu hình trong 9Router, không phải cam kết về thứ bậc chỉ dẫn của LLM.

| Combo yêu cầu | Model cuối | Mặc định | Kết quả |
| --- | --- | --- | --- |
| Chọn `Coding` | Chọn `Concise` | Chọn `General` | `Coding` |
| Tắt tại đây | Chọn `Concise` | Chọn `General` | Không thêm |
| Kế thừa | Chọn `Concise` | Chọn `General` | `Concise` |
| Kế thừa | Tắt tại đây | Chọn `General` | Không thêm |
| Kế thừa | Kế thừa | Chọn `General` | `General` |
| Gọi model trực tiếp | Chọn `Concise` | Chọn `General` | `Concise` |

### 4.2 Fallback, combo lồng và các nhánh đặc biệt

- Combo chọn `Coding`: mọi model fallback đều dùng cùng phiên bản `Coding` của request đó.
- Combo kế thừa: mỗi model được thử có thể chọn prompt riêng của model; preview phải liệt kê sự khác nhau này.
- Combo A gọi combo B: giữ liên kết của A; liên kết riêng của B chỉ áp dụng khi client gọi B trực tiếp. Tránh hành vi bất ngờ do cấu trúc lồng.
- Capacity adapter đổi model: nếu combo kế thừa, resolve theo model sau adapter; không theo model trước khi bị đổi.
- Fusion: khi combo chọn profile, áp dụng cho cả panel và judge; giữ nguyên chỉ dẫn tổng hợp có sẵn. Khi combo kế thừa, từng panel/judge resolve theo model của nó. UI ghi rõ Fusion có nhiều lần gọi và prompt có thể tăng chi phí ở mỗi lần. Prompt yêu cầu văn phong/định dạng có thể ảnh hưởng chất lượng tổng hợp, cần thử trước.
- Smart router/classifier nội bộ: không thêm prompt người dùng vào lời gọi phân loại để tránh làm sai JSON chọn tuyến.
- Account fallback hoặc retry cùng model: giữ nguyên kết quả resolve; không nhân đôi nội dung.
- Chụp policy một lần ở đầu request; bấm lưu khi request đang chạy chỉ tác động request mới.

### 4.3 Danh tính model và vòng đời target

Khóa model là provider ID và model ID mà `getModelInfo()` đã resolve, trước khi executor đổi sang ID vận chuyển upstream. Alias khác nhau cùng trỏ một model sẽ dùng cùng liên kết. Provider node tùy chỉnh phải dùng node ID ổn định, không dùng tên hiển thị. Không match theo substring, wildcard hoặc prefix trong bản đầu.

Biến thể thinking được coi riêng nếu router đang biểu diễn bằng model ID riêng; UI hiển thị khóa đã chuẩn hóa trước khi lưu. Một alias đổi sang model khác sẽ đi theo liên kết của model mới; không âm thầm di chuyển cấu hình cũ.

Combo dùng ID làm khóa: đổi tên giữ liên kết; xóa dọn liên kết trong cùng transaction. Nhân bản combo mặc định sao chép tham chiếu profile và hiển thị điều này trước khi lưu. Model/provider bị gỡ thì liên kết được đánh dấu “Không tìm thấy target”, không chuyển sang target có tên giống; có thao tác dọn rõ ràng.

## 5. Nội dung và phạm vi bản đầu

Một profile gồm tên, mô tả ngắn và nội dung plain text nhiều dòng. Cùng profile có thể gắn nhiều combo/model. Chỉ sửa nội dung khi bấm **Lưu và áp dụng**; không tự lưu từng phím gõ. Giữ nguyên Unicode, xuống dòng và khoảng trắng nội dung đã lưu.

Giới hạn đề xuất: tên 1–80 ký tự, mô tả tối đa 300 ký tự, text không rỗng sau kiểm tra whitespace và tối đa 32 KiB UTF-8/profile; tối đa 128 profile, 1.000 liên kết và 1 MiB cho toàn policy. Vượt giới hạn báo rõ, không cắt bớt âm thầm. Hằng số validation đặt tập trung, không rải trong UI và handler.

Có tạo/sửa/nhân bản/xóa profile; xóa bị chặn nếu còn nơi tham chiếu, trả danh sách target để gỡ hoặc đổi trước. Tham chiếu mặc định đang tắt cũng được ghi rõ là “đã chọn, đang tắt” và có thể xóa lựa chọn trước khi xóa profile. Không thêm công tắc enabled riêng trên profile vì đã có trạng thái liên kết; tránh hai công tắc khiến người dùng không hiểu vì sao prompt không chạy. Không có archive, lịch sử phiên bản đầy đủ hoặc master toggle ở bản đầu; có số revision phục vụ đồng thời và quan sát.

Trong phạm vi: các đường chat qua `handleChat`, gồm Chat Completions, Messages, Responses và nhánh Gemini text tương ứng, cả streaming và non-streaming. Mỗi đường phải có test chứng minh đi qua policy. System One riêng, Responses compact, internal routing, warmup/naming bypass và các tác vụ image/video/embedding/TTS/STT không được tự mở rộng phạm vi trong bản đầu. UI phải nói rõ “áp dụng cho chat”, không gắn vào combo media.

Không thêm biến template, thực thi JavaScript, tải prompt từ URL, MCP, RAG, tự tối ưu bằng AI, phân quyền nhiều vai trò hay binding theo tài khoản/API key trong bản đầu. Chuỗi `${...}` hoặc `{{...}}` chỉ là text, không được thực thi.

## 6. UI và cách dùng

Giữ component, màu, typography và quy ước Dashboard hiện tại. Thêm mục **System Prompts** riêng; Token Saver giữ lối vào tương thích, dẫn sang trang này thay vì tạo hai editor độc lập.

### 6.1 Trang System Prompts

Ba tab:

1. **Thư viện**: tìm theo tên/mô tả; danh sách tên, mô tả, số nơi đang dùng, thời gian cập nhật. Nút Tạo prompt; drawer sửa gồm tên, mô tả, textarea monospace, ký tự/byte, nơi đang dùng và preview. Nếu hiển thị token thì ghi “ước tính”, không hứa chính xác với mọi provider.
2. **Áp dụng**: ba nhóm Mặc định / Combo / Model; tìm kiếm, lọc trạng thái; mỗi dòng hiển thị target, trạng thái, profile và hành động sửa/xem trước. Danh sách model dựa vào catalog hiện có, không gọi inference hoặc OAuth refresh để liệt kê.
3. **Xem trước**: chọn combo/model; hiển thị chuỗi quyết định, profile + revision, canonical model và đoạn chỉ dẫn gateway sẽ thêm. Với combo nhiều nhánh, bảng có từng model/panel/judge; phân biệt model dự kiến với model đã thực sự dùng trong log.

```text
System Prompts                         [+ Tạo prompt]
[Thư viện] [Áp dụng] [Xem trước]

Tên            Đang dùng        Cập nhật       Thao tác
Coding VI      2 combo, 1 model  ...            Sửa · Nhân bản
Support        1 combo          ...            Sửa · Xem nơi dùng

Sửa Coding VI
Tên:       [Coding VI                            ]
Mô tả:     [Quy ước trả lời khi lập trình          ]
Nội dung:  [textarea nhiều dòng                   ]
3 nơi dùng · ... byte
[Hủy]                         [Lưu và áp dụng]
```

Nếu sửa profile đã được gắn: hiển thị tác động ngay cạnh nút lưu, ví dụ “Áp dụng cho 2 combo và 1 model từ request tiếp theo”. Đây là xác nhận trong thao tác lưu, không thêm hộp thoại lặp lại cho từng chỉnh sửa nhỏ. Chuyển trang khi còn draft thì hỏi giữ/bỏ theo quy ước app.

Preview là dry-run của resolver, **không gọi LLM, không tốn token**. Cho copy đoạn sẽ thêm; không mặc định nạp toàn bộ hội thoại thật. Nếu cho nhập system prompt client để minh họa, ghi rõ đây là bản ghép dự kiến, không phải toàn bộ wire request cuối sau executor. Không tuyên bố preview chứng minh model sẽ tuân lệnh.

### 6.2 Trong màn hình Combo

Thêm mục **System Prompt** trong form combo chat hiện tại:

```text
System Prompt
(•) Kế thừa từ model / mặc định
( ) Dùng prompt riêng    [Chọn từ thư viện v]
( ) Tắt tại combo này

Hiệu lực: bot → Coding VI → áp dụng cho mọi fallback
[Xem trước từng model] [Tạo prompt mới]
```

Khi chọn kế thừa, hiển thị “Các model trong combo có thể dùng prompt khác nhau”. Khi đổi strategy sang Fusion, hiển thị phạm vi panel/judge. Không làm thay đổi thứ tự model, sticky, strategy, adapter hoặc các trường khác.

Tạo combo và gắn prompt phải lưu nguyên tử cùng transaction, không dùng hai HTTP request độc lập khiến combo tạo được nhưng binding mất. Form sửa gửi revision policy để phát hiện xung đột.

### 6.3 Trong màn hình Model

Ở danh sách model của provider: badge nhỏ **Prompt riêng / Kế thừa / Tắt**, thao tác mở drawer gắn profile. Không đặt textarea lớn trên mọi dòng hoặc nhét editor vào modal chọn model. Drawer cho biết “Combo đã chọn prompt riêng sẽ ưu tiên hơn cài đặt này”.

Tab Áp dụng là nơi xem toàn bộ liên kết. Badge danh sách model thể hiện cấu hình của model, không giả vờ là kết quả của mọi combo chứa nó.

### 6.4 Luồng sử dụng điển hình

1. Tạo profile `Coding VI`, nội dung ví dụ: “Trả lời bằng tiếng Việt. Khi sửa mã, nêu tệp đã thay đổi và cách kiểm tra. Khi thiếu dữ kiện quan trọng, nói rõ giả định.”
2. Mở combo `bot`, chọn Dùng prompt riêng → `Coding VI` → xem trước → lưu.
3. Agent vẫn gọi `model: bot` như cũ; mọi fallback dùng `Coding VI`.
4. Muốn chỉ Claude có chỉ dẫn riêng: gắn profile cho đúng canonical model Claude và đặt combo liên quan về Kế thừa.
5. Muốn thử một combo không chịu mặc định: chọn Tắt tại combo này; prompt client vẫn hoạt động như trước.
6. Xem log request để biết model cuối, nguồn binding và kết quả chèn; sửa profile chỉ áp dụng từ request sau.

Ví dụ trên là quy ước trả lời, không cấp thêm tool hoặc sửa quyền hệ điều hành cho agent.

## 7. Dữ liệu và tương thích

Lưu một object `systemPromptPolicy` trong JSON settings đang có, không tạo DB mới hay thay schema combo.models. Cấu trúc đề xuất:

```json
{
  "schemaVersion": 1,
  "revision": 1,
  "profiles": [
    {"id": "uuid", "name": "Coding VI", "description": "...", "text": "...", "revision": 1, "createdAt": "ISO", "updatedAt": "ISO"}
  ],
  "defaultBinding": {"mode": "off"},
  "comboBindings": {"combo-uuid": {"mode": "profile", "profileId": "uuid"}},
  "modelBindings": {"provider/model-id": {"mode": "inherit"}}
}
```

Server sinh ID/timestamp/revision và kiểm tra tham chiếu. Thiếu entry là inherit; server có thể bỏ entry inherit để gọn dữ liệu. Revision tăng khi có thay đổi hiệu lực; cập nhật profile tăng cả revision profile và policy. Không đưa client metadata nội bộ này vào body gửi provider.

Chuyển dữ liệu cũ theo cách idempotent, trong transaction khi thao tác quản trị lần đầu: nếu có customPrompt không rỗng thì tạo `Prompt hiện tại`; nếu customPromptEnabled=true thì đặt làm mặc định, nếu false thì mặc định tắt và nhớ profileId đó. Text rỗng thì không tạo profile. Startup không tự bật tính năng hoặc thay cấu hình VPS.

Khi policy chưa tồn tại, runtime dựng view từ legacy fields mà không ghi DB. Sau khi policy được lưu, chỉ policy là nguồn chính. `/api/settings` cũ vẫn đọc/ghi hai trường legacy qua adapter: thay text sẽ sửa/tạo profile mặc định, tắt chỉ tắt mặc định và giữ lựa chọn để bật lại; không tắt binding combo/model. Nếu profile mặc định đang được combo/model khác dùng chung, ghi text từ API legacy phải copy profile cho mặc định thay vì đổi nội dung của các target đó. UI thư viện sửa profile dùng chung thì có thông báo phạm vi ảnh hưởng như trên. Bật legacy khi không có nội dung hợp lệ trả lỗi chọn/nhập prompt, không tự tạo text mẫu. Chặn sửa trực tiếp `systemPromptPolicy` qua PATCH generic để không vượt validation hoặc revision. Màn hình cũ thông báo rõ công tắc hiện chỉ điều khiển mặc định chung.

Export/import và backup phải mang theo policy; import phải validate trước transaction thay dữ liệu. Backup cũ chỉ có legacy fields vẫn đọc được. Nếu backup không giữ ID combo thì phải coi binding không khớp là dangling, không gắn nhầm theo tên. Không nhập DB của Duwn sang Tùng: ba instance có dữ liệu độc lập.

## 8. Hợp đồng API đề xuất

| API | Nội dung |
| --- | --- |
| `GET /api/system-prompts` | Snapshot quản trị, revision/ETag, profiles và bindings; không trả OAuth hay secret của settings khác. |
| `PUT /api/system-prompts` | Gửi policy dự thảo với `If-Match`; server validate, cập nhật nguyên tử, trả snapshot chuẩn hóa. |
| `POST /api/system-prompts/preview` | Chạy cùng resolver trên draft hợp lệ + target; không lưu, không gọi upstream; trả quyết định từng nhánh và cảnh báo. |
| POST/PATCH combo hiện có | Cho phép trường `systemPromptBinding` tùy chọn; tạo/sửa combo và binding trong cùng transaction, kiểm tra policy revision. Client cũ không gửi trường thì không thay binding hiện có. |

GET có thể trả virtual policy từ legacy; lần ghi đầu dùng revision tương ứng và chuyển nguyên tử. Không có “last writer wins” âm thầm: thiếu precondition trả 428, revision cũ trả 409 cùng revision mới để UI tải lại/giữ draft; validation 400, body vượt giới hạn 413. Revision là số tăng do server cấp, ETag là chuỗi opaque client giữ nguyên khi gửi lại. ETag phải phụ thuộc cả nội dung policy để import/restore một backup có cùng số revision không khiến tab cũ ghi đè nhầm.

Preview trả ít nhất `requestedTarget`, `rootComboId`, `selectedModel`, `source`, `profileId`, `profileRevision`, `policyRevision`, `reason`, `text`, `warnings`. `selectedModel` trong preview chỉ là nhánh giả định; lúc chạy thật mới biết fallback nào thành công.

Các API này theo cơ chế auth quản trị Dashboard/CLI hiện có; không đặt dưới `/v1` và không mở quyền cho inference key. Khi `requireLogin=false`, hành vi vẫn theo cài đặt Dashboard hiện hành, không tuyên bố có admin auth bắt buộc. Kiểm tra request khác origin theo quy ước bảo vệ mutation của ứng dụng; không tạo hệ RBAC riêng.

## 9. Tích hợp runtime và quan sát

```mermaid
flowchart TD
  A[Request chat + auth/quota hiện có] --> B[Chụp policy và combo ngoài cùng]
  B --> C[Routing / fallback / adapter]
  C --> D[Resolve model chuẩn hóa]
  D --> E[Combo > model > mặc định]
  E --> F[Dịch định dạng và pipeline hiện có]
  F --> G[Chèn prompt được chọn, một lần mỗi attempt]
  G --> H[Executor / upstream / SSE hiện có]
```

Resolver là hàm thuần, nhận snapshot + rootComboId + canonicalModel; không đọc DB, gọi mạng hoặc biết credentials. Request context bất biến đi xuyên nested combo, Fusion và adapter; không suy đoán combo từ tên model cuối. Mỗi attempt phải có body độc lập trước khi helper có thể sửa nested system/messages, vì spread nông không bảo vệ array/object con.

Tận dụng vị trí custom prompt hiện có để tránh đảo thứ tự REA, token saver và cache anchoring. Không đổi OAuth header, danh tính client, project ID, quota, tool schema, chữ ký thinking hay timeout. Các transform chạy sau custom prompt cũng cần test không xóa chỉ dẫn đã chọn; preview không che giấu giới hạn này.

Kết quả chèn cần phân biệt `applied`, `already-present`, `unsupported`, `error`; không throw từ injector, theo quy tắc fail-open của `open-sse/rtk`. Hai trạng thái cuối giữ request hoạt động và ghi cảnh báo rõ; không ghi `applied`. Nếu tham chiếu profile không hợp lệ lọt từ DB/backup, dừng nhánh kế thừa đó, không tự chọn prompt khác, ghi lý do bỏ qua. API phải chặn tạo trạng thái này từ thao tác hợp lệ.

Không cần cache resolver riêng ở bản đầu: dùng snapshot settings sẵn đọc, resolve bằng map; không query DB theo từng token/attempt và không gọi model để “đánh giá prompt”. Cách này tránh cache cũ sau import hoặc nhiều worker.

Log mới chỉ ghi ID/revision, nguồn binding, target, trạng thái chèn, độ dài; không in text prompt, secrets hoặc toàn bộ hội thoại. Logger request-body hiện có có thể chứa prompt đã chèn nếu đang bật capture; UI và tài liệu phải nói rõ. Không hứa tính riêng tư mà logger cũ không đáp ứng. Không mở rộng capture/retention trong tính năng này.

Prompt làm tăng input token và có thể đổi cache prefix; báo bằng usage thật của upstream, không cộng token ước tính vào quota. Đổi profile thường xuyên có thể làm giảm cache hit. Profile dài không phải cách sửa Cloudflare timeout; giữ nguyên SSE heartbeat và wrapper hiện có, không gọi AI bổ sung trước response.

## 10. Tiêu chí nghiệm thu

1. Toàn bộ truth table ưu tiên, inherit/off, gọi trực tiếp và combo lồng có unit test.
2. Alias chung canonical key, custom provider node, thinking variant và adapter đổi model có test.
3. Fallback/retry không nhân đôi hoặc làm rò prompt giữa nhánh; input gốc không bị mutation. Policy sửa giữa request không làm đổi attempt sau của request đó.
4. Fusion panel/judge đúng phạm vi; classifier nội bộ, media và các bypass không nhận prompt mới.
5. Claude/OpenAI/Responses/Gemini/Antigravity/Kiro giữ đúng wire shape; không thêm role system sai vào Claude messages; không sửa tool result/signature/cache flag của client. Unsupported/error không báo thành công.
6. Legacy bật/tắt/rỗng, migration chạy lặp, settings PATCH cũ, DB export/import mới/cũ và concurrent save đều đúng; rollback transaction khi import policy sai.
7. UI phân biệt inherited/off, xem trước đúng resolver, cảnh báo nơi đang dùng, xung đột giữ draft, combo mới lưu binding nguyên tử. Người chỉ có inference key không đọc/ghi được prompt admin khi Dashboard yêu cầu đăng nhập.
8. Chat streaming/non-streaming và native Gemini text chạy cùng policy; smoke test upstream giả lập chậm hơn 120 giây vẫn giữ heartbeat và không chèn lặp. Không cần gọi Google/Claude thật để chứng minh logic cấu hình.
9. Mọi cấu hình ngoài policy ở từng instance giữ nguyên theo so sánh có cấu trúc, gồm provider/OAuth, combo strategy/models, API key/quota/access, proxy, token saver, timeout và tunnel.

## 11. Lộ trình và triển khai sau khi duyệt

Các mốc: resolver + dữ liệu → API/legacy/backup → routing/injection → UI → kiểm thử và rollout. Chỉ xem xong khi UI dùng được và kiểm thử routing thực tế qua upstream giả lập, không dừng ở việc thêm textarea.

Trước deploy: backup nhất quán DB, cấu hình triển khai và image digest hiện tại của từng instance; kiểm tra file backup đọc được. Canary ở một instance Duwn với policy mặc định tương đương cấu hình cũ, rồi instance Duwn còn lại; Tùng cuối cùng. Mỗi bước chỉ tiếp tục khi health, auth, combo, streaming và config diff đạt. Không thay `.env`, compose, tunnel hoặc OAuth để bật tính năng.

Tại Tùng: không import cấu hình từ nơi khác, không tự gắn profile mẫu, không bật prompt đã tắt. Rollback ưu tiên trả image trước vì policy mới chỉ là trường settings bổ sung; bảo đảm hai legacy fields được chiếu tương ứng để bản cũ đọc được mặc định. Bản cũ không có binding theo combo/model, UI rollback phải nêu giới hạn này. Chỉ khôi phục DB sau khi kiểm tra có thay đổi mới cần giữ; không restore toàn DB tùy tiện làm mất usage hoặc cấu hình phát sinh.

## 12. Các quyết định đã được duyệt và ca bổ sung khi triển khai

Người dùng đã duyệt: một profile/request, combo ưu tiên hơn model, model theo canonical provider/model, combo ngoài cùng quyết định khi lồng, và Fusion gồm panel/judge. Prompt nền cộng dồn hoặc binding model chỉ riêng bên trong một combo vẫn ngoài phạm vi.

Các ca bổ sung đã xử lý: legacy PATCH phải validate ngay từ lần ghi đầu; draft ID dùng được trên Dashboard HTTP trong LAN, không phụ thuộc crypto.randomUUID; target model không được nhận tên combo; preview giới hạn 16 tầng, 512 lượt thăm, 128 kết quả và khoảng 1 MiB payload kết quả, có cảnh báo khi cắt nhánh. Khi hết hạn ETag, UI giữ bản nháp và không tự ghi đè. Request 135 giây được kiểm tra trên upstream giả lập với FETCH_CONNECT_TIMEOUT_MS=180000 riêng cho fixture, không đổi deadline trên production.

Những chức năng như prompt cho từng API key, nhiều lớp cộng dồn, version history và hội thoại thử LLM chỉ là hướng mở rộng; không nằm trong công việc đề xuất bản đầu.
