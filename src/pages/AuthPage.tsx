import React, { useState } from 'react';
import {
  AudioWaveform,
  Eye,
  EyeOff,
  Lock,
  Mail,
  User as UserIcon,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
} from 'lucide-react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  sendEmailVerification,
  updateProfile,
  ensureUserProfileDocument,
  formatFirebaseAuthError,
  getFirebaseProjectMetadata,
} from '../lib/firebase';
import { PrimaryButton } from '../components/ui/DesignSystem';

export type AuthMode = 'login' | 'register' | 'reset';

interface AuthPageProps {
  mode: AuthMode;
  onChangeMode: (next: AuthMode) => void;
  onAuthenticated: () => void;
  onNavigatePublic?: (route: string) => void;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  mode,
  onChangeMode,
  onAuthenticated,
  onNavigatePublic,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{
    displayName?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
  }>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isLoadingEmail, setIsLoadingEmail] = useState(false);
  const [isLoadingGoogle, setIsLoadingGoogle] = useState(false);

  const fbMeta = getFirebaseProjectMetadata();

  const validateFields = (): boolean => {
    const errors: typeof fieldErrors = {};
    const trimmedEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address.';
    }

    if (mode === 'register') {
      const trimmedName = displayName.trim();
      if (!trimmedName) {
        errors.displayName = 'Enter your full name or researcher identifier.';
      } else if (trimmedName.length > 120) {
        errors.displayName = 'Display name must be 120 characters or fewer.';
      }
    }

    if (mode === 'login' || mode === 'register') {
      if (!password) {
        errors.password = 'Enter your password.';
      } else if (mode === 'register' && password.length < 8) {
        errors.password = 'Password must be at least 8 characters long.';
      }
    }

    if (mode === 'register') {
      if (confirmPassword !== password) {
        errors.confirmPassword = 'Passwords do not match.';
      }
    }

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const switchMode = (next: AuthMode) => {
    setFieldErrors({});
    setAuthError(null);
    setStatusMessage(null);
    onChangeMode(next);
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setStatusMessage(null);
    if (!fbMeta.configured || !auth) {
      setAuthError(
        fbMeta.initError || 'Firebase Authentication is not configured.'
      );
      return;
    }

    setIsLoadingGoogle(true);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      try {
        await ensureUserProfileDocument(credential.user);
      } catch {
        // Profile sync handled on subsequent verified operations if transient error occurs
      }
      onAuthenticated();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsLoadingGoogle(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setStatusMessage(null);

    if (!validateFields()) return;
    if (!fbMeta.configured || !auth) {
      setAuthError(
        fbMeta.initError || 'Firebase Authentication is not configured.'
      );
      return;
    }

    setIsLoadingEmail(true);
    try {
      if (mode === 'login') {
        const credential = await signInWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        try {
          await ensureUserProfileDocument(credential.user);
        } catch {
          // Non-blocking if email is not yet verified
        }
        onAuthenticated();
      } else if (mode === 'register') {
        const credential = await createUserWithEmailAndPassword(
          auth,
          email.trim(),
          password
        );
        const cleanName = displayName.trim().slice(0, 120);
        await updateProfile(credential.user, { displayName: cleanName });
        try {
          await sendEmailVerification(credential.user);
        } catch {
          // Ignore verification email throttle errors
        }
        try {
          await ensureUserProfileDocument(credential.user, cleanName);
        } catch {
          // Firestore profile creation requires email_verified == true
        }
        onAuthenticated();
      } else if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email.trim());
        setStatusMessage(
          `If an account exists for ${email.trim()}, a password reset link has been sent via Firebase Authentication.`
        );
      }
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setIsLoadingEmail(false);
    }
  };

  return (
    <div
      className="min-h-screen bg-[#080D17] text-[#F1F5F9] flex flex-col justify-between px-4 py-6 sm:px-6 lg:px-10"
      data-testid="auth-page"
    >
      {/* Top Workstation Header */}
      <header className="max-w-4xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 py-2">
        <button
          type="button"
          onClick={() => onNavigatePublic?.('/welcome')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <div className="w-9 h-9 rounded-[8px] bg-[#131F31] border border-[#35465F] flex items-center justify-center text-[#60A5FA] shrink-0">
            <AudioWaveform className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-[#F1F5F9]">
              Voice Authenticity Lab
            </div>
            <div className="text-xs text-[#74839A]">
              Audio Deepfake Detection &amp; Forensics
            </div>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {onNavigatePublic && (
            <>
              <button
                type="button"
                onClick={() => onNavigatePublic('/welcome')}
                className="px-3 py-1.5 rounded-[8px] bg-[#0F1928] hover:bg-[#131F31] border border-[#213047] text-[#A8B6CA] hover:text-[#F1F5F9] font-medium cursor-pointer"
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => onNavigatePublic('/documentation')}
                className="px-3 py-1.5 rounded-[8px] bg-[#0F1928] hover:bg-[#131F31] border border-[#213047] text-[#A8B6CA] hover:text-[#F1F5F9] font-medium cursor-pointer"
              >
                Documentation
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Centered, Understated Authentication Card */}
      <main className="w-full max-w-[440px] mx-auto my-8">
        <div className="bg-[#0F1928] border border-[#213047] rounded-[14px] p-6 sm:p-8 shadow-xl space-y-6">
          <div>
            <div className="text-xs font-medium text-[#60A5FA]">
              {mode === 'login'
                ? 'Researcher Sign-In'
                : mode === 'register'
                ? 'Account Registration'
                : 'Password Recovery'}
            </div>
            <h1
              className="mt-1 text-xl sm:text-2xl font-semibold tracking-tight text-[#F1F5F9]"
              data-testid="auth-heading"
            >
              {mode === 'login'
                ? 'Sign in to Voice Authenticity Lab'
                : mode === 'register'
                ? 'Create your forensic workspace account'
                : 'Reset your account password'}
            </h1>
            <p className="mt-1.5 text-xs text-[#A8B6CA] leading-relaxed">
              {mode === 'login'
                ? 'Authenticate to access audio deepfake analysis, live window monitoring, and your private analysis log.'
                : mode === 'register'
                ? 'Register an account to isolate your audio analyses and forensic reports under your verified UID.'
                : 'Enter the email address associated with your account to receive a password reset link.'}
            </p>
          </div>

          {/* Error Banner */}
          {authError && (
            <div
              role="alert"
              data-testid="auth-error-banner"
              className="bg-[#FB7185]/10 border border-[#FB7185]/40 rounded-[10px] p-3.5 flex items-start gap-2.5 text-xs text-[#F1F5F9]"
            >
              <AlertCircle className="w-4 h-4 text-[#FB7185] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0 break-words">
                <div className="font-semibold text-[#FB7185]">
                  Authentication Error
                </div>
                <p className="text-[#F1F5F9]/90 leading-relaxed">{authError}</p>
              </div>
            </div>
          )}

          {/* Status / Confirmation Banner */}
          {statusMessage && (
            <div
              role="status"
              data-testid="auth-status-banner"
              className="bg-[#34D399]/10 border border-[#34D399]/40 rounded-[10px] p-3.5 flex items-start gap-2.5 text-xs text-[#F1F5F9]"
            >
              <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0 break-words">
                <div className="font-semibold text-[#34D399]">
                  Password Reset Requested
                </div>
                <p className="text-[#F1F5F9]/90 leading-relaxed">
                  {statusMessage}
                </p>
              </div>
            </div>
          )}

          {/* Google Sign-In Button (Login & Register) */}
          {mode !== 'reset' && (
            <>
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isLoadingGoogle || isLoadingEmail}
                data-testid="google-signin-btn"
                className="w-full min-h-[42px] px-4 py-2.5 rounded-[8px] bg-[#131F31] hover:bg-[#1B2C43] border border-[#35465F] text-sm font-medium text-[#F1F5F9] flex items-center justify-center gap-2.5 transition-colors disabled:opacity-50 cursor-pointer"
              >
                <svg
                  className="w-4 h-4 shrink-0"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.3 14.8c-.2-.8-.4-1.6-.4-2.5s.2-1.7.4-2.5L1.6 7C.6 9 0 11.2 0 13.5s.6 4.5 1.6 6.5l3.7-2.9z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.9C3.5 20.4 7.4 23 12 23z"
                  />
                </svg>
                <span>
                  {isLoadingGoogle
                    ? 'Connecting to Google...'
                    : 'Continue with Google'}
                </span>
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="grow border-t border-[#213047]" />
                <span className="shrink mx-3 text-xs text-[#74839A]">
                  or continue with email
                </span>
                <div className="grow border-t border-[#213047]" />
              </div>
            </>
          )}

          {/* Email / Password Form */}
          <form onSubmit={handleEmailSubmit} noValidate className="space-y-4">
            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-display-name"
                  className="block text-xs font-medium text-[#F1F5F9] mb-1.5"
                >
                  Full Name or Researcher Handle
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-[#74839A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-display-name"
                    type="text"
                    autoComplete="name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Dr. Elena Rostova"
                    data-testid="auth-name-input"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-[#080D17] border border-[#213047] rounded-[8px] text-sm text-[#F1F5F9] placeholder-[#74839A] focus:outline-none focus:border-[#60A5FA]"
                  />
                </div>
                {fieldErrors.displayName && (
                  <p className="mt-1.5 text-xs text-[#FB7185]">
                    {fieldErrors.displayName}
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="auth-email"
                className="block text-xs font-medium text-[#F1F5F9] mb-1.5"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#74839A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="researcher@institution.org"
                  data-testid="auth-email-input"
                  className="w-full pl-10 pr-3.5 py-2.5 bg-[#080D17] border border-[#213047] rounded-[8px] text-sm text-[#F1F5F9] placeholder-[#74839A] focus:outline-none focus:border-[#60A5FA]"
                />
              </div>
              {fieldErrors.email && (
                <p
                  className="mt-1.5 text-xs text-[#FB7185]"
                  data-testid="auth-email-error"
                >
                  {fieldErrors.email}
                </p>
              )}
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-medium text-[#F1F5F9]"
                  >
                    Password
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('reset')}
                      data-testid="forgot-password-link"
                      className="text-xs font-medium text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#74839A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'register'
                        ? 'At least 8 characters'
                        : 'Enter your password'
                    }
                    data-testid="auth-password-input"
                    className="w-full pl-10 pr-10 py-2.5 bg-[#080D17] border border-[#213047] rounded-[8px] text-sm text-[#F1F5F9] placeholder-[#74839A] focus:outline-none focus:border-[#60A5FA]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? 'Hide password' : 'Show password'
                    }
                    data-testid="toggle-password-visibility-btn"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#74839A] hover:text-[#F1F5F9] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {mode === 'register' && !fieldErrors.password && (
                  <p className="mt-1 text-xs text-[#74839A]">
                    Must be at least 8 characters long.
                  </p>
                )}
                {fieldErrors.password && (
                  <p
                    className="mt-1.5 text-xs text-[#FB7185]"
                    data-testid="auth-password-error"
                  >
                    {fieldErrors.password}
                  </p>
                )}
              </div>
            )}

            {mode === 'register' && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-medium text-[#F1F5F9] mb-1.5"
                >
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#74839A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="auth-confirm-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    data-testid="auth-confirm-password-input"
                    className="w-full pl-10 pr-3.5 py-2.5 bg-[#080D17] border border-[#213047] rounded-[8px] text-sm text-[#F1F5F9] placeholder-[#74839A] focus:outline-none focus:border-[#60A5FA]"
                  />
                </div>
                {fieldErrors.confirmPassword && (
                  <p
                    className="mt-1.5 text-xs text-[#FB7185]"
                    data-testid="auth-confirm-password-error"
                  >
                    {fieldErrors.confirmPassword}
                  </p>
                )}
              </div>
            )}

            <div className="pt-1">
              <PrimaryButton
                type="submit"
                size="lg"
                className="w-full justify-center"
                loading={isLoadingEmail}
                disabled={isLoadingGoogle || isLoadingEmail}
                data-testid="auth-submit-btn"
                icon={<ArrowRight className="w-4 h-4" />}
              >
                {mode === 'login'
                  ? 'Sign In with Email'
                  : mode === 'register'
                  ? 'Create Account'
                  : 'Send Password Reset Email'}
              </PrimaryButton>
            </div>
          </form>

          {/* Mode Switch Footer */}
          <div className="pt-4 border-t border-[#213047] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A8B6CA]">
            {mode === 'login' ? (
              <>
                <span>Don&apos;t have an account yet?</span>
                <button
                  type="button"
                  onClick={() => switchMode('register')}
                  data-testid="switch-to-register-btn"
                  className="font-semibold text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                >
                  Create an account
                </button>
              </>
            ) : (
              <>
                <span>Already have an account?</span>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  data-testid="switch-to-login-btn"
                  className="font-semibold text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                >
                  Return to sign in
                </button>
              </>
            )}
          </div>
        </div>
      </main>

      {/* Bottom Privacy Disclosure */}
      <footer className="max-w-4xl w-full mx-auto pt-4 border-t border-[#213047] flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#74839A]">
        <div className="inline-flex items-center gap-2 text-[#A8B6CA]">
          <ShieldCheck className="w-4 h-4 text-[#34D399] shrink-0" />
          <span>
            Zero Raw Audio Persistence · Ephemeral 16 kHz Decoding Pipeline
          </span>
        </div>
        <span>Voice Authenticity Lab · Research &amp; Verification System</span>
      </footer>
    </div>
  );
};
