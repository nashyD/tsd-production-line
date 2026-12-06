import {sqlDatabase} from './storage/sql';
import {mediaStore} from './storage/media';
// The database and the stored files, behind the calls the production line was written against (D1 and R2). On Vercel: Turso and a private Blob store.
// On a developer's Mac and in the tests: a libSQL file and a folder. See lib/storage/.
export function database():D1Database{return sqlDatabase() as unknown as D1Database;}
export function media():R2Bucket{return mediaStore() as unknown as R2Bucket;}
export {mediaStore};
