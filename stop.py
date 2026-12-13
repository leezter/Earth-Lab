"""Stop HTTP serving and its retained generation worker tree on Windows."""
from pathlib import Path
import json,os,runpy,subprocess

ROOT=Path(__file__).resolve().parent

def stop():
    # Capture the launcher's PID before shutdown; never kill by executable name.
    path=ROOT/'batch_v13/server.pid'
    try:pid=int(path.read_text())
    except (OSError,ValueError):pid=None
    runpy.run_path(str(ROOT/'batch_v13/stop.py'),run_name='__main__')
    if os.name!='nt' or pid is None:return
    result=subprocess.run(['powershell','-NoProfile','-Command',
        f'Get-CimInstance Win32_Process -Filter "ProcessId = {pid}" | Select-Object -ExpandProperty CommandLine | ConvertTo-Json'],
        capture_output=True,text=True,creationflags=subprocess.CREATE_NO_WINDOW)
    command=json.loads(result.stdout)if result.stdout.strip()else ''
    if command and 'batch_v13/batch_server.py' in command.replace('\\','/'):
        # ThreadPoolExecutor shutdown drains queued work; stop the owned child
        # tree too so a closed server cannot keep competing for GPU/disk queues.
        subprocess.run(['taskkill','/PID',str(pid),'/T','/F'],capture_output=True,
                       creationflags=subprocess.CREATE_NO_WINDOW)

if __name__=='__main__':stop()
