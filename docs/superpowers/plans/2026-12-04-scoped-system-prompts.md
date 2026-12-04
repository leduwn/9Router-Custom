# Scoped System Prompts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Thiết kế và triển khai đã được người dùng duyệt ngày 04/12/2026. Bằng chứng thực hiện nằm trong báo cáo verification; các checkbox dưới đây giữ vai trò checklist gốc, không thay thế kết quả kiểm thử.

**Goal:** Thư viện system prompt dùng lại, gắn cho từng combo chat hoặc canonical model, có preview và tương thích custom prompt cũ.

**Architecture:** Một policy có revision trong settings JSON; resolver thuần chọn combo ngoài cùng > model cuối > default. Chụp policy một lần/request, truyền context qua routing, dùng injector đa định dạng hiện có và UI quản trị riêng.

**Tech Stack:** JavaScript, Next.js App Router, React, DB adapter và settings repository hiện có, Vitest, component Dashboard hiện có; không thêm dependency runtime.

**Spec:** `docs/superpowers/specs/2026-12-04-scoped-system-prompts-design.md` (đọc cả hai tài liệu trước khi triển khai).

## Global Constraints

- Mỗi request chọn tối đa một prompt từ thư viện.
- Thứ tự tra cứu: combo ngoài cùng → model thực sự được chọn → mặc định toàn cục → không thêm.
- Không match theo substring, wildcard hoặc prefix trong bản đầu.
- Giữ nguyên Unicode, xuống dòng và khoảng trắng nội dung đã lưu.
- Tên 1–80 ký tự; mô tả tối đa 300 ký tự; text tối đa 32 KiB UTF-8/profile; tối đa 128 profile, 1.000 liên kết và 1 MiB cho toàn policy.
- Không throw từ injector, theo quy tắc fail-open của `open-sse/rtk`.
- Không thêm dependency runtime; không đổi OAuth, quota/access, timeout, tunnel, branding, combo strategy/models hoặc schema mảng combo.models.
- Chỉ chat qua handleChat trong phạm vi; media, compact và System One riêng không tự được bật.
- Người dùng đã chấp nhận thiết kế/triển khai và yêu cầu push main, giữ backup và cấu hình ba instance.

## Review Focus

1. Request passthrough dùng spread nông: nested messages/system không được làm bẩn request gốc hoặc attempt khác — test ở Task 4.
2. Alias/custom node/adapter: binding theo canonical model thực sự, không tên hiển thị hay transport ID — test ở Task 4.
3. Ghi settings đồng thời qua API cũ, prompt API và combo API: không mất cấu hình khác hoặc binding — test ở Task 2/3.
4. Import backup cũ/mới hoặc dangling reference: không tự bật prompt, gắn nhầm target hay giữ cache cũ — test ở Task 2.
5. Fusion/smart/internal bypass: chỉ user-facing chat nhận prompt, classifier giữ định dạng routing — test ở Task 4.

## File map

Tên tệp mới dưới đây là đề xuất chính xác cho implementation; không phải tệp đã tồn tại.

| File | Trách nhiệm |
| --- | --- |
| `open-sse/config/systemPromptConstants.js` (mới) | Mode, schema version và giới hạn dùng chung. |
| `open-sse/services/systemPromptPolicy.js` (mới) | Validate, legacy view, resolve thuần và kiểu kết quả. |
| `src/lib/db/repos/systemPromptsRepo.js` (mới) | Transaction, revision, migration và cập nhật policy. |
| `src/app/api/system-prompts/route.js` (mới) | GET/PUT quản trị. |
| `src/app/api/system-prompts/preview/route.js` (mới) | Dry-run resolver trên draft. |
| `src/lib/db/repos/settingsRepo.js`, `src/app/api/settings/route.js` | Adapter legacy và ngăn generic PATCH ghi policy trực tiếp. |
| `src/lib/db/repos/combosRepo.js`, `src/app/api/combos/route.js`, `src/app/api/combos/[id]/route.js` | Lưu combo/binding nguyên tử và dọn binding khi xóa. |
| `src/lib/db/index.js` | Validate policy khi export/import; backup cũ tương thích. |
| `src/sse/handlers/chat.js`, `src/sse/services/model.js` | Request context bất biến, canonical key, metadata combo ID. |
| `open-sse/handlers/chatCore.js`, `open-sse/rtk/customPrompt.js`, `open-sse/rtk/systemInject.js` | Injection đúng một lần, kết quả chính xác, giữ fail-open. |
| `src/app/(dashboard)/dashboard/system-prompts/page.js`, `SystemPromptsClient.js` (mới) | Trang quản trị thư viện/áp dụng/preview. |
| `src/shared/components/SystemPromptBindingField.js` (mới) | Radio inherit/profile/off và picker dùng chung. |
| `src/shared/components/Sidebar.js`, `ComboFormModal.js` | Điều hướng và gắn prompt cho combo chat. |
| `src/app/(dashboard)/dashboard/providers/[id]/page.js` | Badge/drawer binding model. |
| `src/app/(dashboard)/dashboard/token-saver/TokenSaverClient.js` | Liên kết tới trang mới và trạng thái legacy default. |

