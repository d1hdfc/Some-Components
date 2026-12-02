// Generated from Figma Screen "login page 2" (360×760)
import React, { useState } from 'react';
import './LoginPage2Page.scss';

export interface LoginPage2ScreenProps {
  onAction?: (actionLabel: string) => void;
}

export const LoginPage2Screen: React.FC<LoginPage2ScreenProps> = ({ onAction }) => {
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
    <div className="screen-login-page-2">
      <div className="screen-login-page-2__status-bar" aria-hidden="true">
        <span className="screen-login-page-2__status-time">12:30</span>
        <span className="screen-login-page-2__status-icons">
          <span>5G</span>
          <span>100%</span>
        </span>
      </div>

      <header className="screen-login-page-2__header">
        <div className="screen-login-page-2__brand">
          <span className="screen-login-page-2__brand-mark" aria-hidden="true">H</span>
          <div className="screen-login-page-2__brand-copy">
            <strong>HDFC Bank</strong>
            <span>NetBanking</span>
          </div>
        </div>
        <span className="screen-login-page-2__secure-badge">Secure</span>
      </header>

      <div className="screen-login-page-2__body">
        <div className="screen-login-page-2__hero">
          <h2 className="screen-login-page-2__title">Welcome back</h2>
          <p className="screen-login-page-2__subtitle">Sign in with your Customer ID and Password to continue.</p>
        </div>

        <form className="screen-login-page-2__form" onSubmit={handleSubmit}>
          <div className="screen-login-page-2__field">
            <label htmlFor="login-page-2-customer-id" className="screen-login-page-2__label">
              Customer ID
            </label>
            <div className="screen-login-page-2__input-wrap">
              <input
                id="login-page-2-customer-id"
                type={'text'}
                className="screen-login-page-2__input"
                placeholder="Enter your Customer ID"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                autoComplete="username"
              />
            </div>
          </div>

          <div className="screen-login-page-2__field">
            <label htmlFor="login-page-2-password" className="screen-login-page-2__label">
              Password
            </label>
            <div className="screen-login-page-2__input-wrap">
              <input
                id="login-page-2-password"
                type={showPassword ? 'text' : 'password'}
                className="screen-login-page-2__input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="screen-login-page-2__eye-btn"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>
          <div className="screen-login-page-2__options-row">
            <label className="screen-login-page-2__checkbox">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <button
              type="button"
              className="screen-login-page-2__link-btn"
              onClick={() => setStatusNotice('Forgot password? flow triggered')}
            >
              Forgot password?
            </button>
          </div>

          {statusNotice && (
            <div className="screen-login-page-2__notice" role="status">
              {statusNotice}
            </div>
          )}

          <div className="screen-login-page-2__actions">
            <button
              type="submit"
              className="screen-login-page-2__btn screen-login-page-2__btn--primary"
            >
              Log in
            </button>
            <button
              type="button"
              className="screen-login-page-2__btn screen-login-page-2__btn--secondary"
              onClick={() => setStatusNotice('Log in with MPIN selected')}
            >
              Log in with MPIN
            </button>
          </div>
        </form>
      </div>

      <footer className="screen-login-page-2__footer">
        <p>Protected by 256-bit bank-grade encryption · HDFC Bank</p>
      </footer>
    </div>
  );
};

export default LoginPage2Screen;
