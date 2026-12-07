# Current State Report

[Trang chính](MIGRATION_PLAN.md) · [Kiến trúc đích](02-target.md)

## Phạm vi và sơ đồ

Chốt source ngày 06/12/2026. FE là repo `steal-deals-web` tại `f8e0a23`. BE là repo `stealdeal-backend` tại `a0c412b`. Trong tài liệu, **S** = `BE/src/Services`. Các đường dẫn rút gọn theo service có dạng `S/Store/StealDeal.Services.Store.Infrastructure/…`. Đã khảo sát cây file của cả hai repo, cấu hình triển khai, code ứng dụng, migrations và test, kể cả công cụ ở ngoài thư mục Services. Không truy cập AWS hoặc DB đang chạy. EC2 duy nhất, default VPC/subnet và account sở hữu S3 là thông tin bạn cung cấp. Cấu hình Compose khớp với mô hình đó. Instance, subnet ID, SG, edition thực chạy, drift cấu hình và số liệu traffic **Chưa xác định**.

```mermaid
flowchart LR
  B[Trình duyệt] --> N
  subgraph EC2["EC2 theo mô tả · stealdeal-network"]
    N[Nginx TLS] --> F[Next.js standalone]
    F -->|SSR qua HTTP nội bộ| N
    N --> I[Identity]
    N --> S[Store]
    N --> C[Cart]
    N --> O[Order]
    N --> P[Payment]
    N --> E[Notification]
    O --> C & S & I
    C --> S
    S -->|kiểm tra review| O
    I & S & O & P & E --> DB[(SQL Server / 5 DB)]
    I & S & O & P --> Q[RabbitMQ topic]
    Q --> I & S & O & P & E
    C & S --> R[(Redis)]
  end
  I & S --> A[S3 account cũ]
  E --> BRE[Brevo]
  S --> GEO[Geoapify / Gemini]
  B --> MAP[Map tiles]
  B --> VN[VNPAY]
  VN -->|IPN| N
```

## Inventory triển khai

| Thành phần | Công nghệ và cổng | Vai trò | Phụ thuộc, lưu trữ, readiness | Căn cứ |
|---|---|---|---|---|
| Web | Next.js 16.2.7 theo lock, React 19.2.4, TypeScript 5, Tailwind 4, Node 20 Alpine, 3000 | 40 trang App Router, nhóm store, seller, admin, admin-auth | build hai stage, copy public, standalone, static. Gọi Nginx khi render server | FE/package.json, package-lock.json, Dockerfile, app/, next.config.ts |
| Edge | Nginx Alpine 80/443 | redirect TLS, proxy theo prefix, HTTP nội bộ riêng cho SSR | bind nginx.conf và hai thư mục Certbot read-only, body 25M, depends_on frontend. Network external chung | FE/docker-compose.yml, nginx.conf |
| Identity | ASP.NET Core 10, 5158 | user/admin, roles, OTP, refresh, trust score | SQL started, Rabbit healthy, S3 | S/docker-compose.yml, Identity API/Program.cs và Controllers |
| Store | ASP.NET Core 10, 5169 | cửa hàng, bag, tồn, review, chat, vị trí | SQL started, Rabbit và Redis healthy. Còn gọi Order, S3, Gemini, Geoapify | Store API/Program.cs, Infrastructure/Services |
| Cart | ASP.NET Core 10, 5185 | cart theo user/store, khóa checkout | Redis healthy, Store started. Health route riêng | Cart API/Controllers, Infrastructure/Repositories/RedisCartRepository.cs |
| Order | ASP.NET Core 10, 5165 | checkout, saga đơn, no-show, dispute | SQL started, Rabbit healthy, Cart/Store/Identity started | Order API/Program.cs, Application/Services/OrderCheckoutService.cs |
| Payment | ASP.NET Core 10, 5155 | giao dịch, VNPAY return/IPN, refund, expiration | SQL started, Rabbit healthy | Payment API/Controllers và Infrastructure/Gateways |
| Notification | ASP.NET Core 10, 5053 | inbox và gửi OTP | SQL started, Rabbit healthy, Brevo HTTPS | Notification API/Program.cs, Infrastructure/EmailProvider/BrevoEmailSender.cs |
| Database | MSSQL 2022 Developer, 1433 | 5 DB trên một engine | volume khai báo `sqlserver-data:/var/opt/mssql`, thiếu healthcheck SQL trong Compose | S/docker-compose.yml |
| Migrator | .NET console, profile `database` | gọi EF MigrateAsync cho 5 DbContext | SQL started, chạy theo đợt. Có script restore .bak | S/database/DatabaseMigrator/Program.cs, database/scripts |
| Broker / Redis | RabbitMQ 3 management 5672/15672, Redis 7 Alpine 6379 | topic/queues và cart/chat | check port connectivity và PING mỗi 10s, timeout 5s, 10 lần. Compose không khai báo named volume cho hai service này. Cần kiểm tra mounts thật trước recreate | S/docker-compose.yml |

