/**
 * WeWIN Exam — Đồng bộ tự động Lớp học & Tài khoản Học viên (XVNT + NTL)
 *
 * Cấu hình bắt buộc trong Project Settings -> Script Properties:
 *   EXAM_SYNC_URL           = https://exam.wewin.edu.vn/api/hub/roster-sync
 *   EXAM_SYNC_SECRET        = <giống ROSTER_SYNC_SECRET trên Vercel, >= 32 ký tự>
 *   SHEET_XVNT_ID           = 1_JMaj3V7b6et2AeNKKhffC6Fy-rqcIT88BbIfpbsyB4
 *   SHEET_NTL_ID            = <ID file "Danh sách lớp và học phí - 2026">
 *
 * Cấu hình tùy chọn trong Script Properties:
 *   SHEET_TAB_NAME          = Tài khoản EXAM
 *   STAFF_TAB_NAME          = CL
 *   ALERT_EMAIL             = it@wewin.edu.vn
 *   NOTIFY_ON_NO_CHANGES    = false   (mặc định false: chỉ gửi email khi có thay đổi hoặc lỗi)
 *
 * Lưu ý: KHÔNG đặt tên hàm là onOpen() để tránh xung đột với các menu sẵn có
 * (Profiles V3, Nhắc học phí, WeWIN Check). Hãy chạy hàm installExamSyncTriggers()
 * một lần duy nhất để tự động tạo menu "EXAM Sync" và lịch chạy 05:00 sáng mỗi ngày.
 */

var EXAM_SYNC_DEFAULTS_ = {
  TAB_NAME: 'Tài khoản EXAM',
  STAFF_TAB_NAME: 'CL',
  LOG_TAB_NAME: '_ExamSyncLog',
  ALERT_EMAIL: 'it@wewin.edu.vn',
  SYNC_URL: 'https://exam.wewin.edu.vn/api/hub/roster-sync',
  EXPECTED_HEADERS: ['tên học viên', 'tên lớp', 'mã học viên', 'mã lớp'],
  EXPECTED_STAFF_HEADERS: ['id', 'tên lớp', 'giáo viên 1', 'giáo viên 2', 'ta assistant 1', 'ta assistant 2'],
  STAFF_CLASS_CODE_RE: /^[A-Z]{2,}[0-9][A-Z0-9_-]*$/i,
  FORMULA_ERROR_RE: /^(?:#(?:REF!|N\/A|VALUE!|NAME\?|ERROR!|DIV\/0!|NUM!|NULL!)|loading\.\.\.)$/i,
};

/**
 * Chạy MỘT LẦN DUY NHẤT từ trình soạn thảo Apps Script để cài:
 * 1) Menu "EXAM Sync" khi mở Google Sheet (Installable onOpen — không đè onOpen cũ)
 * 2) Lịch tự động chạy mỗi ngày lúc 05:00 sáng (theo múi giờ dự án Asia/Ho_Chi_Minh)
 */
function installExamSyncTriggers() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    var fn = triggers[i].getHandlerFunction();
    if (fn === 'runScheduledExamRosterSync' || fn === 'onOpenExamSyncMenu') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }

  ScriptApp.newTrigger('runScheduledExamRosterSync')
    .timeBased()
    .everyDays(1)
    .atHour(5)
    .nearMinute(0)
    .create();

  if (ss) {
    ScriptApp.newTrigger('onOpenExamSyncMenu')
      .forSpreadsheet(ss)
      .onOpen()
      .create();
    onOpenExamSyncMenu();
  }

  Logger.log('Đã cài trigger 05:00 sáng và menu EXAM Sync thành công.');
}

/**
 * Tạo menu "EXAM Sync" trên Google Sheets (được gọi qua Installable onOpen Trigger).
 */
function onOpenExamSyncMenu() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('EXAM Sync')
      .addItem('Xem trước thay đổi (Dry-run)', 'runManualDryRunExamSync')
      .addItem('Đồng bộ lên EXAM ngay', 'runManualLiveExamSync')
      .addSeparator()
      .addItem('Đồng bộ bắt buộc (vượt ngưỡng an toàn)', 'runManualForceExamSync')
      .addToUi();
  } catch (err) {
    Logger.log('Không thể tạo menu EXAM Sync (có thể đang chạy ngoài UI): ' + err);
  }
}

/** Trigger tự động mỗi ngày lúc 05:00 sáng (KHÔNG bao giờ dùng force=true). */
function runScheduledExamRosterSync() {
  executeExamRosterSync_({
    triggerSource: 'scheduled',
    dryRun: false,
    force: false,
    interactive: false,
  });
}

