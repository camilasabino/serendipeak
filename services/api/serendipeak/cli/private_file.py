import os
from pathlib import Path

from django.core.management.base import CommandError


def private_output_path(path: Path, what: str) -> Path:
    """The resolved path of a private artifact, refused when it is inside the repository, where it
    could be committed."""
    from config import composition

    output = path.expanduser().resolve()
    if output.is_relative_to(composition.SERVICE_ROOT.parents[1]):
        raise CommandError(
            f"{output} is inside the repository: write the {what} to a private location outside it"
        )

    return output


def write_new_private_file(path: Path, text: str) -> None:
    """Create path with owner-only permissions and write text to it. It never replaces a file."""
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError as error:
        raise CommandError(f"{path} already exists and is not replaced") from error
    except OSError as error:
        raise CommandError(f"cannot write {path}: {error}") from error

    with os.fdopen(descriptor, "w", encoding="utf-8", newline="") as file:
        file.write(text)
