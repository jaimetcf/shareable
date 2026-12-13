import { Suspense } from "react";

import { AuthScreen } from "@/components/auth-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSignedOut } from "@/lib/auth-guard";

export const metadata = {
  title: "Sign in",
};

export default function SignInPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-full flex-1 place-items-center">
          <Skeleton className="h-80 w-full max-w-md" />
        </main>
      }
    >
      <SignInContent />
    </Suspense>
  );
}

async function SignInContent() {
  await requireSignedOut();
  return <AuthScreen mode="sign-in" />;
}
