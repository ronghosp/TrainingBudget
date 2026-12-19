/**
 * ระบบงบอบรม (Training Want + Training Needs ตามนโยบาย) — รพ.ร้องกวาง
 * VERSION 2.2.0 — หน้าเว็บบน GitHub Pages + GAS เป็น JSON API (doPost)
 * (เดิม 2.1.0) — ต่อยอดจากระบบ Training Want เดิม (ใช้ชีต Config / Log เดิมต่อได้เลย)
 * Login: Gmail + OTP ทางอีเมล → จำเครื่อง 30 วัน → PIN 6 หลัก ทุก 8 ชั่วโมง
 * วิธีติดตั้ง: ดู README.md
 */
const VERSION = '2.2.2';   // 2.2.2: ส่งเมลในชื่อ noreply@pscloudlab.com · 2.2.1: ส่ง log OTP เข้า OTP Monitor
const TZ = 'Asia/Bangkok';

/* ======================= SCHEMA ======================= */
const S = {
  Config:  {h:['หน่วยงาน','วงเงิน'], k:['dept','budget']},
  Log:     {h:['id','บันทึกเมื่อ','วันที่เบิก','หน่วยงาน','ชื่อผู้เบิก','งบที่ใช้','รายการ/หลักสูตร','หมายเหตุ','ผู้บันทึก','สถานะ','เหตุผลยกเลิก/เกินวงเงิน','แก้ไขโดย','แก้ไขเมื่อ'],
            k:['id','ts','date','dept','name','amount','item','note','by','status','reason','editedBy','editedAt']},
  Groups:  {h:['กลุ่มงาน'], k:['name']},
  Plan:    {h:['id','กลุ่มงาน','หลักสูตร','ระยะเวลา','จำนวนคน','งบตามแผน','หมายเหตุ'], k:['id','group','course','duration','people','cost','note']},
  Needs:   {h:['id','บันทึกเมื่อ','ประเภท','planId','กลุ่มงาน','หลักสูตร','ผู้เข้าอบรม','วันที่ไป','วันที่กลับ','วันลาอบรม/คน','รูปแบบ','ผู้จัด/สถานที่','เลขที่หนังสือ',
                'ค่าลงทะเบียน','ค่าเบี้ยเลี้ยง','ค่าที่พัก','ค่าพาหนะ','อื่นๆ','รวม','เหตุผลนอกแผน','ผู้อนุมัติ','วันที่อนุมัติ','หมายเหตุ','ผู้บันทึก','สถานะ','หมายเหตุสถานะ','แก้ไขโดย','แก้ไขเมื่อ'],
            k:['id','ts','kind','planId','group','course','names','from','to','days','mode','org','doc',
               'reg','allow','hotel','travel','other','total','offReason','approver','approveDate','note','by','status','statusNote','editedBy','editedAt']},
  Users:   {h:['อีเมล','ชื่อ','บทบาท','ใช้งาน','pinHash','pinSalt','pinFail','pinSetAt'], k:['email','name','role','active','pinHash','pinSalt','pinFail','pinSetAt']},
  Devices: {h:['tokenHash','อีเมล','จำเครื่องถึง(ms)','PIN ถึง(ms)','OTP ยืนยันเมื่อ(ms)','สร้างเมื่อ','ใช้ล่าสุด'], k:['tokenHash','email','deviceUntil','sessionUntil','otpAt','created','lastUsed']},
  AuditLog:{h:['เวลา','ผู้ใช้','การกระทำ','รายละเอียด'], k:['ts','email','action','detail']}
};
const TEXT_COLS = {Log:['date'], Needs:['from','to','approveDate'], Plan:['id']};
const DT_KEYS = ['ts','editedAt','created','lastUsed','pinSetAt'];
const COST_KEYS = ['reg','allow','hotel','travel','other'];
const ACTIVE = 'ใช้งาน', CANCELLED = 'ยกเลิก';

const DEFAULT_BUDGETS = [
  ['ทันตกรรม',27000],['กายภาพ',9000],['ห้องคลอด',18000],['จิตเวช',9000],['แผนไทย',9000],['เภสัช',36000],['IPD',45000],['OPD',18000],['ER',27000],
  ['ปฐมภูมิ',36000],['ประกัน',18000],['Lab+xray',18000],['back office+ โภชนากร',36000],['IC+ฝ่ายการ',9000],['แพทย์',18000],['ผู้เกษียณ',20000]];
