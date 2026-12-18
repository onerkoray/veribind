"""Create local Compose credentials once without printing them."""
import os
import secrets
from pathlib import Path

try:
    with os.fdopen(os.open('.env', os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), 'w') as out:
        out.write('POSTGRES_PASSWORD=' + secrets.token_urlsafe(36) + '\n')
except FileExistsError:
    raise SystemExit('Existing .env preserved. Check POSTGRES_PASSWORD.')
print('Created .env in', Path.cwd())
