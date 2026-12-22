import {createHash,randomUUID,timingSafeEqual} from 'node:crypto';
import {passwordHash} from './passwords.mjs';
import {productionRepository} from './repository.mjs';

const MAX_BODY_BYTES=2*1024*1024;
const MAX_ROWS=5000;
const USERNAME_RE=/^[a-z0-9._-]{3,80}$/;
const CLASS_CODE_RE=/^[A-Z0-9_-]{3,30}$/;
const FORMULA_ERROR_RE=/^(?:#(?:REF!|N\/A|VALUE!|NAME\?|ERROR!|DIV\/0!|NUM!|NULL!)|loading\.\.\.)$/i;
const DETAIL_LIMIT=50;
const SAFETY_MIN_STUDENTS=20;
const SAFETY_MAX_DEACTIVATE_RATIO=0.30;
const SAFETY_MAX_UNENROLL_RATIO=0.40;
const REQUIRED_SOURCES=['xvnt','ntl'];

export function cleanText(value,max=100){
 return String(value??'').normalize('NFC').replace(/\s+/g,' ').trim().slice(0,max);
}

export function formatClassName(value){
 return cleanText(value,100).replace(/[-–—]+/g,' ').replace(/\s+/g,' ').trim().toLocaleUpperCase('vi');
}

export function normalizeClassNameKey(name){
 return formatClassName(name).toLowerCase();
}

export function normalizePersonName(value){
 return cleanText(value,100).toLocaleLowerCase('vi');
}

function normalizePersonLoose(value){
 return normalizePersonName(value).replace(/[.,]/g,' ').replace(/\s+/g,' ').trim();
}

function suggestTeacherUsername(name){
 const cleaned=cleanText(name,100).replace(/^(?:mr|ms|mrs|miss|thầy|cô)\.?\s+/i,'').trim();
 const parts=cleaned.split(/\s+/).filter(Boolean);
 const picked=parts.length>=2?parts.slice(-2):parts;
 return picked.join('').toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}/gu,'').replace(/đ/g,'d').replace(/[^a-z0-9]/g,'');
}

function configuredSecret(secretOverride){
 const raw=typeof secretOverride==='function'?secretOverride():(secretOverride??process.env.ROSTER_SYNC_SECRET);
 const value=typeof raw==='string'?raw.trim():'';
 return value.length>=32?value:null;
}

export function parseProtectedUsernames(raw=process.env.ROSTER_SYNC_PROTECTED_USERNAMES){
 if(!raw)return new Set();
 const list=Array.isArray(raw)?raw:String(raw).split(',');
 return new Set(list.map(v=>String(v||'').trim().toLowerCase()).filter(Boolean));
}

/** Constant-time Bearer authentication for Google Apps Script / server sync. */
export function authorizeRosterSyncBearer(req,{secret}={}){
 const expected=configuredSecret(secret);
 if(!expected)return {ok:false,status:503,code:'ROSTER_SYNC_NOT_CONFIGURED',message:'Roster sync secret is not configured.'};
 const auth=String(req.headers.authorization||'');
 const match=/^Bearer\s+(\S+)$/i.exec(auth);
 if(!match)return {ok:false,status:401,code:'UNAUTHORIZED',message:'Missing or invalid authorization token.'};
 const a=createHash('sha256').update(match[1]).digest();
 const b=createHash('sha256').update(expected).digest();
 if(!timingSafeEqual(a,b))return {ok:false,status:401,code:'UNAUTHORIZED',message:'Invalid authorization token.'};
 return {ok:true};
}

async function readJsonBody(req){
 if(!String(req.headers['content-type']||'').startsWith('application/json')){
  return {error:{status:415,code:'UNSUPPORTED_MEDIA_TYPE',message:'Send JSON data.'}};
 }
 if(Number(req.headers['content-length'])>MAX_BODY_BYTES){
  return {error:{status:413,code:'PAYLOAD_TOO_LARGE',message:'Roster payload is too large.'}};
 }
 try{
  if(req.body!==undefined){
   const parsed=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {error:{status:400,code:'INVALID_JSON',message:'Payload must be a JSON object.'}};
   return {data:parsed};
  }
  let raw='';
  for await(const chunk of req){
   raw+=chunk;
   if(Buffer.byteLength(raw)>MAX_BODY_BYTES)return {error:{status:413,code:'PAYLOAD_TOO_LARGE',message:'Roster payload is too large.'}};
  }
  const parsed=JSON.parse(raw||'{}');
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))return {error:{status:400,code:'INVALID_JSON',message:'Payload must be a JSON object.'}};
  return {data:parsed};
 }catch{
  return {error:{status:400,code:'INVALID_JSON',message:'Invalid JSON payload.'}};
 }
}