// แผนอบรมตามนโยบาย ปี 2570 (นำเข้าจากไฟล์ Excel ชีต "นโยบาย") : [กลุ่มงาน, หลักสูตร, ระยะเวลา, คน, งบ, หมายเหตุ]
const DEFAULT_PLAN = [
  ["กลุ่มการพยาบาล", "การเลี้ยงลูกด้วยนมแม่", "20 ชั่วโมง (3วัน)", 3, 12000, "ศิริขวัญ วิไลวรรณ ทิพวรรณ(4000/คน)"],
  ["กลุ่มการพยาบาล", "การเลี้ยงลูกด้วยนมแม่", "10 ชั่วโมง (2วัน)", 4, 8000, "จินนา วรรณจักร ศิริยากรณ์ ณัฐธิดา(2000/คน)"],
  ["กลุ่มการพยาบาล", "การต่อรองและเจรจาไกล่เกลี่ย", "3 วัน", 2, 12000, "ยุพดี ward สายรุ้ง  er"],
  ["กลุ่มการพยาบาล", "การพยาบาลผู้ป่วยวิกฤติ", "1-2 สัปดาห์", 14, 0, "ward ฝึก รพ แพร่ ครั้งละ 2 คน"],
  ["กลุ่มการพยาบาล", "การบริหารการพยาบาล", "1-2 สัปดาห์", 4, 40000, "พี่สายรุ้ง พี่ลิดา พี่ยุพดี พี่แหม่ม คนละ 10000 **ถ้ามีหลักสูตร"],
  ["กลุ่มการพยาบาล", "Case Manager", "4 เดือน", 1, 0, "OPD NCD"],
  ["กลุ่มการพยาบาล", "หลักสูตรฝึกอบรมการพยาบาลเฉพาะทาง สาขาการพยาบาลเวชปฏิบัติฉุกเฉิน", "4 เดือน", 1, 65000, "ER น้องแจ๊บ หรือ น้องใหญ่ หรือ น้องส้ม"],
  ["กลุ่มการพยาบาล", "การพยาบาลผู้ป่วยโรคหลอดเลือดสมอง(stroke)", "3วัน", 1, 10000, "ER"],
  ["กลุ่มการพยาบาล", "การดูแลผู้ป่วยฉุกเฉิน", "5วัน", 1, 12000, "ER 1 คน"],
  ["กลุ่มการพยาบาล", "การประชุมวิชาการ/อบรมฟื้นฟูวิชาการเวชปฏิบัติทั่วไป (การรักษาโรคเบื้องต้น) ประจำปี 2570", "5 วัน", 1, 2800, "OPD (online)"],
  ["งานคุณภาพ", "หลักสูตร E-learning EL016 การจัดการระบบบำบัดน้ำเสียในโรงพยาบาล อัตราค่าธรรมเนียม 1,399 บาท /ต่อ 1 หลักสูตร / ต่อ 1 account พร้อมรับใบประกาศนียบัตรออนไลน์เมื่อเรียนจบ", "เรียนรู้ได้ต่อเนื่องในระยะเวลา 60 วัน นับจากวันล๊อคอิน", 1, 1399, "ENV พี่แอน"],
  ["งานคุณภาพ", "HA501 การนํามาตรฐานสู่การปฏิบัติ (Standard Implementation)", "", 4, 40000, "หัวหน้าศูนย์คุณภาพ, PCT , RM, PTC(4x4,500=18,000)"],
  ["งานคุณภาพ", "การพัฒนาคุณภาพโรงพยาบาล", "", 8, 0, "ทีมนำสำคัญ ไม่มีค่าลงทะเบียน (สสจ.จัด)"],
  ["กลุ่มงานเทคนิคการแพทย์และรังสีวิทยา", "หลักสูตรผู้ตรวจประเมินมาตรฐานห้องปฏิบัติการทางการแพทย์ กระทรวงสาธารณสุข (MOPH) และรังสีวินิจฉัย และสอบขึ้นทะเบียนผู้ตรวจประเมิน", "3 วัน", 2, 16000, "นักเทคนิคการแพทย์ 1 นักรังสี 1 (8000/คน)"],
  ["กลุ่มงานเทคนิคการแพทย์และรังสีวิทยา", "หลักสูตรทางธนาคารเลือด", "5 วัน", 1, 12000, "ลงทะเบียน 5000 บาท"],
  ["กลุ่มงานเทคนิคการแพทย์และรังสีวิทยา", "การตรวจสารน้ำในร่างกาย และ cell morphology", "5 วัน", 1, 0, "ลงทะเบียน 5000 บาท"],
  ["กลุ่มงานบริการด้านปฐมภูมิและองค์รวม", "ผู้บริหารทางการพยาบาล", "4 เดือน", 1, 0, "ทัศนีย์ (วิทยาลัยพยาบาลแพร่)"],
  ["กลุ่มงานบริการด้านปฐมภูมิและองค์รวม", "การประชุมวิชาการ/อบรมฟื้นฟูวิชาการเวชปฏิบัติทั่วไป (การรักษาโรคเบื้องต้น) ประจำปี 2570", "5 วัน", 2, 5600, "สำราญ องุ่น (2*2800) online"],
  ["กลุ่มงานบริการด้านปฐมภูมิและองค์รวม", "อบรมการดูแลผู้ป่วยประคับประคอง ประจำปี 2570", "3 - 5 วัน", 1, 2000, "องุ่น"],
  ["กลุ่มงานบริการด้านปฐมภูมิและองค์รวม", "การอบรมนมแม่ประจำปี 2570 (ออนไลน์)", "2 วัน", 2, 3000, "จินตนา ปิยฉัตร (2*1500= 3,000)"],
  ["กลุ่มงานการแพทย์แผนไทยและการแพทย์ทางเลือก", "การดูแลผู้ป่วยระยะกลางโรคหลอดเลือดสมองด้วยการแพทย์แผนไทยแบบบูรณาการ", "4 วัน", 1, 12000, "แพทย์แผนไทย 1 คน"],
  ["กลุ่มงานการแพทย์แผนไทยและการแพทย์ทางเลือก", "ตอกเส้นล้านนา", "4 วัน", 1, 0, "แพทย์์แผนไทย 1 คน"],
  ["กลุ่มงานการแพทย์แผนไทยและการแพทย์ทางเลือก", "พัฒนาศักยภาพแพทย์แผนไทย", "2 วัน", 3, 0, "จัดโดยสสจ.แพร่"],
  ["กลุ่มงานเภสัชกรรมและคุ้มครองผู้บริโภค", "การฝึกอบรมหลักสูตรการบริบาลทางเภสัชกรรม สาขาจิตเวช โรงพยาบาลสวนปรุง", "4 เดือน", 1, 37000, "ลงทะเบียน 25000 บาท"],
  ["กลุ่มงานทันตกรรม", "หลักสูตรปริทันตวิทยา", "PG 1 ปี/ป.โท 2 ปี", 1, 0, "ใช้งบส่วนตัว"],
  ["กลุ่มงานทันตกรรม", "อบรมระยะสั้น (ทันตกรรมผู้สูงอายุ) แขนงวิชาทันตกรรมผู้สูงอายุและผู้มีความต้องการพิเศษ คณะทันตแพทยศาสตร์ ม.ขอนแก่น", "4 เดือน", 1, 55000, "ลงทะเบียน 40,000"],
  ["กลุ่มงานทันตกรรม", "ประกาศนียบัตรผู้ช่วยทันตแพทย์/ผู้ช่วยทันตแพทย์ชั้นสูง", "1-2 ปี", 1, 0, "ใช้งบส่วนตัว"],
  ["กลุ่มงานเวชกรรมฟื้นฟู", "อบรมเครื่องมือทางกายภาพบำบัด", "2 วัน", 3, 15000, "5000 / คน ตามพรบ เครื่องมือทางกายภาพบำบัด นักกายภาพบำบัดต้องอบรมขออนุญาตใช้เครื่องมือ ตามระเบียบ ภายใน 2 ปี"],
  ["กลุ่มงานเวชกรรมฟื้นฟู", "อบรมการตรวจประเมินเท้าสำหรับผู้ป่วยเบาหวาน", "5 วัน", 3, 0, "กายภาพ 1 แพทย์ 1 พยาบาล 1 :: เซลล์แจ้งว่า หากจะเครม ตัดรองเท้าเบาหวาน ผู้ตรวจต้องผ่านการอบรมตรวจเท้า (บริษัทยินดีสนับสนุนค่าใช้จ่ายให้)"],
  ["กลุ่มงานประกันสุขภาพ และสุขภาพดิจิทัล", "อบรมรหัสโรคและหัตถการ   Basic ICD", "3 วัน", 2, 24000, "คณะกรรมการเวชระเบียน 2 คน  12000 /คน"],
  ["กลุ่มงานประกันสุขภาพ และสุขภาพดิจิทัล", "อบรมรหัสโรคและหัตถการ   Advance ICD", "3 วัน", 1, 12000, "คณะกรรมการเวชระเบียน 1 คน  12000 /คน"],
  ["กลุ่มงานประกันสุขภาพ และสุขภาพดิจิทัล", "อบรม FortiGate Next-Gen. Firewall", "2 วัน", 1, 15000, "พี่เยี่ยม"],
  ["กลุ่มงานสุขภาพจิตและยาเสพติด", "หลักสูตรการบำบัดรักษาผู้ใช้ยาและสารเสพติดสำหรับพยาบาลวิชาชีพ", "5 วัน", 1, 0, "อาจขอใช้งบโครงการยาเสพติดของ สสจ.ได้"],
  ["กลุ่มงานสุขภาพจิตและยาเสพติด", "ประชุมวิชาการชมรมพยาบาลจิตเวชและยาเสพติด ปี 2570", "3 วัน", 1, 0, ""],
  ["กลุ่มงานสุขภาพจิตและยาเสพติด", "หลักสูตรเวชศาสตร์สารเสพติดสำหรับพยาบาล", "10 วัน", 1, 0, "พี่แหม่ม (อาจขอใช้งบโครงการยาเสพติดของ สสจ.ได้)"]
];

