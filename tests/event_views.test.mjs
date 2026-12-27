/* The event views infer structure the API does not give: Swiss rounds and
 * pools, which knockout match feeds which, group tables. Each inference is
 * checked here against real events.
 *
 *   - tests/fixtures/lol_events_2026-10-03.json is what the schedule scrape
 *     returned for the Demacia Cup and Worlds 2026 on the morning the Demacia
 *     Cup started (rebuilt from a probe run; match ids are synthetic).
 *   - WORLDS_2025_KO is the real Worlds 2025 knockout stage, in the order the
 *     API listed it. The bracket lines rest on that order being bracket
 *     order, so it is tested on a bracket whose results are known.
 *
 * Run: node tests/event_views.test.mjs
 */
import fs from "fs";
import path from "path";
import React from "react";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const require = createRequire(import.meta.url);
const { transformSync } = require("@babel/core");
const { renderToStaticMarkup } = require("react-dom/server");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const raw = fs.readFileSync(path.join(root, "src/app.jsx"), "utf8");
const bootstrap = raw.indexOf("const root = ReactDOM.createRoot");
const body = raw.slice(raw.indexOf("try {") + "try {".length, bootstrap);
const { code } = transformSync(
  `${body}\nreturn { playoffEvent, blendedEstimate, menuEvents, eventStages, eventStageKind, eventStageStatus, swissModel, bracketRounds, groupTable,`
  + ` eventTeamsAfter, eventWinner, EventTab, ThemeContext, BASE_TOKENS, GAME_ACCENTS };`,
  { presets: [["@babel/preset-react", { runtime: "classic" }]], filename: "app.jsx", compact: true,
    parserOpts: { allowReturnOutsideFunction: true } });
const fakeWindow = { innerWidth: 1400, addEventListener() {}, removeEventListener() {},
  localStorage: { getItem: () => null, setItem() {}, removeItem() {} } };
const app = new Function("React", "ReactDOM", "window", "document", "fetch", "localStorage", "console", code)(
  React, { createRoot: () => ({ render() {} }) }, fakeWindow, { getElementById: () => null },
  () => new Promise(() => {}), fakeWindow.localStorage, console);

let pass = 0, fail = 0;
function check(label, fn) {
  try { fn(); pass++; } catch (e) { fail++; console.error(`FAIL  ${label}\n      ${e.message}`); }
}
function eq(a, b, what) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
}
const clone = (x) => JSON.parse(JSON.stringify(x));

const fixture = JSON.parse(fs.readFileSync(path.join(root, "tests/fixtures/lol_events_2026-10-03.json"), "utf8"));
const DC = fixture.events["Demacia Cup"];
const WORLDS = fixture.events.Worlds;

/* ------------------------------------------------------------ stages */

check("Demacia Cup: Round 4 and Round 5 fold into the Swiss stage", () => {
  const st = app.eventStages(DC);
  eq(st.map((s) => [s.name, s.kind, s.matches.length]), [["Swiss", "swiss", 20], ["Playoffs", "bracket", 7]], "stages");
  eq(st[0].matches.filter((m) => m.round).map((m) => m.round), [4, 4, 4, 5, 5], "explicit rounds");
});

check("Worlds 2026: play-ins listed, Swiss, knockouts as a bracket", () => {
  eq(app.eventStages(WORLDS).map((s) => [s.name, s.kind]),
    [["Play-Ins", "list"], ["Swiss", "swiss"], ["Knockouts", "bracket"]], "kinds");
});

check("a stage with several group sections is drawn as groups", () => {
  eq(app.eventStageKind({ name: "Group Stage", sections: [{}, {}], matches: [] }), "groups", "kind");
});

check("stage status", () => {
  const st = app.eventStages(DC);
  eq(st.map(app.eventStageStatus), ["upcoming", "upcoming"], "before the first game");
});

/* ------------------------------------------------------------- Swiss */

function playRound1(event, winners) {
  const ev = clone(event);
  const sw = ev.stages[0].sections[0].matches;
  sw.slice(0, 6).forEach((m, i) => {
    m.state = "completed";
    m.teams.forEach((t, j) => { t.outcome = j === winners[i] ? "win" : "loss"; t.wins = j === winners[i] ? 1 : 0; });
  });
  return ev;
}

check("before a game: twelve teams at 0-0, one round of six, the rest undrawn by day", () => {
  const sw = app.eventStages(DC)[0];
  const model = app.swissModel(sw, new Set());
  eq(model.standings.length, 12, "teams");
  eq(model.standings.every((r) => r.w === 0 && r.l === 0 && r.status === "alive"), true, "all 0-0 alive");
  eq(model.rounds.map((r) => [r.round, r.pools.map((p) => [p.pool, p.matches.length])]), [[1, [["0–0", 6]]]], "rounds");
  eq(model.undrawn.reduce((n, d) => n + d.matches.length, 0), 14, "undrawn");
});

