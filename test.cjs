// Run with node --test test.cjs. No browser or packages required.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const context = vm.createContext({
  document: {
    addEventListener() {},
    querySelector: () => ({setAttribute() {}}),
    documentElement: { classList: { toggle() {} } },
  },
  window: { addEventListener() {} },
  navigator: {},
  localStorage: {
    getItem() {
      return null;
    },
  },
});
vm.runInContext(fs.readFileSync(__dirname + "/app.js", "utf8"), context);
const run = (code) => vm.runInContext(code, context);
test("sample is isolated and spans a year", () => {
  assert.equal(run("months().length"), 0);
  assert.equal(run("sample=example();months().length"), 12);
  assert.equal(run("running()"), 900000);
  assert.equal(run("sample=null; months().length"), 0);
});
test("month rollover and carry-forward", () => {
  assert.equal(run("shift('2026-12',1)"), "2027-01");
  assert.equal(run("shift('2027-01',-1)"), "2026-12");
  const html = run(
    `real[shift(month,-1)]=[{name:"Pension",amount:320025,g:0,repeat:true},{name:"Gift",amount:1000,g:0,repeat:false}];editor()`,
  );
  assert.match(html, /Pension/);
  assert.match(html, /3200.25/);
  assert.doesNotMatch(html, /Gift/);
});
test("net savings, leftover, rate and negative worth", () => {
  const t = run(
    "totals([100000,50000,25000,10000,17000,-5000].map((amount,i)=>({amount,g:i===5?2:i})))",
  );
  assert.equal(t.left, 30000);
  assert.equal(t.rate, "20%");
  assert.equal(t.worth, -7000);
  assert.equal(run("totals().worth"), null);
});
test("backup validation", () => {
  assert.throws(() => run("validate({version:1,months:{'2026-13':[]}})"));
  assert.throws(() => run("validate({version:1,months:{'2026-12':[{}]}})"));
  assert.equal(
    run("Object.keys(validate({version:1,months:example()})).length"),
    12,
  );
});
test("all manifest icons and offline files exist", () => {
  const manifest = JSON.parse(fs.readFileSync(__dirname + "/manifest.json"));
  for (const icon of manifest.icons)
    assert.ok(fs.existsSync(__dirname + "/" + icon.src));
  const sw = { self: { registration: { scope: "/" }, addEventListener() {} } };
  const files = vm.runInNewContext(
    fs.readFileSync(__dirname + "/sw.js", "utf8") + ";assets",
    sw,
  );
  for (const file of files) assert.ok(fs.existsSync(__dirname + "/" + file));
});

function dashboardApp(months) {
  let stored = JSON.stringify({ version: 1, months });
  let click, file;
  const elements = {};
  const browser = vm.createContext({
    crypto: require("node:crypto"),
    navigator: {},
    window: { addEventListener() {}, scrollTo() {} },
    localStorage: {
      getItem: (key) => key === "evergreen.v1" ? stored : null,
      setItem(key, value) {
        assert.equal(key, "evergreen.v1");
        stored = value;
      },
    },
    document: {
      documentElement: { classList: { toggle() {} } },
      addEventListener(type, fn) { if (type === "click") click = fn; },
      querySelector: (s) => elements[s] ??= { setAttribute() {} },
      createElement: () => ({ click() {} }),
    },
    Blob, URL: { createObjectURL(blob) { file = blob; } }, setTimeout() {},
    alert: assert.fail,
  });
  const evaluate = (code) => vm.runInContext(code, browser);
  evaluate(fs.readFileSync(__dirname + "/app.js", "utf8"));
  return {
    evaluate,
    click(action) { click({target: {closest: () => ({dataset: {action}})}}); },
    html: () => elements.main.innerHTML,
    stored: () => stored,
    replace(value) { stored = JSON.stringify({ version: 1, months: value }); },
    export(type) { evaluate(`download("${type}")`); return file.text(); },
    save(rows) {
      browser.document.querySelectorAll = () => rows.map((r) => ({
        dataset: { series: r.series || "" },
        closest: () => ({ id: "group" + r.g }),
        querySelector: (s) => ({
          ".amount": {value: String(r.amount / 100)},
          ".name": {value: r.name},
          ".repeat:checked": r.repeat,
        })[s],
      }));
      elements.form.onsubmit({preventDefault() {}});
    },
  };
}
const rent = {g: 1, name: "Custom rent", amount: 12345, repeat: true};
const pay = {g: 0, name: "Salary", amount: 50000, repeat: true};
const gift = {g: 1, name: "Gift", amount: 200, repeat: false};

