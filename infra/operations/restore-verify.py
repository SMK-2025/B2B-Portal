"""Restore latest encrypted backup in a temporary local cluster; receipt only after success.
Recovery identity must arrive over stdin, never from a file on the backup host.
"""
import hashlib, os, pathlib, pwd, runpy, shutil, subprocess, tempfile
root=pathlib.Path(tempfile.mkdtemp(prefix='un-restore-verify-'))
account=pwd.getpwnam('postgres');os.chown(root,account.pw_uid,account.pw_gid)
bin='/usr/lib/postgresql/18/bin/'
def command(name,*args,input=None):
    return subprocess.run(['runuser','-u','postgres','--',bin+name,*args],input=input,stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=300)
started=False
try:
    command('initdb','-D',str(root/'data'),'--auth-local=trust','--no-locale')
    command('pg_ctl','-D',str(root/'data'),'-l',str(root/'postgres.log'),'-o',"-k "+str(root)+" -c listen_addresses=''",'-w','start');started=True
    ns=runpy.run_path('/opt/un-portal-operations/restore-probe.py')
    backup=ns['backup'];original_receipt=backup.receipt
    archive=sorted(p for p in backup.ROOT.glob('portal-*.dump.age') if p.is_file() and not p.is_symlink() and backup.PATTERN.fullmatch(p.name))[-1]
    # Pin this specific archive so a concurrent backup cannot receive the wrong verification receipt.
    original_glob=pathlib.Path.glob
    def pinned_glob(path,pattern):
        return iter([archive]) if path==backup.ROOT and pattern=='portal-*.dump.age' else original_glob(path,pattern)
    pathlib.Path.glob=pinned_glob
    backup.receipt=lambda *args:None
    def isolated(name,*args,input=None):
        return subprocess.run(['runuser','-u','postgres','--',bin+name,*args],input=input,env=dict(os.environ,PGHOST=str(root)),stdout=subprocess.PIPE,stderr=subprocess.PIPE,check=True,timeout=300)
    ns['main'].__globals__['local']=isolated
    ns['main']()
    with archive.open('rb') as f:digest=hashlib.file_digest(f,'sha256').hexdigest()
    original_receipt(backup.db_env(),f"UPDATE un_backup_runs SET verified_at=now() WHERE sha256='{digest}' AND status='completed';")
finally:
    if started:command('pg_ctl','-D',str(root/'data'),'-m','fast','-w','stop')
    if root.parent==pathlib.Path('/tmp') and root.name.startswith('un-restore-verify-'):shutil.rmtree(root)
