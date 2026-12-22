import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {PGlite} from '@electric-sql/pglite';
import {Repository} from '../server/repository.mjs';
import {createPlatformHandler,passwordHash,passwordMatches} from '../server/platform.mjs';
import {handleRosterSync} from '../server/roster-sync.mjs';
import {newClassForm,renderClassManagement} from '../assignments-ui.mjs';

const TEST_SECRET='test-roster-sync-secret-at-least-thirty-two-characters-long';

async function startTestServer(repo,{secret=TEST_SECRET,protectedUsernames,deactivateMissing}={}){
 const platform=createPlatformHandler({getRepository:async()=>repo});
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/api/hub/roster-sync'){
   res.setHeader('Content-Type','application/json; charset=utf-8');
   if(req.method!=='POST'){res.statusCode=405;return res.end(JSON.stringify({ok:false,code:'METHOD_NOT_ALLOWED'}));}
   const result=await handleRosterSync(req,{getRepository:async()=>repo,secret,protectedUsernames,deactivateMissing});
   res.statusCode=result.status;
   return res.end(JSON.stringify(result.body));
  }
  return platform(req,res);
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 const practice=async(resource,{cookie='',data}={})=>{
  const r=await fetch(origin+'/api/practice?resource='+resource,{
   headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie},
   ...(data!==undefined?{method:'POST',body:JSON.stringify(data)}:{}),
  });
  return {status:r.status,body:await r.json(),cookie:r.headers.getSetCookie().map(s=>s.split(';')[0]).join('; ')};
 };
 const sync=async(payload,{token=secret}={})=>{
  const headers={'Content-Type':'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  const r=await fetch(origin+'/api/hub/roster-sync',{method:'POST',headers,body:JSON.stringify(payload)});
  return {status:r.status,body:await r.json()};
 };
 return {server,origin,practice,sync};
}

test('roster sync enforces Bearer auth, source completeness and formula error rejection',async()=>{
 const db=new PGlite(),repo=new Repository(db);await repo.migrate();
 const {server,sync}=await startTestServer(repo);
 try{
  assert.equal((await sync({sources:['xvnt','ntl'],rows:[]},{token:''})).status,401);
  assert.equal((await sync({sources:['xvnt','ntl'],rows:[]},{token:'wrong-token'})).status,401);

  const partial=await sync({
   sources:['xvnt'],
   rows:[{source:'xvnt',rowNumber:2,nickname:'Nguyễn Nhật Quỳnh',className:'STARTERS FOUNDATION 01',username:'WeWIN-HV02-18631',classCode:'WW00257'}],
  });
  assert.equal(partial.status,422);
  assert.equal(partial.body.code,'INCOMPLETE_SOURCES');

  const formula=await sync({
   sources:['xvnt','ntl'],
   rows:[
    {source:'xvnt',rowNumber:2,nickname:'Nguyễn Nhật Quỳnh',className:'STARTERS FOUNDATION 01',username:'WeWIN-HV02-18631',classCode:'WW00257'},
    {source:'ntl',rowNumber:5,nickname:'#REF!',className:'STARTERS 3',username:'WeWIN01-HV-1445',classCode:'WW00299'},
   ],
  });
  assert.equal(formula.status,422);
  assert.equal(formula.body.code,'FORMULA_ERROR_DETECTED');
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await db.close();}
});

