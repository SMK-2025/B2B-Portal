param([Parameter(Mandatory=$true)][string]$PrivateDirectory)
$ErrorActionPreference='Stop'
try {
 $secure=Import-Clixml -LiteralPath (Join-Path $PrivateDirectory 'portal-backup-recovery.xml')
 $identity=([pscredential]::new('backup',$secure)).GetNetworkCredential().Password
 $identity | ssh -i (Join-Path $PrivateDirectory 'videoserver-85-215-236-53') -o BatchMode=yes -o ConnectTimeout=15 root@85.215.236.53 'python3 /opt/un-portal-operations/restore-verify.py'
 if($LASTEXITCODE-ne 0){throw 'Die Wiederherstellungsprüfung ist fehlgeschlagen. Keine Bestandsdaten wurden wiederhergestellt.'}
} finally {$secure=$null;$identity=$null}
