# Góc ôn tập

Web ôn tập chạy local dành cho **Công nghệ phần mềm (CNPM)** và **Phân tích & thiết kế hệ thống (System Design)**. Ứng dụng dùng bộ câu hỏi có sẵn trong repository, lưu lịch sử làm bài và tiến độ học ngay trên máy.

**Chỉ cần Python 3.10 trở lên. Không cần cài thêm thư viện, Node.js, npm, tài khoản hoặc kết nối Internet khi học.**

## Dữ liệu ôn tập

| Môn học | Trắc nghiệm | Tự luận |
| --- | ---: | ---: |
| Công nghệ phần mềm | 1.312 | 23 |
| System Design | 503 | 70 |
| **Tổng cộng** | **1.815** | **93** |

## Clone/pull về và chạy

Yêu cầu duy nhất: **Python 3.10 trở lên** ([tải Python](https://www.python.org/downloads/)). Khi cài trên Windows, chọn **Add Python to PATH** nếu dùng lệnh `python`.

**Windows:** nhấp đúp [START.bat](START.bat). Cửa sổ trình duyệt tự mở; giữ cửa sổ terminal chạy trong lúc học.

Nếu muốn chạy trong terminal trên Windows, mở terminal ở thư mục gốc của repository:

```powershell
py -3 on-tap/server.py --open-browser
```

**macOS / Linux:** mở terminal ở thư mục repository rồi chạy:

```sh
sh start.sh
```

Hoặc chạy trực tiếp từ thư mục repository:

```sh
python on-tap/server.py --open-browser
```

Trên macOS / Linux dùng `python3` thay cho `python`. Truy cập **[http://127.0.0.1:8765](http://127.0.0.1:8765)** nếu trình duyệt chưa tự mở. Dừng server bằng **Ctrl+C**.

Không cần tạo môi trường ảo hoặc cài package: ứng dụng chỉ dùng thư viện chuẩn Python. Khi người khác clone/pull repository có đủ thư mục dữ liệu, họ chạy ngay theo các bước trên. Sau khi `git pull`, dừng và chạy lại server để nạp dữ liệu mới; nhấn **Ctrl + F5** nếu trình duyệt vẫn hiển thị giao diện cũ.

## Tính năng

- 2 môn: Công nghệ phần mềm (1.312 câu) và Phân tích & thiết kế hệ thống (503 câu), tổng cộng 1.815 câu trắc nghiệm và 93 câu tự luận.
- Luyện theo chương/bộ đề, xáo trộn câu hỏi, chấm đáp án đơn và nhiều lựa chọn.
- Thi thử tùy số câu và thời gian; chỉ hiện đáp án khi nộp. Câu bỏ trống tính sai. Đồng hồ vẫn chạy khi đóng trang; mở lại phiên đã hết giờ sẽ tự nộp.
- Ôn câu trả lời sai gần nhất, câu chưa học hoặc câu đã đánh dấu.
- Tìm câu hỏi, xem hình/bảng gốc, tự ôn tự luận và ghi chú cá nhân.
- Lưu từng lựa chọn, kết quả, ghi chú và vị trí phiên học. Tiếp tục phiên đang dở trong Tổng quan hoặc Lịch sử.
- Theo dõi số câu đã ôn, tỷ lệ đúng, mục tiêu ngày và chuỗi ngày học.
- Xuất/khôi phục tiến độ bằng JSON để chuyển máy hoặc giữ bản sao.

Đáp án tham khảo giữ nguyên từ bộ dữ liệu đã tải về. Câu thiếu đáp án xác nhận không được tính điểm và không xuất hiện trong đề thi tự động. Tự luận tự đánh dấu đã ôn, không chấm tự động.

## Cách sử dụng

1. Vào **Tổng quan**, chọn **CNPM** hoặc **System Design**.
2. Chọn chế độ ôn tập, chương/bộ đề và số câu.
3. Bấm **Bắt đầu học**.
4. Chọn đáp án và bấm **Kiểm tra đáp án** trong chế độ luyện tập. Với câu nhiều lựa chọn, chọn đủ các phương án bạn cho là đúng.
5. Dùng **Lưu & tạm dừng** khi muốn rời phiên học. Khi quay lại, bấm **Tiếp tục học** hoặc mở phiên trong **Lịch sử học tập**.

Lựa chọn, kết quả, ghi chú và vị trí câu hỏi được lưu tự động. Trạng thái lưu hiển thị ở thanh trên cùng của web.

## Lưu tiến độ và chia sẻ mã nguồn

Tiến độ lưu tự động vào `on-tap/data/progress.sqlite3`. Tệp được tạo trong lần chạy đầu, nằm trong `.gitignore`, **không đưa lên Git**. Mỗi người clone về có lịch sử riêng. Chạy server từ thư mục khác cũng vẫn dùng đúng tệp này.

Chọn **Sao lưu** / **Xuất bản sao** để tải JSON. Chọn **Khôi phục** để nhập lại; thao tác này thay thế tiến độ hiện tại và có xác nhận. Đóng server trước khi sao chép trực tiếp tệp SQLite.

Để chuyển sang máy khác: xuất JSON trên máy cũ, chuyển tệp sang máy mới, khởi động web rồi chọn **Khôi phục**. Nên xuất một bản sao tiến độ hiện tại trước khi khôi phục nếu muốn giữ lại dữ liệu đang có.

Khi cập nhật từ bản có 3 môn, ứng dụng giữ nguyên tiến độ CNPM và System Design. Nếu tiến độ cũ chứa IntroML, lần khởi động đầu sẽ tự lưu bản sao đầy đủ bên cạnh tệp SQLite, tên dạng `progress.before-two-subjects-r<revision>.json`, trước khi bỏ IntroML khỏi tiến độ đang dùng. Khi nhập bản sao lưu cũ có 3 môn, chỉ tiến độ của hai môn hiện được hỗ trợ sẽ được khôi phục.

Nên chỉ mở một tab để học. Nếu hai tab cùng sửa tiến độ, ứng dụng phát hiện xung đột và yêu cầu xuất bản sao trước khi tải lại, tránh ghi đè âm thầm.

Ứng dụng chỉ lắng nghe trên `127.0.0.1`, dành cho một người trên máy đang chạy. Người khác muốn học riêng thì clone và chạy trên máy của họ.

## Cấu trúc cần đưa lên repository

```text
README.md
.gitignore
.gitattributes
START.bat
start.sh
on-tap/
  server.py
  index.html
  app.js
  core.js
  style.css
  package.json         # Chỉ phục vụ kiểm tra JavaScript, không cần để chạy
  tests/
soict_cnpm/            # CNPM.json, media_manifest.json và assets/
soict_systemdesign/    # SystemDesign.json, media_manifest.json và assets/
```

Giữ nguyên đường dẫn tương đối của hai thư mục dữ liệu và `on-tap/`. Thư mục `soict_introml/` cũ không còn được web sử dụng và không cần có để chạy. File HTML offline cũ, TXT và `raw/` được giữ lại, không bị sửa.

## Tùy chọn và kiểm tra

Cổng bận thì dùng cổng khác:

```sh
python on-tap/server.py --port 8766 --open-browser
```

Chọn nơi lưu tiến độ khác:

```sh
python on-tap/server.py --db "on-tap/data/progress-khac.sqlite3"
```

Đường dẫn `--db` tương đối được tính từ thư mục terminal hiện tại. Khi không dùng `--db`, ứng dụng luôn dùng `on-tap/data/progress.sqlite3` trong dự án.

Xem các tùy chọn: `python on-tap/server.py --help`.

Các lệnh kiểm tra dưới đây chạy từ thư mục gốc của repository. Trên macOS / Linux, dùng `python3` thay cho `python`; trên Windows có thể dùng `py -3`.

Chạy kiểm tra backend (không cần package bổ sung):

```sh
python -m unittest discover -s on-tap/tests -p "test_*.py" -v
```

Kiểm tra logic chấm điểm và thống kê nếu máy có Node.js 18+ (tùy chọn):

```sh
node --test on-tap/tests/core.test.mjs
```

Node.js chỉ cần khi chạy kiểm tra JavaScript; người dùng ôn tập không cần cài.

## Xử lý lỗi thường gặp

| Hiện tượng | Cách xử lý |
| --- | --- |
| Không nhận lệnh `python` hoặc `py` | Kiểm tra Python đã được cài; thử `py -3` trên Windows hoặc `python3` trên macOS / Linux. |
| Báo cổng đang được sử dụng | Dừng server cũ hoặc chạy với `--port 8766`. |
| Trình duyệt không tự mở | Truy cập địa chỉ local được in trong terminal. |
| Không tải được câu hỏi hoặc hình | Kiểm tra hai thư mục dữ liệu và các tệp JSON, `media_manifest.json`, `assets/` có đầy đủ, đúng vị trí. |
| Giao diện chưa cập nhật | Khởi động lại server rồi nhấn **Ctrl + F5**. |
| Web báo tiến độ thay đổi ở tab khác | Xuất bản sao hiện tại, đóng các tab học khác rồi tải lại trang. |

## Nguồn dữ liệu

Các tệp JSON ghi nguồn bộ câu hỏi là [SOICT Revision App](https://soict-revision-app.vercel.app). Ứng dụng sử dụng bản dữ liệu đã tải về trong repository, không cần gọi dịch vụ này khi ôn tập.