/* ======================= SETUP (รันครั้งเดียว) ======================= */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(S).forEach(n => {
    let sh = ss.getSheetByName(n);
    if (!sh) { sh = ss.insertSheet(n); sh.getRange(1,1,1,S[n].h.length).setValues([S[n].h]); sh.setFrozenRows(1); }
    else if (sh.getLastColumn() < S[n].h.length) sh.getRange(1,1,1,S[n].h.length).setValues([S[n].h]);  // เติมหัวคอลัมน์ใหม่ (เช่น Log เดิม)
    (TEXT_COLS[n]||[]).forEach(k => { const c = S[n].k.indexOf(k)+1; sh.getRange(1,c,sh.getMaxRows(),1).setNumberFormat('@'); });
  });
  if (!rows_('Config').length) append_('Config', DEFAULT_BUDGETS.map(([dept,budget])=>({dept,budget})));
  if (!rows_('Plan').length) {
    append_('Plan', DEFAULT_PLAN.map((r,i)=>({id:'P'+String(i+1).padStart(2,'0'),group:r[0],course:r[1],duration:r[2],people:r[3],cost:r[4],note:r[5]})));
  }
  if (!rows_('Groups').length) {
    const gs = []; DEFAULT_PLAN.forEach(r => { if (gs.indexOf(r[0])<0) gs.push(r[0]); });
    append_('Groups', gs.map(name=>({name})));
  }
  const owner = (Session.getEffectiveUser().getEmail()||'').toLowerCase();
  if (owner && !rows_('Users').length) append_('Users', [{email:owner,name:'ผู้ดูแลระบบ',role:'admin',active:true,pinFail:0}]);
  ['Devices','AuditLog','Users'].forEach(n => ss.getSheetByName(n).hideSheet());
  const p = PropertiesService.getScriptProperties();
  const def = {FY:'2570', DEVICE_DAYS:'30', PIN_HOURS:'8', PIN_MAX:'5'};
  Object.keys(def).forEach(k => { if (!p.getProperty(k)) p.setProperty(k, def[k]); });
  ['ADMIN_CODE','STAFF_CODE'].forEach(k => p.deleteProperty(k));   // ระบบรหัสผ่านเดิมเลิกใช้
  audit_(owner,'setup','ติดตั้ง/อัปเกรดเป็น v'+VERSION);
  return 'ติดตั้งเรียบร้อย — admin คนแรก: ' + owner;
}