/** Menu: Xem trước thay đổi (không ghi vào DB). */
function runManualDryRunExamSync() {
  executeExamRosterSync_({
    triggerSource: 'manual',
    dryRun: true,
    force: false,
    interactive: true,
  });
}

/** Menu: Đồng bộ thật ngay lập tức (có ngưỡng bảo vệ an toàn). */
function runManualLiveExamSync() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert(
    'Đồng bộ danh sách lên EXAM',
    'Hệ thống sẽ đồng bộ cả 2 chi nhánh (XVNT + NTL) lên exam.wewin.edu.vn.\n' +
      'Nên chạy "Xem trước thay đổi (Dry-run)" trước nếu vừa chỉnh sửa lớn.\n\n' +
      'Bạn có muốn tiếp tục đồng bộ ngay không?',
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;

  executeExamRosterSync_({
    triggerSource: 'manual',
    dryRun: false,
    force: false,
    interactive: true,
  });
}

/** Menu: Đồng bộ bắt buộc khi thực sự có đợt đổi khóa/khóa hàng loạt >30%. */
function runManualForceExamSync() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert(
    'CẢNH BÁO — Đồng bộ bắt buộc (Force)',
    'Chế độ này sẽ BỎ QUA ngưỡng bảo vệ khóa hàng loạt (>30% học viên).\n' +
      'CHỈ sử dụng sau khi bạn đã kiểm tra kỹ kết quả Dry-run và chắc chắn 2 file Sheet đúng 100%.\n\n' +
      'Bạn có chắc chắn muốn chạy Force Sync không?',
    ui.ButtonSet.YES_NO
  );
  if (answer !== ui.Button.YES) return;

  executeExamRosterSync_({
    triggerSource: 'manual',
    dryRun: false,
    force: true,
    interactive: true,
  });
}

function getExamSyncConfig_() {
  var props = PropertiesService.getScriptProperties();
  var url = (props.getProperty('EXAM_SYNC_URL') || EXAM_SYNC_DEFAULTS_.SYNC_URL).trim();
  var secret = (props.getProperty('EXAM_SYNC_SECRET') || '').trim();
  var xvntId = (props.getProperty('SHEET_XVNT_ID') || '').trim();
  var ntlId = (props.getProperty('SHEET_NTL_ID') || '').trim();
  var tabName = (props.getProperty('SHEET_TAB_NAME') || EXAM_SYNC_DEFAULTS_.TAB_NAME).trim();
  var staffTabName = (props.getProperty('STAFF_TAB_NAME') || EXAM_SYNC_DEFAULTS_.STAFF_TAB_NAME).trim();
  var alertEmail = (props.getProperty('ALERT_EMAIL') || EXAM_SYNC_DEFAULTS_.ALERT_EMAIL).trim();
  var notifyNoChanges = String(props.getProperty('NOTIFY_ON_NO_CHANGES') || 'false').toLowerCase() === 'true';

  if (!secret || secret.length < 32) {
    throw new Error('Thiếu hoặc sai Script Property EXAM_SYNC_SECRET (tối thiểu 32 ký tự).');
  }
  if (!xvntId || !ntlId) {
    throw new Error('Thiếu Script Property SHEET_XVNT_ID hoặc SHEET_NTL_ID.');
  }
  return {
    url: url,
    secret: secret,
    xvntId: xvntId,
    ntlId: ntlId,
    tabName: tabName,
    staffTabName: staffTabName,
    alertEmail: alertEmail,
    notifyNoChanges: notifyNoChanges,
  };
}

