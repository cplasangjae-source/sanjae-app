/* 산재 사건 진행 관리 - 구글 드라이브 저장소 (사용자 본인 계정으로만 실행됨)
 * 데이터는 내 드라이브의 '산재사건관리 앱 데이터' 폴더 안 sanjae-data.json 에 저장됩니다.
 * 접속 비밀번호를 잊었을 때: 이 편집기에서 resetPassword 함수를 선택해 실행하면 비밀번호가 초기화됩니다. */
var PROP = PropertiesService.getScriptProperties();
var FOLDER_NAME = '산재사건관리 앱 데이터';
var FILE_NAME = 'sanjae-data.json';
/* 자동 백업 폴더: 비워 두면 내 드라이브에 '산재사건관리 자동백업' 폴더를 자동으로 만들어 그 안에 백업 파일을 저장합니다.
 * 이미 쓰는 폴더가 있으면 그 폴더 주소(.../folders/여기)의 긴 글자를 아래 따옴표 안에 넣으세요. */
var BACKUP_FOLDER_ID = '';
var BACKUP_FOLDER_NAME = '산재사건관리 자동백업';

function doGet() { return ContentService.createTextOutput('ok'); }

function doPost(e) {
  var out;
  try { out = handle(JSON.parse(e.postData.contents)); }
  catch (err) { out = { ok: false, error: String((err && err.message) || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function hashPw_(pw, salt) {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + pw, Utilities.Charset.UTF_8));
}

function resetPassword() {
  PROP.deleteProperty('h'); PROP.deleteProperty('s'); PROP.deleteProperty('fails'); PROP.deleteProperty('lockUntil');
}

function dataFile_() {
  var id = PROP.getProperty('fid');
  if (id) { try { return DriveApp.getFileById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  var folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
  var f = folder.createFile(FILE_NAME, '{}', 'application/json');
  PROP.setProperty('fid', f.getId());
  return f;
}
function backupFolder_() {
  var id = BACKUP_FOLDER_ID || PROP.getProperty('bfid');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(BACKUP_FOLDER_NAME);
  var f = it.hasNext() ? it.next() : DriveApp.createFolder(BACKUP_FOLDER_NAME);
  PROP.setProperty('bfid', f.getId());
  return f;
}
function readDocs_() {
  var s = dataFile_().getBlob().getDataAsString();
  if (!s || !s.trim()) return {};
  var o = JSON.parse(s);
  if (!o || typeof o !== 'object') throw new Error('data');
  return o;
}
function writeDocs_(docs) { dataFile_().setContent(JSON.stringify(docs)); }

function handle(req) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  var failed = false;
  try {
    var a = req.a;
    if (a === 'status') return { ok: true, inited: !!PROP.getProperty('h') };
    if (a === 'init') {
      if (PROP.getProperty('h')) return { ok: false, error: 'already' };
      if (!req.pw || String(req.pw).length < 8) return { ok: false, error: 'short' };
      var salt = Utilities.getUuid();
      PROP.setProperty('s', salt);
      PROP.setProperty('h', hashPw_(String(req.pw), salt));
      return { ok: true };
    }
    if (Date.now() < Number(PROP.getProperty('lockUntil') || 0)) return { ok: false, error: 'locked' };
    if (!PROP.getProperty('h') || hashPw_(String(req.pw || ''), PROP.getProperty('s')) !== PROP.getProperty('h')) {
      var f = Number(PROP.getProperty('fails') || 0) + 1;
      PROP.setProperty('fails', String(f));
      if (f >= 8) { PROP.setProperty('lockUntil', String(Date.now() + 10 * 60 * 1000)); PROP.setProperty('fails', '0'); }
      failed = true;
      return { ok: false, error: 'auth' };
    }
    PROP.setProperty('fails', '0');
    if (a === 'auth') return { ok: true };
    if (a === 'get') return { ok: true, docs: readDocs_() };
    if (a === 'ops') {
      var docs = readDocs_(), changed = false;
      (req.ops || []).forEach(function (op) {
        if (!op || !op.id) return;
        if (op.del) { if (docs[op.id] !== undefined) { delete docs[op.id]; changed = true; } return; }
        var old = docs[op.id];
        if (old && typeof old.u === 'number' && typeof op.set.u === 'number' && old.u > op.set.u) return;
        docs[op.id] = op.set; changed = true;
      });
      if (changed) writeDocs_(docs);
      return { ok: true, docs: docs };
    }
    if (a === 'backup') {
      backupFolder_().createFile(String(req.title), String(req.text), 'application/json');
      return { ok: true };
    }
    return { ok: false, error: 'bad' };
  } finally {
    lock.releaseLock();
    if (failed) Utilities.sleep(1500);
  }
}