function doGet() {   // เปิด URL ของ Apps Script ตรง ๆ ก็ยังใช้งานได้ (สำรอง)
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('ระบบงบอบรม ' + cfg_().FY)
    .addMetaTag('viewport','width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- JSON API สำหรับหน้าเว็บบน GitHub Pages ---------- */
function doPost(e) {
  const API = {getDashboard, requestOtp, verifyOtp, setPin, unlock, whoami, logout, forgetDevice, loadAll, getAudit,
    addWant, updateWant, addNeed, updateNeed, cancelEntry, restoreEntry, deleteEntry,
    savePlan, deletePlan, addGroup, renameGroup, deleteGroup, addDept, updateBudget, renameDept, deleteDept,
    addUser, updateUser, deleteUser, resetPin, saveSettings, forceLogoutAll};
  let out;
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!Object.prototype.hasOwnProperty.call(API, b.fn)) err_('ไม่รู้จักคำสั่ง');
    out = {ok:true, result: API[b.fn].apply(null, Array.isArray(b.args) ? b.args : [])};
  } catch (x) { out = {ok:false, error: String(x && x.message || x).replace(/^Error:\s*/,'')}; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ======================= SHEET HELPERS ======================= */
function sh_(n){ return SpreadsheetApp.getActiveSpreadsheet().getSheetByName(n); }
function rows_(n){
  const sh = sh_(n), K = S[n].k; if (!sh || sh.getLastRow()<2) return [];
  return sh.getRange(2,1,sh.getLastRow()-1,K.length).getValues().map((v,i)=>{
    const o = {_r:i+2}; K.forEach((k,j)=>o[k]= v[j] instanceof Date ? Utilities.formatDate(v[j],TZ, DT_KEYS.indexOf(k)>=0?'yyyy-MM-dd HH:mm:ss':'yyyy-MM-dd') : v[j]); return o;
  }).filter(o => o[K[0]] !== '' && o[K[0]] != null);
}
function toRow_(n,o){ return S[n].k.map(k => o[k]==null ? '' : o[k]); }
function append_(n, list){ if (!list.length) return; const sh=sh_(n); sh.getRange(sh.getLastRow()+1,1,list.length,S[n].k.length).setValues(list.map(o=>toRow_(n,o))); }
function write_(n,o){ sh_(n).getRange(o._r,1,1,S[n].k.length).setValues([toRow_(n,o)]); }
function delRow_(n,r){ sh_(n).deleteRow(r); }
function find_(n,k,v){ return rows_(n).find(o => String(o[k])===String(v)); }
function lock_(fn){ const l=LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }
function nowTxt_(){ return Utilities.formatDate(new Date(),TZ,'yyyy-MM-dd HH:mm:ss'); }
function audit_(email,action,detail){ try { append_('AuditLog',[{ts:nowTxt_(),email:email||'',action:action,detail:detail||''}]); } catch(e){} }
function sha_(s){ return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8).map(b=>('0'+(b&255).toString(16)).slice(-2)).join(''); }
function cfg_(){ const p=PropertiesService.getScriptProperties();
  return {FY:+p.getProperty('FY')||2570, DEVICE_DAYS:+p.getProperty('DEVICE_DAYS')||30, PIN_HOURS:+p.getProperty('PIN_HOURS')||8, PIN_MAX:+p.getProperty('PIN_MAX')||5}; }
function str_(v){ return String(v==null?'':v).trim(); }
function num_(v){ const n=Number(v); return isFinite(n)?n:0; }
function isDate_(s){ return /^\d{4}-\d{2}-\d{2}$/.test(s||''); }
function err_(m){ throw new Error(m); }

/* ======================= AUTH ======================= */
// รหัสข้อผิดพลาดพิเศษที่หน้าเว็บใช้ตัดสินใจ: AUTH_OTP (ต้องยืนยันอีเมลใหม่), AUTH_PIN (ต้องใส่ PIN)
function user_(email){ const u = find_('Users','email',str_(email).toLowerCase()); return u && (u.active===true || String(u.active).toUpperCase()==='TRUE') ? u : null; }
function device_(token){
  if (!token) return null;
  const d = find_('Devices','tokenHash',sha_(token));
  return d && Number(d.deviceUntil) > Date.now() ? d : null;
}
function auth_(token, roles){
  const d = device_(token); if (!d) err_('AUTH_OTP');
  const u = user_(d.email); if (!u) err_('AUTH_OTP');
  if (!u.pinHash || Number(d.sessionUntil) < Date.now()) err_('AUTH_PIN');
  if (roles && roles.indexOf(u.role)<0) err_('ไม่มีสิทธิ์ทำรายการนี้');
  return u;
}

function requestOtp(email){
  email = str_(email).toLowerCase();
  if (!/^[^@\s]+@gmail\.com$/.test(email)) err_('กรุณาใช้อีเมล @gmail.com');
  const u = user_(email); if (!u) err_('อีเมลนี้ยังไม่มีสิทธิ์ใช้งาน — ติดต่อ admin');
  const c = CacheService.getScriptCache();
  if (c.get('otpwait_'+email)) err_('เพิ่งส่ง OTP ไปแล้ว — รอ 1 นาทีก่อนขอใหม่');
  const code = String(Math.floor(100000 + Math.random()*900000));
  c.put('otp_'+email, JSON.stringify({h:sha_(code+email), tries:0}), 600);
  c.put('otpwait_'+email, '1', 60);
  otpSendEmail_({to:email, subject:'รหัส OTP ระบบงบอบรม รพ.ร้องกวาง: '+code,
    htmlBody:'<div style="font-family:Sarabun,Tahoma,sans-serif;font-size:16px">รหัส OTP สำหรับเข้าสู่ระบบงบอบรม โรงพยาบาลร้องกวาง<br><br><b style="font-size:28px;letter-spacing:6px">'+code+'</b><br><br>รหัสมีอายุ 10 นาที — หากคุณไม่ได้ขอรหัสนี้ ไม่ต้องดำเนินการใด ๆ</div>'});
  return {ok:true};
}

function verifyOtp(email, code, remember){
  email = str_(email).toLowerCase();
  const c = CacheService.getScriptCache(), raw = c.get('otp_'+email);
  if (!raw) err_('OTP หมดอายุ — กรุณาขอรหัสใหม่');
  const o = JSON.parse(raw);
  if (o.h !== sha_(str_(code)+email)) {
    o.tries++; if (o.tries>=5) { c.remove('otp_'+email); err_('OTP ผิดเกิน 5 ครั้ง — กรุณาขอรหัสใหม่'); }
    c.put('otp_'+email, JSON.stringify(o), 600); err_('OTP ไม่ถูกต้อง');
  }
  c.remove('otp_'+email);
  const u = user_(email); if (!u) err_('อีเมลนี้ยังไม่มีสิทธิ์ใช้งาน');
  const C = cfg_(), now = Date.now();
  const token = Utilities.getUuid().replace(/-/g,'') + Utilities.getUuid().replace(/-/g,'');
  return lock_(() => {
    cleanDevices_();
    append_('Devices',[{tokenHash:sha_(token), email:email, deviceUntil: now + (remember ? C.DEVICE_DAYS*864e5 : C.PIN_HOURS*36e5),
      sessionUntil:0, otpAt:now, created:nowTxt_(), lastUsed:nowTxt_()}]);
    if (Number(u.pinFail)) { u.pinFail = 0; write_('Users',u); }
    audit_(email,'login-otp', remember?'จำเครื่อง '+C.DEVICE_DAYS+' วัน':'ไม่จำเครื่อง');
    return {token:token, needPin: !u.pinHash};
  });
}

function setPin(token, pin){
  const d = device_(token); if (!d) err_('AUTH_OTP');
  const u = user_(d.email); if (!u) err_('AUTH_OTP');
  if (Date.now() - Number(d.otpAt) > 15*60e3) err_('AUTH_OTP');  // ตั้ง/เปลี่ยน PIN ได้ภายใน 15 นาทีหลังยืนยัน OTP เท่านั้น
  pin = str_(pin);
  if (!/^\d{6}$/.test(pin)) err_('PIN ต้องเป็นตัวเลข 6 หลัก');
  if (/^(\d)\1{5}$/.test(pin) || '0123456789'.indexOf(pin)>=0 || '9876543210'.indexOf(pin)>=0) err_('PIN ง่ายเกินไป (เช่น 111111, 123456)');
  return lock_(() => {
    const salt = Utilities.getUuid();
    u.pinSalt = salt; u.pinHash = sha_(salt+pin); u.pinFail = 0; u.pinSetAt = nowTxt_(); write_('Users',u);
    startSession_(d);
    audit_(u.email,'set-pin','');
    return whoami(token);
  });
}

function unlock(token, pin){
  const d = device_(token); if (!d) err_('AUTH_OTP');
  const u = user_(d.email); if (!u) err_('AUTH_OTP');
  if (!u.pinHash) err_('AUTH_OTP');
  const C = cfg_();
  return lock_(() => {
    if (sha_(u.pinSalt + str_(pin)) !== u.pinHash) {
      u.pinFail = num_(u.pinFail)+1; write_('Users',u);
      if (u.pinFail >= C.PIN_MAX) { removeDevicesOf_(u.email); audit_(u.email,'pin-lock','PIN ผิดครบ '+C.PIN_MAX+' ครั้ง'); err_('AUTH_OTP:PIN ผิดครบ '+C.PIN_MAX+' ครั้ง — กรุณายืนยันด้วย OTP ใหม่'); }
      err_('PIN ไม่ถูกต้อง (เหลือ '+(C.PIN_MAX-u.pinFail)+' ครั้ง)');
    }
    if (num_(u.pinFail)) { u.pinFail = 0; write_('Users',u); }
    startSession_(d);
    return whoami(token);
  });
}
function startSession_(d){
  d.sessionUntil = Math.min(Date.now() + cfg_().PIN_HOURS*36e5, Number(d.deviceUntil)); d.lastUsed = nowTxt_(); write_('Devices',d);
}

function whoami(token){
  const d = device_(token); if (!d) return {state:'none'};
  const u = user_(d.email); if (!u) return {state:'none'};
  const base = {email:u.email, name:u.name, role:u.role, deviceUntil:Number(d.deviceUntil), sessionUntil:Number(d.sessionUntil)};
  if (!u.pinHash) return Object.assign(base,{state: Date.now()-Number(d.otpAt) < 15*60e3 ? 'setpin' : 'none'});
  if (Number(d.sessionUntil) < Date.now()) return Object.assign(base,{state:'pin'});
  return Object.assign(base,{state:'ok'});
}
function logout(token){ const d=device_(token); if (d) lock_(()=>{ d.sessionUntil=0; write_('Devices',d); }); return {ok:true}; }
function forgetDevice(token){ const d=device_(token); if (d) lock_(()=>delRow_('Devices',d._r)); return {ok:true}; }
function removeDevicesOf_(email){ rows_('Devices').filter(d=>d.email===email).reverse().forEach(d=>delRow_('Devices',d._r)); }
function cleanDevices_(){ const now=Date.now(); rows_('Devices').filter(d=>Number(d.deviceUntil)<now).reverse().forEach(d=>delRow_('Devices',d._r)); }

/* ======================= DATA OUT ======================= */
function wantOut_(r){ return {id:r.id,type:'want',date:str_(r.date),dept:str_(r.dept),name:r.name,amount:num_(r.amount),item:r.item,note:r.note,by:r.by,status:r.status||ACTIVE,reason:r.reason,editedBy:r.editedBy}; }
function needOut_(r){
  const cost={}; COST_KEYS.forEach(k=>cost[k]=num_(r[k]));
  return {id:r.id,type:'need',kind:r.kind,planId:r.planId,group:r.group,course:r.course,names:str_(r.names).split(/\s*,\s*/).filter(String),
    from:str_(r.from),to:str_(r.to),days:num_(r.days),mode:r.mode,org:r.org,doc:r.doc,cost:cost,offReason:r.offReason,approver:r.approver,approveDate:str_(r.approveDate),
    note:r.note,by:r.by,status:r.status||ACTIVE,statusNote:r.statusNote,editedBy:r.editedBy};
}
function planOut_(r){ return {id:str_(r.id),group:r.group,course:r.course,duration:str_(r.duration),people:num_(r.people),cost:num_(r.cost),note:str_(r.note)}; }
function boot_(u){
  const C = cfg_();
  const out = {version:VERSION, me:{email:u.email,name:u.name,role:u.role}, fy:C.FY,
    groups: rows_('Groups').map(g=>str_(g.name)), plan: rows_('Plan').map(planOut_),
    depts: rows_('Config').map(r=>({dept:str_(r.dept),budget:num_(r.budget)})),
    entries: rows_('Log').map(wantOut_).concat(rows_('Needs').map(needOut_))};
  if (u.role==='admin'){
    out.settings = C;
    out.users = rows_('Users').map(x=>({email:x.email,name:x.name,role:x.role,active:x.active===true||String(x.active).toUpperCase()==='TRUE',hasPin:!!x.pinHash}));
  }
  return out;
}
function loadAll(token){ return boot_(auth_(token,['hr','admin'])); }
function getAudit(token){ auth_(token,['admin']); return rows_('AuditLog').slice(-500).reverse().map(a=>({ts:str_(a.ts),email:a.email,action:a.action,detail:a.detail})); }

/* ---------- สาธารณะ: dashboard (ไม่มีชื่อบุคคล) ---------- */
function getDashboard(){
  const C = cfg_(), want = rows_('Log').map(wantOut_).filter(e=>e.status===ACTIVE), need = rows_('Needs').map(needOut_).filter(e=>e.status===ACTIVE);
  const used = {}; want.forEach(e=>used[e.dept]=(used[e.dept]||0)+e.amount);
  const wantRows = rows_('Config').map(r=>{ const b=num_(r.budget),u=used[str_(r.dept)]||0; return {dept:str_(r.dept),budget:b,used:u,remain:b-u}; });
  const plan = rows_('Plan').map(planOut_), tot = e => COST_KEYS.reduce((s,k)=>s+e.cost[k],0);
  const needRows = rows_('Groups').map(g=>{
    g = str_(g.name); const items = plan.filter(p=>p.group===g), ne = need.filter(e=>e.group===g);
    return {group:g, plan:items.reduce((s,p)=>s+p.cost,0), courses:items.length,
      done: items.filter(p=>ne.some(e=>e.kind==='plan'&&e.planId===p.id)).length,
      inp: ne.filter(e=>e.kind==='plan').reduce((s,e)=>s+tot(e),0), off: ne.filter(e=>e.kind==='off').reduce((s,e)=>s+tot(e),0),
      days: ne.reduce((s,e)=>s+e.days*e.names.length,0)};
  });
  return {version:VERSION, fy:C.FY, wantRows:wantRows, needRows:needRows, updated:new Date().toISOString()};
}

/* ======================= TRAINING WANT ======================= */
function wantRemain_(dept, excludeId){
  const b = find_('Config','dept',dept); if (!b) err_('ไม่พบหน่วยงาน');
  const used = rows_('Log').filter(r=>str_(r.dept)===dept && (r.status||ACTIVE)===ACTIVE && r.id!==excludeId).reduce((s,r)=>s+num_(r.amount),0);
  return num_(b.budget) - used;
}
function checkWant_(u, e, excludeId){
  const amount = num_(e.amount);
  if (!str_(e.name)) err_('กรุณากรอกชื่อผู้เบิก');
  if (!isDate_(e.date)) err_('วันที่ไม่ถูกต้อง');
  if (!(amount>0)) err_('งบที่ใช้ต้องมากกว่า 0');
  const remain = wantRemain_(str_(e.dept), excludeId);
  let reason = '';
  if (amount > remain){
    if (u.role!=='admin') err_('เกินวงเงิน: คงเหลือ '+remain.toLocaleString('th-TH')+' บาท');
    if (!str_(e.overrideReason)) err_('เกินวงเงิน (คงเหลือ '+remain.toLocaleString('th-TH')+') — admin ต้องระบุเหตุผลการอนุมัติเกิน');
    reason = 'อนุมัติเกินวงเงิน: '+str_(e.overrideReason);
  }
  return {amount:amount, remain:remain, reason:reason};
}
function addWant(token, e){
  const u = auth_(token,['hr','admin']);
  return lock_(()=>{
    const c = checkWant_(u,e,null);
    const id = 'T'+Utilities.formatDate(new Date(),TZ,'yyMMddHHmmss')+Math.floor(Math.random()*90+10);
    append_('Log',[{id:id,ts:nowTxt_(),date:e.date,dept:str_(e.dept),name:str_(e.name),amount:c.amount,item:str_(e.item),note:str_(e.note),by:u.email,status:ACTIVE,reason:c.reason}]);
    audit_(u.email,'เพิ่ม Want',id+' '+e.dept+' '+c.amount);
    return {ok:true,id:id,remaining:c.remain-c.amount,data:boot_(u)};
  });
}
function updateWant(token, id, e){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const r = find_('Log','id',id); if (!r) err_('ไม่พบรายการ');
    const c = checkWant_(u,e,id);
    Object.assign(r,{date:e.date,dept:str_(e.dept),name:str_(e.name),amount:c.amount,item:str_(e.item),note:str_(e.note),reason:c.reason||r.reason,editedBy:u.email,editedAt:nowTxt_()});
    write_('Log',r); audit_(u.email,'แก้ไข Want',id+' → '+JSON.stringify(e));
    return {ok:true,data:boot_(u)};
  });
}

