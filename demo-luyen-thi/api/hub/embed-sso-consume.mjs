import {consumeEmbedSso} from '../../server/embed-sso.mjs';

export default async function handler(req,res){
 if(req.method!=='GET'){
  res.statusCode=405;
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','private, no-store');
  res.end(JSON.stringify({code:'METHOD_NOT_ALLOWED'}));
  return;
 }
 await consumeEmbedSso(req,res);
}