export function normalizeRosterInput(payload){
 if(!payload||typeof payload!=='object'||!Array.isArray(payload.rows)){
  return {error:{status:422,code:'INVALID_INPUT',message:'Payload must include a rows array.'}};
 }
 if(payload.rows.length>MAX_ROWS){
  return {error:{status:422,code:'TOO_MANY_ROWS',message:`Payload exceeds maximum of ${MAX_ROWS} rows.`}};
 }
 const triggerSource=['scheduled','manual','api'].includes(payload.triggerSource)?payload.triggerSource:'api';
 const dryRun=payload.dryRun===true;
 const force=triggerSource==='scheduled'?false:payload.force===true;
 const allowPartialSources=payload.allowPartialSources===true;
 const actor=cleanText(payload.actor,120);
 const rawSources=Array.isArray(payload.sources)?payload.sources.map(s=>String(s||'').trim().toLowerCase()).filter(Boolean):[];
 const sources=[...new Set(rawSources)];

 if(!allowPartialSources&&!REQUIRED_SOURCES.every(s=>sources.includes(s))){
  return {error:{status:422,code:'INCOMPLETE_SOURCES',message:'Both XVNT and NTL sources are required for a full roster sync.'}};
 }

 const classesByCode=new Map();
 const studentsByUsername=new Map();
 const invalidRows=[];
 const conflictingClassCodes=[];
 const seenConflicts=new Set();
 let validRows=0;

 for(let i=0;i<payload.rows.length;i++){
  const row=payload.rows[i];
  if(!row||typeof row!=='object')continue;
  const source=cleanText(row.source||'',30);
  const rowNumber=Number.isInteger(row.rowNumber)?row.rowNumber:i+2;
  const rawNickname=String(row.nickname??'').trim();
  const rawClassName=String(row.className??'').trim();
  const rawUsername=String(row.username??'').trim();
  const rawClassCode=String(row.classCode??'').trim();

  if(!rawNickname&&!rawClassName&&!rawUsername&&!rawClassCode)continue;

  for(const [field,val] of [['nickname',rawNickname],['className',rawClassName],['username',rawUsername],['classCode',rawClassCode]]){
   if(FORMULA_ERROR_RE.test(val)){
    return {
     error:{
      status:422,
      code:'FORMULA_ERROR_DETECTED',
      message:`Sheet formula error "${val}" detected in ${source||'sheet'} row ${rowNumber} (${field}). Sync aborted.`,
     },
    };
   }
  }

  const nickname=cleanText(rawNickname,100);
  const className=formatClassName(rawClassName);
  const username=rawUsername.toLowerCase();
  const classCode=rawClassCode.toUpperCase();

  if(!nickname||!className||!username||!classCode){
   invalidRows.push({source,rowNumber,reason:'MISSING_REQUIRED_FIELD',username:rawUsername,classCode:rawClassCode});
   continue;
  }
  if(!USERNAME_RE.test(username)){
   invalidRows.push({source,rowNumber,reason:'INVALID_USERNAME',username:rawUsername,classCode});
   continue;
  }
  if(!CLASS_CODE_RE.test(classCode)){
   invalidRows.push({source,rowNumber,reason:'INVALID_CLASS_CODE',username,classCode:rawClassCode});
   continue;
  }

  validRows+=1;
  const existingClass=classesByCode.get(classCode);
  if(!existingClass){
   classesByCode.set(classCode,{classCode,name:className,sources:new Set(source?[source]:[])});
  }else{
   if(source)existingClass.sources.add(source);
   if(normalizeClassNameKey(existingClass.name)!==normalizeClassNameKey(className)){
    const key=classCode+'|'+className;
    if(!seenConflicts.has(key)){
     seenConflicts.add(key);
     conflictingClassCodes.push({classCode,keptName:existingClass.name,otherName:className,source,rowNumber});
    }
   }
  }

  const existingStudent=studentsByUsername.get(username);
  if(!existingStudent){
   studentsByUsername.set(username,{username,nickname,classCodes:new Set([classCode])});
  }else{
   existingStudent.classCodes.add(classCode);
  }
 }

 if(classesByCode.size===0||studentsByUsername.size===0){
  return {error:{status:422,code:'EMPTY_ROSTER',message:'No valid student/class rows were found in the roster payload.'}};
 }

 const staffRows=[];
 if(Array.isArray(payload.staffRows)){
  if(payload.staffRows.length>MAX_ROWS){
   return {error:{status:422,code:'TOO_MANY_STAFF_ROWS',message:`Staff payload exceeds maximum of ${MAX_ROWS} rows.`}};
  }
  const seenStaffClass=new Set();
  for(let i=0;i<payload.staffRows.length;i++){
   const row=payload.staffRows[i];
   if(!row||typeof row!=='object')continue;
   const rowNumber=Number.isInteger(row.rowNumber)?row.rowNumber:i+2;
   const rawCode=String(row.classCode??'').trim();
   if(!rawCode)continue;
   const fields=[
    ['classCode',rawCode],
    ['className',String(row.className??'').trim()],
    ['teacher1',String(row.teacher1??'').trim()],
    ['teacher2',String(row.teacher2??'').trim()],
    ['assistant1',String(row.assistant1??'').trim()],
    ['assistant2',String(row.assistant2??'').trim()],
   ];
   for(const [field,val] of fields){
    if(val&&FORMULA_ERROR_RE.test(val)){
     return {
      error:{
       status:422,
       code:'FORMULA_ERROR_DETECTED',
       message:`Sheet formula error "${val}" detected in CL row ${rowNumber} (${field}). Sync aborted.`,
      },
     };
    }
   }
   const classCode=rawCode.toUpperCase();
   if(!CLASS_CODE_RE.test(classCode))continue;
   if(seenStaffClass.has(classCode))continue;
   seenStaffClass.add(classCode);
   staffRows.push({
    rowNumber,
    classCode,
    className:formatClassName(row.className||''),
    teachers:[cleanText(row.teacher1,100),cleanText(row.teacher2,100)].filter(Boolean),
    assistants:[cleanText(row.assistant1,100),cleanText(row.assistant2,100)].filter(Boolean),
   });
  }
 }

 return {
  data:{
   triggerSource,
   dryRun,
   force,
   actor,
   sources,
   rowsReceived:payload.rows.length,
   validRows,
   classesByCode,
   studentsByUsername,
   staffRows,
   invalidRows,
   conflictingClassCodes,
  },
 };
}