Sáu service có Dockerfile riêng dùng SDK/runtime 10.0, phân lớp API, Application, Domain, Infrastructure và solution riêng. Host publish các cổng BE như trong bảng. SG nào cho phép truy cập từ Internet **Chưa xác định**. `service_started` chỉ đảm bảo đã khởi chạy process. Hai compose dùng external network `stealdeal-network`, phải tạo trước. Web/6 API không có Docker healthcheck khai báo trong hai file chính. Restart policy cho các daemon là `unless-stopped`.

**Cấu hình.** S/docker-compose.yml đưa vào `ASPNETCORE_ENVIRONMENT` (mặc định Development), `ASPNETCORE_URLS`, `ConnectionStrings__*Db`, `RabbitMq__*`, `Redis__ConnectionString`, `Jwt__Secret`, URL service nội bộ và tên image override. S/.env.example có MSSQL, JWT, VNPAY, AWS, Brevo, Geoapify. Compose của Store còn yêu cầu `GEMINI_API_KEY`. Có file .env local của FE, S và S/database/scripts. Khảo sát tên biến, không sao chép giá trị. Script S/deployment/sync-backend-secrets.sh lấy SSM theo path có giải mã. CI/CD hai repo tham chiếu GitHub secrets access key, publish ECR, deploy Compose bằng SSM Run Command. Giá trị live và việc đã chạy sync **Chưa xác định**.

Các project Infrastructure tham chiếu RabbitMQ.Client 7.2.1, StackExchange.Redis 2.7.27, AWSSDK.S3 4.0.102.5/4.0.103 tùy service và BCrypt.Net-Next 4.2.0 ở Identity. Các project API dùng ASP.NET JWT Bearer 10.0.8 và Swashbuckle 10.1.7. Chỉ service sử dụng thư viện tương ứng mới cần mang dependency đó vào Lambda artifact. Căn cứ là các file `*.API.csproj` và `*.Infrastructure.csproj` trong S.

## Frontend, auth, tiến trình sống lâu và tích hợp