/* ======================= TRAINING NEEDS (นโยบาย) ======================= */
function buildNeed_(e){
  const n = {kind: e.kind==='off'?'off':'plan', names: (e.names||[]).map(str_).filter(String).join(', '),
    from:str_(e.from), to:str_(e.to), days:num_(e.days), mode:str_(e.mode)||'onsite', org:str_(e.org), doc:str_(e.doc), note:str_(e.note)};
  COST_KEYS.forEach(k=>{ const v=num_((e.cost||{})[k]); if (v<0) err_('ค่าใช้จ่ายติดลบไม่ได้'); n[k]=v; });
  n.total = COST_KEYS.reduce((s,k)=>s+n[k],0);
  if (n.kind==='plan'){
    const p = find_('Plan','id',e.planId); if (!p) err_('กรุณาเลือกหลักสูตรในแผน');
    n.planId = str_(p.id); n.group = p.group; n.course = p.course; n.offReason=''; n.approver=''; n.approveDate='';
  } else {
    n.planId=''; n.group=str_(e.group); n.course=str_(e.course); n.offReason=str_(e.offReason); n.approver=str_(e.approver); n.approveDate=str_(e.approveDate);
    if (!find_('Groups','name',n.group)) err_('ไม่พบกลุ่มงาน');
    if (!n.course) err_('กรุณากรอกชื่อหลักสูตร');
    if (!n.offReason) err_('นอกแผนต้องระบุเหตุผลความจำเป็น');
  }
  if (!n.names) err_('กรุณาใส่ผู้เข้าอบรมอย่างน้อย 1 คน');
  if (!isDate_(n.from) || !isDate_(n.to) || n.to < n.from) err_('วันที่ไป-กลับไม่ถูกต้อง');
  return n;
}
function addNeed(token, e){
  const u = auth_(token,['hr','admin']);
  return lock_(()=>{
    const n = buildNeed_(e);
    n.id = 'N'+Utilities.formatDate(new Date(),TZ,'yyMMddHHmmss')+Math.floor(Math.random()*90+10);
    n.ts = nowTxt_(); n.by = u.email; n.status = ACTIVE;
    append_('Needs',[n]); audit_(u.email,'เพิ่ม Needs',n.id+' '+n.course+' '+n.total);
    return {ok:true,id:n.id,total:n.total,data:boot_(u)};
  });
}
function updateNeed(token, id, e){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const r = find_('Needs','id',id); if (!r) err_('ไม่พบรายการ');
    Object.assign(r, buildNeed_(e), {editedBy:u.email, editedAt:nowTxt_()});
    write_('Needs',r); audit_(u.email,'แก้ไข Needs',id+' '+r.course+' รวม '+r.total);
    return {ok:true,data:boot_(u)};
  });
}

