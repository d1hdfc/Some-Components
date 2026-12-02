// Generated from Figma Screen "login page" (360×760)
import React, { useState } from 'react';
import './LoginPagePage.scss';

export interface LoginPageScreenProps {
  onAction?: (actionLabel: string) => void;
}

export const LoginPageScreen: React.FC<LoginPageScreenProps> = ({ onAction }) => {
  const [customerId, setCustomerId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const label = 'Log in';
    setStatusNotice(`${label} submitted successfully`);
    onAction?.(label);
  };

  return (
    <div className="screen-login-page">
      <div className="screen-login-page__status-bar" aria-hidden="true">
        <span className="screen-login-page__status-time">12:30</span>
        <span className="screen-login-page__status-icons">
          <span>5G</span>
          <span>100%</span>
        </span>
      </div>

      <header className="screen-login-page__header">
        <div className="screen-login-page__brand">
          <span className="screen-login-page__brand-mark" aria-hidden="true">H</span>
          <div className="screen-login-page__brand-copy">
            <strong>HDFC Bank</strong>
            <span>NetBanking</span>
          </div>
        </div>
        <span className="screen-login-page__secure-badge">Secure</span>
      </header>

      <div className="screen-login-page__body">
        <div className="screen-login-page__hero">
          <h2 className="screen-login-page__title">Welcome back</h2>
          <p className="screen-login-page__subtitle">Sign in with your Customer ID and Password to continue.</p>
        </div>

        <form className="screen-login-page__form" onSubmit={handleSubmit}>
          <div className="screen-login-page__field">
            <label htmlFor="login-page-customer-id" className="screen-login-page__label">
              Customer ID
            </label>
            <div className="screen-login-page__input-wrap">
              <input
                id="login-page-customer-id"
                type={'text'}
                className="screen-login-page__input"
                placeholder="Enter your Customer ID"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                autoComplete="username"
              />
            </div>
          </div>

          <div className="screen-login-page__field">
            <label htmlFor="login-page-password" className="screen-login-page__label">
              Password
            </label>
            <div className="screen-login-page__input-wrap">
              <input
                id="login-page-password"
                type={showPassword ? 'text' : 'password'}
                className="screen-login-page__input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="screen-login-page__eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <div className="screen-login-page__options-row">
            <label className="screen-login-page__checkbox">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <button
              type="button"
              className="screen-login-page__link-btn"
              onClick={() => setStatusNotice('Forgot password? flow triggered')}
            >
              Forgot password?
            </button>
          </div>

          {statusNotice && (
            <div className="screen-login-page__notice" role="status">
              {statusNotice}
            </div>
          )}

          <div className="screen-login-page__actions">
            <button
              type="submit"
              className="screen-login-page__btn screen-login-page__btn--primary"
            >
              Log in
            </button>
            <button
              type="button"
              className="screen-login-page__btn screen-login-page__btn--secondary"
              onClick={() => setStatusNotice('Log in with MPIN selected')}
            >
              Log in with MPIN
            </button>
          </div>
        </form>
      </div>

      <footer className="screen-login-page__footer">
        <p>Protected by 256-bit bank-grade encryption · HDFC Bank</p>
      </footer>
    </div>
  );
};

export default LoginPageScreen;