| Phần | Hành vi cần bảo toàn | File làm căn cứ |
|---|---|---|
| SSR | Trang product đọc searchParams rồi gọi Store. Trang stores/[id] lấy dữ liệu, tạo metadata động và dùng next/image. Orders/[id] nhận params rồi kiểm tra đăng nhập phía client. Admin/seller và nhiều màn dùng client components. Build hiện tạo server Node | FE/app/(store)/product/page.tsx, stores/[id]/page.tsx, orders/[id]/page.tsx, FE/next.config.ts |
| HTTP | Trình duyệt mặc định cùng origin, gửi credentials, refresh một lần khi bearer bị 401. NEXT_PUBLIC_API_URL và override STORE/CART/ORDER/PAYMENT được đóng vào client build. SERVER_API_BASE_URL phục vụ SSR lúc chạy, Docker mặc định http://nginx | FE/lib/api/client.ts, store.ts, cart.ts, order.ts, payment.ts, FE/Dockerfile |
| Auth | BCrypt, JWT HS256, validation issuer/audience, role/claim. Cấu hình access 15 phút, refresh 7 ngày. SQL giữ refresh token, OTP, reset. Hai cookie refresh_token và admin_refresh_token HttpOnly, SameSite=Lax, Secure dựa vào Request.IsHttps. Cookie admin giới hạn path /api/identity/admin-auth | Identity Infrastructure/Security, Identity API/appsettings.json, Controllers/{Auth,AdminAuth,Account}Controller.cs |
| Chat và bản đồ | Chat POST/GET/DELETE trả JSON. Gemini timeout HTTP 30s. Geoapify timeout mặc định 10s. Location/Chat rate limit trong bộ nhớ process theo user/IP 30/60 mỗi phút. FE có nhánh Geoapify trực tiếp với NEXT_PUBLIC_GEOAPIFY_API_KEY, MapLibre/OSM tiles, worker CDN fallback | Store API/Program.cs, Controllers/ChatController.cs, Store Infrastructure/Services, FE/lib/api/location.ts, components/location/LocationMapView.tsx |
| Thanh toán | Browser đi qua VNPAY, return về /payment/vnpay-return. IPN GET tới /api/payment/vnpay/ipn kiểm tra chữ ký, đối chiếu trạng thái giao dịch. FE poll 1.500 ms khi chờ. Config repo là sandbox | Payment Infrastructure/Gateways/VnPayGateway.cs, Application/Services/PaymentCallbackService.cs, API/appsettings.json, FE/components/payment/PaymentProcessingMain.tsx |
| File | Hai S3StorageService dùng BasicAWSCredentials, kiểm tra MIME/đuôi và tối đa 5 MiB/file rồi ghi stream lên S3, trả URL có hostname/region. PublicBucketName và allowlist FE trỏ stealdeals-public-assets tại ap-southeast-1. Dữ liệu account và bucket thực tế cần kiểm kê | Identity và Store Infrastructure/Storage/S3StorageService.cs, FE/lib/image-assets.ts, next.config.ts |
| Background/disk | 4 outbox processor ở Identity/Order/Payment/Store, 8 consumer liên tục, thêm PaymentExpirationProcessor. Config outbox 20 bản ghi/lô, poll 10s, max retry 5. Expiration batch 20, poll 30s, VNPAY expire 10 phút theo appsettings. Chưa thấy hub SignalR, endpoint WebSocket/SSE, cron ứng dụng hoặc ghi file nghiệp vụ vào local disk trong code được rà. Nginx có upgrade header. SQL, cert, backup, Docker logs và bộ observability có dữ liệu đĩa riêng | 6 API/Program.cs, */Infrastructure/BackgroundServices, S/database, FE/nginx.conf, S/observability |

## MSSQL

Đếm tên bảng phân biệt trong **từng** ApplicationDbContextModelSnapshot ở S/{service}/StealDeal.Services.{service}.Infrastructure/Migrations. Tổng **32** bảng ứng dụng. Bảng cùng tên ở DB khác nhau tính riêng. EF migration history và bảng hệ thống nằm ngoài số đếm.

| Database | Số bảng | Tên theo snapshot |
|---|---:|---|
| StealDealIdentityDb | 13 | AdminRoles, UserRoles, Admins, EmailVerifications, OutboxMessages, PasswordResets, ProcessedMessages, RefreshTokens, Roles, TrustScoreEvents, Users, UserAddresses, UserTrustScores |
| StealDealStoreDb | 8 | Categories, CategorySuggestions, OutboxMessages, ProcessedMessages, StoreProfiles, StoreReviews, SurpriseBags, SurpriseBagCategory |
| StealDealOrderDb | 5 | OrderItems, OrderProfiles, OutboxMessages, PickupDisputes, ProcessedMessages |
| StealDealPaymentDb | 4 | OutboxMessages, ProcessedMessages, Refunds, Transactions |
| StealDealNotificationDb | 2 | NotificationProfiles, ProcessedMessages |

