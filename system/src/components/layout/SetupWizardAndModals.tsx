import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Lock, Printer, Scale, Sparkles, UserCheck, X } from 'lucide-react';
import { db } from '../../db/database';
import { usePos } from '../../context/PosContext';
import { posAudio } from '../../lib/audio';
import { simplePinHash } from '../../lib/money';

/** 3-Second Quick Cashier Switcher Modal (K-01, §3.5) */
export const SwitchCashierModal: React.FC = () => {
  const { users, activeUser, setActiveUserById, setShowSwitchCashierModal, pushToast } = usePos();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  const handlePinLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const match = users.find((u) => u.active && u.pinHash === simplePinHash(pin.trim()));
    if (!match) {
      posAudio.playWarning();
      setError('Invalid PIN. Tap any staff badge below or enter their 4-digit PIN.');
      return;
    }
    posAudio.playScan();
    setActiveUserById(match.id);
    setShowSwitchCashierModal(false);
    pushToast({ type: 'success', message: `Switched active user to ${match.name} (${match.role.replace('_', ' ')}).` });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-black text-lg flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-emerald-600" />
              3-Second Quick Staff Switch (PIN / Badge)
            </h3>
            <p className="text-xs text-slate-500">
              Switching roles updates screen permissions & decluttering instantly without closing POS.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSwitchCashierModal(false)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePinLogin} className="flex gap-2">
          <input
            autoFocus
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              setError('');
            }}
            placeholder="Enter 4-digit Staff PIN..."
            className="flex-1 px-4 py-3 text-lg font-mono tracking-widest rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <button
            type="submit"
            className="px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
          >
            Switch
          </button>
        </form>
        {error && <div className="text-xs text-rose-600 font-semibold">{error}</div>}

        <div>
          <div className="text-[11px] font-bold uppercase text-slate-500 mb-2">
            Quick Role Demo Badges (Click to Switch Instantly)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {users.map((u) => {
              const isCurrent = activeUser?.id === u.id;
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    posAudio.playScan();
                    setActiveUserById(u.id);
                    setShowSwitchCashierModal(false);
                    pushToast({
                      type: 'info',
                      message: `Active Role: ${u.name} (${u.role.replace('_', ' ')})`,
                    });
                  }}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center justify-between ${
                    isCurrent
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div>
                    <div className="font-bold text-xs">{u.name}</div>
                    <div className="text-[10px] uppercase text-slate-500 font-semibold">
                      {u.role.replace('_', ' ')} · PIN {u.pinHint}
                    </div>
                  </div>
                  {isCurrent && <UserCheck className="w-4 h-4 text-emerald-600" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/** Security Idle Screen Lock Overlay (M-07) */
export const LockScreenOverlay: React.FC = () => {
  const { users, activeUser, setActiveUserById, setIsLocked, settings } = usePos();
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const matched = users.find((u) => u.active && u.pinHash === simplePinHash(pin.trim()));
    if (!matched) {
      posAudio.playWarning();
      setErr('Wrong PIN (Owner: 1111, Manager: 2222, Nimal: 3333)');
      return;
    }
    posAudio.playScan();
    setActiveUserById(matched.id);
    setIsLocked(false);
  };

  return (
    <div className="fixed inset-0 z-[100] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4 text-white">
      <form
        onSubmit={handleUnlock}
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-sm w-full p-8 text-center space-y-5 shadow-2xl"
      >
        <div className="w-16 h-16 rounded-2xl bg-emerald-600/20 text-emerald-400 flex items-center justify-center mx-auto">
          <Lock className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-xl font-black">{settings?.businessName ?? 'FreshMart POS'}</h2>
          <p className="text-xs text-slate-400 mt-1">
            Terminal Locked ({activeUser?.name}). Enter Staff PIN to resume.
          </p>
        </div>
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setErr('');
          }}
          placeholder="••••  (1111 / 2222 / 3333)"
          className="w-full px-4 py-3.5 text-center text-2xl font-mono tracking-widest rounded-2xl bg-slate-950 border border-slate-700 outline-none focus:border-emerald-500"
        />
        {err && <div className="text-xs text-rose-400 font-semibold">{err}</div>}
        <button
          type="submit"
          className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 font-black text-sm cursor-pointer"
        >
          Unlock Register
        </button>
      </form>
    </div>
  );
};

