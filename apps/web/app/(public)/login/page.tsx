import { cookies } from "next/headers";
import { Suspense } from "react";
import { THEME_COOKIE, themeChoice } from "@/lib/beta/theme";
import { frameClass } from "@/lib/beta/page-frame";
import "../../(beta)/design-system.css";
import LoginForm from "./LoginForm";

export default async function LoginPage() {
  const theme = themeChoice((await cookies()).get(THEME_COOKIE)?.value);

  return (
    <div className="beta-root" data-theme={theme}>
      <main className="public-entry">
        <section className={`product-tile-light ${frameClass("prose")}`}>
          <Suspense>
            <LoginForm />
          </Suspense>
        </section>
      </main>
    </div>
  );
}