export function computeRosterDiff(snapshot,normalized,{protectedUsernames=new Set(),deactivateMissing=false,idFactory=randomUUID}={}){
 const existingClassesByCode=new Map();
 const codelessActiveByName=new Map();
 const duplicateCodelessNames=new Set();
 const existingClassById=new Map();

 for(const cls of snapshot.classes){
  existingClassById.set(cls.id,cls);
  if(cls.class_code){
   existingClassesByCode.set(String(cls.class_code).trim().toUpperCase(),cls);
  }else if(!cls.archived_at){
   const key=normalizeClassNameKey(cls.name);
   if(codelessActiveByName.has(key))duplicateCodelessNames.add(key);
   else codelessActiveByName.set(key,cls);
  }
 }
 for(const dup of duplicateCodelessNames)codelessActiveByName.delete(dup);

 const classesToCreate=[];
 const classesToAttachCode=[];
 const classesToUpdate=[];
 const classIdByCode=new Map();
 const classMetaById=new Map();
 const matchedCodelessIds=new Set();

 for(const desired of normalized.classesByCode.values()){
  const byCode=existingClassesByCode.get(desired.classCode);
  if(byCode){
   classIdByCode.set(desired.classCode,byCode.id);
   classMetaById.set(byCode.id,{id:byCode.id,name:desired.name,classCode:desired.classCode});
   const restore=Boolean(byCode.archived_at);
   const renamed=byCode.name!==desired.name;
   if(restore||renamed){
    classesToUpdate.push({id:byCode.id,class_code:desired.classCode,name:desired.name,previousName:byCode.name,restore,renamed});
   }
   continue;
  }
  const byName=codelessActiveByName.get(normalizeClassNameKey(desired.name));
  if(byName&&!matchedCodelessIds.has(byName.id)){
   matchedCodelessIds.add(byName.id);
   classIdByCode.set(desired.classCode,byName.id);
   classMetaById.set(byName.id,{id:byName.id,name:desired.name,classCode:desired.classCode});
   classesToAttachCode.push({id:byName.id,class_code:desired.classCode,name:desired.name,previousName:byName.name});
   continue;
  }
  const newId=idFactory();
  classIdByCode.set(desired.classCode,newId);
  classMetaById.set(newId,{id:newId,name:desired.name,classCode:desired.classCode});
  classesToCreate.push({id:newId,name:desired.name,class_code:desired.classCode});
 }

 const managedClassIds=new Set();
 const managedClassesEmptied=[];
 const unmatchedWebClassesWithoutCode=[];

 for(const cls of snapshot.classes){
  if(cls.class_code){
   const code=String(cls.class_code).trim().toUpperCase();
   managedClassIds.add(cls.id);
   if(!classMetaById.has(cls.id))classMetaById.set(cls.id,{id:cls.id,name:cls.name,classCode:code});
   if(!cls.archived_at&&!normalized.classesByCode.has(code)){
    managedClassesEmptied.push({id:cls.id,name:cls.name,classCode:code});
   }
  }else if(matchedCodelessIds.has(cls.id)){
   managedClassIds.add(cls.id);
  }else if(!cls.archived_at){
   unmatchedWebClassesWithoutCode.push({id:cls.id,name:cls.name});
  }
 }
 for(const c of classesToCreate)managedClassIds.add(c.id);

 const existingUserByUsername=new Map();
 const existingUserById=new Map();
 for(const user of snapshot.users){
  const uname=String(user.username||'').toLowerCase();
  existingUserByUsername.set(uname,user);
  existingUserById.set(user.id,user);
 }

 const studentsToCreate=[];
 const studentsToUpdate=[];
 const studentsToDeactivate=[];
 const roleConflicts=[];
 const studentIdByUsername=new Map();
 const studentMetaById=new Map();

 for(const desired of normalized.studentsByUsername.values()){
  const existing=existingUserByUsername.get(desired.username);
  if(existing){
   if(existing.role!=='student'){
    roleConflicts.push({username:desired.username,existingRole:existing.role,nickname:desired.nickname});
    continue;
   }
   studentIdByUsername.set(desired.username,existing.id);
   studentMetaById.set(existing.id,{id:existing.id,username:desired.username,nickname:desired.nickname});
   const reactivated=!existing.active;
   const nicknameChanged=existing.nickname!==desired.nickname;
   if(reactivated||nicknameChanged){
    studentsToUpdate.push({
     id:existing.id,
     username:desired.username,
     nickname:desired.nickname,
     previousNickname:existing.nickname,
     reactivated,
     nicknameChanged,
    });
   }
  }else{
   const newId=idFactory();
   studentIdByUsername.set(desired.username,newId);
   studentMetaById.set(newId,{id:newId,username:desired.username,nickname:desired.nickname});
   studentsToCreate.push({id:newId,username:desired.username,nickname:desired.nickname});
  }
 }

 let activeManagedStudentsBefore=0;
 for(const user of snapshot.users){
  if(user.role!=='student')continue;
  const uname=String(user.username||'').toLowerCase();
  if(protectedUsernames.has(uname))continue;
  if(!studentMetaById.has(user.id))studentMetaById.set(user.id,{id:user.id,username:uname,nickname:user.nickname});
  if(user.active){
   activeManagedStudentsBefore+=1;
   if(deactivateMissing&&!normalized.studentsByUsername.has(uname)){
    studentsToDeactivate.push({id:user.id,username:uname,nickname:user.nickname});
   }
  }
 }

 const desiredEnrollments=new Map();
 for(const desired of normalized.studentsByUsername.values()){
  const studentId=studentIdByUsername.get(desired.username);
  if(!studentId)continue;
  for(const classCode of desired.classCodes){
   const classId=classIdByCode.get(classCode);
   if(!classId)continue;
   desiredEnrollments.set(classId+'|'+studentId,{class_id:classId,student_id:studentId});
  }
 }

 const currentManagedEnrollments=new Map();
 for(const row of snapshot.enrollments){
  if(!managedClassIds.has(row.class_id))continue;
  const user=existingUserById.get(row.student_id);
  if(!user||user.role!=='student')continue;
  if(protectedUsernames.has(String(user.username||'').toLowerCase()))continue;
  currentManagedEnrollments.set(row.class_id+'|'+row.student_id,{class_id:row.class_id,student_id:row.student_id});
 }

 const enrollmentsToAdd=[];
 for(const [key,pair] of desiredEnrollments){
  if(!currentManagedEnrollments.has(key))enrollmentsToAdd.push(pair);
 }

 const enrollmentsToRemove=[];
 for(const [key,pair] of currentManagedEnrollments){
  if(!desiredEnrollments.has(key))enrollmentsToRemove.push(pair);
 }

 // Only report managedClassesEmptied that actually had enrollments removed or are non-empty in snapshot
 const emptiedClassIds=new Set(enrollmentsToRemove.map(e=>e.class_id));
 const activeManagedClassesEmptied=managedClassesEmptied.filter(c=>emptiedClassIds.has(c.id));

 // Class staff (lead teacher, co-teachers, teaching assistants) sync from tab CL
 const classStaffToUpdate=[];
 const missingStaffMap=new Map();
 const ambiguousStaff=[];
 const seenAmbiguous=new Set();

 if(normalized.staffRows?.length){
  const activeByExact=new Map();
  const activeByLoose=new Map();
  const activeByUsername=new Map();
  const inactiveByExact=new Map();
  const inactiveByLoose=new Map();
  const addIndex=(map,key,user)=>{if(!key)return;const arr=map.get(key)||[];arr.push(user);map.set(key,arr);};

  for(const user of snapshot.users){
   if(user.role!=='teacher')continue;
   const exact=normalizePersonName(user.nickname);
   const loose=normalizePersonLoose(user.nickname);
   if(user.active){
    addIndex(activeByExact,exact,user);
    addIndex(activeByLoose,loose,user);
    activeByUsername.set(String(user.username||'').toLowerCase(),user);
   }else{
    if(exact&&!inactiveByExact.has(exact))inactiveByExact.set(exact,user);
    if(loose&&!inactiveByLoose.has(loose))inactiveByLoose.set(loose,user);
   }
  }

  const allActiveExamClassesByCode=new Map();
  for(const cls of snapshot.classes){
   if(cls.class_code&&!cls.archived_at){
    allActiveExamClassesByCode.set(String(cls.class_code).trim().toUpperCase(),cls.id);
   }
  }
  for(const [code,id] of classIdByCode)allActiveExamClassesByCode.set(code,id);

  const currentStaffByClass=new Map();
  for(const row of snapshot.classStaff||[]){
   const list=currentStaffByClass.get(row.class_id)||[];
   list.push({user_id:row.user_id,role:row.role});
   currentStaffByClass.set(row.class_id,list);
  }

  const resolveStaffMember=(rawName)=>{
   const exact=normalizePersonName(rawName);
   const loose=normalizePersonLoose(rawName);
   const exactMatches=activeByExact.get(exact)||[];
   if(exactMatches.length===1)return {status:'found',user:exactMatches[0]};
   if(exactMatches.length>1)return {status:'ambiguous',candidates:exactMatches};
   const looseMatches=activeByLoose.get(loose)||[];
   if(looseMatches.length===1)return {status:'found',user:looseMatches[0]};
   if(looseMatches.length>1)return {status:'ambiguous',candidates:looseMatches};
   const byUsername=activeByUsername.get(rawName.trim().toLowerCase());
   if(byUsername)return {status:'found',user:byUsername};
   const inactive=inactiveByExact.get(exact)||inactiveByLoose.get(loose);
   if(inactive)return {status:'inactive',user:inactive};
   return {status:'missing'};
  };

  const recordMissing=(rawName,roleLabel,classLabel,reason)=>{
   const key=normalizePersonName(rawName);
   let entry=missingStaffMap.get(key);
   if(!entry){
    entry={name:rawName,suggestedUsername:suggestTeacherUsername(rawName),roles:new Set(),classes:new Set(),reason};
    missingStaffMap.set(key,entry);
   }
   entry.roles.add(roleLabel);
   entry.classes.add(classLabel);
   if(reason==='INACTIVE_ACCOUNT')entry.reason=reason;
  };

  const canonicalStaffKey=(teacherId,members)=>{
   const filtered=members.filter(m=>m.user_id&&m.user_id!==teacherId).map(m=>`${m.user_id}:${m.role}`).sort();
   return `${teacherId||''}|${filtered.join(',')}`;
  };

  for(const row of normalized.staffRows){
   const classId=allActiveExamClassesByCode.get(row.classCode);
   if(!classId)continue; // Ignore non-Exam classes (IELTS, Kids, etc.)

   const meta=classMetaById.get(classId);
   const classLabel=`${row.classCode} (${meta?.name||row.className||row.classCode})`;

   const seenTeacherNames=new Set();
   const uniqueTeachers=[];
   for(const name of row.teachers){
    const key=normalizePersonName(name);
    if(!key||seenTeacherNames.has(key))continue;
    seenTeacherNames.add(key);
    uniqueTeachers.push(name);
   }

   const seenAssistantNames=new Set();
   const uniqueAssistants=[];
   for(const name of row.assistants){
    const key=normalizePersonName(name);
    if(!key||seenTeacherNames.has(key)||seenAssistantNames.has(key))continue; // Teacher takes priority over TA in same class
    seenAssistantNames.add(key);
    uniqueAssistants.push(name);
   }

   if(!uniqueTeachers.length&&!uniqueAssistants.length)continue;

   const resolvedTeachers=[];
   const resolvedTeacherIds=new Set();
   const resolvedAssistants=[];
   const resolvedAssistantIds=new Set();

   for(const name of uniqueTeachers){
    const res=resolveStaffMember(name);
    if(res.status==='found'){
     if(!resolvedTeacherIds.has(res.user.id)){resolvedTeacherIds.add(res.user.id);resolvedTeachers.push(res.user);}
    }else if(res.status==='ambiguous'){
     const k=normalizePersonName(name);
     if(!seenAmbiguous.has(k)){seenAmbiguous.add(k);ambiguousStaff.push({name,classLabel,usernames:res.candidates.map(u=>u.username.toUpperCase())});}
    }else{
     recordMissing(name,'Giáo viên',classLabel,res.status==='inactive'?'INACTIVE_ACCOUNT':'NOT_FOUND');
    }
   }

   for(const name of uniqueAssistants){
    const res=resolveStaffMember(name);
    if(res.status==='found'){
     if(!resolvedTeacherIds.has(res.user.id)&&!resolvedAssistantIds.has(res.user.id)){
      resolvedAssistantIds.add(res.user.id);
      resolvedAssistants.push(res.user);
     }
    }else if(res.status==='ambiguous'){
     const k=normalizePersonName(name);
     if(!seenAmbiguous.has(k)){seenAmbiguous.add(k);ambiguousStaff.push({name,classLabel,usernames:res.candidates.map(u=>u.username.toUpperCase())});}
    }else{
     recordMissing(name,'Trợ giảng',classLabel,res.status==='inactive'?'INACTIVE_ACCOUNT':'NOT_FOUND');
    }
   }

   // Safety: if nobody listed in CL for this class has an account yet, keep existing web staffing untouched
   if(!resolvedTeachers.length&&!resolvedAssistants.length)continue;

   const desiredTeacherId=resolvedTeachers[0]?.id||null;
   const desiredMembers=[
    ...resolvedTeachers.slice(1).map(u=>({user_id:u.id,role:'teacher'})),
    ...resolvedAssistants.map(u=>({user_id:u.id,role:'assistant'})),
   ];

   const existingClass=existingClassById.get(classId);
   const currentTeacherId=existingClass?.teacher_id||null;
   const currentMembers=currentStaffByClass.get(classId)||[];

   if(canonicalStaffKey(currentTeacherId,currentMembers)!==canonicalStaffKey(desiredTeacherId,desiredMembers)){
    classStaffToUpdate.push({
     class_id:classId,
     classCode:row.classCode,
     className:meta?.name||row.className||row.classCode,
     teacher_id:desiredTeacherId,
     members:desiredMembers,
     leadTeacher:resolvedTeachers[0]?.nickname||'',
     coTeachers:resolvedTeachers.slice(1).map(u=>u.nickname),
     assistants:resolvedAssistants.map(u=>u.nickname),
    });
   }
  }
 }

 const missingStaff=[...missingStaffMap.values()].map(item=>({
  name:item.name,
  suggestedUsername:item.suggestedUsername,
  roles:[...item.roles],
  classes:[...item.classes],
  reason:item.reason,
 }));

 const deactivationRatio=activeManagedStudentsBefore>0?studentsToDeactivate.length/activeManagedStudentsBefore:0;
 const unenrollRatio=currentManagedEnrollments.size>0?enrollmentsToRemove.length/currentManagedEnrollments.size:0;

 const safetyReasons=[];
 if(activeManagedStudentsBefore>=SAFETY_MIN_STUDENTS&&deactivationRatio>SAFETY_MAX_DEACTIVATE_RATIO){
  safetyReasons.push(`Would deactivate ${studentsToDeactivate.length}/${activeManagedStudentsBefore} active students (${Math.round(deactivationRatio*100)}%, limit ${Math.round(SAFETY_MAX_DEACTIVATE_RATIO*100)}%).`);
 }
 if(currentManagedEnrollments.size>=SAFETY_MIN_STUDENTS&&unenrollRatio>SAFETY_MAX_UNENROLL_RATIO){
  safetyReasons.push(`Would remove ${enrollmentsToRemove.length}/${currentManagedEnrollments.size} managed enrollments (${Math.round(unenrollRatio*100)}%, limit ${Math.round(SAFETY_MAX_UNENROLL_RATIO*100)}%).`);
 }
 const safetyBlocked=!normalized.force&&safetyReasons.length>0;

 const classesRenamed=classesToUpdate.filter(c=>c.renamed);
 const classesRestored=classesToUpdate.filter(c=>c.restore);
 const studentsUpdatedNickname=studentsToUpdate.filter(s=>s.nicknameChanged);
 const studentsReactivated=studentsToUpdate.filter(s=>s.reactivated);

 const hasChanges=Boolean(
  classesToCreate.length||
  classesToAttachCode.length||
  classesToUpdate.length||
  studentsToCreate.length||
  studentsToUpdate.length||
  studentsToDeactivate.length||
  enrollmentsToAdd.length||
  enrollmentsToRemove.length||
  classStaffToUpdate.length
 );

 const formatEnrollment=pair=>{
  const s=studentMetaById.get(pair.student_id);
  const c=classMetaById.get(pair.class_id);
  return {
   username:s?.username?.toUpperCase()||pair.student_id,
   nickname:s?.nickname||'',
   classCode:c?.classCode||'',
   className:c?.name||pair.class_id,
  };
 };

 const counts={
  rowsReceived:normalized.rowsReceived,
  validRows:normalized.validRows,
  invalidRows:normalized.invalidRows.length,
  sheetClasses:normalized.classesByCode.size,
  sheetStudents:normalized.studentsByUsername.size,
  classesCreated:classesToCreate.length,
  classesAttachedCode:classesToAttachCode.length,
  classesRenamed:classesRenamed.length,
  classesRestored:classesRestored.length,
  managedClassesEmptied:activeManagedClassesEmptied.length,
  unmatchedWebClassesWithoutCode:unmatchedWebClassesWithoutCode.length,
  studentsCreated:studentsToCreate.length,
  studentsUpdatedNickname:studentsUpdatedNickname.length,
  studentsReactivated:studentsReactivated.length,
  studentsDeactivated:studentsToDeactivate.length,
  enrollmentsAdded:enrollmentsToAdd.length,
  enrollmentsRemoved:enrollmentsToRemove.length,
  roleConflicts:roleConflicts.length,
  classStaffUpdated:classStaffToUpdate.length,
  missingStaff:missingStaff.length,
  ambiguousStaff:ambiguousStaff.length,
 };

 const details={
  classesCreated:classesToCreate.slice(0,DETAIL_LIMIT).map(c=>({classCode:c.class_code,name:c.name})),
  classesAttachedCode:classesToAttachCode.slice(0,DETAIL_LIMIT).map(c=>({classCode:c.class_code,name:c.name,previousName:c.previousName})),
  classesRenamed:classesRenamed.slice(0,DETAIL_LIMIT).map(c=>({classCode:c.class_code,previousName:c.previousName,name:c.name})),
  classesRestored:classesRestored.slice(0,DETAIL_LIMIT).map(c=>({classCode:c.class_code,name:c.name})),
  managedClassesEmptied:activeManagedClassesEmptied.slice(0,DETAIL_LIMIT),
  unmatchedWebClassesWithoutCode:unmatchedWebClassesWithoutCode.slice(0,DETAIL_LIMIT).map(c=>c.name),
  studentsCreated:studentsToCreate.slice(0,DETAIL_LIMIT).map(s=>({username:s.username.toUpperCase(),nickname:s.nickname})),
  studentsReactivated:studentsReactivated.slice(0,DETAIL_LIMIT).map(s=>({username:s.username.toUpperCase(),nickname:s.nickname})),
  studentsDeactivated:studentsToDeactivate.slice(0,DETAIL_LIMIT).map(s=>({username:s.username.toUpperCase(),nickname:s.nickname})),
  enrollmentsAdded:enrollmentsToAdd.slice(0,DETAIL_LIMIT).map(formatEnrollment),
  enrollmentsRemoved:enrollmentsToRemove.slice(0,DETAIL_LIMIT).map(formatEnrollment),
  classStaffUpdated:classStaffToUpdate.slice(0,DETAIL_LIMIT).map(c=>({
   classCode:c.classCode,
   className:c.className,
   leadTeacher:c.leadTeacher,
   coTeachers:c.coTeachers,
   assistants:c.assistants,
  })),
 };

 const warnings={
  invalidRows:normalized.invalidRows.slice(0,DETAIL_LIMIT),
  conflictingClassCodes:normalized.conflictingClassCodes.slice(0,DETAIL_LIMIT),
  roleConflicts:roleConflicts.slice(0,DETAIL_LIMIT),
  missingStaff:missingStaff.slice(0,DETAIL_LIMIT),
  ambiguousStaff:ambiguousStaff.slice(0,DETAIL_LIMIT),
 };

 return {
  plan:{
   classesToCreate,
   classesToAttachCode,
   classesToUpdate,
   studentsToCreate,
   studentsToUpdate,
   studentsToDeactivate,
   enrollmentsToAdd,
   enrollmentsToRemove,
   classStaffToUpdate,
  },
  hasChanges,
  safetyBlocked,
  safetyReasons,
  summary:{
   sources:normalized.sources,
   autoLockEnabled:Boolean(deactivateMissing),
   counts,
   details,
   warnings,
   safetyReasons,
  },
 };
}