EF Core 10.0.8 + Microsoft.EntityFrameworkCore.SqlServer, migrations C# theo service. Migrator tập trung, có scripts setup/migrate/restore. Trong source chưa tìm thấy DDL tạo stored procedure, trigger, view hay UDF nghiệp vụ. Đối tượng thêm thủ công trong DB thật **Chưa xác định**. Backup local lần lượt Identity 6.803.456, Store 5.885.952, Order 5.296.128, Payment 5.558.272, Notification 4.771.840 byte, tổng khoảng **27,0 MiB file .bak**. Dung lượng bảng/index, tuổi và độ đầy đủ của bản sao so với EC2 **Chưa xác định**. Trước khi chọn batch size, đọc sys.objects/sys.sql_modules, sys.database_files, sys.dm_db_partition_stats, FK/index/filter/collation trong bản restore, rồi so với instance nếu cần tính tương đương.

| Điểm phụ thuộc | Bằng chứng trong code | Invariant cần kiểm tra |
|---|---|---|
| Hạn mức đơn pending | Order Infrastructure/Repositories/OrderRepository.cs dùng COUNT với UPDLOCK,HOLDLOCK trong transaction, cả khi chưa có dòng | Hai checkout cùng user không cùng chiếm slot cuối |
| Trust score | Identity Infrastructure/Repositories/UserTrustScoreRepository.cs chứa SET NOCOUNT, IF NOT EXISTS, UPDATE OUTPUT deleted/inserted. TrustScoreConsumer phân loại lỗi SQL 2601/2627/1205/-2 | Score clamp, before/after, counter, ledger và processed marker đồng nhất khi replay |
| Tồn và thanh toán | Store Infrastructure/Repositories/SurpriseBagRepository.cs conditional ExecuteUpdate, Include Store/Categories. Store Application/EventHandlers/CreateOrderEventHandler.cs phân bổ nhiều bag. Payment DbContext và migration AddPaymentTransactionRowVersion sử dụng rowversion | Reserve/release toàn bộ đơn, tránh bán quá số lượng. IPN và timeout tranh ghi chỉ một kết quả |
| Truy vấn và migration | OrderRepository Include Items/Disputes, GroupBy/Sum/Distinct. Store lọc nhiều tiêu chí/tìm nearby. Migrations SplitAdminAccounts, UserRoleToRoleManyToMany, SwapUserAddressProvinceCommune có migrationBuilder.Sql | Tương đương kết quả lọc, tổng tiền, phân trang, role liên kết, timestamp và ràng buộc unique |

## RabbitMQ và Redis

