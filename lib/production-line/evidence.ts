export const evidenceKinds = ['original_photo','appearance_reference','scene_project','scene_script','structural_guide','audio_reference','failed_proof','script_document','approval_receipt','qa_report','historical_plan','end_card','reference_cut','native_take','provider_receipt','feedback_record','original_recording','music_source','working_proof'] as const;
export type EvidenceKind = typeof evidenceKinds[number];
// What a stored source time actually is. A file's modification time is kept and
// labelled as such; it is never presented as the time the content was made.
export const sourceTimeBases=['provider_job_time','manifest_record','human_message_time','file_mtime','unknown'] as const;
export type SourceTimeBasis=typeof sourceTimeBases[number];
export type SourceEvidence = {id:string;kind:EvidenceKind;name:string;mime:string;size:number;hash:string;source_time:string|null;provenance:string;limitations:string;related_ids:string[];supersedes:string|null;created_at:string;recorded_by:string;external_id?:string;source_time_basis?:SourceTimeBasis};
// reported_at is null when the time of the statement is not on record. verbatim
// carries the person's own words when the recorder supplied them.
export type HistoricalClaim = {id:string;subject_id:string;receipt_id:string;subject_hash:string;receipt_hash:string;reported_approver:string;reported_at:string|null;scopes:string[];exclusions:string;created_at:string;recorded_by:string;external_id?:string;verbatim?:string};
// reported_by/reported_at/origin_ref carry who actually said it and when, for
// feedback recorded on someone's behalf. created_by stays the recording account.
export type SourceNote={id:string;source_id:string;hash:string;text:string;at_ms:number|null;created_at:string;created_by:string;reported_by?:string;reported_at?:string;origin_ref?:string;external_id?:string};
// What a provider account was observed to show for one job, bound to the exact
// receipt document it was read from. An observation is never a reservation, a
// settlement or spend authority; amounts are fixed-precision in a named unit.
// node_id is the production step the job was for, when the recorder knows it. A
// paid job that left no file to offer is tied to its step through it and nothing
// else. It is a step id by its shape; whether this commercial has that step is
// decided when spend is worked out, so one recorded before the shot list still counts later.
export type ProviderAmount={amount_minor:number;scale:number;unit:string};
// The shape of a production step id: one of the seven fixed steps, or the reference or the clip of a shot.
export const STEP_ID_SHAPE=/^(?:script|scene|voice|animatic|music|endcard|draft_cut|final|[A-Za-z0-9-]{1,100}:(?:frame|reference|clip))$/;
export type ProviderObservation={id:string;external_id:string;provider:string;account_ref:string;job_id:string|null;what:string;state:'completed'|'failed'|'running'|'unknown';charge:(ProviderAmount&{confirmed:boolean})|null;held:ProviderAmount|null;uncertainty:string|null;observed_at:string;receipt_id:string;receipt_hash:string;output_source_id:string|null;output_hash?:string|null;node_id?:string;created_at:string;recorded_by:string};
export type EvidenceRegistry = {records:SourceEvidence[];claims:HistoricalClaim[];notes?:SourceNote[];provider_observations?:ProviderObservation[]};
export const sourceMime=(name:string)=>({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp4:'video/mp4',webm:'video/webm',mov:'video/quicktime',mp3:'audio/mpeg',wav:'audio/wav',m4a:'audio/mp4',ogg:'audio/ogg',txt:'text/plain',md:'text/markdown',json:'application/json',jsonl:'application/x-ndjson',html:'text/html',pdf:'application/pdf',py:'text/x-python',blend:'application/octet-stream',glb:'model/gltf-binary',gltf:'model/gltf+json'}[name.split('.').at(-1)?.toLowerCase()||'']||'');
export const sourceIsPlayable=(mime:string)=>/^(image\/(png|jpeg|webp)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|wav|ogg))$/.test(mime);
// Documents are stored and handed back as inert downloads. A saved web page or a
// line-delimited log is a document here and is never rendered by the app.
const documents=['text/plain','text/markdown','application/json','application/x-ndjson','text/html','application/pdf'];
// Which media each source role accepts. The role is a provenance label chosen
// by the recorder; the media type alone never proves what the pixels show.
export function kindAcceptsMime(kind:EvidenceKind,mime:string) {
  if(kind==='scene_project') return ['application/octet-stream','model/gltf-binary','model/gltf+json'].includes(mime);
  if(kind==='scene_script') return mime==='text/x-python';
  if(kind==='original_photo'||kind==='appearance_reference') return mime.startsWith('image/');
  if(kind==='end_card') return /^(image|video)\//.test(mime)&&sourceIsPlayable(mime);
  if(kind==='audio_reference'||kind==='music_source') return mime.startsWith('audio/')&&sourceIsPlayable(mime);
  if(kind==='reference_cut') return mime.startsWith('video/')&&sourceIsPlayable(mime);
  if(kind==='original_recording') return /^(audio|video)\//.test(mime)&&sourceIsPlayable(mime);
  if(kind==='structural_guide'||kind==='failed_proof'||kind==='native_take'||kind==='working_proof') return sourceIsPlayable(mime);
  return documents.includes(mime);
}
// Descriptive text stored with a record must not carry a way back to private
// files or accounts: no URL of any scheme, no absolute, home, relative-dot or
// network path, and nothing shaped like a key, token or password. A person's
// own quoted words (note text, a reported decision's verbatim) are exempt.
// Every repetition is bounded so the check stays linear on any input, and a
// key word only counts when a value shaped like a credential follows it.
export const UNSAFE_TEXT=/(?:\b[a-z][a-z0-9+.-]{1,15}:\/\/|\bfile:\/|\b(?:mailto|javascript|magnet|blob):\S|\bdata:[a-z]{1,20}\/[a-z0-9.+-]{1,60}[;,]|\bwww\.[a-z0-9-]{1,63}\.[a-z]{2,}|[a-z0-9]\.(?:com|net|org|io|co|app|dev|me|tv|ly|be|us|gov|edu|site|page|link|info|gg|fm|uk|ca)(?::\d{1,5})?\/[^\s\/]|\b(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(?::\d{2,5}\b|\/[^\s\/])|(?<![\w\/:.~])\/\/[^\s\/]{1,200}\/[^\s\/]|\b[a-z0-9._-]{1,64}@[a-z0-9.-]{1,255}:[a-z~\/.]\S|(?<![\w.])\/(?:Users|home|Volumes|private|tmp|var|mnt|opt|etc|Library|Applications|root|usr|srv|bin|sbin|dev|proc|System)\/|(?<![\w.]|\S["')\]}%])\/(?:Users|home|Volumes|private|tmp|var|mnt|opt|etc|Library|Applications|root|usr|srv|bin|sbin|dev|proc|System)\b|\/(?:Users|home)\/[^\s\/]{1,200}\/|(?<![\w\/.~])\/\.[a-z]|(?<![\w\/])(?:~[a-z_][a-z0-9_.-]{0,31}|~)\/[^\s\/]|(?<![\w\/.])\.\/[^\s\/]|(?<![\w.])\.{2,3}\/[^\s\/]|(?<![\w\\])\.{1,2}\\[^\s\\]|(?:\$\{?(?:HOME|TMPDIR|USERPROFILE|APPDATA|LOCALAPPDATA)\}?|%(?:USERPROFILE|APPDATA|LOCALAPPDATA|HOMEPATH|HOMEDRIVE|TEMP|TMP|SystemRoot|ProgramFiles)%)[\\/]|(?<![\w\/.~+]|\S["')\]}%])\/[^\s\/]{1,200}\/[^\s\/]|\\\\[^\s\\]{1,200}\\|(?<!\w)[a-z]:(?:\\[^\s\\]|\/[^\s\\/]{1,200}[\\/.])|\bBearer\s{1,8}(?=[a-z0-9._~+\/=-]{0,40}\d)[a-z0-9._~+\/=-]{12}|\bAuthorization\s{0,8}:\s{0,8}(?:Basic|Token|Digest)\s{1,8}(?=[^\s"']{0,40}[0-9_+\/=])[^\s"']{8}|[?&][\w.%-]{0,60}(?:token|key|sig|auth|secret|passw|credential)[\w.%-]{0,60}=|\bsk-[a-z0-9_-]{16}|\b(?:sk|rk)_(?=[a-z0-9_]{0,60}\d)[a-z0-9_]{20}|\bwhsec_[a-z0-9]{16}|\bAKIA[0-9a-z]{16}|\bAIza[0-9a-z_-]{20}|\bya29\.[a-z0-9_-]{20}|\bgh[pousr]_[a-z0-9]{20}|\bgithub_pat_[a-z0-9_]{20}|\bglpat-[a-z0-9_-]{20}|\b(?:npm|hf)_[a-z0-9]{30}|\b(?:xox[abeoprs]|xapp)-[a-z0-9-]{10}|\beyJ[a-z0-9_-]{8,300}\.eyJ[a-z0-9_-]{8}|-----BEGIN [A-Z ]{0,40}PRIVATE KEY|(?:password|passwd|passphrase|(?<![a-z0-9])(?:pwd|pw))\w{0,30}["']?\s{0,8}[:=]\s{0,8}["']?(?!\d{1,4}-[a-z-]{2,30}[.,;:!?)]{0,3}(?![^\s"']))(?:(?=[^\s"']{0,40}\d)[^\s"']{6}|(?=[^\s"']{0,40}[_\-+\/=@#$%^&*])[^\s"']{8})|(?:api[\s_-]?key|secret|(?:access|refresh|auth|session|id)[\s_-]?token)\w{0,30}["']?\s{0,8}[:=]\s{0,8}["']?(?!\d{1,4}-[a-z-]{2,30}[.,;:!?)]{0,3}(?![^\s"']))(?=[^\s"']{0,40}[0-9_+=])[^\s"']{8}|token\w{0,30}["']?\s{0,8}[:=]\s{0,8}["']?(?!\d{1,4}-[a-z-]{2,30}[.,;:!?)]{0,3}(?![^\s"']))(?=[^\s"']{0,40}[_+=]|(?=[^\s"']{0,40}\d)[^\s"']{0,40}[a-z])[^\s"']{12}|(?:(?:api[\s_-]?key|(?:access|refresh|auth|session|id)[\s_-]?token)\w{0,30}["']?\s{0,8}[:=]|secret(?:\w{1,30}["']?\s{0,8}[:=]|["']\s{0,8}[:=]|\s{0,8}=))\s{0,8}["']?(?!\d{1,4}-[a-z-]{2,30}[.,;:!?)]{0,3}(?![^\s"']))(?=[^\s"']{0,40}[a-z])(?=[^\s"']{0,40}[\/-])[^\s"']{8}|(?:token|api[\s_-]?key|secret)\s{1,8}(?:is\s{1,8})?["']?(?=[a-z0-9_+\/=.~-]{0,40}\d)(?=[a-z0-9_+\/=.~-]{0,40}[a-z])[a-z0-9_+\/=.~-]{16}|(?:password|passwd|passphrase|(?<![a-z0-9])(?:pwd|pw))\s{1,8}(?:is\s{1,8})?["']?(?!\d{1,4}-[a-z-]{2,30}[.,;:!?)]{0,3}(?![^\s"']))(?=[^\s"']{0,40}\d)(?=[^\s"']{0,40}[a-z])[^\s"']{8})/i;
// When a provider observation must say in words what is not known: any state
// that is not positively settled, any cost that was not positively confirmed.
export const observationNeedsUncertainty=(o:{state:string;charge:{confirmed:boolean}|null;held:unknown})=>o.state==='unknown'||!!o.held||!o.charge||o.charge.confirmed!==true;
// Checked before the pattern runs, so an oversized field is refused on length alone.
export const unsafeText=(text:string,max:number)=>text.length<=max&&UNSAFE_TEXT.test(text);
