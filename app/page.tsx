import {redirect} from 'next/navigation';
// The home page is the production line, which opens the list of commercials.
export const dynamic='force-dynamic';
export default function Page(){redirect('/production-line');}