test('roster sync matches codeless classes, handles multi-class/promotion/deactivation/reactivation and preserves passwords & teachers',async()=>{
 const db=new PGlite(),repo=new Repository(db);await repo.migrate();
 const {server,practice,sync}=await startTestServer(repo,{protectedUsernames:'demo.student',deactivateMissing:true});
 try{
  const customPass=await passwordHash('Custom-Pass-999');
  const admin=await repo.createUser({username:'admin',nickname:'Admin',role:'admin',passwordHash:customPass,mustChange:false});
  const teacher=await repo.createUser({username:'teacher.lan',nickname:'Cô Lan',role:'teacher',passwordHash:customPass,mustChange:false});
  const assistant=await repo.createUser({username:'ta.minh',nickname:'Trợ giảng Minh',role:'teacher',passwordHash:customPass,mustChange:false});
  const existingStudent=await repo.createUser({username:'wewin01-hv-1672',nickname:'Hồ Đăng Khoa (cũ)',role:'student',passwordHash:customPass,mustChange:false});
  const leavingStudent=await repo.createUser({username:'wewin01-hv-9999',nickname:'Bé Đã Nghỉ',role:'student',passwordHash:customPass,mustChange:false});
  const demoStudent=await repo.createUser({username:'demo.student',nickname:'Demo Student',role:'student',passwordHash:customPass,mustChange:false});

  // Existing class on web WITHOUT class_code yet (differs only by hyphen vs space), with teacher + assistant + enrollment
  const codelessMatchingClass=await repo.createClass('PRE STARTERS 02',teacher.id);
  await repo.assignClassStaff(codelessMatchingClass.id,[teacher.id],[assistant.id]);
  await repo.enroll(codelessMatchingClass.id,existingStudent.id);
  await repo.enroll(codelessMatchingClass.id,leavingStudent.id);

  // Existing XVNT codeless class "Movers 01" must NOT match NTL "MOVERS 1" (01 vs 1 stay distinct!)
  const xvntMovers01=await repo.createClass('Movers 01',teacher.id);

  // Manual class WITHOUT class_code that is NOT in the Sheet (must stay untouched!)
  const manualClass=await repo.createClass('Lớp thử nghiệm nội bộ',teacher.id);
  await repo.enroll(manualClass.id,demoStudent.id);

  // Managed class WITH class_code that is NO LONGER in the Sheet (must keep class, remove student!)
  const endedManagedClass=await repo.createClass('KET Cũ 2025',teacher.id,'WW00001');
  await repo.enroll(endedManagedClass.id,leavingStudent.id);

  // Archived class WITH class_code that reappears in Sheet (must be restored!)
  const archivedReappearing=await repo.createClass('STARTERS 3 Old',teacher.id,'WW00299');
  await repo.archiveClass(archivedReappearing.id,true);

  // Leaving student logs in so we can verify session revocation upon deactivation
  const leavingLogin=await practice('login',{data:{username:'wewin01-hv-9999',password:'Custom-Pass-999'}});
  assert.equal(leavingLogin.status,200);

  const initialPayload={
   triggerSource:'manual',
   actor:'it@wewin.edu.vn',
   sources:['xvnt','ntl'],
   rows:[
    {source:'xvnt',rowNumber:2,nickname:'Hồ Đăng Khoa',className:'Pre-Starters 02',username:'WeWIN01-HV-1672',classCode:'WW00212'},
    {source:'xvnt',rowNumber:3,nickname:'Huỳnh Lâm Nhã Ái (Pending)',className:'Starters 01',username:'WeWIN-HV02-16450',classCode:'WW00215'},
    // Same student enrolled in 2 classes simultaneously!
    {source:'xvnt',rowNumber:4,nickname:'Huỳnh Lâm Nhã Ái (Pending)',className:'Pre-Starters 02',username:'WeWIN-HV02-16450',classCode:'WW00212'},
    // NTL branch row restoring archived class WW00299 with new name
    {source:'ntl',rowNumber:2,nickname:'Trần Đăng Khôi (em Đăng Khánh)',className:'STARTERS 3',username:'WeWIN01-HV-1279',classCode:'WW00299'},
    // NTL MOVERS 1 must NOT collide with XVNT Movers 01
    {source:'ntl',rowNumber:5,nickname:'Trần Đăng Khôi (em Đăng Khánh)',className:'MOVERS 1',username:'WeWIN01-HV-1279',classCode:'WW00289'},
    // Row conflicting with existing teacher username (must be skipped safely)
    {source:'ntl',rowNumber:3,nickname:'Teacher Conflict',className:'STARTERS 3',username:'teacher.lan',classCode:'WW00299'},
    // Invalid row missing classCode (must be reported as warning, not crash sync)
    {source:'ntl',rowNumber:4,nickname:'Thiếu mã lớp',className:'STARTERS 3',username:'WeWIN01-HV-8888',classCode:''},
   ],
  };

  // 1. Dry-run must NOT mutate DB
  const dry=await sync({...initialPayload,dryRun:true});
  assert.equal(dry.status,200);
  assert.equal(dry.body.dryRun,true);
  assert.equal(dry.body.hasChanges,true);
  assert.equal(dry.body.counts.classesAttachedCode,1);
  assert.equal(dry.body.counts.classesCreated,2);
  assert.equal(dry.body.counts.classesRestored,1);
  assert.equal(dry.body.counts.studentsCreated,2);
  assert.equal(dry.body.counts.studentsDeactivated,1);
  assert.equal(dry.body.counts.roleConflicts,1);
  assert.equal(dry.body.counts.invalidRows,1);
  assert.equal(dry.body.counts.unmatchedWebClassesWithoutCode,2);
  assert.equal((await repo.classById(codelessMatchingClass.id)).class_code,null,'dry-run must not write to DB');
  assert.equal((await repo.user(leavingStudent.id)).active,true,'dry-run must not deactivate student');

  // 2. Live sync
  const live=await sync({...initialPayload,dryRun:false});
  assert.equal(live.status,200);
  assert.equal(live.body.dryRun,false);
  assert.equal(live.body.status,'completed');

  // Existing codeless class got class_code attached, normalized to UPPERCASE without hyphens, & kept its teaching team!
  const attached=await repo.classById(codelessMatchingClass.id);
  assert.equal(attached.class_code,'WW00212');
  assert.equal(attached.name,'PRE STARTERS 02');
  assert.equal(attached.teacher_id,teacher.id);
  const staffTeam=await repo.q('SELECT user_id,role FROM practice_class_staff WHERE class_id=$1',[codelessMatchingClass.id]);
  assert.equal(staffTeam.length,1);
  assert.equal(staffTeam[0].user_id,assistant.id);

  // Newly created class name normalized to UPPERCASE (Starters 01 -> STARTERS 01)
  const createdStarters01=(await repo.q("SELECT * FROM practice_classes WHERE class_code='WW00215'"))[0];
  assert.equal(createdStarters01.name,'STARTERS 01');

  // Archived class WW00299 restored and renamed
  const restored=await repo.classById(archivedReappearing.id);
  assert.equal(restored.archived_at,null);
  assert.equal(restored.name,'STARTERS 3');

  // Ended managed class WW00001 kept active, enrollments removed
  const ended=await repo.classById(endedManagedClass.id);
  assert.equal(ended.archived_at,null);
  assert.equal(await repo.isEnrolled(endedManagedClass.id,leavingStudent.id),false);

  // Manual codeless class and XVNT Movers 01 (must not match NTL MOVERS 1) stay untouched
  assert.equal((await repo.classById(xvntMovers01.id)).class_code,null);
  assert.equal((await repo.user(demoStudent.id)).active,true);
  assert.equal(await repo.isEnrolled(manualClass.id,demoStudent.id),true);

  // New student created with password '123', exact nickname preserved, must_change_password = false, enrolled in BOTH classes
  const newStudent=await repo.userByName('wewin-hv02-16450');
  assert.equal(newStudent.nickname,'Huỳnh Lâm Nhã Ái (Pending)');
  assert.equal(newStudent.must_change_password,false);
  assert.equal(await passwordMatches('123',newStudent.password_hash),true);
  const newStudentLogin=await practice('login',{data:{username:'WeWIN-HV02-16450',password:'123'}});
  assert.equal(newStudentLogin.status,200);
  const starters01=(await repo.q("SELECT * FROM practice_classes WHERE class_code='WW00215'"))[0];
  assert.equal(await repo.isEnrolled(starters01.id,newStudent.id),true);
  assert.equal(await repo.isEnrolled(codelessMatchingClass.id,newStudent.id),true);

  // Existing student nickname updated, password NOT reset!
  const updatedExisting=await repo.user(existingStudent.id);
  assert.equal(updatedExisting.nickname,'Hồ Đăng Khoa');
  assert.equal(await passwordMatches('Custom-Pass-999',updatedExisting.password_hash),true);

  // Leaving student deactivated & active session immediately revoked!
  assert.equal((await repo.user(leavingStudent.id)).active,false);
  assert.equal(await repo.isEnrolled(codelessMatchingClass.id,leavingStudent.id),false);
  const leavingSession=await practice('session',{cookie:leavingLogin.cookie});
  assert.equal(leavingSession.body.user,null);

  // Teacher was NOT affected by username conflict
  assert.equal((await repo.user(teacher.id)).role,'teacher');
  assert.equal((await repo.user(teacher.id)).active,true);

  // 3. Re-running identical snapshot -> no changes!
  const repeat=await sync({...initialPayload,dryRun:false});
  assert.equal(repeat.status,200);
  assert.equal(repeat.body.hasChanges,false);

  // 4. Promotion + Reactivation: leavingStudent returns, existingStudent moves from WW00212 to WW00215
  const nextDay=await sync({
   triggerSource:'scheduled',
   sources:['xvnt','ntl'],
   rows:[
    {source:'xvnt',rowNumber:2,nickname:'Hồ Đăng Khoa',className:'Starters 01',username:'WeWIN01-HV-1672',classCode:'WW00215'},
    {source:'xvnt',rowNumber:3,nickname:'Bé Đã Nghỉ',className:'Pre-Starters 02',username:'WeWIN01-HV-9999',classCode:'WW00212'},
    {source:'xvnt',rowNumber:4,nickname:'Huỳnh Lâm Nhã Ái (Pending)',className:'Starters 01',username:'WeWIN-HV02-16450',classCode:'WW00215'},
    {source:'ntl',rowNumber:2,nickname:'Trần Đăng Khôi (em Đăng Khánh)',className:'STARTERS 3',username:'WeWIN01-HV-1279',classCode:'WW00299'},
   ],
  });
  assert.equal(nextDay.status,200);
  assert.equal(nextDay.body.counts.studentsReactivated,1);
  assert.equal((await repo.user(leavingStudent.id)).active,true);
  assert.equal(await passwordMatches('Custom-Pass-999',(await repo.user(leavingStudent.id)).password_hash),true);
  assert.equal(await repo.isEnrolled(codelessMatchingClass.id,leavingStudent.id),true);
  assert.equal(await repo.isEnrolled(codelessMatchingClass.id,existingStudent.id),false);
  assert.equal(await repo.isEnrolled(starters01.id,existingStudent.id),true);

  // 5. Admin API: roster-sync-runs & create class with classCode
  const adminCookie=(await practice('login',{data:{username:'admin',password:'Custom-Pass-999'}})).cookie;
  const teacherCookie=(await practice('login',{data:{username:'teacher.lan',password:'Custom-Pass-999'}})).cookie;
  assert.equal((await practice('roster-sync-runs',{cookie:teacherCookie})).status,403);
  const runs=await practice('roster-sync-runs',{cookie:adminCookie});
  assert.equal(runs.status,200);
  assert.equal(runs.body.runs.length,4);

  const createdWithCode=await practice('classes',{cookie:adminCookie,data:{name:'Flyers New',classCode:'ww00777',teacherId:teacher.id}});
  assert.equal(createdWithCode.status,201);
  assert.equal(createdWithCode.body.class.class_code,'WW00777');
  assert.equal((await practice('classes',{cookie:adminCookie,data:{name:'Flyers Dup',classCode:'WW00777'}})).status,409);
  assert.equal((await practice('classes',{cookie:adminCookie,data:{name:'Flyers Bad',classCode:'bad code!'}})).status,422);

  // UI checks: newClassForm includes classCode input; renderClassManagement shows sync history for admin only
  assert.match(newClassForm([teacher]),/name="classCode"/);
  const adminStaff=(await practice('staff',{cookie:adminCookie})).body;
  const teacherStaff=(await practice('staff',{cookie:teacherCookie})).body;
  assert.match(renderClassManagement({staff:adminStaff,user:admin,assignments:[],exams:[]}),/Lịch sử đồng bộ Google Sheets/);
  assert.doesNotMatch(renderClassManagement({staff:teacherStaff,user:teacher,assignments:[],exams:[]}),/Lịch sử đồng bộ Google Sheets/);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await db.close();}
});

