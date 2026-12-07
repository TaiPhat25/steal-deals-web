# StealDeal · Kế hoạch migration serverless trên AWS

**Ngày khảo sát 06/12/2026 · Region us-east-1 (N. Virginia) · AWS CDK v2 / TypeScript · Môi trường học tập**

<a id="tom-tat"></a>
## Tóm tắt điều hành

Một EC2 chạy hai bộ Compose. Source cho thấy Next.js có SSR, sáu API .NET 10, năm database MSSQL, RabbitMQ và Redis giữ cả giỏ hàng lẫn khóa checkout.  
Dựng bản serverless độc lập với hostname, dữ liệu test và credential sandbox riêng. Giữ bản Compose khởi động được đến khi bản mới ổn định.  
Đích đề xuất là CloudFront + S3 + Lambda SSR, HTTP API + Lambda .NET, EventBridge + SQS, Step Functions chờ hạn thanh toán, Aurora DSQL cho SQL và DynamoDB cho cart/chat.  
Quyết định database phụ thuộc ba bài kiểm thử đồng thời về quota đơn, inventory/payment và trust score. Nếu không đạt, thử Aurora Serverless v2 PostgreSQL.  
Dự toán cho **một môi trường** ở mức idle/thấp/trung bình là **2,19 / 3,15 / 8,52 USD/tháng**, so với **33,57 USD/tháng EC2 + EBS** theo sizing minh họa.  
Ước tiết kiệm khoảng **75–93% sau khi bỏ chi phí EC2/EBS cũ**. Nếu giữ EC2 chạy 24/7 song song, tổng minh họa khoảng 35,76–42,09 USD/tháng trước IPv4.  
Ước lượng **30–51 ngày công** cho một kỹ sư, cộng ít nhất 7 ngày lịch quan sát. Chỉ chuyển DNS hoặc dọn EC2 khi bạn muốn dùng bản serverless làm bản chính.

## Mục lục