async function hashNewStudents(students,defaultPassword='123'){
 const out=[];
 for(let i=0;i<students.length;i+=8){
  const chunk=students.slice(i,i+8);
  const hashed=await Promise.all(chunk.map(async s=>({...s,password_hash:await passwordHash(defaultPassword)})));
  out.push(...hashed);
 }
 return out;
}

export async function handleRosterSync(req,{getRepository=productionRepository,secret,protectedUsernames,deactivateMissing}={}){
 const auth=authorizeRosterSyncBearer(req,{secret});
 if(!auth.ok)return {status:auth.status,body:{ok:false,code:auth.code,message:auth.message}};

 const parsed=await readJsonBody(req);
 if(parsed.error)return {status:parsed.error.status,body:{ok:false,...parsed.error}};

 const normalized=normalizeRosterInput(parsed.data);
 if(normalized.error)return {status:normalized.error.status,body:{ok:false,...normalized.error}};

 const repo=await getRepository();
 if(!repo)return {status:503,body:{ok:false,code:'DATABASE_UNAVAILABLE',message:'Database is temporarily unavailable.'}};

 const input=normalized.data;
 const runId=randomUUID();
 const snapshot=await repo.rosterSnapshot();
 const exempt=protectedUsernames instanceof Set?protectedUsernames:parseProtectedUsernames(protectedUsernames);
 let autoLock=deactivateMissing;
 if(typeof autoLock!=='boolean'){
  const stored=await repo.setting('roster_sync_auto_lock');
  autoLock=typeof stored==='boolean'?stored:process.env.ROSTER_SYNC_DEACTIVATE_MISSING==='true';
 }
 const diff=computeRosterDiff(snapshot,input,{protectedUsernames:exempt,deactivateMissing:autoLock});

 if(input.dryRun){
  const status=diff.safetyBlocked?'blocked':'completed';
  await repo.recordRosterSyncRun({
   id:runId,
   triggerSource:input.triggerSource,
   dryRun:true,
   status,
   actor:input.actor,
   summary:diff.summary,
   errorCode:diff.safetyBlocked?'SAFETY_THRESHOLD_EXCEEDED':null,
  });
  return {
   status:200,
   body:{
    ok:true,
    runId,
    dryRun:true,
    status,
    hasChanges:diff.hasChanges,
    safetyBlocked:diff.safetyBlocked,
    ...diff.summary,
   },
  };
 }

 if(diff.safetyBlocked){
  await repo.recordRosterSyncRun({
   id:runId,
   triggerSource:input.triggerSource,
   dryRun:false,
   status:'blocked',
   actor:input.actor,
   summary:diff.summary,
   errorCode:'SAFETY_THRESHOLD_EXCEEDED',
  });
  return {
   status:409,
   body:{
    ok:false,
    runId,
    dryRun:false,
    status:'blocked',
    code:'SAFETY_THRESHOLD_EXCEEDED',
    message:'Sync blocked by safety threshold. Review the changes with Dry-run before forcing.',
    hasChanges:diff.hasChanges,
    safetyBlocked:true,
    ...diff.summary,
   },
  };
 }

 const studentsToCreate=await hashNewStudents(diff.plan.studentsToCreate,'123');
 const executablePlan={...diff.plan,studentsToCreate};

 await repo.applyRosterSyncPlan(executablePlan,{
  id:runId,
  triggerSource:input.triggerSource,
  dryRun:false,
  status:'completed',
  actor:input.actor,
  summary:diff.summary,
  errorCode:null,
 });

 return {
  status:200,
  body:{
   ok:true,
   runId,
   dryRun:false,
   status:'completed',
   hasChanges:diff.hasChanges,
   safetyBlocked:false,
   ...diff.summary,
  },
 };
}
