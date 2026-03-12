const ipBucket=new Map(),blockedIPs=new Set(),ipScore=new Map();
export const wafLog=[];
let totalBlocked=0,totalRequests=0;
const CFG={RATE_WINDOW_MS:10000,RATE_MAX:40,BLOCK_SCORE:85};
const SIG={
  sqli:[/(\bUNION\b.{0,30}\bSELECT\b)/i,/(\bDROP\b.{0,10}\bTABLE\b)/i,/(--\s*$)/m,/\bSLEEP\s*\(\d+\)/i],
  xss:[/<script[\s\S]*?>/gi,/javascript\s*:/gi,/on(load|error|click)\s*=/gi],
  traversal:[/\.\.[\/\\]/,/%2e%2e/gi],
  shell:[/;\s*(ls|cat|wget|curl|bash|sh)\b/i],
  bots:[/sqlmap/i,/nikto/i,/nmap/i,/dirbuster/i,/burpsuite/i,/masscan/i],
};
function logE(type,sev,ip,detail,action){const e={id:Math.random().toString(36).slice(2,10),ts:Date.now(),tsStr:new Date().toISOString(),type,sev,ip,detail,action};wafLog.unshift(e);if(wafLog.length>500)wafLog.length=500;if(action==="BLOCK")totalBlocked++;return e;}
function addScore(ip,pts,r){const s=Math.min(100,(ipScore.get(ip)||0)+pts);ipScore.set(ip,s);if(s>=CFG.BLOCK_SCORE&&!blockedIPs.has(ip)){blockedIPs.add(ip);logE("AUTO_BLOCK","critical",ip,`Score ${s}`,`BLOCK`);}return s;}
export async function waf(req,res){
  totalRequests++;
  const ip=(req.headers["x-forwarded-for"]||"").split(",")[0].trim()||"127.0.0.1";
  const ua=req.headers["user-agent"]||"",method=req.method||"GET",path=req.url||"/",now=Date.now();
  res.setHeader("Access-Control-Allow-Origin",req.headers.origin||"*");
  res.setHeader("Access-Control-Allow-Methods","GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type,X-Pipeline-Secret");
  if(method==="OPTIONS"){res.writeHead(200);res.end();return false;}
  if(blockedIPs.has(ip)){logE("BLOCKED","critical",ip,path,"BLOCK");sendJ(res,403,{error:"Forbidden"});return false;}
  const wins=(ipBucket.get(ip)||[]).filter(t=>now-t<CFG.RATE_WINDOW_MS);wins.push(now);ipBucket.set(ip,wins);
  if(wins.length>CFG.RATE_MAX){addScore(ip,12,"rate");logE("RATELIMIT","high",ip,`${wins.length}req/10s`,"BLOCK");sendJ(res,429,{error:"Rate limit"});return false;}
  for(const p of SIG.bots)if(p.test(ua)){addScore(ip,60,"bot");logE("BOT","high",ip,ua.slice(0,60),"BLOCK");sendJ(res,403,{error:"Forbidden"});return false;}
  const sc=decodeURIComponent(path).slice(0,2000);
  for(const[type,sigs,pts,code] of [["SQLI",SIG.sqli,70,"WAF_010"],["XSS",SIG.xss,60,"WAF_011"],["TRAVERSAL",SIG.traversal,45,"WAF_012"],["SHELL",SIG.shell,75,"WAF_013"]]){
    for(const p of sigs)if(p.test(sc)){addScore(ip,pts,type);logE(type,"critical",ip,path.slice(0,80),"BLOCK");sendJ(res,400,{error:"Bad request",code});return false;}
  }
  res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","DENY");res.setHeader("X-WAF","GNW-WAF/5.0");
  logE("CLEAN","info",ip,`${method} ${path}`,"ALLOW");return true;
}
export function getStats(){const e=wafLog.slice(0,200),byType={};e.forEach(x=>{byType[x.type]=(byType[x.type]||0)+1;});return{totalRequests,totalBlocked,blockedIPCount:blockedIPs.size,suspiciousIPCount:ipScore.size,recentEvents:e.slice(0,60),byType};}
function sendJ(res,s,o){res.writeHead(s,{"Content-Type":"application/json"});res.end(JSON.stringify(o));}
