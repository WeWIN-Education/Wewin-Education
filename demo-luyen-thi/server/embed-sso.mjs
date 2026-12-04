import {createHash,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {productionRepository} from './repository.mjs';

export const EMBED_SSO_TTL_MS=90_000;
const PRODUCT='exam';
const COOKIE='wewin_session';

function signPayload(payload,secret){
 return createHmac('sha256',secret).update(payload).digest('base64url');
}

function safeEqual(a,b){
 const x=Buffer.from(a);const y=Buffer.from(b);
 return x.length===y.length&&timingSafeEqual(x,y);
}

export function hubApiKeyOrNull(){
 const key=process.env.WEWIN_HUB_API_KEY?.trim();
 return key&&key.length>=16?key:null;
}

export function verifyEmbedSsoToken(token,expectedProduct,secret,now=Date.now()){
 if(!token||token.length>4096||!secret)return null;
 const [payload,sig,extra]=token.split('.');
 if(!payload||!sig||extra)return null;
 if(!safeEqual(signPayload(payload,secret),sig))return null;
 try{
  const parsed=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
  if(parsed.product!==expectedProduct)return null;
  if(parsed.role!=='ADMIN')return null;
  if(!Number.isFinite(parsed.exp)||parsed.exp<=now)return null;
  if(parsed.exp>now+EMBED_SSO_TTL_MS+5_000)return null;
  if(typeof parsed.nonce!=='string'||parsed.nonce.length<8)return null;
  if(typeof parsed.username!=='string'||!parsed.username.trim())return null;
  return{
   product:parsed.product,
   exp:parsed.exp,
   nonce:parsed.nonce,
   username:parsed.username.trim().slice(0,80).toLowerCase(),
   email:typeof parsed.email==='string'&&parsed.email.includes('@')
    ?parsed.email.trim().toLowerCase().slice(0,254)
    :null,
   role:'ADMIN',
  };
 }catch{
  return null;
 }
}

function hash(value){return createHash('sha256').update(value).digest('hex');}

/** exam.wewin.edu.vn is same-site with admin.wewin.edu.vn → Lax works in iframe. */
function sessionCookie(req,token,{clear=false}={}){
 const secure=req.headers['x-forwarded-proto']==='https'||process.env.VERCEL;
 return `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${clear?0:30*86400}${secure?'; Secure':''}`;
}

function publicOrigin(req){
 const fromEnv=process.env.PUBLIC_APP_ORIGIN?.trim()||process.env.EXAM_PUBLIC_SITE_URL?.trim();
 if(fromEnv)return fromEnv.replace(/\/$/,'');
 const proto=req.headers['x-forwarded-proto']||'https';
 const host=req.headers['x-forwarded-host']||req.headers.host;
 if(host)return `${proto}://${host}`;
 return 'https://exam.wewin.edu.vn';
}

/**
 * Landing after SSO: honor `next` from the AdminPanel attempt bridge
 * (/api/sso/attempt) only when it is a same-origin relative path;
 * otherwise fall back. Guards open-redirect: absolute URLs,
 * protocol-relative `//host`, and backslashes are rejected.
 */
function resolveNext(req,origin,fallback){
 let url;
 try{url=new URL(req.url,origin);}catch{return fallback;}
 const raw=(url.searchParams.get('next')||'').trim();
 if(!raw||raw.length>512||raw.includes('\\'))return fallback;
 try{
  const parsed=new URL(raw,origin);
  if(parsed.origin!==origin)return fallback;
  return `${origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
 }catch{return fallback;}
}

/**
 * Resolve an active admin user for hub embed SSO.
 * Prefer token username, then HUB_SSO_ADMIN_USERNAME.
 */
async function resolveAdminUser(repo,parsed){
 const candidates=[
  parsed.username,
  process.env.HUB_SSO_ADMIN_USERNAME?.trim()?.toLowerCase(),
 ].filter(Boolean);
 for(const name of candidates){
  const user=await repo.userByName(name);
  if(user&&user.role==='admin'&&user.active!==false)return user;
 }
 return null;
}

/**
 * Consume Admin Panel embed SSO token → set practice session cookie → staff UI.
 */
export async function consumeEmbedSso(req,res){
 const origin=publicOrigin(req);
 const fail=`${origin}/?screen=login`;
 const okLanding=`${origin}/?screen=staff`;

 const redirect=(to)=>{
  res.statusCode=302;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Location',to);
  res.end();
 };

 try{
  const url=new URL(req.url,origin);
  const token=(url.searchParams.get('token')||'').trim();
  const product=(url.searchParams.get('product')||PRODUCT).trim();

  if(product!==PRODUCT||!token)return redirect(fail);

  const key=hubApiKeyOrNull();
  const parsed=key?verifyEmbedSsoToken(token,PRODUCT,key):null;
  if(!parsed)return redirect(fail);

  const repo=await productionRepository();
  if(!repo)return redirect(fail);

  const admin=await resolveAdminUser(repo,parsed);
  if(!admin)return redirect(fail);

  const value=randomBytes(32).toString('hex');
  await repo.newSession(hash(value),admin.id);
  res.setHeader('Set-Cookie',sessionCookie(req,value));
  return redirect(resolveNext(req,origin,okLanding));
 }catch(error){
  console.error('[hub/embed-sso-consume]',error);
  return redirect(fail);
 }
}