1. [Tóm tắt điều hành](#tom-tat) · [Giả định](#gia-dinh) · [Câu hỏi còn mở](#cau-hoi)
2. [Giai đoạn 1 · Khảo sát source](#gd1)
3. [Giai đoạn 2 · Kiến trúc đích](#gd2)
4. [Giai đoạn 3 · Thiết kế IaC](#gd3)
5. [Giai đoạn 4 · Ước tính chi phí](#gd4)
6. [Giai đoạn 5 · Migration theo phase](#gd5)
7. [Giai đoạn 6 · Rủi ro và đánh đổi](#gd6)
8. [Phụ lục thuật ngữ](#thuat-ngu) · [File làm căn cứ](#bang-chung)

<a id="gia-dinh"></a>
## Giả định

| Điều kiện | Ảnh hưởng đến plan |
|---|---|
| Bạn xác nhận đây là lab, downtime chấp nhận được, cần giữ hai kiến trúc | Backup/restore offline + replay fixture là mặc định. Không chạy CDC xuyên suốt. Không xóa Compose hoặc nguồn S3 trong các phase dựng thử |
| Bạn xác nhận 10 USD là mốc tham chiếu, ưu tiên serverless và idle thấp | Vẫn cảnh báo toàn account ở 10 USD, công khai chi phí chạy chồng. Không buộc cắt chức năng, hy sinh tính đúng của payment hay coi budget là hard cap |
| Số giờ chạy, instance/edition thực tế, kích cỡ EBS, data/traffic, cache hit, giá domain và hóa đơn **Chưa xác định** | Minh họa t3.medium, 40 GiB gp3, 730h ở us-east-1 từ sizing guide của FE. Có năm .bak local; kích thước file không đại diện dung lượng DB live. Thay input sau baseline |
| Có thể dùng sandbox VNPAY, mailbox dev và quyền read/copy tạm do chủ account S3 cũ cấp khi thực hiện | Nếu chưa được cấp, dùng fixture + bucket mới trước, giữ nguyên khả năng đối chiếu. Dữ liệu, URL callback, secret, DNS và S3 cũ chỉ chuyển khi đủ quyền |
| Một kỹ sư biết .NET/TS, một region, một env active trong dự toán. Tỷ lệ request, DPU, thời gian Lambda và byte lưu trong GĐ4 là **giả định**, chưa benchmark | Dùng DSQL một region, phân schema theo domain, không thêm NAT Gateway/RDS Proxy. Đo DPU, cold start và restore trước khi xác nhận engine |
| Không có yêu cầu mới về real-time push, multi-region, SLA production hay IP egress tĩnh | Giữ HTTP/polling và deploy đơn vùng; nếu phát hiện điều kiện khác trong hợp đồng đối tác thì định giá lại phần chịu ảnh hưởng |

<a id="cau-hoi"></a>
## Câu hỏi còn mở

**Không còn câu hỏi chặn việc lập kế hoạch.** Hai quyết định đã được bạn trả lời trong lúc khảo sát: giữ Compose song song, chấp nhận downtime; dùng 10 USD làm mốc theo dõi linh hoạt. Ba số liệu cần đo ở phase A/D là hóa đơn và dung lượng thật, object SQL ngoài migrations, chi phí DPU/độ tương thích trên ba bài thử transaction. Mặc định dùng sizing minh họa, catalog từ backup và nhánh DSQL có kiểm thử bắt buộc. Không có quyết định vận hành nào cần thực hiện ngay trên tài khoản AWS.

<a id="gd1"></a>
## Giai đoạn 1 · Khảo sát source

[Current State Report, sơ đồ hiện tại, inventory và schema](01-current-state.md) · [129 tổ hợp HTTP method/path từ controller](01-current-state.md#endpoints). Số bảng, queue và phiên bản lấy từ source; dữ liệu live không suy ra từ tài liệu triển khai.

<a id="gd2"></a>
## Giai đoạn 2 · Phân tích và mapping kiến trúc đích

[Sơ đồ đích, bảng quyết định, thay đổi theo module và điều kiện chọn database](02-target.md) · [Mapping toàn bộ exchange, binding, producer và consumer](02-target.md#topology). Giữ HTTP contract và logic giao dịch, chuyển phần chờ/định tuyến/polling sang dịch vụ tính theo usage.

<a id="gd3"></a>
## Giai đoạn 3 · Thiết kế Infrastructure as Code

[Thiết kế CDK, resource, dependency, deploy và destroy](03-iac.md). Stack account tồn tại lâu hơn stack dev. Gỡ bỏ compute không được làm mất dữ liệu hoặc quyền khôi phục của bản Compose.

<a id="gd4"></a>
## Giai đoạn 4 · Ước tính chi phí

[Mô hình ba kịch bản, Free Tier, độ nhạy và ngưỡng cảnh báo](04-costs.md). Bảng có cả phí poll queue rỗng, chi phí cố định của bản cũ khi chạy song song và phương án chỉ bật EC2 trong buổi học.

<a id="gd5"></a>
## Giai đoạn 5 · Kế hoạch migrate theo phase

[Chín phase với checklist, Definition of Done, kiểm thử và rollback](05-phases.md). Bản serverless phải hoàn tất checkout/payment sau khi ngắt phụ thuộc vào EC2, Redis, Rabbit và account S3 cũ trước khi xem xét chuyển hostname chính.

<a id="gd6"></a>
## Giai đoạn 6 · Rủi ro và đánh đổi

[Ma trận rủi ro, giới hạn của serverless và các nhánh dự phòng](06-risks.md). Rollback application dùng version/alias; rollback writer có dữ liệu mới cần freeze và đối chiếu, kể cả khi DNS đã chuyển về.

<a id="thuat-ngu"></a>
## Phụ lục · Thuật ngữ AWS và hệ phân tán

| Thuật ngữ | Ý nghĩa trong lab |
|---|---|
| Lambda, cold start, alias | Chạy function theo invocation; khởi tạo process lần đầu làm tăng latency; alias trỏ version để đổi release |
| API Gateway HTTP API, Function URL | HTTP API định tuyến nhiều API và throttle; Function URL là một HTTPS endpoint của Lambda |
| S3, CloudFront, OAC | Object store, CDN cache tại edge, và cơ chế CloudFront ký request tới origin private |
| Route 53, ACM | DNS đưa hostname tới distribution; ACM cấp/chăm sóc TLS certificate dùng với AWS |
| SQS Standard/FIFO, visibility timeout, DLQ | Queue nhận ít nhất một lần; FIFO giữ thứ tự theo group; visibility là thời gian ẩn sau nhận; dead-letter queue giữ message cần xử lý riêng |
| EventBridge, Scheduler, SNS | Bus dùng rule chọn đích cho event; Scheduler kích hoạt theo thời gian; SNS phân phối notification đến subscriber |
| Step Functions Standard | State machine bền vững; Wait theo timestamp, Retry/Catch có lịch sử thực thi và phí theo transition |
| Saga, transactional outbox, inbox | Saga nối transaction của nhiều service bằng event/compensation; outbox ghi ý định phát trong cùng commit; inbox/processed marker chặn effect trùng |
| DSQL, DPU, OCC | Distributed SQL tương thích một phần PostgreSQL; DPU đo hoạt động DB; optimistic concurrency phát hiện ghi xung đột và yêu cầu retry transaction |
| Aurora Serverless v2, ACU, Data API | Engine relational tự thay đổi capacity đo bằng ACU; bản đủ điều kiện có thể pause; Data API thực thi SQL qua HTTPS |
| DynamoDB, TTL, RRU/WRU | Kho key-value; TTL dọn bản ghi hết hạn bất đồng bộ; read/write request unit phụ thuộc kích thước và consistency |
| DMS, CDC, SCT | Migration Service copy dữ liệu; change data capture đồng bộ thay đổi; Schema Conversion Tool đánh giá/chuyển schema và SQL |
| IAM, OIDC, SSM | IAM phân quyền; OpenID Connect cho CI đổi danh tính thành credential tạm; Parameter Store giữ cấu hình và SecureString |
| VPC, NAT Gateway, VPC endpoint | Mạng riêng, cổng ra Internet tính giờ/GB và đường private tới AWS service |
| CDK, CloudFormation, bootstrap | Mô tả hạ tầng bằng TypeScript, triển khai theo stack; bootstrap tạo role và kho asset |
| CloudWatch, X-Ray, Budgets | Metrics/log/alarms, truy vết đường đi request, và cảnh báo chi phí thực tế/dự báo |

<a id="bang-chung"></a>
## Phụ lục · File trong repo được dùng làm căn cứ

FE chỉ repo hiện tại; BE chỉ repo cùng workspace `Capstone-BE/stealdeal-backend`. Tên file backend dưới đây tính từ **gốc BE**, không giả định hai repo cùng một Git tree. Hai bản triển khai trên AWS chưa được kiểm tra trực tiếp. Tài liệu AWS về giá, quota và khác biệt dịch vụ được liên kết ngay tại từng quyết định và phép tính.

| Căn cứ FE | Nội dung |
|---|---|
| [Dockerfile](../../Dockerfile), [Compose](../../docker-compose.yml), [Nginx](../../nginx.conf), [sizing guide](../../aws-capstone-deployment-plan.md) | Image, cổng, TLS, hostname và baseline EC2/EBS minh họa |
| [package.json](../../package.json), [package-lock.json](../../package-lock.json), [next.config.ts](../../next.config.ts) | Versions, standalone, scripts và allowlist ảnh |
| [Product SSR](../../app/%28store%29/product/page.tsx), [Store detail](../../app/%28store%29/stores/%5Bid%5D/page.tsx), [Order detail](../../app/%28store%29/orders/%5Bid%5D/page.tsx) | Server fetch, dynamic params/metadata, auth entrypoint |
| [HTTP client](../../lib/api/client.ts), [cart](../../lib/api/cart.ts), [order](../../lib/api/order.ts), [store](../../lib/api/store.ts), [payment](../../lib/api/payment.ts), [auth](../../lib/api/auth.ts), [admin auth](../../lib/api/admin-auth.ts) | Base URLs, retry bearer, cookie và contract |
| [Payment polling](../../components/payment/PaymentProcessingMain.tsx), [map](../../components/location/LocationMapView.tsx), [location client](../../lib/api/location.ts), [image assets](../../lib/image-assets.ts) | Poll interval, bản đồ, provider và region ảnh |
| [CI](../../.github/workflows/ci.yml), [CD](../../.github/workflows/cd.yml), [Vitest](../../vitest.config.mts), [testing guide](../../docs/frontend-testing-guide.md) | Build/publish, deploy và test runner |
| `node_modules/next/dist/docs/01-app/02-guides/static-exports.md`, `self-hosting.md` cùng thư mục | Tài liệu cài cùng phiên bản về dynamic routes, image loader và cache trên ephemeral compute |

<details>
<summary>Hạ tầng, cấu hình và vận hành · BE</summary>

- `.github/workflows/cd.yml`
- `.github/workflows/ci.yml`
- `src/Services/.env.example`
- `src/Services/Cart/Dockerfile`
- `src/Services/Identity/Dockerfile`
- `src/Services/Notification/Dockerfile`
- `src/Services/Order/Dockerfile`
- `src/Services/Payment/Dockerfile`
- `src/Services/Store/Dockerfile`
- `src/Services/database/DatabaseMigrator/Dockerfile`
- `src/Services/deployment/sync-backend-secrets.sh`
- `src/Services/docker-compose.yml`
- `src/Services/observability/.env.example`
- `src/Services/observability/app-agent/.env.example`
- `src/Services/observability/app-agent/compose.yml`
- `src/Services/observability/app-agent/config.alloy`
- `src/Services/observability/compose.yml`

</details>

<details>
<summary>Host, phiên bản và schema · BE</summary>

- `src/Services/Cart/StealDeal.Services.Cart.API/Program.cs`
- `src/Services/Cart/StealDeal.Services.Cart.API/StealDeal.Services.Cart.API.csproj`
- `src/Services/Cart/StealDeal.Services.Cart.API/appsettings.json`
- `src/Services/Identity/StealDeal.Services.Identity.API/Program.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/StealDeal.Services.Identity.API.csproj`
- `src/Services/Identity/StealDeal.Services.Identity.API/appsettings.json`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Migrations/20260721032123_UserRoleToRoleManyToMany.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Migrations/20260814051030_SplitAdminAccounts.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Migrations/20261026090000_SwapUserAddressProvinceCommune.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Migrations/ApplicationDbContextModelSnapshot.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Persistence/ApplicationDbContext.cs`
- `src/Services/Notification/StealDeal.Services.Notification.API/Program.cs`
- `src/Services/Notification/StealDeal.Services.Notification.API/StealDeal.Services.Notification.API.csproj`
- `src/Services/Notification/StealDeal.Services.Notification.API/appsettings.json`
- `src/Services/Notification/StealDeal.Services.Notification.Infrastructure/Migrations/ApplicationDbContextModelSnapshot.cs`
- `src/Services/Notification/StealDeal.Services.Notification.Infrastructure/Persistence/ApplicationDbContext.cs`
- `src/Services/Order/StealDeal.Services.Order.API/Program.cs`
- `src/Services/Order/StealDeal.Services.Order.API/StealDeal.Services.Order.API.csproj`
- `src/Services/Order/StealDeal.Services.Order.API/appsettings.json`
- `src/Services/Order/StealDeal.Services.Order.Infrastructure/Migrations/ApplicationDbContextModelSnapshot.cs`
- `src/Services/Order/StealDeal.Services.Order.Infrastructure/Persistency/ApplicationDbContext.cs`
- `src/Services/Payment/StealDeal.Services.Payment.API/Program.cs`
- `src/Services/Payment/StealDeal.Services.Payment.API/StealDeal.Services.Payment.API.csproj`
- `src/Services/Payment/StealDeal.Services.Payment.API/appsettings.json`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/Migrations/20261116093556_AddPaymentTransactionRowVersion.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/Migrations/ApplicationDbContextModelSnapshot.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/Persistence/ApplicationDbContext.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Program.cs`
- `src/Services/Store/StealDeal.Services.Store.API/StealDeal.Services.Store.API.csproj`
- `src/Services/Store/StealDeal.Services.Store.API/appsettings.json`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Migrations/ApplicationDbContextModelSnapshot.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Persistence/ApplicationDbContext.cs`
- `src/Services/database/DatabaseMigrator/Program.cs`
- `src/Services/database/scripts/migrate-databases.ps1`
- `src/Services/database/scripts/restore-backups.ps1`
- `src/Services/database/scripts/setup-dev-database.ps1`

</details>

<details>
<summary>API contract · BE</summary>

- `src/Services/Cart/StealDeal.Services.Cart.API/Controllers/CartController.cs`
- `src/Services/Cart/StealDeal.Services.Cart.API/Controllers/HealthController.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/Controllers/AccountController.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/Controllers/AdminAuthController.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/Controllers/AdminController.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/Controllers/AuthController.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/Controllers/RoleController.cs`
- `src/Services/Identity/StealDeal.Services.Identity.API/Controllers/UserController.cs`
- `src/Services/Notification/StealDeal.Services.Notification.API/Controllers/NotificationController.cs`
- `src/Services/Order/StealDeal.Services.Order.API/Controllers/OrderController.cs`
- `src/Services/Order/StealDeal.Services.Order.API/Controllers/PickupDisputeController.cs`
- `src/Services/Payment/StealDeal.Services.Payment.API/Controllers/RefundController.cs`
- `src/Services/Payment/StealDeal.Services.Payment.API/Controllers/TransactionController.cs`
- `src/Services/Payment/StealDeal.Services.Payment.API/Controllers/VnPayController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/CategoryController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/CategorySuggestionController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/ChatController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/LocationController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/StoreProfileController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/StoreReviewController.cs`
- `src/Services/Store/StealDeal.Services.Store.API/Controllers/SurpriseBagController.cs`

</details>

<details>
<summary>Queues, SQL, Redis và tích hợp · BE</summary>

- `src/Services/Cart/StealDeal.Services.Cart.Application/Configuration/CartSettings.cs`
- `src/Services/Cart/StealDeal.Services.Cart.Infrastructure/Configuration/RedisSettings.cs`
- `src/Services/Cart/StealDeal.Services.Cart.Infrastructure/Repositories/RedisCartRepository.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Application/EventHandlers/StoreVerifiedEventHandler.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Application/EventHandlers/TrustScoreEventHandler.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Application/Services/AuthService.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Application/Services/TrustScoreService.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/BackgroundServices/OutboxMessageProcessor.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/BackgroundServices/StoreVerifiedConsumer.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/BackgroundServices/TrustScoreConsumer.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Messaging/RabbitMqMessagePublisher.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Repositories/UserTrustScoreRepository.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Security/JwtTokenGenerator.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Security/PasswordHasher.cs`
- `src/Services/Identity/StealDeal.Services.Identity.Infrastructure/Storage/S3StorageService.cs`
- `src/Services/Notification/StealDeal.Services.Notification.Application/EventHandlers/SendEmailVerificationOtpEventHandler.cs`
- `src/Services/Notification/StealDeal.Services.Notification.Application/EventHandlers/SendPasswordResetOtpEventHandler.cs`
- `src/Services/Notification/StealDeal.Services.Notification.Infrastructure/BackgroundServices/EmailVerificationConsumer.cs`
- `src/Services/Notification/StealDeal.Services.Notification.Infrastructure/BackgroundServices/PasswordResetConsumer.cs`
- `src/Services/Notification/StealDeal.Services.Notification.Infrastructure/EmailProvider/BrevoEmailSender.cs`
- `src/Services/Order/StealDeal.Services.Order.Application/EventHandlers/OrderStatusEventHandler.cs`
- `src/Services/Order/StealDeal.Services.Order.Application/Services/OrderCheckoutService.cs`
- `src/Services/Order/StealDeal.Services.Order.Application/Services/OrderService.cs`
- `src/Services/Order/StealDeal.Services.Order.Infrastructure/BackgroundServices/OrderStatusConsumer.cs`
- `src/Services/Order/StealDeal.Services.Order.Infrastructure/BackgroundServices/OutboxMessageProcessor.cs`
- `src/Services/Order/StealDeal.Services.Order.Infrastructure/Messaging/RabbitMqMessagePublisher.cs`
- `src/Services/Order/StealDeal.Services.Order.Infrastructure/Repositories/OrderRepository.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Application/EventHandlers/InventoryReservedEventHandler.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Application/Events/PaymentOutboxMessageFactory.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Application/Services/PaymentCallbackService.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/BackgroundServices/InventoryReservedConsumer.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/BackgroundServices/OutboxMessageProcessor.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/BackgroundServices/PaymentExpirationProcessor.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/Gateways/VnPayGateway.cs`
- `src/Services/Payment/StealDeal.Services.Payment.Infrastructure/Messaging/RabbitMqMessagePublisher.cs`
- `src/Services/Store/StealDeal.Services.Store.Application/EventHandlers/CreateOrderEventHandler.cs`
- `src/Services/Store/StealDeal.Services.Store.Application/EventHandlers/InventoryReleaseRequestedEventHandler.cs`
- `src/Services/Store/StealDeal.Services.Store.Application/Services/StoreProfileService.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/BackgroundServices/CreatedOrderConsumer.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/BackgroundServices/InventoryReleaseRequestedConsumer.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/BackgroundServices/OutboxMessageProcessor.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Configuration/RedisSettings.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Messaging/RabbitMqMessagePublisher.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Repositories/RedisChatSessionStore.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Repositories/SurpriseBagRepository.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Services/GeminiClient.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Services/GeoapifyLocationService.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Services/OrderVerificationService.cs`
- `src/Services/Store/StealDeal.Services.Store.Infrastructure/Storage/S3StorageService.cs`

</details>

<details>
<summary>Tests backend · BE</summary>

- `tests/Order.Tests/Order.Tests.csproj`
- `tests/Order.Tests/OrderCheckoutServiceTests.cs`
- `tests/Order.Tests/OrderServiceTests.cs`
- `tests/Order.Tests/OrderStatusEventHandlerTests.cs`
- `tests/Payment.Tests/InventoryReservedEventHandlerTests.cs`
- `tests/Payment.Tests/Payment.Tests.csproj`
- `tests/Payment.Tests/PaymentCallbackServiceTests.cs`
- `tests/Payment.Tests/PaymentExpirationProcessorTests.cs`
- `tests/PurchaseFlow.Tests/ConcurrentPurchaseTests.cs`
- `tests/PurchaseFlow.Tests/ExpiredPaymentLateSuccessTests.cs`
- `tests/PurchaseFlow.Tests/FailedPurchaseTests.cs`
- `tests/PurchaseFlow.Tests/PaymentRaceTests.cs`
- `tests/PurchaseFlow.Tests/PurchaseFlow.Tests.csproj`
- `tests/PurchaseFlow.Tests/SuccessfulPurchaseTests.cs`
- `tests/Store.Tests/CreateOrderEventHandlerTests.cs`
- `tests/Store.Tests/InventoryConcurrencyTests.cs`
- `tests/Store.Tests/InventoryDeadlockTests.cs`
- `tests/Store.Tests/InventoryReleaseRequestedEventHandlerTests.cs`
- `tests/Store.Tests/Store.Tests.csproj`

</details>