check("after round 1 is played and round 2 is drawn, pools follow records", () => {
  const ev = playRound1(DC, [0, 1, 0, 1, 0, 1]);
  const sw = ev.stages[0].sections[0].matches;
  const name = (m, j) => ({ ...m.teams[j] });
  const r1 = sw.slice(0, 6);
  // Winners meet winners, losers meet losers.
  const winners = r1.map((m, i) => name(m, [0, 1, 0, 1, 0, 1][i]));
  const losers = r1.map((m, i) => name(m, 1 - [0, 1, 0, 1, 0, 1][i]));
  const strip = (t) => ({ name: t.name, code: t.code, team: t.team });
  sw[6].teams = [strip(winners[0]), strip(winners[1])];
  sw[7].teams = [strip(losers[0]), strip(losers[1])];
  const model = app.swissModel(app.eventStages(ev)[0], new Set());
  eq(model.rounds.map((r) => [r.round, r.pools.map((p) => [p.pool, p.matches.length])]),
    [[1, [["0–0", 6]]], [2, [["1–0", 1], ["0–1", 1]]]], "pools");
  eq(model.standings.filter((r) => r.w === 1).length, 6, "six at 1-0");
  eq(model.standings[0].w - model.standings[0].l >= model.standings[11].w - model.standings[11].l, true, "sorted");
});

check("a team named in the bracket is shown as through", () => {
  const ev = playRound1(DC, [0, 0, 0, 0, 0, 0]);
  const stages = app.eventStages(ev);
  stages[1].matches[0].teams[0] = { name: "RED Kalunga", code: "RED" };
  const model = app.swissModel(stages[0], app.eventTeamsAfter(stages, 0));
  eq(model.standings.find((r) => r.key === "RED Kalunga").status, "advanced", "status");
});

/* ------------------------------------------------------------ bracket */

const T = (code, outcome, wins) => ({ name: code, code, outcome, wins });
const ko = (block, a, b) => ({ id: `${a.code}-${b.code}`, state: "completed", block, teams: [a, b] });
// Worlds 2025 knockouts, real results, in the API's order.
const WORLDS_2025_KO = [
  ko("Quarterfinals", T("T1", "win", 3), T("AL", "loss", 2)),
  ko("Quarterfinals", T("G2", "loss", 1), T("TES", "win", 3)),
  ko("Quarterfinals", T("HLE", "loss", 1), T("GEN", "win", 3)),
  ko("Quarterfinals", T("CFO", "loss", 0), T("KT", "win", 3)),
  ko("Semifinals", T("TES", "loss", 0), T("T1", "win", 3)),
  ko("Semifinals", T("KT", "win", 3), T("GEN", "loss", 1)),
  ko("Finals", T("T1", "win", 3), T("KT", "loss", 2)),
];

check("Worlds 2025: the API's order is bracket order, so the tree's feeders are right", () => {
  const { rounds, tree } = app.bracketRounds(WORLDS_2025_KO);
  eq(tree, true, "tree");
  eq(rounds.map((r) => r.matches.length), [4, 2, 1], "sizes");
  for (let r = 1; r < rounds.length; r++) {
    rounds[r].matches.forEach((m, i) => {
      const fed = [app.eventWinner(rounds[r - 1].matches[2 * i]), app.eventWinner(rounds[r - 1].matches[2 * i + 1])];
      const sides = m.teams.map((t) => t.name).sort();
      eq(sides, [...fed].sort(), `${rounds[r].name} ${i + 1} is fed by matches ${2 * i + 1} and ${2 * i + 2}`);
    });
  }
});

check("Demacia Cup playoffs: quarterfinals, semifinals, final", () => {
  const { rounds, tree } = app.bracketRounds(app.eventStages(DC)[1].matches);
  eq(rounds.map((r) => [r.name, r.matches.length]), [["Quarterfinals", 4], ["Semifinals", 2], ["Finals", 1]], "rounds");
  eq(tree, true, "tree");
});

check("seven unnamed matches halve into a tree; fourteen do not", () => {
  const blank = (n) => Array.from({ length: n }, (_, i) => ({ id: `x${i}`, teams: [] }));
  eq(app.bracketRounds(blank(7)).rounds.map((r) => r.matches.length), [4, 2, 1], "7");
  eq(app.bracketRounds(blank(7)).tree, true, "7 tree");
  eq(app.bracketRounds(blank(14)).tree, false, "14 is not single elimination");
});

