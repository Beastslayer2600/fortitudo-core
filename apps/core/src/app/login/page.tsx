import { signIn } from "@/auth";
import { CoreOrb } from "@/components/core-orb";
import { CoreBackdrop } from "@/components/shell";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="login">
      <CoreBackdrop />
      <CoreOrb state="online" size={120} />
      <div className="flex flex-col gap-4">
        <p className="label">Fortitudo</p>
        <h1 className="hero-line text-headline">
          Strength to <em>build</em> it, patience to keep it.
        </h1>
        <div className="h-px w-16 bg-gold" />
      </div>
      {error ? <p className="text-sm text-muted">That account is not allowed in.</p> : null}
      <form
        action={async () => {
          "use server";
          await signIn("github", { redirectTo: "/" });
        }}
      >
        <button type="submit" className="btn-gold">
          Sign in with GitHub
        </button>
      </form>
    </main>
  );
}
