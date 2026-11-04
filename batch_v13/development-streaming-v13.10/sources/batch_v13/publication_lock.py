"""Serialize manifest publication and explicit cache invalidation across processes."""
from contextlib import contextmanager
import os,time

@contextmanager
def publication(folder):
 with (folder/'tile-publication.lock').open('a+b')as handle:
  if handle.tell()==0:handle.write(b'0');handle.flush()
  handle.seek(0)
  if os.name=='nt':
   import msvcrt
   # Use a bounded retry so an interrupted writer cannot hang a request forever.
   for attempt in range(100):
    try:msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1);break
    except OSError:
     if attempt==99:raise
     time.sleep(.02)
  else:
   import fcntl
   fcntl.flock(handle.fileno(),fcntl.LOCK_EX)
  try:yield
  finally:
   handle.seek(0)
   if os.name=='nt':msvcrt.locking(handle.fileno(),msvcrt.LK_UNLCK,1)
   else:fcntl.flock(handle.fileno(),fcntl.LOCK_UN)