Không tự refactor các file routing lớn hoặc tạo lại editor/component mà repo đã có. Nếu khi thực hiện phát hiện tên route thực tế khác, kiểm tra route owning trước rồi ghi điều chỉnh vào kế hoạch, không tạo endpoint trùng.

## Task 1: Policy, validation và resolver

**Files:** Tạo `open-sse/config/systemPromptConstants.js`, `open-sse/services/systemPromptPolicy.js`, `tests/unit/system-prompt-policy.test.js`.

**Interfaces:**

- `validateSystemPromptPolicy(input) -> {ok:true,value}|{ok:false,errors}`; không sửa input; phân biệt profile, default và scoped binding.
- `policyFromLegacySettings(settings) -> policy`; không I/O, giữ nguyên text.
- `resolveSystemPrompt(policy,{rootComboId,canonicalModel}) -> {enabled,text,source,profileId,profileRevision,policyRevision,reason}`; source là combo/model/default/none.

- [ ] Viết test truth table trong spec, off dừng kế thừa, missing entry tương đương inherit, global không nhận inherit, profile reference sai không rơi sang prompt khác.
- [ ] Viết test UTF-8, text whitespace-only, giới hạn biên chính xác, duplicate ID, unknown mode, tên/mô tả giới hạn, binding quá số lượng, prototype key và input không đúng kiểu.
- [ ] Chạy `npx vitest run tests/unit/system-prompt-policy.test.js`; xác nhận fail vì interface chưa có.
- [ ] Cài đặt tối thiểu với constants tập trung; runtime malformed policy phải có kết quả skip rõ lý do, không crash request.
- [ ] Chạy lại cùng test; PASS toàn bộ, input gốc deep-equal trước/sau. Review truth table rồi commit riêng các file của task.

## Task 2: Lưu nguyên tử, legacy và backup

**Files:** Tạo `src/lib/db/repos/systemPromptsRepo.js`, `tests/unit/system-prompt-repo.test.js`; sửa settingsRepo, combosRepo, `src/lib/db/index.js`.

**Interfaces:**

- `getSystemPromptPolicy() -> {policy,etag,legacy}`; không ghi trong read.
- `saveSystemPromptPolicy({draft,expectedEtag}) -> {policy,etag}`; transaction đọc-lại/validate/merge settings mới nhất, server quản ID/timestamp/revision; ETag phụ thuộc revision và nội dung, không chỉ revision.
- `applyLegacyCustomPromptPatch({customPromptEnabled?,customPrompt?})`; chỉ đổi default, giữ scoped bindings.
- Transaction helper nội bộ để combo create/update/delete và policy binding dùng cùng adapter/transaction; không gọi async lồng giữa transaction synchronous của adapter.

- [ ] Viết test legacy enabled/disabled/empty, migration lặp không nhân profile, giữ byte text, off nhớ lựa chọn và bật lại đúng profile. PATCH text phải copy default profile khi đang dùng chung với scoped bindings; bật khi không có text hợp lệ trả lỗi, không tạo prompt mẫu.
- [ ] Viết test revision cũ, đồng thời đổi setting không liên quan, đổi combo name/delete/clone, import backup malformed rollback, import backup cũ và export→import giữ ID/bindings; tab cũ không ghi đè sau import policy khác nhưng cùng revision.
- [ ] Chạy `npx vitest run tests/unit/system-prompt-repo.test.js`; quan sát fail đúng yêu cầu chưa có.
- [ ] Cài transaction save/migration, projection legacy fields cho bản cũ, validate import trước mutation; không cache policy riêng.
- [ ] Chạy lại test trên DB tạm và suite DB migration hiện có. PASS; cấu hình ngoài policy deep-equal. Review transaction boundary rồi commit task.

## Task 3: API quản trị và preview

**Files:** Hai route system-prompts mới, settings route, hai combo route; tạo `tests/unit/system-prompt-api.test.js`.

**Interfaces:**

