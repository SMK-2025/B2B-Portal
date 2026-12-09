#!/usr/bin/python3
"""Encrypted full PostgreSQL backups; no portal writes except dedicated backup receipts."""
import datetime, fcntl, hashlib, json, os, pathlib, re, subprocess, sys, uuid
from urllib.parse import urlparse, unquote
CONFIG=pathlib.Path('/etc/un-portal-backup')
ROOT=pathlib.Path('/var/backups/un-portal')
PATTERN=re.compile(r'^portal-\d{8}T\d{6}Z\.dump\.age(?:\.sha256)?$')
def db_env():
    value=urlparse(json.loads((CONFIG/'database.json').read_text())['databaseUrl'])
    if value.username!='un_portal_backup_reader': raise RuntimeError('Unexpected backup reader')
    return {**os.environ,'PGHOST':value.hostname,'PGPORT':str(value.port or 5432),'PGDATABASE':value.path.lstrip('/'),'PGUSER':value.username,'PGPASSWORD':unquote(value.password),'PGSSLMODE':'require','PGCONNECT_TIMEOUT':'15','PGAPPNAME':'un-portal-backup'}
def receipt(env,sql):
    subprocess.run(['/usr/lib/postgresql/18/bin/psql','-X','--no-psqlrc','--set=ON_ERROR_STOP=1','-q'],input=sql.encode(),env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True,timeout=30)
def prune(now):
    if ROOT.resolve()!=pathlib.Path('/var/backups/un-portal'): raise RuntimeError('Unexpected backup directory')
    for file in ROOT.iterdir():
        if file.is_symlink() or not file.is_file() or not PATTERN.fullmatch(file.name): continue
        stamp=datetime.datetime.strptime(file.name[7:23],'%Y%m%dT%H%M%SZ').replace(tzinfo=datetime.timezone.utc)
        if now-stamp>datetime.timedelta(days=3): file.unlink()
def run():
    os.umask(0o077);ROOT.mkdir(mode=0o700,parents=True,exist_ok=True)
    lock=open('/run/lock/un-portal-backup.lock','w');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    now=datetime.datetime.now(datetime.timezone.utc);prune(now);env=db_env();run_id=str(uuid.uuid4());stamp=now.strftime('%Y%m%dT%H%M%SZ')
    target=ROOT/f'portal-{stamp}.dump.age';temporary=ROOT/f'.portal-{stamp}.partial'
    if target.exists(): raise RuntimeError('Backup already exists')
    recipient=(CONFIG/'recipient.txt').read_text().strip()
    if not re.fullmatch(r'age1[a-z0-9]{58}',recipient): raise RuntimeError('Invalid backup recipient')
    receipt(env,f"INSERT INTO un_backup_runs(id,started_at,status) VALUES('{run_id}',now(),'running');")
    try:
        with temporary.open('xb') as output:
            dump=subprocess.Popen(['/usr/lib/postgresql/18/bin/pg_dump','--format=custom','--no-owner','--no-acl','--lock-wait-timeout=20000'],env=env,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
            encrypted=subprocess.run(['/usr/bin/age','-r',recipient],stdin=dump.stdout,stdout=output,stderr=subprocess.PIPE,timeout=600)
            dump.stdout.close();error=dump.stderr.read();dump.wait(timeout=30)
            if dump.returncode or encrypted.returncode: raise RuntimeError('Backup pipeline failed')
            output.flush();os.fsync(output.fileno())
        if temporary.stat().st_size<100: raise RuntimeError('Incomplete archive')
        digest=hashlib.file_digest(temporary.open('rb'),'sha256').hexdigest();size=temporary.stat().st_size
        temporary.rename(target);(ROOT/(target.name+'.sha256')).write_text(digest+'  '+target.name+'\n')
        receipt(env,f"UPDATE un_backup_runs SET status='completed',finished_at=now(),bytes={size},sha256='{digest}' WHERE id='{run_id}';")
        prune(now);print(json.dumps({'status':'completed','id':run_id,'bytes':size,'retentionDays':3}))
    except Exception:
        if temporary.exists() and temporary.parent.resolve()==ROOT: temporary.unlink()
        try:receipt(env,f"UPDATE un_backup_runs SET status='failed',finished_at=now() WHERE id='{run_id}';")
        except Exception:pass
        print('Portal backup did not complete; no credentials or contents logged.',file=sys.stderr);raise
if __name__=='__main__':
    try:run()
    except Exception:sys.exit(1)