check("MSI-style double elimination is not drawn with connectors", () => {
  const ms = [...Array(13)].map((_, i) => ({ id: `k${i}`, block: "Knockouts", teams: [] }))
    .concat([{ id: "f", block: "Finals", teams: [] }]);
  eq(app.bracketRounds(ms).tree, false, "tree");
});

/* ------------------------------------------------------------- groups */

check("group table: series, then game difference", () => {
  const table = app.groupTable([
    ko("Groups", T("BLG", "win", 2), T("BFX", "loss", 1)),
    ko("Groups", T("GEN", "win", 2), T("BFX", "loss", 0)),
    ko("Groups", T("GEN", "win", 2), T("BLG", "loss", 0)),
    { id: "u", state: "unstarted", teams: [T("BLG"), T("GEN")] },
  ]);
  eq(table.map((r) => [r.key, r.w, r.l, r.gw, r.gl]),
    [["GEN", 2, 0, 4, 0], ["BLG", 1, 1, 2, 3], ["BFX", 0, 2, 1, 4]], "table");
});

/* ------------------------------------------------------------- render */

const theme = { ...app.BASE_TOKENS, accent: app.GAME_ACCENTS.lol.accent, accentSoft: "#0000", accentBorder: "#0000", cornerStyle: "rounded" };
const render = (event, teams, isDesktop) => renderToStaticMarkup(
  React.createElement(app.ThemeContext.Provider, { value: theme },
    React.createElement(app.EventTab, { event, teams, isDesktop })));

check("renders: the Demacia Cup on its first morning shows its matchups and the bracket shell", () => {
  const teams = { "RED Kalunga": { color: "#f00" } };
  for (const desktop of [true, false]) {
    const html = render(DC, teams, desktop);
    const rounds = desktop ? ["QUARTERFINALS", "SEMIFINALS", "FINALS"] : ["QUARTERS", "SEMIS", "FINAL"];
    for (const want of ["Swiss", "ROUND 1", "0–0 pool", ...rounds, "Bo1", "Bo5", "<path"]) {
      if (!html.includes(want)) throw new Error(`${desktop ? "desktop" : "phone"} markup lacks ${want}`);
    }
  }
  if (!render(DC, teams, false).includes(">RED<")) throw new Error("phone view should use team codes");
});

check("renders: Worlds with every slot TBD, and an event with no stages", () => {
  const html = render(WORLDS, {}, true);
  if (!html.includes("Play-Ins") || !html.includes("TBD")) throw new Error("Worlds shell missing");
  render({ name: "x", stages: [] }, {}, false);
});

/* ------------------------------------------------------- menu cards */

check("menu: before an event, it is upcoming with its first drawn matchup", () => {
  // The fixture is the board as of 2026-10-03 06:00Z, two hours before the
  // Demacia Cup's first game.
  const now = Date.parse("2026-10-03T06:00:00Z");
  const sched = { events: { "Demacia Cup": DC, Worlds: WORLDS } };
  const out = app.menuEvents(sched, now);
  eq(out.map((e) => [e.key, e.live]), [["Demacia Cup", false], ["Worlds", false]], "soonest first, neither live");
  eq(app.menuEvents(sched, Date.parse("2026-10-03T09:00:00Z"))[0].live, true, "live once its first game is due");
  eq(out[0].next && out[0].next.teams.map((t) => t.name), ["RED Kalunga", "Natus Vincere"], "Demacia next");
  eq(out[1].next, null, "Worlds has no drawn matchup in the fixture");
});

check("menu: a finished event is left off, and a drawn later match is offered", () => {
  const now = Date.parse("2026-10-11T12:00:00Z");
  const ev = clone(DC);
  for (const st of ev.stages) for (const sec of st.sections) for (const m of sec.matches) m.state = "completed";
  eq(app.menuEvents({ events: { x: ev } }, now), [], "finished");
  const ko = clone(DC);
  const qf = ko.stages[3].sections[0].matches[0];
  qf.teams = [{ name: "kt Rolster", code: "KT" }, { name: "Team Vitality", code: "VIT" }];
  ko.stages[0].sections[0].matches.forEach((m) => { m.state = "completed"; });
  const got = app.menuEvents({ events: { "Demacia Cup": ko } }, now)[0];
  eq(got.next && got.next.stage, "Playoffs", "next is the drawn quarterfinal");
});