test('safety guardrail blocks sudden mass deactivation unless manually forced',async()=>{
 const db=new PGlite(),repo=new Repository(db);await repo.migrate();
 const {server,sync}=await startTestServer(repo,{deactivateMissing:true});
 try{
  const pass=await passwordHash('123');
  const cls=await repo.createClass('Starters 01',null,'WW00215');
  const allRows=[];
  for(let i=1;i<=25;i++){
   const uname=`wewin-hv02-${10000+i}`;
   const u=await repo.createUser({username:uname,nickname:`Học viên ${i}`,role:'student',passwordHash:pass,mustChange:false});
   await repo.enroll(cls.id,u.id);
   allRows.push({source:i<=15?'xvnt':'ntl',rowNumber:i+1,nickname:`Học viên ${i}`,className:'Starters 01',username:uname.toUpperCase(),classCode:'WW00215'});
  }

  // Drop 10 out of 25 students (40% > 30% threshold)
  const truncatedRows=allRows.slice(0,15);
  const blocked=await sync({triggerSource:'scheduled',force:true,sources:['xvnt','ntl'],rows:truncatedRows});
  assert.equal(blocked.status,409,'scheduled trigger can never bypass guardrail even if force=true is sent');
  assert.equal(blocked.body.code,'SAFETY_THRESHOLD_EXCEEDED');
  assert.equal(blocked.body.safetyBlocked,true);
  const stillActive=await repo.q("SELECT count(*)::int AS c FROM practice_users WHERE role='student' AND active=true");
  assert.equal(stillActive[0].c,25,'no student may be deactivated when blocked');

  // Manual force succeeds
  const forced=await sync({triggerSource:'manual',force:true,sources:['xvnt','ntl'],rows:truncatedRows});
  assert.equal(forced.status,200);
  assert.equal(forced.body.counts.studentsDeactivated,10);
  const remainingActive=await repo.q("SELECT count(*)::int AS c FROM practice_users WHERE role='student' AND active=true");
  assert.equal(remainingActive[0].c,15);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await db.close();}
});

