import {readKetMaterial} from './ket-materials.mjs';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {passwordHash as encodePassword,passwordMatches} from './passwords.mjs';
import {productionRepository} from './repository.mjs';
import {getExam,validateSubmission,grade} from './scoring.mjs';
import {GUEST_IDLE_MS,authenticateGuest,guestPhoneHash,issueGuestSession,guestCookie,guestCookieToken,guestTokenHash} from './guest-access.mjs';
import {assessWriting,writingPart,writingHash,validateReview} from './writing.mjs';
import {examToken,legacyExamToken,examCookies} from './exam-session.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
export async function passwordHash(password){try{return await encodePassword(password);}catch(error){if(typeof password!=='string'||password.length<3||password.length>128)throw new ApiError(422,error.message);throw error;}}
export {passwordMatches};
export class ApiError extends Error{constructor(status,message,code='REQUEST_ERROR'){super(message);this.status=status;this.code=code;}}
const safeUser=u=>u?{id:u.id,username:u.username,nickname:u.nickname,role:u.role,active:u.active,mustChangePassword:u.must_change_password}:null;
const text=(v,max=160)=>typeof v==='string'?v.trim().slice(0,max):'';
const requireUser=(u,roles)=>{if(!u)throw new ApiError(401,'Please sign in.');if(roles&&!roles.includes(u.role))throw new ApiError(403,'You do not have access to this feature.');};
function deadline(value,now){const date=typeof value==='string'&&value.length<=40&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(value)?new Date(value):null;if(!date||!Number.isFinite(date.getTime())||date.getTime()<=now)throw new ApiError(422,'Choose a due date and time in the future.');return date.toISOString();}
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new ApiError(415,'Send JSON data.');if(Number(req.headers['content-length'])>65536)throw new ApiError(413,'Submission is too large.');try{if(req.body!==undefined)return typeof req.body==='string'?JSON.parse(req.body):req.body;let raw='';for await(const c of req){raw+=c;if(Buffer.byteLength(raw)>65536)throw new ApiError(413,'Submission is too large.');}return JSON.parse(raw||'{}');}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(400,'Invalid request data.');}}
function csrf(req){const host=req.headers['x-forwarded-host']||req.headers.host;try{if(!req.headers.origin||new URL(req.headers.origin).host!==host)throw new Error();}catch{throw new ApiError(403,'Submit this request from the WeWIN website.');}}
export function createPlatformHandler({getRepository=productionRepository,ai=assessWriting,leadSecret=()=>process.env.LEAD_GATE_SECRET,now=()=>Date.now()}={}){
 return async(req,res)=>{
  const send=(status,value)=>{res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(value));};
  try{
   const url=new URL(req.url,'https://wewin.example');const resource=url.searchParams.get('resource')||'session';const id=url.searchParams.get('id');const repo=await getRepository();
   let user=null;const token=examToken(req);if(repo&&token)user=await repo.session(hash(token));
   const leadKey=typeof leadSecret==='function'?leadSecret():leadSecret;
   const guestAccess=await authenticateGuest(repo,req.headers.cookie,leadKey,now());
   let guest=guestAccess.guest;
   const owner=user?{id:user.id,kind:'user'}:guest?{id:guest.id,kind:'guest'}:null;
   // An old request can finish after a new sign-in. Only explicit auth actions
   // should write the session cookies; expired guests are still rejected below.
   const sessionInfo=()=>({user:safeUser(user),registered:!!user||!!guest,accessType:user?'account':guest?'guest':'none',guest:user?null:guest,guestStatus:guestAccess.reason,databaseReady:!!repo,aiReady:!!process.env.OPENAI_API_KEY});
   if(req.method==='GET'&&resource==='session')return send(200,sessionInfo());
   if(!repo)throw new ApiError(503,'Accounts and results are temporarily unavailable. Please try again later.','DATABASE_UNAVAILABLE');
   if(!['GET','POST'].includes(req.method))throw new ApiError(405,'Method not allowed.');
   const input=req.method==='POST'?(csrf(req),await body(req)):{};
   if(resource==='login'&&req.method==='POST'){
    const name=text(input.username,80).toLowerCase();if(!await repo.limit('login:'+hash(name+'|'+(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'')),10,900))throw new ApiError(429,'Too many sign-in attempts. Please try again later.');
    const found=await repo.userByName(name);
    if(!found&&/^0[0-9]{9}$/.test(name)&&leadKey){
     if(!await repo.limit('guest-login:'+guestPhoneHash(name,leadKey),10,900))throw new ApiError(429,'Too many sign-in attempts. Please try again later.');
     const record=await repo.guestByPhone(guestPhoneHash(name,leadKey));
     if(!record||!await passwordMatches(input.password,record.password_hash))throw new ApiError(401,'Incorrect username or password.');
     if(new Date(record.expires_at).getTime()<=now())throw new ApiError(401,'Your 24-hour guest access has expired. Please register again.','GUEST_ACCESS_EXPIRED');
     const issued=await issueGuestSession(repo,record,leadKey,now());
     res.setHeader('Set-Cookie',[...examCookies(req),guestCookie(req,issued.token,issued.expiresAt,now())]);
     return send(200,{user:null,registered:true,accessType:'guest',guest:issued.guest});
    }
    const valid=await passwordMatches(input.password,found?.password_hash||'');if(!found?.active||!valid)throw new ApiError(401,'Incorrect username or password.');
    const value=randomBytes(32).toString('hex');await repo.newSession(hash(value),found.id);res.setHeader('Set-Cookie',[...examCookies(req,value),guestCookie(req)]);return send(200,{user:safeUser(found)});
   }
   if(resource==='logout'&&req.method==='POST'){
    const tokens=new Set([token,legacyExamToken(req)].filter(Boolean));
    for(const active of tokens)await repo.endSession(hash(active));
    const guestToken=guestCookieToken(req.headers.cookie);
    if(guestToken)await repo.endGuestSession(guestTokenHash(guestToken));
    res.setHeader('Set-Cookie',[...examCookies(req),guestCookie(req)]);
    return send(200,{ok:true});
   }
   if(resource==='password'&&req.method==='POST'){
    requireUser(user);if(!await passwordMatches(input.currentPassword,user.password_hash))throw new ApiError(401,'Current password is incorrect.');await repo.changeUser(user.id,{passwordHash:await passwordHash(input.password),mustChange:false});const value=randomBytes(32).toString('hex');await repo.newSession(hash(value),user.id);res.setHeader('Set-Cookie',examCookies(req,value));return send(200,{ok:true,user:safeUser({...user,must_change_password:false})});
   }
   const publicResource=resource==='leaderboard';
   if(!user&&!guest&&guestAccess.reason&&!publicResource)throw new ApiError(401,guestAccess.reason==='expired'?'Your 24-hour guest access has expired. Please register again.':'Your guest session has expired. Sign in with your registered phone number.','GUEST_'+(guestAccess.reason==='expired'?'ACCESS_EXPIRED':'SESSION_EXPIRED'));
   if(resource==='touch-session'&&req.method==='POST'){
    if(!owner)throw new ApiError(401,'Please sign in.','GUEST_SESSION_EXPIRED');
    if(guest){if(!await repo.touchGuestSession(guestAccess.tokenHash,now(),GUEST_IDLE_MS))throw new ApiError(401,'Your guest session has expired. Sign in again.','GUEST_SESSION_EXPIRED');const fresh=await authenticateGuest(repo,req.headers.cookie,leadKey,now());guest=fresh.guest;}
    return send(200,sessionInfo());
   }
   if(guest&&req.method==='POST'&&resource!=='touch-session'){if(!await repo.touchGuestSession(guestAccess.tokenHash,now(),GUEST_IDLE_MS))throw new ApiError(401,'Your guest session has expired. Sign in again.','GUEST_SESSION_EXPIRED');}
   if(user?.must_change_password)throw new ApiError(403,'Please change your temporary password first.','PASSWORD_CHANGE_REQUIRED');
   if(resource==='ket-material'&&req.method==='GET'){requireUser(user,['teacher','admin']);const file=await readKetMaterial(id);if(!file)throw new ApiError(404,'Material not found.');res.statusCode=200;res.setHeader('Content-Type',file.type);res.setHeader('Content-Disposition','attachment; filename="'+file.filename+'"');res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');return res.end(file.bytes);}
   if(resource==='leaderboard'&&req.method==='GET'){const exam=getExam(url.searchParams.get('exam'));if(!exam)throw new ApiError(404,'Test not found.');return send(200,{exam:exam.id,entries:await repo.leaderboard(exam)});}
   if(resource==='history'&&req.method==='GET'){
    if(!owner)throw new ApiError(401,'Complete registration or sign in first.');const student=id||owner.id;if(student!==owner.id){requireUser(user,['teacher','admin']);if(!await repo.mayTeach(user,student))throw new ApiError(403,'This student is not in your assigned classes.');}return send(200,{attempts:await repo.history(student,user?.role==='teacher'?user.id:null)});
   }
   const canRead=async attempt=>{if(!attempt)throw new ApiError(404,'Attempt not found.');if(owner?.id===attempt.owner_id||user?.role==='admin')return;if(attempt.assignment_id){const assignment=await repo.assignment(attempt.assignment_id);if(user?.role==='teacher'&&assignment&&await repo.canTeachClass(user,assignment.class_id))return;throw new ApiError(403,'This assignment belongs to another class.');}if(!user||!['teacher','admin'].includes(user.role)||attempt.owner_kind!=='user'||!await repo.mayTeach(user,attempt.owner_id))throw new ApiError(403,'This attempt belongs to another learner.');};
   if(resource==='attempts'&&req.method==='POST'){
    if(!owner)throw new ApiError(401,'Complete registration or sign in first.');if(user&&user.role!=='student')throw new ApiError(403,'Use a student account to start a ranked attempt.');const exam=getExam(input.examId);if(!exam)throw new ApiError(404,'Test not found.');const started=await repo.createAttempt(owner,exam);if(!started.attempt)throw new ApiError(409,'Please start the test again.');return send(200,started);
   }
   if(resource==='attempt'&&req.method==='GET'){const attempt=await repo.attempt(id);await canRead(attempt);return send(200,{attempt,review:await repo.reviewForAttempt(id)});}
   if(['draft','submit'].includes(resource)&&req.method==='POST'){
    const attempt=await repo.attempt(id);if(!attempt||attempt.owner_id!==owner?.id)throw new ApiError(403,'You cannot edit this attempt.');if(attempt.submitted_at)return send(200,{attempt,...(resource==='submit'?{completed:false}:{})});if(attempt.assignment_id){const assignment=await repo.assignment(attempt.assignment_id);if(!assignment||!await repo.isEnrolled(assignment.class_id,user?.id))throw new ApiError(403,'You are not enrolled in this class.');if(assignment.closed_at||assignment.class_archived_at)throw new ApiError(409,'This assignment has been cancelled.');}const exam=getExam(attempt.exam_id);if(exam?.version!==attempt.exam_version)throw new ApiError(409,'This test has been updated. Please start a new attempt.');
    let submission;try{submission=validateSubmission(exam,input);}catch(e){throw new ApiError(422,e.message);}
    if(resource==='draft'){await repo.draft(id,owner,submission.answers,submission.writing);return send(200,{ok:true});}
    const result=grade(exam,submission.answers);const submitted=await repo.submit(attempt,owner,submission.answers,submission.writing,result,user?.role==='student');return send(200,submitted);
   }
   if(resource==='writing'&&req.method==='POST'){
    requireUser(user,['student']);const attempt=await repo.attempt(id);if(attempt?.owner_id!==user.id||!attempt.submitted_at)throw new ApiError(403,'Submit your own attempt before requesting writing feedback.');const exam=getExam(attempt.exam_id);if(exam.writingAssessment==='teacher')throw new ApiError(422,'KET writing is saved for teacher assessment.');if(!writingPart(exam))throw new ApiError(422,'This test has no open writing task.');
    if(!process.env.OPENAI_API_KEY&&ai===assessWriting)throw new ApiError(503,'Writing feedback is not available right now. Your writing is saved.');
    let review=await repo.reviewForAttempt(id);
    if(review?.status==='completed')return send(200,{review});
    if(!review){const maximum=Number(await repo.setting('daily_ai_limit'))||10;const day=new Date().toISOString().slice(0,10);if(!await repo.limit('writing:'+user.id+':'+day,maximum,86400))throw new ApiError(429,'Your daily AI Writing limit has been reached.');review=await repo.newReview(attempt,writingHash(exam,attempt.writing),process.env.AI_WRITING_MODEL||'gpt-5.6-terra');}
    const acquired=await repo.acquireReview(review.id);if(!acquired)return send(200,{review:await repo.reviewForAttempt(id)});
    try{const output=await ai(exam,attempt.writing);validateReview(output,exam.levelKey==='movers'?6:5,writingPart(exam).questions.length);await repo.finishReview(review.id,output);}catch(e){await repo.finishReview(review.id,null,['AI_NOT_CONFIGURED','AI_LIMIT_REACHED','INVALID_AI_OUTPUT','AI_REVIEW_UNAVAILABLE'].includes(e.message)?e.message:'AI_PROVIDER_ERROR');}
    return send(200,{review:await repo.reviewForAttempt(id)});
   }
   if(resource==='class-teacher'&&req.method==='POST'){
    requireUser(user,['admin']);const cls=await repo.classById(id);if(!cls||cls.archived_at)throw new ApiError(404,'Class not found.');const teacher=input.teacherId?await repo.user(input.teacherId):null;if(input.teacherId&&(!teacher||teacher.role!=='teacher'||!teacher.active))throw new ApiError(422,'Choose an active teacher.');return send(200,{class:await repo.assignTeacher(cls.id,teacher?.id)});
   }
   if(resource==='class-staff'&&req.method==='POST'){
    requireUser(user,['admin']);const cls=await repo.classById(id);if(!cls||cls.archived_at)throw new ApiError(404,'Class not found.');
    const {teacherIds,assistantIds}=input;if(!Array.isArray(teacherIds)||!Array.isArray(assistantIds)||teacherIds.length>30||assistantIds.length>30)throw new ApiError(422,'Choose valid class staff.');
    const ids=[...teacherIds,...assistantIds];if(new Set(ids).size!==ids.length||ids.some(v=>typeof v!=='string'||!/^[-a-f0-9]{36}$/i.test(v)))throw new ApiError(422,'Choose each staff member only once.');
    for(const staffId of ids){const staff=await repo.user(staffId);if(!staff?.active||staff.role!=='teacher')throw new ApiError(422,'Choose active teacher accounts.');}
    if('classCode' in input&&typeof input.classCode!=='string')throw new ApiError(422,'Enter a valid class code.');const classCode='classCode' in input?text(input.classCode,30).toUpperCase():undefined;if(classCode&&!/^[A-Z0-9_-]{3,30}$/.test(classCode))throw new ApiError(422,'Enter a valid class code.');
    return send(200,{class:await repo.assignClassStaff(id,teacherIds,assistantIds,classCode)});
   }
   if(resource==='class-edit'&&req.method==='POST'){
    requireUser(user,['admin']);const cls=await repo.classById(id);if(!cls)throw new ApiError(404,'Class not found.');const action=input.action;
    if(action==='archive'){if(input.confirm!==true)throw new ApiError(422,'Confirm removing this class.');return send(200,{class:await repo.archiveClass(id,true)});}
    if(!['rename','restore'].includes(action))throw new ApiError(422,'Choose a valid class action.');
    const name=action==='restore'?cls.name:text(input.name,100).normalize('NFC').replace(/\s+/g,' ');if(!name)throw new ApiError(422,'Enter a class name.');
    const duplicate=await repo.q("SELECT id FROM practice_classes WHERE archived_at IS NULL AND id<>$2 AND lower(regexp_replace(trim(name),'\\s+',' ','g'))=lower($1)",[name,id]);if(duplicate.length)throw new ApiError(409,'An active class with this name already exists.');
    if(action==='restore')return send(200,{class:await repo.archiveClass(id,false)});if(cls.archived_at)throw new ApiError(409,'Restore this class before editing it.');return send(200,{class:await repo.renameClass(id,name)});
   }
   if(resource==='class-member'&&req.method==='POST'){
    requireUser(user,['admin']);const cls=await repo.classById(id),student=await repo.user(input.studentId);if(!cls||cls.archived_at)throw new ApiError(404,'Class not found.');if(student?.role!=='student')throw new ApiError(422,'Choose a student account.');
    if(input.action==='remove'){if(input.confirm!==true)throw new ApiError(422,'Confirm removing this learner from the class.');await repo.removeEnrollment(id,student.id);return send(200,{ok:true});}
    if(!['move','copy'].includes(input.action))throw new ApiError(422,'Choose a valid class action.');const target=await repo.classById(input.targetClassId);if(!target||target.archived_at||target.id===id)throw new ApiError(422,'Choose another active class.');
    if(!await repo.isEnrolled(id,student.id)){if(await repo.isEnrolled(target.id,student.id))return send(200,{ok:true});throw new ApiError(409,'This learner is no longer in the source class.');}
    if(!await repo.moveEnrollment(id,target.id,student.id,input.action==='copy'))throw new ApiError(409,'The destination class is no longer available.');return send(200,{ok:true});
   }
   if(resource==='assignments'&&req.method==='GET'){requireUser(user,['student','teacher','admin']);return send(200,{assignments:await repo.assignments(user),serverNow:new Date(now()).toISOString()});}
   if(resource==='assignments'&&req.method==='POST'){
    requireUser(user,['teacher','admin']);const cls=await repo.classById(input.classId);if(!cls||cls.archived_at)throw new ApiError(404,'Class not found.');if(user.role==='teacher'&&!await repo.canTeachClass(user,cls.id))throw new ApiError(403,'This class is not assigned to you.');const exam=getExam(input.examId);if(!exam)throw new ApiError(422,'Choose an available practice test.');const title=text(input.title,160)||exam.title;const assignment=await repo.createAssignment({classId:cls.id,createdBy:user.id,exam,title,instructions:text(input.instructions,2000),dueAt:deadline(input.dueAt,now())});return send(201,{assignment});
   }
   if(resource==='assignment'&&['GET','POST'].includes(req.method)){
    requireUser(user,['teacher','admin']);const assignment=await repo.assignment(id);if(!assignment)throw new ApiError(404,'Assignment not found.');if(user.role==='teacher'&&!await repo.canTeachClass(user,assignment.class_id))throw new ApiError(403,'This class is not assigned to you.');
    if(req.method==='GET')return send(200,{assignment,students:await repo.assignmentResults(assignment),serverNow:new Date(now()).toISOString()});
    if(assignment.closed_at||assignment.class_archived_at)throw new ApiError(409,'This assignment has been cancelled.');const changes=input.close===true?{closedAt:new Date(now()).toISOString()}:{dueAt:deadline(input.dueAt,now())};return send(200,{assignment:await repo.editAssignment(assignment.id,changes)});
   }
   if(resource==='assignment-start'&&req.method==='POST'){
    requireUser(user,['student']);const assignment=await repo.assignment(id);if(!assignment)throw new ApiError(404,'Assignment not found.');if(!await repo.isEnrolled(assignment.class_id,user.id))throw new ApiError(403,'You are not enrolled in this class.');if(assignment.closed_at||assignment.class_archived_at)throw new ApiError(409,'This assignment has been cancelled.');const exam=getExam(assignment.exam_id);if(!exam||exam.version!==assignment.exam_version)throw new ApiError(409,'This test has been updated. Please contact your teacher.');const started=await repo.createAssignedAttempt(assignment,user);if(!started.attempt)throw new ApiError(409,'This assignment is no longer available.');return send(200,{...started,assignment});
   }
   if(resource==='staff'&&req.method==='GET'){requireUser(user,['teacher','admin']);const autoLock=user.role==='admin'?await repo.setting('roster_sync_auto_lock'):false;return send(200,{...await repo.staffData(user),dailyAiLimit:Number(await repo.setting('daily_ai_limit'))||10,rosterSyncAutoLock:typeof autoLock==='boolean'?autoLock:process.env.ROSTER_SYNC_DEACTIVATE_MISSING==='true'});}
   if(resource==='roster-sync-runs'&&req.method==='GET'){requireUser(user,['admin']);return send(200,{runs:await repo.recentRosterSyncRuns(20)});}
   if(resource==='activity'&&req.method==='GET'){
    requireUser(user,['teacher','admin']);const status=url.searchParams.get('status')||'all';
    const offset=Math.max(0,Math.min(10000,Number(url.searchParams.get('offset'))||0));
    if(!Number.isInteger(offset)||!['all','submitted','draft'].includes(status))throw new ApiError(422,'Choose valid activity filters.');
    return send(200,{activities:await repo.learningActivity(user,{student:text(url.searchParams.get('student'),100),status,limit:50,offset})});
   }
   if(resource==='users'&&req.method==='POST'){
    requireUser(user,['admin']);const username=text(input.username,80).toLowerCase(),nickname=text(input.nickname,60),role=input.role;if(!/^[a-z0-9._-]{3,80}$/.test(username)||!nickname||!['student','teacher','admin'].includes(role))throw new ApiError(422,'Enter a valid username, display name and role.');const created=await repo.createUser({username,nickname,role,passwordHash:await passwordHash(input.password || '123'),mustChange:false});return send(201,{user:created});
   }
   if(resource==='user'&&req.method==='POST'){
    requireUser(user,['admin']);const target=await repo.user(id);if(!target)throw new ApiError(404,'Account not found.');if(input.active===false&&target.role==='admin'){const staff=await repo.staffData(user);if(staff.users.filter(u=>u.role==='admin'&&u.active).length<=1)throw new ApiError(409,'The last active administrator cannot be disabled.');}
    const changes={};if(typeof input.active==='boolean')changes.active=input.active;if(text(input.nickname,60))changes.nickname=text(input.nickname,60);if(input.password){changes.passwordHash=await passwordHash(input.password);changes.mustChange=false;}await repo.changeUser(id,changes);return send(200,{ok:true});
   }
   if(resource==='classes'&&req.method==='POST'){
    requireUser(user,['admin']);const name=text(input.name,100);const teacher=input.teacherId?await repo.user(input.teacherId):null;if(!name||input.teacherId&&(!teacher||teacher.role!=='teacher'||!teacher.active))throw new ApiError(422,'Choose a valid class name and teacher.');
    if('classCode' in input&&typeof input.classCode!=='string')throw new ApiError(422,'Enter a valid class code.');const classCode='classCode' in input?text(input.classCode,30).toUpperCase():'';if(classCode&&!/^[A-Z0-9_-]{3,30}$/.test(classCode))throw new ApiError(422,'Enter a valid class code.');
    return send(201,{class:await repo.createClass(name,teacher?.id,classCode||null)});
   }
   if(resource==='enroll'&&req.method==='POST'){requireUser(user,['admin']);const student=await repo.user(input.studentId),cls=await repo.classById(input.classId);if(student?.role!=='student')throw new ApiError(422,'Choose a student account.');if(!cls||cls.archived_at)throw new ApiError(422,'Choose an active class.');await repo.enroll(input.classId,input.studentId);return send(200,{ok:true});}
   if(resource==='settings'&&req.method==='POST'){
    requireUser(user,['admin']);
    let changed=false;
    if('dailyAiLimit' in input){if(!Number.isInteger(input.dailyAiLimit)||input.dailyAiLimit<1||input.dailyAiLimit>100)throw new ApiError(422,'Daily limit must be between 1 and 100.');await repo.setSetting('daily_ai_limit',input.dailyAiLimit);changed=true;}
    if('rosterSyncAutoLock' in input){if(typeof input.rosterSyncAutoLock!=='boolean')throw new ApiError(422,'Choose whether roster sync locks missing student accounts.');await repo.setSetting('roster_sync_auto_lock',input.rosterSyncAutoLock);changed=true;}
    if(!changed)throw new ApiError(422,'Choose a setting to update.');
    return send(200,{ok:true});
   }
   if(resource==='unlock-students'&&req.method==='POST'){
    requireUser(user,['admin']);
    if(input.confirm!==true)throw new ApiError(422,'Confirm unlocking student accounts.');
    const unlocked=await repo.unlockAllStudents();
    return send(200,{ok:true,unlockedCount:unlocked.length});
   }
   if(resource==='review-override'&&req.method==='POST'){
    requireUser(user,['teacher','admin']);const attempt=await repo.attempt(id);await canRead(attempt);const review=await repo.reviewForAttempt(id);if(!review)throw new ApiError(404,'Request an AI review before adjusting its feedback.');const exam=getExam(attempt.exam_id);let value;try{value=validateReview(input.review,exam.levelKey==='movers'?6:5,writingPart(exam).questions.length);}catch{throw new ApiError(422,'Provide complete, valid writing feedback.');}const reason=text(input.reason,1000);if(!reason)throw new ApiError(422,'Please give a reason for this adjustment.');await repo.overrideReview(review,user,value,reason);return send(200,{review:await repo.reviewForAttempt(id),audit:await repo.reviewAudit(review.id)});
   }
   if(resource==='review-audit'&&req.method==='GET'){requireUser(user,['teacher','admin']);const attempt=await repo.attempt(id);await canRead(attempt);const review=await repo.reviewForAttempt(id);return send(200,{audit:review?await repo.reviewAudit(review.id):[]});}
   throw new ApiError(404,'Resource not found.');
  }catch(error){if(error instanceof ApiError)return send(error.status,{message:error.message,code:error.code});if(error.code==='23505')return send(409,{message:'This account or record already exists.'});if(error.code==='22P02'||error.code==='23503')return send(422,{message:'Choose a valid record.'});return send(503,{message:'The service is temporarily unavailable. Your draft remains on this device. Please try again.','code':'SERVICE_UNAVAILABLE'});}
 };
}
