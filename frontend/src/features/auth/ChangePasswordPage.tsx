import { useState } from 'react';
import type { FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { useNavigate } from 'react-router';

import { Button, LargeTitle, TextField } from '@/components/ui';
import { ApiError, api } from '@/lib/api';
import type { Me } from '@/lib/types';
import { AuthFrame } from './AuthFrame';
import { useAuth } from './auth-context';

export function ChangePasswordPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    if (next !== confirm) {
      setError('Bestätigung stimmt nicht überein.');
      return;
    }
    setBusy(true);
    try {
      await api.post<Me>('/auth/change-password', {
        current_password: current,
        new_password: next,
      });
      await refresh();
      void navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) setError(err.problem.detail ?? err.problem.title);
      else setError('Konnte Passwort nicht ändern.');
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <FormBody
      current={current}
      setCurrent={setCurrent}
      next={next}
      setNext={setNext}
      confirm={confirm}
      setConfirm={setConfirm}
      error={error}
      busy={busy}
      onSubmit={(e) => void handleSubmit(e)}
    />
  );

  // Erzwungener Wechsel: ohne die Navigation der App.
  if (me?.force_password_change) {
    return (
      <AuthFrame
        icon={<KeyRound size={32} />}
        title="Passwort setzen"
        subtitle="Beim ersten Login ist das erforderlich."
      >
        {form}
      </AuthFrame>
    );
  }

  return (
    <div className="p-4 pb-12 md:p-7">
      <LargeTitle title="Passwort ändern" />
      <div className="max-w-md md:pt-5">{form}</div>
    </div>
  );
}

function FormBody({
  current,
  setCurrent,
  next,
  setNext,
  confirm,
  setConfirm,
  error,
  busy,
  onSubmit,
}: {
  current: string;
  setCurrent: (v: string) => void;
  next: string;
  setNext: (v: string) => void;
  confirm: string;
  setConfirm: (v: string) => void;
  error: string | null;
  busy: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <TextField
        label="Aktuelles Passwort"
        type="password"
        autoComplete="current-password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        required
      />
      <TextField
        label="Neues Passwort"
        hint="mindestens 12 Zeichen"
        type="password"
        autoComplete="new-password"
        value={next}
        onChange={(e) => setNext(e.target.value)}
        minLength={12}
        required
      />
      <TextField
        label="Neues Passwort bestätigen"
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        required
        error={error}
      />
      <Button type="submit" variant="filled" size="lg" fullWidth disabled={busy}>
        {busy ? 'Speichere…' : 'Speichern'}
      </Button>
    </form>
  );
}
