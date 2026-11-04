"""Network setup scoped to Earth Lab processes; certificate checks stay enabled."""
import os


def configure():
    # An inherited antivirus/debugging pipe may expire with its parent process.
    # SSL key logging is optional and is not part of Earth Lab's network contract.
    return os.environ.pop('SSLKEYLOGFILE',None) is not None


class SourceUnavailable(RuntimeError):
    def __init__(self,source,details=None):
        self.source=source;self.details=details or []
        super().__init__(source+' is temporarily unavailable. Please retry when the map service is reachable.')
