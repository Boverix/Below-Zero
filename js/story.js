// Original campaign writing: intro cinematic, radio traffic, collectible documents, briefings, ending.

export const INTRO = {
  lines: [
    { t: 'JUNE 2041', big: true, d: 2.6 },
    { t: 'The Cascade began with the grid. Reactors failed in sequence, and the sky followed.', d: 4.4 },
    { t: 'Six winters later the surface sits at forty below. Humanity lives in the dark, in the old metro.', d: 4.8 },
    { t: 'YEAR 2047', big: true, d: 2.4 },
    { t: 'Ember Station, Line 3. One hundred and eighty-one people. One generator. One signal.', d: 4.6 },
    { t: 'It repeats every hour on a Directorate frequency nobody was supposed to remember.', d: 4.4 },
    { t: 'Someone has to go and see what is calling.', d: 3.8 },
    { t: 'LAST LIGHT: BELOW ZERO', big: true, d: 3.2 },
  ],
  camPath: [[3.5, 2.7, 5.0, -1.15, -0.12], [8.0, 2.3, 7.2, -1.45, -0.04], [12.4, 1.85, 7.5, -1.57, 0.02]],
};

export const ENDING = [
  { t: 'The elevator climbs for eleven minutes.', d: 4 },
  { t: 'Behind Ash, Facility Nine falls into its own furnace. The signal stops.', d: 4.4 },
  { t: 'At the top, the hatch opens on a grey dawn: thin, cold, and lit.', d: 4.4 },
  { t: 'For the first time in six years, someone from Ember Station sees the sky.', d: 4.4 },
  { t: 'It is not clear. But it is light.', d: 4 },
  { t: 'THE END', big: true, d: 3 },
];

export const CREDITS = [
  ['LAST LIGHT: BELOW ZERO', ''],
  ['Design, code, audio, art', 'Procedurally authored for the browser'],
  ['Engine', 'Three.js (MIT) · WebGL · Web Audio API'],
  ['Level layouts', 'tools/mapgen.py'],
  ['Voices', 'Synthesized radio babble — all text is original'],
  ['Thank you for playing', 'Stay out of the dark.'],
];

// who: 0 VENN (dispatcher), 1 ASH (player, inner voice), 2 OKOYE (recording), 3 THE SIGNAL
export const RADIO = {
  venn_intro: [{ who: 'VENN', v: 0, text: 'Ember Control to Ash. Comms check. Say again if you copy.' }, { who: 'ASH', v: 1, text: 'Copy, Control. Boots on dirt. Such as it is.' }, { who: 'VENN', v: 0, text: 'Come see me in the shack when you can. Southwest corner of the yard. We have a lot to cover.' }],
  venn_brief: [
    { who: 'VENN', v: 0, text: 'The signal again. Same loop, same Directorate band. Halden Deep, Facility Nine. Sealed since the Cascade.' },
    { who: 'VENN', v: 0, text: 'Three scouts went east to find the source. None came back. You are the fourth. I am sorry, Ash.' },
    { who: 'ASH', v: 1, text: 'Do not be. Nobody else can walk the tunnels without a lantern and a prayer. Where is the way through?' },
    { who: 'VENN', v: 0, text: 'The east tunnel. Power to the platform gate is dead. The stationmaster kept a spare fuse in his office. Do not linger on the platform. Something nests out there.' },
    { who: 'VENN', v: 0, text: 'I am opening the yard gate. Watch the dark. Light is the only thing they respect.' },
  ],
  l1_hall: [{ who: 'VENN', v: 0, text: 'You are on the platform. That stain on the tiles is not rust. Find the fuse, Ash. The stationmaster\'s office, north wall.' }],
  l1_fusebox: [{ who: 'VENN', v: 0, text: 'That is the gate fusebox. Seat the fuse and the east tunnel opens. Be ready when it does.' }],
  l1_ambush: [{ who: 'ASH', v: 1, text: 'Movement in the walls. Dozens of them. Eyes on the dark, then.' }],
  l1_tunnel: [{ who: 'VENN', v: 0, text: 'Ash? Your signal is breaking up. Follow the rails south to the maintenance access. Keep moving.' }],
  l2_start: [{ who: 'VENN', v: 0, text: 'Maintenance veins, sector four. These pumps fed the whole line. The water is not water any more. Find a way across.' }, { who: 'VENN', v: 0, text: 'The control room has a blue door. The foreman always kept the card on him. Look in the flooded works.' }],
  l2_rad: [{ who: 'ASH', v: 1, text: 'Counter is screaming. Gas mask on, filter in. Do not breathe the green.' }],
  l2_guards: [{ who: 'VENN', v: 0, text: 'Armour on thermal. Those are Directorate guards, Ash. Still standing orders, six years on. They will shoot first.' }],
  l2_override: [{ who: 'VENN', v: 0, text: 'Override accepted. I can hear the pumps from here. Boiler gate is open. Go on.' }],
  l3_start: [{ who: 'VENN', v: 0, text: 'Bunker Echo. Military shelter, built to outlast the end of the world. It is only partly succeeding.' }],
  l3_warden: [{ who: 'ASH', v: 1, text: 'Something big in the generator hall. Whatever it was, it wore a uniform.' }],
  l3_dead: [{ who: 'VENN', v: 0, text: 'Did it go down? Good. Take the lift. Halden Deep is directly below you.' }],
  l4_start: [{ who: 'OKOYE', v: 2, text: 'This is Doctor Okoye, Facility Nine. If you are hearing this, the lower seal is already broken. Do not open it. Please.' }, { who: 'VENN', v: 0, text: 'That is the signal, Ash. Same voice. But it is coming from inside the walls now.' }],
  l4_core: [{ who: 'ASH', v: 1, text: 'Data core in hand. Okoye logged a purge sequence. Reactor level, below the quarantine.' }],
  l4_guard: [{ who: 'VENN', v: 0, text: 'The guards are protecting something. Not the facility. Something in it.' }],
  l5_start: [{ who: 'THE SIGNAL', v: 3, text: 'Come in. Come closer. I have kept the light on for you.' }, { who: 'ASH', v: 1, text: 'That is not Okoye. It never was.' }],
  l5_phase2: [{ who: 'THE SIGNAL', v: 3, text: 'You are so warm. Stay.' }],
  l5_dead: [{ who: 'VENN', v: 0, text: 'Ash, I am reading a purge cycle! The reactor is going critical. You have ninety seconds, get to the lift!' }],
  l5_end: [{ who: 'VENN', v: 0, text: 'Elevator is climbing. Ash? Ash, say again.' }],
};

