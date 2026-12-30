"""Check a backup and the restored database after shutting down both copies."""
from pathlib import Path
import sys
from compare import snapshot, differences


def main():
    backup, restored = map(Path, sys.argv[1:])
    changed = differences(snapshot(backup), snapshot(restored))
    if changed:
        sys.exit('Restored data differs in ' + ', '.join(changed[:30]))
    print('All library records match')


if __name__ == '__main__':
    main()
