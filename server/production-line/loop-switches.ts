// Two rules of the stage loop that the owner has still to confirm before it is published. Each is one switch, read by
// the server and free for the page to read too: this file imports nothing.
// A mark added while requesting changes is must-fix unless he unticks it.
export const MARKS_BLOCK_BY_DEFAULT=true;
// His approval may close the earlier notes it names, in the same save. Switched off, every note is resolved by hand.
export const APPROVAL_MAY_CLOSE_NOTES=true;
// The most marks one request for changes carries, and the most earlier notes one approval closes.
export const MAX_MARKS=20,MAX_CLOSED_NOTES=100;
// A ship switch, on. A producing session that has the owner's instruction in its own chat may send the files it touches back in his words, through the relay.
// Switched off, relay_reopen answers 423 and saves nothing. What was relayed before stays on record, and his Undo works either way.
export const SESSIONS_MAY_REOPEN=true;
// A ship switch, on. A producing session that has the owner's instruction in its own chat may add, remove or rename shots in his
// words, through the relay. Switched off, relay_plan answers 423 and changes nothing. What was relayed before stays on record, and his Undo works either way.
export const SESSIONS_MAY_CHANGE_PLAN=true;
// Ship switches, on. A session may record a paid file it will not offer, with its job and charge (relay_supersede), and may restore his own
// approval of a file he approved, on his words in its own chat (relay_restore). Switched off, each answers 423 and saves nothing.
export const SESSIONS_MAY_SUPERSEDE=true,SESSIONS_MAY_RESTORE=true;
// Release 20, the ship switches. Each of its six features can stay home: with a switch off, the server refuses to turn that standing rule on for any
// commercial and the form leaves its row out, so a feature held back changes nothing for any line. A rule he already turned on can always be turned off.
// cards: a shot card before the first still. lessons_to_sessions: his lessons sent to a commercial's session. likeness: the likeness gate.
// options: two or three stills at once. guard_required: paid work needs the spend guard. asks: a session's question as a card he answers in one tap.
// Commercial review remains the owner’s own. The Claude Code hook does not protect Codex, so neither automated likeness review nor a required guard ships enabled.
// draft_cut: the 480p draft cut watched whole before any 1080p final. Off since 2026-10-27: the 480p draft step left
// the line, so the form draws the row only on a commercial that has the rule on, and then only to turn it off; rules.ts refuses turning it on as well.
// cards: off since 2026-11-04: the shot card step left the line. rules.ts refuses turning it on and reads one on record as off, so the
// form never draws its row.
// upscale_finals: the waiver of the native-take rule for upscaled finals, and his one tap that accepts them. Off since 2026-10-27 for the same
// reason: it takes a clip's approved 480p draft upscaled, and no new draft exists to upscale. One already on can be turned off; nothing placed under it changes.
export const WAVE2={cards:false,lessons_to_sessions:true,likeness:false,options:true,guard_required:false,asks:true,draft_cut:false,upscale_finals:false} as const;
export type Wave2Switch=keyof typeof WAVE2;
// The ship switch behind each row of the standing rules form, and the rows of one save that cannot be kept because their feature is held back.
export const RULE_SWITCH={cards:'cards',lessons:'lessons_to_sessions',likeness:'likeness',stills:'options',guard:'guard_required',draft_cut:'draft_cut',upscale_finals:'upscale_finals'} as const;
export type SwitchedRule=keyof typeof RULE_SWITCH;
export const heldBack=<T extends SwitchedRule>(rows:readonly T[],switches:Readonly<Record<Wave2Switch,boolean>>=WAVE2):T[]=>rows.filter(row=>switches[RULE_SWITCH[row]]!==true);