function normalizeHeader_(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function readBranchSheet_(branchKey, spreadsheetId, tabName) {
  var ss;
  try {
    ss = SpreadsheetApp.openById(spreadsheetId);
  } catch (err) {
    throw new Error('Không mở được Google Sheet chi nhánh ' + branchKey.toUpperCase() + ' (ID: ' + spreadsheetId + '): ' + err.message);
  }

  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    throw new Error('Không tìm thấy tab "' + tabName + '" trong file ' + ss.getName() + ' (' + branchKey.toUpperCase() + ').');
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    throw new Error('Tab "' + tabName + '" trong file ' + ss.getName() + ' không có dữ liệu học viên.');
  }

  var values = sheet.getRange(1, 1, lastRow, 4).getDisplayValues();
  var header = values[0].map(normalizeHeader_);
  for (var col = 0; col < EXAM_SYNC_DEFAULTS_.EXPECTED_HEADERS.length; col++) {
    if (header[col] !== EXAM_SYNC_DEFAULTS_.EXPECTED_HEADERS[col]) {
      throw new Error(
        'Sai tiêu đề cột ' +
          String.fromCharCode(65 + col) +
          ' ở file ' +
          ss.getName() +
          ': mong đợi "' +
          EXAM_SYNC_DEFAULTS_.EXPECTED_HEADERS[col] +
          '", thực tế "' +
          header[col] +
          '".'
      );
    }
  }

  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var nickname = String(row[0] || '').trim();
    var className = String(row[1] || '').trim();
    var username = String(row[2] || '').trim();
    var classCode = String(row[3] || '').trim();

    if (!nickname && !className && !username && !classCode) continue;

    var fields = [nickname, className, username, classCode];
    for (var f = 0; f < fields.length; f++) {
      if (EXAM_SYNC_DEFAULTS_.FORMULA_ERROR_RE.test(fields[f])) {
        throw new Error(
          'Phát hiện lỗi công thức "' +
            fields[f] +
            '" tại chi nhánh ' +
            branchKey.toUpperCase() +
            ', dòng ' +
            (r + 1) +
            ' (cột ' +
            String.fromCharCode(65 + f) +
            '). Đã hủy đồng bộ để bảo vệ dữ liệu.'
        );
      }
    }

    rows.push({
      source: branchKey,
      rowNumber: r + 1,
      nickname: nickname,
      className: className,
      username: username,
      classCode: classCode,
    });
  }

  return rows;
}

function readStaffSheet_(spreadsheetId, tabName) {
  if (!tabName) return [];
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    throw new Error('Không tìm thấy tab phân công giáo viên "' + tabName + '" trong file ' + ss.getName() + '.');
  }

  var lastRow = sheet.getLastRow();
  if (lastRow < 2) {
    throw new Error('Tab "' + tabName + '" chưa có dữ liệu (có thể IMPORTRANGE chưa tải xong).');
  }

  var values = sheet.getRange(1, 1, lastRow, 6).getDisplayValues();
  var firstCell = String(values[0][0] || '').trim();
  if (EXAM_SYNC_DEFAULTS_.FORMULA_ERROR_RE.test(firstCell)) {
    throw new Error('Tab "' + tabName + '" đang bị lỗi công thức / chưa tải xong IMPORTRANGE ("' + firstCell + '"). Đã hủy đồng bộ.');
  }

  var header = values[0].map(normalizeHeader_);
  for (var col = 0; col < EXAM_SYNC_DEFAULTS_.EXPECTED_STAFF_HEADERS.length; col++) {
    if (header[col] !== EXAM_SYNC_DEFAULTS_.EXPECTED_STAFF_HEADERS[col]) {
      throw new Error(
        'Sai tiêu đề cột ' +
          String.fromCharCode(65 + col) +
          ' ở tab "' +
          tabName +
          '": mong đợi "' +
          EXAM_SYNC_DEFAULTS_.EXPECTED_STAFF_HEADERS[col] +
          '", thực tế "' +
          header[col] +
          '".'
      );
    }
  }

  var staffRows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var classCode = String(row[0] || '').trim();
    if (!classCode || !EXAM_SYNC_DEFAULTS_.STAFF_CLASS_CODE_RE.test(classCode)) continue;

    var className = String(row[1] || '').trim();
    var teacher1 = String(row[2] || '').trim();
    var teacher2 = String(row[3] || '').trim();
    var assistant1 = String(row[4] || '').trim();
    var assistant2 = String(row[5] || '').trim();

    var fields = [classCode, className, teacher1, teacher2, assistant1, assistant2];
    for (var f = 0; f < fields.length; f++) {
      if (fields[f] && EXAM_SYNC_DEFAULTS_.FORMULA_ERROR_RE.test(fields[f])) {
        throw new Error(
          'Phát hiện lỗi công thức "' +
            fields[f] +
            '" tại tab "' +
            tabName +
            '", dòng ' +
            (r + 1) +
            ' (cột ' +
            String.fromCharCode(65 + f) +
            '). Đã hủy đồng bộ.'
        );
      }
    }

    staffRows.push({
      rowNumber: r + 1,
      classCode: classCode,
      className: className,
      teacher1: teacher1,
      teacher2: teacher2,
      assistant1: assistant1,
      assistant2: assistant2,
    });
  }

  return staffRows;
}

