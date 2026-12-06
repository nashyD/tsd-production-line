/** Identical initial text on the server and in browsers with different locale/zone settings. */
export function productionTime(value:string|null|undefined):string {
 if(!value)return 'Not recorded';
 const date=new Date(value);if(!Number.isFinite(date.getTime()))return 'Not recorded';
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',hour12:true}).formatToParts(date);
 const part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(p=>p.type===type)?.value||'';
 return `${part('month')} ${part('day')}, ${part('hour')}:${part('minute')} ${part('dayPeriod')} ET`;
}
export function initialSourceClock(serverTime:string|null|undefined):number {
 const time=serverTime?Date.parse(serverTime):0;return Number.isFinite(time)?time:0;
}
// How long ago a saved time was, in words.
export function sourceAge(stamp:string|null|undefined,now=Date.now()){if(!stamp||!Number.isFinite(Date.parse(stamp)))return 'time not recorded';const elapsed=Math.max(0,now-Date.parse(stamp));if(elapsed<60000)return 'less than a minute ago';const minutes=Math.floor(elapsed/60000);if(minutes<60)return `${minutes} minute${minutes===1?'':'s'} ago`;const hours=Math.floor(minutes/60);const rest=minutes%60;if(hours<24)return `${hours}h${rest?` ${rest}m`:''} ago`;const days=Math.floor(hours/24);return `${days} day${days===1?'':'s'} ago`;}