- GET trả snapshot/ETag; PUT yêu cầu If-Match, trả snapshot chuẩn hóa; missing precondition=428, stale=409, validation=400, quá kích thước=413.
- Preview nhận draft và `{targetType,targetId}`; resolve root combo ID và canonical model qua catalog hiện có; kết quả từng leaf/panel/judge, không gọi upstream.
- Combo mutation nhận optional `systemPromptBinding` và precondition khi có binding; legacy request bỏ field không đổi binding.

- [ ] Lưu hợp đồng request/response và ví dụ lỗi theo conventions API của repo trước khi viết handler; không mở endpoint public mới.
- [ ] Viết test auth Dashboard/CLI, chỉ inference key không được quyền khi requireLogin bật, requireLogin=false giữ đúng hành vi hiện tại, origin mutation theo quy ước app.
- [ ] Viết test conflict giữ dữ liệu, generic PATCH không bypass validation, save ảnh hưởng đúng các target, preview không ghi DB/refresh token/call executor; combo tạo+binding cùng thành công hoặc cùng rollback.
- [ ] Chạy `npx vitest run tests/unit/system-prompt-api.test.js`; xác nhận fail, rồi implement handler qua Task 1/2, không duplicate resolver.
- [ ] Chạy lại API unit tests và key-access handler regression. Review status code và bảo vệ body/metadata rồi commit task.

## Task 4: Context routing và injection

**Files:** Chat handler, model service, chatCore và hai injector trong file map; tạo `tests/unit/scoped-system-prompt-routing.test.js`, mở rộng custom-prompt/system-inject suites.

**Interfaces:**

- Request context nội bộ `{requestedTarget,rootComboId,policySnapshot,phase}`; phase user/panel/judge/router để chặn internal router. Chỉ set rootComboId một lần.
- Đầu mỗi actual model attempt: `resolveSystemPrompt(snapshot,{rootComboId,canonicalModel})`; truyền text đã chọn xuống core, không đọc lại policy trong loop account fallback.
- `injectCustomPromptWithResult(body,format,text) -> {status,reason?}`; giữ wrapper `injectCustomPrompt()` cho caller hiện tại. Status applied/already-present/unsupported/error; không throw. Truyền kết quả thật từ nhánh injector, không đoán thành công theo text đầu vào hoặc serialize toàn request để so sánh. Giữ hành vi caller Caveman/Ponytail khi bổ sung kết quả vào helper dùng chung.

- [ ] Viết test direct/alias/custom node, adapter đổi model, combo fallback, nested combo A→B, Fusion panel/judge, smart classifier không bị chèn, các bypass không được gắn mới.
- [ ] Viết test giữ snapshot khi admin sửa giữa request; cùng model retry không chèn lặp; nhiều panel không làm bẩn body gốc hoặc nhánh khác, gồm passthrough nested arrays.
- [ ] Viết test tất cả wire formats trong spec, Responses input string/instructions, Claude cache blocks, thinking signature/tool blocks, Antigravity request wrapper, lỗi frozen object và unsupported shape. Với Responses input là string hợp lệ, thêm chỉ dẫn qua instructions mà giữ nguyên input; không báo applied nếu shape không hỗ trợ. Original input phải giữ nguyên ngoài body attempt riêng.
- [ ] Chạy các test mới để thấy fail; implement clone tối thiểu ở boundary trước mutation, không clone AbortSignal/credential/stream và không sửa strategy/selection/transport ID.
- [ ] Log metadata quyết định và trạng thái injection đúng thực tế, không thêm text vào log mới; test transform sau injection giữ chỉ dẫn.
- [ ] Chạy `npx vitest run tests/unit/system-prompt-policy.test.js tests/unit/scoped-system-prompt-routing.test.js tests/unit/custom-prompt.test.js tests/unit/system-inject.test.js tests/unit/key-access-handlers.test.js`; PASS. Review exclusions và commit task.

## Task 5: UI đầy đủ và tương thích màn hình cũ

**Files:** Trang/client/binding field mới và các file UI trong file map. Dùng bộ component, icon, i18n và theme hiện có; không thêm thư viện UI.

**Interfaces:** UI chỉ dùng Task 3; giữ draft cục bộ, snapshot/ETag server và trạng thái saving/error/conflict tách biệt. Field trả binding, không tự lưu mỗi lần chọn.