function executeExamRosterSync_(options) {
  var config;
  var actor = '';
  try {
    actor = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || '';
  } catch (e) {}

  try {
    config = getExamSyncConfig_();
    var xvntRows = readBranchSheet_('xvnt', config.xvntId, config.tabName);
    var ntlRows = readBranchSheet_('ntl', config.ntlId, config.tabName);
    var allRows = xvntRows.concat(ntlRows);
    var staffRows = readStaffSheet_(config.xvntId, config.staffTabName);

    var payload = {
      triggerSource: options.triggerSource,
      dryRun: Boolean(options.dryRun),
      force: Boolean(options.force),
      actor: actor,
      sources: ['xvnt', 'ntl'],
      rows: allRows,
      staffRows: staffRows,
    };

    var response = UrlFetchApp.fetch(config.url, {
      method: 'post',
      contentType: 'application/json',
      headers: {
        Authorization: 'Bearer ' + config.secret,
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    });

    var code = response.getResponseCode();
    var text = response.getContentText() || '{}';
    var data;
    try {
      data = JSON.parse(text);
    } catch (parseErr) {
      throw new Error('Server trả về dữ liệu không phải JSON (HTTP ' + code + '): ' + text.slice(0, 300));
    }

    var summaryText = formatSyncReport_(data, options, code);
    appendSyncLog_(options, code, data, summaryText);

    var hasWarnings =
      (data.warnings &&
        ((data.warnings.invalidRows && data.warnings.invalidRows.length > 0) ||
          (data.warnings.conflictingClassCodes && data.warnings.conflictingClassCodes.length > 0) ||
          (data.warnings.roleConflicts && data.warnings.roleConflicts.length > 0) ||
          (data.warnings.missingStaff && data.warnings.missingStaff.length > 0) ||
          (data.warnings.ambiguousStaff && data.warnings.ambiguousStaff.length > 0))) ||
      false;

    var shouldEmail =
      code !== 200 ||
      data.safetyBlocked === true ||
      hasWarnings ||
      (!options.dryRun && (data.hasChanges === true || config.notifyNoChanges));

    if (shouldEmail && config.alertEmail) {
      var subjectPrefix =
        code !== 200 || data.safetyBlocked
          ? '[WeWIN EXAM · CẢNH BÁO] '
          : options.dryRun
            ? '[WeWIN EXAM · Dry-run] '
            : '[WeWIN EXAM · Đồng bộ] ';
      var subject =
        subjectPrefix +
        (data.safetyBlocked
          ? 'Bị chặn bởi ngưỡng an toàn'
          : code !== 200
            ? 'Đồng bộ thất bại (HTTP ' + code + ')'
            : data.hasChanges
              ? 'Đã cập nhật lớp & học viên'
              : hasWarnings
                ? 'Có cảnh báo dữ liệu trên Sheet'
                : 'Không có thay đổi');
      MailApp.sendEmail(config.alertEmail, subject, summaryText);
    }

    if (options.interactive) {
      SpreadsheetApp.getUi().alert(
        options.dryRun ? 'Kết quả xem trước (Dry-run)' : code === 200 ? 'Đồng bộ thành công' : 'Đồng bộ bị chặn / lỗi',
        summaryText.slice(0, 1800),
        SpreadsheetApp.getUi().ButtonSet.OK
      );
    }
  } catch (error) {
    var errMsg = String(error && error.message ? error.message : error);
    appendSyncLog_(options, 0, { status: 'failed', message: errMsg }, errMsg);
    try {
      var email = (config && config.alertEmail) || EXAM_SYNC_DEFAULTS_.ALERT_EMAIL;
      if (email) {
        MailApp.sendEmail(
          email,
          '[WeWIN EXAM · LỖI ĐỒNG BỘ] Không thể đồng bộ danh sách lớp/học viên',
          'Thời gian: ' + formatVnTime_(new Date()) + '\nChế độ: ' + options.triggerSource + '\n\nChi tiết lỗi:\n' + errMsg
        );
      }
    } catch (mailErr) {
      Logger.log('Không gửi được email cảnh báo: ' + mailErr);
    }
    if (options.interactive) {
      SpreadsheetApp.getUi().alert('Lỗi đồng bộ EXAM', errMsg, SpreadsheetApp.getUi().ButtonSet.OK);
    }
    throw error;
  }
}

function formatVnTime_(date) {
  return Utilities.formatDate(date, 'Asia/Ho_Chi_Minh', 'dd/MM/yyyy HH:mm:ss');
}

function formatSyncReport_(data, options, httpCode) {
  var c = data.counts || {};
  var d = data.details || {};
  var w = data.warnings || {};
  var lines = [];
  lines.push('Thời gian: ' + formatVnTime_(new Date()) + ' (GMT+7)');
  lines.push('Chế độ: ' + (options.dryRun ? 'XEM TRƯỚC (Dry-run)' : options.force ? 'ĐỒNG BỘ BẮT BUỘC (Force)' : 'ĐỒNG BỘ THẬT') + ' · Nguồn: ' + options.triggerSource);
  lines.push('Kết quả: HTTP ' + httpCode + ' · Trạng thái: ' + (data.status || (httpCode === 200 ? 'completed' : 'error')));
  if (data.message) lines.push('Thông báo: ' + data.message);

  if (data.safetyReasons && data.safetyReasons.length) {
    lines.push('');
    lines.push('LÝ DO BỊ CHẶN NGƯỠNG AN TOÀN:');
    for (var s = 0; s < data.safetyReasons.length; s++) lines.push('- ' + data.safetyReasons[s]);
  }

  lines.push('');
  lines.push('TỔNG QUAN:');
  lines.push('- Dòng đọc từ 2 Sheet: ' + (c.rowsReceived || 0) + ' (hợp lệ: ' + (c.validRows || 0) + ', lỗi: ' + (c.invalidRows || 0) + ')');
  lines.push('- Tổng số lớp trên Sheet: ' + (c.sheetClasses || 0) + ' · Tổng số học viên: ' + (c.sheetStudents || 0));
  lines.push('- Lớp tạo mới: ' + (c.classesCreated || 0) + ' · Lớp cũ được gắn mã lớp: ' + (c.classesAttachedCode || 0) + ' · Đổi tên: ' + (c.classesRenamed || 0) + ' · Khôi phục: ' + (c.classesRestored || 0));
  lines.push('- Học viên tạo mới (mật khẩu 123): ' + (c.studentsCreated || 0));
  lines.push('- Học viên cập nhật tên: ' + (c.studentsUpdatedNickname || 0) + ' · Mở lại tài khoản: ' + (c.studentsReactivated || 0) + ' · Khóa tài khoản (nghỉ): ' + (c.studentsDeactivated || 0));
  lines.push('- Ghi danh vào lớp: +' + (c.enrollmentsAdded || 0) + ' / gỡ khỏi lớp: -' + (c.enrollmentsRemoved || 0));
  lines.push('- Phân công Giáo viên / Trợ giảng: cập nhật ' + (c.classStaffUpdated || 0) + ' lớp' + (c.missingStaff ? ' · Chưa có tài khoản trên web: ' + c.missingStaff + ' người' : ''));
  if (c.managedClassesEmptied) {
    lines.push('- Lớp có mã nhưng không còn trên Sheet (đã rút HV, giữ lớp): ' + c.managedClassesEmptied);
  }
  if (c.unmatchedWebClassesWithoutCode) {
    lines.push('- Lớp trên web chưa có mã lớp & không trùng tên Sheet (giữ nguyên): ' + c.unmatchedWebClassesWithoutCode);
  }

  appendListSection_(lines, 'CẦN TẠO TÀI KHOẢN GIÁO VIÊN / TRỢ GIẢNG TRÊN WEB', w.missingStaff, function (x) {
    var roleText = (x.roles || []).join(' & ');
    var note =
      x.reason === 'INACTIVE_ACCOUNT'
        ? 'tài khoản đang bị khóa, cần mở lại'
        : x.suggestedUsername
          ? 'gợi ý tên đăng nhập: ' + x.suggestedUsername + ', mật khẩu: 123'
          : 'cần tạo tài khoản giáo viên';
    return x.name + ' (' + roleText + ') — ' + note + ' · Lớp: ' + (x.classes || []).join(', ');
  });
  appendListSection_(lines, 'CẢNH BÁO — Trùng họ tên tài khoản giáo viên trên web', w.ambiguousStaff, function (x) {
    return x.name + ' (' + x.classLabel + ') trùng giữa các tài khoản: ' + (x.usernames || []).join(', ');
  });
  appendListSection_(lines, 'Lớp được cập nhật phân công Giáo viên / Trợ giảng', d.classStaffUpdated, function (x) {
    var parts = [];
    if (x.leadTeacher) parts.push('GV chính: ' + x.leadTeacher);
    if (x.coTeachers && x.coTeachers.length) parts.push('GV đồng giảng: ' + x.coTeachers.join(', '));
    if (x.assistants && x.assistants.length) parts.push('Trợ giảng: ' + x.assistants.join(', '));
    return x.classCode + ' · ' + x.className + ' → ' + (parts.join(' | ') || 'Chưa phân công');
  });

  appendListSection_(lines, 'Lớp cũ được gắn mã lớp', d.classesAttachedCode, function (x) {
    return x.classCode + ' · ' + x.name;
  });
  appendListSection_(lines, 'Lớp tạo mới', d.classesCreated, function (x) {
    return x.classCode + ' · ' + x.name;
  });
  appendListSection_(lines, 'Lớp trên web chưa có mã lớp (cần rà soát nếu trùng lớp thật)', d.unmatchedWebClassesWithoutCode, function (x) {
    return String(x);
  });
  appendListSection_(lines, 'Học viên tạo mới', d.studentsCreated, function (x) {
    return x.username + ' · ' + x.nickname;
  });
  appendListSection_(lines, 'Học viên bị khóa (không còn trên 2 Sheet)', d.studentsDeactivated, function (x) {
    return x.username + ' · ' + x.nickname;
  });
  appendListSection_(lines, 'Học viên mở lại tài khoản', d.studentsReactivated, function (x) {
    return x.username + ' · ' + x.nickname;
  });
  appendListSection_(lines, 'CẢNH BÁO — Dòng lỗi trên Sheet', w.invalidRows, function (x) {
    return (x.source || '').toUpperCase() + ' dòng ' + x.rowNumber + ': ' + x.reason + ' (' + (x.username || '?') + ' / ' + (x.classCode || '?') + ')';
  });
  appendListSection_(lines, 'CẢNH BÁO — Mã lớp trùng với nhiều tên khác nhau', w.conflictingClassCodes, function (x) {
    return x.classCode + ': giữ "' + x.keptName + '", khác với "' + x.otherName + '" (' + (x.source || '').toUpperCase() + ' dòng ' + x.rowNumber + ')';
  });
  appendListSection_(lines, 'CẢNH BÁO — Mã HV trùng tài khoản giáo viên/admin (đã bỏ qua)', w.roleConflicts, function (x) {
    return x.username + ' (role hiện tại: ' + x.existingRole + ')';
  });

  return lines.join('\n');
}

function appendListSection_(lines, title, items, formatFn) {
  if (!items || !items.length) return;
  lines.push('');
  lines.push(title + ' (' + items.length + '):');
  var limit = Math.min(items.length, 30);
  for (var i = 0; i < limit; i++) {
    lines.push('  - ' + formatFn(items[i]));
  }
  if (items.length > limit) {
    lines.push('  ... và ' + (items.length - limit) + ' mục khác.');
  }
}

function appendSyncLog_(options, httpCode, data, summaryText) {
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss) return;
    var sheet = ss.getSheetByName(EXAM_SYNC_DEFAULTS_.LOG_TAB_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(EXAM_SYNC_DEFAULTS_.LOG_TAB_NAME);
      sheet.appendRow([
        'Thời gian (GMT+7)',
        'Nguồn',
        'Dry-run',
        'HTTP',
        'Trạng thái',
        'Lớp (+mới / gắn mã)',
        'HV (+mới / khóa / mở lại)',
        'Ghi danh (+ / -)',
        'Dòng lỗi Sheet',
        'Chi tiết',
      ]);
      sheet.setFrozenRows(1);
    }
    var c = (data && data.counts) || {};
    sheet.insertRowAfter(1);
    sheet.getRange(2, 1, 1, 10).setValues([
      [
        formatVnTime_(new Date()),
        options.triggerSource,
        options.dryRun ? 'YES' : 'NO',
        httpCode,
        (data && data.status) || (httpCode === 200 ? 'completed' : 'failed'),
        '+' + (c.classesCreated || 0) + ' / ' + (c.classesAttachedCode || 0),
        '+' + (c.studentsCreated || 0) + ' / -' + (c.studentsDeactivated || 0) + ' / +' + (c.studentsReactivated || 0),
        '+' + (c.enrollmentsAdded || 0) + ' / -' + (c.enrollmentsRemoved || 0),
        c.invalidRows || 0,
        summaryText.slice(0, 45000),
      ],
    ]);
  } catch (logErr) {
    Logger.log('Không ghi được tab _ExamSyncLog: ' + logErr);
  }
}