/* ---------- สถานะรายการ (ทั้ง 2 ประเภท) ---------- */
function entry_(id){ const w=find_('Log','id',id); if (w) return {n:'Log',r:w}; const x=find_('Needs','id',id); if (x) return {n:'Needs',r:x}; err_('ไม่พบรายการ'); }
function cancelEntry(token, id, reason){
  const u = auth_(token,['hr','admin']);
  if (!str_(reason)) err_('กรุณาระบุเหตุผลการยกเลิก');
  return lock_(()=>{
    const {n,r} = entry_(id);
    if ((r.status||ACTIVE)===CANCELLED) err_('รายการนี้ถูกยกเลิกแล้ว');
    r.status = CANCELLED; const f = n==='Log'?'reason':'statusNote';
    r[f] = (r[f]?r[f]+' | ':'')+'ยกเลิก: '+str_(reason)+' ('+u.email+')';
    write_(n,r); audit_(u.email,'ยกเลิก',id+' '+reason);
    return {ok:true,data:boot_(u)};
  });
}
function restoreEntry(token, id){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const {n,r} = entry_(id); r.status = ACTIVE; const f = n==='Log'?'reason':'statusNote';
    r[f] = (r[f]?r[f]+' | ':'')+'กู้คืนโดย '+u.email; write_(n,r); audit_(u.email,'กู้คืน',id);
    return {ok:true,data:boot_(u)};
  });
}
function deleteEntry(token, id){
  const u = auth_(token,['admin']);
  return lock_(()=>{ const {n,r} = entry_(id); audit_(u.email,'ลบถาวร',id+' '+JSON.stringify(toRow_(n,r))); delRow_(n,r._r); return {ok:true,data:boot_(u)}; });
}