test("December and January retain custom and duplicate expenses across navigation", () => {
  const records = {"2026-12": [rent, gift, {...gift, amount: 345}],
    "2027-01": [{...gift, name: "January only"}]};
  const app = dashboardApp(records);
  const original = app.stored();
  app.evaluate('go(1,"2026-12")');
  for (let i = 0; i < 10; i++) {
    app.click("next");
    assert.match(app.html(), /January only/);
    assert.doesNotMatch(app.html(), /value="Gift"/);
    app.click("prev");
    assert.equal(app.html().match(/value="Gift"/g).length, 2);
    assert.match(app.html(), /value="Custom rent"/);
    assert.doesNotMatch(app.html(), /January only/);
  }
  assert.equal(app.stored(), original);
  app.click("next");
  app.replace({...records, "2026-12": [pay]});
  app.click("prev");
  assert.match(app.html(), /Salary/);
});

test("unopened months feed totals, trend, history, summary and both exports", async () => {
  const app = dashboardApp({"2026-12": [pay, rent, gift], "2027-03": [rent]});
  app.evaluate('go(0,"2027-03")');
  assert.match(app.html(), /\$376\.55/);
  assert.equal(app.evaluate('data()["2027-02"].length'), 2);
  assert.equal(app.evaluate('chart().split("<i style").length - 1'), 12);
  assert.match(app.evaluate("historyPage()"), /February 2027/);
  assert.match(app.evaluate("summary()"), /February 2027 \$500 \/ \$123.45/);
  assert.match(await app.export("csv"), /2027-02,Expenses,"Custom rent",123.45,true/);
  const backup = JSON.parse(await app.export("json"));
  assert.equal(backup.months["2027-02"].length, 2);
  assert.equal(backup.months["2027-03"].length, 2);
  assert.equal(app.evaluate(`validate(${JSON.stringify(backup)})["2027-02"]`), undefined);
});

test("saved edits propagate through previously saved months and survive reload", () => {
  const app = dashboardApp({"2026-12": [pay, rent, gift]});
  const edit = (m) => app.evaluate(`go(1,"${m}"); data()[month]`);
  app.save([...edit("2027-04"), gift]);
  app.save(edit("2027-01").map(r => r.g ? {...r, amount: 15000} : r));
  assert.equal(edit("2026-12").find(r => r.repeat && r.g).amount, 12345);
  assert.equal(edit("2027-04").find(r => r.repeat && r.g).amount, 15000);
  app.save(edit("2027-02").map(r => r.g ? {...r, repeat: false} : r));
  assert.equal(edit("2027-02").find(r => r.g).repeat, false);
  assert.equal(edit("2027-03").length, 1);
  app.save([]);
  const reopened = dashboardApp(JSON.parse(app.stored()).months);
  assert.equal(reopened.evaluate('data()["2027-01"].length'), 2);
  assert.equal(reopened.evaluate('data()["2027-03"].length'), 0);
  assert.equal(reopened.evaluate('data()["2027-04"][0].name'), "Gift");
  assert.equal(reopened.evaluate('go(0,"2028-01");data()[month]'), undefined);
});

test("duplicate recurring expenses stay independent after backup restore", async () => {
  const pair = [rent, {...rent, amount: 400}];
  const app = dashboardApp({"2026-12": pair, "2027-01": pair});
  const rows = app.evaluate('go(1,"2027-02"); data()[month]');
  assert.equal(rows.length, 2);
  app.save([{...rows[1], amount: 700}]);
  const json = await app.export("json");
  const restored = dashboardApp({});
  restored.evaluate(`commit(validate(JSON.parse(${JSON.stringify(json)})), true)`);
  assert.equal(restored.evaluate('data()["2027-01"].length'), 2);
  assert.equal(restored.evaluate('go(1,"2027-05");data()[month].length'), 1);
  assert.equal(restored.evaluate('data()[month][0].amount'), 700);
  restored.save([...restored.evaluate('data()[month]'), pay]);
  assert.equal(restored.evaluate('go(0,"2028-12");totals(data()[month]).left'), 49300);
});
