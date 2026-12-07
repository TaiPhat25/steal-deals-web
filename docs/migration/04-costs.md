# Dự toán chi phí và cảnh báo

[Trang chính](MIGRATION_PLAN.md) · [Các phase triển khai](05-phases.md)

**USD/tháng, us-east-1, tra cứu 06/12/2026.** Đây là mô hình một môi trường đích với tám queue đang nhận event, một hosted zone và CloudFront pay-as-you-go. 10 USD là mốc học tập do bạn chọn. Hóa đơn, usage Free Tier còn lại, thuế, domain renewal và số liệu workload hiện tại **Chưa xác định**. Tính unit price trước credits, dành riêng một giả định cho allowance CloudFront. Các dịch vụ bên thứ ba có hóa đơn riêng.

## Ba kịch bản có thể chạy lại phép tính

| Đầu vào | Idle | Tải thấp | Tải trung bình |
|---|---:|---:|---:|
| Ngày tải / tháng | 30 | 30 | 30 |
| HTTP API requests/ngày, gồm SSR fetch, poll payment và service-to-service | 0 | 300 | 3.000 |
| Lượt SSR/ngày, đã tính trong Lambda bên dưới | 0 | 50 | 500 |
| Tổng Lambda invocations/tháng cho ứng dụng, gồm API, SSR, queue handlers, relay và workflow tasks | 0 | 24.000 | 180.000 |
| Lượt CloudFront viewer/ngày, gồm asset hits | 0 | 2.000 | 20.000 |
| Egress CloudFront/tháng | 0 GB | 2 GB | 20 GB |
| DSQL DPU/tháng, **giả định đo độc lập với số request**, gồm cả sweep | 10.000 | 80.000 | 420.000 |
| DSQL lưu trữ, gồm index | 0,25 GiB | 0,50 GiB | 2 GiB |
| DynamoDB storage; RRU/WRU mỗi tháng sau làm tròn kích thước và transaction | 0,05 GB; 0/0 | 0,10 GB; 10k/5k | 0,50 GB; 300k/120k |
| S3 GB-tháng, gồm media, versions và release assets | 2 | 3 | 8 |
| Custom events nhỏ ≤64 KiB; SQS calls nghiệp vụ ngoài polling | 0; 0 | 5k; 20k | 50k; 200k |
| Pending payments có workflow; transitions trung bình/execution | 0 | 100 × 4 | 1.000 × 4 |
| Logs ingest GB/tháng | 0,01 | 0,10 | 1,00 |

Giả định 1 GiB ECR cho SSR image và versions được giữ; BE dùng ZIP trong CDK asset bucket. Lambda ứng dụng tính trung bình 0,75 GB × 0,30s/lượt (trọng số API/SSR/worker, gồm billed init); reconciler thêm 8.640 lượt/tháng ở 0,50 GB × 0,20s trong cả ba kịch bản. Với hệ thống cold nhiều, phải thay cả memory và billed duration bằng số đo REPORT. Các bước Wait không phát sinh Lambda GB-second trong lúc chờ. Phí workflow tính cả execution kết thúc sớm qua số transition trung bình. Lưu lượng chatbot, mail, tỷ lệ cache hit và retained versions là biến đầu vào cần cập nhật.

## Chi phí hiện tại và đích

