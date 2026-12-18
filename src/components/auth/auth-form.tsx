"use client";

import { todayInManagua, validBirthDate } from "@/lib/age/birth-date";
import Link from "next/link";
import { validNewPassword, NEW_PASSWORD_MAX } from "@/lib/auth/password-recovery";
import { safeAuthRedirect } from "@/lib/auth/redirects";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2, Mail } from "lucide-react";
import { useApp } from "@/components/providers/app-provider";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { useTurnstile } from "@/lib/security/use-turnstile";

type Mode = "login" | "register";

export function AuthForm({ mode, redirectTo }: { mode: Mode; redirectTo?: string }) {
  const { dict, locale } = useDictionary();
  const { signIn, signUp, resendConfirmation, authLoading, isDemo } = useApp();
  const router = useRouter();
  const turnstile = useTurnstile();

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [confirmationEmail, setConfirmationEmail] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const isLogin = mode === "login";

  function resolveAuthMessage(key: string | undefined): string {
    const authDict = dict.auth as Record<string, unknown>;
    const candidate = key && Object.hasOwn(authDict, key) ? authDict[key] : undefined;
    return typeof candidate === "string" ? candidate : dict.auth.genericError;
  }

  async function handleResend(targetEmail: string) {
    if (!resendConfirmation || resending) return;
    setResending(true);
    setResendFeedback(null);
    const result = await resendConfirmation(targetEmail);
    setResending(false);
    if (result.ok) {
      setResendFeedback({
        ok: true,
        text: dict.auth.resendConfirmationSent.replace("{email}", targetEmail),
      });
    } else {
      setResendFeedback({
        ok: false,
        text: resolveAuthMessage(result.error),
      });
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (authLoading) return;

    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    const password = String(data.get("password") ?? "");
    const fullName = String(data.get("fullName") ?? "").trim();
    const phone = String(data.get("phone") ?? "").trim();
    const confirm = String(data.get("confirmPassword") ?? "");

    const errors: Record<string, string> = {};
    if (!isLogin) {
      if (fullName.length < 2) errors.fullName = dict.auth.requiredField;
      if (!validBirthDate(String(data.get("birthDate") ?? ""))) errors.birthDate = dict.auth.birthDateInvalid;
      if (!data.get("acceptPrivacy") || !data.get("acceptTerms")) errors.legal = dict.auth.legalRequired;
      if (!validNewPassword(password)) errors.password = dict.auth.passwordMin;
      if (password !== confirm) errors.confirmPassword = dict.auth.passwordMismatch;
    } else if (password.length < 1) {
      errors.password = dict.auth.requiredField;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      errors.email = dict.contact.invalidEmail;
    }

    setFieldErrors(errors);
    setError(null);
    setUnconfirmedEmail(null);
    setResendFeedback(null);
    if (Object.keys(errors).length > 0) return;

    // Captcha (SEG-08): verificar el token server-side antes de registrar/loguear.
    // Si el captcha no está configurado server-side (skipped), se permite: no
    // bloqueamos por ausencia de config. Si el token no pasó, bloqueamos.
    const captcha = await turnstile.verify();
    if (!captcha.ok) {
      setError(dict.auth.captchaInvalid);
      turnstile.reset();
      return;
    }

    const result = isLogin
      ? await signIn(email, password)
      : await signUp({
          fullName,
          email,
          password,
          phone,
          birthDate: String(data.get("birthDate") ?? ""),
          legalAccepted: Boolean(data.get("acceptPrivacy")) && Boolean(data.get("acceptTerms")),
        });

    if (!result.ok) {
      turnstile.reset();
      setError(resolveAuthMessage(result.error));
      if (result.error === "emailNotConfirmed") {
        setUnconfirmedEmail(email);
      }
      return;
    }

    if ("needsConfirmation" in result && result.needsConfirmation) {
      setConfirmationEmail(email);
      return;
    }

    // Login/registro exitoso: navegación completa para enviar las cookies de
    // sesión recién escritas en la primera petición SSR (evita carreras en iOS/PWA).
    const target = safeAuthRedirect(redirectTo, locale) || `/${locale}/mi-cuenta`;
    if (typeof window !== "undefined") {
      window.location.assign(target);
      return;
    }
    router.replace(target);
    router.refresh();
  }

  /* ---------- Pantalla de "revisá tu correo" ---------- */
  if (confirmationEmail) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-brand/35 bg-brand/[0.06] p-8 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-brand text-onbrand">
          <CheckCircle2 className="size-7" aria-hidden="true" />
        </span>

        <h2 className="display-xl text-[1.5rem] leading-none">{dict.auth.confirmEmailTitle}</h2>

        <p className="max-w-sm text-[0.875rem] leading-relaxed text-mist">
          {dict.auth.confirmEmailText.replace("{email}", confirmationEmail)}
        </p>

        <Button
          type="button"
          variant="outline"
          size="md"
          disabled={resending}
          onClick={() => void handleResend(confirmationEmail)}
        >
          {resending ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Mail className="size-4" aria-hidden="true" />
          )}
          {resending ? dict.auth.loading : dict.auth.resendConfirmation}
        </Button>

        {resendFeedback ? (
          <p
            role={resendFeedback.ok ? "status" : "alert"}
            className={resendFeedback.ok ? "max-w-sm text-[0.8125rem] text-ink" : "max-w-sm text-[0.8125rem] text-alert"}
          >
            {resendFeedback.text}
          </p>
        ) : null}

        <Link
          href={`/${locale}/ingresar`}
          className="text-[0.8125rem] font-semibold text-brand-300 transition-opacity hover:opacity-80"
        >
          {dict.auth.goLogin}
        </Link>
      </div>
    );
  }

  if (isDemo) return (
    <p role="status" className="rounded-xl border border-line bg-card p-6 text-fog">
      {locale === "en"
        ? "Read-only demonstration. Login and registration are disabled. Do not enter personal information."
        : "Demostración de sólo lectura. Ingreso y registro deshabilitados. No ingresés datos personales."}
    </p>
  );

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-6 sm:p-7"
    >
      {error ? (
        <div className="flex flex-col gap-2">
          <div
            className="flex items-start gap-2.5 rounded-xl border border-alert/40 bg-alert/10 px-4 py-3"
            role="alert"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-alert" aria-hidden="true" />
            <p className="text-[0.8125rem] leading-snug text-alert">{error}</p>
          </div>
          {unconfirmedEmail ? (
            <div className="flex flex-col items-start gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={resending}
                onClick={() => void handleResend(unconfirmedEmail)}
              >
                {resending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Mail className="size-4" aria-hidden="true" />
                )}
                {resending ? dict.auth.loading : dict.auth.resendConfirmation}
              </Button>
              {resendFeedback ? (
                <p
                  role={resendFeedback.ok ? "status" : "alert"}
                  className={resendFeedback.ok ? "text-[0.8125rem] text-ink" : "text-[0.8125rem] text-alert"}
                >
                  {resendFeedback.text}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {!isLogin ? (
        <Input
          name="fullName"
          label={dict.auth.name}
          placeholder={dict.contact.namePlaceholder}
          autoComplete="name"
          required
          error={fieldErrors.fullName}
        />
      ) : null}

      <Input
        name="email"
        type="email"
        inputMode="email"
        label={dict.auth.email}
        placeholder={dict.contact.emailPlaceholder}
        autoComplete="email"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        required
        error={fieldErrors.email}
      />

      {!isLogin ? (
        <Input
          name="birthDate"
          type="date"
          label={dict.auth.birthDate}
          hint={dict.auth.birthDateHint}
          autoComplete="bday"
          max={todayInManagua()}
          min="1920-01-01"
          required
          error={fieldErrors.birthDate}
        />
      ) : null}

      {!isLogin ? (
        <div className="grid gap-2 text-[0.8125rem] text-mist">
          <label className="flex items-start gap-2">
            <input name="acceptPrivacy" type="checkbox" className="mt-1" required />
            <span>
              {dict.auth.acceptPrivacy}{" "}
              <Link href={`/${locale}/privacidad`} target="_blank" className="underline">{dict.auth.readDocument}</Link>
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input name="acceptTerms" type="checkbox" className="mt-1" required />
            <span>
              {dict.auth.acceptTerms}{" "}
              <Link href={`/${locale}/terminos`} target="_blank" className="underline">{dict.auth.readDocument}</Link>
            </span>
          </label>
          {fieldErrors.legal ? <p role="alert" className="text-alert">{fieldErrors.legal}</p> : null}
        </div>
      ) : null}

      {!isLogin ? (
        <Input
          name="phone"
          type="tel"
          label={dict.contact.phone}
          placeholder={dict.contact.phonePlaceholder}
          autoComplete="tel"
        />
      ) : null}

      <div className="relative">
        <Input
          name="password"
          type={showPassword ? "text" : "password"}
          label={dict.auth.password}
          hint={isLogin ? dict.auth.passwordLoginHint : dict.auth.passwordHint}
          autoComplete={isLogin ? "current-password" : "new-password"}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={isLogin ? undefined : NEW_PASSWORD_MAX}
          required
          error={fieldErrors.password}
          className="pr-11"
        />

        <button
          type="button"
          onClick={() => setShowPassword((v) => !v)}
          aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
          className="absolute top-9.5 right-3.5 text-fog transition-colors hover:text-ink"
        >
          {showPassword ? (
            <EyeOff className="size-4" aria-hidden="true" />
          ) : (
            <Eye className="size-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {!isLogin ? (
        <Input
          name="confirmPassword"
          maxLength={NEW_PASSWORD_MAX}
          type={showPassword ? "text" : "password"}
          label={dict.auth.confirmPassword}
          autoComplete="new-password"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          error={fieldErrors.confirmPassword}
        />
      ) : null}

      {/* Captcha Turnstile (SEG-08): bloquea bots en registro y login. */}
      {turnstile.widget}

      <Button type="submit" size="lg" disabled={authLoading} className="mt-2 w-full">
        {authLoading ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <ArrowRight className="size-4" aria-hidden="true" />
        )}
        {authLoading ? dict.auth.loading : isLogin ? dict.auth.login : dict.auth.register}
      </Button>

      {isLogin ? <Link href={`/${locale}/recuperar`} className="text-sm text-brand-300 underline">{dict.recovery.forgot}</Link> : null}

      <p className="text-center text-[0.8125rem] text-fog">
        {isLogin ? dict.auth.noAccount : dict.auth.hasAccount}{" "}
        <Link
          href={`/${locale}/${isLogin ? "registro" : "ingresar"}`}
          className="font-semibold text-brand-300 transition-opacity hover:opacity-80"
        >
          {isLogin ? dict.auth.goRegister : dict.auth.goLogin}
        </Link>
      </p>
    </form>
  );
}
