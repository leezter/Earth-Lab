"""Launch the maintained Earth Lab game using the current Python environment."""
from pathlib import Path
import runpy

if __name__ == '__main__':
    runpy.run_path(str(Path(__file__).resolve().parent / 'batch_v13' / 'launch.py'), run_name='__main__')
