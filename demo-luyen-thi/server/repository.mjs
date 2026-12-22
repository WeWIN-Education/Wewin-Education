import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const classScope=(alias,param)=>`(${alias}.teacher_id=${param} OR EXISTS (SELECT 1 FROM practice_class_staff cs WHERE cs.class_id=${alias}.id AND cs.user_id=${param}))`;
export class Repository{
 constructor(driver){this.driver=driver;}
 async q(text,params=[]){const value=await this.driver.query(text,params);return value.rows||value;}
 async migrate(){const schema=await readFile(new URL('./schema.sql',import.meta.url),'utf8');for(const s of schema.split(';').filter(s=>s.trim()))await this.q(s);await this.ensureClassStaff();await this.ensureRosterSync();}
 async batch(statements){
  if(!statements.length)return [];
  if(typeof this.driver.batch==='function')return this.driver.batch(statements);
  await this.q('BEGIN');
  try{const results=[];for(const [text,params] of statements)results.push(await this.q(text,params));await this.q('COMMIT');return results;}
  catch(error){try{await this.q('ROLLBACK');}catch{}throw error;}
 }
 async ensureClassStaff(){if(!this.classStaffReady)this.classStaffReady=(async()=>{const [row]=await this.q("SELECT to_regclass('public.practice_class_staff') AS ready");if(!row?.ready)await this.q(await readFile(new URL('./class-staff-schema.sql',import.meta.url),'utf8'));})();try{await this.classStaffReady;}catch(error){this.classStaffReady=null;throw error;}}
 async ensureRosterSync(){if(!this.rosterSyncReady)this.rosterSyncReady=(async()=>{const [row]=await this.q("SELECT to_regclass('public.practice_roster_sync_runs') AS ready");if(!row?.ready)await this.q(await readFile(new URL('./roster-sync-schema.sql',import.meta.url),'utf8'));})();try{await this.rosterSyncReady;}catch(error){this.rosterSyncReady=null;throw error;}}
 async userByName(name){return (await this.q('SELECT * FROM practice_users WHERE username=$1',[name.toLowerCase()]))[0];}
 async user(id){return (await this.q('SELECT * FROM practice_users WHERE id=$1',[id]))[0];}
 async createUser({username,nickname,role,passwordHash,mustChange=true}){return (await this.q('INSERT INTO practice_users(id,username,nickname,role,password_hash,must_change_password) VALUES($1,$2,$3,$4,$5,$6) RETURNING id,username,nickname,role,active,must_change_password',[randomUUID(),username.toLowerCase(),nickname,role,passwordHash,mustChange]))[0];}
 async changeUser(id,changes){const columns={nickname:'nickname',active:'active',passwordHash:'password_hash',mustChange:'must_change_password'};const entries=Object.entries(changes).filter(([k])=>columns[k]);if(!entries.length)return;await this.q(`UPDATE practice_users SET ${entries.map(([k],i)=>columns[k]+'=$'+(i+2)).join(',')} WHERE id=$1`,[id,...entries.map(([,v])=>v)]);if(changes.active===false||changes.passwordHash)await this.q('DELETE FROM practice_sessions WHERE user_id=$1',[id]);}
 async unlockAllStudents(){return this.q("UPDATE practice_users SET active=true WHERE role='student' AND active=false RETURNING id");}
 async session(hash){return (await this.q('SELECT u.* FROM practice_sessions s JOIN practice_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active=true',[hash]))[0];}
 async newSession(hash,id){await this.q("INSERT INTO practice_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '30 days')",[hash,id]);}
 async endSession(hash){await this.q('DELETE FROM practice_sessions WHERE token_hash=$1',[hash]);}
 async registerGuest(phoneHash,passwordHash,now,lifetime){return (await this.q(`INSERT INTO practice_guests(id,phone_hash,password_hash,created_at,expires_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(phone_hash) DO UPDATE SET expires_at=CASE WHEN practice_guests.expires_at<=$4 THEN $5 ELSE practice_guests.expires_at END,password_hash=CASE WHEN practice_guests.expires_at<=$4 THEN $3 ELSE practice_guests.password_hash END,created_at=CASE WHEN practice_guests.expires_at<=$4 THEN $4 ELSE practice_guests.created_at END RETURNING *`,[randomUUID(),phoneHash,passwordHash,new Date(now).toISOString(),new Date(now+lifetime).toISOString()]))[0];}
 async guestByPhone(hash){return (await this.q('SELECT * FROM practice_guests WHERE phone_hash=$1',[hash]))[0];}
 async newGuestSession(hash,id,expiresAt,now){await this.q('INSERT INTO practice_guest_sessions(token_hash,guest_id,expires_at,last_activity_at) VALUES($1,$2,$3,$4)',[hash,id,new Date(expiresAt).toISOString(),new Date(now).toISOString()]);}
 async guestSession(hash,id){return (await this.q('SELECT s.*,g.expires_at AS guest_expires_at FROM practice_guest_sessions s JOIN practice_guests g ON g.id=s.guest_id WHERE s.token_hash=$1 AND g.id=$2',[hash,id]))[0];}
 async touchGuestSession(hash,now,idle){return (await this.q('UPDATE practice_guest_sessions s SET last_activity_at=$2 FROM practice_guests g WHERE s.token_hash=$1 AND g.id=s.guest_id AND g.expires_at>$2 AND s.expires_at>$2 AND s.last_activity_at>$3 RETURNING s.guest_id',[hash,new Date(now).toISOString(),new Date(now-idle).toISOString()]))[0];}
 async endGuestSession(hash){await this.q('DELETE FROM practice_guest_sessions WHERE token_hash=$1',[hash]);}
 async limit(bucket,maximum,seconds){const r=await this.q("INSERT INTO practice_limits(bucket,count,expires_at) VALUES($1,1,now()+($2 * interval '1 second')) ON CONFLICT(bucket) DO UPDATE SET count=CASE WHEN practice_limits.expires_at<now() THEN 1 ELSE practice_limits.count+1 END, expires_at=CASE WHEN practice_limits.expires_at<now() THEN excluded.expires_at ELSE practice_limits.expires_at END RETURNING count",[bucket,seconds]);return r[0].count<=maximum;}
 async setting(name){return (await this.q('SELECT value FROM practice_settings WHERE name=$1',[name]))[0]?.value;}
 async setSetting(name,value){await this.q('INSERT INTO practice_settings(name,value) VALUES($1,$2::jsonb) ON CONFLICT(name) DO UPDATE SET value=excluded.value',[name,JSON.stringify(value)]);}
 async createAttempt(owner,exam){const created=(await this.q("INSERT INTO practice_attempts(id,owner_id,owner_kind,exam_id,exam_version) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING *",[randomUUID(),owner.id,owner.kind,exam.id,exam.version]))[0];if(created)return {attempt:created,created:true};const attempt=(await this.q('SELECT * FROM practice_attempts WHERE owner_id=$1 AND exam_id=$2 AND exam_version=$3 AND submitted_at IS NULL AND assignment_id IS NULL',[owner.id,exam.id,exam.version]))[0];return {attempt,created:false};}
 async attempt(id){return (await this.q('SELECT * FROM practice_attempts WHERE id=$1',[id]))[0];}
 async draft(id,owner,answers,writing){return (await this.q('UPDATE practice_attempts SET answers=$3::jsonb,writing=$4::jsonb,updated_at=now() WHERE id=$1 AND owner_id=$2 AND submitted_at IS NULL RETURNING id',[id,owner.id,JSON.stringify(answers),JSON.stringify(writing)]))[0];}
 async submit(attempt,owner,answers,writing,result,rank){
  const [updated] = await this.q(`WITH updated AS (UPDATE practice_attempts SET answers=$3::jsonb,writing=$4::jsonb,result=$5::jsonb,submitted_at=now(),updated_at=now() WHERE id=$1 AND owner_id=$2 AND submitted_at IS NULL RETURNING *), ranked AS (INSERT INTO practice_rankings(student_id,exam_id,exam_version,attempt_id,reading_score,listening_score,total_score) SELECT CASE WHEN $6 THEN $2::uuid ELSE NULL END,exam_id,exam_version,id,$7,$8,$9 FROM updated WHERE $6 ON CONFLICT(student_id,exam_id,exam_version) DO NOTHING RETURNING attempt_id) SELECT id FROM updated`,[attempt.id,owner.id,JSON.stringify(answers),JSON.stringify(writing),JSON.stringify(result),rank,result.reading.score,result.listening.score,result.total]);
  return {attempt:await this.attempt(attempt.id),completed:!!updated};
 }
 async history(ownerId,teacherId=null){const scope=teacherId?`AND (p.assignment_id IS NULL OR EXISTS (SELECT 1 FROM practice_assignments a JOIN practice_classes c ON c.id=a.class_id WHERE a.id=p.assignment_id AND ${classScope('c','$2')}))`:'';return this.q(`SELECT p.id,p.exam_id,p.exam_version,p.created_at,p.submitted_at,p.result FROM practice_attempts p WHERE p.owner_id=$1 ${scope} ORDER BY p.created_at DESC LIMIT 100`,teacherId?[ownerId,teacherId]:[ownerId]);}
 async learningActivity(user,{student='',status='all',limit=50,offset=0}={}){
  const scope=user.role==='admin'?'true':`a.owner_kind='user' AND EXISTS (SELECT 1 FROM practice_enrollments pe JOIN practice_classes pc ON pc.id=pe.class_id WHERE pe.student_id::text=a.owner_id AND ${classScope('pc','$1')} AND pc.archived_at IS NULL) AND (a.assignment_id IS NULL OR EXISTS (SELECT 1 FROM practice_assignments pa JOIN practice_classes pc ON pc.id=pa.class_id WHERE pa.id=a.assignment_id AND ${classScope('pc','$1')}))`;
  const params=user.role==='admin'?[]:[user.id];
  const conditions=[scope];
  if(student){params.push(student);conditions.push(`a.owner_id=$${params.length}`);}
  if(status==='submitted')conditions.push('a.submitted_at IS NOT NULL');
  if(status==='draft')conditions.push('a.submitted_at IS NULL');
  params.push(limit,offset);
  return this.q(`SELECT a.id,a.exam_id,a.exam_version,a.created_at,a.submitted_at,a.owner_kind,u.nickname,u.username,u.role,a.result->>'total' AS total_score FROM practice_attempts a LEFT JOIN practice_users u ON u.id::text=a.owner_id AND a.owner_kind='user' WHERE ${conditions.join(' AND ')} ORDER BY COALESCE(a.submitted_at,a.created_at) DESC,a.id LIMIT $${params.length-1} OFFSET $${params.length}`,params);
 }
 /** Admin-scope lean list for WeWIN Admin Panel hub (Bearer). */
 async hubLearningActivity({q='',status='all',limit=50,offset=0}={}){
  const params=[];
  const conditions=['true'];
  if(status==='submitted')conditions.push('a.submitted_at IS NOT NULL');
  if(status==='draft')conditions.push('a.submitted_at IS NULL');
  const needle=String(q||'').trim();
  if(needle){
   params.push('%'+needle.replace(/[%_]/g,'\\$&')+'%');
   conditions.push(`(u.nickname ILIKE $${params.length} ESCAPE '\\' OR u.username ILIKE $${params.length} ESCAPE '\\' OR a.exam_id ILIKE $${params.length} ESCAPE '\\' OR a.id::text ILIKE $${params.length} ESCAPE '\\')`);
  }
  params.push(limit,offset);
  return this.q(`SELECT a.id,a.exam_id,a.exam_version,a.created_at,a.submitted_at,a.owner_kind,u.nickname,u.username,u.role,a.result->>'total' AS total_score FROM practice_attempts a LEFT JOIN practice_users u ON u.id::text=a.owner_id AND a.owner_kind='user' WHERE ${conditions.join(' AND ')} ORDER BY COALESCE(a.submitted_at,a.created_at) DESC,a.id LIMIT $${params.length-1} OFFSET $${params.length}`,params);
 }
 async leaderboard(exam){return this.q(`SELECT u.nickname,r.reading_score,r.listening_score,r.total_score,(a.result->'reading'->>'correct')::int AS reading_correct,(a.result->'reading'->>'total')::int AS reading_total,(a.result->'listening'->>'correct')::int AS listening_correct,(a.result->'listening'->>'total')::int AS listening_total,rank() OVER(ORDER BY r.total_score DESC) AS rank FROM practice_rankings r JOIN practice_users u ON u.id=r.student_id JOIN practice_attempts a ON a.id=r.attempt_id WHERE r.exam_id=$1 AND r.exam_version=$2 AND u.active=true ORDER BY r.total_score DESC,r.submitted_at ASC LIMIT 100`,[exam.id,exam.version]);}
 async mayTeach(teacher,student){return teacher.role==='admin'||!!(await this.q(`SELECT 1 FROM practice_enrollments e JOIN practice_classes c ON c.id=e.class_id WHERE e.student_id=$1 AND ${classScope('c','$2')} AND c.archived_at IS NULL LIMIT 1`,[student,teacher.id]))[0];}
 async staffData(user){
  const admin=user.role==='admin',scope=admin?'true':classScope('c','$1'),params=admin?[]:[user.id],visible=admin?'true':'c.archived_at IS NULL';
  const users=admin?await this.q('SELECT id,username,nickname,role,active,must_change_password FROM practice_users ORDER BY created_at DESC'):await this.q(`SELECT DISTINCT u.id,u.username,u.nickname,u.role,u.active,u.must_change_password FROM practice_users u JOIN practice_enrollments e ON e.student_id=u.id JOIN practice_classes c ON c.id=e.class_id WHERE ${scope} AND c.archived_at IS NULL ORDER BY u.nickname`,params);
  const classes=await this.q(`SELECT c.*,t.nickname AS teacher_name FROM practice_classes c LEFT JOIN practice_users t ON t.id=c.teacher_id WHERE ${scope} AND ${visible} ORDER BY c.name`,params);
  const enrollments=admin?await this.q('SELECT * FROM practice_enrollments'):await this.q(`SELECT e.* FROM practice_enrollments e JOIN practice_classes c ON c.id=e.class_id WHERE ${scope} AND c.archived_at IS NULL`,params);
  const classStaff=await this.q(`SELECT c.id AS class_id,u.id AS user_id,u.nickname,u.username,'teacher'::text AS role,true AS is_primary FROM practice_classes c JOIN practice_users u ON u.id=c.teacher_id WHERE ${scope} AND ${visible} UNION ALL SELECT c.id,s.user_id,u.nickname,u.username,s.role,false AS is_primary FROM practice_class_staff s JOIN practice_classes c ON c.id=s.class_id JOIN practice_users u ON u.id=s.user_id WHERE ${scope} AND ${visible} AND s.user_id IS DISTINCT FROM c.teacher_id`,params);
  const rosterSyncRuns=admin?await this.recentRosterSyncRuns(15):[];
  return {users,classes,enrollments,classStaff,rosterSyncRuns};
 }
 async createClass(name,teacherId,classCode=null){
  if(classCode)return (await this.q('INSERT INTO practice_classes(id,name,teacher_id,class_code) VALUES($1,$2,$3,$4) RETURNING *',[randomUUID(),name,teacherId||null,classCode]))[0];
  return (await this.q('INSERT INTO practice_classes(id,name,teacher_id) VALUES($1,$2,$3) RETURNING *',[randomUUID(),name,teacherId||null]))[0];
 }
 async classById(id){return (await this.q('SELECT * FROM practice_classes WHERE id=$1',[id]))[0];}
 async renameClass(id,name){return (await this.q('UPDATE practice_classes SET name=$2 WHERE id=$1 RETURNING *',[id,name]))[0];}
 async archiveClass(id,archived){return (await this.q('UPDATE practice_classes SET archived_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1 RETURNING *',[id,archived]))[0];}
 async removeEnrollment(classId,studentId){await this.q('DELETE FROM practice_enrollments WHERE class_id=$1 AND student_id=$2',[classId,studentId]);}
 async moveEnrollment(sourceId,targetId,studentId,keepSource){return (await this.q(`WITH target AS (SELECT id FROM practice_classes WHERE id=$2 AND archived_at IS NULL), added AS (INSERT INTO practice_enrollments(class_id,student_id) SELECT id,$3 FROM target ON CONFLICT DO NOTHING), removed AS (DELETE FROM practice_enrollments WHERE class_id=$1 AND student_id=$3 AND NOT $4 AND EXISTS (SELECT 1 FROM target)) SELECT id FROM target`,[sourceId,targetId,studentId,keepSource]))[0];}
 async assignTeacher(id,teacherId){return (await this.q('UPDATE practice_classes SET teacher_id=$2 WHERE id=$1 RETURNING *',[id,teacherId||null]))[0];}
 async canTeachClass(user,classId){return user.role==='admin'||!!(await this.q(`SELECT 1 FROM practice_classes c WHERE c.id=$1 AND ${classScope('c','$2')}`,[classId,user.id]))[0];}
 async assignClassStaff(id,teacherIds,assistantIds,classCode){
  const members=[...teacherIds.slice(1).map(user_id=>({user_id,role:'teacher'})),...assistantIds.map(user_id=>({user_id,role:'assistant'}))];
  return (await this.q(`WITH changed AS (UPDATE practice_classes SET teacher_id=$2,class_code=CASE WHEN $5::boolean THEN $4::text ELSE class_code END WHERE id=$1 RETURNING *), removed AS (DELETE FROM practice_class_staff WHERE class_id=$1 AND NOT (user_id=ANY($3::uuid[]))), added AS (INSERT INTO practice_class_staff(class_id,user_id,role) SELECT c.id,m.user_id,m.role FROM changed c CROSS JOIN jsonb_to_recordset($6::jsonb) AS m(user_id uuid,role text) ON CONFLICT(class_id,user_id) DO UPDATE SET role=excluded.role) SELECT * FROM changed`,[id,teacherIds[0]||null,members.map(m=>m.user_id),classCode||null,classCode!==undefined,JSON.stringify(members)]))[0];
 }
 async isEnrolled(classId,studentId){return !!(await this.q('SELECT 1 FROM practice_enrollments WHERE class_id=$1 AND student_id=$2',[classId,studentId]))[0];}
 async assignment(id){return (await this.q('SELECT a.*,c.name AS class_name,c.teacher_id,c.archived_at AS class_archived_at FROM practice_assignments a JOIN practice_classes c ON c.id=a.class_id WHERE a.id=$1',[id]))[0];}
 async createAssignment({classId,createdBy,exam,title,instructions,dueAt}){return (await this.q('INSERT INTO practice_assignments(id,class_id,created_by,exam_id,exam_version,title,instructions,due_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *',[randomUUID(),classId,createdBy,exam.id,exam.version,title,instructions,dueAt]))[0];}
 async editAssignment(id,{dueAt,closedAt}){if(closedAt)return (await this.q('UPDATE practice_assignments SET closed_at=$2 WHERE id=$1 RETURNING *',[id,closedAt]))[0];return (await this.q('UPDATE practice_assignments SET due_at=$2 WHERE id=$1 RETURNING *',[id,dueAt]))[0];}
 async assignments(user){
  if(user.role==='student')return this.q(`SELECT a.*,c.name AS class_name,t.nickname AS teacher_name,p.id AS attempt_id,p.created_at AS started_at,p.submitted_at,p.result FROM practice_assignments a JOIN practice_classes c ON c.id=a.class_id JOIN practice_enrollments e ON e.class_id=c.id AND e.student_id=$1 LEFT JOIN practice_users t ON t.id=c.teacher_id LEFT JOIN practice_attempts p ON p.assignment_id=a.id AND p.owner_id=$1::text WHERE a.closed_at IS NULL AND c.archived_at IS NULL ORDER BY (p.submitted_at IS NOT NULL),a.due_at,a.created_at DESC LIMIT 200`,[user.id]);
  return this.q(`SELECT a.*,c.name AS class_name,t.nickname AS teacher_name,(SELECT count(*)::int FROM practice_users u WHERE u.role='student' AND ((u.active=true AND EXISTS (SELECT 1 FROM practice_enrollments e WHERE e.student_id=u.id AND e.class_id=c.id)) OR EXISTS (SELECT 1 FROM practice_attempts p WHERE p.assignment_id=a.id AND p.owner_id=u.id::text))) AS student_count,(SELECT count(*)::int FROM practice_attempts p WHERE p.assignment_id=a.id AND p.submitted_at IS NOT NULL) AS submitted_count FROM practice_assignments a JOIN practice_classes c ON c.id=a.class_id LEFT JOIN practice_users t ON t.id=c.teacher_id ${user.role==='admin'?'':`WHERE ${classScope('c','$1')}`} ORDER BY (a.closed_at IS NOT NULL),a.due_at DESC LIMIT 200`,user.role==='admin'?[]:[user.id]);
 }
 async assignmentResults(assignment){return this.q(`SELECT u.id AS student_id,u.nickname,u.username,p.id AS attempt_id,p.created_at AS started_at,p.submitted_at,p.result FROM practice_users u LEFT JOIN practice_attempts p ON p.owner_id=u.id::text AND p.assignment_id=$1 WHERE u.role='student' AND ((u.active=true AND EXISTS (SELECT 1 FROM practice_enrollments e WHERE e.class_id=$2 AND e.student_id=u.id)) OR p.id IS NOT NULL) ORDER BY u.nickname,u.username`,[assignment.id,assignment.class_id]);}
 async createAssignedAttempt(assignment,user){const newId=randomUUID();const [attempt]=await this.q(`INSERT INTO practice_attempts(id,owner_id,owner_kind,exam_id,exam_version,assignment_id) SELECT $1,$2,'user',a.exam_id,a.exam_version,a.id FROM practice_assignments a JOIN practice_enrollments e ON e.class_id=a.class_id AND e.student_id=$2::uuid WHERE a.id=$3 AND a.closed_at IS NULL ON CONFLICT(assignment_id,owner_id) WHERE assignment_id IS NOT NULL DO UPDATE SET owner_id=excluded.owner_id RETURNING *`,[newId,user.id,assignment.id]);return {attempt,created:attempt?.id===newId};}
 async enroll(classId,studentId){await this.q('INSERT INTO practice_enrollments(class_id,student_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[classId,studentId]);}
 async reviewForAttempt(id){return (await this.q('SELECT * FROM practice_reviews WHERE attempt_id=$1',[id]))[0];}
 async newReview(attempt,hash,model){return (await this.q("INSERT INTO practice_reviews(id,attempt_id,student_id,content_hash,status,model,rubric_version) VALUES($1,$2,$3,$4,'pending',$5,'wewin-writing-v1') ON CONFLICT(attempt_id) DO UPDATE SET attempt_id=excluded.attempt_id RETURNING *",[randomUUID(),attempt.id,attempt.owner_id,hash,model]))[0];}
 async acquireReview(id){return (await this.q("UPDATE practice_reviews SET status='processing',retries=retries+1,updated_at=now(),error_code=NULL WHERE id=$1 AND retries<3 AND (status IN ('pending','failed') OR (status='processing' AND updated_at<now()-interval '2 minutes')) RETURNING *",[id]))[0];}
 async finishReview(id,result,error=null){await this.q('UPDATE practice_reviews SET status=$2,original=$3::jsonb,error_code=$4,updated_at=now() WHERE id=$1',[id,error?'failed':'completed',result?JSON.stringify(result):null,error]);}
 async overrideReview(review,teacher,value,reason){await this.q('WITH changed AS (UPDATE practice_reviews SET teacher_override=$3::jsonb,updated_at=now() WHERE id=$1 RETURNING id) INSERT INTO practice_review_audit(id,review_id,teacher_id,previous_value,new_value,reason) SELECT $2,id,$4,$5::jsonb,$3::jsonb,$6 FROM changed',[review.id,randomUUID(),JSON.stringify(value),teacher.id,JSON.stringify(review.teacher_override||review.original),reason]);}
 async reviewAudit(id){return this.q('SELECT teacher_id,previous_value,new_value,reason,created_at FROM practice_review_audit WHERE review_id=$1 ORDER BY created_at',[id]);}
 async rosterSnapshot(){
  await this.ensureClassStaff();
  await this.ensureRosterSync();
  const [classes,users,enrollments,classStaff]=await Promise.all([
   this.q('SELECT id,name,class_code,teacher_id,archived_at FROM practice_classes ORDER BY created_at,id'),
   this.q('SELECT id,username,nickname,role,active,must_change_password FROM practice_users ORDER BY created_at,id'),
   this.q('SELECT class_id,student_id FROM practice_enrollments'),
   this.q('SELECT class_id,user_id,role FROM practice_class_staff'),
  ]);
  return {classes,users,enrollments,classStaff};
 }
 async applyRosterSyncPlan(plan,run){
  await this.ensureClassStaff();
  await this.ensureRosterSync();
  const statements=[['SELECT pg_advisory_xact_lock(79601130)',[]]];
  if(plan.classesToAttachCode.length){
   statements.push([
    'UPDATE practice_classes c SET class_code=v.class_code,name=v.name FROM jsonb_to_recordset($1::jsonb) AS v(id uuid,class_code text,name text) WHERE c.id=v.id AND c.class_code IS NULL',
    [JSON.stringify(plan.classesToAttachCode)],
   ]);
  }
  if(plan.classesToUpdate.length){
   statements.push([
    'UPDATE practice_classes c SET name=v.name,archived_at=CASE WHEN v.restore THEN NULL ELSE c.archived_at END FROM jsonb_to_recordset($1::jsonb) AS v(id uuid,name text,restore boolean) WHERE c.id=v.id',
    [JSON.stringify(plan.classesToUpdate)],
   ]);
  }
  if(plan.classesToCreate.length){
   statements.push([
    'INSERT INTO practice_classes(id,name,class_code) SELECT v.id,v.name,v.class_code FROM jsonb_to_recordset($1::jsonb) AS v(id uuid,name text,class_code text)',
    [JSON.stringify(plan.classesToCreate)],
   ]);
  }
  if(plan.studentsToCreate.length){
   statements.push([
    "INSERT INTO practice_users(id,username,nickname,role,password_hash,active,must_change_password) SELECT v.id,v.username,v.nickname,'student',v.password_hash,true,false FROM jsonb_to_recordset($1::jsonb) AS v(id uuid,username text,nickname text,password_hash text)",
    [JSON.stringify(plan.studentsToCreate)],
   ]);
  }
  if(plan.studentsToUpdate.length){
   statements.push([
    "UPDATE practice_users u SET nickname=v.nickname,active=true FROM jsonb_to_recordset($1::jsonb) AS v(id uuid,nickname text) WHERE u.id=v.id AND u.role='student'",
    [JSON.stringify(plan.studentsToUpdate)],
   ]);
  }
  if(plan.studentsToDeactivate.length){
   const ids=plan.studentsToDeactivate.map(s=>s.id);
   statements.push(["UPDATE practice_users SET active=false WHERE role='student' AND id=ANY($1::uuid[])",[ids]]);
   statements.push(['DELETE FROM practice_sessions WHERE user_id=ANY($1::uuid[])',[ids]]);
  }
  if(plan.enrollmentsToRemove.length){
   statements.push([
    'DELETE FROM practice_enrollments e USING jsonb_to_recordset($1::jsonb) AS v(class_id uuid,student_id uuid) WHERE e.class_id=v.class_id AND e.student_id=v.student_id',
    [JSON.stringify(plan.enrollmentsToRemove)],
   ]);
  }
  if(plan.enrollmentsToAdd.length){
   statements.push([
    'INSERT INTO practice_enrollments(class_id,student_id) SELECT v.class_id,v.student_id FROM jsonb_to_recordset($1::jsonb) AS v(class_id uuid,student_id uuid) ON CONFLICT DO NOTHING',
    [JSON.stringify(plan.enrollmentsToAdd)],
   ]);
  }
  if(plan.classStaffToUpdate?.length){
   const classIds=plan.classStaffToUpdate.map(c=>c.class_id);
   statements.push([
    'UPDATE practice_classes c SET teacher_id=v.teacher_id FROM jsonb_to_recordset($1::jsonb) AS v(class_id uuid,teacher_id uuid) WHERE c.id=v.class_id',
    [JSON.stringify(plan.classStaffToUpdate.map(c=>({class_id:c.class_id,teacher_id:c.teacher_id})))],
   ]);
   statements.push([
    'DELETE FROM practice_class_staff WHERE class_id=ANY($1::uuid[])',
    [classIds],
   ]);
   const staffMembers=plan.classStaffToUpdate.flatMap(c=>c.members.map(m=>({class_id:c.class_id,user_id:m.user_id,role:m.role})));
   if(staffMembers.length){
    statements.push([
     'INSERT INTO practice_class_staff(class_id,user_id,role) SELECT v.class_id,v.user_id,v.role FROM jsonb_to_recordset($1::jsonb) AS v(class_id uuid,user_id uuid,role text) ON CONFLICT(class_id,user_id) DO UPDATE SET role=excluded.role',
     [JSON.stringify(staffMembers)],
    ]);
   }
  }
  if(run){
   statements.push([
    'INSERT INTO practice_roster_sync_runs(id,trigger_source,dry_run,status,actor,summary,error_code) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',
    [run.id,run.triggerSource,Boolean(run.dryRun),run.status,run.actor||'',JSON.stringify(run.summary||{}),run.errorCode||null],
   ]);
  }
  await this.batch(statements);
 }
 async recordRosterSyncRun(run){
  await this.ensureRosterSync();
  await this.q(
   'INSERT INTO practice_roster_sync_runs(id,trigger_source,dry_run,status,actor,summary,error_code) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',
   [run.id,run.triggerSource,Boolean(run.dryRun),run.status,run.actor||'',JSON.stringify(run.summary||{}),run.errorCode||null]
  );
 }
 async recentRosterSyncRuns(limit=15){
  await this.ensureRosterSync();
  return this.q('SELECT id,trigger_source,dry_run,status,actor,summary,error_code,created_at FROM practice_roster_sync_runs ORDER BY created_at DESC LIMIT $1',[Math.max(1,Math.min(50,Number(limit)||15))]);
 }
}
let instance;
let flyers16Correction;
export async function productionRepository(){if(!process.env.DATABASE_URL)return null;if(!instance){const {neon}=await import('@neondatabase/serverless');const sql=neon(process.env.DATABASE_URL);instance=new Repository({query:(text,params)=>sql.query(text,params),batch:statements=>sql.transaction(statements.map(([text,params])=>sql.query(text,params)))});}await instance.ensureClassStaff();await instance.ensureRosterSync();if(!flyers16Correction)flyers16Correction=import('./flyers16-correction.mjs').then(({correctFlyers16Results})=>correctFlyers16Results(instance)).catch(error=>{flyers16Correction=null;throw error;});await flyers16Correction;return instance;}