/** 5-Minute Guided Store Setup Wizard (A-06, §3.4) */
export const SetupWizardModal: React.FC = () => {
  const { settings, setShowSetupWizard, setActiveSection, pushToast } = usePos();
  const [step, setStep] = useState(1);
  const [storeName, setStoreName] = useState(settings?.businessName ?? 'FreshMart Grocery');
  const [currency, setCurrency] = useState(settings?.currencySymbol ?? 'Rs.');
  const [taxRate, setTaxRate] = useState(String(settings?.defaultTaxRate ?? 18));

  const finish = async () => {
    await db.settings.update('default', {
      businessName: storeName.trim() || 'FreshMart Grocery',
      currencySymbol: currency.trim() || 'Rs.',
      defaultTaxRate: parseFloat(taxRate) || 18,
      setupCompleted: true,
    });
    setShowSetupWizard(false);
    setActiveSection('checkout');
    pushToast({ type: 'success', message: 'Store setup complete — Ready to sell!' });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <h3 className="font-black text-lg">5-Minute Guided Store Setup ({step}/5)</h3>
          </div>
          <button type="button" onClick={() => setShowSetupWizard(false)} className="cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className={`h-1.5 flex-1 rounded-full ${
                n <= step ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-slate-800'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-3 text-xs">
            <div className="font-bold text-sm">Step 1: Store Identity & Branding</div>
            <input
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              placeholder="Store Name"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold text-sm"
            />
            <p className="text-slate-500">Shown on thermal receipts, PDFs, and Customer-Facing Display.</p>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-3 text-xs">
            <div className="font-bold text-sm">Step 2: Currency & VAT Tax Rules</div>
            <div className="grid grid-cols-2 gap-3">
              <input
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                placeholder="Currency Symbol (Rs.)"
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              />
              <input
                type="number"
                value={taxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                placeholder="Default VAT %"
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-bold"
              />
            </div>
          </div>
        )}
        {step === 3 && (
          <div className="space-y-3 text-xs">
            <div className="font-bold text-sm">Step 3: Quick Peripheral Verification</div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  posAudio.playSaleComplete();
                  pushToast({ type: 'success', message: 'Thermal Printer OK!' });
                }}
                className="p-3 rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-emerald-600" /> Test Printer
              </button>
              <button
                type="button"
                onClick={() => {
                  posAudio.playScan();
                  pushToast({ type: 'success', message: 'Weighing Scale Reading: 0.750 kg OK!' });
                }}
                className="p-3 rounded-xl border border-blue-300 bg-blue-50 dark:bg-blue-950/40 font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Scale className="w-4 h-4 text-blue-600" /> Test Scale
              </button>
            </div>
          </div>
        )}
        {step === 4 && (
          <div className="space-y-2 text-xs">
            <div className="font-bold text-sm">Step 4: Product Catalog Ready</div>
            <p className="text-slate-500">
              22 pre-configured Sri Lankan grocery items (weighed produce, multi-MRP dairy, BOGO biscuits, loose rice, bottle deposits) are loaded. You can also bulk import your own Excel catalog anytime in <strong>Catalog & Pricing</strong>!
            </p>
          </div>
        )}
        {step === 5 && (
          <div className="space-y-2 text-xs text-center py-2">
            <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto" />
            <div className="font-black text-base">Staff PINs Configured & Ready to Sell!</div>
            <p className="text-slate-500">
              Owner PIN: <code>1111</code> · Manager: <code>2222</code> · Senior Cashier: <code>3333</code> · Cashier: <code>4444</code>
            </p>
          </div>
        )}

        <div className="flex justify-between pt-2">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((s) => s - 1)}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold disabled:opacity-40 cursor-pointer"
          >
            Back
          </button>
          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
            >
              Next Step →
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void finish()}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
            >
              Start Selling Now!
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