/* ======================= ADMIN: แผน / กลุ่มงาน / หน่วยงาน ======================= */
function savePlan(token, id, p){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const v = {group:str_(p.group), course:str_(p.course), duration:str_(p.duration), people:num_(p.people), cost:num_(p.cost), note:str_(p.note)};
    if (!v.course) err_('กรุณากรอกชื่อหลักสูตร');
    if (!find_('Groups','name',v.group)) err_('ไม่พบกลุ่มงาน');
    if (id){
      const r = find_('Plan','id',id); if (!r) err_('ไม่พบหลักสูตร');
      Object.assign(r,v); write_('Plan',r);
      rows_('Needs').filter(x=>x.planId===id).forEach(x=>{ x.group=v.group; x.course=v.course; write_('Needs',x); });
      audit_(u.email,'แก้ไขแผน',id+' '+JSON.stringify(v));
    } else {
      const max = rows_('Plan').reduce((m,r)=>Math.max(m, Number(String(r.id).replace(/\D/g,''))||0),0);
      id = 'P'+String(max+1).padStart(2,'0'); append_('Plan',[Object.assign({id:id},v)]); audit_(u.email,'เพิ่มแผน',id+' '+v.course);
    }
    return {ok:true,id:id,data:boot_(u)};
  });
}
function deletePlan(token, id){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const n = rows_('Needs').filter(x=>x.planId===id).length;
    if (n) err_('มีรายการบันทึกอ้างอิงหลักสูตรนี้ '+n+' รายการ — แก้ไข/ย้ายรายการก่อน หรือแก้ชื่อหลักสูตรแทนการลบ');
    const r = find_('Plan','id',id); if (!r) err_('ไม่พบหลักสูตร');
    delRow_('Plan',r._r); audit_(u.email,'ลบแผน',id+' '+r.course); return {ok:true,data:boot_(u)};
  });
}
function addGroup(token, name){
  const u = auth_(token,['admin']); name = str_(name);
  return lock_(()=>{ if (!name || find_('Groups','name',name)) err_('ชื่อว่างหรือซ้ำ'); append_('Groups',[{name}]); audit_(u.email,'เพิ่มกลุ่มงาน',name); return {ok:true,data:boot_(u)}; });
}
function renameGroup(token, oldName, newName){
  const u = auth_(token,['admin']); newName = str_(newName);
  return lock_(()=>{
    const g = find_('Groups','name',oldName); if (!g) err_('ไม่พบกลุ่มงาน');
    if (!newName || find_('Groups','name',newName)) err_('ชื่อว่างหรือซ้ำ');
    g.name = newName; write_('Groups',g);
    rows_('Plan').filter(r=>r.group===oldName).forEach(r=>{ r.group=newName; write_('Plan',r); });
    rows_('Needs').filter(r=>r.group===oldName).forEach(r=>{ r.group=newName; write_('Needs',r); });
    audit_(u.email,'เปลี่ยนชื่อกลุ่มงาน',oldName+' → '+newName); return {ok:true,data:boot_(u)};
  });
}
function deleteGroup(token, name){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    if (rows_('Plan').some(r=>r.group===name) || rows_('Needs').some(r=>r.group===name)) err_('ลบไม่ได้: “'+name+'” ยังมีหลักสูตรหรือรายการบันทึกอยู่');
    const g = find_('Groups','name',name); if (!g) err_('ไม่พบกลุ่มงาน');
    delRow_('Groups',g._r); audit_(u.email,'ลบกลุ่มงาน',name); return {ok:true,data:boot_(u)};
  });
}
function addDept(token, dept, budget){
  const u = auth_(token,['admin']); dept = str_(dept); budget = Number(budget);
  return lock_(()=>{ if (!dept || !(budget>=0)) err_('ข้อมูลไม่ครบ'); if (find_('Config','dept',dept)) err_('มีหน่วยงานนี้แล้ว');
    append_('Config',[{dept,budget}]); audit_(u.email,'เพิ่มหน่วยงาน',dept+' '+budget); return {ok:true,data:boot_(u)}; });
}
function updateBudget(token, dept, budget){
  const u = auth_(token,['admin']); budget = Number(budget);
  return lock_(()=>{ if (!(budget>=0)) err_('วงเงินไม่ถูกต้อง'); const r = find_('Config','dept',dept); if (!r) err_('ไม่พบหน่วยงาน');
    const old=r.budget; r.budget=budget; write_('Config',r); audit_(u.email,'แก้วงเงิน',dept+' '+old+' → '+budget); return {ok:true,data:boot_(u)}; });
}
function renameDept(token, oldName, newName){
  const u = auth_(token,['admin']); newName = str_(newName);
  return lock_(()=>{
    const r = find_('Config','dept',oldName); if (!r) err_('ไม่พบหน่วยงาน');
    if (!newName || find_('Config','dept',newName)) err_('ชื่อว่างหรือซ้ำ');
    r.dept = newName; write_('Config',r);
    rows_('Log').filter(x=>str_(x.dept)===oldName).forEach(x=>{ x.dept=newName; write_('Log',x); });
    audit_(u.email,'เปลี่ยนชื่อหน่วยงาน',oldName+' → '+newName); return {ok:true,data:boot_(u)};
  });
}
function deleteDept(token, dept){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    if (rows_('Log').some(x=>str_(x.dept)===dept)) err_('ลบไม่ได้: “'+dept+'” มีรายการเบิกอยู่ (เปลี่ยนชื่อหรือตั้งวงเงิน 0 แทน)');
    const r = find_('Config','dept',dept); if (!r) err_('ไม่พบหน่วยงาน');
    delRow_('Config',r._r); audit_(u.email,'ลบหน่วยงาน',dept); return {ok:true,data:boot_(u)};
  });
}

/* ======================= ADMIN: ผู้ใช้ / ตั้งค่า ======================= */
function addUser(token, email, name, role){
  const u = auth_(token,['admin']); email = str_(email).toLowerCase();
  return lock_(()=>{
    if (!/^[^@\s]+@gmail\.com$/.test(email)) err_('ต้องเป็นอีเมล @gmail.com');
    if (find_('Users','email',email)) err_('มีอีเมลนี้แล้ว');
    append_('Users',[{email:email,name:str_(name)||email,role:role==='admin'?'admin':'hr',active:true,pinFail:0}]);
    audit_(u.email,'เพิ่มผู้ใช้',email+' '+role); return {ok:true,data:boot_(u)};
  });
}
function updateUser(token, email, field, value){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const r = find_('Users','email',email); if (!r) err_('ไม่พบผู้ใช้');
    const admins = () => rows_('Users').filter(x=>x.role==='admin' && (x.active===true||String(x.active).toUpperCase()==='TRUE'));
    if (field==='email'){
      value = str_(value).toLowerCase();
      if (!/^[^@\s]+@gmail\.com$/.test(value)) err_('ต้องเป็นอีเมล @gmail.com');
      if (find_('Users','email',value)) err_('อีเมลซ้ำ');
      rows_('Devices').filter(d=>d.email===r.email).forEach(d=>{ d.email=value; write_('Devices',d); });
      r.email = value;
    } else if (field==='name') r.name = str_(value);
    else if (field==='role' || field==='active'){
      if (field==='role') r.role = value==='admin'?'admin':'hr'; else r.active = !!value;
      write_('Users',r);
      if (!admins().length){ if (field==='role') r.role='admin'; else r.active=true; write_('Users',r); err_('ต้องมี admin ที่ใช้งานอย่างน้อย 1 คน'); }
      if (field==='active' && !value) removeDevicesOf_(r.email);
    } else err_('field ไม่ถูกต้อง');
    write_('Users',r); audit_(u.email,'แก้ผู้ใช้',email+' '+field+' → '+value);
    return {ok:true,data:boot_(u)};
  });
}
function deleteUser(token, email){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    if (email===u.email) err_('ลบบัญชีตัวเองไม่ได้');
    const r = find_('Users','email',email); if (!r) err_('ไม่พบผู้ใช้');
    removeDevicesOf_(email); delRow_('Users', find_('Users','email',email)._r); audit_(u.email,'ลบผู้ใช้',email);
    return {ok:true,data:boot_(u)};
  });
}
function resetPin(token, email){
  const u = auth_(token,['admin']);
  return lock_(()=>{
    const r = find_('Users','email',email); if (!r) err_('ไม่พบผู้ใช้');
    r.pinHash=''; r.pinSalt=''; r.pinFail=0; write_('Users',r); removeDevicesOf_(email);
    audit_(u.email,'รีเซ็ต PIN',email); return {ok:true,data:boot_(u)};
  });
}
function saveSettings(token, s){
  const u = auth_(token,['admin']);
  const fy=Number(s.FY), d=Number(s.DEVICE_DAYS), h=Number(s.PIN_HOURS), m=Number(s.PIN_MAX);
  if (!(fy>2500) || !(d>=1&&d<=90) || !(h>=1&&h<=24) || !(m>=3&&m<=10)) err_('ค่าไม่ถูกต้อง (จำเครื่อง 1–90 วัน, PIN 1–24 ชม., ผิดได้ 3–10 ครั้ง)');
  PropertiesService.getScriptProperties().setProperties({FY:String(fy),DEVICE_DAYS:String(d),PIN_HOURS:String(h),PIN_MAX:String(m)});
  audit_(u.email,'ตั้งค่า',JSON.stringify({fy,d,h,m}));
  return {ok:true,data:boot_(u)};
}
function forceLogoutAll(token){
  const u = auth_(token,['admin']);
  return lock_(()=>{ const sh=sh_('Devices'); if (sh.getLastRow()>1) sh.deleteRows(2, sh.getLastRow()-1); audit_(u.email,'บังคับออกจากระบบทุกเครื่อง',''); return {ok:true}; });
}

