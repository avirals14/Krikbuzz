import { fork } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { createServer } from 'node:net';
import { randomUUID } from 'node:crypto';

const url=new URL(process.env.DATABASE_URL);
if (!url.pathname.endsWith('_test') || !process.env.REDIS_URL) throw new Error('Use disposable seeded services');
const children=[];
const env={...process.env,JWT_SECRET:randomUUID(),REDIS_PREFIX:randomUUID()+':',SIM_INTERVAL_MS:'2500'};
function launch(path,args=[],options={}) {
  const child=fork(path,args,{env:{...env,...options},windowsHide:true});
  children.push(child);
  return child;
}
async function metrics(child) {
  const msg=once(child,'message',{signal:AbortSignal.timeout(5000)});
  child.send('metrics');
  return (await msg)[0];
}
try {
  const apps=[],urls=[];
  for (let i=0;i<2;i++) {
    const probe=createServer().listen(0,'127.0.0.1');
    await once(probe,'listening');
    const port=probe.address().port;
    await new Promise(done=>probe.close(done));
    const app=launch('server/src/index.js',[],{PORT:String(port)});
    apps.push(app);
    urls.push('ws://127.0.0.1:'+port+'/ws');
    await metrics(app);
  }
  launch('server/src/realtime/publisher.js');
  launch('server/src/simulation/cli.js');
  await wait(500);
  for (const pair of process.argv.slice(2)) {
    const [clients,duration]=pair.split('/');
    const before=await Promise.all(apps.map(metrics));
    const start=performance.now();
    const load=launch('benchmarks/ws.js',['--clients='+clients,'--duration='+duration,'--urls='+urls.join(',')]);
    const [code]=await once(load,'exit');
    const after=await Promise.all(apps.map(metrics));
    console.log(JSON.stringify(after.map((v,i)=>({port:urls[i],rssMiB:v.rss/1048576,
      cpuPct:(v.cpu.user+v.cpu.system-before[i].cpu.user-before[i].cpu.system)/(performance.now()-start)/10,
      notifications:v.notifications-before[i].notifications, errors:v.errors,slow:v.slow}))));
    if (code!==0) process.exitCode=1;
  }
} finally {
  for (const child of children) if (child.exitCode===null) child.kill();
}
