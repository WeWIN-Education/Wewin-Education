import {handleRosterSync} from '../../server/roster-sync.mjs';

export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'){
  res.statusCode=405;
  res.setHeader('Allow','POST');
  res.end(JSON.stringify({ok:false,code:'METHOD_NOT_ALLOWED',message:'Use POST for roster sync.'}));
  return;
 }
 try{
  const result=await handleRosterSync(req);
  res.statusCode=result.status;
  res.end(JSON.stringify(result.body));
 }catch(error){
  console.error('[hub/roster-sync]',error);
  res.statusCode=500;
  res.end(JSON.stringify({ok:false,code:'SERVER_ERROR',message:'Roster sync failed unexpectedly.'}));
 }
}
