# Actual migrations in memory only. No Site, persistent keys or database access.
from pathlib import Path
import sqlite3
c=sqlite3.connect(':memory:')
c.executescript(Path('drizzle/0013_production_line_push.sql').read_text())
# Simulate existing v27 state before the additive setup migration.
c.execute('INSERT INTO production_line_push_subscriptions VALUES (?,?,?,?)',('owner-a','legacy-device','{}','time'))
c.execute('INSERT INTO production_line_push_events VALUES (?,?,?,?,?,?)',('owner-a','project','version','step','time','claimed'))
c.executescript(Path('drizzle/0014_production_line_push_setup.sql').read_text())
assert c.execute('SELECT owner_id,endpoint_hash,key_id FROM production_line_push_subscriptions').fetchall()==[('owner-a','legacy-device',None)]
assert c.execute('SELECT count(*) FROM production_line_push_events').fetchone()[0]==1
row=('owner-a','project','version','step','time','claimed')
sql='INSERT OR IGNORE INTO production_line_push_events VALUES (?,?,?,?,?,?)'
c.execute(sql,row);c.execute(sql,('owner-b',*row[1:]));assert c.execute('SELECT count(*) FROM production_line_push_events').fetchone()[0]==2
for owner in ('owner-a','owner-b'):c.execute('INSERT INTO production_line_push_subscriptions VALUES (?,?,?,?,?)',(owner,'same-endpoint','{}','time','test-key-id'))
c.execute('DELETE FROM production_line_push_subscriptions WHERE owner_id=? AND endpoint_hash=?',('owner-a','same-endpoint'));assert c.execute('SELECT owner_id FROM production_line_push_subscriptions WHERE endpoint_hash=?',('same-endpoint',)).fetchall()==[('owner-b',)]
c.execute("INSERT INTO production_line_push_settings (singleton,owner_id,public_key,private_key,subject,key_id,created_at) VALUES (1,'owner-a','test-public','test-placeholder','mailto:test@example.test','test-key','now')")
try:
 c.execute("INSERT INTO production_line_push_settings (singleton,owner_id,public_key,private_key,subject,key_id,created_at) VALUES (2,'owner-b','test-public','test-placeholder','mailto:test@example.test','test-key','now')")
 raise AssertionError('Singleton constraint missing')
except sqlite3.IntegrityError:pass
for owner in ('owner-a','owner-b'):c.execute('INSERT OR IGNORE INTO production_line_push_tests (owner_id,request_id,endpoint_hash,result,created_at) VALUES (?,?,?,?,?)',(owner,'test-id','device','claimed','time'))
c.execute('UPDATE production_line_push_tests SET confirmed_at=? WHERE owner_id=? AND request_id=?',('seen','owner-a','test-id'))
assert c.execute('SELECT confirmed_at FROM production_line_push_tests WHERE owner_id=?',('owner-b',)).fetchone()[0] is None
c.close()
print('PASS: additive migration preserves v27 subscriptions/events; singleton credential, test uniqueness and owner isolation; in-memory database only')
