from django.core.management.base import BaseCommand


class Command(BaseCommand):
    # Kept as a no-op so a schedule that still runs it succeeds without deleting anything; remove
    # it once no environment invokes it.
    help = "Deprecated: daily discoveries are kept permanently, so this deletes nothing."

    def handle(self, *args, **options):
        self.stdout.write("Daily discoveries are kept permanently; nothing was deleted.")