test('CL staff sync assigns teachers and assistants by full name, skips non-exam classes, preserves empty classes and reports missing accounts',async()=>{
 const db=new PGlite(),repo=new Repository(db);await repo.migrate();
 const {server,sync}=await startTestServer(repo);
 try{
  const pass=await passwordHash('123');
  const lead1=await repo.createUser({username:'thaovy',nickname:'Nguyễn Thị Thảo Vy',role:'teacher',passwordHash:pass,mustChange:false});
  const co1=await repo.createUser({username:'quocthuy',nickname:'Đặng Quốc Thụy',role:'teacher',passwordHash:pass,mustChange:false});
  const ta1=await repo.createUser({username:'yennhi',nickname:'Nguyễn Phạm Yến Nhi',role:'teacher',passwordHash:pass,mustChange:false});
  const mrRao=await repo.createUser({username:'mrrao',nickname:'Mr Rao',role:'teacher',passwordHash:pass,mustChange:false});
  const lockedTeacher=await repo.createUser({username:'lockedgv',nickname:'Phạm Minh Huyền',role:'teacher',passwordHash:pass,mustChange:false});
  await repo.changeUser(lockedTeacher.id,{active:false});

  // Class already has a teacher assigned on web; CL row has only an uncreated teacher -> must keep existing web teacher!
  const keepClass=await repo.createClass('KET 02',lead1.id,'WW00277');

  const baseRows=[
   {source:'xvnt',rowNumber:2,nickname:'Hồ Đăng Khoa',className:'KET 01',username:'WeWIN01-HV-1672',classCode:'WW00187'},
   {source:'xvnt',rowNumber:3,nickname:'Lê Ngọc Thiên Kim',className:'KET 02',username:'WeWIN-HV02-17181',classCode:'WW00277'},
   {source:'ntl',rowNumber:2,nickname:'Nguyễn Thiện Ngôn',className:'FLYERS 4',username:'WeWIN01-HV-1200',classCode:'WW00287'},
  ];

  // Formula error in CL must abort
  const clFormulaErr=await sync({
   sources:['xvnt','ntl'],
   rows:baseRows,
   staffRows:[{rowNumber:13,classCode:'WW00187',className:'KET 01',teacher1:'#REF!',teacher2:'',assistant1:'',assistant2:''}],
  });
  assert.equal(clFormulaErr.status,422);
  assert.equal(clFormulaErr.body.code,'FORMULA_ERROR_DETECTED');

  const staffRows=[
   // Non-Exam IELTS class: must be ignored completely (including its unknown teacher!)
   {rowNumber:13,classCode:'WW00265',className:'IELTS EXPLORERS E8.1',teacher1:'GV Chỉ Dạy IELTS',teacher2:'',assistant1:'',assistant2:''},
   // WW00287: lead + co-teacher + assistant + 1 missing assistant
   {rowNumber:25,classCode:'WW00287',className:'FLYERS 4',teacher1:'NGUYỄN THỊ THẢO VY',teacher2:'ĐẶNG QUỐC THỤY',assistant1:'NGUYỄN PHẠM YẾN NHI',assistant2:'Huỳnh Mỹ Ái'},
   // WW00187: Mr. Rao (matches "Mr Rao" loose) appears in both GV1 and TA1 -> teacher wins; plus locked teacher & same missing person Huỳnh Mỹ Ái (must deduplicate!)
   {rowNumber:32,classCode:'WW00187',className:'KET 01',teacher1:'Mr. Rao',teacher2:'PHẠM MINH HUYỀN',assistant1:'Mr. Rao',assistant2:'Huỳnh Mỹ Ái'},
   // WW00277: listed teacher not created yet -> keep existing lead1 untouched
   {rowNumber:37,classCode:'WW00277',className:'KET 02',teacher1:'GV Mới Chưa Tạo',teacher2:'',assistant1:'',assistant2:''},
  ];

  const first=await sync({triggerSource:'manual',sources:['xvnt','ntl'],rows:baseRows,staffRows});
  assert.equal(first.status,200);
  assert.equal(first.body.counts.classStaffUpdated,2);
  assert.equal(first.body.counts.missingStaff,3);

  // Verify WW00287 staffing in DB
  const flyers4=(await repo.q("SELECT * FROM practice_classes WHERE class_code='WW00287'"))[0];
  assert.equal(flyers4.teacher_id,lead1.id);
  const flyers4Staff=await repo.q('SELECT user_id,role FROM practice_class_staff WHERE class_id=$1 ORDER BY role,user_id',[flyers4.id]);
  assert.deepEqual(flyers4Staff,[
   {user_id:ta1.id,role:'assistant'},
   {user_id:co1.id,role:'teacher'},
  ]);

  // Verify WW00187 staffing (Mr. Rao is lead teacher, NOT duplicated in practice_class_staff)
  const ket01=(await repo.q("SELECT * FROM practice_classes WHERE class_code='WW00187'"))[0];
  assert.equal(ket01.teacher_id,mrRao.id);
  const ket01Staff=await repo.q('SELECT user_id,role FROM practice_class_staff WHERE class_id=$1',[ket01.id]);
  assert.equal(ket01Staff.length,0);

  // Verify WW00277 preserved its existing teacher because nobody from CL resolved
  assert.equal((await repo.classById(keepClass.id)).teacher_id,lead1.id);

  // Verify missingStaff deduplication, suggestedUsername, and exclusion of IELTS teacher
  const missing=first.body.warnings.missingStaff;
  assert.ok(!missing.some(m=>m.name==='GV Chỉ Dạy IELTS'),'non-Exam class teacher must not appear in missingStaff');
  const myAi=missing.find(m=>m.name==='Huỳnh Mỹ Ái');
  assert.ok(myAi);
  assert.equal(myAi.suggestedUsername,'myai');
  assert.equal(myAi.classes.length,2);
  assert.equal(myAi.reason,'NOT_FOUND');
  const lockedEntry=missing.find(m=>m.name==='PHẠM MINH HUYỀN');
  assert.equal(lockedEntry.reason,'INACTIVE_ACCOUNT');

  // Re-running identical snapshot -> idempotent (hasChanges = false)
  const repeat=await sync({triggerSource:'scheduled',sources:['xvnt','ntl'],rows:baseRows,staffRows});
  assert.equal(repeat.status,200);
  assert.equal(repeat.body.hasChanges,false);
  assert.equal(repeat.body.counts.classStaffUpdated,0);

  // Admin creates Huỳnh Mỹ Ái account -> next sync automatically assigns her as assistant on both classes!
  const myAiUser=await repo.createUser({username:'myai',nickname:'Huỳnh Mỹ Ái',role:'teacher',passwordHash:pass,mustChange:false});
  const afterCreate=await sync({triggerSource:'scheduled',sources:['xvnt','ntl'],rows:baseRows,staffRows});
  assert.equal(afterCreate.status,200);
  assert.equal(afterCreate.body.counts.classStaffUpdated,2);
  assert.ok(!afterCreate.body.warnings.missingStaff.some(m=>m.name==='Huỳnh Mỹ Ái'));
  const ket01After=await repo.q('SELECT user_id,role FROM practice_class_staff WHERE class_id=$1',[ket01.id]);
  assert.deepEqual(ket01After,[{user_id:myAiUser.id,role:'assistant'}]);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await db.close();}
});

