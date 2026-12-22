import { cookies } from "next/headers";
import { THEME_COOKIE, themeChoice } from "@/lib/beta/theme";
import "./(beta)/design-system.css";
import MissingPage from "./(beta)/not-found";

// Unmatched paths have no section layout. Keep this usable without an account.
export default async function NotFound() {
  const theme = themeChoice((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <div className="beta-root" data-theme={theme}>
      <main className="public-entry">
        <MissingPage />
      </main>
    </div>
  );
}
