"""Download CNPM through the revision app's normal username/quiz workflow.

Uses only the Python standard library. Run: python data/soict_cnpm/crawl.py
Existing raw responses and downloaded assets are reused.
"""

import concurrent.futures
import hashlib
import html
import http.cookiejar
import json
from pathlib import Path
import re
import time
from datetime import datetime, timezone
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPCookieProcessor, Request, build_opener

BASE = "https://soict-revision-app.vercel.app"
ROOT = Path(__file__).resolve().parent
USERNAME = "crawl-cnpm-f80e5cc849cb"


def save_json(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def load_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def media_sources(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if key == "src" and isinstance(child, str):
                yield child
            else:
                yield from media_sources(child)
    elif isinstance(value, list):
        for child in value:
            yield from media_sources(child)


def download_asset(src, opener):
    url = urljoin(BASE, src)
    if urlsplit(url).netloc != urlsplit(BASE).netloc:
        raise ValueError(f"External asset requires separate handling: {url}")
    suffix = Path(urlsplit(url).path).suffix.lower()
    if not re.fullmatch(r"\.[a-z0-9]{1,6}", suffix):
        suffix = ".bin"
    relative = "assets/" + hashlib.sha256(url.encode()).hexdigest()[:24] + suffix
    target = ROOT / relative
    target.parent.mkdir(exist_ok=True)
    if not target.exists():
        for retry in range(3):
            try:
                request = Request(url, headers={"User-Agent": "CNPM-offline-export/1.0"})
                with opener.open(request, timeout=90) as response:
                    content = response.read()
                    content_type = response.headers.get("Content-Type", "")
                if not content or content_type.startswith("text/html"):
                    raise ValueError(f"Invalid asset content: {url}")
                temporary = target.with_suffix(target.suffix + ".part")
                temporary.write_bytes(content)
                temporary.replace(target)
                break
            except Exception:
                if retry == 2:
                    raise
                time.sleep(2 * (retry + 1))
    content = target.read_bytes()
    return {"src": src, "url": url, "local": relative, "bytes": len(content),
            "sha256": hashlib.sha256(content).hexdigest()}


def build_readable(data, assets):
    mapping = {item["src"]: item["local"] for item in assets}
    esc = lambda text: html.escape(str(text))

    def images(items):
        return "".join('<a href="{0}"><img loading="lazy" src="{0}" alt="Hình trong tài liệu"></a>'.format(
            esc(mapping[item["src"]])) for item in items or [])

    def prompt(item):
        result = '<div class="prompt">' + esc(item.get("prompt", "")) + '</div>'
        for table in item.get("tables", []):
            result += '<div class="table-wrap"><table><thead><tr>'
            result += ''.join('<th>' + esc(col) + '</th>' for col in table.get("columns", []))
            result += '</tr></thead><tbody>'
            for row in table.get("rows", []):
                result += '<tr>' + ''.join('<td>' + esc(cell) + '</td>' for cell in row) + '</tr>'
            result += '</tbody></table></div>'
        return result + images(item.get("media"))

    def source(item):
        ref = item.get("source", {})
        text = ' · '.join(str(v) for v in [ref.get("file"), ref.get("section"),
            "trang " + ', '.join(map(str, ref["pages"])) if ref.get("pages") else None,
            ref.get("number")] if v)
        return '<p class="source">Nguồn: ' + esc(text) + '</p>' if text else ''

    def answer(item):
        if not item.get("answer") and not item.get("answerMedia"):
            return ''
        return '<details><summary>Đáp án tham khảo</summary><div class="prompt">' + esc(
            item.get("answer", "")) + '</div>' + images(item.get("answerMedia")) + '</details>'

    def reference(item):
        return ('<details><summary>Xem bản gốc</summary>' + images(item["referenceMedia"]) + '</details>') \
            if item.get("referenceMedia") else ''

    sections = []
    text_lines = [data["subject"]["title"], "Nguồn: " + BASE,
        "Thời điểm tải (UTC): " + data["downloadedAt"],
        "Đáp án được giữ nguyên từ trang, là đáp án tham khảo.", ""]
    nav = []
    for chapter in data["subject"]["chapters"]:
        title = chapter["title"]
        nav.append('<li><a href="#' + esc(chapter["id"]) + '">' + esc(title) + '</a></li>')
        cards = []
        text_lines.extend(['=' * 80, title, '=' * 80])
        for index, item in enumerate((q for q in data["questions"] if q["chapterId"] == chapter["id"]), 1):
            card = '<article><h3>' + str(index) + '. <small>' + esc(item["id"]) + '</small></h3>' + prompt(item)
            if item.get("note"):
                card += '<p>' + esc(item["note"]) + '</p>'
            card += '<p class="source">' + ('Chọn tất cả phương án phù hợp' if item.get("type") == "multiple_choice" else 'Chọn một phương án') + '</p><ol class="options">'
            text_lines.extend(['', f'{index}. [{item["id"]}] {item["prompt"]}'])
            for option in item.get("options", []):
                card += '<li><b>' + esc(option["id"]) + '.</b> ' + esc(option.get("text", "")) + images(option.get("media")) + '</li>'
                text_lines.append(f'  {option["id"]}. {option.get("text", "")}')
            correct = ', '.join(item.get("correctAnswers", [])) or 'Nguồn chưa cung cấp đáp án'
            card += '</ol><details><summary>Đáp án tham khảo</summary><p>' + esc(correct) + '</p></details>'
            if item.get("gradingNote"):
                card += '<p>' + esc(item["gradingNote"]) + '</p>'
            cards.append(card + reference(item) + source(item) + '</article>')
            text_lines.append('Đáp án tham khảo: ' + correct)
            if item.get("source"):
                text_lines.append('Nguồn: ' + json.dumps(item["source"], ensure_ascii=False))
            for src in sorted(set(media_sources(item))):
                text_lines.append('Hình: ' + mapping[src])
        sections.append('<section id="' + esc(chapter["id"]) + '"><h2>' + esc(title) + '</h2>' + ''.join(cards) + '</section>')
    essay_cards = []
    text_lines.extend(['', '=' * 80, 'TỰ LUẬN', '=' * 80])
    for index, item in enumerate(data["essays"], 1):
        title = item.get("title") or f'Câu {index}'
        card = '<article><h3>' + str(index) + '. ' + esc(title) + '</h3>'
        if item.get("context"):
            card += '<div class="prompt">' + esc(item["context"]) + '</div>'
        if item.get("points") is not None:
            card += '<p>' + esc(item["points"]) + ' điểm</p>'
        card += prompt(item)
        text_lines.extend(['', f'{index}. {title}', item.get("context", ""), item.get("prompt", "")])
        for part in item.get("parts", []):
            card += '<h4>Ý ' + esc(part.get("id", "")) + '</h4>' + prompt(part) + answer(part)
            text_lines.extend(['Ý ' + str(part.get("id", "")), part.get("prompt", "")])
            if part.get("answer"):
                text_lines.extend(['Đáp án tham khảo:', part["answer"]])
        essay_cards.append(card + reference(item) + answer(item) + source(item) + '</article>')
        if item.get("answer"):
            text_lines.extend(['Đáp án tham khảo:', item["answer"]])
        if item.get("source"):
            text_lines.append('Nguồn: ' + json.dumps(item["source"], ensure_ascii=False))
        for src in sorted(set(media_sources(item))):
            text_lines.append('Hình: ' + mapping[src])
    sections.append('<section id="tu-luan"><h2>Tự luận</h2>' + ''.join(essay_cards) + '</section>')
    for item in data["supportingMaterial"]:
        sections.append('<article><h3>' + esc(item.get("title", "Tài liệu kèm theo")) + '</h3>' + images(item.get("media")) + source(item) + '</article>')
    page = '''<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CNPM — Ngân hàng câu hỏi offline</title><style>
body{font:17px/1.6 system-ui,sans-serif;max-width:1100px;margin:auto;padding:24px;color:#172033;background:#f4f6fa}
article,nav,header{background:white;padding:24px;border:1px solid #dde2eb;border-radius:12px;margin:18px 0}
h2{padding-top:24px}h3{margin-top:0}small,.source{color:#586477}.source{font-size:14px}.prompt{white-space:pre-wrap}
img{display:block;max-width:100%;height:auto;margin:12px 0}.options{list-style:none;padding:0}.options li{padding:9px 0;white-space:pre-wrap}
summary{cursor:pointer;font-weight:600}details{margin:14px 0;padding:12px;background:#eef4ff;border-radius:8px}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #bcc5d5;padding:8px}.table-wrap{overflow-x:auto}a{color:#164db8}
@media print{body{background:white}article{break-inside:avoid}details{display:block}nav{display:none}}
</style><header><h1>Nhập môn Công nghệ phần mềm</h1><p>''' + str(len(data["questions"])) + ' câu trắc nghiệm · ' + str(len(data["essays"])) + ''' câu tự luận.</p>
<p>Bản lưu offline từ <a href="''' + BASE + '">' + BASE + '''</a>. Đáp án tham khảo giữ nguyên từ nguồn; những câu thiếu đáp án được đánh dấu rõ.</p>
<p>Mở các mục “Đáp án tham khảo” để xem đáp án. Dùng Ctrl+F để tìm kiếm.</p></header>
<nav><h2>Mục lục</h2><ol>''' + ''.join(nav) + '<li><a href="#tu-luan">Tự luận</a></li></ol></nav>' + ''.join(sections) + '</html>'
    (ROOT / "CNPM_offline.html").write_text(page, encoding="utf-8")
    (ROOT / "CNPM_cau_hoi.txt").write_text('\n'.join(text_lines) + '\n', encoding="utf-8")


def main():
    opener = build_opener(HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def api(path, payload=None):
        body = None if payload is None else json.dumps(payload).encode()
        req = Request(BASE + '/api' + path, data=body,
            headers={"Content-Type": "application/json", "User-Agent": "CNPM-offline-export/1.0"})
        with opener.open(req, timeout=90) as response:
            return json.load(response)

    api('/auth/login', {"username": USERNAME})
    subject = next(s for s in api('/catalog')["subjects"] if s["id"] == "CNPM")
    save_json(ROOT / "subject.json", subject)
    essay_payload = api('/essays?subject=CNPM')
    save_json(ROOT / "raw" / "essays.json", essay_payload)
    questions = []
    for chapter in subject["chapters"]:
        cache = ROOT / "raw" / (chapter["id"] + '.json')
        if cache.exists():
            result = load_json(cache)
        else:
            attempt = api('/attempts', {"subjectId": "CNPM", "mode": "chapter", "chapterId": chapter["id"]})
            # The normal Submit action reveals the site's reference answers.
            result = api('/attempts/' + attempt["id"] + '/submit', {"answers": {}, "revision": attempt["revision"]})
            save_json(cache, result)
            time.sleep(0.3)
        if len(result["questions"]) != chapter["questionCount"]:
            raise ValueError('Question count mismatch: ' + chapter["id"])
        for item in result["questions"]:
            question = dict(item)
            question["correctAnswers"] = result.get("correctAnswers", {}).get(item["id"], [])
            questions.append(question)
        print(f'{chapter["id"]}: {len(result["questions"])} questions', flush=True)
    if len(questions) != subject["questionCount"] or len({q["id"] for q in questions}) != len(questions):
        raise ValueError("Incomplete or duplicate question IDs")
    if len(essay_payload["questions"]) != subject["essayCount"]:
        raise ValueError("Essay count mismatch")
    if sum(bool(q["correctAnswers"]) for q in questions) != subject["gradedCount"]:
        raise ValueError("Answer count mismatch")
    data = {"sourceUrl": BASE, "downloadedAt": datetime.now(timezone.utc).isoformat(),
        "subject": subject, "questions": questions, "essays": essay_payload["questions"],
        "supportingMaterial": essay_payload.get("supportingMaterial", [])}
    save_json(ROOT / "CNPM.json", data)
    sources = sorted(set(media_sources(data)))
    print(f'Downloading {len(sources)} media files...', flush=True)
    assets = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        futures = {pool.submit(download_asset, src, opener): src for src in sources}
        for future in concurrent.futures.as_completed(futures):
            assets.append(future.result())
            if len(assets) % 25 == 0 or len(assets) == len(sources):
                print(f'Media: {len(assets)}/{len(sources)}', flush=True)
    assets.sort(key=lambda item: item["src"])
    save_json(ROOT / "media_manifest.json", assets)
    build_readable(data, assets)
    missing = [q["id"] for q in questions if not q["correctAnswers"]]
    summary = {"sourceUrl": BASE, "downloadedAt": data["downloadedAt"],
        "chapters": len(subject["chapters"]), "questions": len(questions),
        "questionsWithAnswers": len(questions) - len(missing), "questionsWithoutAnswers": missing,
        "essays": len(data["essays"]), "supportingMaterial": len(data["supportingMaterial"]),
        "mediaFiles": len(assets), "mediaBytes": sum(a["bytes"] for a in assets),
        "validation": {"catalogQuestionCountMatches": True, "catalogEssayCountMatches": True,
            "catalogGradedCountMatches": True, "uniqueQuestionIds": True,
            "allReferencedMediaDownloaded": True}}
    save_json(ROOT / "crawl_summary.json", summary)
    (ROOT / "HUONG_DAN.txt").write_text(
        'DỮ LIỆU MÔN NHẬP MÔN CÔNG NGHỆ PHẦN MỀM\n\n'
        f'Nguồn: {BASE}\nThời điểm tải (UTC): {data["downloadedAt"]}\n'
        f'{len(questions)} câu trắc nghiệm, {len(questions)-len(missing)} câu có đáp án tham khảo, '
        f'{len(missing)} câu nguồn chưa có đáp án.\n'
        f'{len(data["essays"])} câu tự luận, {len(assets)} tệp hình minh họa/bản gốc/đáp án.\n\n'
        'Mở CNPM_offline.html bằng trình duyệt để đọc offline (giữ thư mục assets bên cạnh).\n'
        'CNPM.json: dữ liệu có cấu trúc đầy đủ, giữ nguyên trường nội dung từ nguồn.\n'
        'CNPM_cau_hoi.txt: văn bản câu hỏi và đáp án, đường dẫn hình nằm trong assets.\n'
        'subject.json: danh mục chương/đề và số lượng do trang công bố.\n'
        'raw/: phản hồi API theo từng chương/đề và phần tự luận.\n'
        'media_manifest.json: URL gốc, tệp cục bộ, dung lượng và SHA-256 của hình.\n'
        'crawl_summary.json: thống kê và kết quả kiểm tra đủ dữ liệu.\n'
        'crawl.py: mã tải lại; chỉ dùng thư viện chuẩn Python, tái sử dụng dữ liệu đã lưu.\n\n'
        'Phạm vi: dữ liệu CNPM mà giao diện trang cung cấp; tên PDF trong trường source '
        'là thông tin trích dẫn, không có nghĩa tệp PDF gốc đã được tải.\n'
        'Đáp án là đáp án tham khảo của trang, chưa được kiểm chứng độc lập. '
        'Không tự suy luận đáp án cho câu mà nguồn không cung cấp.\n'
        'Tác vụ dùng username riêng, tạo/nộp bài rỗng theo từng chương để xem đáp án '
        'qua luồng bình thường của trang; không dùng lịch sử bài làm của người khác.\n', encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2), flush=True)


if __name__ == '__main__':
    main()
