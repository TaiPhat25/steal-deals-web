# Rủi ro, đánh đổi và phương án dự phòng

[Trang chính](MIGRATION_PLAN.md) · [Lộ trình và rollback](05-phases.md)

Khả năng và tác động dưới đây là đánh giá cho lab dựa trên các điểm phụ thuộc trong [Current State Report](01-current-state.md), chưa phải xác suất thống kê từ production.

| Rủi ro / dấu hiệu phát hiện | Khả năng | Tác động | Giảm thiểu và tiêu chí dừng |
|---|---|---|---|
| EF sinh SQL DSQL không hỗ trợ hoặc sai ngữ nghĩa collation, filtered unique, datetime, decimal | TB–cao | Cao, dữ liệu đúng số dòng vẫn có thể sai kết quả | Baseline DDL mới, kiểm explain/query diff, role và FK; đối chiếu email/slug khác hoa thường, giờ pickup tại Việt Nam và tổng tiền. Dừng chuyển writer nếu lệch bất kỳ ledger |
| Hạn mức pending bị vượt khi bỏ range lock, inventory oversell, score cập nhật sai trong race | Cao | Cao | Counter theo user/atomic conditional update; OCC retry toàn transaction, batch nhỏ có giới hạn. Chạy tests concurrent/opposite order/score first insert trên engine đích. Nếu invariant fail giữ SQL Server bên Compose và thử Aurora v2 |
| IPN và deadline cùng thắng hoặc release trùng | TB | Cao | Một transition có điều kiện theo trạng thái/version + business idempotency. Payment effects/outbox cùng transaction; đối chiếu tiền, mã phản hồi IPN và stock sau cả late success lẫn duplicate |
| EventBridge chấp nhận publish nhưng rule thiếu, SQS giao trùng/đảo thứ tự hoặc consumer hỏng | TB | Cao | Rule contract test, fan-out counter, scheduler sửa outbox nợ, inbox unique, visibility/backoff, redrive có kiểm tra trạng thái. Trước replay legacy kiểm tra UserId, expiry và schemaVersion |
| Gửi mail rồi crash trước processed marker | TB | TB | Test duplicate trong sandbox, ledger status unknown và idempotency key nếu provider cam kết. Không resend OTP hết hạn; thao tác resend sinh challenge hợp lệ mới |
| Lease 5s hết trong cold start, TTL item còn thấy sau expiresAt | Cao | Cao | DDB condition kiểm deadline/token/version tại thời điểm ghi; idempotency ở Order, clear theo phiên bản, renew/fencing. Test pause handler lâu hơn lease và token cũ đến sau |
| Chuỗi SSR → API → nhiều service → SQL có tail latency cao từ Việt Nam | Cao | TB–cao | Đo từ Việt Nam và trong region. Trace từng dependency. Gộp read projection nếu cần, cache đúng asset, bounded parallelism, deadline tổng. IPN phải phản hồi kịp SLA của VNPAY sandbox |
| Dynamic Next/next/image cần file cache hoặc chuyển build lỗi chunk 404 | TB | TB | Pin standalone image/static manifest, publish immutable assets trước alias, giữ release trước, /tmp chỉ là cache tạm. Smoke dynamic metadata, image optimizer, RSC navigation và hard reload |
| Dữ liệu cá nhân rò qua cache/log hoặc secret vào FE build | TB | Cao | Cache disabled cho API/SSR cá nhân, không log authorization/cookie/OTP/ipn query; bảo vệ staging S3 và hạn chế CORS. Kiểm tra hai identity trên cùng URL, verify signed upload chéo user bị từ chối |
| Cross-account S3 thiếu quyền KMS, key bị rewrite thiếu avatar/order snapshot | TB | Cao | Inventory/key map + checksum/HTTP test + đối soát refs DB; giữ bucket cũ đến nghiệm thu, có manifest để undo rewrite. Kiểm tra region, ownership từng object và phí transfer nguồn |
| Dùng nhầm payment credential hoặc email thật khi chạy hai bản | TB | Cao | Dev namespace độc lập, VNPAY sandbox và email sink/recipient allowlist; chỉ một nơi có quyền tạo side effect cho một giao dịch. Kiểm tra callback host trước mở writer |
| DynamoDB document/Step Functions payload vượt giới hạn, queue poison chiếm retry | TB | TB | Đo max bytes, cap cart/turn, tách item/claim-check S3, workflow chỉ truyền ID, maxReceiveCount và DLQ alarm. Test payload lớn nhất trước promote |
| Polling, DSQL scans, AI calls, retained asset/backup làm phí vượt kỳ vọng | TB–cao | TB | Baseline cost ở idle 24–48h, đo DPU mỗi truy vấn và empty receives/GB log; throttle per-user, cap scan/page. Budget chỉ cảnh báo; stop dev compute sau drain và dọn asset theo TTL |
| Khôi phục DB nhưng thiếu queue/in-flight execution hoặc nguồn/đích cùng ghi | TB | Cao | Chọn snapshot có watermark, lưu outbox/inbox/expiry, tái lập pending workflow idempotent. Freeze, đối chiếu trước đổi writer; không replay mail/payment thật từ bản seed |
| Destroy nhầm env hoặc xóa phần Compose quá sớm | Thấp–TB | Cao | Tách role/env, bảo vệ stack dữ liệu prod và backup đã diễn tập restore; destroy chỉ dev theo danh sách tên. Giữ source, Compose và bucket cũ tới quyết định cuối |