- [ ] Xây ba tab Thư viện/Áp dụng/Xem trước theo spec, editor có counter byte/ký tự và affected-target count; xóa profile đang dùng bị chặn có danh sách tham chiếu.
- [ ] Thêm binding field cho combo chat; giữ nguyên validation và model order; không render cho media combo. Tạo/sửa gửi cùng mutation combo.
- [ ] Thêm badge/drawer ở model list; giữ canonical key dễ kiểm tra; không thêm textarea vào từng dòng hoặc ModelSelectModal.
- [ ] Chuyển card Token Saver sang summary/default control và link; thông báo off ở đây không tắt scoped bindings. Không tạo editor thứ hai ghi độc lập.
- [ ] Kiểm tra UI bằng app test harness sẵn có hoặc browser nếu không có: tạo profile→gắn combo→preview fallback→save→reload; off vs inherit; sửa shared profile; conflict từ hai tab giữ draft; lỗi mạng giữ draft và không báo lưu thành công.
- [ ] Kiểm tra keyboard, label radio/textarea, focus drawer, loading/empty/error, dark theme và viewport hẹp. Render prompt như text, không HTML. Review sản phẩm và commit task.

Không viết UI unit tests chỉ lặp implementation; ưu tiên các luồng integration có mutation/conflict thật. Không tạo project test hoặc dependency mới chỉ để chụp màn hình.

## Task 6: Nghiệm thu trước deploy

**Files:** Các suite liên quan và báo cáo verification trong docs; không sửa Cloudflare/SSE nếu không có regression chứng minh cần sửa.

- [ ] Chạy tập test policy/repo/API/routing/injector, combo/fusion, quota/access, DB import/migration và Claude stream keepalive hiện có. Ghi rõ test nào chạy, số pass và test bị block; không tuyên bố cả repo xanh nếu chỉ chạy tập con.
- [ ] Chạy production build theo scripts hiện có; không cập nhật lockfile/dependencies ngoài phạm vi.
- [ ] Dùng upstream giả lập để smoke `/v1/chat/completions`, `/v1/messages`, `/v1/responses` và Gemini text; cả stream/non-stream đúng resolver, field và số lần injection. Không dùng credentials thật trong fixture.
- [ ] Chạy delayed-upstream smoke hơn 120 giây trên production server/wrapper hiện tại: heartbeat tiếp tục, model trả xong, client abort hủy upstream; so sánh với test keepalive hiện có. Không cần provider thật để kiểm tra Cloudflare mitigation.
- [ ] So sánh settings/providers/keys/combos trước-sau trên DB sao chép từng instance: chỉ trường prompt được phép đổi. Kiểm tra backup restore trên bản sao, không trên DB live.
- [ ] Hoàn tất báo cáo evidence, giới hạn, migration/rollback; rà diff đảm bảo chỉ thay đổi phục vụ spec. Commit và push main chỉ khi người dùng đã cho phép triển khai kế hoạch này.

## Task 7: Rollout khi được phép triển khai

Thực hiện sau khi đã kiểm thử code và tạo backup mới; canary Duwn trước và Tùng cuối cùng.

- [ ] Kiểm tra lại container/volume/config hiện tại; backup nhất quán từng instance, xác minh file đọc được; lưu image digest và command rollback. Không dựa vào đường backup lịch sử làm bằng chứng backup mới.
- [ ] Deploy canary một instance Duwn; chưa gắn profile mới, xác minh legacy behavior, auth/quota, combo, streaming, health và cấu hình ngoài policy giữ nguyên.
- [ ] Nếu canary đạt, cập nhật instance Duwn còn lại bằng cùng image đã test, giữ riêng volume/.env/compose/config; kiểm tra lại tương tự.
- [ ] Tùng cập nhật cuối; không import DB hay profile từ Duwn, không đổi cấu hình đang dùng. Cấu hình prompt chưa có vẫn tương đương hành vi cũ.
- [ ] Nếu regression: rollback image của riêng instance bị ảnh hưởng; không tự restore toàn DB. So sánh dữ liệu phát sinh rồi mới quyết định restore có chọn lọc; báo rõ bản cũ không hỗ trợ scoped bindings.
- [ ] Báo cáo phiên bản/image, backup từng instance, config diff và health evidence; không ghi secrets vào báo cáo.

## Self-review của bản kế hoạch

- Bao phủ sản phẩm/precedence: Task 1 và Task 5.
- Lưu trữ/legacy/import/đồng thời: Task 2 và Task 3.
- Routing/format/không mutation/exclusions: Task 4.
- Dùng được từ UI đến API và quan sát thực tế: Task 5 và Task 6.
- Bảo toàn ba deployment và rollback: Task 7.
- Các lựa chọn sản phẩm cần duyệt đã nằm cuối spec; không có bước implementation đang chạy và không có thay đổi runtime do hai tài liệu này.
