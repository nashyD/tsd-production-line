// The environment every suite runs with (scripts/test.mjs passes it on): the test suite's synthetic commercials, six synthetic credit accounts and a
// synthetic owner. Nothing here is a real account, address or key.
const accounts=[
 {id:'studio',name:'Studio',reset_day:1,note:'Studio account',login:'owner@example.com'},
 {id:'main',name:'Main',reset_day:5,note:'Credits account',login:'main@example.com'},
 {id:'mcp',name:'Mcp',reset_day:12,note:'MCP connection',login:'mcp@example.com'},
 {id:'spare',name:'Spare',reset_day:19,login:'spare@example.com'},
 {id:'team',name:'Team',reset_day:25,login:'team@example.com'},
 {id:'producer',name:'Producer',reset_day:26,login:'producer@example.com'},
].map(a=>({...a,provider:'higgsfield',unit:'HF'}));
export const TEST_ENV={
 TSDPL_FIXTURE_COMMERCIALS:'1',
 NEXT_PUBLIC_TSDPL_ACCOUNTS:JSON.stringify(accounts),
 TSDPL_OWNER_EMAIL:'owner@example.com',
 TSDPL_OWNER_SUBJECT:'owner',
 TZ:'UTC',
 // The producer tool refuses heavy work on a computer with under 5 GiB free. The suites test the tool, so the floor is off for them: a full disk on
 // the machine running them is no failure of the code.
 TSDPL_DISK_FLOOR_GIB:'0',
};
