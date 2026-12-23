import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";

// One service-log entry per outage, even when several pages check the files.
let reported = false;

// Optional local assets. Resolve at request time under apps/web, as next start
// does for public/, without bundling the lab's recording into the build.
export function hasIntro() {
  try {
    const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "intro");
    const available = ["intro.jpg", "intro.mp4"].every(file => {
      const filename = path.join(dir, file);
      if (!statSync(filename, { throwIfNoEntry: false })?.isFile()) return false;
      // stat can succeed on a file the server cannot actually read.
      accessSync(filename, constants.R_OK);
      return true;
    });
    reported = false;
    return available;
  } catch (error) {
    if (!reported) console.error("intro file check failed", error);
    reported = true;
    return false;
  }
}