export const DOCS = {
  l1_notice: { title: 'Ember Station Notice 14', text: 'GATE HOURS: the yard gate closes at dusk. We have no dusk, so it closes when Venn says it closes.\n\nNo one east of the platform without a lantern and a buddy.\nFuse stock: ONE (stationmaster office, north wall of the platform).\nWater ration unchanged. Please stop naming the rats.' },
  l1_log: { title: 'Venn — Dispatcher Log, Day 2,214', text: 'The loop repeats on the hour. Same words. Same woman. Same click before "do not open the lower seal."\n\nEileen asked if it is a trap. I said nobody has the energy to set traps any more. I think I was wrong.' },
  l1_scout: { title: 'Scrawled note, scout Pavlo', text: 'Third trip. They are not in the tunnel, they ARE the tunnel. The walls hold them.\n\nThey hate bright light and love loud noise. Reload slow, shoot short.' },
  l1_stash: { title: 'Pavel\'s stash note', text: 'If you found this, you found my stash. The SMG is clean and there are spare mags in the crate.\n\nDo not tell Venn. Do not tell anyone. Come home alive and I will pretend this never happened.' },
  l2_tech: { title: 'Maintenance Log, Sector 4', text: 'Pumps 3 and 4 flooded again. The water glows now, green at night shift. Dosimeter reads 4.1 even with the filters on.\n\nForeman Krall says it is runoff from "Halden". Who is Halden?' },
  l2_foreman: { title: 'Foreman Krall (last entry)', text: 'The blue access card is in my pocket. If I do not make it out of the works, the card opens the control room and the override terminal.\n\nIf anyone reads this: wear the filters. Both of them.' },
  l2_memo: { title: 'Directorate Memo 77-C', text: 'STANDING ORDERS, OUTPOST GUARD.\n\n1. No civilian passage to Halden Deep.\n2. The Facility is under quarantine order of the Continuity Council. 3. Anything that moves in the lower works is a containment breach. Shoot on sight. Contact is not to be reported upward.' },
  l2_dose: { title: 'Dosimeter card', text: 'Exposure log, guard Tomas Wrede:\n\nDay 14: 2.0\nDay 29: 5.8\nDay 40: -- (the numbers stopped making sense)\n\nI keep hearing singing in the pipes.' },
  l3_orders: { title: 'Bunker Echo — Operational Orders', text: 'BUNKER ECHO provides shelter for the Directorate Security Force. Do not admit civilians. In the event of a Halden breach, the Warden commands the generator hall and the lower lift.\n\nThe Warden is authorised to use any necessary measures.' },
  l3_roster: { title: 'Duty roster', text: 'Barracks A: 14 present. 6 sick.\nBarracks B: 9 present. 11 sick.\nMess hall: closed (reason: "do not discuss").\nWarden: still in the generator hall. He has not left in nine days.' },
  l3_diary: { title: 'Colonel Dray\'s diary', text: 'The doctors say I am the only one who took the serum voluntarily. I wanted to be stronger, to guard the lift.\n\nMy hands do not look like hands. I can still follow orders. That is the part I keep.' },
  l3_armory: { title: 'Armory ledger', text: 'AR-74 rifle: 6 issued, 6 present.\nSerum cases: 40 issued, 0 returned.\n\nNOTE: do not carry anything out of the armory that hums.' },
  l4_okoye1: { title: 'Dr. Okoye — Log 1', text: 'Project LAZARUS was meant to be medicine. Regenerative cells, taken from a single patient, to heal the sick after the Cascade.\n\nThe cells do heal. They also keep going. Subject Zero is stable, which is the most frightening thing I have written.' },
  l4_okoye2: { title: 'Dr. Okoye — Log 9', text: 'It learns. It learns our voices. Tonight it said my name in Marenko\'s voice, through a closed door, in the dark.\n\nI am transmitting this on the old band. Someone, anywhere. Do not open the lower seal.' },
  l4_marenko: { title: 'Director Marenko — Personal', text: 'Subject Zero is my daughter Lena. She was nine when the Cascade took her mother. She was the first to receive the serum.\n\nI cannot let them end this. She is still in there. She still hums the song.' },
  l4_protocol: { title: 'PURGE PROTOCOL', text: 'In the event of total containment failure, the reactor core may be driven to critical to sterilise Level B.\n\nThe override sits in the reactor control hall. Evacuation window: ninety seconds. Elevator only.' },
  l4_incident: { title: 'Incident Report 31', text: 'The security detail cannot hold the lower seal. Casualty rate 82%. Evacuation order given and ignored. The Warden has taken command of the generator hall.\n\nIf you are reading this, turn back.' },
  l5_final: { title: 'Okoye — Final Log', text: 'I recorded the loop before I died. A tape on a timer. But the voice on the signal is not my voice any more, and the words have changed.\n\nIt calls to anyone who listens. It wants company. The hum is the song it learned from a child.\n\nBurn it. Burn all of it.' },
  l5_lena: { title: 'Drawing, taped to the glass', text: 'A child\'s drawing, pencil on lab paper: a house, a yellow sun, four stick figures in a row. Beneath it, in a careful hand: "Mama, Papa, me, and the light."\n\nThe sun is the only thing in colour.' },
};