Một topic exchange nghiệp vụ durable `stealdeal.events`; tám queue chính, hai queue phụ cho trust score và default exchange tên rỗng để redeliver. Danh sách producer, binding, consumer **và đích tương ứng theo từng dòng** ở [bảng topology](02-target.md#topology). Message JSON với message ID, event type, routing key, aggregate và items tùy DTO. Publisher lưu persistent, bật confirms và mandatory/return. Handler dùng manual ack sau xử lý. Phần lớn NACK requeue:false khi lỗi, không thấy cấu hình DLX tương ứng cho các queue chính khác trong source. Broker policies ngoài code **Chưa xác định**. TrustScore dùng prefetch 1, retry TTL 30s, giới hạn 5 lần, republish có confirm trước ACK; các consumer khác chủ yếu prefetch 10. Ordering toàn cục, RPC/reply-to và kích thước thực tế P50/P99/max **Chưa xác định**. Luồng nhìn thấy là pub/sub topic với work queue cho từng subscriber, checkout gọi đồng bộ qua HTTP. No-show có thể đến trước payment.completed, handler có nhánh retry. Nhiều service giữ ProcessedMessages và outbox. Brevo gửi trước khi commit processed marker nên có khoảng trống gây email trùng. Căn cứ ở */Infrastructure/{Messaging,BackgroundServices}, */Application/{EventHandlers,DTOs/Events}, appsettings.json và Identity Application/Services/TrustScoreService.cs.

| Dữ liệu Redis | Cách dùng thực | Tính bắt buộc |
|---|---|---|
| Cart | RedisCartRepository lưu hash theo user/store, quantity và snapshot từng item, set các store của user; Lua tăng/giảm/xóa có kiểm tra quantity/version, refresh TTL 24h | Client cần đọc lại giỏ giữa các request/instance |
| Checkout lock | String theo user/store, acquire có expiry mặc định 5s và token. Lua compare-and-delete lúc release | Lease hỗ trợ cạnh tranh; retry checkout còn cần idempotency nghiệp vụ ở Order |
| Chat | RedisChatSessionStore dùng list `chat:session:…`, append/trim các lượt gần nhất, TTL trượt 30 phút. MaxRecentTurns mặc định trong RedisSettings là 10, đối chiếu giá trị hiệu lực khi import | Có thể hết hạn, cần chia sẻ lịch sử giữa các instance |
| Khác | Chưa tìm thấy Redis pub/sub, queue, JWT session hoặc Redis rate limiter trong source. Rate limit ở Store API/Program.cs | Không di trú thêm các chức năng này |

## Logging và test

S/docker-compose.yml đặt json-file tối đa 10 MB × 3 cho mỗi API. Middleware GlobalExceptionHandlerMiddleware, ILogger và Swagger ở Development nằm trong từng API. S/observability/compose.yml định nghĩa Loki, Prometheus, Grafana, node-exporter và volumes, app-agent dùng Alloy. Các compose này tách riêng. Việc chạy thật, dashboard/alert active, retention thực **Chưa xác định**. FE có Vitest, jsdom, Testing Library và 30 file test từ Git, gồm auth refresh, cart/API, location, listings, chat. FE/.github/workflows/ci.yml gọi lint/build, không thấy bước test:run ở job đó. BE có bốn project ở BE/tests/{Order.Tests,Payment.Tests,Store.Tests,PurchaseFlow.Tests}. Có test dùng kết nối SQL thật cho concurrency/deadlock và luồng purchase. CI gọi dotnet test theo solution của service. Khi lập baseline cần chạy đích danh bốn project và ghi số test thực thi. Tài liệu này chưa chạy suite hoặc đo latency.

<a id="endpoints"></a>
## Danh mục endpoint nguồn

Từ 21 file Controllers, 129 tổ hợp HTTP method/path sau khi mở rộng hai prefix VNPAY. Nối prefix và suffix, ∅ là chính prefix. Giữ nguyên constraints ASP.NET. Bảng mô tả route ứng dụng; Swagger và endpoint do framework cung cấp phụ thuộc môi trường. Nginx hiện chỉ khai báo prefix /api/payment cho Payment, nên alias /api/vnpay ở controller chưa đủ để suy ra public ingress cho alias.

| Controller | Prefix | Method và suffix |
|---|---|---|
| CartController | `/api/cart` | GET `∅`, `stores/{storeId:guid}`<br>POST `items`, `stores/{storeId:guid}/checkout-lock`<br>PATCH `items/{bagId:guid}`, `stores/{storeId:guid}/items/{bagId:guid}`<br>DELETE `items/{bagId:guid}`, `stores/{storeId:guid}/items/{bagId:guid}`, `stores/{storeId:guid}`, `∅`, `stores/{storeId:guid}/checkout-lock` |
| HealthController | `/api/cart/health` | GET `∅` |
| AccountController | `/api/identity/account` | GET `profile`, `purchase-eligibility`, `addresses`, `addresses/{id:guid}`<br>PUT `profile`, `password`, `addresses/{id:guid}`<br>POST `avatar`, `addresses`<br>DELETE `addresses/{id:guid}` |
| AdminAuthController | `/api/identity/admin-auth` | POST `login`, `refresh`, `logout`<br>GET `me` |
| AdminController | `/api/identity/admin` | POST `∅`<br>GET `∅`, `{id}`<br>PUT `{id}`<br>DELETE `{id}` |
| AuthController | `/api/identity/auth` | POST `register`, `login`, `refresh`, `verify-email`, `resend-otp`, `logout`, `forgot-password`, `reset-password`<br>GET `me` |
| RoleController | `/api/identity/role` | GET `∅`, `{id}`, `name/{name}`<br>POST `∅`<br>PUT `{id}`<br>DELETE `{id}` |
| UserController | `/api/identity/user` | POST `∅`<br>GET `∅`, `{id}`<br>PUT `{id}`<br>DELETE `{id}` |
| NotificationController | `/api/notification/notifications` | GET `∅`, `unread-count`<br>PATCH `{id:guid}/read`, `read-all`<br>POST `∅`<br>DELETE `{id:guid}` |
| OrderController | `/api/order/orders` | POST `∅`, `checkout-from-cart`, `{id:guid}/no-show`<br>GET `{id:guid}`, `my-orders`, `store/{storeId:guid}`, `admin/statistics`, `admin`, `{id:guid}/review-eligibility`<br>PATCH `{id:guid}/status` |
| PickupDisputeController | `/api/order/pickup-disputes` | POST `∅`<br>GET `{id:guid}`, `∅`<br>PATCH `{id:guid}/status` |
| RefundController | `/api/payment/refunds` | POST `∅`<br>GET `{id:guid}`, `transaction/{transactionId:guid}`, `∅`<br>PATCH `{id:guid}/status` |
| TransactionController | `/api/payment/transactions` | POST `∅`<br>GET `{id:guid}`, `order/{orderId:guid}`, `my-transactions`<br>PATCH `{id:guid}/status` |
| VnPayController | `/api/payment/vnpay` hoặc `/api/vnpay` | GET `ipn`, `return` |
| CategoryController | `/api/store/categories` | GET `∅`, `{slug}`<br>POST `∅`<br>PUT `{id:guid}`<br>DELETE `{id:guid}` |
| CategorySuggestionController | `/api/store/category-suggestions` | POST `∅`, `{id:guid}/review`<br>GET `me`, `∅`, `pending` |
| ChatController | `/api/store/chat` | POST `∅`<br>GET `∅`<br>DELETE `{sessionId?}` |
| LocationController | `/api/store/locations` | GET `autocomplete`, `place-detail` |
| StoreProfileController | `/api/store/stores` | GET `∅`, `nearby`, `{id:guid}`, `me`, `pending`<br>POST `∅`, `me/avatar`<br>PUT `{id:guid}`<br>PATCH `{id:guid}/verify`, `{id:guid}/toggle-active`<br>DELETE `{id:guid}/reject` |
| StoreReviewController | `/api/store/reviews` | GET `store/{storeId:guid}`, `bag/{bagId:guid}`, `store/me`, `reported`<br>POST `∅`<br>PATCH `{id:guid}/reply`, `{id:guid}/report`<br>DELETE `{id:guid}/reply`, `{id:guid}/report`, `{id:guid}` |
| SurpriseBagController | `/api/store/bags` | GET `∅`, `nearby`, `{id:guid}`, `store/{storeId:guid}`<br>POST `∅`<br>PUT `{id:guid}`<br>DELETE `{id:guid}`<br>PATCH `{id:guid}/status` |

Giả định vận hành, độ tin cậy của backup và các câu hỏi đã chốt nằm ở [trang chính](MIGRATION_PLAN.md#gia-dinh).
