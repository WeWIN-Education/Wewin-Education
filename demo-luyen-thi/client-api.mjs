export class ServiceError extends Error{constructor(message,status,code){super(message);this.status=status;this.code=code;}}
let accessVersion = 0;
export async function api(resource,{data,id,exam,signal,student,status,offset}={}){
 const requestAccess = accessVersion;
 const params=new URLSearchParams({resource});if(id)params.set('id',id);if(exam)params.set('exam',exam);
 if(student)params.set('student',student);if(status)params.set('status',status);if(offset!==undefined)params.set('offset',offset);
 let response;
 try {
  response=await fetch('/api/practice?'+params,{credentials:'same-origin',cache:'no-store',signal,...(data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})});
 } catch (error) {
  if (signal?.aborted) throw error;
  throw new ServiceError('Check your internet connection and try again.',0,'CONNECTION_UNAVAILABLE');
 }
 let body;try{body=await response.json();}catch{throw new ServiceError('Something went wrong. Please try again.',response.status,'INVALID_RESPONSE');}
 if(!response.ok){
  if(requestAccess===accessVersion&&response.status===401&&['GUEST_ACCESS_EXPIRED','GUEST_SESSION_EXPIRED'].includes(body.code)&&resource!=='login'&&typeof window!=='undefined'){
   window.dispatchEvent(new CustomEvent('wewin-guest-expired',{detail:{reason:body.code==='GUEST_ACCESS_EXPIRED'?'expired':'idle_expired'}}));
  }
  throw new ServiceError(body.message||'The request could not be completed.',response.status,body.code);
 }
 if(data!==undefined&&['login','logout','password'].includes(resource)) accessVersion++;
 return body;
}
