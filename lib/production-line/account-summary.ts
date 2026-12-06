import {formatCredits,creditsFromText,DEFAULT_ACCOUNTS,type Credits,type MeterRow} from './accounts';

// How each account is shown: its login from the account list where one is given, else its name. Balances and check times always come from saved readings.
const LOGINS:Readonly<Record<string,string>>=Object.fromEntries(DEFAULT_ACCOUNTS.flatMap(a=>a.login?[[a.id,a.login]]:[]));
export const accountEmail=(row:MeterRow)=>Object.prototype.hasOwnProperty.call(LOGINS,row.account_id)?LOGINS[row.account_id]:row.name;
const micro=(value:Credits)=>BigInt(value.amount_minor)*BigInt(10)**BigInt(6-value.scale);
export function observedTotal(rows:readonly MeterRow[]){
 const known=rows.filter(row=>row.reading),scale=Math.max(0,...known.map(row=>row.reading!.credits.scale));
 const sum=known.reduce((total,row)=>total+micro(row.reading!.credits),BigInt(0))/BigInt(10)**BigInt(6-scale);
 return {credits:known.length&&sum<=BigInt(Number.MAX_SAFE_INTEGER)?formatCredits({amount_minor:Number(sum),scale}):null,known:known.length,total:rows.length,stale:known.filter(row=>row.freshness!=='fresh'||row.reset_passed).length,typed:known.filter(row=>row.reading!.source==='typed').length};
}
export function balanceStatus(row:MeterRow,unavailable=false):string{
 if(unavailable)return row.reading?'PL refresh failed · saved reading only':'PL refresh failed · balance unknown';
 if(!row.reading)return 'Not checked';
 if(row.reset_passed)return 'Stale · read before reset';
 if(row.freshness!=='fresh')return 'Stale · recheck before spend';
 return row.reading.source==='typed'?'Owner entry · not provider-checked':'Observed · under 15 min old';
}
export function checkedAt(row:MeterRow):string{
 if(!row.reading)return 'No successful check recorded';
 return new Date(row.reading.observed_at).toLocaleString('en-GB',{timeZone:'America/New_York',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
}
export const balanceSentence=(row:MeterRow,unavailable=false)=>accountEmail(row)+': '+(row.reading?row.credits+' HF observed. ':'Balance unknown. ')+balanceStatus(row,unavailable)+'. '+(row.reading?.source==='typed'?'Entered: ':'Checked: ')+checkedAt(row)+'.';
// Comparison only: provider balances already reflect charges. Local quote passes are
// not wallet reservations, so neither reported spend nor pass totals are subtracted.
export function affordability(row:MeterRow|undefined,quoteText:string,unavailable=false):string{
 const quote=creditsFromText(quoteText);
 if(!quote||quote.amount_minor<=0)return 'Enter a quoted HF cost to compare.';
 if(!row?.reading)return 'No balance for this account. Affordability is unknown.';
 if(unavailable||row.freshness!=='fresh'||row.reset_passed||row.reading.source!=='balance_read')return 'Current affordability is unknown. Recheck this account with the provider.';
 return micro(row.reading.credits)<micro(quote)?'This account’s observed balance is below the quote. Other accounts cannot cover its shortfall.':'This account’s observed balance covers the quote. Recheck with the provider before submitting; pending wallet charges are unknown.';
}
