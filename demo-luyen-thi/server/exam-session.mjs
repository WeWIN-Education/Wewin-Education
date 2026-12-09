const currentName='wewin_exam_session';
const legacyName='wewin_session';

function tokenFor(req,name){
 const prefix=name+'=';
 for(const entry of (req.headers.cookie||'').split(';')){
  const cookie=entry.trim();
  if(cookie.startsWith(prefix)){
   const value=cookie.slice(prefix.length);
   if(/^[a-f0-9]{64}$/.test(value))return value;
  }
 }
 return '';
}

// Admin Panel may also send a domain-wide legacyName cookie in a different format.
export const legacyExamToken=req=>tokenFor(req,legacyName);
export const examToken=req=>tokenFor(req,currentName)||legacyExamToken(req);

export function examCookies(req,token=''){
 const secure=req.headers['x-forwarded-proto']==='https'||process.env.VERCEL?'; Secure':'';
 const cookie=(name,value)=>`${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${value?30*86400:0}${secure}`;
 const headers=[cookie(currentName,token)];
 // Retire the former host-only Exam cookie on explicit auth transitions.
 if(legacyExamToken(req))headers.push(cookie(legacyName,''));
 return headers;
}