export const BRIEFINGS = [
  { title: 'EMBER STATION', sub: 'LINE 3 · THE DEAD PLATFORM', text: 'Objective: investigate the signal. Cross the platform, restore power to the east tunnel gate, and reach the maintenance access. Ammunition is scarce. Light is life.' },
  { title: 'THE VEINS', sub: 'MAINTENANCE SECTOR 4', text: 'The maintenance works are flooded and contaminated. Find the foreman\'s keycard, deal with the guard post in the boiler house, and use the control room override to open the exit.' },
  { title: 'BUNKER ECHO', sub: 'DIRECTORATE SECURITY SHELTER', text: 'The garrison never left. Recover the red and blue keycards, open the generator hall, and put down whatever commands it.' },
  { title: 'HALDEN DEEP', sub: 'FACILITY NINE · LABORATORIES', text: 'The source of the signal. Recover the data core from the archive, disable the quarantine lock and descend to the reactor.' },
  { title: 'LAZARUS', sub: 'REACTOR LEVEL B', text: 'The end of the line. Destroy Subject Zero, then run. The purge will not wait.' },
];

export const TIPS = [
  'Flashlight batteries are limited. Switch off the light in bright rooms (F).',
  'Crouching makes you quieter and harder to spot. Gunfire alerts everything nearby.',
  'Soldiers take cover and peek. Flush them with grenades — or the barrels beside them.',
  'The gas mask (G) filters radiation. Filters wear out only while the mask is on.',
  'Headshots deal double damage. The shotgun fires ten pellets: close range is brutal.',
  'Large mutants telegraph their attacks. Jump the ground slam shockwave.',
  'Look for loose panels in blank walls — secrets hold weapons and supplies.',
  'Walk away from the hiss of a leaking pipe. Sparks and steam can wait.',
];