## Những phần ít phù hợp với serverless

**Giao dịch có tranh chấp.** Một queue hay một state machine không thay được isolation của transaction SQL. Cùng một bag hot vẫn có xung đột dù tăng số Lambda. Tăng concurrency đôi khi chỉ tăng retry và DPU. Vai trò Step Functions giới hạn ở waiting/expiration; việc trừ tồn, thay trạng thái, ghi outbox và audit nằm trong database transaction tương ứng.

**Tiến trình luôn sống và kết nối lâu.** HostedService, channel AMQP, polling 10/30 giây và cache trong RAM không có vòng đời đáng tin trên Lambda. Giữ một container đã quen thuộc có thể dễ debug hơn khi thử migration nhiều giờ. Dùng máy local hoặc Fargate RunTask một lần, lưu checkpoint ngoài process; không cần một ECS Service/ALB duy trì chỉ để chạy job lab. Với server push sau này phải thiết kế lại connection registry/heartbeat/reconnect.

**SSR, AI và độ trễ đường dài.** Lambda cold start cộng nhiều HTTP hops, .NET initialization và RTT Việt Nam–Virginia có thể làm web chậm dù telemetry từng Lambda trông ổn. Nếu chat thường xuyên vượt timeout, tách thành POST nhận việc + GET kết quả có expiry. Nếu SSR mới kém ổn định, tiếp tục chạy Node standalone bằng Compose khi học, hoặc thử Amplify adapter với cùng bộ smoke test. Vẫn có thể chuyển API, queues, media trước.

## Quyết định khi thử nghiệm không đạt

| Điều kiện cụ thể | Phương án dự phòng và giá phải trả | Phạm vi được tiếp tục |
|---|---|---|
| DSQL không vượt ba bài kiểm thử hoặc chi phí port vượt 12 ngày công phase D | Dùng Aurora Serverless v2 PostgreSQL một writer/version hỗ trợ min=0, pause 300s. Npgsql private DB-facing Lambda, kiểm tra pool về 0, không proxy/ping giữ thức; tách đoạn gọi Internet ra Lambda ngoài VPC. Hoặc Data API cho repository nhỏ sau khi đo effort. Giá theo ACU/storage/I/O, đo lại theo phân bố giờ học | Đổi DataStack/config/migrator, giữ API contract, bus/queue và deadline workflow |
| Cả hai hướng PostgreSQL không giữ được object SQL ngoài EF | Giữ MSSQL Developer **trong Compose lab** và chạy local/on-demand để đối chiếu. Tách tập domain transaction Order/Store/Payment trên bản đó. Tránh mở SQL public cho Lambda. Nếu sau này thật sự cần SQL Server managed, định giá RDS License Included trước | Dùng serverless cho frontend, media, notification sandbox, cart/chat có endpoint tách rõ |
| Cart CAS tốn công vì kích thước/lưu lượng thực | Chuyển sang item-per-bag + transaction có giới hạn thay cho document. Nếu tiêu chí học cần giữ Lua, thử ElastiCache Serverless Valkey ngắn hạn trong VPC, ghi nhận minimum từ ~6 USD/tháng và chi phí egress kèm theo, destroy sau lab | Dùng adapter ICartRepository, giữ DDB cho chat/rate limit |
| API mới chưa ổn hoặc quota/chi phí provider ngoài tăng | Giữ hostname serverless riêng; route theo prefix về HTTPS Compose khi lab cần, tắt chat provider hoặc dùng mailbox sandbox theo env. Tránh shadow ghi lên hệ chính | Tiếp tục học SQS/Step Functions bằng event fixture, chưa đổi DNS |
| Cần đồng bộ live trong tương lai | Với target được AWS hỗ trợ như Aurora PostgreSQL, đánh giá DMS full load + CDC, log retention SQL Server, quyền replication, VPC connectivity, dữ liệu bảng không PK và chi phí theo giờ/DCU. Theo dõi CDC lag về 0 trước freeze. Với DSQL phải kiểm chứng đường nạp hỗ trợ hoặc xây importer có thứ tự/offset | Đây là quyết định mới khi có yêu cầu uptime, không phải điều kiện lab hiện tại |
