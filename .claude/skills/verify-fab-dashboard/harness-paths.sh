# The paths every part of this harness agrees on. Sourced by control-fab and by
# each scene in fixtures/, because four scripts derived them separately and a
# disagreement between any two is a run driving one instance while reading
# another's cookie jar.
#
# DIR FOLLOWS PORT. FAB_VERIFY_PORT and FAB_VERIFY_DIR used to be independent
# with nothing tying them together, and everything a run owns except the port
# hangs off DIR: the database, the cookie jar, the credentials, the serve copy
# and the pidfile. A run that overrode only the port therefore got its own
# server and shared all of that.
#
# Measured, with a stand-in process recorded as the first run's: the second
# run's `start` refused with `already running (pid N); stop it first`, naming
# the FIRST run's pid, and the `stop` that invites then killed that process on a
# port the second run had never named and removed its database directory. The
# script was telling the agent to do the destructive thing.
#
# One port is one instance, so one port is one directory. The default port keeps
# the default directory, so nothing written against /tmp/fab-verify moves, and
# an explicit FAB_VERIFY_DIR still wins over both.
PORT="${FAB_VERIFY_PORT:-8099}"
DIR="${FAB_VERIFY_DIR:-/tmp/fab-verify${FAB_VERIFY_PORT:+-$FAB_VERIFY_PORT}}"
EVIDENCE="${FAB_VERIFY_EVIDENCE:-/tmp/fab-verify-evidence}"
BASE="http://127.0.0.1:$PORT"
JAR="$DIR/jar.txt"

# EVERY BROWSER A SCRIPT HERE OPENS GOES THROUGH playwright.mjs, which answers
# "read" for the first-use guides so they do not stand over the page being
# driven. FAB_VERIFY_PLAYWRIGHT still accepts a playwright-core path, because
# that is what it always named: the path is handed on as the one to wrap.
_guides_read="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/playwright.mjs"
case "${FAB_VERIFY_PLAYWRIGHT:-}" in
  "" | */verify-fab-dashboard/playwright.mjs) ;;
  *) export FAB_VERIFY_PLAYWRIGHT_CORE="$FAB_VERIFY_PLAYWRIGHT" ;;
esac
export FAB_VERIFY_PLAYWRIGHT="$_guides_read"