// A league's own playoffs, built from the round names on its matches.
const po = (date, week, a, b, winner, score, over = {}) => ({ date, week, teamA: a, teamB: b, winner, score,
  tournament: "LEC 2026 Versus Playoffs", stage: "playoffs", base_game_id: `${date}${a}`, ...over });

check("domestic playoffs: rounds in order, the winner's score on the winner", () => {
  const ev = app.playoffEvent({ past_matches: [
    po("2026-02-08", "WEEK4", "G2", "KC", "G2", "2-0", { tournament: "LEC 2026 Versus Season", stage: "regular" }),
    po("2026-03-01", "Finals", "G2", "KC", "KC", "2-3"), po("2026-02-16", "Round1", "G2", "MKOI", "G2", "2-1"),
    po("2026-02-20", "Round4", "G2", "FNC", "G2", "2-1"), po("2026-02-22", "Round3", "KC", "FNC", "KC", "2-1"),
    po("2025-09-20", "Finals", "G2", "MKOI", "G2", "3-0", { tournament: "LEC 2025 Summer Playoffs" })] });
  eq(ev.stages.length, 1, "one stage");
  eq(ev.stages[0].sections[0].matches.map((m) => m.block), ["Round 1", "Round 3", "Round 4", "Finals"], "rounds");
  eq(ev.stages[0].sections[0].matches[3].teams.map((t) => t.wins), [2, 3], "wins");
  eq(app.eventWinner(ev.stages[0].sections[0].matches[3]), "KC", "winner");
});

check("domestic playoffs: a VCT stage splits into upper and lower brackets", () => {
  const v = (date, stage, a, b) => ({ date, teamA: a, teamB: b, winner: a, score: "2-0", context: { stage } });
  const ev = app.playoffEvent({ past_matches: [v("2026-08-01", "Group Stage: Week 1", "A", "B"),
    v("2026-08-20", "Playoffs: Upper Final", "A", "B"), v("2026-08-10", "Playoffs: Upper Round 1", "A", "C"),
    v("2026-08-15", "Playoffs: Lower Round 1", "C", "D"), v("2026-08-30", "Playoffs: Grand Final", "A", "B")] });
  eq(ev.stages.map((s) => s.name), ["Playoffs: upper bracket", "Playoffs: lower bracket"], "stages");
  eq(ev.stages[0].sections[0].matches.map((m) => m.block), ["Round 1", "Final", "Grand Final"], "upper");
});

check("domestic playoffs: no playoff match means no bracket; next split's fixtures replace the old one", () => {
  eq(app.playoffEvent({ past_matches: [po("2026-02-08", "WEEK4", "G2", "KC", "G2", "2-0", { tournament: "LEC 2026 Versus Season", stage: "regular" })] }), null, "none");
  eq(app.playoffEvent(undefined), null, "no region");
  const ev = app.playoffEvent({ past_matches: [po("2026-03-01", "Finals", "G2", "KC", "KC", "2-3")],
    upcoming_matches: [{ date: "2026-05-23T17:00:00Z", block: "Quarterfinals", teamA: "FNC", teamB: "TBD" }] });
  eq(ev.stages[0].sections[0].matches.map((m) => m.state), ["unstarted"], "only the new one");
});

check("every committed league with playoffs draws without throwing", () => {
  for (const file of ["data.json", "valorant_data.json"]) {
    const { regions } = JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
    let drawn = 0;
    for (const [key, rd] of Object.entries(regions)) {
      const ev = rd.event || app.playoffEvent(rd);
      if (!ev) continue;
      drawn++;
      for (const isDesktop of [true, false]) {
        const theme = { ...app.BASE_TOKENS, ...app.GAME_ACCENTS.lol, cornerStyle: "rounded" };
        const html = renderToStaticMarkup(React.createElement(app.ThemeContext.Provider, { value: theme },
          React.createElement(app.EventTab, { event: ev, teams: rd.teams, isDesktop })));
        if (/NaN|undefined|Invalid Date/.test(html)) throw new Error(`${key}: broken text`);
      }
    }
    if (!drawn) throw new Error(`${file}: no bracket at all`);
  }
});

check("the blended estimate exists only where it was measured", () => {
  const r = (over, prop) => ({ game: "cs2", statType: "kills", projection: 34, prop: { line: 30, maps: 2, lineCount: 1, ...prop }, ...over });
  eq(app.blendedEstimate(r()), 31, "quarter of the way");
  eq([r({ game: "lol" }), r({}, { maps: 1 }), r({}, { map: 3 }), r({}, { lineCount: 2 }), r({ statType: "deaths" })].map(app.blendedEstimate),
    [null, null, null, null, null], "nowhere else");
});

console.log(`${pass} event-view checks passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
