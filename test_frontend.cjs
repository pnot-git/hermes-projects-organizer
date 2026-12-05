const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {runInNewContext} = require("node:vm");
const {test} = require("node:test");
const manifest = JSON.parse(readFileSync("dashboard/manifest.json"));
function setup(getSessions) {
  const registrations = [];
  const hooks = {useState() {},useEffect() {}};
  const window = {
    __HERMES_PLUGIN_SDK__: {React:{...hooks,createElement(){}},api:{getSessions},fetchJSON() {}},
    __HERMES_PLUGINS__: {register(name){registrations.push(name);},registerSlot(name,slot){registrations.push(name+":"+slot);}}
  };
  const source = readFileSync("dashboard/dist/index.js","utf8");
  runInNewContext(source.replace(/\}\)\(\);\s*$/, "window.testCollect = collectSessions; })();"), {window});
  return {window,registrations};
}
test("registers the documented dashboard tab and slots", () => {
  const {registrations} = setup(() => {});
  assert.equal(manifest.label,"Projects");
  assert.deepEqual(registrations,[manifest.name,...manifest.slots.map(s=>manifest.name+":"+s)]);
});
test("automatically loads 25,005 saved sessions with bounded API pages", async () => {
  let requests=0, seen;
  const {window} = setup(async (limit, offset, profile) => {
    assert.equal(profile,"sandbox");assert.equal(limit,100);requests++;
    return {total:25005,sessions:Array.from({length:Math.min(100,25005-offset)},(_,i)=>({id:"s-"+(offset+i)}))};
  });
  await window.testCollect("sandbox",()=>true,x=>{seen=x;});
  assert.equal(requests,251);assert.equal(seen.length,25005);assert.equal(seen.at(-1).id,"s-25004");
});
test("stops if an old endpoint repeats a page, and suppresses stale results",async () => {
  let calls=0, result;
  const {window} = setup(async()=>{calls++;return {sessions:Array.from({length:100},(_,i)=>({id:"s-"+i}))};});
  await window.testCollect("one",()=>true,x=>{result=x;});
  assert.equal(calls,2);assert.equal(result.length,100);
  await window.testCollect("two",()=>calls<3,()=>assert.fail("stale data"));
  assert.equal(calls,3);
});
