import './account-meter.css';
import {accountEmail,balanceStatus,checkedAt,balanceSentence} from '../../lib/production-line/account-summary';
import {meterSentence,readingFlags,resetWords,resetShort,planWords,type MeterRow} from '../../lib/production-line/accounts';

// Higgsfield's balance read gives a number of credits and a plan name. It gives no plan allotment, so there is nothing true to draw a
// bar against: a bar measured against the other accounts would fill up as they were spent, and read as a full plan. The meter therefore
// shows the number itself, who read it and how long ago, and when the account resets. A bar belongs here only once each account's
// monthly allotment is known.
// Staleness is never carried by colour alone: these classes change the edge of the row or the chip, and the words beside it say the same thing.
const look=(row:MeterRow)=>' is-'+row.freshness+(row.reset_passed?' is-before-reset':'');

// The meter of what each Higgsfield account was last seen to hold. It has no controls: every row and chip is one image for a screen
// reader, labelled with the whole sentence, and nothing in it takes keyboard focus. Its parts are spans with their own class names,
// so a rule the page keeps for a bare element can never restyle them, and each piece of text is drawn on its own.
export default function AccountMeter({rows,compact=false,detailed=false,unavailable=false}:{rows:MeterRow[];compact?:boolean;detailed?:boolean;unavailable?:boolean}){
 if(!rows.length)return null;
 // A chip always says what its number of days counts, and says how old its reading is once that is more than a few minutes.
 if(compact)return <ul className="account-meter is-compact" aria-label="Higgsfield credits by account">{rows.map(row=><li key={row.account_id}><span className={'account-chip'+look(row)} role="img" aria-label={meterSentence(row)} title={meterSentence(row)}><span className="account-chip-name">{row.name}</span>{row.no_reading?<span className="account-chip-flag">no reading</span>:<span className="account-chip-credits">{row.credits} HF</span>}{row.age_short&&row.freshness!=='fresh'&&<span className="account-chip-age">{row.age_short}</span>}{row.reset_passed&&<span className="account-chip-flag">before reset</span>}{row.freshness==='stale'&&<span className="account-chip-flag">stale</span>}<span className="account-chip-reset">{resetShort(row)}</span></span></li>)}</ul>;
 return <section className="account-meter" aria-label="Higgsfield credits by account"><div className="account-meter-caption"><span>Higgsfield credits</span></div><ul>{rows.map(row=>{
  const said=[...(row.note?[{words:row.note,kind:'account-meter-note'}]:[]),...(row.no_reading?[]:[row.reporter,row.age,row.plan&&planWords(row.plan)].filter((words):words is string=>!!words).map(words=>({words,kind:'account-meter-said'}))),...readingFlags(row).map(words=>({words,kind:'account-meter-flag'}))];
  return <li key={row.account_id}><div className={'account-meter-row'+look(row)} role="img" aria-label={detailed?balanceSentence(row,unavailable):meterSentence(row)}>
   <span className="account-meter-name">{detailed?accountEmail(row):row.name}</span>
   <span className="account-meter-credits">{row.no_reading?'No reading yet':<>{row.credits} HF</>}</span>
   <span className="account-meter-reset">{resetWords(row)}</span>
   {detailed&&<span className="account-meter-check"><b>{balanceStatus(row,unavailable)}</b><span>{row.reading?.source==='typed'?'Entered: ':'Checked: '}<time dateTime={row.reading?.observed_at}>{checkedAt(row)}</time></span></span>}
   {said.length>0&&<span className="account-meter-source">{said.map((part,index)=><span key={part.kind+index}>{index>0&&' · '}<span className={part.kind}>{part.words}</span></span>)}</span>}
  </div></li>;
 })}</ul></section>;
}
