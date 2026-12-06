"""CLI: python evaluation/freeze.py create | verify"""
from frozen import FrozenProtocolError, create, verify
import sys

if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "verify"
    try:
        doc = create() if cmd == "create" else verify()
        print(f"FROZEN.json {'created' if cmd == 'create' else 'verified'}: {len(doc['files'])} files hashed")
    except FrozenProtocolError as e:
        print("ERROR:", e)
        sys.exit(1)