Baseline minh họa theo sizing **đề xuất** trong FE/aws-capstone-deployment-plan.md: t3.medium Linux On-Demand 730h × 0,0416 = 30,37; 40 GiB gp3 × 0,08 = 3,20. EC2 + EBS **33,57** ở cả ba mức nếu chạy 24/7. Một public IPv4 × 730h × 0,005 = **3,65** nữa. Chưa bao gồm T3 surplus credits, snapshots, transfer, S3 cũ, observability host nếu có và domain. Dùng Cash/Cost Explorer thực tế để thay baseline trước khi công bố tỷ lệ tiết kiệm. [Giá EC2 mẫu us-east-1](https://docs.aws.amazon.com/prescriptive-guidance/latest/optimize-costs-microsoft-workloads/right-size-selection.html) · [EBS](https://aws.amazon.com/ebs/pricing/) · [Public IPv4](https://aws.amazon.com/vpc/pricing/)

| Khoản mục, công thức | Idle | Thấp | Trung bình |
|---|---:|---:|---:|
| **Cũ · EC2 + EBS** | **33,57** | **33,57** | **33,57** |
| Cũ nếu có 1 IPv4 public cả tháng | 37,22 | 37,22 | 37,22 |
| Đích · Lambda x86 0,20/triệu + 0,0000166667/GB-s, cả sweep | 0,02 | 0,11 | 0,73 |
| HTTP API khoảng 1/triệu billing units, request nhỏ | 0,00 | 0,01 | 0,09 |
| DSQL = DPU × 8/triệu + 0,33/GiB-tháng | 0,16 | 0,81 | 4,02 |
| DynamoDB Standard on-demand = 0,125/triệu RRU + 0,625/triệu WRU + 0,25/GB-tháng | 0,01 | 0,03 | 0,24 |
| SQS Standard = 0,40/triệu, khoảng 2,10 triệu lượt poll trống dự trù + calls nghiệp vụ | 0,84 | 0,85 | 0,92 |
| EventBridge custom bus Classic khoảng 1/triệu custom events ≤64 KiB, Scheduler trong allowance | 0,00 | 0,01 | 0,05 |
| Step Functions Standard = 0,025/1.000 transitions | 0,00 | 0,01 | 0,10 |
| S3 Standard 0,023/GB-tháng + ECR 0,10/GB-tháng, dự trù GET/PUT 0 / 0,02 / 0,12 | 0,15 | 0,19 | 0,40 |
| CloudWatch 4 standard alarms × 0,10, log ingest 0,50/GB + lưu/tìm kiếm nhỏ | 0,41 | 0,46 | 0,92 |
| Route 53 shared public hosted zone, Alias tới CloudFront, ACM public cert dùng tích hợp | 0,50 | 0,50 | 0,50 |
| Dự phòng backup/restore storage, optional PITR theo env; thay bằng dung lượng recovery point thực | 0,10 | 0,15 | 0,40 |
| CloudFront trong allowance, cộng ngân khoản transfer ngoài CDN và lẻ tẻ (KMS/traces/requests) | 0,00 | 0,02 | 0,15 |
| **Tổng đích, cộng các dòng đã làm tròn** | **2,19** | **3,15** | **8,52** |
| **Chênh lệch với EC2 + EBS 33,57** | **−31,38 (93%)** | **−30,42 (91%)** | **−25,05 (75%)** |
| **Nếu giữ cả EC2 + EBS 24/7 và bật đích** (chưa cộng IPv4) | **35,76** | **36,72** | **42,09** |

**Cách đọc số idle.** SQS mapping tiêu chuẩn vẫn long-poll khi không có message. Ước lượng nhạy cảm: 8 mappings × 2 pollers × 730h × 3.600/20s ≈2,10 triệu calls; 5 pollers sẽ vào khoảng 5,26 triệu và tăng khoảng 1,26 USD trước Free Tier. Đây là mô hình, AWS có thể tối ưu hoặc thay đổi số poller. Đo NumberOfEmptyReceives và usage thực, không bật provisioned pollers; maximum concurrency của mapping có thể làm mất tối ưu poll lúc vắng. Khi dev ngủ, có thể disable mappings/scheduler sau khi drain, hoặc destroy dev, để giảm thêm. [SQS scaling](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html) · [SQS pricing](https://aws.amazon.com/sqs/pricing/)

**Chi phí chạy song song.** Với 20 giờ EC2/tháng, 40 GiB gp3 vẫn giữ và một IPv4 chỉ bị tính trong 20h, bản Compose minh họa còn **4,13 USD/tháng** (0,83 + 3,20 + 0,10). Nếu giữ Elastic IP khi stop, tính thêm theo số giờ giữ. Lab có quyền giữ nguyên Compose và backup trong suốt giai đoạn thử, chỉ bật EC2 khi cần đối chiếu. Local restore giảm giờ AWS. Hai môi trường đích cùng chạy sẽ nhân đôi phần riêng như DSQL storage, polls, logs, versions. Không nhân đôi zone và budget dùng chung.

**Ngưỡng nhạy cảm.** Kịch bản giữa còn 1,48 USD trước mốc 10; thêm 185.000 DPU/tháng ở cùng usage khác là chạm mốc. Nếu DPU gấp đôi 420k → 840k, tổng khoảng 11,88 USD trước ưu đãi DSQL. Nếu CloudFront Free Tier đã dùng hết, định giá theo **edge geography của người xem** (đặc biệt Đông Nam Á), số HTTPS request và GB. Ví dụ dùng giá minh họa 0,12/GB + 0,012/10.000 HTTPS request, 20 GB + 600k request thêm 3,12 USD. Kiểm lại giá location thực. Cross-account copy từ ap-southeast-1 sang us-east-1 có phí request, source data-transfer-out liên vùng và có thể retrieval/KMS, tính một lần theo byte inventory ở account nguồn. DMS/temporary restore, domain/thuế và phí bên thứ ba báo riêng. [CloudFront pricing](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/) · [S3 pricing](https://aws.amazon.com/s3/pricing/) · [AWS Backup](https://aws.amazon.com/backup/pricing/)

## Free Tier và các bẫy

| Dịch vụ | Cách ghi nhận |
|---|---|
| CloudFront | Bảng giả định còn allowance pay-as-you-go 1 TB egress + 10 triệu HTTP/HTTPS request/tháng toàn account. Không đồng thời trừ thêm free flat-rate plan. [CloudFront FAQ](https://aws.amazon.com/cloudfront/faqs/) |
| DSQL | Hằng tháng 100.000 DPU và 1 GiB storage đầu tiên miễn phí. Nếu còn đủ allowance, riêng dòng DSQL lần lượt khoảng 0 / 0 / 2,89 USD. [DSQL pricing](https://aws.amazon.com/rds/aurora/dsql/pricing/) |
| Lambda, SQS, Step Functions | Nếu account còn quota tháng, Lambda 1 triệu requests + 400.000 GB-s; SQS 1 triệu requests; Standard 4.000 transitions. Bảng giữ giá gross của ba dịch vụ để tránh trừ lặp với workload khác. [Lambda](https://aws.amazon.com/lambda/pricing/) · [SQS](https://aws.amazon.com/sqs/pricing/) · [Step Functions](https://aws.amazon.com/step-functions/pricing/) |
| EventBridge | Custom event do app phát có phí, nhân chunk nếu payload lớn. Scheduler có allowance 14 triệu invocation/tháng, reconciler nhỏ. Cước theo loại bus, không lấy giá của enhanced bus để tính Classic. [EventBridge](https://aws.amazon.com/eventbridge/pricing/) |
| DynamoDB, API Gateway, S3, CloudWatch | Không lấy allowance **provisioned** read/write units để trừ vào on-demand. Storage DynamoDB có allowance cho Standard theo điều kiện. Quota log/metrics và credits phụ thuộc account/usage. Chính sách signup từ 15/07/2025 khác ưu đãi 12 tháng trước đó; kiểm tra Billing → Free Tier. Không đưa promo credit vào lợi ích kiến trúc. [DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/) · [HTTP API](https://aws.amazon.com/api-gateway/pricing/) · [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/) |

| Bẫy | Tác động và cách giới hạn |
|---|---|
| NAT, endpoints, ALB | NAT khoảng 0,045/giờ ≈32,85/tháng/AZ + data processed và IPv4. ALB khoảng 0,0225/giờ ≈16,43 + LCU/IP. Interface endpoints thường gần 0,01/giờ/AZ/service. Dùng public AWS endpoints có TLS/IAM từ Lambda ngoài VPC. [VPC](https://aws.amazon.com/vpc/pricing/) · [ELB](https://aws.amazon.com/elasticloadbalancing/pricing/) |
| Aurora v2, RDS Proxy, Redis Serverless | Version/min ACU sai, proxy duy trì connection, keepalive và polling đánh thức DB. ElastiCache Serverless có minimum storage cho Valkey/Redis OSS. GĐ2 có tính điểm hòa vốn compute cho fallback |
| Provisioned Concurrency, Fargate service, REST API | Số Lambda warm dự trữ tính theo giờ, Fargate task running tính CPU/RAM. REST API classic khoảng 3,50/triệu ở bậc đầu so HTTP API khoảng 1. Dùng on-demand và HTTP API theo nhu cầu đã khảo sát |
| Secrets, KMS, logs và tracing | 5 secrets ở Secrets Manager đã khoảng 2 USD/tháng + calls. Customer-managed KMS key thường có phí theo key. Dùng SSM Standard throughput, key AWS-managed phù hợp và cache. Tránh log request body, high-cardinality custom metric, dashboard hoặc trace 100% khi không cần |
| Transfer, build và backup | Không gửi ảnh qua Lambda, tránh origin đổi region nhiều lần. Bỏ version cũ có expiry, CDK/ECR GC có kiểm soát, kiểm tra orphaned snapshots và charged IPv4 sau destroy. Dùng callback/poll có backoff, tránh SSR fetch N+1 và bot làm phát sinh DPU |

## Budgets và phản ứng

- [ ] Một AWS Cost Budget **10 USD/tháng** cho toàn account để thấy cả hai kiến trúc, email owner ở 50%, 80%, 100% actual và 100% forecast. Nếu EC2 bật nhiều ngày thì cảnh báo là kết quả dự kiến. Dùng Cost Explorer lọc Project/Environment/usage type để phân biệt. Có thể thêm budget theo tag riêng cho steady-state nếu billing đã kích hoạt tag.
- [ ] Cost Anomaly Detection theo AWS service, email daily với ngưỡng absolute impact 1 USD. Nếu cần phát hiện từng anomaly ngay sau khi AWS ghi nhận, subscription individual → SNS/email được xác nhận. Xác nhận nhận email SNS và test đường cảnh báo bằng notification dev. Budgets và anomaly data có độ trễ, không phải hard spending cap. [Budgets pricing](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/) · [Anomaly subscriptions](https://docs.aws.amazon.com/cost-management/latest/userguide/getting-started-ad.html)
- [ ] Hạn mức vận hành bằng API throttle, quota theo user/chat, worker concurrency, cỡ page/payload, retention và giới hạn retries. Ở 80% xem DPU, request fan-out, queue polls, log GB và EC2 running hours; ở 100% ngừng load test, cho workflow/payment đang chạy kết thúc rồi tạm dừng dev hoặc teardown. Hạ tầng Compose chỉ dừng/xóa theo quyết định riêng sau nghiệm thu.
