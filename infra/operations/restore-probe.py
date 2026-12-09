#!/usr/bin/python3
"""One-off isolated restore. Recovery identity arrives only via stdin, never a disk file."""
import datetime, hashlib, json, pathlib, subprocess, sys
from importlib.machinery import SourceFileLoader
backup=SourceFileLoader('portal_backup','/opt/un-portal-operations/portal-backup.py').load_module()
DB='un_portal_restore_probe'
def local(command,*args,input=None):
    return subprocess.run(['runuser','-u','postgres','--','/usr/lib/postgresql/18/bin/'+command,*args],input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=300)
def main():
    identity=sys.stdin.buffer.read()
    if b'AGE-SECRET-KEY-' not in identity:raise RuntimeError('Recovery identity missing')
    archives=sorted(p for p in backup.ROOT.glob('portal-*.dump.age') if p.is_file() and not p.is_symlink() and backup.PATTERN.fullmatch(p.name))
    file=archives[-1];expected=(file.parent/(file.name+'.sha256')).read_text().split()[0]
    with file.open('rb') as f:actual=hashlib.file_digest(f,'sha256').hexdigest()
    if actual!=expected:raise RuntimeError('Checksum mismatch')
    existing=local('psql','-X','-At','-d','postgres','-c',f"SELECT count(*) FROM pg_database WHERE datname='{DB}'").stdout.strip()
    if existing!=b'0':raise RuntimeError('Refusing to overwrite an existing restore database')
    local('createdb','--template=template0',DB)
    try:
        decrypt=subprocess.Popen(['/usr/bin/age','-d','-i','/dev/stdin',str(file)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        decrypt.stdin.write(identity);decrypt.stdin.close();identity=b''
        restored=local('pg_restore','--exit-on-error','--no-owner','--no-acl','--dbname='+DB,input=decrypt.stdout.read())
        decrypt.stdout.close();decrypt.wait(timeout=30)
        if decrypt.returncode:raise RuntimeError('Decryption failed')
        query="SELECT collection,count(*) FROM portal_records WHERE collection IN ('networks','users','networkOrders') GROUP BY collection ORDER BY collection"
        counts=local('psql','-X','-At','-d',DB,'-c',query).stdout.decode().strip()
        if not counts or 'networks|' not in counts or 'users|' not in counts:raise RuntimeError('Restored portal inventory is incomplete')
        env=backup.db_env();backup.receipt(env,f"UPDATE un_backup_runs SET verified_at=now() WHERE sha256='{actual}' AND status='completed';")
        print(json.dumps({'restore':'verified','counts':counts.splitlines(),'checksum':'verified','productionChanged':False}))
    finally:local('dropdb','--if-exists',DB)
if __name__=='__main__':
    try:main()
    except Exception:print('Isolated restore verification failed; production was not restored or modified.',file=sys.stderr);sys.exit(1)
