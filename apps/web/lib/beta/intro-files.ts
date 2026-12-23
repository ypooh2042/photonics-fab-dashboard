import { statSync } from "node:fs";
import path from "node:path";

// Optional local assets. Resolve at request time under apps/web, as next start
// does for public/, without bundling the lab's recording into the build.
export function hasIntro() {
  const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "intro");
  return ["intro.jpg", "intro.mp4"].every(file =>
    statSync(path.join(dir, file), { throwIfNoEntry: false })?.isFile()
  );
}
