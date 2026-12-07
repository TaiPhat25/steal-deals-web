# Lộ trình migration và rollback

[Trang chính](MIGRATION_PLAN.md) · [Rủi ro](06-risks.md)

**Chiến lược hai kiến trúc.** Compose vẫn là bản tham chiếu và giữ được khả năng khởi động độc lập. Dựng bản serverless theo từng lát chức năng (Strangler Fig), dùng hostname riêng, backup/fixture riêng, key sandbox riêng. Khi so sánh cùng input, chỉ shadow các GET an toàn. Với mutation, replay vào dữ liệu test có namespace riêng và email sink; không bắn cùng checkout, OTP hoặc callback thật sang hai hệ thống. Bạn đã chấp nhận downtime và chỉ muốn đổi/xóa bản cũ sau khi bản mới ổn định. Không cần CDC hay bật hai EC2 liên tục. Mỗi phase có điểm dừng và release manifest có thể pin lại.

| Phase | Phạm vi deploy độc lập | AWS thực hành | Ngày công một kỹ sư |
|---|---|---|---:|
| A | Baseline từ source, dữ liệu và hóa đơn | Cost Explorer, EBS/S3 inventory | 2–3 |
| B | Foundation, deploy/destroy dev | CDK, CloudFormation, IAM/OIDC, Budgets | 3–5 |
| C | Static, SSR, media vào account mới | S3, CloudFront, ACM, Lambda | 3–5 |
| D | Bản sao SQL và kiểm chứng transaction | Aurora DSQL, IAM DB auth, AWS Backup | 7–12 |
| E | Event routing và worker theo queue | EventBridge, SQS, Lambda | 4–7 |
| F | Sáu API, deadline payment | HTTP API, Lambda, Step Functions | 4–7 |
| G | Cart, chat, distributed rate limit | DynamoDB on-demand, TTL, conditional writes | 4–6 |
| H | Cutover tùy chọn và quan sát | Route 53, CloudFront, CloudWatch/X-Ray | 2–4 |
| I | Quyết định giữ/dọn Compose, cleanup | EC2/EBS, ECR, Backup, Cost Explorer | 1–2 |

**Tổng 30–51 ngày công**, khoảng 6–11 tuần làm toàn thời gian; cộng tối thiểu 7 ngày lịch theo dõi trước khi xem xét bỏ bản cũ. Nếu chỉ học cuối tuần, giữ thứ tự theo tiêu chí nghiệm thu thay vì ép thời hạn.

## A · Chụp baseline và đóng gói khả năng khôi phục

