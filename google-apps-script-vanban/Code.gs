/**
 * vanbanhanhchinh.kimtuyenAI — Google Apps Script Backend (Code.gs)
 * Hướng dẫn:
 * 1. Tạo dự án mới tại https://script.google.com
 * 2. Dán toàn bộ nội dung file này vào Code.gs
 * 3. Tạo file HTML mới tên là: index (tức index.html) và dán nội dung file index.html
 * 4. (Tùy chọn) Vào Cài đặt dự án -> Thuộc tính tập lệnh -> thêm GEMINI_API_KEY
 * 5. Bấm Triển khai (Deploy) -> Triển khai mới -> Ứng dụng web (Web App)
 */

function doGet() {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('vanbanhanhchinh.kimtuyenAI — Soạn thảo văn bản chuẩn NĐ 30')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function callGeminiServer(prompt, clientApiKey) {
  var props = PropertiesService.getScriptProperties();
  var apiKey = (clientApiKey && String(clientApiKey).trim()) || props.getProperty('GEMINI_API_KEY') || '';
  if (!apiKey) {
    throw new Error('Chưa có Gemini API Key. Hãy bấm nút "AI Key" ở góc trên để gắn khóa miễn phí từ aistudio.google.com/apikey.');
  }

  var models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-flash-latest', 'gemini-2.0-flash'];
  var lastErr = '';

  for (var i = 0; i < models.length; i++) {
    var model = models[i];
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(apiKey);
    var res = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        contents: [{ parts: [{ text: String(prompt || '') }] }]
      })
    });

    var code = res.getResponseCode();
    var body = {};
    try { body = JSON.parse(res.getContentText() || '{}'); } catch (e) {}

    if (code >= 200 && code < 300) {
      var parts = (body.candidates && body.candidates[0] && body.candidates[0].content && body.candidates[0].content.parts) || [];
      var text = parts.map(function (p) { return p.text || ''; }).join('').trim();
      if (text) return { text: text, model: model };
    }

    var msg = (body.error && body.error.message) || ('HTTP ' + code);
    if (code === 400 || code === 401 || code === 403) {
      throw new Error('Khóa Gemini API không hợp lệ (' + code + '): ' + msg);
    }
    lastErr = 'Google (' + code + '): ' + msg;
  }

  throw new Error(lastErr || 'Không thể kết nối Google Gemini.');
}

function saveToGoogleDocs(title, plainLines) {
  var safeTitle = (title && String(title).trim()) || 'VanBan_KimTuyenAI';
  var doc = DocumentApp.create(safeTitle);
  var body = doc.getBody();
  body.setMarginTop(56.7);    // ~20mm
  body.setMarginBottom(56.7); // ~20mm
  body.setMarginLeft(85.0);   // ~30mm
  body.setMarginRight(42.5);  // ~15mm

  var lines = String(plainLines || '').split('\n');
  for (var i = 0; i < lines.length; i++) {
    var p = body.appendParagraph(lines[i]);
    p.setFontFamily('Times New Roman');
    p.setFontSize(14);
  }
  doc.saveAndClose();
  return { url: doc.getUrl(), name: doc.getName() };
}
