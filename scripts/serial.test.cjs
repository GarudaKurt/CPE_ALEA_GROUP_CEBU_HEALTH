/* eslint-disable @typescript-eslint/no-require-imports */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};
const { SerialSession } = require("../lib/devices/serial.ts");
const tick = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const port = new EventTarget();
  let opens = 0, closes = 0;
  port.getInfo = () => ({usbVendorId:0x2341,usbProductId:0x0043});
  port.open = async ({baudRate}) => { assert.equal(baudRate,9600); opens++; };
  port.close = async () => { closes++; };
  const api = new EventTarget();
  api.getPorts = async () => [port];
  api.requestPort = async () => port;
  let state;
  const session = new SerialSession(api, value => { state = value; });
  session.start();
  return { api, port, session, state:() => state, opens:() => opens, closes:() => closes };
}

test("enumeration and user selection never open a port; connection is explicit", async () => {
  const f=fixture();
  await tick();
  assert.match(f.state().ports[0].label,/Arduino Uno/);
  assert.equal(f.state().selected,"");
  await f.session.scan();
  assert.equal(f.state().selected,f.state().ports[0].id);
  assert.equal(f.opens(),0);
  await Promise.all([f.session.connect(),f.session.connect()]);
  assert.equal(f.opens(),1);
  assert.equal(f.state().connected,true);
  await f.session.disconnect();
  assert.equal(f.closes(),1);
  assert.equal(f.state().connected,false);
  f.session.dispose();
});

test("identical devices keep distinct labels; cancellation and denial preserve selection", async () => {
  const f=fixture();
  const second={getInfo:f.port.getInfo};
  f.api.getPorts=async()=>[second,f.port];
  f.api.dispatchEvent(new Event("connect"));
  await tick();
  const labels=f.state().ports.map(p=>p.label);
  assert.equal(new Set(labels).size,2);
  f.session.select(f.state().ports[0].id);
  for(const [reason,message] of [["NotFoundError",/No new port/],["SecurityError",/blocked/]]) {
    f.api.requestPort=async()=>{throw new DOMException("",reason)};
    await f.session.scan();
    assert.match(f.state().message,message);
    assert.equal(f.state().ports.find(p=>p.id===f.state().selected).port,second);
  }
  f.session.dispose();
});

test("a busy port can be retried and unplugging clears the connection", async () => {
  const f=fixture();
  await tick();await f.session.scan();
  const open=f.port.open;
  f.port.open=async()=>{throw new DOMException("busy","NetworkError")};
  await f.session.connect();
  assert.equal(f.state().connected,false);
  assert.equal(f.state().activity,null);
  f.port.open=open;await f.session.connect();
  const event=new Event("disconnect");
  Object.defineProperty(event,"port",{value:f.port});
  f.api.dispatchEvent(event);
  assert.equal(f.state().ports.length,0);
  assert.equal(f.state().selected,"");
  assert.equal(f.state().connected,false);
  assert.equal(f.closes(),1);
  f.session.dispose();
});

test("leaving Settings releases a port even when opening finishes after unmount", async () => {
  const f=fixture();
  await tick();await f.session.scan();
  let finish;
  f.port.open=()=>new Promise(resolve=>{finish=resolve});
  const pending=f.session.connect();
  f.session.dispose();
  finish();await pending;
  assert.equal(f.closes(),1);
  assert.equal(f.state().connected,false);
});
