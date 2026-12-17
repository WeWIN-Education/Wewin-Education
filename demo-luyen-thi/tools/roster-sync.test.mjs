import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {PGlite} from '@electric-sql/pglite';
import {Repository} from '../server/repository.mjs';
import {createPlatformHandler,passwordHash,passwordMatches} from '../server/platform.mjs';
import {handleRosterSync} from '../server/roster-sync.mjs';
import {newClassForm,renderClassManagement} from '../assignments-ui.mjs';

const TEST_SECRET='test-roster-sync-secret-at-least-thirty-two-characters-long';

async function startTestServer(repo,{secret=TEST_SECRET,protectedUsernames}={}){
 const platform=createPlatformHandler({getRepository:async()=>repo});
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://127.0.0.1').pathname;
  if(path==='/api/hub/roster-sync'){
   res.setHeader('Content-Type','application/json; charset=utf-8');
   if(req.method!=='POST'){res.statusCode=405;return res.end(JSON.stringify({ok:false,code:'METHOD_NOT_ALLOWED'}));}
   const result=await handleRosterSync(req,{getRepository:async()=>repo,secret,protectedUsernames});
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
 const {server,practice,sync}=await startTestServer(repo,{protectedUsernames:'demo.student'});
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
 const {server,sync}=await startTestServer(repo);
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