test('auto-lock is disabled by default, toggleable by admin settings, and admin can bulk unlock locked students',async()=>{
 const db=new PGlite(),repo=new Repository(db);await repo.migrate();
 const {server,practice,sync}=await startTestServer(repo);
 try{
  const pass=await passwordHash('123');
  const admin=await repo.createUser({username:'admin',nickname:'Admin',role:'admin',passwordHash:pass,mustChange:false});
  const teacher=await repo.createUser({username:'gv.one',nickname:'GV One',role:'teacher',passwordHash:pass,mustChange:false});
  const lockedTeacher=await repo.createUser({username:'gv.locked',nickname:'GV Locked',role:'teacher',passwordHash:pass,mustChange:false});
  await repo.changeUser(lockedTeacher.id,{active:false});
  const s1=await repo.createUser({username:'wewin01-hv-1001',nickname:'Học viên A',role:'student',passwordHash:pass,mustChange:false});
  const s2=await repo.createUser({username:'wewin01-hv-1002',nickname:'Học viên B',role:'student',passwordHash:pass,mustChange:false});
  const previouslyLocked=await repo.createUser({username:'wewin01-hv-1003',nickname:'Học viên C',role:'student',passwordHash:pass,mustChange:false});
  await repo.changeUser(previouslyLocked.id,{active:false});

  const cls=await repo.createClass('STARTERS 01',teacher.id,'WW00215');
  await repo.enroll(cls.id,s1.id);
  await repo.enroll(cls.id,s2.id);

  const s2Login=await practice('login',{data:{username:'wewin01-hv-1002',password:'123'}});
  assert.equal(s2Login.status,200);

  // Sync with only s1 -> s2 is removed from class, NOT deactivated, and stays signed in!
  const first=await sync({
   triggerSource:'scheduled',
   sources:['xvnt','ntl'],
   rows:[{source:'xvnt',rowNumber:2,nickname:'Học viên A',className:'STARTERS 01',username:'WeWIN01-HV-1001',classCode:'WW00215'}],
  });
  assert.equal(first.status,200);
  assert.equal(first.body.autoLockEnabled,false);
  assert.equal(first.body.counts.studentsDeactivated,0);
  assert.equal(await repo.isEnrolled(cls.id,s2.id),false,'removed from class roster');
  assert.equal((await repo.user(s2.id)).active,true,'account remains active when auto-lock is off');
  assert.equal((await practice('session',{cookie:s2Login.cookie})).body.user.id,s2.id,'session preserved');

  // Admin & teacher permissions on settings & unlock-students
  const adminCookie=(await practice('login',{data:{username:'admin',password:'123'}})).cookie;
  const teacherCookie=(await practice('login',{data:{username:'gv.one',password:'123'}})).cookie;
  assert.equal((await practice('staff',{cookie:adminCookie})).body.rosterSyncAutoLock,false);
  assert.equal((await practice('settings',{cookie:teacherCookie,data:{rosterSyncAutoLock:true}})).status,403);
  assert.equal((await practice('unlock-students',{cookie:teacherCookie,data:{confirm:true}})).status,403);
  assert.equal((await practice('unlock-students',{cookie:adminCookie,data:{}})).status,422);

  // Admin unlocks all locked students -> previouslyLocked becomes active, lockedTeacher stays locked!
  const unlocked=await practice('unlock-students',{cookie:adminCookie,data:{confirm:true}});
  assert.equal(unlocked.status,200);
  assert.equal(unlocked.body.unlockedCount,1);
  assert.equal((await repo.user(previouslyLocked.id)).active,true);
  assert.equal((await repo.user(lockedTeacher.id)).active,false,'teachers must never be unlocked by student bulk unlock');

  // Admin turns auto-lock ON via settings -> next sync deactivates missing students
  assert.equal((await practice('settings',{cookie:adminCookie,data:{rosterSyncAutoLock:true}})).status,200);
  assert.equal((await practice('staff',{cookie:adminCookie})).body.rosterSyncAutoLock,true);
  const second=await sync({
   triggerSource:'manual',
   sources:['xvnt','ntl'],
   rows:[{source:'xvnt',rowNumber:2,nickname:'Học viên A',className:'STARTERS 01',username:'WeWIN01-HV-1001',classCode:'WW00215'}],
  });
  assert.equal(second.status,200);
  assert.equal(second.body.autoLockEnabled,true);
  assert.equal(second.body.counts.studentsDeactivated,2);
  assert.equal((await repo.user(s2.id)).active,false);
  assert.equal((await repo.user(previouslyLocked.id)).active,false);

  // Admin turns auto-lock back OFF via settings
  assert.equal((await practice('settings',{cookie:adminCookie,data:{rosterSyncAutoLock:false}})).status,200);
  assert.equal((await practice('staff',{cookie:adminCookie})).body.rosterSyncAutoLock,false);
  assert.ok(admin.id);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));await db.close();}
});
