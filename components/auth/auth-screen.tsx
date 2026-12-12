"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  ArrowRightIcon,
  CheckIcon,
  CrossIcon,
  EyeIcon,
  LockIcon,
  MailIcon,
  ShieldCheckIcon,
  UserIcon,
  CityMark,
} from "@/components/ui/icons";

type AuthMode = "login" | "create-account";
type FormErrors = Record<string, string>;
type Role = "health-worker" | "city-worker";

const roleLabels: Record<Role, string> = {
  "health-worker": "City Health Worker",
  "city-worker": "Cebu City Worker",
};

function Brand() {
  return (
    <Link href="/login" className="brand" aria-label="Cebu City Health Department home">
      <span className="brand__seal"><CityMark className="brand__mark" /></span>
      <span className="brand__copy">
        <span className="brand__name">CEBU CITY</span>
        <span className="brand__department">HEALTH DEPARTMENT</span>
      </span>
    </Link>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  error,
  autoComplete,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoComplete: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <Label className="field__label" htmlFor={id}>{label}</Label>
      <div className={`field__control${error ? " field__control--error" : ""}`}>
        <LockIcon className="field__icon" width="19" height="19" />
        <Input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          placeholder={label === "Password" ? "Enter your password" : "At least 8 characters"}
          required
        />
        <Button
          variant="ghost"
          size="icon"
          className="field__action"
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
        >
          <EyeIcon open={visible} width="19" height="19" />
        </Button>
      </div>
      {error && <p className="field__error" id={`${id}-error`}>{error}</p>}
    </div>
  );
}

function EmailField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <div className="field">
      <Label className="field__label" htmlFor="email">Email address</Label>
      <div className={`field__control${error ? " field__control--error" : ""}`}>
        <MailIcon className="field__icon" width="19" height="19" />
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@cebu.gov.ph"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "email-error" : undefined}
          required
        />
      </div>
      {error && <p className="field__error" id="email-error">{error}</p>}
    </div>
  );
}

function PreviewPanel() {
  const rows = [
    { initials: "PP", name: "Personal protective equipment", detail: "Surgical masks", stock: "In stock", tone: "green", count: "2,450" },
    { initials: "MS", name: "Medical supplies", detail: "Examination gloves", stock: "Low stock", tone: "amber", count: "128" },
    { initials: "VC", name: "Vaccination supplies", detail: "Syringes · 3 mL", stock: "In stock", tone: "green", count: "860" },
  ];
  return (
    <div className="preview-window" aria-label="Decorative inventory dashboard preview">
      <div className="preview-window__bar">
        <div className="preview-dots" aria-hidden="true"><i /><i /><i /></div>
        <div className="preview-address"><ShieldCheckIcon width="16" height="16" /> Cebu Health · Supply overview</div>
      </div>
      <div className="preview-content">
        <div className="preview-heading">
          <div><p className="preview-eyebrow">DEPARTMENT SUPPLY OVERVIEW</p><h2>Good morning, team</h2><p className="preview-muted">Here&apos;s your department at a glance.</p></div>
          <span className="preview-avatar">CH</span>
        </div>
        <div className="stat-grid">
          <div className="stat-card"><span className="stat-card__icon stat-card__icon--sage"><CrossIcon width="17" height="17" /></span><span className="stat-card__label">Total items</span><strong>1,284</strong><span className="stat-card__caption">Across all facilities</span></div>
          <div className="stat-card"><span className="stat-card__icon stat-card__icon--gold"><CheckIcon width="17" height="17" /></span><span className="stat-card__label">Needs attention</span><strong>08</strong><span className="stat-card__caption">Low stock alerts</span></div>
        </div>
        <div className="preview-table-head"><strong>Recently updated</strong><span>View all <ArrowRightIcon width="14" height="14" /></span></div>
        <div className="preview-table">
          {rows.map((row) => (
            <div className="preview-row" key={row.initials}>
              <span className="preview-row__avatar">{row.initials}</span>
              <div className="preview-row__name"><strong>{row.name}</strong><span>{row.detail}</span></div>
              <strong className="preview-row__count">{row.count}</strong>
              <span className={`stock-pill stock-pill--${row.tone}`}>{row.stock}</span>
            </div>
          ))}
        </div>
        <div className="preview-footer"><ShieldCheckIcon width="16" height="16" /> Secure city health operations <span>·</span> Cebu City, Philippines</div>
      </div>
    </div>
  );
}

function Showcase() {
  return (
    <aside className="showcase" aria-label="Cebu City Health Department">
      <div className="showcase__wash" />
      <div className="showcase__content">
        <div className="showcase__tag"><span className="showcase__tag-dot" /> BUILT FOR BETTER COMMUNITY HEALTH</div>
        <div className="showcase__copy"><p className="showcase__overline">One city. Better care.</p><h2>Healthier communities<br />start with <em>prepared teams.</em></h2><p>A connected space for Cebu City&apos;s health workers to keep essential care moving.</p></div>
        <PreviewPanel />
        <div className="showcase__bottom"><span>TRUSTED BY CEBU CITY HEALTH TEAMS</span><div className="showcase__bottom-rule" /><span>01 <b>—</b> 03</span></div>
      </div>
    </aside>
  );
}

