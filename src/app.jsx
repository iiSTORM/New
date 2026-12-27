try {

const { useState, useEffect, useMemo, useContext, createContext, Fragment, useRef } = React;


/* ============================================================
   THEME — a small, deliberate token system rather than scattered
   hex codes. The accent shifts automatically with the selected
   game (a muted hextech gold for League, Valorant's red for
   Valorant) since the chrome itself should signal which broadcast
   you're watching. A user override replaces that automatic accent
   when set. Corner style ("angular" cut corners vs classic
   "rounded") is a separate, persisted preference — angular is the
   new default, evoking scoreboard/lower-third graphics rather than
   a generic rounded SaaS card.
   ============================================================ */

const BASE_TOKENS = {
  void: "#0A0B14",
  graphite: "#12141F",
  graphiteLight: "#1A1D2D",
  steel: "#2B2F48",
  steelSoft: "#1D2033",
  text: "#F3F4FB",
  textDim: "#AEB3CE",
  textFaint: "#7C82A6",
  good: "#5EEAB0",
  bad: "#FF7A8E",
};

// Each game gets a two-stop gradient: `accent` carries meaning (the number
// that matters, the selected control) and `accent2` only ever appears
// blended with it, in fills, glows and display type.
const GAME_ACCENTS = {
  lol: { accent: "#F6C45E", accent2: "#FF5FA2", accentSoft: "#F6C45E1c", accentBorder: "#F6C45E5c", name: "Solar Amber" },
  valorant: { accent: "#FF5C74", accent2: "#FFB05C", accentSoft: "#FF5C741c", accentBorder: "#FF5C745c", name: "Coral Red" },
  cs2: { accent: "#4CD9FF", accent2: "#8B6CFF", accentSoft: "#4CD9FF1c", accentBorder: "#4CD9FF5c", name: "Ion Cyan" },
  dota2: { accent: "#FF6B4A", accent2: "#C9302C", accentSoft: "#FF6B4A1c", accentBorder: "#FF6B4A5c", name: "Ember" },
};
const OVERRIDE_PARTNER = "#B58CFF";

// The theme object every component reads. Built in one place so the
// projector and the shell cannot drift apart.
function makeTheme(accent, accent2, cornerStyle) {
  return {
    ...BASE_TOKENS,
    accent, accent2,
    accentSoft: `${accent}1c`,
    accentBorder: `${accent}5c`,
    grad: `linear-gradient(120deg, ${accent} 0%, ${accent2} 100%)`,
    onAccent: "#0A0B14",
    cornerStyle,
  };
}

// Aurora backdrop: accent glow top-left, partner glow top-right, a faint
// dot grid over the void.
function pageBackground(theme) {
  return {
    background: `radial-gradient(ellipse 900px 620px at 6% -10%, ${theme.accent}2b, transparent 62%), `
      + `radial-gradient(ellipse 820px 560px at 104% -4%, ${theme.accent2}24, transparent 60%), `
      + `radial-gradient(ellipse 760px 520px at 50% 118%, ${theme.accent2}14, transparent 60%), `
      + `radial-gradient(rgba(255,255,255,0.05) 1px, transparent 1.3px), `
      + theme.void,
    backgroundSize: "auto, auto, auto, 24px 24px, auto",
    backgroundAttachment: "fixed, fixed, fixed, scroll, fixed",
  };
}

// Text painted with the theme gradient.
function gradText(theme) {
  return { backgroundImage: theme.grad, WebkitBackgroundClip: "text", backgroundClip: "text",
           WebkitTextFillColor: "transparent", color: theme.accent };
}

const ACCENT_SWATCHES = [
  { name: "Solar Amber", hex: "#F6C45E" },
  { name: "Coral Red", hex: "#FF5C74" },
  { name: "Ion Cyan", hex: "#4CD9FF" },
  { name: "Mint", hex: "#5EEAB0" },
  { name: "Orchid", hex: "#B58CFF" },
  { name: "Tangerine", hex: "#FF9A5C" },
];

const CORNER_CUT = 12; // px, used by both the clip-path and the SVG corner accents

function cardShape(themeOrStyle) {
  // Accepts the theme (preferred: the top edge then glows in the accent) or
  // a bare corner-style string. Layers are backgroundImage, which survives
  // the `background` shorthand written before the spread, so every card
  // picks up the glass look without touching its colour.
  const t = typeof themeOrStyle === "object" && themeOrStyle ? themeOrStyle : null;
  const cornerStyle = t ? t.cornerStyle : themeOrStyle;
  const edge = t
    ? `linear-gradient(90deg, transparent 4%, ${t.accent}55 30%, ${t.accent2}55 70%, transparent 96%)`
    : "linear-gradient(90deg, transparent, rgba(255,255,255,0.12), transparent)";
  const glass = {
    backgroundImage: `${edge}, linear-gradient(160deg, rgba(255,255,255,0.06), rgba(255,255,255,0.012) 38%, rgba(255,255,255,0) 60%)`,
    backgroundSize: "100% 1px, 100% 100%",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "top center, center",
  };
  if (cornerStyle === "rounded") return { borderRadius: 18, ...glass };
  const c = CORNER_CUT;
  return {
    borderRadius: 0,
    ...glass,
    clipPath: `polygon(0 0, calc(100% - ${c}px) 0, 100% ${c}px, 100% 100%, ${c}px 100%, 0 calc(100% - ${c}px))`,
  };
}

// Drop shadows barely register on a near-black background — the trick dark
// UIs actually use for a "raised surface" feeling is a faint highlight on
// the top edge (simulating light catching a raised panel) combined with a
// real shadow for separation from whatever's behind it. Two tiers: "card"
// for normal content surfaces, "sunken" for the opposite effect (a recessed
// well, used for the page's nav/control surfaces to differentiate them from
// content cards rather than making everything look identical).
function elevation(tier = "card") {
  if (tier === "sunken") {
    return { boxShadow: "inset 0 2px 6px rgba(0,0,0,0.5), inset 0 0 0 1px rgba(255,255,255,0.025)" };
  }
  return { boxShadow: "0 18px 40px -18px rgba(0,0,0,0.8), 0 2px 8px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.06)" };
}

// Targeting-bracket accents (see the .kp-bracket CSS rule) only make sense
// paired with the angular corner style — in rounded mode there's no "sharp
// corner" for them to sit in, so they're skipped entirely rather than
// looking out of place. bracketStyle's CSS custom property lets the accent
// color track the current theme/game without a separate CSS rule per color.
function bracketClass(theme) {
  return theme.cornerStyle === "angular" ? "kp-bracket" : "";
}
function bracketStyle(theme, color) {
  return theme.cornerStyle === "angular" ? { "--kp-bracket-color": color || theme.accent } : {};
}

// Initials for the player-badge circle — first 2 alphanumeric characters,
// uppercased. Handles the handle-style names common in esports (e.g.
// "sh1ro" -> "SH", "ZywOo" -> "ZY") rather than assuming space-separated
// first/last names, which most pro handles don't have.
function initialsFor(name) {
  const clean = (name || "").replace(/[^a-zA-Z0-9]/g, "");
  return (clean.slice(0, 2) || "?").toUpperCase();
}

/* ---------- Shared presentational primitives ----------
   Team identity used to be carried by colouring the team's NAME in its
   own brand colour. With two teams per card and six saturated brand
   colours on screen at once that reads as noise, and the colours were
   doing double duty as both identity and emphasis, so nothing could be
   emphasised. The standings table already had the better answer — a thin
   colour bar next to neutral text — so that treatment is shared here and
   the accent is freed up to mean "this is the number that matters". */
function TeamTag({ name, color, size = 14, dim = false, region = null }) {
  const theme = useTheme();
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
      <span aria-hidden="true" style={{
        width: 3, height: size + 2, borderRadius: 2, background: color, flexShrink: 0,
        boxShadow: `0 0 8px ${color}55`,
      }} />
      <span style={{
        fontFamily: "'Sora', sans-serif", fontWeight: 600, fontSize: size,
        color: dim ? theme.textDim : theme.text, whiteSpace: "nowrap",
        overflow: "hidden", textOverflow: "ellipsis",
      }}>{name}</span>
      {/* Muted and secondary on purpose: it qualifies the name rather
          than competing with it, and it is only ever present on a board
          where the league differs from the tab. Labelled for a screen
          reader so it is not read as a loose word after the team. */}
      {region && (
        <span style={{
          fontFamily: "'JetBrains Mono', monospace", fontSize: Math.max(9, size - 5),
          fontWeight: 600, letterSpacing: 0.3, color: theme.textFaint,
          border: `1px solid ${theme.steel}`, borderRadius: 4,
          padding: "1px 5px", flexShrink: 0, whiteSpace: "nowrap",
        }} aria-label={`from ${region}`}>{region}</span>
      )}
    </span>
  );
}

function Chevron({ open, color, size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
         style={{ flexShrink: 0, transition: "transform 0.2s ease", transform: open ? "rotate(180deg)" : "none" }}>
      <path d="M6 9l6 6 6-6" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* A number with its label underneath — the app's primary readout. Sizes
   are deliberately far apart: the old cards set the projection at 11px,
   the same size as the hint text beside it, so the one figure a visitor
   comes for had no more weight than "tap to expand". */
/* The posted line and the model's disagreement with it.

   Edge is projection minus line: positive means the model is above the
   line. It is deliberately shown only when the prop's map window matches
   the projection on screen and the line is fresh — a stale or
   wrong-window edge is worse than none, because it reads as actionable. */
function mapWindowLabel(maps, firstMap = 1) {
  const start = Number.isInteger(firstMap) && firstMap > 0 ? firstMap : 1;
  return maps === 1 ? `map ${start}` : `maps ${start}-${start + maps - 1}`;
}

function PropReadout({ prop, projection, fresh, ageMinutes }) {
  const theme = useTheme();
  if (!prop) return null;
  const mapWindow = mapWindowLabel(prop.maps, prop.map);

  /* Several lines posted for the same player, stat and fixture, with
     nothing naming which is the market one. They are alternate payouts,
     and an edge against the wrong one is not a rounding error: 10.5, 8.5
     and 6.5 against a projection of 9 point in opposite directions. The
     line is still worth showing; the edge is not. */
  if (prop.lineCount > 1) {
    return (
      <div style={{ textAlign: "right", flexShrink: 0, minWidth: 74 }}
           title={`${prop.lineCount} lines are posted for this player over ${mapWindow}, and which is the market line is not stated. No edge is shown rather than guessing one.`}>
        <div className="kp-num" style={{ fontSize: 15, fontWeight: 600, color: theme.textFaint }}>{prop.line}</div>
        <div className="kp-num" style={{ fontSize: 11, fontWeight: 700, color: theme.textFaint, marginTop: 2 }}>
          {prop.lineCount} lines
        </div>
        <div style={{ fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase", color: theme.textFaint, marginTop: 3 }}>
          {mapWindow}
        </div>
      </div>
    );
  }

  const edge = projection - prop.line;
  // Live until the FIXTURE starts, not until the payload gets old. An
  // old line on a match that has not been played is still the line.
  const live = propIsLive(prop);
  const aged = live && !fresh ? ageLabel(ageMinutes) : null;
  const tone = !live ? theme.textFaint : edge > 0 ? theme.good : edge < 0 ? theme.bad : theme.textDim;
  return (
    <div style={{ textAlign: "right", flexShrink: 0, minWidth: 74 }}
         title={`Line ${prop.line} over ${mapWindow}. Projection over the same ${prop.maps} map${prop.maps === 1 ? "" : "s"}: ${projection.toFixed(1)}.`
                + (aged ? ` Posted line is ${aged} — lines move, so check it before acting.` : "")
                + (live ? "" : " This fixture has already started.")}>
      <div className="kp-num" style={{ fontSize: 15, fontWeight: 600, color: live ? theme.text : theme.textFaint }}>
        {prop.line}
      </div>
      <div className="kp-num" style={{ display: "inline-block", fontSize: 11, fontWeight: 800, color: tone, marginTop: 3,
        padding: "1px 7px", borderRadius: 999, background: `${tone}1f`, border: `1px solid ${tone}40` }}>
        {live ? `${edge > 0 ? "+" : ""}${edge.toFixed(1)}` : "started"}
      </div>
      {/* The window is named rather than left implicit. The edge above is
          computed over it, and it is not necessarily the number of games
          the selector shows: a Bo5 line can sit directly beneath a Bo3 one
          in the same list, and the reader has to know which they are
          reading. */}
      <div style={{ fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase", color: theme.textFaint, marginTop: 3 }}>
        {!live ? `${mapWindow} · started` : aged ? `${mapWindow} · ${aged}` : mapWindow}
      </div>
    </div>
  );
}

function StatReadout({ value, label, size = 30, color, align = "right" }) {
  const theme = useTheme();
  return (
    <div style={{ textAlign: align, flexShrink: 0 }}>
      <div className="kp-num" style={{ display: "inline-block", fontSize: size, fontWeight: 800, lineHeight: 1, letterSpacing: -0.5,
        color: color || theme.text, ...(color === theme.accent || !color ? gradText(theme) : {}) }}>{value}</div>
      <div style={{ fontSize: 9.5, letterSpacing: 1.1, textTransform: "uppercase", color: theme.textFaint, marginTop: 5, fontWeight: 600 }}>{label}</div>
    </div>
  );
}

/* Signed delta shown as a badge. Accuracy is this product's real claim,
   so "how far off was the model" deserves to be legible at a glance
   rather than buried mid-sentence. */
function DeltaBadge({ value, digits = 1, goodBelow = 2.5 }) {
  const theme = useTheme();
  const magnitude = Math.abs(value);
  const tone = magnitude <= goodBelow ? theme.good : magnitude <= goodBelow * 2 ? theme.accent : theme.bad;
  return (
    <span className="kp-chip kp-num" style={{ background: tone + "1A", color: tone, border: `1px solid ${tone}33` }}>
      ±{magnitude.toFixed(digits)}
    </span>
  );
}

/* Shared, larger player row used under both upcoming and past matches —
   previously each card hand-rolled its own cramped 12px/7px-padding grid
   row independently, which was the main source of the "too small to
   read" feeling. One component now, sized for real readability, with a
   flexible stats array so it works for both the single-number "PROJ"
   case (future matches) and the three-number "PROJ / ACT / DIFF" case
   (past matches) without duplicating markup. */
/* `props` is a list, one entry per posted map window, with
   `propProjections` holding this model's number over each of those
   same windows at the matching index. A player can hold a map-1 line
   and a maps-1-2 line in one fixture -- two markets, two lines, two
   edges -- and showing one of them would leave the other invisible
   with nothing on screen saying so. */
function MatchPlayerRow({ theme, teamColor, name, role, extraChip, stats, r, p, cfg, games, pastMatches, team, props, propProjections, propsFresh, propsAge }) {
  const [open, setOpen] = useState(false);
  const canExpand = !!(r && p && cfg); // callers that don't pass the full breakdown just get the plain row, same as before
  return (
    <div
      className={canExpand ? "kp-clickable" : undefined}
      onClick={canExpand ? () => setOpen(!open) : undefined}
      style={{
        padding: "14px 18px 14px 15px", borderTop: `1px solid ${theme.steelSoft}`,
        borderLeft: `3px solid ${open ? teamColor : "transparent"}`,
        cursor: canExpand ? "pointer" : "default",
        background: open ? `linear-gradient(90deg, ${teamColor}16, transparent 45%), ${theme.graphiteLight}` : "transparent",
        transition: "background 0.2s ease, border-color 0.2s ease",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
          <span
            style={{
              width: 38, height: 38, borderRadius: 12, flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: `linear-gradient(140deg, ${teamColor}55, ${teamColor}12)`,
              border: `1px solid ${teamColor}77`, boxShadow: `0 6px 16px -8px ${teamColor}`,
              color: theme.text, fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: 12.5, letterSpacing: 0.3,
            }}
          >
            {initialsFor(name)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 15, fontWeight: 600, color: theme.text, fontFamily: "'Sora', sans-serif",
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
              }}
            >
              {name}
            </div>
            {(role || extraChip) && (
              <div style={{ display: "flex", gap: 4, marginTop: 4, flexWrap: "wrap" }}>
                {role && <span className="kp-chip" style={{ background: theme.steelSoft, color: theme.textFaint }}>{role}</span>}
                {r && <EvidenceChip games={r.evidenceGames} compact />}
                {extraChip}
              </div>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 16, flexShrink: 0 }}>
          {(props || []).map((posted, i) => (
            <PropReadout key={windowKey(posted)} prop={posted}
                         projection={(propProjections || [])[i]}
                         fresh={propsFresh} ageMinutes={propsAge} />
          ))}
          {stats.map((s, i) => (
            <div key={i} style={{ textAlign: "right", minWidth: s.big ? 52 : 38 }}>
              <div style={{ fontSize: 9, letterSpacing: 0.6, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace" }}>{s.label}</div>
              <div
                style={{
                  fontSize: s.big ? 26 : 14, fontWeight: s.big ? 800 : 700, lineHeight: 1.1,
                  fontFamily: s.big ? "'Sora', sans-serif" : "'JetBrains Mono', monospace",
                  color: s.big ? theme.accent : (s.color || theme.text), marginTop: 2,
                  ...(s.big ? { ...gradText(theme), display: "inline-block", letterSpacing: -0.6 } : {}),
                }}
              >
                {s.value}
              </div>
            </div>
          ))}
          {canExpand && <Chevron open={open} color={open ? theme.accent : theme.textFaint} size={12} />}
        </div>
      </div>
      {open && canExpand && (
        <div className="kp-rise" onClick={(e) => e.stopPropagation()} style={{ marginTop: 14, padding: 16, borderRadius: 16, cursor: "default",
          background: `${theme.void}b3`, border: `1px solid ${theme.steelSoft}`,
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.03)" }}>
          <ProjectionDetail r={r} p={p} cfg={cfg} games={games} pastMatches={pastMatches} team={team} />
        </div>
      )}
    </div>
  );
}

const ThemeContext = createContext(null);
function useTheme() {
  return useContext(ThemeContext);
}
const ChampionStatsContext = createContext(null);
const PropsContext = createContext(null);
function useProps() {
  return useContext(PropsContext);
}

/* Which league a team actually plays in, for the tabs where that is not
   the tab you are looking at.

   An international event draws its field out of four regional leagues,
   so "Paper Rex vs Team Liquid" on the Champions board is two teams
   whose form, and whose opponents all season, came from opposite sides
   of the world. The region is the single most useful thing to know
   about a fixture there and it was the one thing the card did not say.

   Returns a lookup rather than a map so callers stay simple, and null
   for the ordinary case: in a regional tab every team's home league IS
   that tab, so nothing is tagged and no rule about "is this an
   international event" has to be maintained anywhere. The tag appears
   exactly where it is informative, by construction. */
const HomeRegionContext = createContext(null);
function useHomeRegion() {
  return useContext(HomeRegionContext) || (() => null);
}

/* "VCT Americas" is most of a card's width. The league prefix is the
   part every team on an international board shares, so it carries no
   information there -- what distinguishes them is what follows it. */
function shortRegionLabel(key) {
  return String(key || "").replace(/^(VCT|LTA)\s+/i, "").trim() || String(key || "");
}

/* An event region (Worlds, MSI, Champions...) rather than a league: a team
   visits it, and it is never anyone's home. */
function isEventRegion(key) {
  return /champions|masters/i.test(key || "")
    || Object.values(GAMES).some((g) => (g.optionalRegions || []).includes(key));
}

function homeRegionLookup(regionsData, regionKey) {
  if (!regionsData || !regionsData[regionKey]) return () => null;
  const here = regionsData[regionKey].teams || {};
  const cache = new Map();
  return (teamName) => {
    if (!teamName) return null;
    if (cache.has(teamName)) return cache.get(teamName);
    let home = null;
    // What the scraper recorded when it lent this roster across. It knows
    // which region it copied from, so it beats re-deriving it.
    const entry = here[teamName];
    if (entry && entry.from_home_region) {
      home = entry.from_home_region;
    } else {
      // Otherwise the region where they have actually PLAYED the most --
      // the same rule the scraper uses to pick a donor, so a team that
      // has since played at the event resolves to the same league as one
      // that has not.
      //
      // THE TAB ITSELF IS IN THE COMPARISON, which is the whole
      // correctness of this. Excluding it looks right and is not: a
      // Pacific team also appears under Champions, so from the Pacific
      // tab the only other candidate is Champions and the team gets
      // tagged as a visitor in its own league. Counting the tab too
      // makes Pacific win on matches and the tag disappear, which is
      // the same comparison answering both questions.
      //
      // AN EVENT IS NEVER A HOME. A team that goes deep at Champions can
      // have more stored matches there than in its league (Team Vitality,
      // 2026-10-21), and "most matches" then named the event itself, so the
      // team went untagged on the event's own board. Events are counted only
      // for a team that appears nowhere else.
      const isEvent = isEventRegion;
      const holders = Object.keys(regionsData).filter((k) => regionsData[k] && (regionsData[k].teams || {})[teamName]);
      const leaguesOnly = holders.some((k) => !isEvent(k));
      let best = -1;
      for (const [key, rd] of Object.entries(regionsData)) {
        if (!rd || !(rd.teams || {})[teamName]) continue;
        if (leaguesOnly && isEvent(key)) continue;
        let played = 0;
        for (const m of rd.past_matches || []) {
          if (m.teamA === teamName || m.teamB === teamName) played += 1;
        }
        // Ties go to the tab being viewed, so a team with no matches
        // anywhere is never labelled a visitor on its own board.
        if (played > best || (played === best && key === regionKey)) {
          best = played;
          home = key;
        }
      }
    }
    const label = home && home !== regionKey ? shortRegionLabel(home) : null;
    cache.set(teamName, label);
    return label;
  };
}

/* How far a posted line's start time may sit from a match's own before it
   is taken to be a different match. Providers round start times and this
   app's schedule carries its own, so they rarely agree to the minute; six
   hours is measured rather than chosen: across a real board, 24 of the 25
   legitimate pairings were under an hour apart, and the only thing a wider
   window added was a 10:00 line attaching itself to a 16:00 match six
   hours away. CS2 runs fixtures every couple of hours, so anything looser
   separates nothing. */
const PROP_MATCH_WINDOW_HOURS = 2;

/* Which market a line is in: its map count AND the map it starts on. A
   "MAP 3 Kills" line covers one map, like "MAP 1 Kills", and is a
   different market from it; keyed on the count alone the two read as
   alternate payouts of one line and the edge on both was suppressed. */
function windowKey(p) {
  const maps = p && typeof p.maps === "number" ? p.maps : -1;
  return `${(p && p.map) || 1}:${maps}`;
}

/* Find the posted line for this player, in THIS match.

   The map window is not a setting to be matched — it is a fact about the
   fixture. A Bo1 is posted as "Map 1", a Bo3 as "Maps 1-2", a Bo5 as
   "Maps 1-3", and which one a given match is varies by game, by split and
   by round. So the line states the window and the projection is computed
   over that same window, rather than the line being hidden whenever it
   disagrees with a control the reader has to set by hand.

   Two things still have to be resolved, and getting either wrong produces
   a confident, wrong edge rather than a missing one:

   the match  — a player can hold lines in two matches on the same day, so
                the nearest start time wins and anything outside the window
                above is a different match, not this one.
   the line   — the provider posts alternate lines at other payouts beside
                the market line. A real payload has three kills lines for
                one LoL player in one match: 10.5, 8.5 and 6.5. Against a
                projection of 9 those give opposite verdicts, so picking
                one arbitrarily invents an edge out of a payout structure.
                `odds_type` names the market line where the provider sends
                it; where it does not, the ambiguity is reported rather
                than resolved, and no edge is drawn. */
function propsFor(propsData, game, playerName, statType, matchDate) {
  if (!propsData || !propsData.props) return [];
  const forGame = propsData.props[game];
  if (!forGame) return [];
  const list = (forGame[playerName] || []).filter((p) => p.stat === statType);
  if (!list.length) return [];

  let candidates = list;
  const when = String(matchDate || "");
  // Not every source states a kickoff time. gol.gg and bo3.gg give a full
  // timestamp; vlr.gg gives a bare date, and comparing a line posted for
  // 09:00 against a fixture read as midnight puts every one of them nine
  // hours out and rejects the lot. A date carries no time, so it gets
  // matched at the resolution it actually has: the day.
  const hasClock = /\d{1,2}:\d{2}/.test(when);
  const matchMs = when ? new Date(when).getTime() : NaN;

  if (!isNaN(matchMs) && hasClock) {
    const timed = list
      .map((p) => ({ p, delta: Math.abs(new Date(p.start_time).getTime() - matchMs) }))
      .filter((x) => !isNaN(x.delta) && x.delta <= PROP_MATCH_WINDOW_HOURS * 3600000);
    // Lines exist for this player, but none for this fixture. Showing
    // another match's line here would be worse than showing none.
    if (!timed.length) return [];
    const nearest = Math.min(...timed.map((x) => x.delta));
    candidates = timed.filter((x) => x.delta === nearest).map((x) => x.p);
  } else if (!isNaN(matchMs)) {
    const day = when.slice(0, 10);
    const sameDay = list.filter((p) => {
      const at = new Date(p.start_time);
      return !isNaN(at) && at.toISOString().slice(0, 10) === day;
    });
    if (!sameDay.length) return [];
    candidates = sameDay;
  }

  /* The window is a grouping key, not a tiebreak.

     Pooling the windows together and then counting distinct values, as
     this used to, reads a map-1 line of 12.5 and a maps-1-2 line of 24.5
     as two alternate payouts with no market line named -- and suppresses
     the edge on both. They are not alternates. They are two markets over
     two different sets of maps, and each has its own line, its own
     projection and its own edge.

     So alternate-payout ambiguity is resolved INSIDE a window, where it
     is a real question, and never across windows, where it is not. */
  const byWindow = new Map();
  for (const p of candidates) {
    const key = windowKey(p);
    if (!byWindow.has(key)) byWindow.set(key, []);
    byWindow.get(key).push(p);
  }

  const out = [];
  const order = (k) => k.split(":").map(Number);
  for (const key of [...byWindow.keys()].sort((a, b) => {
    const [fa, ma] = order(a), [fb, mb] = order(b);
    return ma - mb || fa - fb;
  })) {
    let group = byWindow.get(key);
    const market = group.filter(
      (p) => String(p.odds_type || "").toLowerCase() === "standard"
    );
    if (market.length) group = market;
    const distinct = [...new Set(group.map((p) => p.line))];
    out.push({ ...group[0], lineCount: distinct.length });
  }
  return out;
}

/* The projection to put beside a posted line.

   Not the one the selector is showing: the line covers a stated number of
   maps, so the projection has to cover the same ones. breakdown.perGame is
   a per-map rate, which makes the conversion a multiplication — the reason
   this is a function at all is that doing it at the call site left it
   untestable, and it is the step that decides whether an edge is real. */
function projectionOverWindow(breakdown, prop) {
  if (!breakdown || !prop || typeof breakdown.perGame !== "number") return null;
  if (typeof prop.maps !== "number" || prop.maps <= 0) return null;
  return breakdown.perGame * prop.maps;
}

/* ---------- How far wrong is this model, in its own units? -----------------

   A +3 kills edge and a +3 headshots edge are not the same bet and the board
   ranked them as though they were. The model's own error is half again as wide
   on CS2 kills as on CS2 headshots, so +3 clears the line about as often on
   headshots as +4.7 does on kills, and sorting by raw magnitude mixed the two
   units together on one list.

   These are measured, not assumed: the robust spread (1.4826 * MAD, so one
   forty-kill map cannot set the scale) of actual minus point-in-time
   projection, per game, stat and map window, over every scoreable row in the
   committed data. Regenerate with:

     python scripts/dev/hit_probability.py

   MAD rather than a standard deviation because the tail of this distribution
   is exactly where an sd would be fitted to the outliers instead of to the
   body it has to describe.

   Nothing here is a probability. It is a unit, and a unit is all the board
   needs to stop comparing kills against headshots. What a probability would
   additionally need -- that the resulting ranking sorts by OUTCOME -- is
   measured in ParlaysTab and is not currently true. */
const RESIDUAL_SCALE = {
  // CS2 and LoL re-measured 2026-12-27 with that day's model changes. CS2's
  // one-map kills had drifted furthest (4.66 -> 5.19) as thinner teams joined.
  cs2: {
    kills:     { 1: 5.19, 2: 7.81 },
    deaths:    { 1: 3.50, 2: 5.53 },
    assists:   { 1: 2.56, 2: 3.68 },
    headshots: { 1: 3.27, 2: 4.94 },
  },
  lol: {
    kills:   { 1: 1.81, 2: 2.92, 3: 3.64 },
    deaths:  { 1: 1.95, 2: 2.79, 3: 3.39 },
    assists: { 1: 3.97, 2: 5.92, 3: 7.46 },
  },
  valorant: {
    kills:   { 2: 7.49 },
    deaths:  { 2: 5.17 },
    assists: { 2: 4.31 },
  },
  // Dota 2, on the completed 60-day OpenDota backfill (366 series). The
  // one-map scale is measured on MAP 1 OF EVERY SERIES (2,575 rows per
  // stat), not on Bo1s alone: the first fit used 32-39 Bo1 series and moved
  // by a kill between runs (kills 4.08 -> 3.40, deaths 2.71 -> 3.78), and a
  // map-1 line in a Bo3 settles on exactly this. 3.21 x 2^0.63 = 4.97
  // against a measured 4.94 for maps 1-2, in line with RESIDUAL_SCALE_EXPONENT.
  // Re-measured 2026-10-22 after the position prior and re-tuned weights.
  dota2: {
    kills:   { 1: 3.21, 2: 4.94 },
    deaths:  { 1: 3.20, 2: 4.65 },
    assists: { 1: 6.97, 2: 10.00 },
  },
};

/* How the scale grows with the window, for a window never observed.

   Not linear and not its square root. Over LoL kills the measured scale runs
   1.84 / 2.89 / 3.69 for one, two and three maps, where linear would predict
   1.84 / 3.68 / 5.52 and independent maps would give 1.84 / 2.60 / 3.19. Maps
   are positively correlated -- a team winning fast plays short ones -- so the
   truth sits between, at an exponent of 0.63 across the seven game/stat pairs
   where both ends are observed (0.52 to 0.75). Used only to reach a window
   with no measurement of its own: CS2 and Valorant have never had a maps-1-3
   line settled, and LoL's are measured directly. */
const RESIDUAL_SCALE_EXPONENT = 0.63;

function residualScale(game, statType, maps) {
  const byWindow = (RESIDUAL_SCALE[game] || {})[statType];
  if (!byWindow || typeof maps !== "number" || maps <= 0) return null;
  const exact = byWindow[maps];
  if (typeof exact === "number") return exact;
  // The nearest measured window, stretched. Nearest rather than always the
  // one-map anchor, because two maps is what almost everything is measured at.
  const windows = Object.keys(byWindow).map(Number).filter((w) => w > 0);
  if (!windows.length) return null;
  const near = windows.reduce((a, b) => (Math.abs(b - maps) < Math.abs(a - maps) ? b : a));
  return byWindow[near] * Math.pow(maps / near, RESIDUAL_SCALE_EXPONENT);
}

/* The edge in units of the model's own error.

   adjustedEdge first, because the evidence shrink and the unit conversion
   answer different questions and the board wants both: how much of this
   disagreement should we believe (evidence), and how big is it compared with
   how wrong we usually are (scale). Falls back to the raw edge where no scale
   has been measured, so an unmeasured game still ranks rather than vanishing. */
function standardisedEdge(row) {
  if (!row) return null;
  const edge = row.adjustedEdge !== null && row.adjustedEdge !== undefined
    ? row.adjustedEdge : row.edge;
  if (typeof edge !== "number") return null;
  const scale = residualScale(row.game || (row.prop && row.prop.game), row.statType, row.maps);
  return scale ? edge / scale : edge;
}

/* ---------- Combining legs into a parlay -----------------------------------

   Two legs on one match are not two independent bets. They share the map's
   rounds, its pace and how long it ran, and the graded record says so:

     two legs in the SAME match land the same way    55.2%  (12,578 pairs)
     two legs in DIFFERENT matches                   50.0%  (200,000 sampled)
     independence would predict                      50.0%

   and the per-match spread of outcomes runs 3.1x the variance independence
   implies. Multiplying leg probabilities together, which is what a parlay
   calculator normally does, therefore understates a same-match parlay's
   chance of winning AND its chance of losing outright -- it throws away the
   part where the whole map goes one way and takes every leg with it.

   For two-outcome legs at about even money, P(agree) = 1 - 2p(1-p)(1 - rho),
   so 55.2% is rho = 0.10. Measured, on the rows this app has graded.

   The combining rule is the standard one-factor model: each leg clears if a
   latent normal beats its own threshold, and within a match the latents share
   a common factor with loading sqrt(rho). Independent legs fall out of the
   same formula at rho = 0, where it reduces exactly to the product -- so
   there is one code path and not two. */
const SAME_MATCH_CORRELATION = 0.101;

/* And it is not ONE number, which is what a second look at the record said.
   Split the same-match pairs by whether the two legs are on the same side:

     both legs on the SAME team      57.1% agree  (7,436 pairs)  rho 0.143
     legs on OPPOSING teams          52.2% agree  (5,910 pairs)  rho 0.043
     same stat vs different stat     55.1% / 54.7%               rho 0.103 / 0.094

   So the team matters and the stat does not, and a single rho is wrong by more
   than a factor of three between the two shapes a fixture can produce. Five
   overs stacked on one roster are a much more concentrated bet than five
   spread across both sides of the same map.

   Which needs two levels rather than one: a fixture-level factor every leg on
   the map shares, and a team-level factor only its own side shares.

     X = sqrt(rf) * Zfixture + sqrt(rt - rf) * Zteam + sqrt(1 - rt) * e

   Two legs on one team correlate at rt, two on opposing teams at rf, two on
   different fixtures at zero, and X keeps unit variance. Verified by simulation
   against both measured figures before shipping (0.144 and 0.044 against
   targets of 0.143 and 0.043). rt > rf is required for the middle term to be
   real, and is asserted below rather than assumed. */
const SAME_TEAM_CORRELATION = 0.143;
const OPPOSING_TEAMS_CORRELATION = 0.043;

/* Clustered on the MATCH, because 13,346 pairs come from only 79 matches and
   the pairs are not independent observations. Bootstrapped over matches:

     rho 0.101, 95% CI 0.047 to 0.160

   That interval is what makes every same-fixture rung's sign undetermined
   rather than positive, and the view shows the range instead of the point. */
const SAME_MATCH_CORRELATION_LOW = 0.047;
const SAME_MATCH_CORRELATION_HIGH = 0.160;

// Simpson's rule over the shared factor. Fixed grid rather than an adaptive
// one so the Python port in scripts/dev/parlay_math.py produces the same
// number to the last place and tests/parlay_parity.test.mjs can say so.
const FACTOR_INTEGRATION_LIMIT = 8;     // standard deviations either side
const FACTOR_INTEGRATION_STEPS = 400;   // even, for Simpson

function standardNormalPdf(z) {
  return Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
}

function standardNormalCdf(z) {
  // Abramowitz & Stegun 7.1.26 via erf is not available in JS, so this is the
  // Zelen & Severo rational approximation, |error| < 7.5e-8 -- three orders
  // finer than any probability this displays.
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const poly = t * (0.319381530 + t * (-0.356563782 + t * (1.781477937
    + t * (-1.821255978 + t * 1.330274429))));
  const upper = standardNormalPdf(z) * poly;
  return z >= 0 ? 1 - upper : upper;
}

/* The inverse, by Acklam's rational approximation (|relative error| < 1.15e-9).
   Needed to turn a leg's probability into the threshold its latent has to
   clear, which is the only way the shared factor can be applied to it. */
const ACKLAM_A = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02,
                  1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
const ACKLAM_B = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02,
                  6.680131188771972e+01, -1.328068155288572e+01];
const ACKLAM_C = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00,
                  -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
const ACKLAM_D = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00,
                  3.754408661907416e+00];

function standardNormalQuantile(p) {
  if (!(p > 0 && p < 1)) return p <= 0 ? -Infinity : Infinity;
  const low = 0.02425;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((ACKLAM_C[0] * q + ACKLAM_C[1]) * q + ACKLAM_C[2]) * q + ACKLAM_C[3]) * q
      + ACKLAM_C[4]) * q + ACKLAM_C[5])
      / ((((ACKLAM_D[0] * q + ACKLAM_D[1]) * q + ACKLAM_D[2]) * q + ACKLAM_D[3]) * q + 1);
  }
  if (p > 1 - low) return -standardNormalQuantile(1 - p);
  const q = p - 0.5, r = q * q;
  return (((((ACKLAM_A[0] * r + ACKLAM_A[1]) * r + ACKLAM_A[2]) * r + ACKLAM_A[3]) * r
    + ACKLAM_A[4]) * r + ACKLAM_A[5]) * q
    / (((((ACKLAM_B[0] * r + ACKLAM_B[1]) * r + ACKLAM_B[2]) * r + ACKLAM_B[3]) * r
    + ACKLAM_B[4]) * r + 1);
}

/* P(every leg in one match lands), given each leg's own probability.

   At rho = 0 this is the product. Above it, the shared factor makes the group
   more likely to go all-one-way than independence would have it -- which is
   the behaviour the 55.2% figure describes. */
function groupHitProbability(probabilities, rho) {
  const ps = probabilities.filter((p) => typeof p === "number" && p > 0 && p < 1);
  if (ps.length !== probabilities.length) return null;
  if (!ps.length) return 1;
  if (!rho) return ps.reduce((a, b) => a * b, 1);
  if (ps.length === 1) return ps[0];

  const thresholds = ps.map((p) => standardNormalQuantile(1 - p));
  const root = Math.sqrt(rho), rest = Math.sqrt(1 - rho);
  const lo = -FACTOR_INTEGRATION_LIMIT, hi = FACTOR_INTEGRATION_LIMIT;
  const h = (hi - lo) / FACTOR_INTEGRATION_STEPS;
  const at = (z) => {
    let product = 1;
    for (const t of thresholds) product *= 1 - standardNormalCdf((t - root * z) / rest);
    return standardNormalPdf(z) * product;
  };
  let total = at(lo) + at(hi);
  for (let i = 1; i < FACTOR_INTEGRATION_STEPS; i++) {
    total += at(lo + i * h) * (i % 2 ? 4 : 2);
  }
  return Math.min(1, Math.max(0, (h / 3) * total));
}

/* Simpson over one factor, at whatever resolution the caller can afford. The
   nested case below runs this inside itself, so its grid is coarser -- 200 on
   each level is still finer than any probability displayed, and the Python port
   uses the same numbers so the two agree to the last place. */
function integrateOverFactor(f, steps) {
  const lo = -FACTOR_INTEGRATION_LIMIT, hi = FACTOR_INTEGRATION_LIMIT;
  const h = (hi - lo) / steps;
  let total = f(lo) + f(hi);
  for (let i = 1; i < steps; i++) total += f(lo + i * h) * (i % 2 ? 4 : 2);
  return (h / 3) * total;
}
const NESTED_INTEGRATION_STEPS = 200;

/* P(every leg on ONE FIXTURE lands), with the legs split by side.

   `sides` is [[p, p, ...], [p, ...]] -- one array per team, so a fixture whose
   legs are all on one roster arrives as a single array and one whose legs
   straddle it arrives as two. The fixture factor is shared by both; the team
   factor only within each. */
function fixtureHitProbability(sides, rhoTeam, rhoFixture) {
  const flat = sides.flat();
  if (flat.some((p) => !(typeof p === "number" && p > 0 && p < 1))) return null;
  if (!flat.length) return 1;
  if (flat.length === 1) return flat[0];
  // Both levels off: independence, and the product exactly.
  if (!rhoTeam && !rhoFixture) return flat.reduce((a, b) => a * b, 1);
  // A fixture level no smaller than the team level would need an imaginary
  // team loading. Fall back to the flat one-factor model at the larger of the
  // two rather than produce a NaN, and say so by using it for everything.
  if (!(rhoTeam > rhoFixture)) {
    return groupHitProbability(flat, Math.max(rhoTeam, rhoFixture));
  }
  const aFixture = Math.sqrt(rhoFixture);
  const bTeam = Math.sqrt(rhoTeam - rhoFixture);
  const rest = Math.sqrt(1 - rhoTeam);
  const thresholdsBySide = sides.map((ps) => ps.map((p) => standardNormalQuantile(1 - p)));

  const outer = (zFixture) => {
    let product = 1;
    for (const thresholds of thresholdsBySide) {
      // Within a side, the team factor is the only thing left shared.
      product *= integrateOverFactor((zTeam) => {
        let inner = 1;
        for (const t of thresholds) {
          inner *= 1 - standardNormalCdf(
            (t - aFixture * zFixture - bTeam * zTeam) / rest);
        }
        return standardNormalPdf(zTeam) * inner;
      }, NESTED_INTEGRATION_STEPS);
    }
    return standardNormalPdf(zFixture) * product;
  };
  const got = integrateOverFactor(outer, NESTED_INTEGRATION_STEPS);
  return Math.min(1, Math.max(0, got));
}

/* P(the whole parlay lands). Legs group by fixture, and within a fixture by
   side; fixtures are independent, which the 50.0% cross-match agreement is the
   measurement of.

   A leg may carry `teamKey`. Without one it is treated as its own side, which
   is the conservative reading for a same-fixture group -- it correlates at the
   fixture level only, never at the higher team level, so nothing is assumed
   into existence. */
function jointHitProbability(legs, rhoTeam = SAME_TEAM_CORRELATION,
                             rhoFixture = OPPOSING_TEAMS_CORRELATION) {
  if (!legs || !legs.length) return null;
  const byFixture = new Map();
  for (const leg of legs) {
    // Anything without a fixture key is its own fixture: it cannot be assumed
    // to share a map with another.
    const key = leg.matchKey || `__fixture${byFixture.size}`;
    if (!byFixture.has(key)) byFixture.set(key, new Map());
    const sides = byFixture.get(key);
    const side = leg.teamKey || `__side${sides.size}`;
    if (!sides.has(side)) sides.set(side, []);
    sides.get(side).push(leg.p);
  }
  let joint = 1;
  for (const sides of byFixture.values()) {
    const group = fixtureHitProbability([...sides.values()], rhoTeam, rhoFixture);
    if (group === null) return null;
    joint *= group;
  }
  return joint;
}

/* ---------- What the board pays ------------------------------------------

   props.json carries no price. The provider posts a line and an odds_type and
   nothing about the payout, and the provider refuses server-side requests from
   every network -- so these CANNOT be verified from anything this app fetches.
   They are the published PrizePicks Power Play defaults, they move, and they
   differ by entry type and jurisdiction.

   So they are a DEFAULT TO REPLACE, not a fact, and the Parlays tab lets you
   type your own board's numbers over them (kept in this browser, like the
   weights). Everything recomputes: the break-even is arithmetic on whatever is
   in force -- a payout of M over n legs needs each leg to land (1/M)^(1/n) --
   and that figure does not depend on this table being current.

   AND A FLAT TABLE KEYED ON LEG COUNT ONLY PRICES STANDARD LEGS. The live
   board carries 291 standard, 23 demon and 18 goblin lines, and the graded
   history 1,174 / 152 / 22. A demon raises an entry's payout per pick and a
   goblin lowers it, so a rung containing either pays something this table does
   not describe.

   Those legs are still PICKABLE and ranked exactly like any other -- the
   ranking is standardised edge and it has no opinion about odds type. What
   changes is only the price: a rung's multiplier is the base for its leg count
   times the product of its legs' own factors, and a factor nobody has entered
   is UNKNOWN rather than 1.0. An unpriced rung shows its legs and withholds its
   break-even, which is the same discipline as everything else here: the thing
   that cannot be verified is the thing that is not shown. */
/* 3-pick is 6, not 5. PrizePicks has run both, the published default this
   table was first built from said 5, and a real 3-pick entry on 2026-09-28
   paid 6x. A slip beats a published default, so the slip wins. Nothing else
   here is confirmed against an entry, which is what PAYOUT_TABLE_SOURCE is
   for. scripts/propedge/payouts.py holds the same defaults for the tracker;
   the two must not drift. */
const PAYOUT_MULTIPLIERS = { 2: 3, 3: 6, 4: 10, 5: 20, 6: 37.5 };
const PAYOUT_TABLE_SOURCE = "PrizePicks Power Play — 3-pick read off a real entry, "
  + "the rest are published defaults; replace with yours";

const STANDARD_ODDS_TYPE = "standard";

/* Per-leg factors on the entry's payout. standard is 1 by definition; the other
   two are null because I have no way to check them and a guess here would be
   the one number in this file that is invented. Enter yours in the Parlays tab.

   The structure assumed is multiplicative on the entry, one factor per pick,
   which is how the provider's demons and goblins are usually described. If
   yours combines differently the rung's payout will be wrong -- which is why
   the rung says which of its legs are non-standard rather than hiding it. */
const ODDS_TYPE_FACTORS = { [STANDARD_ODDS_TYPE]: 1, demon: null, goblin: null };
const NON_STANDARD_ODDS_TYPES = Object.keys(ODDS_TYPE_FACTORS)
  .filter((type) => type !== STANDARD_ODDS_TYPE);

function oddsTypeOf(row) {
  const type = row && row.prop && row.prop.odds_type;
  // A line with no odds type stated is treated as standard, which is what
  // propsFor's own market-line preference already assumes about it.
  return type === undefined || type === null || type === "" ? STANDARD_ODDS_TYPE : String(type);
}

function legIsStandardPriced(row) {
  return oddsTypeOf(row) === STANDARD_ODDS_TYPE;
}

function oddsFactorsFrom(overrides) {
  const out = { ...ODDS_TYPE_FACTORS };
  for (const type of NON_STANDARD_ODDS_TYPES) {
    const given = overrides && Number(overrides[type]);
    if (isFinite(given) && given > 0) out[type] = given;
  }
  return out;
}

/* What a rung pays: the base for its leg count, times one factor per leg.

   null when any leg's factor is unknown -- not 1.0, which would quietly price
   a demon as though it were standard. Also null for an odds type nobody has
   heard of, which is the right answer for a type the provider added since. */
function rungMultiplier(legs, baseTable = PAYOUT_MULTIPLIERS, factors = ODDS_TYPE_FACTORS) {
  const base = baseTable[legs.length];
  if (!base) return null;
  let multiplier = base;
  for (const leg of legs) {
    const factor = factors[oddsTypeOf(leg)];
    if (typeof factor !== "number" || !(factor > 0)) return null;
    multiplier *= factor;
  }
  return multiplier;
}

/* Which odds types a rung leans on, so it can say so. */
function rungOddsTypes(legs) {
  const counts = {};
  for (const leg of legs) {
    const type = oddsTypeOf(leg);
    counts[type] = (counts[type] || 0) + 1;
  }
  return counts;
}

/* A payout table from user input, falling back per size rather than wholesale:
   someone who knows their 2-pick and 3-pick and not the rest should not lose
   the rest. */
function payoutTableFrom(overrides) {
  const out = { ...PAYOUT_MULTIPLIERS };
  for (const size of Object.keys(out)) {
    const given = overrides && Number(overrides[size]);
    if (isFinite(given) && given > 1) out[size] = given;
  }
  return out;
}

function payoutTableIsDefault(overrides) {
  const table = payoutTableFrom(overrides);
  return Object.keys(PAYOUT_MULTIPLIERS).every(
    (size) => table[size] === PAYOUT_MULTIPLIERS[size]);
}

function breakEvenPerLeg(multiplier, legs) {
  if (!multiplier || multiplier <= 1 || !legs || legs < 1) return null;
  return Math.pow(1 / multiplier, 1 / legs);
}

/* Expected value per unit staked: pays M when every leg lands, nothing
   otherwise. Positive means the bet is worth making, and at the hit rates
   this app has actually measured nothing here is. */
function parlayExpectedValue(joint, multiplier) {
  if (typeof joint !== "number" || !multiplier) return null;
  return joint * multiplier - 1;
}

/* ---------- Is any of this worth showing yet? ------------------------------

   The parlay view is built and its probabilities are WITHHELD, on purpose, and
   this is the function that decides when they stop being.

   A parlay's chance of landing is the product (adjusted for correlation) of
   its legs' chances, so it inherits everything wrong with a leg's chance. And
   measured on 1,194 graded props the model's confidence does not sort by
   outcome at all: deciles of its own confidence realise 44.5% to 58.0% with
   every interval straddling 50%, the top fifth beats the bottom fifth by 0.6
   points (z = +0.14), and the Brier score is 0.2589 against the 0.25 you get
   by saying "50%" to everything. The 70-80% band realised 39.5%.

   Labelling a parlay "safe" off that would be worse than not building one. The
   tier with the best label measured the worst.

   So the test is the one rankingIsInformative already applies to the record:
   the top band's clustered interval has to clear the bottom band's point
   estimate, on at least 30 rows a side, clustered on the MATCH because ten
   props off one map are not ten observations. Applied here to the quantity the
   ladder actually ranks by -- the standardised edge -- rather than to raw
   kills.

   It clears itself. No code change, no flag to remember: the day the record
   separates, the numbers appear. */
const PARLAY_TIER_THRESHOLD = 0.5;   // standardised edge; about half the model's own error
const PARLAY_MIN_ROWS_PER_BAND = 30;

function parlayEvidence(recordRows) {
  const decided = (recordRows || []).filter(
    (r) => r.result !== "push" && typeof r.edge === "number" && typeof r.won === "boolean");
  const withScale = decided.map((r) => ({ ...r, z: Math.abs(standardisedEdge(r)) }))
                           .filter((r) => typeof r.z === "number" && isFinite(r.z));
  const big = withScale.filter((r) => r.z >= PARLAY_TIER_THRESHOLD);
  const small = withScale.filter((r) => r.z < PARLAY_TIER_THRESHOLD);
  const rate = (set) => clusteredMean(
    groupByMatch(set).map((m) => m.filter((r) => r.won).length / m.length));
  const overall = rate(withScale);

  if (big.length < PARLAY_MIN_ROWS_PER_BAND || small.length < PARLAY_MIN_ROWS_PER_BAND) {
    return {
      validated: false, overall, big: null, small: null,
      reason: `only ${big.length} graded prop(s) above the confidence threshold and `
        + `${small.length} below it; ${PARLAY_MIN_ROWS_PER_BAND} a side is the floor`,
    };
  }
  const bigRate = rate(big), smallRate = rate(small);
  if (!bigRate || !smallRate) {
    return { validated: false, overall, big: bigRate, small: smallRate,
             reason: "not enough distinct matches to cluster on" };
  }
  const validated = bigRate.lo > smallRate.mean;
  return {
    validated, overall, big: bigRate, small: smallRate,
    reason: validated
      ? `the more confident half realises ${(bigRate.mean * 100).toFixed(1)}% `
        + `(interval from ${(bigRate.lo * 100).toFixed(1)}%), clear of the less confident `
        + `half's ${(smallRate.mean * 100).toFixed(1)}%`
      : `the more confident half realises ${(bigRate.mean * 100).toFixed(1)}% `
        + `(${(bigRate.lo * 100).toFixed(1)}-${(bigRate.hi * 100).toFixed(1)}%) against the less `
        + `confident half's ${(smallRate.mean * 100).toFixed(1)}% — ordered, but not separated`,
  };
}

/* ---------- The ladder ----------------------------------------------------

   Safe to dangerous is entry SIZE: more legs pays more and lands less, and
   that is the axis a board actually offers. Each rung takes the
   highest-confidence legs available, and:

   - never two legs on one player. Two lines on the same player in the same
     match are near the same bet, and a provider will not pair them anyway.
   - prefers legs from DIFFERENT matches, because same-match legs are
     correlated (rho 0.10 measured) and a rung built inside one map is a bet on
     that map rather than on five reads. Where the board cannot supply enough
     matches the rung says so instead of quietly stacking one fixture.
   - refuses a rung it cannot fill, rather than padding it with the next
     unranked thing on the list. */
function buildParlays(rows, { sizes = [2, 3, 4, 5, 6], multipliers = PAYOUT_MULTIPLIERS,
                              oddsFactors = ODDS_TYPE_FACTORS,
                              shapes = ["spread", "fixture", "team"] } = {}) {
  /* Every odds type competes. The ranking is standardised edge and it has no
     opinion about demons or goblins -- what a leg's odds type changes is the
     PRICE, handled by rungMultiplier below, and withheld rather than guessed
     when its factor is unknown.

     Worth knowing while reading the order: a goblin's line is LOWERED, which
     inflates its edge while it pays less, and a demon's is raised, which
     deflates its edge while it pays more. So edge order is not value order for
     a non-standard leg, and the view says so. */
  const usable = (rows || []).filter(
    (r) => typeof r.edge === "number" && r.prop && typeof standardisedEdge(r) === "number");
  const availableOddsTypes = {};
  for (const row of usable) {
    const type = oddsTypeOf(row);
    availableOddsTypes[type] = (availableOddsTypes[type] || 0) + 1;
  }
  const ranked = [...usable].sort(
    (a, b) => Math.abs(standardisedEdge(b)) - Math.abs(standardisedEdge(a)));

  /* Three shapes, because concentration is the axis the correlation acts on
     and it changes the answer more than the leg count does.

       spread   one leg per fixture. The legs are independent, so the parlay is
                a bet on five reads.
       fixture  every leg on one map, both sides of it. Correlated at 0.043.
       team     every leg on one ROSTER. Correlated at 0.143, which is where
                the whole of the concentration value sits if any of it is real.

     The last two are what you asked for after I flagged them. They are built,
     labelled as concentrated, and priced across the correlation interval
     rather than at its point estimate -- because at the low end of that
     interval every one of them is negative, and at the high end the 4, 5 and
     6-leg are positive. The sign is not determined by the record. */
  const out = [];
  const byFixture = new Map();
  const byTeam = new Map();
  for (const row of ranked) {
    const fixture = parlayMatchKey(row);
    const team = parlayTeamKey(row);
    if (!byFixture.has(fixture)) byFixture.set(fixture, []);
    byFixture.get(fixture).push(row);
    if (!byTeam.has(team)) byTeam.set(team, []);
    byTeam.get(team).push(row);
  }
  // The deepest pool of each kind, so a shape that can be filled is offered.
  const deepest = (pools) => [...pools.values()].reduce(
    (best, pool) => (!best || pool.length > best.length ? pool : best), null) || [];
  const deepestFixture = deepest(byFixture);
  const deepestTeam = deepest(byTeam);

  const pick = (pool, size) => {
    const legs = [], takenPlayers = new Set();
    for (const row of pool) {
      if (legs.length >= size) break;
      if (takenPlayers.has(row.name)) continue;
      legs.push(row);
      takenPlayers.add(row.name);
    }
    return legs.length === size ? legs : null;
  };

  for (const size of sizes) {
    const candidates = [];
    if (shapes.includes("spread")) {
      // One leg per fixture, then fill from fixtures already used rather than
      // leaving the rung unbuilt.
      const legs = [], takenPlayers = new Set(), takenMatches = new Set();
      for (const row of ranked) {
        if (legs.length >= size) break;
        const matchKey = parlayMatchKey(row);
        if (takenPlayers.has(row.name) || takenMatches.has(matchKey)) continue;
        legs.push(row); takenPlayers.add(row.name); takenMatches.add(matchKey);
      }
      for (const row of ranked) {
        if (legs.length >= size) break;
        if (takenPlayers.has(row.name)) continue;
        legs.push(row); takenPlayers.add(row.name);
      }
      if (legs.length === size) candidates.push(["spread", legs]);
    }
    if (shapes.includes("fixture")) {
      const legs = pick(deepestFixture, size);
      if (legs) candidates.push(["fixture", legs]);
    }
    if (shapes.includes("team")) {
      const legs = pick(deepestTeam, size);
      if (legs) candidates.push(["team", legs]);
    }

    for (const [shape, legs] of candidates) {
      const fixtures = new Set(legs.map(parlayMatchKey));
      const teams = new Set(legs.map(parlayTeamKey));
      const oddsTypes = rungOddsTypes(legs);
      const priced = rungMultiplier(legs, multipliers, oddsFactors);
      const unpricedTypes = Object.keys(oddsTypes).filter(
        (type) => typeof oddsFactors[type] !== "number" || !(oddsFactors[type] > 0));
      // A "fixture" rung that happens to have landed on one roster is a team
      // rung, and would otherwise be offered twice under two labels.
      if (shape === "fixture" && teams.size === 1) continue;
      out.push({
        size, legs, multiplier: priced, shape, oddsTypes, unpricedTypes,
        breakEven: breakEvenPerLeg(priced, size),
        matches: fixtures.size,
        sides: teams.size,
        sharesAMatch: fixtures.size < size,
        concentrated: shape !== "spread",
        weakestLeg: Math.min(...legs.map((r) => Math.abs(standardisedEdge(r)))),
      });
    }
  }
  // Attached to the list rather than each rung: a fact about the board, not
  // about any one entry.
  out.availableOddsTypes = availableOddsTypes;
  return out;
}

/* One key per fixture, so two legs on the same match group together whichever
   side they are on. Same construction as groupByMatch uses on the record. */
function parlayMatchKey(row) {
  const pair = [row.team, row.opponent].map((t) => String(t || "")).sort().join(" vs ");
  return `${row.game || ""}|${String(row.when || "").slice(0, 16)}|${pair}`;
}

/* Which side of the fixture a leg sits on. Legs on one roster correlate at
   0.143 and legs across the fixture at 0.043, so this is not a label -- it is
   the difference between a five-leg that measures +23% and one that measures
   -20% at the same per-leg rate. */
function parlayTeamKey(row) {
  return `${parlayMatchKey(row)}|${String(row.team || "")}`;
}

function parlayLegInputs(rung, probabilityOf) {
  return rung.legs.map((row) => ({
    p: probabilityOf(row), matchKey: parlayMatchKey(row), teamKey: parlayTeamKey(row),
  }));
}

/* The parlay's chance of landing, given a per-leg probability for each leg.
   Separate from buildParlays because the ladder is shown either way and this
   is the part that waits for evidence. */
function parlayProbability(rung, probabilityOf, rhoTeam = SAME_TEAM_CORRELATION,
                          rhoFixture = OPPOSING_TEAMS_CORRELATION) {
  if (!rung || !rung.legs) return null;
  const legs = parlayLegInputs(rung, probabilityOf);
  if (legs.some((l) => typeof l.p !== "number")) return null;
  return jointHitProbability(legs, rhoTeam, rhoFixture);
}

/* The same rung priced across the correlation interval rather than at its
   point estimate, because for a same-fixture rung that interval decides the
   SIGN. Scaling both levels by the same factor keeps their measured ratio,
   which is the part the record is most confident about. */
function parlayProbabilityRange(rung, probabilityOf) {
  const scale = (target) => {
    const factor = target / SAME_MATCH_CORRELATION;
    return parlayProbability(rung, probabilityOf,
                             Math.min(0.95, SAME_TEAM_CORRELATION * factor),
                             Math.min(0.94, OPPOSING_TEAMS_CORRELATION * factor));
  };
  return {
    mid: parlayProbability(rung, probabilityOf),
    lo: scale(SAME_MATCH_CORRELATION_LOW),
    hi: scale(SAME_MATCH_CORRELATION_HIGH),
  };
}

/* ---------- Fixtures the posted board implies ------------------------------

   The read-time half of scripts/board_fixtures.py, and the reason there are
   two halves at all: the pipeline runs twice a day, the board is refreshed
   every half hour, and a line posted at noon for a 16:00 game would have
   waited for the 21:00 scrape to become visible — which is to say it would
   have been invisible for the only hours it mattered.

   So the same rule runs here, over whatever board the page just fetched.
   The two are held identical by tests/board_parity.test.mjs, which runs both
   against the committed data files and a set of synthetic shapes and fails on
   any disagreement. Change one and the other has to follow; the docstring in
   board_fixtures.py is the reasoning, not repeated here.

   Both are idempotent, which is what makes running both safe: an inferred
   `X vs TBD` already in the data marks X as having a fixture, so the second
   pass finds nothing to add.                                            */

// Mirrors UPCOMING_MAX_AGE_HOURS in scrape_cs2.py: a match already under way
// is still worth showing, so a kickoff is "past" only well after it passed.
const BOARD_MAX_AGE_HOURS = 12;
// Mirrors MAX_BOARD_AGE_DAYS in board_fixtures.py. Far longer than
// PROPS_MAX_AGE_MINUTES, which governs whether a LINE is worth comparing
// against; a kickoff stays evidence about the fixture list long after the
// number beside it has gone stale.
const MAX_BOARD_AGE_DAYS = 3;
const PLACEHOLDER_TEAMS = new Set(["", "tbd", "?"]);

function isPlaceholderTeam(name) {
  return PLACEHOLDER_TEAMS.has(String(name === null || name === undefined ? "" : name).trim().toLowerCase());
}

/* new Date(), narrowed to what Python's fromisoformat would also accept.

   Not a nicety: `new Date("Sep 21")` is a VALID date in 2001, so the bare
   permissive parse turns a display string into a timestamp eight hundred
   years out instead of announcing itself — the same trap formatUpcoming's
   _sortKey exists to avoid. A naive stamp is read as UTC here because that
   is what the Python side does with it; left to the platform it would be
   read as the viewer's local time and the two would disagree by the
   viewer's offset. */
const ISO_STAMP = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;

function parseStamp(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const text = raw.trim();
  if (!ISO_STAMP.test(text)) return null;
  const normalized = text.replace(" ", "T");
  const zoned = /(Z|[+-]\d{2}:?\d{2})$/.test(normalized) || !normalized.includes("T")
    ? normalized : normalized + "Z";
  const at = new Date(zoned);
  return isNaN(at.getTime()) ? null : at;
}

/* Lowercased player handle -> the roster teams carrying it. A Set, not a
   name: 232 of CS2's 1396 rostered handles are on more than one team. */
function boardTeamIndex(regionData) {
  const index = new Map();
  const teams = (regionData && regionData.teams) || {};
  for (const teamName of Object.keys(teams)) {
    for (const player of (teams[teamName] && teams[teamName].players) || []) {
      const name = player && player.name;
      if (typeof name !== "string" || !name.trim()) continue;
      const key = name.trim().toLowerCase();
      if (!index.has(key)) index.set(key, new Set());
      index.get(key).add(teamName);
    }
  }
  return index;
}

/* The roster team a board row belongs to, or null. Keyed on the PLAYER —
   see resolve_team in board_fixtures.py for why, and why the row's own team
   name is only the tiebreak, matched on equality rather than containment. */
function resolveBoardTeam(row, index) {
  const handle = String((row && row.player) || "").trim().toLowerCase();
  if (!handle) return null;
  const candidates = index.get(handle);
  if (!candidates || candidates.size === 0) return null;
  if (candidates.size === 1) return [...candidates][0];
  const stated = String((row && row.team) || "").trim().toLowerCase();
  const exact = [...candidates].filter((team) => team.toLowerCase() === stated);
  return exact.length === 1 ? exact[0] : null;
}

/* The kickoffs this board implies, per region. Walks the board once and
   assigns each row to the regions it could belong to. */
function boardSlots(regionsData, propsData, game, now) {
  const regions = regionsData || {};
  const regionKeys = Object.keys(regions);
  const byRegion = new Map(regionKeys.map((key) => [key, new Map()]));
  const forGame = (propsData && propsData.props && propsData.props[game]) || null;
  if (!forGame) return byRegion;

  const captured = parseStamp(propsData && propsData.fetched_at);
  if (captured && (now - captured) / 86400000 > MAX_BOARD_AGE_DAYS) return byRegion;

  const indexes = new Map(regionKeys.map((key) => [key, boardTeamIndex(regions[key])]));
  const known = new Set(regionKeys.map((key) => String(key).trim().toLowerCase()));
  const horizon = now.getTime() - BOARD_MAX_AGE_HOURS * 3600000;

  for (const rows of Object.values(forGame)) {
    for (const row of rows || []) {
      // A row's stated league scopes it only where this game HAS a region by
      // that name. Valorant labels its lines with the players' home region
      // while the fixture is filed under 'VCT Champions'.
      const stated = String((row && row.region) || "").trim().toLowerCase();
      const when = parseStamp(row && row.start_time);
      if (when === null || when.getTime() < horizon) continue;
      for (const key of regionKeys) {
        if (known.has(stated) && String(key).trim().toLowerCase() !== stated) continue;
        const team = resolveBoardTeam(row, indexes.get(key));
        if (team === null) continue;
        const slots = byRegion.get(key);
        const stamp = when.getTime();
        if (!slots.has(stamp)) slots.set(stamp, new Set());
        slots.get(stamp).add(team);
      }
    }
  }
  return byRegion;
}

/* Is this fixture the game the board put at `slotWhen`?

   Mirrors propsFor's asymmetry above, for the same reason: bo3.gg and the
   LoL Esports API state a kickoff, vlr.gg states a bare date, and a bare
   date read as midnight is nine hours from its own board — which called
   every real Valorant fixture missing. */
function fixtureMatchesSlot(fixtureDate, slotWhen, windowMs) {
  const when = parseStamp(fixtureDate);
  if (when === null) return false;
  if (String(fixtureDate).includes(":")) {
    return Math.abs(when.getTime() - slotWhen) <= windowMs;
  }
  return when.toISOString().slice(0, 10) === new Date(slotWhen).toISOString().slice(0, 10);
}

/* regionsData with the board's fixtures folded in.

   Returns the input UNCHANGED, by reference, when there is nothing to add:
   historyPool caches on that identity and a fresh object every render would
   rescan every region's whole season. */
function withBoardFixtures(regionsData, propsData, game, now) {
  const at = now || new Date();
  const slotsByRegion = boardSlots(regionsData, propsData, game, at);
  const windowMs = PROP_MATCH_WINDOW_HOURS * 3600000;

  // Flat (region, slot) list in one deterministic order, so the result does
  // not depend on which region happened to be iterated first.
  const ordered = [];
  for (const [regionKey, slots] of slotsByRegion) {
    for (const [stamp, teams] of slots) ordered.push({ regionKey, stamp, teams });
  }
  if (!ordered.length) return regionsData;
  ordered.sort((a, b) => (a.stamp - b.stamp) || (a.regionKey < b.regionKey ? -1
    : a.regionKey > b.regionKey ? 1 : 0));

  // Coverage is judged across every region, because "does this team already
  // have a fixture then" is a question about the game, not about the bucket
  // the fixture is filed under.
  const lists = new Map();
  const existing = [];
  for (const regionKey of Object.keys(regionsData || {})) {
    const list = ((regionsData[regionKey] || {}).upcoming_matches) || [];
    const copy = list.map((m) => ({ ...m }));
    lists.set(regionKey, copy);
    for (const fixture of copy) existing.push(fixture);
  }

  const sides = (f) => [f.teamA, f.teamB];
  let touched = false;
  for (const { regionKey, stamp, teams } of ordered) {
    const near = existing.filter((f) => fixtureMatchesSlot(f.date, stamp, windowMs));
    const committed = new Set();
    for (const f of near) {
      for (const name of sides(f)) if (!isPlaceholderTeam(name)) committed.add(name);
    }
    // A fixture near this slot with one side named and the other a
    // placeholder. The named side must be one the board also puts here, or
    // this is a different game that merely kicks off nearby.
    const holes = near.filter((f) =>
      sides(f).filter(isPlaceholderTeam).length === 1
      && sides(f).some((n) => !isPlaceholderTeam(n) && teams.has(n)));
    const leftover = [...teams].filter((t) => !committed.has(t)).sort();
    if (!leftover.length) continue;

    if (holes.length) {
      // The leftovers belong to these holes. Fill one only where the board
      // leaves no choice; otherwise leave the holes alone AND add nothing,
      // because a new fixture here would publish the same game twice.
      if (holes.length === 1 && leftover.length === 1) {
        const hole = holes[0];
        hole[isPlaceholderTeam(hole.teamA) ? "teamA" : "teamB"] = leftover[0];
        hole.inferred = "board:opponent";
        touched = true;
      }
      continue;
    }

    // No fixture at all for these teams. One entry each, opponent left
    // undecided: who they play is exactly what the board cannot say.
    const target = lists.get(regionKey);
    if (!target) continue;
    for (const team of leftover) {
      // Trimmed to whole seconds with a Z: the exact text stamp_text() in
      // board_fixtures.py produces, so the two sides are comparable as
      // strings rather than only as instants.
      const fixture = { date: new Date(stamp).toISOString().replace(/\.\d{3}Z$/, "Z"), teamA: team,
                        teamB: "TBD", block: "", inferred: "board:team" };
      target.push(fixture);
      existing.push(fixture);
      touched = true;
    }
  }
  if (!touched) return regionsData;

  const out = {};
  for (const regionKey of Object.keys(regionsData)) {
    out[regionKey] = { ...regionsData[regionKey], upcoming_matches: lists.get(regionKey) };
  }
  return out;
}

/* Every posted line for this game, with the projection that belongs beside
   it, across every region at once.

   The match cards are the wrong shape for the question this app exists to
   answer. A real board had 48 CS2 fixtures of which 12 rendered and 5 held
   a line, so finding the bets meant opening cards one at a time and mostly
   finding nothing. The lines are the scarce thing, not the fixtures, so
   this lists those instead and lets the fixtures follow from them.

   Ranked by the SIZE of the edge, not its sign: a line four kills below the
   projection and one four above are equally interesting, they just point in
   opposite directions, and burying the unders at the bottom of a list would
   hide half the board. */
/* The matches a region's players actually have on record, which is not
   always the same list as the matches that region has played.

   An event like VCT Champions arrives before it starts: fixtures and
   rosters, zero completed matches. The rosters are already borrowed from
   the teams' home regions (scrape_valorant.py's
   lend_rosters_to_eventless_regions, which sets rosters_from_home_regions),
   so the players are real and their history is real — it is just filed
   one region over. Without it every Champions player rendered with no
   form chart, no consistency score, and a projection that fell back to a
   flat season average because recencyWeightedRate found nothing to weight.

   Borrowing is deliberately narrow, because the failure mode on the other
   side is silently double-counting a league:

     - only when the region declares rosters_from_home_regions, and
     - only when it has no completed matches of its own. The moment the
       event plays its first match this returns the region's own list and
       the borrowed history drops out, rather than the two being mixed.

   Matches are keyed on date + teams so a meeting between two teams that
   share a home region cannot arrive twice.

   This is history, not results. Standings and the Past Results tab keep
   reading the region's own past_matches, because "what has happened at
   Champions" is genuinely nothing yet and showing four other leagues
   under that heading would be a lie rather than a gap. */
function historyPoolFor(regionsData, regionKey) {
  const rd = regionsData && regionsData[regionKey];
  if (!rd) return [];
  /* `own` is everything this region's players have on record: the
     current event's matches plus the ones carried over from before it.
     The two are stored apart because past_matches answers "what has
     happened at THIS event" for standings and the Past Results tab,
     where a previous split's games would be wrong. For a projection the
     distinction does not exist -- a map a player played is a map they
     played, and the scraper used to throw the older ones away, capping
     every Valorant player at a median of 8 maps and resetting them to
     zero the day an event rolled over. */
  const carried = rd.history_matches || [];
  const own = carried.length ? (rd.past_matches || []).concat(carried)
                             : (rd.past_matches || []);

  /* Which teams here are borrowed, rather than whether the region is.
     Both this and the scraper's lending used to be all-or-nothing on the
     region, and both collapsed together the moment the event played its
     first map: Champions had one match, so two teams counted as "the
     event has started" and the other fourteen — every one of them with a
     real season one region over — lost their history in the same tick
     they lost their roster. An event fills up one match at a time. */
  const borrowedTeams = new Set();
  for (const [name, t] of Object.entries(rd.teams || {})) {
    if (t && t.from_home_region) borrowedTeams.add(name);
  }
  /* Files written before the scraper marked provenance per team carry
     only the region-wide flag, which meant every roster or none. */
  if (borrowedTeams.size === 0) {
    if ((rd.past_matches || []).length > 0 || !rd.rosters_from_home_regions) return own;
    for (const name of Object.keys(rd.teams || {})) borrowedTeams.add(name);
  }
  if (borrowedTeams.size === 0) return own;

  /* The region's OWN matches stay in. A borrowed team cannot appear in
     them — it would have a roster of its own if it had played here — so
     mixing them is not the double-count the old all-or-nothing rule was
     guarding against; it is a board where the teams that have played at
     the event use that, and the teams that have not use their season. */
  const seen = new Set();
  const pool = [];
  const add = (m) => {
    const id = `${m.date || ""}|${m.teamA}|${m.teamB}`;
    if (seen.has(id)) return;
    seen.add(id);
    pool.push(m);
  };
  for (const m of own) add(m);
  for (const [key, other] of Object.entries(regionsData)) {
    if (key === regionKey) continue;
    for (const m of (other && other.past_matches) || []) {
      if (!borrowedTeams.has(m.teamA) && !borrowedTeams.has(m.teamB)) continue;
      add(m);
    }
  }
  return pool;
}

/* Recomputing the pool per player per render would rescan every region's
   whole season each time. Keyed on the regionsData object, which is
   replaced wholesale when a fetch lands, so a stale entry cannot outlive
   the data it was built from. */
const historyPoolCache = new WeakMap();
function historyPool(regionsData, regionKey) {
  if (!regionsData || typeof regionsData !== "object") return [];
  let byRegion = historyPoolCache.get(regionsData);
  if (!byRegion) { byRegion = new Map(); historyPoolCache.set(regionsData, byRegion); }
  if (!byRegion.has(regionKey)) byRegion.set(regionKey, historyPoolFor(regionsData, regionKey));
  return byRegion.get(regionKey);
}

function collectEdges(regionsData, regionList, propsData, weights, statType, game) {
  const rows = [];
  for (const regionKey of regionList || []) {
    const rd = regionsData && regionsData[regionKey];
    if (!rd || !rd.teams) continue;
    // The pool, not rd.past_matches: a borrowed-roster region would
    // otherwise project every player off a flat season average here while
    // the match card beside it used their real history, and two different
    // numbers for one player is worse than either number alone.
    const pastMatches = historyPool(regionsData, regionKey);
    // Computed once per region, not per row: it is the same figure for
    // every player in it, and leaguePacePerMap walks the whole history.
    const leagueRate = leaguePlayerRate(pastMatches, rd.teams, STAT_TYPES[statType].key, null);
    for (const match of rd.upcoming_matches || []) {
      // Only the player's OWN team has to be rostered. The opponent is
      // needed for one term, which now falls back to neutral, and a line
      // is worth showing with that caveat rather than being dropped: a
      // real CS2 board stranded five of them this way, because its roster
      // tracks fifty teams against a hundred in the fixture list.
      if (!rd.teams[match.teamA] && !rd.teams[match.teamB]) continue;
      // _sortKey first, for the same reason the match card needs it: `date`
      // may already have been replaced by a display string.
      const when = match._sortKey || match.date;
      for (const team of [match.teamA, match.teamB]) {
        if (!rd.teams[team]) continue;
        const opponent = team === match.teamA ? match.teamB : match.teamA;
        // Per team, not per region: at an event that has started, some
        // rosters here are its own and some are their home region's.
        const borrowed = historyIsBorrowed(rd, team);
        const oppKnown = !!rd.teams[opponent];
        for (const player of likelyStarters(rd.teams[team].players || [])) {
          // One row per POSTED WINDOW, not one per player. A map-1 line
          // and a maps-1-2 line on the same fixture are two markets with
          // two lines and two edges, and collapsing them to one row
          // meant whichever window the provider happened to list second
          // never reached the board at all.
          for (const prop of propsFor(propsData, game, player.name, statType, when)) {
            // Projected over the LINE's window, which is the fixture's, and
            // not over whatever the games-in-series control happens to show.
            const breakdown = project(rd.teams, pastMatches, player, team,
                                      opponent, prop.maps, weights, statType);
            const projection = projectionOverWindow(breakdown, prop);
            if (projection === null) continue;
            rows.push({
              region: regionKey, name: player.name, role: player.role,
              team, opponent, when, prop, projection, breakdown, oppKnown,
              classGap: classGapSide(rd.teams, team, opponent),
              // Carried so a row can be put in units of the model's own error
              // (residualScale) without the caller's arguments coming with it.
              // The parlay builder mixes rows from every game on one list and
              // has nothing else to ask.
              game, statType,
              // The window this row is about, lifted out of the prop so the
              // board can section on it without reaching back through.
              maps: prop.maps,
              // Carried so a row can expand into the same ProjectionDetail
              // the match cards use. The alternative was rebuilding the
              // projection inside the row, which would have been a second
              // call site free to drift from this one -- and the detail
              // panel's whole job is to explain THIS number.
              player, pastMatches,
              // The raw count stays on the breakdown, because it is a true
              // statement about how many maps were read. This is the count
              // that should be TRUSTED, which is a different question.
              borrowedContext: borrowed,
              evidence: effectiveEvidence(breakdown.evidenceGames, borrowed),
              // No edge where the provider posted several lines and named
              // none of them the market one — same refusal as the readout.
              edge: prop.lineCount > 1 ? null : projection - prop.line,
              // What the board ranks on. The raw edge is kept beside it
              // because it is the number anyone can recompute from the two
              // printed above it, and a ranking that cannot be checked
              // against them is worth less than one that can.
              adjustedEdge: prop.lineCount > 1 ? null
                : scaleEdge(lineRealization(game, statType), adjustEdge(projection - prop.line,
                             effectiveEvidence(breakdown.evidenceGames, borrowed),
                             projection, prop.line,
                             // The league rate over this line's own window,
                             // which is what "a typical player" means here.
                             leagueRate === null ? null : leagueRate * prop.maps)),
            });
          }
        }
      }
    }
  }
  return rankEdges(rows);
}

/* Ranked by the edge that survives its own evidence, not the raw one.

   A +6 off three games and a +4 off forty are not the same bet, and the
   raw sort put the first above the second every time -- which is to say
   it promoted the rows the model was least sure of, precisely because
   being unsure produces bigger disagreements. */
function rankEdges(rows) {
  /* In units of the model's own error, not raw kills.
     The raw sort put a +3 CS2 kills edge above a +2.8 headshots one, and the
     model's error is 7.7 wide on the first and 4.9 on the second -- so the
     second is the larger disagreement by the only measure that compares them.
     A whole column of the board was sorted by which stat happened to have the
     bigger numbers. */
  const key = (r) => standardisedEdge(r);
  return [...rows].sort((a, b) => {
    const ka = key(a), kb = key(b);
    if ((ka === null) !== (kb === null)) return ka === null ? 1 : -1;
    if (ka === null) return 0;
    return Math.abs(kb) - Math.abs(ka);
  });
}

/* ---------- Combo lines --------------------------------------------------

   A combo is one line on two or more players added together ("Faker + Keria
   MAPS 1-3 Kills (Combo)"). scripts/props_match.py resolves every player in
   it through the same rules an ordinary line uses and writes it under
   props.json's `combos`, never `props`, so nothing that reads one player's
   line can mistake it for one.

   The projection is the sum of each player's own projection over the line's
   maps. The SPREAD is not a sum: two players on one roster move together,
   so their errors partly add rather than partly cancel. Each player's error
   is residualScale for the game, stat and window, and pairs are combined at
   the latent correlations the parlay record measured (0.143 same team, 0.043
   opposing sides of one fixture, 0 across fixtures). Those were measured on
   whether lines landed together, not on the errors themselves, so using
   them here is an approximation and is labelled as one on screen.

   UNVALIDATED. No combo line has been graded yet. scrape_props.py records
   every one in combo_history.jsonl and score_props.py grades them into
   props_results.json under `combos`; until that has a sample, this is a
   number with nothing measured behind it, and the board says so. */

/* The upcoming fixture a line on `team` belongs to, by the same rule
   propsFor uses for one player: nearest start within the window when both
   sides have a clock, the same day when the fixture has only a date. */
function fixtureForLine(rd, team, startTime) {
  const lineMs = new Date(startTime).getTime();
  const own = ((rd && rd.upcoming_matches) || []).filter((m) => m.teamA === team || m.teamB === team);
  if (!own.length || isNaN(lineMs)) return null;
  let best = null, bestDelta = Infinity;
  for (const m of own) {
    const when = String(m._sortKey || m.date || "");
    const ms = new Date(when).getTime();
    if (isNaN(ms)) continue;
    if (/\d{1,2}:\d{2}/.test(when)) {
      const delta = Math.abs(ms - lineMs);
      if (delta <= PROP_MATCH_WINDOW_HOURS * 3600000 && delta < bestDelta) { best = m; bestDelta = delta; }
    } else if (when.slice(0, 10) === new Date(lineMs).toISOString().slice(0, 10) && bestDelta === Infinity) {
      best = m;
    }
  }
  return best;
}

/* Projection, error scale and edge for a combo, from its legs.

   legs: [{ projection, team, fixture }] -- fixture is any value equal for
   two legs in the same match. Pure, so tests/combo_edges.test.mjs can pin
   the arithmetic without a dataset. */
function comboEdge(legs, line, game, statType, maps) {
  if (!legs.length || legs.some((l) => typeof l.projection !== "number")) return null;
  const projection = legs.reduce((sum, l) => sum + l.projection, 0);
  const scale = residualScale(game, statType, maps);
  let variance = null;
  if (scale) {
    variance = 0;
    for (let i = 0; i < legs.length; i++) {
      variance += scale * scale;
      for (let j = i + 1; j < legs.length; j++) {
        const rho = legs[i].fixture !== legs[j].fixture ? 0
          : legs[i].team === legs[j].team ? SAME_TEAM_CORRELATION : OPPOSING_TEAMS_CORRELATION;
        variance += 2 * rho * scale * scale;
      }
    }
  }
  const spread = variance === null ? null : Math.sqrt(variance);
  const edge = typeof line === "number" ? projection - line : null;
  return { projection, spread, edge, z: edge !== null && spread ? edge / spread : null };
}

/* Every combo on the board for this game and stat, projected.

   One row per combo market: alternate payouts of the same players, window
   and fixture are folded the way propsFor folds them, and where several
   lines are posted with none named the market one, no edge is drawn. A
   combo whose players cannot all be projected keeps its row with the
   reason, rather than vanishing. */
function collectComboEdges(regionsData, propsData, weights, statType, game) {
  const posted = ((propsData && propsData.combos) || {})[game] || [];
  const groups = new Map();
  for (const c of posted) {
    if (c.stat !== statType || !Array.isArray(c.players) || c.players.length < 2) continue;
    const key = [c.players.map((p) => `${p.team}|${p.player}`).join("+"), windowKey(c), c.start_time].join("@");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  const rows = [];
  for (const group of groups.values()) {
    const market = group.filter((c) => String(c.odds_type || "").toLowerCase() === "standard");
    const pick = market.length ? market : group;
    const combo = { ...pick[0], lineCount: new Set(pick.map((c) => c.line)).size };
    const legs = [];
    let reason = null;
    for (const p of combo.players) {
      /* The fixture can be listed in a different region from the one the
         player is rostered in: an international event carries its teams'
         rosters and lists their matches, while the matcher filed the line
         under the home region. Every region that rosters the team is
         searched, the player's own first, the way the single-player board
         finds a line by walking every region's fixtures. */
      const order = [p.region, ...Object.keys(regionsData || {}).filter((k) => k !== p.region)];
      let found = null;
      for (const key of order) {
        const rd = regionsData && regionsData[key];
        const teamData = rd && rd.teams && rd.teams[p.team];
        const player = teamData && (teamData.players || []).find((x) => x.name === p.player);
        if (!player) continue;
        const match = fixtureForLine(rd, p.team, combo.start_time);
        if (match) { found = { key, rd, player, match }; break; }
      }
      if (!found) { reason = `no upcoming ${p.team} fixture with ${p.player} at this line's start time`; break; }
      const { key: regionKey, rd, player, match } = found;
      const opponent = match.teamA === p.team ? match.teamB : match.teamA;
      const breakdown = project(rd.teams, historyPool(regionsData, regionKey), player, p.team,
                                opponent, combo.maps, weights, statType);
      const projection = projectionOverWindow(breakdown, combo);
      if (projection === null) { reason = `${p.player} could not be projected`; break; }
      legs.push({
        name: p.player, team: p.team, opponent, projection,
        evidence: breakdown.evidenceGames,
        // Order-free and region-free, so two legs on one match agree on it
        // however each region happens to list the pairing.
        fixture: `${[match.teamA, match.teamB].sort().join("|")}|${String(match._sortKey || match.date).slice(0, 10)}`,
      });
    }
    const result = reason ? null : comboEdge(legs, combo.line, game, statType, combo.maps);
    rows.push({
      combo, legs: reason ? [] : legs, reason,
      projection: result ? result.projection : null,
      spread: result ? result.spread : null,
      edge: result && combo.lineCount === 1 ? result.edge : null,
      z: result && combo.lineCount === 1 ? result.z : null,
      sameTeam: !reason && new Set(legs.map((l) => l.team)).size === 1,
    });
  }
  return rows.sort((a, b) => {
    const ka = a.z === null ? -1 : Math.abs(a.z), kb = b.z === null ? -1 : Math.abs(b.z);
    return kb - ka;
  });
}

/* The only claim that matters commercially: when the projection disagreed
   with the line, which one was right.

   The grading — which match a line belonged to, what the player did over
   exactly its maps, whether it landed over — is done once, in Python, and
   arrives already decided in props_results.json. What only this side can
   supply is the projection as it stood BEFORE the match, which is why this
   lives here: projectPointInTime rebuilds it from data that predated the
   fixture, exactly as the backtest headline does.

   A projection sitting exactly on the line is not a disagreement and is
   dropped, as is a push. Neither is a bet, and counting either would pad
   the sample with outcomes nobody could have acted on. */
/* Edges, Record and Parlays each re-project the same graded record with the
   same arguments; computed once and shared. Keyed by identity on the data,
   results and weights objects, which are replaced (not mutated) when any of
   them changes, so a stale entry cannot be served. */
const modelRecordCache = new WeakMap();
function modelRecord(regionsData, regionList, results, weights, statType) {
  if (!regionsData || !results || !weights) return modelRecordUncached(regionsData, regionList, results, weights, statType);
  let a = modelRecordCache.get(regionsData);
  if (!a) { a = new WeakMap(); modelRecordCache.set(regionsData, a); }
  let b = a.get(results);
  if (!b) { b = new WeakMap(); a.set(results, b); }
  let c = b.get(weights);
  if (!c) { c = new Map(); b.set(weights, c); }
  const key = `${statType}|${(regionList || []).join(",")}`;
  if (!c.has(key)) c.set(key, modelRecordUncached(regionsData, regionList, results, weights, statType));
  return c.get(key);
}

function modelRecordUncached(regionsData, regionList, results, weights, statType) {
  const rows = [];
  for (const row of (results && results.graded) || []) {
    if (row.stat !== statType) continue;

    // The region holding BOTH teams first, which for an international line
    // is the event: its rosters carry each team's home league, so the
    // opponent and class-gap layers see the matchup the Edges board saw.
    // Taking the first league with the player's team instead re-projected
    // T1 v Los Grandes from the LCK roster, where Los Grandes does not
    // exist, and the record was scored on a model the board never ran.
    let teams = null, pastMatches = null;
    const regionFor = (both) => (regionList || []).find((key) => {
      const rd = regionsData && regionsData[key];
      return rd && rd.teams && rd.teams[row.team] && (!both || rd.teams[row.opponent]);
    });
    const homeKey = regionFor(false);
    const key = (row.opponent && regionFor(true)) || homeKey;
    if (key) {
      teams = regionsData[key].teams;
      pastMatches = historyPool(regionsData, key);  // same pool the Edges tab projects from
    }
    if (!teams) continue;
    const player = (teams[row.team].players || []).find((p) => p.name === row.player);
    if (!player) continue;   // rosters move; a departed player cannot be re-projected

    const breakdown = projectPointInTime(pastMatches, teams, player, row.team,
                                         row.opponent, row.maps, weights,
                                         row.match_date, statType, null);
    if (!breakdown || typeof breakdown.perGame !== "number") continue;
    const projection = breakdown.perGame * row.maps;
    const side = projection > row.line ? "over" : projection < row.line ? "under" : null;
    if (side === null || row.result === "push") continue;

    rows.push({
      ...row, projection, side, role: player.role || null,
      // A seat is a standing on the player's own team, which an event's few
      // games often cannot rank yet; his home league can.
      seat: player.role ? null
        : (teamKillSeat(pastMatches, teams, row.team, row.player, row.match_date)
           || (homeKey && homeKey !== key
               ? teamKillSeat(historyPool(regionsData, homeKey), regionsData[homeKey].teams,
                              row.team, row.player, row.match_date)
               : null)),
      agentClass: row.game === "valorant" ? agentClassBefore(pastMatches, row.team, row.player, row.match_date) : null,
      cs2Role: row.game === "cs2" ? (cs2RolesBefore(pastMatches, teams, row.team, row.match_date).get(row.player) || null) : null,
      won: side === row.result,
      edge: Math.round((projection - row.line) * 100) / 100,
    });
  }
  return rows;
}

/* The same record, split by the market each bet was made in.

   A map-1 bet and a maps-1-2 bet are priced separately and settled
   separately, and there is no reason the model should be equally good at
   both: a per-map rate scaled to a single map rests entirely on that
   rate, while the same rate over two maps has a map's worth of variance
   averaged out of it. Pooling the windows lets a strong record on one
   carry a losing record on the other, which is precisely the claim this
   screen exists to stop anyone making. */
function recordByWindow(rows) {
  const byWindow = new Map();
  for (const r of rows) {
    const key = windowKey(r);
    if (!byWindow.has(key)) byWindow.set(key, { maps: typeof r.maps === "number" ? r.maps : -1, map: r.map || 1, rows: [] });
    byWindow.get(key).rows.push(r);
  }
  return [...byWindow.values()].sort((a, b) => a.maps - b.maps || a.map - b.map).map(({ maps, map, rows: inWindow }) => {
    const won = inWindow.filter((r) => r.won).length;
    return { maps, map, n: inWindow.length, won,
             rate: inWindow.length ? won / inWindow.length : null };
  });
}

/* The same record, split by position (League only: CS2 and Valorant
   rosters carry no role, and those rows are left out rather than filed
   under a blank heading).

   A position is a different stat line, not just a different player: a bot
   laner's kills come from fights the team builds around them, a support's
   from almost nothing. A model off by a constant on one position looks fine
   pooled with four others. Each row also says which side the bets were on
   and where the LINE sat against the result, so "we keep winning unders on
   bot" can be told apart from "the market prices bot high". */
/* A player's kill rank on their own team, from the matches BEFORE a date.

   CS2 and Valorant rosters carry no position, and the sources the scrapers
   read do not say who holds the AWP or which agent class a player is on. What
   the data does say is who gets the kills, and that is most of what a kills
   line prices: the star fragger and the fifth man are different markets.

   Built from each player's last SEAT_WINDOW team matches before the cutoff,
   never from the season average: that average contains the very match being
   graded, so a player who went off in it would be promoted to star and that
   over would be filed as a star's win. Players with fewer than SEAT_MIN
   matches before the cutoff are not ranked, and a roster with fewer than
   four ranked players gives no seat to anyone (a rank out of two says
   nothing). */
const SEAT_WINDOW = 10;
const SEAT_MIN = 3;
const seatCache = new WeakMap();
function teamKillSeat(pastMatches, teams, team, playerName, cutoffDate) {
  if (!pastMatches || !teams || !teams[team]) return null;
  let byKey = seatCache.get(pastMatches);
  if (!byKey) { byKey = new Map(); seatCache.set(pastMatches, byKey); }
  const key = `${team}|${cutoffDate}`;
  if (!byKey.has(key)) {
    const played = pastMatches
      .filter((m) => m.date && m.date < cutoffDate && m.actual && m.actual[team])
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));   // newest first
    const rates = [];
    for (const p of teams[team].players || []) {
      let kills = 0, maps = 0, n = 0;
      for (const m of played) {
        if (n >= SEAT_WINDOW) break;
        const row = m.actual[team][p.name];
        if (!row || typeof row.k !== "number") continue;
        kills += row.k; maps += mapsCountedFor(m); n++;
      }
      if (n >= SEAT_MIN && maps > 0) rates.push({ name: p.name, rate: kills / maps });
    }
    const seats = new Map();
    if (rates.length >= 4) {
      for (const r of rates) seats.set(r.name, 1 + rates.filter((o) => o.rate > r.rate).length);
    }
    byKey.set(key, seats);
  }
  return byKey.get(key).get(playerName) || null;
}
const seatLabel = (seat) => (seat === 1 ? "Top fragger"
  : `${seat}${seat === 2 ? "nd" : seat === 3 ? "rd" : "th"} on team`);

/* A Valorant player's agent class going into a match: the class they
   played most over their last SEAT_WINDOW team matches before the date,
   counting maps (the scraper files each map's agent and class in
   per_game as "ag" and "ac"). Under SEAT_MIN classed maps, null; when no
   class holds half the maps, "flex", which is a role of its own rather
   than a coin toss between two. Point-in-time for the same reason as
   teamKillSeat. */
const AGENT_CLASS_ORDER = ["duelist", "initiator", "controller", "sentinel", "flex"];
const agentClassCache = new WeakMap();
function agentClassBefore(pastMatches, team, playerName, cutoffDate) {
  if (!pastMatches) return null;
  let byKey = agentClassCache.get(pastMatches);
  if (!byKey) { byKey = new Map(); agentClassCache.set(pastMatches, byKey); }
  const key = `${team}|${playerName}|${cutoffDate}`;
  if (byKey.has(key)) return byKey.get(key);
  const played = pastMatches
    .filter((m) => m.date && m.date < cutoffDate && Array.isArray(m.per_game)
                   && m.per_game.some((g) => g && g[team] && g[team][playerName]))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, SEAT_WINDOW);
  const counts = {};
  let maps = 0;
  for (const m of played) {
    for (const g of m.per_game) {
      const cls = g && g[team] && g[team][playerName] && g[team][playerName].ac;
      if (!cls) continue;
      counts[cls] = (counts[cls] || 0) + 1;
      maps++;
    }
  }
  let out = null;
  if (maps >= SEAT_MIN) {
    const [top, n] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    out = n * 2 >= maps ? top : "flex";
  }
  byKey.set(key, out);
  return out;
}

/* A CS2 player's role going into a match, from the box score alone.

   Neither source names roles, so they are read off what each role does
   differently, over the team's last SEAT_WINDOW matches before the date
   (point-in-time, like teamKillSeat):

     AWPer    the fewest shots per kill on the team (a sniper fires a
              handful of shots per kill, a rifler three times as many),
              when it sits AWP_SHOTS_RATIO below the next player's, or
              when it is closer than that but the same player also has the
              lowest headshot rate (an AWP kills with body shots). Where
              shots were not yet recorded, the lowest headshot rate alone,
              and only when it sits clearly below the next player's. Weapon
              spend was tried first and dropped: bo3.gg's weapons_value
              swings from $8k to $31k for one player between matches and
              put ZywOo last on Vitality.
     Entry    of the rest, the most opening duels (first kills plus first
              deaths) per map.
     Support  of the rest, the biggest utility spender. Absent until
              utility spend has been recorded.
     Rifler   everyone else; lurkers and in-game leaders land here, since
              nothing in the data separates them.

   Checked against rosters with a well-known AWPer: shots per kill named
   9 of 12, the misses all near-ties, and the headshot rule alone 12 of
   13. */
const CS2_ROLE_ORDER = ["AWPer", "Entry", "Support", "Rifler"];
const AWP_SHOTS_RATIO = 0.85;   // the AWPer's shots per kill over the next player's
const AWP_HS_GAP = 0.03;        // headshot fallback: this far below the next player
const cs2RoleCache = new WeakMap();
function cs2RolesBefore(pastMatches, teams, team, cutoffDate) {
  if (!pastMatches || !teams || !teams[team]) return new Map();
  let byKey = cs2RoleCache.get(pastMatches);
  if (!byKey) { byKey = new Map(); cs2RoleCache.set(pastMatches, byKey); }
  const key = `${team}|${cutoffDate}`;
  if (byKey.has(key)) return byKey.get(key);

  const played = pastMatches
    .filter((m) => m.date && m.date < cutoffDate && m.actual && m.actual[team])
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // A spend share is the player's spend over the team mean in the same
  // match, so map count and how rich the team was cancel out.
  const shareIn = (m, field, name) => {
    const rows = Object.values(m.actual[team]).filter((r) => r && typeof r[field] === "number" && !r[`${field}_incomplete`]);
    const row = m.actual[team][name];
    if (rows.length < 4 || !row || typeof row[field] !== "number" || row[`${field}_incomplete`]) return null;
    const mean = rows.reduce((a, r) => a + r[field], 0) / rows.length;
    return mean > 0 ? row[field] / mean : null;
  };
  const stats = [];
  for (const p of teams[team].players || []) {
    let n = 0, maps = 0, k = 0, hs = 0, opening = 0, shots = 0, shotKills = 0, shotMatches = 0;
    const uv = [];
    for (const m of played) {
      if (n >= SEAT_WINDOW) break;
      const row = m.actual[team][p.name];
      if (!row || typeof row.k !== "number") continue;
      n++; maps += mapsCountedFor(m);
      if (typeof row.hs === "number") { k += row.k; hs += row.hs; }
      if (typeof row.fk === "number" && typeof row.fd === "number") opening += row.fk + row.fd;
      if (typeof row.sht === "number" && !row.sht_incomplete) { shots += row.sht; shotKills += row.k; shotMatches++; }
      const u = shareIn(m, "uv", p.name); if (u !== null) uv.push(u);
    }
    if (n < SEAT_MIN) continue;
    const mean = (xs) => (xs.length >= SEAT_MIN ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    stats.push({ name: p.name, hsRate: k > 0 ? hs / k : null, opening: maps > 0 ? opening / maps : null,
                 shotsPerKill: shotMatches >= SEAT_MIN && shotKills > 0 ? shots / shotKills : null, uv: mean(uv) });
  }
  const roles = new Map();
  if (stats.length >= 4) {
    const best = (list, f, dir = 1) => list.filter((x) => f(x) !== null)
      .sort((a, b) => dir * (f(b) - f(a)))[0] || null;
    let awper = null;
    const byHs = stats.filter((x) => x.hsRate !== null).sort((a, b) => a.hsRate - b.hsRate);
    const byShots = stats.filter((x) => x.shotsPerKill !== null).sort((a, b) => a.shotsPerKill - b.shotsPerKill);
    if (byShots.length >= 4) {
      const [low, next] = byShots;
      if (low.shotsPerKill <= AWP_SHOTS_RATIO * next.shotsPerKill
          || (byHs.length >= 4 && byHs[0].name === low.name)) awper = low;
    } else if (byHs.length >= 4 && byHs[1].hsRate - byHs[0].hsRate >= AWP_HS_GAP) {
      awper = byHs[0];
    }
    if (awper) roles.set(awper.name, "AWPer");
    const rest = () => stats.filter((x) => !roles.has(x.name));
    const entry = best(rest(), (x) => x.opening);
    if (entry) roles.set(entry.name, "Entry");
    const support = rest().filter((x) => x.uv !== null).length >= 2 ? best(rest(), (x) => x.uv) : null;
    if (support) roles.set(support.name, "Support");
    for (const x of rest()) roles.set(x.name, "Rifler");
  }
  byKey.set(key, roles);
  return roles;
}

// League lanes, then Dota positions 1-5 (scripts/scrape_dota.py: lane and farm).
const ROLE_ORDER = ["TOP", "JNG", "MID", "BOT", "SUP", "POS1", "POS2", "POS3", "POS4", "POS5"];
function recordByRole(rows) {
  // League rows group by position; CS2 and Valorant rows, which have none,
  // by kill rank on the team (teamKillSeat). A row with neither is left out.
  return recordByGroup(rows, (r) => (r.role
    ? { label: r.role, rank: (ROLE_ORDER.indexOf(r.role) + 1) || ROLE_ORDER.length + 1 }
    : r.seat ? { label: seatLabel(r.seat), rank: 10 + r.seat } : null));
}

/* Valorant, by the agent class each player was on going into the match. */
function recordByAgentClass(rows) {
  return recordByGroup(rows, (r) => (r.agentClass
    ? { label: r.agentClass[0].toUpperCase() + r.agentClass.slice(1),
        rank: (AGENT_CLASS_ORDER.indexOf(r.agentClass) + 1) || AGENT_CLASS_ORDER.length + 1 }
    : null));
}

/* CS2, by the role each player held going into the match. */
function recordByCs2Role(rows) {
  return recordByGroup(rows, (r) => (r.cs2Role
    ? { label: r.cs2Role, rank: (CS2_ROLE_ORDER.indexOf(r.cs2Role) + 1) || CS2_ROLE_ORDER.length + 1 }
    : null));
}

function recordByGroup(rows, groupOf) {
  const byRole = new Map();
  for (const r of rows) {
    const g = groupOf(r);
    if (!g) continue;
    const { label: role, rank } = g;
    if (!byRole.has(role)) byRole.set(role, { rank, rows: [] });
    byRole.get(role).rows.push(r);
  }
  return [...byRole.entries()].sort((a, b) => a[1].rank - b[1].rank || a[0].localeCompare(b[0]))
    .map(([role, { rows: inRole }]) => {
      const won = inRole.filter((r) => r.won).length;
      const overs = inRole.filter((r) => r.side === "over");
      const unders = inRole.filter((r) => r.side === "under");
      const graded = inRole.filter((r) => typeof r.actual === "number" && typeof r.line === "number");
      const mean = (f) => (graded.length ? graded.reduce((a, r) => a + f(r), 0) / graded.length : null);
      return {
        role, n: inRole.length, won, rate: inRole.length ? won / inRole.length : null,
        over: { n: overs.length, won: overs.filter((r) => r.won).length },
        under: { n: unders.length, won: unders.filter((r) => r.won).length },
        // Positive: the line sat above what the player did, on average.
        lineMinusActual: mean((r) => r.line - r.actual),
        // Positive: the line's miss was bigger than ours.
        errorEdge: mean((r) => Math.abs(r.line - r.actual) - Math.abs(r.projection - r.actual)),
        matches: groupByMatch(inRole).length,
        // Clustered on the match like every other interval on the tab.
        ci: clusteredMean(groupByMatch(inRole).map((m) => m.filter((r) => r.won).length / m.length)),
      };
    });
}

/* ============================================================
   THE RECORD, CLUSTERED. Props inside one match are not
   independent observations.

   Ten props from one CS2 map share its rounds, its pace and how
   one-sided it was. Treating them as ten independent rows makes every
   interval about three times too narrow, which is how a 43.7% win rate
   over EIGHT matches once got reported here as if it meant something.
   The match is the unit: each contributes one number, and the spread
   ACROSS matches is what the interval is built from.
   ============================================================ */

function groupByMatch(rows) {
  const out = new Map();
  for (const r of rows) {
    // The PAIR, sorted -- not this row's team. Both sides of a map
    // share its rounds and its pace, so they are one dependent unit,
    // and keying on `team` alone splits every match into two clusters.
    // That is the same under-counting this whole function exists to
    // prevent, just one level in: it read 75 matches where there were
    // 49, and every interval came out too narrow again. Caught by
    // cross-checking against scripts/dev/model_vs_market.mjs, which is
    // why the two are compared in the tests rather than trusted to
    // agree.
    const pair = [r.team, r.opponent].slice().sort().join("|");
    const key = `${r.game}|${r.match_date}|${pair}`;
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(r);
  }
  return [...out.values()];
}

/* Mean of per-match values with a 95% interval. Returns null below two
   matches, where a spread cannot be computed at all -- and a single
   match reported with no interval is exactly the overclaim this file
   exists to stop. */
function clusteredMean(perMatch) {
  const n = perMatch.length;
  if (n < 2) return null;
  const mean = perMatch.reduce((a, b) => a + b, 0) / n;
  const variance = perMatch.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  return { mean, lo: mean - 1.96 * se, hi: mean + 1.96 * se, n };
}

/* Win rate and accuracy against the posted line, both clustered.

   The accuracy figure is the one that decides whether any of this is
   worth paying for, and it is deliberately signed so that POSITIVE
   means the line was closer. There is no version of this that flatters
   the model by accident. */
function recordVsLine(rows) {
  const decided = rows.filter((r) => r.result !== "push" && typeof r.actual === "number"
                                     && typeof r.line === "number");
  const matches = groupByMatch(decided);
  const winRate = clusteredMean(
    matches.map((m) => m.filter((r) => r.won).length / m.length));
  const maeGap = clusteredMean(matches.map((m) => {
    const ours = m.reduce((s, r) => s + Math.abs(r.projection - r.actual), 0) / m.length;
    const line = m.reduce((s, r) => s + Math.abs(r.line - r.actual), 0) / m.length;
    return ours - line;
  }));
  return { winRate, maeGap, matches: matches.length, props: decided.length };
}

/* Is the model's number centred, or systematically high or low?

   MAE cannot tell you: a model 8% low on every row and one off by 8% in
   random directions score identically. Next to a posted line a constant
   offset turns into a constant "under" on every player, which looks
   like a signal and is a ruler with the wrong zero. */
function calibration(rows) {
  const usable = rows.filter((r) => typeof r.actual === "number");
  if (!usable.length) return null;
  const errors = usable.map((r) => r.projection - r.actual);
  const mean = errors.reduce((a, b) => a + b, 0) / errors.length;
  const closer = usable.filter((r) => typeof r.line === "number"
    && Math.abs(r.projection - r.actual) < Math.abs(r.line - r.actual)).length;
  const withLine = usable.filter((r) => typeof r.line === "number").length;
  return { mean, n: usable.length, closer, withLine };
}

/* Does a bigger disagreement win more often? If the model is worth
   anything that curve slopes upward, and if it does not, a confident edge
   is worth no more than a marginal one — which is the single most useful
   thing this whole record can tell anyone. */
const EDGE_BUCKETS = [[0, 1], [1, 2], [2, 3], [3, Infinity]];

function recordByEdge(rows) {
  return EDGE_BUCKETS.map(([lo, hi]) => {
    const inBucket = rows.filter((r) => {
      const size = Math.abs(r.edge);
      return size >= lo && size < hi;
    });
    const won = inBucket.filter((r) => r.won).length;
    return { lo, hi, n: inBucket.length, won,
             rate: inBucket.length ? won / inBucket.length : null };
  });
}

/* A team's colour, for teams that may not be rostered.

   Fixtures can name a side this app has never scraped — CS2 rosters about
   fifty teams against a hundred in its fixture list — and a card that
   renders such a fixture still has to print both names. Reaching straight
   into `.color` on the missing one throws inside render, which React
   turns into a blank page rather than a missing colour. */
function teamColorOf(teams, name, fallback) {
  const team = teams && teams[name];
  return (team && team.color) || fallback;
}

function propsAgeMinutes(propsData) {
  if (!propsData || !propsData.fetched_at) return null;
  const then = new Date(propsData.fetched_at);
  if (isNaN(then)) return null;
  return (Date.now() - then.getTime()) / 60000;
}

/* When every line on the board is for a match that has already started,
   the board is simply old: say so, with its age, rather than letting an
   empty Edges or Parlays tab read as "none of your leagues are posted".
   Returns the sentence, or null when anything on the board is still live. */
function staleBoardNote(propsData) {
  if (!propsData || !propsData.props) return null;
  let latest = null, count = 0;
  for (const players of Object.values(propsData.props)) {
    for (const rows of Object.values(players || {})) {
      for (const row of rows || []) {
        count++;
        const t = Date.parse(row.start_time);
        if (Number.isFinite(t) && (latest === null || t > latest)) latest = t;
      }
    }
  }
  if (!count || latest === null || latest > Date.now()) return null;
  const fetched = Date.parse(propsData.fetched_at);
  const when = Number.isFinite(fetched)
    ? new Date(fetched).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })
    : "an earlier day";
  const age = propsAgeMinutes(propsData);
  const ago = age === null ? "" : age >= 2880 ? ` (${Math.round(age / 1440)} days ago)`
    : age >= 120 ? ` (${Math.round(age / 60)} hours ago)` : "";
  return `The posted lines were saved ${when}${ago}, and every match they were for has started. `
    + "Upload a fresh board to see edges and parlays.";
}

function propsAreFresh(propsData) {
  const age = propsAgeMinutes(propsData);
  return age !== null && age <= PROPS_MAX_AGE_MINUTES;
}

/* Is this line still about a match that has not happened?

   The prop carries the provider's own start_time for the fixture it was
   posted on, which is a better clock than how old the payload is: what
   makes a line worthless is the match being played, not the file being
   fetched a while ago.

   A line with no readable start time stays live. The alternative is
   discarding a usable line over a missing field, and the map window and
   payload age are both still on screen for anyone deciding. */
function propIsLive(prop, now = Date.now()) {
  if (!prop || !prop.start_time) return true;
  const start = new Date(prop.start_time).getTime();
  return isNaN(start) ? true : now < start;
}

/* Minutes, said the way someone reads them. "312m old" is arithmetic
   homework; "5h old" is the same fact. */
function ageLabel(minutes) {
  if (minutes === null || minutes === undefined || isNaN(minutes)) return null;
  const m = Math.round(minutes);
  if (m < 90) return `${m}m old`;
  const h = minutes / 60;
  return h < 48 ? `${Math.round(h)}h old` : `${Math.round(h / 24)}d old`;
}
function useChampionStats() {
  return useContext(ChampionStatsContext);
}

// Live viewport-width detection rather than user-agent sniffing — user
// agents lie, and this also adapts correctly if someone just resizes a
// browser window rather than needing a reload. 860px is roughly where a
// single ~640px mobile column plus a real sidebar stops feeling cramped.
const DESKTOP_BREAKPOINT = 860;
function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(
    typeof window !== "undefined" ? window.innerWidth >= DESKTOP_BREAKPOINT : false
  );
  useEffect(() => {
    const onResize = () => setIsDesktop(window.innerWidth >= DESKTOP_BREAKPOINT);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return isDesktop;
}

function loadStored(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw !== null ? JSON.parse(raw) : fallback;
  } catch (e) {
    return fallback;
  }
}
function saveStored(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    /* private browsing / storage disabled — silently no-op, not worth surfacing */
  }
}

/* Small reticle mark — the app's one recurring signature graphic. Used in
   the wordmark and as the live-data status dot, nowhere else. */
/* A small stroke icon set: one viewBox, one stroke weight, so every glyph
   sits on the same grid next to type. */
const ICON_PATHS = {
  calendar: "M4 7h16v13H4zM4 11h16M8 3v4M16 3v4",
  bracket: "M3 5h5v6h4M3 19h5v-6M12 12h4M16 8h5M16 16h5M16 8v8",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.2v1.6",
  layers: "M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 17.5l10 5 10-5",
  check: "M4 12.5 9 17.5 20 6.5",
  history: "M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 7v5l3 2",
  pulse: "M2 12h4l3-8 6 16 3-8h4",
  trophy: "M7 4h10v5a5 5 0 0 1-10 0zM7 6H3v1a4 4 0 0 0 4 4M17 6h4v1a4 4 0 0 1-4 4M12 14v4M8 21h8",
  news: "M4 5h13v15H6a2 2 0 0 1-2-2zM17 9h3v9a2 2 0 0 1-2 2M8 9h5M8 13h5M8 16h3",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  arrow: "M5 12h14M13 6l6 6-6 6",
  back: "M19 12H5M11 6l-6 6 6 6",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1",
  lol: "M12 2 21 7v10l-9 5-9-5V7zM12 7l4.5 2.5v5L12 17l-4.5-2.5v-5z",
  valorant: "M3 4l8.5 16H15L6.5 4zM21 4h-3.6l-4.2 8 1.8 3.4z",
  cs2: "M12 3v5M12 16v5M3 12h5M16 12h5M12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z",
  dota2: "M4 4l5 1 10 10 1 5-5-1L5 9zM4 20l4-4M20 4l-4 4",
};
function Icon({ name, size = 16, color = "currentColor", stroke = 1.8, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      style={{ flexShrink: 0, ...style }}>
      <path d={ICON_PATHS[name]} stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Reticle({ size = 16, color, active = false }) {
  const s = size;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
      <circle cx="12" cy="12" r="7" stroke={color} strokeWidth="1.6" opacity={active ? 1 : 0.55} />
      <line x1="12" y1="1" x2="12" y2="6" stroke={color} strokeWidth="1.6" />
      <line x1="12" y1="18" x2="12" y2="23" stroke={color} strokeWidth="1.6" />
      <line x1="1" y1="12" x2="6" y2="12" stroke={color} strokeWidth="1.6" />
      <line x1="18" y1="12" x2="23" y2="12" stroke={color} strokeWidth="1.6" />
      <circle cx="12" cy="12" r="1.6" fill={color} />
    </svg>
  );
}

/* ============================================================
   LIVE DATA SOURCES — one per game. Each points at a raw JSON file
   with the same shape: { generated_at, regions: { REGION_KEY: {
   teams, past_matches, upcoming_matches } } }. Leave a URL blank to
   always use that game's embedded fallback snapshot below.
   ============================================================ */
const DATA_URL_LOL = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/data.json";
const DATA_URL_VALORANT = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/valorant_data.json";
const DATA_URL_CS2 = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/cs2_data.json";
const DATA_URL_DOTA = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/dota_data.json";
// Champion-level stat baselines (scripts/aggregate_champion_stats.py) —
// LoL-only for now, and not tied to the per-game GAMES fetch loop below
// since it's a standalone reference table, not one game's live snapshot.
const DATA_URL_CHAMPION_STATS = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/champion_stats.json";
const DATA_URL_PROPS = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/props.json";
const DATA_URL_SCHEDULE = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/schedule.json";
const DATA_URL_RESULTS = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/props_results.json";
const DATA_URL_PROJECTIONS = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/model_projections.json";
const DATA_URL_NEWS = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/news.json";
const DATA_URL_SIMULATIONS = "https://raw.githubusercontent.com/iiSTORM/New/refs/heads/main/simulations.json";

// Lines move continuously and get pulled when news breaks, so an old one
// can be misleading in the expensive direction — it still looks
// actionable. That used to SUPPRESS the edge entirely past this age.
//
// It no longer does. A line is now live until its own fixture starts,
// because that is the question actually being asked: a line posted six
// hours before a match that has not been played is still the line, and
// refusing to price it made the board go blank exactly when it was
// being looked at. Past this age the age is PRINTED beside the window
// instead, so the caveat survives without the edge disappearing.
//
// The judgement that an old line is risky has not changed, only who
// gets to act on it. If this app is ever pointed at anyone else, the
// suppressing behaviour is propIsLive() returning false past this age
// as well — one condition, not a rewrite.
const PROPS_MAX_AGE_MINUTES = 90;

/* ============================================================
   FALLBACK DATA — used if a game's DATA_URL is blank or the fetch
   fails. This is a snapshot as of Aug 17, 2026 (through LCS Week 4).
   Two splits per player: "cur" (current split) and "hist" (prior).
   ============================================================ */

const FALLBACK_TEAMS = {
  LYON: {
    color: "#e0c341",
    players: [
      { name: "Dhokla", role: "TOP", cur: { g: 7, k: 3.4, d: 2.7, a: 5.3, kp: 43.4 }, hist: { g: 15, k: 2.9, d: 2.4, a: 6.3, kp: 56.5 } },
      { name: "Armao", role: "JNG", cur: { g: 7, k: 3.1, d: 2.6, a: 11.4, kp: 73.2 }, hist: null },
      { name: "Saint", role: "MID", cur: { g: 7, k: 4.9, d: 2.1, a: 7.7, kp: 63.6 }, hist: { g: 18, k: 4.7, d: 2.6, a: 5.2, kp: 66.0 } },
      { name: "Berserker", role: "BOT", cur: { g: 7, k: 7.6, d: 1.7, a: 5.1, kp: 60.6 }, hist: { g: 18, k: 4.4, d: 2.2, a: 6.1, kp: 70.6 } },
      { name: "Isles", role: "SUP", cur: { g: 7, k: 1.0, d: 2.4, a: 13.1, kp: 69.8 }, hist: { g: 18, k: 0.4, d: 1.9, a: 11.3, kp: 77.4 } },
    ],
  },
  Sentinels: {
    color: "#8a9bb5",
    players: [
      { name: "Impact", role: "TOP", cur: { g: 9, k: 2.1, d: 3.3, a: 5.9, kp: 44.0 }, hist: { g: 18, k: 2.4, d: 2.9, a: 3.9, kp: 51.4 } },
      { name: "HamBak", role: "JNG", cur: { g: 9, k: 5.6, d: 2.9, a: 6.1, kp: 71.9 }, hist: { g: 18, k: 3.3, d: 2.4, a: 6.1, kp: 76.9 } },
      { name: "DarkWings", role: "MID", cur: { g: 9, k: 3.0, d: 3.7, a: 7.3, kp: 70.0 }, hist: { g: 18, k: 1.7, d: 2.6, a: 5.5, kp: 55.8 } },
      { name: "Rahel", role: "BOT", cur: { g: 9, k: 4.7, d: 1.7, a: 5.7, kp: 68.5 }, hist: { g: 18, k: 3.7, d: 2.1, a: 4.4, kp: 72.4 } },
      { name: "Huhi", role: "SUP", cur: { g: 9, k: 0.7, d: 3.1, a: 11.2, kp: 79.5 }, hist: { g: 18, k: 0.8, d: 2.4, a: 8.8, kp: 81.8 } },
    ],
  },
  Cloud9: {
    color: "#4fa8e0",
    players: [
      { name: "Thanatos", role: "TOP", cur: { g: 10, k: 4.2, d: 2.2, a: 4.4, kp: 48.3 }, hist: { g: 18, k: 2.8, d: 2.0, a: 5.2, kp: 50.5 } },
      { name: "Blaber", role: "JNG", cur: { g: 10, k: 2.6, d: 2.9, a: 9.9, kp: 73.6 }, hist: { g: 18, k: 3.6, d: 1.8, a: 8.4, kp: 72.8 } },
      { name: "Loki", role: "MID", cur: { g: 10, k: 5.0, d: 2.9, a: 7.8, kp: 75.2 }, hist: null },
      { name: "Tactical", role: "BOT", cur: { g: 10, k: 4.1, d: 2.3, a: 6.3, kp: 61.3 }, hist: null },
      { name: "Vulcan", role: "SUP", cur: { g: 10, k: 1.0, d: 2.4, a: 11.9, kp: 75.1 }, hist: { g: 18, k: 1.1, d: 1.3, a: 12.1, kp: 79.1 } },
    ],
  },
  "Shopify Rebellion": {
    color: "#7ed957",
    players: [
      { name: "Fudge", role: "TOP", cur: { g: 10, k: 3.5, d: 2.0, a: 5.1, kp: 58.2 }, hist: { g: 15, k: 1.9, d: 3.3, a: 3.7, kp: 44.8 } },
      { name: "Contractz", role: "JNG", cur: { g: 10, k: 2.5, d: 2.4, a: 7.3, kp: 73.1 }, hist: { g: 15, k: 3.5, d: 3.2, a: 6.2, kp: 78.8 } },
      { name: "Zinie", role: "MID", cur: { g: 10, k: 2.0, d: 3.0, a: 6.3, kp: 61.0 }, hist: { g: 15, k: 2.5, d: 3.1, a: 5.7, kp: 61.8 } },
      { name: "Bvoy", role: "BOT", cur: { g: 10, k: 4.2, d: 2.2, a: 5.0, kp: 70.5 }, hist: { g: 15, k: 4.0, d: 2.3, a: 4.7, kp: 67.1 } },
      { name: "Zeyzal", role: "SUP", cur: { g: 10, k: 1.2, d: 2.8, a: 8.4, kp: 68.9 }, hist: null },
    ],
  },
  Dignitas: {
    color: "#c95050",
    players: [
      { name: "Denathor", role: "TOP", cur: { g: 11, k: 1.8, d: 3.5, a: 4.2, kp: 54.9 }, hist: null },
      { name: "eXyu", role: "JNG", cur: { g: 6, k: 2.7, d: 5.7, a: 8.5, kp: 79.2 }, hist: { g: 17, k: 1.8, d: 3.8, a: 4.8, kp: 76.1 } },
      { name: "Dardoch", role: "JNG", cur: { g: 5, k: 1.4, d: 3.4, a: 4.2, kp: 96.7 }, hist: null },
      { name: "Palafox", role: "MID", cur: { g: 11, k: 2.7, d: 2.9, a: 4.5, kp: 65.4 }, hist: { g: 17, k: 1.9, d: 3.7, a: 3.5, kp: 57.8 } },
      { name: "FBI", role: "BOT", cur: { g: 11, k: 3.1, d: 3.5, a: 4.0, kp: 65.5 }, hist: { g: 17, k: 2.8, d: 2.8, a: 3.6, kp: 61.1 } },
      { name: "IgNar", role: "SUP", cur: { g: 11, k: 0.5, d: 3.1, a: 7.5, kp: 71.8 }, hist: { g: 17, k: 0.4, d: 2.4, a: 6.4, kp: 77.1 } },
    ],
  },
  FlyQuest: {
    color: "#3fbf7f",
    players: [
      { name: "Gakgos", role: "TOP", cur: { g: 8, k: 1.6, d: 3.1, a: 4.1, kp: 33.8 }, hist: { g: 19, k: 2.4, d: 1.9, a: 6.4, kp: 57.6 } },
      { name: "Gryffinn", role: "JNG", cur: { g: 8, k: 4.8, d: 3.9, a: 5.1, kp: 72.4 }, hist: { g: 19, k: 4.2, d: 2.8, a: 7.2, kp: 75.0 } },
      { name: "Quad", role: "MID", cur: { g: 8, k: 3.4, d: 3.1, a: 6.4, kp: 74.2 }, hist: { g: 19, k: 3.2, d: 2.4, a: 7.5, kp: 70.4 } },
      { name: "Massu", role: "BOT", cur: { g: 8, k: 3.4, d: 4.0, a: 6.0, kp: 65.0 }, hist: { g: 19, k: 4.6, d: 3.0, a: 5.9, kp: 63.3 } },
      { name: "Cryogen", role: "SUP", cur: { g: 8, k: 0.9, d: 4.5, a: 8.8, kp: 66.4 }, hist: { g: 19, k: 0.7, d: 3.1, a: 11.3, kp: 81.1 } },
    ],
  },
  "Team Liquid": {
    color: "#1e90c8",
    players: [
      { name: "Morgan", role: "TOP", cur: { g: 8, k: 3.1, d: 1.6, a: 8.3, kp: 54.8 }, hist: { g: 18, k: 2.1, d: 2.7, a: 4.9, kp: 45.4 } },
      { name: "Josedeodo", role: "JNG", cur: { g: 8, k: 4.1, d: 1.9, a: 9.8, kp: 68.3 }, hist: { g: 18, k: 4.8, d: 2.2, a: 7.1, kp: 77.9 } },
      { name: "Quid", role: "MID", cur: { g: 8, k: 5.8, d: 1.4, a: 8.8, kp: 71.3 }, hist: { g: 18, k: 3.3, d: 2.7, a: 6.4, kp: 63.3 } },
      { name: "Yeon", role: "BOT", cur: { g: 8, k: 6.5, d: 1.6, a: 6.9, kp: 66.3 }, hist: { g: 18, k: 3.7, d: 2.4, a: 6.2, kp: 63.0 } },
      { name: "CoreJJ", role: "SUP", cur: { g: 8, k: 1.1, d: 1.6, a: 14.9, kp: 77.5 }, hist: { g: 18, k: 1.3, d: 2.1, a: 11.0, kp: 80.9 } },
    ],
  },
  Disguised: {
    color: "#b06fd1",
    players: [
      { name: "Srtty", role: "TOP", cur: { g: 9, k: 2.7, d: 3.8, a: 2.4, kp: 37.9 }, hist: { g: 4, k: 2.5, d: 2.3, a: 6.3, kp: 61.2 } },
      { name: "KryRa", role: "JNG", cur: { g: 9, k: 2.1, d: 4.3, a: 5.4, kp: 70.8 }, hist: { g: 15, k: 2.3, d: 3.9, a: 5.5, kp: 71.8 } },
      { name: "Callme", role: "MID", cur: { g: 9, k: 2.1, d: 3.9, a: 4.2, kp: 61.1 }, hist: { g: 15, k: 2.8, d: 3.7, a: 3.8, kp: 60.4 } },
      { name: "sajed", role: "BOT", cur: { g: 9, k: 2.1, d: 4.6, a: 4.7, kp: 64.0 }, hist: { g: 15, k: 2.3, d: 3.6, a: 3.1, kp: 49.4 } },
      { name: "Lyonz", role: "SUP", cur: { g: 9, k: 0.2, d: 4.2, a: 7.0, kp: 68.4 }, hist: { g: 15, k: 0.5, d: 2.9, a: 6.7, kp: 69.8 } },
    ],
  },
};

// Real, confirmed issue: a team's players list isn't a clean "5
// starters" roster the way LoL's explicit roster fetch gives — CS2 in
// particular has no roster endpoint at all, so teams_payload is built by
// unioning every player name who's appeared for that team ANYWHERE in
// the discovery window, which can genuinely exceed 5 once a roster
// change happens mid-window (a sub, a stand-in, an actual swap). Used
// consistently everywhere a team's "active lineup" matters — both for
// display (don't show a departed player's row with a real projected
// number next to current starters) and for team-strength math below
// (teamStatPerGame previously summed EVERY player unconditionally while
// only capping the divisor at 5, silently inflating any team with more
// than 5 tracked players). Heuristic: the 5 with the most recorded
// games are the most likely current starters — uses data already on
// hand (cur.g), no new scraping needed. Not a perfect signal (a
// recently-benched starter with a big early-season game count could
// still edge out a genuine new starter), but far more honest than
// treating every historical name as equally live right now.
function likelyStarters(players) {
  if (players.length <= 5) return players;
  return [...players].sort((a, b) => (b.cur?.g || 0) - (a.cur?.g || 0)).slice(0, 5);
}

const teamStatPerGame = (teams, teamName, statKey) => {
  // An unrostered team is a real and common case, not a bug: CS2's roster
  // tracks ~50 teams while its upcoming fixtures reference ~100, so most
  // boards contain matches whose opponent this app has never scraped.
  // Returning null lets the caller fall back to a neutral adjustment;
  // reaching into `.players` threw, which is why those fixtures used to be
  // refused outright along with any line posted on them.
  if (!teams[teamName] || !Array.isArray(teams[teamName].players)) return null;
  const allPlayers = teams[teamName].players;
  // Distinct-role count handles LoL roster swaps correctly (e.g. two
  // players sharing "JNG" after a mid-split change still count as one
  // active slot) — computed against the FULL roster history, not just
  // likely starters, since a departed player's role still legitimately
  // counts toward "how many distinct roles has this team fielded."
  const distinctRoles = new Set(allPlayers.map((p) => p.role)).size;
  if (distinctRoles > 1) {
    return allPlayers.reduce((sum, p) => sum + p.cur[statKey], 0) / distinctRoles;
  }
  // No role data (CS2, or Valorant players without one) — both the sum
  // AND the divisor now consistently scope to the same likely-starters
  // subset, instead of summing everyone while only capping the divisor.
  const players = likelyStarters(allPlayers);
  return players.reduce((sum, p) => sum + p.cur[statKey], 0) / (players.length || 1);
};

const leagueAvgStat = (teams, statKey) => {
  const names = Object.keys(teams);
  return names.reduce((s, t) => s + teamStatPerGame(teams, t, statKey), 0) / names.length;
};

/* ============================================================
   FALLBACK SCHEDULE
   ============================================================ */

const FALLBACK_PAST_MATCHES = [
  { week: "Week 1", date: "2026-07-25", teamA: "FlyQuest", teamB: "LYON", winner: "LYON", score: "0-2",
    actual: { FlyQuest: { Gakgos: 5, Gryffinn: 10, Quad: 5, Massu: 7, Cryogen: 1 }, LYON: { Dhokla: 11, Armao: 5, Saint: 9, Berserker: 16, Isles: 4 } } },
  { week: "Week 1", date: "2026-07-25", teamA: "Dignitas", teamB: "Sentinels", winner: "Sentinels", score: "1-2",
    actual: { Dignitas: { Denathor: 4, eXyu: 3, Palafox: 9, FBI: 8, IgNar: 0 }, Sentinels: { Impact: 4, HamBak: 19, DarkWings: 9, Rahel: 3, Huhi: 2 } } },
  { week: "Week 1", date: "2026-07-26", teamA: "Team Liquid", teamB: "Cloud9", winner: "Team Liquid", score: "2-0",
    actual: { "Team Liquid": { Morgan: 2, Josedeodo: 6, Quid: 14, Yeon: 13, CoreJJ: 3 }, Cloud9: { Thanatos: 8, Blaber: 2, Loki: 4, Tactical: 5, Vulcan: 1 } } },
  { week: "Week 1", date: "2026-07-26", teamA: "Shopify Rebellion", teamB: "Disguised", winner: "Shopify Rebellion", score: "2-0",
    actual: { "Shopify Rebellion": { Fudge: 13, Contractz: 5, Zinie: 4, Bvoy: 10, Zeyzal: 4 }, Disguised: { Srtty: 5, KryRa: 3, Callme: 4, sajed: 3, Lyonz: 1 } } },
  { week: "Week 2", date: "2026-08-01", teamA: "Cloud9", teamB: "Dignitas", winner: "Cloud9", score: "2-1",
    actual: { Dignitas: { Denathor: 5, eXyu: 8, Palafox: 10, FBI: 10, IgNar: 1 }, Cloud9: { Thanatos: 10, Blaber: 10, Loki: 9, Tactical: 4, Vulcan: 4 } } },
  { week: "Week 2", date: "2026-08-01", teamA: "Disguised", teamB: "FlyQuest", winner: "FlyQuest", score: "0-2",
    actual: { Disguised: { Srtty: 5, KryRa: 8, Callme: 5, sajed: 5, Lyonz: 0 }, FlyQuest: { Gakgos: 5, Gryffinn: 17, Quad: 10, Massu: 16, Cryogen: 5 } } },
  { week: "Week 2", date: "2026-08-02", teamA: "LYON", teamB: "Shopify Rebellion", winner: "LYON", score: "2-0",
    actual: { "Shopify Rebellion": { Fudge: 5, Contractz: 4, Zinie: 1, Bvoy: 7, Zeyzal: 4 }, LYON: { Dhokla: 6, Armao: 7, Saint: 12, Berserker: 20, Isles: 2 } } },
  { week: "Week 2", date: "2026-08-02", teamA: "Team Liquid", teamB: "Sentinels", winner: "Team Liquid", score: "2-0",
    actual: { "Team Liquid": { Morgan: 4, Josedeodo: 3, Quid: 6, Yeon: 17, CoreJJ: 2 }, Sentinels: { Impact: 2, HamBak: 6, DarkWings: 2, Rahel: 4, Huhi: 0 } } },
  { week: "Week 3", date: "2026-08-08", teamA: "Cloud9", teamB: "Disguised", winner: "Cloud9", score: "2-1",
    actual: { Disguised: { Srtty: 11, KryRa: 5, Callme: 5, sajed: 6, Lyonz: 1 }, Cloud9: { Thanatos: 4, Blaber: 2, Loki: 12, Tactical: 12, Vulcan: 1 } } },
  { week: "Week 3", date: "2026-08-08", teamA: "Sentinels", teamB: "Shopify Rebellion", winner: "Shopify Rebellion", score: "1-2",
    actual: { "Shopify Rebellion": { Fudge: 13, Contractz: 6, Zinie: 2, Bvoy: 6, Zeyzal: 2 }, Sentinels: { Impact: 5, HamBak: 9, DarkWings: 3, Rahel: 13, Huhi: 4 } } },
  { week: "Week 3", date: "2026-08-09", teamA: "Dignitas", teamB: "LYON", winner: "LYON", score: "0-2",
    actual: { Dignitas: { Denathor: 1, Dardoch: 2, Palafox: 4, FBI: 3, IgNar: 0 }, LYON: { Dhokla: 2, Armao: 6, Saint: 5, Berserker: 11, Isles: 1 } } },
  { week: "Week 3", date: "2026-08-09", teamA: "FlyQuest", teamB: "Team Liquid", winner: "Team Liquid", score: "0-2",
    actual: { "Team Liquid": { Morgan: 10, Josedeodo: 4, Quid: 14, Yeon: 10, CoreJJ: 4 }, FlyQuest: { Gakgos: 1, Gryffinn: 6, Quad: 7, Massu: 1, Cryogen: 0 } } },
  { week: "Week 4", date: "2026-08-15", teamA: "Disguised", teamB: "Team Liquid", winner: "Team Liquid", score: "0-2",
    actual: { "Team Liquid": { Morgan: 9, Josedeodo: 20, Quid: 12, Yeon: 12, CoreJJ: 0 }, Disguised: { Srtty: 3, KryRa: 3, Callme: 5, sajed: 5, Lyonz: 0 } } },
  { week: "Week 4", date: "2026-08-16", teamA: "Cloud9", teamB: "FlyQuest", winner: "Cloud9", score: "2-0",
    actual: { FlyQuest: { Gakgos: 2, Gryffinn: 5, Quad: 5, Massu: 3, Cryogen: 1 }, Cloud9: { Thanatos: 10, Blaber: 3, Loki: 12, Tactical: 11, Vulcan: 3 } } },
];

// Confirmed Week 5 slate (Liquipedia regular-season schedule) — used only
// if the live fetch is unavailable.
const FALLBACK_UPCOMING_MATCHES = [
  { week: "Week 5", date: "Aug 22", time: "1:00 PM PT", teamA: "Team Liquid", teamB: "Shopify Rebellion" },
  { week: "Week 5", date: "Aug 22", time: "4:00 PM PT", teamA: "Cloud9", teamB: "LYON" },
  { week: "Week 5", date: "Aug 23", time: "1:00 PM PT", teamA: "Disguised", teamB: "Sentinels" },
  { week: "Week 5", date: "Aug 23", time: "4:00 PM PT", teamA: "Dignitas", teamB: "FlyQuest" },
];

// Only LCS has a hand-built offline snapshot (from the original manual data
// pull). Every other region/game relies entirely on the live fetch — if it
// fails, they'll show an empty state rather than wrong/stale data.
const FALLBACK_REGIONS_LOL = {
  LCS: { teams: FALLBACK_TEAMS, past_matches: FALLBACK_PAST_MATCHES, upcoming_matches: FALLBACK_UPCOMING_MATCHES },
  LEC: { teams: {}, past_matches: [], upcoming_matches: [] },
  LCK: { teams: {}, past_matches: [], upcoming_matches: [] },
  LPL: { teams: {}, past_matches: [], upcoming_matches: [] },
  LCP: { teams: {}, past_matches: [], upcoming_matches: [] },
  CBLOL: { teams: {}, past_matches: [], upcoming_matches: [] },
  TCL: { teams: {}, past_matches: [], upcoming_matches: [] },
};
const FALLBACK_REGIONS_VALORANT = {
  "VCT Americas": { teams: {}, past_matches: [], upcoming_matches: [] },
  "VCT EMEA": { teams: {}, past_matches: [], upcoming_matches: [] },
  "VCT Pacific": { teams: {}, past_matches: [], upcoming_matches: [] },
  "VCT China": { teams: {}, past_matches: [], upcoming_matches: [] },
};
const FALLBACK_REGIONS_CS2 = {
  CS2: { teams: {}, past_matches: [], upcoming_matches: [] },
};

const FALLBACK_REGIONS_DOTA = {
  "Dota 2": { teams: {}, past_matches: [], upcoming_matches: [] },
};

/* ============================================================
   GAMES — everything that differs between League of Legends and
   Valorant lives in this one config. Every component below this
   point (tabs, model, cards) is written generically against
   whatever `teams`/`pastMatches` it's handed, with zero LoL- or
   Valorant-specific logic — adding a third game later should only
   mean adding an entry here plus a scraper, not touching the UI.
   ============================================================ */
const GAMES = {
  lol: {
    label: "League of Legends",
    dataUrl: DATA_URL_LOL,
    // International events last, and only while one is on: each appears
    // when scripts/international.py finds the event on the LoL Esports
    // schedule (from three weeks before it) and disappears after it ends.
    // A tab that is empty eleven months a year is not offered.
    regionList: ["LCS", "LEC", "LCK", "LPL", "LCP", "CBLOL", "TCL",
                 "First Stand", "MSI", "EWC", "Demacia Cup", "Worlds"],
    optionalRegions: ["First Stand", "MSI", "EWC", "Demacia Cup", "Worlds"],
    regionLabels: { LCS: "LCS", LEC: "LEC", LCK: "LCK", LPL: "LPL", LCP: "LCP", CBLOL: "CBLOL", TCL: "TCL",
                    "First Stand": "First Stand", MSI: "MSI", EWC: "EWC", "Demacia Cup": "Demacia Cup", Worlds: "Worlds" },
    fallbackRegions: FALLBACK_REGIONS_LOL,
  },
  valorant: {
    label: "Valorant",
    dataUrl: DATA_URL_VALORANT,
    // Champions is last deliberately: switching game selects regionList[0],
    // and that entry is empty until the scraper has run against the event,
    // so leading with it would land people on a blank view.
    regionList: ["VCT Americas", "VCT EMEA", "VCT Pacific", "VCT China", "VCT Masters", "VCT Champions"],
    optionalRegions: ["VCT Masters", "VCT Champions"],
    regionLabels: { "VCT Champions": "Champions", "VCT Masters": "Masters", "VCT Americas": "Americas", "VCT EMEA": "EMEA", "VCT Pacific": "Pacific", "VCT China": "China" },
    fallbackRegions: FALLBACK_REGIONS_VALORANT,
  },
  cs2: {
    label: "CS2",
    dataUrl: DATA_URL_CS2,
    // CS2 doesn't have franchised regions the way LCS/VCT do — it's an
    // individually-ranked global scene, tournament-based rather than
    // league-based. One pseudo-region tracking a curated list of
    // currently top-ranked teams (see scrape_cs2.py's TRACKED_TEAMS)
    // stands in for a real region here.
    regionList: ["CS2"],
    regionLabels: { CS2: "Top Teams" },
    fallbackRegions: FALLBACK_REGIONS_CS2,
  },
  dota2: {
    label: "Dota 2",
    dataUrl: DATA_URL_DOTA,
    // Global like CS2: tier 1 and 2 pro series (OpenDota league tiers
    // "premium" and "professional") in one region. OpenDota has no
    // schedule, so fixtures come from the posted board
    // (scripts/infer_fixtures.py dota2).
    regionList: ["Dota 2"],
    regionLabels: { "Dota 2": "Pro Teams" },
    fallbackRegions: FALLBACK_REGIONS_DOTA,
  },
};
const GAME_LIST = Object.keys(GAMES);

/* ============================================================
   STAT TYPES — the model can project kills, deaths, or assists.
   Each has a different natural "opponent adjustment" direction:
   a player's KILLS scale with the opponent's leakiness (their
   deaths/game); a player's DEATHS scale with the opponent's own
   kill power (their kills/game) — the opposite basis. ASSISTS
   follow kills' direction, since they come from the same team
   kill-events. Kill-participation is a meaningful multiplier for
   kills/assists (both are "kill events") but doesn't mean much
   for deaths, so it's skipped there.
   ============================================================ */

const STAT_TYPES = {
  // `singular` exists for prose ("weighted kill projections"), where the
  // plural label reads as a typo.
  //
  // `games` lists the games that RECORD the stat. Headshots are a CS2
  // field and nothing else carries them, so offering the tab everywhere
  // would produce a page of blanks — every projection would find no rate,
  // return null, and render as an absent number with no explanation. The
  // selector reads this and only shows a stat the current game can
  // actually answer.
  kills: { key: "k", label: "Kills", singular: "kill", oppBasis: "d", useKP: true, laneSpecific: true },
  deaths: { key: "d", label: "Deaths", singular: "death", oppBasis: "k", useKP: false, laneSpecific: true },
  assists: { key: "a", label: "Assists", singular: "assist", oppBasis: "d", useKP: true, laneSpecific: false },
  headshots: { key: "hs", label: "Headshots", singular: "headshot", oppBasis: "d",
               useKP: false, laneSpecific: false, games: ["cs2"] },
};

function statsForGame(game) {
  return Object.entries(STAT_TYPES).filter(([, cfg]) => !cfg.games || cfg.games.includes(game));
}

/* How many lines the provider is posting on each stat, right now.

   The selector offered four stats equally and the market is nothing
   like that. Across every line this app has recorded: CS2 kills 736,
   CS2 headshots 592, Valorant kills 151, LoL kills 35 -- and deaths and
   assists, both first-class in the model, four lines between them,
   ever. So two of the four tabs led to an empty board every time, and
   headshots -- 39% of the market -- sat behind a tab nobody had a
   reason to press.

   Counted from the live board rather than hardcoded, so it follows the
   provider instead of a comment that goes stale. */
function postedLineCounts(propsData, game) {
  const out = {};
  const byPlayer = (propsData && propsData.props && propsData.props[game]) || {};
  for (const lines of Object.values(byPlayer)) {
    for (const line of lines || []) {
      // Only lines still open: "Kills 230" over a board whose matches have
      // all been played promised 230 lines and showed none.
      if (line && line.stat && propIsLive(line)) out[line.stat] = (out[line.stat] || 0) + 1;
    }
  }
  return out;
}

/* The stats worth offering for this game: the ones with lines on the
   board, plus whichever is selected.

   The selected one is always kept so the tab a reader is standing on
   never disappears underneath them. With no board loaded at all this
   returns everything, which is the old behaviour and the right
   fallback -- an absent props.json is not evidence that a stat has no
   market. */
function offeredStats(game, propsData, selected) {
  const all = statsForGame(game);
  const counts = postedLineCounts(propsData, game);
  if (!Object.keys(counts).length) return all.map(([key, cfg]) => [key, cfg, null]);
  const offered = all.filter(([key]) => counts[key] > 0 || key === selected);
  return (offered.length ? offered : all).map(([key, cfg]) => [key, cfg, counts[key] || 0]);
}

/* ============================================================
   MODEL — all functions take `teams` explicitly since it can now
   come from a live fetch instead of the module-level fallback.
   ============================================================ */

/* The kill-participation baseline this multiplier measures a player
   against, derived from the players actually in the data rather than
   hardcoded.

   It used to be the literal 66, which is a LEAGUE OF LEGENDS number: LoL
   kill participation runs ~66% because assists are plentiful and most
   kills involve two or three players. CS2 and Valorant score the same
   field on a completely different scale — their rostered medians are
   26.4% and 27.7%, and their HIGHEST players reach 39.7% and 35.1%.
   Against a baseline of 66, therefore, no CS2 or Valorant player could
   ever score above 1.0: `relative` topped out around 0.6, and what was
   meant as a two-sided "is this player above or below typical" became a
   one-sided haircut applied to literally every projection in both games.

   That is not a rounding error. Measured on the point-in-time backtest
   (scripts/dev/diagnose_calibration.py), CS2 kills predicted 0.939x the
   actual and CS2/Valorant assists 0.944x/0.953x, while LoL — the game
   the constant was right for — sat at 0.999x. A flat ~6% under-prediction
   on one game is invisible in MAE, which is what every weight here was
   tuned against, and it does not stay invisible once a projection is
   placed next to a posted line: it recommends the under on every single
   player, which looks like a signal and is really a ruler with the wrong
   zero. That is exactly how it was found.

   Deriving it from the roster fixes all three games at once and cannot
   go stale the way a literal does. Using the MEAN (not the median) is
   the deliberate choice: it is what makes the average player's
   multiplier land on 1.0, which is precisely the property that keeps the
   layer calibration-neutral.

   Note on leakage, stated rather than hidden: cur.kp is a whole-season
   snapshot with no point-in-time filtering, so a league average over it
   is a season-wide figure too. That is not a NEW leak — kpMultiplier
   already read the same unfiltered field for the player's own rate — and
   a league-wide aggregate is far more dilute than a per-player one. It
   should still be rebuilt point-in-time when cur.kp is. */
const LEAGUE_AVG_KP_FALLBACK = 66; // only reached when no player carries a kp at all
const leagueAvgKPCache = new WeakMap();
function leagueAvgKP(teams) {
  if (!teams || typeof teams !== "object") return LEAGUE_AVG_KP_FALLBACK;
  if (leagueAvgKPCache.has(teams)) return leagueAvgKPCache.get(teams);
  let sum = 0, n = 0;
  for (const entry of Object.values(teams)) {
    for (const p of (entry && entry.players) || []) {
      const kp = p && p.cur && p.cur.kp;
      if (typeof kp === "number" && kp > 0) { sum += kp; n++; }  // 0 is the not-computed sentinel, same as below
    }
  }
  const avg = n > 0 ? sum / n : LEAGUE_AVG_KP_FALLBACK;
  leagueAvgKPCache.set(teams, avg);
  return avg;
}

const KP_SHRINK = 4; // prior matches at which a player's own KP is worth as
                     // much as the league's. Their per-match sample is thin
                     // (median 2 in CS2) and unshrunk it errs by 3.86pp
                     // against 3.32pp shrunk.

/* One match's kill participation, as a percentage.

   kp_numerator is exactly k + a on all 1414 CS2 rows that carry it, so the
   same figure is derivable for LoL and Valorant, which record neither.
   kp_denominator is preferred where present because it is the team's kills
   WHILE THAT PLAYER PLAYED — it genuinely differs between players on a side
   that used a substitute — and falls back to the side's own total. */
function matchKP(match, team, playerName) {
  const raw = ((match.actual || {})[team] || {})[playerName];
  if (!raw || typeof raw !== "object") return null;
  const den = raw.kp_denominator || teamTotal(match, team, "k");
  if (!den) return null;
  let num = raw.kp_numerator;
  if (num === undefined || num === null) {
    if (raw.k === undefined || raw.k === null || raw.a === undefined || raw.a === null) return null;
    num = raw.k + raw.a;
  }
  return (100 * num) / den;
}

/* Recency-weighted KP from matches before the cutoff, shrunk to the league.

   This used to read player.cur.kp, a WHOLE-SEASON figure with no cutoff
   awareness, so a backtest of a match in May was handed a kill
   participation partly built from games played in August. Measured against
   its own leave-one-out version, that leak was worth 0.66pp — about a
   quarter of the estimator's apparent accuracy, and all of the kp layer's
   apparent value. See the weight table for what happened when it was
   removed. */
function pointInTimeKP(pastMatches, teams, team, playerName, cutoffDate) {
  const values = [];
  for (const m of priorMatches(pastMatches, team, cutoffDate)) {
    const v = matchKP(m, team, playerName);
    if (v !== null) values.push(v);
  }
  if (!values.length) return null;
  let rate = decayedMean(values);
  const league = leagueAvgKP(teams);
  if (league) {
    const w = values.length / (values.length + KP_SHRINK);
    rate = w * rate + (1 - w) * league;
  }
  return rate;
}

function kpMultiplier(player, historyWeight, kpStrength, teams, pastMatches, team, cutoffDate) {
  if (!kpStrength) return 1;
  const league = leagueAvgKP(teams);
  let kp = null;
  if (pastMatches && team) kp = pointInTimeKP(pastMatches, teams, team, player.name, cutoffDate);
  if (kp === null) {
    // No prior appearances to build one from. The season figure is all
    // that is left, and in the live path (cutoffDate null) it is
    // legitimately everything-so-far rather than a look at the future.
    const curKP = player.cur.kp;
    if (!curKP) return 1;
    const histKP = player.hist ? player.hist.kp : curKP;
    kp = historyWeight * histKP + (1 - historyWeight) * curKP;
  }
  return 1 + kpStrength * (kp / league - 1);
}

function opponentMultiplier(teams, opponentTeam, oppStrength, oppBasisKey) {
  const oppStat = teamStatPerGame(teams, opponentTeam, oppBasisKey);
  // Neutral when the opponent is unknown, on the same reasoning the
  // lane-specific path already uses above: no adjustment beats an invented
  // one. The projection is then a neutral-opponent estimate, and anything
  // showing it says so rather than passing it off as fully adjusted.
  if (oppStat === null) return 1;
  const ratio = oppStat / leagueAvgStat(teams, oppBasisKey);
  return 1 + oppStrength * (ratio - 1);
}

/* How many maps a stored match's `actual` totals actually cover.

   Every reader of this used to default to 2, and for CS2 that default
   was simply wrong: the scraper has never written maps_counted -- it
   writes `games` -- so a Bo1 was read as two maps everywhere. 50 of 699
   committed CS2 matches are Bo1s, and each one was compared against a
   two-map projection in the backtest and folded into its players' rates
   at half its real per-map value. It is the single largest source of the
   "model runs high on CS2" reading: the days that spike hardest are the
   days with the most Bo1s, and the spike shows up on kills and deaths
   together (correlation 0.87), which is the signature of a map-count
   mismatch rather than a level bias.

   LoL records maps_counted properly and is unaffected. Valorant's
   `games` is fixed at 2 by construction, so it reads the same either
   way. */
function mapsCountedFor(match) {
  const recorded = (match && typeof match.maps_counted === "number" && match.maps_counted > 0)
    ? match.maps_counted
    : (match && typeof match.games === "number" && match.games > 0 ? match.games : null);
  return recorded === null ? 2 : recorded;
}

function getActualStat(match, team, playerName, statKey) {
  const raw = match.actual && match.actual[team] && match.actual[team][playerName];
  if (raw === undefined) return undefined;
  if (typeof raw === "number") return statKey === "k" ? raw : null; // legacy kills-only format
  return raw[statKey];
}

/* ============================================================
   PATCH AWARENESS — an off-patch match gets an extra weight
   discount on top of recency decay, since a kill rate from two
   patches ago may reflect a meta that no longer exists. Patch
   strings look like "16.16" — compared numerically (major, minor),
   not as plain strings, since "16.9" > "16.10" alphabetically but
   isn't chronologically.
   ============================================================ */

function parsePatch(patchStr) {
  if (!patchStr) return null;
  const m = /^(\d+)\.(\d+)/.exec(patchStr);
  if (!m) return null;
  return [parseInt(m[1], 10), parseInt(m[2], 10)];
}

function comparePatch(a, b) {
  if (!a || !b) return 0;
  return a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1];
}

function latestPatch(pastMatches, cutoffDate) {
  let best = null;
  for (const m of pastMatches) {
    if (cutoffDate !== null && (!m.date || m.date >= cutoffDate)) continue;
    const p = parsePatch(m.patch);
    if (p && (!best || comparePatch(p, best) > 0)) best = p;
  }
  return best;
}

/* ============================================================
   RECENCY-WEIGHTED RATE — replaces a flat season average with an
   exponential decay by match recency, so a hot streak or a roster
   swap shows up faster than waiting for a whole season of games to
   dilute it. cutoffDate=null means "use every completed match in
   the split" (for live Future-tab projections); a real date means
   "only matches strictly before this one" (for point-in-time Past
   Results backtesting) — same function, same decay logic, either way.

   halfLife is in MATCHES (not individual games) since that's the
   granularity pastMatches stores — each entry is already a game-1
   + game-2 combined total, not two separate rows. A halfLife of 20+
   is treated as "off" (flat average) since decay is negligible over
   a realistic split length at that point.

   referencePatch + patchDiscount layer an additional weight penalty
   on top of recency decay for any match not on the reference patch.
   referencePatch is passed in rather than always computed as "the
   true latest patch" because for point-in-time backtesting, the
   relevant reference is the patch the match being predicted was
   played on — not today's real-world patch, which would leak
   future information into a backtest of an old match.
   ============================================================ */

function recencyWeightedRate(pastMatches, team, playerName, statKey, cutoffDate, halfLife, referencePatch, patchDiscount) {
  const entries = [];
  for (const m of pastMatches) {
    if (cutoffDate !== null && (!m.date || m.date >= cutoffDate)) continue;
    if (!m.actual || !(m.teamA === team || m.teamB === team) || !m.actual[team]) continue;
    const val = getActualStat(m, team, playerName, statKey);
    if (val === undefined || val === null) continue; // didn't play, or legacy data missing this stat
    // maps carries the series' real map count so the weighted per-game
    // rate divides by what the total actually covers. A Bo5 sums 3 maps
    // but a fixed 2 would divide it by 2, inflating that player's rate.
    entries.push({ date: m.date || "", val, patch: parsePatch(m.patch), maps: mapsCountedFor(m) });
  }
  if (entries.length === 0) return { rate: null, games: 0 };
  entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)); // oldest first
  const n = entries.length;
  const flat = halfLife >= 20;
  let weightedSum = 0, weightedGames = 0, totalMaps = 0;
  entries.forEach((e, idx) => {
    const matchesAgo = (n - 1) - idx; // 0 = most recent match
    let weight = flat ? 1 : Math.pow(0.5, matchesAgo / halfLife);
    if (referencePatch && e.patch && comparePatch(e.patch, referencePatch) !== 0) {
      weight *= (1 - patchDiscount);
    }
    weightedSum += e.val * weight;
    weightedGames += e.maps * weight;
    totalMaps += e.maps;
  });
  // games is the prior-map count used for cold-start detection, so it
  // has to reflect real maps too rather than assuming 2 per match.
  return { rate: weightedGames > 0 ? weightedSum / weightedGames : null, games: totalMaps };
}

/* ============================================================
   TEAM-SHARE TIER — a second opinion built from a different quantity
   ============================================================
   Everything above predicts a player's kills per map directly. This
   predicts their SHARE of their own team's kills, and multiplies it by
   how many kills a map in this league tends to produce. The two are
   blended by the `share` weight, exactly as `career` is blended.

   They really are two quantities. In CS2 the coefficient of variation of
   a player's raw series kills averages 0.235; of their share of the team
   total, 0.160 — 32% steadier, and steadier for 111 of the 131 players
   with enough series to measure.

   The pace half is where the surprise is, and it decides the design.
   Correlation between a team's own recency-weighted history and its next
   match's per-map total (scripts/dev/experiment_kill_share.py):

       CS2  r = -0.037      Valorant  r = +0.016      LoL  r = +0.208

   CS2 and Valorant team pace is NOISE — a team's own history predicts its
   next pace no better than a coin. The likely mechanism in CS2 is that
   being better shortens the map rather than raising the kill count: a
   13-4 has fewer rounds, so fewer kills to go round, and the two effects
   cancel. Hence the pace term here is the LEAGUE average and not the
   team's own; measured as a replacement, using the team's own realised
   history was 16-26% WORSE than the shipped model where the league
   version was better. It is also why LoL takes none of this tier — at
   r = +0.208 its pace is a real signal, and its opponent weight already
   captures it.

   An oracle variant fed the real team total it is predicting scores -19%
   on CS2 kills and -51% on CS2 deaths. That headroom is NOT reachable —
   it is the value of knowing the noise — but it does say where the
   remaining error lives, and that deaths are much the most pace-driven
   of the three stats. The adopted weights follow exactly that shape. */
const SHARE_HALF_LIFE = 6; // matches. Swept 2..999: moves OOS MAE by under
                           // 0.4pp on every adopted combination and never
                           // changes a fold count, so it is pinned rather
                           // than tuned — one more slider would be inviting
                           // an overfit to nothing.

function teamTotal(match, team, statKey) {
  // Returns null below five players so a partially-recorded side cannot
  // masquerade as a low-scoring team. Reproduces CS2's own
  // kp_denominator exactly on all 282 team-sides that carry one.
  const side = (match.actual || {})[team];
  if (!side) return null;
  let total = 0, seen = 0;
  for (const raw of Object.values(side)) {
    if (raw && typeof raw === "object") {
      if (raw[statKey] !== undefined && raw[statKey] !== null) { total += raw[statKey]; seen++; }
    } else if (typeof raw === "number" && statKey === "k") { total += raw; seen++; }
  }
  return seen >= 5 ? total : null;
}

/* Each team's completed matches, sorted once per match list rather than
   filtered and sorted out of the whole list on every call: the Parlays and
   Record tabs project every graded line at its own cutoff, and this was a
   full scan plus a sort per team per line. Filtering a stably sorted list
   keeps the order a stable sort of the filtered one would give, so the
   result is the same array, in the same order, as before. */
const teamMatchesCache = new WeakMap();
function sortedTeamMatches(pastMatches, team) {
  let byTeam = teamMatchesCache.get(pastMatches);
  if (!byTeam) {
    byTeam = new Map();
    for (const m of pastMatches) {
      if (!m.actual) continue;
      for (const t of m.teamA === m.teamB ? [m.teamA] : [m.teamA, m.teamB]) {
        if (!byTeam.has(t)) byTeam.set(t, []);
        byTeam.get(t).push(m);
      }
    }
    for (const list of byTeam.values()) {
      list.sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : (a.date || "") > (b.date || "") ? 1 : 0));
    }
    teamMatchesCache.set(pastMatches, byTeam);
  }
  return byTeam.get(team) || [];
}

function priorMatches(pastMatches, team, cutoffDate) {
  const all = sortedTeamMatches(pastMatches, team);
  if (cutoffDate === null || cutoffDate === undefined) return all.slice();
  return all.filter((m) => m.date && m.date < cutoffDate);
}

function decayedMean(values) {
  const n = values.length;
  if (!n) return null;
  let sum = 0, weight = 0;
  values.forEach((v, i) => {
    const w = Math.pow(0.5, (n - 1 - i) / SHARE_HALF_LIFE);
    sum += v * w; weight += w;
  });
  return weight > 0 ? sum / weight : null;
}

/* Scanning every region team's whole season, per player, per render is
   the one genuinely expensive thing here, so both halves are cached on
   the pastMatches object — replaced wholesale when a fetch lands, so a
   stale entry cannot outlive the data it came from. */
const shareTierCache = new WeakMap();
function tierCache(pastMatches, bucket) {
  let byBucket = shareTierCache.get(pastMatches);
  if (!byBucket) { byBucket = {}; shareTierCache.set(pastMatches, byBucket); }
  if (!byBucket[bucket]) byBucket[bucket] = new Map();
  return byBucket[bucket];
}

function shareRate(pastMatches, team, playerName, statKey, cutoffDate) {
  const cache = tierCache(pastMatches, "share");
  const key = `${team}|${playerName}|${statKey}|${cutoffDate || ""}`;
  if (cache.has(key)) return cache.get(key);
  const values = [];
  for (const m of priorMatches(pastMatches, team, cutoffDate)) {
    const got = getActualStat(m, team, playerName, statKey);
    if (got === undefined || got === null) continue;
    const total = teamTotal(m, team, statKey);
    if (!total) continue;
    values.push(got / total);
  }
  const rate = decayedMean(values);
  cache.set(key, rate);
  return rate;
}

/* Each team's own recency-weighted pace, averaged with weight on the maps
   behind it: the average team a player actually meets, not the average
   team on the list.

   It used to weight every team equally, so a team that plays often would
   not drag the figure toward its own pace. In a round-robin league that
   makes no difference, because every team plays about as often. In one big
   pool it does: Dota's 20 busiest teams ran 28.6 kills a map and the 121
   others 25.6, so the equal-weighted league sat 6% under the matches
   anyone was being projected in, and everything that pulls toward it
   (the shrink, the share tier, the opponent adjustments) pulled Dota low.
   The back-test had Dota kills at 0.948x actual, assists 0.953x. Weighted,
   0.987x and 0.997x, with every game's error moving by under 0.1%. The
   same weighting is applied to the opponent baselines below. Mirrored in
   scripts/dev/optimize_weights.py. */
function leaguePacePerMap(pastMatches, teams, statKey, cutoffDate) {
  const cache = tierCache(pastMatches, "pace");
  const key = `${statKey}|${cutoffDate || ""}`;
  if (cache.has(key)) return cache.get(key);
  let num = 0, den = 0;
  for (const team of Object.keys(teams || {})) {
    const values = [];
    let maps = 0;
    for (const m of priorMatches(pastMatches, team, cutoffDate)) {
      const total = teamTotal(m, team, statKey);
      if (!total) continue;
      values.push(total / mapsCountedFor(m));
      maps += mapsCountedFor(m);
    }
    const rate = decayedMean(values);
    if (rate !== null) { num += rate * maps; den += maps; }
  }
  const avg = den > 0 ? num / den : null;
  cache.set(key, avg);
  return avg;
}

/* Blends at the FINAL per-map figure, not into `base`. That is where it
   was measured: the tier is a second opinion on the whole prediction,
   opponent and kp multipliers included, rather than another input to one
   of them. Falls back to the unblended figure whenever the tier cannot be
   computed — a player with no prior appearances, a league with no
   completed matches — so a thin region degrades to today's behaviour
   instead of losing its projection. That fallback is not rare: it covers
   13% of Valorant rows and 24% of CS2's. */
function blendShareTier(perGame, weights, pastMatches, teams, team, playerName, statKey, cutoffDate) {
  const weight = weights.share || 0;
  if (!weight) return { perGame, shareTier: null };
  const share = shareRate(pastMatches, team, playerName, statKey, cutoffDate);
  if (share === null) return { perGame, shareTier: null };
  const pace = leaguePacePerMap(pastMatches, teams, statKey, cutoffDate);
  if (!pace) return { perGame, shareTier: null };
  const shareTier = share * pace;
  return { perGame: (1 - weight) * perGame + weight * shareTier, shareTier, sharePct: share };
}

/* ============================================================
   THIN-SAMPLE SHRINKAGE
   ============================================================
   A player with three maps on record got a rate computed from three
   maps, trusted exactly as much as one built from sixty. Bucketing every
   backtest prediction by how many prior maps the player had says what
   that costs:

       Valorant kills   0-5 maps: MAE 6.77   5-15: 5.89   15-30: 5.95
       CS2 kills        0-5 maps: MAE 6.67   5-15: 5.89   15-30: 5.34

   and those thin buckets are not a fringe — 34% of Valorant rows and 50%
   of CS2's. LoL never shows it, because a LoL player arrives with a
   career baseline and a previous split behind them. Valorant has
   neither: no career scraper exists for it and hist is null, so a new
   player's rate there is three maps and nothing else.

   So the estimate is pulled toward the league's average player by
   n / (n + k) — the standard empirical-Bayes weight. No pull once a
   player has a real sample; most of the way to the prior when they have
   none. k is per game and stat because it is the sample size at which a
   player's own rate becomes worth as much as the league's, and that is
   not the same number in a game that has career data as in one that does
   not. Measured out-of-sample; HARMFUL in LoL at every k tried (+0.45%
   to +11.22% on kills), which is why LoL ships 0. */
const ROSTER_SIZE = 5; // players per side, in all three games. Asserted
                       // against every recorded side in every dataset by
                       // tests/model_tiers.test.mjs, rather than assumed
                       // to stay true.

function leaguePlayerRate(pastMatches, teams, statKey, cutoffDate) {
  const pace = leaguePacePerMap(pastMatches, teams, statKey, cutoffDate);
  return pace ? pace / ROSTER_SIZE : null;
}

/* Applied to the FINAL per-map figure, after the opponent, kp and share
   layers, because that is the number actually being trusted and where
   this was measured. Falls through unchanged when there is no league to
   compare against. */
/* A position's pooled share of its team's output, from matches before the
   cutoff: every rostered player holding that role, their stat over their
   team's total, summed then divided. Null when the role is unknown or has
   no history yet. Feeds the shrink prior below. */
function positionShare(pastMatches, teams, role, statKey, cutoffDate) {
  if (!role) return null;
  const cache = tierCache(pastMatches, "position");
  const key = `${role}|${statKey}|${cutoffDate || ""}`;
  if (cache.has(key)) return cache.get(key);
  let num = 0, den = 0;
  for (const team of Object.keys(teams || {})) {
    for (const p of teams[team].players || []) {
      if (p.role !== role) continue;
      for (const m of priorMatches(pastMatches, team, cutoffDate)) {
        const got = getActualStat(m, team, p.name, statKey);
        if (got === undefined || got === null) continue;
        const total = teamTotal(m, team, statKey);
        if (!total) continue;
        num += got; den += total;
      }
    }
  }
  const share = den > 0 ? num / den : null;
  cache.set(key, share);
  return share;
}

/* The shrink target is the player's POSITION, not the league's average
   player, when the roster says what position that is. Shrinking a Dota
   carry and a hard support toward the same number flattened them: with
   shrink on, position 1 out-killed its projection by 14% and position 5
   fell 17% short (2026-10-22, 3,415 player-series), while the same
   projections without shrink sat within 5% everywhere. CS2/Valorant
   rosters carry no role, so this reaches Dota and League. Mirrored in scripts/dev/optimize_weights.py. */
function shrinkToPrior(perGame, weights, priorGames, pastMatches, teams, statKey, cutoffDate, role, otherRecord) {
  const k = weights.shrink || 0;
  if (!k) return { perGame, shrunkTo: null };
  const share = positionShare(pastMatches, teams, role, statKey, cutoffDate);
  const pace = share !== null ? leaguePacePerMap(pastMatches, teams, statKey, cutoffDate) : null;
  const prior = share !== null && pace ? pace * share : leaguePlayerRate(pastMatches, teams, statKey, cutoffDate);
  if (!prior) return { perGame, shrunkTo: null };
  // shrinkMax caps the pull when another record of the player (career or
  // prior split) exists: someone who changed team last week has no games
  // there, and is not an unknown.
  const cap = otherRecord && typeof weights.shrinkMax === "number" ? weights.shrinkMax : 1;
  const w = Math.max(priorGames / (priorGames + k), 1 - cap);
  return { perGame: w * perGame + (1 - w) * prior, shrunkTo: prior, shrinkPull: 1 - w };
}

function project(teams, pastMatches, player, team, opponentTeam, games, weights, statType) {
  const cfg = STAT_TYPES[statType];
  const refPatch = latestPatch(pastMatches, null);
  const weighted = recencyWeightedRate(pastMatches, team, player.name, cfg.key, null, weights.recencyHalfLife, refPatch, weights.patchDiscount);
  // A player can have no rate for this stat at all — headshots are
  // recorded only for CS2, and only from the run that started capturing
  // them. Reading a missing key here produced undefined, which then made
  // every downstream multiplication NaN and rendered as a blank number
  // rather than an absent one. Null propagates instead, and callers
  // already know how to skip a null projection.
  const curFallback = player.cur ? player.cur[cfg.key] : undefined;
  const curRate = weighted.rate !== null ? weighted.rate
                : (typeof curFallback === "number" ? curFallback : null);
  if (curRate === null) return null;
  // The prior split can lack one stat (LoL has no headshots); undefined here
  // would turn the whole projection into NaN.
  const histRate = player.hist && typeof player.hist[cfg.key] === "number" ? player.hist[cfg.key] : null;
  const recentFormRate = histRate !== null ? weights.history * histRate + (1 - weights.history) * curRate : curRate;
  const { base, careerRate } = applyCareerTier(recentFormRate, player, weights, cfg, null);
  const oppMult = resolveOpponentMultiplier(teams, pastMatches, player, opponentTeam, weights.opponent, cfg, null);
  const kpMult = cfg.useKP ? kpMultiplier(player, weights.history, weights.kp, teams, pastMatches, team, null) : 1;
  const classMult = classGapMultiplier(teams, team, opponentTeam, cfg);
  const paceMult = eventPaceMultiplier(teams, team, opponentTeam, cfg);
  const blended = blendShareTier(base * oppMult * kpMult * classMult * paceMult, weights, pastMatches, teams,
                                 team, player.name, cfg.key, null);
  const shrunk = shrinkToPrior(blended.perGame, weights, weighted.games || 0, pastMatches,
                               teams, cfg.key, null, player.role, careerRate != null || histRate !== null);
  const anchored = anchorToCareer(shrunk.perGame, weights, player, pastMatches, teams, cfg.key, null);
  const strengthMult = strengthMultiplier(pastMatches, team, opponentTeam, weights.strength, cfg.key, null);
  const perGame = anchored.perGame * strengthMult;
  const priorGames = weighted.games || 0;
  return { base, recentFormRate, careerRate, careerWeight: weights.career, oppMult, kpMult, classMult, paceMult,
           strengthMult, anchorRate: anchored.anchorRate, anchorWeight: weights.anchor || 0,
           shareTier: blended.shareTier, sharePct: blended.sharePct, shareWeight: weights.share || 0,
           shrunkTo: shrunk.shrunkTo, shrinkPull: shrunk.shrinkPull, priorGames,
           evidenceGames: evidenceGamesFor(player, weights, careerRate, priorGames),
           perGame, total: perGame * games };
}

// Career tier — a prior derived from scripts/scrape_career.py, blended
// on TOP of the existing recent-form/split-history base, using its own
// independent weight rather than forcing a 3-way sum-to-1 average —
// consistent with how patchDiscount/kp are already separate
// multiplicative layers rather than folded into one blend. Shared by
// both project() (live) and projectPointInTime() (backtesting) so they
// never drift apart, mirroring scripts/optimize_weights.py's Python
// version of the same logic exactly. Falls back cleanly (base
// unchanged) when a player has no career data yet — rookies, or any
// game/region career history hasn't been built for (Valorant/CS2 don't
// have their own career scraper yet).
//
// IMPORTANT, measured finding — this is NOT genuine multi-season
// history in practice: a real backtest (scripts/sweep_season_half_life.py)
// found the optimal season-decay rate so aggressive (half_life=0.05)
// that "career" ends up nearly identical to the player's CURRENT season
// alone (confirmed via direct sample comparison, diffs ~0.00-0.03).
// The real, honest reason this weight still measurably helps is most
// likely that it's an independently-sourced current-season measurement
// (gol.gg's own canonical player pages) layered on top of the app's
// separate in-house current-season tracking — noise reduction /
// coverage improvement, not real cross-season trend-capturing. Worth
// knowing before assuming this reflects a player's multi-year career.
// CS2's career data is point-in-time computed here, from raw per-game
// history (player.career_games), not a static pre-decayed number — a
// real, confirmed leakage bug found that a single "career" snapshot
// computed once at scrape time ("most recent N games as of right now")
// let a historical backtest prediction be fed a career number partly
// built from games that hadn't happened yet as of that prediction's own
// date, producing a misleadingly perfect-looking career:1.0 in a real
// backtest. LoL still uses a static player.career field for now (its own
// leakage risk is smaller in practice — a whole-season aggregate dilutes
// any single prediction's overlap — but isn't architecturally immune to
// the same issue; worth applying this same fix there once CS2's is
// validated).
/* 180, matching scrape_cs2_career.py's DAY_HALF_LIFE and the Python port
   in optimize_weights.py. This read 60 — the value that constant held
   BEFORE scripts/sweep_cs2_day_half_life.py measured it — while both of
   the others moved to 180 and this one did not, each carrying a comment
   claiming it matched the scraper. Only two of the three did.

   The accuracy cost was small, as the sweep predicted it would be: that
   note records MAE moving under 0.3% across every candidate from 3 days
   to 36500, because MATCHES_PER_PLAYER already caps career history at a
   median of 44 games and over a window that short any half-life past ~45
   days is nearly a flat average. The parity cost was not small. Career
   carries 15-25% of CS2's accuracy, so for as long as these disagreed,
   every CS2 weight tuned in Python was tuned against a decay curve the
   app did not use. Found by diffing the two ports row by row, which is
   the only way this kind of drift ever shows up. */
const CS2_CAREER_DAY_HALF_LIFE = 180;
function pointInTimeCS2CareerRate(player, statKey, cutoffDate, halfLife = CS2_CAREER_DAY_HALF_LIFE, prior = null) {
  const games = player.career_games || [];
  const cutoffMs = cutoffDate ? new Date(cutoffDate).getTime() : Date.now();
  const eligible = games.filter((g) => g.date && new Date(g.date).getTime() < cutoffMs);
  if (!eligible.length) return null;
  let totalWeight = 0;
  let weighted = 0;
  for (const g of eligible) {
    // Whole days, floored. career_games carry a full timestamp
    // (2026-09-20T17:09:20+00:00) while match dates are bare days, so
    // this difference is real rather than theoretical — and both
    // scrape_cs2_career.py's decayed_baseline() and the Python port use
    // timedelta.days, which truncates. Fractional days here made this
    // the only remaining disagreement between the two ports once the
    // half-life was fixed.
    // A game that does not RECORD this stat is skipped, not counted as
    // zero. `|| 0` folded "bo3.gg has no headshot figure for this map"
    // into "this player got no headshots", which is the same fake-zero
    // failure scrape_cs2_career.py documents at length for k/d/a -- a
    // handful of them in a player's most recent games, where the decay
    // weight is heaviest, dragged whole projections down and reached a
    // user as systematic under-prediction.
    //
    // It never bit for k/d/a because the scraper drops a game missing
    // any of them. It bites the moment a stat is captured for SOME
    // games and not others, which is exactly what a newly added field
    // looks like while the career cache fills.
    const value = g[statKey];
    if (typeof value !== "number") continue;
    const daysAgo = Math.max(0, Math.floor((cutoffMs - new Date(g.date).getTime()) / 86400000));
    const weight = Math.pow(0.5, daysAgo / halfLife);
    totalWeight += weight;
    weighted += value * weight;
  }
  if (!(totalWeight > 0)) return null;
  if (prior !== null) { weighted += ANCHOR_PRIOR_MAPS * prior; totalWeight += ANCHOR_PRIOR_MAPS; }
  return weighted / totalWeight;
}

/* TEAM STRENGTH. An Elo rating per team, map by map, from the matches on
   file. A favourite's players kill and assist more and die less, which the
   opponent layer (how much a team concedes) does not say. A day is one batch
   rated from the ratings before it, so a same-day result cannot leak and
   match order cannot matter. Mirrored in scripts/dev/optimize_weights.py;
   measured by scripts/dev/strength_backtest.py. */
const RATING_K = 48;
function teamRatings(pastMatches) {
  const cache = tierCache(pastMatches, "ratings");
  if (cache.has("all")) return cache.get("all");
  const byDay = new Map();
  for (const m of pastMatches) {
    const score = /^(\d+)-(\d+)$/.exec(m.score || "");
    if (!m.date || !score) continue;
    if (!byDay.has(m.date)) byDay.set(m.date, []);
    byDay.get(m.date).push([m.teamA, m.teamB, Number(score[1]), Number(score[2])]);
  }
  const now = new Map();
  const at = (t) => now.get(t) || 0;
  const out = [];
  for (const day of [...byDay.keys()].sort()) {
    out.push([day, new Map(now)]);
    const moved = new Map();
    for (const [a, b, won, lost] of byDay.get(day)) {
      const expected = 1 / (1 + Math.pow(10, (at(b) - at(a)) / 400));
      const delta = RATING_K * (won - (won + lost) * expected);
      moved.set(a, (moved.get(a) || 0) + delta);
      moved.set(b, (moved.get(b) || 0) - delta);
    }
    for (const [t, d] of moved) now.set(t, at(t) + d);
  }
  out.push([null, now]);
  cache.set("all", out);
  return out;
}

function strengthMultiplier(pastMatches, team, opponentTeam, strength, statKey, cutoffDate) {
  if (!strength || !pastMatches) return 1;
  const [, rated] = teamRatings(pastMatches).find(([day]) => day === null || (cutoffDate && day >= cutoffDate));
  // An opponent this pool has never rated (another league's) is unknown, not average.
  if (!rated.has(team) || !rated.has(opponentTeam)) return 1;
  const diff = (rated.get(team) - rated.get(opponentTeam)) / 400;
  return Math.exp((statKey === "d" ? -1 : 1) * strength * diff);
}

/* THE ANCHOR (CS2 kills and headshots). A player's average over the last
   year of dated games, held to the league's average player by a few maps,
   mixed into the finished figure: the other layers chase recent form
   further than it deserves. */
const ANCHOR_HALF_LIFE = 365;  // days
const ANCHOR_PRIOR_MAPS = 5;
function anchorToCareer(perGame, weights, player, pastMatches, teams, statKey, cutoffDate) {
  if (!weights.anchor || !player.career_games) return { perGame, anchorRate: null };
  const prior = leaguePlayerRate(pastMatches, teams, statKey, cutoffDate);
  const anchorRate = pointInTimeCS2CareerRate(player, statKey, cutoffDate, ANCHOR_HALF_LIFE, prior);
  if (anchorRate === null) return { perGame, anchorRate };
  return { perGame: weights.anchor * anchorRate + (1 - weights.anchor) * perGame, anchorRate };
}

/* ============================================================
   HOW MUCH EVIDENCE IS BEHIND A NUMBER

   A projection off 3 games and one off 40 print identically, and for
   anyone deciding what to bet that difference matters more than the
   last decimal place. These do not change any projection -- they
   describe one.

   The thresholds are measured, not chosen. scripts/dev/
   evidence_vs_accuracy.py buckets out-of-sample error by the evidence
   each row had when it was predicted, and the model's own accuracy
   turns sharply at eight games:

     evidence    valorant kills    cs2 headshots   (vs that stat's own MAE)
       0-1g          +12.1%              --
       2-3g           +5.3%           +10.9%
       4-6g           +3.6%            +7.8%
       6-8g           +0.0%            +0.4%
      8-12g           -5.2%            -7.0%
     12-20g           -3.2%           -13.4%

   So below four games the model is materially worse than its own
   average, four to eight is about average, and eight or more is
   consistently better. Those are the boundaries below. Re-run that
   script if the weights move -- a threshold inherited from a weight
   table it no longer matches is worse than none.
   ============================================================ */
const EVIDENCE_THIN = 4;
const EVIDENCE_SOLID = 8;

function careerGameCount(player) {
  // CS2 stores a per-game log; LoL stores an aggregate that carries its
  // own game count. Valorant has no career scraper, so it has neither
  // and falls through to match history alone -- which is correct, since
  // its career weight is zero everywhere.
  if (player.career_games) return player.career_games.length;
  if (player.career && typeof player.career.g === "number") return player.career.g;
  return 0;
}

/* Games of evidence behind one projection, weighted by the tier it
   actually leans on. CS2 kills is career 1.0, so its evidence is the
   career log rather than the match list -- a CS2 player with 6 matches
   on file and 46 career games is not a thin sample for kills, and
   counting only matches would understate it as badly as ignoring
   sample size altogether. Only counts the career log when the career
   tier actually fired: a player with no career data gets none of it. */
function evidenceGamesFor(player, weights, careerRate, priorGames) {
  const careerFired = careerRate != null && weights.career > 0;
  if (!careerFired) return priorGames;
  return weights.career * careerGameCount(player) + (1 - weights.career) * priorGames;
}

/* How much of a claimed edge actually materialises, by evidence.

   Ranking the board by raw edge size put the least-evidenced rows at the
   top, because a model with little to go on produces wilder numbers and
   wilder numbers are bigger disagreements with the line. The top of the
   list was therefore selecting for ignorance.

   These are measured by scripts/dev/edge_realization.py, which regresses
   how far a player actually landed from a typical player against how far
   the model said they would, inside each evidence bucket:

       slope = sum(claim * realised) / sum(claim^2)

   That slope is the fraction of a claimed deviation that shows up. Pooled
   over every game and stat, n-weighted, on 36,707 point-in-time rows:

       0-4g   0.52     8-12g   0.93
       4-8g   0.72      12+g   0.98

   Re-measured after CS2's shrink weights were corrected, which is what
   a calibration table has to be: the first reading here was 0.34 / 0.94,
   taken while CS2 projections were overstating their spread. Fixing the
   model absorbed most of that on its own, and a table left at the old
   numbers would have gone on discounting a fault that no longer existed.
   Re-run scripts/dev/edge_realization.py whenever the weights move.

   Smoothed to be non-decreasing (the raw 12-20g reading dips below 8-12g
   on sample composition) and capped at 1, because this may discount a
   claim and must never inflate one. */
const EDGE_REALIZATION = [
  { upTo: 4, factor: 0.52 },
  { upTo: 8, factor: 0.72 },
  { upTo: 12, factor: 0.93 },
  { upTo: Infinity, factor: 0.98 },
];

function edgeMultiplier(games) {
  // An unknown evidence count is treated as the worst case rather than
  // the best: a row that cannot say what it is built on should not
  // outrank one that can.
  if (typeof games !== "number" || !isFinite(games)) return EDGE_REALIZATION[0].factor;
  for (const band of EDGE_REALIZATION) {
    if (games < band.upTo) return band.factor;
  }
  return EDGE_REALIZATION[EDGE_REALIZATION.length - 1].factor;
}

/* How much of a shown edge against the LINE is real, per game and stat.

   EDGE_REALIZATION above asks how far a player lands from a typical
   player, and well-evidenced players land almost where the model says.
   The line knows that too. What a bet needs is the part of the model's
   opinion the line does not already have, and on the graded record that
   is much less than the board was showing:

       cell            slope   95%            walk-forward MAE
                                              line / as shown / x slope
       cs2 kills       0.35    0.11 to 0.56   5.266 / 5.344 / 5.255
       cs2 headshots   0.29    0.10 to 0.49   3.532 / 3.586 / 3.527
       valorant kills  -0.06   -0.64 to 0.47  5.425 / 5.570 / 5.430
       lol kills       0.72    0.15 to 1.33   3.340 / 3.207 / 3.247

   slope = sum(claim x realised) / sum(claim^2), claim = shown edge,
   realised = actual - line, clustered on the match. CS2's edges carry
   real information but about three times too much of it: at face value
   they lost to the line out of sample, and scaled by the slope they beat
   it. Valorant's carry none. LoL's interval includes 1 and scaling it
   made it worse, so it is left alone, as is every cell without enough
   graded props to say.

   Re-measured 2026-10-25, after event lines began to be scored on the
   event roster (modelRecord): CS2 kills 0.39, headshots 0.27, Valorant
   kills 0.25 (-0.17 to 0.62; scored on the Champions roster, its lines
   carry a little information after all), LoL still left whole.

   Applied only where the interval excludes 1 and the scaled edge beat the
   unscaled one out of sample, clamped to [0, 1] -- this may discount an
   edge and must never inflate one. Measured by
   scripts/dev/line_realization.py into scripts/dev/line_realization.json,
   and pinned to that file by tests/test_line_realization.py, so re-running
   the script after the weights move is what keeps this honest.

   Re-measured 2026-11-02 when the weekly drift check went red, on 2,662
   CS2 kills props (was 2,272): CS2 kills 0.27 (0.07 to 0.46), headshots
   0.25, Valorant 0.25, and Dota kills 0.17 now ships (-0.52 to 0.93 over
   120 props, too few for a walk-forward, so the interval alone decides).
   LoL is still left whole.

   Re-measured 2026-12-27 after the strength, role-pull and year-average
   layers: LoL kills now ships at 0.50 (0.08 to 0.97, scaled 2.878 against
   the line's 2.896 held out), CS2 kills 0.30, headshots 0.23, Dota 0.30. */
const LINE_REALIZATION = {
  cs2: { kills: 0.3, headshots: 0.23 },
  valorant: { kills: 0.25 },
  lol: { kills: 0.5 },
  dota2: { kills: 0.3 },
};

function scaleEdge(factor, edge) {
  return typeof edge === "number" && isFinite(edge) ? factor * edge : null;
}

/* Cells whose edge, as shown, beat the posted line on matches the
   measurement never saw (walk-forward error below the line's own): item 13
   of the 2026-11-01 upgrade list. Every other board says so at the top --
   Valorant's edges lost to the line held out (5.57 against 5.43), and Dota
   has too few graded lines to have been measured. Computed by
   tradeable_cells() in scripts/dev/line_realization.py and pinned to
   line_realization.json by tests/test_line_realization.py.

   CS2 kills left on 2026-11-02: cut to 0.27, its held-out error tied the
   line's (5.546 against 5.545), which is not beating it. It came back on
   2026-12-27 with the year-average layer: 5.500 against 5.510. */
const TRADEABLE_CELLS = {
  cs2: ["headshots", "kills"],
  lol: ["kills"],
};

function isTradeableCell(game, statType) {
  const stats = TRADEABLE_CELLS[game];
  return !!stats && stats.includes(statType);
}

function lineRealization(game, statType) {
  const byStat = LINE_REALIZATION[game];
  const v = byStat ? byStat[statType] : undefined;
  return typeof v === "number" && isFinite(v) ? v : 1;
}

/* The calibrated projection, then the edge from it -- not the edge
   scaled directly.

   Those are only the same when the line sits at the league average. The
   slope describes how far the model overstates a player's distance from
   a TYPICAL player, so the correction belongs to the projection; the
   edge is whatever that calibrated projection disagrees with the line
   by. Scaling the edge instead put the correction on the wrong
   quantity, and on the committed board it disagreed in sign with this
   on 5% of rows.

   `mean` is the league per-window rate. Without one there is nothing to
   calibrate toward, so the edge is returned untouched rather than
   guessed at. */
function adjustEdge(edge, games, projection, line, mean) {
  if (edge === null || typeof edge !== "number" || !isFinite(edge)) return null;
  if (typeof mean !== "number" || !isFinite(mean)
      || typeof projection !== "number" || typeof line !== "number") {
    return edge * edgeMultiplier(games);
  }
  return (mean + edgeMultiplier(games) * (projection - mean)) - line;
}

/* Evidence borrowed from another competition is not evidence about this
   one.

   A not-yet-started international event carries no completed matches of
   its own, so historyPool lends it the teams' home-region matches. That
   makes a projection possible, and the map count behind it looks large
   -- but every one of those maps was played somewhere else, against a
   different field.

   Measured on the board this was found on: all 78 Valorant lines were
   VCT Champions fixtures, our projections sat 0.48 kills below each
   player's own regional rate, and the market's lines sat 1.48 below.
   Something about a 16-team international field is priced in that
   regional form does not contain, and 73% of the board read OVER as a
   result.

   What that something is worth cannot be measured here: there are zero
   cross-region matches in any of the three games' data, so there is no
   international form to fit against. Inventing a step-up discount would
   be a number with nothing behind it. What IS defensible is declining to
   call these projections well-evidenced, which is what this does.

   The cap is a judgement, not a measurement -- one band below solid, so
   the board stops leading with them and the chip says so. It lifts on
   its own: the moment that event has completed matches of its own,
   borrowed() is false and the real count applies again. */
const EVIDENCE_BORROWED_CAP = EVIDENCE_SOLID - 1;

function historyIsBorrowed(regionData, teamName) {
  if (!regionData) return false;
  const teams = regionData.teams || {};
  // Per-team provenance, written by the scraper since lending became per
  // team. Authoritative for the whole region as soon as ANY team carries
  // it, because then the region-wide flag only means "some are".
  const anyPerTeam = Object.values(teams).some((t) => t && t.from_home_region);
  if (anyPerTeam) return !!(teamName && teams[teamName] && teams[teamName].from_home_region);
  // Older files carry only the region-wide flag, which was all-or-nothing.
  return !!(regionData.rosters_from_home_regions
            && !(regionData.past_matches || []).length);
}

function effectiveEvidence(games, borrowed) {
  if (typeof games !== "number" || !isFinite(games)) return games;
  return borrowed ? Math.min(games, EVIDENCE_BORROWED_CAP) : games;
}

function evidenceTier(games) {
  if (typeof games !== "number" || !isFinite(games)) return null;
  if (games < EVIDENCE_THIN) return "thin";
  if (games < EVIDENCE_SOLID) return "limited";
  return "solid";
}

function applyCareerTier(base, player, weights, cfg, cutoffDate) {
  let careerRate;
  if (player.career_games) {
    careerRate = pointInTimeCS2CareerRate(player, cfg.key, cutoffDate);
  } else {
    careerRate = player.career ? player.career[cfg.key] : null;
  }
  if (careerRate != null && weights.career > 0) {
    return { base: weights.career * careerRate + (1 - weights.career) * base, careerRate };
  }
  return { base, careerRate };
}

/* ============================================================
   POINT-IN-TIME MODEL — used only for Past Results, so the
   "projection" shown for a match reflects only data that existed
   before that match was played, not the final season averages.
   Derived entirely from pastMatches (which already has dated,
   per-player K/D/A for every completed match) — no extra
   scraping needed. Uses the same recencyWeightedRate() as the
   live model above, just with cutoffDate set to the match's own
   date instead of null.

   Known simplifications: kill-participation multiplier still uses
   full-season KP (per-match KP isn't captured in pastMatches), and
   the opponent-strength side (below) is a flat average rather than
   recency-weighted — base rate is the biggest lever and the one
   this feature targets; opponent-side recency would be a further
   refinement, not implemented here.
   ============================================================ */

const teamStatCache = new WeakMap();
function pointInTimeTeamStat(pastMatches, team, statKey, cutoffDate) {
  // Cached like the league averages: the same team at the same cutoff is
  // asked for once per opposing player, and every call scanned every match.
  let memo = teamStatCache.get(pastMatches);
  if (!memo) { memo = new Map(); teamStatCache.set(pastMatches, memo); }
  const key = `${team}\u0001${statKey}\u0001${cutoffDate}`;
  if (memo.has(key)) return memo.get(key);
  const out = pointInTimeTeamStatUncached(pastMatches, team, statKey, cutoffDate);
  memo.set(key, out);
  return out;
}

function pointInTimeTeamStatUncached(pastMatches, team, statKey, cutoffDate) {
  // "opponent's kills" and "opponent's deaths" are two different vantage
  // points on the same match: a team's deaths = the *other* team's kills
  // in that game, so statKey="d" sums the opponent's actual k values, and
  // statKey="k" sums the team's own actual k values.
  let total = 0, games = 0;
  for (const m of pastMatches) {
    if (cutoffDate !== null && (!m.date || m.date >= cutoffDate)) continue;
    const opp = m.teamA === team ? m.teamB : m.teamB === team ? m.teamA : null;
    if (!opp || !m.actual) continue;
    const sourceTeam = statKey === "d" ? opp : team;
    const sourceData = m.actual[sourceTeam];
    if (!sourceData) continue;
    for (const playerName in sourceData) {
      const val = getActualStat(m, sourceTeam, playerName, "k"); // team-level kills, either own or conceded
      if (typeof val === "number") total += val;
    }
    games += mapsCountedFor(m); // real map count — a Bo5 sums 3 maps, a CS2 Bo1 sums 1
  }
  return games > 0 ? total / games : null;
}

/* The league average was every team's pointInTimeTeamStat, each a full
   scan of the match list -- about 200 CS2 teams x 900 matches per call --
   and the Record and Parlays tabs call it once per graded line: 45 seconds
   to open Parlays on 2026-10-09. Now one pass over the matches, keeping
   each team's running total in the same order the per-team scan did (so the
   result is the same number to the last bit), cached per cutoff: every line
   graded on the same day shares one. Keyed on the list and the teams object
   by identity, which are replaced wholesale when data reloads. */
const leagueAvgCache = new WeakMap();
function pointInTimeLeagueAvgStat(pastMatches, teams, statKey, cutoffDate) {
  let byTeams = leagueAvgCache.get(pastMatches);
  if (!byTeams) { byTeams = new WeakMap(); leagueAvgCache.set(pastMatches, byTeams); }
  let memo = byTeams.get(teams);
  if (!memo) { memo = new Map(); byTeams.set(teams, memo); }
  const key = `${statKey}|${cutoffDate}`;
  if (memo.has(key)) return memo.get(key);

  const names = Object.keys(teams);
  const totals = new Map(names.map((t) => [t, { total: 0, games: 0 }]));
  for (const m of pastMatches) {
    if (cutoffDate !== null && (!m.date || m.date >= cutoffDate)) continue;
    if (!m.actual) continue;
    // A row with one name on both sides counts once, as the per-team scan
    // has it. (Skipping by name skipped both passes, so it counted never.)
    const sides = m.teamA === m.teamB ? [[m.teamA, m.teamB]] : [[m.teamA, m.teamB], [m.teamB, m.teamA]];
    for (const [team, opp] of sides) {
      const acc = totals.get(team);
      if (!acc || !opp) continue;
      const sourceTeam = statKey === "d" ? opp : team;
      const sourceData = m.actual[sourceTeam];
      if (!sourceData) continue;
      for (const playerName in sourceData) {
        const val = getActualStat(m, sourceTeam, playerName, "k");
        if (typeof val === "number") acc.total += val;
      }
      acc.games += mapsCountedFor(m);
    }
  }
  // Weighted on the maps behind each team's rate, as leaguePacePerMap.
  let num = 0, den = 0;
  for (const t of names) {
    const a = totals.get(t);
    if (a.games > 0) { num += (a.total / a.games) * a.games; den += a.games; }
  }
  const out = den > 0 ? num / den : null;
  memo.set(key, out);
  return out;
}

/* ============================================================
   LANE-SPECIFIC OPPONENT ADJUSTMENT — a player's kills/deaths are
   compared against the specific opponent in their own role (e.g.
   your jungler vs. their jungler), not a team-wide average that
   mixes in the enemy support's low death rate with the enemy
   jungler's. A real diagnostic (scripts/optimize_weights.py
   --diagnose-opponent) found the team-wide signal was real but weak
   and didn't strengthen with more data — pointing at the comparison
   itself being too blunt, not at opponent strength being irrelevant.

   Falls back to the team-wide functions above whenever a lane-
   specific read isn't possible: no role data at all (Valorant),
   no opposing player currently on record for that role, or not
   enough matches yet to compute a stable rate. STAT_TYPES.laneSpecific
   controls which stats even attempt this — assists stay team-wide,
   since they come from the whole team's kills, not a single lane
   matchup (confirmed by that same diagnostic: assists had the
   *strongest* team-wide signal of the three stats).
   ============================================================ */

/* Both below are cached the way pointInTimeLeagueAvgStat is, keyed on the
   match list and teams by identity and on everything else by value, for
   the same reason: the role average walks every team's every match, and a
   Future tab calls it once per player per card. Dota's 140 teams in one
   pool took 1.6s of a 4s first load in this function alone on a desktop,
   several times that on a phone. The arithmetic is untouched, so a cached
   answer is the same number to the last bit. */
const roleStatCache = new WeakMap();
function roleMemo(pastMatches, teams) {
  let byTeams = roleStatCache.get(pastMatches);
  if (!byTeams) { byTeams = new WeakMap(); roleStatCache.set(pastMatches, byTeams); }
  let memo = byTeams.get(teams);
  if (!memo) { memo = new Map(); byTeams.set(teams, memo); }
  return memo;
}

const playerNamesStatCache = new WeakMap();
function pointInTimePlayerNamesStatAndGames(pastMatches, team, playerNames, statKey, cutoffDate) {
  let memo = playerNamesStatCache.get(pastMatches);
  if (!memo) { memo = new Map(); playerNamesStatCache.set(pastMatches, memo); }
  const key = `${team}\u0001${playerNames.join("\u0001")}\u0001${statKey}\u0001${cutoffDate}`;
  if (memo.has(key)) return memo.get(key);
  const out = pointInTimePlayerNamesStatUncached(pastMatches, team, playerNames, statKey, cutoffDate);
  memo.set(key, out);
  return out;
}

function pointInTimePlayerNamesStat(pastMatches, team, playerNames, statKey, cutoffDate) {
  return pointInTimePlayerNamesStatAndGames(pastMatches, team, playerNames, statKey, cutoffDate).rate;
}

function pointInTimePlayerNamesStatUncached(pastMatches, team, playerNames, statKey, cutoffDate) {
  let total = 0, games = 0;
  for (const m of pastMatches) {
    if (cutoffDate !== null && (!m.date || m.date >= cutoffDate)) continue;
    if (!m.actual || !m.actual[team]) continue;
    for (const name of playerNames) {
      const val = getActualStat(m, team, name, statKey);
      if (typeof val === "number") {
        total += val;
        games += mapsCountedFor(m); // real map count, as above
      }
    }
  }
  return { rate: games > 0 ? total / games : null, games };
}

function pointInTimeLeagueAvgForRole(pastMatches, teams, role, statKey, cutoffDate) {
  const memo = roleMemo(pastMatches, teams);
  const key = `${role}|${statKey}|${cutoffDate}`;
  if (memo.has(key)) return memo.get(key);
  const out = pointInTimeLeagueAvgForRoleUncached(pastMatches, teams, role, statKey, cutoffDate);
  memo.set(key, out);
  return out;
}

function pointInTimeLeagueAvgForRoleUncached(pastMatches, teams, role, statKey, cutoffDate) {
  // Weighted on the player-maps behind each team's rate, as leaguePacePerMap.
  let num = 0, den = 0;
  for (const teamName in teams) {
    const roleNames = teams[teamName].players.filter((p) => p.role === role).map((p) => p.name);
    if (roleNames.length === 0) continue;
    const { rate, games } = pointInTimePlayerNamesStatAndGames(pastMatches, teamName, roleNames, statKey, cutoffDate);
    if (rate !== null) { num += rate * games; den += games; }
  }
  return den > 0 ? num / den : null;
}

function laneOpponentMultiplier(pastMatches, teams, player, opponentTeam, oppStrength, oppBasisKey, cutoffDate) {
  if (!player.role || !teams[opponentTeam]) return null; // no role data (Valorant) — signal caller to fall back
  const opponentRoleNames = teams[opponentTeam].players.filter((p) => p.role === player.role).map((p) => p.name);
  if (opponentRoleNames.length === 0) return null; // no current opponent on record for this role
  const oppStat = pointInTimePlayerNamesStat(pastMatches, opponentTeam, opponentRoleNames, oppBasisKey, cutoffDate);
  const leagueAvg = pointInTimeLeagueAvgForRole(pastMatches, teams, player.role, oppBasisKey, cutoffDate);
  if (oppStat === null || !leagueAvg) return null; // not enough data yet — fall back to team-wide
  return 1 + oppStrength * (oppStat / leagueAvg - 1);
}

const roleDataCache = new WeakMap();
function gameHasRoleData(teams) {
  if (!roleDataCache.has(teams)) roleDataCache.set(teams, gameHasRoleDataUncached(teams));
  return roleDataCache.get(teams);
}

function gameHasRoleDataUncached(teams) {
  // True if ANY player in this dataset has role info at all — used to
  // distinguish "this specific player is missing a role" (LoL/Valorant,
  // where a real diagnostic found team-wide as a FALLBACK for that case
  // specifically to be weak-to-negative — see resolveOpponentMultiplier)
  // from "this game doesn't track roles at all" (CS2 — role is always
  // null for every player, confirmed via direct inspection, not an edge
  // case). The original neutral-over-team-wide-fallback finding was
  // measured before CS2 existed in this app at all, so it was never
  // actually validated for a game with zero role data; applying it there
  // anyway made `opponent` completely inert for CS2 kills/deaths without
  // that ever being a deliberate, tested decision.
  return Object.values(teams).some((team) => team.players.some((p) => p.role));
}

/* The class gap at international League events, for kills only.

   Everyone is projected from home-league form, and home-league form does
   not know the LCK is stronger than the LCS. At Demacia Cup and the Worlds
   play-ins (2026-10-03 to 10-16) every LCK/LPL team that met an LCS, LCP or
   CBLOL team out-killed its projection, 6 matches of 6: the stronger side
   landed at 1.63x and the weaker at 0.61x, while LCK/LPL against LEC (0.98
   / 0.99) and LEC against the rest (mixed, 4 of 6) showed no gap. The posted
   lines priced it and the model did not.

   Fitted leaving each match out and halved to stay conservative, a factor
   of about 1.25 improved the held-out projection on all 6 matches (MAE
   -19.5%) and the record on those lines from 36/73 to 39/73. Applied only
   when both sides carry a home region (an event roster lent by
   merge_international), so league play is untouched. Mirrored in
   scripts/dev/optimize_weights.py.

   Raised to 1.4 on 2026-10-25, after the first two Swiss days added three
   more such games and every one held: T1 19-3 Los Grandes, BLG 17-2 Team
   Liquid, IG 21-12 Team Secret Whales, the weaker side at 0.12-0.58x its
   projection. On the six LCK/LPL v LCS/LCP/CBLOL matches with data
   (Demacia Cup and Swiss), per map: held-out error 14.5 with no factor,
   10.8 at 1.25, 10.4 at 1.4, and 25 of 42 graded lines on the right side
   at 1.4 against 17 at 1.25. Past 1.4 no further line flips and the error
   grows. Fitting each side separately (the weaker side collapses more
   than the stronger gains) won in sample and lost held out: the weaker
   side swings from 0.13x to 1.30x, so it is not used. */
const CLASS_GAP_KILLS = 1.4;
const CLASS_TOP = new Set(["LCK", "LPL"]);
const CLASS_BOTTOM = new Set(["LCS", "LCP", "CBLOL", "TCL"]);
/* Which side of the class gap a team is on in this fixture: "weaker",
   "stronger", or null when the pairing is not LCK/LPL against the smaller
   leagues (or either home is unknown). Shared by the multiplier below and
   the Edges board's caution. */
function classGapSide(teams, team, opponentTeam) {
  if (!teams) return null;
  const mine = teams[team] && teams[team].from_home_region;
  const theirs = teams[opponentTeam] && teams[opponentTeam].from_home_region;
  if (!mine || !theirs) return null;
  if (CLASS_TOP.has(mine) && CLASS_BOTTOM.has(theirs)) return "stronger";
  if (CLASS_BOTTOM.has(mine) && CLASS_TOP.has(theirs)) return "weaker";
  return null;
}

/* The graded record on bets AGAINST the class gap: overs on the weaker side
   and unders on the stronger one, at international events. These were the
   worst bets at Demacia Cup (36 of 73 when the gap was ignored), and the
   factor narrows the gap rather than closing it, so the board shows how
   such bets have actually gone. Homes come from the leagues' own rosters. */
function againstClassGapRecord(graded, regionsData) {
  const home = {};
  for (const [key, rd] of Object.entries(regionsData || {})) {
    if (!rd || isEventRegion(key)) continue;
    for (const t of Object.keys(rd.teams || {})) if (!home[t]) home[t] = key;
  }
  const events = new Set();
  for (const [key, rd] of Object.entries(regionsData || {})) {
    if (!rd || !isEventRegion(key)) continue;
    for (const m of rd.past_matches || []) events.add(`${m.date}|${[m.teamA, m.teamB].sort().join("|")}`);
  }
  const out = { n: 0, won: 0 };
  for (const r of graded || []) {
    if (!events.has(`${r.match_date}|${[r.team, r.opponent].sort().join("|")}`)) continue;
    const mine = home[r.team], theirs = home[r.opponent];
    const weaker = CLASS_BOTTOM.has(mine) && CLASS_TOP.has(theirs);
    const stronger = CLASS_TOP.has(mine) && CLASS_BOTTOM.has(theirs);
    if ((weaker && r.side === "over") || (stronger && r.side === "under")) {
      out.n++; if (r.won) out.won++;
    }
  }
  return out;
}

/* How much slower an event plays than its teams' home leagues, for kills,
   deaths and assists (a slower game has fewer of all three; a death is the
   other side's kill).

   Worlds Swiss ran slow from the first day. Across the first three days'
   games, team kills came in at 0.82x what home-league form projected, and
   players finished under their posted kill lines on 96 of 155 standard
   lines, every day (43/59, 34/64, 19/32), while the model leaned over on
   average. 0.85 is the measured 0.82 pulled a little toward 1 rather than
   the line-fitted optimum, which ran to the bottom of its range (0.70) by
   turning the model into "always under". Applied only when both teams carry
   the same event (at_event, set where merge_international lends a home
   roster to the event), so league play and other events, Demacia Cup ran
   high, are untouched. Mirrored in scripts/dev/optimize_weights.py. Re-measure
   as the event plays: it is a property of this event, not of Worlds forever. */
const EVENT_PACE = { Worlds: 0.85 };
const EVENT_PACE_STATS = new Set(["k", "d", "a"]);

function eventPaceMultiplier(teams, team, opponentTeam, cfg) {
  if (!cfg || !EVENT_PACE_STATS.has(cfg.key) || !teams) return 1;
  const mine = teams[team] && teams[team].at_event;
  const theirs = teams[opponentTeam] && teams[opponentTeam].at_event;
  if (!mine || mine !== theirs) return 1;
  const pace = EVENT_PACE[mine];
  return typeof pace === "number" ? pace : 1;
}

function classGapMultiplier(teams, team, opponentTeam, cfg) {
  if (!cfg || cfg.key !== "k" || !teams) return 1;
  const mine = teams[team] && teams[team].from_home_region;
  const theirs = teams[opponentTeam] && teams[opponentTeam].from_home_region;
  if (!mine || !theirs) return 1;
  if (CLASS_TOP.has(mine) && CLASS_BOTTOM.has(theirs)) return CLASS_GAP_KILLS;
  if (CLASS_BOTTOM.has(mine) && CLASS_TOP.has(theirs)) return 1 / CLASS_GAP_KILLS;
  return 1;
}

function resolveOpponentMultiplier(teams, pastMatches, player, opponentTeam, oppStrength, cfg, cutoffDate) {
  if (cfg.laneSpecific && gameHasRoleData(teams)) {
    // Only reached for games that actually track roles (LoL, Valorant).
    // For lane-specific stats (kills, deaths) there, a real diagnostic
    // (scripts/optimize_weights.py --diagnose-opponent) found the
    // team-wide fallback signal is weak-to-negative on its own — using
    // it as a fallback for the occasional player missing a role match
    // was silently cancelling out the real lane-specific signal, since
    // a single opponent weight applies uniformly across both
    // populations. Neutral (no adjustment) beats a fallback we've
    // specifically measured to be unreliable, for THIS case
    // specifically.
    const laneMult = laneOpponentMultiplier(pastMatches, teams, player, opponentTeam, oppStrength, cfg.oppBasis, cutoffDate);
    return laneMult !== null ? laneMult : 1;
  }
  // Team-wide path — used for assists always (laneSpecific=false), AND
  // now for kills/deaths in any game with NO role data at all (CS2).
  // That second case used to silently fall through to the branch above
  // and always return neutral (1), since laneOpponentMultiplier
  // immediately bails when player.role is falsy — which is EVERY CS2
  // player, always, confirmed via direct inspection, not an edge case.
  // That meant `opponent` was completely inert for CS2 kills/deaths,
  // undocumented and unintended, not a deliberate decision the way the
  // neutral-fallback above actually was for LoL/Valorant.
  if (cutoffDate === null) {
    return opponentMultiplier(teams, opponentTeam, oppStrength, cfg.oppBasis);
  }
  const oppStatPT = pointInTimeTeamStat(pastMatches, opponentTeam, cfg.oppBasis, cutoffDate);
  const leagueAvgPT = pointInTimeLeagueAvgStat(pastMatches, teams, cfg.oppBasis, cutoffDate);
  const oppStat = oppStatPT !== null ? oppStatPT : teamStatPerGame(teams, opponentTeam, cfg.oppBasis);
  const leagueAvg = leagueAvgPT !== null ? leagueAvgPT : leagueAvgStat(teams, cfg.oppBasis);
  if (oppStat === null || !leagueAvg) return 1;   // unknown opponent — neutral, as above
  return 1 + oppStrength * (oppStat / leagueAvg - 1);
}

function projectPointInTime(pastMatches, teams, player, team, opponentTeam, games, weights, cutoffDate, statType, matchPatch) {
  const cfg = STAT_TYPES[statType];
  const refPatch = parsePatch(matchPatch); // the patch THIS match was played on, not a later one
  const pt = recencyWeightedRate(pastMatches, team, player.name, cfg.key, cutoffDate, weights.recencyHalfLife, refPatch, weights.patchDiscount);
  const histRate = player.hist && typeof player.hist[cfg.key] === "number" ? player.hist[cfg.key] : null;

  // Base rate: blend point-in-time (recency-weighted) current-split rate
  // with prior-split rate, same weighting the live model uses. Early in a
  // split (no prior games yet) there's nothing to blend, so fall back to
  // prior-split alone, and only to the final-season number as a last
  // resort (true cold start, no data at all).
  let recentFormRate;
  if (pt.rate !== null) {
    recentFormRate = histRate !== null ? weights.history * histRate + (1 - weights.history) * pt.rate : pt.rate;
  } else {
    const curFallbackPT = player.cur ? player.cur[cfg.key] : undefined;
    recentFormRate = histRate !== null ? histRate
                   : (typeof curFallbackPT === "number" ? curFallbackPT : null);
    if (recentFormRate === null) return null;  // see project() — no rate for this stat
  }
  const { base, careerRate } = applyCareerTier(recentFormRate, player, weights, cfg, cutoffDate);

  const oppMult = resolveOpponentMultiplier(teams, pastMatches, player, opponentTeam, weights.opponent, cfg, cutoffDate);

  // KP multiplier is the one piece still using full-season data — see note above.
  const kpMult = cfg.useKP ? kpMultiplier(player, weights.history, weights.kp, teams, pastMatches, team, cutoffDate) : 1;

  const classMult = classGapMultiplier(teams, team, opponentTeam, cfg);
  const paceMult = eventPaceMultiplier(teams, team, opponentTeam, cfg);
  const blendedPT = blendShareTier(base * oppMult * kpMult * classMult * paceMult, weights, pastMatches, teams,
                                   team, player.name, cfg.key, cutoffDate);
  const shrunkPT = shrinkToPrior(blendedPT.perGame, weights, pt.games || 0, pastMatches,
                                 teams, cfg.key, cutoffDate, player.role, careerRate != null || histRate !== null);
  const anchored = anchorToCareer(shrunkPT.perGame, weights, player, pastMatches, teams, cfg.key, cutoffDate);
  const strengthMult = strengthMultiplier(pastMatches, team, opponentTeam, weights.strength, cfg.key, cutoffDate);
  const perGame = anchored.perGame * strengthMult;
  return { base, recentFormRate, careerRate, careerWeight: weights.career, oppMult, kpMult, classMult, paceMult,
           strengthMult, anchorRate: anchored.anchorRate, anchorWeight: weights.anchor || 0,
           shareTier: blendedPT.shareTier, sharePct: blendedPT.sharePct, shareWeight: weights.share || 0,
           shrunkTo: shrunkPT.shrunkTo, shrinkPull: shrunkPT.shrinkPull,
           perGame, total: perGame * games, priorGames: pt.games };
}

// Per-stat-type defaults, tuned via a real backtest against historical
// results (scripts/optimize_weights.py) rather than picked by feel.
// The `opponent` weight went through a real investigative arc worth
// knowing: a first pass found team-wide opponent comparison carried no
// usable signal (opponent=0), which held up under a noise-vs-data-volume
// diagnostic. Switching to a LANE-SPECIFIC comparison (a player vs. their
// direct positional opponent, not the whole enemy roster) initially still
// converged to opponent=0 — not because lane-specific data was uninformative
// (a --diagnose-opponent run split by lane-specific-vs-fallback rows showed
// real, positive signal in the lane-specific subset), but because the model
// was falling back to the same weak/negative team-wide signal whenever
// lane-specific data wasn't available (~63% of rows), which cancelled out
// the real signal in the other ~37%. Changing the fallback to neutral (no
// adjustment) instead of team-wide finally let the lane-specific signal
// through: opponent settled at a genuine non-zero value for both kills and
// deaths. Assists intentionally stays on team-wide comparison throughout —
// the diagnostic found assists' signal lives at the team level, not the lane
// level, which tracks with assists coming from the whole team's kills.
// Assists' patchDiscount is still an interpolated placeholder (the exact
// searched value never got captured) — replace with the real number from a
// fresh `--stat assists` run whenever convenient; low-stakes since
// patchDiscount only matters when cross-patch data exists at all.
/* Per-GAME, per-stat weights, all measured via scripts/optimize_weights.py
   backtesting against real accumulated match data — not guessed. A single
   shared set was previously used across all three games, which was a real
   source of inconsistency: the optimal weights differ substantially by
   game (e.g. `opponent` wants 0.2-0.4 for LoL but 1.0 for Valorant
   kills/deaths, and 0.0 for Valorant assists).

   Measured improvements vs. the old shared defaults:
     LoL      kills +8.3%,  deaths +17.1%, assists +12.7%
     Valorant kills +2.1%,  deaths +3.1%,  assists +16.8%
     CS2      kills +38.0%, deaths +29.4%, assists +20.3% (n=530, confirmed with both fixes below live)

   NOTE on CS2, TWO real bugs found and fixed, both changing what CS2's
   weights can actually do — confirmed via a real re-scrape + re-measure
   with both fixes live (the numbers above reflect that, not the
   original broken state):

   (1) `opponent` was COMPLETELY inert for kills/deaths, silently, this
   whole time — not a documented limitation, an actual bug.
   resolveOpponentMultiplier's lane-specific path requires player.role,
   which is null for EVERY CS2 player (CS2 doesn't track discrete
   positions the way LoL does) — so it always fell through to neutral
   (1), regardless of the opponent weight's value. Now routes CS2's
   lane-specific stats through the team-wide path instead (same one
   already used for assists), via gameHasRoleData() distinguishing "this
   game has no role data at all" (CS2) from "this specific player is
   missing a role" (the original, still-valid LoL/Valorant finding for
   why team-wide as a FALLBACK was worse than staying neutral there).

   (2) `kp` was hardcoded to 0 for every CS2 player in scrape_cs2.py,
   despite being genuinely computable from data already fetched —
   players_stats returns all 10 players' kills/deaths/assists per map
   with team labels, so kill participation is just (kills+assists) /
   team's total kills for that map, the same math LoL already uses.
   Now computed for real.

   A real, notable side-finding from the confirmed re-measurement:
   `opponent` actually working for the first time made the DEFAULT value
   (1.0, the naive starting point) measurably WORSE for CS2 kills/assists
   than not adjusting at all — the search moved it all the way to 0.0 for
   those two stats. Most likely explanation: CS2's discovered-team pool
   is smaller and more dynamic than LoL's (many thinly-sampled backfilled
   teams, per this project's own CS2 data-pipeline history), so
   team-strength estimates are noisier there — a strong opponent
   adjustment amplifies that noise rather than correcting for it. This
   is a real, deliberate result, not a leftover default.

   `history` and `patchDiscount` remain genuinely inert for CS2 (hist is
   still null — no Spring/Summer-style split exists in its continuous
   tournament calendar) — that part of the original finding still holds. */
/* Per-GAME, per-stat weights, all measured via scripts/optimize_weights.py
   backtesting against real accumulated match data — not guessed. A single
   shared set was previously used across all three games, which was a real
   source of inconsistency: the optimal weights differ substantially by
   game (e.g. `opponent` wants 0.2-0.4 for LoL but 1.0 for Valorant
   kills/deaths, and 0.0 for Valorant assists).

   LoL weights include a `career` tier (see applyCareerTier's own
   detailed note for what this signal actually turned out to measure —
   in short, NOT genuine multi-season history at its optimal
   configuration, more likely a cleaner independently-sourced current-
   season number) — added and re-measured after the original per-game
   RE-MEASURED after tournament discovery quadrupled the LoL dataset
   (241 -> 967 series, ~7,400 backtested predictions across regular
   season, playoffs, cups and preseason events). The previous weights
   here were fit on roughly a quarter of the data and are superseded.
   Three changes are worth understanding rather than just accepting:

   - recencyHalfLife converged to 8 for ALL THREE stats (previously
     20/2/20 — i.e. two stats on "flat average" and one on a very sharp
     2-match decay). With a much longer history now available, a
     moderate decay beats both extremes, and the fact that three
     independent searches landed on the same value is a real signal
     rather than noise.
   - patchDiscount collapsed to 0.0 for kills and deaths (was 1.0). This
     follows directly from the bigger pool: with matches now spanning
     Lock-In through Summer Playoffs across many patches, most history
     is off-patch relative to any given target, so a full discount threw
     away nearly all of it. You cannot afford to discount off-patch
     games when the pool is a year wide.
   - career roughly halved (0.8/0.85/0.85 -> 0.4/0.5/0.3). This is the
     optimizer's answer to a real measured problem: career's benefit
     rises through a season and is actively NEGATIVE early on (see
     scripts/diagnose_lol_career_leakage.py). A sample-maturity ramp was
     built and tested as the "obvious" fix and was REJECTED by all three
     stats in favour of simply lowering the flat weight.

   That same diagnostic was originally built to test whether the career
   tier was LEAKING future data into backtests — the static career field
   has no cutoff filtering, and at SEASON_HALF_LIFE=0.05 it collapses to
   roughly the current-season aggregate. The data refuted that outright:
   career's benefit rises monotonically through the season (kills -1.1%
   -> +6.6%, assists -1.5% -> +10.8%), the opposite of the contamination
   signature. The structural leak is real but is not inflating the
   numbers, so a point-in-time rewrite is cleanup-on-principle, not a
   correctness emergency.

   Improvements reported by the search (+3.7% kills, +7.1% deaths, +3.4%
   assists) are measured against DEFAULT_WEIGHTS, which carries
   career:0.0 — they are NOT a claim of that much gain over the weights
   previously shipped here.

   One further hypothesis was tested and REJECTED: that mixing preseason
   and cup events (Lock-In, Kickoff, LCK/CBLOL Cup — 127 of 966 matches,
   13%) into the same history pool as regular season and playoffs was
   adding more noise than coverage, by analogy with the real
   tier-mismatch problem confirmed in CS2's career data.
   scripts/experiment_stage_filtering.py measured it properly, holding
   the evaluation set fixed (n=6631 identical across variants) and
   varying only the history pool. Keeping everything won for all three
   stats, and excluding more made it monotonically worse (kills 2.6556
   -> 2.6664, assists 4.8203 -> 4.8621). Volume beats purity here; the
   CS2 analogy did not transfer. Do not "clean up" the pool by stage. */
/* KP IS PINNED AT 0 FOR EVERY GAME AND STAT, AND THAT IS A MEASUREMENT.

   kpMultiplier used to read player.cur.kp — a whole-season figure with no
   cutoff awareness — so a backtest of a match in May was handed a kill
   participation partly built from games played in August. Quantified by
   comparing the season figure against its own leave-one-out version, on
   the question it actually answers, "what will this player's KP be in
   this match":

       season aggregate, as shipped (leaks)          2.72pp error
       season aggregate, leave-one-out               3.37pp
       point-in-time, recency-weighted, shrunk       3.32pp
       point-in-time, raw                            3.86pp

   So the leak was worth 0.66pp, about a quarter of the estimator's
   apparent accuracy. Rerunning the weight search with a leak-free KP,
   every variant converged on the same place — CS2 kills scored 6.0302
   with the layer off and 6.0300 at its best leak-free setting, which was
   kp 0.2 shrunk so hard toward the league that the multiplier is ~1.
   Same on both assists: the best leak-free kp was 0.0.

   The knockout report used to credit kp with +1.49% on CS2 kills and call
   it "carries the model". It was not carrying anything. It was reading
   the future. The honest CS2 kills number is 6.0302, not 5.9418, and that
   1.49% is a correction rather than a regression.

   The layer is kept, not deleted, and it is now point-in-time — so if CS2
   per-match history ever gets deep enough for a player's own KP to beat
   the league average (median prior sample today: 2 matches), the search
   can turn it back on without reintroducing the leak. */
const DEFAULT_WEIGHTS_BY_GAME_AND_STAT = {
  // LoL: re-derived with walk-forward validation rather than by minimising
  // error over the whole season at once. The previous per-stat values were
  // chosen in-sample, which on this data is measurably optimistic — the
  // search reported 2.7176 MAE for kills where the same weights score
  // 2.7730 on folds they were not fitted to.
  //
  // Three parameters carry the model out-of-sample (turning each off, in
  // MAE terms): career +1.8/+2.7/+1.7%, opponent +1.5/+1.3/+3.1%, history
  // +0.5/+0.6/+1.4%. kp and patchDiscount move it by under 0.1% in either
  // direction on every stat, so they are pinned at 0 rather than left
  // holding a value the search fitted to noise.
  //
  // One shared set now beats the three separately tuned ones, which is
  // what per-stat overfitting looks like from the outside. Measured
  // out-of-sample over 6 walk-forward folds: kills -0.40% (4/6 folds),
  // deaths -1.00% (5/6), assists -0.64% (5/6); it also improves 6/7, 5/7
  // and 7/7 regions respectively, and holds on the earliest quarter of the
  // season, which no fold selection touched. Reproduce with:
  //   python scripts/dev/optimize_weights.py --game lol --validate
  //
  // THE SAME TEST WAS RUN ON CS2 AND VALORANT AND BOTH KEEP THEIR THREE
  // SETS (scripts/dev/shared_weight_set.py). This is a LoL property, not
  // a general one. On CS2 a shared set is worse even on the folds it was
  // fitted to, because that game's stats want structurally different
  // things -- kills a role adjustment, deaths team pace, assists
  // neither. On Valorant the search found 0.6% in-sample by switching
  // `history` off entirely, a tier that costs +4.0% when removed, and it
  // inverted on the holdout: kills +0.88%, deaths +1.27%.
  //
  // 2026-12-27: shrink 0 -> 16 (at most 40%, shrinkMax) toward the player's
  // position, and strength 0 -> 0.15. Measured with the career and
  // prior-split figures rebuilt from games before each match, because the
  // stored ones include it: 7,406 player-matches, kills -1.7%, deaths -2.2%,
  // assists -1.9%, each interval clear of zero, and better in a player's
  // first five games on a team (kills -3.7%). Re-tuning the other weights
  // beside them did no better held out. scripts/dev/strength_backtest.py.
  lol: {
    kills: { history: 0.8, opponent: 0.4, kp: 0.0, recencyHalfLife: 8, patchDiscount: 0.0, career: 0.6, share: 0.0, shrink: 16.0, shrinkMax: 0.4, strength: 0.15 },
    deaths: { history: 0.8, opponent: 0.4, kp: 0.0, recencyHalfLife: 8, patchDiscount: 0.0, career: 0.6, share: 0.0, shrink: 16.0, shrinkMax: 0.4, strength: 0.15 },
    assists: { history: 0.8, opponent: 0.4, kp: 0.0, recencyHalfLife: 8, patchDiscount: 0.0, career: 0.6, share: 0.0, shrink: 16.0, shrinkMax: 0.4, strength: 0.15 },
    headshots: { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 0.0, share: 0.0, shrink: 0.0 },  // unreachable — STAT_TYPES.headshots is CS2-only; present so the per-game lookup never returns undefined
  },
  // Valorant: validated out-of-sample and deliberately UNCHANGED. Every
  // candidate was rejected (higher history +0.61% winning 0/6 folds, flat
  // recency +0.00%, zeroing kp/patchDiscount +0.02%). history carries this
  // game — removing it costs +4.0% on kills and deaths — and is already
  // weighted for that. A null result is still a result.
  valorant: {
    // THE SHARE TIER IS THIS GAME'S FIRST REAL SECOND SIGNAL. Before it,
    // the knockout report said history carried Valorant alone: opponent
    // 0.0, career 0.0 (no scraper exists for it), kp inert, recency inert.
    // Turning history off cost +4.0% and turning anything else off cost
    // nothing, which is another way of saying the model was a recency-
    // weighted average with decoration. Measured out-of-sample over 6
    // walk-forward folds, the tier is worth -4.10% on deaths (6/6 folds),
    // -1.41% on kills (5/6) and -1.60% on assists (5/6), and it moves
    // deaths' calibration from 0.996x to exactly 1.000x. See the long
    // note on SHARE_HALF_LIFE for why the pace term is the league's and
    // not the team's.
    //
    // RE-MEASURED after fixing a real bug that made the kp weight
    // STRUCTURALLY INERT for this entire game: scrape_valorant.py wrote
    // kp as a literal 0 for every player, and kp_multiplier()'s
    // `if not cur_kp: return 1.0` guard then fired every single time, so
    // no kp value the optimizer picked could ever change a prediction.
    // The previously shipped numbers here (kp: 0.3 across all three)
    // were therefore fitted around a dead parameter. This is the same
    // bug already found and fixed on the CS2 side.
    //
    // That the fix took effect is visible in the result itself: the
    // three stats now choose DIFFERENT kp values (0.0 / 0.3 / 0.1).
    // While kp was inert every candidate scored identically, so ties
    // resolved to the same value for all three — divergence is the
    // signature of the search responding to real signal.
    //
    // opponent: 0.0 on all three is measured, matching the same result
    // CS2 showed. Valorant has no per-player role data either (role is
    // None), so the lane-specific opponent path can't engage and it
    // falls back to a team-wide estimate built on a thin sample.
    //
    // career: 0.0 because Valorant is now the ONLY game without its own
    // career-history scraper (LoL has scrape_career.py, CS2 has
    // scrape_cs2_career.py). It is a clean no-op rather than a tuned
    // value — applyCareerTier() falls back to the base rate whenever a
    // player carries no career data — so this stays 0.0 until a
    // Valorant equivalent exists, at which point it needs measuring
    // rather than assuming.
    // These are the SECOND measurement. The first was taken with the kp
    // fix live but before a separate parsing bug was found, which was
    // silently discarding rows whose stats rendered without the
    // attack/defense split (see scrape_valorant.py). Fixing that
    // recovered 90 predictions in VCT China (n 549 -> 639) and improved
    // that region's MAE markedly (kills 6.4953 -> 6.1139, deaths 4.5593
    // -> 4.1734), so the earlier weights were fit on an incomplete
    // sample and are superseded.
    kills: { history: 0.7, opponent: 0.0, kp: 0.0, recencyHalfLife: 8, patchDiscount: 0.0, career: 0.0, share: 0.4, shrink: 4.0 },
    deaths: { history: 0.7, opponent: 0.0, kp: 0.0, recencyHalfLife: 6, patchDiscount: 0.3, career: 0.0, share: 0.7, shrink: 0.0 },  // kp is dead weight for deaths (useKP: false) — see the cs2 note below
    // ASSISTS RE-FIT against the deeper history (history_matches: the
    // prior event's maps, which the scraper used to discard). Median
    // per-player depth went 8 -> 12 maps, and the weights that suited
    // eight do not suit twelve: share 0.4 -> 0.5, shrink 1.0 -> 4.0,
    // patchDiscount 0.8 -> 1.0, history 0.4 -> 0.3. The last one is the
    // tell — the prior event's matches are now IN the pool, so the tier
    // that summarises them is worth less.
    //
    // Found by greedy search on the first four folds and judged on the
    // last two, which the search never saw: -1.31% where it looked and
    // -0.49% where it did not, 2/2 held-out folds. Then the repo's
    // ordinary adoption test on the whole season, which it passes at
    // every fold count tried: 4/4, 4/6, 7/8, 7/10, about -1.0% each
    // time.
    //
    // Both sets of numbers were re-taken after a de-duplication bug was
    // found (the first run after match_id landed put every current
    // match in the history list as well, since the stored copy had no
    // id to match on). The candidate survived it; the claim that deeper
    // history helps DEATHS did not -- at shipped weights that was
    // -1.47% over 5/6 folds with the duplicates and is -0.17% over 2/6
    // without. Assists is the one stat the extra depth actually moves.
    //
    // KILLS AND DEATHS WERE SEARCHED THE SAME WAY AND REJECTED. Both
    // looked better than this on the folds they were fitted to (kills
    // -0.52%, deaths -2.56%) and neither survived the holdout: kills
    // +0.00%, deaths +0.67% WORSE, 1/2 held-out folds each. A few
    // hundred candidates against six folds will manufacture a majority
    // roughly a third of the time, which is what a search reporting its
    // own score looks like. They stay as they are.
    assists: { history: 0.3, opponent: 0.0, kp: 0.0, recencyHalfLife: 6, patchDiscount: 1.0, career: 0.0, share: 0.5, shrink: 4.0 },
    headshots: { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 0.0, share: 0.0, shrink: 0.0 },  // unreachable — STAT_TYPES.headshots is CS2-only; present so the per-game lookup never returns undefined
  },
  cs2: {
    // All three stats now measured with THREE real fixes live: kp
    // actually computed (was hardcoded to 0), opponent adjustment
    // actually functioning for kills/deaths (was silently always
    // neutral due to the role-data dependency bug), and — the biggest
    // one — a genuine point-in-time-aware career tier (a real, confirmed
    // leakage bug initially made career look artificially strong: it was
    // a static snapshot with no cutoff-date awareness, so a historical
    // backtest prediction could be fed a career number partly built from
    // games that hadn't happened yet as of that prediction's own date).
    //
    // The leakage fix was verified two ways before trusting these
    // numbers, not just assumed correct from logic: (1) direct
    // inspection of real matches confirmed every included career game is
    // genuinely before the cutoff date, every excluded one genuinely at
    // or after it; (2) career_rate correlates only moderately (0.578)
    // with the model's existing pt_rate signal, not near-1.0 — ruling
    // out "it's just a cleaner copy of the same thing" and, combined
    // with (1), ruling out residual leakage. Most likely real
    // explanation: career_rate (60-day decay, sourced from a complete
    // dedicated player-history query) and pt_rate (games-based decay,
    // limited to this app's own team-discovery dataset) are measuring
    // related but genuinely different things, and career_rate's data is
    // simply more complete. Deaths settling at 0.95 rather than exactly
    // 1.0 (unlike kills/assists) is a real, differentiating signal that
    // the search isn't just blindly maxing out every dimension.
    //
    // Real gains vs. the pre-any-of-this-session's-CS2-fixes baseline:
    // kills +29.5%, deaths +31.5%, assists +19.6% (n=1666). Lower than
    // an earlier intermediate measurement (+42.7%/+40.9%/+30.6%), which
    // is a HONEST, expected result, not a regression: that earlier
    // number was measured while kp_mult was still silently broken (see
    // below) and deflating BOTH the baseline and the "best" search
    // uniformly, and while career data still had a null-stat
    // contamination bug pulling some players' numbers down. Fixing both
    // moved the baseline up too, shrinking the relative improvement
    // even though the ABSOLUTE predictions got more accurate. Confirmed
    // via a real prediction-breakdown diagnostic: the original
    // systematic UNDER-prediction (every single miss in a live
    // screenshot going the same direction) is gone -- diffs now show a
    // genuine mix of over/under misses, the real signature of normal
    // match-to-match variance rather than a fixable model bias.
    //
    // Two real, confirmed bugs found and fixed via that live screenshot
    // report + breakdown diagnostic, on top of everything above:
    //
    // (1) kp_mult was silently ~0.9 (kills) to ~0.7 (deaths) for EVERY
    // CS2 player regardless of their real kill participation --
    // kp_multiplier's team_avg_kp=66.0 constant is calibrated for LoL's
    // 0-100 percentage convention, but CS2's kp was a 0-1 fraction.
    // Fixed by scaling CS2's kp to the same 0-100 convention at the
    // source (scrape_cs2.py), not by adding game-aware branching here.
    //
    // (2) career_games could include fake zero-kill games from matches
    // bo3.gg hadn't finished processing yet (confirmed earlier this
    // project as a real phenomenon) -- scrape_cs2_career.py now
    // explicitly excludes null stat rows instead of silently coalescing
    // them to 0 via `or 0`, which had been treating "not ready yet" the
    // same as "genuinely 0 kills".
    //
    // A THIRD real issue was investigated but is NOT fixed: career_games
    // draws from EVERY match a player has played, with no tier/star
    // filtering the way cur/pt_rate get from the main pipeline -- live
    // reconnaissance confirmed bo3.gg's player-scoped /matches endpoint
    // simply doesn't expose tier/star data via any tested `with=`
    // expansion (tournament objects only carry id/image_url/
    // last_match_date). Given the systematic bias resolved without this
    // fix, it's a real but lower-priority remaining gap, not an active
    // problem.
    //
    // opponent:0.0 across ALL THREE stats is now MEASURED, not inferred.
    // --diagnose-opponent on real CS2 data (n=774) gives
    // corr(opponent deviation, prediction residual) of just +0.015 for
    // kills and +0.028 for assists — i.e. essentially no usable signal,
    // so a zero weight is correct rather than a shrug. Deaths is the one
    // exception at +0.113: weak but genuinely positive and pointing the
    // right way, yet the weight search still landed on 0.0, which says
    // the current multiplicative opponent form isn't capturing even that
    // much. Likely root cause for all three: the average opponent-
    // strength estimate rests on only ~8 prior games, which is thin
    // enough that the estimate's own noise swamps a real effect that
    // small. So the honest read is "not enough data per opponent yet",
    // not "opponent strength doesn't matter in CS2" — worth re-checking
    // as the tracked pool grows, with deaths the most likely first stat
    // to turn on. One caveat on those numbers: --diagnose-opponent
    // computes its base with DEFAULT_WEIGHTS (LoL-shaped) rather than
    // the measured CS2 weights, which adds noise to the residual; the
    // near-zero kills/assists results are almost certainly robust to
    // that, deaths' +0.113 less so.
    //
    // A separate, real, confirmed bug was also fixed here
    // (teamStatPerGame/team_stat_per_game summing every historical
    // player for a team uncapped while only capping the divisor at 5)
    // via a shared likelyStarters()/likely_starters() helper. That fix
    // barely moved these numbers on its own.
    //
    // RE-DERIVED OUT-OF-SAMPLE (walk-forward; see the LoL note above).
    //
    // recencyHalfLife was the big one. Deaths shipped at 2 — decay sharp
    // enough that a player's last couple of maps dominated everything else
    // — and turning it off is worth -3.52%, winning every fold. It helps
    // kills and assists too. CS2 plays in dense tournament blocks rather
    // than a weekly season, so "recent" and "a fortnight ago" are often the
    // same event; heavy decay threw away sample for no gain.
    //
    // career for KILLS was actively harmful at its shipped maximum of 1.0:
    // removing it entirely measured -0.95%. It sits at 0.5 rather than 0
    // because 0 measured only marginally better (-1.43% vs -1.28% combined
    // with the recency change, inside noise at this sample size) and CS2
    // career coverage is still partial (148/285 players matched on the last
    // run). Re-validate as that coverage improves.
    //
    // history and patchDiscount are pinned at 0 because they are
    // STRUCTURALLY inert here, as the note above already explains: CS2
    // players carry hist=None. Zeroing them changes no prediction —
    // measured at exactly +0.00% across every fold — and stops the shipped
    // values implying they were tuned.
    //
    // Caveat: CS2's validation window is short (795 rows, folds from
    // 2026-09-10) because its history only recently deepened. Lower
    // confidence than the LoL numbers.
    //
    // KILLS RE-DERIVED AGAIN after the kp baseline was fixed — see the
    // long note on leagueAvgKP. Every number in the paragraphs above was
    // measured while `kp` could only ever SUBTRACT in this game (the
    // baseline was LoL's 66 against a CS2 scale of ~26), so the search
    // was tuning the rest of the model around a dent it could not name.
    // Two of those conclusions do not survive the fix:
    //
    //   kp 0.1 -> 0.3. It was small because a bigger value meant a bigger
    //     across-the-board haircut. Two-sided, it earns its keep.
    //   career 0.5 -> 1.0. The note above records career:1.0 as "actively
    //     harmful" for kills. It was not: at 1.0 it pulled predictions
    //     UP, straight into the kp layer's flat ~6% cut, and the search
    //     read the resulting overshoot as career's fault.
    //
    // recencyHalfLife also drops 20 -> 6, reversing the "decay threw away
    // sample" finding for kills only (deaths and assists keep it).
    // Measured out-of-sample over 6 walk-forward folds: -4.44% MAE,
    // winning 6/6 folds, with calibration at 1.011x. Reproduce with:
    //   python scripts/dev/optimize_weights.py --game cs2 --stat kills --validate \
    //     --candidate '{"history":0.0,"opponent":0.0,"kp":0.3,"recencyHalfLife":6,"patchDiscount":0.0,"career":1.0}'
    // (the search returned history 0.3 / patchDiscount 0.4; both are
    // structurally inert here, so they stay pinned at 0 per the note
    // above — verified to produce bit-identical predictions.)
    //
    // ASSISTS was offered the same candidate and REJECTED it out-of-sample
    // (-0.37%, winning 3/6 folds), so it is deliberately unchanged. The kp
    // fix already moved its calibration from 0.944x to 1.004x, which was
    // the actual defect; a coin-flip MAE change is not a reason to churn.
    //
    // DEATHS carries kp: 0.0 because STAT_TYPES.deaths sets useKP: false.
    // kpMultiplier is never called for this stat, so the 0.3 that sat
    // here was a dead number the search "fitted" against a parameter it
    // could not move. Zeroing it changes no prediction; it stops the
    // table claiming a tuning that never happened. (Same for Valorant.)
    // shrink raised from 0 after the CS2 roster roughly doubled. The
    // scraper used to rebuild its team list from one page of the global
    // feed each run; once past matches carried over, 58 teams of
    // thin-history players joined the roster, and pulling a thin sample
    // toward the league rate went from worthless to the largest single
    // accuracy gain on this game. Walk-forward, 6 folds, adopted on the
    // repo's majority rule:
    //   kills   k=0 -> 8: 6/6 folds, MAE 6.7073 -> 6.1344 (-8.54%); every
    //   k from 2 to 12 wins 6/6, so this is a plateau rather than a point.
    // KP CAME ALIVE for kills once the career tier was actually being
    // written. It measured 0.0 before, and that was honest at the time:
    // 1,124 of 1,404 players had no career record, so the base rate this
    // multiplier scales was mostly noise and scaling noise by role does
    // nothing. With an independent per-game history behind 98% of
    // players at a median of 41 games, there is a real number to adjust.
    //
    // It is a plateau, not a knife edge -- 6/6 folds at EVERY value from
    // 0.1 to 0.8, improving monotonically (-0.11% to -0.56%) -- and it
    // holds at every fold count tried: 4/4, 6/6, 7/8, 6/9.
    //
    // A share weight for kills came out of the same sweep at 4/6 and was
    // REJECTED: 1/4 at four folds and 4/8 at eight, which is fold-
    // boundary luck rather than signal.
    // SHRINK LOWERED 8 -> 4, and the reason is not MAE.
    //
    // The note above already says every k from 2 to 12 won 6/6 folds -- "a
    // plateau rather than a point" -- so 8 was picked from the top of a flat
    // region. What nobody measured is what sitting up there costs, because
    // MAE cannot see it: pulling a projection toward the league mean always
    // lowers absolute error when the signal is noisy. That is what shrinkage
    // is FOR. So a search that only minimises MAE will happily flatten the
    // model until it barely distinguishes players, and report an improvement
    // the whole way.
    //
    // It had. Measured per map over 5,692 point-in-time rows:
    //
    //   sd(projection)                    0.906
    //   sd(each player's own long-run mean)  1.914   <- the spread that exists
    //   ratio                              0.47
    //
    // CS2 has about 5.4 series per team on record, so priorGames sits near 6,
    // and k=8 pulls 8/(6+8) = 57% of every projection to the league average.
    // More than half the number was the league, not the player.
    //
    // That is fatal for this app's actual job. Ranking props is ENTIRELY a
    // question of between-player spread: with none, the projection is a
    // constant, the "edge" is just the line's own deviation from average, and
    // ranking by edge ranks the market's information rather than ours. On 616
    // graded CS2 kills lines across 71 matches the market split 52/48 over,
    // and this model projected OVER on 37% of them -- a fifteen-point
    // directional bias, on the stat that is 47% of the market.
    //
    //   k=4: 4/6 folds, MAE +0.01% (nothing), ratio 0.47 -> 0.61,
    //        projects over 37% -> 42%, picks right 51% -> 52%
    //   k=2: ratio 0.73 but only 3/6 folds, which fails the majority rule
    //   k=0: ratio 1.00 exactly, and 0/6 folds at +2.72% -- a real trade,
    //        not taken here, and recorded in scripts/dev/spread_check.py
    //
    // recencyHalfLife was swept alongside it and moves neither the ratio nor
    // the pick balance (0.61 and 42% at 6, 10, 14 and 20), so this is one
    // weight's problem and not the pair's.
    //
    // scripts/dev/spread_check.py measures all three numbers together and
    // tests/test_model_spread.py holds every stat with a posted market to a
    // floor, so the next MAE-driven sweep cannot quietly flatten it again.
    kills: { history: 0.0, opponent: 0.2, kp: 0.5, recencyHalfLife: 6, patchDiscount: 0.0, career: 1.0, share: 0.2, shrink: 4.0, anchor: 0.3 },
    // deaths' share weight is UNDER REVIEW rather than settled. It was
    // adopted at -3.97% on 795 rows winning 4/6 folds; on the 911 rows
    // there are now, removing it measures -2.74%, which would make it
    // harmful. Neither direction wins most folds, and the per-fold split
    // says why: the whole reversal is one 60-row fold (2026-09-14, 5.949
    // vs 4.971). Strip that fold and the two are level.
    //
    // So it stays, on the grounds that churning a shipped weight on a
    // single small fold is the failure this file already warns about
    // elsewhere. Re-run the knockout as CS2's history deepens; if the
    // HARMFUL verdict survives a fold that is not carrying it alone, drop
    // it to 0.
    //   deaths  k=0 -> 4: 4/6 folds, MAE 4.6915 -> 4.5530 (-2.95%); 4/6 at
    //   every k tried, so the direction is steadier than the size.
    // DEATHS' SHRINK RE-FIT at 98% career coverage, 4.0 -> 3.0. The
    // career scrape had been writing nothing for weeks (two stacked
    // bugs), so 1,124 of 1,404 players had no career tier at all and
    // this weight was fitted to compensate for grounding that was
    // missing rather than absent by design. With the tier present at a
    // median of 41 games per player, less pull toward the prior is
    // right. Majority at every fold count tried: 3/4, 6/6, 7/8, 7/9,
    // -0.18% to -0.25% each time.
    //
    // Three other candidates came out of the same sweep and were
    // rejected for not holding across fold counts: kills career
    // 1.0 -> 0.8 (2/4, so not a majority where it matters most, and
    // -0.10% by 10 folds), deaths shrink 2.0 (bigger total gain, 4/8),
    // and assists shrink 6.0 (a majority everywhere but worth -0.01%
    // to -0.14%, which is not a reason to move a shipped weight).
    // SHARE COMES DOWN 0.6 -> 0.4 for the same reason the shrink did:
    // both were fitted while most players had no career grounding, so
    // the team-pace tier was carrying weight that now belongs to a real
    // per-player rate. The most robust value on offer rather than the
    // largest -- 0.2 and 0.3 score better in total (-1.43% and -1.27% at
    // eight folds) but 0.4 wins a majority at every granularity and is
    // PERFECT at the finer ones: 4/4, 6/6, 8/8, 9/9, -0.70% to -0.98%.
    deaths: { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 1.0, share: 0.4, shrink: 3.0 },
    //   assists k=1 -> 8: 6/6 folds, MAE 2.9501 -> 2.8452 (-3.56%).
    //
    // headshots was tested the same way and NOT changed: k=2 wins 1/6
    // and k=16 wins 2/6, the sign flips across the range, and the best
    // reading is -0.94%. That is a knife edge, not a plateau.
    assists: { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 1.0, share: 0.0, shrink: 4.0 },
    // HEADSHOTS, tuned out-of-sample the same way as everything else, on
    // 911 rows that exist only because a scrape run was asked what
    // bo3.gg's players_stats actually contains rather than assumed.
    //
    // Every parameter not named below is STRUCTURALLY inert for this stat
    // and pinned at 0 rather than left holding a fitted number: history
    // and patchDiscount because CS2 players carry hist=None and no patch,
    // kp because STAT_TYPES.headshots sets useKP false, and career because
    // cs2_career_data.json records k/d/a and no headshots at all. The
    // in-sample search happily returned kp 0.3 and career 0.1 for exactly
    // those three; none of them can move a prediction.
    //
    // That leaves shrink, which carries this stat by itself: the knockout
    // report puts it at +3.71% and everything else at noise. It has a
    // clear interior optimum at 3-4 rather than a grid edge — 8 and beyond
    // get steadily worse. Measured over 6 walk-forward folds against a
    // plain recency-weighted rate: -3.58%, winning 6/6, calibration
    // 1.001x. Reproduce with:
    //   python scripts/dev/optimize_weights.py --game cs2 --stat headshots --validate
    //
    // share is pinned at 0 although 0.2 scored 0.16% better, because that
    // margin won only 2 of 6 folds and the knockout calls it inert. The
    // rule this repo already applies to kp and patchDiscount applies here:
    // a parameter whose removal costs nothing still ships a value fitted
    // to noise. Recency is likewise flat — 6, 12 and 20 sit within 0.3pp
    // — and pinned at the no-decay end.
    headshots: { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 0.8, share: 0.3, shrink: 3.0, anchor: 0.3 },
  },
  // Dota 2, walk-forward on the completed 60-day OpenDota backfill (2,587
  // player-series, 6 chronological folds; a value adopted only when it wins
  // a MAJORITY of folds). No career file and no previous-split history, so
  // career and history are inert, as for CS2.
  //
  // Shrink now pulls toward the player's POSITION (shrinkToPrior), not the
  // league's average player. That alone won 6/6 folds on kills and deaths
  // (4.468 -> 4.382, 3.742 -> 3.676), and with a target that is right for
  // the player, heavier shrink pays: kills and deaths plateau at 8-12 and
  // take 8, the lightest point on the plateau.
  //   kills   4.468 -> 4.296 (-3.8%): shrink 2 -> 8, share 0.6 -> 0.3
  //   deaths  3.742 -> 3.614 (-3.4%): shrink 2 -> 8, share 0.3 -> 0.1
  //   assists 7.735 -> 7.626 (-1.4%): shrink 2 -> 4
  // Spread ratios 0.90 / 0.99 / 0.81 clear the 0.55 floor. Sub-noise steps
  // (assists kp 0 -> 0.7 and recency 6 -> 4, under 0.001) were not taken.
  dota2: {
    kills:     { history: 0.0, opponent: 0.6, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 0.0, share: 0.3, shrink: 8.0 },
    deaths:    { history: 0.0, opponent: 0.1, kp: 0.0, recencyHalfLife: 6, patchDiscount: 0.0, career: 0.0, share: 0.1, shrink: 8.0 },
    assists:   { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 6, patchDiscount: 0.0, career: 0.0, share: 0.7, shrink: 4.0 },
    headshots: { history: 0.0, opponent: 0.0, kp: 0.0, recencyHalfLife: 20, patchDiscount: 0.0, career: 0.0, share: 0.0, shrink: 0.0 },  // unreachable: CS2-only stat
  },
};

/* ============================================================
   SHARED UI PIECES
   ============================================================ */

function Slider({ label, value, onChange, min, max, step, format, tooltip }) {
  const theme = useTheme();
  return (
    <div style={{ marginBottom: 14, padding: "12px 12px 14px", borderRadius: 14, background: theme.void, border: `1px solid ${theme.steelSoft}` }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12, color: theme.text, fontWeight: 600, marginBottom: 12, fontFamily: "'Inter', sans-serif" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {label}
          {tooltip && (
            <span
              title={tooltip}
              style={{
                display: "inline-flex", alignItems: "center", justifyContent: "center",
                width: 13, height: 13, borderRadius: "50%", border: `1px solid ${theme.textFaint}`,
                fontSize: 9, color: theme.textFaint, cursor: "help", flexShrink: 0,
              }}
            >
              i
            </span>
          )}
        </span>
        <span style={{ alignSelf: "flex-start", color: theme.accent, fontFamily: "'JetBrains Mono', monospace", fontSize: 10.5, fontWeight: 700,
          padding: "2px 8px", borderRadius: 8, background: theme.accentSoft, lineHeight: 1.45 }}>{format ? format(value) : value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))}
        style={{ width: "100%", "--pct": `${max > min ? ((value - min) / (max - min)) * 100 : 0}%` }} />
    </div>
  );
}

// Radar chart visualizing a projection's real components as a shape,
// not just a final number — inspired by a reference app's per-player
// spider chart, adapted to what THIS model actually computes rather
// than copying its exact axes. Each axis is normalized to "% above/
// below neutral" on a 0-100 scale (50 = no effect), so Recent Form and
// Career (raw per-game rates, whatever units the stat/game uses) sit on
// the SAME comparable scale as Opponent and KP (already-centered
// multipliers) — none of these axes share native units otherwise, so
// without this normalization the shape wouldn't mean anything.
// seasonAvg may be null — see ProjectionDetail. Every use below already
// guarded with `seasonAvg > 0`, which is false for null, so each axis
// falls back to its neutral 1 rather than producing NaN.
function projectionRadarAxes(r, seasonAvg) {
  const toRadar = (ratio) => Math.max(0, Math.min(100, 50 + (ratio - 1) * 100));
  const axes = [
    { label: "Recent Form", value: toRadar(seasonAvg > 0 ? r.recentFormRate / seasonAvg : 1) },
    { label: "Opponent", value: toRadar(r.oppMult) },
  ];
  if (r.careerRate != null && r.careerWeight > 0) {
    axes.splice(1, 0, { label: "Career", value: toRadar(seasonAvg > 0 ? r.careerRate / seasonAvg : 1) });
  }
  if (r.kpMult !== 1) {
    axes.push({ label: "KP", value: toRadar(r.kpMult) });
  }
  return axes;
}

function RadarChart({ axes, size = 140, color }) {
  const theme = useTheme();
  const c = size / 2;
  const R = size / 2 - 22; // leave room for axis labels
  const n = axes.length;
  if (n < 3) return null; // a radar shape needs at least 3 axes to mean anything
  const angleFor = (i) => (2 * Math.PI * i) / n - Math.PI / 2;
  const pointFor = (i, valuePct) => {
    const a = angleFor(i);
    const r = (valuePct / 100) * R;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  };
  const polygonPoints = axes.map((ax, i) => pointFor(i, ax.value).join(",")).join(" ");
  const ringLevels = [25, 50, 75, 100];
  const gid = `kp-radar-${(color || "").replace("#", "")}`;

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: "visible" }}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={color} />
          <stop offset="100%" stopColor={theme.accent2 || color} />
        </linearGradient>
        <radialGradient id={`${gid}-bg`}>
          <stop offset="0%" stopColor={color} stopOpacity="0.12" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={c} cy={c} r={R} fill={`url(#${gid}-bg)`} />
      {ringLevels.map((level) => (
        <polygon
          key={level}
          points={axes.map((_, i) => pointFor(i, level).join(",")).join(" ")}
          fill="none"
          stroke={theme.steel}
          strokeWidth={level === 50 ? 1.2 : 0.6}
          strokeDasharray={level === 50 ? "2,2" : undefined}
        />
      ))}
      {axes.map((ax, i) => {
        const [x, y] = pointFor(i, 100);
        return <line key={ax.label} x1={c} y1={c} x2={x} y2={y} stroke={theme.steel} strokeWidth={0.6} />;
      })}
      <polygon points={polygonPoints} fill={`url(#${gid})`} fillOpacity={0.28} stroke={`url(#${gid})`} strokeWidth={2} strokeLinejoin="round"
        style={{ filter: `drop-shadow(0 0 6px ${color}66)` }} />
      {axes.map((ax, i) => {
        const [px, py] = pointFor(i, ax.value);
        return <circle key={`pt-${ax.label}`} cx={px} cy={py} r={3} fill={theme.void} stroke={color} strokeWidth={1.6} />;
      })}
      {axes.map((ax, i) => {
        const [lx, ly] = pointFor(i, 118);
        return (
          <text key={`label-${ax.label}`} x={lx} y={ly} fill={theme.textFaint} fontSize={9}
                fontFamily="'JetBrains Mono', monospace" textAnchor="middle" dominantBaseline="middle">
            {ax.label}
          </text>
        );
      })}
    </svg>
  );
}

// Auto-generated human-readable tags from the same real components the
// radar chart plots — same idea as a reference app's "High Volume" /
// "Shootout Script" tags, derived from OUR actual model output rather
// than separately-authored narrative text, so a tag can never say
// something the number itself doesn't support.
function projectionTags(r, theme) {
  const tags = [];
  if (r.careerRate != null && r.careerWeight >= 0.5) {
    const diff = r.careerRate - r.recentFormRate;
    if (Math.abs(diff) > 0.15 * Math.max(r.recentFormRate, 0.1)) {
      tags.push({ text: diff > 0 ? "Career baseline pulling up" : "Career baseline pulling down", color: diff > 0 ? theme.good : theme.bad });
    }
  }
  if (r.oppMult >= 1.08) tags.push({ text: "Favorable matchup", color: theme.good });
  else if (r.oppMult <= 0.92) tags.push({ text: "Tough matchup", color: theme.bad });
  if (r.kpMult >= 1.05) tags.push({ text: "High involvement", color: theme.good });
  else if (r.kpMult <= 0.95) tags.push({ text: "Low involvement", color: theme.bad });
  return tags;
}

// Labeled horizontal progress bar for one component of a projection —
// same idea as a reference app's "Baseline"/"Opportunity" bars, showing
// the actual value driving a number instead of hiding it inside one
// final total.
/* The evidence marker.

   Deliberately silent on a solid projection. A badge on every row is
   wallpaper -- it stops being read, and then it cannot warn anybody
   about the rows that need it. So this draws only when there is
   something to say, which makes its presence the signal.

   Says the count out loud rather than a word alone, because "thin" is
   an opinion and "3 games" is a fact the reader can weigh themselves. */
function EvidenceChip({ games, compact, borrowed }) {
  const theme = useTheme();
  const tier = evidenceTier(games);
  if (tier === null || tier === "solid") return null;
  const tone = tier === "thin" ? theme.bad : theme.textFaint;
  const rounded = Math.round(games);
  // Said differently for a borrowed context, because the number alone
  // would be read as "we only found this much" when the truth is "we
  // found plenty, from somewhere else".
  const title = borrowed
    ? `This event has no completed matches yet, so the projection is built from the `
      + `players' home-region form. That is real form against a different field, and `
      + `how much it transfers is not something this app has any results to measure. `
      + `Treated as a weaker read until the event has played.`
    : tier === "thin"
    ? `Only ${rounded} game${rounded === 1 ? "" : "s"} of evidence behind this projection. `
      + `Measured on past seasons, the model is about 5-12% less accurate than its own average below four games.`
    : `${rounded} games of evidence behind this projection. `
      + `The model is around its own average accuracy in this range, and better from eight games up.`;
  return (
    <span className="kp-chip kp-num" title={title}
          style={{ background: `${tone}1A`, color: tone, border: `1px solid ${tone}33` }}>
      {borrowed ? (compact ? "other event" : "form from another event")
                : (compact ? `${rounded}g` : `${rounded}g evidence`)}
    </span>
  );
}

function ScoreBar({ label, value, max, unit, color, color2 }) {
  const theme = useTheme();
  // A bar with nothing to show draws nothing. It used to call .toFixed on
  // whatever it was handed, so one undefined number took the whole page
  // down — React unmounts the tree on a render throw, so the expanded card
  // did not lose a row, it lost everything. Real case: a CS2 player with
  // headshots in their match history but no season rate yet, which made
  // every projection work and this one line throw.
  if (typeof value !== "number" || !isFinite(value)) return null;
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div style={{ marginBottom: 11 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 11.5, color: theme.textDim, marginBottom: 5 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span style={{ fontFamily: "'JetBrains Mono', monospace", color: theme.text, fontWeight: 700 }}>
          {value.toFixed(1)} <span style={{ color: theme.textFaint, fontWeight: 400 }}>{unit}</span>
        </span>
      </div>
      <div style={{ height: 8, background: theme.steelSoft, borderRadius: 999, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999,
          background: `linear-gradient(90deg, ${color}55, ${color2 || color})`, boxShadow: `0 0 10px ${(color2 || color)}55` }} />
      </div>
    </div>
  );
}

// Shared detail view for an expanded player projection — radar chart,
// score decomposition, tags, and (LoL) champion cheat code. Used by
// BOTH PlayerRow (Matchup/Custom Match exploration tab) and
// MatchPlayerRow (the actual Upcoming/Past match cards) so they render
// identically and can't silently drift apart the way they did before
// this was extracted — the two were previously separate components with
// separate detail-rendering code, which is exactly why a UI update to
// one didn't show up in the other.
function ProjectionDetail({ r, p, cfg, games, pastMatches, team }) {
  const theme = useTheme();
  const championStats = useChampionStats();
  const consistency = championStats ? championPoolConsistency(p.name, championStats, cfg.key) : null;
  // A player can have no season rate for this stat while still having a
  // projection: the rate the model uses comes from past_matches, and
  // p.cur is a separate aggregate that a given stat may predate. 134 of
  // 271 CS2 players were in exactly that state for headshots on the day
  // this shipped. null, not undefined, so every consumer below has to
  // decide what to do about it rather than quietly arithmetic on NaN.
  const rawSeasonAvg = p.cur ? p.cur[cfg.key] : undefined;
  const seasonAvg = typeof rawSeasonAvg === "number" && isFinite(rawSeasonAvg) ? rawSeasonAvg : null;
  const seasonTotal = seasonAvg !== null ? seasonAvg * games : null;
  const edgePct = seasonTotal ? ((r.total - seasonTotal) / seasonTotal) * 100 : null;
  const axes = projectionRadarAxes(r, seasonAvg);
  const barScale = Math.max(
    ...[r.recentFormRate, r.careerRate, seasonAvg].filter((v) => typeof v === "number" && isFinite(v)),
    0,
  ) * 1.15;
  const tags = projectionTags(r, theme);
  // pastMatches/team are optional so any caller that hasn't been updated
  // still renders everything else rather than throwing.
  const form = pastMatches && team ? recentForm(pastMatches, team, p.name, cfg.key, 8) : [];
  const steadiness = consistencyScore(form.map((f) => f.value));
  // Unbounded count — `form` above is capped at 8 for the chart, which
  // would badly understate how much history actually exists.
  const trackedCount = pastMatches && team ? recentForm(pastMatches, team, p.name, cfg.key, 500).length : 0;
  return (
    <div>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <RadarChart axes={axes} color={theme.accent} size={150} />
        <div style={{ flex: 1, minWidth: 140 }}>
          <div style={{ fontSize: 9.5, letterSpacing: 1.4, textTransform: "uppercase", color: theme.textFaint, fontWeight: 700 }}>
            Projected {cfg.label.toLowerCase()} · {games}g
          </div>
          <div style={{ fontFamily: "'Sora', sans-serif", fontSize: 44, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1.05,
            display: "inline-block", ...gradText(theme) }}>
            {r.total.toFixed(1)}
          </div>
          {edgePct != null && Math.abs(edgePct) >= 1 && (
            <div>
              <span className="kp-num" style={{ display: "inline-block", fontSize: 11.5, fontWeight: 700, marginTop: 4,
                padding: "2px 9px", borderRadius: 999,
                color: edgePct > 0 ? theme.good : theme.bad, background: `${edgePct > 0 ? theme.good : theme.bad}1a` }}>
                {edgePct > 0 ? "▲ +" : "▼ "}{edgePct.toFixed(0)}% vs season avg
              </span>
            </div>
          )}
          {tags.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
              {tags.map((t) => (
                <span key={t.text} style={{
                  display: "inline-flex", alignItems: "center", gap: 6,
                  fontSize: 11, fontWeight: 600, padding: "4px 11px 4px 9px", borderRadius: 999,
                  fontFamily: "'Inter', sans-serif", background: `${t.color}16`, color: t.color, border: `1px solid ${t.color}33`,
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: "50%", background: t.color, boxShadow: `0 0 6px ${t.color}` }} />
                  {t.text}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Stated on every projection, not only the weak ones. Someone who
          opens this panel is asking how much to trust the number, and
          "solid" only means anything if the same line would have said
          otherwise. The chip on the row stays silent when there is
          nothing to warn about; this does not. */}
      {typeof r.evidenceGames === "number" && isFinite(r.evidenceGames) && (() => {
        const tier = evidenceTier(r.evidenceGames);
        const tone = tier === "thin" ? theme.bad : tier === "limited" ? theme.textDim : theme.good;
        const games = Math.round(r.evidenceGames);
        const basis = r.careerRate != null && r.careerWeight > 0
          ? "career record and recent matches" : "recent matches";
        return (
          <div style={{ marginTop: 16, padding: "10px 14px", borderRadius: 12,
                        background: `linear-gradient(90deg, ${tone}14, transparent 60%), ${theme.graphite}`,
                        borderLeft: `3px solid ${tone}`, fontSize: 11.5, lineHeight: 1.6,
                        color: theme.textDim }}>
            <span style={{ color: tone, fontWeight: 600 }}>
              {games} game{games === 1 ? "" : "s"} of evidence
            </span>
            {" — drawn from this player's "}{basis}.{" "}
            {tier === "thin"
              ? "Below four games the model has measured about 5–12% worse than its own average, so treat this as a weaker read than the number alone suggests."
              : tier === "limited"
              ? "Around the model's average accuracy; it improves noticeably from eight games up."
              : "In the range where the model has measured more accurate than its own average."}
          </div>
        );
      })()}

      <div style={{ marginTop: 14 }}>
        {/* One scale for all three bars, so their lengths stay comparable.
            Built from the values that exist — a missing season rate must
            not drag the maximum to NaN and flatten every bar to zero. */}
        <ScoreBar label="Recent form" value={r.recentFormRate} max={barScale} unit={`${cfg.key}/g`} color={theme.good} />
        {r.careerRate != null && r.careerWeight > 0 && (
          <ScoreBar label="Career baseline" value={r.careerRate} max={barScale} unit={`${cfg.key}/g`} color={theme.accent} color2={theme.accent2} />
        )}
        <ScoreBar label="Season average" value={seasonAvg} max={barScale} unit={`${cfg.key}/g`} color={theme.textDim} />
      </div>

      {form.length > 0 && (
        <div style={{ marginTop: 16, padding: 14, borderRadius: 14, background: theme.graphite, border: `1px solid ${theme.steelSoft}` }}>
          <RecentFormChart rows={form} line={r.total} statLabel={cfg.label.toLowerCase()} />
          {steadiness && (
            <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, color: theme.textFaint }}>Consistency</span>
              <div style={{ flex: 1, minWidth: 90, height: 7, background: theme.steelSoft, borderRadius: 999, overflow: "hidden" }}>
                <div style={{
                  width: `${steadiness.score}%`, height: "100%", borderRadius: 999,
                  background: (() => { const c = steadiness.score >= 70 ? theme.good : steadiness.score >= 45 ? theme.accent : theme.bad;
                    return `linear-gradient(90deg, ${c}66, ${c})`; })(),
                }} />
              </div>
              <span style={{ fontSize: 11, fontFamily: "'JetBrains Mono', monospace", color: theme.textDim }}>
                {steadiness.score.toFixed(0)}/100
              </span>
              <span style={{ fontSize: 11, color: theme.textFaint }}>
                avg {steadiness.mean.toFixed(1)} · ±{(steadiness.cv * steadiness.mean).toFixed(1)}
              </span>
            </div>
          )}
        </div>
      )}

      <div style={{ marginTop: 14, fontSize: 11, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace", lineHeight: 1.85,
        padding: "10px 14px", borderRadius: 12, background: theme.void, border: `1px dashed ${theme.steel}` }}>
        <div style={{ fontFamily: "'Inter', sans-serif", fontSize: 9.5, letterSpacing: 1.4, fontWeight: 700, textTransform: "uppercase", color: theme.textDim, marginBottom: 2 }}>
          The math
        </div>
        <div>opponent ×{r.oppMult.toFixed(2)} {cfg.useKP && <>&nbsp;·&nbsp; kp ×{r.kpMult.toFixed(2)}</>} &nbsp;→&nbsp; <span style={{ color: theme.text }}>{r.perGame.toFixed(2)} {cfg.key}/game</span> × {games}g</div>
        {/* Only shown where the tier actually applied. A line reading
            "0% of ..." on every LoL card would be noise, and one shown
            when the tier silently fell back would be a lie. */}
        {r.shrinkPull != null && r.shrinkPull > 0.02 && (
          <div>
            {r.priorGames}g with this team &nbsp;·&nbsp; pulled {Math.round(r.shrinkPull * 100)}% toward
            the {p.role ? "position's" : "league"} average of {r.shrunkTo.toFixed(2)} {cfg.key}/game
          </div>
        )}
        {r.anchorRate != null && r.anchorWeight > 0 && (
          <div>{Math.round(r.anchorWeight * 100)}% from the past year's average of {r.anchorRate.toFixed(2)} {cfg.key}/game</div>
        )}
        {r.strengthMult != null && Math.abs(r.strengthMult - 1) >= 0.005 && (
          <div>team strength ×{r.strengthMult.toFixed(2)} &nbsp;·&nbsp; {(r.strengthMult > 1) !== (cfg.key === "d") ? "favourite" : "underdog"} on results so far</div>
        )}
        {r.shareTier != null && r.shareWeight > 0 && (
          <div>
            {Math.round(r.shareWeight * 100)}% from team share
            {r.sharePct != null && <> ({(r.sharePct * 100).toFixed(1)}% of team {cfg.key})</>}
            &nbsp;·&nbsp; that estimate alone: {r.shareTier.toFixed(2)} {cfg.key}/game
          </div>
        )}
        {/* Reports the REAL tracked match history first, because the
            prior-split aggregate below it is a narrow one-split slice
            and reading "no data on file" made it look as though the app
            had no history for a player at all — when it may have dozens
            of matches on record. That field only ever covers the single
            immediately-preceding split, so a player who changed region,
            was promoted mid-year, or simply didn't play that one split
            legitimately has none, which is not the same as unknown. */}
        <div>
          tracked history: {trackedCount > 0
            ? `${trackedCount} match${trackedCount === 1 ? "" : "es"} on record`
            : "none on record yet"}
        </div>
        <div>
          prior split: {p.hist
            ? `${p.hist[cfg.key].toFixed(1)} ${cfg.key}/g (${p.hist.g}g)`
            : "didn't play the preceding split"}
        </div>
      </div>

      {consistency && (
        <div style={{ marginTop: 14, padding: 14, borderRadius: 14, background: theme.graphite, border: `1px solid ${theme.steelSoft}` }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: theme.text, fontFamily: "'Sora', sans-serif" }}>Champion cheat code</div>
          <div style={{ fontSize: 11, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace", marginTop: 3 }}>
            {consistency.championsConsidered} champs, {consistency.totalGames}g on file &nbsp;→&nbsp;
            {" "}CV={consistency.coefficientOfVariation != null ? consistency.coefficientOfVariation.toFixed(2) : "n/a"}
            {consistency.coefficientOfVariation != null && (
              <span style={{ color: consistency.coefficientOfVariation < 0.3 ? theme.good : consistency.coefficientOfVariation > 0.6 ? theme.bad : theme.textFaint }}>
                {" "}({consistency.coefficientOfVariation < 0.3 ? "steady regardless of pick" : consistency.coefficientOfVariation > 0.6 ? "swings a lot by champion" : "moderate variation"})
              </span>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
            {consistency.entries.slice(0, 8).map((e) => {
              const rate = e[cfg.key];
              const diffPct = seasonAvg > 0 ? ((rate - seasonAvg) / seasonAvg) * 100 : 0;
              const pillColor = Math.abs(diffPct) < 8 ? theme.textDim : diffPct > 0 ? theme.good : theme.bad;
              return (
                <span key={e.champion} title={`${rate.toFixed(1)} ${cfg.key}/g over ${e.g} games — ${diffPct >= 0 ? "+" : ""}${diffPct.toFixed(0)}% vs their own average`}
                  style={{
                    fontSize: 10.5, padding: "5px 10px", borderRadius: 999, fontFamily: "'JetBrains Mono', monospace",
                    background: `${pillColor}15`, border: `1px solid ${pillColor}45`, color: theme.text,
                  }}>
                  {e.champion} <span style={{ color: pillColor, fontWeight: 600 }}>{rate.toFixed(1)}</span>
                  <span style={{ color: theme.textFaint }}> ({e.g}g)</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   RECENT FORM & CONSISTENCY — the last N matches for a player,
   and how reliably they produce.

   Deliberately works at MATCH level rather than per-game. All three
   scrapers now emit a finer `per_game` field -- it is what lets a
   map-1 line and a maps-1-3 line be settled over their own maps -- but
   every projection in this app is a per-MATCH number, and showing
   per-game history beside a per-match projection would invite
   comparing two different units. Match level keeps the history and the
   projection directly comparable.
   ============================================================ */

function recentForm(pastMatches, team, playerName, statKey, limit = 8) {
  const rows = [];
  for (const m of pastMatches) {
    if (!m.actual) continue;
    const onTeam = m.teamA === team || m.teamB === team;
    if (!onTeam) continue;
    const val = getActualStat(m, team, playerName, statKey);
    if (val === undefined || val === null) continue;
    rows.push({
      date: m.date || "",
      value: val,
      opponent: m.teamA === team ? m.teamB : m.teamA,
      stage: m.stage || null,
      // Series format and the maps "value" actually covers. Carried so
      // the UI can show that a Bo5 figure spans 3 maps while a Bo3 spans
      // 2 — without it, bars of different map-counts sit side by side
      // looking directly comparable when they aren't.
      seriesFormat: m.series_format || null,
      mapsCounted: mapsCountedFor(m),
    });
  }
  rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)); // newest first
  return rows.slice(0, limit);
}

// Consistency as coefficient of variation (stdev / mean), inverted onto
// a friendlier 0-100 scale. CV is the right base measure here because it
// is scale-free: 3 assists of spread means something very different for
// a support averaging 12 than for a top laner averaging 4, and a raw
// standard deviation would rank every low-volume player as "consistent"
// purely for having small numbers.
function consistencyScore(values) {
  const n = values.length;
  if (n < 3) return null; // too few games for a variance figure to mean anything
  const mean = values.reduce((s, v) => s + v, 0) / n;
  if (mean <= 0) return null;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / n;
  const cv = Math.sqrt(variance) / mean;
  // cv 0 -> 100 (perfectly steady), cv 1.0 -> 0 (spread as large as the
  // average). Clamped because CV is unbounded above.
  return { cv, score: Math.max(0, Math.min(100, (1 - cv) * 100)), mean, n };
}

// How often a player cleared a given line — the figure a props-style
// view actually leads with. Ties count as a miss, matching the standard
// "over" convention where landing exactly on the line does not win.
function hitRate(values, line) {
  if (!values.length || line == null) return null;
  const hits = values.filter((v) => v > line).length;
  return { hits, total: values.length, pct: (hits / values.length) * 100 };
}

// Props-style recent form: one bar per recent match, with the current
// projection drawn across as the reference line so "would this have
// cleared?" is readable at a glance. Bars are colored against that line
// rather than against each other, since the line is the actual question.
function RecentFormChart({ rows, line, statLabel }) {
  const theme = useTheme();
  if (!rows.length) return null;
  const ordered = [...rows].reverse(); // oldest -> newest reads left to right
  const maxVal = Math.max(...ordered.map((r) => r.value), line || 0, 1);
  const hr = hitRate(rows.map((r) => r.value), line);
  const H = 92;

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: theme.text, fontFamily: "'Sora', sans-serif" }}>
          Last {ordered.length} matches
        </span>
        {hr && (
          <span style={{ fontSize: 12, fontFamily: "'JetBrains Mono', monospace", color: theme.textDim }}>
            <span style={{ color: hr.pct >= 50 ? theme.good : theme.bad, fontWeight: 700 }}>
              {hr.hits}/{hr.total}
            </span>{" "}
            over {line.toFixed(1)}
          </span>
        )}
      </div>

      <div style={{ position: "relative", height: H, display: "flex", alignItems: "flex-end", gap: 4 }}>
        {line != null && maxVal > 0 && (
          <div
            title={`Projection: ${line.toFixed(1)} ${statLabel}`}
            style={{
              position: "absolute", left: 0, right: 0, bottom: (line / maxVal) * H,
              borderTop: `1.5px dashed ${theme.accent}`, opacity: 0.9, pointerEvents: "none", zIndex: 1,
            }}
          />
        )}
        {ordered.map((r, i) => {
          const h = Math.max(2, (r.value / maxVal) * H);
          const over = line != null && r.value > line;
          return (
            <div key={i} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
              <div
                title={`${r.value} vs ${r.opponent}${r.date ? ` · ${r.date}` : ""}`}
                style={{
                  width: "100%", height: h, borderRadius: "6px 6px 2px 2px",
                  background: over ? `linear-gradient(180deg, ${theme.good}, ${theme.good}44)` : `linear-gradient(180deg, ${theme.steel}, ${theme.steelSoft})`,
                  boxShadow: over ? `0 0 12px -2px ${theme.good}66` : "none",
                  minHeight: 2,
                }}
              />
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
        {ordered.map((r, i) => (
          <div key={i} style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
            <div style={{ fontSize: 11, fontFamily: "'JetBrains Mono', monospace", color: theme.text, fontWeight: 600 }}>
              {r.value}
            </div>
            <div style={{ fontSize: 9, color: theme.textFaint, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {r.opponent}
            </div>
            {r.seriesFormat && (
              <div style={{ fontSize: 8, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace", opacity: 0.8 }}>
                {r.seriesFormat}
                {r.mapsCounted ? `·${r.mapsCounted}m` : ""}
              </div>
            )}
          </div>
        ))}
      </div>

      {(() => {
        // Mixed-format warning. A Bo5 figure covers 3 maps and a Bo3
        // covers 2, so a bar chart mixing them is not an apples-to-apples
        // comparison and the hit rate against a single line is only
        // roughly meaningful. Say so rather than letting the chart imply
        // more precision than it has.
        const formats = [...new Set(ordered.map((r) => r.seriesFormat).filter(Boolean))];
        if (formats.length <= 1) return null;
        return (
          <div style={{ marginTop: 8, fontSize: 10, color: theme.textFaint, lineHeight: 1.5 }}>
            Mixed series lengths ({formats.join(" / ")}) — Bo5 bars cover 3 maps, Bo3 cover 2,
            so heights aren't directly comparable.
          </div>
        );
      })()}
    </div>
  );
}

function PlayerRow({ teams, pastMatches, p, team, opponentTeam, games, weights, teamColor, statType }) {
  const theme = useTheme();
  const cfg = STAT_TYPES[statType];
  const r = project(teams, pastMatches, p, team, opponentTeam, games, weights, statType);
  const [open, setOpen] = useState(false);
  return (
    <div className="kp-clickable" onClick={() => setOpen(!open)} style={{ cursor: "pointer", borderBottom: `1px solid ${theme.steel}`, padding: "15px 18px", background: open ? theme.graphiteLight : "transparent" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
          <span
            style={{
              width: 34, height: 34, borderRadius: "50%", flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              background: `${teamColor}22`, border: `1.5px solid ${teamColor}`,
              color: teamColor, fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 12,
            }}
          >
            {initialsFor(p.name)}
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, color: theme.text, fontSize: 15, fontFamily: "'Sora', sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.name}</div>
            {p.role && <span className="kp-chip" style={{ background: theme.steelSoft, color: theme.textDim, marginTop: 4 }}>{p.role}</span>}
            <EvidenceChip games={r.evidenceGames} compact />
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div style={{
            fontFamily: "'Sora', sans-serif", fontSize: 26, color: theme.accent, fontWeight: 600,
          }}>
            {r.total.toFixed(1)}
          </div>
          <div style={{ fontSize: 10, color: theme.textFaint, marginTop: 4 }}>proj. {cfg.label.toLowerCase()} / {games}g</div>
        </div>
      </div>
      {open && (
        <div style={{ marginTop: 12 }}>
          <ProjectionDetail r={r} p={p} cfg={cfg} games={games} pastMatches={pastMatches} team={team} />
        </div>
      )}
    </div>
  );
}

/* ============================================================
   STANDINGS & POWER RANKINGS — both computed entirely from data
   already loaded, same "derive it for free" pattern as head-to-head.

   Regional standings: straightforward series win/loss record within
   one region's pastMatches, plus game (map) differential as a
   tiebreaker signal.

   Power ranking: a simple in-region win% can't meaningfully compare
   teams that have never played each other — an LCK team and an LEC
   team have no shared opponents in the regular season. Elo solves
   this properly: it's fed by whatever matches exist, and the same
   rating pool naturally absorbs cross-region results the moment
   international events (MSI, Worlds) start happening, at which point
   it becomes a real cross-region comparison rather than a proxy for
   in-region record. Until then it will track closely with in-region
   standings — that's expected and correct, not a bug; the payoff is
   specifically for when cross-region matches start flowing in.
   ============================================================ */

function computeStandings(teams, pastMatches) {
  const standings = {};
  for (const teamName in teams) {
    standings[teamName] = { wins: 0, losses: 0, gameWins: 0, gameLosses: 0 };
  }
  for (const m of pastMatches) {
    if (!m.teamA || !m.teamB || !m.winner) continue;
    // Playoff results don't fold into regular-season standings — they never
    // are on any real broadcast, and blending them would silently produce a
    // wrong table the moment a region enters its bracket.
    if (m.week && playoffRoundRank(m.week) !== null) continue;
    const loser = m.winner === m.teamA ? m.teamB : m.teamA;
    if (standings[m.winner]) standings[m.winner].wins += 1;
    if (standings[loser]) standings[loser].losses += 1;
    const parts = (m.score || "").split("-").map((x) => parseInt(x, 10));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      const winnerGames = Math.max(parts[0], parts[1]);
      const loserGames = Math.min(parts[0], parts[1]);
      if (standings[m.winner]) { standings[m.winner].gameWins += winnerGames; standings[m.winner].gameLosses += loserGames; }
      if (standings[loser]) { standings[loser].gameWins += loserGames; standings[loser].gameLosses += winnerGames; }
    }
  }
  return Object.entries(standings)
    .map(([team, s]) => ({
      team, ...s,
      winPct: s.wins + s.losses > 0 ? s.wins / (s.wins + s.losses) : 0,
      gameDiff: s.gameWins - s.gameLosses,
    }))
    .sort((a, b) => b.winPct - a.winPct || b.gameDiff - a.gameDiff || a.team.localeCompare(b.team));
}

function computeEloRatings(regionsData, regionList, kFactor = 32) {
  const ratings = {};
  const teamRegion = {};
  const allMatches = [];
  for (const regionKey of regionList) {
    const rd = regionsData[regionKey];
    if (!rd || !rd.teams) continue;
    for (const teamName in rd.teams) {
      ratings[teamName] = 1500;
      teamRegion[teamName] = regionKey;
    }
    for (const m of rd.past_matches || []) {
      if (m.teamA && m.teamB && m.winner) allMatches.push(m);
    }
  }
  const sorted = allMatches.sort((a, b) => ((a.date || "") < (b.date || "") ? -1 : (a.date || "") > (b.date || "") ? 1 : 0));
  for (const m of sorted) {
    const { teamA, teamB, winner } = m;
    if (!(teamA in ratings) || !(teamB in ratings)) continue;
    const ra = ratings[teamA], rb = ratings[teamB];
    const expectedA = 1 / (1 + Math.pow(10, (rb - ra) / 400));
    const scoreA = winner === teamA ? 1 : 0;
    ratings[teamA] = ra + kFactor * (scoreA - expectedA);
    ratings[teamB] = rb + kFactor * ((1 - scoreA) - (1 - expectedA));
  }
  return Object.entries(ratings)
    .map(([team, rating]) => ({ team, rating, region: teamRegion[team] }))
    .sort((a, b) => b.rating - a.rating);
}

/* The line mixed into the projection, where that was measured to help.

   scripts/dev/blend_walk_forward.py picks the mix only from earlier matches
   and scores it on later ones. 2026-12-27, CS2 maps 1-2: kills 6.02 against
   the projection's 6.18 (1,782 lines), headshots 3.87 against 3.99 (1,299),
   both clear of zero over matches; weight on the projection 0.25 in the last
   fold of each. Against the LINE the gain is 0.02, so this is a better number
   to expect and not an edge: it always sits on the projection's side. */
const PROJECTION_SHARE = { "cs2|kills|2": 0.25, "cs2|headshots|2": 0.25 };
function blendedEstimate(row) {
  const share = row.prop && (row.prop.map || 1) === 1 && row.prop.lineCount <= 1
    ? PROJECTION_SHARE[`${row.game}|${row.statType}|${row.prop.maps}`] : undefined;
  return share === undefined ? null : share * row.projection + (1 - share) * row.prop.line;
}

function EdgeRow({ row, theme, cfg, fresh, ageMinutes, isDesktop, againstGap }) {
  const { prop, projection, edge } = row;
  // Per row, not per payload: these rows can span fixtures hours apart,
  // and one that has kicked off says so without greying the rest.
  const live = propIsLive(prop);
  const aged = live && !fresh ? ageLabel(ageMinutes) : null;
  // Same affordance as the match cards' PlayerRow: the number on its own
  // is a claim, and the reason to trust or discard it is in the
  // breakdown. A row with no breakdown stays inert rather than opening
  // an empty panel.
  const [open, setOpen] = useState(false);
  const canExpand = !!(row.breakdown && row.player);
  const mapWindow = mapWindowLabel(prop.maps, prop.map);
  const ambiguous = edge === null;
  // The number shown is the one the board is ranked by, so the order on
  // screen always matches the figures printed on it. The raw edge is
  // still said out loud wherever the two differ, because it is what
  // anyone can recompute from the projection and the line beside it.
  const shown = row.adjustedEdge !== null && row.adjustedEdge !== undefined
    ? row.adjustedEdge : edge;
  // The trusted count, not the raw one: a borrowed-roster event's maps
  // were played in another competition, and the chip and the ranking both
  // have to reflect that rather than the size of the pile.
  const evidence = row.evidence !== undefined && row.evidence !== null
    ? row.evidence
    : (row.breakdown ? row.breakdown.evidenceGames : null);
  // Flagged on the band, not on the arithmetic. Comparing the two
  // numbers marked almost every row, because the top band's 0.94 still
  // shifts a mid-sized edge by more than a printed decimal -- 160 of 219
  // rows on a real board, which is the wallpaper problem the evidence
  // chip was shaped to avoid. Only the bands that change the story
  // (0.34 and 0.72) say so.
  const MATERIAL_DISCOUNT = 0.9;
  const realization = lineRealization(row.game, row.statType);
  const discounted = !ambiguous && typeof shown === "number"
    && (edgeMultiplier(evidence) < MATERIAL_DISCOUNT || realization < MATERIAL_DISCOUNT);
  const tone = ambiguous || !live ? theme.textFaint
    : shown > 0 ? theme.good : shown < 0 ? theme.bad : theme.textDim;
  const when = row.when ? new Date(row.when) : null;
  const clock = when && !isNaN(when)
    ? when.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    : "";

  return (
    <div className={canExpand ? "kp-clickable" : undefined}
         onClick={canExpand ? () => setOpen(!open) : undefined}
         style={{ padding: "11px 14px", borderBottom: `1px solid ${theme.steel}`,
                  cursor: canExpand ? "pointer" : "default",
                  background: open ? theme.graphiteLight : "transparent" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontWeight: 600, fontSize: 14, color: theme.text }}>{row.name}</span>
          {row.role && <span style={{ fontSize: 10, color: theme.textFaint, textTransform: "uppercase", letterSpacing: 0.5 }}>{row.role}</span>}
          {/* The board is ranked by edge SIZE, and a big edge off three
              games is the most dangerous row on the screen -- it sorts
              to the top precisely because the model had least to go on. */}
          {row.breakdown && <EvidenceChip games={evidence} compact
                                          borrowed={row.borrowedContext} />}
          {/* A bet against the class gap: over on the smaller-region side
              of an LCK/LPL fixture, or under on the LCK/LPL side. The
              projection already carries classGapMultiplier, but that is
              half the measured gap, and these were the worst bets at
              Demacia Cup -- so the record on exactly these is shown. A
              pill on this row rather than on the fixture line below, which
              is cut off with an ellipsis on a phone. */}
          {row.edge !== null && ((row.classGap === "weaker" && row.edge > 0)
            || (row.classGap === "stronger" && row.edge < 0)) && (
            <span title={`${row.team} is the ${row.classGap === "weaker" ? "smaller-region" : "LCK/LPL"} side against ${row.opponent}. At Demacia Cup and Worlds, LCK/LPL out-killed the smaller leagues' projections in every such match; the projection is adjusted for half of that gap. Bets against the gap (overs on the smaller side, unders on the LCK/LPL side) have gone ${againstGap && againstGap.n ? `${againstGap.won} of ${againstGap.n}` : "untested"} on graded lines.`}
                  style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 7px", borderRadius: 999,
                           background: theme.bad + "1c", color: theme.bad, whiteSpace: "nowrap" }}>
              against the class gap{againstGap && againstGap.n ? ` · ${againstGap.won}/${againstGap.n}` : ""}
            </span>
          )}
        </div>
        <div style={{ fontSize: 11, color: theme.textFaint, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {row.team} vs {row.opponent}{clock ? ` · ${clock}` : ""}
          {row.oppKnown === false && (
            /* Said out loud rather than silently folded in. The projection
               is a neutral-opponent estimate: this app has no roster for
               the other side, so the opponent-strength term is 1 and the
               number is less adjusted than the rest of the list. */
            <span title={`No roster for ${row.opponent}, so opponent strength was not applied. The projection is a neutral-opponent estimate.`}
                  style={{ marginLeft: 6, color: theme.accent, opacity: 0.85 }}>
              · no opp adj
            </span>
          )}

        </div>
      </div>

      {isDesktop && (
        <div style={{ textAlign: "right", minWidth: 58 }}>
          <div className="kp-num" style={{ fontSize: 13, color: theme.textDim }}>{projection.toFixed(1)}</div>
          <div style={{ fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase", color: theme.textFaint, marginTop: 2 }}>proj</div>
        </div>
      )}
      <div style={{ textAlign: "right", minWidth: 52 }}>
        <div className="kp-num" style={{ fontSize: 14, fontWeight: 600, color: theme.text }}>{prop.line}</div>
        <div style={{ fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase", color: theme.textFaint, marginTop: 2 }}>line</div>
      </div>
      <div style={{ textAlign: "right", minWidth: 72 }}>
        <div className="kp-num" style={{ fontSize: 15, fontWeight: 700, color: tone }}
             title={discounted
               ? `Raw edge ${edge > 0 ? "+" : ""}${edge.toFixed(1)}, cut to `
                 + `${shown > 0 ? "+" : ""}${shown.toFixed(1)}. It rests on `
                 + `${Math.round(evidence || 0)} games, and measured on past seasons about `
                 + `${Math.round(100 * edgeMultiplier(evidence))}% of a claimed edge at that `
                 + `sample size actually materialises.`
                 + (realization < 1
                   ? ` Against posted lines, ${Math.round(100 * realization)}% of this stat's `
                     + `edges have shown up on the graded record.`
                   : "")
               : undefined}>
          {ambiguous ? `${prop.lineCount} lines`
            : !live ? "started"
            : `${shown > 0 ? "OVER +" : shown < 0 ? "UNDER " : ""}${shown === 0 ? "0.0" : Math.abs(shown).toFixed(1)}`}
        </div>
        <div style={{ fontSize: 9, letterSpacing: 0.6, textTransform: "uppercase", color: theme.textFaint, marginTop: 2 }}>
          {/* Printed on the row, not left to a tooltip: someone scanning
              for the biggest number is exactly the person who needs to
              know this one was cut, and they are not hovering. */}
          {!live ? `${mapWindow} · started`
            : discounted
            ? `${mapWindow} · from ${edge > 0 ? "+" : ""}${edge.toFixed(1)}${aged ? ` · ${aged}` : ""}`
            : aged ? `${mapWindow} · ${aged}`
            : mapWindow}
        </div>
      </div>
      </div>
      {open && canExpand && (
        // games={prop.maps} on purpose: collectEdges projected this row
        // over the LINE's window, so the detail has to describe that same
        // window or its per-game maths would not multiply out to the
        // number shown above it.
        <div style={{ marginTop: 12 }}>
          {blendedEstimate(row) !== null && (
            <div style={{ fontSize: 12, color: theme.textDim, marginBottom: 10 }}>
              Closest single guess: <b className="kp-num" style={{ color: theme.text }}>{blendedEstimate(row).toFixed(1)}</b>.
              That is a quarter our projection and three quarters the line. On past CS2 maps 1–2 lines this mix landed
              closer to the real result than our projection alone; it does not make a pick better.
            </div>
          )}
          <ProjectionDetail r={row.breakdown} p={row.player} cfg={cfg} games={prop.maps}
                            pastMatches={row.pastMatches} team={row.team} />
        </div>
      )}
    </div>
  );
}

/* The board, split into one section per map window.

   Map 1, maps 1-2 and maps 1-3 are three different markets. They are
   priced separately, they are settled separately, and the model's record
   on one says nothing about its record on another -- so they are read
   separately too, rather than interleaved by edge into a single column
   where the only thing telling them apart is a 9px label.

   Ranking inside a section is whatever order the rows arrived in, which
   is rankEdges' global order: filtering preserves it, so the top of each
   section is still that section's best row. */
function windowSections(rows) {
  const byWindow = new Map();
  for (const row of rows) {
    const maps = typeof row.maps === "number" ? row.maps
      : (row.prop && typeof row.prop.maps === "number" ? row.prop.maps : -1);
    const first = (row.prop && row.prop.map) || 1;
    const key = `${first}:${maps}`;
    if (!byWindow.has(key)) byWindow.set(key, { maps, map: first, rows: [] });
    byWindow.get(key).rows.push(row);
  }
  return [...byWindow.values()]
    .sort((a, b) => a.maps - b.maps || a.map - b.map);
}

/* The board, ranked. See collectEdges for why this view exists at all. */
function EdgesTab({ regionsData, regionList, regionLabels, weights, statType, game, isDesktop }) {
  const theme = useTheme();
  const propsData = useProps();
  const fresh = propsAreFresh(propsData);
  const ageMinutes = propsAgeMinutes(propsData);
  const cfg = STAT_TYPES[statType];
  const rows = collectEdges(regionsData, regionList, propsData, weights, statType, game);
  const startedCount = rows.filter((r) => !propIsLive(r.prop)).length;

  /* What this board has actually done, shown ON the board.
     A ranked list asserts that its top is better than its middle, and
     that assertion is testable -- so it is tested here rather than left
     for the reader to take on faith from a tab they may never open. */
  const results = useGradedResults();
  const graded = useMemo(
    () => (results ? modelRecord(regionsData, regionList, results, weights, statType) : []),
    [results, regionsData, regionList, weights, statType]);
  const record = useMemo(() => (graded.length ? recordVsLine(graded) : null), [graded]);
  const againstGap = useMemo(() => againstClassGapRecord(graded, regionsData), [graded, regionsData]);
  const ranking = useMemo(() => (graded.length ? rankingIsInformative(graded) : null), [graded]);
  const BREAKEVEN = 0.524;

  const note = (text) => (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                  ...elevation(), padding: "18px 20px", fontSize: 12.5, color: theme.textFaint, lineHeight: 1.6 }}>
      {text}
    </div>
  );

  if (!propsData) {
    return note(<>No lines loaded. <code>props.json</code> is produced by <code>scripts/scrape_props.py</code> from a
      payload saved out of a browser — see “Prop lines” in the README. The projections on the other tabs do not
      depend on it.</>);
  }
  if (!rows.length && staleBoardNote(propsData)) return note(staleBoardNote(propsData));
  if (!rows.length) {
    return note(<>Lines are loaded, but none of them belong to a player in an upcoming {cfg.label.toLowerCase()} fixture
      this app tracks. That is usually the board being a league outside the tracked regions rather than anything
      broken — <code>scripts/dev/inspect_props_payload.py --names</code> says which.</>);
  }

  const withEdge = rows.filter((r) => r.edge !== null);
  // The biggest number on the board is the biggest ADJUSTED one, because
  // that is the order the board is in. Quoting the raw maximum beside a
  // list sorted the other way would describe a screen nobody is looking at.
  // And a LIVE one: a started row prints "started" instead of its edge,
  // so quoting it described a number nobody could find on the screen.
  const top = withEdge.find((r) => propIsLive(r.prop)) || null;
  const best = top
    ? Math.abs(top.adjustedEdge !== null && top.adjustedEdge !== undefined
        ? top.adjustedEdge : top.edge)
    : 0;
  const anyDiscounted = withEdge.some((r) => r.breakdown
    && (edgeMultiplier(r.evidence !== undefined ? r.evidence : r.breakdown.evidenceGames) < 0.9
        || lineRealization(r.game, r.statType) < 0.9));

  /* A board that nearly all points one way is a statement about the
     model, not a list of opportunities.

     Real edges are scattered: the market is wrong in both directions.
     When almost every line reads the same way, the likelier reading is
     that the model and the market disagree about the EVENT rather than
     about the players -- a level offset, which no amount of per-player
     accuracy will fix and which the reader cannot see by scrolling.

     Found on a real board: 57 of 78 Valorant lines read OVER, every one
     of them a VCT Champions fixture projected from regional form, with
     the market pricing a step up in class that regional form does not
     contain. */
  const ONE_SIDED_MIN_ROWS = 10;
  const ONE_SIDED_SHARE = 0.7;
  const decided = fresh ? withEdge.filter((r) => r.edge !== 0) : [];
  const overs = decided.filter((r) => r.edge > 0).length;
  const lean = decided.length >= ONE_SIDED_MIN_ROWS
    && (overs / decided.length >= ONE_SIDED_SHARE
        || overs / decided.length <= 1 - ONE_SIDED_SHARE)
    ? { overs, n: decided.length, side: overs * 2 > decided.length ? "over" : "under" }
    : null;
  const borrowedCount = withEdge.filter((r) => r.borrowedContext).length;

  return (
    <div>
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                    ...elevation(), overflow: "hidden" }}>
        <div style={{ padding: "13px 16px", borderBottom: `1px solid ${theme.steel}`,
                      display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13, fontWeight: 600, color: theme.text }}>
            {rows.length} posted {rows.length === 1 ? "line" : "lines"}
          </span>
          <span style={{ fontSize: 11.5, color: theme.textFaint }}>
            ranked by evidence-adjusted edge · biggest {best.toFixed(1)}
          </span>
          {/* Informational now, not a refusal. Edges ARE drawn on an old
              payload, because a line whose match has not been played is
              still the line; what the reader needs is the caveat, which
              is the age itself. Amber rather than red for the same
              reason — it is a thing to know, not a thing that went
              wrong. */}
          {!fresh && (
            <span style={{ fontSize: 11, color: theme.textDim, marginLeft: "auto" }}>
              lines fetched {ageLabel(ageMinutes)} — still priced, but they move
            </span>
          )}
          {startedCount > 0 && (
            <span style={{ fontSize: 11, color: theme.textFaint, marginLeft: !fresh ? 0 : "auto" }}>
              {startedCount} {startedCount === 1 ? "fixture has" : "fixtures have"} started
            </span>
          )}
        </div>
        {record && record.winRate && (
          <div style={{ padding: "11px 16px", borderBottom: `1px solid ${theme.steel}`,
                        fontSize: 11.5, lineHeight: 1.6, color: theme.textDim }}>
            <strong style={{ color: theme.text }}>
              This board's record: {(100 * record.winRate.mean).toFixed(1)}%
            </strong>{" "}
            when the projection disagreed with the line, over {record.matches} matches
            {" "}(95% CI {(100 * record.winRate.lo).toFixed(1)}–{(100 * record.winRate.hi).toFixed(1)}%).
            Breakeven at −110 is {(100 * BREAKEVEN).toFixed(1)}%
            {record.winRate.lo > BREAKEVEN ? ", which this clears."
              : record.winRate.hi < BREAKEVEN ? ", which this is below."
              : ", and that interval still contains it — nothing here is established yet."}
            {ranking && !ranking.informative && (
              <>
                {" "}Rows are sorted by the size of the disagreement, but a bigger one has
                {" "}<strong style={{ color: theme.text }}>not</strong> won more often so far
                {" "}({(100 * ranking.big.mean).toFixed(0)}% at {ranking.threshold}+ against
                {" "}{(100 * ranking.small.mean).toFixed(0)}% below it), so read the order as
                {" "}a sort, not a ranking of confidence.
              </>
            )}
            {ranking && ranking.informative && (
              <>
                {" "}Rows above {ranking.threshold} have won {(100 * ranking.big.mean).toFixed(0)}%
                {" "}against {(100 * ranking.small.mean).toFixed(0)}% below it.
              </>
            )}
          </div>
        )}
        {!isTradeableCell(game, statType) && (
          <div style={{ padding: "11px 16px", borderBottom: `1px solid ${theme.steel}`,
                        background: `${theme.bad}0E`, fontSize: 12, lineHeight: 1.55,
                        color: theme.textDim }}>
            <strong style={{ color: theme.text }}>Unproven against the line.</strong>{" "}
            {cfg.label} edges in this game have not beaten the posted line on matches the
            model was not fitted to, either because they lost to it or because there are
            too few graded lines to say. Treat these as projections, not bets.
          </div>
        )}
        {lean && (
          <div style={{ padding: "11px 16px", borderBottom: `1px solid ${theme.steel}`,
                        background: `${theme.accent}0E`, fontSize: 12, lineHeight: 1.55,
                        color: theme.textDim }}>
            <strong style={{ color: theme.text }}>
              {lean.overs} of {lean.n} lines read {lean.side.toUpperCase()}.
            </strong>{" "}
            Edges that nearly all point one way usually mean the model and the market
            disagree about the fixture rather than about the players — a level offset,
            which per-player accuracy cannot fix.
            {borrowedCount === withEdge.length && withEdge.length > 0 && (
              <> Every line here is for an event with no completed matches yet, so the
                 projections come from the players’ form in another competition. The
                 market is pricing something about this event that that form does not
                 contain.</>
            )}
          </div>
        )}
        {windowSections(rows).map(({ maps, map: firstMap, rows: section }) => (
          <Fragment key={`${firstMap}:${maps}`}>
            {/* Named even when it is the only section on the board. A
                reader who cannot see which maps they are looking at has
                to infer it from the line, and the whole point of
                separating the windows is that the inference is wrong as
                soon as a second one appears. */}
            <div style={{ padding: "9px 16px", borderTop: `1px solid ${theme.steel}`,
                          borderBottom: `1px solid ${theme.steel}`, background: theme.graphiteLight,
                          display: "flex", alignItems: "baseline", gap: 8 }}>
              <span style={{ fontSize: 10.5, letterSpacing: 1, textTransform: "uppercase",
                             fontWeight: 700, color: theme.textDim }}>
                {maps > 0 ? mapWindowLabel(maps, firstMap) : "window not stated"}
              </span>
              <span style={{ fontSize: 11, color: theme.textFaint }}>
                {section.length} {section.length === 1 ? "line" : "lines"}
              </span>
            </div>
            {section.map((row, i) => (
              <EdgeRow key={`${row.game}-${row.name}-${row.team}-${maps}-${i}`} row={row} theme={theme} cfg={cfg}
                       againstGap={againstGap}
                       fresh={fresh} ageMinutes={ageMinutes} isDesktop={isDesktop} />
            ))}
          </Fragment>
        ))}
      </div>
      <ComboSection regionsData={regionsData} propsData={propsData} weights={weights}
                    statType={statType} game={game} cfg={cfg} isDesktop={isDesktop} />
      <div style={{ fontSize: 11, color: theme.textFaint, marginTop: 10, lineHeight: 1.6 }}>
        Edge is the projection minus the line, over the line’s own map window, discounted by how much evidence
        the projection rests on. Measured over past seasons, a disagreement built on fewer than four games
        realises about a third of its face value, and one built on twelve or more realises almost all of it — so
        ranking on the raw number promoted the rows the model knew least about. {lineRealization(game, statType) < 1
          && `This stat's edges are also cut to ${Math.round(100 * lineRealization(game, statType))}%: that is the share of past edges against posted lines that actually showed up. `}{anyDiscounted && "A row that was cut shows the figure it came from beside its map window. "}
        It is a model disagreeing with a market, not a prediction of the result — and the model is the same one
        the accuracy figures on the Future tab describe.
      </div>
    </div>
  );
}

/* The combo lines for this game and stat, under the single-player board and
   visibly apart from it: they are a different product with no graded record
   yet, and sitting inside the ranked list would lend them that list's
   evidence. Renders nothing when the board carries no combos. */
function ComboSection({ regionsData, propsData, weights, statType, game, cfg, isDesktop }) {
  const theme = useTheme();
  const rows = useMemo(() => collectComboEdges(regionsData, propsData, weights, statType, game),
                       [regionsData, propsData, weights, statType, game]);
  const results = useGradedResults();
  if (!rows.length) return null;
  const graded = ((results && results.combos && results.combos.graded) || []).filter((r) => r.game === game);
  const pad = isDesktop ? "12px 18px" : "12px 14px";
  return (
    <div style={{ marginTop: 16, background: theme.graphite, border: `1px solid ${theme.steel}`,
                  ...cardShape(theme), ...elevation(), overflow: "hidden" }}>
      <div style={{ padding: "14px 18px", borderBottom: `1px solid ${theme.steel}`, display: "flex",
                    alignItems: "center", gap: 10, flexWrap: "wrap",
                    background: `linear-gradient(90deg, ${theme.accent2}14, transparent 60%)` }}>
        <span style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center",
                       background: theme.grad, flexShrink: 0 }}>
          <Icon name="layers" size={15} stroke={2.2} color={theme.onAccent} />
        </span>
        <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: 15 }}>Combos</span>
        <span style={{ fontSize: 11.5, color: theme.textFaint }}>
          {rows.length} posted {rows.length === 1 ? "line" : "lines"} · two or more players added together
        </span>
        <span className="kp-chip" style={{ marginLeft: "auto", fontSize: 10, fontWeight: 800, letterSpacing: 0.8,
          textTransform: "uppercase", color: theme.accent, background: theme.accentSoft, border: `1px solid ${theme.accentBorder}` }}>
          Unvalidated
        </span>
      </div>
      <div style={{ padding: "10px 18px", borderBottom: `1px solid ${theme.steel}`, fontSize: 11.5,
                    lineHeight: 1.6, color: theme.textDim }}>
        Each player is projected over the line’s maps and the projections are added. The σ beside an
        edge is the model’s combined error for those players, with teammates’ errors treated as moving
        together, using a correlation measured on single lines rather than on combos.{" "}
        <strong style={{ color: theme.text }}>
          {graded.length
            ? `${graded.length} combo ${graded.length === 1 ? "line has" : "lines have"} been graded so far — too few to say anything about these edges.`
            : "No combo line has been graded yet, so nothing here is measured."}
        </strong>{" "}
        Every combo on the board is now being recorded so that changes.
      </div>
      {rows.map((row, i) => {
        const c = row.combo;
        const live = propIsLive(c);
        const over = row.edge !== null && row.edge > 0;
        const tone = row.edge === null || !live ? theme.textFaint : over ? theme.good : theme.bad;
        return (
          <div key={`${c.player}-${windowKey(c)}-${c.start_time}-${i}`}
               style={{ padding: pad, borderTop: i ? `1px solid ${theme.steelSoft}` : "none",
                        display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", opacity: live ? 1 : 0.6 }}>
            <div style={{ flex: "1 1 240px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {c.players.map((p, j) => (
                  <Fragment key={p.team + p.player}>
                    {j > 0 && <span style={{ color: theme.textFaint, fontWeight: 700 }}>+</span>}
                    <TeamTag name={p.player} size={14}
                      color={teamColorOf((regionsData[p.region] || {}).teams, p.team, theme.textDim)} />
                  </Fragment>
                ))}
              </div>
              <div style={{ fontSize: 11.5, color: theme.textFaint, marginTop: 4 }}>
                {row.reason
                  ? row.reason
                  : <>{row.legs.map((l) => `${l.name} ${l.projection.toFixed(1)}`).join(" + ")}
                      {" · "}{mapWindowLabel(c.maps, c.map)}{" · "}
                      {row.sameTeam ? "same roster" : "across rosters"}
                      {!live && " · started"}</>}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
              <div style={{ textAlign: "right" }}>
                <div className="kp-num" style={{ fontSize: 15, fontWeight: 700 }}>{c.line}</div>
                <div style={{ fontSize: 9, letterSpacing: 1, color: theme.textFaint, fontWeight: 700 }}>
                  {c.lineCount > 1 ? `${c.lineCount} LINES` : "LINE"}
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="kp-num" style={{ fontSize: 15, fontWeight: 700, color: theme.textDim }}>
                  {row.projection === null ? "—" : row.projection.toFixed(1)}
                </div>
                <div style={{ fontSize: 9, letterSpacing: 1, color: theme.textFaint, fontWeight: 700 }}>PROJ</div>
              </div>
              <span title={row.spread ? `combined error ±${row.spread.toFixed(1)} ${cfg.label.toLowerCase()}` : undefined}
                style={{ minWidth: 86, textAlign: "center", padding: "5px 10px", borderRadius: 10,
                         background: `${tone}1a`, border: `1px solid ${tone}44` }}>
                <span className="kp-num" style={{ display: "block", fontSize: 12, fontWeight: 800, color: tone }}>
                  {row.edge === null ? "no edge" : !live ? "started"
                    : `${over ? "OVER" : "UNDER"} ${over ? "+" : ""}${row.edge.toFixed(1)}`}
                </span>
                <span className="kp-num" style={{ display: "block", fontSize: 9.5, color: theme.textFaint }}>
                  {row.z === null ? (c.lineCount > 1 ? "market line not named" : "\u00a0") : `${Math.abs(row.z).toFixed(2)} σ`}
                </span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* The record. Deliberately austere: this screen either has enough evidence
   to say something or it says it does not, and it never splits the
   difference with an encouraging number off a handful of bets. */
const RECORD_MIN_SAMPLE = 30;

/* The graded record, fetched once per component that needs it.

   Lifted out of RecordTab because the EDGES board needs it too, and for
   a reason worth stating: that board is a ranked list, and a ranked
   list asserts that the top of it is better than the middle. The
   measured record says it is not -- bigger disagreements have not won
   more often. A board making that claim while the evidence sits one tab
   away is the kind of thing a paying reader is entitled to be annoyed
   about.

   undefined = still loading, null = unavailable.

   One request per page load, shared, as useNews does. Each tab used to
   fetch its own copy on every visit, and the graded record is cached on
   the results object's identity, so every visit to Edges, Record or
   Parlays re-projected the whole record from scratch. */
let gradedResultsRequest = null;
let gradedResultsValue;
function useGradedResults() {
  const [results, setResults] = useState(gradedResultsValue);
  useEffect(() => {
    let live = true;
    if (!gradedResultsRequest) {
      gradedResultsRequest = fetch(DATA_URL_RESULTS, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)
        .then((data) => { gradedResultsValue = data; return data; });
    }
    gradedResultsRequest.then((data) => { if (live) setResults(data); });
    return () => { live = false; };
  }, []);
  return results;
}

/* Has a bigger disagreement actually won more often?

   Returns null until there is enough to say. The comparison is the top
   band against everything below it, both clustered on the match, and it
   answers "is the top of this board worth more than the rest of it" --
   which is the only thing the ranking claims. */
function rankingIsInformative(rows, threshold = 2) {
  const decided = rows.filter((r) => r.result !== "push" && typeof r.edge === "number");
  const big = decided.filter((r) => Math.abs(r.edge) >= threshold);
  const small = decided.filter((r) => Math.abs(r.edge) < threshold);
  const rate = (set) => clusteredMean(
    groupByMatch(set).map((m) => m.filter((r) => r.won).length / m.length));
  const bigRate = rate(big), smallRate = rate(small);
  if (!bigRate || !smallRate || big.length < 30 || small.length < 30) return null;
  return {
    big: bigRate, small: smallRate, threshold,
    // "Informative" only if the top band's interval clears the bottom
    // band's point estimate. Anything less is two noisy numbers that
    // happen to be ordered.
    informative: bigRate.lo > smallRate.mean,
  };
}

/* ---------- The parlay ladder, on screen -----------------------------------

   Cross-game on purpose: the legs are ranked in units of the model's own
   error, which is what makes a CS2 kills line and a LoL kills line comparable
   at all, so there is no reason to keep them on separate boards.

   WHAT IS WITHHELD AND WHAT IS NOT. The per-prop probability is withheld until
   parlayEvidence says the ranking separates -- see the long note there. What is
   shown regardless:

     the legs            a fact about the board
     the multiplier      a fact about the board (check it against yours)
     the break-even      arithmetic on the multiplier: (1/M)^(1/n)
     EV at the MEASURED rate   arithmetic on the hit rate this app has actually
                               recorded, clustered on the match. Not a model
                               claim. It is the most useful number here and it
                               is currently negative at every entry size.

   That last one is the point of shipping this now rather than later. A reader
   can see exactly what the model would have to reach before any rung is worth
   playing, and exactly how far short it currently falls. */
function useModelProjections() {
  const [payload, setPayload] = useState(undefined);
  useEffect(() => {
    let live = true;
    fetch(DATA_URL_PROJECTIONS, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (live) setPayload(data); })
      .catch(() => { if (live) setPayload(null); });
    return () => { live = false; };
  }, []);
  return payload;
}

/* The model's own projections for the posted board, written by
   scripts/publish_projections.py and committed by the scrape workflow.

   THE BENCHMARK SITS AT THE TOP AND IS NOT DECORATION. Every cell with enough
   graded props says the same thing right now: the posted line predicts the
   outcome slightly better than this model does. While that is true a
   disagreement between the two is not evidence the line is wrong -- it is the
   model being wrong in a direction that happens to be visible. Showing the
   projections without showing that would be selling an edge the measurement
   does not support, so they ship together and the losing cells are coloured
   like losing cells.

   No stake and no bankroll appear here. Those live in a private store; this
   page is served from a public repo. */
function ProjectionsTab({ isDesktop }) {
  const theme = useTheme();
  const payload = useModelProjections();
  const [game, setGame] = useState("all");
  const [sort, setSort] = useState("disagreement");
  const [minConfidence, setMinConfidence] = useState("low");

  const rows = useMemo(() => {
    const all = (payload && payload.projections) || [];
    const rank = { low: 0, medium: 1, high: 2 };
    const kept = all.filter((r) => (game === "all" || r.game === game)
      && rank[r.confidence] >= rank[minConfidence]);
    const projectionOf = (r) => {
      const said = (r.reasons || []).find((x) => x.startsWith("projects "));
      const found = said && said.match(/projects ([\d.]+) against a line of ([\d.]+)/);
      return found ? { projection: Number(found[1]), line: Number(found[2]) } : null;
    };
    const withGap = kept.map((r) => {
      const got = projectionOf(r);
      return { ...r, projection: got ? got.projection : null,
               gap: got ? got.projection - r.line : null };
    });
    withGap.sort((a, b) => {
      if (sort === "confidence") return b.p_win - a.p_win;
      if (sort === "start") return String(a.start_time).localeCompare(String(b.start_time));
      const ga = a.gap === null ? -1 : Math.abs(a.gap);
      const gb = b.gap === null ? -1 : Math.abs(b.gap);
      return gb - ga;
    });
    return withGap;
  }, [payload, game, sort, minConfidence]);

  if (payload === undefined) {
    return <div style={{ padding: 24, color: theme.textDim }}>Loading projections…</div>;
  }
  if (!payload || !(payload.projections || []).length) {
    return (
      <div style={{ padding: 24, color: theme.textDim, lineHeight: 1.6 }}>
        No projections published yet. They are written by
        <code style={{ margin: "0 6px" }}>scripts/publish_projections.py</code>
        and committed by the scrape workflow; the file appears once that has run.
      </div>
    );
  }

  const benchmark = payload.benchmark || [];
  const ahead = benchmark.filter((b) => b.ahead).length;
  const card = {
    background: theme.graphite, border: `1px solid ${theme.steel}`,
    borderRadius: 10, padding: isDesktop ? 16 : 12, marginBottom: 14,
  };

  return (
    <div style={{ padding: isDesktop ? 16 : 10 }}>
      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 6 }}>
          How good is this model, really?
        </div>
        <div style={{ color: theme.textDim, fontSize: 13, lineHeight: 1.6, marginBottom: 10 }}>
          Mean error of the projection against what the player actually did,
          next to the same figure for the posted line, over {payload.graded_props}
          {" "}graded props. A model that cannot beat the line as a predictor has
          no information the market lacks, so its disagreements are not edges.
        </div>
        {benchmark.length === 0 ? (
          <div style={{ color: theme.textDim, fontSize: 13 }}>
            Not enough graded props yet to measure.
          </div>
        ) : (
          <table className="kp-table">
            <thead>
              <tr style={{ textAlign: "left" }}>
                <th>cell</th>
                <th className="n">props</th>
                <th className="n">model</th>
                <th className="n">line</th>
                <th className="n">gap</th>
              </tr>
            </thead>
            <tbody>
              {benchmark.map((b) => (
                <tr key={b.cell}>
                  <td style={{ fontWeight: 600 }}>{b.cell}</td>
                  <td className="n" style={{ color: theme.textDim }}>{b.n}</td>
                  <td className="n">{b.model_mae.toFixed(2)}</td>
                  <td className="n" style={{ color: theme.textDim }}>{b.line_mae.toFixed(2)}</td>
                  <td className="n">
                    <span style={{ display: "inline-block", minWidth: 52, padding: "2px 8px", borderRadius: 999, fontWeight: 800,
                      color: b.ahead ? theme.good : theme.bad, background: `${b.ahead ? theme.good : theme.bad}1a` }}>
                      {b.gap > 0 ? "+" : ""}{b.gap.toFixed(2)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ marginTop: 10, fontSize: 13, fontWeight: 600,
                      color: ahead ? theme.good : theme.bad }}>
          {ahead > 0
            ? `Ahead of the line in ${ahead} of ${benchmark.length} cells.`
            : "Behind the line in every measured cell — treat these as projections, not as picks."}
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
        <select value={game} onChange={(e) => setGame(e.target.value)}
                className="kp-select">
          <option value="all">every game</option>
          {GAME_LIST.map((g) => <option key={g} value={g}>{GAMES[g].label}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}
                className="kp-select">
          <option value="disagreement">biggest disagreement with the line</option>
          <option value="confidence">model's own confidence</option>
          <option value="start">soonest to lock</option>
        </select>
        <select value={minConfidence} onChange={(e) => setMinConfidence(e.target.value)}
                className="kp-select">
          <option value="low">any amount of history</option>
          <option value="medium">8+ maps of history</option>
          <option value="high">20+ maps of history</option>
        </select>
        <div style={{ color: theme.textDim, alignSelf: "center", fontSize: 13 }}>
          {rows.length} of {payload.projections.length} shown
        </div>
      </div>

      <div style={{ overflowX: "auto", background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: "4px 6px" }}>
        <table className="kp-table">
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>player</th>
              <th>stat</th>
              <th className="n">line</th>
              <th className="n">projection</th>
              <th className="n">gap</th>
              <th>side</th>
              <th className="n">model says</th>
              <th>history</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 200).map((r) => {
              const sideTone = /over/i.test(r.side || "") ? theme.good : /under/i.test(r.side || "") ? theme.bad : theme.textDim;
              const histTone = r.confidence === "high" ? theme.good : r.confidence === "medium" ? theme.accent : theme.textFaint;
              return (
              <tr key={r.prop_id}>
                <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                  {r.player}
                  <span style={{ color: theme.textFaint, fontWeight: 500, fontSize: 12 }}> {r.team}</span>
                  {r.odds_type !== "standard" && (
                    <span style={{ marginLeft: 7, fontSize: 9.5, fontWeight: 800, letterSpacing: 0.5, textTransform: "uppercase",
                      padding: "1px 6px", borderRadius: 999, color: r.odds_type === "demon" ? theme.bad : theme.good,
                      border: `1px solid ${r.odds_type === "demon" ? theme.bad : theme.good}55` }}>
                      {r.odds_type}
                    </span>
                  )}
                </td>
                <td style={{ color: theme.textDim, whiteSpace: "nowrap" }}>
                  {r.stat} · {mapWindowLabel(r.maps, r.map || Number((/:\d+@(\d+):/.exec(r.prop_id || "") || [])[1]) || 1)}
                </td>
                <td className="n" style={{ fontWeight: 700 }}>{r.line}</td>
                <td className="n" style={{ color: theme.textDim }}>
                  {r.projection === null ? "—" : r.projection.toFixed(1)}
                </td>
                <td className="n" style={{ fontWeight: 800, color: r.gap === null ? theme.textFaint : r.gap > 0 ? theme.good : theme.bad }}>
                  {r.gap === null ? "—" : `${r.gap > 0 ? "+" : ""}${r.gap.toFixed(1)}`}
                </td>
                <td>
                  <span style={{ textTransform: "uppercase", fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6,
                    padding: "2px 8px", borderRadius: 999, color: sideTone, background: `${sideTone}1a` }}>{r.side}</span>
                </td>
                <td className="n">
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <span aria-hidden="true" style={{ width: 42, height: 5, borderRadius: 999, background: theme.steelSoft, overflow: "hidden" }}>
                      <span style={{ display: "block", width: `${Math.max(0, Math.min(100, r.p_win * 100))}%`, height: "100%",
                        background: theme.grad, borderRadius: 999 }} />
                    </span>
                    {(r.p_win * 100).toFixed(0)}%
                  </span>
                </td>
                <td>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: theme.textDim }}>
                    <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: "50%", background: histTone }} />
                    {r.confidence}
                  </span>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ color: theme.textDim, fontSize: 12, marginTop: 12, lineHeight: 1.6 }}>
        Generated {payload.generated_at} from a board fetched
        {" "}{payload.board_fetched_at}. {payload.caveat}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- Simulator

   Every upcoming fixture played 10,000 times by scripts/propedge/series_sim.py
   and summarised by scripts/publish_simulations.py into simulations.json. In
   each run the series is played map by map: a map winner (bookmaker price
   where captured, Elo otherwise), a real past map of each team with that
   result, kills set so one side's equal the other's deaths, and each
   player's line from that real map scaled to fit. So the runs keep what a
   single projection cannot: stomps, short series that void maps-1-3 lines,
   and teammates rising and falling together.

   WHAT IT IS NOT: a better number to bet on. Scored point in time on the
   graded record (scripts/dev/simulation_backtest.py), its own P(over) was
   worse than the model's and the projection-anchored version only tied it,
   so every line shows both and the model's is the one the rest of the app
   uses. Where it was better is in how often two legs of one match land the
   same way, which is what a slip needs -- not yet by enough to switch the
   slip pricing over. The verdict ships in the file and is shown on the tab. */
function useSimulations() {
  const [payload, setPayload] = useState(undefined);
  useEffect(() => {
    let live = true;
    fetch(DATA_URL_SIMULATIONS, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => { if (live) setPayload(data); })
      .catch(() => { if (live) setPayload(null); });
    return () => { live = false; };
  }, []);
  return payload;
}

const SIM_STAT_LABELS = { k: "kills", d: "deaths", a: "assists", hs: "headshots" };

function simPct(x, digits = 0) {
  return typeof x === "number" && isFinite(x) ? `${(100 * x).toFixed(digits)}%` : "—";
}

function simOver(hist, line) {
  if (!hist || !hist.counts) return null;
  let over = 0, push = 0, n = 0;
  hist.counts.forEach((c, i) => {
    const v = hist.min + i;
    n += c;
    if (v > line) over += c; else if (v === line) push += c;
  });
  const decided = n - push;
  return decided > 0 ? over / decided : null;
}

function SimBar({ value, tone, theme, width = 60 }) {
  return (
    <span aria-hidden="true" style={{ display: "inline-block", width, height: 6, borderRadius: 999,
      background: theme.steelSoft, overflow: "hidden", verticalAlign: "middle" }}>
      <span style={{ display: "block", width: `${Math.max(0, Math.min(100, 100 * (value || 0)))}%`,
        height: "100%", background: tone || theme.grad, borderRadius: 999 }} />
    </span>
  );
}

/* A distribution as columns, with an optional line drawn through it: bars
   above the line in the good colour, at or below it in the dim one. */
function SimHistogram({ hist, line, theme, height = 56, label }) {
  if (!hist || !hist.counts || !hist.counts.length) return null;
  const counts = hist.counts;
  // Trim the empty tails that a handful of extreme runs leave.
  const total = counts.reduce((a, b) => a + b, 0);
  let lo = 0, hi = counts.length - 1, acc = 0;
  while (lo < hi && (acc + counts[lo]) / total < 0.005) { acc += counts[lo]; lo++; }
  acc = 0;
  while (hi > lo && (acc + counts[hi]) / total < 0.005) { acc += counts[hi]; hi--; }
  const shown = counts.slice(lo, hi + 1);
  const peak = Math.max(...shown, 1);
  const first = hist.min + lo;
  return (
    <div>
      <div role="img" aria-label={label || "distribution"}
           style={{ display: "flex", alignItems: "flex-end", gap: shown.length > 60 ? 0 : 1, height,
                    overflow: "hidden", minWidth: 0 }}>
        {shown.map((c, i) => {
          const v = first + i;
          const above = typeof line === "number" ? v > line : true;
          return (
            <div key={v} title={`${v}: ${(100 * c / total).toFixed(1)}%`}
                 style={{ flex: 1, minWidth: 0, height: `${Math.max(2, 100 * c / peak)}%`,
                          background: above ? theme.accent : theme.steel, borderRadius: "2px 2px 0 0",
                          opacity: typeof line === "number" && !above ? 0.55 : 0.9 }} />
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: theme.textFaint, marginTop: 2 }}>
        <span>{first}</span>
        {typeof line === "number" && <span>line {line}</span>}
        <span>{first + shown.length - 1}</span>
      </div>
    </div>
  );
}

function SimulatorTab({ game, isDesktop }) {
  const theme = useTheme();
  const payload = useSimulations();
  const [allGames, setAllGames] = useState(false);
  const [picked, setPicked] = useState(null);
  const [mapIndex, setMapIndex] = useState(0);
  const [stat, setStat] = useState("k");
  const [windowKey, setWindowKey] = useState("1");
  const [focus, setFocus] = useState(null);
  const [customLine, setCustomLine] = useState("");

  const fixtures = useMemo(() => ((payload && payload.fixtures) || [])
    .filter((f) => allGames || f.game === game), [payload, allGames, game]);
  const fixture = fixtures.find((f) => `${f.game}|${f.teams.join("|")}|${f.start}` === picked) || fixtures[0] || null;
  useEffect(() => { setMapIndex(0); setFocus(null); setCustomLine(""); }, [picked, game]);

  if (payload === undefined) {
    return <div style={{ padding: 24, color: theme.textDim }}>Loading simulations…</div>;
  }
  const card = {
    background: theme.graphite, border: `1px solid ${theme.steel}`,
    borderRadius: 10, padding: isDesktop ? 16 : 12, marginBottom: 14,
  };
  const head = { fontWeight: 700, marginBottom: 8, color: theme.text };
  const dim = { color: theme.textDim, fontSize: 12.5, lineHeight: 1.6 };
  if (!payload || !(payload.fixtures || []).length) {
    return (
      <div style={{ padding: 24, color: theme.textDim, lineHeight: 1.6 }}>
        No simulations published yet. They are written by
        <code style={{ margin: "0 6px" }}>scripts/publish_simulations.py</code>
        after each data or line update; the file appears once that has run.
      </div>
    );
  }

  const bt = payload.backtest && payload.backtest.verdict;
  const gainText = (g) => g ? `${g[0] >= 0 ? "+" : ""}${g[0].toFixed(4)} (95% ${g[1].toFixed(4)} to ${g[2].toFixed(4)})` : "—";
  const verdict = (
    <div style={card}>
      <div style={head}>How far to trust it</div>
      <div style={dim}>
        Each fixture is played {payload.runs.toLocaleString()} times, map by map, from the teams’ own past
        maps. Scored point in time on {payload.backtest ? payload.backtest.props.toLocaleString() : "the"} graded
        props, the engine’s own chance of an over was <strong style={{ color: theme.bad }}>worse</strong> than
        the model’s, and moved onto the model’s projection it only <strong>tied</strong> it — so the model’s
        number stays the one to bet on, and both are shown below. Where it does better is how often two legs in
        one match land the same way{payload.backtest ? ` (${payload.backtest.pairs.toLocaleString()} pairs)` : ""},
        which is what a slip depends on: not yet by enough to switch slip pricing to it.
        {bt && (
          <div style={{ marginTop: 6, fontSize: 11.5, color: theme.textFaint }}>
            log-loss gain vs model — single legs: engine {gainText(bt.engine)}, anchored {gainText(bt.anchored)};
            {" "}pairs: anchored {gainText(bt.pairs_anchored)}
          </div>
        )}
      </div>
    </div>
  );

  const picker = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
      <select className="kp-select" value={fixture ? `${fixture.game}|${fixture.teams.join("|")}|${fixture.start}` : ""}
              onChange={(e) => setPicked(e.target.value)} aria-label="fixture"
              style={{ maxWidth: "100%", minWidth: 0 }}>
        {fixtures.map((f) => {
          const key = `${f.game}|${f.teams.join("|")}|${f.start}`;
          const when = new Date(f.start);
          return (
            <option key={key} value={key}>
              {allGames ? `${GAMES[f.game] ? GAMES[f.game].label : f.game} · ` : ""}{f.teams[0]} v {f.teams[1]}
              {" "}· {isNaN(when) ? f.date : when.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
            </option>
          );
        })}
      </select>
      <label style={{ fontSize: 12.5, color: theme.textDim, display: "inline-flex", gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={allGames} onChange={(e) => setAllGames(e.target.checked)} />
        every game
      </label>
      <span style={{ fontSize: 12, color: theme.textFaint }}>{fixtures.length} fixtures simulated</span>
    </div>
  );

  if (!fixture) {
    return (
      <div style={{ padding: isDesktop ? 16 : 10 }}>
        {verdict}{picker}
        <div style={{ ...card, ...dim }}>No upcoming fixture in this game had enough history on both sides to simulate.</div>
      </div>
    );
  }

  const [ta, tb] = fixture.teams;
  const scoreRows = Object.entries(fixture.series.scores)
    .map(([score, p]) => { const [a, b] = score.split("-").map(Number); return { score, p, aWins: a > b }; })
    .sort((x, y) => (y.aWins - x.aWins) || (x.aWins ? (Number(x.score.split("-")[1]) - Number(y.score.split("-")[1]))
                                                      : (Number(y.score.split("-")[0]) - Number(x.score.split("-")[0]))));
  const maps = fixture.maps || [];
  const m = maps[Math.min(mapIndex, maps.length - 1)];
  const stats = Object.keys(fixture.players[0] ? fixture.players[0].stats : { k: 1 });
  const windows = Array.from(new Set(fixture.players.flatMap((p) => Object.keys((p.stats[stat] || {})))))
    .sort((a, b) => Number(a) - Number(b));
  const win = windows.includes(windowKey) ? windowKey : windows[0];
  const winLabel = (w) => mapWindowLabel(Number(w), 1);
  const focusPlayer = fixture.players.find((p) => `${p.side}|${p.player}` === focus) || null;

  const series = (
    <div style={card}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "baseline" }}>
        <div style={head}>{ta} v {tb} · Bo{fixture.best_of}{fixture.block ? ` · ${fixture.block}` : ""}</div>
        <div style={{ fontSize: 11.5, color: theme.textFaint }}>
          map win {simPct(fixture.p_map)} for {ta}, from {fixture.p_map_source === "odds" ? "the bookmaker’s price" : `Elo (${Math.round(fixture.elo[0])} v ${Math.round(fixture.elo[1])})`}
          {(fixture.kill_factors || []).some((x) => Math.abs(x - 1) > 1e-6) &&
            ` · kill factors ${fixture.kill_factors.map((x) => x.toFixed(2)).join(" / ")}`}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "6px 0 12px" }}>
        <span style={{ fontWeight: 800, minWidth: 44 }}>{simPct(fixture.series.a_win)}</span>
        <div style={{ flex: 1, height: 10, borderRadius: 999, overflow: "hidden", display: "flex", background: theme.steelSoft }}>
          <div style={{ width: `${100 * fixture.series.a_win}%`, background: theme.accent }} />
          <div style={{ flex: 1, background: theme.steel }} />
        </div>
        <span style={{ fontWeight: 800, minWidth: 44, textAlign: "right" }}>{simPct(1 - fixture.series.a_win)}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isDesktop ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)", gap: 14 }}>
        <div>
          <div style={{ ...dim, fontWeight: 600, marginBottom: 4 }}>Series score</div>
          {scoreRows.map((r) => (
            <div key={r.score} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginBottom: 3 }}>
              <span style={{ minWidth: 92, color: r.aWins ? theme.text : theme.textDim }}>
                {r.aWins ? ta : tb} {r.aWins ? r.score : r.score.split("-").reverse().join("-")}
              </span>
              <SimBar value={r.p / Math.max(...scoreRows.map((x) => x.p))} theme={theme} width={120}
                      tone={r.aWins ? theme.accent : theme.steel} />
              <span style={{ minWidth: 36, textAlign: "right" }}>{simPct(r.p)}</span>
            </div>
          ))}
          <div style={{ ...dim, marginTop: 6 }}>
            Maps played: {Object.entries(fixture.series.maps_played).map(([k, v]) => `${k} — ${simPct(v)}`).join(" · ")}
          </div>
        </div>
        <div>
          <div style={{ ...dim, fontWeight: 600, marginBottom: 4 }}>What happened most often</div>
          {(fixture.storylines || []).map((st, i) => {
            const [a, b] = st.score.split("-").map(Number);
            const winner = a > b ? ta : tb;
            const shown = a > b ? st.score : st.score.split("-").reverse().join("-");
            return (
              <div key={i} style={{ fontSize: 12.5, marginBottom: 4, color: theme.textDim }}>
                <strong style={{ color: theme.text }}>{simPct(st.share, 1)}</strong>
                {" "}· {winner} win {shown}, {st.mvp} leads the series in kills
              </div>
            );
          })}
          <div style={{ ...dim, marginTop: 6 }}>
            Most kills in the series:{" "}
            {[...fixture.players].sort((x, y) => y.mvp - x.mvp).slice(0, 3)
              .map((p) => `${p.player} ${simPct(p.mvp)}`).join(" · ")}
          </div>
        </div>
      </div>
    </div>
  );

  const mapCard = m && (
    <div style={card}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {maps.map((x, i) => (
          <button key={x.map} type="button" onClick={() => setMapIndex(i)}
                  style={{ padding: "5px 12px", borderRadius: 999, fontSize: 12.5, cursor: "pointer",
                           border: `1px solid ${i === mapIndex ? theme.accent : theme.steel}`,
                           background: i === mapIndex ? `${theme.accent}22` : "transparent", color: theme.text }}>
            Map {x.map}{x.played < 0.999 ? ` · ${simPct(x.played)}` : ""}
          </button>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isDesktop ? "minmax(0, 1fr) minmax(0, 1fr)" : "minmax(0, 1fr)", gap: 16 }}>
        <div>
          <div style={{ ...dim, marginBottom: 6 }}>
            Played in {simPct(m.played)} of runs. When it is, {ta} win it {simPct(m.a_win)}.
          </div>
          <div style={{ ...dim, fontWeight: 600 }}>
            Total kills: {m.total_kills.mean.toFixed(1)} on average, 80% between {m.total_kills.q[0]} and {m.total_kills.q[2]}
          </div>
          <SimHistogram hist={m.total_kills.hist} theme={theme} label={`map ${m.map} total kills`} />
          <div style={{ ...dim, marginTop: 8 }}>
            {ta} {m.kills_a.toFixed(1)} · {tb} {m.kills_b.toFixed(1)} kills on average.
            {" "}Stomps (winner at least double the loser’s kills): <strong style={{ color: theme.text }}>{simPct(m.stomp)}</strong>.
            {" "}Close maps: <strong style={{ color: theme.text }}>{simPct(m.close)}</strong>.
          </div>
        </div>
        <div>
          {m.length_min && (
            <div style={{ ...dim, marginBottom: 8 }}>
              <div style={{ fontWeight: 600 }}>Game length: {m.length_min.mean.toFixed(1)} min
                {" "}(80% between {m.length_min.q[0].toFixed(0)} and {m.length_min.q[2].toFixed(0)})</div>
              Over 35 minutes {simPct(m.length_min.over_35)} · under 28 minutes {simPct(m.length_min.under_28)}
            </div>
          )}
          {(m.firstblood !== undefined || m.dragons) && (
            <table className="kp-table" style={{ marginBottom: 8 }}>
              <thead><tr><th></th><th className="n">{ta}</th><th className="n">{tb}</th></tr></thead>
              <tbody>
                {[["firstblood", "first blood"], ["firsttower", "first tower"], ["firstdragon", "first dragon"], ["firstbaron", "first baron"]]
                  .filter(([k]) => typeof m[k] === "number").map(([k, label]) => (
                    <tr key={k}><td>{label}</td><td className="n">{simPct(m[k])}</td><td className="n">{simPct(1 - m[k])}</td></tr>
                  ))}
                {[["dragons", "dragons"], ["towers", "towers"], ["barons", "barons"]]
                  .filter(([k]) => Array.isArray(m[k])).map(([k, label]) => (
                    <tr key={k}><td>{label} (avg)</td><td className="n">{m[k][0].toFixed(1)}</td><td className="n">{m[k][1].toFixed(1)}</td></tr>
                  ))}
              </tbody>
            </table>
          )}
          <div style={{ ...dim, fontWeight: 600 }}>Most kills on this map</div>
          {(m.top_fragger || []).map((t) => (
            <div key={`${t.team}|${t.player}`} style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 8, marginTop: 3 }}>
              <span style={{ minWidth: 110 }}>{t.player} <span style={{ color: theme.textFaint, fontSize: 11 }}>{t.team}</span></span>
              <SimBar value={t.share} theme={theme} width={90} />
              <span>{simPct(t.share)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const playerRows = (side) => fixture.players.filter((p) => p.side === side);
  const players = (
    <div style={card}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <div style={{ ...head, marginBottom: 0, marginRight: 6 }}>Players</div>
        <select className="kp-select" value={stat} onChange={(e) => setStat(e.target.value)} aria-label="stat">
          {stats.map((s) => <option key={s} value={s}>{SIM_STAT_LABELS[s] || s}</option>)}
        </select>
        <select className="kp-select" value={win} onChange={(e) => setWindowKey(e.target.value)} aria-label="map window">
          {windows.map((w) => <option key={w} value={w}>{winLabel(w)}</option>)}
        </select>
        <span style={{ fontSize: 11.5, color: theme.textFaint }}>tap a player for their full distribution</span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="kp-table">
          <thead>
            <tr style={{ textAlign: "left" }}>
              <th>player</th><th className="n">sim avg</th><th className="n">80% range</th>
              <th className="n">model</th><th>posted lines · sim / model over</th>
            </tr>
          </thead>
          <tbody>
            {[0, 1].map((side) => (
              <Fragment key={side}>
                <tr><td colSpan={5} style={{ fontSize: 11, color: theme.textFaint, textTransform: "uppercase", letterSpacing: 0.6, paddingTop: 10 }}>
                  {fixture.teams[side]}</td></tr>
                {playerRows(side).map((p) => {
                  const dist = (p.stats[stat] || {})[win];
                  const proj = ((p.projection || {})[stat] || {})[win];
                  const lines = (p.lines || []).filter((l) => sim_statKey(l.stat) === stat && String(l.maps) === win);
                  const key = `${p.side}|${p.player}`;
                  return (
                    <tr key={key} className="kp-clickable" onClick={() => setFocus(focus === key ? null : key)}
                        style={{ cursor: "pointer", background: focus === key ? theme.graphiteLight : "transparent" }}>
                      <td style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{p.player}</td>
                      <td className="n">{dist ? dist.mean.toFixed(1) : "—"}</td>
                      <td className="n" style={{ color: theme.textDim }}>{dist ? `${dist.q[0]}–${dist.q[2]}` : "—"}</td>
                      <td className="n" style={{ color: theme.textDim }}>{typeof proj === "number" ? proj.toFixed(1) : "—"}</td>
                      <td style={{ fontSize: 12, whiteSpace: "nowrap" }}>
                        {lines.length ? lines.map((l) => (
                          <span key={`${l.line}|${l.odds_type}`} style={{ marginRight: 10 }}>
                            <strong>{l.line}</strong>{l.odds_type !== "standard" ? ` ${l.odds_type}` : ""}
                            {" "}<span style={{ color: theme.textDim }}>{simPct(l.engine_over)} / {simPct(l.model_over)}</span>
                          </span>
                        )) : <span style={{ color: theme.textFaint }}>no line posted</span>}
                      </td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {focusPlayer && (() => {
        const dist = (focusPlayer.stats[stat] || {})[win];
        const posted = (focusPlayer.lines || []).find((l) => sim_statKey(l.stat) === stat && String(l.maps) === win && l.odds_type === "standard");
        const typed = customLine === "" ? null : Number(customLine);
        const line = typeof typed === "number" && isFinite(typed) ? typed : posted ? posted.line : null;
        const over = dist && typeof line === "number" ? simOver(dist.hist, line) : null;
        return (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: theme.graphiteLight }}>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
              <strong>{focusPlayer.player}</strong>
              <span style={{ ...dim }}>{SIM_STAT_LABELS[stat]} · {winLabel(win)}{dist && dist.played < 0.999 ? ` · window played in ${simPct(dist.played)} of runs` : ""}</span>
              <label style={{ fontSize: 12.5, color: theme.textDim, display: "inline-flex", gap: 6, alignItems: "center" }}>
                line
                <input type="number" step="0.5" value={customLine} placeholder={posted ? String(posted.line) : "e.g. 6.5"}
                       onChange={(e) => setCustomLine(e.target.value)}
                       style={{ width: 70, padding: "3px 6px", borderRadius: 6, border: `1px solid ${theme.steel}`,
                                background: theme.graphite, color: theme.text }} />
              </label>
              {typeof over === "number" && (
                <span style={{ fontSize: 13 }}>over {line}: <strong>{simPct(over, 1)}</strong> of runs (pushes excluded)</span>
              )}
            </div>
            {dist ? <SimHistogram hist={dist.hist} line={line} theme={theme} height={72}
                                  label={`${focusPlayer.player} ${SIM_STAT_LABELS[stat]} distribution`} />
                  : <div style={dim}>No runs reached this window.</div>}
            <div style={{ ...dim, marginTop: 8 }}>
              Most kills in the series in {simPct(focusPlayer.mvp)} of runs.
              {dist && ` Median ${dist.q[1]}, 80% of runs between ${dist.q[0]} and ${dist.q[2]}.`}
            </div>
          </div>
        );
      })()}
    </div>
  );

  return (
    <div style={{ padding: isDesktop ? 16 : 10 }}>
      {verdict}
      {picker}
      {series}
      {mapCard}
      {players}
      <div style={{ color: theme.textDim, fontSize: 12, lineHeight: 1.6 }}>
        Simulated {payload.generated_at}. Rosters are each team’s current listing; a player who did not play a
        drawn map takes the line of the player they replaced. Who wins a map is drawn first, then a real past map
        of each team with that result, so a team’s stomps and scrapes come from its own record.
      </div>
    </div>
  );
}

function sim_statKey(stat) {
  return { kills: "k", deaths: "d", assists: "a", headshots: "hs" }[stat] || stat;
}

function ParlaysTab({ dataByGame, propsData, weightsByGameAndStat, isDesktop }) {
  const theme = useTheme();
  const results = useGradedResults();

  /* Your board's numbers, not mine. The provider refuses server-side requests
     from every network, so the shipped table cannot be verified from any feed
     and the only honest way to get it right is to let you type it. Kept in this
     browser, same as the weights. */
  const [payoutOverrides, setPayoutOverrides] = useState(
    () => loadStored("kp.payoutMultipliers", {}));
  useEffect(() => saveStored("kp.payoutMultipliers", payoutOverrides), [payoutOverrides]);
  const multipliers = useMemo(() => payoutTableFrom(payoutOverrides), [payoutOverrides]);
  const usingDefaults = payoutTableIsDefault(payoutOverrides);

  /* And what a demon or a goblin does to an entry's payout, per pick. Unknown
     until entered: a demon leg is pickable and ranked like any other, but a
     rung containing one is not priced until you say what it pays. */
  const [oddsOverrides, setOddsOverrides] = useState(
    () => loadStored("kp.oddsTypeFactors", {}));
  useEffect(() => saveStored("kp.oddsTypeFactors", oddsOverrides), [oddsOverrides]);
  const oddsFactors = useMemo(() => oddsFactorsFrom(oddsOverrides), [oddsOverrides]);

  /* Every live line on every game, each with a fixture behind it, ranked in
     error units. The board inference runs here too, so a line whose fixture
     the schedule has not published still reaches the ladder. */
  const rows = useMemo(() => {
    const all = [];
    for (const gameId of GAME_LIST) {
      const cfg = GAMES[gameId];
      const scraped = (dataByGame && dataByGame[gameId]) || cfg.fallbackRegions;
      const regions = withBoardFixtures(scraped, propsData, gameId);
      for (const [statType] of statsForGame(gameId)) {
        const weights = (weightsByGameAndStat[gameId] || {})[statType];
        if (!weights) continue;
        for (const row of collectEdges(regions, cfg.regionList, propsData, weights,
                                       statType, gameId)) {
          // A line on a match that has started is not a bet any more.
          if (!propIsLive(row.prop)) continue;
          // Several lines with no market one named is a refusal upstream, and
          // a rung must not be built on a payout nobody quoted.
          if (row.edge === null) continue;
          all.push(row);
        }
      }
    }
    return all;
  }, [dataByGame, propsData, weightsByGameAndStat]);

  /* The record, across every game and stat, for the gate. Same re-projection
     the Record tab does, pooled rather than per stat, because the question
     "does our ranking separate" is about the ranking and not about kills.

     Computed after the tab has painted, not during the click: it re-projects
     every graded line in every game and stat, about half a second on a
     desktop the first time, and doing that inside the render froze the tab
     on the way in. null means "still measuring", [] means "nothing graded". */
  // Rendered without a DOM (the smoke test renders to a string) there is
  // no paint to protect and no effect will ever run, so it is measured in
  // place there.
  const [recordRows, setRecordRows] = useState(() =>
    (typeof document === "undefined" || typeof document.createElement !== "function"
      ? (results ? pooledRecord() : []) : null));
  useEffect(() => {
    if (!results) { setRecordRows([]); return undefined; }
    setRecordRows(null);
    const id = setTimeout(() => setRecordRows(pooledRecord()), 0);
    return () => clearTimeout(id);
  }, [results, dataByGame, weightsByGameAndStat]);
  function pooledRecord() {
    const all = [];
    for (const gameId of GAME_LIST) {
      const cfg = GAMES[gameId];
      const regions = (dataByGame && dataByGame[gameId]) || cfg.fallbackRegions;
      for (const [statType] of statsForGame(gameId)) {
        const weights = (weightsByGameAndStat[gameId] || {})[statType];
        if (!weights) continue;
        for (const row of modelRecord(regions, cfg.regionList, results, weights, statType)) {
          all.push({ ...row, game: gameId, statType });
        }
      }
    }
    return all;
  }

  const evidence = useMemo(
    () => (recordRows && recordRows.length ? parlayEvidence(recordRows) : null), [recordRows]);
  const ladder = useMemo(() => buildParlays(rows, { multipliers, oddsFactors }),
                         [rows, multipliers, oddsFactors]);

  const shell = (children) => (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`,
                  ...cardShape(theme), ...elevation(), padding: "18px 20px",
                  fontSize: 12.5, color: theme.textFaint, lineHeight: 1.65 }}>
      {children}
    </div>
  );

  if (!propsData) return shell("No posted lines loaded, so there is nothing to build a parlay from.");
  if (!rows.length && staleBoardNote(propsData)) return shell(staleBoardNote(propsData));
  if (!ladder.length) {
    return shell(`${rows.length} live line(s) across every game, which is not enough distinct `
      + `players to fill even a two-leg entry. The ladder needs one leg per player.`);
  }

  // Every rung is priced against the measured rate, so nothing is shown
  // until it is in: a ladder drawn without it would read "withheld" for a
  // moment and then change its mind.
  if (recordRows === null) return shell("Measuring how past picks landed across every game…");

  const measured = evidence && evidence.overall;
  const validated = !!(evidence && evidence.validated);

  return (
    <div>
      {/* The honest headline, above everything, because it decides how to read
          every row below it. */}
      <div style={{ background: theme.graphite, border: `1px solid ${validated ? theme.steel : theme.steelSoft || theme.steel}`,
                    ...cardShape(theme), ...elevation(), padding: isDesktop ? "20px 22px" : "16px",
                    marginBottom: 14, fontSize: 12.5, color: theme.textDim, lineHeight: 1.6,
                    display: "flex", gap: isDesktop ? 24 : 16, flexWrap: "wrap", alignItems: "center" }}>
        {measured && (
          <div style={{ flexShrink: 0, padding: "14px 18px", borderRadius: 16, minWidth: 150,
            background: `radial-gradient(120% 120% at 0% 0%, ${theme.accent}22, transparent 60%), ${theme.void}`,
            border: `1px solid ${theme.accentBorder}` }}>
            <div style={{ fontSize: 9.5, letterSpacing: 1.4, textTransform: "uppercase", fontWeight: 700, color: theme.textFaint }}>Legs landed</div>
            <div className="kp-num" style={{ display: "inline-block", fontSize: 40, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1.1, ...gradText(theme) }}>
              {(measured.mean * 100).toFixed(1)}%
            </div>
            <div className="kp-num" style={{ fontSize: 11, color: theme.textFaint }}>
              {(measured.lo * 100).toFixed(1)}–{(measured.hi * 100).toFixed(1)}% · {measured.n} matches
            </div>
          </div>
        )}
        <div style={{ flex: "1 1 320px", minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
          <span style={{ color: theme.text, fontWeight: 800, fontSize: 17, fontFamily: "'Sora', sans-serif", letterSpacing: -0.3 }}>
            {validated ? "Our per-leg probabilities are shown"
                       : "Our per-leg probabilities are withheld"}
          </span>
          <span className="kp-chip" style={{ fontSize: 10, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase",
            background: `${validated ? theme.good : theme.textFaint}1f`, color: validated ? theme.good : theme.textDim,
            border: `1px solid ${validated ? theme.good : theme.textFaint}40` }}>
            {validated ? "Validated" : "Not yet separated"}
          </span>
        </div>
        {evidence ? (
          <>
            <div>{evidence.reason}.</div>
            {measured && (
              <div style={{ marginTop: 6 }}>
                Across {measured.n} graded match{measured.n === 1 ? "" : "es"} our picks have
                landed <strong style={{ color: theme.text }}>{(measured.mean * 100).toFixed(1)}%</strong>
                {" "}of the time ({(measured.lo * 100).toFixed(1)}–{(measured.hi * 100).toFixed(1)}%,
                clustered on the match). Every rung below is priced against that rate, not
                against a model number.
              </div>
            )}
          </>
        ) : (
          <div>The graded record has not loaded, so nothing here has been checked against it.</div>
        )}
        </div>
      </div>

      {/* What the board pays. Editable because it cannot be fetched. */}
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`,
                    ...cardShape(theme), ...elevation(), padding: "14px 16px",
                    marginBottom: 14, fontSize: 12.5, color: theme.textDim }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9, color: theme.text, fontWeight: 800, marginBottom: 4,
          fontFamily: "'Sora', sans-serif", fontSize: 15 }}>
          <span style={{ width: 28, height: 28, borderRadius: 9, display: "grid", placeItems: "center", background: theme.grad }}>
            <Icon name="layers" size={15} stroke={2.2} color={theme.onAccent} />
          </span>
          What your board pays
        </div>
        <div style={{ marginBottom: 10, color: theme.textFaint, fontSize: 11.5 }}>
          {usingDefaults
            ? `Currently the ${PAYOUT_TABLE_SOURCE}. The provider refuses requests from `
              + `this app, so these cannot be checked against your board from here — put `
              + `your own in and every break-even and return below recomputes.`
            : "Using your numbers. Every break-even and return below is computed from them."}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
          {Object.keys(PAYOUT_MULTIPLIERS).map((size) => (
            <label key={size} style={{ display: "flex", flexDirection: "column", gap: 5,
                                       fontSize: 10, letterSpacing: 1, textTransform: "uppercase", fontWeight: 700, color: theme.textFaint,
                                       padding: "10px 12px", borderRadius: 14, background: theme.void, border: `1px solid ${theme.steelSoft}` }}>
              <span>{size} picks</span>
              <span style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
              <input type="number" step="0.5" min="1"
                     value={payoutOverrides[size] !== undefined && payoutOverrides[size] !== ""
                       ? payoutOverrides[size] : ""}
                     placeholder={String(PAYOUT_MULTIPLIERS[size])}
                     onChange={(e) => setPayoutOverrides(
                       (prev) => ({ ...prev, [size]: e.target.value }))}
                     className="kp-num"
                     style={{ width: 62, padding: "4px 0", fontSize: 20, fontWeight: 800,
                              background: "transparent", color: theme.text,
                              border: "none", borderBottom: `1px solid ${theme.steel}`, borderRadius: 0 }} />
              <span style={{ fontSize: 14, color: theme.accent, fontWeight: 800, textTransform: "none" }}>×</span>
              </span>
            </label>
          ))}
          {!usingDefaults && (
            <button className="kp-btn" onClick={() => setPayoutOverrides({})}
                    style={{ fontSize: 12, fontWeight: 700, padding: "8px 14px", borderRadius: 999, cursor: "pointer",
                             background: theme.graphiteLight, color: theme.text, border: `1px solid ${theme.steel}` }}>
              Back to defaults
            </button>
          )}
        </div>
        {NON_STANDARD_ODDS_TYPES.some((t) => (ladder.availableOddsTypes || {})[t]) && (
          <div style={{ marginTop: 12, borderTop: `1px solid ${theme.steel}`, paddingTop: 10 }}>
            <div style={{ fontSize: 11.5, color: theme.textFaint, marginBottom: 8 }}>
              This board also carries{" "}
              {NON_STANDARD_ODDS_TYPES
                .filter((t) => (ladder.availableOddsTypes || {})[t])
                .map((t) => `${ladder.availableOddsTypes[t]} ${t}`).join(" and ")}{" "}
              line(s). They are pickable and ranked exactly like any other leg — what
              differs is the payout, one factor per pick on the entry. I have no way to
              check either figure, so a rung containing one stays unpriced until you enter
              it.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
              {NON_STANDARD_ODDS_TYPES.map((type) => (
                <label key={type} style={{ display: "flex", flexDirection: "column", gap: 3,
                                           fontSize: 11.5, color: theme.textDim }}>
                  <span>{type} × per pick</span>
                  <input type="number" step="0.05" min="0"
                         value={oddsOverrides[type] !== undefined ? oddsOverrides[type] : ""}
                         placeholder="not set"
                         onChange={(e) => setOddsOverrides(
                           (prev) => ({ ...prev, [type]: e.target.value }))}
                         style={{ width: 96, padding: "7px 10px", fontSize: 13,
                                  background: theme.void, color: theme.text,
                                  border: `1px solid ${theme.steel}`, borderRadius: 10 }} />
                </label>
              ))}
            </div>
            <div style={{ marginTop: 8, fontSize: 11.5, color: theme.textFaint }}>
              Assumed multiplicative on the entry, one factor per pick. And worth knowing
              while reading the order: a goblin's line is <em>lowered</em>, which inflates
              its edge while it pays less, and a demon's is raised, which deflates its edge
              while it pays more — so edge order is not value order for these.
            </div>
          </div>
        )}
      </div>

      {ladder.map((rung) => {
        const perLeg = measured ? measured.mean : null;
        /* EV at the rate actually measured, with the two-level correlation
           applied. Arithmetic on a measurement, not a model claim -- and
           computed across the correlation INTERVAL rather than at its point
           estimate, because for a concentrated rung that interval decides the
           sign and a single number would hide it. */
        const range = perLeg === null ? null : parlayProbabilityRange(rung, () => perLeg);
        const atMeasured = range && range.mid;
        const evAtMeasured = parlayExpectedValue(atMeasured, rung.multiplier);
        const evLo = range && parlayExpectedValue(range.lo, rung.multiplier);
        const evHi = range && parlayExpectedValue(range.hi, rung.multiplier);
        const signUndetermined = evLo !== null && evHi !== null
          && Math.min(evLo, evHi) < 0 && Math.max(evLo, evHi) > 0;
        const shortfall = perLeg !== null && rung.breakEven !== null
          ? rung.breakEven - perLeg : null;
        const shapeLabel = { spread: "one leg per fixture",
                             fixture: "all on one fixture",
                             team: "all on one roster" }[rung.shape] || rung.shape;
        const payoutText = rung.multiplier
          ? `${Number(rung.multiplier.toFixed(2))}×`
          : rung.unpricedTypes && rung.unpricedTypes.length ? "?" : "—";
        const evTone = evAtMeasured === null ? theme.textDim : evAtMeasured >= 0 ? theme.good : theme.bad;
        return (
          <div key={`${rung.size}-${rung.shape}`} className="kp-ticket"
               style={{ background: theme.graphite, border: `1px solid ${theme.steel}`,
                        ...cardShape(theme), ...elevation(), marginBottom: 14, overflow: "hidden" }}>
            {/* Slip header: leg count, shape, payout. */}
            <div style={{ display: "flex", alignItems: "center", gap: 14, padding: isDesktop ? "16px 20px" : "14px 16px",
              flexWrap: "wrap",
              background: `linear-gradient(90deg, ${rung.concentrated ? theme.bad : theme.accent}14, transparent 55%)` }}>
              <div style={{ width: 52, height: 52, borderRadius: 16, flexShrink: 0, display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center", background: theme.grad, color: theme.onAccent,
                boxShadow: `0 10px 24px -10px ${theme.accent}` }}>
                <span className="kp-num" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1 }}>{rung.size}</span>
                <span style={{ fontSize: 8.5, fontWeight: 800, letterSpacing: 1.2 }}>LEGS</span>
              </div>
              <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 5 }}>
                  <span className="kp-chip" style={{ fontSize: 11, fontWeight: 700,
                    background: rung.concentrated ? `${theme.bad}1a` : theme.graphiteLight,
                    border: `1px solid ${rung.concentrated ? theme.bad + "44" : theme.steel}`,
                    color: rung.concentrated ? theme.bad : theme.textDim }}>
                    {shapeLabel}
                  </span>
                  {rung.breakEven !== null && (
                    <span style={{ color: theme.textDim, fontSize: 12 }}>
                      needs <strong className="kp-num" style={{ color: theme.text }}>
                        {(rung.breakEven * 100).toFixed(1)}%
                      </strong> a leg
                    </span>
                  )}
                  {shortfall !== null && (
                    <span className="kp-chip kp-num" style={{ fontSize: 11, fontWeight: 700,
                      color: shortfall > 0 ? theme.bad : theme.good,
                      background: `${shortfall > 0 ? theme.bad : theme.good}1a` }}>
                      {shortfall > 0
                        ? `${(shortfall * 100).toFixed(1)} pts short`
                        : `${(-shortfall * 100).toFixed(1)} pts clear`}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: theme.textFaint, lineHeight: 1.5 }}>
                  {rung.shape === "spread"
                    ? `${rung.matches} different fixtures, so the legs are independent`
                    : rung.shape === "team"
                      ? `every leg on one roster — correlated at 0.143, the highest this `
                        + `record measures, and the reason this rung prices differently`
                      : `${rung.matches} fixture across ${rung.sides} sides — legs on one side `
                        + `correlate at 0.143, across the fixture at 0.043`}
                </div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}
                   title={rung.multiplier ? undefined
                     : rung.unpricedTypes && rung.unpricedTypes.length
                       ? `payout unknown — enter what a ${rung.unpricedTypes.join(" and a ")} pays`
                       : "no multiplier on file"}>
                <div style={{ fontSize: 9.5, letterSpacing: 1.3, textTransform: "uppercase", fontWeight: 700, color: theme.textFaint }}>Pays</div>
                <div className="kp-num" style={{ display: "inline-block", fontSize: 30, fontWeight: 800, letterSpacing: -1, lineHeight: 1.05,
                  ...gradText(theme) }}>{payoutText}</div>
              </div>
            </div>
            {!rung.multiplier && rung.unpricedTypes && rung.unpricedTypes.length > 0 && (
              <div style={{ padding: "0 20px 10px", fontSize: 11.5, color: theme.textFaint }}>
                payout unknown — enter what a {rung.unpricedTypes.join(" and a ")} pays
              </div>
            )}

            {/* Legs */}
            <div style={{ borderTop: `1px solid ${theme.steelSoft}` }}>
              {rung.legs.map((leg, i) => {
                const type = oddsTypeOf(leg);
                const nonStandard = type !== STANDARD_ODDS_TYPE;
                const over = leg.projection > leg.prop.line;
                const dir = over ? theme.good : theme.bad;
                return (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                    padding: isDesktop ? "11px 20px" : "11px 16px", borderTop: i ? `1px solid ${theme.steelSoft}` : "none" }}>
                    <span className="kp-num" style={{ width: 22, height: 22, borderRadius: 7, flexShrink: 0, display: "grid", placeItems: "center",
                      fontSize: 11, fontWeight: 800, color: theme.textDim, background: theme.graphiteLight, border: `1px solid ${theme.steel}` }}>{i + 1}</span>
                    <div style={{ flex: "1 1 180px", minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                        <span style={{ color: theme.text, fontWeight: 700, fontSize: 14, fontFamily: "'Sora', sans-serif" }}>{leg.name}</span>
                        {/* The marker. A demon and a goblin are different bets at
                            different prices and a row that does not say which is a
                            row you could stake the wrong money on. */}
                        {nonStandard && (
                          <span style={{ fontSize: 9.5, fontWeight: 800, letterSpacing: 0.6, padding: "1px 6px",
                                         borderRadius: 999, textTransform: "uppercase",
                                         border: `1px solid ${type === "demon" ? theme.bad : theme.good}`,
                                         color: type === "demon" ? theme.bad : theme.good }}>
                            {type}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, color: theme.textFaint, marginTop: 2 }}>
                        {leg.team} vs {leg.opponent} · {STAT_TYPES[leg.statType].label} {mapWindowLabel(leg.maps, leg.prop && leg.prop.map)}
                      </div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 14, flexShrink: 0 }}>
                      <div style={{ textAlign: "right" }}>
                        <div className="kp-num" style={{ fontSize: 14, fontWeight: 700, color: theme.text }}>{leg.prop.line}</div>
                        <div style={{ fontSize: 9, letterSpacing: 1, color: theme.textFaint, fontWeight: 700 }}>LINE</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div className="kp-num" style={{ fontSize: 14, fontWeight: 700, color: theme.textDim }}>{leg.projection.toFixed(1)}</div>
                        <div style={{ fontSize: 9, letterSpacing: 1, color: theme.textFaint, fontWeight: 700 }}>WE SAY</div>
                      </div>
                      <span title={`${Math.abs(standardisedEdge(leg)).toFixed(2)} error-widths`}
                        style={{ minWidth: 76, textAlign: "center", padding: "5px 10px", borderRadius: 10,
                          background: `${dir}1a`, border: `1px solid ${dir}44` }}>
                        <span style={{ display: "block", fontSize: 11.5, fontWeight: 800, color: dir, letterSpacing: 0.6 }}>
                          {over ? "OVER" : "UNDER"}
                        </span>
                        <span className="kp-num" style={{ display: "block", fontSize: 9.5, color: theme.textFaint }}>
                          {Math.abs(standardisedEdge(leg)).toFixed(2)} σ
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Perforation: the slip's tear line. */}
            <div aria-hidden="true" className="kp-perf" style={{ position: "relative", height: 1, margin: "0 18px",
              borderTop: `2px dashed ${theme.steel}` }} />

            <div style={{ padding: isDesktop ? "14px 20px 16px" : "14px 16px", display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center",
              background: `${theme.void}80` }}>
              {atMeasured !== null && (
                <div style={{ display: "flex", gap: 18, flexShrink: 0 }}>
                  <div>
                    <div className="kp-num" style={{ fontSize: 22, fontWeight: 800, color: theme.text, lineHeight: 1 }}>
                      {(atMeasured * 100).toFixed(1)}%
                    </div>
                    <div style={{ fontSize: 9.5, letterSpacing: 1.1, textTransform: "uppercase", color: theme.textFaint, fontWeight: 700, marginTop: 4 }}>lands</div>
                  </div>
                  {rung.multiplier !== null && evAtMeasured !== null && (
                    <div>
                      <div className="kp-num" style={{ fontSize: 22, fontWeight: 800, color: evTone, lineHeight: 1 }}>
                        {evAtMeasured >= 0 ? "+" : ""}{(evAtMeasured * 100).toFixed(0)}%
                      </div>
                      <div style={{ fontSize: 9.5, letterSpacing: 1.1, textTransform: "uppercase", color: theme.textFaint, fontWeight: 700, marginTop: 4 }}>return / unit</div>
                    </div>
                  )}
                </div>
              )}
              <div style={{ flex: "1 1 280px", minWidth: 0, fontSize: 12, color: theme.textDim, lineHeight: 1.55 }}>
              {validated ? (
                <span>Our chance: shown once wired to per-leg probabilities.</span>
              ) : (
                <span>Our chance of this landing: <strong>withheld</strong> — the ranking has
                  not been shown to separate, so a number here would be a label with nothing
                  behind it.</span>
              )}
              {atMeasured !== null && rung.multiplier === null && (
                <div style={{ marginTop: 4 }}>
                  At the {(perLeg * 100).toFixed(1)}% we have actually measured, this rung lands{" "}
                  <strong style={{ color: theme.text }}>{(atMeasured * 100).toFixed(1)}%</strong>
                  {" "}of the time. What it returns depends on what your board pays for
                  {" "}{rung.unpricedTypes.join(" and ")} legs, which is not entered.
                </div>
              )}
              {atMeasured !== null && rung.multiplier !== null && (
                <div style={{ marginTop: 4 }}>
                  At the {(perLeg * 100).toFixed(1)}% we have actually measured, this rung lands{" "}
                  <strong style={{ color: theme.text }}>{(atMeasured * 100).toFixed(1)}%</strong>
                  {" "}of the time and returns{" "}
                  <strong style={{ color: evAtMeasured >= 0 ? theme.good : theme.bad }}>
                    {evAtMeasured >= 0 ? "+" : ""}{(evAtMeasured * 100).toFixed(0)}%
                  </strong>
                  {" "}per unit staked.
                  {rung.concentrated && evLo !== null && evHi !== null && (
                    <>
                      {" "}Across the correlation interval this record actually supports
                      (0.047 to 0.160) that runs{" "}
                      <strong style={{ color: theme.text }}>
                        {evLo >= 0 ? "+" : ""}{(evLo * 100).toFixed(0)}% to{" "}
                        {evHi >= 0 ? "+" : ""}{(evHi * 100).toFixed(0)}%
                      </strong>
                      {signUndetermined && (
                        <strong style={{ color: theme.bad }}>
                          {" "}— which crosses zero, so the record does not determine
                          whether this rung is worth making.
                        </strong>
                      )}
                      {!signUndetermined && evHi < 0 && " — negative across all of it."}
                    </>
                  )}
                </div>
              )}
              </div>
            </div>
          </div>
        );
      })}

      <div style={{ fontSize: 11.5, color: theme.textFaint, lineHeight: 1.6, marginTop: 4 }}>
        {usingDefaults
          ? "Multipliers are the published PrizePicks Power Play defaults and are not read "
            + "from any feed — the provider refuses requests from this app, so they cannot "
            + "be verified here. Enter your board's above and everything recomputes."
          : "Multipliers are the ones you entered above."}
        {" "}Every rung is standard legs only, because that is what a table keyed on leg
        count describes.
        {" "}Legs are not combined by multiplying. Two on one roster land the same way 57.1%
        of the time and two on opposing sides of a fixture 52.2%, against 50.0% across
        fixtures — so correlation is applied at two levels, measured from this app's own
        graded record. A concentrated rung's return depends on that correlation more than
        on anything else here, and the interval shown beside it is bootstrapped over the 79
        matches the pairs come from rather than over the 13,346 pairs, which are not
        independent observations.
      </div>
    </div>
  );
}

/* One "record by group" card: by position, kill rank or agent class. */
function RecordGroupCard({ title, groups, note }) {
  const theme = useTheme();
  return (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                  ...elevation(), marginTop: 12, overflow: "hidden" }}>
      <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 12.5, color: theme.text }}>
        {title}
      </div>
      {groups.map((r) => {
        const enough = r.n >= RECORD_MIN_SAMPLE;
        const side = (x) => (x.n ? `${x.won}/${x.n}` : "none");
        const signed = (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
        return (
          <div key={r.role} style={{ padding: "10px 16px", borderBottom: `1px solid ${theme.steel}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, fontSize: 12.5, color: theme.textDim, fontWeight: 600 }}>{r.role}</div>
              <div className="kp-num" style={{ fontSize: 12, color: theme.textFaint, minWidth: 70, textAlign: "right" }}>
                {r.won}/{r.n}
              </div>
              <div className="kp-num" style={{ fontSize: 14, fontWeight: 700, minWidth: 64, textAlign: "right",
                                               color: enough ? (r.rate > 0.5 ? theme.good : r.rate < 0.5 ? theme.bad : theme.textDim)
                                                             : theme.textFaint }}>
                {enough ? `${(100 * r.rate).toFixed(0)}%` : "\u2014"}
              </div>
            </div>
            <div className="kp-num" style={{ fontSize: 10.5, color: theme.textFaint, marginTop: 4, lineHeight: 1.5 }}>
              overs {side(r.over)} · unders {side(r.under)}
              {r.lineMinusActual !== null && <> · line ran {signed(r.lineMinusActual)} vs result</>}
              {r.errorEdge !== null && (
                <> · {r.errorEdge >= 0 ? "we were closer" : "line was closer"} by {Math.abs(r.errorEdge).toFixed(2)}</>
              )}
              {" "}· {r.matches} {r.matches === 1 ? "match" : "matches"}
              {enough && r.ci && <> · 95% CI {(100 * Math.max(0, r.ci.lo)).toFixed(0)}–{(100 * Math.min(1, r.ci.hi)).toFixed(0)}%</>}
            </div>
          </div>
        );
      })}
      <div style={{ padding: "10px 16px", fontSize: 11, color: theme.textFaint, lineHeight: 1.6 }}>
        “Line ran +2” means the posted line sat two above what the player actually did, on average — a
        seat the market prices high, where unders win without the model knowing anything. The rows
        share their matches, so each is the same games seen through one seat.
        {note}
      </div>
    </div>
  );
}

function RecordTab({ regionsData, regionList, weights, statType, isDesktop }) {
  const theme = useTheme();
  const cfg = STAT_TYPES[statType];
  const results = useGradedResults();

  const rows = useMemo(
    () => (results ? modelRecord(regionsData, regionList, results, weights, statType) : []),
    [results, regionsData, regionList, weights, statType]
  );

  const shell = (children) => (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                  ...elevation(), padding: "18px 20px", fontSize: 12.5, color: theme.textFaint, lineHeight: 1.65 }}>
      {children}
    </div>
  );

  if (results === undefined) return shell("Loading the graded record…");
  if (!results || !(results.graded || []).length) {
    return shell(<>
      <strong style={{ color: theme.text }}>No graded lines yet.</strong> The record builds itself: every
      refresh appends the board to <code>props_history.jsonl</code>, and a line becomes gradeable once its
      match has been played and scraped. Nothing to do but keep refreshing — and nothing here should be
      claimed until this screen says otherwise.
    </>);
  }

  const decided = rows.length;
  const won = rows.filter((r) => r.won).length;
  const buckets = recordByEdge(rows);
  const windows = recordByWindow(rows);
  const roles = recordByRole(rows);
  const agentClasses = recordByAgentClass(rows);
  const cs2Roles = recordByCs2Role(rows);
  const vsLine = recordVsLine(rows);
  const cal = calibration(rows);
  const graded = results.graded.length;

  // Breakeven at -110, the standard price. A win rate below this loses
  // money however good it looks next to 50%, and 50% is the number
  // people instinctively compare against -- so it is stated, not left
  // for the reader to remember.
  const BREAKEVEN = 0.524;

  return (
    <div>
      {shell(<>
        <div style={{ color: theme.text, fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
          {graded} line{graded === 1 ? "" : "s"} graded · {decided} where the projection disagreed with the line
        </div>
        {decided < RECORD_MIN_SAMPLE ? (
          <>Too few to report a rate. Below {RECORD_MIN_SAMPLE} decided bets a win rate is noise wearing a
          decimal point, and the whole reason for keeping this record is to avoid claiming things the
          evidence does not support. It will fill on its own.</>
        ) : (
          <>The projection's side won <strong style={{ color: theme.text }}>{won}</strong> of{" "}
          <strong style={{ color: theme.text }}>{decided}</strong> ({(100 * won / decided).toFixed(1)}%).
          Each projection was rebuilt from data that predated its own match, so this is not the model
          grading its own homework — but it is a small sample, and a sample this size moves several points
          on a handful of results.</>
        )}
      </>)}

      {/* The only question that decides whether any of this is worth
          paying for, and the app never asked it -- it lived in a dev
          script. Clustered on the match, and signed so POSITIVE means
          the line was closer: there is no reading of this that
          flatters the model by accident. */}
      {vsLine.winRate && vsLine.maeGap && (
        <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                      ...elevation(), marginTop: 12, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 12.5, color: theme.text }}>
            Against the posted line
            <span style={{ color: theme.textFaint, fontSize: 11 }}>
              {" "}· {vsLine.matches} matches, {vsLine.props} props
            </span>
          </div>
          {[
            {
              label: "Win rate when we disagreed",
              value: `${(100 * vsLine.winRate.mean).toFixed(1)}%`,
              ci: `${(100 * vsLine.winRate.lo).toFixed(1)}% to ${(100 * vsLine.winRate.hi).toFixed(1)}%`,
              // Settled only when the whole interval clears breakeven.
              // A point estimate above it with an interval straddling
              // it is not a profitable model, it is an unfinished
              // measurement.
              verdict: vsLine.winRate.lo > BREAKEVEN ? "beats breakeven"
                : vsLine.winRate.hi < BREAKEVEN ? "below breakeven"
                : "cannot tell yet",
              good: vsLine.winRate.lo > BREAKEVEN,
              bad: vsLine.winRate.hi < BREAKEVEN,
              note: `breakeven at -110 is ${(100 * BREAKEVEN).toFixed(1)}%`,
            },
            {
              label: "Our error minus the line's",
              value: `${vsLine.maeGap.mean > 0 ? "+" : ""}${vsLine.maeGap.mean.toFixed(3)}`,
              ci: `${vsLine.maeGap.lo.toFixed(2)} to ${vsLine.maeGap.hi.toFixed(2)}`,
              verdict: vsLine.maeGap.hi < 0 ? "we forecast better"
                : vsLine.maeGap.lo > 0 ? "the line forecasts better"
                : "cannot tell yet",
              good: vsLine.maeGap.hi < 0,
              bad: vsLine.maeGap.lo > 0,
              note: "positive means the line was closer to the truth",
            },
          ].map((row) => (
            <div key={row.label} style={{ padding: "11px 16px", borderBottom: `1px solid ${theme.steel}` }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: 1, fontSize: 12.5, color: theme.textDim, minWidth: 150 }}>{row.label}</div>
                <div className="kp-num" style={{ fontSize: 15, fontWeight: 700, color: theme.text }}>{row.value}</div>
                <div className="kp-num" style={{ fontSize: 11, color: theme.textFaint, minWidth: 130, textAlign: "right" }}>
                  95% CI {row.ci}
                </div>
                <div style={{ fontSize: 11, fontWeight: 600, minWidth: 128, textAlign: "right",
                              color: row.good ? theme.good : row.bad ? theme.bad : theme.textFaint }}>
                  {row.verdict}
                </div>
              </div>
              <div style={{ fontSize: 10.5, color: theme.textFaint, marginTop: 4 }}>{row.note}</div>
            </div>
          ))}
          <div style={{ padding: "10px 16px", fontSize: 11, color: theme.textFaint, lineHeight: 1.6 }}>
            Both intervals are clustered on the match, not the prop. Ten props from one map share its
            rounds and how one-sided it was, so counting them as ten independent results makes every
            interval about three times too narrow — which is how eight matches once got reported here
            as though they meant something.
          </div>
        </div>
      )}

      {cal && cal.withLine > 0 && (
        <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                      ...elevation(), marginTop: 12, padding: "12px 16px", fontSize: 12, color: theme.textDim, lineHeight: 1.65 }}>
          <span style={{ color: theme.text, fontWeight: 600 }}>Is the number centred?</span>{" "}
          Across {cal.n} graded projections the average miss is{" "}
          <span className="kp-num" style={{ color: theme.text }}>
            {cal.mean > 0 ? "+" : ""}{cal.mean.toFixed(2)}
          </span>{" "}
          — {Math.abs(cal.mean) < 0.25 ? "essentially centred" : cal.mean > 0 ? "projecting high" : "projecting low"}.
          We landed closer than the line on{" "}
          <span className="kp-num" style={{ color: theme.text }}>
            {(100 * cal.closer / cal.withLine).toFixed(1)}%
          </span>{" "}
          of them. Average error cannot see this on its own: a model wrong by the same amount every
          time and one wrong in random directions score identically, and only the first turns into the
          same recommendation on every player.
        </div>
      )}

      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                    ...elevation(), marginTop: 12, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 12.5, color: theme.text }}>
          By map window
        </div>
        {windows.map((w) => {
          const enough = w.n >= RECORD_MIN_SAMPLE;
          return (
            <div key={`${w.map}:${w.maps}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px",
                                       borderBottom: `1px solid ${theme.steel}` }}>
              <div style={{ flex: 1, fontSize: 12.5, color: theme.textDim }}>
                {w.maps > 0 ? mapWindowLabel(w.maps, w.map) : "window not stated"}
              </div>
              <div className="kp-num" style={{ fontSize: 12, color: theme.textFaint, minWidth: 70, textAlign: "right" }}>
                {w.won}/{w.n}
              </div>
              <div className="kp-num" style={{ fontSize: 14, fontWeight: 700, minWidth: 64, textAlign: "right",
                                               color: enough ? (w.rate > 0.5 ? theme.good : w.rate < 0.5 ? theme.bad : theme.textDim)
                                                             : theme.textFaint }}>
                {enough ? `${(100 * w.rate).toFixed(0)}%` : "\u2014"}
              </div>
            </div>
          );
        })}
      </div>

      {roles.length > 0 && (
        <RecordGroupCard groups={roles}
          title={roles.some((r) => ROLE_ORDER.includes(r.role)) ? "By position" : "By kill rank on the team"}
          note={!roles.some((r) => ROLE_ORDER.includes(r.role)) && <> Neither source names an AWPer, so the
            seat is the player’s kill rank among teammates over their previous {SEAT_WINDOW} matches, worked
            out from games played before each line — never from the match being graded. A sixth seat is a
            roster with a stand-in.</>} />
      )}

      {cs2Roles.length > 0 && (
        <RecordGroupCard groups={cs2Roles} title="By role"
          note={<> Roles are read off the box score over each player’s previous {SEAT_WINDOW} matches before
            the line. AWPer: the fewest shots per kill on the team (a sniper needs a handful, a rifler three
            times as many), backed by the lowest headshot rate when it is close. Entry: the most opening duels. Support:
            the biggest utility spender. Everyone else is a rifler — lurkers and in-game leaders included,
            since nothing in the data tells them apart. A team with no clear AWPer gets none.</>} />
      )}

      {agentClasses.length > 0 && (
        <RecordGroupCard groups={agentClasses} title="By agent role"
          note={<> The role is the agent class the player was on most over their previous {SEAT_WINDOW} matches
            before each line, read from the agent icons on the match pages. “Flex” means no class held half
            of those maps. Lines from before agents were scraped have no role and are left out.</>} />
      )}

      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
                    ...elevation(), marginTop: 12, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 12.5, color: theme.text }}>
          By how far the projection disagreed
        </div>
        {buckets.map((b) => {
          const label = b.hi === Infinity ? `${b.lo}+ ${cfg.label.toLowerCase()}`
            : `${b.lo}–${b.hi} ${cfg.label.toLowerCase()}`;
          const enough = b.n >= RECORD_MIN_SAMPLE;
          return (
            <div key={b.lo} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 16px",
                                     borderBottom: `1px solid ${theme.steel}` }}>
              <div style={{ flex: 1, fontSize: 12.5, color: theme.textDim }}>{label}</div>
              <div className="kp-num" style={{ fontSize: 12, color: theme.textFaint, minWidth: 70, textAlign: "right" }}>
                {b.won}/{b.n}
              </div>
              <div className="kp-num" style={{ fontSize: 14, fontWeight: 700, minWidth: 64, textAlign: "right",
                                               color: enough ? (b.rate > 0.5 ? theme.good : b.rate < 0.5 ? theme.bad : theme.textDim)
                                                             : theme.textFaint }}>
                {enough ? `${(100 * b.rate).toFixed(0)}%` : "—"}
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ fontSize: 11, color: theme.textFaint, marginTop: 10, lineHeight: 1.65 }}>
        If the model is worth anything, that column climbs as the disagreement grows. If it does not, a
        confident edge is worth no more than a marginal one. Rates are withheld below {RECORD_MIN_SAMPLE}
        {" "}bets per row, in both tables — a window with four bets in it has no record, only a number.
        {" "}Pushes and projections landing exactly on the line are excluded — neither is a bet.
        {isDesktop && " Nothing here accounts for the price paid, so a win rate above 50% is not by itself a profit."}
      </div>
    </div>
  );
}

function StandingsTab({ teams, pastMatches, upcomingMatches, regionsData, regionList, regionLabels, isDesktop }) {
  const theme = useTheme();
  const standings = computeStandings(teams, pastMatches);
  const power = computeEloRatings(regionsData, regionList);

  // Combine completed playoff results and scheduled-but-unplayed playoff
  // matches into one normalized list so the bracket status reads as a
  // single coherent picture instead of being split across tabs — grouped
  // and ordered by the same tournament-progression logic used in
  // Future/Past Results, not naive chronological/alphabetical order.
  const playoffPast = pastMatches
    .filter((m) => m.week && playoffRoundRank(m.week) !== null)
    .map((m) => ({ ...m, roundLabel: m.week, played: true }));
  const playoffUpcoming = (upcomingMatches || [])
    .filter((m) => (m.block || m.week) && playoffRoundRank(m.block || m.week) !== null)
    .map((m) => ({ ...m, roundLabel: m.block || m.week, played: false }));
  const playoffGroups = sortGroupsByProgression(groupByLabel([...playoffPast, ...playoffUpcoming], (m) => m.roundLabel));
  const inPlayoffs = playoffGroups.length > 0;

  if (standings.every((s) => s.wins === 0 && s.losses === 0) && !inPlayoffs) {
    return (
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: "20px 16px", textAlign: "center" }}>
        <div style={{ fontSize: 13, color: theme.textDim }}>No completed matches yet this split.</div>
      </div>
    );
  }

  return (
    <div>
      <div style={isDesktop ? { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, alignItems: "start" } : undefined}>
        <div className={bracketClass(theme)} style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), ...bracketStyle(theme), overflow: "hidden", marginBottom: isDesktop ? 0 : 20 }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 13, fontWeight: 600, color: theme.text, fontFamily: "'Inter', sans-serif" }}>
            Standings{inPlayoffs ? <span style={{ color: theme.textFaint, fontWeight: 400 }}> · regular season (final)</span> : ""}
          </div>
          {inPlayoffs && (
            <div style={{ padding: "8px 16px", fontSize: 11, color: theme.textDim, lineHeight: 1.5, borderBottom: `1px solid ${theme.steelSoft}` }}>
              This region has entered playoffs — the table below reflects the completed regular season only. See the bracket below for playoff results.
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 40px 40px 56px", padding: "8px 16px", fontSize: 11, color: theme.textFaint, fontFamily: "'Inter', sans-serif", fontWeight: 500 }}>
            <span>Team</span><span style={{ textAlign: "right" }}>W</span><span style={{ textAlign: "right" }}>L</span><span style={{ textAlign: "right" }}>Games</span>
          </div>
          {standings.map((s, i) => (
            <div key={s.team} style={{ display: "grid", gridTemplateColumns: "1fr 40px 40px 56px", padding: "10px 16px", fontSize: 13, borderTop: `1px solid ${theme.steelSoft}`, alignItems: "center" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 10, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace", width: 14 }}>{i + 1}</span>
                <span style={{ width: 5, height: 16, borderRadius: 2, background: teams[s.team] ? teams[s.team].color : theme.textFaint }} />
                <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 600 }}>{s.team}</span>
              </span>
              <span style={{ textAlign: "right", fontFamily: "'JetBrains Mono', monospace", color: theme.good }}>{s.wins}</span>
              <span style={{ textAlign: "right", fontFamily: "'JetBrains Mono', monospace", color: theme.bad }}>{s.losses}</span>
              <span style={{ textAlign: "right", fontFamily: "'JetBrains Mono', monospace", color: theme.textDim, fontSize: 11 }}>{s.gameWins}-{s.gameLosses}</span>
            </div>
          ))}
        </div>

        <div className={bracketClass(theme)} style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), ...bracketStyle(theme), overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 13, fontWeight: 600, color: theme.text, fontFamily: "'Inter', sans-serif" }}>
            Power ranking <span style={{ color: theme.textFaint, fontWeight: 400 }}>· all regions</span>
          </div>
          <div style={{ padding: "8px 16px", fontSize: 11, color: theme.textFaint, lineHeight: 1.5, borderBottom: `1px solid ${theme.steelSoft}` }}>
            Elo-style rating pooled across every region — meaningful for cross-region comparison once international matches (MSI, Worlds, Champions) start feeding in. Until then it tracks closely with in-region record, which is expected.
          </div>
          {power.map((p, i) => (
            <div key={p.team} style={{ display: "grid", gridTemplateColumns: "1fr 70px 60px", padding: "10px 16px", fontSize: 13, borderTop: `1px solid ${theme.steelSoft}`, alignItems: "center" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 10, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace", width: 14 }}>{i + 1}</span>
                <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 600 }}>{p.team}</span>
              </span>
              <span style={{ textAlign: "right", fontSize: 10, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace" }}>{regionLabels[p.region] || p.region}</span>
              <span style={{ textAlign: "right", fontFamily: "'JetBrains Mono', monospace", color: theme.accent, fontWeight: 700 }}>{Math.round(p.rating)}</span>
            </div>
          ))}
        </div>
      </div>

      {inPlayoffs && (
        <div className={bracketClass(theme)} style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), ...bracketStyle(theme), overflow: "hidden", marginTop: 20 }}>
          <div style={{ padding: "12px 16px", borderBottom: `1px solid ${theme.steel}`, fontSize: 13, fontWeight: 600, color: theme.text, fontFamily: "'Inter', sans-serif" }}>
            Playoffs
          </div>
          {playoffGroups.map(([label, matches]) => (
            <div key={label}>
              <div style={{ padding: "8px 14px 4px", fontSize: 10, letterSpacing: 1.5, color: theme.accent, fontFamily: "'JetBrains Mono', monospace", borderTop: `1px solid ${theme.steelSoft}`, textTransform: "uppercase" }}>
                {label}
              </div>
              {matches.map((m, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 14px", fontSize: 12 }}>
                  <span>
                    <span style={{ color: teams[m.teamA] ? teams[m.teamA].color : theme.text, fontWeight: m.winner === m.teamA ? 700 : 400 }}>{m.teamA}</span>
                    <span style={{ color: theme.textFaint }}> vs </span>
                    <span style={{ color: teams[m.teamB] ? teams[m.teamB].color : theme.text, fontWeight: m.winner === m.teamB ? 700 : 400 }}>{m.teamB}</span>
                  </span>
                  <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 11, color: m.played ? theme.textDim : theme.accent }}>
                    {m.played ? `${m.score} · ${m.winner} won` : (m.date || "TBD")}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   HEAD-TO-HEAD — computed entirely from pastMatches already in
   memory, no extra data needed. Scoped to whatever pastMatches was
   passed in (a single region/split), which is correct since two
   teams only meet within the same region's round robin anyway.
   ============================================================ */

function getHeadToHead(pastMatches, teamA, teamB) {
  const meetings = pastMatches.filter(
    (m) => (m.teamA === teamA && m.teamB === teamB) || (m.teamA === teamB && m.teamB === teamA)
  );
  meetings.sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : (a.date || "") > (b.date || "") ? -1 : 0)); // newest first
  let winsA = 0, winsB = 0;
  for (const m of meetings) {
    if (m.winner === teamA) winsA++;
    else if (m.winner === teamB) winsB++;
  }
  return { meetings, winsA, winsB };
}

// Champion-pool CONSISTENCY — a genuinely forward-usable confidence
// signal, unlike anything that would need to guess an opponent's future
// draft. Uses only a player's OWN past per-champion performance (always
// knowable ahead of time) to measure how much their output swings
// depending on what they're playing. A low coefficient of variation
// means their numbers hold up regardless of champion; a high one means
// their projection should be trusted less tightly, since the actual
// draft (unknown until minutes before the game) could meaningfully move
// the real outcome either direction.
function championPoolConsistency(playerName, championStats, statKey, minGamesPerChampion = 2) {
  if (!championStats || !championStats.player_champions) return null;
  const prefix = `${playerName}|`;
  const entries = Object.entries(championStats.player_champions)
    .filter(([key, stats]) => key.startsWith(prefix) && stats.g >= minGamesPerChampion)
    .map(([key, stats]) => ({ champion: key.slice(prefix.length), ...stats }));
  if (entries.length < 2) return null; // need 2+ distinct, reasonably-sampled champions to say anything about consistency at all

  const totalGames = entries.reduce((sum, e) => sum + e.g, 0);
  const weightedMean = entries.reduce((sum, e) => sum + e[statKey] * e.g, 0) / totalGames;
  const weightedVariance = entries.reduce((sum, e) => sum + e.g * Math.pow(e[statKey] - weightedMean, 2), 0) / totalGames;
  const stdDev = Math.sqrt(weightedVariance);
  const coefficientOfVariation = weightedMean > 0 ? stdDev / weightedMean : null;

  return {
    championsConsidered: entries.length,
    totalGames,
    weightedMean,
    stdDev,
    coefficientOfVariation,
    entries: entries.sort((a, b) => b.g - a.g), // most-played first
  };
}

function HeadToHeadCard({ teams, pastMatches, teamA, teamB, bare = false }) {
  const theme = useTheme();
  const { meetings, winsA, winsB } = getHeadToHead(pastMatches, teamA, teamB);
  const colorA = teams[teamA] ? teams[teamA].color : theme.text;
  const colorB = teams[teamB] ? teams[teamB].color : theme.text;

  const content = (
    <>
      <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: theme.textFaint, marginBottom: 12 }}>Head-to-head</div>
      {meetings.length === 0 ? (
        <div style={{ fontSize: 12, color: theme.textDim }}>No prior meetings this split.</div>
      ) : (
        <>
          {/* Same colour-bar treatment as every other team reference, so
              the record reads as the emphasis rather than the names. */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", marginBottom: 10, gap: 12 }}>
            <TeamTag name={teamA} color={colorA} dim={winsA < winsB} />
            <span className="kp-num" style={{ fontSize: 26, fontWeight: 800, flexShrink: 0, letterSpacing: -0.5,
              padding: "4px 14px", borderRadius: 12, background: theme.graphite, border: `1px solid ${theme.steel}` }}>
              <span style={{ color: winsA >= winsB ? theme.text : theme.textFaint }}>{winsA}</span>
              <span style={{ color: theme.textFaint, margin: "0 6px" }}>:</span>
              <span style={{ color: winsB >= winsA ? theme.text : theme.textFaint }}>{winsB}</span>
            </span>
            <span style={{ justifySelf: "end" }}><TeamTag name={teamB} color={colorB} dim={winsB < winsA} /></span>
          </div>
          {/* Win split as a bar in the two teams' colours. */}
          <div aria-hidden="true" style={{ display: "flex", height: 5, borderRadius: 999, overflow: "hidden", marginBottom: 10, background: theme.steelSoft }}>
            <div style={{ width: `${(winsA / Math.max(1, winsA + winsB)) * 100}%`, background: colorA }} />
            <div style={{ flex: 1, background: winsB ? colorB : "transparent" }} />
          </div>
          {meetings.map((m, i) => (
            <div
              key={i}
              style={{
                display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, padding: "7px 0",
                borderTop: i > 0 ? `1px solid ${theme.steelSoft}` : "none", color: theme.textDim,
              }}
            >
              <span>{m.week ? `${m.week} · ` : ""}{m.date}</span>
              <span className="kp-num" style={{ color: theme.textDim }}>
                <span style={{ color: theme.text, fontWeight: 600 }}>{m.winner}</span> won {m.score}
              </span>
            </div>
          ))}
        </>
      )}
    </>
  );

  if (bare) return <div style={{ padding: "14px 18px" }}>{content}</div>;
  return (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: 14, marginBottom: 12 }}>
      {content}
    </div>
  );
}

function MatchupPanel({ teams, pastMatches, teamA, teamB, games, weights, statType }) {
  const theme = useTheme();
  if (!teams[teamA] || !teams[teamB]) {
    return (
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: "12px 14px", fontSize: 12, color: theme.textFaint }}>
        Roster data not loaded for one of these teams yet.
      </div>
    );
  }
  const totalsA = teams[teamA].players.reduce((s, p) => s + project(teams, pastMatches, p, teamA, teamB, games, weights, statType).total, 0);
  const totalsB = teams[teamB].players.reduce((s, p) => s + project(teams, pastMatches, p, teamB, teamA, games, weights, statType).total, 0);
  return (
    <div>
      <HeadToHeadCard teams={teams} pastMatches={pastMatches} teamA={teamA} teamB={teamB} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {[[teamA, teamB, totalsA], [teamB, teamA, totalsB]].map(([team, opp, total], i) => (
          <div key={i} className={bracketClass(theme)} style={{ background: theme.graphite, border: `1px solid ${teams[team].color}33`, ...cardShape(theme), ...elevation(), ...bracketStyle(theme, teams[team].color), overflow: "hidden" }}>
            <div style={{ padding: "10px 12px", background: `${teams[team].color}18`, borderBottom: `1px solid ${teams[team].color}33`, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <span style={{ fontWeight: 700, fontSize: 14, fontFamily: "'Sora', sans-serif" }}>{team}</span>
              <span style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 13, color: teams[team].color }}>Σ {total.toFixed(1)}</span>
            </div>
            {likelyStarters(teams[team].players).map((p) => (
              <PlayerRow key={p.name} teams={teams} pastMatches={pastMatches} p={p} team={team} opponentTeam={opp} games={games} weights={weights} teamColor={teams[team].color} statType={statType} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function WeightControls({ weights, onChangeWeight, expanded, onToggleExpanded, statLabel, defaults }) {
  const theme = useTheme();
  /* The collapsed state used to print every weight as one long mono line
     clipped with an ellipsis ("...defaults · Hist…"), which told you
     nothing and looked like a rendering fault. What actually matters when
     this panel is shut is whether the model is running as tuned or has
     been altered — so say that, and offer the way back. */
  const changed = defaults
    ? Object.keys(defaults).filter((k) => weights[k] !== defaults[k])
    : [];
  const LABELS = { history: "History", opponent: "Opponent", kp: "KP", recencyHalfLife: "Recency", patchDiscount: "Patch", career: "Career", share: "Team share", shrink: "Shrinkage", shrinkMax: "Shrinkage cap", strength: "Team strength", anchor: "Year average" };
  return (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: 14, marginBottom: 14 }}>
      <div
        role="button" tabIndex={0} aria-expanded={expanded}
        onClick={onToggleExpanded}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggleExpanded(); } }}
        style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, cursor: "pointer", marginBottom: expanded ? 12 : 4 }}
      >
        <span style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0,
          background: expanded ? theme.grad : theme.graphiteLight, border: `1px solid ${expanded ? "transparent" : theme.steel}` }}>
          <Icon name="pulse" size={15} stroke={2} color={expanded ? theme.onAccent : theme.accent} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13.5, color: theme.text, fontFamily: "'Sora', sans-serif", fontWeight: 700 }}>Advanced tuning</div>
          <div style={{ fontSize: 10.5, color: theme.textFaint, letterSpacing: 0.3 }}>{statLabel} · optional</div>
        </div>
        <Chevron open={expanded} color={theme.textDim} />
      </div>
      {!expanded && (
        <div style={{ fontSize: 11, color: theme.textFaint, lineHeight: 1.55, marginTop: 2 }}>
          {changed.length === 0 ? (
            <>Running on backtest-tuned defaults.</>
          ) : (
            <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span className="kp-chip" style={{ background: `${theme.accent}1A`, color: theme.accent, border: `1px solid ${theme.accent}33` }}>
                {changed.length} adjusted
              </span>
              <span>{changed.map((k) => LABELS[k] || k).join(", ")}</span>
              <button
                className="kp-btn"
                onClick={(e) => { e.stopPropagation(); changed.forEach((k) => onChangeWeight(k, defaults[k])); }}
                style={{
                  background: "none", border: `1px solid ${theme.steel}`, borderRadius: 14,
                  color: theme.textDim, fontSize: 10.5, padding: "3px 10px", cursor: "pointer",
                  fontFamily: "'Inter', sans-serif", fontWeight: 600,
                }}
              >
                Reset
              </button>
            </span>
          )}
        </div>
      )}
      {expanded && (
        <>
          <div style={{ fontSize: 11, color: theme.textFaint, lineHeight: 1.5, marginBottom: 14 }}>
            The defaults here were already tuned against real historical results (see optimize_weights.py) — only touch these if you want to experiment.
          </div>
          <Slider label="Historical (prior split) weight" value={weights.history} onChange={(v) => onChangeWeight("history", v)} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}% history / ${Math.round((1 - v) * 100)}% this split`}
            tooltip="How much weight the player's PREVIOUS split gets vs. their CURRENT split. Higher means the model trusts their track record more than what they've done so far this split." />
          <Slider label="Opponent-strength adjustment" value={weights.opponent} onChange={(v) => onChangeWeight("opponent", v)} min={0} max={2} step={0.1} format={(v) => `${v.toFixed(1)}×`}
            tooltip="How much the opponent's own strength shifts the projection up or down. 0 means the opponent is ignored entirely; higher values react more strongly to a weak or strong matchup." />
          <Slider label="Kill-participation influence" value={weights.kp} onChange={(v) => onChangeWeight("kp", v)} min={0} max={1} step={0.05} format={(v) => (v === 0 ? "off — measured worthless once it stopped reading the future" : `${Math.round(v * 100)}%`)}
            tooltip="How much the player's own kill participation pulls the projection above or below the base rate. Ships at 0 for every game: it used to be measured against a whole-season figure that included the match being predicted, and once that was fixed it scored no better than being switched off." />
          <Slider
            label="Recency half-life (this split)"
            value={weights.recencyHalfLife}
            onChange={(v) => onChangeWeight("recencyHalfLife", v)}
            min={2}
            max={20}
            step={1}
            format={(v) => (v >= 20 ? "flat average (no decay)" : `${v} match${v > 1 ? "es" : ""} — recent form weighted higher`)}
            tooltip="How quickly older matches this split stop mattering. A low number means only the last few games really count; a high number treats the whole split as equally relevant."
          />
          <Slider
            label="Off-patch discount"
            value={weights.patchDiscount}
            onChange={(v) => onChangeWeight("patchDiscount", v)}
            min={0}
            max={1}
            step={0.05}
            format={(v) => (v === 0 ? "ignore patch" : `-${Math.round(v * 100)}% weight for matches on an older patch`)}
            tooltip="How much less a match counts if it was played on an older game patch than the one being projected for."
          />
          <Slider
            label="Thin-sample shrinkage"
            value={weights.shrink || 0}
            onChange={(v) => onChangeWeight("shrink", v)}
            min={0}
            max={16}
            step={1}
            format={(v) => (v === 0 ? "off — trust the sample however small" : `half-trust at ${v} map${v > 1 ? "s" : ""} on record`)}
            tooltip="How hard a player with little history is pulled toward the league's average player. A player with this many maps on record is trusted half as much as the league; with far more, not at all. In LoL and Dota it pulls toward the player's position, and in LoL by at most 40% when the player has a record elsewhere."
          />
          <Slider
            label="Team-strength adjustment"
            value={weights.strength || 0}
            onChange={(v) => onChangeWeight("strength", v)}
            min={0}
            max={0.5}
            step={0.05}
            format={(v) => (v === 0 ? "off" : `${v.toFixed(2)} — a 200-point favourite moves ${Math.round((Math.exp(v / 2) - 1) * 100)}%`)}
            tooltip="Raises kills and assists, and lowers deaths, for the team with the better results so far. Measured to help in LoL only, so it is off elsewhere."
          />
          <Slider
            label="Team-share weight"
            value={weights.share || 0}
            onChange={(v) => onChangeWeight("share", v)}
            min={0}
            max={1}
            step={0.05}
            format={(v) => (v === 0 ? "off — player's own rate only" : `${Math.round(v * 100)}% from share of team total`)}
            tooltip="Blends in a second estimate built the other way round: the player's share of their team's total, times how much a map in this league usually produces. It helps most on deaths, and is off for LoL, where the opponent adjustment already does this job."
          />
          <Slider
            label="Career (gol.gg baseline) weight"
            value={weights.career}
            onChange={(v) => onChangeWeight("career", v)}
            min={0}
            max={0.8}
            step={0.05}
            format={(v) => (v === 0 ? "off — recent form / split history only" : `${Math.round(v * 100)}% career baseline blended in`)}
            tooltip="How much the player's independently-sourced career baseline (not just this app's own tracked matches) is blended into the final number."
          />
        </>
      )}
    </div>
  );
}

/* ---------- Games-in-series control — pulled out of the weight tuning
   panel entirely, since this is a "what am I asking for" choice used
   often, not a model-tuning knob touched rarely. Always visible. ---------- */

function GamesControl({ theme, games, setGames }) {
  return (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: 14, marginBottom: 14 }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 1.4, textTransform: "uppercase", color: theme.textFaint, marginBottom: 10 }}>Games in series</div>
      <div style={{ display: "flex", gap: 3, padding: 3, borderRadius: 12, background: theme.void, border: `1px solid ${theme.steelSoft}` }}>
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            className="kp-btn"
            onClick={() => setGames(n)}
            aria-pressed={games === n}
            style={{
              flex: 1, padding: "9px 0", borderRadius: 9, border: "none",
              background: games === n ? theme.grad : "transparent", color: games === n ? theme.onAccent : theme.textDim,
              boxShadow: games === n ? `0 6px 18px -8px ${theme.accent}` : "none",
              fontSize: 15, fontWeight: 800, cursor: "pointer", fontFamily: "'JetBrains Mono', monospace",
            }}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- Future tab (card list, like Past, predicted only) ---------- */

/* How many games a fixture's card projects: the selector's count, but never
   more than the series can have. A Demacia Cup Swiss round opens with Bo1s,
   and a Bo1 projected over "2 games combined" is a number for a match that
   cannot happen. A fixture with no recorded series length keeps the
   selector's count, as every fixture did before best_of existed. */
function seriesGames(games, match) {
  const bestOf = Number(match && match.best_of);
  return Number.isFinite(bestOf) && bestOf > 0 ? Math.min(games, bestOf) : games;
}

function FutureMatchCard({ teams, pastMatches, match, weights, statType, games: selectedGames, game }) {
  const games = seriesGames(selectedGames, match);
  const theme = useTheme();
  const homeRegion = useHomeRegion();
  const propsData = useProps();
  const propsFresh = propsAreFresh(propsData);
  const propsAge = propsAgeMinutes(propsData);
  const [open, setOpen] = useState(false);
  const teamKeys = [match.teamA, match.teamB];

  // Only refused when NEITHER side is rostered, which leaves nothing to
  // project. One unknown side used to refuse the whole fixture, and CS2
  // tracks about fifty teams against a hundred in its fixture list, so
  // three quarters of a real board rendered as this message — including
  // cards that carried posted lines.
  const knownTeams = teamKeys.filter((t) => teams[t]);
  if (knownTeams.length === 0) {
    return (
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), marginBottom: 10, padding: "12px 14px", fontSize: 12, color: theme.textFaint }}>
        {match.teamA} vs {match.teamB} — no roster data for either team yet.
      </div>
    );
  }
  const halfKnown = knownTeams.length === 1;

  const cfg = STAT_TYPES[statType];
  const rows = knownTeams.flatMap((team) => {
    const opp = team === match.teamA ? match.teamB : match.teamA;
    return likelyStarters(teams[team].players).map((p) => {
      const breakdown = project(teams, pastMatches, p, team, opp, games, weights, statType);
      // A posted line names the map window of the fixture it belongs to,
      // and the projection compared against it has to cover the same maps
      // — which is not necessarily the number the selector is showing,
      // since a Bo5 and a Bo3 can be on screen together. breakdown.perGame
      // is a per-map rate, so scaling it by the line's own window is the
      // whole of the conversion.
      // _sortKey, not date: formatUpcoming() replaces `date` with a display
      // string ("Sep 21") and keeps the ISO timestamp here. Passing the
      // display string is not a parse error that announces itself --
      // new Date("Sep 21") is a valid date in 2001 -- so every line falls
      // outside the window and the app shows nothing, with no complaint.
      // Every window posted for this player in this fixture, not just
      // one: map 1 and maps 1-2 are separate markets and the card shows
      // both rather than silently picking a side.
      const posted = propsFor(propsData, game, p.name, statType,
                              match._sortKey || match.date);
      // breakdown.perGame is a per-map rate, so each window's projection
      // is that rate times its own map count -- one breakdown answers
      // them all, which is why it is computed once above.
      const propProjections = posted.map((w) => projectionOverWindow(breakdown, w));
      return { team, name: p.name, role: p.role, proj: breakdown.total,
               props: posted, propProjections, player: p, breakdown };
    });
  });
  const totalProj = rows.reduce((s, row) => s + row.proj, 0);

  return (
    <div className={bracketClass(theme)} style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), ...bracketStyle(theme), marginBottom: 10, overflow: "hidden" }}>
      <div
        className="kp-clickable"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${match.teamA} versus ${match.teamB}, projected ${totalProj.toFixed(0)} ${cfg.label.toLowerCase()} combined. Activate for player-level detail.`}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); }
        }}
        style={{ cursor: "pointer", padding: "15px 18px", display: "flex", alignItems: "center", gap: 14 }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
            <TeamTag name={match.teamA} color={teamColorOf(teams, match.teamA, theme.textDim)}
                     region={homeRegion(match.teamA)} />
            <NewsFlag game={game} team={match.teamA} />
            <span style={{ color: theme.textFaint, fontSize: 10.5, fontWeight: 500 }}>vs</span>
            <TeamTag name={match.teamB} color={teamColorOf(teams, match.teamB, theme.textDim)}
                     region={homeRegion(match.teamB)} />
            <NewsFlag game={game} team={match.teamB} />
          </div>
          <div style={{ marginTop: 7, fontSize: 11.5, color: theme.textFaint, display: "flex", alignItems: "center", gap: 7 }}>
            <span>{match.date}{match.time ? ` · ${match.time}` : ""}</span>
            {halfKnown && (
              <>
                <span aria-hidden="true" style={{ opacity: 0.5 }}>•</span>
                <span title={`No roster for ${teamKeys.find((t) => !teams[t])}, so only ${knownTeams[0]} is projected and opponent strength is not applied.`}
                      style={{ color: theme.accent, opacity: 0.85 }}>
                  {knownTeams[0]} only
                </span>
              </>
            )}
            <span aria-hidden="true" style={{ opacity: 0.5 }}>•</span>
            <span>{match.best_of ? `Bo${match.best_of} · ` : ""}{games} game{games === 1 ? "" : "s"}</span>
          </div>
        </div>
        {/* Labelled for the side it actually covers. A half-known fixture's
            total is one team's, and calling it the match total would make
            it look like the two teams were projected to score the same. */}
        <StatReadout value={totalProj.toFixed(0)}
                     label={halfKnown ? `proj ${cfg.label} · ${knownTeams[0]}` : `proj ${cfg.label}`}
                     size={28} />
        <Chevron open={open} color={theme.textFaint} />
      </div>
      {open && (
        <div className="kp-rise" style={{ borderTop: `1px solid ${theme.steel}`, background: `${theme.void}80` }}>
          <HeadToHeadCard teams={teams} pastMatches={pastMatches} teamA={match.teamA} teamB={match.teamB} bare />
          {rows.map((row) => (
            <MatchPlayerRow
              key={row.team + row.name}
              theme={theme}
              teamColor={teams[row.team].color}
              name={row.name}
              role={row.role}
              stats={[{ label: "PROJ", value: row.proj.toFixed(1), color: theme.accent, big: true }]}
              props={row.props}
              propProjections={row.propProjections}
              propsFresh={propsFresh}
              propsAge={propsAge}
              r={row.breakdown}
              p={row.player}
              cfg={cfg}
              games={games}
              pastMatches={pastMatches}
              team={row.team}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Grouping helper ---------- */

function groupByLabel(items, labelFn) {
  const groups = [];
  const index = {};
  for (const item of items) {
    const label = labelFn(item) || "Other";
    if (!(label in index)) {
      index[label] = groups.length;
      groups.push([label, []]);
    }
    groups[index[label]][1].push(item);
  }
  return groups;
}

/* ============================================================
   PLAYOFF-AWARE ORDERING — groupByLabel above just buckets items in
   whatever order their label was first encountered, which tracks
   correctly with tournament progression for "Week 1, Week 2, ..."
   labels (since match dates are already monotonic with week number)
   but isn't reliable once playoff round names enter the picture —
   a double-elimination bracket's lower-bracket rounds can chronologically
   interleave with upper-bracket rounds in ways that don't read as a
   sensible progression if you just sort by whichever round's first
   match happened earliest. This gives playoff-style labels an explicit
   canonical rank instead, confirmed against a real live TCL 2026 Summer
   bracket (Upper/Lower Bracket Quarterfinals/Semifinals/Final, Grand
   Final) rather than guessed — falls back to alphabetical for any label
   that doesn't match a known pattern, so an unrecognized label degrades
   gracefully instead of crashing or vanishing.
   ============================================================ */

const PLAYOFF_STAGE_PATTERNS = [
  { test: (l) => /swiss|group stage|regular season/.test(l), rank: 0 },
  { test: (l) => /play-?in/.test(l), rank: 1 },
  { test: (l) => /upper.*(round\s*1|ro\s*16)/.test(l), rank: 10 },
  { test: (l) => /lower.*(round\s*1|ro\s*16)/.test(l), rank: 11 },
  { test: (l) => /upper.*(quarterfinal|ro\s*8)/.test(l), rank: 20 },
  { test: (l) => /lower.*round\s*2/.test(l), rank: 21 },
  { test: (l) => /lower.*(quarterfinal|ro\s*8)/.test(l), rank: 22 },
  { test: (l) => /^(quarterfinal|ro\s*8)/.test(l), rank: 20 }, // unqualified — single-elimination regions
  { test: (l) => /upper.*(semifinal|ro\s*4)/.test(l), rank: 30 },
  { test: (l) => /lower.*(semifinal|ro\s*4)/.test(l), rank: 32 },
  { test: (l) => /^(semifinal|ro\s*4)/.test(l), rank: 30 },
  { test: (l) => /upper.*final/.test(l), rank: 40 },
  { test: (l) => /lower.*final/.test(l), rank: 42 },
  { test: (l) => /grand final|^final(s)?$/.test(l), rank: 50 },
];

function playoffRoundRank(label) {
  const l = label.toLowerCase();
  for (const { test, rank } of PLAYOFF_STAGE_PATTERNS) {
    if (test(l)) return rank;
  }
  return null; // not a recognized playoff-stage label
}

function sortGroupsByProgression(groups) {
  return groups.slice().sort(([labelA], [labelB]) => {
    const weekA = /^Week (\d+)$/i.exec(labelA);
    const weekB = /^Week (\d+)$/i.exec(labelB);
    if (weekA && weekB) return parseInt(weekA[1], 10) - parseInt(weekB[1], 10);
    if (weekA && !weekB) return -1; // regular-season weeks always precede playoff rounds
    if (!weekA && weekB) return 1;
    const rankA = playoffRoundRank(labelA);
    const rankB = playoffRoundRank(labelB);
    if (rankA !== null && rankB !== null) return rankA - rankB;
    if (rankA !== null) return -1; // a recognized playoff stage precedes an unrecognized label
    if (rankB !== null) return 1;
    return labelA.localeCompare(labelB);
  });
}

function WeekHeader({ label }) {
  const theme = useTheme();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 10.5, fontWeight: 800, letterSpacing: 1.4, textTransform: "uppercase",
      color: theme.textDim, fontFamily: "'Inter', sans-serif", margin: "20px 0 10px" }}>
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 2, background: theme.grad || theme.accent, transform: "rotate(45deg)" }} />
      {label}
      <span aria-hidden="true" style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${theme.steel}, transparent)` }} />
    </div>
  );
}

// Small, consistent visual language for tournament stage across the
// app — regular season stays quiet, playoffs/finals stand out, since
// those are the matches someone browsing past results is most likely
// looking for specifically.
const STAGE_STYLE = {
  finals: { label: "Finals", weight: 700 },
  playoffs: { label: "Playoffs", weight: 600 },
  "play-in": { label: "Play-in", weight: 500 },
  cup: { label: "Cup", weight: 500 },
  preseason: { label: "Preseason", weight: 500 },
  regular_season: { label: "Regular season", weight: 500 },
};

function StageBadge({ stage }) {
  const theme = useTheme();
  const s = STAGE_STYLE[stage] || STAGE_STYLE.regular_season;
  const isFeatured = stage === "finals" || stage === "playoffs";
  return (
    <span
      style={{
        fontSize: 10.5, fontWeight: 800, padding: "4px 11px", borderRadius: 20, letterSpacing: 0.5, textTransform: "uppercase",
        fontFamily: "'Inter', sans-serif",
        color: isFeatured ? (theme.onAccent || theme.void) : theme.textDim,
        background: isFeatured ? (theme.grad || theme.accent) : theme.steelSoft,
      }}
    >
      {s.label}
    </span>
  );
}

function TournamentHeader({ tournament, stage }) {
  const theme = useTheme();
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "30px 0 12px", flexWrap: "wrap" }}>
      <span style={{ width: 30, height: 30, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0,
        background: theme.graphiteLight, border: `1px solid ${theme.steel}` }}>
        <Icon name="trophy" size={15} stroke={2} color={theme.accent} />
      </span>
      <span style={{ fontSize: 20, fontWeight: 800, color: theme.text, fontFamily: "'Sora', sans-serif", letterSpacing: -0.4 }}>
        {tournament}
      </span>
      <StageBadge stage={stage} />
    </div>
  );
}

// Horizontal scrolling day picker. Chosen over a range slider because
// the days are discrete labelled things rather than a continuum — you
// pick "Saturday", you don't scrub toward it — and a scroll row shows
// each day's label and match count directly instead of hiding them
// behind a handle position. Scrolls sideways rather than wrapping so
// the row stays one scannable line on any width.
function DayPicker({ dates, activeDate, onChange, counts }) {
  const theme = useTheme();
  if (dates.length <= 1) return null; // a picker over one day is just clutter

  const label = (iso) => {
    const d = new Date(iso + "T00:00:00");
    if (isNaN(d)) return { top: iso, bottom: "" };
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    const md = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
    if (diff === 0) return { top: "Today", bottom: md };
    if (diff === 1) return { top: "Tomorrow", bottom: md };
    return { top: d.toLocaleDateString(undefined, { weekday: "short" }), bottom: md };
  };

  const total = Object.values(counts).reduce((s, n) => s + n, 0);

  /* Two lines, not three. The old chip stacked day name, date and count
     separately, which made "All / days / 3" read as three unrelated
     fragments and gave every chip the height of a card. */
  const Chip = ({ selected, top, bottom, count, onClick }) => (
    <button
      onClick={onClick}
      className="kp-btn"
      aria-pressed={selected}
      style={{
        flex: "0 0 auto", minWidth: 74, padding: "8px 13px", cursor: "pointer",
        borderRadius: 12, fontFamily: "'Inter', sans-serif", textAlign: "center",
        border: `1px solid ${selected ? "transparent" : theme.steel}`,
        background: selected ? theme.grad : theme.graphite,
        color: selected ? theme.onAccent : theme.textDim,
        boxShadow: selected ? `0 8px 22px -10px ${theme.accent}` : "inset 0 1px 0 rgba(255,255,255,0.04)",
        scrollSnapAlign: "start",
      }}
    >
      <div style={{ fontSize: 13, fontWeight: selected ? 800 : 600, whiteSpace: "nowrap" }}>{top}</div>
      <div style={{ fontSize: 10.5, whiteSpace: "nowrap", marginTop: 2, opacity: 0.8 }}>
        {bottom ? <>{bottom} <span aria-hidden="true">·</span> </> : null}
        <span className="kp-num">{count}</span>
      </div>
    </button>
  );

  return (
    <div
      className="kp-dayscroll"
      style={{
        display: "flex", gap: 8, overflowX: "auto", overflowY: "hidden",
        paddingBottom: 8, marginBottom: 16, scrollSnapType: "x proximity",
      }}
    >
      <Chip selected={!activeDate} top="All" bottom="" count={total} onClick={() => onChange(null)} />
      {dates.map((iso) => {
        const l = label(iso);
        return (
          <Chip
            key={iso}
            selected={activeDate === iso}
            top={l.top}
            bottom={l.bottom}
            count={counts[iso] || 0}
            onClick={() => onChange(activeDate === iso ? null : iso)}
          />
        );
      })}
    </div>
  );
}

/* ---------- Consistency tab ---------- */

// Ranks every tracked player by how reliably they produce, so the
// steadiest names are browsable in one place rather than having to be
// discovered by opening players one at a time.
//
// Ranking on consistency ALONE would be misleading: a player averaging
// 1.2 kills with almost no variance would top the list while being
// useless to act on. So volume is shown alongside, the list can be
// sorted by either, and a minimum-games floor keeps small samples from
// manufacturing fake steadiness.
/* ============================================================
   IMPACT ± — a swing-style stat, built from data already collected.

   HLTV's Swing scores how much a player moved their team's chance of
   winning rounds. HLTV is not a source here (its terms forbid scraping
   and the only access tried was a paid service), so this is the nearest
   honest equivalent from what bo3.gg and vlr.gg publish: a player's
   rating on a map against the average rating of everyone on that map,
   as a percentage. +12% is "rated 12% above this lobby", so a player who
   is consistently positive is one who consistently outplays the room,
   whatever the room was.

   Per map where the scraper kept the map's rating ("rt" on per_game,
   CS2 from 2026-10-03), per series otherwise -- the series rating is a
   sum over the same maps for all ten players, so the comparison is
   like for like either way.

   DISPLAY ONLY. It is not an input to any projection: measured on 2,302
   CS2 player-series, a player's prior average impact did not improve
   next-series kill predictions over their kill rate alone (error 5.605
   vs 5.601 kills/map; the impact rating correlates 0.84 with kill rate).
   It goes into the model only if a later test says it helps.
   ============================================================ */

const IMPACT_MIN_LOBBY = 8;        // a lobby with fewer rated players is a partial box score
const IMPACT_MIN_SAMPLES = 5;      // below this a "consistently" claim is noise
const IMPACT_CONSISTENT = 0.65;    // share of maps on one side of zero to be called consistent

function impactLobby(entries) {
  const rated = entries.filter((e) => Number.isFinite(e.rating) && e.rating > 0);
  if (rated.length < IMPACT_MIN_LOBBY) return [];
  const mean = rated.reduce((s, e) => s + e.rating, 0) / rated.length;
  return mean > 0 ? rated.map((e) => ({ ...e, value: (e.rating / mean - 1) * 100 })) : [];
}

/** {player name: [{when, value, perMap}]}, oldest first. */
function impactByPlayer(pastMatches) {
  const out = {};
  const push = (e, when, perMap) => { (out[e.player] = out[e.player] || []).push({ when, value: e.value, perMap }); };
  for (const m of pastMatches || []) {
    const when = m.start_time || m.date || "";
    const maps = (m.per_game || []).filter((g) => g && typeof g === "object");
    const mapLobbies = maps.map((g) => impactLobby(Object.values(g).flatMap((team) =>
      Object.entries(team || {}).map(([player, s]) => ({ player, rating: Number(s && s.rt) })))));
    if (mapLobbies.some((l) => l.length)) {
      mapLobbies.forEach((l) => l.forEach((e) => push(e, when, true)));
      continue;
    }
    impactLobby(Object.values(m.actual || {}).flatMap((team) =>
      Object.entries(team || {}).map(([player, s]) => ({ player, rating: Number(s && s.rating) }))))
      .forEach((e) => push(e, when, false));
  }
  for (const list of Object.values(out)) list.sort((a, b) => String(a.when).localeCompare(String(b.when)));
  return out;
}

/** Mean, share positive, spread and a label over the most recent `window`. */
function impactSummary(samples, window) {
  const recent = (samples || []).slice(-window);
  const n = recent.length;
  if (!n) return null;
  const mean = recent.reduce((s, x) => s + x.value, 0) / n;
  const positive = recent.filter((x) => x.value > 0).length / n;
  const sd = Math.sqrt(recent.reduce((s, x) => s + (x.value - mean) ** 2, 0) / n);
  const label = n < IMPACT_MIN_SAMPLES ? "few"
    : positive >= IMPACT_CONSISTENT ? "positive"
    : positive <= 1 - IMPACT_CONSISTENT ? "negative" : "mixed";
  return { recent, n, mean, positive, sd, label };
}

const IMPACT_LABELS = {
  positive: { text: "Consistently +", glyph: "▲" },
  negative: { text: "Consistently −", glyph: "▼" },
  mixed: { text: "Mixed", glyph: "◆" },
  few: { text: "Too few", glyph: "·" },
};

/* A diverging strip: one bar per map (or series), up when the player out-
   rated the lobby, down when under. The bar's sign says it as well as its
   colour, so the strip reads without colour. */
function ImpactStrip({ samples, width = 132, height = 26 }) {
  const theme = useTheme();
  const n = samples.length;
  if (!n) return null;
  const cap = 40;                                     // ±40% fills the half-height
  const step = width / Math.max(n, 1);
  const bw = Math.max(2, Math.min(8, step - 2));
  const mid = height / 2;
  return (
    <svg width={width} height={height} role="img"
      aria-label={`${samples.filter((s) => s.value > 0).length} of ${n} above the lobby`}>
      <line x1="0" x2={width} y1={mid} y2={mid} stroke={theme.steel} strokeWidth="1" />
      {samples.map((s, i) => {
        const h = Math.max(1.5, Math.min(1, Math.abs(s.value) / cap) * (mid - 1));
        const up = s.value > 0;
        return (
          <rect key={i} x={i * step + (step - bw) / 2} y={up ? mid - h : mid} width={bw} height={h} rx="1"
            fill={up ? theme.good : theme.bad} opacity={s.perMap ? 1 : 0.75}>
            <title>{`${String(s.when).slice(0, 10)}: ${up ? "+" : ""}${s.value.toFixed(0)}% vs lobby${s.perMap ? " (map)" : " (series)"}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

function ImpactPanel({ teams, pastMatches, windowSize, isDesktop }) {
  const theme = useTheme();
  const [filter, setFilter] = useState("all");
  const byPlayer = useMemo(() => impactByPlayer(pastMatches), [pastMatches]);
  const rows = [];
  for (const [teamName, teamData] of Object.entries(teams || {})) {
    for (const player of teamData.players || []) {
      const summary = impactSummary(byPlayer[player.name], windowSize);
      if (!summary || summary.n < 3) continue;
      rows.push({ name: player.name, team: teamName, color: teamData.color, ...summary });
    }
  }
  if (!rows.length) return null;
  const counts = { positive: 0, negative: 0 };
  rows.forEach((r) => { if (counts[r.label] !== undefined) counts[r.label] += 1; });
  const shown = rows.filter((r) => filter === "all" || r.label === filter)
    .sort((a, b) => (filter === "negative" ? a.mean - b.mean : b.mean - a.mean)).slice(0, 60);
  const perMap = rows.some((r) => r.recent.some((s) => s.perMap));
  return (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme),
      ...elevation(), padding: isDesktop ? "16px 18px" : "14px 12px", marginTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>Impact ± <span style={{ fontWeight: 500, color: theme.textDim, fontSize: 12.5 }}>swing-style</span></div>
        <div style={{ fontSize: 11.5, color: theme.textFaint }}>last {windowSize} {perMap ? "maps/series" : "series"}</div>
      </div>
      <div style={{ fontSize: 12, color: theme.textDim, lineHeight: 1.55, margin: "6px 0 12px" }}>
        Each player's rating against the average of everyone on the same map, so +10% means they out-rated
        that lobby by a tenth. Consistently + means positive on at least {Math.round(IMPACT_CONSISTENT * 100)}% of them.
      </div>
      <div role="group" aria-label="Filter" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {[["all", `All ${rows.length}`], ["positive", `▲ Consistently + ${counts.positive}`], ["negative", `▼ Consistently − ${counts.negative}`]].map(([key, label]) => (
          <button key={key} type="button" className="kp-btn" aria-pressed={filter === key} onClick={() => setFilter(key)}
            style={{ cursor: "pointer", fontSize: 12, fontWeight: 600, padding: "5px 10px", borderRadius: 16,
              background: filter === key ? theme.accentSoft : "transparent", color: filter === key ? theme.accent : theme.textDim,
              border: `1px solid ${filter === key ? theme.accentBorder : theme.steel}` }}>{label}</button>
        ))}
      </div>
      <div role="table" aria-label="Impact plus-minus by player">
        {shown.map((r) => {
          const lab = IMPACT_LABELS[r.label];
          const tone = r.label === "positive" ? theme.good : r.label === "negative" ? theme.bad : theme.textFaint;
          return (
            <div key={r.team + r.name} role="row" className="kp-row"
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", fontSize: 13 }}>
              <span aria-hidden="true" style={{ width: 3, height: 16, borderRadius: 2, background: r.color, flexShrink: 0 }} />
              <span role="cell" style={{ flex: "1 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                <strong>{r.name}</strong>
                {isDesktop && <span style={{ color: theme.textFaint }}> · {r.team}</span>}
              </span>
              <span role="cell" className="kp-num" style={{ width: 48, textAlign: "right", fontWeight: 700 }}>
                {r.mean > 0 ? "+" : r.mean < 0 ? "−" : ""}{Math.abs(r.mean).toFixed(0)}%
              </span>
              <span role="cell" className="kp-num" style={{ width: 44, textAlign: "right", color: theme.textDim, fontSize: 12 }}
                title={`positive on ${Math.round(r.positive * r.n)} of ${r.n}`}>
                {Math.round(r.positive * r.n)}/{r.n}
              </span>
              {isDesktop && <span role="cell"><ImpactStrip samples={r.recent} /></span>}
              <span role="cell" style={{ width: isDesktop ? 118 : 26, textAlign: "right", fontSize: 11.5, color: tone, whiteSpace: "nowrap" }}
                title={lab.text}>
                <span aria-hidden="true">{lab.glyph}</span>{isDesktop ? ` ${lab.text}` : <span style={{ position: "absolute", left: -9999 }}>{lab.text}</span>}
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 11.5, color: theme.textFaint, lineHeight: 1.5, marginTop: 10 }}>
        Built from bo3.gg/vlr.gg ratings, not HLTV's Swing. Not used in the projections: tested on 2,302 CS2
        series, a player's average impact did not predict their kills any better than their kill rate already does.
      </div>
    </div>
  );
}

function ConsistencyTab({ teams, pastMatches, statType, isDesktop }) {
  const theme = useTheme();
  const cfg = STAT_TYPES[statType];
  const [sortBy, setSortBy] = useState("consistency");
  // The analysis WINDOW — how many recent matches to score consistency
  // over — not merely a minimum. The previous control capped at 10,
  // which was a leftover from before tournament discovery quadrupled the
  // match pool; players now routinely have far more history than that,
  // and capping the window threw most of it away.
  const [windowSize, setWindowSize] = useState(15);

  // How much history actually exists, so the control can be bounded by
  // the real data rather than an arbitrary constant that goes stale the
  // moment the pool grows again.
  let deepest = 0;
  for (const [teamName, teamData] of Object.entries(teams)) {
    for (const player of teamData.players || []) {
      deepest = Math.max(deepest, recentForm(pastMatches, teamName, player.name, cfg.key, 200).length);
    }
  }
  const maxWindow = Math.max(10, Math.min(60, deepest));
  const effectiveWindow = Math.min(windowSize, maxWindow);

  const rows = [];
  for (const [teamName, teamData] of Object.entries(teams)) {
    for (const player of teamData.players || []) {
      const form = recentForm(pastMatches, teamName, player.name, cfg.key, effectiveWindow);
      if (form.length < 3) continue; // variance needs at least 3 points to mean anything
      const values = form.map((f) => f.value);
      const steadiness = consistencyScore(values);
      if (!steadiness) continue;
      rows.push({
        name: player.name, team: teamName, role: player.role,
        color: teamData.color, form, values,
        score: steadiness.score, mean: steadiness.mean, cv: steadiness.cv, n: steadiness.n,
      });
    }
  }

  rows.sort((a, b) => (sortBy === "consistency" ? b.score - a.score : b.mean - a.mean));
  const top = rows.slice(0, 60);

  return (
    <div>
      <div style={{ fontSize: 11, color: theme.textFaint, marginBottom: 12, lineHeight: 1.5 }}>
        How steady each player's {cfg.label.toLowerCase()} output has been across their recent matches.
        Consistency is scored from the coefficient of variation (spread relative to their own average),
        so it's comparable across high- and low-volume players. A high score means their output is
        predictable — not that it's large, which is why the average is shown next to it.
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
        <div role="group" aria-label="Sort" style={{ display: "inline-flex", gap: 2, padding: 4, borderRadius: 14,
          background: `${theme.graphite}d9`, border: `1px solid ${theme.steel}` }}>
        {[["consistency", "Most consistent", "pulse"], ["volume", "Highest average", "chart"]].map(([id, label, icon]) => (
          <button
            key={id}
            className="kp-btn"
            aria-pressed={sortBy === id}
            onClick={() => setSortBy(id)}
            style={{
              display: "inline-flex", alignItems: "center", gap: 7,
              fontSize: 12.5, fontWeight: 700, padding: "7px 13px", borderRadius: 10,
              fontFamily: "'Inter', sans-serif", cursor: "pointer", border: "none",
              color: sortBy === id ? theme.onAccent : theme.textDim,
              background: sortBy === id ? theme.grad : "transparent",
            }}
          >
            <Icon name={icon} size={14} stroke={2} color={sortBy === id ? theme.onAccent : theme.textFaint} />
            {label}
          </button>
        ))}
        </div>
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10, fontSize: 11.5, color: theme.textDim,
          padding: "8px 14px", borderRadius: 999, background: theme.graphite, border: `1px solid ${theme.steel}` }}>
          <span>last <strong className="kp-num" style={{ color: theme.text }}>{effectiveWindow}</strong> matches</span>
          <input
            type="range" min={3} max={maxWindow} step={1} value={effectiveWindow}
            onChange={(e) => setWindowSize(parseInt(e.target.value, 10))}
            style={{ width: 110, "--pct": `${((effectiveWindow - 3) / Math.max(1, maxWindow - 3)) * 100}%` }}
          />
          <span style={{ fontFamily: "'JetBrains Mono', monospace" }}>max {maxWindow}</span>
        </span>
      </div>

      {top.length === 0 ? (
        <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), padding: 16, textAlign: "center", fontSize: 12, color: theme.textDim }}>
          No players have 3+ recent matches on record yet — there isn't enough match history loaded to score consistency.
        </div>
      ) : (
        <div style={isDesktop ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12, alignItems: "start" } : {}}>
          {top.map((row, i) => (
            <ConsistencyCard key={row.team + row.name} row={row} rank={i + 1} cfg={cfg} />
          ))}
        </div>
      )}
      {/* Renders nothing where no rating is recorded (League). */}
      <ImpactPanel teams={teams} pastMatches={pastMatches} windowSize={effectiveWindow} isDesktop={isDesktop} />
    </div>
  );
}

const PODIUM = { 1: ["#FFD66B", "#F5A623"], 2: ["#E3E7F2", "#9AA3B8"], 3: ["#F0A673", "#B5652E"] };

/* Score as a ring: the arc is the score out of 100, coloured by band. */
function ScoreRing({ score, color, size = 56 }) {
  const theme = useTheme();
  const r = size / 2 - 4;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={theme.steelSoft} strokeWidth="5" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={`${(Math.max(0, Math.min(100, score)) / 100) * c} ${c}`}
          style={{ filter: `drop-shadow(0 0 4px ${color}88)` }} />
      </svg>
      <div className="kp-num" style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center",
        fontSize: size * 0.32, fontWeight: 800, color: theme.text }}>
        {score.toFixed(0)}
      </div>
    </div>
  );
}

function ConsistencyCard({ row, rank, cfg }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const barColor = row.score >= 70 ? theme.good : row.score >= 45 ? theme.accent : theme.bad;
  const medal = PODIUM[rank];
  // Oldest to newest, scaled to the player's own best, for the sparkline.
  const spark = [...row.values].reverse().slice(-12);
  const sparkMax = Math.max(...spark, 1);
  return (
    <div
      className="kp-clickable"
      role="button" tabIndex={0} aria-expanded={open}
      onClick={() => setOpen(!open)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); } }}
      style={{
        background: medal ? `radial-gradient(120% 100% at 0% 0%, ${medal[0]}1c, transparent 55%), ${theme.graphite}` : theme.graphite,
        border: `1px solid ${medal ? medal[0] + "55" : theme.steel}`, ...cardShape(theme),
        ...elevation(), marginBottom: 12, padding: "14px 16px", cursor: "pointer", position: "relative",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ position: "relative", flexShrink: 0 }}>
          <span style={{
            width: 42, height: 42, borderRadius: 13,
            display: "flex", alignItems: "center", justifyContent: "center",
            background: `linear-gradient(140deg, ${row.color}55, ${row.color}12)`, border: `1px solid ${row.color}77`,
            color: theme.text, fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: 13,
          }}>
            {initialsFor(row.name)}
          </span>
          <span className="kp-num" style={{
            position: "absolute", top: -7, left: -7, minWidth: 20, height: 20, padding: "0 4px", borderRadius: 999,
            display: "grid", placeItems: "center", fontSize: 10, fontWeight: 800,
            background: medal ? `linear-gradient(135deg, ${medal[0]}, ${medal[1]})` : theme.graphiteLight,
            color: medal ? "#1a1205" : theme.textDim, border: medal ? "none" : `1px solid ${theme.steel}`,
            boxShadow: medal ? `0 4px 12px -4px ${medal[1]}` : "none",
          }}>
            {rank}
          </span>
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 15.5, fontWeight: 700, color: theme.text, fontFamily: "'Sora', sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {row.name}
          </div>
          <div style={{ fontSize: 11, color: theme.textFaint, display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
            <span aria-hidden="true" style={{ width: 3, height: 10, borderRadius: 2, background: row.color }} />
            <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{row.team}{row.role ? ` · ${row.role}` : ""}</span>
          </div>
        </div>
        <ScoreRing score={row.score} color={barColor} />
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", gap: 12, marginTop: 12 }}>
        {/* Recent output as a sparkline of bars: steadiness you can see. */}
        <div aria-hidden="true" style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 2, height: 26 }}>
          {spark.map((v, i) => (
            <span key={i} style={{ flex: 1, height: `${Math.max(8, (v / sparkMax) * 100)}%`, borderRadius: 2,
              background: `linear-gradient(180deg, ${barColor}, ${barColor}33)`, opacity: 0.45 + 0.55 * ((i + 1) / spark.length) }} />
          ))}
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div className="kp-num" style={{ fontSize: 13, fontWeight: 700, color: theme.text }}>
            {row.mean.toFixed(1)} <span style={{ color: theme.textFaint, fontWeight: 400, fontSize: 11 }}>{cfg.key}/m</span>
          </div>
          <div style={{ fontSize: 9.5, letterSpacing: 1, textTransform: "uppercase", color: theme.textFaint, fontWeight: 700 }}>avg · {row.n}g</div>
        </div>
      </div>

      {open && (
        <div className="kp-rise" style={{ marginTop: 14, padding: 14, borderRadius: 14, background: theme.void, border: `1px solid ${theme.steelSoft}` }}>
          <RecentFormChart rows={row.form.slice(0, 8)} line={row.mean} statLabel={cfg.label.toLowerCase()} />
          <div style={{ marginTop: 8, fontSize: 11, color: theme.textFaint, fontFamily: "'JetBrains Mono', monospace" }}>
            spread ±{(row.cv * row.mean).toFixed(1)} around a {row.mean.toFixed(1)} average
            {" "}(CV {row.cv.toFixed(2)}) — line shown is their own average, not a projection.
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   ACCURACY SUMMARY — the product's actual claim, stated up front.

   Every projection in this app is checkable: the Past Results tab
   already re-projects each completed match using only the data that
   existed before it was played, then compares against what happened.
   That backtest was previously buried one sentence at a time inside
   individual result cards ("model missed by avg 3.3 kills/player"),
   so the one thing that tells a visitor whether any of this is worth
   trusting was never actually stated.

   Aggregated here over the most recent matches. Deliberately capped:
   this re-runs the point-in-time projection for every player in every
   match counted, which is the same work the Past Results tab does per
   card, and the headline does not get more honest by being slower.
   ============================================================ */
const ACCURACY_SAMPLE = 25;

/* The backtest headline: how far the projections landed from what players
   actually did, over the most recent completed matches, each projection
   built only from data that predated its own match.

   The caption's second half is load-bearing rather than decorative. "Within
   3 kills, 82%" reads like a claim about betting and is not one: a line is
   usually within 3 too, and it carries a margin. Distance from the result
   and performance against a price are different measurements, and only the
   first is on this screen. props_history.jsonl and scripts/score_props.py
   exist to make the second one sayable, and until they have a season behind
   them this component must not imply it. */
function AccuracySummary({ teams, pastMatches, weights, statType, isDesktop, borrowedHistory = false }) {
  const theme = useTheme();
  const cfg = STAT_TYPES[statType];

  const summary = useMemo(() => {
    const recent = [...pastMatches]
      .sort((a, b) => ((a.date || "") < (b.date || "") ? 1 : (a.date || "") > (b.date || "") ? -1 : 0))
      .slice(0, ACCURACY_SAMPLE);

    const errors = [];
    for (const match of recent) {
      // BOTH teams must be in the current roster, not just the one being
      // iterated. CS2's past_matches reference 125 teams while the roster
      // carries 60 — the rest are opponents from other regions and older
      // events — and the model reaches into the opponent's roster to build
      // its opponent-strength term. Passing a team it does not have throws.
      // The match cards already guard both sides before projecting; this
      // aggregate has to do the same.
      if (!teams[match.teamA] || !teams[match.teamB]) continue;
      for (const team of [match.teamA, match.teamB]) {
        const opp = team === match.teamA ? match.teamB : match.teamA;
        const mapsCounted = mapsCountedFor(match);
        for (const player of teams[team].players || []) {
          const actual = getActualStat(match, team, player.name, cfg.key);
          if (actual === undefined || actual === null) continue;
          const breakdown = projectPointInTime(
            pastMatches, teams, player, team, opp, mapsCounted, weights, match.date, statType, match.patch
          );
          errors.push(Math.abs(actual - breakdown.total));
        }
      }
    }
    if (errors.length === 0) return null;
    const mae = errors.reduce((s, e) => s + e, 0) / errors.length;
    const within3 = errors.filter((e) => e <= 3).length / errors.length;
    return { mae, within3, players: errors.length, matches: recent.length };
  }, [teams, pastMatches, weights, statType, cfg.key]);

  if (!summary) return null;

  const cells = [
    { value: summary.mae.toFixed(1), label: `avg miss / player`, tone: theme.accent },
    { value: `${Math.round(summary.within3 * 100)}%`, label: `within 3 ${cfg.label.toLowerCase()}`, tone: theme.good },
    { value: summary.matches, label: `matches tested`, tone: theme.text },
  ];

  return (
    <div className={bracketClass(theme)} style={{
      background: theme.graphite, border: `1px solid ${theme.steel}`,
      ...cardShape(theme), ...elevation(), ...bracketStyle(theme),
      padding: isDesktop ? "16px 20px" : "14px 16px", marginBottom: 16,
      display: "flex", alignItems: "center", gap: isDesktop ? 28 : 16, flexWrap: "wrap",
    }}>
      <div style={{ display: "flex", gap: isDesktop ? 28 : 18 }}>
        {cells.map((c) => (
          <StatReadout key={c.label} value={c.value} label={c.label} size={isDesktop ? 26 : 22} color={c.tone} align="left" />
        ))}
      </div>
      <div style={{ flex: 1, minWidth: 190, fontSize: 11.5, color: theme.textFaint, lineHeight: 1.55 }}>
        Measured against the last {summary.matches} completed matches
        {borrowedHistory ? " these teams played, including in their home regions" : " in this region"} — {summary.players.toLocaleString()} player projections, each made using only the data
        that existed before that match was played.
        {" "}
        <span style={{ opacity: 0.85 }}>
          This is distance from the <em>result</em>, not performance against a <em>line</em>. A
          projection can sit closer to the truth than the posted line and still lose money, because
          the line is close too and is priced with a margin. Nothing here is a measured record
          against the market.
        </span>
      </div>
    </div>
  );
}

function FutureTab({ teams, pastMatches, upcomingMatches, weights, statType, isDesktop, games, game }) {
  const theme = useTheme();
  const [customMode, setCustomMode] = useState(false);
  const teamNames = Object.keys(teams);
  const [customA, setCustomA] = useState(teamNames[0]);
  const [customB, setCustomB] = useState(teamNames[1]);
  const canCustomMatchup = teamNames.length >= 2;

  // Sort by actual scheduled time (soonest first) before grouping — don't
  // rely on whatever order the source data happened to arrive in.
  const sorted = [...upcomingMatches].sort((a, b) => {
    const ta = a._sortKey || a.date || "";
    const tb = b._sortKey || b.date || "";
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });

  // Day filtering. dayIndex 0 is the "all days" position; 1..n map onto
  // the distinct scheduled dates in order.
  const dates = [...new Set(sorted.map((m) => m.date).filter(Boolean))].sort();
  const dateCounts = sorted.reduce((acc, m) => {
    if (m.date) acc[m.date] = (acc[m.date] || 0) + 1;
    return acc;
  }, {});
  // Keyed on the DATE itself rather than a position index. An index is
  // only meaningful relative to a particular list, and the schedule
  // reshapes on every refresh — a stored index silently points at a
  // different day (or off the end) once the list changes. A date either
  // still exists or it doesn't, and the guard below handles that
  // explicitly instead of quietly showing the wrong day.
  const [selectedDate, setSelectedDate] = useState(null);
  const activeDate = selectedDate && dates.includes(selectedDate) ? selectedDate : null;
  const visible = activeDate ? sorted.filter((m) => m.date === activeDate) : sorted;

  const grouped = sortGroupsByProgression(groupByLabel(visible, (m) => m.block || m.week || null));
  // On wide screens, let cards flow into as many columns as fit rather than
  // a single stacked column — auto-fill means this scales smoothly with
  // whatever width is actually available instead of a hard 2-vs-1 rule.
  // alignItems: "start" keeps each card its own natural height rather than
  // stretching to match a taller expanded neighbor in the same row.
  const gridStyle = isDesktop
    ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))", gap: 14, alignItems: "start" }
    : {};

  return (
    <div>
      <div style={{ fontSize: 11, color: theme.textFaint, marginBottom: 12, lineHeight: 1.5 }}>
        Projected {STAT_TYPES[statType].label.toLowerCase()} ({games} game{games > 1 ? "s" : ""} combined) for each
        upcoming matchup, using current model weights.
        {(upcomingMatches || []).some((m) => seriesGames(games, m) < games)
          && " A shorter series (a Bo1) is projected over the games it can actually have."}
      </div>
      <DayPicker dates={dates} activeDate={activeDate} onChange={setSelectedDate} counts={dateCounts} />
      {activeDate && visible.length === 0 && (
        <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), padding: "16px", textAlign: "center", fontSize: 12, color: theme.textDim, marginBottom: 10 }}>
          No matches on this day.
        </div>
      )}
      {/* An empty schedule is a normal state between splits, not an error.
          It previously pointed the reader at a control further down the
          page ("use the tool below") instead of just offering it. */}
      {upcomingMatches.length === 0 && (
        <div style={{
          background: theme.graphite, border: `1px solid ${theme.steel}`,
          ...cardShape(theme), ...elevation(),
          padding: "34px 20px", textAlign: "center", marginBottom: 10,
        }}>
          <div style={{ opacity: 0.45, display: "flex", justifyContent: "center", marginBottom: 12 }}>
            <Reticle size={26} color={theme.textDim} />
          </div>
          <div style={{ fontSize: 14, fontWeight: 600, color: theme.text, fontFamily: "'Sora', sans-serif" }}>
            No upcoming matches scheduled
          </div>
          <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 6, lineHeight: 1.55, maxWidth: 380, marginLeft: "auto", marginRight: "auto" }}>
            Nothing is on the schedule for this region yet. You can still project any
            two teams against each other from this split's data.
          </div>
          {canCustomMatchup && !customMode && (
            <button
              className="kp-btn"
              onClick={() => setCustomMode(true)}
              style={{
                marginTop: 16, padding: "9px 18px", background: theme.accentSoft,
                border: `1px solid ${theme.accentBorder}`, borderRadius: 10,
                color: theme.accent, fontSize: 12.5, fontWeight: 600, cursor: "pointer",
                fontFamily: "'Inter', sans-serif",
              }}
            >
              Build a custom matchup
            </button>
          )}
        </div>
      )}
      {grouped.map(([label, matches]) => (
        <div key={label}>
          <WeekHeader label={label} />
          <div style={gridStyle}>
            {matches.map((m, i) => <FutureMatchCard key={i} teams={teams} pastMatches={pastMatches} match={m} weights={weights} statType={statType} games={games} game={game} />)}
          </div>
        </div>
      ))}

      {/* A secondary action, sized like one. Full-bleed it read as a banner
          with more weight than the projections above it. Suppressed when the
          schedule is empty, since the empty state above already offers it —
          otherwise the same action appears twice on the same screen. */}
      {upcomingMatches.length > 0 && canCustomMatchup ? (
        <button
          className="kp-btn"
          onClick={() => setCustomMode(!customMode)}
          aria-expanded={customMode}
          style={{
            marginTop: 14, padding: "9px 16px", background: "transparent",
            border: `1px solid ${theme.steel}`, borderRadius: 10,
            color: theme.textDim, fontSize: 12.5, fontWeight: 600, cursor: "pointer",
            fontFamily: "'Inter', sans-serif", display: "inline-flex", alignItems: "center", gap: 7,
          }}
        >
          {customMode ? "Hide custom matchup" : "Build a custom matchup"}
          <Chevron open={customMode} color={theme.textFaint} size={12} />
        </button>
      ) : !canCustomMatchup ? (
        <div style={{ marginTop: 8, padding: "10px 14px", fontSize: 11, color: theme.textFaint, textAlign: "center" }}>
          Custom matchup needs at least 2 teams with data loaded for this region — only {teamNames.length} currently available.
        </div>
      ) : null}

      {customMode && canCustomMatchup && (
        <div style={{ marginTop: 16 }}>
          <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
            {[[customA, setCustomA], [customB, setCustomB]].map(([val, setter], i) => (
              <select key={i} value={val} onChange={(e) => setter(e.target.value)} className="kp-select" style={{ flex: 1, minWidth: 0, borderColor: `${teams[val] ? teams[val].color : theme.steel}88`, fontSize: 14 }}>
                {teamNames.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            ))}
          </div>
          <MatchupPanel teams={teams} pastMatches={pastMatches} teamA={customA} teamB={customB} games={games} weights={weights} statType={statType} />
        </div>
      )}
    </div>
  );
}

/* ---------- Past Results tab ---------- */

// The "games in series" slider intentionally does NOT apply here — every
// past match's "actual" data represents exactly 2 real games (maps 1+2,
// the app's established convention), so projecting for a different game
// count would compare against actual data that doesn't match, silently
// biasing the backtest. Fixed at 2 on purpose, not an oversight.
function PastMatchCard({ teams, pastMatches, match, weights, statType }) {
  const theme = useTheme();
  const homeRegion = useHomeRegion();
  const [open, setOpen] = useState(false);
  const cfg = STAT_TYPES[statType];
  const teamKeys = [match.teamA, match.teamB];

  if (!teams[match.teamA] || !teams[match.teamB]) {
    return (
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), marginBottom: 10, padding: "12px 14px", fontSize: 12, color: theme.textFaint }}>
        {match.teamA} vs {match.teamB} — roster data not loaded for one of these teams yet.
      </div>
    );
  }

  const rows = teamKeys.flatMap((team) => {
    const opp = team === match.teamA ? match.teamB : match.teamA;
    return teams[team].players
      .map((p) => ({ p, actual: getActualStat(match, team, p.name, cfg.key) }))
      .filter(({ actual }) => actual !== undefined && actual !== null) // undefined = didn't play; null = legacy data without this stat
      .map(({ p, actual }) => {
        // maps_counted, not 2 — "actual" sums the series' real prop
        // window (maps 1-2 for a Bo3, 1-3 for a Bo5), so a fixed 2 here
        // would under-predict every Bo5 and make the PROJ/ACT/DIFF
        // columns disagree with the model's own backtest.
        const mapsCounted = mapsCountedFor(match);
        const breakdown = projectPointInTime(pastMatches, teams, p, team, opp, mapsCounted, weights, match.date, statType, match.patch);
        return { team, name: p.name, role: p.role, proj: breakdown.total, priorGames: breakdown.priorGames, actual, diff: actual - breakdown.total, player: p, breakdown, mapsCounted };
      });
  });

  if (rows.length === 0) {
    // Legacy fallback data only ever tracked kills — nothing to show for
    // deaths/assists on those matches.
    return (
      <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), marginBottom: 10, padding: "12px 14px", fontSize: 12, color: theme.textFaint }}>
        {match.teamA} vs {match.teamB} — {cfg.label.toLowerCase()} data not available for this match.
      </div>
    );
  }

  const totalProj = rows.reduce((s, r) => s + r.proj, 0);
  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  const avgAbsDiff = rows.reduce((s, r) => s + Math.abs(r.diff), 0) / rows.length;
  // How many rows had zero prior current-split games to draw on (very early
  // in a split) — worth flagging since those projections lean entirely on
  // prior-split history rather than this season's form.
  const coldStartCount = rows.filter((r) => r.priorGames === 0).length;

  return (
    <div className={bracketClass(theme)} style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), ...bracketStyle(theme), marginBottom: 10, overflow: "hidden" }}>
      <div
        className="kp-clickable"
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${match.teamA} versus ${match.teamB}, ${match.date}. ${match.winner} won ${match.score}. Projected ${totalProj.toFixed(0)}, actual ${totalActual}. Activate for player-level detail.`}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(!open); }
        }}
        style={{ cursor: "pointer", padding: "15px 18px", display: "flex", alignItems: "center", gap: 14 }}
      >
        {/* Result facts on the left, model performance on the right. These
            used to run together in one sentence that wrapped mid-number
            ("missed by avg 3.4 / kills/player"), so neither the result nor
            the model's error could be read at a glance. */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9, flexWrap: "wrap" }}>
            <TeamTag name={match.teamA} color={teams[match.teamA].color} dim={match.winner !== match.teamA}
                     region={homeRegion(match.teamA)} />
            <span style={{ color: theme.textFaint, fontSize: 10.5, fontWeight: 500 }}>vs</span>
            <TeamTag name={match.teamB} color={teams[match.teamB].color} dim={match.winner !== match.teamB}
                     region={homeRegion(match.teamB)} />
          </div>
          <div style={{ marginTop: 7, fontSize: 11.5, color: theme.textFaint, display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <span><span style={{ color: theme.textDim, fontWeight: 600 }}>{match.winner}</span> won {match.score}</span>
            {match.series_format && (
              <>
                <span aria-hidden="true" style={{ opacity: 0.5 }}>•</span>
                <span className="kp-num">{match.series_format}, maps 1-{mapsCountedFor(match)}</span>
              </>
            )}
            <span aria-hidden="true" style={{ opacity: 0.5 }}>•</span>
            <span className="kp-num">{match.date}</span>
            {coldStartCount > 0 && (
              <span className="kp-chip" style={{ background: `${theme.bad}1A`, color: theme.bad, border: `1px solid ${theme.bad}33` }}>
                {coldStartCount} no prior form
              </span>
            )}
          </div>
        </div>
        <StatReadout value={`${totalProj.toFixed(0)}/${totalActual}`} label="proj / actual" size={19} />
        <div style={{ textAlign: "right", flexShrink: 0, minWidth: 62 }}>
          <DeltaBadge value={avgAbsDiff} />
          <div style={{ fontSize: 9.5, letterSpacing: 0.9, textTransform: "uppercase", color: theme.textFaint, marginTop: 6, fontWeight: 600 }}>avg miss</div>
        </div>
        <Chevron open={open} color={theme.textFaint} />
      </div>
      {open && (
        <div className="kp-rise" style={{ borderTop: `1px solid ${theme.steel}`, background: `${theme.void}80` }}>
          {rows.map((row) => (
            <MatchPlayerRow
              key={row.team + row.name}
              theme={theme}
              teamColor={teams[row.team].color}
              name={row.name}
              role={row.role}
              extraChip={row.priorGames === 0 && (
                <span className="kp-chip" style={{ background: `${theme.bad}20`, color: theme.bad }}>No prior form</span>
              )}
              stats={[
                { label: "PROJ", value: row.proj.toFixed(1), color: theme.textDim },
                { label: "ACT", value: row.actual, color: theme.text },
                { label: "DIFF", value: `${row.diff > 0 ? "+" : ""}${row.diff.toFixed(1)}`, color: row.diff > 0 ? theme.good : row.diff < 0 ? theme.bad : theme.textFaint },
              ]}
              r={row.breakdown}
              p={row.player}
              cfg={cfg}
              games={row.mapsCounted}
              pastMatches={pastMatches}
              team={row.team}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PastResultsTab({ teams, pastMatches, weights, statType, isDesktop }) {
  const theme = useTheme();
  const [stageFilter, setStageFilter] = useState("all");

  // Sort by actual date (newest first) rather than trusting array order —
  // the live scraper and the offline fallback snapshot store matches in
  // opposite orders, so relying on array position was fragile.
  const sorted = [...pastMatches].sort((a, b) => {
    const da = a.date || "";
    const db = b.date || "";
    return da < db ? 1 : da > db ? -1 : 0;
  });

  const availableStages = [...new Set(sorted.map((m) => m.stage).filter(Boolean))];
  const filtered = stageFilter === "all" ? sorted : sorted.filter((m) => m.stage === stageFilter);

  // Grouped by tournament first (older data without a "tournament" field
  // falls back to a single "Other Matches" bucket rather than vanishing),
  // then by week/round within each tournament using the existing
  // playoff-aware ordering. Since `sorted` is already newest-first,
  // grouping preserves that as most-recent-tournament-first too — each
  // tournament's group naturally starts at its own latest match.
  // Paged. Every card re-projects its players as of that match, and CS2
  // carries ~900 matches: rendering them all was ~9,000 projections and 6.8s
  // before the tab appeared. Newest first, PAST_PAGE at a time.
  const PAST_PAGE = 40;
  const [shown, setShown] = useState(PAST_PAGE);
  useEffect(() => setShown(PAST_PAGE), [stageFilter, statType, pastMatches]);
  const visible = filtered.slice(0, shown);
  const byTournament = groupByLabel(visible, (m) => m.tournament || null);
  const gridStyle = isDesktop
    ? { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))", gap: 14, alignItems: "start" }
    : {};

  return (
    <div>
      <div style={{ fontSize: 11, color: theme.textFaint, marginBottom: 12, lineHeight: 1.5 }}>
        Point-in-time projections: each match uses only the {STAT_TYPES[statType].label.toLowerCase()} data
        that existed before it was played (plus the current slider weights), so this
        is a real backtest of the model, not hindsight. Rows marked "no prior form" had
        zero current-split games to draw on yet and lean on prior-split history alone.
      </div>
      {availableStages.length > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
          {["all", ...availableStages].map((s) => {
            const active = stageFilter === s;
            const styleInfo = s === "all" ? { label: "All" } : STAGE_STYLE[s] || { label: s[0].toUpperCase() + s.slice(1) };
            return (
              <button
                key={s}
                onClick={() => setStageFilter(s)}
                style={{
                  fontSize: 12, fontWeight: 600, padding: "6px 13px", borderRadius: 20,
                  fontFamily: "'Inter', sans-serif", cursor: "pointer", border: "none",
                  color: active ? theme.accent : theme.textDim,
                  background: active ? theme.accentSoft : theme.steelSoft,
                }}
              >
                {styleInfo.label}
              </button>
            );
          })}
        </div>
      )}
      {byTournament.map(([tournament, tMatches]) => {
        const stage = tMatches[0]?.stage || "regular_season";
        const weekGroups = sortGroupsByProgression(groupByLabel(tMatches, (m) => m.week || null));
        return (
          <div key={tournament}>
            {tournament !== "Other" && <TournamentHeader tournament={tournament} stage={stage} />}
            {weekGroups.map(([label, matches]) => (
              <div key={label}>
                <WeekHeader label={label} />
                <div style={gridStyle}>
                  {matches.map((m, i) => <PastMatchCard key={i} teams={teams} pastMatches={pastMatches} match={m} weights={weights} statType={statType} />)}
                </div>
              </div>
            ))}
          </div>
        );
      })}
      {filtered.length > shown && (
        <div style={{ display: "flex", justifyContent: "center", margin: "6px 0 18px" }}>
          <button type="button" className="kp-btn" onClick={() => setShown(shown + PAST_PAGE)}
            style={{ cursor: "pointer", background: "transparent", color: theme.textDim, border: `1px solid ${theme.steel}`,
              borderRadius: 8, padding: "9px 16px", fontSize: 13, fontWeight: 600, fontFamily: "'Inter', sans-serif" }}>
            Show {Math.min(PAST_PAGE, filtered.length - shown)} older matches ({filtered.length - shown} more)
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------- Data status banner ---------- */

/* "updated 9/18/2026, 1:47:37 PM" makes the reader do arithmetic to answer
   the only question they actually have, which is whether this is current.
   The scrapers run twice a day, so elapsed time is the useful form — the
   exact timestamp stays available on hover. Seconds were never meaningful
   here and are dropped. */
function relativeTime(iso) {
  if (!iso) return null;
  const then = new Date(iso);
  if (isNaN(then)) return null;
  const mins = Math.round((Date.now() - then.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days}d ago`;
}

/* How old the DATA is, and which region is the oldest.

   Not when the scraper ran. Those are different questions and the badge
   was answering the wrong one: the LoL scraper falls back to committed
   data for any region it cannot reach, then stamps generated_at with the
   current time, so a region carrying five-day-old matches sat under
   "Live data · updated 9h ago". A total outage is already handled --
   that scraper refuses to rewrite the file at all -- but a partial one
   was silently mislabelled, and a partial one is the common case.

   Each region now records its own refreshed_at. The badge reports the
   OLDEST of them, because a page is only as current as the stalest
   thing on it, and names that region so the reader knows which numbers
   to distrust rather than distrusting all of them.

   Files written before the field existed have no refreshed_at anywhere,
   and fall back to generated_at -- the old behaviour, for old data. */
function oldestRegion(regions, fallback) {
  let worstKey = null, worstAt = null;
  for (const [key, region] of Object.entries(regions || {})) {
    const at = region && region.refreshed_at;
    if (!at) continue;
    const t = new Date(at).getTime();
    if (isNaN(t)) continue;
    if (worstAt === null || t < worstAt) { worstAt = t; worstKey = key; }
  }
  if (worstAt === null) return { at: fallback || null, region: null, perRegion: false };
  return { at: new Date(worstAt).toISOString(), region: worstKey, perRegion: true };
}

/* The newest finished match on file, which is a different question again from
   when a scrape last ran: bo3.gg closed its API on 2026-12-05 and for three
   weeks the scraper kept re-saving December 4th's matches under a fresh
   timestamp. Both ages are shown once this one is worth knowing. In an off
   season it simply says when the season ended, which is also true. */
function newestResult(regions) {
  let newest = "";
  for (const region of Object.values(regions || {})) {
    for (const m of (region && region.past_matches) || []) {
      const day = String((m && m.date) || "").slice(0, 10);
      if (day > newest) newest = day;
    }
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(newest) ? newest : null;
}
const QUIET_DAYS = 4;

// A region more than this far behind the freshest one is not just old,
// it is out of step with the rest of the page -- which is the thing
// worth naming, and it is what a half-scraped run looks like.
const REGION_LAG_HOURS = 12;

function DataStatus({ status, lastUpdated, errorDetail, onRetry, regions }) {
  const theme = useTheme();
  const color = status === "live" ? theme.good : status === "loading" ? theme.textDim : theme.accent;
  const oldest = oldestRegion(regions, lastUpdated);
  const effective = oldest.at || lastUpdated;
  const relative = relativeTime(effective);
  // Data older than a day usually means the scrape has been failing, which
  // is worth a visible change of tone rather than a quietly stale number.
  const stale = effective && (Date.now() - new Date(effective).getTime()) > 36 * 3600 * 1000;
  // Named only when it is actually behind the rest. On a healthy run
  // every region shares one timestamp and saying "oldest: LCS" would be
  // noise dressed as information.
  const freshest = Object.values(regions || {})
    .map((r) => r && r.refreshed_at ? new Date(r.refreshed_at).getTime() : NaN)
    .filter((t) => !isNaN(t));
  const lagging = oldest.perRegion && freshest.length > 1
    && Math.max(...freshest) - new Date(oldest.at).getTime() > REGION_LAG_HOURS * 3600 * 1000
    ? oldest.region : null;
  const lastResult = useMemo(() => newestResult(regions), [regions]);
  const quietDays = lastResult ? Math.floor((Date.now() - Date.parse(`${lastResult}T00:00:00Z`)) / 86400000) : 0;
  // Set by scripts/merge.py when the schedule has finished matches that the
  // results source has not given us.
  const behind = Object.entries(regions || {}).filter(([, r]) => r && r.results_missing_since).map(([k]) => k);
  const label =
    status === "live" ? `Live data · updated ${relative || "recently"}` :
    status === "loading" ? "Loading live data…" :
    status === "no-url" ? "Using bundled snapshot (no live source configured)" :
    "Live fetch failed — using bundled snapshot";
  return (
    <div style={{ marginBottom: 14, padding: "8px 8px 8px 12px", background: theme.graphite, border: `1px solid ${theme.steel}`, borderRadius: 999,
      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div
          style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 11, color: stale ? theme.accent : theme.textDim, minWidth: 0 }}
          title={lastUpdated ? new Date(lastUpdated).toLocaleString() : undefined}
        >
          <span className={status === "live" && !stale ? "kp-live-dot" : undefined}
            style={{ width: 7, height: 7, borderRadius: "50%", background: stale ? theme.accent : color, flexShrink: 0, color: `${theme.good}88` }} />
          {label}
          {lagging && (
            <span style={{ color: theme.accent }}>
              · {lagging} is {relativeTime(oldest.at)}
            </span>
          )}
          {status === "live" && behind.length > 0 && (
            <span style={{ color: theme.accent }}>· results missing for {behind.join(", ")}</span>
          )}
          {status === "live" && quietDays >= QUIET_DAYS && (
            <span>
              · newest result {new Date(`${lastResult}T12:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric" })} ({quietDays} days ago)
            </span>
          )}
        </div>
        {status !== "loading" && (
          <button className="kp-btn" onClick={onRetry} style={{ background: theme.graphiteLight, border: `1px solid ${theme.steel}`, borderRadius: 999,
            color: theme.textDim, fontSize: 10.5, fontWeight: 700, cursor: "pointer", padding: "3px 10px", flexShrink: 0 }}>
            refresh
          </button>
        )}
      </div>
      {status === "error" && errorDetail && (
        <div style={{ marginTop: 6, fontSize: 10, color: theme.bad, fontFamily: "'JetBrains Mono', monospace", wordBreak: "break-word" }}>
          {errorDetail}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   ROOT
   ============================================================ */

function formatUpcoming(rawList) {
  // Normalizes either the live API's ISO timestamps or fallback {date,time}.
  // Keeps the original value as _sortKey so grouping/sorting isn't affected
  // by the display-formatted string.
  return rawList.map((m) => {
    if (m.date && m.date.includes("T")) {
      const d = new Date(m.date);
      return {
        ...m,
        _sortKey: m.date,
        date: d.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        time: d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }),
      };
    }
    return { ...m, _sortKey: m.date };
  });
}

/* ---------- Game switcher — a deliberate menu action instead of a plain
   button row, so choosing a game feels like a real mode switch rather than
   just another selector competing for space with region/view/stat. ---------- */

const GAME_SHORT = { lol: "LoL", valorant: "Valorant", cs2: "CS2", dota2: "Dota 2" };

/* Tiles rather than a dropdown: there are only four games, and a menu hid
   them behind a click. Each tile wears its own game's gradient, so the
   switcher previews where it leads. Two by two: three across left Dota alone
   on a second row, and four across does not fit the sidebar. */
function GameSwitcher({ game, selectGame, statusByGame, theme }) {
  return (
    <div role="group" aria-label="Game" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginBottom: 14 }}>
      {GAME_LIST.map((id) => {
        const g = GAME_ACCENTS[id];
        const on = id === game;
        const status = statusByGame[id];
        return (
          <button
            key={id}
            type="button"
            className="kp-btn"
            onClick={() => selectGame(id)}
            aria-pressed={on}
            title={GAMES[id].label}
            style={{
              position: "relative", display: "flex", flexDirection: "column", alignItems: "center", gap: 7,
              padding: "13px 6px 11px", borderRadius: 16, cursor: "pointer",
              border: `1px solid ${on ? g.accent + "88" : theme.steel}`,
              background: on
                ? `radial-gradient(120% 90% at 50% 0%, ${g.accent}33, transparent 70%), ${theme.graphite}`
                : theme.graphite,
              boxShadow: on ? `0 10px 28px -12px ${g.accent}aa, inset 0 1px 0 rgba(255,255,255,0.08)` : "inset 0 1px 0 rgba(255,255,255,0.04)",
            }}
          >
            <span style={{
              width: 34, height: 34, borderRadius: 11, display: "grid", placeItems: "center",
              background: on ? `linear-gradient(135deg, ${g.accent}, ${g.accent2})` : theme.graphiteLight,
              border: `1px solid ${on ? "transparent" : theme.steel}`,
            }}>
              <Icon name={id} size={18} stroke={2} color={on ? theme.onAccent : g.accent} />
            </span>
            <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 12.5,
              color: on ? theme.text : theme.textDim }}>{GAME_SHORT[id]}</span>
            <span aria-hidden="true" style={{ position: "absolute", top: 8, right: 8, width: 6, height: 6, borderRadius: "50%",
              background: status === "live" ? theme.good : status === "loading" ? theme.textFaint : theme.bad,
              boxShadow: status === "live" ? `0 0 6px ${theme.good}` : "none" }} />
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Top navigation: Region / View / Stat, redesigned with real
   visual presence — big pill buttons for region, underlined tabs for view,
   a segmented control for stat — instead of three cramped, near-identical
   button rows squeezed into a narrow column. Placed at the top of the main
   content area on desktop (full width to work with) and in the mobile
   stack on small screens (still bigger/clearer than the old treatment). ---------- */

/* ============================================================
   EVENT VIEWS — the Swiss stage, groups and the knockout bracket of an
   international event (Demacia Cup, Worlds, MSI ...).

   The structure arrives in a region's `event` (scripts/international.py):
   stages -> sections -> matches, in the order the LoL Esports API lists
   them, each match with its two sides, series score, best-of and start.
   What the API does NOT give is how the pieces connect -- previousMatchIds
   is empty on every event checked -- so everything here is inferred from
   the matches themselves, and inferred conservatively:

     - a Swiss round is a team's match count so far, and its pool is the
       record both sides brought into it. Matches whose sides are not drawn
       yet cannot be placed in a pool and are listed by date instead,
       rather than guessed into one;
     - a knockout is drawn as a tree only when each round has half the
       matches of the one before (4-2-1). That is the single-elimination
       shape, and the API lists such a bracket in bracket order (QF1-QF4,
       then SF1 = winners of QF1/QF2, ...; checked against Worlds 2025).
       Anything else -- a double-elimination MSI bracket -- is drawn as
       rounds side by side without connectors, because a connector drawn
       on a guess is a claim about who plays whom.
   ============================================================ */

const EVENT_STAGE_ROUND = /^round\s*(\d+)$/i;

/** A side's identity for records: the tracked team when merge resolved one. */
function eventSideKey(side) {
  if (!side || !side.name || side.name === "TBD") return null;
  return side.team || side.name;
}

function eventMatchDone(m) {
  return m && m.state === "completed";
}

/** The winner's key of a completed match, or null. */
function eventWinner(m) {
  if (!eventMatchDone(m)) return null;
  const [a, b] = m.teams || [];
  if (a && a.outcome === "win") return eventSideKey(a);
  if (b && b.outcome === "win") return eventSideKey(b);
  if (a && b && Number.isFinite(a.wins) && Number.isFinite(b.wins) && a.wins !== b.wins) {
    return eventSideKey(a.wins > b.wins ? a : b);
  }
  return null;
}

/** What kind of view a stage wants. */
function eventStageKind(stage) {
  const name = String(stage.name || "");
  const blocks = (stage.matches || []).map((m) => String(m.block || ""));
  if (/swiss/i.test(name)) return "swiss";
  if (/knockout|playoff|bracket|final/i.test(name)
      || blocks.some((b) => /quarter|semi|final/i.test(b))) return "bracket";
  if ((stage.sections || []).length > 1 || /group/i.test(name)) return "groups";
  return "list";
}

/** The event's stages, flattened for drawing.

    The Demacia Cup lists "Round 4" and "Round 5" as stages of their own
    after "Swiss"; they are that Swiss stage's later rounds, so they are
    folded into it, each match carrying its round number. */
function eventStages(event) {
  const out = [];
  for (const stage of (event && event.stages) || []) {
    const sections = stage.sections || [];
    const matches = sections.flatMap((sec) => (sec.matches || []).map((m) => ({ ...m, section: sec.name })));
    const round = EVENT_STAGE_ROUND.exec(String(stage.name || "").trim());
    const prev = out[out.length - 1];
    if (round && prev && prev.kind === "swiss") {
      for (const m of matches) prev.matches.push({ ...m, round: Number(round[1]) });
      continue;
    }
    const flat = { name: stage.name, slug: stage.slug, sections, matches, linear: !!stage.linear };
    flat.kind = stage.bracket ? "bracket" : eventStageKind(flat);
    out.push(flat);
  }
  return out;
}

/** Done / live / upcoming, for a stage's chip. */
function eventStageStatus(stage) {
  const ms = stage.matches || [];
  if (ms.length && ms.every(eventMatchDone)) return "done";
  if (ms.some((m) => eventMatchDone(m) || m.state === "inProgress")) return "live";
  return "upcoming";
}

function eventStartOf(m) {
  const t = Date.parse(m && m.start);
  return Number.isFinite(t) ? t : null;
}

/** Every side named in any stage after index `i` -- who got through. */
function eventTeamsAfter(stages, i) {
  const out = new Set();
  for (const st of stages.slice(i + 1)) {
    for (const m of st.matches || []) for (const s of m.teams || []) {
      const k = eventSideKey(s);
      if (k) out.add(k);
    }
  }
  return out;
}

/** Records, rounds and pools for a Swiss stage.

    Returns { standings: [{key, side, w, l, status}], rounds: [{round,
    pools: [{pool, matches}]}], undrawn: [{day, matches}] }. A side's
    status is "advanced" when it appears in a later stage, "out" when the
    stage is over without it doing so, else "alive" -- the API does not say
    what record qualifies, so neither does this. */
function swissModel(stage, laterTeams) {
  const order = (stage.matches || []).map((m, i) => ({ m, i }))
    .sort((a, b) => {
      const ta = eventStartOf(a.m), tb = eventStartOf(b.m);
      if (ta === null || tb === null) return (ta === null) - (tb === null) || a.i - b.i;
      return ta - tb || a.i - b.i;
    });
  const rec = new Map();
  const sides = new Map();
  const get = (k) => {
    if (!rec.has(k)) rec.set(k, { w: 0, l: 0 });
    return rec.get(k);
  };
  const rounds = new Map();
  const undrawn = [];
  for (const { m } of order) {
    const [a, b] = m.teams || [];
    const ka = eventSideKey(a), kb = eventSideKey(b);
    if (ka) sides.set(ka, a);
    if (kb) sides.set(kb, b);
    if (!ka || !kb) {
      undrawn.push(m);
      continue;
    }
    const ra = get(ka), rb = get(kb);
    const round = m.round || Math.max(ra.w + ra.l, rb.w + rb.l) + 1;
    const pool = `${ra.w}–${ra.l}`;
    if (!rounds.has(round)) rounds.set(round, new Map());
    const pools = rounds.get(round);
    if (!pools.has(pool)) pools.set(pool, []);
    pools.get(pool).push(m);
    const win = eventWinner(m);
    if (win) {
      const lose = win === ka ? kb : ka;
      get(win).w += 1;
      get(lose).l += 1;
    }
  }
  const finished = (stage.matches || []).length > 0
    && (stage.matches || []).every((m) => eventMatchDone(m));
  const standings = [...sides.keys()].map((key) => {
    const r = get(key);
    const status = laterTeams && laterTeams.has(key) ? "advanced" : finished ? "out" : "alive";
    return { key, side: sides.get(key), w: r.w, l: r.l, status };
  }).sort((x, y) => (y.w - y.l) - (x.w - x.l) || y.w - x.w || String(x.key).localeCompare(String(y.key)));
  const byDay = new Map();
  for (const m of undrawn) {
    const t = eventStartOf(m);
    const day = t === null ? "Date to be set"
      : new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(m);
  }
  return {
    standings,
    rounds: [...rounds.entries()].sort((a, b) => a[0] - b[0]).map(([round, pools]) => ({
      round,
      // Best record first, the way a Swiss diagram reads top to bottom.
      pools: [...pools.entries()].sort((x, y) => {
        const [xw, xl] = x[0].split("–").map(Number), [yw, yl] = y[0].split("–").map(Number);
        return (yw - yl) - (xw - xl) || yw - xw;
      }).map(([pool, matches]) => ({ pool, matches })),
    })),
    undrawn: [...byDay.entries()].map(([day, matches]) => ({ day, matches })),
  };
}

/** A knockout's rounds, and whether they form a single-elimination tree.

    Rounds come from the schedule's round names (Quarterfinals, Semifinals,
    Finals) in the order they first appear; failing those, from halving
    (7 matches -> 4, 2, 1). `tree` is true only for the halving shape. */
function bracketRounds(matches) {
  const ms = matches || [];
  const named = ms.every((m) => m.block);
  let rounds = [];
  if (named) {
    const index = new Map();
    for (const m of ms) {
      if (!index.has(m.block)) { index.set(m.block, rounds.length); rounds.push({ name: m.block, matches: [] }); }
      rounds[index.get(m.block)].matches.push(m);
    }
  } else {
    let size = 1;
    while (size * 2 - 1 < ms.length) size *= 2;
    if (size * 2 - 1 === ms.length) {
      let at = 0;
      for (let n = size; n >= 1; n /= 2) {
        rounds.push({ name: n === 1 ? "Final" : n === 2 ? "Semifinals" : n === 4 ? "Quarterfinals" : `Round of ${n * 2}`,
          matches: ms.slice(at, at + n) });
        at += n;
      }
    } else {
      rounds = [{ name: "Matches", matches: ms }];
    }
  }
  const tree = rounds.length > 1 && rounds.every((r, i) => i === 0 || r.matches.length * 2 === rounds[i - 1].matches.length);
  return { rounds, tree };
}

/** Round-robin table for a group: series W-L, then game difference. */
function groupTable(matches) {
  const rows = new Map();
  const row = (side) => {
    const k = eventSideKey(side);
    if (!k) return null;
    if (!rows.has(k)) rows.set(k, { key: k, side, w: 0, l: 0, gw: 0, gl: 0 });
    return rows.get(k);
  };
  for (const m of matches || []) {
    const [a, b] = m.teams || [];
    const ra = row(a), rb = row(b);
    if (!ra || !rb || !eventMatchDone(m)) continue;
    const win = eventWinner(m);
    if (win === ra.key) { ra.w += 1; rb.l += 1; } else if (win === rb.key) { rb.w += 1; ra.l += 1; }
    ra.gw += Number(a.wins) || 0; ra.gl += Number(b.wins) || 0;
    rb.gw += Number(b.wins) || 0; rb.gl += Number(a.wins) || 0;
  }
  return [...rows.values()].sort((x, y) => y.w - x.w || x.l - y.l
    || (y.gw - y.gl) - (x.gw - x.gl) || String(x.key).localeCompare(String(y.key)));
}

/** A league's own playoffs in the event shape, from the matches on file.

    Only international events arrive with a structure attached. For a domestic
    split or a VCT stage the round names on the matches are enough to lay the
    rounds out, but not to say which match feeds which, so these are drawn as
    columns with no connecting lines (`linear`). Null when the region has no
    playoff match on file. */
function playoffEvent(region) {
  const SKIP = /regional|road to/i;
  const read = (m) => {
    const context = m.context || {};
    const label = String(context.stage || m.week || m.block || "");
    const vct = /^(play-?ins?|playoffs):\s*(.+)$/i.exec(label);
    const name = vct ? vct[2] : label.replace(/^(playoffs?|playin)\b[\s.:-]*/i, "").replace(/^Round(\d)/, "Round $1");
    const playoff = !!vct || m.stage === "playoffs" || /^play-?(in|offs?)\b/i.test(label)
      || (playoffRoundRank(label) || 0) >= 10;
    if (!playoff || SKIP.test(m.tournament || "")) return null;
    const when = String(m.start_time || m._sortKey || m.date || "");
    const day = when.slice(0, 10);
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) return null;
    const part = vct ? vct[1] : /^play-?in/i.test(label) ? "Play-In" : "Playoffs";
    const lower = /^lower/i.test(name);
    const split = /^(upper|lower|grand final)/i.test(name);
    const wins = String(m.score || "").split("-").map((x) => parseInt(x, 10));
    const scored = wins.length === 2 && wins.every(Number.isFinite);
    const side = (team) => ({ name: team || "TBD", team,
      ...(m.winner ? { outcome: m.winner === team ? "win" : "loss" } : {}),
      ...(m.winner && scored ? { wins: m.winner === team ? Math.max(...wins) : Math.min(...wins) } : {}) });
    // gol.gg numbers its rounds; a lower-bracket "Round 3" can be played after
    // "Round 4", and reads as a mistake in that order.
    const numbered = /^Round (\d+)$/.exec(name);
    return { day, tournament: m.tournament || "", rank: numbered ? Number(numbered[1]) : playoffRoundRank(name),
      stage: split ? `${part}: ${lower ? "lower" : "upper"} bracket` : part,
      match: { id: m.match_id || m.base_game_id || `${day}|${m.teamA}|${m.teamB}|${name}`,
        state: m.winner ? "completed" : "unstarted", start: when.length > 10 ? when : `${day}T12:00:00`,
        dateOnly: when.length <= 10,
        // The stage's own title already says which bracket.
        block: name.replace(/^(upper|lower)\s+/i, "") || part, best_of: m.best_of || null,
        teams: [side(m.teamA), side(m.teamB)] } };
  };
  const past = ((region && region.past_matches) || []).map(read).filter(Boolean);
  const next = ((region && region.upcoming_matches) || []).map(read).filter(Boolean);
  const byDay = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  past.sort(byDay); next.sort(byDay);
  const newest = past[past.length - 1];
  // Fixtures long after the last playoff match are the next split's.
  const over = newest && next.length && (Date.parse(next[0].day) - Date.parse(newest.day)) / 86400000 > 21;
  const rows = (newest && !over ? past.filter((r) => r.tournament === newest.tournament) : []).concat(next);
  if (!rows.length) return null;
  const stages = new Map();
  for (const r of rows) {
    if (!stages.has(r.stage)) stages.set(r.stage, []);
    stages.get(r.stage).push(r);
  }
  return {
    name: (rows[0].tournament || "Playoffs").replace(/^(\w+) (20\d\d) /, "$1 "),
    start: rows[0].day, end: rows.reduce((d, r) => (r.day > d ? r.day : d), rows[0].day),
    // Upper before lower, whichever happened to play first.
    stages: [...stages.entries()].sort((a, b) => byDay(a[1][0], b[1][0]) || /lower/.test(a[0]) - /lower/.test(b[0]))
      .map(([name, list]) => ({ name, linear: true, bracket: true,
        sections: [{ name, matches: list.slice().sort((a, b) =>
          (a.rank !== null && b.rank !== null ? a.rank - b.rank : 0) || byDay(a, b)).map((r) => r.match) }] })),
  };
}

/* ---------------------------------------------------------- components */

function eventWhen(m, compact) {
  const t = eventStartOf(m);
  if (t === null) return "Time TBA";
  const d = new Date(t);
  if (m.dateOnly) return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const day = d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  if (compact) return `${day} ${d.toLocaleTimeString(undefined, { hour: "numeric" })}`;
  return `${day} · ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`;
}

/** One side of a match box. */
function EventSide({ side, teams, won, lost, showScore, compact }) {
  const theme = useTheme();
  const key = eventSideKey(side);
  const team = key && teams ? teams[key] : null;
  const color = team ? team.color : theme.steel;
  const label = !key ? "TBD" : compact ? (side.code || key) : key;
  return (
    <div title={key ? `${side.name}${team && team.from_home_region ? ` · ${team.from_home_region}` : ""}` : "Not decided yet"}
      style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 9px", minWidth: 0,
        opacity: lost ? 0.5 : 1,
        background: won ? `linear-gradient(90deg, ${theme.accent}1f, transparent 80%)` : "transparent" }}>
      <span aria-hidden="true" style={{ width: 4, height: 16, borderRadius: 2, background: key ? color : theme.steel, flexShrink: 0,
        boxShadow: key ? `0 0 8px ${color}66` : "none" }} />
      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
        fontSize: 12.5, fontWeight: won ? 800 : 600, color: key ? theme.text : theme.textFaint,
        fontStyle: key ? "normal" : "italic", fontFamily: "'Inter', sans-serif" }}>
        {label}
      </span>
      {showScore && (
        <span className="kp-num" style={{ fontSize: 12, fontWeight: 800, minWidth: 20, textAlign: "center",
          padding: "1px 5px", borderRadius: 6,
          background: won ? (theme.grad || theme.accent) : theme.steelSoft, color: won ? (theme.onAccent || theme.void) : theme.textDim }}>
          {Number.isFinite(side.wins) ? side.wins : "–"}
        </span>
      )}
    </div>
  );
}

function EventMatchBox({ m, teams, compact, width }) {
  const theme = useTheme();
  const [a, b] = m.teams || [];
  const win = eventWinner(m);
  const done = eventMatchDone(m);
  const live = m.state === "inProgress";
  return (
    <div className="kp-matchbox" style={{ width, background: theme.graphiteLight, border: `1px solid ${live ? theme.accentBorder : theme.steel}`,
      backgroundImage: "linear-gradient(160deg, rgba(255,255,255,0.05), rgba(255,255,255,0) 50%)",
      borderRadius: 12, overflow: "hidden", flexShrink: 0,
      boxShadow: live ? `0 0 0 1px ${theme.accent}33, 0 10px 26px -12px ${theme.accent}` : "0 8px 20px -14px rgba(0,0,0,0.9)" }}>
      <EventSide side={a || {}} teams={teams} compact={compact} showScore={done || live}
        won={win && win === eventSideKey(a)} lost={win && win !== eventSideKey(a)} />
      <div style={{ height: 1, background: theme.steelSoft }} />
      <EventSide side={b || {}} teams={teams} compact={compact} showScore={done || live}
        won={win && win === eventSideKey(b)} lost={win && win !== eventSideKey(b)} />
      <div style={{ borderTop: `1px solid ${theme.steelSoft}`, padding: "4px 9px", fontSize: 10.5, fontWeight: 600,
        color: live ? theme.accent : theme.textFaint, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6,
        background: "rgba(0,0,0,0.18)" }}>
        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "inline-flex", alignItems: "center", gap: 5 }}>
          {live && <span className="kp-live-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: theme.accent, color: `${theme.accent}88` }} />}
          {live ? "Live" : done ? "Final" : eventWhen(m, compact)}
        </span>
        {m.best_of ? <span className="kp-num">Bo{m.best_of}</span> : null}
      </div>
    </div>
  );
}

const EVENT_STATUS = {
  advanced: { label: "Through", glyph: "▲" },
  out: { label: "Out", glyph: "✕" },
  alive: { label: "Alive", glyph: "•" },
};

function SwissView({ stage, laterTeams, teams, isDesktop }) {
  const theme = useTheme();
  const model = swissModel(stage, laterTeams);
  // Five Swiss rounds at full width ran past the card on a desktop and
  // clipped the last column; narrower boxes keep them all on screen.
  const columns = model.rounds.length + (model.undrawn.length ? 1 : 0);
  const boxW = isDesktop ? (columns >= 5 ? 168 : 190) : 150;
  return (
    <div>
      {model.standings.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.4, color: theme.textFaint, fontWeight: 800, marginBottom: 8 }}>RECORDS</div>
          <div role="table" aria-label={`${stage.name} records`}
            style={{ display: "grid", gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 6 }}>
            {model.standings.map((row) => {
              const team = teams && teams[row.key];
              const st = EVENT_STATUS[row.status];
              const tone = row.status === "advanced" ? theme.good : row.status === "out" ? theme.bad : theme.textFaint;
              return (
                <div key={row.key} role="row"
                  style={{ display: "flex", alignItems: "center", gap: 9, padding: "8px 12px", fontSize: 13, borderRadius: 12,
                    background: `linear-gradient(90deg, ${tone}12, transparent 70%), ${theme.void}`,
                    border: `1px solid ${row.status === "alive" ? theme.steelSoft : tone + "33"}` }}>
                  <span aria-hidden="true" style={{ width: 4, height: 16, borderRadius: 2, background: team ? team.color : theme.steel }} />
                  <span role="cell" style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 600 }}>
                    {row.key}
                  </span>
                  {team && team.from_home_region && (
                    <span role="cell" style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, color: theme.textFaint,
                      border: `1px solid ${theme.steel}`, borderRadius: 4, padding: "0 4px" }}>{team.from_home_region}</span>
                  )}
                  <span role="cell" className="kp-num" style={{ width: 38, textAlign: "right", fontWeight: 800, fontSize: 14 }}>{row.w}–{row.l}</span>
                  <span role="cell" style={{ width: 76, textAlign: "center", fontSize: 10.5, fontWeight: 800, letterSpacing: 0.4, color: tone,
                    padding: "2px 0", borderRadius: 999, background: `${tone}1a` }}>
                    <span aria-hidden="true">{st.glyph} </span>{st.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      <div className="kp-dayscroll" style={{ display: "flex", gap: 14, overflowX: "auto", paddingBottom: 8, alignItems: "flex-start" }}>
        {model.rounds.map((r) => (
          <div key={r.round} style={{ flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <span style={{ fontSize: 10.5, letterSpacing: 1.4, color: theme.text, fontWeight: 800 }}>ROUND {r.round}</span>
              <span aria-hidden="true" style={{ flex: 1, height: 1, background: `linear-gradient(90deg, ${theme.accent}66, transparent)` }} />
            </div>
            {r.pools.map((p) => (
              <div key={p.pool} style={{ marginBottom: 12 }}>
                <div className="kp-num" style={{ display: "inline-block", fontSize: 10.5, fontWeight: 700, color: theme.textDim, marginBottom: 7,
                  padding: "1px 8px", borderRadius: 999, background: theme.void, border: `1px solid ${theme.steelSoft}` }}>{p.pool} pool</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {p.matches.map((m) => <EventMatchBox key={m.id} m={m} teams={teams} compact={!isDesktop} width={boxW} />)}
                </div>
              </div>
            ))}
          </div>
        ))}
        {model.undrawn.length > 0 && (
          <div style={model.rounds.length ? { flexShrink: 0 } : { flex: "1 1 100%", minWidth: 0 }}>
            <div style={{ fontSize: 11, letterSpacing: 1.2, color: theme.textFaint, fontWeight: 700, marginBottom: 8 }}>
              {model.rounds.length ? "LATER ROUNDS" : "SCHEDULE"}
            </div>
            <div style={{ fontSize: 11, color: theme.textFaint, marginBottom: 8, maxWidth: boxW }}>
              Drawn once the round before is played.
            </div>
            {model.undrawn.map((d) => (
              <div key={d.day} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 11, color: theme.textDim, marginBottom: 6 }}>{d.day} · {d.matches.length} match{d.matches.length === 1 ? "" : "es"}</div>
                {/* Before anything is drawn this is the whole stage, and one
                    column of 33 boxes is most of a phone's scroll. */}
                <div style={{ display: "flex", flexDirection: model.rounds.length ? "column" : "row",
                  flexWrap: "wrap", gap: 8 }}>
                  {d.matches.map((m) => <EventMatchBox key={m.id} m={m} teams={teams} compact={!isDesktop} width={boxW} />)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* "Quarterfinals" is wider than a phone's bracket column, and a header
   that widens its column pushes the final off the screen. */
function shortRoundName(name) {
  const n = String(name || "");
  if (/quarter/i.test(n)) return "Quarters";
  if (/semi/i.test(n)) return "Semis";
  if (/final/i.test(n)) return "Final";
  return n;
}

function BracketView({ stage, teams, isDesktop }) {
  const theme = useTheme();
  const { rounds, tree: halves } = bracketRounds(stage.matches);
  const tree = halves && !stage.linear;
  // Sized so a phone shows quarterfinals to final without scrolling.
  // A league's own bracket carries full team names and no short codes, so it
  // gets the width to show them and scrolls instead.
  const boxW = isDesktop ? 190 : stage.linear ? 148 : 100;
  const gap = isDesktop ? 44 : 12;
  const slot = 104;                                   // px per first-round match
  const height = Math.max(1, rounds[0] ? rounds[0].matches.length : 1) * slot;
  return (
    <div className="kp-dayscroll" style={{ overflowX: "auto", paddingBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "stretch", minWidth: "min-content" }}>
        {rounds.map((r, ri) => (
          <React.Fragment key={r.name + ri}>
            {ri > 0 && (
              tree ? (
                /* Connectors: each match here is fed by two in the round
                   before. With space-around columns of equal height, match
                   i of n sits at height (2i+1)/(2n), so the lines are exact. */
                <svg aria-hidden="true" width={gap} height={height + 22} style={{ flexShrink: 0 }}>
                  {r.matches.map((_, i) => {
                    const n = r.matches.length, p = rounds[ri - 1].matches.length;
                    const y = (k, m) => 22 + height * (2 * k + 1) / (2 * m);
                    const y1 = y(2 * i, p), y2 = y(2 * i + 1, p), yc = y(i, n), mid = gap / 2;
                    return (
                      <path key={i} d={`M0 ${y1} H${mid} V${y2} H0 M${mid} ${yc} H${gap}`}
                        fill="none" stroke={`${theme.accent}77`} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
                    );
                  })}
                </svg>
              ) : <div style={{ width: gap / 2, flexShrink: 0 }} />
            )}
            <div style={{ display: "flex", flexDirection: "column", flexShrink: 0 }}>
              <div style={{ height: 22, width: boxW, fontSize: 10.5, letterSpacing: 1.4, fontWeight: 800,
                color: ri === rounds.length - 1 ? theme.accent : theme.textFaint,
                whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={r.name}>
                {(isDesktop ? String(r.name) : shortRoundName(r.name)).toUpperCase()}
              </div>
              <div style={{ height: tree ? height : "auto", display: "flex", flexDirection: "column",
                justifyContent: tree ? "space-around" : "flex-start", gap: tree ? 0 : 8 }}>
                {r.matches.map((m) => <EventMatchBox key={m.id} m={m} teams={teams} compact={!isDesktop} width={boxW} />)}
              </div>
            </div>
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function GroupsView({ stage, teams, isDesktop }) {
  const theme = useTheme();
  const sections = (stage.sections || []).length ? stage.sections : [{ name: stage.name, matches: stage.matches }];
  return (
    <div style={{ display: "grid", gridTemplateColumns: isDesktop ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 16 }}>
      {sections.map((sec) => {
        const table = groupTable(sec.matches);
        return (
          <div key={sec.name}>
            <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 6 }}>{sec.name}</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
              <thead>
                <tr style={{ color: theme.textFaint, fontSize: 10.5, letterSpacing: 0.8 }}>
                  <th style={{ textAlign: "left", fontWeight: 600, padding: "4px 0" }}>TEAM</th>
                  <th style={{ textAlign: "right", fontWeight: 600 }}>SERIES</th>
                  <th style={{ textAlign: "right", fontWeight: 600 }}>GAMES</th>
                </tr>
              </thead>
              <tbody>
                {table.map((row) => (
                  <tr key={row.key} style={{ borderTop: `1px solid ${theme.steelSoft}` }}>
                    <td style={{ padding: "6px 0" }}>
                      <TeamTag name={row.key} size={12.5} color={teams && teams[row.key] ? teams[row.key].color : theme.steel} />
                    </td>
                    <td className="kp-num" style={{ textAlign: "right" }}>{row.w}–{row.l}</td>
                    <td className="kp-num" style={{ textAlign: "right", color: theme.textDim }}>{row.gw}–{row.gl}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {table.length === 0 && <div style={{ fontSize: 12, color: theme.textFaint }}>Teams not drawn yet.</div>}
          </div>
        );
      })}
    </div>
  );
}

function EventListView({ stage, teams, isDesktop }) {
  const groups = groupByLabel(stage.matches || [], (m) => m.block || null);
  const theme = useTheme();
  return (
    <div>
      {groups.map(([label, ms]) => (
        <div key={label} style={{ marginBottom: 10 }}>
          {groups.length > 1 && <div style={{ fontSize: 11, color: theme.textDim, marginBottom: 6 }}>{label}</div>}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {ms.map((m) => <EventMatchBox key={m.id} m={m} teams={teams} compact={!isDesktop} width={isDesktop ? 190 : 150} />)}
          </div>
        </div>
      ))}
    </div>
  );
}

function EventTab({ event, teams, isDesktop }) {
  const theme = useTheme();
  const stages = eventStages(event);
  if (!stages.length) {
    return <div style={{ color: theme.textDim, fontSize: 13 }}>No event structure published yet.</div>;
  }
  const fmtDay = (d) => {
    const t = Date.parse(d);
    return Number.isFinite(t) ? new Date(t + 12 * 3600e3).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  };
  const statusText = { done: "Done", live: "Live", upcoming: "Upcoming" };
  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", marginBottom: 16 }}>
        <span style={{ width: isDesktop ? 52 : 44, height: isDesktop ? 52 : 44, borderRadius: 16, display: "grid", placeItems: "center", flexShrink: 0,
          background: theme.grad || theme.accent, boxShadow: `0 12px 28px -12px ${theme.accent}` }}>
          <Icon name="trophy" size={isDesktop ? 26 : 22} stroke={2} color={theme.onAccent || theme.void} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: "'Sora', sans-serif", fontSize: isDesktop ? 30 : 22, fontWeight: 800, letterSpacing: -0.8, lineHeight: 1.1 }}>{event.name}</div>
          {event.start && <div style={{ fontSize: 12.5, color: theme.textDim, marginTop: 3 }}>{fmtDay(event.start)} – {fmtDay(event.end)}</div>}
        </div>
      </div>
      {/* The stages as a stepper: done, live, then upcoming. */}
      <div className="kp-dayscroll" style={{ display: "flex", alignItems: "center", gap: 0, overflowX: "auto", marginBottom: 18, paddingBottom: 4 }}>
        {stages.map((st, i) => {
          const status = eventStageStatus(st);
          const first = (st.matches || []).map(eventStartOf).filter((t) => t !== null).sort((a, b) => a - b)[0];
          const tone = status === "live" ? theme.accent : status === "done" ? theme.good : theme.textFaint;
          return (
            <React.Fragment key={i}>
              {i > 0 && <span aria-hidden="true" style={{ width: 22, height: 2, flexShrink: 0, borderRadius: 1,
                background: status === "upcoming" ? theme.steel : `${theme.good}88` }} />}
              <a href={`#event-stage-${i}`}
                onClick={(e) => {
                  const el = typeof document !== "undefined" && document.getElementById(`event-stage-${i}`);
                  if (el && el.scrollIntoView) { e.preventDefault(); el.scrollIntoView({ behavior: "smooth", block: "start" }); }
                }}
                style={{ textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8, flexShrink: 0,
                  fontSize: 12, fontWeight: 700, padding: "6px 12px 6px 6px", borderRadius: 999,
                  background: status === "live" ? theme.accentSoft : theme.graphite,
                  color: status === "upcoming" ? theme.textDim : theme.text,
                  border: `1px solid ${status === "live" ? theme.accentBorder : theme.steel}` }}>
                <span className="kp-num" style={{ width: 20, height: 20, borderRadius: "50%", display: "grid", placeItems: "center",
                  fontSize: 10.5, fontWeight: 800,
                  background: status === "upcoming" ? theme.steelSoft : status === "live" ? (theme.grad || tone) : `${tone}26`,
                  color: status === "live" ? (theme.onAccent || theme.void) : tone }}>
                  {status === "done" ? "✓" : i + 1}
                </span>
                {st.name} · {status === "upcoming" && first ? new Date(first).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : statusText[status]}
              </a>
            </React.Fragment>
          );
        })}
      </div>
      {stages.map((st, i) => (
        <div key={i} id={`event-stage-${i}`} style={{ background: theme.graphite, border: `1px solid ${theme.steel}`,
          ...cardShape(theme), ...elevation(), padding: isDesktop ? "16px 18px" : "14px 12px", marginBottom: 14 }}>
          {(() => {
            const played = (st.matches || []).filter(eventMatchDone).length;
            const total = (st.matches || []).length;
            return (
              <div style={{ display: "flex", alignItems: "center", marginBottom: 16, gap: 12, flexWrap: "wrap" }}>
                <span style={{ width: 32, height: 32, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0,
                  background: theme.graphiteLight, border: `1px solid ${theme.steel}` }}>
                  <Icon name={st.kind === "bracket" ? "bracket" : st.kind === "swiss" ? "layers" : st.kind === "groups" ? "chart" : "calendar"}
                    size={16} color={theme.accent} stroke={2} />
                </span>
                <div style={{ fontWeight: 800, fontSize: 18, fontFamily: "'Sora', sans-serif", letterSpacing: -0.3, flex: 1 }}>{st.name}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <div aria-hidden="true" style={{ width: 90, height: 6, borderRadius: 999, background: theme.steelSoft, overflow: "hidden" }}>
                    <div style={{ width: `${total ? (played / total) * 100 : 0}%`, height: "100%", borderRadius: 999,
                      background: theme.grad || theme.accent }} />
                  </div>
                  <div className="kp-num" style={{ fontSize: 11.5, color: theme.textDim }}>
                    {played}/{total} played
                  </div>
                </div>
              </div>
            );
          })()}
          {st.kind === "swiss" ? <SwissView stage={st} laterTeams={eventTeamsAfter(stages, i)} teams={teams} isDesktop={isDesktop} />
            : st.kind === "bracket" ? <BracketView stage={st} teams={teams} isDesktop={isDesktop} />
            : st.kind === "groups" ? <GroupsView stage={st} teams={teams} isDesktop={isDesktop} />
            : <EventListView stage={st} teams={teams} isDesktop={isDesktop} />}
        </div>
      ))}
      <div style={{ fontSize: 11.5, color: theme.textFaint, lineHeight: 1.5 }}>
        From the LoL Esports schedule. Bracket lines are drawn only for a single-elimination shape, where the
        schedule's order fixes who meets whom; Swiss pools are the records both sides brought into the match.
      </div>
    </div>
  );
}

function TopNav({ theme, gameCfg, game, region, setRegion, tab, setTab, statType, setStatType, isDesktop, regions, hasEvent }) {
  // The live board, so the stat selector can follow what the provider
  // is actually posting instead of offering four tabs equally when two
  // of them lead nowhere.
  const propsData = useProps();
  // Parlays sits next to Edges because it is the same board read a different
  // way: Edges ranks single lines, Parlays stacks them. It is cross-game, so
  // the region and stat selectors above do not apply to it.
  // Bracket only where there is one: an international event's region.
  const TABS = [["future", "Future"], ...(hasEvent ? [["event", "Bracket"]] : []), ["edges", "Edges"], ["simulator", "Simulator"], ["projections", "Projections"], ["parlays", "Parlays"], ["record", "Record"], ["past", "Past Results"], ["consistency", "Consistency"], ["standings", "Standings"]];
  return (
    <div style={{ marginBottom: isDesktop ? 22 : 14 }}>
      {/* Region picker. Seven regions wrapped onto two rows on a phone,
          which cost ~90px of the first screen before any content. One
          scrolling row instead — the same pattern the day picker uses. */}
      <div
        className={isDesktop ? "" : "kp-dayscroll"}
        role="group"
        aria-label="Region"
        style={{
          display: "flex", gap: 8, marginBottom: isDesktop ? 16 : 12,
          flexWrap: isDesktop ? "wrap" : "nowrap",
          overflowX: isDesktop ? "visible" : "auto",
          paddingBottom: isDesktop ? 0 : 6,
          scrollSnapType: isDesktop ? "none" : "x proximity",
        }}
      >
        {(regions || gameCfg.regionList).map((key) => {
          const on = region === key;
          return (
            <button
              key={key}
              className="kp-btn kp-pill"
              onClick={() => setRegion(key)}
              aria-pressed={on}
              style={{
                padding: isDesktop ? "10px 20px" : "8px 15px", borderRadius: 999,
                border: "1px solid " + (on ? "transparent" : theme.steel),
                background: on ? theme.grad : `${theme.graphite}cc`,
                color: on ? theme.onAccent : theme.textDim,
                fontSize: isDesktop ? 14 : 13, fontWeight: on ? 800 : 600, cursor: "pointer",
                fontFamily: "'Sora', sans-serif", flexShrink: 0, scrollSnapAlign: "start",
                letterSpacing: on ? 0.2 : 0,
                boxShadow: on ? `0 8px 24px -8px ${theme.accent}aa, inset 0 1px 0 rgba(255,255,255,0.35)` : "inset 0 1px 0 rgba(255,255,255,0.04)",
              }}
            >
              {gameCfg.regionLabels[key]}
            </button>
          );
        })}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        {/* Real tab semantics: these look and behave like tabs, so screen
            readers should be told that rather than hearing four buttons. */}
        <div
          role="tablist"
          aria-label="View"
          className={"kp-track" + (isDesktop ? "" : " kp-dayscroll")}
          style={{
            display: "flex", gap: 2, padding: 4, borderRadius: 14,
            background: `${theme.graphite}d9`, border: `1px solid ${theme.steel}`,
            overflowX: "auto", maxWidth: "100%",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04), 0 10px 30px -18px rgba(0,0,0,0.8)",
          }}
        >
          {TABS.map(([id, label]) => {
            const on = tab === id;
            return (
              <button
                key={id}
                className="kp-btn kp-tab"
                role="tab"
                aria-selected={on}
                onClick={() => setTab(id)}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 7,
                  padding: isDesktop ? "8px 13px" : "7px 11px", borderRadius: 10,
                  background: on ? `linear-gradient(180deg, ${theme.accent}26, ${theme.accent2}14)` : "transparent",
                  border: "1px solid " + (on ? theme.accentBorder : "transparent"),
                  color: on ? theme.text : theme.textDim,
                  fontSize: isDesktop ? 13.5 : 12.5, fontWeight: 600, cursor: "pointer",
                  fontFamily: "'Inter', sans-serif", whiteSpace: "nowrap", flexShrink: 0,
                  boxShadow: on ? `0 0 18px -6px ${theme.accent}99` : "none",
                }}
              >
                <Icon name={TAB_ICONS[id] || "target"} size={15} color={on ? theme.accent : theme.textFaint} />
                {label}
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="Stat" style={{ display: "flex", gap: 2, padding: 3, borderRadius: 999,
          background: `${theme.graphite}d9`, border: `1px solid ${theme.steel}` }}>
          {offeredStats(game, propsData, statType).map(([key, cfg, posted]) => {
            const on = statType === key;
            return (
              <button
                key={key}
                className="kp-btn"
                onClick={() => setStatType(key)}
                aria-pressed={on}
                title={posted === null ? undefined
                  : posted === 0 ? `No lines posted on ${cfg.label.toLowerCase()} right now`
                  : `${posted} line${posted === 1 ? "" : "s"} posted on ${cfg.label.toLowerCase()}`}
                style={{
                  padding: "6px 13px", borderRadius: 999, border: "none",
                  background: on ? theme.grad : "transparent",
                  color: on ? theme.onAccent : theme.textDim,
                  fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "'Inter', sans-serif",
                }}
              >
                {cfg.label}
                {/* The count, so a reader can see where the market is
                    rather than having to press each tab to find out. */}
                {posted ? (
                  <span className="kp-num" style={{ fontSize: 10, marginLeft: 5, opacity: on ? 0.7 : 0.6 }}>
                    {posted}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const TAB_ICONS = {
  future: "calendar", event: "bracket", edges: "bolt", projections: "target", parlays: "layers",
  record: "check", past: "history", consistency: "pulse", standings: "trophy",
};

function SettingsPanel({ theme, accentOverride, setAccentOverride, cornerStyle, setCornerStyle, open, setOpen }) {
  const [customHex, setCustomHex] = useState(accentOverride || "");
  return (
    <div style={{ marginBottom: 16 }}>
      <button
        className="kp-btn"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        style={{
          width: "100%", display: "flex", alignItems: "center", gap: 9, background: open ? theme.graphite : "transparent",
          border: `1px solid ${open ? theme.steel : theme.steelSoft}`, borderRadius: 999,
          color: theme.textDim, fontSize: 12.5, cursor: "pointer", padding: "7px 12px 7px 8px", fontFamily: "'Inter', sans-serif", fontWeight: 600,
        }}
      >
        <span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", background: theme.graphiteLight }}>
          <Icon name="gear" size={13} color={theme.accent} stroke={2} />
        </span>
        <span style={{ flex: 1, textAlign: "left" }}>Customize</span>
        <span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%", background: theme.grad }} />
        <Chevron open={open} color={theme.textFaint} size={11} />
      </button>
      {open && (
        <div className="kp-menu-anim" style={{ marginTop: 10, background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: 16 }}>
          <div style={{ fontSize: 10.5, letterSpacing: 1.3, textTransform: "uppercase", color: theme.textFaint, marginBottom: 10, fontFamily: "'Inter', sans-serif", fontWeight: 700 }}>Accent color</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, marginBottom: 12 }}>
            <button
              onClick={() => { setAccentOverride(null); setCustomHex(""); }}
              title="Automatic (follows selected game)"
              style={{
                width: "100%", aspectRatio: "1", borderRadius: "50%", cursor: "pointer", padding: 0,
                border: "none", boxShadow: !accentOverride ? `0 0 0 2px ${theme.graphite}, 0 0 0 4px ${theme.text}` : "none",
                background: "conic-gradient(#F6C45E, #FF5C74, #4CD9FF, #5EEAB0, #B58CFF, #FF9A5C, #F6C45E)",
              }}
            />
            {ACCENT_SWATCHES.map((s) => (
              <button
                key={s.hex}
                onClick={() => { setAccentOverride(s.hex); setCustomHex(s.hex); }}
                title={s.name}
                style={{
                  width: "100%", aspectRatio: "1", borderRadius: "50%", cursor: "pointer", padding: 0,
                  background: `linear-gradient(135deg, ${s.hex}, ${s.hex}99)`, border: "none",
                  boxShadow: accentOverride === s.hex ? `0 0 0 2px ${theme.graphite}, 0 0 0 4px ${s.hex}` : `inset 0 0 0 1px rgba(255,255,255,0.15)`,
                }}
              />
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}>
            <input
              type="text"
              value={customHex}
              onChange={(e) => setCustomHex(e.target.value)}
              placeholder="#RRGGBB"
              style={{ flex: 1, minWidth: 0, background: theme.void, border: `1px solid ${theme.steel}`, borderRadius: 10, color: theme.text, padding: "8px 11px", fontSize: 12, fontFamily: "'JetBrains Mono', monospace" }}
            />
            <button
              className="kp-btn"
              onClick={() => { if (/^#[0-9a-fA-F]{6}$/.test(customHex)) setAccentOverride(customHex); }}
              style={{ background: theme.grad, border: "none", borderRadius: 10, color: theme.onAccent, padding: "8px 14px", fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "'Inter', sans-serif" }}
            >
              Use
            </button>
          </div>
          <div style={{ fontSize: 10.5, letterSpacing: 1.3, textTransform: "uppercase", color: theme.textFaint, marginBottom: 10, fontFamily: "'Inter', sans-serif", fontWeight: 700 }}>Card corners</div>
          <div style={{ display: "flex", gap: 8 }}>
            {[["angular", "Angular"], ["rounded", "Rounded"]].map(([id, label]) => (
              <button
                key={id}
                onClick={() => setCornerStyle(id)}
                style={{
                  flex: 1, padding: "10px 0", border: "1px solid " + (cornerStyle === id ? "transparent" : theme.steel),
                  background: cornerStyle === id ? theme.grad : theme.void,
                  color: cornerStyle === id ? theme.onAccent : theme.textDim,
                  fontSize: 12, fontWeight: 800, cursor: "pointer", fontFamily: "'Inter', sans-serif",
                  ...(id === "angular" ? { clipPath: `polygon(0 0, calc(100% - 8px) 0, 100% 8px, 100% 100%, 8px 100%, 0 calc(100% - 8px))` } : { borderRadius: 10 }),
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* The one shared stylesheet. Everything else in this app is inline styles,
   which can't do :hover or animation. Defined once so the projections page,
   the menu and the tracker all render it. */
const KP_STYLES = `
          /* Everything else in this app is inline styles, which can't do
             :hover or animation — this is the one shared stylesheet, kept
             small and general-purpose rather than styling every element
             individually. Buttons/clickable cards opt in via className. */
          .kp-btn { transition: filter 0.15s ease, transform 0.1s ease, border-color 0.15s ease, background-color 0.15s ease; }
          ::selection { background: var(--kp-accent-live, #F6C45E)55; color: #fff; }
          .kp-btn { transition: filter 0.15s ease, transform 0.15s ease, box-shadow 0.2s ease; }
          .kp-btn:hover { filter: brightness(1.18); box-shadow: 0 6px 20px -8px var(--kp-accent-live, #F6C45E); }
          .kp-btn:active { transform: scale(0.97); }
          .kp-clickable { transition: border-color 0.2s ease, filter 0.2s ease, transform 0.2s ease; cursor: pointer; }
          .kp-clickable:hover { filter: brightness(1.1); transform: translateY(-1px); border-color: var(--kp-accent-live, rgba(255,255,255,0.2)) !important; }
          /* Range inputs: a filled gradient track up to --pct, a white
             thumb ringed in the accent. --pct is set inline per slider. */
          input[type="range"] { cursor: pointer; -webkit-appearance: none; appearance: none; height: 6px; border-radius: 999px;
            background: linear-gradient(90deg, var(--kp-accent-live, #F6C45E), var(--kp-accent2-live, #FF5FA2)) 0 0 / var(--pct, 50%) 100% no-repeat,
                        rgba(255,255,255,0.08); outline-offset: 4px; }
          input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; border-radius: 50%;
            background: #fff; border: 3px solid var(--kp-accent-live, #F6C45E); box-shadow: 0 2px 10px rgba(0,0,0,0.5);
            transition: transform 0.15s ease; }
          input[type="range"]::-moz-range-thumb { width: 12px; height: 12px; border-radius: 50%; background: #fff;
            border: 3px solid var(--kp-accent-live, #F6C45E); }
          input[type="range"]:hover::-webkit-slider-thumb { transform: scale(1.2); }
          .kp-select { -webkit-appearance: none; appearance: none; cursor: pointer; font: 600 12.5px 'Inter', sans-serif;
            color: #F3F4FB; background: #12141F url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23AEB3CE' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E") no-repeat right 12px center;
            border: 1px solid #2B2F48; border-radius: 12px; padding: 9px 34px 9px 14px; }
          .kp-select:hover { border-color: var(--kp-accent-live); }
          .kp-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; }
          .kp-table th { font: 700 10px 'Inter', sans-serif; letter-spacing: 1.2px; text-transform: uppercase; color: #7C82A6;
            padding: 10px 10px; border-bottom: 1px solid #2B2F48; white-space: nowrap; }
          .kp-table td { padding: 9px 10px; border-top: 1px solid rgba(255,255,255,0.045); }
          .kp-table tbody tr { transition: background 0.15s ease; }
          .kp-table tbody tr:hover { background: rgba(255,255,255,0.035); }
          .kp-table td.n, .kp-table th.n { text-align: right; font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; }
          @keyframes kp-fade-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes kp-backdrop-in { from { opacity: 0; } to { opacity: 1; } }
          .kp-menu-anim { animation: kp-fade-in 0.16s ease; }
          .kp-backdrop-anim { animation: kp-backdrop-in 0.16s ease; }
          /* Targeting-bracket corner marks — the two sharp corners the
             angular clip-path doesn't cut (top-left, bottom-right) get
             small viewfinder-style accent marks. A deliberate nod to the
             "kill projector / reticle" identity rather than generic corner
             decoration — only makes sense paired with the angular corner
             style, so it's applied conditionally in JS, not always-on. */
          .kp-bracket { position: relative; }
          .kp-bracket::before, .kp-bracket::after {
            content: ""; position: absolute; width: 11px; height: 11px; pointer-events: none; opacity: 0.85;
          }
          .kp-bracket::before { top: 2px; left: 2px; border-top: 1.5px solid var(--kp-bracket-color); border-left: 1.5px solid var(--kp-bracket-color); }
          .kp-bracket::after { bottom: 2px; right: 2px; border-bottom: 1.5px solid var(--kp-bracket-color); border-right: 1.5px solid var(--kp-bracket-color); }
          .kp-chip {
            display: inline-flex; align-items: center; padding: 3px 9px; border-radius: 20px;
            font-size: 10px; font-weight: 600; letter-spacing: 0.3px; font-family: 'Inter', sans-serif;
          }
          /* Day picker scroll row — a thin, quiet scrollbar rather than
             the OS default, which is heavy enough to dominate a row of
             small chips. Still visible (not hidden) so it stays obvious
             that the row scrolls when it overflows. */
          .kp-dayscroll { scrollbar-width: thin; -webkit-overflow-scrolling: touch; }
          .kp-dayscroll::-webkit-scrollbar { height: 6px; }
          .kp-dayscroll::-webkit-scrollbar-track { background: transparent; }
          .kp-dayscroll::-webkit-scrollbar-thumb {
            background: rgba(255,255,255,0.16); border-radius: 3px;
          }
          .kp-dayscroll::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.24); }
          .kp-divider { border: none; height: 1px; }
          /* ---- Numerals -------------------------------------------------
             Every figure in this app sits in a column that is compared
             against the figure above it. Proportional digits make those
             columns ragged and make a changing number jitter, so all
             numeric readouts use tabular figures. */
          .kp-num { font-family: 'JetBrains Mono', monospace; font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }
          table, .kp-tabular { font-variant-numeric: tabular-nums; font-feature-settings: "tnum" 1; }

          /* ---- Focus ----------------------------------------------------
             Cards and chips are divs with onClick, which gave keyboard
             users no way in and no visible focus. Anything interactive now
             takes focus and shows it, without adding a ring for mouse
             users. */
          .kp-btn:focus-visible, .kp-clickable:focus-visible, .kp-focus:focus-visible,
          button:focus-visible, [role="button"]:focus-visible, input:focus-visible, select:focus-visible {
            outline: 2px solid var(--kp-accent-live, #F6C45E);
            outline-offset: 2px;
          }
          .kp-btn:focus:not(:focus-visible), .kp-clickable:focus:not(:focus-visible) { outline: none; }

          /* Hairline separators that read as structure rather than as lines. */
          .kp-row + .kp-row { border-top: 1px solid rgba(255,255,255,0.045); }

          /* ---- Motion ---------------------------------------------------
             Respect the OS setting. Animation here is decoration; nothing
             depends on it. */
          @media (prefers-reduced-motion: reduce) {
            *, *::before, *::after {
              animation-duration: 0.01ms !important; animation-iteration-count: 1 !important;
              transition-duration: 0.01ms !important; scroll-behavior: auto !important;
            }
          }

          /* Content appears as data resolves; a 1-frame fade stops tabs
             from feeling like a hard cut. */
          @keyframes kp-rise { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
          .kp-rise { animation: kp-rise 0.22s ease both; }

          /* ---- Redesign flourishes ------------------------------------- */
          @keyframes kp-pulse { 0% { box-shadow: 0 0 0 0 currentColor; } 70% { box-shadow: 0 0 0 6px transparent; } 100% { box-shadow: 0 0 0 0 transparent; } }
          .kp-live-dot { color: rgba(10,11,20,0.55); animation: kp-pulse 1.8s ease-out infinite; }
          .kp-tile .kp-arrow { transition: transform 0.25s ease, background 0.25s ease; }
          .kp-tile:hover .kp-arrow { transform: translateX(3px) rotate(-45deg); background: var(--kp-accent-live) !important; }
          .kp-tile:hover .kp-arrow path { stroke: #0A0B14; }
          .kp-tile:hover { transform: translateY(-3px); }
          .kp-perf::before, .kp-perf::after { content: ""; position: absolute; top: -9px; width: 16px; height: 16px; border-radius: 50%;
            background: #0A0B14; border: 1px solid rgba(255,255,255,0.08); }
          .kp-perf::before { left: -27px; }
          .kp-perf::after { right: -27px; }
          .kp-matchbox { transition: transform 0.2s ease, border-color 0.2s ease; }
          .kp-matchbox:hover { transform: translateY(-1px); border-color: var(--kp-accent-live) !important; }
          .kp-news { transition: transform 0.2s ease, border-color 0.2s ease; }
          .kp-news:hover { transform: translateY(-2px); border-color: var(--kp-accent-live) !important; }
          .kp-news a:hover { text-decoration: underline; text-decoration-color: var(--kp-accent-live); text-underline-offset: 3px; }
          .kp-tab:hover { color: #F3F4FB !important; background: rgba(255,255,255,0.04); }
          .kp-tab[aria-selected="true"]:hover { background: inherit; }
          .kp-pill:hover { color: #F3F4FB; }
          .kp-track::-webkit-scrollbar { height: 0; }
          h1, h2, h3 { text-wrap: balance; }
          body { scrollbar-color: rgba(255,255,255,0.14) transparent; }
        `;

function KillProjector({ onHome } = {}) {
  const isDesktop = useIsDesktop();
  const linked = projectionsParamsFromHash();
  const [game, setGame] = useState(() => (GAMES[linked.game] ? linked.game : "lol"));
  const [region, setRegion] = useState(() => {
    const g = GAMES[linked.game] || GAMES.lol;
    return linked.region && g.regionList.includes(linked.region) ? linked.region
      : GAMES[linked.game] ? g.regionList[0] : "LCS";
  });
  const [tab, setTab] = useState(() => linked.tab || "future");
  // A link from the menu while this page is already mounted (it stays
  // mounted once visited) arrives as a hash change, not a fresh mount.
  useEffect(() => {
    const apply = () => {
      const p = projectionsParamsFromHash();
      if (GAMES[p.game]) setGame(p.game);
      const g = GAMES[p.game] || null;
      if (p.region && g && g.regionList.includes(p.region)) setRegion(p.region);
      else if (g) setRegion(g.regionList[0]);
      if (p.tab) setTab(p.tab);
    };
    window.addEventListener("hashchange", apply);
    return () => window.removeEventListener("hashchange", apply);
  }, []);
  const [statType, setStatType] = useState("kills");
  const [games, setGames] = useState(2);

  // Per-GAME, per-stat weights persist across visits, across switching
  // between Kills/Deaths/Assists, AND across switching games — custom
  // CS2 tuning doesn't get clobbered by looking at LoL, and each game
  // starts from its own measured defaults rather than one shared set
  // (which was a real source of prediction inconsistency, since the
  // measured optima differ substantially per game).
  const [weightsByGameAndStat, setWeightsByGameAndStat] = useState(() => {
    const stored = loadStored("kp.weightsByGameAndStat", DEFAULT_WEIGHTS_BY_GAME_AND_STAT);
    // Migration: a blob saved before a new weight key existed (e.g.
    // "career", added after this was first shipped) would otherwise
    // leave that key undefined for anyone with existing saved state —
    // safe for the projection math itself (undefined > 0 is false) but
    // not for a <Slider value={undefined}>. Backfill any missing key
    // from the current defaults, per game and stat, without touching
    // anything the person already customized.
    const migrated = {};
    for (const g of Object.keys(DEFAULT_WEIGHTS_BY_GAME_AND_STAT)) {
      migrated[g] = {};
      for (const s of Object.keys(DEFAULT_WEIGHTS_BY_GAME_AND_STAT[g])) {
        migrated[g][s] = { ...DEFAULT_WEIGHTS_BY_GAME_AND_STAT[g][s], ...(stored[g] && stored[g][s] ? stored[g][s] : {}) };
      }
    }
    return migrated;
  });
  useEffect(() => saveStored("kp.weightsByGameAndStat", weightsByGameAndStat), [weightsByGameAndStat]);
  // Fall back through game defaults then LoL, so a stored blob written by
  // an older build (or a newly-added game) can't leave weights undefined.
  const weights =
    (weightsByGameAndStat[game] && weightsByGameAndStat[game][statType]) ||
    (DEFAULT_WEIGHTS_BY_GAME_AND_STAT[game] && DEFAULT_WEIGHTS_BY_GAME_AND_STAT[game][statType]) ||
    DEFAULT_WEIGHTS_BY_GAME_AND_STAT.lol[statType];
  const setWeight = (key, value) =>
    setWeightsByGameAndStat((prev) => {
      const gameWeights = prev[game] || DEFAULT_WEIGHTS_BY_GAME_AND_STAT[game] || DEFAULT_WEIGHTS_BY_GAME_AND_STAT.lol;
      return {
        ...prev,
        [game]: { ...gameWeights, [statType]: { ...gameWeights[statType], [key]: value } },
      };
    });

  const [slidersExpanded, setSlidersExpanded] = useState(() => loadStored("kp.slidersExpanded", false));
  useEffect(() => saveStored("kp.slidersExpanded", slidersExpanded), [slidersExpanded]);

  const [accentOverride, setAccentOverride] = useState(() => loadStored("kp.accentOverride", null));
  useEffect(() => saveStored("kp.accentOverride", accentOverride), [accentOverride]);
  const [cornerStyle, setCornerStyle] = useState(() => loadStored("kp.cornerStyle", "rounded"));
  useEffect(() => saveStored("kp.cornerStyle", cornerStyle), [cornerStyle]);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const gameAccent = GAME_ACCENTS[game];
  const accent = accentOverride || gameAccent.accent;
  const theme = makeTheme(accent, accentOverride ? OVERRIDE_PARTNER : gameAccent.accent2, cornerStyle);

  // Data, load status, and error detail are all keyed by game — switching
  // games doesn't lose or re-fetch the other game's already-loaded data.
  const [dataByGame, setDataByGame] = useState({
    lol: GAMES.lol.fallbackRegions,
    valorant: GAMES.valorant.fallbackRegions,
  });
  const [statusByGame, setStatusByGame] = useState({
    lol: GAMES.lol.dataUrl ? "loading" : "no-url",
    valorant: GAMES.valorant.dataUrl ? "loading" : "no-url",
  });
  const [lastUpdatedByGame, setLastUpdatedByGame] = useState({});
  const [errorByGame, setErrorByGame] = useState({});

  const fetchGameData = (gameId) => {
    const cfg = GAMES[gameId];
    if (!cfg.dataUrl) {
      setStatusByGame((prev) => ({ ...prev, [gameId]: "no-url" }));
      return;
    }
    setStatusByGame((prev) => ({ ...prev, [gameId]: "loading" }));
    setErrorByGame((prev) => ({ ...prev, [gameId]: null }));

    // One retry, after a short delay, on ANY failure (network error, bad
    // HTTP status, or invalid JSON) — a fresh scraper commit can very
    // briefly serve a truncated/mid-write response from
    // raw.githubusercontent.com's CDN before the push fully propagates,
    // which throws immediately on JSON.parse with no way to distinguish
    // it from a genuinely bad file. A short delay + one retry is enough
    // for that propagation race to resolve without meaningfully
    // delaying the common case where the fetch just works the first time.
    const attemptFetch = (attemptsLeft) =>
      fetch(cfg.dataUrl, { cache: "no-store" })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
          return res.json();
        })
        .catch((err) => {
          if (attemptsLeft > 0) {
            console.warn(`Fetch/parse failed for ${gameId}, retrying once in 1.5s:`, err);
            return new Promise((resolve) => setTimeout(resolve, 1500)).then(() => attemptFetch(attemptsLeft - 1));
          }
          throw err;
        });

    return attemptFetch(1)
      .then((data) => {
        const fetchedRegions = data.regions || {};
        const anyTeams = Object.values(fetchedRegions).some(
          (r) => r.teams && Object.keys(r.teams).length > 0
        );
        if (!anyTeams) {
          throw new Error(`Fetched ${gameId} data but every region had empty 'teams'`);
        }
        // Merge per-region: a region missing or empty in the fetch keeps its
        // fallback rather than the whole game losing all regions over one
        // partial failure.
        setDataByGame((prev) => {
          const merged = { ...prev[gameId] };
          for (const key of cfg.regionList) {
            const fetched = fetchedRegions[key];
            if (fetched && fetched.teams && Object.keys(fetched.teams).length > 0) {
              merged[key] = fetched;
            } else if (fetched && fetched.event) {
              // An event drawn but not yet populated (Worlds before its
              // qualifiers finish: every slot TBD) has no teams and still
              // has a bracket worth showing. No fallback snapshot exists
              // for an event, so there is nothing for this to displace.
              merged[key] = fetched;
            }
          }
          return { ...prev, [gameId]: merged };
        });
        setLastUpdatedByGame((prev) => ({
          ...prev,
          [gameId]: data.generated_at || null,
        }));
        setStatusByGame((prev) => ({ ...prev, [gameId]: "live" }));
      })
      .catch((err) => {
        console.warn(`Live data fetch failed for ${gameId}, using bundled snapshot:`, err);
        setErrorByGame((prev) => ({ ...prev, [gameId]: err && err.message ? err.message : String(err) }));
        setStatusByGame((prev) => ({ ...prev, [gameId]: "error" }));
      });
  };

  /* The game on screen first, every other game once it has landed.
     All four used to start together, and the phone parsing CS2's 11MB
     file was what a tap on another game waited behind. The rest still
     load straight after, because Edges and Parlays read every game. A
     game picked before its turn is fetched on the spot. Retry goes
     through fetchGameData directly and always refetches. */
  const startedFetches = useRef(new Set());
  const ensureFetched = (gameId) => {
    if (startedFetches.current.has(gameId)) return Promise.resolve();
    startedFetches.current.add(gameId);
    return fetchGameData(gameId) || Promise.resolve();
  };
  useEffect(() => {
    ensureFetched(game).finally(() => GAME_LIST.forEach(ensureFetched));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    ensureFetched(game);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  // Separate, simple fetch for champion_stats.json — a standalone
  // reference table, not tied to any one game's live snapshot, so it
  // doesn't need the same per-game merge/fallback machinery above. Same
  // one-retry-on-failure treatment as the main data fetches, for the
  // same CDN-propagation-race reason.
  //
  // NOTE on scope: an earlier design here tried to use Fearless Draft
  // ban-pool carryover from a team's PRIOR series to inform an UPCOMING
  // one. That doesn't actually hold up on reflection, for two
  // independent reasons: (1) this app's data model only ever captures
  // FULLY COMPLETED series as single past_matches entries — there's no
  // "game 1 done, game 2 pending" state the scrape cadence would ever
  // observe: and (2) Fearless ban-pool carryover is scoped to a single
  // series anyway, not across separate series on different days, so
  // even with finer-grained data it wouldn't be the right signal for a
  // genuinely new, upcoming series. What's actually usable here instead
  // is champion-pool CONSISTENCY as a confidence signal (see
  // championPoolConsistency below) — it only needs a player's own past
  // performance, which is always known ahead of time, unlike an
  // opponent's future draft.
  const [championStats, setChampionStats] = useState(null);
  const [propsData, setPropsData] = useState(null);
  useEffect(() => {
    const attemptFetch = (attemptsLeft) =>
      fetch(DATA_URL_CHAMPION_STATS, { cache: "no-store" })
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
          return res.json();
        })
        .catch((err) => {
          if (attemptsLeft > 0) {
            return new Promise((resolve) => setTimeout(resolve, 1500)).then(() => attemptFetch(attemptsLeft - 1));
          }
          throw err;
        });
    // Props are optional: the file may not exist yet, or the provider may
    // have had nothing posted. A miss is silent by design — the app is
    // fully usable without lines, and an error banner for "no bets posted
    // right now" would be noise.
    fetch(DATA_URL_PROPS, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setPropsData(data))
      .catch(() => setPropsData(null));

    attemptFetch(1)
      .then((data) => setChampionStats(data))
      .catch((err) => console.warn("Champion stats fetch failed (champion-pool consistency insight will be unavailable):", err));
  }, []);

  const gameCfg = GAMES[game];
  const scrapedRegions = dataByGame[game] || gameCfg.fallbackRegions;
  /* The board's own fixtures, folded in before anything reads the list.

     Here rather than inside EdgesTab because all three tabs have to agree:
     a fixture the Edges view projects and the Upcoming view does not list is
     worse than not having it. Memoized because withBoardFixtures walks the
     whole board against every region's roster, and because it returns the
     same object when there is nothing to add -- which historyPool's WeakMap
     and the hooks below key on.

     The workflow does this too, twice a day, and the two are idempotent so
     the overlap costs nothing. This pass is what makes a line posted since
     the last scrape visible for the hours it is live. */
  const regionsData = useMemo(
    () => withBoardFixtures(scrapedRegions, propsData, game),
    [scrapedRegions, propsData, game]);
  const current = regionsData[region] || { teams: {}, past_matches: [], upcoming_matches: [] };
  /* Split deliberately. `history` is what a player has on record and feeds
     every projection, form chart and consistency score; `current.past_matches`
     is what THIS region has played and feeds standings and past results.
     They are the same list everywhere except a borrowed-roster event that
     has not started yet — see historyPoolFor. */
  const history = historyPool(regionsData, region);
  /* Recomputed only when the data or the tab changes, not per card:
     resolving a home league walks every other region's match list, and
     a board renders dozens of cards. */
  const homeRegion = useMemo(() => homeRegionLookup(regionsData, region),
                             [regionsData, region]);
  /* True when the pool carries matches this region did not play. Was
     "the region has played nothing at all", which stopped being the same
     question once borrowing went per team: an event mid-way through has
     its own matches AND its not-yet-started teams' home seasons. */
  const historyIsBorrowed = history.length > (current.past_matches || []).length;
  const hasData = Object.keys(current.teams || {}).length > 0;
  const event = useMemo(() => current.event || playoffEvent(current), [current]);
  const hasEvent = !!(event && (event.stages || []).length);
  const visibleRegions = gameCfg.regionList.filter(
    (key) => !(gameCfg.optionalRegions || []).includes(key) || regionsData[key]);
  // Leaving an event's region for a league's leaves no bracket to show.
  // Only once the data has arrived: a link straight to a bracket lands
  // before the live file does, and the fallback snapshot has no events.
  useEffect(() => {
    if (tab === "event" && !hasEvent && statusByGame[game] !== "loading") setTab("future");
  }, [tab, hasEvent, statusByGame, game]);
  const normalizedUpcoming = formatUpcoming(current.upcoming_matches || []);

  const selectGame = (id) => {
    setGame(id);
    setRegion(GAMES[id].regionList[0]); // reset to that game's first region
    // Headshots exist for CS2 and nowhere else, so leaving the selection
    // on it while switching to LoL would ask for a stat that game does not
    // record — every projection would come back null and the page would
    // show a column of blanks with nothing to explain them.
    const available = statsForGame(id).map(([key]) => key);
    if (!available.includes(statType)) setStatType(available[0]);
  };

  return (
    <ThemeContext.Provider value={theme}>
    <ChampionStatsContext.Provider value={championStats}>
    <PropsContext.Provider value={propsData}>
    <HomeRegionContext.Provider value={homeRegion}>
      <div style={{
        minHeight: "100vh", color: theme.text, fontFamily: "'Inter', -apple-system, sans-serif", padding: isDesktop ? "32px 32px 60px" : "20px 16px 56px",
        // Exposed to CSS so the stylesheet's focus rings track the live
        // accent without a rule per game.
        "--kp-accent-live": theme.accent,
        "--kp-accent2-live": theme.accent2,
        ...pageBackground(theme),
      }}>
        <style>{KP_STYLES}</style>
        <div style={{
          maxWidth: isDesktop ? 1400 : 640, margin: "0 auto",
          display: isDesktop ? "flex" : "block", alignItems: "flex-start", gap: isDesktop ? 32 : 0,
        }}>
          {/* ---------- Sidebar on desktop / top stack on mobile: header +
              game/status/games-count/advanced controls. Region/View/Stat
              live in TopNav now, not here — see below. ---------- */}
          <div style={{ width: isDesktop ? 260 : "100%", flexShrink: 0, position: isDesktop ? "sticky" : "static", top: isDesktop ? 32 : "auto" }}>
            {/* The full masthead is a desktop luxury — on a phone the title
                and its explanation were ~180px of the first screen before
                anything actionable. The phone keeps the wordmark and drops
                the rest to a single line. */}
            <div style={{ marginBottom: isDesktop ? 18 : 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: isDesktop ? 11 : 10.5, letterSpacing: 2.2, color: theme.accent, fontFamily: "'Inter', sans-serif", fontWeight: 700 }}>
                {onHome && (
                  <button type="button" className="kp-btn" onClick={onHome} title="Back to the menu" aria-label="Back to the menu"
                    style={{ cursor: "pointer", background: theme.graphite, color: theme.textDim,
                      border: `1px solid ${theme.steel}`, borderRadius: 999, width: 28, height: 28,
                      display: "grid", placeItems: "center", padding: 0, marginRight: 4 }}>
                    <Icon name="back" size={14} color={theme.textDim} />
                  </button>
                )}
                <Reticle size={13} color={theme.accent} active />
                KILL PROJECTOR
              </div>
              <h1 style={{
                fontSize: isDesktop ? 30 : 22, fontWeight: 800, margin: isDesktop ? "12px 0 0" : "8px 0 0",
                fontFamily: "'Sora', sans-serif", letterSpacing: -0.8, lineHeight: 1.08,
              }}>
                Weighted <span style={gradText(theme)}>{STAT_TYPES[statType].singular}</span> projections
              </h1>
              {isDesktop && (
                <div style={{ fontSize: 13, color: theme.textDim, marginTop: 10, lineHeight: 1.55 }}>
                  Blends this split's rates with prior-split history, opponent strength and kill participation.
                </div>
              )}
            </div>

            <GameSwitcher game={game} selectGame={selectGame} statusByGame={statusByGame} theme={theme} />

            <DataStatus
              status={statusByGame[game]}
              lastUpdated={lastUpdatedByGame[game]}
              // The regions themselves, so the badge can report how old
              // the DATA is rather than when the scraper last ran.
              regions={regionsData}
              errorDetail={errorByGame[game]}
              onRetry={() => fetchGameData(game)}
            />

            {!isDesktop && (
              <TopNav
                theme={theme} gameCfg={gameCfg} game={game}
                region={region} setRegion={setRegion}
                tab={tab} setTab={setTab}
                statType={statType} setStatType={setStatType}
                isDesktop={isDesktop} regions={visibleRegions} hasEvent={hasEvent}
              />
            )}

            {/* On desktop the sidebar has room for the tuning controls beside
                the content. On a phone they stack ON TOP of it: every control
                in this column came before the first projection, so the thing
                the app is for started roughly a screen and a half down. They
                render below the content instead — see the main column. */}
            {isDesktop && (
              <>
                <GamesControl theme={theme} games={games} setGames={setGames} />

                {/* ---------- Advanced/optional model tuning, collapsed by default ---------- */}
                <WeightControls
                  weights={weights} onChangeWeight={setWeight}
                  expanded={slidersExpanded} onToggleExpanded={() => setSlidersExpanded(!slidersExpanded)}
                  statLabel={STAT_TYPES[statType].label}
                  defaults={(DEFAULT_WEIGHTS_BY_GAME_AND_STAT[game] || {})[statType]}
                />

                <SettingsPanel
                  theme={theme}
                  accentOverride={accentOverride} setAccentOverride={setAccentOverride}
                  cornerStyle={cornerStyle} setCornerStyle={setCornerStyle}
                  open={settingsOpen} setOpen={setSettingsOpen}
                />
              </>
            )}
          </div>

          {/* ---------- Main content: TopNav (desktop only — full width here
              instead of squeezed into the sidebar) + whichever tab is selected ---------- */}
          <div style={{ flex: 1, minWidth: 0 }}>
            {isDesktop && (
              <TopNav
                theme={theme} gameCfg={gameCfg} game={game}
                region={region} setRegion={setRegion}
                tab={tab} setTab={setTab}
                statType={statType} setStatType={setStatType}
                isDesktop={isDesktop} regions={visibleRegions} hasEvent={hasEvent}
              />
            )}

            {tab === "event" && hasEvent ? (
              <EventTab event={event} teams={current.teams} isDesktop={isDesktop} />
            ) : !hasData ? (
              <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation(), padding: "20px 16px", textAlign: "center" }}>
                <div style={{ fontSize: 13, color: theme.textDim }}>
                  {hasEvent ? `No ${gameCfg.regionLabels[region]} teams are drawn yet.` : `No ${gameCfg.regionLabels[region]} data available yet.`}
                </div>
                {hasEvent && (
                  <button type="button" className="kp-btn" onClick={() => setTab("event")}
                    style={{ marginTop: 10, cursor: "pointer", background: theme.accentSoft, color: theme.accent,
                      border: `1px solid ${theme.accentBorder}`, borderRadius: 8, padding: "7px 12px", fontSize: 13, fontWeight: 600 }}>
                    See the bracket and schedule
                  </button>
                )}
                <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 4 }}>
                  {statusByGame[game] === "live" || statusByGame[game] === "loading"
                    ? "This region may not have loaded from the live source — try refresh above."
                    : "The live source hasn't loaded, and there's no offline snapshot for this region yet."}
                </div>
              </div>
            ) : (
              <>
                {/* The backtest headline applies to the projection-bearing
                    tabs; standings and consistency are descriptive, not
                    predictive, so it would be claiming something there
                    that those views do not show. */}
                {(tab === "future" || tab === "past") && (
                  <AccuracySummary
                    teams={current.teams} pastMatches={history} borrowedHistory={historyIsBorrowed}
                    weights={weights} statType={statType} isDesktop={isDesktop}
                  />
                )}
                {tab === "future" ? (
              <FutureTab teams={current.teams} pastMatches={history} upcomingMatches={normalizedUpcoming} weights={weights} statType={statType} isDesktop={isDesktop} games={games} game={game} />
            ) : tab === "edges" ? (
              <EdgesTab regionsData={regionsData} regionList={gameCfg.regionList} regionLabels={gameCfg.regionLabels}
                        weights={weights} statType={statType} game={game} isDesktop={isDesktop} />
            ) : tab === "simulator" ? (
              <SimulatorTab game={game} isDesktop={isDesktop} />
            ) : tab === "projections" ? (
              <ProjectionsTab isDesktop={isDesktop} />
            ) : tab === "parlays" ? (
              <ParlaysTab dataByGame={dataByGame} propsData={propsData}
                          weightsByGameAndStat={weightsByGameAndStat} isDesktop={isDesktop} />
            ) : tab === "record" ? (
              <RecordTab regionsData={regionsData} regionList={gameCfg.regionList}
                         weights={weights} statType={statType} isDesktop={isDesktop} />
            ) : tab === "past" ? (
              <PastResultsTab teams={current.teams} pastMatches={current.past_matches || []} weights={weights} statType={statType} isDesktop={isDesktop} />
            ) : tab === "consistency" ? (
              <ConsistencyTab teams={current.teams} pastMatches={history} statType={statType} isDesktop={isDesktop} />
            ) : (
              <StandingsTab
                teams={current.teams} pastMatches={current.past_matches || []} upcomingMatches={normalizedUpcoming}
                regionsData={regionsData} regionList={gameCfg.regionList} regionLabels={gameCfg.regionLabels}
                isDesktop={isDesktop}
              />
                )}
              </>
            )}

            {!isDesktop && (
              <div style={{ marginTop: 24 }}>
                <GamesControl theme={theme} games={games} setGames={setGames} />
                <WeightControls
                  weights={weights} onChangeWeight={setWeight}
                  expanded={slidersExpanded} onToggleExpanded={() => setSlidersExpanded(!slidersExpanded)}
                  statLabel={STAT_TYPES[statType].label}
                  defaults={(DEFAULT_WEIGHTS_BY_GAME_AND_STAT[game] || {})[statType]}
                />
                <SettingsPanel
                  theme={theme}
                  accentOverride={accentOverride} setAccentOverride={setAccentOverride}
                  cornerStyle={cornerStyle} setCornerStyle={setCornerStyle}
                  open={settingsOpen} setOpen={setSettingsOpen}
                />
              </div>
            )}

            <div style={{ marginTop: 20, fontSize: 11, color: theme.textFaint, lineHeight: 1.6 }}>
              Data: {game === "lol" ? "box scores (gol.gg) and schedule (LoL Esports API)"
                : game === "cs2" ? "match stats and schedule (bo3.gg)"
                : game === "dota2" ? "pro match stats (OpenDota); fixtures from the posted board" : "match stats (VLR.gg)"}.
            </div>
          </div>
        </div>
      </div>
    </HomeRegionContext.Provider>
    </PropsContext.Provider>
    </ChampionStatsContext.Provider>
    </ThemeContext.Provider>
  );
}

/* =======================================================================
   TRACKER — the ledger, in the browser
   =======================================================================

   A port of scripts/propedge (slips.py, ledger.py, store.py, money.py,
   payouts.py) so slips can be logged from a phone without the CLI.

   THE ONE RULE: this code and the Python must never disagree about money.
   Both read and write the same store.json in the private repo, so anything
   written here is later read by `propedge report`, and vice versa.
   tests/tracker_parity.test.mjs replays the same operations through both and
   compares the results field by field. If a rule changes in Python, it
   changes here in the same commit or that test goes red.

   What follows mirrors the Python deliberately, down to the names:
     - money is INTEGER CENTS, never floats, and a dollar string is parsed
       exactly (to_cents) rather than through parseFloat, which turns 19.19
       into 1918 cents on the way through a binary fraction;
     - a multiplier is a decimal STRING ("37.5"), multiplied exactly with
       BigInt and rounded half-up, as money.multiply does with Decimal;
     - the balance is never stored, only derived from the ledger;
     - a slip is staked once and paid once, enforced on every write;
     - only keys the Python dataclasses know are ever written, because
       Leg.from_json drops unknown keys and a typo here would be silently
       lost there. */

const PE_SIGN = { deposit: 1, withdrawal: -1, stake: -1, payout: 1, refund: 1, adjustment: 1 };
const PE_SETTLEMENT_KINDS = ["payout", "refund"];
const PE_LEG_RESULTS = ["pending", "won", "lost", "push", "dnp", "unknown"];
const PE_MODES = ["power", "flex"];
const PE_VERSION = 1;
//: The default table, identical to payouts.POWER / payouts.FLEX.
const PE_POWER = { 2: "3", 3: "6", 4: "10", 5: "20", 6: "37.5" };
const PE_FLEX = {
  3: { 3: "2.25", 2: "1.25" },
  4: { 4: "5", 3: "1.5" },
  5: { 5: "10", 4: "2", 3: "0.4" },
  6: { 6: "25", 5: "2", 4: "0.4" },
};
//: The Leg and Slip dataclass fields, in declaration order. Nothing else is
//: written into a leg or a slip.
const PE_LEG_FIELDS = ["sport", "player", "stat", "line", "side", "team", "opponent",
  "odds_type", "maps", "model_prob", "line_at_placement", "closing_line", "actual",
  "result", "start_time", "note"];
const PE_SLIP_FIELDS = ["mode", "stake_cents", "placed_at", "legs", "multiplier", "id",
  "status", "payout_cents", "early_payout_taken", "notes"];

class PeError extends Error {}

/* ---------------------------------------------------------------- money */

/** Dollars -> integer cents, exactly, half-up. money.to_cents. */
function peCents(amount) {
  const text = String(amount === undefined || amount === null ? "" : amount)
    .trim().replace(/^\$/, "").replace(/,/g, "").trim();
  const m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(text);
  if (!m || (m[2] === "" && (m[3] === undefined || m[3] === ""))) {
    throw new PeError(`"${amount}" is not an amount of money`);
  }
  const neg = m[1] === "-";
  const whole = BigInt(m[2] || "0");
  const frac = (m[3] || "");
  const two = BigInt((frac + "00").slice(0, 2));
  // Half-up on the magnitude, which is Decimal's ROUND_HALF_UP.
  const roundUp = frac.length > 2 && Number(frac[2]) >= 5;
  let cents = whole * 100n + two + (roundUp ? 1n : 0n);
  if (neg) cents = -cents;
  return Number(cents);
}

/** A decimal string -> [numerator BigInt, scale BigInt], exactly. */
function peDecimal(value) {
  const text = String(value).trim();
  const m = /^(\d*)(?:\.(\d*))?$/.exec(text);
  if (!m || (m[1] === "" && !m[2])) throw new PeError(`"${value}" is not a multiplier`);
  const frac = m[2] || "";
  return [BigInt((m[1] || "0") + frac), 10n ** BigInt(frac.length)];
}

/** cents x multiplier, rounded half-up to a whole cent. money.multiply. */
function peMultiply(cents, multiplier) {
  const [num, scale] = peDecimal(multiplier);
  const product = BigInt(cents) * num;
  const q = product / scale, r = product % scale;
  return Number(2n * r >= scale ? q + 1n : q);
}

/** "$13.19", negatives "-$1.50". money.fmt. */
function peFmt(cents) {
  const c = Number(cents) || 0;
  const abs = Math.abs(c);
  const text = `$${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
  return c < 0 ? `-${text}` : text;
}

/** A multiplier as typed -> the canonical string the Python stores. */
function peMultiplierText(value) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const text = String(value).trim().replace(/x$/i, "");
  peDecimal(text);   // throws if it is not a decimal
  return text;
}

/* ----------------------------------------------------------------- time */

/** Local time WITH its offset, seconds precision. ledger._now.
 *  A betting night is local: a slip at 9pm Eastern is tomorrow in UTC, and a
 *  UTC stamp would split one night's stakes across two nightly caps. */
function peNow(date) {
  const d = date || new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const off = -d.getTimezoneOffset();
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    + `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    + `${off >= 0 ? "+" : "-"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** An entry's timestamp as epoch ms, for ordering. ledger._instant. */
function peInstant(at) {
  const t = Date.parse(at);
  return Number.isFinite(t) ? t : -8.64e15;
}

function peId(prefix) {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < 6; i++) bytes[i] = Math.floor(Math.random() * 256);
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/* ------------------------------------------------------------------ legs */

/** A leg with every dataclass field present and nothing else. Leg(**fields). */
function peLeg(fields) {
  const leg = {
    sport: "", player: "", stat: "", line: null, side: "over", team: "", opponent: "",
    odds_type: "standard", maps: null, model_prob: null, line_at_placement: null,
    closing_line: null, actual: null, result: "pending", start_time: "", note: "",
  };
  for (const key of PE_LEG_FIELDS) if (fields && fields[key] !== undefined) leg[key] = fields[key];
  if (leg.side !== "over" && leg.side !== "under") {
    throw new PeError(`side must be over or under, not ${JSON.stringify(leg.side)}`);
  }
  if (!PE_LEG_RESULTS.includes(leg.result)) {
    throw new PeError(`result must be one of ${PE_LEG_RESULTS.join(", ")}`);
  }
  const line = Number(leg.line);
  if (leg.line === null || leg.line === "" || !Number.isFinite(line)) {
    throw new PeError(`${leg.player || "a leg"} needs a numeric line`);
  }
  leg.line = line;
  if (leg.maps !== null && leg.maps !== "" && leg.maps !== undefined) leg.maps = parseInt(leg.maps, 10);
  else leg.maps = null;
  if (leg.line_at_placement === null || leg.line_at_placement === undefined) leg.line_at_placement = leg.line;
  return leg;
}

function peCanPush(leg) { return Number.isInteger(Number(leg.line)); }

function peTeamKey(leg) {
  if (leg.sport === "tennis") return `tennis:${String(leg.player).trim().toLowerCase()}`;
  return String(leg.team || "").trim().toLowerCase();
}
function pePlayerKey(leg) { return `${leg.sport}:${String(leg.player).trim().toLowerCase()}`; }

/** The leg's result from the number the player put up. Leg.grade. */
function peGrade(leg, actual, dnp) {
  const out = { ...leg };
  if (dnp) { out.result = "dnp"; return out; }
  if (actual !== undefined && actual !== null && actual !== "") out.actual = Number(actual);
  if (out.actual === null || out.actual === undefined || !Number.isFinite(Number(out.actual))) {
    out.result = "pending";
  } else if (peCanPush(out) && Number(out.actual) === Number(out.line)) {
    out.result = "push";
  } else if (out.side === "over") {
    out.result = Number(out.actual) > Number(out.line) ? "won" : "lost";
  } else {
    out.result = Number(out.actual) < Number(out.line) ? "won" : "lost";
  }
  return out;
}

/* ----------------------------------------------------------------- slips */

function peSlip(fields) {
  const slip = {
    mode: "power", stake_cents: 0, placed_at: "", legs: [], multiplier: null,
    id: peId("slip"), status: "pending", payout_cents: null, early_payout_taken: false, notes: "",
  };
  for (const key of PE_SLIP_FIELDS) if (fields && fields[key] !== undefined) slip[key] = fields[key];
  if (!PE_MODES.includes(slip.mode)) throw new PeError(`mode must be power or flex`);
  slip.stake_cents = Math.trunc(Number(slip.stake_cents));
  slip.multiplier = peMultiplierText(slip.multiplier);
  slip.legs = (slip.legs || []).map(peLeg);
  return slip;
}

/** Every reason this slip is not placeable. Slip.problems, same sentences. */
function peProblems(slip) {
  const out = [];
  const legs = slip.legs || [];
  if (legs.length < 2) out.push(`a slip needs at least 2 legs, this has ${legs.length}`);
  if (slip.stake_cents < 100) out.push("the minimum entry is $1.00");
  const players = legs.map(pePlayerKey);
  const repeated = new Set(players.filter((p, i) => players.indexOf(p) !== i));
  if (repeated.size) {
    const names = [...new Set(legs.filter((l) => repeated.has(pePlayerKey(l))).map((l) => l.player))].sort();
    out.push("one prop per player per slip; repeated: " + names.join(", "));
  }
  const teams = new Set(legs.map(peTeamKey));
  if (teams.has("")) out.push("every leg needs a team (tennis aside, where the player is the team)");
  else if (legs.length && teams.size < 2) {
    out.push(`a slip needs players from at least 2 different teams; all ${legs.length} legs are ${legs[0].team}`);
  }
  return out;
}

function peTableMultiplier(table, mode, size, correct) {
  const power = (table && table.power) || PE_POWER;
  const flex = (table && table.flex) || PE_FLEX;
  if (mode === "power") {
    if (correct !== undefined && correct !== null && correct !== size) return null;
    return power[size] !== undefined ? String(power[size]) : null;
  }
  const row = flex[size] || {};
  const key = correct === undefined || correct === null ? size : correct;
  return row[key] !== undefined ? String(row[key]) : null;
}

/** What the slip pays. slips.settle, including the estimate rules.
 *  `actualPayout` (dollars) is the number from the account; pass it whenever
 *  it is known and it becomes the payout. */
function peSettlement(slip, table, actualPayout) {
  const legs = slip.legs || [];
  const pending = legs.filter((l) => l.result === "pending");
  if (pending.length) throw new PeError("still pending: " + pending.map((l) => `${l.player} ${l.stat}`).join(", "));
  const unknown = legs.filter((l) => l.result === "unknown");
  const has = actualPayout !== undefined && actualPayout !== null && String(actualPayout).trim() !== "";
  if (unknown.length && !has) {
    throw new PeError("cannot estimate a payout while these legs' numbers are unknown: "
      + unknown.map((l) => `${l.player} ${l.stat}`).join(", ") + " — enter the payout that actually landed");
  }
  if (unknown.length) {
    const paid = peCents(actualPayout);
    return { status: paid === 0 ? "lost" : "won", payout_cents: paid, multiplier: null, estimated: false,
      reasons: unknown.map((l) => `${l.player} ${l.stat} was never written down`)
        .concat(["payout taken as recorded, not estimated"]) };
  }
  const removed = legs.filter((l) => l.result === "push" || l.result === "dnp");
  const active = legs.filter((l) => l.result === "won" || l.result === "lost");
  const reasons = removed.map((l) => `${l.player} ${l.side} ${pyNum(l.line)} ${l.stat} `
    + (l.result === "push" ? "pushed" : "did not play") + " — leg removed, slip shrinks");
  let got;
  if (active.length <= 1) {
    reasons.push(`only ${active.length} leg(s) left after removals, so the entry is refunded`);
    got = { status: "refunded", payout_cents: slip.stake_cents, multiplier: null, estimated: false, reasons };
  } else {
    const correct = active.filter((l) => l.result === "won").length;
    const size = active.length;
    const shrunk = size !== legs.length;
    let multiplier, estimated;
    if (slip.mode === "power" && !shrunk && slip.multiplier !== null && slip.multiplier !== undefined) {
      multiplier = correct === size ? String(slip.multiplier) : null;
      estimated = false;
    } else {
      multiplier = peTableMultiplier(table, slip.mode, size, correct);
      estimated = shrunk || slip.multiplier === null || slip.multiplier === undefined;
    }
    let payout, status;
    if (multiplier === null) {
      payout = 0;
      reasons.push(size !== correct ? `${size - correct} of ${size} legs missed` : "no multiplier on file for this size");
      status = "lost";
    } else {
      payout = peMultiply(slip.stake_cents, multiplier);
      status = correct === size ? "won" : "partial";
      reasons.push(`${correct} of ${size} legs landed at ${multiplier}x`);
    }
    if (estimated && multiplier !== null) {
      reasons.push("multiplier taken from the payout table, not the slip — confirm it against what actually paid");
    }
    got = { status, payout_cents: payout, multiplier, estimated, reasons };
  }
  if (has) {
    const real = peCents(actualPayout);
    if (real !== got.payout_cents) {
      got.reasons.push(`estimated ${got.payout_cents} cents, actually paid ${real}; the recorded payout is the real one`);
    }
    got.payout_cents = real;
    got.estimated = false;
    if (got.status !== "refunded") {
      const landed = legs.filter((l) => l.result === "won" || l.result === "lost").every((l) => l.result === "won");
      got.status = real === 0 ? "lost" : (landed ? "won" : "partial");
    }
  }
  return got;
}


/* ---------------------------------------------------------------- ledger */

function peLedgerAdd(store, kind, amountCents, slipId, note, at) {
  if (!(kind in PE_SIGN)) throw new PeError(`kind must be one of ${Object.keys(PE_SIGN).join(", ")}`);
  const amount = Math.trunc(Number(amountCents));
  if (!Number.isFinite(amount)) throw new PeError("amount must be a number of cents");
  if (kind !== "adjustment" && amount < 0) throw new PeError(`a ${kind} is a magnitude; pass ${Math.abs(amount)} not ${amount}`);
  if (kind !== "adjustment" && amount === 0) throw new PeError(`a ${kind} of zero is not an event; skip it`);
  const forSlip = slipId ? store.ledger.filter((e) => e.slip_id === slipId) : [];
  if (kind === "stake" && slipId && forSlip.some((e) => e.kind === "stake")) {
    throw new PeError(`${slipId} is already staked — entering it twice would debit the bankroll twice`);
  }
  if (PE_SETTLEMENT_KINDS.includes(kind) && slipId && forSlip.some((e) => PE_SETTLEMENT_KINDS.includes(e.kind))) {
    throw new PeError(`${slipId} is already settled — paying it twice would credit the bankroll twice`);
  }
  const entry = { id: peId("led"), at: at || peNow(), kind, amount_cents: amount,
    slip_id: slipId || null, note: note || "" };
  store.ledger.push(entry);
  return entry;
}

function peSigned(entry) { return PE_SIGN[entry.kind] * Math.trunc(Number(entry.amount_cents)); }
function peBalance(store) { return (store.ledger || []).reduce((s, e) => s + peSigned(e), 0); }
function pePending(store) { return (store.slips || []).filter((s) => s.status === "pending"); }
function peExposure(store) { return pePending(store).reduce((s, x) => s + Number(x.stake_cents), 0); }

/** [(entry, balance after)] in time order. Ledger.history. */
function peHistory(store) {
  let running = 0;
  return [...(store.ledger || [])]
    .map((e, i) => [e, i])
    .sort((a, b) => peInstant(a[0].at) - peInstant(b[0].at) || a[1] - b[1])
    .map(([e]) => { running += peSigned(e); return [e, running]; });
}

/* ------------------------------------------------------------ operations */
/* Each takes a store and returns it changed. They are applied to a FRESH copy
   of the store on every write (see peCommit), so a phone and the CLI writing
   minutes apart can never overwrite each other's entries. */

function peEmptyStore() {
  return { version: PE_VERSION, slips: [], ledger: [],
    payout_table: { power: { ...PE_POWER }, flex: JSON.parse(JSON.stringify(PE_FLEX)) } };
}

function peCheckVersion(store) {
  if (!store || store.version !== PE_VERSION) {
    throw new PeError(`this store is version ${store && store.version}; this app reads version ${PE_VERSION}. `
      + "Refusing to write rather than risk corrupting it.");
  }
}

function peFind(store, slipId) {
  const slip = (store.slips || []).find((s) => s.id === slipId);
  if (!slip) throw new PeError(`no slip ${slipId}`);
  return slip;
}

/** Record a placed slip and debit the stake. Tracker.place. */
function pePlace(store, fields, force) {
  peCheckVersion(store);
  const slip = peSlip(fields);
  const problems = peProblems(slip);
  if (problems.length && !force) throw new PeError("this slip breaks PrizePicks rules: " + problems.join("; "));
  store.slips.push(slip);
  peLedgerAdd(store, "stake", slip.stake_cents, slip.id, `${slip.mode} ${slip.legs.length}-pick`,
    slip.placed_at || null);
  return slip;
}

/** Set leg results. `grades` is [{actual} | {result} | {dnp:true} | null] per leg. */
function peGradeLegs(store, slipId, grades) {
  peCheckVersion(store);
  const slip = peFind(store, slipId);
  slip.legs = slip.legs.map((leg, i) => {
    const g = grades[i];
    if (!g) return leg;
    if (g.dnp) return peGrade(leg, null, true);
    if (g.actual !== undefined && g.actual !== null && g.actual !== "") return peGrade(leg, g.actual, false);
    if (g.result) {
      if (!PE_LEG_RESULTS.includes(g.result)) throw new PeError(`unknown result ${g.result}`);
      return { ...leg, result: g.result };
    }
    return leg;
  });
  return slip;
}

/** Grade a slip from its legs and credit what it paid. Tracker.settle. */
function peSettle(store, slipId, actualPayout) {
  peCheckVersion(store);
  const slip = peFind(store, slipId);
  if (slip.status !== "pending") throw new PeError(`${slipId} is already settled`);
  const got = peSettlement(slip, store.payout_table, actualPayout);
  slip.status = got.status;
  slip.payout_cents = got.payout_cents;
  if (got.payout_cents) {
    peLedgerAdd(store, got.status === "refunded" ? "refund" : "payout", got.payout_cents, slip.id,
      got.reasons.join("; ").slice(0, 200));
  }
  return got;
}

function peMoney(store, kind, amount, note, at) {
  peCheckVersion(store);
  if (kind !== "deposit" && kind !== "withdrawal") throw new PeError("deposit or withdrawal only");
  return peLedgerAdd(store, kind, peCents(amount), null, note || "", at || null);
}

/** Take a slip back out entirely: the slip and every ledger entry tied to it.
 *  For correcting a typo, not for history. Nothing is lost for good, because
 *  every write is a commit in the private repo and the old version is one
 *  `git checkout` away. */
function peRemoveSlip(store, slipId) {
  peCheckVersion(store);
  peFind(store, slipId);
  store.slips = store.slips.filter((s) => s.id !== slipId);
  store.ledger = store.ledger.filter((e) => e.slip_id !== slipId);
}

/* ----------------------------------------------------------- serialising */

/** The leg fields the Python declares as float. The CLI parses them with
 *  float() and grading stores float(actual), so Python writes 15.0, not 15.
 *  JSON.parse cannot tell 15 from 15.0, so they are always written back as
 *  floats here; otherwise every write from the phone would reformat them. */
const PE_FLOAT_FIELDS = ["line", "line_at_placement", "closing_line", "actual", "model_prob"];
const PE_FLOAT_TAG = "__pe_float__";

/** Python's repr of a float: 15 -> "15.0", 15.5 -> "15.5". */
function pyNum(x) {
  const n = Number(x);
  return Number.isInteger(n) ? `${n}.0` : String(n);
}

/** json.dump(indent=1, sort_keys=True, ensure_ascii=True) + "\n", so a write
 *  from the phone and one from the CLI produce the same file and git diffs
 *  show the change, not a reformat. */
function peSerialize(store) {
  const sortKeys = (v, isLeg) => {
    if (Array.isArray(v)) return v.map((x) => sortKeys(x, false));
    if (!v || typeof v !== "object") return v;
    return Object.keys(v).sort().reduce((o, k) => {
      const x = v[k];
      if (isLeg && PE_FLOAT_FIELDS.includes(k) && typeof x === "number" && Number.isFinite(x)) {
        o[k] = PE_FLOAT_TAG + pyNum(x);
      } else if (k === "legs" && Array.isArray(x)) {
        o[k] = x.map((leg) => sortKeys(leg, true));
      } else {
        o[k] = sortKeys(x, false);
      }
      return o;
    }, {});
  };
  return JSON.stringify(sortKeys(store, false), null, 1)
    .replace(new RegExp(`"${PE_FLOAT_TAG}([-0-9.e+]+)"`, "g"), "$1")
    .replace(/[\u0080-\uffff]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")) + "\n";
}


/* ----------------------------------------------------- the private repo */
/* The store lives in a PRIVATE GitHub repository, read and written through
   the Contents API with a token the user pastes in once per device.

   Why a token in the browser and not something cleverer: this page is
   served from a PUBLIC repo, so nothing secret can ship in its code, and
   the build plan rules out putting bets anywhere public. A fine-grained
   token scoped to the one private repo, held only in this browser's
   storage, keeps both promises: the code carries no secret, and what the
   token can reach is the bet history and nothing else. The CLI and this
   page then read and write the very same store.json, so there is one
   record, not two that drift apart.

   Every write is sha-guarded. GitHub refuses a PUT whose sha is not the
   file's current one, which turns "the CLI wrote a minute ago" into a
   retry instead of a silent overwrite: the operation is re-applied to the
   fresh copy and written again. */

const PE_REPO_DEFAULT = "iiSTORM/propedge";
const PE_STORE_PATH = "store.json";

function peB64Encode(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function peB64Decode(b64) {
  const bin = atob(String(b64).replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

class PeHttpError extends Error {
  constructor(message, status, conflict) { super(message); this.status = status; this.conflict = !!conflict; }
}

function peHeaders(token) {
  return { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28" };
}

async function peExplain(resp, repo) {
  let detail = "";
  try { detail = ((await resp.json()) || {}).message || ""; } catch (e) { /* not JSON */ }
  if (resp.status === 401) return new PeHttpError("GitHub rejected the token — it may have expired. Disconnect and paste a new one.", 401);
  if (resp.status === 403 && resp.headers && resp.headers.get && resp.headers.get("x-ratelimit-remaining") === "0") {
    return new PeHttpError("GitHub's rate limit is spent for the hour. Try again shortly.", 403);
  }
  if (resp.status === 403) return new PeHttpError(`The token can't write to ${repo}. It needs Contents: Read and write on that repository.`, 403);
  if (resp.status === 404) return new PeHttpError(`Can't see ${repo}/${PE_STORE_PATH}. Check the repository name and that the token was given access to it.`, 404);
  if (resp.status === 409 || resp.status === 422) return new PeHttpError("The store changed while saving.", resp.status, true);
  return new PeHttpError(`GitHub answered ${resp.status}${detail ? `: ${detail}` : ""}`, resp.status);
}

/** fetch, with "Failed to fetch" turned into something a person can act on. */
async function peRequest(url, init) {
  try {
    return await fetch(url, init);
  } catch (e) {
    throw new PeHttpError("Couldn't reach GitHub. Check the connection and try again — nothing was saved.", 0);
  }
}

async function peFetchStore(token, repo) {
  const resp = await peRequest(`https://api.github.com/repos/${repo}/contents/${PE_STORE_PATH}`,
    { headers: peHeaders(token), cache: "no-store" });
  if (!resp.ok) throw await peExplain(resp, repo);
  const blob = await resp.json();
  const store = JSON.parse(peB64Decode(blob.content));
  peCheckVersion(store);
  return { store, sha: blob.sha };
}

async function pePutStore(token, repo, store, sha, message) {
  const resp = await peRequest(`https://api.github.com/repos/${repo}/contents/${PE_STORE_PATH}`, {
    method: "PUT", headers: { ...peHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ message, sha, content: peB64Encode(peSerialize(store)) }),
  });
  if (!resp.ok) throw await peExplain(resp, repo);
  const out = await resp.json();
  return out && out.content ? out.content.sha : null;
}

/** Fetch the freshest store, apply `op` to it, write it back. On a sha
 *  conflict, start over from a fresh read: the op is a function of the store,
 *  so re-applying it is always correct where re-sending a stale file is not. */
async function peCommit(token, repo, op, message) {
  for (let attempt = 0; ; attempt++) {
    const { store, sha } = await peFetchStore(token, repo);
    const next = JSON.parse(JSON.stringify(store));
    const result = op(next);
    try {
      const newSha = await pePutStore(token, repo, next, sha, message);
      return { store: next, sha: newSha, result };
    } catch (e) {
      if (!(e instanceof PeHttpError) || !e.conflict || attempt >= 2) throw e;
    }
  }
}


/* -------------------------------------------------------------- the page */

const PE_SPORTS = [["cs2", "CS2"], ["valorant", "Valorant"], ["lol", "LoL"], ["mlb", "MLB"],
  ["nfl", "NFL"], ["nba", "NBA"], ["wnba", "WNBA"], ["nhl", "NHL"], ["cfb", "CFB"],
  ["cbb", "CBB"], ["soccer", "Soccer"], ["tennis", "Tennis"], ["golf", "Golf"],
  ["mma", "MMA"], ["other", "Other"]];
const PE_ESPORTS = ["cs2", "valorant", "lol"];
const PE_STATS = ["kills", "headshots", "assists", "deaths", "points", "rebounds",
  "pts+rebs+asts", "strikeouts", "hits", "hits allowed", "pitcher outs", "total bases",
  "earned runs", "goalie saves", "shots on goal", "passing yards", "rushing yards",
  "receiving yards", "receptions", "game winner", "total runs", "run margin"];
const PE_OUTCOMES = [["won", "Hit"], ["lost", "Miss"], ["push", "Push"], ["dnp", "DNP"]];
const PE_STATUS_LABEL = { won: "Won", lost: "Lost", partial: "Partial", refunded: "Refunded", pending: "Pending" };

/** "2026-09-30T10:54" for a datetime-local input, in local time. */
function peLocalInput(date) { return peNow(date || new Date()).slice(0, 16); }
function peFromLocalInput(value) {
  if (!value) return peNow();
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? peNow(d) : peNow();
}
function peWhen(at) {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return at || "";
  return new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function peInputStyle(theme) {
  // 16px stops iOS zooming the page every time a field takes focus.
  return { width: "100%", boxSizing: "border-box", background: theme.void, color: theme.text,
    border: `1px solid ${theme.steel}`, borderRadius: 8, padding: "9px 10px", fontSize: 16,
    fontFamily: "'Inter', sans-serif" };
}

function PeButton({ children, onClick, kind, disabled, small, title }) {
  const theme = useTheme();
  const solid = kind === "primary";
  const danger = kind === "danger";
  return (
    <button type="button" className="kp-btn" onClick={onClick} disabled={disabled} title={title}
      style={{
        cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.45 : 1,
        background: solid ? theme.accent : "transparent",
        color: solid ? theme.void : danger ? theme.bad : theme.text,
        border: `1px solid ${solid ? theme.accent : danger ? theme.bad + "88" : theme.steel}`,
        borderRadius: 8, padding: small ? "6px 10px" : "10px 14px",
        fontSize: small ? 12.5 : 14, fontWeight: 600, fontFamily: "'Inter', sans-serif",
      }}>
      {children}
    </button>
  );
}

function PeSegmented({ options, value, onChange, small }) {
  const theme = useTheme();
  return (
    <div role="group" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
      {options.map(([key, label]) => {
        const on = value === key;
        return (
          <button key={key} type="button" className="kp-btn" onClick={() => onChange(on ? "" : key)}
            aria-pressed={on}
            style={{
              cursor: "pointer", flex: small ? "0 0 auto" : 1, minWidth: small ? 0 : 64,
              background: on ? theme.accentSoft : "transparent",
              color: on ? theme.accent : theme.textDim,
              border: `1px solid ${on ? theme.accentBorder : theme.steel}`,
              borderRadius: 8, padding: small ? "6px 9px" : "8px 10px", fontSize: small ? 12.5 : 13.5,
              fontWeight: 600, fontFamily: "'Inter', sans-serif",
            }}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

function PeField({ label, children, hint, grow }) {
  const theme = useTheme();
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: grow ? 1 : "0 0 auto",
      minWidth: 0, fontSize: 11.5, color: theme.textDim, fontWeight: 600, letterSpacing: 0.2 }}>
      <span>{label}</span>
      {children}
      {hint && <span style={{ fontWeight: 400, color: theme.textFaint, fontSize: 11 }}>{hint}</span>}
    </label>
  );
}

function PeCard({ children, style }) {
  const theme = useTheme();
  return (
    <div style={{ background: theme.graphite, border: `1px solid ${theme.steel}`,
      ...cardShape(theme), ...elevation(), padding: "14px 16px", marginBottom: 14, ...style }}>
      {children}
    </div>
  );
}

function PeResultBadge({ result }) {
  const theme = useTheme();
  const color = result === "won" ? theme.good : result === "lost" ? theme.bad
    : result === "pending" ? theme.textFaint : theme.textDim;
  const label = { won: "Hit", lost: "Miss", push: "Push", dnp: "DNP", unknown: "?", pending: "—" }[result] || result;
  return <span className="kp-chip" style={{ background: color + "22", color, border: `1px solid ${color}55` }}>{label}</span>;
}

/* --------------------------------------------------------- connect card */

function PeConnect({ onConnect, busy, error }) {
  const theme = useTheme();
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState(PE_REPO_DEFAULT);
  const step = { margin: "0 0 6px", lineHeight: 1.55 };
  return (
    <PeCard>
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>Connect your private tracker</div>
      <div style={{ fontSize: 13, color: theme.textDim, lineHeight: 1.6, marginBottom: 12 }}>
        Your slips and bankroll live in your <strong style={{ color: theme.text }}>private</strong> GitHub
        repository, never in this public page. This page needs a key that can open that one
        repository. You make it once per device:
      </div>
      <ol style={{ fontSize: 13, color: theme.textDim, paddingLeft: 18, margin: "0 0 14px" }}>
        <li style={step}>Open{" "}
          <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener noreferrer"
            style={{ color: theme.accent }}>GitHub → new fine-grained token</a>.</li>
        <li style={step}>Name it <em>propedge tracker</em>. Pick an expiration (a year is fine).</li>
        <li style={step}>Repository access: <strong style={{ color: theme.text }}>Only select repositories</strong> →{" "}
          <strong style={{ color: theme.text }}>propedge</strong>.</li>
        <li style={step}>Permissions → Repository → <strong style={{ color: theme.text }}>Contents: Read and write</strong>.
          Nothing else.</li>
        <li style={step}>Generate, copy it, paste it below.</li>
      </ol>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <PeField label="Token">
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value.trim())}
            placeholder="github_pat_…" style={peInputStyle(theme)} />
        </PeField>
        <PeField label="Repository" hint="owner/name of the private repo holding store.json">
          <input value={repo} onChange={(e) => setRepo(e.target.value.trim())} style={peInputStyle(theme)} />
        </PeField>
        {error && <div style={{ color: theme.bad, fontSize: 13 }}>{error}</div>}
        <PeButton kind="primary" disabled={!token || !repo || busy} onClick={() => onConnect(token, repo)}>
          {busy ? "Checking…" : "Connect"}
        </PeButton>
        <div style={{ fontSize: 11.5, color: theme.textFaint, lineHeight: 1.5 }}>
          The key is kept only in this browser on this device, and can reach only the repository you chose.
          Anyone who can use this browser can use it, so don't connect on a shared device.
        </div>
      </div>
    </PeCard>
  );
}

/* --------------------------------------------------------- the summary */

function PeSummary({ store, repo, onRefresh, onMoney, onDisconnect, busy }) {
  const theme = useTheme();
  const [moneyKind, setMoneyKind] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const balance = peBalance(store);
  const exposure = peExposure(store);
  const pending = pePending(store);
  const settled = (store.slips || []).filter((s) => s.status !== "pending");
  const staked = settled.reduce((s, x) => s + Number(x.stake_cents), 0);
  const returned = settled.reduce((s, x) => s + Number(x.payout_cents || 0), 0);
  const net = returned - staked;
  const bySize = {};
  for (const s of settled) {
    const key = `${s.legs.length}-pick ${s.mode}`;
    const row = bySize[key] || (bySize[key] = { n: 0, staked: 0, net: 0 });
    row.n += 1; row.staked += Number(s.stake_cents); row.net += Number(s.payout_cents || 0) - Number(s.stake_cents);
  }
  let amountOk = false;
  try { amountOk = peCents(amount) > 0; } catch (e) { amountOk = false; }
  return (
    <PeCard>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: 1.5, color: theme.textFaint, fontWeight: 700 }}>BANKROLL</div>
          <div className="kp-num" style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.1 }}>{peFmt(balance)}</div>
        </div>
        <div style={{ textAlign: "right", fontSize: 13, color: theme.textDim }}>
          <div><span className="kp-num" style={{ color: theme.text }}>{peFmt(exposure)}</span> at risk</div>
          <div>{pending.length} open slip{pending.length === 1 ? "" : "s"}</div>
        </div>
      </div>
      {settled.length > 0 && (
        <div style={{ marginTop: 12, fontSize: 12.5, color: theme.textDim, lineHeight: 1.6 }}>
          Settled: {settled.length} slips, staked <span className="kp-num">{peFmt(staked)}</span>, returned{" "}
          <span className="kp-num">{peFmt(returned)}</span>, net{" "}
          <span className="kp-num" style={{ color: net >= 0 ? theme.good : theme.bad }}>{peFmt(net)}</span>
          {staked > 0 && <> ({(net / staked * 100).toFixed(1)}%)</>}
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
            {Object.entries(bySize).sort().map(([k, r]) => (
              <span key={k}>{k}: {r.n}, <span className="kp-num" style={{ color: r.net >= 0 ? theme.good : theme.bad }}>{peFmt(r.net)}</span></span>
            ))}
          </div>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 14 }}>
        <PeButton small onClick={() => setMoneyKind(moneyKind === "deposit" ? "" : "deposit")}>Deposit</PeButton>
        <PeButton small onClick={() => setMoneyKind(moneyKind === "withdrawal" ? "" : "withdrawal")}>Withdraw</PeButton>
        <PeButton small onClick={onRefresh} disabled={busy}>Refresh</PeButton>
        <div style={{ flex: 1 }} />
        <PeButton small kind="danger" onClick={onDisconnect}>Disconnect</PeButton>
      </div>
      {moneyKind && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", marginTop: 12 }}>
          <PeField label={moneyKind === "deposit" ? "Deposit $" : "Withdraw $"}>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
              placeholder="35.00" style={{ ...peInputStyle(theme), width: 110 }} />
          </PeField>
          <PeField label="Note" grow>
            <input value={note} onChange={(e) => setNote(e.target.value)} style={peInputStyle(theme)} />
          </PeField>
          <PeButton kind="primary" disabled={!amountOk || busy}
            onClick={() => onMoney(moneyKind, amount, note, () => { setAmount(""); setNote(""); setMoneyKind(""); })}>
            Save
          </PeButton>
        </div>
      )}
      <div style={{ marginTop: 10, fontSize: 11, color: theme.textFaint }}>Saved to {repo}</div>
    </PeCard>
  );
}

/* ------------------------------------------------------------ leg editor */

function peBlankLeg(sport) {
  return { sport: sport || "cs2", player: "", team: "", opponent: "", stat: "", line: "", side: "over",
    maps: "", odds_type: "standard", note: "", outcome: "", actual: "" };
}

/** A leg as the form holds it -> the grade the ledger takes, or null. */
function peGradeOf(draft) {
  if (draft.actual !== "" && draft.actual !== null && draft.actual !== undefined
      && Number.isFinite(Number(draft.actual))) return { actual: Number(draft.actual) };
  if (draft.outcome === "dnp") return { dnp: true };
  if (draft.outcome) return { result: draft.outcome };
  return null;
}

/** What a form leg would grade to, for showing it as you type. */
function peDraftResult(draft) {
  const g = peGradeOf(draft);
  if (!g) return "pending";
  if (g.dnp) return "dnp";
  if (g.result) return g.result;
  try {
    return peGrade(peLeg({ ...draft, line: draft.line, maps: draft.maps || null, result: "pending" }), g.actual, false).result;
  } catch (e) { return "pending"; }
}

function PeLegEditor({ leg, index, onChange, onRemove, showResult, canRemove }) {
  const theme = useTheme();
  const set = (key) => (e) => onChange({ ...leg, [key]: e && e.target ? e.target.value : e });
  const esports = PE_ESPORTS.includes(leg.sport);
  const whole = leg.line !== "" && Number.isInteger(Number(leg.line));
  return (
    <div style={{ border: `1px solid ${theme.steelSoft}`, borderRadius: 10, padding: 10, marginBottom: 10,
      background: theme.graphiteLight }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: theme.textDim }}>Leg {index + 1}</span>
        {canRemove && <PeButton small kind="danger" onClick={onRemove}>Remove</PeButton>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <PeField label="Sport">
          <select value={leg.sport} onChange={set("sport")} style={{ ...peInputStyle(theme), width: 118 }}>
            {PE_SPORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </PeField>
        <PeField label="Player" grow>
          <input value={leg.player} onChange={set("player")} style={peInputStyle(theme)} autoCapitalize="off" />
        </PeField>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <PeField label="Team" grow>
          <input value={leg.team} onChange={set("team")} style={peInputStyle(theme)} />
        </PeField>
        <PeField label="Opponent" grow>
          <input value={leg.opponent} onChange={set("opponent")} style={peInputStyle(theme)} />
        </PeField>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8, alignItems: "flex-end" }}>
        <PeField label="Stat" grow>
          <input list="pe-stats" value={leg.stat} onChange={set("stat")} style={peInputStyle(theme)} autoCapitalize="off" />
        </PeField>
        <PeField label="Line">
          <input inputMode="decimal" value={leg.line} onChange={set("line")} style={{ ...peInputStyle(theme), width: 84 }} />
        </PeField>
        {esports && (
          <PeField label="Maps">
            <select value={leg.maps} onChange={set("maps")} style={{ ...peInputStyle(theme), width: 104 }}>
              <option value="">—</option>
              <option value="1">1 map</option>
              <option value="2">Maps 1-2</option>
              <option value="3">Maps 1-3</option>
            </select>
          </PeField>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: showResult ? 8 : 0 }}>
        <div style={{ flex: "1 1 160px" }}>
          <PeSegmented value={leg.side} onChange={(v) => onChange({ ...leg, side: v || leg.side })}
            options={[["over", "↑ More"], ["under", "↓ Less"]]} />
        </div>
        <select value={leg.odds_type} onChange={set("odds_type")} style={{ ...peInputStyle(theme), width: 120 }}>
          <option value="standard">Standard</option>
          <option value="goblin">Goblin</option>
          <option value="demon">Demon</option>
          <option value="promo">Promo</option>
        </select>
      </div>
      {whole && (
        <div style={{ fontSize: 11.5, color: theme.textDim, marginBottom: showResult ? 8 : 0 }}>
          Whole-number line: landing exactly {Number(leg.line)} pushes, and the slip pays as one leg smaller.
        </div>
      )}
      {showResult && (
        <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <PeField label="Actual">
            <input inputMode="decimal" value={leg.actual} placeholder="—"
              onChange={(e) => onChange({ ...leg, actual: e.target.value, outcome: "" })}
              style={{ ...peInputStyle(theme), width: 84 }} />
          </PeField>
          <div style={{ flex: 1 }}>
            <PeSegmented small value={leg.actual !== "" ? "" : leg.outcome}
              onChange={(v) => onChange({ ...leg, outcome: v, actual: "" })} options={PE_OUTCOMES} />
          </div>
          <PeResultBadge result={peDraftResult(leg)} />
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------- new-slip form */

function peDefaultMultiplier(mode, n) {
  return peTableMultiplier(null, mode, n, null) || "";
}

/** The form's fields -> peSlip fields. Throws PeError with what to fix. */
function peSlipFromForm(form) {
  const stake = peCents(form.stake);
  if (stake <= 0) throw new PeError("the stake has to be more than $0");
  const legs = form.legs.map((d, i) => {
    if (!String(d.player).trim()) throw new PeError(`leg ${i + 1} needs a player`);
    if (!String(d.stat).trim()) throw new PeError(`leg ${i + 1} needs a stat`);
    if (d.line === "" || !Number.isFinite(Number(d.line))) throw new PeError(`leg ${i + 1} needs a numeric line`);
    return {
      sport: d.sport, player: String(d.player).trim(), stat: String(d.stat).trim().toLowerCase(),
      line: Number(d.line), side: d.side, team: String(d.team).trim(), opponent: String(d.opponent).trim(),
      odds_type: d.odds_type || "standard", maps: d.maps === "" ? null : Number(d.maps),
      note: String(d.note || "").trim(),
    };
  });
  return { mode: form.mode, stake_cents: stake, placed_at: peFromLocalInput(form.placedAt),
    multiplier: peMultiplierText(form.multiplier), notes: String(form.notes || "").trim(), legs };
}

function PeSlipForm({ table, busy, onSubmit, onCancel }) {
  const theme = useTheme();
  const [form, setForm] = useState(() => ({
    finished: false, mode: "power", stake: "1", multiplier: "", placedAt: peLocalInput(),
    notes: "", payout: "", legs: [peBlankLeg("cs2"), peBlankLeg("cs2")],
  }));
  const [confirmRules, setConfirmRules] = useState(false);
  const set = (patch) => { setForm((f) => ({ ...f, ...patch })); setConfirmRules(false); };
  const setLeg = (i, leg) => set({ legs: form.legs.map((l, j) => (j === i ? leg : l)) });

  let fields = null, problems = [], invalid = null, estimate = null, estimateError = null;
  try {
    fields = peSlipFromForm(form);
    problems = peProblems(peSlip(fields));
  } catch (e) { invalid = e.message; }
  if (fields && form.finished) {
    try {
      const slip = peSlip(fields);
      slip.legs = slip.legs.map((leg, i) => {
        const g = peGradeOf(form.legs[i]);
        if (!g) return leg;
        if (g.dnp) return peGrade(leg, null, true);
        if (g.actual !== undefined) return peGrade(leg, g.actual, false);
        return { ...leg, result: g.result };
      });
      estimate = peSettlement(slip, table);
    } catch (e) { estimateError = e.message; }
  }
  const allGraded = form.legs.every((l) => peGradeOf(l));
  let payoutOk = !form.finished;
  if (form.finished) { try { peCents(form.payout); payoutOk = String(form.payout).trim() !== ""; } catch (e) { payoutOk = false; } }
  const ready = !invalid && (!form.finished || (allGraded && payoutOk));
  const defMult = peDefaultMultiplier(form.mode, form.legs.length);

  return (
    <PeCard>
      <datalist id="pe-stats">{PE_STATS.map((s) => <option key={s} value={s} />)}</datalist>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>Log a slip</div>
        <PeButton small onClick={onCancel}>Cancel</PeButton>
      </div>

      <div style={{ marginBottom: 12 }}>
        <PeSegmented value={form.finished ? "done" : "open"}
          onChange={(v) => set({ finished: v === "done" })}
          options={[["open", "Still open"], ["done", "Already finished"]]} />
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12, alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 150px" }}>
          <PeSegmented value={form.mode} onChange={(v) => set({ mode: v || form.mode })}
            options={[["power", "Power"], ["flex", "Flex"]]} />
        </div>
        <PeField label="Stake $">
          <input inputMode="decimal" value={form.stake} onChange={(e) => set({ stake: e.target.value })}
            style={{ ...peInputStyle(theme), width: 84 }} />
        </PeField>
        <PeField label="Multiplier">
          <input inputMode="decimal" value={form.multiplier} placeholder={defMult ? `${defMult}x` : "—"}
            onChange={(e) => set({ multiplier: e.target.value })} style={{ ...peInputStyle(theme), width: 92 }} />
        </PeField>
      </div>
      <div style={{ fontSize: 11.5, color: theme.textFaint, margin: "-4px 0 12px", lineHeight: 1.5 }}>
        Type the multiplier exactly as the slip shows it (6.5x, 3.8x boost…). Left blank, it's settled off the
        standard table{defMult ? ` (${defMult}x for this size)` : ""} and marked as an estimate.
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <PeField label="Placed at" grow>
          <input type="datetime-local" value={form.placedAt} onChange={(e) => set({ placedAt: e.target.value })}
            style={peInputStyle(theme)} />
        </PeField>
      </div>

      {form.legs.map((leg, i) => (
        <PeLegEditor key={i} leg={leg} index={i} showResult={form.finished} canRemove={form.legs.length > 2}
          onChange={(l) => setLeg(i, l)} onRemove={() => set({ legs: form.legs.filter((_, j) => j !== i) })} />
      ))}
      {form.legs.length < 6 && (
        <div style={{ marginBottom: 12 }}>
          <PeButton small onClick={() => set({ legs: [...form.legs, peBlankLeg(form.legs[form.legs.length - 1].sport)] })}>
            + Add leg
          </PeButton>
        </div>
      )}

      <PeField label="Notes" hint="Anything worth remembering — a promo, a boost, a Predict entry.">
        <input value={form.notes} onChange={(e) => set({ notes: e.target.value })} style={peInputStyle(theme)} />
      </PeField>

      {form.finished && (
        <div style={{ marginTop: 12 }}>
          <PeField label="What it paid $" hint={estimate
            ? `Expected ${peFmt(estimate.payout_cents)} (${PE_STATUS_LABEL[estimate.status] || estimate.status})${estimate.estimated ? ", estimated" : ""}. Enter what actually landed, 0 if it lost.`
            : estimateError && allGraded ? estimateError : "Enter what actually landed, 0 if it lost."}>
            <div style={{ display: "flex", gap: 8 }}>
              <input inputMode="decimal" value={form.payout} onChange={(e) => set({ payout: e.target.value })}
                style={{ ...peInputStyle(theme), width: 120 }} />
              {estimate && (
                <PeButton small onClick={() => set({ payout: (estimate.payout_cents / 100).toFixed(2) })}>
                  Use {peFmt(estimate.payout_cents)}
                </PeButton>
              )}
            </div>
          </PeField>
        </div>
      )}

      {invalid && <div style={{ color: theme.textDim, fontSize: 12.5, marginTop: 12 }}>To save: {invalid}.</div>}
      {!invalid && problems.length > 0 && (
        <div style={{ color: theme.textDim, fontSize: 12.5, marginTop: 12, lineHeight: 1.5,
          borderLeft: `2px solid ${theme.bad}88`, paddingLeft: 10 }}>
          This breaks a PrizePicks rule as entered:
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          If PrizePicks accepted it anyway (a Predict entry, a fee adjusted to $0.98…), log it as it is.
        </div>
      )}
      <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
        <PeButton kind="primary" disabled={!ready || busy}
          onClick={() => {
            if (problems.length && !confirmRules) { setConfirmRules(true); return; }
            onSubmit({ fields, finished: form.finished, grades: form.legs.map(peGradeOf), payout: form.payout });
          }}>
          {busy ? "Saving…" : problems.length && confirmRules ? "Tap again to log it anyway"
            : form.finished ? "Log finished slip" : "Log open slip"}
        </PeButton>
      </div>
    </PeCard>
  );
}

/* ----------------------------------------------------------- open slips */

/* What each open leg actually did, from the scrapers' own graded record.

   A port of scripts/propedge/autograde.py, rule for rule: the same game,
   player, stat, map window and line is the same prop; narrowed to the
   slip's day when that leaves anything; and refused -- null -- when the
   rows that match disagree, because grading a Tuesday slip off Wednesday's
   number is worse than leaving it pending. A "MAP 2" row never grades a
   leg, which does not record its map and is a map-1 line in practice.

   Returns one {actual, date} or null per leg. Only a SUGGESTION: the slip
   card fills its boxes with it and the person still presses Save. */
const PE_AUTO_GRADED = ["cs2", "lol", "valorant"];
function peSuggestedActuals(slip, graded) {
  const key = (game, player, stat, maps, line) =>
    `${String(game).toLowerCase()}|${String(player).trim().toLowerCase()}|${String(stat).toLowerCase()}|${maps === null || maps === undefined ? "" : Number(maps)}|${Number(line)}`;
  const index = new Map();
  for (const r of graded || []) {
    if ((r.map || 1) !== 1) continue;
    const k = key(r.game, r.player, r.stat, r.maps, r.line);
    if (!index.has(k)) index.set(k, []);
    index.get(k).push(r);
  }
  return (slip.legs || []).map((leg) => {
    if (!PE_AUTO_GRADED.includes(leg.sport) || leg.result !== "pending"
        || (leg.actual !== null && leg.actual !== undefined)) return null;
    let rows = index.get(key(leg.sport, leg.player, leg.stat, leg.maps, leg.line)) || [];
    const day = String(leg.start_time || slip.placed_at || "").slice(0, 10);
    if (day) {
      const narrowed = rows.filter((r) => String(r.match_date || "").slice(0, 10) === day
        || String(r.start_time || "").slice(0, 10) === day);
      if (narrowed.length) rows = narrowed;
    }
    const actuals = [...new Set(rows.map((r) => r.actual).filter((a) => typeof a === "number"))];
    return actuals.length === 1 ? { actual: actuals[0], date: String(rows[0].match_date || "").slice(0, 10) } : null;
  });
}

function PeOpenSlip({ slip, table, busy, onSave, onSettle, onRemove, gradedResults }) {
  const theme = useTheme();
  const suggestions = useMemo(() => peSuggestedActuals(slip, gradedResults), [slip, gradedResults]);
  const [drafts, setDrafts] = useState(() => slip.legs.map((l) => ({
    actual: l.actual === null || l.actual === undefined ? "" : String(l.actual),
    outcome: l.result !== "pending" && (l.actual === null || l.actual === undefined) ? l.result : "",
  })));
  const [payout, setPayout] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const grades = drafts.map(peGradeOf);
  const graded = slip.legs.map((leg, i) => {
    const g = grades[i];
    if (!g) return leg;
    if (g.dnp) return peGrade(leg, null, true);
    if (g.actual !== undefined) return peGrade(leg, g.actual, false);
    return { ...leg, result: g.result };
  });
  const allDone = graded.every((l) => l.result !== "pending");
  let estimate = null, estimateError = null;
  if (allDone) { try { estimate = peSettlement({ ...slip, legs: graded }, table); } catch (e) { estimateError = e.message; } }
  let payoutOk = false;
  try { payoutOk = String(payout).trim() !== "" && peCents(payout) >= 0; } catch (e) { payoutOk = false; }
  const changed = graded.some((l, i) => l.result !== slip.legs[i].result || l.actual !== slip.legs[i].actual);
  // Suggestions for legs whose boxes are still empty; filling never
  // overwrites something typed.
  const fillable = suggestions.map((sg, i) => (sg && drafts[i].actual === "" && !drafts[i].outcome ? sg : null));
  const fillCount = fillable.filter(Boolean).length;

  return (
    <PeCard>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <div style={{ fontWeight: 700 }}>
          {slip.legs.length}-pick {slip.mode} · <span className="kp-num">{peFmt(slip.stake_cents)}</span>
          {slip.multiplier && <> · {slip.multiplier}x</>}
        </div>
        <div style={{ fontSize: 12, color: theme.textFaint }}>{peWhen(slip.placed_at)}</div>
      </div>
      {slip.notes && <div style={{ fontSize: 12, color: theme.textDim, marginTop: 4 }}>{slip.notes}</div>}
      <div style={{ marginTop: 10 }}>
        {slip.legs.map((leg, i) => (
          <div key={i} className="kp-row" style={{ padding: "8px 0" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
              <div style={{ fontSize: 13.5, minWidth: 0 }}>
                <strong>{leg.player}</strong>{" "}
                <span style={{ color: theme.textDim }}>
                  {leg.side === "over" ? "↑" : "↓"} {leg.line} {leg.stat}
                  {leg.maps ? ` · ${mapWindowLabel(Number(leg.maps))}` : ""}{leg.odds_type !== "standard" ? ` · ${leg.odds_type}` : ""}
                </span>
              </div>
              <PeResultBadge result={graded[i].result} />
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
              <input inputMode="decimal" value={drafts[i].actual} placeholder="actual"
                onChange={(e) => setDrafts(drafts.map((d, j) => (j === i ? { actual: e.target.value, outcome: "" } : d)))}
                style={{ ...peInputStyle(theme), width: 84, padding: "6px 8px" }} />
              <PeSegmented small value={drafts[i].actual !== "" ? "" : drafts[i].outcome}
                onChange={(v) => setDrafts(drafts.map((d, j) => (j === i ? { actual: "", outcome: v } : d)))}
                options={PE_OUTCOMES} />
            </div>
          </div>
        ))}
      </div>
      {fillCount > 0 && (
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
          fontSize: 12.5, color: theme.textDim }}>
          <PeButton small onClick={() => setDrafts(drafts.map((d, i) => (fillable[i]
            ? { actual: String(fillable[i].actual), outcome: "" } : d)))}>
            Fill {fillCount} result{fillCount === 1 ? "" : "s"} from the graded lines
          </PeButton>
          <span>{fillable.map((sg, i) => sg && `${slip.legs[i].player} ${sg.actual}`).filter(Boolean).join(" · ")}</span>
        </div>
      )}
      {allDone && (
        <div style={{ marginTop: 10 }}>
          <PeField label="What it paid $" hint={estimate
            ? `Expected ${peFmt(estimate.payout_cents)} (${PE_STATUS_LABEL[estimate.status] || estimate.status})${estimate.estimated ? ", estimated" : ""}. Enter what actually landed.`
            : estimateError || ""}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input inputMode="decimal" value={payout} onChange={(e) => setPayout(e.target.value)}
                style={{ ...peInputStyle(theme), width: 110 }} />
              {estimate && <PeButton small onClick={() => setPayout((estimate.payout_cents / 100).toFixed(2))}>Use {peFmt(estimate.payout_cents)}</PeButton>}
            </div>
          </PeField>
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
        {allDone
          ? <PeButton kind="primary" disabled={!payoutOk || busy} onClick={() => onSettle(slip.id, grades, payout)}>Settle</PeButton>
          : <PeButton disabled={!changed || busy} onClick={() => onSave(slip.id, grades)}>Save results so far</PeButton>}
        <div style={{ flex: 1 }} />
        <PeButton small kind="danger" disabled={busy}
          onClick={() => { if (confirmRemove) onRemove(slip.id); else setConfirmRemove(true); }}>
          {confirmRemove ? "Tap again to remove" : "Remove"}
        </PeButton>
      </div>
    </PeCard>
  );
}

/* ----------------------------------------------------------- history */

function PeSettledList({ store, busy, onRemove }) {
  const theme = useTheme();
  const [open, setOpen] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const settled = (store.slips || []).filter((s) => s.status !== "pending")
    .sort((a, b) => peInstant(b.placed_at) - peInstant(a.placed_at)).slice(0, 30);
  if (!settled.length) return null;
  return (
    <PeCard>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>Settled</div>
      {settled.map((s) => {
        const net = Number(s.payout_cents || 0) - Number(s.stake_cents);
        const color = s.status === "won" ? theme.good : s.status === "lost" ? theme.bad : theme.textDim;
        return (
          <div key={s.id} className="kp-row" style={{ padding: "8px 0" }}>
            <div role="button" tabIndex={0} className="kp-clickable" onClick={() => setOpen(open === s.id ? null : s.id)}
              onKeyDown={(e) => { if (e.key === "Enter") setOpen(open === s.id ? null : s.id); }}
              style={{ display: "flex", justifyContent: "space-between", gap: 8, cursor: "pointer", fontSize: 13.5 }}>
              <span>
                <span style={{ color: theme.textFaint }}>{peWhen(s.placed_at)}</span>{" · "}
                {s.legs.length}-pick {s.mode} {peFmt(s.stake_cents)}
              </span>
              <span>
                <span style={{ color }}>{PE_STATUS_LABEL[s.status] || s.status}</span>{" "}
                <span className="kp-num" style={{ color: net >= 0 ? theme.good : theme.bad }}>{net >= 0 ? "+" : ""}{peFmt(net)}</span>
              </span>
            </div>
            {open === s.id && (
              <div style={{ marginTop: 6, paddingLeft: 8 }}>
                {s.legs.map((l, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, color: theme.textDim, padding: "2px 0" }}>
                    <span>{l.player} {l.side === "over" ? "↑" : "↓"} {l.line} {l.stat}{l.actual !== null && l.actual !== undefined ? ` → ${l.actual}` : ""}</span>
                    <PeResultBadge result={l.result} />
                  </div>
                ))}
                {s.notes && <div style={{ fontSize: 12, color: theme.textFaint, marginTop: 4 }}>{s.notes}</div>}
                <div style={{ marginTop: 6 }}>
                  <PeButton small kind="danger" disabled={busy}
                    onClick={() => { if (confirm === s.id) onRemove(s.id); else setConfirm(s.id); }}>
                    {confirm === s.id ? "Tap again: remove slip and its money" : "Remove (entered by mistake)"}
                  </PeButton>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </PeCard>
  );
}

function PeLedgerList({ store }) {
  const theme = useTheme();
  const rows = peHistory(store).slice(-12).reverse();
  if (!rows.length) return null;
  return (
    <PeCard>
      <div style={{ fontWeight: 700, marginBottom: 8 }}>Money in and out</div>
      {rows.map(([e, running]) => {
        const signed = peSigned(e);
        return (
          <div key={e.id} className="kp-row" style={{ display: "flex", gap: 8, padding: "6px 0", fontSize: 12.5, alignItems: "baseline" }}>
            <span style={{ color: theme.textFaint, flex: "1 1 auto", minWidth: 0, overflow: "hidden",
              textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{peWhen(e.at)}</span>
            <span style={{ flex: "0 0 66px", color: theme.textDim }}>{e.kind}</span>
            <span className="kp-num" style={{ flex: "0 0 66px", textAlign: "right", color: signed >= 0 ? theme.good : theme.text }}>
              {signed >= 0 ? "+" : ""}{peFmt(signed)}
            </span>
            <span className="kp-num" style={{ flex: "0 0 66px", textAlign: "right", color: theme.textDim }}>{peFmt(running)}</span>
          </div>
        );
      })}
    </PeCard>
  );
}

/* --------------------------------------------------------- the tracker */

function TrackerPage({ isDesktop, onHome }) {
  const theme = useTheme();
  const [token, setToken] = useState(() => loadStored("pe.token", ""));
  const [repo, setRepo] = useState(() => loadStored("pe.repo", PE_REPO_DEFAULT));
  const [store, setStore] = useState(null);
  // Starts true when there is a token, so the first paint says "Opening…"
  // rather than flashing "Couldn't open the store" before the fetch begins.
  const [loading, setLoading] = useState(() => !!token);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [adding, setAdding] = useState(false);
  // The public graded record, for filling in esports results.
  const results = useGradedResults();

  const load = async (tk, rp) => {
    setLoading(true); setError(null);
    try {
      const { store: s } = await peFetchStore(tk, rp);
      setStore(s);
      saveStored("pe.lastSeen", { balance: peBalance(s), open: pePending(s).length, at: peNow() });
      return true;
    } catch (e) {
      setError(e.message); return false;
    } finally { setLoading(false); }
  };
  useEffect(() => { if (token) load(token, repo); }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  const connect = async (tk, rp) => {
    if (await load(tk, rp)) {
      saveStored("pe.token", tk); saveStored("pe.repo", rp);
      setToken(tk); setRepo(rp);
    }
  };
  const disconnect = () => {
    try { window.localStorage.removeItem("pe.token"); } catch (e) { /* storage disabled */ }
    setToken(""); setStore(null); setError(null);
  };

  const commit = async (op, message, success) => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const out = await peCommit(token, repo, op, message);
      setStore(out.store);
      saveStored("pe.lastSeen", { balance: peBalance(out.store), open: pePending(out.store).length, at: peNow() });
      setNotice(typeof success === "function" ? success(out.result, out.store) : success);
      return true;
    } catch (e) {
      setError(e.message); return false;
    } finally { setBusy(false); }
  };

  const logSlip = async ({ fields, finished, grades, payout }) => {
    const ok = await commit((s) => {
      const slip = pePlace(s, fields, true);
      if (finished) {
        peGradeLegs(s, slip.id, grades);
        return { slip, got: peSettle(s, slip.id, payout) };
      }
      return { slip };
    }, finished ? "propedge app: log a finished slip" : "propedge app: place a slip",
    (r) => r.got ? `Logged and settled: ${PE_STATUS_LABEL[r.got.status] || r.got.status}, paid ${peFmt(r.got.payout_cents)}.`
                 : `Logged. ${peFmt(r.slip.stake_cents)} staked.`);
    if (ok) setAdding(false);
  };

  return (
    <div style={{ maxWidth: 640, margin: "0 auto", padding: isDesktop ? "32px 24px 60px" : "18px 16px 56px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
        <PeButton small onClick={onHome}>← Menu</PeButton>
        <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 10.5, letterSpacing: 2,
          color: theme.accent, fontWeight: 600 }}>
          <Reticle size={13} color={theme.accent} active />
          TRACKER
        </div>
      </div>
      <h1 style={{ fontSize: isDesktop ? 26 : 21, fontWeight: 600, margin: "0 0 14px",
        fontFamily: "'Sora', sans-serif", letterSpacing: -0.2 }}>Slips & bankroll</h1>

      {notice && (
        <div style={{ background: theme.good + "18", border: `1px solid ${theme.good}55`, color: theme.text,
          borderRadius: 10, padding: "10px 12px", marginBottom: 14, fontSize: 13.5 }}>{notice}</div>
      )}
      {error && token && (
        <div style={{ background: theme.bad + "18", border: `1px solid ${theme.bad}55`, color: theme.text,
          borderRadius: 10, padding: "10px 12px", marginBottom: 14, fontSize: 13.5 }}>{error}</div>
      )}

      {!token ? (
        <PeConnect busy={loading} error={error} onConnect={connect} />
      ) : !store ? (
        <PeCard>
          <div style={{ color: theme.textDim, fontSize: 14 }}>{loading ? `Opening ${repo}…` : "Couldn't open the store."}</div>
          {!loading && (
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <PeButton onClick={() => load(token, repo)}>Try again</PeButton>
              <PeButton kind="danger" onClick={disconnect}>Disconnect</PeButton>
            </div>
          )}
        </PeCard>
      ) : (
        <>
          <PeSummary store={store} repo={repo} busy={busy || loading} onDisconnect={disconnect}
            onRefresh={() => load(token, repo)}
            onMoney={async (kind, amount, note, done) => {
              const ok = await commit((s) => peMoney(s, kind, amount, note),
                `propedge app: ${kind} ${peFmt(peCents(amount))}`, `${kind === "deposit" ? "Deposited" : "Withdrew"} ${peFmt(peCents(amount))}.`);
              if (ok) done();
            }} />

          {adding ? (
            <PeSlipForm table={store.payout_table} busy={busy} onCancel={() => setAdding(false)} onSubmit={logSlip} />
          ) : (
            <div style={{ marginBottom: 14 }}>
              <PeButton kind="primary" onClick={() => { setAdding(true); setNotice(null); }}>+ Log a slip</PeButton>
            </div>
          )}

          {pePending(store).sort((a, b) => peInstant(b.placed_at) - peInstant(a.placed_at)).map((slip) => (
            <PeOpenSlip key={`${slip.id}:${slip.legs.map((l) => l.result).join(",")}`} slip={slip}
              table={store.payout_table} busy={busy} gradedResults={results && results.graded}
              onSave={(id, grades) => commit((s) => peGradeLegs(s, id, grades),
                `propedge app: grade ${id}`, "Results saved.")}
              onSettle={(id, grades, payout) => commit((s) => { peGradeLegs(s, id, grades); return peSettle(s, id, payout); },
                `propedge app: settle ${id}`,
                (got) => `Settled: ${PE_STATUS_LABEL[got.status] || got.status}, paid ${peFmt(got.payout_cents)}.`)}
              onRemove={(id) => commit((s) => peRemoveSlip(s, id), `propedge app: remove ${id}`, "Slip removed.")} />
          ))}

          <PeSettledList store={store} busy={busy}
            onRemove={(id) => commit((s) => peRemoveSlip(s, id), `propedge app: remove ${id}`, "Slip removed.")} />
          <PeLedgerList store={store} />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ main menu */

/* The international events on now, for the menu: each one's state and its
   next matchup with both sides drawn. From schedule.json, which is ~20KB --
   the menu must not pull the multi-megabyte data files just to say what is
   on. Live first, then the soonest to start; finished events are left out. */
function menuEvents(schedule, now = Date.now()) {
  const out = [];
  for (const [key, ev] of Object.entries((schedule && schedule.events) || {})) {
    const matches = (ev.stages || []).flatMap((st) => (st.sections || []).flatMap((sec) =>
      (sec.matches || []).map((m) => ({ ...m, stage: st.name }))));
    if (!matches.length) continue;
    const done = matches.filter((m) => m.state === "completed").length;
    if (done === matches.length) continue;
    const named = (t) => t && t.name && t.name !== "TBD";
    const next = matches
      .filter((m) => m.state !== "completed" && (m.teams || []).every(named) && Date.parse(m.start) >= now - 3 * 3600e3)
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0] || null;
    const first = matches.map((m) => Date.parse(m.start)).filter(Number.isFinite).sort((a, b) => a - b)[0];
    const live = done > 0 || matches.some((m) => m.state === "inProgress") || (first && first <= now);
    out.push({ key, name: ev.name || key, live, done, total: matches.length, first: first || null, next });
  }
  return out.sort((a, b) => (b.live - a.live) || ((a.first || 0) - (b.first || 0)));
}

function MenuEvents({ go, isDesktop }) {
  const theme = useTheme();
  const [schedule, setSchedule] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch(DATA_URL_SCHEDULE, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null)).then((d) => { if (alive) setSchedule(d); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const events = menuEvents(schedule);
  if (!events.length) return null;
  const when = (t) => new Date(t).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div style={{ display: "grid", gridTemplateColumns: isDesktop ? "repeat(auto-fit, minmax(300px, 1fr))" : "1fr", gap: 12, marginBottom: 14 }}>
      {events.map((e) => (
        <div key={e.key} role="button" tabIndex={0} className="kp-clickable"
          onClick={() => go(`projections?game=lol&region=${encodeURIComponent(e.key)}&tab=event`)}
          onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(`projections?game=lol&region=${encodeURIComponent(e.key)}&tab=event`); } }}
          style={{ cursor: "pointer", position: "relative", overflow: "hidden",
            background: e.live ? `radial-gradient(140% 120% at 0% 0%, ${theme.accent}22, transparent 55%), ${theme.graphite}` : theme.graphite,
            border: `1px solid ${e.live ? theme.accentBorder : theme.steel}`,
            ...cardShape(theme), ...elevation(), padding: "16px 18px",
            display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span className="kp-chip" style={{ background: e.live ? theme.grad : "transparent", color: e.live ? theme.onAccent : theme.textDim,
              border: e.live ? "none" : `1px solid ${theme.steel}`, fontSize: 10.5, fontWeight: 800, letterSpacing: 0.6, gap: 6,
              textTransform: "uppercase", padding: e.live ? "4px 10px" : "3px 9px" }}>
              {e.live && <span className="kp-live-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: theme.onAccent }} />}
              {e.live ? "Live now" : `Starts ${new Date(e.first).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}
            </span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: theme.accent, fontWeight: 700 }}>
              <Icon name="bracket" size={14} color={theme.accent} /> Bracket
            </span>
          </div>
          <div style={{ fontFamily: "'Sora', sans-serif", fontSize: 22, fontWeight: 800, letterSpacing: -0.5 }}>{e.name}</div>
          <div style={{ fontSize: 12.5, color: theme.textDim, lineHeight: 1.5 }}>
            {e.next
              ? <>Next: <strong style={{ color: theme.text }}>{e.next.teams[0].name} vs {e.next.teams[1].name}</strong><br />{e.next.stage}{e.next.best_of ? ` · Bo${e.next.best_of}` : ""} · {when(e.next.start)}</>
              : `${e.done} of ${e.total} matches played · next matchups not drawn yet`}
          </div>
        </div>
      ))}
    </div>
  );
}

/* How fresh the posted lines are, for the menu: "84 open lines, saved 2h
   ago" or "saved Wed, Oct 7 -- every line has started". The Edges and
   Parlays tabs are empty without a fresh board, and nothing said so before
   you went looking. */
function useBoardStatus() {
  const [board, setBoard] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch(DATA_URL_PROPS, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive) setBoard(d); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!board || !board.props) return null;
  let open = 0;
  for (const players of Object.values(board.props)) for (const rows of Object.values(players || {}))
    for (const row of rows || []) if (propIsLive(row)) open++;
  const age = propsAgeMinutes(board);
  return { open, age, saved: board.fetched_at };
}

function MainMenu({ isDesktop, go }) {
  const theme = useTheme();
  const board = useBoardStatus();
  const news = useNews();
  const card = (key, icon, title, body, extra) => (
    <div role="button" tabIndex={0} className="kp-clickable kp-tile" onClick={() => go(key)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(key); } }}
      style={{ cursor: "pointer", position: "relative", overflow: "hidden", background: theme.graphite, border: `1px solid ${theme.steel}`,
        ...cardShape(theme), ...elevation(), padding: isDesktop ? "24px 24px 22px" : "20px", flex: "1 1 280px",
        display: "flex", flexDirection: "column", minHeight: isDesktop ? 220 : 0 }}>
      {/* Oversized ghost of the tile's glyph: texture, not information. */}
      <Icon name={icon} size={180} stroke={0.8} color={theme.accent}
        style={{ position: "absolute", right: -36, bottom: -44, opacity: 0.08, pointerEvents: "none" }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
        <span style={{ width: 46, height: 46, borderRadius: 14, display: "grid", placeItems: "center",
          background: theme.grad, boxShadow: `0 10px 26px -10px ${theme.accent}` }}>
          <Icon name={icon} size={22} stroke={2} color={theme.onAccent} />
        </span>
        <span className="kp-arrow" style={{ width: 36, height: 36, borderRadius: "50%", display: "grid", placeItems: "center",
          border: `1px solid ${theme.steel}`, background: theme.graphiteLight }}>
          <Icon name="arrow" size={16} color={theme.text} />
        </span>
      </div>
      <div style={{ fontFamily: "'Sora', sans-serif", fontSize: 24, fontWeight: 800, letterSpacing: -0.6, marginBottom: 8 }}>{title}</div>
      <div style={{ fontSize: 13.5, color: theme.textDim, lineHeight: 1.6, maxWidth: 360 }}>{body}</div>
      <div style={{ marginTop: "auto" }}>{extra}</div>
    </div>
  );
  const stat = (value, label, tone) => (
    <div style={{ marginTop: 18, display: "inline-flex", alignItems: "baseline", gap: 8, padding: "7px 12px", borderRadius: 999,
      background: theme.void, border: `1px solid ${theme.steelSoft}`, fontSize: 12, color: tone || theme.textDim }}>
      {value != null && <span className="kp-num" style={{ fontSize: 15, fontWeight: 800, ...gradText(theme) }}>{value}</span>}
      {label}
    </div>
  );
  return (
    <div style={{ maxWidth: 980, margin: "0 auto", padding: isDesktop ? "72px 28px 64px" : "32px 16px 56px" }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11, letterSpacing: 2.4,
        color: theme.accent, fontWeight: 800, padding: "6px 12px 6px 10px", borderRadius: 999,
        background: theme.accentSoft, border: `1px solid ${theme.accentBorder}`, marginBottom: 20 }}>
        <Reticle size={13} color={theme.accent} active />
        PROPEDGE
      </div>
      <h1 style={{ fontFamily: "'Sora', sans-serif", fontSize: isDesktop ? 64 : 40, fontWeight: 800,
        margin: "0 0 14px", letterSpacing: isDesktop ? -2.4 : -1.4, lineHeight: 1.0 }}>
        Find the <span style={gradText(theme)}>edge</span>.<br />Skip the noise.
      </h1>
      <p style={{ fontSize: isDesktop ? 16 : 14.5, color: theme.textDim, lineHeight: 1.6, maxWidth: 560, margin: "0 0 22px" }}>
        Backtested kill, death and assist projections for League of Legends, Valorant and Counter-Strike 2, measured against the line.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: isDesktop ? 40 : 28 }}>
        {GAME_LIST.map((id) => {
          const g = GAME_ACCENTS[id];
          return (
            <button key={id} type="button" className="kp-btn" onClick={() => go(`projections?game=${id}`)}
              style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "7px 14px 7px 8px", borderRadius: 999, cursor: "pointer",
                background: theme.graphite, border: `1px solid ${theme.steel}`, color: theme.text,
                fontSize: 13, fontWeight: 600, fontFamily: "'Inter', sans-serif" }}>
              <span style={{ width: 24, height: 24, borderRadius: 8, display: "grid", placeItems: "center",
                background: `linear-gradient(135deg, ${g.accent}, ${g.accent2})` }}>
                <Icon name={id} size={14} stroke={2.2} color={theme.onAccent} />
              </span>
              {GAMES[id].label}
            </button>
          );
        })}
      </div>
      <MenuEvents go={go} isDesktop={isDesktop} />
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
        {card("projections", "target", "Projections",
          "Model projections, edges and parlays for LoL, Valorant and CS2, with the benchmark against the line.",
          board ? (board.open
            ? stat(board.open, <>open lines · board {ageLabel(board.age) || "just saved"}</>)
            : stat(null, <>Board saved {peWhen(board.saved)} — every line on it has started. Upload a fresh one for edges and parlays.</>, theme.bad)
          ) : null)}
        {card("news", "news", "News",
          "Roster moves, stand-ins, illness and patches for every team we track, graded for whether they help or hurt.",
          news && news.items ? stat(
            news.items.filter((i) => Date.parse(i.published || "") > Date.now() - 7 * 864e5).length,
            <>items this week · {newsWatchList(news.signals, "all").length} team(s) on the watch list</>
          ) : null)}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- news

   Every game's news in one place, from free feeds, kept only when it names
   a team or player this app tracks (scripts/scrape_news.py, every three
   hours). Each item is graded by named rules -- a stand-in, an illness or
   a visa problem is a negative for the team it names, a return a positive
   -- and shows which rules fired, so a grade can always be checked.

   Not used by the projections. The grades are being collected so that,
   once there are enough, whether a negative item predicts a miss can be
   measured before anything acts on it. */
const NEWS_GAMES = { lol: "LoL", valorant: "Valorant", cs2: "CS2", dota2: "Dota 2" };

// One fetch per page load, shared: every fixture card asks for it.
let newsRequest = null;
function useNews() {
  const [payload, setPayload] = useState(undefined);
  useEffect(() => {
    let live = true;
    if (!newsRequest) {
      newsRequest = fetch(DATA_URL_NEWS, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
    }
    newsRequest.then((data) => { if (live) setPayload(data); });
    return () => { live = false; };
  }, []);
  return payload;
}

/* A team's net-negative news this week, as a chip for its fixture card. */
function NewsFlag({ game, team }) {
  const theme = useTheme();
  const news = useNews();
  const s = news && news.signals && news.signals[game] && news.signals[game][team];
  if (!s || s.score >= 0) return null;
  return (
    <span title={`News this week for ${team}: ${s.rules.join(", ")} (${s.items} item${s.items === 1 ? "" : "s"}). See the News page.`}
      style={{ fontSize: 10.5, fontWeight: 600, padding: "1px 6px", borderRadius: 999,
        background: theme.bad + "1c", color: theme.bad, whiteSpace: "nowrap" }}>
      news {s.score}
    </span>
  );
}

function newsAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 60) return `${min}m ago`;
  if (min < 48 * 60) return `${Math.round(min / 60)}h ago`;
  return `${Math.round(min / 1440)}d ago`;
}

/* Items for the chosen game and grade, newest first. */
function filterNews(items, game, grade) {
  return (items || []).filter((it) => (game === "all" || it.game === game)
    && (grade === "all" || it.grade === grade));
}

/* Teams with a net-negative week of news, worst first. */
function newsWatchList(signals, game) {
  const out = [];
  for (const [g, teams] of Object.entries(signals || {})) {
    if (game !== "all" && g !== game) continue;
    for (const [team, s] of Object.entries(teams)) if (s.score < 0) out.push({ game: g, team, ...s });
  }
  return out.sort((a, b) => a.score - b.score || b.items - a.items);
}

function NewsPage({ isDesktop, onHome }) {
  const theme = useTheme();
  const payload = useNews();
  const [game, setGame] = useState(() => loadStored("news.game", "all"));
  const [grade, setGrade] = useState("all");
  const pick = (g) => { setGame(g); saveStored("news.game", g); };
  const items = payload ? filterNews(payload.items, game, grade) : [];
  const watch = payload ? newsWatchList(payload.signals, game) : [];
  const tone = (g) => (g === "negative" ? theme.bad : g === "positive" ? theme.good : theme.textFaint);
  // Segmented control: one track, the active option filled.
  const seg = (options, value, onPick, label) => (
    <div role="group" aria-label={label} className="kp-dayscroll" style={{ display: "inline-flex", gap: 2, padding: 4, borderRadius: 14,
      background: `${theme.graphite}d9`, border: `1px solid ${theme.steel}`, maxWidth: "100%", overflowX: "auto" }}>
      {options.map(([id, text, icon, dot]) => {
        const on = value === id;
        return (
          <button key={id} type="button" className="kp-btn" aria-pressed={on} onClick={() => onPick(id)}
            style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 7, whiteSpace: "nowrap",
              borderRadius: 10, padding: "7px 13px", fontSize: 12.5, fontWeight: 700, fontFamily: "'Inter', sans-serif",
              border: "none", background: on ? theme.grad : "transparent", color: on ? theme.onAccent : theme.textDim,
              boxShadow: on ? `0 6px 18px -8px ${theme.accent}` : "none" }}>
            {icon && <Icon name={icon} size={14} stroke={2} color={on ? theme.onAccent : theme.textFaint} />}
            {dot && <span style={{ width: 7, height: 7, borderRadius: "50%", background: on ? theme.onAccent : dot }} />}
            {text}
          </button>
        );
      })}
    </div>
  );
  const tag = (text, color, title, key) => (
    <span key={key || text} title={title} style={{ fontSize: 11, fontWeight: 600, padding: "3px 9px", borderRadius: 999,
      background: (color || theme.textFaint) + "18", border: `1px solid ${(color || theme.textFaint)}30`,
      color: color || theme.textDim, whiteSpace: "nowrap" }}>{text}</span>
  );
  const card = { background: theme.graphite, border: `1px solid ${theme.steel}`, ...cardShape(theme), ...elevation() };
  const forGame = payload ? filterNews(payload.items, game, "all") : [];
  const counts = {
    all: forGame.length,
    negative: forGame.filter((i) => i.grade === "negative").length,
    positive: forGame.filter((i) => i.grade === "positive").length,
  };
  const gameIcon = (g, size = 34) => {
    const acc = GAME_ACCENTS[g];
    return (
      <span style={{ width: size, height: size, borderRadius: size * 0.32, flexShrink: 0, display: "grid", placeItems: "center",
        background: acc ? `linear-gradient(135deg, ${acc.accent}, ${acc.accent2})` : theme.graphiteLight }}>
        {acc && <Icon name={g} size={size * 0.5} stroke={2.2} color={theme.onAccent} />}
      </span>
    );
  };

  return (
    <div style={{ maxWidth: 880, margin: "0 auto", padding: isDesktop ? "40px 28px 64px" : "20px 16px 56px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: isDesktop ? 28 : 20 }}>
        <button type="button" className="kp-btn" onClick={onHome} title="Back to the menu" aria-label="Back to the menu"
          style={{ cursor: "pointer", background: theme.graphite, border: `1px solid ${theme.steel}`, borderRadius: 999,
            width: 34, height: 34, display: "grid", placeItems: "center", padding: 0 }}>
          <Icon name="back" size={16} color={theme.textDim} />
        </button>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 10.5, letterSpacing: 2.2,
          color: theme.accent, fontWeight: 800, padding: "5px 11px 5px 9px", borderRadius: 999,
          background: theme.accentSoft, border: `1px solid ${theme.accentBorder}` }}>
          <Icon name="news" size={13} color={theme.accent} stroke={2} />
          NEWS
        </div>
        {payload && payload.generated_at && (
          <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 7, fontSize: 11.5, color: theme.textDim,
            padding: "5px 11px", borderRadius: 999, background: theme.graphite, border: `1px solid ${theme.steel}` }}>
            <span className="kp-live-dot" style={{ width: 6, height: 6, borderRadius: "50%", background: theme.good, color: `${theme.good}88` }} />
            updated {newsAgo(payload.generated_at)}
          </span>
        )}
      </div>
      <h1 style={{ fontSize: isDesktop ? 48 : 32, fontWeight: 800, margin: "0 0 10px",
        fontFamily: "'Sora', sans-serif", letterSpacing: isDesktop ? -1.8 : -1, lineHeight: 1.02 }}>
        What changed this week<span style={gradText(theme)}>.</span>
      </h1>
      <p style={{ fontSize: isDesktop ? 15 : 14, color: theme.textDim, lineHeight: 1.6, margin: "0 0 22px", maxWidth: 560 }}>
        Roster moves, stand-ins, illness and patches for every team we track, graded for whether they help or hurt.
      </p>

      {payload && (
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${isDesktop ? 4 : 2}, 1fr)`, gap: 10, marginBottom: 20 }}>
          {[
            [counts.all, "stories", theme.text, "news"],
            [counts.negative, "negative", theme.bad, "pulse"],
            [counts.positive, "positive", theme.good, "check"],
            [watch.length, "on watch", theme.accent, "target"],
          ].map(([n, label, tone, icon]) => (
            <div key={label} style={{ ...card, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", flexShrink: 0,
                background: `${tone}18`, border: `1px solid ${tone}33` }}>
                <Icon name={icon} size={16} color={tone} stroke={2} />
              </span>
              <div>
                <div className="kp-num" style={{ fontSize: 22, fontWeight: 800, lineHeight: 1, color: tone }}>{n}</div>
                <div style={{ fontSize: 10, letterSpacing: 1.1, textTransform: "uppercase", color: theme.textFaint, fontWeight: 700, marginTop: 4 }}>{label}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginBottom: 20 }}>
        {seg([["all", "All games", "layers"], ...Object.entries(NEWS_GAMES).map(([id, label]) => [id, label, id])], game, pick, "Game")}
        {seg([["all", "Everything"], ["negative", "Negative", null, theme.bad], ["positive", "Positive", null, theme.good],
          ["neutral", "Noted", null, theme.textFaint]], grade, setGrade, "Grade")}
      </div>

      {payload === undefined && <div style={{ ...card, padding: 18, color: theme.textDim }}>Loading news…</div>}
      {payload === null && (
        <div style={{ ...card, padding: 18, color: theme.textDim, lineHeight: 1.6 }}>
          No news file yet. It is written by <code>scripts/scrape_news.py</code> every three hours; it appears after the first run.
        </div>
      )}

      {payload && watch.length > 0 && (
        <div style={{ ...card, padding: "16px 18px", marginBottom: 20,
          background: `radial-gradient(120% 140% at 0% 0%, ${theme.bad}14, transparent 55%), ${theme.graphite}` }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "'Sora', sans-serif", fontSize: 16, fontWeight: 800 }}>Watch list</span>
            <span style={{ fontSize: 12, color: theme.textFaint }}>net-negative news in the last 7 days</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fill, minmax(${isDesktop ? 180 : 150}px, 1fr))`, gap: 8 }}>
            {watch.slice(0, 16).map((w) => (
              <div key={`${w.game}|${w.team}`} title={`${NEWS_GAMES[w.game]}: ${w.items} item(s) — ${w.rules.join(", ")}`}
                style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 11px", borderRadius: 12,
                  background: theme.void, border: `1px solid ${theme.steelSoft}`, minWidth: 0 }}>
                {gameIcon(w.game, 26)}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{w.team}</div>
                  <div style={{ fontSize: 10.5, color: theme.textFaint }}>{w.items} item{w.items === 1 ? "" : "s"}</div>
                </div>
                <span className="kp-num" style={{ fontSize: 13, fontWeight: 800, color: theme.bad, padding: "2px 8px", borderRadius: 999,
                  background: `${theme.bad}1a` }}>{w.score}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {payload && !items.length && (
        <div style={{ ...card, padding: 18, color: theme.textDim }}>Nothing here for this filter.</div>
      )}
      {payload && items.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {items.map((it) => {
            const t = tone(it.grade);
            return (
              <div key={it.link} className="kp-news" style={{ ...card, display: "flex", gap: 14, padding: isDesktop ? "16px 18px" : "14px",
                position: "relative", overflow: "hidden",
                background: it.grade !== "neutral" ? `linear-gradient(90deg, ${t}12, transparent 35%), ${theme.graphite}` : theme.graphite }}>
                <div aria-hidden="true" style={{ position: "absolute", left: 0, top: 14, bottom: 14, width: 3, borderRadius: 3,
                  background: t, boxShadow: it.grade !== "neutral" ? `0 0 10px ${t}` : "none" }} />
                {gameIcon(it.game, isDesktop ? 38 : 32)}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 11.5, color: theme.textFaint, marginBottom: 5, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    <span style={{ fontWeight: 700, color: theme.textDim }}>{NEWS_GAMES[it.game] || it.game}</span>
                    <span aria-hidden="true">·</span><span>{it.source}</span>
                    {it.published && <><span aria-hidden="true">·</span><span>{newsAgo(it.published)}</span></>}
                  </div>
                  <a href={it.link} target="_blank" rel="noopener noreferrer"
                    style={{ color: theme.text, fontSize: isDesktop ? 16 : 15, fontWeight: 700, lineHeight: 1.4, textDecoration: "none",
                      fontFamily: "'Sora', sans-serif", letterSpacing: -0.2, overflowWrap: "anywhere" }}>{it.title}</a>
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 10 }}>
                    {(it.rules || []).map((r, i) => tag(r, it.grade === "neutral" ? null : t,
                      (it.reasons || [])[i], `r${r}`))}
                    {(it.teams || []).map((tm) => tag(tm, null, null, `t${tm}`))}
                    {(it.players || []).map((pl) => tag(pl.name, theme.accent, pl.team, `p${pl.name}`))}
                  </div>
                </div>
                {it.grade !== "neutral" && (
                  <div style={{ flexShrink: 0, textAlign: "center", alignSelf: "flex-start" }}>
                    <div className="kp-num" style={{ fontSize: 20, fontWeight: 800, color: t, lineHeight: 1 }}>
                      {it.score > 0 ? "+" : ""}{it.score}
                    </div>
                    <div style={{ fontSize: 9, letterSpacing: 1, textTransform: "uppercase", color: t, fontWeight: 700, marginTop: 4, opacity: 0.85 }}>
                      {it.grade}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div style={{ fontSize: 11.5, color: theme.textFaint, marginTop: 20, lineHeight: 1.65, padding: "12px 16px", borderRadius: 14,
        border: `1px dashed ${theme.steel}` }}>
        Grades come from fixed rules, not a reading of the article: a stand-in, illness, visa problem or suspension is
        −2 for the team it names, a benching or departure −1, a return +1; signings, coaching changes and patches are
        noted but not graded. The rules that fired are on each item — hover or tap one for what it means. Nothing here
        feeds the projections yet; once enough items are graded, whether a negative one predicts a miss will be
        measured first.
      </div>
    </div>
  );
}

/* -------------------------------------------------------- the app shell */

// The tracker is off the menu (unused) but still opens at #/tracker, and its
// store and the CLI are untouched.
const PE_ROUTES = ["menu", "projections", "news", "tracker"];
function peRouteFromHash() {
  const h = (typeof window !== "undefined" && window.location && window.location.hash || "").replace(/^#\/?/, "");
  const route = h.split("?")[0];
  return PE_ROUTES.includes(route) ? route : "menu";
}

/* "#/projections?game=lol&region=Worlds&tab=event" -> {game, region, tab}.
   How the menu's event card opens a bracket directly. */
function projectionsParamsFromHash() {
  const h = (typeof window !== "undefined" && window.location && window.location.hash) || "";
  const q = h.indexOf("?");
  if (q < 0) return {};
  const out = {};
  for (const part of h.slice(q + 1).split("&")) {
    const [k, v] = part.split("=");
    if (k && v !== undefined) out[decodeURIComponent(k)] = decodeURIComponent(v);
  }
  return out;
}

function AppShell() {
  const isDesktop = useIsDesktop();
  const [route, setRoute] = useState(peRouteFromHash);
  // The projections page fetches several megabytes on mount. Once visited it
  // stays mounted and is only hidden, so going to the tracker and back is
  // instant instead of a full reload.
  const [projectionsMounted, setProjectionsMounted] = useState(route === "projections");
  useEffect(() => {
    const onHash = () => setRoute(peRouteFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => { if (route === "projections") setProjectionsMounted(true); }, [route]);
  const go = (to) => {
    const target = to === "menu" ? "#/" : `#/${to}`;
    if (window.location.hash !== target) window.location.hash = target;
    else setRoute(to);
    try { window.scrollTo(0, 0); } catch (e) { /* not in a browser */ }
  };

  const accentOverride = loadStored("kp.accentOverride", null);
  const accent = accentOverride || GAME_ACCENTS.lol.accent;
  const theme = makeTheme(accent, accentOverride ? OVERRIDE_PARTNER : GAME_ACCENTS.lol.accent2,
    loadStored("kp.cornerStyle", "rounded"));
  const page = {
    minHeight: "100vh", color: theme.text, fontFamily: "'Inter', -apple-system, sans-serif",
    "--kp-accent-live": theme.accent,
    "--kp-accent2-live": theme.accent2,
    ...pageBackground(theme),
  };
  return (
    <>
      {projectionsMounted && (
        <div style={{ display: route === "projections" ? "block" : "none" }}>
          <KillProjector onHome={() => go("menu")} />
        </div>
      )}
      {route !== "projections" && (
        <ThemeContext.Provider value={theme}>
          <div style={page}>
            <style>{KP_STYLES}</style>
            {route === "tracker"
              ? <TrackerPage isDesktop={isDesktop} onHome={() => go("menu")} />
              : route === "news"
                ? <NewsPage isDesktop={isDesktop} onHome={() => go("menu")} />
                : <MainMenu isDesktop={isDesktop} go={go} />}
          </div>
        </ThemeContext.Provider>
      )}
    </>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<AppShell />);

} catch (err) {
  document.getElementById('root').innerHTML =
    '<div id="error-box">Render error: ' + err.message + '\n\n' + (err.stack || '') + '</div>';
}
