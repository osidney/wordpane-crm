export const publicBookingStyles = `
:root {
  font: 16px/1.5 system-ui, sans-serif;
  color: #162e25;
  background: #eef4f0;
  --accent: #116344;
  --border: #d7e5dd;
  --muted: #4d6459;
  --soft: #edf6f0;
}
* { box-sizing: border-box; }
body { margin: 0; padding: clamp(16px, 4vw, 56px) 16px; }
.layout { max-width: 56rem; margin: auto; display: grid; gap: 14px; }
.hero {
  padding: clamp(18px, 4vw, 32px);
  border: 1px solid var(--border);
  border-radius: 20px;
  background:
    repeating-radial-gradient(circle at 94% 28%, transparent 0 40px, #1163440d 41px 42px, transparent 43px 63px),
    linear-gradient(115deg, #fff, #e4f3e9);
}
.company { color: var(--accent); font-size: .875rem; font-weight: 650; margin: 0 0 5px; }
h1, h2, h3, h4, p { margin: 0; overflow-wrap: anywhere; }
h1 { font-size: clamp(1.45rem, 3.5vw, 2.2rem); line-height: 1.18; letter-spacing: -.035em; }
h2 { font-size: 1.15rem; letter-spacing: -.02em; }
.card { background: #fff; border: 1px solid var(--border); border-radius: 20px; box-shadow: 0 10px 32px #183a2c0a; }
.calendar { overflow: hidden; }
.calendar-top { padding: 20px 24px; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
.calendar-top p, .state p, .confirmation p { color: var(--muted); font-size: .875rem; margin-top: 4px; }
.week-nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: center; font-size: .875rem; }
a { color: inherit; text-decoration: none; }
.arrow { width: 38px; height: 38px; border-radius: 11px; border: 1px solid var(--border); display: grid; place-items: center; font-size: 1.5rem; flex: none; }
.arrow[aria-hidden] { color: #61746b; background: #f5f7f6; }
a.arrow:hover, .day:hover, .slot:hover { background: #e3f1e8; color: var(--accent); }
.days {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 6px;
  padding: 5px;
  margin: 0 24px;
  border-radius: 14px;
  background: #f1f6f3;
}
.day { display: grid; justify-items: center; align-content: center; min-height: 56px; color: var(--muted); border-radius: 10px; border: 1px solid transparent; }
.day span { font-size: .75rem; text-transform: capitalize; }
.day strong { font-size: 1.13rem; color: #162e25; }
.day[aria-current] { border-color: #b7d8c6; background: white; color: var(--accent); box-shadow: 0 1px 3px #163c2614; }
.day[aria-current] strong { color: var(--accent); }
.slots { padding: 20px 24px 24px; }
.slots h3 { font-size: .95rem; font-weight: 650; }
.periods { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 12px; margin-top: 12px; }
.period { background: #f7faf8; border-radius: 12px; padding: 12px; }
.period h4 { font-size: .8rem; color: var(--muted); margin-bottom: 8px; }
.times { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 66px), 1fr)); gap: 6px; }
.slot { display: grid; place-items: center; min-height: 44px; border: 1px solid transparent; border-radius: 8px; background: #edf4ef; font-size: .875rem; font-weight: 550; font-variant-numeric: tabular-nums; }
.slot[aria-current] { color: var(--accent); background: #d8eee1; border-color: var(--accent); font-weight: 700; }
.primary { color: #fff; background: var(--accent); border-color: var(--accent); }
.primary:hover { background: #0c5237; }
.notice { margin: 0 24px 16px; padding: 12px 14px; border: 1px solid #e9d298; background: #fff6de; border-radius: 10px; color: #6e460d; }
.empty { padding: 24px; color: var(--muted); }
.confirmation, .state { padding: 20px 24px; }
.confirmation { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; border-color: #b4d7c5; }
.primary { display: inline-flex; min-height: 44px; align-items: center; justify-content: center; padding: 8px 18px; border-radius: 10px; border-width: 1px; border-style: solid; font: inherit; font-weight: 700; cursor: pointer; }
.state { padding-block: 32px; }
.state .primary { margin-top: 16px; }
.check { display: grid; place-items: center; background: var(--soft); color: var(--accent); width: 38px; height: 38px; border-radius: 11px; margin-bottom: 12px; font-weight: 750; }
:focus-visible { outline: 2px solid #126c48; outline-offset: 2px; }
.day:focus-visible { outline-offset: -3px; }
@media (max-width: 620px) {
  .calendar-top { flex-direction: column; align-items: stretch; padding: 16px; }
  .week-nav { font-size: .82rem; }
  .arrow { width: 44px; height: 44px; }
  .days { margin-inline: 16px; gap: 2px; }
  .slots { padding: 16px; }
  .notice { margin-inline: 16px; }
  .confirmation form, .confirmation button { width: 100%; }
}
`;
