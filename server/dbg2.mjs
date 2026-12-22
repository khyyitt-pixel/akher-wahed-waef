import WebSocket from 'ws';
const URL='wss://akher-wahed-waef.khyyitt.workers.dev/ws';
let code='';
function mk(i){
  return new Promise((res)=>{
    const ws=new WebSocket(URL);
    const to=setTimeout(()=>{console.log(i,'TIMEOUT no joined');res({ws,st:{}});},8000);
    ws.on('open',()=>ws.send(JSON.stringify(i===0?{t:'create',name:'c'+i}:{t:'join',code,name:'c'+i})));
    ws.on('message',d=>{
      const m=JSON.parse(d.toString());
      if(m.t==='joined'){code=m.code;clearTimeout(to);console.log(i,'joined',m.code);res({ws,st:{id:m.you}});}
      if(m.t==='err'){clearTimeout(to);console.log(i,'ERR',m.msg);res({ws,st:{}});}
      if(m.t==='start')console.log(i,'start');
    });
    ws.on('error',e=>{console.log(i,'ws error',e.message);});
    ws.on('close',(c)=>console.log(i,'closed',c));
  });
}
const cs=[];
for(let i=0;i<3;i++){ cs.push(await mk(i)); await new Promise(r=>setTimeout(r,200)); }
console.log('all joined, code=',code);
cs[0].ws.send(JSON.stringify({t:'start'}));
await new Promise(r=>setTimeout(r,4000));
cs.forEach(c=>c.ws.close());
process.exit(0);