export function AuthScreen({ mode }: { mode: AuthMode }) {
  const isLogin = mode === "login";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors] = useState<FormErrors>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  function validate() {
    const next: FormErrors = {};
    if (!isLogin && fullName.trim().length < 2) next.fullName = "Enter your full name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "Enter a valid email address.";
    if (password.length < 8) next.password = "Use at least 8 characters.";
    if (!isLogin && confirmPassword !== password) next.confirmPassword = "Passwords do not match.";
    if (!isLogin && !role) next.role = "Choose your role to continue.";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (!validate()) return;
    setLoading(true);
    await new Promise((resolve) => setTimeout(resolve, 650));
    setLoading(false);
    setMessage(isLogin
      ? "Your details are ready. Connect an authentication service to sign in."
      : "Your details are ready. Connect an authentication service to submit your request.");
  }

  function handleForgotPassword() {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setErrors({ email: "Enter your email address first." });
      document.getElementById("email")?.focus();
      return;
    }
    setMessage("Password reset is not connected yet. Contact your department administrator for help.");
  }

  return (
    <main className="auth-page">
      <section className="auth-panel" aria-labelledby="auth-title">
        <div className="auth-panel__inner">
          <Brand />
          <div className="auth-mobile-badge"><ShieldCheckIcon width="16" height="16" /> CEBU CITY HEALTH DEPARTMENT</div>
          <div className="auth-content">
            <div className="auth-heading">
              <p className="auth-eyebrow">{isLogin ? "YOUR WORKSPACE AWAITS" : "JOIN YOUR HEALTH TEAM"}</p>
              <h1 id="auth-title">{isLogin ? "Welcome back" : "Create your account"}<span>.</span></h1>
              <p>{isLogin ? "Sign in to your Cebu City Health account." : "Get started with the Cebu City Health Department."}</p>
            </div>

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              {!isLogin && (
                <div className="field">
                  <Label className="field__label" htmlFor="fullName">Full name</Label>
                  <div className={`field__control${errors.fullName ? " field__control--error" : ""}`}>
                    <UserIcon className="field__icon" width="19" height="19" />
                    <Input id="fullName" name="name" type="text" autoComplete="name" placeholder="Your full name" value={fullName} onChange={(event) => setFullName(event.target.value)} aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? "fullName-error" : undefined} required />
                  </div>
                  {errors.fullName && <p className="field__error" id="fullName-error">{errors.fullName}</p>}
                </div>
              )}

              <EmailField value={email} onChange={(value) => { setEmail(value); setErrors((current) => ({ ...current, email: "" })); }} error={errors.email} />
              <PasswordField id="password" label="Password" value={password} onChange={setPassword} error={errors.password} autoComplete={isLogin ? "current-password" : "new-password"} />

              {!isLogin && (
                <>
                  <PasswordField id="confirmPassword" label="Confirm password" value={confirmPassword} onChange={setConfirmPassword} error={errors.confirmPassword} autoComplete="new-password" />
                  <div className="field">
                    <Label className="field__label" htmlFor="role">Your role</Label>
                    <Select name="role" value={role} onValueChange={(value) => setRole(value as Role)} required>
                      <SelectTrigger id="role" className="role-select" aria-invalid={Boolean(errors.role)} aria-describedby={errors.role ? "role-error" : undefined}>
                        <ShieldCheckIcon className="shrink-0" width="19" height="19" />
                        <SelectValue placeholder="Select your department role" />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(roleLabels).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    {errors.role && <p className="field__error" id="role-error">{errors.role}</p>}
                  </div>
                </>
              )}

              {isLogin && (
                <div className="form-options">
                  <div className="checkbox-label">
                    <Checkbox id="rememberMe" name="rememberMe" checked={rememberMe} onCheckedChange={(checked) => setRememberMe(checked === true)} />
                    <Label htmlFor="rememberMe" className="cursor-pointer text-xs font-normal">Remember me</Label>
                  </div>
                  <Button type="button" variant="link" className="text-link" onClick={handleForgotPassword}>Forgot password?</Button>
                </div>
              )}

              {message && <Alert className="form-message" role="status"><AlertDescription>{message}</AlertDescription></Alert>}
              <Button className="auth-submit" type="submit" disabled={loading}>
                {loading ? <><span className="spinner" aria-hidden="true" /> {isLogin ? "Signing in…" : "Creating account…"}</> : <>{isLogin ? "Sign in" : "Create account"}<ArrowRightIcon width="18" height="18" /></>}
              </Button>
            </form>

            <p className="auth-switch">
              {isLogin ? "New to the department?" : "Already have an account?"}{" "}
              <Link href={isLogin ? "/create-account" : "/login"}>{isLogin ? "Create an account" : "Sign in"}</Link>
            </p>
            {isLogin && <p className="demo-entry"><Link href="/dashboard">Explore the demo workspace <ArrowRightIcon width="14" height="14" /></Link></p>}
            {!isLogin && <p className="access-note"><ShieldCheckIcon width="15" height="15" /> Account access may require department verification.</p>}
          </div>
          <footer className="auth-footer"><span>© 2025 Cebu City Health Department</span><a href="mailto:health@cebucity.gov.ph">Need help?</a></footer>
        </div>
      </section>
      <Showcase />
    </main>
  );
}