- [ ] Ghi FE/BE SHA, image digests, compose/config **đã che secret**, volume mounts và catalog DNS/callback. Lấy 30 ngày Cost Explorer theo instance-hour, EBS GB-mo, IPv4, S3, transfer. Ghi kích thước từng DB/index, queue depth, P99 bytes event, TTL Redis, GB/object metadata của bucket cũ; chỗ không có traffic thì ghi mẫu test.
- [ ] Restore cả 5 .bak local từ S/database/database-backups vào MSSQL 2022 Developer. Kiểm tra backup header, thời điểm, catalog objects ngoài EF, DB consistency, row counts và checksum logic theo PK. Sanitise email, OTP, token, secret trước khi làm seed chia sẻ. Giữ mapping ID để order/payment/trust khớp.
- [ ] Chạy lint/test:run/build FE, từng BE/tests/*.Tests project với DB test và dependency phù hợp; ghi test count, failures và nguyên nhân baseline. Chạy luồng login → cart → checkout → payment → no-show/review, capture response đã lọc PII. Lưu ma trận 129 method/path gồm status, role, cookie và side effect mong đợi.
- **DoD:** Khởi động được Compose từ manifest + backup trong môi trường riêng; baseline có pending orders, stock, refund, dispute, role và fixture race/failed/late-IPN. **Rollback:** hủy local restore test, tiếp tục dùng Compose gốc.

## B · Foundation và vòng đời dev

- [ ] Bootstrap bằng SSO, cấu hình OIDC/roles, tags, budget, SNS/email; chạy synth/diff và CDK assertions về region, zone, public access, encryption và không có NAT/provisioned capacity.
- [ ] Deploy dev data/messaging trống. Tạo secret sandbox qua provisioning riêng. Gắn role DB đúng schema. Xác nhận negative test service khác schema bị từ chối, frontend bucket từ chối truy cập thẳng.
- [ ] Destroy dev rỗng và recreate từ commit; đối chiếu CloudFormation drift, orphaned logs/assets/versions và chi phí shared còn lại.
- **DoD:** CI có session OIDC ngắn, diff đọc được và dev dựng lại hai lần. **Rollback:** destroy đúng stack dev, giữ account/bootstrap, Compose và dữ liệu cũ.

## C · Web và S3 account hiện tại

- [ ] Dựng distribution dev. /api/* tạm forward đến HTTPS host Compose có certificate đúng host, chỉ dùng test GET an toàn hoặc trỏ tới bản sao Compose sandbox cho giao dịch. SSR cũng dùng origin có thể đến được từ Lambda; không dùng Docker DNS trong cloud. Publish version static trước SSR alias. Smoke deep link, metadata, image, map, query, 404, auth refresh và hai tab user khác nhau.
- [ ] Lập manifest bucket cũ gồm key, version nếu cần, byte, checksum khả dụng, Content-Type/Cache-Control, encryption, các prefix/URL DB đang dùng. Chủ account nguồn cấp **quyền tạm thời** List/GetObject/Version và decrypt KMS khi cần; role đích chỉ có Put đúng bucket/prefix, owner enforced, block public access. Kiểm tra chi phí trước copy. Chạy copy theo manifest trong phiên migration, giữ nguyên key. Phiên bản cũ cần giữ thì copy riêng và lập bản đồ version ID. Đồng bộ lần cuối sau khi dừng upload ở hệ thử.
- [ ] So count, tổng byte, hash nội dung hoặc S3 checksum cùng thuật toán (multipart/SSE-KMS ETag không luôn là MD5). Kiểm tra metadata, cache và HTTP qua CDN. Lập mapping URL cũ → object key/URL CDN, giữ cả ảnh avatar/store/bag và URL trong snapshot order/cart; chạy thử khi thiếu ảnh. Cập nhật FE remotePatterns và lib/image-assets.ts chỉ trong release serverless.
- **DoD:** Dev host render động và static đúng build, asset mới/cũ được kiểm chứng, DB thử tham chiếu bucket mới, không cần key dài hạn cho runtime. **Rollback:** pin SSR/static manifest trước hoặc dùng URL Compose; trả mapping URL trong DB thử theo bảng đối chiếu. Bucket account cũ và quyền của bản Compose tiếp tục hoạt động đến khi chủ sở hữu quyết định riêng.

## D · Clone dữ liệu và port SQL

- [ ] Chốt type map theo cột, primary/foreign/unique keys, precision tiền và timezone. Tạo baseline DDL mới cho 5 schema, role/domain và index async; checkpoint migration riêng, chờ index active. Thử các truy vấn dashboard/nearby/filter trên fixture phân bố giống nguồn.
- [ ] Sau restore, export nhất quán trong cửa sổ khóa ghi tùy ý. Đóng băng snapshot của **cả năm DB**, capture watermark outbox/processed, queue backlog và pending deadlines tương ứng. Import theo FK trước/sau, batch nhỏ < giới hạn DSQL, idempotent theo PK, checksum từng chunk, restart từ checkpoint. Khóa luồng phát event trong **lúc nạp**. Không copy refresh token thật qua env thử; ghi rõ ngoại lệ intentional trong báo cáo so sánh.
- [ ] Đối chiếu cho **từng bảng**: count, tập PK/hash canonical theo PK, NULL/UTC/decimal, orphan FK, unique, min/max time. Kiểm tra SUM(amount) theo currency/status/order, stock từng bag, ledger trust trước/sau và tập outbox chưa xử lý. Diễn tập toàn bộ ba nhóm transaction ở [GĐ2](02-target.md), fault injection có kiểm soát ở điểm crash sau commit, retry bằng cùng ID.
- [ ] Chạy contract qua adapter mới trên dev hoặc process .NET cục bộ kết nối DSQL, đo DPU/read và retry rate. Thử backup/restore sang cluster khác, verify schema, quyền và truy vấn sau restore.
- **DoD:** Mọi bảng khớp, ngoại lệ có lý do, không sai số tiền/tồn/quota hoặc event ledger; import lại cùng input không sinh bản trùng. **Rollback:** bỏ cluster thử hoặc restore từ recovery point, app Compose vẫn dùng SQL cũ. Nếu DSQL fail invariant, thử Aurora PostgreSQL v2 theo GĐ6 trước khi chuyển bất kỳ writer nào.

## E · Chuyển từng subscriber sang SQS

- [ ] Dựng bus + queue và binding contract. Tạo bộ event fixture theo DTO. Có thể dùng relay một chiều từ Rabbit trong **bản lab** để thử: thêm queue mirror riêng có bindings cần thiết, giữ nguyên messageId, chỉ ACK sau khi PutEvents thành công từng entry. Không cho event mirror quay về Rabbit; shadow handler ghi kết quả vào namespace dev, tắt gửi mail thật.
- [ ] Chuyển theo thứ tự OTP sandbox → store verified → reserve → payment → order outcome → release → trust. Chỉ một consumer có quyền tạo effect trên **mỗi bộ dữ liệu**. Đối chiếu eventId/source/consumer, test duplicate, out-of-order, invalid JSON, thiếu UserId legacy, poison, timeout, fan-out và redrive. Kiểm tra cả delivery DLQ và consumer DLQ.
- [ ] Thay polling outbox bằng relay sau commit + sweep bù. Test crash trước publish và sau publish trước mark-done. Thiết lập alert oldest age, failures và queue lỗi. Tắt mirror khi publisher của env mới đã phát trực tiếp.
- **DoD:** payment.completed tới đủ hai subscriber, giao lặp vẫn một thay đổi business; backlog trống sau phục hồi và mọi event còn lại lý giải được. **Rollback:** disable rule/mapping theo subscriber, giữ queue/ledger, đưa bản lab về consumer cũ sau khi đối chiếu watermark; không bật hai đường effect đồng thời.

## F · API Lambda và workflow deadline

- [ ] Port hosting sáu API, deploy alias theo service. Route trước các GET catalog, tiếp theo Identity/Notification rồi Order/Payment; API cart hoạt động đầy đủ sau G. Trong giai đoạn thử chuỗi có Cart/Redis, gửi toàn bộ luồng đó tới Compose sandbox hoặc test bằng fixture, không trỏ Lambda cloud tới port Redis/MSSQL public.
- [ ] Chạy contract theo prefix, 401/403, cookie/path/Secure, CORS, signed upload và finalize. Kiểm tra VNPAY sandbox đã đăng ký đúng return/IPN bằng public HTTPS của env; idempotency và validation chữ ký, amount, transaction reference giữ nguyên. Ưu tiên IPN làm nguồn xác nhận, browser return chỉ hiển thị trạng thái.
- [ ] Bật phiên bản deadline mới **chỉ cho giao dịch mới**. Dùng outbox tạo execution duy nhất; xử lý pending cũ bằng reconcile một lần từ expiresAt. Tắt worker expiration cũ trên cùng bộ giao dịch. Test IPN trước/sau deadline, IPN lặp, timeout trước khi commit, và lỗi gateway. InventoryReservedEventHandler hiện khởi tạo VnPay rõ ràng; hằng PaymentMethods.Cod chưa chứng minh có luồng COD end-to-end. Ghi hành vi quan sát được ở baseline, không thêm gateway COD vào phạm vi migration.
- **DoD:** API HTTP dưới giới hạn integration, 5 MiB upload đi trực tiếp S3, workflow thành công/compensation có trace và không hoàn kho trùng. Đo cold/warm p95 từ Việt Nam, tách network RTT với server duration. **Rollback:** pin alias/release cũ, dừng admission của workflow mới, drain/reconcile các execution đang chạy trước khi trả quyền expire. Trên dev có thể reset từ snapshot của D nếu dữ liệu thử được phép bỏ.

## G · Thay Redis và hoàn tất full-stack dev

- [ ] Thử per-user/store versioned cart và owner lease, conditional write chống stale clear, ràng buộc stock/max quantity như Lua. Dữ liệu cart/chat muốn giữ thì export với TTL còn lại (cart hash, store index, recent turns), load theo expiresAt tuyệt đối; không import lock đang giữ. Dừng checkout trên **bản copy** lúc switch, đợi lease hết hoặc xác nhận owner release.
- [ ] Chuyển Store chat/rate limiter, kiểm tra đồng thời hai Lambda instance. Test TTL bằng clock ứng dụng dù record hết hạn còn tồn tại. Test cart ≥400 KiB, session trim, nhiều store cùng user, retry payment cùng idempotency key và checkout lâu hơn lease.
- [ ] Chạy cả customer/seller/admin workflows từ dev host, test side effects sandbox, ngắt kết nối SQL Server/Redis/Rabbit của bản dev và chứng minh vẫn mua hàng, nhận OTP, review, tính trust được.
- **DoD:** Dev serverless độc lập khỏi EC2/network/account S3 cũ, contract và invariant pass. **Rollback:** dùng snapshot Redis của bản test + release Compose đã pin; nếu cần giữ thay đổi mới, freeze cart, export DDB theo version sang Redis rồi kiểm count/TTL trước đổi route.

## H · Quan sát, rồi mới đổi DNS nếu muốn

- [ ] Dùng song song hai hostname đủ **7 ngày lịch**, gồm nhiều chu kỳ idle, cold start đầy đủ, giao dịch thành công/thất bại, một lần deploy và rollback. Theo dõi cost/ngày, DPU, DLQ, event age và latency. Tiêu chí lab đề xuất: 100% invariant đúng, zero event không đối soát được, không còn DLQ chưa xử lý, API 5xx <1% trên lượt thử có chủ đích thành công, warm p95 catalogue <2s, checkout ACK <5s; ghi số mẫu và cold p95 riêng. Nếu traffic tự nhiên thấp, chạy kịch bản có số lần biết trước.
- [ ] Nếu muốn chuyển hostname chính: chuẩn bị chứng chỉ/domain alias, giữ nguyên prefix/path VNPAY, ghi record cũ, thử hostname staging trước, giảm TTL record cũ khi có thể (Route 53 Alias có TTL do target quyết định). Khi chấp nhận dừng ghi, drain Rabbit/outbox và pending IPN hoặc giữ endpoint IPN phục vụ tới khi hết giao dịch pending. Nếu cần giữ dữ liệu mới của Compose từ lần clone, nạp lại **từ snapshot cuối** như D vào target sạch, reconcile, reset seed sandbox; chỉ bật writer/mapping mới sau xác nhận. DNS cache có thể tồn tại hai đích: origin cũ read-only hoặc proxy tới writer mới theo path, không tạo hai ledger phân kỳ.
- **DoD:** certificate/HTTPS, auth cookie và callbacks đúng hostname; smoke cả reader và writer qua DNS, lệch ledger/amount/stock bằng 0. **Rollback:** trước lần ghi mới có thể đổi origin/DNS và mở lại writer cũ. Sau lần ghi mới, ưu tiên rollback app alias vẫn dùng data mới. Nếu buộc quay SQL Server, freeze, drain, reverse-export delta gồm order/payment/outbox/processed, đối chiếu rồi mới mở writer cũ; lab cũng có thể chủ động bỏ dữ liệu thử đã được xác định là disposable. DNS một mình không phục hồi dữ liệu.

## I · Chọn thời điểm dọn

- [ ] Giữ manifest hai repo, compose/env mapping, backup SQL, mapping media và recovery point có hạn. Restore thử lần cuối. Nếu còn mục tiêu học so sánh, chỉ stop EC2 theo lịch học và ghi nhận phí EBS/IPv4.
- [ ] **Chỉ sau khi bạn quyết định bỏ kiến trúc cũ**, terminate EC2, dọn volume sau kiểm tra snapshot/restore, nhả Elastic IP, kiểm tra AMI/snapshot, ECR images, cert jobs, observability host/volumes, log và quyền cũ. Không đụng resource dùng chung hoặc bucket account khác khi chưa đối chiếu ownership. Thu hồi key/cross-account grant chỉ sau khi Compose thực sự nghỉ hoặc đã có cách auth thay thế.
- [ ] Diễn tập destroy/recreate serverless dev bằng manifest, đánh dấu phần retained có chi phí. Đối chiếu Billing sau độ trễ ghi nhận, rồi theo dõi một kỳ hóa đơn đủ tháng.
- **DoD:** Có hai lựa chọn khôi phục đã thử (Compose từ backup và serverless từ CDK); mọi tài nguyên còn tính tiền có owner/mục đích. **Rollback:** trong thời gian retain, tạo instance/volume mới từ backup, phục hồi SQL/config và kiểm tra trước đổi route. Sau expiry backup chỉ còn khả năng dựng từ fixture, ghi ngày hết hạn vào sổ vận hành.
