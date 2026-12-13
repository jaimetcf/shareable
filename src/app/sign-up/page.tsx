import { Suspense } from "react";

import { AuthScreen } from "@/components/auth-screen";
import { Skeleton } from "@/components/ui/skeleton";
import { requireSignedOut } from "@/lib/auth-guard";

export const metadata = {
  title: "Create account",
};

export default function SignUpPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-full flex-1 place-items-center">
          <Skeleton className="h-96 w-full max-w-md" />
        </main>
      }
    >
      <SignUpContent />
    </Suspense>
  );
}

async function SignUpContent() {
  await requireSignedOut();
  return <AuthScreen mode="sign-up" />;
}