/* ===== OTP Monitor v1 — บันทึกการส่ง OTP ลงชีต "OTP Monitor" (ชีตเปิดได้เฉพาะเจ้าของ) =====
 * ใช้ otpSendEmail_(...) แทน MailApp.sendEmail(...) เฉพาะจุดที่ส่งรหัส OTP (อาร์กิวเมนต์เหมือนกันทุกอย่าง)
 * ถ้าบันทึก log ไม่สำเร็จ OTP ยังส่งตามปกติ · หลังวางโค้ดครั้งแรก ให้รัน otpMonitorTest 1 ครั้งเพื่อกดอนุญาตสิทธิ์ */
const OTP_MON = { sheetId: '1gNdu-DP1LwM6Kui4dQOPzCvQBOvHOSagKPGkVmsxLZw', app: 'TrainingBudget' };
function otpSendEmail_(a, b, c, d) {
  const to = (a && typeof a === 'object') ? a.to : a;
  try {
    if (d !== undefined) sendMail_(a, b, c, d);
    else if (b !== undefined) sendMail_(a, b, c);
    else sendMail_(a);
  } catch (e) { otpLog_(to, false); throw e; }
  otpLog_(to, true);
}
function otpLog_(to, ok) {
  try {
    const s = String(to || ''), i = s.indexOf('@');
    const masked = i < 1 ? '***' : s.slice(0, 1) + '***' + s.slice(i);
    let remaining = '', sender = '';
    try { remaining = MailApp.getRemainingDailyQuota(); } catch (e) {}
    try { sender = Session.getEffectiveUser().getEmail(); } catch (e) {}
    SpreadsheetApp.openById(OTP_MON.sheetId).getSheetByName('Log')
      .appendRow([new Date(), OTP_MON.app, sender, masked, ok ? 'OK' : 'FAIL', remaining]);
  } catch (e) { console.warn('OTP Monitor: บันทึก log ไม่สำเร็จ ' + e); }
}
/** รันจาก editor 1 ครั้ง: ขอสิทธิ์และตรวจว่าเข้าชีต OTP Monitor ได้ (ไม่เขียนข้อมูล) */
function otpMonitorTest() {
  const name = SpreadsheetApp.openById(OTP_MON.sheetId).getName();
  Logger.log('เข้าชีต ' + name + ' ได้ · บัญชี ' + Session.getEffectiveUser().getEmail() + ' · โควตาเหลือ ' + MailApp.getRemainingDailyQuota());
}

/* ===== ส่งเมลในชื่อ noreply@pscloudlab.com (18 ธ.ค. 2569) =====
 * ใช้ sendMail_(...) แทน MailApp.sendEmail(...) (อาร์กิวเมนต์เหมือนกันทุกแบบ)
 * ส่งผ่าน GmailApp ในชื่อ noreply ถ้าบัญชีที่รันสคริปต์ตั้ง "Send mail as" ไว้แล้ว ไม่งั้นส่งจากบัญชีเดิมตามปกติ */
const MAIL_FROM = 'noreply@pscloudlab.com';
const MAIL_FROM_NAME = 'รพ.ร้องกวาง (ไม่ต้องตอบกลับ)';
function sendMail_(a, b, c, d) {
  let to, subject, body, opt = {};
  if (a && typeof a === 'object') {
    to = a.to; subject = a.subject || ''; body = a.body || '';
    ['cc', 'bcc', 'htmlBody', 'attachments', 'inlineImages', 'replyTo'].forEach(k => { if (a[k] !== undefined) opt[k] = a[k]; });
    if (!body && a.htmlBody) body = String(a.htmlBody).replace(/<br\s*\/?>|<\/(p|div|li|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').trim();
  } else {
    to = a; subject = b || ''; body = c || '';
    Object.keys(d || {}).forEach(k => { opt[k] = d[k]; });
  }
  delete opt.noReply; delete opt.from;
  opt.name = MAIL_FROM_NAME;
  let aliases = [];
  try { aliases = GmailApp.getAliases(); } catch (e) { console.warn('อ่าน alias ไม่ได้ ' + e); }
  if (aliases.indexOf(MAIL_FROM) >= 0) opt.from = MAIL_FROM;
  else console.warn('บัญชีนี้ยังไม่มี Send mail as ' + MAIL_FROM + ' — ส่งจากบัญชีเดิม');
  GmailApp.sendEmail(to, subject, body, opt);
}
/** รันจาก editor 1 ครั้งหลังวางโค้ด: กดอนุญาตสิทธิ์ Gmail แล้วส่งเมลทดสอบถึงเจ้าของสคริปต์ */
function noreplyTest() {
  const me = Session.getEffectiveUser().getEmail();
  const ok = GmailApp.getAliases().indexOf(MAIL_FROM) >= 0;
  sendMail_(me, 'ทดสอบเมล noreply · TrainingBudget', 'ถ้าเมลนี้แสดงผู้ส่งเป็น ' + MAIL_FROM + ' แปลว่า TrainingBudget ส่งเมลในชื่อใหม่ได้แล้ว');
  Logger.log((ok ? 'ส่งในชื่อ ' + MAIL_FROM : 'ยังไม่มี Send mail as ' + MAIL_FROM + ' ส่งจากบัญชีเดิม') + ' ถึง ' + me);
}
